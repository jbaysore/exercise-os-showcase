import { eq } from "drizzle-orm";
import { tryAutoLinkWorkout } from "@/lib/plan-matching";
import { getDb } from "@/lib/db";
import { garminActivities, garminDailies } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import {
  createCycleWorkout,
  createRunWorkout,
  createSoftWorkout,
  createStrengthWorkout,
  createSwimWorkout,
  createWalkWorkout,
} from "@/lib/workouts";
import { decideGarminActivityType } from "@/lib/garmin-csv";
import { runDetailsFromGarminPayload } from "@/lib/garmin-run-enrichment";

export type GarminActivityPayload = {
  activityId: string | number;
  activityName?: string;
  activityType?: string | { typeKey?: string; typeId?: number };
  startTimeLocal?: string;
  startTimeGMT?: string;
  distance?: number;
  duration?: number;
  elapsedDuration?: number;
  movingDuration?: number;
  locationName?: string;
  elevationGain?: number;
  averageHR?: number;
  averagePower?: number;
  [key: string]: unknown;
};

export type GarminDailyPayload = {
  calendarDate?: string;
  date?: string;
  totalSteps?: number;
  steps?: number;
  restingHeartRate?: number;
  maxHeartRate?: number;
  averageStressLevel?: number;
  bodyBatteryHighestValue?: number;
  bodyBatteryLowestValue?: number;
  sleepTimeSeconds?: number;
  totalKilocalories?: number;
  [key: string]: unknown;
};

function activityTypeKey(payload: GarminActivityPayload) {
  if (typeof payload.activityType === "string") return payload.activityType;
  return payload.activityType?.typeKey ?? "";
}

export function garminActivityStartTime(
  startTimeLocal: unknown,
  startTimeGMT: unknown,
) {
  for (const value of [startTimeLocal, startTimeGMT]) {
    if (typeof value !== "string" || !value.trim()) continue;
    const trimmed = value.trim();
    if (
      /^\d{4}-\d{2}-\d{2}(?:[ T].*)?$/.test(trimmed) &&
      !Number.isNaN(Date.parse(trimmed))
    ) {
      return trimmed;
    }
  }
  return null;
}

function isRunLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return (
    t.includes("run") ||
    t.includes("trail") ||
    t.includes("treadmill") ||
    t.includes("track")
  );
}

function isCycleLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return (
    t.includes("cycl") ||
    t.includes("bike") ||
    t.includes("biking") ||
    t.includes("indoor_cycling") ||
    t.includes("gravel")
  );
}

function isWalkLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return t.includes("walk") || t.includes("hik");
}

function metersToMiles(meters: number | undefined) {
  if (meters == null || Number.isNaN(meters)) return null;
  return meters / 1609.344;
}

function metersToFeet(meters: number | undefined) {
  if (meters == null || Number.isNaN(meters)) return null;
  return meters * 3.28084;
}

