import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";

/**
 * Append-only audit / history log.
 */
export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    occurredAt: text("occurred_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    summary: text("summary").notNull(),
    metadataJson: text("metadata_json"),
  },
  (table) => [
    index("audit_events_occurred_at_idx").on(table.occurredAt),
    index("audit_events_action_idx").on(table.action),
    index("audit_events_entity_idx").on(table.entityType, table.entityId),
  ],
);

export type AuditEvent = typeof auditEvents.$inferSelect;
export type NewAuditEvent = typeof auditEvents.$inferInsert;

/** Local user preferences that apply across providers and app surfaces. */
export const appPreferences = sqliteTable("app_preferences", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export type AppPreference = typeof appPreferences.$inferSelect;

/**
 * Append-only, hash-chained record of full-data export requests.
 * Database triggers reject UPDATE and DELETE operations.
 */
export const dataExportRequests = sqliteTable(
  "data_export_requests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    requestId: text("request_id").notNull(),
    requestedAt: text("requested_at").notNull(),
    clientIp: text("client_ip").notNull(),
    requestLocation: text("request_location").notNull(),
    forwardedFor: text("forwarded_for"),
    realIp: text("real_ip"),
    host: text("host"),
    origin: text("origin"),
    userAgent: text("user_agent"),
    referer: text("referer"),
    acceptLanguage: text("accept_language"),
    requestPath: text("request_path").notNull(),
    requestMethod: text("request_method").notNull(),
    serverMachineName: text("server_machine_name").notNull(),
    serverPlatform: text("server_platform").notNull(),
    serverArch: text("server_arch").notNull(),
    previousHash: text("previous_hash").notNull(),
    recordHash: text("record_hash").notNull(),
  },
  (table) => [
    uniqueIndex("data_export_requests_request_id_uidx").on(table.requestId),
    uniqueIndex("data_export_requests_record_hash_uidx").on(table.recordHash),
    index("data_export_requests_requested_at_idx").on(table.requestedAt),
  ],
);

export type DataExportRequest = typeof dataExportRequests.$inferSelect;

export const shoes = sqliteTable("shoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  brand: text("brand"),
  model: text("model"),
  insoleNotes: text("insole_notes"),
  /** Miles already on the shoe before Exercise OS tracking began. */
  initialMileageMiles: real("initial_mileage_miles").notNull().default(0),
  retired: integer("retired", { mode: "boolean" }).notNull().default(false),
  notes: text("notes"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export type Shoe = typeof shoes.$inferSelect;

export const goalKinds = [
  "race",
  "strength",
  "consistency",
  "body_comp",
  "rehab",
  "maintenance",
  "sport",
  "skill",
  "other",
] as const;
export type GoalKind = (typeof goalKinds)[number];

/** Ordered most to least important; the order drives goal sorting. */
export const goalPriorities = ["high", "medium", "low"] as const;
export type GoalPriority = (typeof goalPriorities)[number];

export const goalPriorityLabels: Record<GoalPriority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

export const goals = sqliteTable(
  "goals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    kind: text("kind").$type<GoalKind>().notNull(),
    status: text("status").notNull().default("active"), // active | paused | completed | abandoned
    startDate: text("start_date"), // YYYY-MM-DD
    endDate: text("end_date"), // YYYY-MM-DD — calendar spans through this
    priority: text("priority")
      .$type<GoalPriority>()
      .notNull()
      .default("medium"), // high | medium | low
    /** Structured fields that vary by kind (distance, target time, lift, etc.). */
    fieldsJson: text("fields_json").notNull().default("{}"),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("goals_status_idx").on(table.status),
    index("goals_end_date_idx").on(table.endDate),
  ],
);

export type Goal = typeof goals.$inferSelect;

/**
 * Ranked outcomes for one goal. Tier 0 ("A") is the primary/stretch target and
 * is required; each later tier is a fallback if A slips out of reach.
 */
export const goalTargets = sqliteTable(
  "goal_targets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    goalId: integer("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    /** 0-based rank; 0 renders as "A", 1 as "B", and so on. */
    tier: integer("tier").notNull().default(0),
    description: text("description").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("goal_targets_goal_id_idx").on(table.goalId),
    uniqueIndex("goal_targets_goal_tier_uidx").on(table.goalId, table.tier),
  ],
);

export type GoalTarget = typeof goalTargets.$inferSelect;

/** Whether a bigger number is better (reps, weight) or a smaller one is (times). */
export const progressDirections = ["higher", "lower"] as const;
export type ProgressDirection = (typeof progressDirections)[number];

/**
 * A repeatable measurement for a goal — "max push-ups in one set", "mile
 * time". The check belongs to the goal rather than a plan so its history
 * survives across training blocks; a plan just schedules when to retest.
 */
