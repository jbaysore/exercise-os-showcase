import { eq, sql } from "drizzle-orm";
import fs from "node:fs";
import { getDb } from "@/lib/db";
import {
  syncConnections,
  syncProviders,
  type SyncProvider,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { assertLiveIntegrationsDisabled, isDemoMode } from "@/lib/demo";
import type { SyncResult } from "@/lib/sync-types";
import {
  archiveInboxFile,
  clearProviderSecrets,
  inboxDir,
  listInboxFiles,
  mergeSyncSecrets,
  readSyncSecrets,
} from "@/lib/sync-secrets";
import {
  importGarminActivityList,
  importGarminDailiesList,
  parseGarminDailiesJson,
  parseGarminExportJson,
} from "@/lib/garmin";
import { importHevyList, parseHevyExportJson } from "@/lib/hevy";
import { importCronometerCsv } from "@/lib/cronometer";
import { fetchHevyWorkouts } from "@/lib/sync-hevy";
import { fetchGarminLive } from "@/lib/sync-garmin";

export type { SyncResult } from "@/lib/sync-types";

function ensureRows() {
  const db = getDb();
  const allowed = new Set<string>(syncProviders);
  for (const row of db.select().from(syncConnections).all()) {
    if (!allowed.has(row.provider)) {
      db.delete(syncConnections)
        .where(eq(syncConnections.id, row.id))
        .run();
    }
  }
  for (const provider of syncProviders) {
    const existing = db
      .select()
      .from(syncConnections)
      .where(eq(syncConnections.provider, provider))
      .get();
    if (!existing) {
      db.insert(syncConnections)
        .values({
          provider,
          status: "disconnected",
        })
        .run();
    }
  }
}

export function listSyncConnections() {
  ensureRows();
  return getDb().select().from(syncConnections).all();
}

export function getSyncConnection(provider: SyncProvider) {
  ensureRows();
  return getDb()
    .select()
    .from(syncConnections)
    .where(eq(syncConnections.provider, provider))
    .get()!;
}

function markResult(provider: SyncProvider, result: SyncResult) {
  const db = getDb();
  db.update(syncConnections)
    .set({
      status: result.ok ? "connected" : "error",
      lastSyncAt: sql`(datetime('now'))`,
      lastError: result.ok ? null : result.message,
      lastResultJson: JSON.stringify(result),
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(syncConnections.provider, provider))
    .run();

  recordAuditEvent({
    action: result.ok ? "sync.ok" : "sync.error",
    entityType: "sync",
    entityId: provider,
    summary: `${provider}: ${result.message}`,
    metadataJson: JSON.stringify(result.details ?? {}),
  });
}

export function markConnected(
  provider: SyncProvider,
  config: Record<string, unknown> = {},
) {
  const db = getDb();
  const row = getSyncConnection(provider);
  let prev: Record<string, unknown> = {};
  try {
    prev = JSON.parse(row.configJson) as Record<string, unknown>;
  } catch {
    prev = {};
  }
  db.update(syncConnections)
    .set({
      status: "connected",
      lastError: null,
      configJson: JSON.stringify({ ...prev, ...config }),
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(syncConnections.provider, provider))
    .run();
}

export function disconnectProvider(provider: SyncProvider) {
  clearProviderSecrets(provider);
  const db = getDb();
  db.update(syncConnections)
    .set({
      status: "disconnected",
      lastError: null,
      configJson: "{}",
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(syncConnections.provider, provider))
    .run();
  recordAuditEvent({
    action: "sync.disconnect",
    entityType: "sync",
    entityId: provider,
    summary: `Disconnected ${provider}`,
  });
}

function ingestInbox(provider: SyncProvider): SyncResult | null {
  const files = listInboxFiles(provider);
  if (!files.length) return null;

  let imported = 0;
  let duplicates = 0;
  // Inbox ingestion never skips overlap today; reported for a stable shape.
  const skipped = 0;
  const processed: string[] = [];

  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    const lower = file.toLowerCase();
    try {
      if (provider === "garmin") {
        if (lower.includes("daily") || lower.includes("dailies")) {
          const result = importGarminDailiesList(parseGarminDailiesJson(text));
          imported += result.imported + result.updated;
          duplicates += 0;
        } else {
          const result = importGarminActivityList(parseGarminExportJson(text));
          imported += result.imported;
          duplicates += result.duplicates;
        }
      } else if (provider === "hevy") {
        const result = importHevyList(parseHevyExportJson(text));
        imported += result.imported;
        duplicates += result.duplicates;
      } else if (provider === "cronometer") {
        const result = importCronometerCsv(text);
        imported += result.imported;
        duplicates += result.duplicates;
      }
      archiveInboxFile(provider, file);
      processed.push(file);
    } catch (error) {
      return {
        provider,
        ok: false,
        mode: "inbox",
        message:
          error instanceof Error
            ? `Inbox file failed (${file}): ${error.message}`
            : "Inbox ingest failed",
        details: { processed, failed: file },
      };
    }
  }

  return {
    provider,
    ok: true,
    mode: "inbox",
    message: `Inbox: imported ${imported}, duplicates ${duplicates}${
      skipped ? `, skipped overlap ${skipped}` : ""
    } (${processed.length} file(s) from ${inboxDir(provider)})`,
    details: { imported, duplicates, skipped, files: processed.length },
  };
}

export async function syncProvider(provider: SyncProvider): Promise<SyncResult> {
  ensureRows();

  // Sandbox demo: report the refusal as an ordinary sync result so the Settings
  // page renders it, rather than throwing an error page at a guest.
  if (isDemoMode()) {
    const blocked: SyncResult = {
      provider,
      ok: false,
      mode: "demo_disabled",
      message: `Demo sandbox: live ${provider} sync is disabled. The seeded history is what a real sync would have produced.`,
    };
    markResult(provider, blocked);
    return blocked;
  }

  const secrets = readSyncSecrets();

  // 1) Always try inbox first (local live path)
  const inboxResult = ingestInbox(provider);
  if (inboxResult && (!inboxResult.ok || (inboxResult.details?.files as number) > 0)) {
    // If inbox had files (success or fail), prefer that outcome; still try live if ok
    if (!inboxResult.ok) {
      markResult(provider, inboxResult);
      return inboxResult;
    }
  }

  let live: SyncResult | null = null;

  try {
    if (provider === "garmin") {
      live = await fetchGarminLive(secrets.garmin);
    } else if (provider === "hevy") {
      live = await fetchHevyWorkouts(secrets.hevy?.apiKey);
    } else if (provider === "cronometer") {
      live = {
        provider: "cronometer",
        ok: Boolean(secrets.cronometer?.apiToken) || Boolean(inboxResult?.ok),
        mode: secrets.cronometer?.apiToken ? "api" : "inbox_only",
        message: secrets.cronometer?.apiToken
          ? "Cronometer API token saved, but public export API is limited — drop CSV into data/inbox/cronometer and Sync Now."
          : inboxResult?.message ??
            "Drop Cronometer CSV exports into data/inbox/cronometer, then Sync Now. Paste import remains available under Imports.",
        details: inboxResult?.details,
      };
      if (inboxResult?.ok) {
        live = inboxResult;
      }
    }
  } catch (error) {
    live = {
      provider,
      ok: false,
      mode: "live",
      message: error instanceof Error ? error.message : "Live sync failed",
    };
  }

  // Combine: if inbox succeeded and live failed/unavailable, still OK
  if (inboxResult?.ok) {
    const combined: SyncResult = {
      provider,
      ok: true,
      mode: live?.ok ? `${inboxResult.mode}+${live.mode}` : inboxResult.mode,
      message: live?.ok
        ? `${inboxResult.message} · ${live.message}`
        : live && live.mode !== "inbox"
          ? `${inboxResult.message} · Live: ${live.message}`
          : inboxResult.message,
      details: {
        inbox: inboxResult.details,
        live: live?.details,
      },
    };
    markResult(provider, combined);
    markConnected(provider, { lastMode: combined.mode });
    return combined;
  }

  if (live) {
    markResult(provider, live);
    if (live.ok) markConnected(provider, { lastMode: live.mode });
    return live;
  }

  const empty: SyncResult = {
    provider,
    ok: false,
    mode: "none",
    message: `No inbox files and no live credentials for ${provider}. See SYNC.md.`,
  };
  markResult(provider, empty);
  return empty;
}

export function saveGarminCredentials(email: string, password: string) {
  assertLiveIntegrationsDisabled("saving Garmin credentials");
  mergeSyncSecrets({ garmin: { email, password } });
  markConnected("garmin", { method: "connect_login" });
}

export function saveHevyApiKey(apiKey: string) {
  assertLiveIntegrationsDisabled("saving a Hevy API key");
  mergeSyncSecrets({ hevy: { apiKey } });
  markConnected("hevy", { method: "api_key" });
}

export function saveCronometerToken(apiToken: string) {
  assertLiveIntegrationsDisabled("saving a Cronometer token");
  mergeSyncSecrets({ cronometer: { apiToken } });
  markConnected("cronometer", { method: "api_token" });
}

/** Providers that currently have enough secrets to attempt a live/inbox sync. */
export function providersReadyToSync(): SyncProvider[] {
  if (isDemoMode()) return [];
  const secrets = readSyncSecrets();
  return syncProviders.filter((provider) => {
    if (provider === "garmin") {
      return Boolean(secrets.garmin?.email && secrets.garmin?.password);
    }
    if (provider === "hevy") {
      return Boolean(secrets.hevy?.apiKey);
    }
    if (provider === "cronometer") {
      return (
        Boolean(secrets.cronometer?.apiToken) ||
        listInboxFiles("cronometer").length > 0
      );
    }
    return false;
  });
}

/** Run Sync now for every provider that has credentials (or cronometer inbox). */
export async function syncAllReadyProviders(): Promise<SyncResult[]> {
  const ready = providersReadyToSync();
  const results: SyncResult[] = [];
  for (const provider of ready) {
    results.push(await syncProvider(provider));
  }
  return results;
}

export function syncStatusSnapshot() {
  const secrets = readSyncSecrets();
  const rows = listSyncConnections();
  return rows.map((row) => ({
    ...row,
    hasSecrets: Boolean(
      row.provider === "garmin"
        ? secrets.garmin?.email && secrets.garmin?.password
        : row.provider === "hevy"
          ? secrets.hevy?.apiKey
          : secrets.cronometer?.apiToken,
    ),
    inboxPath: inboxDir(row.provider as SyncProvider),
  }));
}
