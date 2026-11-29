import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { garminActivities, runWorkouts, workouts } from "@/lib/db/schema";
import {
  extractGarminRunMetrics,
  extractGarminRunScalars,
  lapsFromConnectSplitsPayload,
  mileSplitsToJson,
  reliableMileSplitsFromLaps,
  runMetricsForDb,
  type GarminRunScalars,
} from "@/lib/garmin-run-metrics";
import { hrZoneSecondsToJson } from "@/lib/hr-zones";
import { listHeartRateSamplesBetween } from "@/lib/heart-rate";
import { getMaxHeartRate } from "@/lib/physiology";
import type { RunDetailsInput } from "@/lib/workouts";

function activityEndIso(startedAt: string, durationSeconds: number | null) {
  const startMs = Date.parse(startedAt);
  if (Number.isNaN(startMs)) return startedAt;
  const dur = durationSeconds != null && durationSeconds > 0 ? durationSeconds : 0;
  return new Date(startMs + dur * 1000).toISOString();
}

/** Build RunDetailsInput Tier 1 fields from a Garmin activity payload (+ optional laps). */
export function runDetailsFromGarminPayload(
  payload: Record<string, unknown>,
  options?: {
    laps?: unknown;
    startedAt?: string;
    durationSeconds?: number | null;
  },
): Pick<
  RunDetailsInput,
  | "avgHr"
  | "maxHr"
  | "elevationFt"
  | "calories"
  | "aerobicTrainingEffect"
  | "avgCadence"
  | "hrZoneSecondsJson"
  | "mileSplitsJson"
> {
  const userMaxHr = getMaxHeartRate();
  let hrSamples:
    | Array<{ capturedAt: string; bpm: number }>
    | undefined;
  if (options?.startedAt && userMaxHr != null) {
    const end = activityEndIso(
      options.startedAt,
      options.durationSeconds ?? null,
    );
    hrSamples = listHeartRateSamplesBetween(options.startedAt, end).map(
      (s) => ({ capturedAt: s.capturedAt, bpm: s.bpm }),
    );
  }

  const metrics = extractGarminRunMetrics({
    payload,
    laps: options?.laps,
    hrSamples,
    userMaxHr,
  });
  return runMetricsForDb(metrics);
}

/**
 * Fill null Tier 1 scalars on an existing run from CSV/live payload fields.
 * Never overwrites a value already present on the workout.
 */
export function fillRunScalarsIfEmpty(
  workoutId: number | null | undefined,
  scalars: GarminRunScalars,
): boolean {
  if (workoutId == null) return false;
  const db = getDb();
  const workout = db
    .select({ type: workouts.type })
    .from(workouts)
    .where(eq(workouts.id, workoutId))
    .get();
  if (!workout || workout.type !== "run") return false;

  const existing = db
    .select()
    .from(runWorkouts)
    .where(eq(runWorkouts.workoutId, workoutId))
    .get();
  if (!existing) return false;

  const next = {
    avgHr: existing.avgHr ?? scalars.avgHr,
    maxHr: existing.maxHr ?? scalars.maxHr,
    elevationFt: existing.elevationFt ?? scalars.elevationFt,
    calories: existing.calories ?? scalars.calories,
    aerobicTrainingEffect:
      existing.aerobicTrainingEffect ?? scalars.aerobicTrainingEffect,
    avgCadence: existing.avgCadence ?? scalars.avgCadence,
  };

  const changed =
    next.avgHr !== existing.avgHr ||
    next.maxHr !== existing.maxHr ||
    next.elevationFt !== existing.elevationFt ||
    next.calories !== existing.calories ||
    next.aerobicTrainingEffect !== existing.aerobicTrainingEffect ||
    next.avgCadence !== existing.avgCadence;

  if (!changed) return false;

  db.update(runWorkouts)
    .set(next)
    .where(eq(runWorkouts.workoutId, workoutId))
    .run();
  return true;
}

/** Convenience: scalars from a CSV field map. */
export function scalarsFromCsvFields(csvFields: Record<string, string>) {
  return extractGarminRunScalars({ csvFields });
}

/** Apply Connect splits/laps onto an existing run workout when reliable. */
export function applyMileSplitsToRunWorkout(
  workoutId: number,
  splitsPayload: unknown,
) {
  const laps = lapsFromConnectSplitsPayload(splitsPayload);
  const splits = reliableMileSplitsFromLaps(laps);
  if (!splits?.length) return { updated: false as const, splits: null };
  const json = mileSplitsToJson(splits);
  getDb()
    .update(runWorkouts)
    .set({ mileSplitsJson: json })
    .where(eq(runWorkouts.workoutId, workoutId))
    .run();
  return { updated: true as const, splits };
}

/**
 * Backfill Tier 1 scalars on linked runs from garmin_activities.raw_json
 * (live keys and/or csvFields). Zones/splits only when data allows.
 */
export function backfillRunMetricsFromGarminRaw(limit = 500) {
  const db = getDb();
  const rows = db
    .select({
      workoutId: workouts.id,
      startedAt: workouts.startedAt,
      durationSeconds: runWorkouts.durationSeconds,
      rawJson: garminActivities.rawJson,
      avgHr: runWorkouts.avgHr,
    })
    .from(workouts)
    .innerJoin(runWorkouts, eq(runWorkouts.workoutId, workouts.id))
    .innerJoin(
      garminActivities,
      eq(garminActivities.workoutId, workouts.id),
    )
    .where(
      and(
        eq(workouts.type, "run"),
        isNotNull(garminActivities.rawJson),
        isNull(runWorkouts.avgHr),
      ),
    )
    .limit(limit)
    .all();

  let updated = 0;
  const userMaxHr = getMaxHeartRate();

  for (const row of rows) {
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(row.rawJson) as Record<string, unknown>;
    } catch {
      continue;
    }
    const scalars = extractGarminRunScalars(payload);
    if (
      scalars.avgHr == null &&
      scalars.maxHr == null &&
      scalars.elevationFt == null &&
      scalars.calories == null &&
      scalars.aerobicTrainingEffect == null &&
      scalars.avgCadence == null
    ) {
      continue;
    }

    let hrZoneSecondsJson: string | null = null;
    if (userMaxHr != null) {
      const samples = listHeartRateSamplesBetween(
        row.startedAt,
        activityEndIso(row.startedAt, row.durationSeconds),
      ).map((s) => ({ capturedAt: s.capturedAt, bpm: s.bpm }));
      const metrics = extractGarminRunMetrics({
        payload,
        hrSamples: samples,
        userMaxHr,
      });
      hrZoneSecondsJson = hrZoneSecondsToJson(metrics.hrZoneSeconds);
    }

    const filled = fillRunScalarsIfEmpty(row.workoutId, scalars);
    if (hrZoneSecondsJson) {
      db.update(runWorkouts)
        .set({ hrZoneSecondsJson })
        .where(
          and(
            eq(runWorkouts.workoutId, row.workoutId),
            isNull(runWorkouts.hrZoneSecondsJson),
          ),
        )
        .run();
    }
    if (filled || hrZoneSecondsJson) updated += 1;
  }

  return { scanned: rows.length, updated };
}
