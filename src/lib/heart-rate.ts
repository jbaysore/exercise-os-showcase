import { and, desc, eq, gte, lte } from "drizzle-orm";
import { recordAuditEvent } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { heartRateSamples } from "@/lib/db/schema";
import { windowStartDate } from "@/lib/daily-window";

export type HeartRateSampleInput = {
  capturedAt: string;
  bpm: number;
  raw?: unknown;
};

function validSample(sample: HeartRateSampleInput) {
  return (
    !Number.isNaN(Date.parse(sample.capturedAt)) &&
    Number.isFinite(sample.bpm) &&
    sample.bpm >= 20 &&
    sample.bpm <= 260
  );
}

export function importHeartRateSamples(samples: HeartRateSampleInput[]) {
  const db = getDb();
  const valid = samples.filter(validSample);
  let imported = 0;
  let duplicates = 0;

  for (let offset = 0; offset < valid.length; offset += 250) {
    const batch = valid.slice(offset, offset + 250);
    const inserted = db
      .insert(heartRateSamples)
      .values(
        batch.map((sample) => ({
          capturedAt: new Date(sample.capturedAt).toISOString(),
          bpm: sample.bpm,
          source: "garmin",
          rawJson: JSON.stringify(sample.raw ?? {}),
        })),
      )
      .onConflictDoNothing()
      .returning({ id: heartRateSamples.id })
      .all();
    imported += inserted.length;
    duplicates += batch.length - inserted.length;
  }

  const rejected = samples.length - valid.length;
  recordAuditEvent({
    action: "garmin.heart_rate_import",
    entityType: "heart_rate_sample",
    entityId: "batch",
    summary: `Garmin heart rate import: ${imported} new, ${duplicates} duplicate, ${rejected} rejected`,
    metadataJson: JSON.stringify({ imported, duplicates, rejected }),
  });

  return { imported, duplicates, rejected };
}

export function countHeartRateSamples() {
  return getDb()
    .select({ id: heartRateSamples.id })
    .from(heartRateSamples)
    .all().length;
}

export function listHeartRateSamples(limit = 200) {
  return getDb()
    .select()
    .from(heartRateSamples)
    .where(eq(heartRateSamples.source, "garmin"))
    .orderBy(desc(heartRateSamples.capturedAt))
    .limit(limit)
    .all();
}

/** Samples in [startIso, endIso] inclusive, oldest first. */
export function listHeartRateSamplesBetween(startIso: string, endIso: string) {
  const start = new Date(startIso).toISOString();
  const end = new Date(endIso).toISOString();
  return getDb()
    .select()
    .from(heartRateSamples)
    .where(
      and(
        eq(heartRateSamples.source, "garmin"),
        gte(heartRateSamples.capturedAt, start),
        lte(heartRateSamples.capturedAt, end),
      ),
    )
    .orderBy(heartRateSamples.capturedAt)
    .all();
}

export type HeartRateDay = {
  date: string;
  minimum: number;
  average: number;
  maximum: number;
  samples: number;
};

function summarizeByDay(
  samples: Array<{ capturedAt: string; bpm: number }>,
): HeartRateDay[] {
  const grouped = new Map<
    string,
    { date: string; minimum: number; maximum: number; total: number; count: number }
  >();

  for (const sample of samples) {
    const date = sample.capturedAt.slice(0, 10);
    const current = grouped.get(date);
    if (current) {
      current.minimum = Math.min(current.minimum, sample.bpm);
      current.maximum = Math.max(current.maximum, sample.bpm);
      current.total += sample.bpm;
      current.count += 1;
    } else {
      grouped.set(date, {
        date,
        minimum: sample.bpm,
        maximum: sample.bpm,
        total: sample.bpm,
        count: 1,
      });
    }
  }

  return [...grouped.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((row) => ({
      date: row.date,
      minimum: Math.round(row.minimum),
      average: Math.round(row.total / row.count),
      maximum: Math.round(row.maximum),
      samples: row.count,
    }));
}

/**
 * Per-day min/avg/max across the last N calendar days. Only days that actually
 * have samples appear; the window is bounded by date rather than by a sample
 * cap, so a heavily-sampled day can no longer crowd older days out.
 */
export function heartRateDailySummary(windowDays = 30): HeartRateDay[] {
  const samples = getDb()
    .select({
      capturedAt: heartRateSamples.capturedAt,
      bpm: heartRateSamples.bpm,
    })
    .from(heartRateSamples)
    .where(
      and(
        eq(heartRateSamples.source, "garmin"),
        gte(heartRateSamples.capturedAt, windowStartDate(windowDays)),
      ),
    )
    .all();

  return summarizeByDay(samples);
}

/** Most recent day that has samples, however long ago that was. */
export function latestHeartRateDay(): HeartRateDay | null {
  const latest = getDb()
    .select({ capturedAt: heartRateSamples.capturedAt })
    .from(heartRateSamples)
    .where(eq(heartRateSamples.source, "garmin"))
    .orderBy(desc(heartRateSamples.capturedAt))
    .limit(1)
    .get();
  if (!latest) return null;

  const date = latest.capturedAt.slice(0, 10);
  const samples = getDb()
    .select({
      capturedAt: heartRateSamples.capturedAt,
      bpm: heartRateSamples.bpm,
    })
    .from(heartRateSamples)
    .where(
      and(
        eq(heartRateSamples.source, "garmin"),
        gte(heartRateSamples.capturedAt, date),
        lte(heartRateSamples.capturedAt, `${date}T23:59:59.999Z`),
      ),
    )
    .all();

  return summarizeByDay(samples)[0] ?? null;
}
