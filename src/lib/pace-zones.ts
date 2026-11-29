/**
 * Training pace zones derived from a race goal's target time.
 *
 * Pure: no DB. Marathon plans write paces as zones ("6 @ MP", "LT 4",
 * "6×800 @ 5K") rather than numbers, so a workout stores the zone key and the
 * actual min/mi is resolved here from the goal. Changing the goal time
 * re-resolves every workout. No target time → no paces; we never make one up.
 *
 * Paces are seconds per mile internally.
 */

export const paceZoneKeys = [
  "recovery",
  "easy",
  "long",
  "mp",
  "hmp",
  "lt",
  "10k",
  "5k",
] as const;
export type PaceZoneKey = (typeof paceZoneKeys)[number];

export const paceZoneLabels: Record<PaceZoneKey, string> = {
  recovery: "Recovery",
  easy: "Easy",
  long: "Long",
  mp: "MP",
  hmp: "HMP",
  lt: "LT",
  "10k": "10K",
  "5k": "5K",
};

/**
 * Offsets from marathon pace in seconds per mile (positive = slower), as a
 * [fast, slow] band. Common coaching rules of thumb — easy 1–2 min/mi slower
 * than MP, long runs 45–90 s slower, LT around half-marathon-to-15K effort.
 * Every zone is overridable per goal.
 */
const MP_OFFSETS: Record<PaceZoneKey, [number, number]> = {
  recovery: [105, 150],
  easy: [60, 120],
  long: [45, 90],
  mp: [0, 0],
  hmp: [-20, -20],
  lt: [-30, -30],
  "10k": [-45, -45],
  "5k": [-60, -60],
};

/** Words people write for each zone, lowercased. */
const ZONE_ALIASES: Record<string, PaceZoneKey> = {
  rec: "recovery",
  recovery: "recovery",
  r: "recovery",
  easy: "easy",
  e: "easy",
  ga: "easy",
  aerobic: "easy",
  long: "long",
  lr: "long",
  mp: "mp",
  gmp: "mp",
  m: "mp",
  marathon: "mp",
  "marathon pace": "mp",
  hmp: "hmp",
  hm: "hmp",
  "half marathon": "hmp",
  lt: "lt",
  t: "lt",
  tempo: "lt",
  threshold: "lt",
  "10k": "10k",
  "5k": "5k",
  vo2: "5k",
  vo2max: "5k",
  i: "5k",
};

export type PaceBand = { fast: number; slow: number };
export type PaceZones = Partial<Record<PaceZoneKey, PaceBand>>;

export const MILE_KM = 1.609344;

export function zoneFromAlias(raw: string): PaceZoneKey | null {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return ZONE_ALIASES[key] ?? null;
}

export function isPaceZoneKey(value: unknown): value is PaceZoneKey {
  return paceZoneKeys.includes(value as PaceZoneKey);
}