export const progressChecks = sqliteTable(
  "progress_checks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    goalId: integer("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    unit: text("unit"), // "reps", "lb", "min" — free text, shown after the value
    direction: text("direction")
      .$type<ProgressDirection>()
      .notNull()
      .default("higher"),
    /** Numeric finish line, when the goal has one. Progress is measured baseline → target. */
    targetValue: real("target_value"),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("progress_checks_goal_id_idx").on(table.goalId)],
);

export type ProgressCheck = typeof progressChecks.$inferSelect;

/** One retest of a check. The earliest result is the baseline; nothing is seeded. */
export const progressCheckResults = sqliteTable(
  "progress_check_results",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    checkId: integer("check_id")
      .notNull()
      .references(() => progressChecks.id, { onDelete: "cascade" }),
    measuredOn: text("measured_on").notNull(), // YYYY-MM-DD
    value: real("value").notNull(),
    notes: text("notes"),
    /**
     * The scheduled retest this result answers, when it was logged from one.
     * A retest counts as done because a result points at it — nothing derives
     * completion from dates. Set null on delete so removing a scheduled retest
     * never destroys the measurement it collected.
     */
    planSessionId: integer("plan_session_id").references(
      (): AnySQLiteColumn => planSessions.id,
      { onDelete: "set null" },
    ),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("progress_check_results_check_id_idx").on(table.checkId),
    index("progress_check_results_measured_on_idx").on(table.measuredOn),
  ],
);

export type ProgressCheckResult = typeof progressCheckResults.$inferSelect;

export const plans = sqliteTable(
  "plans",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    goalId: integer("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes"),
    /** active | archived — a finished block leaves the list without being deleted. */
    status: text("status").notNull().default("active"),
    /**
     * When set, the plan shows this many Monday-start weeks ending in the
     * week that contains blockEndDate, including empty weeks.
     */
    blockWeekCount: integer("block_week_count"),
    /** This block's end date, independent of the linked goal's end / race date. */
    blockEndDate: text("block_end_date"), // YYYY-MM-DD
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("plans_goal_id_idx").on(table.goalId)],
);

export type Plan = typeof plans.$inferSelect;

export const planSessions = sqliteTable(
  "plan_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    planId: integer("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    /**
     * Calendar day when pinned. Null means the session belongs to the week
     * but has no weekday yet.
     */
    scheduledDate: text("scheduled_date"), // YYYY-MM-DD; null = unplaced
    /** Monday of the training week this session belongs to. */
    weekStart: text("week_start").notNull(), // YYYY-MM-DD
    title: text("title").notNull(),
    activityType: text("activity_type").notNull().default("other"), // strength | run | check | other
    /** Fleshed-out prescription (exercises, run structure, etc.). */
    detailJson: text("detail_json").notNull().default("{}"),
    notes: text("notes"),
    /**
     * Set when this session is a scheduled retest of a progress check rather
     * than a training session — it produces a measurement, not a workout.
     */
    progressCheckId: integer("progress_check_id").references(
      () => progressChecks.id,
      { onDelete: "cascade" },
    ),
    /**
     * Training-block label for the session (Base / Build / Peak / Deload /
     * custom). A label only — not a separate blocks table.
     */
    phase: text("phase"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("plan_sessions_plan_id_idx").on(table.planId),
    index("plan_sessions_scheduled_date_idx").on(table.scheduledDate),
    index("plan_sessions_week_start_idx").on(table.weekStart),
  ],
);

export type PlanSession = typeof planSessions.$inferSelect;

