import { and, asc, eq, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  goals,
  plans,
  planSessions,
  progressCheckResults,
  progressChecks,
  progressDirections,
  type ProgressCheck,
  type ProgressCheckResult,
  type ProgressDirection,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { addDays, startOfWeekMonday } from "@/lib/daily-window";
import {
  formatValue,
  orderResults,
  summarizeProgressCheck,
  type ProgressSummary,
} from "@/lib/progress";

export type ProgressCheckWithResults = ProgressCheck & {
  results: ProgressCheckResult[];
  summary: ProgressSummary;
};

/** Coerce form input to a valid direction; bigger-is-better is the common case. */
export function toProgressDirection(value: unknown): ProgressDirection {
  return progressDirections.includes(value as ProgressDirection)
    ? (value as ProgressDirection)
    : "higher";
}

export function getProgressCheck(id: number) {
  return getDb()
    .select()
    .from(progressChecks)
    .where(eq(progressChecks.id, id))
    .get();
}

export function listProgressChecks(goalId: number): ProgressCheckWithResults[] {
  return checksByGoal([goalId]).get(goalId) ?? [];
}

/**
 * Checks (with their results and summaries) for many goals at once, so the
 * goals list can show progress without an N+1 read per goal.
 */
export function checksByGoal(
  goalIds: number[],
): Map<number, ProgressCheckWithResults[]> {
  const grouped = new Map<number, ProgressCheckWithResults[]>();
  if (!goalIds.length) return grouped;

  const db = getDb();
  const checks = db
    .select()
    .from(progressChecks)
    .where(inArray(progressChecks.goalId, goalIds))
    .orderBy(asc(progressChecks.id))
    .all();
  if (!checks.length) return grouped;

  const results = db
    .select()
    .from(progressCheckResults)
    .where(
      inArray(
        progressCheckResults.checkId,
        checks.map((c) => c.id),
      ),
    )
    .all();

  const byCheck = new Map<number, ProgressCheckResult[]>();
  for (const row of results) {
    const list = byCheck.get(row.checkId) ?? [];
    list.push(row);
    byCheck.set(row.checkId, list);
  }

  for (const check of checks) {
    const ordered = orderResults(byCheck.get(check.id) ?? []);
    const list = grouped.get(check.goalId) ?? [];
    list.push({
      ...check,
      results: ordered,
      summary: summarizeProgressCheck(check, ordered),
    });
    grouped.set(check.goalId, list);
  }
  return grouped;
}

export function createProgressCheck(input: {
  goalId: number;
  name: string;
  unit?: string | null;
  direction?: ProgressDirection;
  targetValue?: number | null;
  notes?: string | null;
}) {
  const name = input.name.trim();
  if (!name) throw new Error("Progress check needs a name");

  const row = getDb()
    .insert(progressChecks)
    .values({
      goalId: input.goalId,
      name,
      unit: input.unit?.trim() || null,
      direction: input.direction ?? "higher",
      targetValue: input.targetValue ?? null,
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "progress_check.create",
    entityType: "progress_check",
    entityId: String(row.id),
    summary: `Added progress check “${row.name}” to goal ${row.goalId}`,
  });
  return row;
}

export function updateProgressCheck(
  id: number,
  input: Partial<{
    name: string;
    unit: string | null;
    direction: ProgressDirection;
    targetValue: number | null;
    notes: string | null;
  }>,
) {
  const patch: Record<string, unknown> = { updatedAt: sql`(datetime('now'))` };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.unit !== undefined) patch.unit = input.unit?.trim() || null;
  if (input.direction !== undefined) patch.direction = input.direction;
  if (input.targetValue !== undefined) patch.targetValue = input.targetValue;
  if (input.notes !== undefined) patch.notes = input.notes;

  const row = getDb()
    .update(progressChecks)
    .set(patch)
    .where(eq(progressChecks.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "progress_check.update",
      entityType: "progress_check",
      entityId: String(id),
      summary: `Updated progress check “${row.name}”`,
    });
  }
  return row;
}

/** Removes the check and, by cascade, every result recorded against it. */
export function deleteProgressCheck(id: number) {
  const row = getDb()
    .delete(progressChecks)
    .where(eq(progressChecks.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "progress_check.delete",
      entityType: "progress_check",
      entityId: String(id),
      summary: `Removed progress check “${row.name}” and its results`,
    });
  }
  return row;
}

export function recordCheckResult(input: {
  checkId: number;
  measuredOn: string;
  value: number;
  notes?: string | null;
  /** Set when the result answers a scheduled retest, marking it done. */
  planSessionId?: number | null;
}) {
  if (!Number.isFinite(input.value)) {
    throw new Error("A progress check result needs a measured value");
  }
  const check = getProgressCheck(input.checkId);
  if (!check) throw new Error("Unknown progress check");

  const row = getDb()
    .insert(progressCheckResults)
    .values({
      checkId: input.checkId,
      measuredOn: input.measuredOn,
      value: input.value,
      notes: input.notes?.trim() || null,
      planSessionId: input.planSessionId ?? null,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "progress_check.record",
    entityType: "progress_check",
    entityId: String(check.id),
    summary: `${check.name}: ${formatValue(row.value, check.unit)} on ${row.measuredOn}`,
  });
  return row;
}

