/**
 * Plan ↔ logbook matching, against the DB. The rules live in plan-match.ts.
 *
 * Linking a workout to a planned session changes the logbook link only —
 * never the plan. The one plan edit here (pinning an unplaced session to the
 * day it was run) happens only when the user confirms a match and asks for it.
 */

import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  cycleWorkouts,
  planMatchDismissals,
  planSessions,
  plans,
  runWorkouts,
  softWorkouts,
  swimWorkouts,
  walkWorkouts,
  workouts,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { addDays, startOfWeekMonday, todayLocal } from "@/lib/daily-window";
import {
  dismissalKey,
  isCompatible,
  rankMatches,
  unambiguousMatch,
  type MatchCandidate,
  type MatchSession,
  type MatchWorkout,
} from "@/lib/plan-match";
import { assertDateInWeek } from "@/lib/plan-block";

function workoutDate(startedAt: string) {
  return startedAt.slice(0, 10);
}

export function workoutForMatch(workoutId: number): (MatchWorkout & { planSessionId: number | null; startedAt: string }) | null {
  const db = getDb();
  const row = db.select().from(workouts).where(eq(workouts.id, workoutId)).get();
  if (!row) return null;
  let miles: number | null = null;
  let seconds: number | null = null;
  const run = db.select().from(runWorkouts).where(eq(runWorkouts.workoutId, workoutId)).get();
  const cycle = run ? null : db.select().from(cycleWorkouts).where(eq(cycleWorkouts.workoutId, workoutId)).get();
  const walk = run || cycle ? null : db.select().from(walkWorkouts).where(eq(walkWorkouts.workoutId, workoutId)).get();
  const detail = run ?? cycle ?? walk;
  if (detail) {
    miles = detail.distanceMiles ?? null;
    seconds = detail.durationSeconds ?? null;
  } else {
    const swim = db.select().from(swimWorkouts).where(eq(swimWorkouts.workoutId, workoutId)).get();
    if (swim) {
      miles = swim.distanceMeters != null ? swim.distanceMeters / 1609.344 : null;
      seconds = swim.durationSeconds ?? null;
    } else {
      const soft = db.select().from(softWorkouts).where(eq(softWorkouts.workoutId, workoutId)).get();
      seconds = soft?.durationSeconds ?? null;
    }
  }
  return {
    id: row.id,
    type: row.type,
    date: workoutDate(row.startedAt),
    startedAt: row.startedAt,
    miles,
    minutes: seconds != null ? seconds / 60 : null,
    planSessionId: row.planSessionId ?? null,
  };
}

/** Sessions in active plans for the week containing `date`, with link state. */
function sessionsForWeek(date: string, planId?: number): Array<MatchSession & { planId: number }> {
  const db = getDb();
  const week = startOfWeekMonday(date);
  const rows = db
    .select({
      id: planSessions.id,
      planId: planSessions.planId,
      title: planSessions.title,
      scheduledDate: planSessions.scheduledDate,
      weekStart: planSessions.weekStart,
      activityType: planSessions.activityType,
      detailJson: planSessions.detailJson,
      progressCheckId: planSessions.progressCheckId,
      linkedWorkoutId: workouts.id,
    })
    .from(planSessions)
    .innerJoin(plans, eq(plans.id, planSessions.planId))
    .leftJoin(workouts, eq(workouts.planSessionId, planSessions.id))
    .where(
      and(
        eq(plans.status, "active"),
        eq(planSessions.weekStart, week),
        planId != null ? eq(planSessions.planId, planId) : undefined,
      ),
    )
    .all();
  return rows;
}

function dismissedFor(workoutIds: number[]) {
  if (!workoutIds.length) return new Set<string>();
  const rows = getDb()
    .select()
    .from(planMatchDismissals)
    .where(inArray(planMatchDismissals.workoutId, workoutIds))
    .all();
  return new Set(rows.map((row) => dismissalKey(row.workoutId, row.planSessionId)));
}

function linkWorkout(workoutId: number, sessionId: number, how: "auto" | "confirmed") {
  getDb()
    .update(workouts)
    .set({ planSessionId: sessionId })
    .where(eq(workouts.id, workoutId))
    .run();
  recordAuditEvent({
    action: how === "auto" ? "plan_session.auto_link" : "plan_session.match_confirm",
    entityType: "workout",
    entityId: String(workoutId),
    summary:
      how === "auto"
        ? `Linked workout ${workoutId} to its planned session ${sessionId}`
        : `Confirmed workout ${workoutId} completes planned session ${sessionId}`,
    metadataJson: JSON.stringify({ workoutId, planSessionId: sessionId }),
  });
}

/**
 * Called after an import or manual log. Links only when exactly one pinned
 * session that day fits; returns the linked session id, or null.
 */
export function autoLinkWorkout(workoutId: number): number | null {
  const workout = workoutForMatch(workoutId);
  if (!workout || workout.planSessionId) return null;
  const candidates = rankMatches(
    workout,
    sessionsForWeek(workout.date),
    dismissedFor([workoutId]),
  );
  const sessionId = unambiguousMatch(candidates);
  if (sessionId == null) return null;
  linkWorkout(workoutId, sessionId, "auto");
  return sessionId;
}

