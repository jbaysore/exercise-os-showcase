import {
  bandMidpoint,
  formatPaceBand,
  normalizePace,
  paceLabel,
  resolvePace,
  type PaceZones,
} from "@/lib/pace-zones";

/**
 * Structured prescription targets inside plan_sessions.detail_json.
 *
 * Free-text `prescription` stays valid and is never replaced. Typed fields sit
 * beside it, all optional. Untracked fields stay null — never invent a zero.
 */

export const plannedIntensities = [
  "easy",
  "moderate",
  "threshold",
  "interval",
  "hard",
  "race",
] as const;
export type PlannedIntensity = (typeof plannedIntensities)[number];

export const distanceUnits = ["mi", "km", "m"] as const;
export type DistanceUnit = (typeof distanceUnits)[number];

export const loadUnits = ["lb", "kg", "bw"] as const;
export type LoadUnit = (typeof loadUnits)[number];

/**
 * What a session is for in the week. Marathon plans read as a mix of easy
 * days, quality days, a long run, rest and cross-training — the role is what
 * lets a week report "2 hard" and keeps rest out of adherence.
 */
export const sessionRoles = [
  "easy",
  "recovery",
  "workout",
  "long",
  "medium_long",
  "race",
  "rest",
  "cross",
] as const;
export type SessionRole = (typeof sessionRoles)[number];

export const sessionRoleLabels: Record<SessionRole, string> = {
  easy: "Easy",
  recovery: "Recovery",
  workout: "Workout",
  long: "Long",
  medium_long: "Medium-long",
  race: "Race",
  rest: "Rest",
  cross: "Cross-train",
};

/** Roles that count as a hard day in the weekly mix. */
export function isHardRole(role: SessionRole | null | undefined) {
  return role === "workout" || role === "long" || role === "race";
}

export type PrescriptionTargets = {
  prescription?: string | null;
  plannedDistance?: number | null;
  /** Upper end of a range ("8–10 mi"); null for a single number. */
  plannedDistanceMax?: number | null;
  plannedDistanceUnit?: DistanceUnit | null;
  plannedDurationMinutes?: number | null;
  /** Upper end of a range ("45–60 min"). */
  plannedDurationMax?: number | null;
  /** Whole-session pace: a pace-zone key ("easy", "mp") or "7:45/mi". */
  plannedPace?: string | null;
  sessionRole?: SessionRole | null;
  /** Cross-training: the workout types that count as doing it. */
  crossModalities?: string[] | null;
  plannedIntensity?: PlannedIntensity | null;
  plannedRpe?: number | null;
  plannedSets?: number | null;
  plannedReps?: number | null;
  plannedLoad?: number | null;
  plannedLoadUnit?: LoadUnit | null;
  /** Strength / calisthenics: ordered exercise prescriptions. */
  plannedExercises?: PlannedStrengthExercise[] | null;
  /** Run / walk / cycle / swim: ordered segments. */
  plannedSegments?: PlannedRunSegment[] | null;
};

/** One planned strength movement — sets × reps × load, not nested set logs. */
export type PlannedStrengthExercise = {
  name: string;
  sets: number | null;
  reps: number | null;
  load: number | null;
  loadUnit: LoadUnit | null;
  /** Target rest between sets, in seconds. */
  restSeconds?: number | null;
  notes?: string | null;
};

/** Recovery between repeats — "w/ 400 jog", "w/ 2 min jog". */
export type PlannedSegmentRecovery = {
  /** Missing on legacy measured recoveries. Full recovery has no fixed amount. */
  kind?: "measured" | "full" | null;
  distance: number | null;
  distanceUnit: DistanceUnit | null;
  durationMinutes: number | null;
  label: string | null;
};

/** One planned endurance block (warm-up, main, cool-down, interval, …). */
export type PlannedRunSegment = {
  label: string;
  distance: number | null;
  distanceUnit: DistanceUnit | null;
  durationMinutes: number | null;
  intensity: PlannedIntensity | null;
  /** Effort for this block only, not the whole session. */
  rpe?: number | null;
  /** "6×800" → 6. Null means a single block. */
  repeat?: number | null;
  /** Taken between repeats (count − 1 times). */
  recovery?: PlannedSegmentRecovery | null;
  /** Pace-zone key ("mp", "5k") or an explicit "7:45/mi". */
  pace?: string | null;
  notes?: string | null;
};

