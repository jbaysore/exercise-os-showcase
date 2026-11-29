import { and, desc, eq, gte, inArray, lt, type AnyColumn } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  circuitBlocks,
  circuitExercises,
  cycleWorkouts,
  equipment,
  runWorkouts,
  shoes,
  softWorkouts,
  strengthExercises,
  swimWorkouts,
  walkWorkouts,
  workoutEquipment,
  workouts,
  type WorkoutType,
} from "@/lib/db/schema";
import { workoutTypeLabel } from "@/lib/workouts";
import { listCustomWorkoutTypes } from "@/lib/custom-workout-types";
import { customWorkoutTypeKey } from "@/lib/workout-type-keys";
import { formatMiles } from "@/lib/distance";
import { addDays } from "@/lib/daily-window";

export type ActivitySort =
  | "date_desc"
  | "date_asc"
  | "duration_desc"
  | "duration_asc"
  | "distance_desc"
  | "distance_asc";

export type ActivityHistoryFilters = {
  query?: string;
  from?: string;
  to?: string;
  types?: WorkoutType[];
  sources?: string[];
  planned?: "all" | "planned" | "unplanned";
  location?: string;
  minDurationMinutes?: number | null;
  maxDurationMinutes?: number | null;
  minDistanceMiles?: number | null;
  maxDistanceMiles?: number | null;
  exercise?: string;
  equipment?: string;
  intensity?: string;
  subtype?: string;
  notes?: "all" | "with" | "without";
  sort?: ActivitySort;
};

export type ActivitySummary = {
  id: number;
  type: WorkoutType;
  typeLabel: string;
  startedAt: string;
  date: string;
  location: string | null;
  notes: string | null;
  source: string;
  planSessionId: number | null;
  title: string | null;
  subtype: string | null;
  intensity: string | null;
  durationSeconds: number | null;
  distanceMiles: number | null;
  distanceMeters: number | null;
  exerciseNames: string[];
  equipmentNames: string[];
  shoeName: string | null;
  detailText: string;
  hasNotes: boolean;
  searchText: string;
};

function byWorkoutId<T extends { workoutId: number }>(rows: T[]) {
  return new Map(rows.map((row) => [row.workoutId, row]));
}

function pushGrouped(map: Map<number, string[]>, id: number, value: string) {
  const values = map.get(id) ?? [];
  if (!values.includes(value)) values.push(value);
  map.set(id, values);
}

function nonEmptyJsonText(value: string | null | undefined) {
  if (!value || value === "{}" || value === "[]") return "";
  try {
    const parsed = JSON.parse(value) as unknown;
    if (typeof parsed === "object" && parsed !== null) {
      return Object.values(parsed as Record<string, unknown>)
        .flatMap((item) =>
          typeof item === "object" && item !== null
            ? Object.values(item as Record<string, unknown>)
            : [item],
        )
        .filter((item) => item != null)
        .join(" ");
    }
  } catch {
    return value;
  }
  return value;
}