/** A scheduled retest, plus the result that answered it (null while outstanding). */
export type ScheduledRetest = {
  sessionId: number;
  planId: number;
  planName: string;
  scheduledDate: string;
  title: string;
  checkId: number;
  checkName: string;
  unit: string | null;
  goalId: number;
  goalName: string;
  goalStatus: string;
  resultId: number | null;
  resultValue: number | null;
  resultMeasuredOn: string | null;
};

/** Repeating retests are capped so a typo in the interval cannot flood a plan. */
const MAX_SCHEDULED_RETESTS = 26;

/**
 * Put retests on the calendar. A plan that says "retest every three weeks"
 * should produce actual dated sessions — otherwise the retest only happens
 * when you remember it, which is exactly when a stalling plan is easiest to
 * ignore.
 */
export function scheduleRetests(input: {
  planId: number;
  checkId: number;
  firstDate: string;
  /** Optional repeat interval in weeks. Omit for a single retest. */
  everyWeeks?: number | null;
  /** Last date to schedule through — normally the goal's end date. */
  until?: string | null;
}) {
  const check = getProgressCheck(input.checkId);
  if (!check) throw new Error("Unknown progress check");
  if (!input.firstDate) throw new Error("A retest needs a date");

  const dates = retestDates(input.firstDate, input.everyWeeks, input.until);
  const db = getDb();
  const rows = db
    .insert(planSessions)
    .values(
      dates.map((scheduledDate) => ({
        planId: input.planId,
        scheduledDate,
        weekStart: startOfWeekMonday(scheduledDate),
        title: `Retest: ${check.name}`,
        activityType: "check",
        progressCheckId: check.id,
        detailJson: JSON.stringify({
          prescription: check.notes
            ? `Retest ${check.name}. ${check.notes}`
            : `Retest ${check.name} under the same conditions as the baseline.`,
        }),
      })),
    )
    .returning()
    .all();

  recordAuditEvent({
    action: "progress_check.schedule_retest",
    entityType: "progress_check",
    entityId: String(check.id),
    summary: `Scheduled ${rows.length} retest(s) of “${check.name}” from ${input.firstDate}`,
  });
  return rows;
}

/** Pure date walk, kept separate so the cap and the end bound are obvious. */
function retestDates(
  firstDate: string,
  everyWeeks?: number | null,
  until?: string | null,
) {
  const dates = [firstDate];
  if (!everyWeeks || everyWeeks <= 0 || !until) return dates;

  let cursor = firstDate;
  while (dates.length < MAX_SCHEDULED_RETESTS) {
    cursor = addDays(cursor, everyWeeks * 7);
    if (cursor > until) break;
    dates.push(cursor);
  }
  return dates;
}

function retestQuery() {
  return getDb()
    .select({
      sessionId: planSessions.id,
      planId: planSessions.planId,
      planName: plans.name,
      scheduledDate: planSessions.scheduledDate,
      title: planSessions.title,
      checkId: progressChecks.id,
      checkName: progressChecks.name,
      unit: progressChecks.unit,
      goalId: goals.id,
      goalName: goals.name,
      goalStatus: goals.status,
      resultId: progressCheckResults.id,
      resultValue: progressCheckResults.value,
      resultMeasuredOn: progressCheckResults.measuredOn,
    })
    .from(planSessions)
    .innerJoin(progressChecks, eq(planSessions.progressCheckId, progressChecks.id))
    .innerJoin(plans, eq(planSessions.planId, plans.id))
    .innerJoin(goals, eq(progressChecks.goalId, goals.id))
    .leftJoin(
      progressCheckResults,
      eq(progressCheckResults.planSessionId, planSessions.id),
    );
}

function placedRetests(
  rows: Array<Omit<ScheduledRetest, "scheduledDate"> & { scheduledDate: string | null }>,
): ScheduledRetest[] {
  return rows.filter((row): row is ScheduledRetest => row.scheduledDate != null);
}

export function listRetestsForPlan(planId: number): ScheduledRetest[] {
  return placedRetests(
    retestQuery()
      .where(eq(planSessions.planId, planId))
      .orderBy(asc(planSessions.scheduledDate))
      .all(),
  );
}

export function listRetestsForGoal(goalId: number): ScheduledRetest[] {
  return placedRetests(
    retestQuery()
      .where(eq(progressChecks.goalId, goalId))
      .orderBy(asc(planSessions.scheduledDate))
      .all(),
  );
}

/**
 * Retests on active goals that were due on or before today and have no result.
 * These are what the coach leads with — a stale number is worse than no number,
 * because it reads as current.
 */
export function overdueRetests(today: string): ScheduledRetest[] {
  return placedRetests(
    retestQuery()
      .where(
        and(
          eq(goals.status, "active"),
          isNotNull(planSessions.scheduledDate),
          lte(planSessions.scheduledDate, today),
          isNull(progressCheckResults.id),
        ),
      )
      .orderBy(asc(planSessions.scheduledDate))
      .all(),
  );
}

export function deleteCheckResult(id: number) {
  const row = getDb()
    .delete(progressCheckResults)
    .where(eq(progressCheckResults.id, id))
    .returning()
    .get();
  if (!row) return null;

  const check = getProgressCheck(row.checkId);
  recordAuditEvent({
    action: "progress_check.result_remove",
    entityType: "progress_check",
    entityId: String(row.checkId),
    summary: `Removed ${check?.name ?? "check"} result from ${row.measuredOn}`,
  });
  return row;
}
