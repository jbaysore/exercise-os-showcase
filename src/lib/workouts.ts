import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  circuitBlocks,
  circuitExercises,
  cycleWorkouts,
  golfHoles,
  golfRounds,
  runWorkouts,
  softWorkouts,
  strengthExercises,
  strengthSets,
  swimWorkouts,
  walkWorkouts,
  workoutEquipment,
  workouts,
  type CustomWorkoutType,
  type WorkoutType,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { syncWorkoutEquipment } from "@/lib/equipment";
import {
  customWorkoutTypeFallbackLabel,
  isCustomWorkoutType,
} from "@/lib/workout-type-keys";
import { getCustomWorkoutType } from "@/lib/custom-workout-types";
import { summarizeHoles } from "@/lib/golf";
import { circuitDurationSeconds, repsToJson } from "@/lib/circuit";

export type SoftWorkoutType = "mobility" | "other" | CustomWorkoutType;

export type StrengthExerciseInput = {
  name: string;
  setupNotes?: string | null;
  /** Rest between sets, in seconds. */
  restSeconds?: number | null;
  section?: "warmup" | "main" | "cooldown";
  /** Position in the session, shared with circuit blocks. */
  sortOrder?: number;
  sets: Array<{
    setNumber: number;
    reps: number;
    weight?: number | null;
    weightUnit?: string;
    notes?: string | null;
  }>;
};

export type RunDetailsInput = {
  distanceMiles?: number | null;
  durationSeconds?: number | null;
  stoppages?: unknown[];
  runType?: string | null;
  warmupNotes?: string | null;
  cooldownNotes?: string | null;
  stretching?: string | null;
  shoeId?: number | null;
  insoleNotes?: string | null;
  company?: string | null;
  avgHr?: number | null;
  maxHr?: number | null;
  elevationFt?: number | null;
  calories?: number | null;
  aerobicTrainingEffect?: number | null;
  avgCadence?: number | null;
  /** Z1–Z5 seconds JSON or already-stringified. */
  hrZoneSecondsJson?: string | null;
  mileSplitsJson?: string | null;
};

export type CycleDetailsInput = {
  distanceMiles?: number | null;
  durationSeconds?: number | null;
  elevationFt?: number | null;
  cycleType?: string | null;
  avgPower?: number | null;
  avgHr?: number | null;
  bikeNotes?: string | null;
};

export type WalkDetailsInput = {
  distanceMiles?: number | null;
  durationSeconds?: number | null;
  steps?: number | null;
  terrain?: string | null;
  shoeId?: number | null;
  company?: string | null;
};

export type SwimDetailsInput = {
  distanceMeters?: number | null;
  durationSeconds?: number | null;
  swimType?: string | null;
  avgHr?: number | null;
  poolLength?: string | null;
  notes?: string | null;
};

export type GolfHoleInput = {
  holeNumber: number;
  par?: number | null;
  strokes?: number | null;
  putts?: number | null;
  fairwayHit?: boolean | null;
  greenInRegulation?: boolean | null;
  penalties?: number | null;
  notes?: string | null;
};

export type GolfDetailsInput = {
  courseName: string;
  tees?: string | null;
  holesPlayed?: number;
  transport?: string | null;
  durationSeconds?: number | null;
  distanceMiles?: number | null;
  weather?: string | null;
  /** Round-level totals, used when no hole detail is entered. */
  coursePar?: number | null;
  totalScore?: number | null;
  totalPutts?: number | null;
  fairwaysHit?: number | null;
  fairwayAttempts?: number | null;
  greensInRegulation?: number | null;
  penalties?: number | null;
  holes?: GolfHoleInput[];
};

export type CircuitExerciseInput = {
  name: string;
  weight?: number | null;
  weightUnit?: string;
  /** Reps per round, index 0 = round 1; null for a round not counted. */
  reps?: Array<number | null>;
  notes?: string | null;
};

export type CircuitDetailsInput = {
  name?: string | null;
  /** Position in the session, shared with strength exercises. */
  sortOrder?: number;
  section?: "warmup" | "main" | "cooldown";
  workSeconds: number;
  restSeconds: number;
  rounds: number;
  roundsCompleted?: number | null;
  roundRestSeconds?: number;
  /** Actual elapsed time; derived from the clock when omitted. */
  durationSeconds?: number | null;
  exercises: CircuitExerciseInput[];
};

export type SoftDetailsInput = {
  activityName?: string | null;
  durationSeconds?: number | null;
  intensity?: string | null;
  detail?: Record<string, unknown>;
};

export function listWorkouts(limit = 100) {
  const db = getDb();
  return db
    .select()
    .from(workouts)
    .orderBy(desc(workouts.startedAt), desc(workouts.id))
    .limit(limit)
    .all();
}

