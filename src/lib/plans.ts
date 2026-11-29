import { and, asc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  goals,
  planSessions,
  plans,
  progressCheckResults,
  runWorkouts,
  workouts,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { addDays, startOfWeekMonday, todayLocal } from "@/lib/daily-window";

export const planStatuses = ["active", "archived"] as const;
export type PlanStatus = (typeof planStatuses)[number];

export function toPlanStatus(value: unknown): PlanStatus {
  return planStatuses.includes(value as PlanStatus)
    ? (value as PlanStatus)
    : "active";
}

export function listPlans() {
  const db = getDb();
  const rows = db
    .select({
      id: plans.id,
      name: plans.name,
      notes: plans.notes,
      status: plans.status,
      goalId: plans.goalId,
      goalName: goals.name,
      goalEndDate: goals.endDate,
      blockEndDate: plans.blockEndDate,
      createdAt: plans.createdAt,
    })
    .from(plans)
    .innerJoin(goals, eq(plans.goalId, goals.id))
    .orderBy(asc(plans.name))
    .all();

  return rows.map((plan) => {
    const sessions = listPlanSessions(plan.id);
    const dates = sessions
      .map((s) => s.scheduledDate)
      .filter((d): d is string => Boolean(d))
      .sort();
    const today = todayLocal();
    const next = sessions.find(
      (s) =>
        s.scheduledDate != null &&
        s.scheduledDate >= today &&
        !isRestSession(s) &&
        !(s.progressCheckId ? s.checkResultId : s.linkedWorkoutId),
    );
    const counts = adherenceForSessions(sessions, today);
    return {
      ...plan,
      sessionCount: sessions.length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      nextSessionDate: next?.scheduledDate ?? null,
      nextSessionTitle: next?.title ?? null,
      adherenceRate: counts.completionRate,
    };
  });
}

export type PlanListItem = ReturnType<typeof listPlans>[number];

import { getGoal, parseGoalFields, updateGoal } from "@/lib/goals";
import { paceZonesFromGoalFields } from "@/lib/pace-zones";
import { adherenceForSessions, isRestSession } from "@/lib/adherence";
import {
  defaultActivityTypeForGoalKind,
  planActivityOptions,
} from "@/lib/plan-activity-types";
import {
  formatAdherence,
  summarizePlan,
  weeksForPlan,
} from "@/lib/plan-weeks";
import { listSavedPlanTemplates } from "@/lib/plan-templates";
import {
  assertDateInWeek,
  mixSlotDate,
  PlanOutlineError,
  validateBlockOutline,
  type WeekSlot,
} from "@/lib/plan-block";
import { diffCell, groupGridCells, cellKey } from "@/lib/plan-block-grid";
import { mergePrescription } from "@/lib/prescription";
import type { ShorthandSession } from "@/lib/workout-shorthand";

export function getPlan(id: number) {
  const db = getDb();
  return db.select().from(plans).where(eq(plans.id, id)).get();
}

/** Bundle both plan surfaces need so view and build stay in sync. */
export function getPlanPageData(id: number) {
  const plan = getPlan(id);
  if (!plan) return null;
  const goal = getGoal(plan.goalId);
  const sessions = listPlanSessions(id);
  const paceZones = goal ? paceZonesFromGoalFields(parseGoalFields(goal)) : {};
  const weeks = weeksForPlan(sessions, {
    blockWeekCount: plan.blockWeekCount,
    anchorDate: plan.blockEndDate,
    zones: paceZones,
  });
  const summary = summarizePlan(sessions, todayLocal(), {
    blockWeekCount: plan.blockWeekCount,
    anchorDate: plan.blockEndDate,
  });
  return {
    plan,
    goal,
    sessions,
    weeks,
    summary,
    paceZones,
    adherence: formatAdherence(summary.adherenceRate),
    activityOptions: planActivityOptions(),
    savedTemplates: listSavedPlanTemplates(),
    thisWeek: startOfWeekMonday(todayLocal()),
    archived: plan.status === "archived",
  };
}

export function createPlan(input: {
  goalId: number;
  name: string;
  notes?: string | null;
}) {
  const db = getDb();
  const row = db
    .insert(plans)
    .values({
      goalId: input.goalId,
      name: input.name.trim(),
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "plan.create",
    entityType: "plan",
    entityId: String(row.id),
    summary: `Created plan “${row.name}”`,
  });
  return row;
}

export function updatePlan(
  id: number,
  input: Partial<{
    name: string;
    notes: string | null;
    status: PlanStatus;
    blockWeekCount: number | null;
    blockEndDate: string | null;
  }>,
) {
  const patch: Record<string, unknown> = { updatedAt: sql`(datetime('now'))` };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.notes !== undefined) patch.notes = input.notes?.trim() || null;
  if (input.status !== undefined) patch.status = input.status;
  if (input.blockWeekCount !== undefined) {
    patch.blockWeekCount = input.blockWeekCount;
  }
  if (input.blockEndDate !== undefined) patch.blockEndDate = input.blockEndDate;

  const row = getDb()
    .update(plans)
    .set(patch)
    .where(eq(plans.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "plan.update",
      entityType: "plan",
      entityId: String(id),
      summary: `Updated plan “${row.name}”${
        input.status ? ` (${input.status})` : ""
      }`,
    });
  }
  return row;
}