/** A named week of sessions, reusable across plans. */
export const planTemplates = sqliteTable("plan_templates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  notes: text("notes"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export type PlanTemplate = typeof planTemplates.$inferSelect;

export const planTemplateSessions = sqliteTable(
  "plan_template_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    templateId: integer("template_id")
      .notNull()
      .references(() => planTemplates.id, { onDelete: "cascade" }),
    /**
     * Days from the template's Monday (0–6 typically). Null means an
     * unplaced slot — type and prescription without a weekday.
     */
    dayOffset: integer("day_offset"),
    title: text("title").notNull(),
    activityType: text("activity_type").notNull().default("other"),
    detailJson: text("detail_json").notNull().default("{}"),
    notes: text("notes"),
    phase: text("phase"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    index("plan_template_sessions_template_id_idx").on(table.templateId),
  ],
);

export type PlanTemplateSession = typeof planTemplateSessions.$inferSelect;

export const workoutTypes = [
  "strength",
  "run",
  "cycle",
  "walk",
  "swim",
  "calisthenics",
  "golf",
  "circuit",
  "mobility",
  "other",
] as const;
export type BuiltInWorkoutType = (typeof workoutTypes)[number];
export type CustomWorkoutType = `custom:${string}`;
export type WorkoutType = BuiltInWorkoutType | CustomWorkoutType;

/** User-defined workout types use the flexible soft_workouts detail model. */
export const customWorkoutTypes = sqliteTable(
  "custom_workout_types",
  {
    slug: text("slug").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    archived: integer("archived", { mode: "boolean" })
      .notNull()
      .default(false),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("custom_workout_types_name_uidx").on(table.name),
    index("custom_workout_types_archived_idx").on(table.archived),
  ],
);

export type CustomWorkoutTypeDefinition =
  typeof customWorkoutTypes.$inferSelect;

export const workouts = sqliteTable(
  "workouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    type: text("type").$type<WorkoutType>().notNull(),
    startedAt: text("started_at").notNull(), // ISO local-ish datetime string
    location: text("location"),
    notes: text("notes"),
    /** Linked planned session when this log completes a plan day. */
    planSessionId: integer("plan_session_id").references(() => planSessions.id, {
      onDelete: "set null",
    }),
    /** Garmin activity id when imported. */
    garminActivityId: text("garmin_activity_id"),
    source: text("source").notNull().default("manual"), // manual | garmin
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("workouts_type_idx").on(table.type),
    index("workouts_started_at_idx").on(table.startedAt),
    index("workouts_plan_session_id_idx").on(table.planSessionId),
    uniqueIndex("workouts_garmin_activity_id_uidx").on(table.garminActivityId),
  ],
);

export type Workout = typeof workouts.$inferSelect;

/**
 * "This workout is not that planned session" — remembered so a dismissed
 * match suggestion stays gone.
 */
export const planMatchDismissals = sqliteTable(
  "plan_match_dismissals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    planSessionId: integer("plan_session_id")
      .notNull()
      .references(() => planSessions.id, { onDelete: "cascade" }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("plan_match_dismissals_pair_uidx").on(
      table.workoutId,
      table.planSessionId,
    ),
  ],
);

export const strengthExercises = sqliteTable(
  "strength_exercises",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    setupNotes: text("setup_notes"),
    /** Rest between sets for this exercise, in seconds. */
    restSeconds: integer("rest_seconds"),
    section: text("section").notNull().default("main"), // warmup | main | cooldown
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("strength_exercises_workout_id_idx").on(table.workoutId)],
);

export type StrengthExercise = typeof strengthExercises.$inferSelect;

export const strengthSets = sqliteTable(
  "strength_sets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    exerciseId: integer("exercise_id")
      .notNull()
      .references(() => strengthExercises.id, { onDelete: "cascade" }),
    setNumber: integer("set_number").notNull(),
    reps: integer("reps").notNull(),
    weight: real("weight"),
    weightUnit: text("weight_unit").notNull().default("lb"),
    notes: text("notes"),
  },
  (table) => [index("strength_sets_exercise_id_idx").on(table.exerciseId)],
);

export type StrengthSet = typeof strengthSets.$inferSelect;

export const runWorkouts = sqliteTable(
  "run_workouts",
  {
    workoutId: integer("workout_id")
      .primaryKey()
      .references(() => workouts.id, { onDelete: "cascade" }),
    distanceMiles: real("distance_miles"),
    durationSeconds: integer("duration_seconds"),
    /** Freeform / structured stoppages (JSON array of notes or durations). */
    stoppagesJson: text("stoppages_json").notNull().default("[]"),
    runType: text("run_type"), // easy | threshold | long | interval | race | other
    warmupNotes: text("warmup_notes"),
    cooldownNotes: text("cooldown_notes"),
    stretching: text("stretching"), // none | yes | details
    shoeId: integer("shoe_id").references(() => shoes.id, {
      onDelete: "set null",
    }),
    insoleNotes: text("insole_notes"),
    company: text("company"),
    /** Measured session average HR (bpm). */
    avgHr: real("avg_hr"),
    /** Measured session max HR (bpm). */
    maxHr: real("max_hr"),
    elevationFt: real("elevation_ft"),
    calories: real("calories"),
    /** Garmin aerobic training effect number (e.g. 3.5), not the TEMPO label. */
    aerobicTrainingEffect: real("aerobic_training_effect"),
    /** Average running cadence (spm). */
    avgCadence: real("avg_cadence"),
    /**
     * Z1–Z5 seconds from Exercise OS %‑of‑max zones (user max HR).
     * Never Garmin's hrTimeInZone_* buckets.
     */
    hrZoneSecondsJson: text("hr_zone_seconds_json"),
    /** Ordered mile splits: [{ mile, durationSeconds }, …] when reliable. */
    mileSplitsJson: text("mile_splits_json"),
  },
  (table) => [index("run_workouts_shoe_id_idx").on(table.shoeId)],
);

