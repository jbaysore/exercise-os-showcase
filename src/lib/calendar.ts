import { addDays, startOfWeekMonday } from "@/lib/daily-window";
import type { ActivitySummary } from "@/lib/activity-history";

export type CalendarPeriod = "month" | "week" | "day";
export type CalendarRange = { from: string; to: string };

export function validCalendarDate(value: string | undefined): value is string {
  if (!value || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return !Number.isNaN(date.getTime()) && isoDate(date) === value;
}

function isoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function calendarRange(period: CalendarPeriod, anchor: string): CalendarRange {
  if (period === "day") return { from: anchor, to: anchor };
  if (period === "week") {
    const from = startOfWeekMonday(anchor);
    return { from, to: addDays(from, 6) };
  }
  const date = new Date(`${anchor}T12:00:00`);
  return {
    from: `${anchor.slice(0, 7)}-01`,
    to: isoDate(new Date(date.getFullYear(), date.getMonth() + 1, 0, 12)),
  };
}

export function calendarSelection(period: string | undefined, anchor: string | undefined, today: string) {
  const selectedPeriod: CalendarPeriod = period === "week" || period === "day" ? period : "month";
  const selectedAnchor = validCalendarDate(anchor) ? anchor : today;
  return { period: selectedPeriod, anchor: selectedAnchor, ...calendarRange(selectedPeriod, selectedAnchor) };
}

export function shiftCalendarAnchor(period: CalendarPeriod, anchor: string, direction: number) {
  if (period !== "month") return addDays(anchor, direction * (period === "week" ? 7 : 1));
  const date = new Date(`${anchor}T12:00:00`);
  const next = new Date(date.getFullYear(), date.getMonth() + direction, 1, 12);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(date.getDate(), lastDay));
  return isoDate(next);
}

export function calendarHref(period: CalendarPeriod, anchor: string) {
  return `/calendar?${new URLSearchParams({ period, anchor })}`;
}

export function calendarCells(range: CalendarRange, period: CalendarPeriod): Array<string | null> {
  const cells: Array<string | null> = [];
  if (period === "month") {
    const weekday = (new Date(`${range.from}T12:00:00`).getDay() + 6) % 7;
    cells.push(...Array<null>(weekday).fill(null));
  }
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) cells.push(date);
  if (period === "month") while (cells.length % 7) cells.push(null);
  return cells;
}

export type CalendarSessionInput = {
  id: number;
  scheduledDate: string | null;
  weekStart: string;
  title: string;
  activityType: string;
  typeLabel: string;
  summary: string | null;
  notes: string | null;
  sortOrder: number;
  planId: number;
  planName: string;
  planStatus: string;
  goalId: number;
  goalName: string;
  goalStatus: string;
  progressCheckId: number | null;
  linkedWorkouts: Array<{ id: number; date: string }>;
  checkResults: Array<{ id: number; date: string }>;
};

export type CalendarMatchSuggestion = {
  workoutId: number;
  sessionId: number;
  /** same_week = an unplaced session; confirming can pin it to the workout's day. */
  kind: "same_day" | "same_week";
};

export type CalendarEntry = {
  key: string;
  kind: "workout" | "session" | "reference";
  date: string | null;
  weekStart: string;
  title: string;
  activityType: string;
  typeLabel: string;
  status: "Planned" | "Completed" | "Completed elsewhere" | "Missed" | "Match?" | "Rest";
  summary: string | null;
  context: string | null;
  notes: string | null;
  target: string;
  planTarget: string | null;
  sortOrder: number;
  activity?: ActivitySummary;
  /** Planned targets of the session this workout completes (or may complete). */
  planned?: string | null;
  suggestion?: CalendarMatchSuggestion & { sessionTitle: string };
};