/**
 * Deletes the plan and, by cascade, its sessions. Workouts logged against
 * those sessions survive with their link nulled — the training happened even
 * if the plan that asked for it is gone. Progress-check results unlink the
 * same way.
 */
export function deletePlan(id: number) {
  const db = getDb();
  const sessionCount = db
    .select({ id: planSessions.id })
    .from(planSessions)
    .where(eq(planSessions.planId, id))
    .all().length;

  const row = db.delete(plans).where(eq(plans.id, id)).returning().get();
  if (row) {
    recordAuditEvent({
      action: "plan.delete",
      entityType: "plan",
      entityId: String(id),
      summary: `Deleted plan “${row.name}” and ${sessionCount} scheduled session(s); logged workouts kept`,
    });
  }
  return row;
}

/**
 * A plan's sessions, each carrying the workout logged against it (null when
 * nothing has been logged yet) so the plan page can show what actually
 * happened without a second query per row.
 */
export function listPlanSessions(planId: number) {
  const db = getDb();
  return db
    .select({
      id: planSessions.id,
      planId: planSessions.planId,
      scheduledDate: planSessions.scheduledDate,
      weekStart: planSessions.weekStart,
      title: planSessions.title,
      activityType: planSessions.activityType,
      detailJson: planSessions.detailJson,
      notes: planSessions.notes,
      progressCheckId: planSessions.progressCheckId,
      phase: planSessions.phase,
      sortOrder: planSessions.sortOrder,
      createdAt: planSessions.createdAt,
      updatedAt: planSessions.updatedAt,
      linkedWorkoutId: workouts.id,
      checkResultId: progressCheckResults.id,
    })
    .from(planSessions)
    .leftJoin(workouts, eq(workouts.planSessionId, planSessions.id))
    .leftJoin(
      progressCheckResults,
      eq(progressCheckResults.planSessionId, planSessions.id),
    )
    .where(eq(planSessions.planId, planId))
    .orderBy(
      asc(planSessions.weekStart),
      asc(planSessions.scheduledDate),
      asc(planSessions.sortOrder),
    )
    .all();
}

export function resolveSessionWeekStart(input: {
  scheduledDate?: string | null;
  weekStart?: string | null;
}) {
  if (input.scheduledDate) return startOfWeekMonday(input.scheduledDate);
  if (input.weekStart) return startOfWeekMonday(input.weekStart);
  throw new Error("Session needs a date or a week");
}

export function createPlanSession(input: {
  planId: number;
  scheduledDate?: string | null;
  weekStart?: string | null;
  title: string;
  activityType?: string;
  detail?: Record<string, unknown>;
  notes?: string | null;
  phase?: string | null;
  sortOrder?: number;
}) {
  const weekStart = resolveSessionWeekStart(input);
  const scheduledDate = input.scheduledDate || null;
  const db = getDb();
  const row = db
    .insert(planSessions)
    .values({
      planId: input.planId,
      scheduledDate,
      weekStart,
      title: input.title.trim(),
      activityType: input.activityType ?? "other",
      detailJson: JSON.stringify(input.detail ?? {}),
      notes: input.notes?.trim() || null,
      phase: input.phase?.trim() || null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "plan_session.create",
    entityType: "plan_session",
    entityId: String(row.id),
    summary: scheduledDate
      ? `Planned “${row.title}” on ${scheduledDate}`
      : `Planned “${row.title}” in week of ${weekStart} (unplaced)`,
  });
  return row;
}