export function importGarminActivity(payload: GarminActivityPayload) {
  const garminActivityId = String(payload.activityId ?? "").trim();
  if (!garminActivityId) {
    throw new Error("Garmin activity is missing an activity id");
  }
  const startedAt = garminActivityStartTime(
    payload.startTimeLocal,
    payload.startTimeGMT,
  );
  if (!startedAt) {
    throw new Error(
      `Garmin activity ${garminActivityId} is missing a valid start time`,
    );
  }
  const db = getDb();

  const existing = db
    .select()
    .from(garminActivities)
    .where(eq(garminActivities.garminActivityId, garminActivityId))
    .get();
  if (existing) {
    return { status: "duplicate" as const, row: existing };
  }

  const typeKey = activityTypeKey(payload);
  const durationSeconds = Math.round(
    Number(
      payload.movingDuration ??
        payload.elapsedDuration ??
        payload.duration ??
        0,
    ) || 0,
  );
  const distanceMeters =
    payload.distance != null ? Number(payload.distance) : null;

  let workoutId: number | null = null;
  let reviewStatus: "ok" | "needs_review" = "ok";
  let reviewReason: string | null = null;

  const notes = payload.activityName
    ? `Imported from Garmin: ${payload.activityName}`
    : "Imported from Garmin";
  const location =
    typeof payload.locationName === "string" ? payload.locationName : null;

  if (isCycleLike(typeKey)) {
    const bundle = createCycleWorkout({
      startedAt,
      location,
      notes,
      source: "garmin",
      garminActivityId,
      cycle: {
        distanceMiles: metersToMiles(distanceMeters ?? undefined),
        durationSeconds: durationSeconds || null,
        elevationFt: metersToFeet(
          payload.elevationGain != null
            ? Number(payload.elevationGain)
            : undefined,
        ),
        cycleType: typeKey || "garmin",
        avgHr:
          payload.averageHR != null ? Number(payload.averageHR) : null,
        avgPower:
          payload.averagePower != null ? Number(payload.averagePower) : null,
      },
    });
    workoutId = bundle?.workout.id ?? null;
  } else if (isWalkLike(typeKey)) {
    const bundle = createWalkWorkout({
      startedAt,
      location,
      notes,
      source: "garmin",
      garminActivityId,
      walk: {
        distanceMiles: metersToMiles(distanceMeters ?? undefined),
        durationSeconds: durationSeconds || null,
        terrain: typeKey || "garmin",
      },
    });
    workoutId = bundle?.workout.id ?? null;
  } else if (isRunLike(typeKey)) {
    const payloadObj = payload as unknown as Record<string, unknown>;
    const tier1 = runDetailsFromGarminPayload(payloadObj, {
      startedAt,
      durationSeconds: durationSeconds || null,
    });
    const bundle = createRunWorkout({
      startedAt,
      location,
      notes,
      source: "garmin",
      garminActivityId,
      run: {
        distanceMiles: metersToMiles(distanceMeters ?? undefined),
        durationSeconds: durationSeconds || null,
        runType: typeKey || "garmin",
        stoppages: [],
        stretching: null,
        ...tier1,
      },
    });
    workoutId = bundle?.workout.id ?? null;
  } else {
    const decision = decideGarminActivityType(typeKey);
    if (decision.status === "auto") {
      if (decision.workoutType === "swim") {
        const bundle = createSwimWorkout({
          startedAt,
          location,
          notes,
          source: "garmin",
          garminActivityId,
          swim: {
            distanceMeters:
              payload.distance != null ? Number(payload.distance) : null,
            durationSeconds: durationSeconds || null,
            swimType: typeKey.toLowerCase().includes("open")
              ? "open_water"
              : "pool",
            avgHr:
              payload.averageHR != null ? Number(payload.averageHR) : null,
          },
        });
        workoutId = bundle?.workout.id ?? null;
      } else if (decision.workoutType === "mobility" || decision.workoutType === "other") {
        const bundle = createSoftWorkout({
          type: decision.workoutType,
          startedAt,
          location,
          notes,
          source: "garmin",
          garminActivityId,
          soft: {
            activityName: payload.activityName || typeKey,
            durationSeconds: durationSeconds || null,
            detail: { garminActivityType: typeKey },
          },
        });
        workoutId = bundle?.workout.id ?? null;
      } else if (
        decision.workoutType === "strength" ||
        decision.workoutType === "calisthenics"
      ) {
        const bundle = createStrengthWorkout({
          type: decision.workoutType,
          startedAt,
          location,
          notes,
          source: "garmin",
          garminActivityId,
          exercises: [
            {
              name: payload.activityName || typeKey || "Garmin strength",
              setupNotes: "Imported from Garmin — expand sets if needed",
              section: "main",
              sets: [
                {
                  setNumber: 1,
                  reps: 1,
                  notes: "Placeholder set from Garmin import",
                },
              ],
            },
          ],
        });
        workoutId = bundle?.workout.id ?? null;
      } else if (decision.workoutType === "run") {
        const payloadObj = payload as unknown as Record<string, unknown>;
        const tier1 = runDetailsFromGarminPayload(payloadObj, {
          startedAt,
          durationSeconds: durationSeconds || null,
        });
        const bundle = createRunWorkout({
          startedAt,
          location,
          notes,
          source: "garmin",
          garminActivityId,
          run: {
            distanceMiles: metersToMiles(distanceMeters ?? undefined),
            durationSeconds: durationSeconds || null,
            runType: typeKey || "garmin",
            stoppages: [],
            stretching: null,
            ...tier1,
          },
        });
        workoutId = bundle?.workout.id ?? null;
      } else if (decision.workoutType === "cycle") {
        const bundle = createCycleWorkout({
          startedAt,
          location,
          notes,
          source: "garmin",
          garminActivityId,
          cycle: {
            distanceMiles: metersToMiles(distanceMeters ?? undefined),
            durationSeconds: durationSeconds || null,
            cycleType: typeKey || "garmin",
          },
        });
        workoutId = bundle?.workout.id ?? null;
      } else if (decision.workoutType === "walk") {
        const bundle = createWalkWorkout({
          startedAt,
          location,
          notes,
          source: "garmin",
          garminActivityId,
          walk: {
            distanceMiles: metersToMiles(distanceMeters ?? undefined),
            durationSeconds: durationSeconds || null,
            terrain: typeKey || "garmin",
          },
        });
        workoutId = bundle?.workout.id ?? null;
      }
    }

    if (workoutId == null) {
      reviewStatus = "needs_review";
      reviewReason =
        decision.status === "review" ? decision.reason : "unmapped";
    }
  }

  tryAutoLinkWorkout(workoutId);

  const suggestedWorkoutType =
    reviewStatus === "needs_review"
      ? (() => {
          const d = decideGarminActivityType(typeKey);
          return d.status === "review" ? d.suggested : "other";
        })()
      : undefined;

  const row = db
    .insert(garminActivities)
    .values({
      garminActivityId,
      name: payload.activityName ?? null,
      activityType: typeKey || null,
      startedAt,
      distanceMeters,
      durationSeconds: durationSeconds || null,
      rawJson: JSON.stringify({
        ...payload,
        ...(suggestedWorkoutType ? { suggestedWorkoutType } : {}),
      }),
      workoutId,
      reviewStatus,
      reviewReason,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "garmin.import",
    entityType: "garmin_activity",
    entityId: garminActivityId,
    summary: `Imported Garmin activity ${garminActivityId}${
      payload.activityName ? ` (${payload.activityName})` : ""
    }`,
    metadataJson: JSON.stringify({ workoutId, typeKey }),
  });

  return { status: "imported" as const, row };
}

