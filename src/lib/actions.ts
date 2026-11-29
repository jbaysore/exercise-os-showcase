"use server";

import { revalidatePath } from "next/cache";
import { saveGuidedRunSession } from "@/lib/run-builder-save";
import type { RunBuilderDraft, RunBuilderErrors } from "@/lib/run-builder";
import { defaultActivityTypeForGoalKind } from "@/lib/plan-activity-types";
import {
  parseShorthandCell,
  parseShorthandSession,
  splitCell,
  splitWeekdayPrefix,
} from "@/lib/workout-shorthand";
import {
  autoLinkPlanWorkouts,
  confirmPlanMatch,
  dismissPlanMatch,
  tryAutoLinkWorkout,
  unlinkPlanWorkout,
} from "@/lib/plan-matching";
import { redirect } from "next/navigation";
import { createShoe, updateShoe } from "@/lib/shoes";
import {
  addGoalTarget,
  createGoal,
  getGoal,
  parseGoalFields,
  removeGoalTarget,
  setGoalTargets,
  toGoalPriority,
  updateGoal,
} from "@/lib/goals";
import {
  paceZoneKeys,
  paceZoneLabels,
  parsePaceOverride,
} from "@/lib/pace-zones";
import {
  mergePrescription,
  plannedIntensities,
  plannedExercisesFromJson,
  plannedSegmentsFromJson,
  showsRunSegments,
  showsStrengthExercises,
  type DistanceUnit,
  type LoadUnit,
  type PlannedIntensity,
  type PrescriptionTargets,
  distanceUnits,
  loadUnits,
} from "@/lib/prescription";
import {
  applyWeekMix,
  copyWeekSessions,
  createPlan,
  createPlanSession,
  deletePlan,
  deletePlanSession,
  deletePlanSessions,
  duplicatePlanSession,
  getPlan,
  getPlanSession,
  movePlanSessions,
  outlinePlanBlock,
  placePlanSession,
  saveBlockGrid,
  scheduleRecurringSessions,
  shiftWeekSessions,
  toPlanStatus,
  unplacePlanSession,
  updatePlan,
  updatePlanSession,
  updatePlanSessionFromShorthand,
} from "@/lib/plans";
import {
  applyTemplateToPlan,
  saveMixAsTemplate,
  saveWeekAsTemplate,
} from "@/lib/plan-templates";
import {
  assertDateInWeek,
  blockWeeks,
  mixSlotDayOffset,
  PlanOutlineError,
  weekStartsForMix,
  type MixWeekTarget,
} from "@/lib/plan-block";
import { sessionCellText } from "@/lib/plan-block-grid";
import {
  createProgressCheck,
  deleteCheckResult,
  deleteProgressCheck,
  recordCheckResult,
  scheduleRetests,
  toProgressDirection,
  updateProgressCheck,
} from "@/lib/progress-checks";
import {
  createCircuitWorkout,
  createCycleWorkout,
  createGolfWorkout,
  createRunWorkout,
  createSoftWorkout,
  createStrengthWorkout,
  createWalkWorkout,
  deleteWorkout,
  updateCircuitWorkout,
  updateCycleWorkout,
  updateRunWorkout,
  updateSoftWorkout,
  updateStrengthWorkout,
  updateWalkWorkout,
  type CircuitDetailsInput,
  type CircuitExerciseInput,
  type GolfHoleInput,
  type SoftWorkoutType,
  type StrengthExerciseInput,
} from "@/lib/workouts";
import {
  createEquipment,
  updateEquipment,
} from "@/lib/equipment";
import {
  createManualStepEntry,
  deleteManualStepEntry,
} from "@/lib/steps";
import {
  createManualSleepSession,
  deleteSleepSession,
  importSleepList,
  parseSleepImportJson,
} from "@/lib/sleep";
import { createWeighIn, deleteWeighIn } from "@/lib/weigh-ins";
import {
  createManualNutritionEntry,
  deleteNutritionEntry,
} from "@/lib/nutrition";
import {
  workoutTypes,
  type BuiltInWorkoutType,
  type EquipmentCategory,
  type WorkoutType,
} from "@/lib/db/schema";
import { importHevyList, parseHevyExportJson } from "@/lib/hevy";
import { importCronometerCsv } from "@/lib/cronometer";
import {
  importCalendarLines,
  parseCalendarTranscription,
} from "@/lib/calendar-import";
import { buildSlate } from "@/lib/calendar-photo";
import { readCalendarPhoto } from "@/lib/calendar-vision";
import {
  approveCalendarPhotoBatch,
  createCalendarPhotoBatch,
  discardCalendarPhotoBatch,
  rejectCalendarPhotoEntry,
  updateCalendarPhotoEntry,
} from "@/lib/calendar-photo-import";
import {
  commitDraft,
  createWorkoutDraft,
  discardDraft,
} from "@/lib/nl-workout";
import {
  createQualitativeEntry,
  deleteQualitativeEntry,
} from "@/lib/qualitative";
import {
  createBodyMetric,
  deleteBodyMetric,
} from "@/lib/body-metrics";
import {
  acceptProposal,
  createWeekPlanProposal,
  proposeReorder,
  proposeWeekReshuffle,
  rejectProposal,
  resolveConflictVote,
  updateProposalPayload,
} from "@/lib/coach";
import { createInjury, updateInjury } from "@/lib/injuries";
import { listGoals } from "@/lib/goals";
import { proposeWeekWithLlm } from "@/lib/llm-coach";
import { goalKinds, type GoalKind } from "@/lib/db/schema";
import { dropOrphanedUnits, fieldsForKind } from "@/lib/goal-fields";
import {
  approveGarminJsonInboxItem,
  discardGarminJsonInboxItem,
  stageGarminJsonText,
} from "@/lib/garmin-json-inbox";
import {
  stageGarminJsonZip,
  type GarminJsonStageBatchResult,
} from "@/lib/garmin-json-zip";
import { stageGarminFitBytes } from "@/lib/garmin-fit";
import {
  GARMIN_UPLOAD_HEADER_BYTES,
  inspectGarminUploadHeader,
  preflightGarminUpload,
  publicGarminImportFailure,
} from "@/lib/import-upload-guardrails";
import {
  createImportAttemptId,
  describeImportError,
  writeImportDiagnostic,
} from "@/lib/import-diagnostics";
import {
  createCustomWorkoutType,
  requireActiveCustomWorkoutType,
  setCustomWorkoutTypeArchived,
} from "@/lib/custom-workout-types";
import { isCustomWorkoutType } from "@/lib/workout-type-keys";
import { repairImportHealthIssues } from "@/lib/import-health";

function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

function num(formData: FormData, key: string) {
  const raw = str(formData, key);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function repairImportHealthAction(formData: FormData) {
  const issueIds = formData
    .getAll("issueId")
    .filter((value): value is string => typeof value === "string");
  const result = repairImportHealthIssues(issueIds);
  revalidatePath("/imports/health");
  revalidatePath("/imports");
  revalidatePath("/workouts");
  revalidatePath("/calendar");
  revalidatePath("/history");
  revalidatePath("/");
  const params = new URLSearchParams({
    repaired: String(result.repaired),
    skipped: String(result.skipped),
    ...(result.backupFilename ? { backup: result.backupFilename } : {}),
  });
  redirect(`/imports/health?${params.toString()}`);
}

function equipmentIds(formData: FormData) {
  return formData
    .getAll("equipmentIds")
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
}

export async function stageGarminJsonAction(formData: FormData) {
  const value = formData.get("file");
  if (!(value instanceof File)) {
    const rejectedName = str(formData, "rejectedFileName")
      .replace(/[\r\n]/g, " ")
      .slice(0, 255);
    const rejectedSize = Number(str(formData, "rejectedFileSize"));
    if (rejectedName && Number.isFinite(rejectedSize)) {
      const preflight = preflightGarminUpload({
        name: rejectedName,
        size: rejectedSize,
      });
      const reason = preflight.ok
        ? "The file was rejected before its contents were transferred."
        : preflight.reason;
      writeImportDiagnostic("upload_rejected", {
        attemptId: createImportAttemptId(),
        importer: "garmin_file",
        file: {
          name: rejectedName,
          byteSize: rejectedSize,
          declaredContentType: str(formData, "rejectedFileType") || null,
          contentsTransferred: false,
        },
        stage: "browser_metadata_preflight",
        reason,
      });
      return {
        staged: 0,
        duplicates: 0,
        failed: 1,
        ignored: 0,
        errors: [reason],
      };
    }
    writeImportDiagnostic("upload_rejected", {
      attemptId: createImportAttemptId(),
      importer: "garmin_file",
      stage: "request_preflight",
      reason: "missing_or_empty_file",
    });
    return {
      staged: 0,
      duplicates: 0,
      failed: 1,
      ignored: 0,
      errors: ["Choose a non-empty Garmin JSON, FIT, or ZIP file."],
    };
  }
  if (value.size === 0) {
    const reason = "The file is empty.";
    writeImportDiagnostic("upload_rejected", {
      attemptId: createImportAttemptId(),
      importer: "garmin_file",
      file: {
        name: value.name.replace(/[\r\n]/g, " ").slice(0, 255),
        byteSize: 0,
        declaredContentType: value.type || null,
      },
      stage: "request_preflight",
      reason,
    });
    return {
      staged: 0,
      duplicates: 0,
      failed: 1,
      ignored: 0,
      errors: [reason],
    };
  }
  const attemptId = createImportAttemptId();
  const file = {
    name: value.name.replace(/[\r\n]/g, " ").slice(0, 255),
    byteSize: value.size,
    declaredContentType: value.type || null,
  };
  const startedAt = Date.now();
  writeImportDiagnostic("upload_received", {
    attemptId,
    importer: "garmin_file",
    file,
  });

  const preflight = preflightGarminUpload({ name: file.name, size: file.byteSize });
  if (!preflight.ok) {
    writeImportDiagnostic("upload_rejected", {
      attemptId,
      importer: "garmin_file",
      file,
      stage: "metadata_preflight",
      reason: preflight.reason,
    });
    return {
      staged: 0,
      duplicates: 0,
      failed: 1,
      ignored: 0,
      errors: [preflight.reason],
    };
  }

  try {
    const header = new Uint8Array(
      await value.slice(0, GARMIN_UPLOAD_HEADER_BYTES).arrayBuffer(),
    );
    const headerInspection = inspectGarminUploadHeader(preflight.kind, header);
    if (!headerInspection.ok) {
      writeImportDiagnostic("upload_rejected", {
        attemptId,
        importer: "garmin_file",
        file,
        format: preflight.kind,
        stage: "signature_preflight",
        reason: headerInspection.reason,
        headerHex: Buffer.from(header.slice(0, 16)).toString("hex"),
      });
      return {
        staged: 0,
        duplicates: 0,
        failed: 1,
        ignored: 0,
        errors: [headerInspection.reason],
      };
    }

    let result: GarminJsonStageBatchResult;
    let parserDetails: Record<string, unknown> = {};
    if (preflight.kind === "zip") {
      result = stageGarminJsonZip({
        originalName: value.name,
        bytes: new Uint8Array(await value.arrayBuffer()),
        attemptId,
      });
    } else if (preflight.kind === "fit") {
      const staged = stageGarminFitBytes({
        originalName: value.name,
        bytes: new Uint8Array(await value.arrayBuffer()),
        attemptId,
      });
      parserDetails = {
        status: staged.status,
        classification: staged.classification,
        recommendation: staged.recommendation,
      };
      result = {
        staged: staged.status === "staged" ? 1 : 0,
        duplicates: staged.status === "duplicate" ? 1 : 0,
        failed: 0,
        ignored: 0,
        errors: [],
      };
    } else {
      const bytes = new Uint8Array(await value.arrayBuffer());
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const staged = stageGarminJsonText({
        originalName: value.name,
        text,
        sourceByteSize: bytes.byteLength,
        attemptId,
      });
      parserDetails = {
        status: staged.status,
        classification: staged.classification,
        recommendation: staged.recommendation,
      };
      result = {
        staged: staged.status === "staged" ? 1 : 0,
        duplicates: staged.status === "duplicate" ? 1 : 0,
        failed: 0,
        ignored: 0,
        errors: [],
      };
    }
    writeImportDiagnostic("upload_completed", {
      attemptId,
      importer: "garmin_file",
      file,
      format: preflight.kind,
      durationMs: Date.now() - startedAt,
      result,
      parserDetails,
    });
    revalidatePath("/imports");
    revalidatePath("/imports/garmin-json");
    revalidatePath("/workouts/garmin");
    revalidatePath("/history");
    return result;
  } catch (caught) {
    const reason = publicGarminImportFailure(preflight.kind, caught);
    writeImportDiagnostic("upload_failed_safely", {
      attemptId,
      importer: "garmin_file",
      file,
      format: preflight.kind,
      durationMs: Date.now() - startedAt,
      publicReason: reason,
      error: describeImportError(caught),
    });
    return {
      staged: 0,
      duplicates: 0,
      failed: 1,
      ignored: 0,
      errors: [reason],
    };
  }
}

export async function approveGarminJsonAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing staged file id.");
  const result = approveGarminJsonInboxItem(id);
  revalidatePath("/calendar");
  revalidatePath("/imports/garmin-json");
  revalidatePath("/workouts");
  revalidatePath("/workouts/garmin");
  revalidatePath("/steps");
  revalidatePath("/sleep");
  revalidatePath("/heart-rate");
  revalidatePath("/coach");
  revalidatePath("/history");
  return result;
}