export function getPlanSession(id: number) {
  const db = getDb();
  return db.select().from(planSessions).where(eq(planSessions.id, id)).get();
}

/** Calendar: sessions for active goals from today through each goal end (or horizon). */
export function listCalendarSessions(fromDate: string, toDate: string) {
  const db = getDb();
  return db
    .select({
      id: planSessions.id,
      title: planSessions.title,
      scheduledDate: planSessions.scheduledDate,
      activityType: planSessions.activityType,
      detailJson: planSessions.detailJson,
      notes: planSessions.notes,
      planId: planSessions.planId,
      planName: plans.name,
      goalId: goals.id,
      goalName: goals.name,
      goalEndDate: goals.endDate,
      linkedWorkoutId: workouts.id,
      // A retest produces a measurement rather than a workout, so it is "done"
      // when a result points at it — not when a workout does.
      progressCheckId: planSessions.progressCheckId,
      checkResultId: progressCheckResults.id,
    })
    .from(planSessions)
    .innerJoin(plans, eq(planSessions.planId, plans.id))
    .innerJoin(goals, eq(plans.goalId, goals.id))
    .leftJoin(workouts, eq(workouts.planSessionId, planSessions.id))
    .leftJoin(
      progressCheckResults,
      eq(progressCheckResults.planSessionId, planSessions.id),
    )
    .where(
      and(
        eq(goals.status, "active"),
        eq(plans.status, "active"),
        isNotNull(planSessions.scheduledDate),
        gte(planSessions.scheduledDate, fromDate),
        lte(planSessions.scheduledDate, toDate),
      ),
    )
    .orderBy(asc(planSessions.scheduledDate), asc(planSessions.sortOrder))
    .all()
    .filter((s): s is typeof s & { scheduledDate: string } =>
      Boolean(s.scheduledDate),
    );
}

export function calendarHorizonEnd() {
  const db = getDb();
  const active = db
    .select()
    .from(goals)
    .where(eq(goals.status, "active"))
    .all();
  const ends = active
    .map((g) => g.endDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  return ends.at(-1) ?? null;
}

/**
 * Removes one scheduled session. A workout logged against it keeps its own
 * record and simply loses the link, and a progress-check result does the same
 * — unscheduling something must never erase what it produced.
 */
export function deletePlanSession(id: number) {
  const row = getDb()
    .delete(planSessions)
    .where(eq(planSessions.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "plan_session.delete",
      entityType: "plan_session",
      entityId: String(id),
      summary: row.scheduledDate
        ? `Removed planned “${row.title}” from ${row.scheduledDate}`
        : `Removed planned “${row.title}” from week of ${row.weekStart}`,
    });
  }
  return row;
}

export function updatePlanSession(
  id: number,
  input: Partial<{
    scheduledDate: string | null;
    weekStart: string;
    title: string;
    activityType: string;
    detail: Record<string, unknown>;
    notes: string | null;
    phase: string | null;
    sortOrder: number;
  }>,
) {
  const db = getDb();
  const patch: Record<string, unknown> = {
    updatedAt: sql`(datetime('now'))`,
  };
  if (input.scheduledDate !== undefined) {
    patch.scheduledDate = input.scheduledDate;
    if (input.scheduledDate) {
      patch.weekStart = startOfWeekMonday(input.scheduledDate);
    }
  }
  if (input.weekStart !== undefined) {
    patch.weekStart = startOfWeekMonday(input.weekStart);
  }
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.activityType !== undefined) patch.activityType = input.activityType;
  if (input.detail !== undefined) patch.detailJson = JSON.stringify(input.detail);
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.phase !== undefined) patch.phase = input.phase?.trim() || null;
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

  const row = db
    .update(planSessions)
    .set(patch)
    .where(eq(planSessions.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "plan_session.update",
      entityType: "plan_session",
      entityId: String(id),
      summary: `Updated planned “${row.title}”`,
    });
  }
  return row;
}

/** Same discipline as scheduleRetests: end bound required, hard cap, one audit. */
export const MAX_RECURRING_SESSIONS = 104;

function recurringDates(
  firstDate: string,
  everyDays?: number | null,
  until?: string | null,
) {
  const dates = [firstDate];
  if (!everyDays || everyDays <= 0 || !until) return dates;
  let cursor = firstDate;
  while (dates.length < MAX_RECURRING_SESSIONS) {
    cursor = addDays(cursor, everyDays);
    if (cursor > until) break;
    dates.push(cursor);
  }
  return dates;
}

