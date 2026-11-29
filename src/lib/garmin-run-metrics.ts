/**
 * Extract Tier 1 run metrics from a Garmin activity payload.
 * Ignores Garmin hrTimeInZone_* (wrong max-HR buckets).
 */

import {
  hrZoneSecondsToJson,
  zoneSecondsFromSamples,
  type HrSamplePoint,
  type HrZoneSeconds,
} from "@/lib/hr-zones";

const METERS_PER_MILE = 1609.344;
/** Accept splits within 2% of one statute mile. */
const MILE_DISTANCE_TOLERANCE = 0.02;

export type MileSplit = {
  mile: number;
  durationSeconds: number;
};

export type GarminRunScalars = {
  avgHr: number | null;
  maxHr: number | null;
  elevationFt: number | null;
  calories: number | null;
  aerobicTrainingEffect: number | null;
  avgCadence: number | null;
};

export type GarminRunMetrics = GarminRunScalars & {
  mileSplits: MileSplit[] | null;
  hrZoneSeconds: HrZoneSeconds | null;
};

function asFinite(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function metersToFeet(meters: number): number {
  return meters * 3.280839895;
}

/** Pull scalar Tier 1 fields from a Connect activity summary / FIT JSON / CSV raw blob. */
export function extractGarminRunScalars(
  payload: Record<string, unknown>,
): GarminRunScalars {
  const elevationMeters =
    asFinite(payload.elevationGain) ?? asFinite(payload.totalAscent);
  const calories =
    asFinite(payload.calories) ?? asFinite(payload.totalCalories);
  const avgCadence =
    asFinite(payload.averageRunningCadenceInStepsPerMinute) ??
    asFinite(payload.avgRunningCadenceInStepsPerMinute) ??
    asFinite(payload.averageCadence);

  const live: GarminRunScalars = {
    avgHr: asFinite(payload.averageHR) ?? asFinite(payload.avgHeartRate),
    maxHr:
      asFinite(payload.maxHR) ??
      asFinite(payload.maxHeartRate) ??
      asFinite(payload.maxHr),
    elevationFt:
      elevationMeters != null ? metersToFeet(elevationMeters) : null,
    calories,
    aerobicTrainingEffect: asFinite(payload.aerobicTrainingEffect),
    avgCadence,
  };

  // CSV history stores metrics under csvFields (US export: Total Ascent already feet).
  const csvRaw = payload.csvFields;
  if (!csvRaw || typeof csvRaw !== "object" || Array.isArray(csvRaw)) {
    return live;
  }
  const csv = csvRaw as Record<string, unknown>;
  return {
    avgHr: live.avgHr ?? asFinite(csv["Avg HR"]),
    maxHr: live.maxHr ?? asFinite(csv["Max HR"]),
    elevationFt: live.elevationFt ?? asFinite(csv["Total Ascent"]),
    calories: live.calories ?? asFinite(csv.Calories),
    aerobicTrainingEffect:
      live.aerobicTrainingEffect ?? asFinite(csv["Aerobic TE"]),
    avgCadence: live.avgCadence ?? asFinite(csv["Avg Run Cadence"]),
  };
}

function isNearMile(distanceMeters: number): boolean {
  const ratio = distanceMeters / METERS_PER_MILE;
  return Math.abs(ratio - 1) <= MILE_DISTANCE_TOLERANCE;
}

/**
 * Build ordered mile splits from Connect/FIT lap-like rows.
 * Only keeps consecutive ~1 mi distances — never invents from fastestSplit_*.
 */
export function reliableMileSplitsFromLaps(
  laps: unknown,
): MileSplit[] | null {
  if (!Array.isArray(laps) || laps.length === 0) return null;

  const splits: MileSplit[] = [];
  let mile = 1;

  for (const raw of laps) {
    if (!raw || typeof raw !== "object") continue;
    const lap = raw as Record<string, unknown>;
    const distance =
      asFinite(lap.distance) ??
      asFinite(lap.distanceMeters) ??
      asFinite(lap.totalDistance);
    const duration =
      asFinite(lap.duration) ??
      asFinite(lap.durationSeconds) ??
      asFinite(lap.elapsedDuration) ??
      asFinite(lap.movingDuration) ??
      asFinite(lap.totalTimerTime) ??
      asFinite(lap.totalElapsedTime);
    if (distance == null || duration == null || duration <= 0) continue;
    if (!isNearMile(distance)) {
      // Non-mile lap breaks a contiguous mile sequence — stop accepting further.
      if (splits.length) break;
      continue;
    }
    splits.push({ mile, durationSeconds: Math.round(duration) });
    mile += 1;
  }

  return splits.length ? splits : null;
}

/**
 * Parse Connect splits API shapes into lap-like rows for reliableMileSplitsFromLaps.
 */
export function lapsFromConnectSplitsPayload(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  for (const key of [
    "lapDTOs",
    "laps",
    "splits",
    "activitySplits",
    "splitDTOs",
  ]) {
    const v = obj[key];
    if (Array.isArray(v)) return v;
  }
  return [];
}

export function mileSplitsToJson(splits: MileSplit[] | null | undefined): string | null {
  if (!splits?.length) return null;
  return JSON.stringify(splits);
}

export function parseMileSplitsJson(raw: string | null | undefined): MileSplit[] | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || !parsed.length) return null;
    const out: MileSplit[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const row = item as Record<string, unknown>;
      const mile = asFinite(row.mile);
      const durationSeconds = asFinite(row.durationSeconds);
      if (mile == null || durationSeconds == null || durationSeconds <= 0) continue;
      out.push({ mile: Math.round(mile), durationSeconds: Math.round(durationSeconds) });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

/** Avg pace seconds per mile from distance + moving duration. */
export function avgPaceSecondsPerMile(
  distanceMiles: number | null | undefined,
  durationSeconds: number | null | undefined,
): number | null {
  if (
    distanceMiles == null ||
    durationSeconds == null ||
    !Number.isFinite(distanceMiles) ||
    !Number.isFinite(durationSeconds) ||
    distanceMiles <= 0 ||
    durationSeconds <= 0
  ) {
    return null;
  }
  return durationSeconds / distanceMiles;
}

export function formatPace(secondsPerMile: number | null | undefined): string | null {
  if (secondsPerMile == null || !Number.isFinite(secondsPerMile) || secondsPerMile <= 0) {
    return null;
  }
  const total = Math.round(secondsPerMile);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}/mi`;
}

/**
 * Full metrics extraction. Pass HR samples + user max HR to compute zones;
 * pass Connect/FIT laps for mile splits. Never uses Garmin zone buckets.
 */
export function extractGarminRunMetrics(input: {
  payload: Record<string, unknown>;
  laps?: unknown;
  hrSamples?: HrSamplePoint[];
  userMaxHr?: number | null;
}): GarminRunMetrics {
  const scalars = extractGarminRunScalars(input.payload);
  const mileSplits = reliableMileSplitsFromLaps(input.laps ?? null);
  const hrZoneSeconds =
    input.hrSamples && input.userMaxHr != null
      ? zoneSecondsFromSamples(input.hrSamples, input.userMaxHr)
      : null;
  return {
    ...scalars,
    mileSplits,
    hrZoneSeconds,
  };
}

export function runMetricsForDb(metrics: GarminRunMetrics) {
  return {
    avgHr: metrics.avgHr,
    maxHr: metrics.maxHr,
    elevationFt: metrics.elevationFt,
    calories: metrics.calories,
    aerobicTrainingEffect: metrics.aerobicTrainingEffect,
    avgCadence: metrics.avgCadence,
    hrZoneSecondsJson: hrZoneSecondsToJson(metrics.hrZoneSeconds),
    mileSplitsJson: mileSplitsToJson(metrics.mileSplits),
  };
}
