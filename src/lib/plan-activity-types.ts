import { workoutTypes, type WorkoutType } from "@/lib/db/schema";
import { workoutTypeLabel } from "@/lib/workouts";
import { listCustomWorkoutTypes } from "@/lib/custom-workout-types";
import { customWorkoutTypeKey } from "@/lib/workout-type-keys";

export type PlanActivityOption = { value: string; label: string };

/**
 * A retest is scheduled from the progress-check panel, never chosen here — it
 * produces a measurement rather than a workout, so it stays out of the list of
 * things you can plan as a session.
 */
export const RETEST_ACTIVITY_TYPE = "check";

/**
 * Plan-only types: a rest day is part of the week but never logged; a
 * cross-training slot is completed by any of several workout types.
 */
export const REST_ACTIVITY_TYPE = "rest";
export const CROSS_ACTIVITY_TYPE = "cross";

/** What counts as cross-training when a slot names no modalities. */
export const DEFAULT_CROSS_MODALITIES = ["cycle", "swim", "walk", "mobility", "other"];

/**
 * Everything you can plan: the nine built-in workout types plus whatever
 * custom types are active. Planning used to offer run / strength / other only,
 * which left swims, rides, walks, and golf rounds unplannable even though they
 * log fine.
 */
export function planActivityOptions(): PlanActivityOption[] {
  const builtIn = workoutTypes.map((type) => ({
    value: type,
    label: workoutTypeLabel(type as WorkoutType),
  }));
  const custom = listCustomWorkoutTypes().map((row) => ({
    value: customWorkoutTypeKey(row.slug),
    label: row.name,
  }));
  return [
    ...builtIn,
    ...custom,
    { value: CROSS_ACTIVITY_TYPE, label: "Cross-train" },
    { value: REST_ACTIVITY_TYPE, label: "Rest" },
  ];
}

/** Workout types that complete a cross-training slot. */
export function crossModalitiesFor(detail: { crossModalities?: string[] | null }) {
  return detail.crossModalities?.length
    ? detail.crossModalities
    : DEFAULT_CROSS_MODALITIES;
}

/** Label for a stored activity type, falling back to the raw value. */
export function planActivityLabel(
  value: string,
  options: PlanActivityOption[],
) {
  if (value === RETEST_ACTIVITY_TYPE) return "Retest";
  if (value === REST_ACTIVITY_TYPE) return "Rest";
  if (value === CROSS_ACTIVITY_TYPE) return "Cross-train";
  return options.find((option) => option.value === value)?.label ?? value;
}

/**
 * Sensible first pick when planning a session for a goal of this kind.
 * Matches the built-in week templates' primary modality; the user can still
 * change every session.
 */
export function defaultActivityTypeForGoalKind(kind: string | null | undefined) {
  switch (kind) {
    case "race":
      return "run";
    case "strength":
      return "strength";
    case "body_comp":
      return "strength";
    case "consistency":
      return "run";
    case "rehab":
      return "mobility";
    case "maintenance":
      return "run";
    case "sport":
    case "skill":
      return "other";
    case "other":
    default:
      return "other";
  }
}

/**
 * Where "log this session" should point, or null when no entry form can carry
 * the link back to the plan. Golf has a form but does not accept
 * `planSessionId`, and swim has no manual form at all (it arrives by import) —
 * both are still plannable, but sending you to a form that would quietly log
 * an unlinked workout is worse than saying so.
 */
export function logHrefForActivity(
  activityType: string,
  sessionId: number,
): string | null {
  const query = `planSessionId=${sessionId}`;
  switch (activityType) {
    case "strength":
      return `/workouts/new/strength?${query}`;
    case "run":
      return `/workouts/new/run?${query}`;
    case "cycle":
      return `/workouts/new/cycle?${query}`;
    case "walk":
      return `/workouts/new/walk?${query}`;
    case "calisthenics":
      return `/workouts/new/calisthenics?${query}`;
    case "circuit":
      return `/workouts/new/circuit?${query}`;
    case "mobility":
    case "other":
      return `/workouts/new/soft?${query}&type=${activityType}`;
    case "golf":
    case "swim":
    case RETEST_ACTIVITY_TYPE:
    case REST_ACTIVITY_TYPE:
    case CROSS_ACTIVITY_TYPE:
      return null;
    default:
      // Custom types all share the soft form, which locks onto the type key.
      return `/workouts/new/soft?${query}&type=${encodeURIComponent(activityType)}`;
  }
}