function getWorkoutBundleBase(id: number) {
  const db = getDb();
  const workout = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!workout) return null;

  const equipmentIds = db
    .select()
    .from(workoutEquipment)
    .where(eq(workoutEquipment.workoutId, id))
    .all()
    .map((e) => e.equipmentId);

  if (workout.type === "strength" || workout.type === "calisthenics") {
    const exercises = db
      .select()
      .from(strengthExercises)
      .where(eq(strengthExercises.workoutId, id))
      .all();
    const withSets = exercises.map((ex) => ({
      ...ex,
      sets: db
        .select()
        .from(strengthSets)
        .where(eq(strengthSets.exerciseId, ex.id))
        .all(),
    }));
    return {
      workout,
      strength: withSets,
      run: null,
      cycle: null,
      walk: null,
      swim: null,
      golf: null,
      soft: null,
      equipmentIds,
    };
  }

  if (workout.type === "run") {
    const run = db
      .select()
      .from(runWorkouts)
      .where(eq(runWorkouts.workoutId, id))
      .get();
    return {
      workout,
      strength: null,
      run,
      cycle: null,
      walk: null,
      swim: null,
      golf: null,
      soft: null,
      equipmentIds,
    };
  }

  if (workout.type === "cycle") {
    const cycle = db
      .select()
      .from(cycleWorkouts)
      .where(eq(cycleWorkouts.workoutId, id))
      .get();
    return {
      workout,
      strength: null,
      run: null,
      cycle,
      walk: null,
      swim: null,
      golf: null,
      soft: null,
      equipmentIds,
    };
  }

  if (workout.type === "walk") {
    const walk = db
      .select()
      .from(walkWorkouts)
      .where(eq(walkWorkouts.workoutId, id))
      .get();
    return {
      workout,
      strength: null,
      run: null,
      cycle: null,
      walk,
      swim: null,
      golf: null,
      soft: null,
      equipmentIds,
    };
  }

  if (workout.type === "swim") {
    const swim = db
      .select()
      .from(swimWorkouts)
      .where(eq(swimWorkouts.workoutId, id))
      .get();
    return {
      workout,
      strength: null,
      run: null,
      cycle: null,
      walk: null,
      swim,
      golf: null,
      soft: null,
      equipmentIds,
    };
  }

  if (workout.type === "golf") {
    const round = db
      .select()
      .from(golfRounds)
      .where(eq(golfRounds.workoutId, id))
      .get();
    const holes = db
      .select()
      .from(golfHoles)
      .where(eq(golfHoles.workoutId, id))
      .orderBy(asc(golfHoles.holeNumber))
      .all();
    return {
      workout,
      strength: null,
      run: null,
      cycle: null,
      walk: null,
      swim: null,
      golf: round ? { ...round, holes } : null,
      soft: null,
      equipmentIds,
    };
  }

  if (workout.type === "circuit") {
    return {
      workout,
      strength: null,
      run: null,
      cycle: null,
      walk: null,
      swim: null,
      golf: null,
      soft: null,
      equipmentIds,
    };
  }

  const soft = db
    .select()
    .from(softWorkouts)
    .where(eq(softWorkouts.workoutId, id))
    .get();
  return {
    workout,
    strength: null,
    run: null,
    cycle: null,
    walk: null,
    swim: null,
    golf: null,
    soft,
    equipmentIds,
  };
}

/** A workout's circuit blocks in session order, each with its stations. */
export function listCircuitBlocks(workoutId: number) {
  const db = getDb();
  const blocks = db
    .select()
    .from(circuitBlocks)
    .where(eq(circuitBlocks.workoutId, workoutId))
    .orderBy(asc(circuitBlocks.sortOrder), asc(circuitBlocks.id))
    .all();
  return blocks.map((block) => ({
    ...block,
    exercises: db
      .select()
      .from(circuitExercises)
      .where(eq(circuitExercises.blockId, block.id))
      .orderBy(asc(circuitExercises.sortOrder), asc(circuitExercises.id))
      .all(),
  }));
}

export type CircuitBlockWithStations = ReturnType<typeof listCircuitBlocks>[number];

/**
 * A workout with its type's detail. `circuits` holds every circuit block —
 * the whole of a circuit workout, or the circuit parts of a strength or
 * calisthenics session — and `circuit` is the single block of a circuit
 * workout.
 */
export function getWorkoutBundle(id: number) {
  const base = getWorkoutBundleBase(id);
  if (!base) return null;
  const circuits = listCircuitBlocks(id);
  return {
    ...base,
    circuits,
    circuit: base.workout.type === "circuit" ? (circuits[0] ?? null) : null,
  };
}