export async function discardGarminJsonAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing staged file id.");
  const result = discardGarminJsonInboxItem(id);
  revalidatePath("/imports/garmin-json");
  revalidatePath("/history");
  return result;
}

export async function createShoeAction(formData: FormData) {
  const name = str(formData, "name").trim();
  if (!name) throw new Error("Shoe name is required");
  createShoe({
    name,
    brand: str(formData, "brand") || undefined,
    model: str(formData, "model") || undefined,
    insoleNotes: str(formData, "insoleNotes") || undefined,
    initialMileageMiles: num(formData, "initialMileageMiles") ?? 0,
    notes: str(formData, "notes") || undefined,
  });
  revalidatePath("/workouts");
  revalidatePath("/workouts/shoes");
  revalidatePath("/history");
}

export async function retireShoeAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing shoe id");
  updateShoe(id, { retired: true });
  revalidatePath("/workouts/shoes");
  revalidatePath("/history");
}

export async function createGoalAction(formData: FormData) {
  const name = str(formData, "name").trim();
  const kind = str(formData, "kind") as GoalKind;
  if (!name) throw new Error("Goal name is required");
  if (!goalKinds.includes(kind)) throw new Error("Invalid goal kind");

  const fields = readGoalFields(formData, kind);
  const targets = readGoalTargets(formData);
  if (!targets.length) throw new Error("Target A is required");

  const goal = createGoal({
    name,
    kind,
    startDate: str(formData, "startDate") || null,
    endDate: str(formData, "endDate") || null,
    priority: toGoalPriority(str(formData, "priority")),
    fields,
    notes: str(formData, "notes") || null,
  });
  setGoalTargets(goal.id, targets);

  // The wizard offers a check derived from the fields just entered. It is
  // created only when the box is ticked, and only from values the user typed.
  if (str(formData, "trackCheck") === "on") {
    const checkName = str(formData, "checkName").trim();
    if (checkName) {
      createProgressCheck({
        goalId: goal.id,
        name: checkName,
        unit: str(formData, "checkUnit") || null,
        direction: toProgressDirection(str(formData, "checkDirection")),
        targetValue: num(formData, "checkTargetValue"),
      });
    }
  }

  revalidatePath("/goals");
  revalidatePath(`/goals/${goal.id}`);
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/goals/${goal.id}`);
}

/**
 * Collect the kind-specific `field_*` inputs. Only the selected kind's fields
 * are rendered, so what comes back is already scoped to that kind — switching
 * kind therefore replaces the details rather than merging two kinds' worth.
 */
function readGoalFields(formData: FormData, kind: GoalKind) {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof key === "string" && key.startsWith("field_") && typeof value === "string") {
      const fieldKey = key.slice("field_".length);
      if (value.trim()) fields[fieldKey] = value.trim();
    }
  }
  // A unit select always submits a value; keep it only if its field was filled.
  dropOrphanedUnits(fieldsForKind(kind), fields);
  return fields;
}

export async function updateGoalAction(formData: FormData) {
  const id = num(formData, "id");
  const name = str(formData, "name").trim();
  const kind = str(formData, "kind") as GoalKind;
  if (id == null) throw new Error("Missing goal id");
  if (!name) throw new Error("Goal name is required");
  if (!goalKinds.includes(kind)) throw new Error("Invalid goal kind");

  const endDate = str(formData, "endDate") || null;
  const startDate = str(formData, "startDate") || null;
  // Progress pace and repeating retests both read this window; a backwards one
  // would make "40% through the goal window" meaningless.
  if (startDate && endDate && endDate < startDate) {
    throw new Error("End date cannot be before the start date");
  }

  updateGoal(id, {
    name,
    kind,
    startDate,
    endDate,
    priority: toGoalPriority(str(formData, "priority")),
    fields: readGoalFields(formData, kind),
    notes: str(formData, "notes") || null,
  });

  revalidatePath("/goals");
  revalidatePath(`/goals/${id}`);
  revalidatePath(`/goals/${id}/edit`);
  revalidatePath("/calendar");
  revalidatePath("/coach");
  revalidatePath("/plans", "layout");
  revalidatePath("/history");
  redirect(`/goals/${id}`);
}

/** Collect target_0, target_1, … in tier order, dropping untouched rows. */
function readGoalTargets(formData: FormData) {
  return [...formData.entries()]
    .filter(
      (entry): entry is [string, string] =>
        typeof entry[0] === "string" &&
        entry[0].startsWith("target_") &&
        typeof entry[1] === "string",
    )
    .map(([key, value]) => ({
      tier: Number(key.slice("target_".length)),
      value: value.trim(),
    }))
    .filter((t) => Number.isFinite(t.tier) && t.value)
    .sort((a, b) => a.tier - b.tier)
    .map((t) => t.value);
}

export async function addGoalTargetAction(formData: FormData) {
  const goalId = num(formData, "goalId");
  const description = str(formData, "description").trim();
  if (goalId == null || !description) {
    throw new Error("Target description is required");
  }
  addGoalTarget(goalId, description);
  revalidatePath("/goals");
  revalidatePath(`/goals/${goalId}`);
  revalidatePath("/history");
}

export async function removeGoalTargetAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing target id");
  const row = removeGoalTarget(id);
  revalidatePath("/goals");
  if (row) revalidatePath(`/goals/${row.goalId}`);
  revalidatePath("/history");
}

/**
 * Progress checks live on the goal but are managed from wherever you happen to
 * be — the goal's own progress page or a plan built for it — so each action
 * revalidates both and returns you to the page you submitted from.
 */
function revalidateProgress(goalId: number, returnTo: string) {
  revalidatePath("/calendar");
  revalidatePath(`/goals/${goalId}`);
  revalidatePath(`/goals/${goalId}/progress`);
  revalidatePath("/goals");
  revalidatePath("/plans", "layout");
  revalidatePath("/history");
  if (returnTo) redirect(returnTo);
}

export async function createProgressCheckAction(formData: FormData) {
  const goalId = num(formData, "goalId");
  const name = str(formData, "name").trim();
  if (goalId == null || !name) throw new Error("Progress check needs a name");

  createProgressCheck({
    goalId,
    name,
    unit: str(formData, "unit") || null,
    direction: toProgressDirection(str(formData, "direction")),
    targetValue: num(formData, "targetValue"),
    notes: str(formData, "notes") || null,
  });
  revalidateProgress(goalId, str(formData, "returnTo"));
}

export async function updateProgressCheckAction(formData: FormData) {
  const id = num(formData, "id");
  const goalId = num(formData, "goalId");
  const name = str(formData, "name").trim();
  if (id == null || goalId == null || !name) {
    throw new Error("A measurement needs a name");
  }

  updateProgressCheck(id, {
    name,
    unit: str(formData, "unit") || null,
    direction: toProgressDirection(str(formData, "direction")),
    targetValue: num(formData, "targetValue"),
    notes: str(formData, "notes") || null,
  });
  revalidateProgress(goalId, str(formData, "returnTo"));
}

export async function recordCheckResultAction(formData: FormData) {
  const checkId = num(formData, "checkId");
  const goalId = num(formData, "goalId");
  const value = num(formData, "value");
  const measuredOn = str(formData, "measuredOn");
  if (checkId == null || goalId == null || value == null || !measuredOn) {
    throw new Error("A result needs a check, a date, and a value");
  }

  recordCheckResult({
    checkId,
    measuredOn,
    value,
    notes: str(formData, "notes") || null,
    planSessionId: num(formData, "planSessionId"),
  });
  revalidateProgress(goalId, str(formData, "returnTo"));
}

export async function scheduleRetestsAction(formData: FormData) {
  const planId = num(formData, "planId");
  const checkId = num(formData, "checkId");
  const goalId = num(formData, "goalId");
  const firstDate = str(formData, "firstDate");
  if (planId == null || checkId == null || goalId == null || !firstDate) {
    throw new Error("A retest needs a plan, a check, and a date");
  }

  scheduleRetests({
    planId,
    checkId,
    firstDate,
    everyWeeks: num(formData, "everyWeeks"),
    until: str(formData, "until") || null,
  });
  revalidatePath("/calendar");
  revalidateProgress(goalId, str(formData, "returnTo"));
}

export async function deleteCheckResultAction(formData: FormData) {
  const id = num(formData, "id");
  const goalId = num(formData, "goalId");
  if (id == null || goalId == null) throw new Error("Missing result id");
  deleteCheckResult(id);
  revalidateProgress(goalId, str(formData, "returnTo"));
}

export async function deleteProgressCheckAction(formData: FormData) {
  const id = num(formData, "id");
  const goalId = num(formData, "goalId");
  if (id == null || goalId == null) throw new Error("Missing check id");
  deleteProgressCheck(id);
  revalidateProgress(goalId, str(formData, "returnTo"));
}

export async function setGoalStatusAction(formData: FormData) {
  const id = num(formData, "id");
  const status = str(formData, "status");
  if (id == null || !status) throw new Error("Missing goal fields");
  updateGoal(id, { status });
  revalidatePath("/goals");
  revalidatePath(`/goals/${id}`);
  revalidatePath("/calendar");
  revalidatePath("/history");
}

export async function createPlanAction(formData: FormData) {
  const goalId = num(formData, "goalId");
  const name = str(formData, "name").trim();
  if (goalId == null || !name) throw new Error("Plan requires goal and name");
  const plan = createPlan({
    goalId,
    name,
    notes: str(formData, "notes") || null,
  });
  revalidatePath("/plans");
  revalidatePath(`/goals/${goalId}`);
  revalidatePath("/history");
  redirect(`/plans/${plan.id}/build`);
}

export async function createPlanSessionAction(formData: FormData) {
  const planId = num(formData, "planId");
  const title = str(formData, "title").trim();
  const scheduledDate = str(formData, "scheduledDate");
  if (planId == null || !title || !scheduledDate) {
    throw new Error("Session requires plan, title, and date");
  }

  const everyInterval = num(formData, "everyInterval");
  const everyUnit = str(formData, "everyUnit").trim() || "days";
  const until = str(formData, "until").trim() || null;
  const detail = mergePrescription({}, prescriptionFromForm(formData));
  const shared = {
    planId,
    title,
    activityType: str(formData, "activityType") || "other",
    detail,
    notes: str(formData, "notes") || null,
    phase: str(formData, "phase").trim() || null,
  };

  const everyDays =
    everyInterval && everyInterval > 0
      ? everyUnit === "weeks"
        ? everyInterval * 7
        : everyInterval
      : null;

  if (everyDays) {
    scheduleRecurringSessions({
      ...shared,
      firstDate: scheduledDate,
      everyDays,
      until,
    });
  } else {
    createPlanSession({
      ...shared,
      scheduledDate,
    });
  }
  revalidatePlan(planId);
}

export async function saveGuidedRunSessionAction(formData: FormData): Promise<{ id?: number; errors?: RunBuilderErrors }> {
  const planId = num(formData, "planId");
  if (planId == null) return { errors: { plan: "Plan not found." } };
  let draft: RunBuilderDraft;
  try { draft = JSON.parse(str(formData, "draftJson")); }
  catch { return { errors: { kind: "Reopen the run form and try again." } }; }
  const result = saveGuidedRunSession({
    planId, id: num(formData, "id"), weekStart: str(formData, "weekStart"),
    scheduledDate: str(formData, "scheduledDate").trim() || null,
    title: str(formData, "title"), notes: str(formData, "notes") || null, draft,
  });
  if (!result.errors) {
    revalidatePlan(planId);
    if (result.id) revalidatePath(`/plans/sessions/${result.id}/compare`);
  }
  return result;
}

/** A log that names no plan session may still be the obvious one for today. */
function linkIfUnplanned(
  bundle: { workout: { id: number; planSessionId: number | null } } | null | undefined,
) {
  if (bundle && !bundle.workout.planSessionId) tryAutoLinkWorkout(bundle.workout.id);
  return bundle;
}

/** Every plan mutation touches the same surfaces; keep them in one place. */
function revalidatePlan(planId: number) {
  // A plan written after its workouts were logged links them like an import would.
  autoLinkPlanWorkouts(planId);
  revalidatePath("/plans");
  revalidatePath(`/plans/${planId}`);
  revalidatePath(`/plans/${planId}/build`);
  revalidatePath("/calendar");
  revalidatePath("/coach");
  revalidatePath("/history");
}

function prescriptionFromForm(formData: FormData): PrescriptionTargets {
  const intensityRaw = str(formData, "plannedIntensity");
  const distanceUnitRaw = str(formData, "plannedDistanceUnit");
  const loadUnitRaw = str(formData, "plannedLoadUnit");
  const activityType = str(formData, "activityType") || "other";
  const exercises = plannedExercisesFromJson(
    str(formData, "plannedExercisesJson"),
  );
  const segments = plannedSegmentsFromJson(
    str(formData, "plannedSegmentsJson"),
  );
  const strength = showsStrengthExercises(activityType);
  const endurance = showsRunSegments(activityType);
  return {
    prescription: str(formData, "detail").trim() || null,
    plannedDistance: endurance || (!strength && !endurance)
      ? num(formData, "plannedDistance")
      : null,
    plannedDistanceUnit: distanceUnits.includes(distanceUnitRaw as DistanceUnit)
      ? (distanceUnitRaw as DistanceUnit)
      : null,
    plannedDurationMinutes:
      endurance || (!strength && !endurance)
        ? num(formData, "plannedDurationMinutes")
        : null,
    // Run intensity lives on segments; clear session-level intensity for that family.
    plannedIntensity:
      endurance
        ? null
        : plannedIntensities.includes(intensityRaw as PlannedIntensity)
          ? (intensityRaw as PlannedIntensity)
          : null,
    plannedRpe: num(formData, "plannedRpe"),
    // Strength uses per-exercise load; clear overall scalars so they don't linger.
    plannedSets: strength ? null : num(formData, "plannedSets"),
    plannedReps: strength ? null : num(formData, "plannedReps"),
    plannedLoad: strength ? null : num(formData, "plannedLoad"),
    plannedLoadUnit: strength
      ? null
      : loadUnits.includes(loadUnitRaw as LoadUnit)
        ? (loadUnitRaw as LoadUnit)
        : null,
    plannedExercises: strength ? exercises : null,
    plannedSegments: endurance ? segments : null,
  };
}

export async function updatePlanSessionAction(formData: FormData) {
  const id = num(formData, "id");
  const planId = num(formData, "planId");
  const title = str(formData, "title").trim();
  const scheduledDate = str(formData, "scheduledDate").trim() || null;
  if (id == null || planId == null || !title) {
    throw new Error("Session requires an id, plan, and title");
  }

  const session = getPlanSession(id);
  if (!session) throw new Error("Session not found");

  // Preserve anything else already in detail (proposedBy, etc.).
  let existing: Record<string, unknown> = {};
  try {
    existing = JSON.parse(session.detailJson) as Record<string, unknown>;
  } catch {
    existing = {};
  }

  updatePlanSession(id, {
    title,
    scheduledDate,
    // A retest's type is set when it is scheduled and is not a training type,
    // so the edit form never offers to change it.
    ...(session.progressCheckId
      ? {}
      : { activityType: str(formData, "activityType") || "other" }),
    detail: mergePrescription(existing, prescriptionFromForm(formData)),
    notes: str(formData, "notes") || null,
    phase: str(formData, "phase").trim() || null,
  });
  revalidatePlan(planId);
  revalidatePath(`/plans/sessions/${id}/compare`);
}

export async function deletePlanSessionAction(formData: FormData) {
  const id = num(formData, "id");
  const planId = num(formData, "planId");
  if (id == null || planId == null) throw new Error("Missing session id");
  deletePlanSession(id);
  revalidatePlan(planId);
}

export async function updatePlanAction(formData: FormData) {
  const id = num(formData, "id");
  const name = str(formData, "name").trim();
  if (id == null || !name) throw new Error("Plan requires an id and a name");
  updatePlan(id, { name, notes: str(formData, "notes") || null });
  revalidatePlan(id);
}

export async function setPlanStatusAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing plan id");
  updatePlan(id, { status: toPlanStatus(str(formData, "status")) });
  revalidatePlan(id);
}

export async function deletePlanAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing plan id");
  deletePlan(id);
  revalidatePlan(id);
  redirect("/plans");
}

export async function copyWeekSessionsAction(formData: FormData) {
  const planId = num(formData, "planId");
  const fromWeekStart = str(formData, "fromWeekStart");
  const toWeekStart = str(formData, "toWeekStart");
  if (planId == null || !fromWeekStart || !toWeekStart) {
    throw new Error("Copy week needs a plan and both week starts");
  }
  copyWeekSessions({ planId, fromWeekStart, toWeekStart });
  revalidatePlan(planId);
}

export async function shiftWeekSessionsAction(formData: FormData) {
  const planId = num(formData, "planId");
  const weekStart = str(formData, "weekStart");
  const days = num(formData, "days");
  if (planId == null || !weekStart || days == null) {
    throw new Error("Shift week needs a plan, week start, and days");
  }
  shiftWeekSessions({ planId, weekStart, days });
  revalidatePlan(planId);
}

export async function saveWeekAsTemplateAction(formData: FormData) {
  const planId = num(formData, "planId");
  const weekStart = str(formData, "weekStart");
  const name = str(formData, "name").trim();
  if (planId == null || !weekStart || !name) {
    throw new Error("Saving a template needs a plan, week, and name");
  }
  saveWeekAsTemplate({
    planId,
    weekStart,
    name,
    notes: str(formData, "notes") || null,
  });
  revalidatePlan(planId);
}

export async function applyTemplateAction(formData: FormData) {
  const planId = num(formData, "planId");
  const weekStart = str(formData, "weekStart");
  if (planId == null || !weekStart) {
    throw new Error("Applying a template needs a plan and week start");
  }
  const savedTemplateId = num(formData, "savedTemplateId");
  const builtInKind = str(formData, "builtInKind").trim() || null;
  applyTemplateToPlan({
    planId,
    weekStart,
    savedTemplateId,
    builtInKind: savedTemplateId == null ? builtInKind : null,
    unplaced: formData.get("unplaced") === "1",
  });
  revalidatePlan(planId);
}

export async function outlinePlanBlockAction(formData: FormData): Promise<{ error: string | null }> {
  const planId = num(formData, "planId");
  const anchorDate = str(formData, "anchorDate");
  const weekCount = num(formData, "weekCount");
  if (planId == null || !anchorDate || weekCount == null) {
    return { error: "Choose a block end date and enter the number of weeks." };
  }
  try {
    outlinePlanBlock({
      planId,
      anchorDate,
      weekCount,
      setGoalEndDate: formData.get("setGoalEndDate") === "1",
      addRaceSession: formData.get("addRaceSession") === "1",
    });
  } catch (error) {
    if (error instanceof PlanOutlineError) return { error: error.message };
    console.error("Could not save plan outline", error);
    return { error: "Could not save the outline. Your changes were not saved. Try again." };
  }
  const plan = getPlan(planId);
  if (plan) revalidatePath(`/goals/${plan.goalId}`);
  revalidatePlan(planId);
  return { error: null };
}

function mixSlotsFromForm(formData: FormData) {
  const shorthand = str(formData, "mixShorthand").trim();
  if (shorthand) {
    // One line per session; "Sat: Long 16" pins it to that weekday.
    return splitCell(shorthand).flatMap((line) => {
      const { dayOffset, text } = splitWeekdayPrefix(line);
      return parseShorthandCell(text).map((session) => ({
        title: session.title,
        activityType: session.activityType,
        detail: mergePrescription({}, session.detail),
        notes: session.notes,
        dayOffset,
      }));
    });
  }
  const raw = str(formData, "slotsJson").trim();
  if (raw) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("Weekly mix slots were not valid JSON");
    }
    if (!Array.isArray(parsed)) throw new Error("Weekly mix slots must be a list");
    const fromJson = parsed.map((slot) => {
      const row = slot as {
        title?: string;
        activityType?: string;
        detail?: string;
        dayOffset?: number | null;
      };
      return {
        title: (row.title ?? "").trim(),
        activityType: row.activityType || "other",
        detail: { prescription: (row.detail ?? "").trim() || undefined },
        dayOffset: mixSlotDayOffset(row.dayOffset),
      };
    }).filter((slot) => slot.title);
    if (fromJson.length) return fromJson;
  }
  const titles = formData.getAll("slotTitle").map((v) => String(v));
  const types = formData.getAll("slotActivityType").map((v) => String(v));
  const details = formData.getAll("slotDetail").map((v) => String(v));
  const days = formData.getAll("slotDayOffset").map((v) => String(v));
  return titles
    .map((title, index) => ({
      title: title.trim(),
      activityType: types[index] || "other",
      detail: { prescription: (details[index] ?? "").trim() || undefined },
      dayOffset: mixSlotDayOffset(days[index]),
    }))
    .filter((slot) => slot.title);
}

function mixTargetFromForm(
  formData: FormData,
  weekCount: number | null,
): MixWeekTarget {
  const target = str(formData, "mixTarget").trim() || "all";
  if (target === "week") {
    const weekNumber = num(formData, "mixWeekNumber") ?? weekCount ?? 1;
    return { kind: "week", weekNumber };
  }
  if (target === "range") {
    return {
      kind: "range",
      from: num(formData, "mixFrom") ?? 1,
      to: num(formData, "mixTo") ?? weekCount ?? 1,
    };
  }
  return { kind: "all" };
}

export async function applyWeekMixAction(formData: FormData) {
  const planId = num(formData, "planId");
  if (planId == null) throw new Error("Weekly mix needs a plan");
  const plan = getPlan(planId);
  if (!plan) throw new Error("Plan not found");
  const anchor = plan.blockEndDate;
  if (!plan.blockWeekCount || !anchor) {
    throw new Error("Outline the block before stamping a weekly mix");
  }
  const slots = mixSlotsFromForm(formData);
  if (!slots.length) throw new Error("Add at least one session to the mix");
  const weeks = blockWeeks(anchor, plan.blockWeekCount);
  const weekStarts = weekStartsForMix(weeks, mixTargetFromForm(formData, plan.blockWeekCount));
  applyWeekMix({
    planId,
    weekStarts,
    slots,
    replace: formData.get("replace") === "1",
  });
  const templateName = str(formData, "saveAsTemplate").trim();
  if (templateName) {
    saveMixAsTemplate({ name: templateName, slots });
  }
  revalidatePlan(planId);
}

export async function placePlanSessionAction(formData: FormData) {
  const id = num(formData, "id");
  const planId = num(formData, "planId");
  const scheduledDate = str(formData, "scheduledDate");
  if (id == null || planId == null || !scheduledDate) {
    throw new Error("Pin needs a session and a day");
  }
  placePlanSession(id, scheduledDate);
  revalidatePlan(planId);
}

/** Move a session to a day in its week, or back to Anytime with a blank date. */
export async function setPlanSessionDayAction(formData: FormData) {
  const id = num(formData, "id");
  const planId = num(formData, "planId");
  const scheduledDate = str(formData, "scheduledDate").trim();
  if (id == null || planId == null) throw new Error("Missing session id");
  if (scheduledDate) placePlanSession(id, scheduledDate);
  else unplacePlanSession(id);
  revalidatePlan(planId);
}

/** Rewrite one session from a single shorthand line. */
export async function updatePlanSessionFromShorthandAction(formData: FormData) {
  const id = num(formData, "id");
  const planId = num(formData, "planId");
  const text = str(formData, "shorthand").trim();
  if (id == null || planId == null) throw new Error("Missing session id");
  if (splitCell(text).length !== 1) {
    throw new Error("Edit one session at a time — use Add for more");
  }
  // Text without a type keyword keeps the session's own type.
  const session = getPlanSession(id);
  if (!session) throw new Error("Session not found");
  if (session.progressCheckId) throw new Error("A retest is edited from its check");
  // Unchanged text keeps a hand-written title, as the block grid does.
  if (text === sessionCellText(session)) return;
  const item = parseShorthandSession(text, session.activityType);
  if (!item) throw new Error("Type the session in shorthand");
  updatePlanSessionFromShorthand(id, item);
  revalidatePlan(planId);
  revalidatePath(`/plans/sessions/${id}/compare`);
}

export async function duplicatePlanSessionAction(formData: FormData) {
  const id = num(formData, "id");
  const planId = num(formData, "planId");
  if (id == null || planId == null) throw new Error("Missing session id");
  duplicatePlanSession(id);
  revalidatePlan(planId);
}

export async function unplacePlanSessionAction(formData: FormData) {
  const id = num(formData, "id");
  const planId = num(formData, "planId");
  if (id == null || planId == null) throw new Error("Missing session id");
  unplacePlanSession(id);
  revalidatePlan(planId);
}

export async function addUnplacedPlanSessionAction(formData: FormData) {
  const planId = num(formData, "planId");
  const weekStart = str(formData, "weekStart");
  const shorthand = str(formData, "shorthand").trim();
  const scheduledDate = str(formData, "scheduledDate").trim() || null;
  if (shorthand && planId != null && weekStart) {
    if (scheduledDate) assertDateInWeek(scheduledDate, weekStart);
    const plan = getPlan(planId);
    const goal = plan ? getGoal(plan.goalId) : null;
    const fallbackType = defaultActivityTypeForGoalKind(goal?.kind);
    // "5 easy" × 3 is three easy runs; capped at a week's worth.
    const copies = Math.min(7, Math.max(1, Math.floor(num(formData, "copies") ?? 1)));
    const parsed = parseShorthandCell(shorthand, fallbackType);
    const items = Array.from({ length: copies }, () => parsed).flat();
    items.forEach((session, index) => {
      createPlanSession({
        planId,
        weekStart,
        scheduledDate,
        title: session.title,
        activityType: session.activityType,
        detail: mergePrescription({}, session.detail),
        notes: session.notes,
        phase: str(formData, "phase").trim() || null,
        sortOrder: index,
      });
    });
    revalidatePlan(planId);
    return;
  }
  const title = str(formData, "title").trim();
  if (planId == null || !weekStart || !title) {
    throw new Error("Add to week needs a plan, week, and title");
  }
  if (scheduledDate) assertDateInWeek(scheduledDate, weekStart);
  createPlanSession({
    planId,
    weekStart,
    scheduledDate,
    title,
    activityType: str(formData, "activityType") || "other",
    detail: mergePrescription({}, prescriptionFromForm(formData)),
    notes: str(formData, "notes") || null,
    phase: str(formData, "phase").trim() || null,
  });
  revalidatePlan(planId);
}

export async function bulkDeletePlanSessionsAction(formData: FormData) {
  const planId = num(formData, "planId");
  if (planId == null) throw new Error("Missing plan id");
  const ids = formData
    .getAll("sessionId")
    .map((value) => Number(value))
    .filter((id) => Number.isFinite(id));
  if (!ids.length) throw new Error("Select at least one session");
  deletePlanSessions(ids);
  revalidatePlan(planId);
}

export async function bulkMovePlanSessionsAction(formData: FormData) {
  const planId = num(formData, "planId");
  const days = num(formData, "days");
  if (planId == null || days == null) {
    throw new Error("Bulk move needs a plan and day offset");
  }
  const ids = formData
    .getAll("sessionId")
    .map((value) => Number(value))
    .filter((id) => Number.isFinite(id));
  if (!ids.length) throw new Error("Select at least one session");
  movePlanSessions(ids, days);
  revalidatePlan(planId);
}

export async function createStrengthWorkoutAction(formData: FormData) {
  const startedAt = str(formData, "startedAt");
  const exercisesJson = str(formData, "exercisesJson");
  if (!startedAt) throw new Error("Date/time is required");
  if (!exercisesJson) throw new Error("Exercises are required");

  let exercises: StrengthExerciseInput[];
  try {
    exercises = JSON.parse(exercisesJson) as StrengthExerciseInput[];
  } catch {
    throw new Error("Invalid exercises payload");
  }
  const circuits = sessionCircuitsFromForm(formData);
  if (!exercises.length && !circuits.length) {
    throw new Error("Add at least one exercise or circuit");
  }

  const type = str(formData, "type") === "calisthenics" ? "calisthenics" : "strength";
  linkIfUnplanned(createStrengthWorkout({
    type,
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    planSessionId: num(formData, "planSessionId"),
    exercises,
    circuits,
    equipmentIds: equipmentIds(formData),
  }));
  revalidatePath("/workouts");
  revalidatePath("/calendar");
  revalidatePath("/history");
}

function runDetailsFromForm(formData: FormData) {
  const stoppagesRaw = str(formData, "stoppages");
  const stoppages = stoppagesRaw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const hrZonesRaw = str(formData, "hrZoneSecondsJson").trim();
  const mileSplitsRaw = str(formData, "mileSplitsJson").trim();

  return {
    distanceMiles: num(formData, "distanceMiles"),
    durationSeconds: (() => {
      const mins = num(formData, "durationMinutes");
      const secs = num(formData, "durationSeconds");
      if (mins == null && secs == null) return null;
      return Math.round((mins ?? 0) * 60 + (secs ?? 0));
    })(),
    stoppages,
    runType: str(formData, "runType") || null,
    warmupNotes: str(formData, "warmupNotes") || null,
    cooldownNotes: str(formData, "cooldownNotes") || null,
    stretching: str(formData, "stretching") || null,
    shoeId: num(formData, "shoeId"),
    insoleNotes: str(formData, "insoleNotes") || null,
    company: str(formData, "company") || null,
    avgHr: num(formData, "avgHr"),
    maxHr: num(formData, "maxHr"),
    elevationFt: num(formData, "elevationFt"),
    calories: num(formData, "calories"),
    aerobicTrainingEffect: num(formData, "aerobicTrainingEffect"),
    avgCadence: num(formData, "avgCadence"),
    hrZoneSecondsJson: hrZonesRaw || null,
    mileSplitsJson: mileSplitsRaw || null,
  };
}

export async function createRunWorkoutAction(formData: FormData) {
  const startedAt = str(formData, "startedAt");
  if (!startedAt) throw new Error("Date/time is required");

  linkIfUnplanned(createRunWorkout({
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    planSessionId: num(formData, "planSessionId"),
    run: runDetailsFromForm(formData),
    equipmentIds: equipmentIds(formData),
  }));
  revalidatePath("/workouts");
  revalidatePath("/workouts/shoes");
  revalidatePath("/calendar");
  revalidatePath("/history");
}

export async function createCycleWorkoutAction(formData: FormData) {
  const startedAt = str(formData, "startedAt");
  if (!startedAt) throw new Error("Date/time is required");
  linkIfUnplanned(createCycleWorkout({
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    planSessionId: num(formData, "planSessionId"),
    cycle: {
      distanceMiles: num(formData, "distanceMiles"),
      durationSeconds: (() => {
        const mins = num(formData, "durationMinutes");
        const secs = num(formData, "durationSeconds");
        if (mins == null && secs == null) return null;
        return Math.round((mins ?? 0) * 60 + (secs ?? 0));
      })(),
      elevationFt: num(formData, "elevationFt"),
      cycleType: str(formData, "cycleType") || null,
      avgPower: num(formData, "avgPower"),
      avgHr: num(formData, "avgHr"),
      bikeNotes: str(formData, "bikeNotes") || null,
    },
    equipmentIds: equipmentIds(formData),
  }));
  revalidatePath("/workouts");
  revalidatePath("/calendar");
  revalidatePath("/history");
}

export async function createWalkWorkoutAction(formData: FormData) {
  const startedAt = str(formData, "startedAt");
  if (!startedAt) throw new Error("Date/time is required");
  linkIfUnplanned(createWalkWorkout({
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    planSessionId: num(formData, "planSessionId"),
    walk: {
      distanceMiles: num(formData, "distanceMiles"),
      durationSeconds: (() => {
        const mins = num(formData, "durationMinutes");
        const secs = num(formData, "durationSeconds");
        if (mins == null && secs == null) return null;
        return Math.round((mins ?? 0) * 60 + (secs ?? 0));
      })(),
      steps: num(formData, "steps"),
      terrain: str(formData, "terrain") || null,
      shoeId: num(formData, "shoeId"),
      company: str(formData, "company") || null,
    },
    equipmentIds: equipmentIds(formData),
  }));
  revalidatePath("/workouts");
  revalidatePath("/workouts/shoes");
  revalidatePath("/calendar");
  revalidatePath("/history");
}

export async function updateWalkWorkoutAction(formData: FormData) {
  const id = num(formData, "id");
  const startedAt = str(formData, "startedAt");
  if (id == null) throw new Error("Missing workout id");
  if (!startedAt) throw new Error("Date/time is required");
  updateWalkWorkout(id, {
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    walk: {
      distanceMiles: num(formData, "distanceMiles"),
      durationSeconds: (() => {
        const mins = num(formData, "durationMinutes");
        const secs = num(formData, "durationSeconds");
        if (mins == null && secs == null) return null;
        return Math.round((mins ?? 0) * 60 + (secs ?? 0));
      })(),
      steps: num(formData, "steps"),
      terrain: str(formData, "terrain") || null,
      shoeId: num(formData, "shoeId"),
      company: str(formData, "company") || null,
    },
    equipmentIds: equipmentIds(formData),
  });
  revalidatePath("/workouts");
  revalidatePath(`/workouts/${id}`);
  revalidatePath("/workouts/shoes");
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/workouts/${id}`);
}

