import { and, asc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { goals, planMatchDismissals, plans, planSessions, progressCheckResults, workouts } from "@/lib/db/schema";
import { listActivitySummaries } from "@/lib/activity-history";
import { buildCalendarEntries, type CalendarMatchSuggestion, type CalendarRange, type CalendarSessionInput } from "@/lib/calendar";
import { dismissalKey, rankMatches } from "@/lib/plan-match";
import { startOfWeekMonday } from "@/lib/daily-window";
import { planActivityLabel, planActivityOptions } from "@/lib/plan-activity-types";
import { formatPrescriptionTargets, parsePrescription } from "@/lib/prescription";
import { paceZonesFromGoalFields } from "@/lib/pace-zones";
import { parseGoalFields } from "@/lib/goals";

/** Range-bounded reads, including off-range links so completion never depends on the visible window. */
export function getCalendarData(range: CalendarRange, today: string) {
  const db = getDb();
  const activities = listActivitySummaries(range);
  const linkedSessionIds = [...new Set(activities.flatMap((activity) => activity.planSessionId == null ? [] : [activity.planSessionId]))];
  const rows = db.select({ session: planSessions, plan: plans, goal: goals })
    .from(planSessions)
    .innerJoin(plans, eq(planSessions.planId, plans.id))
    .innerJoin(goals, eq(plans.goalId, goals.id))
    .where(or(
      and(gte(planSessions.scheduledDate, range.from), lte(planSessions.scheduledDate, range.to)),
      and(isNull(planSessions.scheduledDate), gte(planSessions.weekStart, startOfWeekMonday(range.from)), lte(planSessions.weekStart, startOfWeekMonday(range.to))),
      linkedSessionIds.length ? inArray(planSessions.id, linkedSessionIds) : undefined,
    )).all();
  const ids = rows.map((row) => row.session.id);
  const linkedWorkouts = ids.length ? db.select({ id: workouts.id, sessionId: workouts.planSessionId, startedAt: workouts.startedAt })
    .from(workouts).where(inArray(workouts.planSessionId, ids)).orderBy(asc(workouts.startedAt), asc(workouts.id)).all() : [];
  const results = ids.length ? db.select({ id: progressCheckResults.id, sessionId: progressCheckResults.planSessionId, measuredOn: progressCheckResults.measuredOn })
    .from(progressCheckResults).where(inArray(progressCheckResults.planSessionId, ids)).orderBy(asc(progressCheckResults.measuredOn)).all() : [];
  const options = planActivityOptions();
  const sessions: CalendarSessionInput[] = rows.map(({ session, plan, goal }) => {
    const targets = parsePrescription(session.detailJson);
    return {
      ...session,
      typeLabel: planActivityLabel(session.activityType, options),
      summary: formatPrescriptionTargets(targets, paceZonesFromGoalFields(parseGoalFields(goal))) ?? targets.prescription ?? null,
      planName: plan.name,
      planStatus: plan.status,
      goalId: goal.id,
      goalName: goal.name,
      goalStatus: goal.status,
      linkedWorkouts: linkedWorkouts.filter((workout) => workout.sessionId === session.id)
        .map((workout) => ({ id: workout.id, date: workout.startedAt.slice(0, 10) })),
      checkResults: results.filter((result) => result.sessionId === session.id)
        .map((result) => ({ id: result.id, date: result.measuredOn })),
    };
  });
  return buildCalendarEntries(activities, sessions, range, today, suggestMatches(activities, rows.map(({ session, plan, goal }) => ({
    ...session,
    active: plan.status === "active" && goal.status === "active",
    linkedWorkoutId: linkedWorkouts.find((workout) => workout.sessionId === session.id)?.id ?? null,
  }))));
}

/**
 * Unlinked workouts that look like they complete a planned session, ranked by
 * the same rules as the plan page's match strip. Suggestions only — nothing is
 * linked until the user confirms.
 */
function suggestMatches(
  activities: ReturnType<typeof listActivitySummaries>,
  sessions: Array<Parameters<typeof rankMatches>[1][number] & { active: boolean }>,
): CalendarMatchSuggestion[] {
  const unlinked = activities.filter((activity) => activity.planSessionId == null);
  const open = sessions.filter((session) => session.active);
  if (!unlinked.length || !open.length) return [];
  const dismissals = getDb().select().from(planMatchDismissals)
    .where(inArray(planMatchDismissals.workoutId, unlinked.map((activity) => activity.id))).all();
  const dismissed = new Set(dismissals.map((row) => dismissalKey(row.workoutId, row.planSessionId)));
  const claimed = new Set<number>();
  const suggestions: CalendarMatchSuggestion[] = [];
  for (const activity of [...unlinked].sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id - b.id)) {
    const miles = activity.distanceMiles ?? (activity.distanceMeters != null ? activity.distanceMeters / 1609.344 : null);
    const best = rankMatches({
      id: activity.id,
      type: activity.type,
      date: activity.date,
      miles,
      minutes: activity.durationSeconds != null ? activity.durationSeconds / 60 : null,
    }, open, dismissed).find((candidate) => !claimed.has(candidate.sessionId));
    if (!best) continue;
    claimed.add(best.sessionId);
    suggestions.push({ workoutId: activity.id, sessionId: best.sessionId, kind: best.kind });
  }
  return suggestions;
}