export function createStrengthWorkout(input: {
  type?: "strength" | "calisthenics";
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  garminActivityId?: string | null;
  exercises: StrengthExerciseInput[];
  /** Circuit parts of the session, placed among the exercises by `sortOrder`. */
  circuits?: CircuitDetailsInput[];
  equipmentIds?: number[];
}) {
  const db = getDb();
  const workout = db
    .insert(workouts)
    .values({
      type: input.type ?? "strength",
      startedAt: input.startedAt,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
      source: input.source ?? "manual",
      garminActivityId: input.garminActivityId ?? null,
    })
    .returning()
    .get();

  input.exercises.forEach((ex, index) => {
    const exercise = db
      .insert(strengthExercises)
      .values({
        workoutId: workout.id,
        name: ex.name.trim(),
        setupNotes: ex.setupNotes?.trim() || null,
        restSeconds:
          ex.restSeconds != null && Number.isFinite(ex.restSeconds)
            ? Math.round(ex.restSeconds)
            : null,
        section: ex.section ?? "main",
        sortOrder: ex.sortOrder ?? index,
      })
      .returning()
      .get();

    for (const set of ex.sets) {
      db.insert(strengthSets)
        .values({
          exerciseId: exercise.id,
          setNumber: set.setNumber,
          reps: set.reps,
          weight: set.weight ?? null,
          weightUnit: set.weightUnit ?? "lb",
          notes: set.notes?.trim() || null,
        })
        .run();
    }
  });
  writeSessionCircuits(workout.id, input.circuits, input.exercises.length);

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged ${input.type === "calisthenics" ? "calisthenics" : "strength"} workout at ${workout.startedAt}`,
    metadataJson: JSON.stringify({
      planSessionId: workout.planSessionId,
      exerciseCount: input.exercises.length,
      circuitCount: input.circuits?.filter((c) => c.exercises.length).length ?? 0,
    }),
  });

  return getWorkoutBundle(workout.id);
}

export function createRunWorkout(input: {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  garminActivityId?: string | null;
  run: RunDetailsInput;
  equipmentIds?: number[];
}) {
  const db = getDb();
  const workout = db
    .insert(workouts)
    .values({
      type: "run",
      startedAt: input.startedAt,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
      source: input.source ?? "manual",
      garminActivityId: input.garminActivityId ?? null,
    })
    .returning()
    .get();

  db.insert(runWorkouts)
    .values({
      workoutId: workout.id,
      distanceMiles: input.run.distanceMiles ?? null,
      durationSeconds: input.run.durationSeconds ?? null,
      stoppagesJson: JSON.stringify(input.run.stoppages ?? []),
      runType: input.run.runType?.trim() || null,
      warmupNotes: input.run.warmupNotes?.trim() || null,
      cooldownNotes: input.run.cooldownNotes?.trim() || null,
      stretching: input.run.stretching?.trim() || null,
      shoeId: input.run.shoeId ?? null,
      insoleNotes: input.run.insoleNotes?.trim() || null,
      company: input.run.company?.trim() || null,
      avgHr: input.run.avgHr ?? null,
      maxHr: input.run.maxHr ?? null,
      elevationFt: input.run.elevationFt ?? null,
      calories: input.run.calories ?? null,
      aerobicTrainingEffect: input.run.aerobicTrainingEffect ?? null,
      avgCadence: input.run.avgCadence ?? null,
      hrZoneSecondsJson: input.run.hrZoneSecondsJson?.trim() || null,
      mileSplitsJson: input.run.mileSplitsJson?.trim() || null,
    })
    .run();

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged run at ${workout.startedAt}`,
    metadataJson: JSON.stringify({
      planSessionId: workout.planSessionId,
      distanceMiles: input.run.distanceMiles,
      shoeId: input.run.shoeId,
    }),
  });

  return getWorkoutBundle(workout.id);
}

export function createCycleWorkout(input: {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  garminActivityId?: string | null;
  cycle: CycleDetailsInput;
  equipmentIds?: number[];
}) {
  const db = getDb();
  const workout = db
    .insert(workouts)
    .values({
      type: "cycle",
      startedAt: input.startedAt,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
      source: input.source ?? "manual",
      garminActivityId: input.garminActivityId ?? null,
    })
    .returning()
    .get();

  db.insert(cycleWorkouts)
    .values({
      workoutId: workout.id,
      distanceMiles: input.cycle.distanceMiles ?? null,
      durationSeconds: input.cycle.durationSeconds ?? null,
      elevationFt: input.cycle.elevationFt ?? null,
      cycleType: input.cycle.cycleType?.trim() || null,
      avgPower: input.cycle.avgPower ?? null,
      avgHr: input.cycle.avgHr ?? null,
      bikeNotes: input.cycle.bikeNotes?.trim() || null,
    })
    .run();

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged cycle workout at ${workout.startedAt}`,
  });

  return getWorkoutBundle(workout.id);
}

export function createWalkWorkout(input: {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  garminActivityId?: string | null;
  walk: WalkDetailsInput;
  equipmentIds?: number[];
}) {
  const db = getDb();
  const workout = db
    .insert(workouts)
    .values({
      type: "walk",
      startedAt: input.startedAt,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
      source: input.source ?? "manual",
      garminActivityId: input.garminActivityId ?? null,
    })
    .returning()
    .get();

  db.insert(walkWorkouts)
    .values({
      workoutId: workout.id,
      distanceMiles: input.walk.distanceMiles ?? null,
      durationSeconds: input.walk.durationSeconds ?? null,
      steps: input.walk.steps ?? null,
      terrain: input.walk.terrain?.trim() || null,
      shoeId: input.walk.shoeId ?? null,
      company: input.walk.company?.trim() || null,
    })
    .run();

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged walk at ${workout.startedAt}`,
    metadataJson: JSON.stringify({
      planSessionId: workout.planSessionId,
      distanceMiles: input.walk.distanceMiles,
      steps: input.walk.steps,
    }),
  });

  return getWorkoutBundle(workout.id);
}