function sportFields(formData: FormData) {
  const fields: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof key === "string" && key.startsWith("sport_") && typeof value === "string") {
      const fieldKey = key.slice("sport_".length);
      if (value.trim()) fields[fieldKey] = value.trim();
    }
  }
  return fields;
}

export async function createSoftWorkoutAction(formData: FormData) {
  const startedAt = str(formData, "startedAt");
  const typeRaw = str(formData, "type");
  const type: SoftWorkoutType =
    typeRaw === "other" || typeRaw === "mobility"
      ? typeRaw
      : requireActiveCustomWorkoutType(typeRaw).type;
  if (!startedAt) throw new Error("Date/time is required");
  const sportTemplateId = str(formData, "sportTemplateId") || null;
  const created = createSoftWorkout({
    type,
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    planSessionId: num(formData, "planSessionId"),
    soft: {
      activityName: str(formData, "activityName") || null,
      durationSeconds: (() => {
        const mins = num(formData, "durationMinutes");
        if (mins == null) return null;
        return Math.round(mins * 60);
      })(),
      intensity: str(formData, "intensity") || null,
      detail: {
        notes: str(formData, "detail") || "",
        sportTemplateId,
        sportFields: sportFields(formData),
      },
    },
    equipmentIds: equipmentIds(formData),
  });
  linkIfUnplanned(created);
  revalidatePath("/workouts");
  revalidatePath("/calendar");
  revalidatePath("/history");
  if (isCustomWorkoutType(type) && created) {
    redirect(`/workouts/${created.workout.id}`);
  }
}

