/**
 * Training-block outline — weeks counted backward from an anchor date
 * (typically a race / goal end), with sessions that may belong to a week
 * before they have a weekday.
 *
 * Pure: no DB. Caps and date rules live here so the UI and accessors share
 * one definition.
 */

import { addDays, startOfWeekMonday } from "@/lib/daily-window";

/** Same spirit as recurring-session caps — a mistyped count cannot flood a plan. */
export const MAX_BLOCK_WEEKS = 52;

export type BlockWeek = {
  /** 1 = first week of the block; `weekCount` = week containing the anchor. */
  weekNumber: number;
  weekStart: string;
  weekEnd: string;
  isAnchorWeek: boolean;
};

export type MixWeekTarget =
  | { kind: "all" }
  | { kind: "range"; from: number; to: number }
  | { kind: "week"; weekNumber: number };

export type WeekSlot = {
  title: string;
  activityType: string;
  detail?: Record<string, unknown>;
  notes?: string | null;
  phase?: string | null;
  /** 0 = Monday … 6 = Sunday. Null keeps the slot unplaced. */
  dayOffset?: number | null;
};

/** Monday–Sunday offset, or null when the mix slot has no weekday. */
export function mixSlotDayOffset(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 6) return null;
  return n;
}

/** Place a mix slot on a weekday of `weekStart`, or leave it unplaced. */
export function mixSlotDate(
  weekStart: string,
  dayOffset: number | null | undefined,
) {
  const offset = mixSlotDayOffset(dayOffset);
  if (offset == null) return null;
  return addDays(startOfWeekMonday(weekStart), offset);
}

function isIsoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Expected form errors must survive production server-action error sanitizing. */
export class PlanOutlineError extends Error {}

export function validateBlockOutline(input: {
  anchorDate: string;
  weekCount: number;
}): string | null {
  const date = new Date(`${input.anchorDate}T12:00:00Z`);
  if (
    !isIsoDate(input.anchorDate) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== input.anchorDate
  ) {
    return "Choose a valid block end date.";
  }
  if (
    !Number.isInteger(input.weekCount) ||
    input.weekCount < 1 ||
    input.weekCount > MAX_BLOCK_WEEKS
  ) {
    return `Enter a whole number of weeks from 1 to ${MAX_BLOCK_WEEKS}.`;
  }
  return null;
}

export function normalizeWeekCount(weekCount: number) {
  if (!Number.isFinite(weekCount) || weekCount < 1) {
    throw new Error("A block needs at least one week");
  }
  const n = Math.floor(weekCount);
  if (n > MAX_BLOCK_WEEKS) {
    throw new Error(`A block cannot exceed ${MAX_BLOCK_WEEKS} weeks`);
  }
  return n;
}

/**
 * Monday-start weeks ending in the week that contains `anchorDate`.
 * Week `weekCount` is the anchor/race week; week 1 is the earliest.
 */
export function blockWeeks(anchorDate: string, weekCount: number): BlockWeek[] {
  if (!isIsoDate(anchorDate)) {
    throw new Error("Anchor date must be YYYY-MM-DD");
  }
  const count = normalizeWeekCount(weekCount);
  const lastStart = startOfWeekMonday(anchorDate);
  const firstStart = addDays(lastStart, -7 * (count - 1));
  return Array.from({ length: count }, (_, index) => {
    const weekStart = addDays(firstStart, 7 * index);
    const weekNumber = index + 1;
    return {
      weekNumber,
      weekStart,
      weekEnd: addDays(weekStart, 6),
      isAnchorWeek: weekNumber === count,
    };
  });
}

export function dateInWeek(date: string, weekStart: string) {
  const start = startOfWeekMonday(weekStart);
  const end = addDays(start, 6);
  return date >= start && date <= end;
}

export function assertDateInWeek(date: string, weekStart: string) {
  if (!isIsoDate(date)) {
    throw new Error("Pin date must be YYYY-MM-DD");
  }
  if (!dateInWeek(date, weekStart)) {
    throw new Error("That day is not in this week");
  }
}

export function weekStartsForMix(
  weeks: BlockWeek[],
  target: MixWeekTarget,
): string[] {
  if (target.kind === "all") return weeks.map((w) => w.weekStart);
  if (target.kind === "week") {
    const hit = weeks.find((w) => w.weekNumber === target.weekNumber);
    if (!hit) throw new Error("That week is not in this block");
    return [hit.weekStart];
  }
  const from = Math.min(target.from, target.to);
  const to = Math.max(target.from, target.to);
  const selected = weeks.filter(
    (w) => w.weekNumber >= from && w.weekNumber <= to,
  );
  if (!selected.length) throw new Error("That week range is empty");
  return selected.map((w) => w.weekStart);
}

export function isUnplacedDate(scheduledDate: string | null | undefined) {
  return !scheduledDate;
}

export type BlockSession = {
  weekStart?: string | null;
  scheduledDate?: string | null;
};

export function sessionWeekStart(session: BlockSession) {
  if (session.weekStart) return startOfWeekMonday(session.weekStart);
  if (session.scheduledDate) return startOfWeekMonday(session.scheduledDate);
  return null;
}

/** Merge real sessions into the N outline weeks so empty weeks still render. */
export function expandBlockWeeks<T extends BlockSession>(
  weeks: BlockWeek[],
  sessions: T[],
): Array<BlockWeek & { sessions: T[] }> {
  const byWeek = new Map<string, T[]>();
  for (const week of weeks) byWeek.set(week.weekStart, []);
  for (const session of sessions) {
    const start = sessionWeekStart(session);
    if (!start) continue;
    const list = byWeek.get(start);
    if (list) list.push(session);
    else byWeek.set(start, [session]);
  }
  return weeks.map((week) => ({
    ...week,
    sessions: byWeek.get(week.weekStart) ?? [],
  }));
}

export function formatBlockWeekLabel(week: BlockWeek) {
  const end = week.isAnchorWeek ? " · final week" : "";
  return `Week ${week.weekNumber}${end} · ${week.weekStart} → ${week.weekEnd}`;
}

/** Previous week in calendar order (smaller number). Null on week 1. */
export function earlierWeek(weekNumber: number) {
  return weekNumber > 1 ? weekNumber - 1 : null;
}

/** Next week in calendar order (larger number). Null on the last week. */
export function laterWeek(weekNumber: number, weekCount: number) {
  return weekNumber < weekCount ? weekNumber + 1 : null;
}