export function createSwimWorkout(input: {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  garminActivityId?: string | null;
  swim: SwimDetailsInput;
  equipmentIds?: number[];
}) {
  const db = getDb();
  const workout = db
    .insert(workouts)
    .values({
      type: "swim",
      startedAt: input.startedAt,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
      source: input.source ?? "manual",
      garminActivityId: input.garminActivityId ?? null,
    })
    .returning()
    .get();

  db.insert(swimWorkouts)
    .values({
      workoutId: workout.id,
      distanceMeters: input.swim.distanceMeters ?? null,
      durationSeconds: input.swim.durationSeconds ?? null,
      swimType: input.swim.swimType?.trim() || null,
      avgHr: input.swim.avgHr ?? null,
      poolLength: input.swim.poolLength?.trim() || null,
      notes: input.swim.notes?.trim() || null,
    })
    .run();

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged swim at ${workout.startedAt}`,
    metadataJson: JSON.stringify({
      distanceMeters: input.swim.distanceMeters,
      swimType: input.swim.swimType,
    }),
  });

  return getWorkoutBundle(workout.id);
}

/**
 * Log a round of golf.
 *
 * When hole-by-hole detail is supplied it is the source of truth and the
 * round totals are derived from it, so the card and the header can never
 * disagree. A round entered as headline numbers only is still complete.
 */
export function createGolfWorkout(input: {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  garminActivityId?: string | null;
  golf: GolfDetailsInput;
  equipmentIds?: number[];
}) {
  const db = getDb();
  const holes = (input.golf.holes ?? []).filter(
    (hole) => Number.isInteger(hole.holeNumber) && hole.holeNumber > 0,
  );
  const derived = holes.length ? summarizeHoles(holes) : null;

  const workout = db
    .insert(workouts)
    .values({
      type: "golf",
      startedAt: input.startedAt,
      location: input.location?.trim() || input.golf.courseName.trim() || null,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
      source: input.source ?? "manual",
      garminActivityId: input.garminActivityId ?? null,
    })
    .returning()
    .get();

  db.insert(golfRounds)
    .values({
      workoutId: workout.id,
      courseName: input.golf.courseName.trim(),
      tees: input.golf.tees?.trim() || null,
      holesPlayed: input.golf.holesPlayed ?? (holes.length || 18),
      transport: input.golf.transport?.trim() || null,
      durationSeconds: input.golf.durationSeconds ?? null,
      distanceMiles: input.golf.distanceMiles ?? null,
      weather: input.golf.weather?.trim() || null,
      coursePar: derived?.coursePar ?? input.golf.coursePar ?? null,
      totalScore: derived?.totalScore ?? input.golf.totalScore ?? null,
      totalPutts: derived?.totalPutts ?? input.golf.totalPutts ?? null,
      fairwaysHit: derived?.fairwaysHit ?? input.golf.fairwaysHit ?? null,
      fairwayAttempts:
        derived?.fairwayAttempts ?? input.golf.fairwayAttempts ?? null,
      greensInRegulation:
        derived?.greensInRegulation ?? input.golf.greensInRegulation ?? null,
      penalties: derived?.penalties ?? input.golf.penalties ?? null,
    })
    .run();

  for (const hole of holes) {
    db.insert(golfHoles)
      .values({
        workoutId: workout.id,
        holeNumber: hole.holeNumber,
        par: hole.par ?? null,
        strokes: hole.strokes ?? null,
        putts: hole.putts ?? null,
        fairwayHit: hole.fairwayHit ?? null,
        greenInRegulation: hole.greenInRegulation ?? null,
        penalties: hole.penalties ?? null,
        notes: hole.notes?.trim() || null,
      })
      .run();
  }

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged golf at ${input.golf.courseName.trim()} on ${workout.startedAt}`,
    metadataJson: JSON.stringify({
      holesPlayed: input.golf.holesPlayed,
      totalScore: derived?.totalScore ?? input.golf.totalScore ?? null,
      holesRecorded: holes.length,
    }),
  });

  return getWorkoutBundle(workout.id);
}