export type CustomWorkoutTypeActionResult = {
  ok: boolean;
  message: string;
};

export async function createCustomWorkoutTypeAction(
  formData: FormData,
): Promise<CustomWorkoutTypeActionResult> {
  try {
    const created = createCustomWorkoutType({
      name: str(formData, "name"),
      description: str(formData, "description") || null,
    });
    revalidatePath("/workouts");
    revalidatePath("/workouts/types");
    revalidatePath("/history");
    return { ok: true, message: `${created.name} is ready to log.` };
  } catch (caught) {
    return {
      ok: false,
      message:
        caught instanceof Error
          ? caught.message
          : "Exercise OS could not create that exercise type.",
    };
  }
}

export async function setCustomWorkoutTypeArchivedAction(
  formData: FormData,
) {
  const type = str(formData, "type");
  if (!isCustomWorkoutType(type)) throw new Error("Invalid custom exercise type.");
  setCustomWorkoutTypeArchived(type, str(formData, "archived") === "true");
  revalidatePath("/workouts");
  revalidatePath("/workouts/types");
  revalidatePath("/history");
}

export async function importHevyJsonAction(formData: FormData) {
  const raw = str(formData, "json");
  if (!raw.trim()) throw new Error("Paste Hevy JSON to import");
  const payloads = parseHevyExportJson(raw);
  const result = importHevyList(payloads);
  revalidatePath("/workouts");
  revalidatePath("/imports");
  revalidatePath("/imports/hevy");
  revalidatePath("/history");
  return result;
}