/**
 * Schedule one session, or a repeating series through an end date.
 * Repeats require a positive day interval (`everyDays`, or legacy `everyWeeks`)
 * and until; the batch is one audit event.
 */
export function scheduleRecurringSessions(input: {
  planId: number;
  firstDate: string;
  title: string;
  activityType?: string;
  detail?: Record<string, unknown>;
  notes?: string | null;
  phase?: string | null;
  /** Spacing between occurrences in calendar days. */
  everyDays?: number | null;
  /** @deprecated Prefer everyDays. Treated as everyDays = everyWeeks * 7. */
  everyWeeks?: number | null;
  until?: string | null;
}) {
  if (!input.firstDate || !input.title.trim()) {
    throw new Error("Recurring sessions need a date and a title");
  }

  const everyDays =
    input.everyDays && input.everyDays > 0
      ? input.everyDays
      : input.everyWeeks && input.everyWeeks > 0
        ? input.everyWeeks * 7
        : null;

  if (everyDays && !input.until) {
    throw new Error("Repeating sessions need an end date");
  }

  const dates = recurringDates(input.firstDate, everyDays, input.until);
  const rows = dates.map((scheduledDate) =>
    createPlanSession({
      planId: input.planId,
      scheduledDate,
      title: input.title,
      activityType: input.activityType,
      detail: input.detail,
      notes: input.notes,
      phase: input.phase,
    }),
  );

  if (rows.length > 1 && everyDays) {
    const unitLabel =
      everyDays % 7 === 0 && everyDays >= 7
        ? `every ${everyDays / 7} week(s)`
        : `every ${everyDays} day(s)`;
    recordAuditEvent({
      action: "plan_session.schedule_recurring",
      entityType: "plan",
      entityId: String(input.planId),
      summary: `Scheduled ${rows.length}× “${input.title.trim()}” from ${input.firstDate} ${unitLabel}`,
    });
  }
  return rows;
}

function sessionsInWeek(planId: number, weekStart: string) {
  const start = startOfWeekMonday(weekStart);
  return getDb()
    .select()
    .from(planSessions)
    .where(and(eq(planSessions.planId, planId), eq(planSessions.weekStart, start)))
    .orderBy(asc(planSessions.scheduledDate), asc(planSessions.sortOrder))
    .all();
}

function sessionDetail(detailJson: string): Record<string, unknown> {
  try {
    return JSON.parse(detailJson) as Record<string, unknown>;
  } catch {
    return { prescription: detailJson };
  }
}

/**
 * Detail for a session rewritten from shorthand: the targets are replaced
 * wholesale, unrelated keys (proposedBy…) are kept.
 */
export function detailFromShorthand(
  existingDetailJson: string | null | undefined,
  item: Pick<ShorthandSession, "detail">,
) {
  const existing = existingDetailJson ? sessionDetail(existingDetailJson) : {};
  const base = Object.fromEntries(
    Object.entries(existing).filter(
      ([key]) =>
        !key.startsWith("planned") &&
        !["prescription", "sessionRole", "crossModalities"].includes(key),
    ),
  );
  return mergePrescription(base, item.detail);
}

/** Rewrite one session from a shorthand line; date, phase and links stay. */
export function updatePlanSessionFromShorthand(
  id: number,
  item: Pick<ShorthandSession, "title" | "activityType" | "detail" | "notes">,
) {
  const session = getPlanSession(id);
  if (!session) throw new Error("Session not found");
  return updatePlanSession(id, {
    title: item.title,
    activityType: item.activityType,
    detail: detailFromShorthand(session.detailJson, item),
    notes: item.notes,
  });
}

/** Add an identical session right after this one, same week and day. */
export function duplicatePlanSession(id: number) {
  const session = getPlanSession(id);
  if (!session) throw new Error("Session not found");
  if (session.progressCheckId) {
    throw new Error("Retests are scheduled from their check, not duplicated");
  }
  return createPlanSession({
    planId: session.planId,
    weekStart: session.weekStart,
    scheduledDate: session.scheduledDate,
    title: session.title,
    activityType: session.activityType,
    detail: sessionDetail(session.detailJson),
    notes: session.notes,
    phase: session.phase,
    sortOrder: session.sortOrder + 1,
  });
}

