import fs from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import {
  providersReadyToSync,
  syncAllReadyProviders,
} from "@/lib/sync";
import type { SyncResult } from "@/lib/sync-types";
import { getDb } from "@/lib/db";
import { appPreferences } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { isDemoMode } from "@/lib/demo";
import { logsDir } from "@/lib/demo-paths";

const SYNC_INTERVAL_PREFERENCE_KEY = "sync_schedule_interval_minutes";
export const MIN_SYNC_INTERVAL_MINUTES = 5;
export const MAX_SYNC_INTERVAL_MINUTES = 7 * 24 * 60;

export type ScheduledSyncStatus = {
  enabled: boolean;
  intervalMinutes: number;
  initialDelayMinutes: number;
  running: boolean;
  startedAt: string | null;
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  lastSummary: string | null;
  nextRunAt: string | null;
  providersReady: string[];
};

type GlobalSyncState = {
  started: boolean;
  running: boolean;
  startedAt: string | null;
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  lastSummary: string | null;
  nextRunAt: string | null;
  timer: ReturnType<typeof setInterval> | null;
  bootTimer: ReturnType<typeof setTimeout> | null;
};

declare global {
  var __praxisScheduledSync: GlobalSyncState | undefined;
}

function state(): GlobalSyncState {
  if (!globalThis.__praxisScheduledSync) {
    globalThis.__praxisScheduledSync = {
      started: false,
      running: false,
      startedAt: null,
      lastStartedAt: null,
      lastFinishedAt: null,
      lastSummary: null,
      nextRunAt: null,
      timer: null,
      bootTimer: null,
    };
  }
  return globalThis.__praxisScheduledSync;
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === null || val === "") return fallback;
  const v = String(val).trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return fallback;
}

export function scheduledSyncEnabled(): boolean {
  // The sandbox demo never reaches a live provider, whatever the env says.
  if (isDemoMode()) return false;
  return parseBool(process.env.SYNC_SCHEDULE_ENABLED, true);
}

export function scheduledSyncIntervalMinutes(): number {
  const stored = getDb()
    .select({ value: appPreferences.value })
    .from(appPreferences)
    .where(eq(appPreferences.key, SYNC_INTERVAL_PREFERENCE_KEY))
    .get();
  const storedMinutes = Number(stored?.value);
  if (
    Number.isFinite(storedMinutes) &&
    storedMinutes >= MIN_SYNC_INTERVAL_MINUTES &&
    storedMinutes <= MAX_SYNC_INTERVAL_MINUTES
  ) {
    return Math.floor(storedMinutes);
  }
  const raw = Number(process.env.SYNC_SCHEDULE_MINUTES);
  if (
    Number.isFinite(raw) &&
    raw >= MIN_SYNC_INTERVAL_MINUTES &&
    raw <= MAX_SYNC_INTERVAL_MINUTES
  ) {
    return Math.floor(raw);
  }
  return 60;
}

export function scheduledSyncInitialDelayMinutes(): number {
  const raw = Number(process.env.SYNC_SCHEDULE_INITIAL_DELAY_MINUTES);
  if (Number.isFinite(raw) && raw >= 0) return Math.floor(raw);
  return 2;
}

function logLine(msg: string) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(`[scheduled-sync] ${msg}`);
  try {
    const dir = logsDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "sync-schedule.log"), `${line}\n`, "utf8");
  } catch {
    // logging must never break sync
  }
}

function summarize(results: SyncResult[]): string {
  if (!results.length) return "No providers ready (save credentials in Settings).";
  return results
    .map((r) => `${r.provider}: ${r.ok ? "ok" : "fail"} — ${r.message}`)
    .join(" · ");
}