export const DEFAULT_RUN_SEGMENT_LABELS = [
  "Warm-up",
  "Main",
  "Cool-down",
] as const;

export type ActualMetrics = {
  distance?: number | null;
  distanceUnit?: DistanceUnit | null;
  durationMinutes?: number | null;
  intensity?: string | null;
  rpe?: number | null;
  sets?: number | null;
  reps?: number | null;
  load?: number | null;
  loadUnit?: LoadUnit | null;
};

export type FieldVariance = {
  field: string;
  label: string;
  planned: string | null;
  actual: string | null;
  /** Signed delta in comparable units, or null when either side is missing. */
  delta: number | null;
  deltaLabel: string | null;
};

const TARGET_KEYS = [
  "plannedDistance",
  "plannedDistanceMax",
  "plannedDistanceUnit",
  "plannedDurationMinutes",
  "plannedDurationMax",
  "plannedPace",
  "sessionRole",
  "crossModalities",
  "plannedIntensity",
  "plannedRpe",
  "plannedSets",
  "plannedReps",
  "plannedLoad",
  "plannedLoadUnit",
] as const;

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function asDistanceUnit(value: unknown): DistanceUnit | null {
  return distanceUnits.includes(value as DistanceUnit)
    ? (value as DistanceUnit)
    : null;
}

function asLoadUnit(value: unknown): LoadUnit | null {
  return loadUnits.includes(value as LoadUnit) ? (value as LoadUnit) : null;
}

function asIntensity(value: unknown): PlannedIntensity | null {
  return plannedIntensities.includes(value as PlannedIntensity)
    ? (value as PlannedIntensity)
    : null;
}

function asRole(value: unknown): SessionRole | null {
  return sessionRoles.includes(value as SessionRole)
    ? (value as SessionRole)
    : null;
}

function asPace(value: unknown): string | null {
  return normalizePace(typeof value === "string" ? value : null);
}

function asStringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const list = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
  return list.length ? [...new Set(list)] : null;
}

/** A range max only means something above its min. */
function asRangeMax(min: number | null, raw: unknown): number | null {
  const max = asFiniteNumber(raw);
  return min != null && max != null && max > min ? max : null;
}

function emptyTargets(prescription: string | null = null): PrescriptionTargets {
  return {
    prescription,
    plannedDistance: null,
    plannedDistanceMax: null,
    plannedDistanceUnit: null,
    plannedDurationMinutes: null,
    plannedDurationMax: null,
    plannedPace: null,
    sessionRole: null,
    crossModalities: null,
    plannedIntensity: null,
    plannedRpe: null,
    plannedSets: null,
    plannedReps: null,
    plannedLoad: null,
    plannedLoadUnit: null,
    plannedExercises: null,
    plannedSegments: null,
  };
}

function parseStrengthExercises(raw: unknown): PlannedStrengthExercise[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const rows: PlannedStrengthExercise[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!name) continue;
    const load = asFiniteNumber(row.load);
    const restSeconds = asFiniteNumber(row.restSeconds);
    rows.push({
      name,
      sets: asFiniteNumber(row.sets),
      reps: asFiniteNumber(row.reps),
      load,
      loadUnit:
        load != null
          ? asLoadUnit(row.loadUnit) ?? "lb"
          : asLoadUnit(row.loadUnit),
      restSeconds:
        restSeconds != null && restSeconds >= 0 ? restSeconds : null,
      notes:
        typeof row.notes === "string" && row.notes.trim()
          ? row.notes.trim()
          : null,
    });
  }
  return rows.length ? rows : null;
}

function parseRecovery(raw: unknown): PlannedSegmentRecovery | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (row.kind === "full") {
    return { kind: "full", distance: null, distanceUnit: null, durationMinutes: null,
      label: typeof row.label === "string" ? row.label.trim() || null : null };
  }
  const distance = asFiniteNumber(row.distance);
  const durationMinutes = asFiniteNumber(row.durationMinutes);
  if (distance == null && durationMinutes == null) return null;
  return {
    distance,
    distanceUnit:
      distance != null ? asDistanceUnit(row.distanceUnit) ?? "mi" : null,
    durationMinutes,
    label:
      typeof row.label === "string" && row.label.trim()
        ? row.label.trim()
        : null,
  };
}

