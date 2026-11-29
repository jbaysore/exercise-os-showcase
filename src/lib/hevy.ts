import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { externalActivities } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import {
  createStrengthWorkout,
  type StrengthExerciseInput,
} from "@/lib/workouts";

export type HevySet = {
  type?: string;
  weight_kg?: number | null;
  reps?: number | null;
  distance_meters?: number | null;
  duration_seconds?: number | null;
  rpe?: number | null;
};

export type HevyExercise = {
  title?: string;
  index?: number;
  notes?: string;
  sets?: HevySet[];
};

export type HevyWorkoutPayload = {
  id?: string;
  title?: string;
  start_time?: string;
  end_time?: string;
  description?: string;
  exercises?: HevyExercise[];
  [key: string]: unknown;
};

function kgToLb(kg: number | null | undefined) {
  if (kg == null || Number.isNaN(kg)) return null;
  return Math.round(kg * 2.2046226218 * 10) / 10;
}

export function parseHevyExportJson(text: string): HevyWorkoutPayload[] {
  const data = JSON.parse(text) as unknown;
  if (Array.isArray(data)) return data as HevyWorkoutPayload[];
  if (
    data &&
    typeof data === "object" &&
    Array.isArray((data as { workouts?: unknown }).workouts)
  ) {
    return (data as { workouts: HevyWorkoutPayload[] }).workouts;
  }
  if (data && typeof data === "object" && "exercises" in (data as object)) {
    return [data as HevyWorkoutPayload];
  }
  throw new Error(
    "Unrecognized Hevy JSON. Expected a workout, { workouts: [] }, or an array.",
  );
}

function toExercises(payload: HevyWorkoutPayload): StrengthExerciseInput[] {
  const exercises = payload.exercises ?? [];
  return exercises.map((ex, index) => {
    const sets = (ex.sets ?? [])
      .filter((s) => (s.reps ?? 0) > 0 || (s.weight_kg ?? 0) > 0)
      .map((s, i) => ({
        setNumber: i + 1,
        reps: Number(s.reps ?? 0),
        weight: kgToLb(s.weight_kg ?? null),
        weightUnit: "lb",
        notes: s.rpe != null ? `RPE ${s.rpe}` : null,
      }));
    return {
      name: (ex.title || `Exercise ${index + 1}`).trim(),
      setupNotes: ex.notes || null,
      section: "main" as const,
      sets: sets.length
        ? sets
        : [{ setNumber: 1, reps: 0, weight: null, weightUnit: "lb", notes: "empty set from export" }],
    };
  });
}

export function importHevyWorkout(payload: HevyWorkoutPayload) {
  const db = getDb();
  const externalId = String(
    payload.id ??
      `${payload.title ?? "hevy"}-${payload.start_time ?? Date.now()}`,
  );

  const existing = db
    .select()
    .from(externalActivities)
    .where(
      and(
        eq(externalActivities.source, "hevy"),
        eq(externalActivities.externalId, externalId),
      ),
    )
    .get();
  if (existing) {
    return { status: "duplicate" as const, row: existing };
  }

  const startedAt = payload.start_time || new Date().toISOString();
  const exercises = toExercises(payload);
  let workoutId: number | null = null;
  let importStatus = "stored_only";

  if (exercises.some((e) => e.sets.some((s) => s.reps > 0))) {
    const bundle = createStrengthWorkout({
      startedAt,
      notes:
        [payload.title ? `Hevy: ${payload.title}` : "Imported from Hevy", payload.description]
          .filter(Boolean)
          .join("\n") || null,
      source: "hevy",
      exercises,
    });
    workoutId = bundle?.workout.id ?? null;
    importStatus = "imported";
  }

  const row = db
    .insert(externalActivities)
    .values({
      source: "hevy",
      externalId,
      name: payload.title ?? null,
      activityType: "strength",
      startedAt,
      rawJson: JSON.stringify(payload),
      workoutId,
      importStatus,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "hevy.import",
    entityType: "external_activity",
    entityId: externalId,
    summary: `Hevy import ${externalId} (${importStatus})`,
    metadataJson: JSON.stringify({ workoutId, importStatus }),
  });

  return { status: importStatus as "imported" | "stored_only", row };
}

export function importHevyList(payloads: HevyWorkoutPayload[]) {
  const results = payloads.map((p) => {
    try {
      return importHevyWorkout(p);
    } catch (e) {
      return {
        status: "error" as const,
        error: e instanceof Error ? e.message : "failed",
      };
    }
  });
  return {
    imported: results.filter((r) => r.status === "imported").length,
    storedOnly: results.filter((r) => r.status === "stored_only").length,
    duplicates: results.filter((r) => r.status === "duplicate").length,
    errors: results.filter((r) => r.status === "error").length,
    results,
  };
}