export type RunWorkout = typeof runWorkouts.$inferSelect;

export const cycleWorkouts = sqliteTable(
  "cycle_workouts",
  {
    workoutId: integer("workout_id")
      .primaryKey()
      .references(() => workouts.id, { onDelete: "cascade" }),
    distanceMiles: real("distance_miles"),
    durationSeconds: integer("duration_seconds"),
    elevationFt: real("elevation_ft"),
    cycleType: text("cycle_type"), // road | indoor | gravel | mtb | commute | other
    avgPower: real("avg_power"),
    avgHr: real("avg_hr"),
    bikeNotes: text("bike_notes"),
  },
);

export type CycleWorkout = typeof cycleWorkouts.$inferSelect;

/** Walking sessions — first-class, distinct from runs. */
export const walkWorkouts = sqliteTable(
  "walk_workouts",
  {
    workoutId: integer("workout_id")
      .primaryKey()
      .references(() => workouts.id, { onDelete: "cascade" }),
    distanceMiles: real("distance_miles"),
    durationSeconds: integer("duration_seconds"),
    steps: integer("steps"),
    terrain: text("terrain"), // treadmill | trail | street | track | other
    shoeId: integer("shoe_id").references(() => shoes.id, {
      onDelete: "set null",
    }),
    company: text("company"),
  },
  (table) => [index("walk_workouts_shoe_id_idx").on(table.shoeId)],
);

export type WalkWorkout = typeof walkWorkouts.$inferSelect;

/**
 * A round of golf. Round-level fields are the scorecard header; the per-hole
 * rows in `golf_holes` are the scorecard itself. Totals are stored rather than
 * derived on read so a round entered as "shot 88, 32 putts" without hole detail
 * is still a complete record.
 */
export const golfRounds = sqliteTable(
  "golf_rounds",
  {
    workoutId: integer("workout_id")
      .primaryKey()
      .references(() => workouts.id, { onDelete: "cascade" }),
    courseName: text("course_name").notNull(),
    tees: text("tees"),
    holesPlayed: integer("holes_played").notNull().default(18),
    /** walked | riding | mixed — the difference between a hike and a cart ride. */
    transport: text("transport"),
    durationSeconds: integer("duration_seconds"),
    /** Distance walked, when known. Golf is training load, not just a score. */
    distanceMiles: real("distance_miles"),
    coursePar: integer("course_par"),
    totalScore: integer("total_score"),
    totalPutts: integer("total_putts"),
    fairwaysHit: integer("fairways_hit"),
    /** Driving holes faced — par 3s don't count against fairway percentage. */
    fairwayAttempts: integer("fairway_attempts"),
    greensInRegulation: integer("greens_in_regulation"),
    penalties: integer("penalties"),
    weather: text("weather"),
  },
  (table) => [index("golf_rounds_course_idx").on(table.courseName)],
);

export type GolfRound = typeof golfRounds.$inferSelect;

/** One hole of a scorecard. */
export const golfHoles = sqliteTable(
  "golf_holes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    holeNumber: integer("hole_number").notNull(),
    par: integer("par"),
    strokes: integer("strokes"),
    putts: integer("putts"),
    /** Null on par 3s and any hole where it wasn't tracked. */
    fairwayHit: integer("fairway_hit", { mode: "boolean" }),
    greenInRegulation: integer("green_in_regulation", { mode: "boolean" }),
    penalties: integer("penalties"),
    notes: text("notes"),
  },
  (table) => [
    index("golf_holes_workout_idx").on(table.workoutId),
    uniqueIndex("golf_holes_workout_hole_idx").on(
      table.workoutId,
      table.holeNumber,
    ),
  ],
);

export type GolfHole = typeof golfHoles.$inferSelect;

/**
 * A circuit block: stations worked in rotation on a fixed on/off clock —
 * 40s on, 20s off, every station, then again for the next round. A circuit
 * workout is one block on its own; a strength or calisthenics session can hold
 * blocks alongside its one-by-one exercises (a circuit to open, lifts after).
 * `sortOrder` shares one sequence with `strength_exercises.sort_order`, so a
 * session reads back in the order it was done. `durationSeconds` is stored
 * rather than derived because a circuit stopped partway, or run on a
 * different clock than planned, really took that long.
 */