export function listActivitySummaries(range?: { from: string; to: string }): ActivitySummary[] {
  const db = getDb();
  const workoutRows = db
    .select()
    .from(workouts)
    .where(range ? and(gte(workouts.startedAt, range.from), lt(workouts.startedAt, addDays(range.to, 1))) : undefined)
    .orderBy(desc(workouts.startedAt), desc(workouts.id))
    .all();
  if (!workoutRows.length) return [];
  const workoutIds = workoutRows.map((workout) => workout.id);
  const inRange = (column: AnyColumn) => range ? inArray(column, workoutIds) : undefined;
  const runs = byWorkoutId(db.select().from(runWorkouts).where(inRange(runWorkouts.workoutId)).all());
  const cycles = byWorkoutId(db.select().from(cycleWorkouts).where(inRange(cycleWorkouts.workoutId)).all());
  const walks = byWorkoutId(db.select().from(walkWorkouts).where(inRange(walkWorkouts.workoutId)).all());
  const swims = byWorkoutId(db.select().from(swimWorkouts).where(inRange(swimWorkouts.workoutId)).all());
  const soft = byWorkoutId(db.select().from(softWorkouts).where(inRange(softWorkouts.workoutId)).all());
  // A circuit workout's time and name come from its blocks; a strength
  // session with a circuit part keeps its own (unrecorded) duration.
  const circuitByWorkout = new Map<number, { name: string | null; durationSeconds: number | null }>();
  for (const block of db
    .select()
    .from(circuitBlocks)
    .where(inRange(circuitBlocks.workoutId))
    .orderBy(circuitBlocks.sortOrder)
    .all()) {
    const prev = circuitByWorkout.get(block.workoutId);
    circuitByWorkout.set(block.workoutId, {
      name: prev ? prev.name : block.name,
      durationSeconds:
        prev?.durationSeconds != null || block.durationSeconds != null
          ? (prev?.durationSeconds ?? 0) + (block.durationSeconds ?? 0)
          : null,
    });
  }
  const customTypeLabels = new Map<WorkoutType, string>(
    listCustomWorkoutTypes(true).map((definition) => [
      customWorkoutTypeKey(definition.slug),
      definition.name,
    ]),
  );
  const shoeNames = new Map(
    db.select().from(shoes).all().map((shoe) => [shoe.id, shoe.name]),
  );

  const exercisesByWorkout = new Map<number, string[]>();
  for (const exercise of db.select().from(strengthExercises).where(inRange(strengthExercises.workoutId)).all()) {
    pushGrouped(exercisesByWorkout, exercise.workoutId, exercise.name);
  }
  for (const exercise of db
    .select()
    .from(circuitExercises)
    .where(inRange(circuitExercises.workoutId))
    .orderBy(circuitExercises.sortOrder)
    .all()) {
    pushGrouped(exercisesByWorkout, exercise.workoutId, exercise.name);
  }

  const equipmentByWorkout = new Map<number, string[]>();
  const attachedEquipment = db
    .select({
      workoutId: workoutEquipment.workoutId,
      name: equipment.name,
    })
    .from(workoutEquipment)
    .innerJoin(equipment, eq(workoutEquipment.equipmentId, equipment.id))
    .where(inRange(workoutEquipment.workoutId))
    .all();
  for (const item of attachedEquipment) {
    pushGrouped(equipmentByWorkout, item.workoutId, item.name);
  }

  return workoutRows.map((workout) => {
    const run = runs.get(workout.id);
    const cycle = cycles.get(workout.id);
    const walk = walks.get(workout.id);
    const swim = swims.get(workout.id);
    const softActivity = soft.get(workout.id);
    const circuit =
      workout.type === "circuit" ? circuitByWorkout.get(workout.id) : undefined;
    const exerciseNames = exercisesByWorkout.get(workout.id) ?? [];
    const equipmentNames = equipmentByWorkout.get(workout.id) ?? [];
    const shoeId = run?.shoeId ?? walk?.shoeId ?? null;
    const shoeName = shoeId ? (shoeNames.get(shoeId) ?? null) : null;
    const subtype =
      run?.runType ??
      cycle?.cycleType ??
      walk?.terrain ??
      swim?.swimType ??
      null;
    const intensity = softActivity?.intensity ?? null;
    const durationSeconds =
      run?.durationSeconds ??
      cycle?.durationSeconds ??
      walk?.durationSeconds ??
      swim?.durationSeconds ??
      softActivity?.durationSeconds ??
      circuit?.durationSeconds ??
      null;
    const distanceMeters = swim?.distanceMeters ?? null;
    const distanceMiles =
      run?.distanceMiles ??
      cycle?.distanceMiles ??
      walk?.distanceMiles ??
      (distanceMeters != null ? distanceMeters / 1609.344 : null);
    const title = softActivity?.activityName ?? circuit?.name ?? subtype;
    const detailText = [
      run?.warmupNotes,
      run?.cooldownNotes,
      run?.stretching,
      run?.company,
      run?.insoleNotes,
      cycle?.bikeNotes,
      walk?.company,
      swim?.notes,
      nonEmptyJsonText(softActivity?.detailJson),
    ]
      .filter(Boolean)
      .join(" ");
    const typeLabel =
      customTypeLabels.get(workout.type) ?? workoutTypeLabel(workout.type);
    const searchText = [
      workout.type,
      typeLabel,
      workout.location,
      workout.notes,
      workout.source,
      title,
      subtype,
      intensity,
      detailText,
      ...exerciseNames,
      ...equipmentNames,
      shoeName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase();

    return {
      id: workout.id,
      type: workout.type,
      typeLabel,
      startedAt: workout.startedAt,
      date: workout.startedAt.slice(0, 10),
      location: workout.location,
      notes: workout.notes,
      source: workout.source,
      planSessionId: workout.planSessionId,
      title,
      subtype,
      intensity,
      durationSeconds,
      distanceMiles,
      distanceMeters,
      exerciseNames,
      equipmentNames,
      shoeName,
      detailText,
      hasNotes: Boolean(workout.notes || detailText),
      searchText,
    };
  });
}

function includesText(value: string | null | undefined, query: string | undefined) {
  if (!query?.trim()) return true;
  return (value ?? "").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
}

function finite(value: number | null | undefined) {
  return value != null && Number.isFinite(value);
}

export function filterActivitySummaries(
  activities: ActivitySummary[],
  filters: ActivityHistoryFilters,
) {
  const queryTokens = (filters.query ?? "")
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const minDuration = finite(filters.minDurationMinutes)
    ? Number(filters.minDurationMinutes) * 60
    : null;
  const maxDuration = finite(filters.maxDurationMinutes)
    ? Number(filters.maxDurationMinutes) * 60
    : null;

  const filtered = activities.filter((activity) => {
    if (queryTokens.some((token) => !activity.searchText.includes(token))) return false;
    if (filters.from && activity.date < filters.from) return false;
    if (filters.to && activity.date > filters.to) return false;
    if (filters.types?.length && !filters.types.includes(activity.type)) return false;
    if (filters.sources?.length && !filters.sources.includes(activity.source)) return false;
    if (filters.planned === "planned" && activity.planSessionId == null) return false;
    if (filters.planned === "unplanned" && activity.planSessionId != null) return false;
    if (!includesText(activity.location, filters.location)) return false;
    if (
      minDuration != null &&
      (activity.durationSeconds == null || activity.durationSeconds < minDuration)
    ) {
      return false;
    }
    if (
      maxDuration != null &&
      (activity.durationSeconds == null || activity.durationSeconds > maxDuration)
    ) {
      return false;
    }
    if (
      finite(filters.minDistanceMiles) &&
      (activity.distanceMiles == null ||
        activity.distanceMiles < Number(filters.minDistanceMiles))
    ) {
      return false;
    }
    if (
      finite(filters.maxDistanceMiles) &&
      (activity.distanceMiles == null ||
        activity.distanceMiles > Number(filters.maxDistanceMiles))
    ) {
      return false;
    }
    if (
      filters.exercise?.trim() &&
      !activity.exerciseNames.some((name) => includesText(name, filters.exercise))
    ) {
      return false;
    }
    if (filters.equipment?.trim()) {
      const names = [...activity.equipmentNames, activity.shoeName ?? ""];
      if (!names.some((name) => includesText(name, filters.equipment))) return false;
    }
    if (!includesText(activity.intensity, filters.intensity)) return false;
    if (!includesText(activity.subtype, filters.subtype)) return false;
    if (filters.notes === "with" && !activity.hasNotes) return false;
    if (filters.notes === "without" && activity.hasNotes) return false;
    return true;
  });

  const sort = filters.sort ?? "date_desc";
  return filtered.sort((a, b) => {
    if (sort === "date_asc") return a.startedAt.localeCompare(b.startedAt) || a.id - b.id;
    if (sort === "duration_desc" || sort === "duration_asc") {
      if (a.durationSeconds == null) return b.durationSeconds == null ? 0 : 1;
      if (b.durationSeconds == null) return -1;
      const direction = sort === "duration_desc" ? -1 : 1;
      return direction * (a.durationSeconds - b.durationSeconds);
    }
    if (sort === "distance_desc" || sort === "distance_asc") {
      if (a.distanceMiles == null) return b.distanceMiles == null ? 0 : 1;
      if (b.distanceMiles == null) return -1;
      const direction = sort === "distance_desc" ? -1 : 1;
      return direction * (a.distanceMiles - b.distanceMiles);
    }
    return b.startedAt.localeCompare(a.startedAt) || b.id - a.id;
  });
}

export function formatActivityDuration(seconds: number | null) {
  if (seconds == null) return null;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${remaining ? `${remaining}s` : ""}`.trim();
  return `${remaining}s`;
}

export function formatActivityDistance(activity: ActivitySummary) {
  if (activity.distanceMeters != null) {
    return activity.distanceMeters >= 1000
      ? `${(activity.distanceMeters / 1000).toFixed(2)} km`
      : `${Math.round(activity.distanceMeters)} m`;
  }
  return activity.distanceMiles != null
    ? formatMiles(activity.distanceMiles)
    : null;
}

export function uniqueActivityOptions(activities: ActivitySummary[]) {
  const unique = (values: Array<string | null>) =>
    [...new Set(values.filter((value): value is string => Boolean(value?.trim())))]
      .sort((a, b) => a.localeCompare(b));
  return {
    sources: unique(activities.map((activity) => activity.source)),
    locations: unique(activities.map((activity) => activity.location)),
    exercises: unique(activities.flatMap((activity) => activity.exerciseNames)),
    equipment: unique(
      activities.flatMap((activity) => [
        ...activity.equipmentNames,
        activity.shoeName,
      ]),
    ),
    intensities: unique(activities.map((activity) => activity.intensity)),
    subtypes: unique(activities.map((activity) => activity.subtype)),
  };
}
