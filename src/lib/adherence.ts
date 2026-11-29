/**
 * Plan adherence — pure maths over scheduled sessions.
 *
 * Null, never zero, when nothing was planned. Future sessions are never
 * counted as missed. A rest day is part of the plan but never "due", and a
 * session left unplaced is missed only once its whole week has gone by.
 */

import { addDays, startOfWeekMonday } from "@/lib/daily-window";

export type SessionDoneInput = {
  scheduledDate: string | null;
  weekStart?: string | null;
  progressCheckId?: number | null;
  linkedWorkoutId?: number | null;
  checkResultId?: number | null;
  activityType?: string | null;
};

export type SessionStatus = "done" | "missed" | "upcoming" | "unplaced" | "rest";

/** Plan-only type for a rest day — kept in sync with workout-shorthand. */
const REST = "rest";

export function isRestSession(session: Pick<SessionDoneInput, "activityType">) {
  return session.activityType === REST;
}

export type AdherenceCounts = {
  planned: number | null;
  completed: number | null;
  missed: number | null;
  upcoming: number | null;
  /** completed / (completed + missed); null when nothing was due. */
  completionRate: number | null;
};

export type AdherenceNote = {
  severity: "info" | "watch" | "urgent";
  title: string;
  detail: string;
  planId: number;
  goalId: number;
};

function isDone(session: SessionDoneInput) {
  if (session.progressCheckId) return Boolean(session.checkResultId);
  return Boolean(session.linkedWorkoutId);
}

export function sessionStatus(
  session: SessionDoneInput,
  today: string,
): SessionStatus {
  if (isRestSession(session)) return "rest";
  if (isDone(session)) return "done";
  if (!session.scheduledDate) {
    const weekStart = session.weekStart ? startOfWeekMonday(session.weekStart) : null;
    return weekStart && addDays(weekStart, 6) < today ? "missed" : "unplaced";
  }
  if (session.scheduledDate > today) return "upcoming";
  return "missed";
}

export function emptyAdherence(): AdherenceCounts {
  return {
    planned: null,
    completed: null,
    missed: null,
    upcoming: null,
    completionRate: null,
  };
}

/** Counts for an arbitrary session list (a week or a whole plan). */
export function adherenceForSessions(
  sessions: SessionDoneInput[],
  today: string,
): AdherenceCounts {
  sessions = sessions.filter((session) => !isRestSession(session));
  if (!sessions.length) return emptyAdherence();

  let completed = 0;
  let missed = 0;
  let upcoming = 0;
  for (const session of sessions) {
    const status = sessionStatus(session, today);
    if (status === "done") completed += 1;
    else if (status === "missed") missed += 1;
    else if (status === "upcoming") upcoming += 1;
    // Unplaced sessions in a current or future week are not due yet.
  }

  const due = completed + missed;
  return {
    planned: sessions.length,
    completed,
    missed,
    upcoming,
    completionRate: due > 0 ? completed / due : null,
  };
}

export type WeekAdherence = AdherenceCounts & {
  weekStart: string;
  weekEnd: string;
};

/** Per Monday-start week, oldest first. Empty weeks are omitted. */
export function adherenceByWeek(
  sessions: SessionDoneInput[],
  today: string,
): WeekAdherence[] {
  const byWeek = new Map<string, SessionDoneInput[]>();
  for (const session of sessions) {
    const weekStart = session.weekStart
      ? startOfWeekMonday(session.weekStart)
      : session.scheduledDate
        ? startOfWeekMonday(session.scheduledDate)
        : null;
    if (!weekStart) continue;
    const list = byWeek.get(weekStart) ?? [];
    list.push(session);
    byWeek.set(weekStart, list);
  }
  return [...byWeek.keys()]
    .sort()
    .map((weekStart) => ({
      weekStart,
      weekEnd: addDays(weekStart, 6),
      ...adherenceForSessions(byWeek.get(weekStart) ?? [], today),
    }));
}

export function sessionStatusLabel(status: SessionStatus) {
  switch (status) {
    case "done":
      return "done ✓";
    case "missed":
      return "missed";
    case "unplaced":
      return "unplaced";
    case "rest":
      return "rest";
    default:
      return "upcoming";
  }
}

export function formatCompletionRate(rate: number | null) {
  if (rate == null) return null;
  return `${Math.round(rate * 100)}%`;
}

/**
 * One coach-facing line about whether a plan is being followed.
 * Text only — never edits a plan.
 */
export function adherenceNoteFor(input: {
  planId: number;
  planName: string;
  goalId: number;
  goalName: string;
  sessions: SessionDoneInput[];
  today: string;
}): AdherenceNote | null {
  const counts = adherenceForSessions(input.sessions, input.today);
  if (counts.planned == null || counts.planned === 0) return null;

  const due = (counts.completed ?? 0) + (counts.missed ?? 0);
  if (due === 0) {
    // Everything is still upcoming — nothing to urge yet.
    if ((counts.upcoming ?? 0) > 0) {
      return {
        severity: "info",
        title: `Upcoming: ${input.planName}`,
        detail: `${counts.upcoming} session${counts.upcoming === 1 ? "" : "s"} still ahead on “${input.goalName}”.`,
        planId: input.planId,
        goalId: input.goalId,
      };
    }
    return null;
  }

  const rate = counts.completionRate ?? 0;
  const pct = Math.round(rate * 100);
  const missed = counts.missed ?? 0;

  if (missed >= 3 || rate < 0.5) {
    return {
      severity: "urgent",
      title: `Adherence slipping: ${input.planName}`,
      detail: `${missed} missed of ${due} due (${pct}% done) on “${input.goalName}”.`,
      planId: input.planId,
      goalId: input.goalId,
    };
  }
  if (missed >= 1 || rate < 0.8) {
    return {
      severity: "watch",
      title: `Adherence watch: ${input.planName}`,
      detail: `${counts.completed} of ${due} due sessions done (${pct}%) on “${input.goalName}”.`,
      planId: input.planId,
      goalId: input.goalId,
    };
  }
  return {
    severity: "info",
    title: `On track: ${input.planName}`,
    detail: `${counts.completed} of ${due} due sessions done (${pct}%) on “${input.goalName}”.`,
    planId: input.planId,
    goalId: input.goalId,
  };
}

const SEVERITY_RANK = { urgent: 0, watch: 1, info: 2 } as const;

export function rankAdherenceNotes(notes: AdherenceNote[]) {
  return [...notes].sort(
    (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
  );
}