export const circuitBlocks = sqliteTable(
  "circuit_blocks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    section: text("section").notNull().default("main"), // warmup | main | cooldown
    /** Optional name — "Tabata core", "Kettlebell ladder". */
    name: text("name"),
    workSeconds: integer("work_seconds").notNull(),
    restSeconds: integer("rest_seconds").notNull().default(0),
    /** Rounds planned. */
    rounds: integer("rounds").notNull(),
    /** Full rounds finished; null means all of them. */
    roundsCompleted: integer("rounds_completed"),
    /** Extra rest after the last station of a round, replacing its normal rest. */
    roundRestSeconds: integer("round_rest_seconds").notNull().default(0),
    durationSeconds: integer("duration_seconds"),
  },
  (table) => [index("circuit_blocks_workout_id_idx").on(table.workoutId)],
);

export type CircuitBlock = typeof circuitBlocks.$inferSelect;

/** One station of a circuit, in rotation order. */
export const circuitExercises = sqliteTable(
  "circuit_exercises",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    /** The block this station belongs to. */
    blockId: integer("block_id").references(() => circuitBlocks.id, {
      onDelete: "cascade",
    }),
    sortOrder: integer("sort_order").notNull().default(0),
    name: text("name").notNull(),
    weight: real("weight"),
    weightUnit: text("weight_unit").notNull().default("lb"),
    /**
     * Reps per round as a JSON array, index 0 = round 1. An entry is null
     * when that round wasn't counted — an untracked round is not zero reps.
     */
    repsJson: text("reps_json").notNull().default("[]"),
    notes: text("notes"),
  },
  (table) => [
    index("circuit_exercises_workout_id_idx").on(table.workoutId),
    index("circuit_exercises_block_id_idx").on(table.blockId),
  ],
);

export type CircuitExercise = typeof circuitExercises.$inferSelect;

/** Swim sessions — pool / open water. */
export const swimWorkouts = sqliteTable("swim_workouts", {
  workoutId: integer("workout_id")
    .primaryKey()
    .references(() => workouts.id, { onDelete: "cascade" }),
  distanceMeters: real("distance_meters"),
  durationSeconds: integer("duration_seconds"),
  swimType: text("swim_type"), // pool | open_water | other
  avgHr: real("avg_hr"),
  poolLength: text("pool_length"),
  notes: text("notes"),
});

export type SwimWorkout = typeof swimWorkouts.$inferSelect;

/** Mobility, sports, and other non-run/strength/cycle sessions. */
export const softWorkouts = sqliteTable("soft_workouts", {
  workoutId: integer("workout_id")
    .primaryKey()
    .references(() => workouts.id, { onDelete: "cascade" }),
  activityName: text("activity_name"),
  durationSeconds: integer("duration_seconds"),
  intensity: text("intensity"), // easy | moderate | hard
  detailJson: text("detail_json").notNull().default("{}"),
});

export type SoftWorkout = typeof softWorkouts.$inferSelect;

/** Garmin daily wellness / metrics beyond single activities. */
export const garminDailies = sqliteTable(
  "garmin_dailies",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    calendarDate: text("calendar_date").notNull(),
    steps: integer("steps"),
    restingHr: real("resting_hr"),
    maxHr: real("max_hr"),
    avgStress: real("avg_stress"),
    bodyBatteryHigh: real("body_battery_high"),
    bodyBatteryLow: real("body_battery_low"),
    sleepSeconds: integer("sleep_seconds"),
    calories: real("calories"),
    rawJson: text("raw_json").notNull().default("{}"),
    importedAt: text("imported_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("garmin_dailies_date_uidx").on(table.calendarDate),
    index("garmin_dailies_date_idx").on(table.calendarDate),
  ],
);

export type GarminDaily = typeof garminDailies.$inferSelect;

/** Intraday heart-rate samples imported from Garmin exports. */
export const heartRateSamples = sqliteTable(
  "heart_rate_samples",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    capturedAt: text("captured_at").notNull(),
    bpm: real("bpm").notNull(),
    source: text("source").notNull().default("garmin"),
    rawJson: text("raw_json").notNull().default("{}"),
    importedAt: text("imported_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("heart_rate_samples_source_time_uidx").on(
      table.source,
      table.capturedAt,
    ),
    index("heart_rate_samples_captured_at_idx").on(table.capturedAt),
  ],
);

export type HeartRateSample = typeof heartRateSamples.$inferSelect;

/** Raw / normalized Garmin activities retained for import history. */
export const garminActivities = sqliteTable(
  "garmin_activities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    garminActivityId: text("garmin_activity_id").notNull(),
    name: text("name"),
    activityType: text("activity_type"),
    startedAt: text("started_at"),
    distanceMeters: real("distance_meters"),
    durationSeconds: integer("duration_seconds"),
    rawJson: text("raw_json").notNull(),
    importedAt: text("imported_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    workoutId: integer("workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    /** ok | needs_review | dismissed */
    reviewStatus: text("review_status").notNull().default("ok"),
    /** unknown_type | bad_date | unmapped */
    reviewReason: text("review_reason"),
  },
  (table) => [
    uniqueIndex("garmin_activities_garmin_id_uidx").on(table.garminActivityId),
    index("garmin_activities_started_at_idx").on(table.startedAt),
    index("garmin_activities_review_status_idx").on(table.reviewStatus),
  ],
);

