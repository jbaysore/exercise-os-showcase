import { addDays, startOfWeekMonday, todayLocal } from "@/lib/daily-window";
import { blockWeeks, sessionWeekStart } from "@/lib/plan-block";
import type { PaceZones } from "@/lib/pace-zones";
import { adherenceForSessions, isRestSession } from "@/lib/adherence";
import {
  isHardRole,
  parsePrescription,
  sessionTotals,
} from "@/lib/prescription";

export { startOfWeekMonday };

export const planPhases = [
  "Base",
  "Build",
  "Peak",
  "Deload",
] as const;

export type PlanSessionForWeek = {
  id: number;
  scheduledDate: string | null;
  weekStart?: string | null;
  detailJson: string;
  activityType?: string | null;
  phase?: string | null;
  progressCheckId?: number | null;
  linkedWorkoutId?: number | null;
  checkResultId?: number | null;
};

export type PlanWeek = {
  weekStart: string;
  weekEnd: string;
  sessions: PlanSessionForWeek[];
  sessionCount: number;
  completedCount: number;
  unplacedCount: number;
  /** 1-based index when this week is part of an outlined block. */
  weekNumber: number | null;
  isAnchorWeek: boolean;
  /** Sum of planned distance in miles; null when nothing planned a distance. */
  plannedMiles: number | null;
  /** High end when some sessions are ranges ("8–10 mi"). */
  plannedMilesMax: number | null;
  /** Part of the miles came from minutes × zone pace. */
  plannedMilesEstimated: boolean;
  plannedMilesIncomplete?: boolean;
  plannedMinutesIncomplete?: boolean;
  /** Sum of planned duration minutes; null when nothing planned a duration. */
  plannedMinutes: number | null;
  /** Workouts, long runs and races. */
  hardCount: number;
  /** Longest session with the long-run role. */
  longRunMiles: number | null;
  /** True when this week is entirely before the current Monday. */
  isPast: boolean;
  /** True when this week contains today. */
  isCurrent: boolean;
};

export type PlanSummary = {
  firstDate: string | null;
  lastDate: string | null;
  weekCount: number;
  sessionCount: number;
  completedCount: number;
  /** completed / past-or-due sessions; null when nothing was due yet. */
  adherenceRate: number | null;
};

function isSessionDone(session: PlanSessionForWeek) {
  if (session.progressCheckId) return Boolean(session.checkResultId);
  return Boolean(session.linkedWorkoutId);
}

function weekMetrics<T extends PlanSessionForWeek>(
  weekStart: string,
  weekSessions: T[],
  today: string,
  extra?: Pick<PlanWeek, "weekNumber" | "isAnchorWeek">,
  zones?: PaceZones | null,
): Omit<PlanWeek, "sessions"> & { sessions: T[] } {
  const currentWeekStart = startOfWeekMonday(today);
  let miles: number | null = null;
  let milesMax: number | null = null;
  let minutes: number | null = null;
  let estimated = false;
  let milesIncomplete = false;
  let minutesIncomplete = false;
  let hardCount = 0;
  let longRunMiles: number | null = null;
  for (const session of weekSessions) {
    const targets = parsePrescription(session.detailJson);
    const totals = sessionTotals(targets, zones);
    milesIncomplete ||= totals.milesIncomplete;
    minutesIncomplete ||= totals.minutesIncomplete;
    if (totals.miles != null) {
      miles = (miles ?? 0) + totals.miles;
      milesMax = (milesMax ?? 0) + (totals.milesMax ?? totals.miles);
      estimated ||= totals.milesEstimated;
    }
    if (totals.minutes != null) minutes = (minutes ?? 0) + totals.minutes;
    if (isHardRole(targets.sessionRole)) hardCount += 1;
    if (targets.sessionRole === "long" && totals.miles != null) {
      longRunMiles = Math.max(longRunMiles ?? 0, totals.miles);
    }
  }
  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    sessions: weekSessions,
    sessionCount: weekSessions.filter((s) => !isRestSession(s)).length,
    completedCount: weekSessions.filter(isSessionDone).length,
    unplacedCount: weekSessions.filter((s) => !s.scheduledDate).length,
    weekNumber: extra?.weekNumber ?? null,
    isAnchorWeek: extra?.isAnchorWeek ?? false,
    plannedMiles: miles,
    plannedMilesMax: milesMax != null && miles != null && milesMax > miles ? milesMax : null,
    plannedMilesEstimated: estimated,
    plannedMilesIncomplete: milesIncomplete,
    plannedMinutesIncomplete: minutesIncomplete,
    plannedMinutes: minutes != null ? Math.round(minutes) : null,
    hardCount,
    longRunMiles,
    isPast: weekStart < currentWeekStart,
    isCurrent: weekStart === currentWeekStart,
  };
}

/** Group sessions into Monday-start weeks, oldest first. */
export function groupSessionsByWeek<T extends PlanSessionForWeek>(
  sessions: T[],
  today = todayLocal(),
  zones?: PaceZones | null,
): Array<Omit<PlanWeek, "sessions"> & { sessions: T[] }> {
  const byWeek = new Map<string, T[]>();

  for (const session of sessions) {
    const weekStart = sessionWeekStart(session);
    if (!weekStart) continue;
    const list = byWeek.get(weekStart) ?? [];
    list.push(session);
    byWeek.set(weekStart, list);
  }

  const weeks = [...byWeek.keys()].sort();
  return weeks.map((weekStart) =>
    weekMetrics(weekStart, byWeek.get(weekStart) ?? [], today, undefined, zones),
  );
}