export async function importCronometerCsvAction(formData: FormData) {
  const raw = str(formData, "csv");
  if (!raw.trim()) throw new Error("Paste Cronometer CSV to import");
  const result = importCronometerCsv(raw);
  revalidatePath("/imports");
  revalidatePath("/imports/cronometer");
  revalidatePath("/history");
  return result;
}

export async function importGarminActivitiesCsvAction(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    throw new Error("Choose a Garmin activities CSV file to import");
  }
  const raw = await file.text();
  if (!raw.trim()) throw new Error("CSV file is empty");
  const { importGarminActivitiesCsv } = await import("@/lib/garmin-csv");
  const result = importGarminActivitiesCsv(raw);
  revalidatePath("/imports");
  revalidatePath("/imports/garmin-csv");
  revalidatePath("/workouts");
  revalidatePath("/workouts/garmin");
  revalidatePath("/history");
  return result;
}

export async function resolveGarminActivityReviewAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing activity id");
  const workoutType = str(formData, "workoutType") as
    | "run"
    | "cycle"
    | "walk"
    | "swim"
    | "strength"
    | "calisthenics"
    | "mobility"
    | "other";
  const allowed = [
    "run",
    "cycle",
    "walk",
    "swim",
    "strength",
    "calisthenics",
    "mobility",
    "other",
  ];
  if (!allowed.includes(workoutType)) {
    throw new Error("Pick a valid workout type");
  }
  const { resolveGarminActivityReview } = await import("@/lib/garmin-csv");
  const result = resolveGarminActivityReview({
    id,
    workoutType,
    startedAt: str(formData, "startedAt") || null,
    rememberMapping: formData.get("rememberMapping") === "1",
  });
  revalidatePath("/imports/garmin-csv");
  revalidatePath("/workouts");
  revalidatePath("/workouts/garmin");
  revalidatePath(`/workouts/garmin/${id}`);
  if (result.workoutId) revalidatePath(`/workouts/${result.workoutId}`);
  revalidatePath("/history");
  return result;
}

export async function deleteGarminTypeMappingAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing mapping id");
  const { deleteGarminTypeMapping } = await import("@/lib/garmin-csv");
  deleteGarminTypeMapping(id);
  revalidatePath("/imports/garmin-csv");
  revalidatePath("/history");
}

export async function dismissGarminActivityReviewAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing activity id");
  const { dismissGarminActivityReview } = await import("@/lib/garmin-csv");
  dismissGarminActivityReview(id);
  revalidatePath("/imports/garmin-csv");
  revalidatePath("/workouts/garmin");
  revalidatePath(`/workouts/garmin/${id}`);
  revalidatePath("/history");
}

export async function importCalendarTextAction(formData: FormData) {
  const raw = str(formData, "text");
  if (!raw.trim()) throw new Error("Paste calendar transcription text");
  const lines = parseCalendarTranscription(raw);
  if (!lines.length) {
    throw new Error(
      "No dated lines found. Use formats like: 2024-03-12 | easy 5 mi",
    );
  }
  const result = importCalendarLines(lines);
  revalidatePath("/workouts");
  revalidatePath("/imports");
  revalidatePath("/imports/calendar");
  revalidatePath("/history");
  return result;
}

export async function logGolfWorkoutAction(formData: FormData) {
  const courseName = str(formData, "courseName").trim();
  const startedAt = str(formData, "startedAt");
  if (!courseName) throw new Error("Course name is required");
  if (!startedAt) throw new Error("Date/time is required");

  // The scorecard arrives as JSON from the live-totalling grid; totals are
  // recomputed server-side from it rather than trusted from the client.
  let holes: GolfHoleInput[] = [];
  const holesJson = str(formData, "holesJson");
  if (holesJson) {
    try {
      const parsed = JSON.parse(holesJson) as GolfHoleInput[];
      if (Array.isArray(parsed)) {
        holes = parsed.filter(
          (hole) =>
            Number.isInteger(hole?.holeNumber) &&
            // Keep only holes carrying at least one recorded value.
            (hole.strokes != null ||
              hole.putts != null ||
              hole.fairwayHit != null ||
              hole.greenInRegulation != null ||
              hole.penalties != null),
        );
      }
    } catch {
      throw new Error("The scorecard could not be read");
    }
  }

  const durationMinutes = num(formData, "durationMinutes");
  const created = createGolfWorkout({
    startedAt,
    notes: str(formData, "notes") || null,
    golf: {
      courseName,
      tees: str(formData, "tees") || null,
      holesPlayed: num(formData, "holesPlayed") ?? 18,
      transport: str(formData, "transport") || null,
      durationSeconds: durationMinutes != null ? durationMinutes * 60 : null,
      distanceMiles: num(formData, "distanceMiles"),
      weather: str(formData, "weather") || null,
      holes,
    },
  });

  revalidatePath("/workouts");
  revalidatePath("/history");
  redirect(`/workouts/${created?.workout.id ?? ""}`);
}

/**
 * One circuit block as sent by the circuit editor. Every number is checked
 * here rather than trusted from the client.
 */
function circuitInputFrom(raw: unknown, label: string): CircuitDetailsInput {
  const c = (raw ?? {}) as Record<string, unknown>;
  const n = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : null;
  const workSeconds = n(c.workSeconds);
  const rounds = n(c.rounds);
  if (workSeconds == null || workSeconds <= 0) {
    throw new Error(`${label}: work interval must be more than 0 seconds`);
  }
  if (rounds == null || rounds < 1 || !Number.isInteger(rounds)) {
    throw new Error(`${label}: rounds must be a whole number of at least 1`);
  }
  if (rounds > 100) throw new Error(`${label}: rounds can be at most 100`);

  const exercises = (Array.isArray(c.exercises) ? c.exercises : [])
    .filter(
      (ex): ex is Record<string, unknown> =>
        typeof ex === "object" &&
        ex !== null &&
        typeof (ex as { name?: unknown }).name === "string" &&
        Boolean(((ex as { name: string }).name).trim()),
    )
    .map(
      (ex): CircuitExerciseInput => ({
        name: String(ex.name),
        weight: n(ex.weight),
        weightUnit: typeof ex.weightUnit === "string" ? ex.weightUnit : "lb",
        notes: typeof ex.notes === "string" ? ex.notes : null,
        reps: Array.isArray(ex.reps) ? ex.reps.map((r) => n(r)) : [],
      }),
    );
  if (!exercises.length) throw new Error(`${label}: add at least one station`);

  const roundsCompleted = n(c.roundsCompleted);
  const durationSeconds = n(c.durationSeconds);
  const section =
    c.section === "warmup" || c.section === "cooldown" ? c.section : "main";
  return {
    name: typeof c.name === "string" ? c.name : null,
    sortOrder: n(c.sortOrder) ?? undefined,
    section,
    workSeconds,
    restSeconds: Math.max(0, n(c.restSeconds) ?? 0),
    rounds,
    roundsCompleted:
      roundsCompleted != null && roundsCompleted >= 0 && roundsCompleted < rounds
        ? Math.round(roundsCompleted)
        : null,
    roundRestSeconds: Math.max(0, n(c.roundRestSeconds) ?? 0),
    durationSeconds: durationSeconds != null && durationSeconds > 0 ? durationSeconds : null,
    exercises,
  };
}

function parseJsonField(formData: FormData, key: string, what: string): unknown {
  try {
    return JSON.parse(str(formData, key) || "null") as unknown;
  } catch {
    throw new Error(`The ${what} could not be read`);
  }
}

function circuitDetailsFromForm(formData: FormData): CircuitDetailsInput {
  return circuitInputFrom(parseJsonField(formData, "circuitJson", "circuit"), "Circuit");
}

/** Circuit parts of a strength or calisthenics session. */
function sessionCircuitsFromForm(formData: FormData): CircuitDetailsInput[] {
  const raw = parseJsonField(formData, "circuitsJson", "circuit list");
  if (!Array.isArray(raw)) return [];
  return raw.map((c, i) => circuitInputFrom(c, `Circuit ${i + 1}`));
}

export async function logCircuitWorkoutAction(formData: FormData) {
  const startedAt = str(formData, "startedAt");
  if (!startedAt) throw new Error("Date/time is required");
  const created = linkIfUnplanned(
    createCircuitWorkout({
      startedAt,
      location: str(formData, "location") || null,
      notes: str(formData, "notes") || null,
      planSessionId: num(formData, "planSessionId"),
      circuit: circuitDetailsFromForm(formData),
      equipmentIds: equipmentIds(formData),
    }),
  );
  revalidatePath("/workouts");
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/workouts/${created?.workout.id ?? ""}`);
}

export async function updateCircuitWorkoutAction(formData: FormData) {
  const id = num(formData, "id");
  const startedAt = str(formData, "startedAt");
  if (id == null) throw new Error("Missing workout id");
  if (!startedAt) throw new Error("Date/time is required");
  updateCircuitWorkout(id, {
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    circuit: circuitDetailsFromForm(formData),
    equipmentIds: equipmentIds(formData),
  });
  revalidatePath("/workouts");
  revalidatePath(`/workouts/${id}`);
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/workouts/${id}`);
}

export async function readCalendarPhotoAction(formData: FormData) {
  const value = formData.get("photo");
  if (!(value instanceof File) || value.size === 0) {
    throw new Error("Choose a photo of your calendar");
  }
  const monthOverride = str(formData, "month").trim() || null;
  if (monthOverride && !/^\d{4}-\d{2}$/.test(monthOverride)) {
    throw new Error("Month must look like 2026-07");
  }

  const bytes = Buffer.from(await value.arrayBuffer());
  const result = await readCalendarPhoto({
    bytes,
    mediaType: value.type,
    filename: value.name,
  });
  if (!result.ok) throw new Error(result.error);

  const { entries, skipped } = buildSlate(result.read, { monthOverride });
  if (!entries.length) {
    throw new Error(
      skipped.length
        ? "No entries could be dated. Set the month and try again."
        : "No workouts were found in that photo.",
    );
  }

  const batch = createCalendarPhotoBatch({
    filename: value.name,
    mediaType: value.type,
    byteSize: value.size,
    month: monthOverride ?? result.read.month,
    monthSource: monthOverride ? "user" : "model",
    model: result.model,
    readNotes: result.read.notes ?? null,
    entries,
  });

  revalidatePath("/imports/photo");
  revalidatePath("/history");
  return { batchId: batch.id, entries: entries.length, skipped: skipped.length };
}

export async function updateCalendarPhotoEntryAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing entry id");
  updateCalendarPhotoEntry(id, {
    entryDate: str(formData, "entryDate") || undefined,
    title: str(formData, "title") || undefined,
    workoutType: str(formData, "workoutType") || undefined,
  });
  revalidatePath("/imports/photo");
}

export async function rejectCalendarPhotoEntryAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing entry id");
  rejectCalendarPhotoEntry(id);
  revalidatePath("/imports/photo");
}

export async function approveCalendarPhotoBatchAction(formData: FormData) {
  const batchId = num(formData, "batchId");
  if (batchId == null) throw new Error("Missing batch id");
  const result = approveCalendarPhotoBatch(batchId);
  revalidatePath("/calendar");
  revalidatePath("/imports/photo");
  revalidatePath("/workouts");
  revalidatePath("/history");
  return result;
}

export async function discardCalendarPhotoBatchAction(formData: FormData) {
  const batchId = num(formData, "batchId");
  if (batchId == null) throw new Error("Missing batch id");
  discardCalendarPhotoBatch(batchId);
  revalidatePath("/imports/photo");
  revalidatePath("/history");
}

export async function createNlDraftAction(formData: FormData) {
  const text = str(formData, "text");
  if (!text.trim()) throw new Error("Describe the workout in English");
  const draft = await createWorkoutDraft(text);
  revalidatePath("/imports/english");
  revalidatePath("/history");
  return { id: draft.id };
}

export async function commitNlDraftAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing draft id");
  const proposedJson = str(formData, "proposedJson");
  commitDraft(id, proposedJson || undefined);
  revalidatePath("/calendar");
  revalidatePath("/workouts");
  revalidatePath("/imports/english");
  revalidatePath("/history");
}

export async function discardNlDraftAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing draft id");
  discardDraft(id);
  revalidatePath("/imports/english");
  revalidatePath("/history");
}

export async function createQualitativeAction(formData: FormData) {
  const title = str(formData, "title").trim();
  const body = str(formData, "body").trim();
  if (!title || !body) throw new Error("Title and description are required");
  createQualitativeEntry({
    title,
    body,
    periodStart: str(formData, "periodStart") || null,
    periodEnd: str(formData, "periodEnd") || null,
    sport: str(formData, "sport") || null,
    seriousness: str(formData, "seriousness") || null,
  });
  revalidatePath("/background");
  revalidatePath("/history");
}

