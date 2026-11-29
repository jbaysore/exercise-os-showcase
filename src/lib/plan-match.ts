/**
 * Which planned session a logged workout completes.
 *
 * Pure: no DB. A pinned session on the workout's day outranks an unplaced
 * one in the same week; ties break on how close the planned distance or time
 * is. Only a lone same-day candidate is unambiguous enough to link without
 * asking — everything else is a suggestion the user confirms.
 */

import { startOfWeekMonday } from "@/lib/daily-window";
import { parsePrescription, sessionTotals } from "@/lib/prescription";

const REST = "rest";
const CROSS = "cross";
const RETEST = "check";
const DEFAULT_CROSS = ["cycle", "swim", "walk", "mobility", "other"];

export type MatchWorkout = {
  id: number;
  type: string;
  /** YYYY-MM-DD, local. */
  date: string;
  miles: number | null;
  minutes: number | null;
};

export type MatchSession = {
  id: number;
  title: string;
  scheduledDate: string | null;
  weekStart: string;
  activityType: string;
  detailJson: string;
  linkedWorkoutId?: number | null;
  progressCheckId?: number | null;
};

export type MatchCandidate = {
  sessionId: number;
  title: string;
  kind: "same_day" | "same_week";
  /** 0 = planned amount matched exactly; 1 = unknown or far off. */
  distance: number;
};

export function dismissalKey(workoutId: number, sessionId: number) {
  return `${workoutId}:${sessionId}`;
}

/** Whether logging `workoutType` can complete this planned session. */
export function isCompatible(workoutType: string, session: MatchSession) {
  if (session.progressCheckId) return false;
  if (session.activityType === REST || session.activityType === RETEST) return false;
  if (session.activityType === CROSS) {
    const detail = parsePrescription(session.detailJson);
    const accepted = detail.crossModalities?.length ? detail.crossModalities : DEFAULT_CROSS;
    if (accepted.includes(workoutType)) return true;
    return workoutType.startsWith("custom:") && accepted.includes("other");
  }
  return session.activityType === workoutType;
}

function amountGap(workout: MatchWorkout, session: MatchSession) {
  const totals = sessionTotals(parsePrescription(session.detailJson));
  if (!totals.milesIncomplete && totals.miles != null && workout.miles != null && totals.miles > 0) {
    return Math.min(1, Math.abs(workout.miles - totals.miles) / totals.miles);
  }
  if (!totals.minutesIncomplete && totals.minutes != null && workout.minutes != null && totals.minutes > 0) {
    return Math.min(1, Math.abs(workout.minutes - totals.minutes) / totals.minutes);
  }
  return 1;
}

/** Unlinked, compatible sessions on the day or in the week, best first. */
export function rankMatches(
  workout: MatchWorkout,
  sessions: MatchSession[],
  dismissed: Set<string> = new Set(),
): MatchCandidate[] {
  const week = startOfWeekMonday(workout.date);
  const candidates: MatchCandidate[] = [];
  for (const session of sessions) {
    if (session.linkedWorkoutId) continue;
    if (dismissed.has(dismissalKey(workout.id, session.id))) continue;
    if (!isCompatible(workout.type, session)) continue;
    let kind: MatchCandidate["kind"] | null = null;
    if (session.scheduledDate === workout.date) kind = "same_day";
    else if (!session.scheduledDate && startOfWeekMonday(session.weekStart) === week) {
      kind = "same_week";
    }
    if (!kind) continue;
    candidates.push({
      sessionId: session.id,
      title: session.title,
      kind,
      distance: amountGap(workout, session),
    });
  }
  return candidates.sort(
    (a, b) =>
      (a.kind === "same_day" ? 0 : 1) - (b.kind === "same_day" ? 0 : 1) ||
      a.distance - b.distance ||
      a.sessionId - b.sessionId,
  );
}

/**
 * The one session to link without asking: exactly one same-day candidate.
 * Two runs planned that day, or only an unplaced match, go to review.
 */
export function unambiguousMatch(candidates: MatchCandidate[]): number | null {
  const sameDay = candidates.filter((c) => c.kind === "same_day");
  return sameDay.length === 1 ? sameDay[0].sessionId : null;
}