export type GarminActivity = typeof garminActivities.$inferSelect;

/** Remember how a Garmin Activity Type maps into a Exercise OS workout type. */
export const garminTypeMappings = sqliteTable(
  "garmin_type_mappings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    garminType: text("garmin_type").notNull(),
    workoutType: text("workout_type").$type<WorkoutType>().notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("garmin_type_mappings_type_uidx").on(table.garminType),
  ],
);

export type GarminTypeMapping = typeof garminTypeMappings.$inferSelect;

/** User-selected prominence for columns on Garmin activity detail pages. */
export const activityDetailFieldPreferences = sqliteTable(
  "activity_detail_field_preferences",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workoutType: text("workout_type").$type<WorkoutType>().notNull(),
    fieldKey: text("field_key").notNull(),
    prominence: text("prominence")
      .$type<"core" | "auxiliary">()
      .notNull(),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("activity_detail_field_preferences_type_field_uidx").on(
      table.workoutType,
      table.fieldKey,
    ),
  ],
);

export type ActivityDetailFieldPreference =
  typeof activityDetailFieldPreferences.$inferSelect;

/**
 * Local quarantine for full Garmin account-export JSON.
 * Raw JSON is cleared after either approval or discard.
 */
export const garminJsonInbox = sqliteTable(
  "garmin_json_inbox",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    originalName: text("original_name").notNull(),
    contentHash: text("content_hash").notNull(),
    byteSize: integer("byte_size").notNull(),
    classification: text("classification").notNull(),
    confidence: real("confidence").notNull(),
    recommendation: text("recommendation").notNull(),
    summary: text("summary").notNull(),
    detectedRecordCount: integer("detected_record_count").notNull().default(0),
    targetsJson: text("targets_json").notNull().default("[]"),
    status: text("status").notNull().default("pending"),
    rawJson: text("raw_json"),
    resultJson: text("result_json"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    decidedAt: text("decided_at"),
  },
  (table) => [
    uniqueIndex("garmin_json_inbox_hash_uidx").on(table.contentHash),
    index("garmin_json_inbox_status_idx").on(table.status),
    index("garmin_json_inbox_created_at_idx").on(table.createdAt),
  ],
);

export type GarminJsonInboxItem = typeof garminJsonInbox.$inferSelect;

export const externalSources = [
  "hevy",
  "cronometer",
  "manual_calendar",
  "nl_description",
] as const;
export type ExternalSource = (typeof externalSources)[number];

/** Generic external import records (Hevy, calendar, etc.). */
export const externalActivities = sqliteTable(
  "external_activities",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    source: text("source").$type<ExternalSource>().notNull(),
    externalId: text("external_id").notNull(),
    name: text("name"),
    activityType: text("activity_type"),
    startedAt: text("started_at"),
    rawJson: text("raw_json").notNull(),
    importedAt: text("imported_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    workoutId: integer("workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    /** skipped_garmin_overlap | imported | stored_only | nutrition */
    importStatus: text("import_status").notNull().default("imported"),
    notes: text("notes"),
  },
  (table) => [
    uniqueIndex("external_activities_source_ext_uidx").on(
      table.source,
      table.externalId,
    ),
    index("external_activities_started_at_idx").on(table.startedAt),
    index("external_activities_source_idx").on(table.source),
  ],
);

export type ExternalActivity = typeof externalActivities.$inferSelect;

/** Daily nutrition / Cronometer-style entries. */
export const nutritionEntries = sqliteTable(
  "nutrition_entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    source: text("source").notNull().default("cronometer"),
    entryDate: text("entry_date").notNull(), // YYYY-MM-DD
    externalId: text("external_id"),
    calories: real("calories"),
    proteinG: real("protein_g"),
    carbsG: real("carbs_g"),
    fatG: real("fat_g"),
    fiberG: real("fiber_g"),
    rawJson: text("raw_json").notNull().default("{}"),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("nutrition_entries_date_idx").on(table.entryDate),
    uniqueIndex("nutrition_entries_source_ext_uidx").on(
      table.source,
      table.externalId,
    ),
  ],
);

export type NutritionEntry = typeof nutritionEntries.$inferSelect;

