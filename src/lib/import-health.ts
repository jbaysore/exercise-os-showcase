import { and, eq } from "drizzle-orm";
import { createLocalSafetyBackup } from "@/lib/backups";
import { getDb } from "@/lib/db";
import {
  auditEvents,
  garminActivities,
  runWorkouts,
  workouts,
} from "@/lib/db/schema";

export const GARMIN_HYDRATION_DETECTOR = {
  id: "garmin-hydration-as-activity",
  version: 1,
  title: "Garmin hydration imported as activity",
  description:
    "Finds hydration-log objects that an older importer incorrectly converted into Garmin runs.",
} as const;

export type ImportHealthIssue = {
  issueId: string;
  detectorId: typeof GARMIN_HYDRATION_DETECTOR.id;
  detectorVersion: typeof GARMIN_HYDRATION_DETECTOR.version;
  severity: "high";
  title: string;
  summary: string;
  repairable: boolean;
  blockingReason: string | null;
  evidence: {
    garminActivityRowId: number;
    garminActivityId: string;
    workoutId: number | null;
    storedStartedAt: string | null;
    importedAt: string;
    sourceCalendarDate: string | null;
    sourceTimestampLocal: string | null;
    hydrationSource: string | null;
    workoutType: string | null;
    workoutSource: string | null;
  };
};

export type ImportHealthReport = {
  generatedAt: string;
  detectors: [typeof GARMIN_HYDRATION_DETECTOR];
  issues: ImportHealthIssue[];
  issueCount: number;
  repairableCount: number;
  blockedCount: number;
};

function normalizedKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function rawObject(rawJson: string) {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function normalizedValues(record: Record<string, unknown>) {
  return new Map(
    Object.entries(record).map(([key, value]) => [normalizedKey(key), value]),
  );
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isHydrationRecord(values: Map<string, unknown>) {
  return (
    values.has("hydrationsource") ||
    (values.has("valueinml") &&
      (values.has("estimatedsweatlossinml") ||
        values.has("measuredsweatlossinml")))
  );
}

function untouchedGeneratedRun(input: {
  garminActivityId: string;
  garminStartedAt: string | null;
  workoutId: number | null;
  workoutType: string | null;
  workoutStartedAt: string | null;
  workoutLocation: string | null;
  workoutNotes: string | null;
  workoutPlanSessionId: number | null;
  workoutGarminActivityId: string | null;
  workoutSource: string | null;
  runWorkoutId: number | null;
  runDistanceMiles: number | null;
  runDurationSeconds: number | null;
  runType: string | null;
  runWarmupNotes: string | null;
  runCooldownNotes: string | null;
  runStretching: string | null;
  runShoeId: number | null;
  runInsoleNotes: string | null;
  runCompany: string | null;
  expectedDurationSeconds: number | null;
}) {
  if (input.workoutId == null) return true;
  return (
    input.workoutType === "run" &&
    input.workoutSource === "garmin" &&
    input.workoutStartedAt === input.garminStartedAt &&
    input.workoutGarminActivityId === input.garminActivityId &&
    input.workoutLocation == null &&
    input.workoutNotes === "Imported from Garmin" &&
    input.workoutPlanSessionId == null &&
    input.runWorkoutId === input.workoutId &&
    input.runDistanceMiles == null &&
    input.runDurationSeconds === input.expectedDurationSeconds &&
    input.runType === "garmin" &&
    input.runWarmupNotes == null &&
    input.runCooldownNotes == null &&
    input.runStretching == null &&
    input.runShoeId == null &&
    input.runInsoleNotes == null &&
    input.runCompany == null
  );
}

export function scanImportHealth(): ImportHealthReport {
  const db = getDb();
  const rows = db
    .select({
      garminActivityRowId: garminActivities.id,
      garminActivityId: garminActivities.garminActivityId,
      garminName: garminActivities.name,
      garminStartedAt: garminActivities.startedAt,
      importedAt: garminActivities.importedAt,
      rawJson: garminActivities.rawJson,
      workoutId: garminActivities.workoutId,
      workoutType: workouts.type,
      workoutStartedAt: workouts.startedAt,
      workoutLocation: workouts.location,
      workoutNotes: workouts.notes,
      workoutPlanSessionId: workouts.planSessionId,
      workoutGarminActivityId: workouts.garminActivityId,
      workoutSource: workouts.source,
      runWorkoutId: runWorkouts.workoutId,
      runDistanceMiles: runWorkouts.distanceMiles,
      runDurationSeconds: runWorkouts.durationSeconds,
      runType: runWorkouts.runType,
      runWarmupNotes: runWorkouts.warmupNotes,
      runCooldownNotes: runWorkouts.cooldownNotes,
      runStretching: runWorkouts.stretching,
      runShoeId: runWorkouts.shoeId,
      runInsoleNotes: runWorkouts.insoleNotes,
      runCompany: runWorkouts.company,
    })
    .from(garminActivities)
    .leftJoin(workouts, eq(garminActivities.workoutId, workouts.id))
    .leftJoin(runWorkouts, eq(runWorkouts.workoutId, workouts.id))
    .all();

  const issues: ImportHealthIssue[] = [];
  for (const row of rows) {
    const raw = rawObject(row.rawJson);
    if (!raw) continue;
    const values = normalizedValues(raw);
    if (!isHydrationRecord(values)) continue;

    const rawDuration = Number(values.get("duration"));
    const expectedDurationSeconds = Number.isFinite(rawDuration)
      ? Math.round(rawDuration) || null
      : null;
    const repairable = untouchedGeneratedRun({
      ...row,
      expectedDurationSeconds,
    });
    const sourceCalendarDate = stringValue(values.get("calendardate"));
    const sourceTimestampLocal = stringValue(values.get("timestamplocal"));
    const hydrationSource = stringValue(values.get("hydrationsource"));
    issues.push({
      issueId: `${GARMIN_HYDRATION_DETECTOR.id}:v${GARMIN_HYDRATION_DETECTOR.version}:${row.garminActivityRowId}`,
      detectorId: GARMIN_HYDRATION_DETECTOR.id,
      detectorVersion: GARMIN_HYDRATION_DETECTOR.version,
      severity: "high",
      title: "Hydration record stored as a Garmin activity",
      summary: row.workoutId
        ? `Garmin hydration data created workout #${row.workoutId}${row.garminName ? ` (${row.garminName})` : ""}.`
        : "Garmin hydration data remains in the activity import table.",
      repairable,
      blockingReason: repairable
        ? null
        : "The linked workout has been changed or no longer matches the untouched auto-generated placeholder. Import Health will not delete it automatically.",
      evidence: {
        garminActivityRowId: row.garminActivityRowId,
        garminActivityId: row.garminActivityId,
        workoutId: row.workoutId,
        storedStartedAt: row.garminStartedAt,
        importedAt: row.importedAt,
        sourceCalendarDate,
        sourceTimestampLocal,
        hydrationSource,
        workoutType: row.workoutType,
        workoutSource: row.workoutSource,
      },
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    detectors: [GARMIN_HYDRATION_DETECTOR],
    issues,
    issueCount: issues.length,
    repairableCount: issues.filter((issue) => issue.repairable).length,
    blockedCount: issues.filter((issue) => !issue.repairable).length,
  };
}

export function repairImportHealthIssues(requestedIssueIds: string[]) {
  const issueIds = [...new Set(requestedIssueIds.map((id) => id.trim()).filter(Boolean))];
  if (!issueIds.length) throw new Error("Select at least one issue to repair.");
  if (issueIds.length > 500) throw new Error("Repair at most 500 issues at once.");

  const report = scanImportHealth();
  const currentById = new Map(report.issues.map((issue) => [issue.issueId, issue]));
  const selected = issueIds
    .map((issueId) => currentById.get(issueId))
    .filter((issue): issue is ImportHealthIssue => Boolean(issue));
  const skipped = issueIds.length - selected.length;
  const blocked = selected.filter((issue) => !issue.repairable);
  if (blocked.length) {
    throw new Error(
      `${blocked.length} selected issue${blocked.length === 1 ? " is" : "s are"} not safe for automatic repair. Review the linked workout first.`,
    );
  }
  if (!selected.length) {
    return { repaired: 0, skipped, backupFilename: null };
  }

  const backup = createLocalSafetyBackup("import-health");
  const db = getDb();
  db.transaction((tx) => {
    for (const issue of selected) {
      const { workoutId, garminActivityRowId, garminActivityId } = issue.evidence;
      if (workoutId != null) {
        const deletedWorkout = tx
          .delete(workouts)
          .where(
            and(
              eq(workouts.id, workoutId),
              eq(workouts.garminActivityId, garminActivityId),
            ),
          )
          .run();
        if (deletedWorkout.changes !== 1) {
          throw new Error(`Workout #${workoutId} changed before repair.`);
        }
      }
      const deletedGarmin = tx
        .delete(garminActivities)
        .where(
          and(
            eq(garminActivities.id, garminActivityRowId),
            eq(garminActivities.garminActivityId, garminActivityId),
          ),
        )
        .run();
      if (deletedGarmin.changes !== 1) {
        throw new Error(
          `Garmin activity row #${garminActivityRowId} changed before repair.`,
        );
      }
    }

    tx.insert(auditEvents)
      .values({
        action: "import_health.repair",
        entityType: "import_health",
        entityId: `${GARMIN_HYDRATION_DETECTOR.id}:v${GARMIN_HYDRATION_DETECTOR.version}`,
        summary: `Import Health repaired ${selected.length} Garmin hydration issue${selected.length === 1 ? "" : "s"}`,
        metadataJson: JSON.stringify({
          detectorId: GARMIN_HYDRATION_DETECTOR.id,
          detectorVersion: GARMIN_HYDRATION_DETECTOR.version,
          issueIds: selected.map((issue) => issue.issueId),
          garminActivityRowIds: selected.map(
            (issue) => issue.evidence.garminActivityRowId,
          ),
          workoutIds: selected
            .map((issue) => issue.evidence.workoutId)
            .filter((id): id is number => id != null),
          backupFilename: backup.filename,
        }),
      })
      .run();
  });

  return {
    repaired: selected.length,
    skipped,
    backupFilename: backup.filename,
  };
}