/** Pin an unplaced session onto a day in its week. */
export function placePlanSession(id: number, scheduledDate: string) {
  const session = getPlanSession(id);
  if (!session) throw new Error("Session not found");
  assertDateInWeek(scheduledDate, session.weekStart);
  return updatePlanSession(id, { scheduledDate });
}

/** Return a session to its week pool without a weekday. */
export function unplacePlanSession(id: number) {
  const session = getPlanSession(id);
  if (!session) throw new Error("Session not found");
  return updatePlanSession(id, { scheduledDate: null });
}

/**
 * Declare how many weeks the plan covers, counted back from its own end date.
 * Does not invent training sessions. Optionally pins a race session on the
 * anchor date — the one day that is already known.
 */
export function outlinePlanBlock(input: {
  planId: number;
  anchorDate: string;
  weekCount: number;
  setGoalEndDate?: boolean;
  addRaceSession?: boolean;
}) {
  const plan = getPlan(input.planId);
  if (!plan) throw new PlanOutlineError("Plan not found. Reload the page and try again.");
  const goal = getGoal(plan.goalId);
  if (!goal) throw new PlanOutlineError("Goal not found. Reload the page and try again.");
  const error = validateBlockOutline(input);
  if (error) throw new PlanOutlineError(error);

  return getDb().transaction(() => {
    if (input.setGoalEndDate && input.anchorDate !== goal.endDate) {
      updateGoal(plan.goalId, { endDate: input.anchorDate });
    }

    updatePlan(plan.id, { blockWeekCount: input.weekCount, blockEndDate: input.anchorDate });

    let raceCreated = false;
    if (input.addRaceSession) {
      const already = sessionsInWeek(plan.id, input.anchorDate).some(
        (s) => s.scheduledDate === input.anchorDate && s.title.toLowerCase() === "race",
      );
      if (!already) {
        createPlanSession({
          planId: plan.id,
          scheduledDate: input.anchorDate,
          title: "Race",
          activityType: defaultActivityTypeForGoalKind(goal.kind),
          detail: { prescription: "Race day" },
        });
        raceCreated = true;
      }
    }

    recordAuditEvent({
      action: "plan.outline_block",
      entityType: "plan",
      entityId: String(plan.id),
      summary: `Outlined ${input.weekCount}-week block ending ${input.anchorDate}${
        raceCreated ? " with race session" : ""
      }`,
    });
    return getPlan(plan.id);
  });
}

/** Stamp the same slots onto weeks. Skips non-empty weeks unless replace. */
export function applyWeekMix(input: {
  planId: number;
  weekStarts: string[];
  slots: WeekSlot[];
  replace?: boolean;
}) {
  if (!input.slots.length) {
    throw new Error("A weekly mix needs at least one session");
  }
  let created = 0;
  let skipped = 0;
  for (const rawStart of input.weekStarts) {
    const weekStart = startOfWeekMonday(rawStart);
    const existing = sessionsInWeek(input.planId, weekStart).filter(
      (s) => !s.progressCheckId,
    );
    if (existing.length && !input.replace) {
      skipped += 1;
      continue;
    }
    if (input.replace) {
      for (const session of existing) deletePlanSession(session.id);
    }
    for (const [index, slot] of input.slots.entries()) {
      if (!slot.title.trim()) continue;
      createPlanSession({
        planId: input.planId,
        weekStart,
        scheduledDate: mixSlotDate(weekStart, slot.dayOffset),
        title: slot.title,
        activityType: slot.activityType || "other",
        detail: slot.detail ?? {},
        notes: slot.notes ?? null,
        phase: slot.phase ?? null,
        sortOrder: index,
      });
      created += 1;
    }
  }
  recordAuditEvent({
    action: "plan_session.apply_mix",
    entityType: "plan",
    entityId: String(input.planId),
    summary: `Applied weekly mix (${input.slots.length} slot(s)) to ${input.weekStarts.length} week(s); created ${created}, skipped ${skipped}`,
  });
  return { created, skipped };
}