/** Qualitative athletic history (seasons, sports, seriousness) without precise logs. */
export const qualitativeHistory = sqliteTable(
  "qualitative_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    periodStart: text("period_start"), // YYYY or YYYY-MM or YYYY-MM-DD
    periodEnd: text("period_end"),
    sport: text("sport"),
    seriousness: text("seriousness"), // casual | recreational | competitive | elite | unknown
    body: text("body").notNull(),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("qualitative_history_period_idx").on(table.periodStart),
    index("qualitative_history_sport_idx").on(table.sport),
  ],
);

export type QualitativeHistory = typeof qualitativeHistory.$inferSelect;

/**
 * English → structured drafts awaiting review before becoming workouts.
 */
export const workoutDrafts = sqliteTable(
  "workout_drafts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceText: text("source_text").notNull(),
    proposedType: text("proposed_type").$type<"strength" | "run" | "unknown">().notNull(),
    proposedJson: text("proposed_json").notNull(),
    status: text("status").notNull().default("pending"), // pending | committed | discarded
    workoutId: integer("workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    parserNotes: text("parser_notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("workout_drafts_status_idx").on(table.status),
  ],
);

export type WorkoutDraft = typeof workoutDrafts.$inferSelect;

/**
 * A photographed wall calendar, read into reviewable entries. The image itself
 * is never stored — only what was read out of it.
 */
export const calendarPhotoBatches = sqliteTable(
  "calendar_photo_batches",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    filename: text("filename").notNull(),
    mediaType: text("media_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    /** Month the grid covers, `YYYY-MM`. */
    month: text("month"),
    /** Where the month came from: model | user. */
    monthSource: text("month_source").notNull().default("model"),
    model: text("model"),
    /** Legibility problems the model reported. */
    readNotes: text("read_notes"),
    status: text("status").notNull().default("pending"), // pending | applied | discarded
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("calendar_photo_batches_status_idx").on(table.status)],
);

export type CalendarPhotoBatch = typeof calendarPhotoBatches.$inferSelect;

/** One proposed workout from one day square, pending the user's approval. */
export const calendarPhotoEntries = sqliteTable(
  "calendar_photo_entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    batchId: integer("batch_id")
      .notNull()
      .references(() => calendarPhotoBatches.id, { onDelete: "cascade" }),
    entryDate: text("entry_date").notNull(),
    /** The whole day square as written. */
    rawText: text("raw_text").notNull(),
    /** The single activity within that square this entry covers. */
    activityText: text("activity_text").notNull(),
    workoutType: text("workout_type").notNull(),
    title: text("title").notNull(),
    note: text("note"),
    confidence: real("confidence").notNull().default(0),
    needsReview: integer("needs_review", { mode: "boolean" })
      .notNull()
      .default(false),
    status: text("status").notNull().default("pending"), // pending | approved | rejected
    workoutId: integer("workout_id").references(() => workouts.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("calendar_photo_entries_batch_idx").on(table.batchId),
    index("calendar_photo_entries_status_idx").on(table.status),
  ],
);

export type CalendarPhotoEntry = typeof calendarPhotoEntries.$inferSelect;

/** Structured body metrics (DEXA, labs, weigh-ins, etc.). */
export const bodyMetrics = sqliteTable(
  "body_metrics",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    measuredAt: text("measured_at").notNull(), // YYYY-MM-DD or datetime
    source: text("source").notNull().default("manual"), // dexa | lab | scale | other
    label: text("label").notNull(), // e.g. DEXA 2026-01
    weightKg: real("weight_kg"),
    bodyFatPct: real("body_fat_pct"),
    leanMassKg: real("lean_mass_kg"),
    boneDensity: real("bone_density"),
    notes: text("notes"),
    fieldsJson: text("fields_json").notNull().default("{}"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("body_metrics_measured_at_idx").on(table.measuredAt),
    index("body_metrics_source_idx").on(table.source),
  ],
);

export type BodyMetric = typeof bodyMetrics.$inferSelect;

/** Coach proposals awaiting your decisive vote. */
export const coachProposals = sqliteTable(
  "coach_proposals",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind").notNull(), // week_plan | daily_suggestion | reorder | conflict
    status: text("status").notNull().default("pending"), // pending | accepted | rejected | superseded
    goalId: integer("goal_id").references(() => goals.id, {
      onDelete: "set null",
    }),
    planId: integer("plan_id").references(() => plans.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    payloadJson: text("payload_json").notNull().default("{}"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    resolvedAt: text("resolved_at"),
  },
  (table) => [
    index("coach_proposals_status_idx").on(table.status),
    index("coach_proposals_kind_idx").on(table.kind),
  ],
);

export type CoachProposal = typeof coachProposals.$inferSelect;

/** Injury history — suggests / informs; never auto-edits plans. */
export const injuries = sqliteTable(
  "injuries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    bodyPart: text("body_part").notNull(),
    title: text("title").notNull(),
    severity: text("severity").notNull().default("moderate"), // mild | moderate | severe
    status: text("status").notNull().default("active"), // active | recovering | resolved
    onsetDate: text("onset_date"),
    resolvedDate: text("resolved_date"),
    notes: text("notes"),
    activityConstraints: text("activity_constraints"), // free text: avoid hills, limit squats, etc.
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("injuries_status_idx").on(table.status),
    index("injuries_body_part_idx").on(table.bodyPart),
  ],
);