/**
 * Recent circuits, newest first, one entry per distinct circuit (same name
 * and stations) — the ones worth offering as "do this one again". Includes
 * circuits run as part of a strength or calisthenics session.
 */
export function listRecentCircuits(limit = 6) {
  const db = getDb();
  const rows = db
    .select({ workout: workouts, block: circuitBlocks })
    .from(circuitBlocks)
    .innerJoin(workouts, eq(circuitBlocks.workoutId, workouts.id))
    .orderBy(desc(workouts.startedAt), desc(workouts.id), asc(circuitBlocks.sortOrder))
    .limit(50)
    .all();
  const seen = new Set<string>();
  const out: Array<{
    blockId: number;
    workoutId: number;
    startedAt: string;
    name: string | null;
    stations: string[];
  }> = [];
  for (const row of rows) {
    const stations = db
      .select({ name: circuitExercises.name })
      .from(circuitExercises)
      .where(eq(circuitExercises.blockId, row.block.id))
      .orderBy(asc(circuitExercises.sortOrder), asc(circuitExercises.id))
      .all()
      .map((ex) => ex.name);
    const key = JSON.stringify([
      row.block.name?.toLowerCase() ?? "",
      stations.map((n) => n.toLowerCase()),
    ]);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      blockId: row.block.id,
      workoutId: row.workout.id,
      startedAt: row.workout.startedAt,
      name: row.block.name,
      stations,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** One block by id, for "do this circuit again". */
export function getCircuitBlock(blockId: number) {
  const db = getDb();
  const block = db.select().from(circuitBlocks).where(eq(circuitBlocks.id, blockId)).get();
  if (!block) return null;
  return listCircuitBlocks(block.workoutId).find((b) => b.id === blockId) ?? null;
}

/** Stored duration: what was entered, else what the clock says it took. */
function circuitDuration(input: CircuitDetailsInput) {
  if (input.durationSeconds != null && input.durationSeconds > 0) {
    return Math.round(input.durationSeconds);
  }
  const seconds = circuitDurationSeconds(
    {
      stationCount: input.exercises.length,
      rounds: input.rounds,
      workSeconds: input.workSeconds,
      restSeconds: input.restSeconds,
      roundRestSeconds: input.roundRestSeconds ?? 0,
    },
    input.roundsCompleted,
  );
  return seconds || null;
}

function writeCircuitBlock(
  workoutId: number,
  input: CircuitDetailsInput,
  fallbackSortOrder: number,
) {
  const db = getDb();
  const rounds = Math.max(1, Math.round(input.rounds));
  const roundsCompleted =
    input.roundsCompleted != null && input.roundsCompleted < rounds
      ? Math.max(0, Math.round(input.roundsCompleted))
      : null;
  const block = db
    .insert(circuitBlocks)
    .values({
      workoutId,
      sortOrder: input.sortOrder ?? fallbackSortOrder,
      section: input.section ?? "main",
      name: input.name?.trim() || null,
      workSeconds: Math.round(input.workSeconds),
      restSeconds: Math.max(0, Math.round(input.restSeconds)),
      rounds,
      roundsCompleted,
      roundRestSeconds: Math.max(0, Math.round(input.roundRestSeconds ?? 0)),
      durationSeconds: circuitDuration({ ...input, rounds, roundsCompleted }),
    })
    .returning()
    .get();
  input.exercises.forEach((ex, index) => {
    db.insert(circuitExercises)
      .values({
        workoutId,
        blockId: block.id,
        sortOrder: index,
        name: ex.name.trim(),
        weight: ex.weight ?? null,
        weightUnit: ex.weightUnit ?? "lb",
        repsJson: repsToJson((ex.reps ?? []).slice(0, rounds)),
        notes: ex.notes?.trim() || null,
      })
      .run();
  });
}

function clearCircuitBlocks(workoutId: number) {
  const db = getDb();
  db.delete(circuitExercises).where(eq(circuitExercises.workoutId, workoutId)).run();
  db.delete(circuitBlocks).where(eq(circuitBlocks.workoutId, workoutId)).run();
}

/** Circuit blocks inside a strength session, after its exercises by default. */
function writeSessionCircuits(
  workoutId: number,
  circuits: CircuitDetailsInput[] | undefined,
  exerciseCount: number,
) {
  (circuits ?? [])
    .filter((c) => c.exercises.length)
    .forEach((circuit, index) => writeCircuitBlock(workoutId, circuit, exerciseCount + index));
}

/**
 * Log a circuit: stations worked in rotation on a fixed on/off clock.
 */
export function createCircuitWorkout(input: {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  circuit: CircuitDetailsInput;
  equipmentIds?: number[];
}) {
  const db = getDb();
  const workout = db.transaction(() => {
    const row = db
      .insert(workouts)
      .values({
        type: "circuit",
        startedAt: input.startedAt,
        location: input.location?.trim() || null,
        notes: input.notes?.trim() || null,
        planSessionId: input.planSessionId ?? null,
        source: input.source ?? "manual",
      })
      .returning()
      .get();
    writeCircuitBlock(row.id, input.circuit, 0);
    return row;
  });

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged circuit${
      input.circuit.name?.trim() ? ` "${input.circuit.name.trim()}"` : ""
    } on ${workout.startedAt}`,
    metadataJson: JSON.stringify({
      stations: input.circuit.exercises.length,
      rounds: input.circuit.rounds,
      roundsCompleted: input.circuit.roundsCompleted ?? null,
      workSeconds: input.circuit.workSeconds,
      restSeconds: input.circuit.restSeconds,
    }),
  });

  return getWorkoutBundle(workout.id);
}

export function updateCircuitWorkout(
  id: number,
  input: {
    startedAt: string;
    location?: string | null;
    notes?: string | null;
    circuit: CircuitDetailsInput;
    equipmentIds?: number[];
  },
) {
  const db = getDb();
  const existing = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!existing || existing.type !== "circuit") {
    throw new Error("Circuit workout not found");
  }

  db.transaction(() => {
    updateWorkoutMeta(id, {
      startedAt: input.startedAt,
      location: input.location,
      notes: input.notes,
    });
    clearCircuitBlocks(id);
    writeCircuitBlock(id, input.circuit, 0);
  });

  if (input.equipmentIds !== undefined) {
    syncWorkoutEquipment(id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.update",
    entityType: "workout",
    entityId: String(id),
    summary: `Updated circuit workout ${id}`,
  });
  return getWorkoutBundle(id);
}

export function createSoftWorkout(input: {
  type: SoftWorkoutType;
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  planSessionId?: number | null;
  source?: string;
  garminActivityId?: string | null;
  soft: SoftDetailsInput;
  equipmentIds?: number[];
}) {
  const db = getDb();
  const workout = db
    .insert(workouts)
    .values({
      type: input.type,
      startedAt: input.startedAt,
      location: input.location?.trim() || null,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
      source: input.source ?? "manual",
      garminActivityId: input.garminActivityId ?? null,
    })
    .returning()
    .get();

  db.insert(softWorkouts)
    .values({
      workoutId: workout.id,
      activityName: input.soft.activityName?.trim() || null,
      durationSeconds: input.soft.durationSeconds ?? null,
      intensity: input.soft.intensity?.trim() || null,
      detailJson: JSON.stringify(input.soft.detail ?? {}),
    })
    .run();

  if (input.equipmentIds?.length) {
    syncWorkoutEquipment(workout.id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.create",
    entityType: "workout",
    entityId: String(workout.id),
    summary: `Logged ${input.type} session at ${workout.startedAt}`,
  });

  return getWorkoutBundle(workout.id);
}

export function deleteWorkout(id: number) {
  const db = getDb();
  const existing = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!existing) return null;
  db.delete(workouts).where(eq(workouts.id, id)).run();
  recordAuditEvent({
    action: "workout.delete",
    entityType: "workout",
    entityId: String(id),
    summary: `Deleted ${existing.type} workout from ${existing.startedAt}`,
    metadataJson: JSON.stringify({ type: existing.type, source: existing.source }),
  });
  return existing;
}

export function updateWorkoutMeta(
  id: number,
  input: {
    startedAt?: string;
    location?: string | null;
    notes?: string | null;
    planSessionId?: number | null;
  },
) {
  const db = getDb();
  const patch: Record<string, unknown> = {
    updatedAt: sql`(datetime('now'))`,
  };
  if (input.startedAt !== undefined) patch.startedAt = input.startedAt;
  if (input.location !== undefined) patch.location = input.location?.trim() || null;
  if (input.notes !== undefined) patch.notes = input.notes?.trim() || null;
  if (input.planSessionId !== undefined) patch.planSessionId = input.planSessionId;

  db.update(workouts).set(patch).where(eq(workouts.id, id)).run();
}

export function updateStrengthWorkout(
  id: number,
  input: {
    startedAt: string;
    location?: string | null;
    notes?: string | null;
    exercises: StrengthExerciseInput[];
    /** Replaces the session's circuit blocks; omit to leave them as they are. */
    circuits?: CircuitDetailsInput[];
    equipmentIds?: number[];
  },
) {
  const db = getDb();
  const existing = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!existing || (existing.type !== "strength" && existing.type !== "calisthenics")) {
    throw new Error("Strength workout not found");
  }

  updateWorkoutMeta(id, {
    startedAt: input.startedAt,
    location: input.location,
    notes: input.notes,
  });

  const oldExercises = db
    .select()
    .from(strengthExercises)
    .where(eq(strengthExercises.workoutId, id))
    .all();
  for (const ex of oldExercises) {
    db.delete(strengthSets).where(eq(strengthSets.exerciseId, ex.id)).run();
  }
  db.delete(strengthExercises).where(eq(strengthExercises.workoutId, id)).run();

  input.exercises.forEach((ex, index) => {
    const exercise = db
      .insert(strengthExercises)
      .values({
        workoutId: id,
        name: ex.name.trim(),
        setupNotes: ex.setupNotes?.trim() || null,
        restSeconds:
          ex.restSeconds != null && Number.isFinite(ex.restSeconds)
            ? Math.round(ex.restSeconds)
            : null,
        section: ex.section ?? "main",
        sortOrder: ex.sortOrder ?? index,
      })
      .returning()
      .get();
    for (const set of ex.sets) {
      db.insert(strengthSets)
        .values({
          exerciseId: exercise.id,
          setNumber: set.setNumber,
          reps: set.reps,
          weight: set.weight ?? null,
          weightUnit: set.weightUnit ?? "lb",
          notes: set.notes?.trim() || null,
        })
        .run();
    }
  });
  if (input.circuits !== undefined) {
    clearCircuitBlocks(id);
    writeSessionCircuits(id, input.circuits, input.exercises.length);
  }

  if (input.equipmentIds !== undefined) {
    syncWorkoutEquipment(id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.update",
    entityType: "workout",
    entityId: String(id),
    summary: `Updated ${existing.type} workout ${id}`,
  });
  return getWorkoutBundle(id);
}

export function updateRunWorkout(
  id: number,
  input: {
    startedAt: string;
    location?: string | null;
    notes?: string | null;
    run: RunDetailsInput;
    equipmentIds?: number[];
  },
) {
  const db = getDb();
  const existing = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!existing || existing.type !== "run") throw new Error("Run not found");

  updateWorkoutMeta(id, {
    startedAt: input.startedAt,
    location: input.location,
    notes: input.notes,
  });

  const existingRun = db
    .select()
    .from(runWorkouts)
    .where(eq(runWorkouts.workoutId, id))
    .get();

  const runValues = {
    distanceMiles: input.run.distanceMiles ?? null,
    durationSeconds: input.run.durationSeconds ?? null,
    stoppagesJson: JSON.stringify(input.run.stoppages ?? []),
    runType: input.run.runType?.trim() || null,
    warmupNotes: input.run.warmupNotes?.trim() || null,
    cooldownNotes: input.run.cooldownNotes?.trim() || null,
    stretching: input.run.stretching?.trim() || null,
    shoeId: input.run.shoeId ?? null,
    insoleNotes: input.run.insoleNotes?.trim() || null,
    company: input.run.company?.trim() || null,
    avgHr: input.run.avgHr ?? null,
    maxHr: input.run.maxHr ?? null,
    elevationFt: input.run.elevationFt ?? null,
    calories: input.run.calories ?? null,
    aerobicTrainingEffect: input.run.aerobicTrainingEffect ?? null,
    avgCadence: input.run.avgCadence ?? null,
    hrZoneSecondsJson: input.run.hrZoneSecondsJson?.trim() || null,
    mileSplitsJson: input.run.mileSplitsJson?.trim() || null,
  };

  if (existingRun) {
    db.update(runWorkouts).set(runValues).where(eq(runWorkouts.workoutId, id)).run();
  } else {
    db.insert(runWorkouts).values({ workoutId: id, ...runValues }).run();
  }

  if (input.equipmentIds !== undefined) {
    syncWorkoutEquipment(id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.update",
    entityType: "workout",
    entityId: String(id),
    summary: `Updated run workout ${id}`,
  });
  return getWorkoutBundle(id);
}

export function updateCycleWorkout(
  id: number,
  input: {
    startedAt: string;
    location?: string | null;
    notes?: string | null;
    cycle: CycleDetailsInput;
    equipmentIds?: number[];
  },
) {
  const db = getDb();
  const existing = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!existing || existing.type !== "cycle") throw new Error("Cycle not found");

  updateWorkoutMeta(id, {
    startedAt: input.startedAt,
    location: input.location,
    notes: input.notes,
  });

  const existingCycle = db
    .select()
    .from(cycleWorkouts)
    .where(eq(cycleWorkouts.workoutId, id))
    .get();

  const cycleValues = {
    distanceMiles: input.cycle.distanceMiles ?? null,
    durationSeconds: input.cycle.durationSeconds ?? null,
    elevationFt: input.cycle.elevationFt ?? null,
    cycleType: input.cycle.cycleType?.trim() || null,
    avgPower: input.cycle.avgPower ?? null,
    avgHr: input.cycle.avgHr ?? null,
    bikeNotes: input.cycle.bikeNotes?.trim() || null,
  };

  if (existingCycle) {
    db.update(cycleWorkouts)
      .set(cycleValues)
      .where(eq(cycleWorkouts.workoutId, id))
      .run();
  } else {
    db.insert(cycleWorkouts).values({ workoutId: id, ...cycleValues }).run();
  }

  if (input.equipmentIds !== undefined) {
    syncWorkoutEquipment(id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.update",
    entityType: "workout",
    entityId: String(id),
    summary: `Updated cycle workout ${id}`,
  });
  return getWorkoutBundle(id);
}

export function updateWalkWorkout(
  id: number,
  input: {
    startedAt: string;
    location?: string | null;
    notes?: string | null;
    walk: WalkDetailsInput;
    equipmentIds?: number[];
  },
) {
  const db = getDb();
  const existing = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (!existing || existing.type !== "walk") throw new Error("Walk not found");

  updateWorkoutMeta(id, {
    startedAt: input.startedAt,
    location: input.location,
    notes: input.notes,
  });

  const existingWalk = db
    .select()
    .from(walkWorkouts)
    .where(eq(walkWorkouts.workoutId, id))
    .get();

  const walkValues = {
    distanceMiles: input.walk.distanceMiles ?? null,
    durationSeconds: input.walk.durationSeconds ?? null,
    steps: input.walk.steps ?? null,
    terrain: input.walk.terrain?.trim() || null,
    shoeId: input.walk.shoeId ?? null,
    company: input.walk.company?.trim() || null,
  };

  if (existingWalk) {
    db.update(walkWorkouts).set(walkValues).where(eq(walkWorkouts.workoutId, id)).run();
  } else {
    db.insert(walkWorkouts).values({ workoutId: id, ...walkValues }).run();
  }

  if (input.equipmentIds !== undefined) {
    syncWorkoutEquipment(id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.update",
    entityType: "workout",
    entityId: String(id),
    summary: `Updated walk workout ${id}`,
  });
  return getWorkoutBundle(id);
}

export function updateSoftWorkout(
  id: number,
  input: {
    startedAt: string;
    location?: string | null;
    notes?: string | null;
    soft: SoftDetailsInput;
    equipmentIds?: number[];
  },
) {
  const db = getDb();
  const existing = db.select().from(workouts).where(eq(workouts.id, id)).get();
  if (
    !existing ||
    (existing.type !== "mobility" &&
      existing.type !== "other" &&
      !isCustomWorkoutType(existing.type))
  ) {
    throw new Error("Session not found");
  }

  updateWorkoutMeta(id, {
    startedAt: input.startedAt,
    location: input.location,
    notes: input.notes,
  });

  const existingSoft = db
    .select()
    .from(softWorkouts)
    .where(eq(softWorkouts.workoutId, id))
    .get();

  const softValues = {
    activityName: input.soft.activityName?.trim() || null,
    durationSeconds: input.soft.durationSeconds ?? null,
    intensity: input.soft.intensity?.trim() || null,
    detailJson: JSON.stringify(input.soft.detail ?? {}),
  };

  if (existingSoft) {
    db.update(softWorkouts)
      .set(softValues)
      .where(eq(softWorkouts.workoutId, id))
      .run();
  } else {
    db.insert(softWorkouts).values({ workoutId: id, ...softValues }).run();
  }

  if (input.equipmentIds !== undefined) {
    syncWorkoutEquipment(id, input.equipmentIds);
  }

  recordAuditEvent({
    action: "workout.update",
    entityType: "workout",
    entityId: String(id),
    summary: `Updated ${existing.type} workout ${id}`,
  });
  return getWorkoutBundle(id);
}

export function touchWorkoutUpdated(id: number) {
  const db = getDb();
  db.update(workouts)
    .set({ updatedAt: sql`(datetime('now'))` })
    .where(eq(workouts.id, id))
    .run();
}

export function workoutTypeLabel(type: WorkoutType) {
  switch (type) {
    case "strength":
      return "Strength";
    case "run":
      return "Run";
    case "cycle":
      return "Cycle";
    case "walk":
      return "Walk";
    case "swim":
      return "Swim";
    case "calisthenics":
      return "Calisthenics";
    case "golf":
      return "Golf";
    case "circuit":
      return "Circuit";
    case "mobility":
      return "Mobility";
    case "other":
      return "Other";
    default:
      return (
        (isCustomWorkoutType(type) ? getCustomWorkoutType(type)?.name : null) ??
        customWorkoutTypeFallbackLabel(type) ??
        type
      );
  }
}
