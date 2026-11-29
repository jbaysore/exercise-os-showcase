import type {
  CustomWorkoutType,
  WorkoutType,
} from "@/lib/db/schema";

export const CUSTOM_WORKOUT_TYPE_PREFIX = "custom:";

export function customWorkoutTypeKey(slug: string): CustomWorkoutType {
  return `${CUSTOM_WORKOUT_TYPE_PREFIX}${slug}`;
}

export function isCustomWorkoutType(
  value: unknown,
): value is CustomWorkoutType {
  return (
    typeof value === "string" &&
    value.startsWith(CUSTOM_WORKOUT_TYPE_PREFIX) &&
    value.length > CUSTOM_WORKOUT_TYPE_PREFIX.length
  );
}

export function customWorkoutTypeSlug(value: CustomWorkoutType) {
  return value.slice(CUSTOM_WORKOUT_TYPE_PREFIX.length);
}

export function customWorkoutTypeFallbackLabel(type: WorkoutType) {
  if (!isCustomWorkoutType(type)) return null;
  return customWorkoutTypeSlug(type)
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