function parseRunSegments(raw: unknown): PlannedRunSegment[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const rows: PlannedRunSegment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const label = typeof row.label === "string" ? row.label.trim() : "";
    if (!label) continue;
    const distance = asFiniteNumber(row.distance);
    const repeat = asFiniteNumber(row.repeat);
    rows.push({
      label,
      distance,
      distanceUnit:
        distance != null
          ? asDistanceUnit(row.distanceUnit) ?? "mi"
          : asDistanceUnit(row.distanceUnit),
      durationMinutes: asFiniteNumber(row.durationMinutes),
      intensity: asIntensity(row.intensity),
      rpe: (() => {
        const n = asFiniteNumber(row.rpe);
        return n != null && n >= 1 && n <= 10 ? n : null;
      })(),
      repeat: repeat != null && repeat > 1 ? Math.floor(repeat) : null,
      recovery: parseRecovery(row.recovery),
      pace: asPace(row.pace),
      notes:
        typeof row.notes === "string" && row.notes.trim()
          ? row.notes.trim()
          : null,
    });
  }
  return rows.length ? rows : null;
}

/** Pull typed targets out of a detail_json object (or raw JSON string). */
export function parsePrescription(detail: unknown): PrescriptionTargets {
  let obj: Record<string, unknown> = {};
  if (typeof detail === "string") {
    try {
      obj = JSON.parse(detail) as Record<string, unknown>;
    } catch {
      return emptyTargets(detail);
    }
  } else if (detail && typeof detail === "object") {
    obj = detail as Record<string, unknown>;
  }

  const prescription =
    typeof obj.prescription === "string" ? obj.prescription : null;

  const plannedDistance = asFiniteNumber(obj.plannedDistance);
  const plannedDurationMinutes = asFiniteNumber(obj.plannedDurationMinutes);
  const plannedLoad = asFiniteNumber(obj.plannedLoad);
  return {
    prescription,
    plannedDistance,
    plannedDistanceMax: asRangeMax(plannedDistance, obj.plannedDistanceMax),
    // Unit only exists when a distance/load does — never invent a unit alone.
    plannedDistanceUnit: plannedDistance != null
      ? asDistanceUnit(obj.plannedDistanceUnit) ?? "mi"
      : asDistanceUnit(obj.plannedDistanceUnit),
    plannedDurationMinutes,
    plannedDurationMax: asRangeMax(
      plannedDurationMinutes,
      obj.plannedDurationMax,
    ),
    plannedPace: asPace(obj.plannedPace),
    sessionRole: asRole(obj.sessionRole),
    crossModalities: asStringList(obj.crossModalities),
    plannedIntensity: asIntensity(obj.plannedIntensity),
    plannedRpe: asFiniteNumber(obj.plannedRpe),
    plannedSets: asFiniteNumber(obj.plannedSets),
    plannedReps: asFiniteNumber(obj.plannedReps),
    plannedLoad,
    plannedLoadUnit: plannedLoad != null
      ? asLoadUnit(obj.plannedLoadUnit) ?? "lb"
      : asLoadUnit(obj.plannedLoadUnit),
    plannedExercises: parseStrengthExercises(obj.plannedExercises),
    plannedSegments: parseRunSegments(obj.plannedSegments),
  };
}

/**
 * Merge structured targets into an existing detail object, preserving unknown
 * keys (e.g. proposedBy). Empty / blank fields are removed rather than stored
 * as null so the JSON stays tidy.
 */
