/**
 * Classic 5-zone heart-rate model as % of the user's true max HR.
 * Exercise OS owns max HR — do not use Garmin's auto-adjusted value.
 *
 * Z1 50–60%, Z2 60–70%, Z3 70–80%, Z4 80–90%, Z5 90–100% of max.
 */

export const HR_ZONE_COUNT = 5;

/** Lower bounds as fractions of max HR for zones 1..5 (zone 5 goes to max). */
export const HR_ZONE_LOWER_FRACTIONS = [0.5, 0.6, 0.7, 0.8, 0.9] as const;

export type HrZoneSeconds = [number, number, number, number, number];

export type HrSamplePoint = {
  /** ISO timestamp or any Date-parseable string. */
  capturedAt: string;
  bpm: number;
};

/** Inclusive lower BPM bounds for Z1..Z5 given max HR. */
export function zoneLowerBoundsBpm(maxHr: number): HrZoneSeconds {
  if (!Number.isFinite(maxHr) || maxHr <= 0) {
    return [0, 0, 0, 0, 0];
  }
  return HR_ZONE_LOWER_FRACTIONS.map((f) => Math.round(f * maxHr)) as HrZoneSeconds;
}

/**
 * Which zone (1–5) a BPM falls into for the given max HR.
 * Below Z1 lower bound → null (not in a training zone).
 */
export function zoneForBpm(bpm: number, maxHr: number): number | null {
  if (!Number.isFinite(bpm) || !Number.isFinite(maxHr) || maxHr <= 0) return null;
  const bounds = zoneLowerBoundsBpm(maxHr);
  if (bpm < bounds[0]) return null;
  if (bpm >= bounds[4]) return 5;
  if (bpm >= bounds[3]) return 4;
  if (bpm >= bounds[2]) return 3;
  if (bpm >= bounds[1]) return 2;
  return 1;
}

/**
 * Bucket an ordered HR sample stream into Z1–Z5 seconds using adjacent
 * sample intervals (last sample contributes 0). Returns null when max HR
 * is missing or there are fewer than two usable samples.
 */
export function zoneSecondsFromSamples(
  samples: HrSamplePoint[],
  maxHr: number | null | undefined,
): HrZoneSeconds | null {
  if (maxHr == null || !Number.isFinite(maxHr) || maxHr <= 0) return null;
  const sorted = samples
    .filter(
      (s) =>
        Number.isFinite(s.bpm) &&
        s.bpm >= 20 &&
        s.bpm <= 260 &&
        !Number.isNaN(Date.parse(s.capturedAt)),
    )
    .map((s) => ({
      t: new Date(s.capturedAt).getTime(),
      bpm: s.bpm,
    }))
    .sort((a, b) => a.t - b.t);
  if (sorted.length < 2) return null;

  const zones: HrZoneSeconds = [0, 0, 0, 0, 0];
  for (let i = 0; i < sorted.length - 1; i++) {
    const dt = (sorted[i + 1].t - sorted[i].t) / 1000;
    if (!(dt > 0) || dt > 300) continue; // skip gaps over 5 minutes
    const zone = zoneForBpm(sorted[i].bpm, maxHr);
    if (zone == null) continue;
    zones[zone - 1] += dt;
  }
  return zones.map((s) => Math.round(s)) as HrZoneSeconds;
}

export function parseHrZoneSecondsJson(raw: string | null | undefined): HrZoneSeconds | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== 5) return null;
    const zones = parsed.map((n) => {
      const v = typeof n === "number" ? n : Number(n);
      return Number.isFinite(v) && v >= 0 ? Math.round(v) : 0;
    });
    if (zones.every((z) => z === 0)) return null;
    return zones as HrZoneSeconds;
  } catch {
    return null;
  }
}

export function hrZoneSecondsToJson(zones: HrZoneSeconds | null | undefined): string | null {
  if (!zones) return null;
  return JSON.stringify(zones);
}
