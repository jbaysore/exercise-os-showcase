import { normalizePace } from "@/lib/pace-zones";
import {
  formatRunSegment, parsePrescription, type DistanceUnit,
  type PlannedRunSegment, type PrescriptionTargets,
} from "@/lib/prescription";

export const runKinds = { easy: "Easy run", recovery: "Recovery run", long: "Long run", workout: "Workout" } as const;
export const workoutKinds = { intervals: "Intervals", hills: "Hill repeats", tempo: "Tempo / continuous effort", custom: "Custom blocks" } as const;
export type RunKind = keyof typeof runKinds;
export type WorkoutKind = keyof typeof workoutKinds;
export type RunBlockDraft = {
  basis: "distance" | "time"; amount: string; unit: DistanceUnit | "sec" | "min";
  effort: "none" | "pace" | "rpe"; pace: string; rpe: string;
  repeat: string; recovery: "none" | "full" | "time" | "distance";
  recoveryAmount: string; recoveryUnit: DistanceUnit | "sec" | "min";
};
export type RunBuilderDraft = {
  kind: RunKind | null; workout: WorkoutKind | null;
  main: RunBlockDraft; warmup: RunBlockDraft | null; cooldown: RunBlockDraft | null;
  blocks: PlannedRunSegment[];
  /** Existing complex targets remain intact in Custom. */
  base: PrescriptionTargets;
};
export type RunBuilderErrors = Record<string, string>;

export function emptyRunBlock(time = false): RunBlockDraft {
  return { basis: time ? "time" : "distance", amount: "", unit: time ? "sec" : "mi",
    effort: "none", pace: "", rpe: "", repeat: "", recovery: "none",
    recoveryAmount: "", recoveryUnit: "min" };
}
export function emptyRunDraft(): RunBuilderDraft {
  return { kind: null, workout: null, main: emptyRunBlock(), warmup: null, cooldown: null, blocks: [], base: {} };
}
export function chooseRunKind(draft: RunBuilderDraft, kind: RunKind): RunBuilderDraft {
  return draft.kind === kind ? draft : { ...emptyRunDraft(), kind };
}
export function chooseWorkoutKind(draft: RunBuilderDraft, workout: WorkoutKind): RunBuilderDraft {
  return draft.workout === workout ? draft : { ...emptyRunDraft(), kind: "workout", workout, main: emptyRunBlock(workout === "hills") };
}

function minutes(amount: string, unit: string) { return Number(amount) / (unit === "sec" ? 60 : 1); }
function recoveryFromBlock(block: RunBlockDraft): PlannedRunSegment["recovery"] {
  if (block.recovery === "full") return { kind: "full", distance: null, distanceUnit: null, durationMinutes: null, label: null };
  if (block.recovery === "none") return null;
  return {
    distance: block.recovery === "distance" ? Number(block.recoveryAmount) : null,
    distanceUnit: block.recovery === "distance" ? block.recoveryUnit as DistanceUnit : null,
    durationMinutes: block.recovery === "time" ? minutes(block.recoveryAmount, block.recoveryUnit) : null,
    label: null,
  };
}
export function runBlockToSegment(block: RunBlockDraft, label: string, repeated = false): PlannedRunSegment {
  return {
    label, distance: block.basis === "distance" ? Number(block.amount) : null,
    distanceUnit: block.basis === "distance" ? block.unit as DistanceUnit : null,
    durationMinutes: block.basis === "time" ? minutes(block.amount, block.unit) : null,
    intensity: null, pace: block.effort === "pace" ? normalizePace(block.pace) : null,
    rpe: block.effort === "rpe" ? Number(block.rpe) : null,
    repeat: repeated && Number(block.repeat) > 1 ? Number(block.repeat) : null,
    recovery: repeated && Number(block.repeat) > 1 ? recoveryFromBlock(block) : null,
  };
}

export function runDraftToPrescription(draft: RunBuilderDraft): PrescriptionTargets {
  if (draft.kind === "workout" && draft.workout === "custom") {
    return { ...parsePrescription(draft.base), sessionRole: Object.hasOwn(draft.base, "sessionRole") ? draft.base.sessionRole : "workout", plannedSegments: draft.blocks.length ? draft.blocks : null };
  }
  const cleared: PrescriptionTargets = {
    prescription: draft.base.prescription,
    plannedDistance: null, plannedDistanceMax: null, plannedDistanceUnit: null,
    plannedDurationMinutes: null, plannedDurationMax: null, plannedPace: null,
    plannedRpe: null, plannedIntensity: null, plannedSegments: null,
    sessionRole: draft.kind,
  };
  const main = runBlockToSegment(draft.main,
    draft.kind !== "workout" ? "Main" : draft.workout === "hills" ? "Hills" : draft.workout === "tempo" ? "Tempo" : "Interval",
    draft.workout === "intervals" || draft.workout === "hills");
  if (draft.kind !== "workout") return {
    ...cleared, plannedDistance: main.distance, plannedDistanceUnit: main.distanceUnit,
    plannedDurationMinutes: main.durationMinutes, plannedPace: main.pace, plannedRpe: main.rpe,
  };
  return { ...cleared, plannedSegments: [
    ...(draft.warmup ? [runBlockToSegment(draft.warmup, "Warm-up")] : []), main,
    ...(draft.cooldown ? [runBlockToSegment(draft.cooldown, "Cool-down")] : []),
  ] };
}

