import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { sleepSessions } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { averageOverWindow } from "@/lib/daily-window";

export function listSleepSessions(limit = 30) {
  const db = getDb();
  return db
    .select()
    .from(sleepSessions)
    .all()
    .sort((a, b) => b.nightOf.localeCompare(a.nightOf))
    .slice(0, limit);
}

export function latestSleepSession() {
  return listSleepSessions(1)[0] ?? null;
}

/**
 * One record per night so a night logged both manually and by Garmin counts
 * once. A manual log wins, matching how steps resolve overlaps.
 */
function dailySleepNights() {
  const rows = getDb().select().from(sleepSessions).all();
  const byNight = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const current = byNight.get(row.nightOf);
    if (!current || (row.source === "manual" && current.source !== "manual")) {
      byNight.set(row.nightOf, row);
    }
  }
  return [...byNight.values()];
}

/** Mean sleep over the last N calendar nights, counting only nights with data. */
export function averageSleepHours(windowDays = 7) {
  const result = averageOverWindow(
    dailySleepNights(),
    windowDays,
    (n) => n.nightOf,
    (n) => n.durationSeconds,
  );
  if (!result) return null;
  return { ...result, average: result.average / 3600 };
}

export function createManualSleepSession(input: {
  nightOf: string;
  startedAt?: string | null;
  endedAt?: string | null;
  durationSeconds?: number | null;
  quality?: string | null;
  notes?: string | null;
}) {
  const db = getDb();
  const row = db
    .insert(sleepSessions)
    .values({
      nightOf: input.nightOf,
      startedAt: input.startedAt || null,
      endedAt: input.endedAt || null,
      durationSeconds: input.durationSeconds ?? null,
      quality: input.quality?.trim() || null,
      notes: input.notes?.trim() || null,
      source: "manual",
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "sleep.create",
    entityType: "sleep_session",
    entityId: String(row.id),
    summary: `Logged sleep for night of ${row.nightOf}`,
  });
  return row;
}

export function deleteSleepSession(id: number) {
  const db = getDb();
  const row = db
    .delete(sleepSessions)
    .where(eq(sleepSessions.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "sleep.delete",
      entityType: "sleep_session",
      entityId: String(id),
      summary: `Deleted sleep session for ${row.nightOf}`,
    });
  }
  return row;
}

export type SleepImportPayload = {
  calendarDate?: string;
  date?: string;
  nightOf?: string;
  sleepStartTimestampLocal?: string;
  sleepEndTimestampLocal?: string;
  startedAt?: string;
  endedAt?: string;
  sleepTimeSeconds?: number;
  durationSeconds?: number;
  sleepScores?: { overall?: { qualifierKey?: string } };
  quality?: string;
  [key: string]: unknown;
};

export function parseSleepImportJson(text: string): SleepImportPayload[] {
  const data = JSON.parse(text) as unknown;
  if (Array.isArray(data)) return data as SleepImportPayload[];
  if (
    data &&
    typeof data === "object" &&
    Array.isArray((data as { sleeps?: unknown }).sleeps)
  ) {
    return (data as { sleeps: SleepImportPayload[] }).sleeps;
  }
  if (
    data &&
    typeof data === "object" &&
    ("calendarDate" in (data as object) ||
      "date" in (data as object) ||
      "nightOf" in (data as object))
  ) {
    return [data as SleepImportPayload];
  }
  throw new Error(
    "Unrecognized sleep JSON. Expected a night object, array, or { sleeps: [] }.",
  );
}

function importSleepNight(payload: SleepImportPayload) {
  const nightOf = String(
    payload.nightOf || payload.calendarDate || payload.date || "",
  ).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nightOf)) {
    throw new Error("Sleep payload missing a date");
  }

  const db = getDb();
  const existing = db
    .select()
    .from(sleepSessions)
    .where(
      and(eq(sleepSessions.source, "garmin"), eq(sleepSessions.nightOf, nightOf)),
    )
    .get();

  // Garmin emits a night record even when the watch wasn't worn; a 0-second
  // duration is absence of data, so store it as null rather than a real night.
  const rawDuration = payload.durationSeconds ?? payload.sleepTimeSeconds ?? null;
  const durationSeconds =
    rawDuration != null && Number(rawDuration) > 0 ? Number(rawDuration) : null;
  const values = {
    nightOf,
    startedAt:
      payload.startedAt || payload.sleepStartTimestampLocal || null,
    endedAt: payload.endedAt || payload.sleepEndTimestampLocal || null,
    durationSeconds,
    quality:
      payload.quality || payload.sleepScores?.overall?.qualifierKey || null,
    source: "garmin",
    rawJson: JSON.stringify(payload),
  };

  if (existing) {
    db.update(sleepSessions)
      .set(values)
      .where(eq(sleepSessions.id, existing.id))
      .run();
    return { status: "updated" as const, nightOf };
  }

  db.insert(sleepSessions).values(values).run();
  return { status: "imported" as const, nightOf };
}

export function importSleepList(payloads: SleepImportPayload[]) {
  const results = payloads.map((p) => {
    try {
      return importSleepNight(p);
    } catch (e) {
      return {
        status: "error" as const,
        error: e instanceof Error ? e.message : "failed",
      };
    }
  });
  const imported = results.filter((r) => r.status === "imported").length;
  const updated = results.filter((r) => r.status === "updated").length;
  const errors = results.filter((r) => r.status === "error").length;

  recordAuditEvent({
    action: "sleep.import",
    entityType: "sleep_session",
    entityId: "batch",
    summary: `Sleep import: ${imported} new, ${updated} updated, ${errors} error(s)`,
    metadataJson: JSON.stringify({ imported, updated, errors }),
  });

  return { imported, updated, errors, results };
}