export type Injury = typeof injuries.$inferSelect;

/** Live sync connection status (secrets stay in data/sync-secrets.json). */
export const syncProviders = [
  "garmin",
  "hevy",
  "cronometer",
] as const;
export type SyncProvider = (typeof syncProviders)[number];

export const syncConnections = sqliteTable(
  "sync_connections",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    provider: text("provider").notNull(), // garmin | hevy | cronometer
    status: text("status").notNull().default("disconnected"), // disconnected | connected | error
    lastSyncAt: text("last_sync_at"),
    lastError: text("last_error"),
    lastResultJson: text("last_result_json").notNull().default("{}"),
    configJson: text("config_json").notNull().default("{}"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("sync_connections_provider_uidx").on(table.provider),
    index("sync_connections_status_idx").on(table.status),
  ],
);

export type SyncConnection = typeof syncConnections.$inferSelect;

/** Equipment registry — beyond shoes: bikes, belts, watches, braces, etc. */
export const equipmentCategories = [
  "bike",
  "belt",
  "gloves",
  "watch",
  "band",
  "brace",
  "other",
] as const;
export type EquipmentCategory = (typeof equipmentCategories)[number];

export const equipment = sqliteTable(
  "equipment",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    category: text("category").$type<EquipmentCategory>().notNull().default("other"),
    brand: text("brand"),
    model: text("model"),
    /** Distance already on the item before Exercise OS tracking began (bikes). */
    initialMileageMiles: real("initial_mileage_miles").notNull().default(0),
    retired: integer("retired", { mode: "boolean" }).notNull().default(false),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("equipment_category_idx").on(table.category)],
);

export type Equipment = typeof equipment.$inferSelect;

/** Many-to-many: which equipment was used on which workout. */
export const workoutEquipment = sqliteTable(
  "workout_equipment",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    workoutId: integer("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    equipmentId: integer("equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    uniqueIndex("workout_equipment_uidx").on(
      table.workoutId,
      table.equipmentId,
    ),
    index("workout_equipment_workout_idx").on(table.workoutId),
    index("workout_equipment_equipment_idx").on(table.equipmentId),
  ],
);

export type WorkoutEquipment = typeof workoutEquipment.$inferSelect;

/** Sleep sessions/nights — import (Garmin-style JSON) + manual entry. */
export const sleepSessions = sqliteTable(
  "sleep_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Date the sleep is attributed to (typically the wake-up date). */
    nightOf: text("night_of").notNull(),
    startedAt: text("started_at"),
    endedAt: text("ended_at"),
    durationSeconds: integer("duration_seconds"),
    quality: text("quality"), // poor | fair | good | excellent
    source: text("source").notNull().default("manual"), // manual | garmin
    notes: text("notes"),
    rawJson: text("raw_json").notNull().default("{}"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
    updatedAt: text("updated_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [
    index("sleep_sessions_night_of_idx").on(table.nightOf),
    index("sleep_sessions_source_idx").on(table.source),
  ],
);

export type SleepSession = typeof sleepSessions.$inferSelect;

/** Manual daily step entries — merged with garmin_dailies.steps for the steps surface. */
export const stepEntries = sqliteTable(
  "step_entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entryDate: text("entry_date").notNull(),
    steps: integer("steps").notNull(),
    source: text("source").notNull().default("manual"),
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [uniqueIndex("step_entries_date_uidx").on(table.entryDate)],
);

export type StepEntry = typeof stepEntries.$inferSelect;

/** Ongoing body-weight log — lightweight weigh-in cadence, separate from DEXA/lab snapshots. */
export const weighIns = sqliteTable(
  "weigh_ins",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    measuredAt: text("measured_at").notNull(), // YYYY-MM-DD or datetime
    weightLb: real("weight_lb"),
    bodyFatPct: real("body_fat_pct"),
    source: text("source").notNull().default("manual"), // manual | garmin | scale
    notes: text("notes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(datetime('now'))`),
  },
  (table) => [index("weigh_ins_measured_at_idx").on(table.measuredAt)],
);

export type WeighIn = typeof weighIns.$inferSelect;