function positive(raw: unknown) { return typeof raw === "string" && raw.trim() !== "" && Number.isFinite(Number(raw)) && Number(raw) > 0; }
function validateBlock(block: RunBlockDraft, prefix: string, repeated: boolean, errors: RunBuilderErrors) {
  if (!block || typeof block !== "object") { errors[prefix] = "Enter this block's targets."; return; }
  if (!positive(block.amount)) errors[`${prefix}.amount`] = "Enter a positive amount.";
  if (!(block.basis === "distance" ? ["mi", "km", "m"] : block.basis === "time" ? ["sec", "min"] : []).includes(block.unit)) errors[`${prefix}.unit`] = "Choose a unit.";
  if (!["none", "pace", "rpe"].includes(block.effort)) errors[`${prefix}.effort`] = "Choose an effort type.";
  if (block.effort === "pace" && (typeof block.pace !== "string" || !normalizePace(block.pace))) errors[`${prefix}.pace`] = "Choose a pace zone or enter a pace such as 8:30/mi.";
  if (block.effort === "rpe" && (!positive(block.rpe) || Number(block.rpe) > 10 || Number(block.rpe) < 1)) errors[`${prefix}.rpe`] = "RPE must be between 1 and 10.";
  if (repeated) {
    if (!positive(block.repeat) || !Number.isInteger(Number(block.repeat))) errors[`${prefix}.repeat`] = "Enter a whole number of repetitions, at least 1.";
    if (!["none", "full", "distance", "time"].includes(block.recovery)) errors[`${prefix}.recovery`] = "Choose a recovery type.";
    if (Number(block.repeat) > 1 && (block.recovery === "distance" || block.recovery === "time")) {
      if (!positive(block.recoveryAmount)) errors[`${prefix}.recoveryAmount`] = "Enter a positive recovery amount.";
      if (!(block.recovery === "distance" ? ["mi", "km", "m"] : ["sec", "min"]).includes(block.recoveryUnit)) errors[`${prefix}.recoveryUnit`] = "Choose a recovery unit.";
    }
  }
}
/** Shared validation runs before conversion, on both sides of the server action. */
export function validateRunDraft(draft: RunBuilderDraft): RunBuilderErrors {
  const errors: RunBuilderErrors = {};
  if (!draft || typeof draft !== "object" || !draft.kind || !Object.hasOwn(runKinds, draft.kind)) return { kind: "Choose a run type." };
  if (draft.kind === "workout" && (!draft.workout || !Object.hasOwn(workoutKinds, draft.workout))) return { workout: "Choose a workout type." };
  if (draft.kind === "workout" && draft.workout === "custom") {
    if (!Array.isArray(draft.blocks) || !draft.base || typeof draft.base !== "object") return { blocks: "Enter the workout blocks." };
    if (!draft.blocks.length && !draft.base.prescription && draft.base.plannedDistance == null && draft.base.plannedDurationMinutes == null) errors.blocks = "Add at least one block.";
    draft.blocks.forEach((seg, i) => {
      if (!seg || typeof seg.label !== "string" || !seg.label.trim()) { errors.blocks = `Block ${i + 1} needs a label.`; return; }
      const amounts = [seg.distance, seg.durationMinutes].filter((n) => n != null);
      if (!amounts.length || amounts.some((n) => !Number.isFinite(n) || n! <= 0)) errors.blocks = `Block ${i + 1} needs a positive distance or time.`;
      if (seg.distance != null && !["mi", "km", "m"].includes(seg.distanceUnit ?? "mi")) errors.blocks = `Block ${i + 1} needs a distance unit.`;
      if (seg.repeat != null && (!Number.isInteger(seg.repeat) || seg.repeat < 1)) errors.blocks = `Block ${i + 1} needs whole-number repetitions.`;
      if (seg.rpe != null && (!Number.isFinite(seg.rpe) || seg.rpe < 1 || seg.rpe > 10)) errors.blocks = `Block ${i + 1}: RPE must be between 1 and 10.`;
      if (seg.pace && !normalizePace(seg.pace)) errors.blocks = `Block ${i + 1} needs a valid pace.`;
      if (seg.recovery && seg.recovery.kind !== "full") {
        const rec = [seg.recovery.distance, seg.recovery.durationMinutes].filter((n) => n != null);
        if (!rec.length || rec.some((n) => !Number.isFinite(n) || n! <= 0)) errors.blocks = `Block ${i + 1} needs a positive recovery amount or full recovery.`;
        if (seg.recovery.distance != null && !["mi", "km", "m"].includes(seg.recovery.distanceUnit ?? "mi")) errors.blocks = `Block ${i + 1} needs a recovery distance unit.`;
      }
    });
    return errors;
  }
  validateBlock(draft.main, "main", draft.kind === "workout" && draft.workout !== "tempo", errors);
  if (draft.kind === "workout") {
    if (draft.warmup) validateBlock(draft.warmup, "warmup", false, errors);
    if (draft.cooldown) validateBlock(draft.cooldown, "cooldown", false, errors);
  }
  return errors;
}