export function importGarminActivityList(payloads: GarminActivityPayload[]) {
  const results = payloads.map((p) => importGarminActivity(p));
  return {
    imported: results.filter((r) => r.status === "imported").length,
    duplicates: results.filter((r) => r.status === "duplicate").length,
    results,
  };
}

export function parseGarminExportJson(text: string): GarminActivityPayload[] {
  const data = JSON.parse(text) as unknown;
  if (Array.isArray(data)) {
    return data as GarminActivityPayload[];
  }
  if (
    data &&
    typeof data === "object" &&
    Array.isArray((data as { activities?: unknown }).activities)
  ) {
    return (data as { activities: GarminActivityPayload[] }).activities;
  }
  if (data && typeof data === "object" && "activityId" in (data as object)) {
    return [data as GarminActivityPayload];
  }
  throw new Error(
    "Unrecognized Garmin JSON. Expected an activity object, an array, or { activities: [] }.",
  );
}

export function parseGarminDailiesJson(text: string): GarminDailyPayload[] {
  const data = JSON.parse(text) as unknown;
  if (Array.isArray(data)) return data as GarminDailyPayload[];
  if (
    data &&
    typeof data === "object" &&
    Array.isArray((data as { dailies?: unknown }).dailies)
  ) {
    return (data as { dailies: GarminDailyPayload[] }).dailies;
  }
  if (data && typeof data === "object" && ("calendarDate" in (data as object) || "date" in (data as object))) {
    return [data as GarminDailyPayload];
  }
  throw new Error(
    "Unrecognized Garmin dailies JSON. Expected a daily object, array, or { dailies: [] }.",
  );
}

export function importGarminDaily(payload: GarminDailyPayload) {
  const db = getDb();
  const calendarDate = String(payload.calendarDate || payload.date || "").slice(
    0,
    10,
  );
  if (!/^\d{4}-\d{2}-\d{2}$/.test(calendarDate)) {
    throw new Error("Daily payload missing calendarDate");
  }

  const existing = db
    .select()
    .from(garminDailies)
    .where(eq(garminDailies.calendarDate, calendarDate))
    .get();

  const values = {
    calendarDate,
    steps: Number(payload.totalSteps ?? payload.steps ?? 0) || null,
    restingHr:
      payload.restingHeartRate != null
        ? Number(payload.restingHeartRate)
        : null,
    maxHr: payload.maxHeartRate != null ? Number(payload.maxHeartRate) : null,
    avgStress:
      payload.averageStressLevel != null
        ? Number(payload.averageStressLevel)
        : null,
    bodyBatteryHigh:
      payload.bodyBatteryHighestValue != null
        ? Number(payload.bodyBatteryHighestValue)
        : null,
    bodyBatteryLow:
      payload.bodyBatteryLowestValue != null
        ? Number(payload.bodyBatteryLowestValue)
        : null,
    sleepSeconds:
      payload.sleepTimeSeconds != null
        ? Number(payload.sleepTimeSeconds)
        : null,
    calories:
      payload.totalKilocalories != null
        ? Number(payload.totalKilocalories)
        : null,
    rawJson: JSON.stringify(payload),
  };

  if (existing) {
    db.update(garminDailies)
      .set(values)
      .where(eq(garminDailies.id, existing.id))
      .run();
    recordAuditEvent({
      action: "garmin.daily_update",
      entityType: "garmin_daily",
      entityId: calendarDate,
      summary: `Updated Garmin daily metrics for ${calendarDate}`,
    });
    return { status: "updated" as const, date: calendarDate };
  }

  db.insert(garminDailies).values(values).run();
  recordAuditEvent({
    action: "garmin.daily_import",
    entityType: "garmin_daily",
    entityId: calendarDate,
    summary: `Imported Garmin daily metrics for ${calendarDate}`,
  });
  return { status: "imported" as const, date: calendarDate };
}

export function importGarminDailiesList(payloads: GarminDailyPayload[]) {
  const results = payloads.map((p) => {
    try {
      return importGarminDaily(p);
    } catch (e) {
      return {
        status: "error" as const,
        error: e instanceof Error ? e.message : "failed",
      };
    }
  });
  return {
    imported: results.filter((r) => r.status === "imported").length,
    updated: results.filter((r) => r.status === "updated").length,
    errors: results.filter((r) => r.status === "error").length,
    results,
  };
}

export function listGarminDailies(limit = 30) {
  const db = getDb();
  return db
    .select()
    .from(garminDailies)
    .all()
    .sort((a, b) => b.calendarDate.localeCompare(a.calendarDate))
    .slice(0, limit);
}