/** Duplicate a week's training sessions onto another week start. */
export function copyWeekSessions(input: {
  planId: number;
  fromWeekStart: string;
  toWeekStart: string;
}) {
  const fromStart = startOfWeekMonday(input.fromWeekStart);
  const toStart = startOfWeekMonday(input.toWeekStart);
  if (fromStart === toStart) {
    throw new Error("Pick a different week to copy into");
  }
  const source = sessionsInWeek(input.planId, fromStart).filter(
    (s) => !s.progressCheckId,
  );
  if (!source.length) throw new Error("Source week has no training sessions");

  const dayShift =
    (new Date(`${toStart}T12:00:00`).getTime() -
      new Date(`${fromStart}T12:00:00`).getTime()) /
    86_400_000;

  const rows = source.map((s) => {
    return createPlanSession({
      planId: input.planId,
      scheduledDate: s.scheduledDate
        ? addDays(s.scheduledDate, dayShift)
        : null,
      weekStart: toStart,
      title: s.title,
      activityType: s.activityType,
      detail: sessionDetail(s.detailJson),
      notes: s.notes,
      phase: s.phase,
      sortOrder: s.sortOrder,
    });
  });

  recordAuditEvent({
    action: "plan_session.copy_week",
    entityType: "plan",
    entityId: String(input.planId),
    summary: `Copied ${rows.length} session(s) from week of ${fromStart} to ${toStart}`,
  });
  return rows;
}

/** Move every session in a week by N days (life moved the week). */
export function shiftWeekSessions(input: {
  planId: number;
  weekStart: string;
  days: number;
}) {
  if (!Number.isFinite(input.days) || input.days === 0) {
    throw new Error("Shift needs a non-zero number of days");
  }
  const weekStart = startOfWeekMonday(input.weekStart);
  const source = sessionsInWeek(input.planId, weekStart).filter(
    (s) => s.scheduledDate,
  );
  if (!source.length) {
    throw new Error("That week has no placed sessions to shift");
  }

  const rows = source.map((s) =>
    updatePlanSession(s.id, {
      scheduledDate: addDays(s.scheduledDate as string, input.days),
    }),
  );

  recordAuditEvent({
    action: "plan_session.shift_week",
    entityType: "plan",
    entityId: String(input.planId),
    summary: `Shifted ${rows.length} session(s) in week of ${weekStart} by ${input.days} day(s)`,
  });
  return rows;
}

/** Delete many sessions in one confirmable action. */
export function deletePlanSessions(ids: number[]) {
  const unique = [...new Set(ids.filter((id) => Number.isFinite(id)))];
  const rows = unique
    .map((id) => deletePlanSession(id))
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  if (rows.length) {
    recordAuditEvent({
      action: "plan_session.bulk_delete",
      entityType: "plan_session",
      entityId: rows.map((r) => r.id).join(","),
      summary: `Deleted ${rows.length} planned session(s)`,
    });
  }
  return rows;
}