export function mergePrescription(
  existing: Record<string, unknown>,
  patch: PrescriptionTargets,
): Record<string, unknown> {
  const next = { ...existing };

  if (patch.prescription !== undefined) {
    const text = patch.prescription?.trim() || "";
    if (text) next.prescription = text;
    else delete next.prescription;
  }

  const distance = patch.plannedDistance;
  if (distance !== undefined) {
    if (distance == null) {
      delete next.plannedDistance;
      delete next.plannedDistanceMax;
      delete next.plannedDistanceUnit;
    } else {
      next.plannedDistance = distance;
      next.plannedDistanceUnit = patch.plannedDistanceUnit ?? "mi";
    }
  } else if (patch.plannedDistanceUnit !== undefined && next.plannedDistance != null) {
    next.plannedDistanceUnit = patch.plannedDistanceUnit ?? "mi";
  }

  const setOrClear = (key: string, value: unknown) => {
    if (value === undefined) return;
    if (value == null || value === "") delete next[key];
    else next[key] = value;
  };

  setOrClear("plannedDurationMinutes", patch.plannedDurationMinutes);
  if (patch.plannedDurationMinutes === null) delete next.plannedDurationMax;
  if (patch.plannedDistanceMax !== undefined) {
    const max = asRangeMax(
      asFiniteNumber(next.plannedDistance),
      patch.plannedDistanceMax,
    );
    if (max != null) next.plannedDistanceMax = max;
    else delete next.plannedDistanceMax;
  }
  if (patch.plannedDurationMax !== undefined) {
    const max = asRangeMax(
      asFiniteNumber(next.plannedDurationMinutes),
      patch.plannedDurationMax,
    );
    if (max != null) next.plannedDurationMax = max;
    else delete next.plannedDurationMax;
  }
  if (patch.plannedPace !== undefined) {
    setOrClear("plannedPace", asPace(patch.plannedPace));
  }
  if (patch.sessionRole !== undefined) {
    setOrClear("sessionRole", asRole(patch.sessionRole));
  }
  if (patch.crossModalities !== undefined) {
    setOrClear("crossModalities", asStringList(patch.crossModalities));
  }
  setOrClear("plannedIntensity", patch.plannedIntensity);
  setOrClear("plannedRpe", patch.plannedRpe);
  setOrClear("plannedSets", patch.plannedSets);
  setOrClear("plannedReps", patch.plannedReps);

  if (patch.plannedLoad !== undefined) {
    if (patch.plannedLoad == null) {
      delete next.plannedLoad;
      delete next.plannedLoadUnit;
    } else {
      next.plannedLoad = patch.plannedLoad;
      next.plannedLoadUnit = patch.plannedLoadUnit ?? "lb";
    }
  } else if (patch.plannedLoadUnit !== undefined && next.plannedLoad != null) {
    next.plannedLoadUnit = patch.plannedLoadUnit ?? "lb";
  }

  if (patch.plannedExercises !== undefined) {
    const cleaned = parseStrengthExercises(patch.plannedExercises);
    if (cleaned) next.plannedExercises = cleaned;
    else delete next.plannedExercises;
  }

  if (patch.plannedSegments !== undefined) {
    const cleaned = parseRunSegments(patch.plannedSegments);
    if (cleaned) next.plannedSegments = cleaned;
    else delete next.plannedSegments;
  }

  return next;
}

/** Convert a distance to miles for comparison. */
export function toMiles(value: number, unit: DistanceUnit): number {
  switch (unit) {
    case "mi":
      return value;
    case "km":
      return value / 1.609344;
    case "m":
      return value / 1609.344;
  }
}

/** Convert miles into the requested display unit. */
export function fromMiles(miles: number, unit: DistanceUnit): number {
  switch (unit) {
    case "mi":
      return miles;
    case "km":
      return miles * 1.609344;
    case "m":
      return miles * 1609.344;
  }
}

function formatDistance(value: number | null | undefined, unit: DistanceUnit | null | undefined) {
  if (value == null) return null;
  const u = unit ?? "mi";
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return `${rounded} ${u}`;
}