/**
 * Fill empty outline weeks from the race/anchor date so an 18-week block
 * shows even before every week has sessions. Extra sessions outside the
 * outline still appear, sorted by week start.
 */
export function weeksForPlan<T extends PlanSessionForWeek>(
  sessions: T[],
  options: {
    blockWeekCount?: number | null;
    anchorDate?: string | null;
    today?: string;
    zones?: PaceZones | null;
  } = {},
): Array<Omit<PlanWeek, "sessions"> & { sessions: T[] }> {
  const today = options.today ?? todayLocal();
  const grouped = groupSessionsByWeek(sessions, today, options.zones);
  if (!options.blockWeekCount || !options.anchorDate) return grouped;

  const block = blockWeeks(options.anchorDate, options.blockWeekCount);
  const byStart = new Map(grouped.map((week) => [week.weekStart, week]));
  const outlined = block.map((week) => {
    const existing = byStart.get(week.weekStart);
    if (existing) {
      return {
        ...existing,
        weekNumber: week.weekNumber,
        isAnchorWeek: week.isAnchorWeek,
      };
    }
    return weekMetrics(
      week.weekStart,
      [] as T[],
      today,
      { weekNumber: week.weekNumber, isAnchorWeek: week.isAnchorWeek },
      options.zones,
    );
  });
  const outlinedStarts = new Set(block.map((week) => week.weekStart));
  const extras = grouped.filter((week) => !outlinedStarts.has(week.weekStart));
  return [...outlined, ...extras].sort((a, b) =>
    a.weekStart.localeCompare(b.weekStart),
  );
}

/** Roll a plan's sessions into the summary strip numbers. */
export function summarizePlan(
  sessions: PlanSessionForWeek[],
  today = todayLocal(),
  options: { blockWeekCount?: number | null; anchorDate?: string | null } = {},
): PlanSummary {
  const weeks = weeksForPlan(sessions, { ...options, today });
  if (!sessions.length && !weeks.length) {
    return {
      firstDate: null,
      lastDate: null,
      weekCount: 0,
      sessionCount: 0,
      completedCount: 0,
      adherenceRate: null,
    };
  }
  const dates = sessions
    .map((s) => s.scheduledDate)
    .filter((d): d is string => Boolean(d))
    .sort();
  const completedCount = sessions.filter(isSessionDone).length;
  // Rest days are never due; unplaced sessions are due once their week ends.
  const counts = adherenceForSessions(sessions, today);
  return {
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
    weekCount: weeks.length,
    sessionCount: sessions.filter((s) => !isRestSession(s)).length,
    completedCount,
    adherenceRate: counts.completionRate,
  };
}

export function formatWeekRange(weekStart: string, weekEnd: string) {
  return `${weekStart} → ${weekEnd}`;
}

export function formatAdherence(rate: number | null) {
  if (rate == null) return null;
  return `${Math.round(rate * 100)}%`;
}

export function formatWeekHeading(week: Pick<
  PlanWeek,
  "weekStart" | "weekEnd" | "weekNumber" | "isAnchorWeek"
>) {
  const range = formatWeekRange(week.weekStart, week.weekEnd);
  if (week.weekNumber == null) return range;
  const end = week.isAnchorWeek ? " · final week" : "";
  return `Week ${week.weekNumber}${end} · ${range}`;
}

function roundMiles(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** "Planned ≈42–46 mi · 6h 10m · 2 hard · long 18 mi" — only what was planned. */
export function formatWeekVolume(
  week: Pick<
    PlanWeek,
    | "plannedMiles"
    | "plannedMilesMax"
    | "plannedMilesEstimated"
    | "plannedMilesIncomplete"
    | "plannedMinutesIncomplete"
    | "plannedMinutes"
    | "hardCount"
    | "longRunMiles"
  >,
): string | null {
  const parts: string[] = [];
  if (week.plannedMiles != null) {
    const approx = week.plannedMilesEstimated ? "≈" : "";
    const range =
      week.plannedMilesMax != null
        ? `${roundMiles(week.plannedMiles)}–${roundMiles(week.plannedMilesMax)}`
        : roundMiles(week.plannedMiles);
    parts.push(`${approx}${range} mi${week.plannedMilesIncomplete ? " (partial)" : ""}`);
  }
  if (week.plannedMinutes != null) {
    const h = Math.floor(week.plannedMinutes / 60);
    const m = week.plannedMinutes % 60;
    parts.push(`${h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m} min`}${week.plannedMinutesIncomplete ? " (partial)" : ""}`);
  }
  if (week.hardCount) parts.push(`${week.hardCount} hard`);
  if (week.longRunMiles != null) parts.push(`long ${roundMiles(week.longRunMiles)} mi`);
  return parts.length ? parts.join(" · ") : null;
}

/** The phase most sessions in a week carry, or null. */
export function dominantPhase(sessions: Array<{ phase?: string | null }>) {
  const counts = new Map<string, number>();
  for (const session of sessions) {
    if (session.phase) counts.set(session.phase, (counts.get(session.phase) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