/** Move many sessions by a shared day offset. */
export function movePlanSessions(ids: number[], days: number) {
  if (!Number.isFinite(days) || days === 0) {
    throw new Error("Move needs a non-zero number of days");
  }
  const unique = [...new Set(ids.filter((id) => Number.isFinite(id)))];
  const rows = unique
    .map((id) => {
      const session = getPlanSession(id);
      if (!session?.scheduledDate) return null;
      return updatePlanSession(id, {
        scheduledDate: addDays(session.scheduledDate, days),
      });
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  if (rows.length) {
    recordAuditEvent({
      action: "plan_session.bulk_move",
      entityType: "plan_session",
      entityId: rows.map((r) => r.id).join(","),
      summary: `Moved ${rows.length} planned session(s) by ${days} day(s)`,
    });
  }
  return rows;
}

export type BlockGridSave = {
  planId: number;
  cells: Array<{ weekStart: string; date: string | null; text: string }>;
  phases?: Array<{ weekStart: string; phase: string | null }>;
  fallbackType?: string;
  /** Required before a save may remove sessions that have a logged workout. */
  allowLinkedRemovals?: boolean;
};

export type BlockGridResult =
  | { ok: true; created: number; updated: number; removed: number; kept: number }
  | { ok: false; linkedRemovals: Array<{ id: number; title: string; weekStart: string }> };

/**
 * Apply a block-grid save in one transaction with one audit event. Each cell
 * is diffed against what is there (see `diffCell`), so untouched sessions are
 * left alone and edited ones keep their id and workout link.
 */
export function saveBlockGrid(input: BlockGridSave): BlockGridResult {
  const plan = getPlan(input.planId);
  if (!plan) throw new Error("Plan not found");
  const fallbackType = input.fallbackType || "run";
  const db = getDb();
  const sessions = listPlanSessions(input.planId);
  const cells = groupGridCells(sessions);
  const phaseByWeek = new Map(
    (input.phases ?? []).map((row) => [
      startOfWeekMonday(row.weekStart),
      row.phase?.trim() || null,
    ]),
  );

  const plansByCell = input.cells.map((cell) => {
    const weekStart = startOfWeekMonday(cell.weekStart);
    if (cell.date) assertDateInWeek(cell.date, weekStart);
    const existing = cells.get(cellKey(weekStart, cell.date)) ?? [];
    return { weekStart, date: cell.date, diff: diffCell(existing, cell.text, fallbackType) };
  });

  const linkedRemovals = plansByCell.flatMap((cell) =>
    cell.diff.remove
      .filter((row) => row.linked)
      .map((row) => ({ id: row.id, title: row.title, weekStart: cell.weekStart })),
  );
  if (linkedRemovals.length && !input.allowLinkedRemovals) {
    return { ok: false, linkedRemovals };
  }

  const counts = { created: 0, updated: 0, removed: 0, kept: 0 };
  const now = sql`(datetime('now'))`;
  db.transaction((tx) => {
    for (const cell of plansByCell) {
      const phase = phaseByWeek.has(cell.weekStart)
        ? phaseByWeek.get(cell.weekStart)!
        : undefined;
      for (const row of cell.diff.keep) {
        tx.update(planSessions)
          .set({ sortOrder: row.sortOrder })
          .where(eq(planSessions.id, row.id))
          .run();
        counts.kept += 1;
      }
      for (const row of cell.diff.update) {
        const current = sessions.find((session) => session.id === row.id);
        tx.update(planSessions)
          .set({
            title: row.item.title,
            activityType: row.item.activityType,
            detailJson: JSON.stringify(detailFromShorthand(current?.detailJson, row.item)),
            notes: row.item.notes,
            sortOrder: row.sortOrder,
            updatedAt: now,
          })
          .where(eq(planSessions.id, row.id))
          .run();
        counts.updated += 1;
      }
      for (const row of cell.diff.create) {
        tx.insert(planSessions)
          .values({
            planId: input.planId,
            scheduledDate: cell.date,
            weekStart: cell.weekStart,
            title: row.item.title,
            activityType: row.item.activityType,
            detailJson: JSON.stringify(mergePrescription({}, row.item.detail)),
            notes: row.item.notes,
            phase: phase ?? null,
            sortOrder: row.sortOrder,
          })
          .run();
        counts.created += 1;
      }
      for (const row of cell.diff.remove) {
        tx.delete(planSessions).where(eq(planSessions.id, row.id)).run();
        counts.removed += 1;
      }
    }
    for (const [weekStart, phase] of phaseByWeek) {
      tx.update(planSessions)
        .set({ phase, updatedAt: now })
        .where(
          and(
            eq(planSessions.planId, input.planId),
            eq(planSessions.weekStart, weekStart),
          ),
        )
        .run();
    }
  });

  recordAuditEvent({
    action: "plan.block_grid_save",
    entityType: "plan",
    entityId: String(input.planId),
    summary: `Block grid saved: ${counts.created} added, ${counts.updated} changed, ${counts.removed} removed`,
    metadataJson: JSON.stringify({
      ...counts,
      cells: input.cells.length,
      phases: phaseByWeek.size,
    }),
  });
  return { ok: true, ...counts };
}

/**
 * Miles actually run per Monday-start week across [firstWeek, lastWeek] —
 * every logged run, linked to the plan or not, because volume is volume.
 */
export function actualRunMilesByWeek(firstWeek: string, lastWeek: string) {
  const rows = getDb()
    .select({ startedAt: workouts.startedAt, miles: runWorkouts.distanceMiles })
    .from(workouts)
    .innerJoin(runWorkouts, eq(runWorkouts.workoutId, workouts.id))
    .where(
      and(
        eq(workouts.type, "run"),
        gte(workouts.startedAt, firstWeek),
        lte(workouts.startedAt, `${addDays(lastWeek, 6)}T23:59:59`),
      ),
    )
    .all();
  const byWeek = new Map<string, number>();
  for (const row of rows) {
    if (row.miles == null) continue;
    const week = startOfWeekMonday(row.startedAt.slice(0, 10));
    byWeek.set(week, (byWeek.get(week) ?? 0) + row.miles);
  }
  return byWeek;
}