/** "8:01" → 481. Accepts m:ss only. */
export function parseMinSec(raw: string): number | null {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(raw.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** 481 → "8:01". */
export function formatMinSec(seconds: number): string {
  const total = Math.round(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * An explicit pace string ("7:45/mi", "4:50/km", "7:45") → seconds per mile.
 * Bare m:ss is read as per-mile, the house default unit.
 */
export function explicitPaceSecondsPerMile(raw: string): number | null {
  const match = /^(\d{1,2}:[0-5]\d)\s*(?:\/\s*(mi|km))?$/i.exec(raw.trim());
  if (!match) return null;
  const secs = parseMinSec(match[1]);
  if (secs == null) return null;
  return match[2]?.toLowerCase() === "km" ? secs * MILE_KM : secs;
}

/**
 * Race time → seconds. "3:30:00" is h:mm:ss. Two parts are ambiguous
 * ("3:30" for a marathon vs "25:00" for a 5K), so pick whichever reading gives
 * a humanly possible pace for the distance.
 */
export function parseRaceTimeSeconds(
  raw: string,
  distanceMiles: number,
): number | null {
  const parts = raw.trim().split(":");
  if (!parts.every((p) => /^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  const plausible = (secs: number) => {
    const pace = secs / distanceMiles;
    return pace >= 210 && pace <= 1200;
  };
  if (nums.length === 3) {
    const secs = nums[0] * 3600 + nums[1] * 60 + nums[2];
    return secs > 0 ? secs : null;
  }
  if (nums.length === 2) {
    const asHm = nums[0] * 3600 + nums[1] * 60;
    const asMs = nums[0] * 60 + nums[1];
    if (plausible(asHm)) return asHm;
    if (plausible(asMs)) return asMs;
    return null;
  }
  return null;
}

function toDistanceMiles(distance: unknown, unit: unknown): number | null {
  const value = typeof distance === "number" ? distance : Number(distance);
  if (!Number.isFinite(value) || value <= 0) return null;
  switch (unit) {
    case "km":
      return value / MILE_KM;
    case "m":
      return value / 1609.344;
    case "yd":
      return value / 1760;
    default:
      return value;
  }
}

/** "8:00" or "9:00-9:45" → band in sec/mi. */
export function parsePaceOverride(raw: unknown): PaceBand | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const [a, b] = raw.split(/\s*[-–]\s*/);
  const fast = explicitPaceSecondsPerMile(a);
  if (fast == null) return null;
  const slow = b ? explicitPaceSecondsPerMile(b) : fast;
  if (slow == null) return null;
  return { fast: Math.min(fast, slow), slow: Math.max(fast, slow) };
}

/**
 * Zones for a race goal's fields. Needs distance + targetTime to derive MP;
 * overrides in `fields.paceZones` apply on top and stand alone when there is
 * no target time.
 */
export function paceZonesFromGoalFields(
  fields: Record<string, unknown>,
): PaceZones {
  const zones: PaceZones = {};
  const miles = toDistanceMiles(fields.distance, fields.distanceUnit);
  const time =
    typeof fields.targetTime === "string" && miles
      ? parseRaceTimeSeconds(fields.targetTime, miles)
      : null;
  if (miles && time) {
    const mp = time / miles;
    for (const key of paceZoneKeys) {
      const [fast, slow] = MP_OFFSETS[key];
      zones[key] = { fast: mp + fast, slow: mp + slow };
    }
  }
  const overrides =
    fields.paceZones && typeof fields.paceZones === "object"
      ? (fields.paceZones as Record<string, unknown>)
      : {};
  for (const key of paceZoneKeys) {
    const band = parsePaceOverride(overrides[key]);
    if (band) zones[key] = band;
  }
  return zones;
}

export function formatPaceBand(band: PaceBand): string {
  if (Math.round(band.fast) === Math.round(band.slow)) {
    return `${formatMinSec(band.fast)}/mi`;
  }
  return `${formatMinSec(band.fast)}–${formatMinSec(band.slow)}/mi`;
}

/** Midpoint pace for estimating miles from minutes (or the reverse). */
export function bandMidpoint(band: PaceBand) {
  return (band.fast + band.slow) / 2;
}

/**
 * A stored pace (zone key or explicit "7:45/mi") → band, or null when it
 * cannot be resolved (zone with no goal time, junk text).
 */
export function resolvePace(
  pace: string | null | undefined,
  zones: PaceZones | null | undefined,
): PaceBand | null {
  if (!pace) return null;
  if (isPaceZoneKey(pace)) return zones?.[pace] ?? null;
  const secs = explicitPaceSecondsPerMile(pace);
  return secs == null ? null : { fast: secs, slow: secs };
}

/** Display name for a stored pace: "MP", "7:45/mi". */
export function paceLabel(pace: string): string {
  if (isPaceZoneKey(pace)) return paceZoneLabels[pace];
  return pace.includes("/") ? pace : `${pace}/mi`;
}

/** Normalize user text into a storable pace: zone key, explicit pace, or null. */
export function normalizePace(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const zone = zoneFromAlias(raw);
  if (zone) return zone;
  const match = /^(\d{1,2}:[0-5]\d)\s*(?:\/\s*(mi|km))?$/i.exec(raw.trim());
  if (!match) return null;
  return `${match[1]}/${(match[2] ?? "mi").toLowerCase()}`;
}