/** A read model only: existing links determine completion; browsing never matches or moves sessions. */
export function buildCalendarEntries(
  activities: ActivitySummary[],
  sessions: CalendarSessionInput[],
  range: CalendarRange,
  today: string,
  suggestions: CalendarMatchSuggestion[] = [],
) {
  const entries: CalendarEntry[] = [];
  const anytime: CalendarEntry[] = [];
  const bySession = new Map(sessions.map((session) => [session.id, session]));
  const inRange = (date: string) => date >= range.from && date <= range.to;
  const suggestedFor = new Map(suggestions.flatMap((item) => {
    const session = bySession.get(item.sessionId);
    return session ? [[item.workoutId, { ...item, session }] as const] : [];
  }));
  const suggestedSessions = new Set(suggestions.map((item) => item.sessionId));

  for (const activity of activities) {
    if (!inRange(activity.date)) continue;
    const suggested = suggestedFor.get(activity.id);
    if (suggested) {
      entries.push({
        key: `workout-${activity.id}`,
        kind: "workout",
        date: activity.date,
        weekStart: startOfWeekMonday(activity.date),
        title: suggested.session.title,
        activityType: activity.type,
        typeLabel: activity.typeLabel,
        status: "Match?",
        summary: null,
        context: `${suggested.session.planName} · ${suggested.session.goalName}`,
        notes: activity.notes,
        target: `/workouts/${activity.id}`,
        planTarget: null,
        sortOrder: suggested.session.sortOrder,
        activity,
        planned: suggested.session.summary,
        suggestion: { workoutId: suggested.workoutId, sessionId: suggested.sessionId, kind: suggested.kind, sessionTitle: suggested.session.title },
      });
      continue;
    }
    const session = activity.planSessionId == null ? undefined : bySession.get(activity.planSessionId);
    const plannedFor = session?.scheduledDate && session.scheduledDate !== activity.date
      ? `Planned for ${session.scheduledDate}` : null;
    entries.push({
      key: `workout-${activity.id}`,
      kind: "workout",
      date: activity.date,
      weekStart: startOfWeekMonday(activity.date),
      // The plan's name beats an import's generic title ("running").
      title: session?.title ?? activity.title ?? activity.typeLabel,
      activityType: activity.type,
      typeLabel: activity.typeLabel,
      status: "Completed",
      summary: null,
      context: session ? [session.planName, session.goalName, plannedFor].filter(Boolean).join(" · ") : null,
      notes: activity.notes,
      target: `/workouts/${activity.id}`,
      planTarget: session ? `/plans/sessions/${session.id}/compare` : null,
      sortOrder: session?.sortOrder ?? 0,
      activity,
      planned: session?.summary ?? null,
    });
  }

  for (const session of sessions) {
    if (suggestedSessions.has(session.id)) continue;
    const retest = session.progressCheckId != null;
    const rest = session.activityType === "rest";
    const completions = retest ? session.checkResults : session.linkedWorkouts;
    const done = !rest && completions.length > 0;
    const historical = session.scheduledDate
      ? session.scheduledDate <= today
      : addDays(session.weekStart, 6) < today;
    if (!historical && !done && (session.planStatus !== "active" || session.goalStatus !== "active")) continue;
    if (session.scheduledDate ? !inRange(session.scheduledDate) :
      session.weekStart > range.to || addDays(session.weekStart, 6) < range.from) continue;
    // Same-day logs already carry the plan. Completed unplaced slots live on the actual day only.
    if (done && (!session.scheduledDate || (!retest && completions.some((item) => item.date === session.scheduledDate)))) continue;
    const reference = done && !retest;
    const past = session.scheduledDate ? session.scheduledDate < today : addDays(session.weekStart, 6) < today;
    const target = retest ? `/goals/${session.goalId}#measurements`
      : rest ? `/plans/${session.planId}` : `/plans/sessions/${session.id}/compare`;
    const completionDates = [...new Set(completions.map((item) => item.date))].join(", ");
    const completionNote = done ? `${retest ? "Measured" : "Completed"} on ${completionDates}` : null;
    const entry: CalendarEntry = {
      key: `session-${session.id}`,
      kind: reference ? "reference" : "session",
      date: session.scheduledDate,
      weekStart: session.weekStart,
      title: session.title,
      activityType: session.activityType,
      typeLabel: session.typeLabel,
      status: rest ? "Rest" : reference ? "Completed elsewhere" : done ? "Completed" : past ? "Missed" : "Planned",
      summary: reference ? completionNote : [session.summary, completionNote].filter(Boolean).join(" · ") || null,
      context: `${session.planName} · ${session.goalName}`,
      notes: session.notes,
      target,
      planTarget: null,
      sortOrder: session.sortOrder,
    };
    (session.scheduledDate ? entries : anytime).push(entry);
  }

  const sort = (a: CalendarEntry, b: CalendarEntry) =>
    (a.date ?? a.weekStart).localeCompare(b.date ?? b.weekStart) || a.sortOrder - b.sortOrder ||
    (a.activity?.startedAt ?? "").localeCompare(b.activity?.startedAt ?? "") || a.key.localeCompare(b.key);
  return { entries: entries.sort(sort), anytime: anytime.sort(sort) };
}