export async function deleteQualitativeAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing id");
  deleteQualitativeEntry(id);
  revalidatePath("/background");
  revalidatePath("/history");
}

export async function createBodyMetricAction(formData: FormData) {
  const label = str(formData, "label").trim();
  const measuredAt = str(formData, "measuredAt");
  if (!label || !measuredAt) throw new Error("Label and date are required");
  createBodyMetric({
    label,
    measuredAt,
    source: str(formData, "source") || "manual",
    weightKg: num(formData, "weightKg"),
    bodyFatPct: num(formData, "bodyFatPct"),
    leanMassKg: num(formData, "leanMassKg"),
    boneDensity: num(formData, "boneDensity"),
    notes: str(formData, "notes") || null,
  });
  revalidatePath("/metrics");
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function deleteBodyMetricAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing id");
  deleteBodyMetric(id);
  revalidatePath("/metrics");
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function proposeWeekPlanAction(formData: FormData) {
  const weekStart = str(formData, "weekStart");
  const encoded = str(formData, "planGoal"); // "planId:goalId"
  let goalId = num(formData, "goalId");
  let planId = num(formData, "planId");
  if (encoded.includes(":")) {
    const [p, g] = encoded.split(":");
    planId = Number(p);
    goalId = Number(g);
  }
  if (goalId == null || planId == null || !weekStart || !Number.isFinite(goalId) || !Number.isFinite(planId)) {
    throw new Error("Goal, plan, and week start are required");
  }

  const useLlm = str(formData, "useLlm") === "1";
  let sessions: Array<{
    scheduledDate: string;
    title: string;
    activityType: string;
    detail: string;
  }> | undefined;
  let llmNote: string | null = null;

  if (useLlm) {
    const goal = listGoals().find((g) => g.id === goalId);
    if (goal) {
      const llm = await proposeWeekWithLlm({
        goalName: goal.name,
        goalKind: goal.kind,
        weekStart,
      });
      if (llm) {
        sessions = llm.sessions;
        llmNote = llm.modelNote;
      } else {
        llmNote =
          "LLM unavailable or failed — used rule-based template instead.";
      }
    }
  }

  createWeekPlanProposal({ goalId, planId, weekStart, sessions, llmNote });
  revalidatePath("/coach");
  revalidatePath(`/plans/${planId}`);
  revalidatePath("/history");
}

export async function deleteWorkoutAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing workout id");
  deleteWorkout(id);
  revalidatePath("/workouts");
  revalidatePath("/calendar");
  revalidatePath("/history");
  revalidatePath("/");
  redirect("/workouts");
}

export async function updateStrengthWorkoutAction(formData: FormData) {
  const id = num(formData, "id");
  const startedAt = str(formData, "startedAt");
  const exercisesJson = str(formData, "exercisesJson");
  if (id == null) throw new Error("Missing workout id");
  if (!startedAt) throw new Error("Date/time is required");
  if (!exercisesJson) throw new Error("Exercises are required");

  let exercises: StrengthExerciseInput[];
  try {
    exercises = JSON.parse(exercisesJson) as StrengthExerciseInput[];
  } catch {
    throw new Error("Invalid exercises payload");
  }
  const circuits = sessionCircuitsFromForm(formData);
  if (!exercises.length && !circuits.length) {
    throw new Error("Add at least one exercise or circuit");
  }

  updateStrengthWorkout(id, {
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    exercises,
    circuits,
    equipmentIds: equipmentIds(formData),
  });
  revalidatePath("/workouts");
  revalidatePath(`/workouts/${id}`);
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/workouts/${id}`);
}

export async function updateRunWorkoutAction(formData: FormData) {
  const id = num(formData, "id");
  const startedAt = str(formData, "startedAt");
  if (id == null) throw new Error("Missing workout id");
  if (!startedAt) throw new Error("Date/time is required");

  updateRunWorkout(id, {
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    run: runDetailsFromForm(formData),
    equipmentIds: equipmentIds(formData),
  });
  revalidatePath("/workouts");
  revalidatePath(`/workouts/${id}`);
  revalidatePath("/workouts/shoes");
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/workouts/${id}`);
}