function blockFromSegment(seg: PlannedRunSegment): RunBlockDraft {
  const time = seg.distance == null;
  const seconds = time && seg.durationMinutes != null && seg.durationMinutes < 1;
  const rec = seg.recovery;
  return {
    basis: time ? "time" : "distance",
    amount: String(time ? seconds ? seg.durationMinutes! * 60 : seg.durationMinutes ?? "" : seg.distance ?? ""),
    unit: time ? seconds ? "sec" : "min" : seg.distanceUnit ?? "mi",
    effort: seg.pace ? "pace" : seg.rpe != null ? "rpe" : "none", pace: seg.pace ?? "", rpe: String(seg.rpe ?? ""),
    repeat: String(seg.repeat ?? 1),
    recovery: rec?.kind === "full" ? "full" : rec?.distance != null ? "distance" : rec?.durationMinutes != null ? "time" : "none",
    recoveryAmount: String(rec?.distance ?? rec?.durationMinutes ?? ""), recoveryUnit: rec?.distance != null ? rec.distanceUnit ?? "mi" : "min",
  };
}
function simpleSegment(seg: PlannedRunSegment) {
  return (seg.distance == null || seg.durationMinutes == null) && !seg.notes && !seg.intensity && !(seg.pace && seg.rpe != null) && !seg.recovery?.label && !(seg.recovery?.distance != null && seg.recovery?.durationMinutes != null);
}
export function runDraftFromPrescription(raw: unknown): RunBuilderDraft {
  const base = parsePrescription(raw);
  const draft = emptyRunDraft();
  const segs = base.plannedSegments ?? [];
  const simpleRole = base.sessionRole === "easy" || base.sessionRole === "recovery" || base.sessionRole === "long";
  if (simpleRole && !segs.length && (base.plannedDistance != null || base.plannedDurationMinutes != null) && base.plannedDistanceMax == null && base.plannedDurationMax == null && !base.plannedIntensity && !(base.plannedDistance != null && base.plannedDurationMinutes != null) && !(base.plannedPace && base.plannedRpe != null)) {
    return { ...draft, kind: base.sessionRole as RunKind, base,
      main: blockFromSegment({ label: "Main", distance: base.plannedDistance ?? null, distanceUnit: base.plannedDistanceUnit ?? null,
        durationMinutes: base.plannedDurationMinutes ?? null, intensity: null, pace: base.plannedPace, rpe: base.plannedRpe }) };
  }
  const main = segs.filter((s) => s.label !== "Warm-up" && s.label !== "Cool-down");
  const recognized = main[0]?.label === "Hills" ? "hills" : main[0]?.label === "Tempo" ? "tempo" : main[0]?.label === "Interval" ? "intervals" : null;
  const warmup = segs.find((s) => s.label === "Warm-up");
  const cooldown = segs.find((s) => s.label === "Cool-down");
  const ordered = [warmup, main[0], cooldown].filter(Boolean);
  const simpleOrder = segs.length === ordered.length && segs.every((s, i) => s === ordered[i]);
  const hasSessionTargets = base.plannedDistance != null || base.plannedDurationMinutes != null || base.plannedPace != null || base.plannedRpe != null || base.plannedIntensity;
  if (recognized && main.length === 1 && simpleOrder && segs.every(simpleSegment) && !hasSessionTargets && base.sessionRole === "workout" &&
    segs.filter((s) => s !== main[0]).every((s) => !s.repeat && !s.recovery) &&
    (recognized !== "tempo" || (!main[0].repeat && !main[0].recovery))) {
    return { ...draft, kind: "workout", workout: recognized, base, main: blockFromSegment(main[0]),
      warmup: warmup ? blockFromSegment(warmup) : null,
      cooldown: cooldown ? blockFromSegment(cooldown) : null };
  }
  return { ...draft, kind: "workout", workout: "custom", blocks: segs, base };
}
export function suggestedRunTitle(draft: RunBuilderDraft): string {
  if (!draft.kind) return "Run";
  if (draft.kind !== "workout") return `${runKinds[draft.kind]} · ${draft.main.amount} ${draft.main.unit}`;
  if (draft.workout === "custom") return "Run workout";
  return formatRunSegment(runBlockToSegment(draft.main, draft.workout === "hills" ? "Hills" : draft.workout === "tempo" ? "Tempo" : "Intervals", draft.workout !== "tempo"));
}