export async function runScheduledSyncPass(reason: string): Promise<void> {
  const s = state();
  if (s.running) {
    logLine(`Skipped (${reason}): previous pass still running`);
    return;
  }
  s.running = true;
  s.lastStartedAt = new Date().toISOString();
  logLine(`Starting pass (${reason})`);
  try {
    const results = await syncAllReadyProviders();
    const summary = summarize(results);
    s.lastSummary = summary;
    s.lastFinishedAt = new Date().toISOString();
    logLine(`Finished pass (${reason}): ${summary}`);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    s.lastSummary = `Pass failed: ${msg}`;
    s.lastFinishedAt = new Date().toISOString();
    logLine(`Pass failed (${reason}): ${msg}`);
  } finally {
    s.running = false;
  }
}

function clearScheduledTimers() {
  const s = state();
  if (s.timer) clearTimeout(s.timer);
  if (s.bootTimer) clearTimeout(s.bootTimer);
  s.timer = null;
  s.bootTimer = null;
}

function schedulePass(delayMinutes: number, reason: "initial" | "interval") {
  const s = state();
  clearScheduledTimers();
  const delayMs = delayMinutes * 60_000;
  s.nextRunAt = new Date(Date.now() + delayMs).toISOString();
  s.timer = setTimeout(async () => {
    s.timer = null;
    await runScheduledSyncPass(reason);
    if (scheduledSyncEnabled()) {
      schedulePass(scheduledSyncIntervalMinutes(), "interval");
    }
  }, delayMs);
  s.timer.unref?.();
}

export function setScheduledSyncIntervalMinutes(intervalMinutes: number) {
  if (
    !Number.isFinite(intervalMinutes) ||
    !Number.isInteger(intervalMinutes) ||
    intervalMinutes < MIN_SYNC_INTERVAL_MINUTES ||
    intervalMinutes > MAX_SYNC_INTERVAL_MINUTES
  ) {
    throw new Error(
      `Sync interval must be a whole number from ${MIN_SYNC_INTERVAL_MINUTES} to ${MAX_SYNC_INTERVAL_MINUTES} minutes.`,
    );
  }

  getDb()
    .insert(appPreferences)
    .values({
      key: SYNC_INTERVAL_PREFERENCE_KEY,
      value: String(intervalMinutes),
    })
    .onConflictDoUpdate({
      target: appPreferences.key,
      set: {
        value: String(intervalMinutes),
        updatedAt: sql`(datetime('now'))`,
      },
    })
    .run();

  const s = state();
  if (s.started && scheduledSyncEnabled()) {
    schedulePass(intervalMinutes, "interval");
    logLine(`Schedule changed: every ${intervalMinutes}m`);
  }
  recordAuditEvent({
    action: "settings.sync_schedule_interval_update",
    entityType: "app_preference",
    entityId: SYNC_INTERVAL_PREFERENCE_KEY,
    summary: `Changed automatic sync interval to ${intervalMinutes} minutes`,
  });
  return getScheduledSyncStatus();
}

/**
 * Start the background sync loop once per Node process.
 * Tied to the Exercise OS server (boot task) — no separate Windows task required.
 */
export function startScheduledSync(): void {
  const s = state();
  if (s.started) return;
  s.started = true;
  s.startedAt = new Date().toISOString();

  if (!scheduledSyncEnabled()) {
    logLine("Disabled (SYNC_SCHEDULE_ENABLED=false)");
    return;
  }

  const intervalMin = scheduledSyncIntervalMinutes();
  const delayMin = scheduledSyncInitialDelayMinutes();

  logLine(
    `Enabled: first run in ${delayMin}m, then every ${intervalMin}m (providers with credentials)`,
  );
  schedulePass(delayMin, "initial");
}

export function getScheduledSyncStatus(): ScheduledSyncStatus {
  const s = state();
  return {
    enabled: scheduledSyncEnabled(),
    intervalMinutes: scheduledSyncIntervalMinutes(),
    initialDelayMinutes: scheduledSyncInitialDelayMinutes(),
    running: s.running,
    startedAt: s.startedAt,
    lastStartedAt: s.lastStartedAt,
    lastFinishedAt: s.lastFinishedAt,
    lastSummary: s.lastSummary,
    nextRunAt: s.nextRunAt,
    providersReady: providersReadyToSync(),
  };
}