/** Never let an auto-link break the import that triggered it. */
export function tryAutoLinkWorkout(workoutId: number | null | undefined) {
  if (workoutId == null) return null;
  try {
    return autoLinkWorkout(workoutId);
  } catch {
    return null;
  }
}

/**
 * After a plan edit: workouts logged before the plan existed (or before a
 * session was moved onto their day) get the same one-candidate auto-link an
 * import would have given them. Links the logbook only, never the plan.
 */
export function autoLinkPlanWorkouts(planId: number) {
  try {
    const db = getDb();
    const dates = db
      .selectDistinct({ date: planSessions.scheduledDate })
      .from(planSessions)
      .innerJoin(plans, eq(plans.id, planSessions.planId))
      .where(and(eq(planSessions.planId, planId), eq(plans.status, "active"), lte(planSessions.scheduledDate, todayLocal())))
      .all()
      .flatMap((row) => (row.date ? [row.date] : []));
    if (!dates.length) return 0;
    const dateSet = new Set(dates);
    const unlinked = db
      .select({ id: workouts.id, startedAt: workouts.startedAt })
      .from(workouts)
      .where(and(isNull(workouts.planSessionId), gte(workouts.startedAt, dates.reduce((a, b) => (a < b ? a : b)))))
      .all()
      .filter((row) => dateSet.has(workoutDate(row.startedAt)));
    let linked = 0;
    for (const row of unlinked) if (tryAutoLinkWorkout(row.id) != null) linked++;
    return linked;
  } catch {
    return 0;
  }
}

export type PendingMatch = {
  workout: MatchWorkout & { startedAt: string };
  candidates: MatchCandidate[];
};

/** Unlinked recent workouts that plausibly complete a planned session. */
export function pendingMatches(options: { planId?: number; days?: number } = {}): PendingMatch[] {
  const since = addDays(todayLocal(), -(options.days ?? 21));
  const recent = getDb()
    .select({ id: workouts.id })
    .from(workouts)
    .where(and(isNull(workouts.planSessionId), gte(workouts.startedAt, since)))
    .orderBy(desc(workouts.startedAt))
    .limit(60)
    .all();
  const dismissed = dismissedFor(recent.map((row) => row.id));
  const claimed = new Set<number>();
  const pending: PendingMatch[] = [];
  for (const { id } of recent) {
    const workout = workoutForMatch(id);
    if (!workout) continue;
    const candidates = rankMatches(
      workout,
      sessionsForWeek(workout.date, options.planId),
      dismissed,
    ).filter((candidate) => !claimed.has(candidate.sessionId));
    if (!candidates.length) continue;
    claimed.add(candidates[0].sessionId);
    pending.push({ workout, candidates: candidates.slice(0, 3) });
  }
  return pending;
}

export function confirmPlanMatch(input: {
  workoutId: number;
  sessionId: number;
  pinToDay?: boolean;
}) {
  const workout = workoutForMatch(input.workoutId);
  if (!workout) throw new Error("Workout not found");
  if (workout.planSessionId) throw new Error("That workout is already linked to a plan");
  const db = getDb();
  const session = db.select().from(planSessions).where(eq(planSessions.id, input.sessionId)).get();
  if (!session) throw new Error("Planned session not found");
  if (!isCompatible(workout.type, session)) {
    throw new Error("That workout type cannot complete this session");
  }
  const taken = db.select({ id: workouts.id }).from(workouts).where(eq(workouts.planSessionId, session.id)).get();
  if (taken) throw new Error("That session already has a logged workout");
  linkWorkout(workout.id, session.id, "confirmed");
  if (input.pinToDay && !session.scheduledDate) {
    assertDateInWeek(workout.date, session.weekStart);
    db.update(planSessions)
      .set({ scheduledDate: workout.date })
      .where(eq(planSessions.id, session.id))
      .run();
    recordAuditEvent({
      action: "plan_session.update",
      entityType: "plan_session",
      entityId: String(session.id),
      summary: `Pinned “${session.title}” to ${workout.date}, the day it was run`,
    });
  }
  return session.planId;
}

export function dismissPlanMatch(workoutId: number, sessionId: number) {
  getDb()
    .insert(planMatchDismissals)
    .values({ workoutId, planSessionId: sessionId })
    .onConflictDoNothing()
    .run();
  recordAuditEvent({
    action: "plan_session.match_dismiss",
    entityType: "workout",
    entityId: String(workoutId),
    summary: `Workout ${workoutId} is not planned session ${sessionId}`,
  });
}

/** Undo a link; remembered as a dismissal so it is not suggested again. */
export function unlinkPlanWorkout(workoutId: number) {
  const workout = workoutForMatch(workoutId);
  if (!workout?.planSessionId) return null;
  const sessionId = workout.planSessionId;
  getDb().update(workouts).set({ planSessionId: null }).where(eq(workouts.id, workoutId)).run();
  dismissPlanMatch(workoutId, sessionId);
  recordAuditEvent({
    action: "plan_session.unlink",
    entityType: "workout",
    entityId: String(workoutId),
    summary: `Unlinked workout ${workoutId} from planned session ${sessionId}`,
  });
  return sessionId;
}