export async function updateCycleWorkoutAction(formData: FormData) {
  const id = num(formData, "id");
  const startedAt = str(formData, "startedAt");
  if (id == null) throw new Error("Missing workout id");
  if (!startedAt) throw new Error("Date/time is required");

  updateCycleWorkout(id, {
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    cycle: {
      distanceMiles: num(formData, "distanceMiles"),
      durationSeconds: (() => {
        const mins = num(formData, "durationMinutes");
        const secs = num(formData, "durationSeconds");
        if (mins == null && secs == null) return null;
        return Math.round((mins ?? 0) * 60 + (secs ?? 0));
      })(),
      elevationFt: num(formData, "elevationFt"),
      cycleType: str(formData, "cycleType") || null,
      avgPower: num(formData, "avgPower"),
      avgHr: num(formData, "avgHr"),
      bikeNotes: str(formData, "bikeNotes") || null,
    },
    equipmentIds: equipmentIds(formData),
  });
  revalidatePath("/workouts");
  revalidatePath(`/workouts/${id}`);
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/workouts/${id}`);
}

export async function updateSoftWorkoutAction(formData: FormData) {
  const id = num(formData, "id");
  const startedAt = str(formData, "startedAt");
  if (id == null) throw new Error("Missing workout id");
  if (!startedAt) throw new Error("Date/time is required");

  const detailText = str(formData, "detail");
  const sportTemplateId = str(formData, "sportTemplateId") || null;
  updateSoftWorkout(id, {
    startedAt,
    location: str(formData, "location") || null,
    notes: str(formData, "notes") || null,
    soft: {
      activityName: str(formData, "activityName") || null,
      durationSeconds: (() => {
        const mins = num(formData, "durationMinutes");
        if (mins == null) return null;
        return Math.round(mins * 60);
      })(),
      intensity: str(formData, "intensity") || null,
      detail: {
        notes: detailText || "",
        sportTemplateId,
        sportFields: sportFields(formData),
      },
    },
    equipmentIds: equipmentIds(formData),
  });
  revalidatePath("/workouts");
  revalidatePath(`/workouts/${id}`);
  revalidatePath("/calendar");
  revalidatePath("/history");
  redirect(`/workouts/${id}`);
}

export async function acceptProposalAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing proposal id");
  acceptProposal(id);
  revalidatePath("/coach");
  revalidatePath("/plans");
  revalidatePath("/calendar");
  revalidatePath("/history");
}

export async function rejectProposalAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing proposal id");
  rejectProposal(id);
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function updateProposalPayloadAction(formData: FormData) {
  const id = num(formData, "id");
  const payloadJson = str(formData, "payloadJson");
  if (id == null || !payloadJson.trim()) {
    throw new Error("Missing proposal id or payload");
  }
  updateProposalPayload(id, payloadJson);
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function proposeReorderAction(formData: FormData) {
  const sessionId = num(formData, "sessionId");
  const toDate = str(formData, "toDate");
  if (sessionId == null || !toDate) throw new Error("Session and date required");
  proposeReorder(sessionId, toDate);
  revalidatePath("/coach");
  revalidatePath("/calendar");
  revalidatePath("/history");
}

export async function proposeWeekReshuffleAction(formData: FormData) {
  const anchorDate = str(formData, "anchorDate") || undefined;
  const ids = formData
    .getAll("sessionId")
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
  if (!ids.length) throw new Error("Select at least one session for today");
  proposeWeekReshuffle({ doTodaySessionIds: ids, anchorDate });
  revalidatePath("/coach");
  revalidatePath("/calendar");
  revalidatePath("/history");
}

export async function resolveConflictVoteAction(formData: FormData) {
  const proposalId = num(formData, "proposalId");
  const winnerSessionId = num(formData, "winnerSessionId");
  const loserActionRaw = str(formData, "loserAction");
  const loserAction = loserActionRaw === "keep" ? "keep" : "defer";
  if (proposalId == null || winnerSessionId == null) {
    throw new Error("Pick a winning session to resolve the conflict");
  }
  resolveConflictVote({ proposalId, winnerSessionId, loserAction });
  revalidatePath("/coach");
  revalidatePath("/calendar");
  revalidatePath("/plans");
  revalidatePath("/history");
}

export async function createInjuryAction(formData: FormData) {
  const bodyPart = str(formData, "bodyPart").trim();
  const title = str(formData, "title").trim();
  if (!bodyPart || !title) throw new Error("Body part and title are required");
  createInjury({
    bodyPart,
    title,
    severity: str(formData, "severity") || "moderate",
    onsetDate: str(formData, "onsetDate") || null,
    notes: str(formData, "notes") || null,
    activityConstraints: str(formData, "activityConstraints") || null,
  });
  revalidatePath("/injuries");
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function updateInjuryStatusAction(formData: FormData) {
  const id = num(formData, "id");
  const status = str(formData, "status");
  if (id == null || !status) throw new Error("Missing injury fields");
  // When it actually healed matters: residual re-aggravation risk decays from
  // this date, so a backfilled old injury must not read as closed today.
  const enteredDate = str(formData, "resolvedDate").trim();
  const resolvedDate = /^\d{4}-\d{2}-\d{2}$/.test(enteredDate)
    ? enteredDate
    : new Date().toISOString().slice(0, 10);
  updateInjury(id, {
    status,
    resolvedDate: status === "resolved" ? resolvedDate : null,
  });
  revalidatePath("/injuries");
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function saveGarminCredentialsAction(formData: FormData) {
  const email = str(formData, "email").trim();
  const password = str(formData, "password");
  if (!email || !password) throw new Error("Garmin email and password required");
  const { saveGarminCredentials } = await import("@/lib/sync");
  saveGarminCredentials(email, password);
  revalidatePath("/settings");
  revalidatePath("/history");
  return { message: "Garmin credentials saved locally." };
}

export async function saveActivityDetailFieldsAction(formData: FormData) {
  const type = str(formData, "workoutType") as WorkoutType;
  if (!workoutTypes.includes(type as BuiltInWorkoutType)) {
    throw new Error("Invalid workout type");
  }
  const coreFields = formData
    .getAll("coreField")
    .filter((value): value is string => typeof value === "string");
  const { saveActivityDetailFieldSettings } = await import(
    "@/lib/activity-detail-fields"
  );
  saveActivityDetailFieldSettings(type, coreFields);
  revalidatePath("/settings");
  revalidatePath("/workouts/garmin");
}

export async function saveHevyApiKeyAction(formData: FormData) {
  const apiKey = str(formData, "apiKey").trim();
  if (!apiKey) throw new Error("Hevy API key required");
  const { saveHevyApiKey } = await import("@/lib/sync");
  saveHevyApiKey(apiKey);
  revalidatePath("/settings");
  return { message: "Hevy API key saved." };
}

export async function saveCronometerTokenAction(formData: FormData) {
  const apiToken = str(formData, "apiToken").trim();
  if (!apiToken) throw new Error("Token required");
  const { saveCronometerToken } = await import("@/lib/sync");
  saveCronometerToken(apiToken);
  revalidatePath("/settings");
  return { message: "Cronometer token saved. Prefer CSV inbox for reliable sync." };
}

export async function syncNowAction(formData: FormData) {
  const provider = str(formData, "provider") as
    | "garmin"
    | "hevy"
    | "cronometer";
  if (!["garmin", "hevy", "cronometer"].includes(provider)) {
    throw new Error("Unknown provider");
  }
  const { syncProvider } = await import("@/lib/sync");
  const result = await syncProvider(provider);
  revalidatePath("/settings");
  revalidatePath("/workouts");
  revalidatePath("/workouts/garmin");
  revalidatePath("/imports");
  revalidatePath("/history");
  return { message: result.message };
}

export async function saveScheduledSyncIntervalAction(formData: FormData) {
  const value = num(formData, "intervalValue");
  const unit = str(formData, "intervalUnit");
  const factors: Record<string, number> = {
    minutes: 1,
    hours: 60,
    days: 24 * 60,
  };
  const factor = factors[unit];
  if (value == null || value <= 0 || !factor) {
    throw new Error("Enter a valid automatic sync interval.");
  }
  const minutes = Math.round(value * factor);
  const { setScheduledSyncIntervalMinutes } = await import(
    "@/lib/scheduled-sync"
  );
  const schedule = setScheduledSyncIntervalMinutes(minutes);
  revalidatePath("/settings");
  revalidatePath("/history");
  return {
    message: `Automatic sync now runs every ${schedule.intervalMinutes} minutes.`,
  };
}

export async function saveMaxHeartRateAction(formData: FormData) {
  const raw = str(formData, "maxHr").trim();
  const { setMaxHeartRate } = await import("@/lib/physiology");
  if (!raw) {
    setMaxHeartRate(null);
  } else {
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new Error("Max heart rate must be a number");
    setMaxHeartRate(n);
  }
  revalidatePath("/settings");
  revalidatePath("/workouts");
  revalidatePath("/heart-rate");
}

export async function createEquipmentAction(formData: FormData) {
  const name = str(formData, "name").trim();
  if (!name) throw new Error("Equipment name is required");
  createEquipment({
    name,
    category: (str(formData, "category") || "other") as EquipmentCategory,
    brand: str(formData, "brand") || undefined,
    model: str(formData, "model") || undefined,
    initialMileageMiles: num(formData, "initialMileageMiles") ?? 0,
    notes: str(formData, "notes") || undefined,
  });
  revalidatePath("/workouts/equipment");
  revalidatePath("/history");
}

export async function retireEquipmentAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing equipment id");
  updateEquipment(id, { retired: true });
  revalidatePath("/workouts/equipment");
  revalidatePath("/history");
}

export async function createStepEntryAction(formData: FormData) {
  const entryDate = str(formData, "entryDate");
  const steps = num(formData, "steps");
  if (!entryDate || steps == null) throw new Error("Date and steps are required");
  createManualStepEntry({
    entryDate,
    steps,
    notes: str(formData, "notes") || null,
  });
  revalidatePath("/steps");
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function deleteStepEntryAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing id");
  deleteManualStepEntry(id);
  revalidatePath("/steps");
  revalidatePath("/history");
}

export async function createSleepSessionAction(formData: FormData) {
  const nightOf = str(formData, "nightOf");
  if (!nightOf) throw new Error("Date is required");
  createManualSleepSession({
    nightOf,
    startedAt: str(formData, "startedAt") || null,
    endedAt: str(formData, "endedAt") || null,
    durationSeconds: (() => {
      const hours = num(formData, "durationHours");
      if (hours == null) return null;
      return Math.round(hours * 3600);
    })(),
    quality: str(formData, "quality") || null,
    notes: str(formData, "notes") || null,
  });
  revalidatePath("/sleep");
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function deleteSleepSessionAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing id");
  deleteSleepSession(id);
  revalidatePath("/sleep");
  revalidatePath("/history");
}

export async function importSleepJsonAction(formData: FormData) {
  const raw = str(formData, "json");
  if (!raw.trim()) throw new Error("Paste sleep JSON to import");
  const payloads = parseSleepImportJson(raw);
  const result = importSleepList(payloads);
  revalidatePath("/sleep");
  revalidatePath("/coach");
  revalidatePath("/history");
  return result;
}

export async function createWeighInAction(formData: FormData) {
  const measuredAt = str(formData, "measuredAt");
  const weightLb = num(formData, "weightLb");
  if (!measuredAt || weightLb == null) {
    throw new Error("Date and weight are required");
  }
  createWeighIn({
    measuredAt,
    weightLb,
    bodyFatPct: num(formData, "bodyFatPct"),
    notes: str(formData, "notes") || null,
  });
  revalidatePath("/weigh-ins");
  revalidatePath("/metrics");
  revalidatePath("/coach");
  revalidatePath("/history");
}

export async function deleteWeighInAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing id");
  deleteWeighIn(id);
  revalidatePath("/weigh-ins");
  revalidatePath("/metrics");
  revalidatePath("/history");
}

export async function createManualNutritionEntryAction(formData: FormData) {
  const entryDate = str(formData, "entryDate");
  if (!entryDate) throw new Error("Date is required");
  createManualNutritionEntry({
    entryDate,
    calories: num(formData, "calories"),
    proteinG: num(formData, "proteinG"),
    carbsG: num(formData, "carbsG"),
    fatG: num(formData, "fatG"),
    fiberG: num(formData, "fiberG"),
    notes: str(formData, "notes") || null,
  });
  revalidatePath("/nutrition");
  revalidatePath("/imports/cronometer");
  revalidatePath("/history");
}

export async function deleteNutritionEntryAction(formData: FormData) {
  const id = num(formData, "id");
  if (id == null) throw new Error("Missing id");
  deleteNutritionEntry(id);
  revalidatePath("/nutrition");
  revalidatePath("/history");
}

export async function disconnectSyncAction(formData: FormData) {
  const provider = str(formData, "provider") as
    | "garmin"
    | "hevy"
    | "cronometer";
  if (!["garmin", "hevy", "cronometer"].includes(provider)) {
    throw new Error("Unknown provider");
  }
  const { disconnectProvider } = await import("@/lib/sync");
  disconnectProvider(provider);
  revalidatePath("/settings");
  revalidatePath("/history");
  return { message: `Disconnected ${provider}.` };
}

/**
 * Per-zone pace overrides live on the race goal, so every plan for that goal
 * resolves "@ MP" the same way. Blank clears an override back to the value
 * derived from the target time.
 */
export async function updatePaceZonesAction(formData: FormData) {
  const planId = num(formData, "planId");
  const goalId = num(formData, "goalId");
  if (goalId == null) throw new Error("Pace zones need a goal");
  const goal = getGoal(goalId);
  if (!goal) throw new Error("Goal not found");
  const fields = parseGoalFields(goal);
  const overrides: Record<string, string> = {};
  for (const key of paceZoneKeys) {
    const raw = str(formData, `zone_${key}`).trim();
    if (!raw) continue;
    if (!parsePaceOverride(raw)) {
      throw new Error(`${paceZoneLabels[key]} pace must look like 8:00 or 9:00-9:45`);
    }
    overrides[key] = raw;
  }
  const next = { ...fields };
  if (Object.keys(overrides).length) next.paceZones = overrides;
  else delete next.paceZones;
  updateGoal(goalId, { fields: next });
  revalidatePath(`/goals/${goalId}`);
  if (planId != null) revalidatePlan(planId);
}

/** Block grid Save — returns linked removals for confirmation instead of throwing. */
export async function saveBlockGridAction(input: {
  planId: number;
  cells: Array<{ weekStart: string; date: string | null; text: string }>;
  phases?: Array<{ weekStart: string; phase: string | null }>;
  allowLinkedRemovals?: boolean;
}) {
  const plan = getPlan(input.planId);
  if (!plan) throw new Error("Plan not found");
  const goal = getGoal(plan.goalId);
  const result = saveBlockGrid({
    ...input,
    fallbackType: defaultActivityTypeForGoalKind(goal?.kind),
  });
  if (result.ok) revalidatePlan(input.planId);
  return result;
}

function revalidateMatches(planId: number | null) {
  if (planId != null) revalidatePlan(planId);
  else revalidatePath("/plans");
  revalidatePath("/");
  revalidatePath("/workouts");
  revalidatePath("/calendar");
}

export async function confirmPlanMatchAction(formData: FormData) {
  const workoutId = num(formData, "workoutId");
  const sessionId = num(formData, "sessionId");
  if (workoutId == null || sessionId == null) throw new Error("Match needs a workout and a session");
  const planId = confirmPlanMatch({
    workoutId,
    sessionId,
    pinToDay: formData.get("pinToDay") === "1",
  });
  revalidateMatches(planId);
}

/** Calendar "Link all": each pair is re-validated; stale ones are skipped. */
export async function confirmPlanMatchesAction(formData: FormData) {
  const planIds = new Set<number>();
  for (const pair of formData.getAll("pair")) {
    const [workoutId, sessionId] = String(pair).split(":").map(Number);
    if (!Number.isInteger(workoutId) || !Number.isInteger(sessionId)) continue;
    try {
      planIds.add(confirmPlanMatch({ workoutId, sessionId }));
    } catch {
      // Already linked or no longer compatible — leave it for review.
    }
  }
  if (!planIds.size) revalidateMatches(null);
  for (const planId of planIds) revalidateMatches(planId);
}

export async function dismissPlanMatchAction(formData: FormData) {
  const workoutId = num(formData, "workoutId");
  const sessionId = num(formData, "sessionId");
  if (workoutId == null || sessionId == null) throw new Error("Dismiss needs a workout and a session");
  dismissPlanMatch(workoutId, sessionId);
  revalidateMatches(num(formData, "planId"));
}

export async function unlinkPlanWorkoutAction(formData: FormData) {
  const workoutId = num(formData, "workoutId");
  if (workoutId == null) throw new Error("Unlink needs a workout");
  unlinkPlanWorkout(workoutId);
  revalidateMatches(num(formData, "planId"));
}