function formatMinutes(value: number | null | undefined) {
  if (value == null) return null;
  if (value < 1) return `${Number((value * 60).toFixed(2))} sec`;
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${rounded} min`;
}

function formatLoad(value: number | null | undefined, unit: LoadUnit | null | undefined) {
  if (value == null) return null;
  const u = unit ?? "lb";
  if (u === "bw") return `${value} × BW`;
  return `${value} ${u}`;
}

/** Human rest label — e.g. 90 → "90s", 120 → "2:00". */
export function formatRestSeconds(value: number | null | undefined): string | null {
  if (value == null || !Number.isFinite(value) || value < 0) return null;
  const secs = Math.round(value);
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return s === 0 ? `${m}:00` : `${m}:${String(s).padStart(2, "0")}`;
}

function formatRange(
  min: number | null | undefined,
  max: number | null | undefined,
  unit: string,
) {
  if (min == null) return null;
  const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2));
  return max != null && max > min
    ? `${n(min)}–${n(max)} ${unit}`
    : `${n(min)} ${unit}`;
}

/** "@ MP (8:01/mi)" — the resolved pace only when the goal gives one. */
function formatPaceTarget(
  pace: string | null | undefined,
  zones: PaceZones | null | undefined,
) {
  if (!pace) return null;
  const band = resolvePace(pace, zones);
  const label = paceLabel(pace);
  if (band && !label.includes("/")) return `@ ${label} (${formatPaceBand(band)})`;
  return `@ ${label}`;
}

/** "6×800 m @ 5K w/ 400 m jog", "Warm-up 2 mi". */
export function formatRunSegment(
  seg: PlannedRunSegment,
  zones?: PaceZones | null,
) {
  const amount = [
    formatDistance(seg.distance, seg.distanceUnit),
    formatMinutes(seg.durationMinutes),
  ]
    .filter(Boolean)
    .join(" / ");
  const head = seg.repeat
    ? `${seg.label} ${seg.repeat}×${amount}`
    : [seg.label, amount].filter(Boolean).join(" ");
  const recovery = seg.recovery?.kind === "full"
    ? `w/ full recovery${seg.recovery.label ? ` (${seg.recovery.label})` : ""}`
    : seg.recovery
    ? `w/ ${[
        formatDistance(seg.recovery.distance, seg.recovery.distanceUnit),
        formatMinutes(seg.recovery.durationMinutes),
      ]
        .filter(Boolean)
        .join(" / ")}${seg.recovery.label ? ` ${seg.recovery.label}` : ""}`
    : null;
  return [
    head.trim(),
    formatPaceTarget(seg.pace, zones),
    seg.pace ? null : seg.intensity,
    seg.rpe != null ? `RPE ${seg.rpe}` : null,
    recovery,
  ]
    .filter(Boolean)
    .join(" ");
}

/** One-line human summary of the structured targets (excludes free text). */
export function formatPrescriptionTargets(
  targets: PrescriptionTargets,
  zones?: PaceZones | null,
): string | null {
  const parts: string[] = [];
  if (targets.plannedExercises?.length) {
    const n = targets.plannedExercises.length;
    parts.push(`${n} exercise${n === 1 ? "" : "s"}`);
    const first = targets.plannedExercises[0];
    if (first) {
      const setRep =
        first.sets != null || first.reps != null
          ? `${first.sets ?? "?"}×${first.reps ?? "?"}`
          : null;
      const rest = formatRestSeconds(first.restSeconds);
      parts.push(
        [
          first.name,
          setRep,
          formatLoad(first.load, first.loadUnit),
          rest ? `rest ${rest}` : null,
        ]
          .filter(Boolean)
          .join(" "),
      );
    }
  }
  const segments = targets.plannedSegments?.length
    ? targets.plannedSegments.map((seg) => formatRunSegment(seg, zones)).join(" → ")
    : null;
  // Segments inside a written total read after it: "10 mi · MP 6 mi @ MP".
  if (segments && targets.plannedDistance == null) parts.push(segments);
  if (targets.plannedDistance != null) {
    parts.push(
      formatRange(
        targets.plannedDistance,
        targets.plannedDistanceMax,
        targets.plannedDistanceUnit ?? "mi",
      )!,
    );
  }
  if (targets.plannedDurationMinutes != null) {
    parts.push(
      formatRange(
        targets.plannedDurationMinutes,
        targets.plannedDurationMax,
        "min",
      )!,
    );
  }
  const pace = formatPaceTarget(targets.plannedPace, zones);
  if (pace) parts.push(pace);
  if (segments && targets.plannedDistance != null) parts.push(segments);
  if (targets.plannedIntensity) parts.push(targets.plannedIntensity);
  if (targets.plannedRpe != null) parts.push(`RPE ${targets.plannedRpe}`);
  if (targets.plannedSets != null || targets.plannedReps != null) {
    const sets = targets.plannedSets != null ? String(targets.plannedSets) : "?";
    const reps = targets.plannedReps != null ? String(targets.plannedReps) : "?";
    parts.push(`${sets}×${reps}`);
  }
  if (targets.plannedLoad != null) {
    parts.push(formatLoad(targets.plannedLoad, targets.plannedLoadUnit)!);
  }
  return parts.length ? parts.join(" · ") : null;
}

function deltaLabel(delta: number | null, unit: string): string | null {
  if (delta == null) return null;
  const sign = delta > 0 ? "+" : "";
  const rounded =
    Math.abs(delta) >= 10 || Number.isInteger(delta)
      ? String(Math.round(delta * 100) / 100)
      : delta.toFixed(2);
  return `${sign}${rounded} ${unit}`.trim();
}

/**
 * Per-field variance. A field that was never planned yields null on the
 * planned side and a null delta — never a fabricated zero.
 */
export function comparePrescription(
  planned: PrescriptionTargets,
  actual: ActualMetrics | null,
): FieldVariance[] {
  const rows: FieldVariance[] = [];

  const plannedUnit = planned.plannedDistanceUnit ?? "mi";
  let distanceDelta: number | null = null;
  let actualDistanceDisplay: string | null = null;
  if (actual?.distance != null) {
    const actualUnit = actual.distanceUnit ?? "mi";
    actualDistanceDisplay = formatDistance(actual.distance, actualUnit);
    if (planned.plannedDistance != null) {
      const plannedMi = toMiles(planned.plannedDistance, plannedUnit);
      const actualMi = toMiles(actual.distance, actualUnit);
      distanceDelta = fromMiles(actualMi - plannedMi, plannedUnit);
    }
  }
  rows.push({
    field: "distance",
    label: "Distance",
    planned: formatDistance(planned.plannedDistance, plannedUnit),
    actual: actualDistanceDisplay,
    delta: distanceDelta,
    deltaLabel: deltaLabel(distanceDelta, plannedUnit),
  });

  let durationDelta: number | null = null;
  if (
    planned.plannedDurationMinutes != null &&
    actual?.durationMinutes != null
  ) {
    durationDelta = actual.durationMinutes - planned.plannedDurationMinutes;
  }
  rows.push({
    field: "duration",
    label: "Duration",
    planned: formatMinutes(planned.plannedDurationMinutes),
    actual: formatMinutes(actual?.durationMinutes ?? null),
    delta: durationDelta,
    deltaLabel: deltaLabel(durationDelta, "min"),
  });

  rows.push({
    field: "intensity",
    label: "Intensity",
    planned: planned.plannedIntensity ?? null,
    actual: actual?.intensity ?? null,
    delta: null,
    deltaLabel:
      planned.plannedIntensity && actual?.intensity
        ? planned.plannedIntensity === actual.intensity
          ? "match"
          : "different"
        : null,
  });

  let rpeDelta: number | null = null;
  if (planned.plannedRpe != null && actual?.rpe != null) {
    rpeDelta = actual.rpe - planned.plannedRpe;
  }
  rows.push({
    field: "rpe",
    label: "RPE",
    planned: planned.plannedRpe != null ? String(planned.plannedRpe) : null,
    actual: actual?.rpe != null ? String(actual.rpe) : null,
    delta: rpeDelta,
    deltaLabel: deltaLabel(rpeDelta, ""),
  });

  let setsDelta: number | null = null;
  if (planned.plannedSets != null && actual?.sets != null) {
    setsDelta = actual.sets - planned.plannedSets;
  }
  rows.push({
    field: "sets",
    label: "Sets",
    planned: planned.plannedSets != null ? String(planned.plannedSets) : null,
    actual: actual?.sets != null ? String(actual.sets) : null,
    delta: setsDelta,
    deltaLabel: deltaLabel(setsDelta, ""),
  });

  let repsDelta: number | null = null;
  if (planned.plannedReps != null && actual?.reps != null) {
    repsDelta = actual.reps - planned.plannedReps;
  }
  rows.push({
    field: "reps",
    label: "Reps",
    planned: planned.plannedReps != null ? String(planned.plannedReps) : null,
    actual: actual?.reps != null ? String(actual.reps) : null,
    delta: repsDelta,
    deltaLabel: deltaLabel(repsDelta, ""),
  });

  const loadUnit = planned.plannedLoadUnit ?? "lb";
  let loadDelta: number | null = null;
  let actualLoadDisplay: string | null = null;
  if (actual?.load != null) {
    actualLoadDisplay = formatLoad(actual.load, actual.loadUnit ?? loadUnit);
    if (
      planned.plannedLoad != null &&
      (actual.loadUnit ?? loadUnit) === loadUnit &&
      loadUnit !== "bw"
    ) {
      loadDelta = actual.load - planned.plannedLoad;
    }
  }
  rows.push({
    field: "load",
    label: "Load",
    planned: formatLoad(planned.plannedLoad, loadUnit),
    actual: actualLoadDisplay,
    delta: loadDelta,
    deltaLabel: deltaLabel(loadDelta, loadUnit === "bw" ? "× BW" : loadUnit),
  });

  return rows;
}

/** Only rows where something was planned — keeps the variance table focused. */
export function plannedVariances(rows: FieldVariance[]): FieldVariance[] {
  return rows.filter((row) => row.planned != null);
}

/** Whether this activity type shows endurance-style target fields. */
export function showsEnduranceTargets(activityType: string) {
  return (
    activityType === "run" ||
    activityType === "walk" ||
    activityType === "cycle" ||
    activityType === "swim"
  );
}

/** Whether this activity type shows strength-style target fields. */
export function showsStrengthTargets(activityType: string) {
  return activityType === "strength" || activityType === "calisthenics";
}

/** Run-family activities get segment blocks (not just flat scalars). */
export function showsRunSegments(activityType: string) {
  return showsEnduranceTargets(activityType);
}

/** Strength-family activities get exercise blocks. */
export function showsStrengthExercises(activityType: string) {
  return showsStrengthTargets(activityType);
}

/** Parse exercises JSON from a form field; empty / invalid → null. */
export function plannedExercisesFromJson(raw: string): PlannedStrengthExercise[] | null {
  if (!raw.trim()) return null;
  try {
    return parseStrengthExercises(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Parse segments JSON from a form field; empty / invalid → null. */
export function plannedSegmentsFromJson(raw: string): PlannedRunSegment[] | null {
  if (!raw.trim()) return null;
  try {
    return parseRunSegments(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Keys that live in detail_json as structured targets (not prescription text). */
export function prescriptionTargetKeys() {
  return TARGET_KEYS;
}

export type SessionTotals = {
  /** Planned miles (low end of a range); null when nothing gives a distance. */
  miles: number | null;
  /** High end when the session is a range. */
  milesMax: number | null;
  minutes: number | null;
  minutesMax: number | null;
  /** True when miles came from minutes × zone pace rather than a written distance. */
  milesEstimated: boolean;
  minutesEstimated: boolean;
  /** Known subtotal only: some work or recovery cannot be quantified. */
  milesIncomplete: boolean;
  minutesIncomplete: boolean;
};

function segmentAmount(
  seg: PlannedRunSegment,
  zones: PaceZones | null | undefined,
) {
  const reps = seg.repeat ?? 1;
  const recoveries = Math.max(0, reps - 1);
  let miles: number | null = null;
  let minutes: number | null = null;
  let estimated = false;
  let minutesEstimated = false;
  const band = resolvePace(seg.pace, zones);
  const pace = band ? bandMidpoint(band) : null;
  if (seg.distance != null) {
    miles = reps * toMiles(seg.distance, seg.distanceUnit ?? "mi");
  } else if (seg.durationMinutes != null && pace) {
    miles = (reps * seg.durationMinutes * 60) / pace;
    estimated = true;
  }
  if (seg.durationMinutes != null) minutes = reps * seg.durationMinutes;
  else if (miles != null && pace) {
    minutes = (miles * pace) / 60;
    minutesEstimated = true;
  }
  const rec = seg.recovery;
  let milesIncomplete = miles == null;
  let minutesIncomplete = minutes == null;
  if (rec && recoveries) {
    milesIncomplete ||= rec.kind === "full" || rec.distance == null;
    minutesIncomplete ||= rec.kind === "full" || rec.durationMinutes == null;
    if (rec.kind !== "full" && rec.distance != null) {
      miles = (miles ?? 0) + recoveries * toMiles(rec.distance, rec.distanceUnit ?? "mi");
    }
    if (rec.kind !== "full" && rec.durationMinutes != null) {
      minutes = (minutes ?? 0) + recoveries * rec.durationMinutes;
    }
  }
  return { miles, minutes, estimated, minutesEstimated, milesIncomplete, minutesIncomplete };
}

/**
 * How much running a session is. A written top-level distance is the total
 * ("10 w/ 6 @ MP" is 10 miles, not 16); otherwise segments × repeats add up,
 * recoveries included. A time-only run becomes miles only through a resolvable
 * pace, and says so — never a silent guess.
 */
export function sessionTotals(
  targets: PrescriptionTargets,
  zones?: PaceZones | null,
): SessionTotals {
  const totals: SessionTotals = {
    miles: null,
    milesMax: null,
    minutes: null,
    minutesMax: null,
    milesEstimated: false,
    minutesEstimated: false,
    milesIncomplete: false,
    minutesIncomplete: false,
  };
  if (targets.sessionRole === "rest") return totals;

  const unit = targets.plannedDistanceUnit ?? "mi";
  if (targets.plannedDistance != null) {
    totals.miles = toMiles(targets.plannedDistance, unit);
    if (targets.plannedDistanceMax != null) {
      totals.milesMax = toMiles(targets.plannedDistanceMax, unit);
    }
  }
  if (targets.plannedDurationMinutes != null) {
    totals.minutes = targets.plannedDurationMinutes;
    totals.minutesMax = targets.plannedDurationMax ?? null;
  }

  if (targets.plannedSegments?.length) {
    let segMiles: number | null = null;
    let segMinutes: number | null = null;
    let estimated = false;
    let minutesEstimated = false;
    let milesIncomplete = false;
    let minutesIncomplete = false;
    for (const seg of targets.plannedSegments) {
      const amount = segmentAmount(seg, zones);
      if (amount.miles != null) segMiles = (segMiles ?? 0) + amount.miles;
      if (amount.minutes != null) segMinutes = (segMinutes ?? 0) + amount.minutes;
      estimated ||= amount.estimated;
      minutesEstimated ||= amount.minutesEstimated;
      milesIncomplete ||= amount.milesIncomplete;
      minutesIncomplete ||= amount.minutesIncomplete;
    }
    if (totals.miles == null && segMiles != null) {
      totals.miles = segMiles;
      totals.milesEstimated = estimated;
    }
    if (totals.minutes == null && segMinutes != null) {
      totals.minutes = segMinutes;
      totals.minutesEstimated = minutesEstimated;
    }
    if (targets.plannedDistance == null) totals.milesIncomplete = milesIncomplete;
    if (targets.plannedDurationMinutes == null) totals.minutesIncomplete = minutesIncomplete;
  }

  const band = resolvePace(targets.plannedPace, zones);
  if (band) {
    const pace = bandMidpoint(band);
    if (totals.miles == null && totals.minutes != null && !totals.minutesIncomplete) {
      totals.miles = (totals.minutes * 60) / pace;
      totals.milesMax =
        totals.minutesMax != null ? (totals.minutesMax * 60) / pace : null;
      totals.milesEstimated = true;
      totals.milesIncomplete = false;
    } else if (totals.minutes == null && totals.miles != null && !totals.milesIncomplete) {
      totals.minutes = (totals.miles * pace) / 60;
      totals.minutesMax =
        totals.milesMax != null ? (totals.milesMax * pace) / 60 : null;
      totals.minutesEstimated = true;
      totals.minutesIncomplete = false;
    }
  }
  return totals;
}
