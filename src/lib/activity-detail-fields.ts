import { asc, eq, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/lib/audit";
import { getDb } from "@/lib/db";
import {
  activityDetailFieldPreferences,
  workouts,
  workoutTypes,
  type BuiltInWorkoutType,
  type GarminActivity,
  type WorkoutType,
} from "@/lib/db/schema";
import { isCustomWorkoutType } from "@/lib/workout-type-keys";
import {
  decideGarminActivityType,
  GARMIN_CSV_COLUMNS,
  normalizeGarminCsvHeader,
} from "@/lib/garmin-csv";

export type ActivityDetailField = { label: string; value: string };

const COMMON_CORE_FIELDS = ["Activity Type", "Date", "Title", "Time"];

const DEFAULT_CORE_FIELDS: Record<BuiltInWorkoutType, readonly string[]> = {
  strength: [...COMMON_CORE_FIELDS, "Calories", "Avg HR", "Max HR"],
  run: [
    ...COMMON_CORE_FIELDS,
    "Distance",
    "Avg HR",
    "Avg Pace",
    "Total Ascent",
  ],
  cycle: [
    ...COMMON_CORE_FIELDS,
    "Distance",
    "Avg HR",
    "Total Ascent",
    "Avg Power",
  ],
  walk: [...COMMON_CORE_FIELDS, "Distance", "Steps", "Avg HR"],
  swim: [...COMMON_CORE_FIELDS, "Distance", "Avg HR", "Avg Pace"],
  calisthenics: [...COMMON_CORE_FIELDS, "Calories", "Avg HR", "Max HR"],
  // A round is mostly walking, so the same fields a walk cares about.
  golf: [...COMMON_CORE_FIELDS, "Distance", "Steps", "Calories", "Avg HR"],
  circuit: [...COMMON_CORE_FIELDS, "Calories", "Avg HR", "Max HR"],
  mobility: [...COMMON_CORE_FIELDS, "Calories", "Avg HR"],
  other: [...COMMON_CORE_FIELDS, "Distance", "Calories", "Avg HR"],
};

function fieldKey(label: string) {
  return normalizeGarminCsvHeader(label);
}

function defaultCoreKeys(type: WorkoutType) {
  const builtInType = isCustomWorkoutType(type) ? "other" : type;
  return new Set(DEFAULT_CORE_FIELDS[builtInType].map(fieldKey));
}

function validWorkoutType(value: unknown): value is WorkoutType {
  return (
    workoutTypes.includes(value as BuiltInWorkoutType) ||
    isCustomWorkoutType(value)
  );
}

export function activityDetailFieldSettings(type: WorkoutType) {
  const overrides = new Map(
    getDb()
      .select()
      .from(activityDetailFieldPreferences)
      .where(eq(activityDetailFieldPreferences.workoutType, type))
      .orderBy(asc(activityDetailFieldPreferences.id))
      .all()
      .map((row) => [row.fieldKey, row.prominence]),
  );
  const defaults = defaultCoreKeys(type);
  return GARMIN_CSV_COLUMNS.map((label) => {
    const key = fieldKey(label);
    return {
      label,
      prominence: overrides.get(key) ?? (defaults.has(key) ? "core" : "auxiliary"),
    } as const;
  });
}

export function saveActivityDetailFieldSettings(
  type: WorkoutType,
  coreLabels: string[],
) {
  const allowed = new Map(GARMIN_CSV_COLUMNS.map((label) => [fieldKey(label), label]));
  const coreKeys = new Set(
    coreLabels.map(fieldKey).filter((key) => allowed.has(key)),
  );
  const db = getDb();
  db.transaction((tx) => {
    for (const key of allowed.keys()) {
      tx.insert(activityDetailFieldPreferences)
        .values({
          workoutType: type,
          fieldKey: key,
          prominence: coreKeys.has(key) ? "core" : "auxiliary",
        })
        .onConflictDoUpdate({
          target: [
            activityDetailFieldPreferences.workoutType,
            activityDetailFieldPreferences.fieldKey,
          ],
          set: {
            prominence: coreKeys.has(key) ? "core" : "auxiliary",
            updatedAt: sql`(datetime('now'))`,
          },
        })
        .run();
    }
  });
  recordAuditEvent({
    action: "settings.activity_detail_fields_update",
    entityType: "workout_type",
    entityId: type,
    summary: `Updated activity detail fields for ${type}`,
    metadataJson: JSON.stringify({ coreFields: [...coreKeys] }),
  });
}

function isBlank(value: string) {
  const normalized = value.trim().toLowerCase();
  return (
    normalized === "" ||
    normalized === "--" ||
    normalized === "\u2014" ||
    normalized === "null"
  );
}

export function groupActivityDetailFields(
  type: WorkoutType,
  fields: ActivityDetailField[],
) {
  const settings = activityDetailFieldSettings(type);
  const supplied = new Map(fields.map((field) => [fieldKey(field.label), field]));
  const knownKeys = new Set(settings.map((setting) => fieldKey(setting.label)));
  const core = settings
    .filter((setting) => setting.prominence === "core")
    .map((setting) =>
      supplied.get(fieldKey(setting.label)) ?? {
        label: setting.label,
        value: "\u2014",
      },
    );
  const auxiliary = [
    ...settings
      .filter((setting) => setting.prominence === "auxiliary")
      .map((setting) => supplied.get(fieldKey(setting.label)))
      .filter((field): field is ActivityDetailField => Boolean(field)),
    ...fields.filter((field) => !knownKeys.has(fieldKey(field.label))),
  ].filter((field) => !isBlank(field.value));
  return { core, auxiliary };
}

export function resolveGarminActivityWorkoutType(
  activity: GarminActivity,
): WorkoutType {
  if (activity.workoutId != null) {
    const linked = getDb()
      .select({ type: workouts.type })
      .from(workouts)
      .where(eq(workouts.id, activity.workoutId))
      .get();
    if (linked && validWorkoutType(linked.type)) return linked.type;
  }

  try {
    const raw = JSON.parse(activity.rawJson) as Record<string, unknown>;
    for (const value of [
      raw.resolvedWorkoutType,
      raw.workoutType,
      raw.suggestedWorkoutType,
    ]) {
      if (validWorkoutType(value)) return value;
    }
  } catch {
    // Fall through to the Garmin type resolver.
  }

  const decision = decideGarminActivityType(activity.activityType ?? "");
  return decision.status === "auto" ? decision.workoutType : decision.suggested;
}

/** Used by smoke tests to confirm settings are persisted per workout type. */
export function countActivityDetailFieldPreferences(type: WorkoutType) {
  const row = getDb()
    .select({ count: sql<number>`count(*)` })
    .from(activityDetailFieldPreferences)
    .where(eq(activityDetailFieldPreferences.workoutType, type))
    .get();
  return Number(row?.count ?? 0);
}
