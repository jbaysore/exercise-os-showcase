/**
 * The block grid — every week of a plan as one row of shorthand cells
 * (Mon … Sun, plus "anytime this week" for unplaced sessions).
 *
 * Pure: no DB. The diff decides what one Save does to the sessions already in
 * a cell, so an untouched cell is a no-op and an edited one keeps the session
 * (and its logged workout) rather than deleting and recreating it.
 */

import type { PaceZones } from "@/lib/pace-zones";
import {
  isHardRole,
  parsePrescription,
  sessionTotals,
} from "@/lib/prescription";
import {
  parseShorthandSession,
  splitCell,
  toShorthand,
  type ShorthandSession,
} from "@/lib/workout-shorthand";
import { addDays } from "@/lib/daily-window";

export const GRID_DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Column index 7 is the week's unplaced pool. */
export const ANYTIME_COLUMN = 7;

export type GridSession = {
  id: number;
  scheduledDate: string | null;
  weekStart: string;
  title: string;
  activityType: string;
  detailJson: string;
  notes: string | null;
  phase?: string | null;
  progressCheckId?: number | null;
  linkedWorkoutId?: number | null;
  sortOrder?: number;
};

export function cellKey(weekStart: string, date: string | null) {
  return `${weekStart}|${date ?? "anytime"}`;
}

/** Date for a column, or null for the anytime column. */
export function columnDate(weekStart: string, column: number) {
  return column === ANYTIME_COLUMN ? null : addDays(weekStart, column);
}

export function sessionCellText(session: GridSession) {
  return toShorthand({
    title: session.title,
    activityType: session.activityType,
    detail: parsePrescription(session.detailJson),
    notes: session.notes,
  });
}

/** Retests produce measurements and are scheduled elsewhere — not grid cells. */
export function isGridSession(session: GridSession) {
  return !session.progressCheckId;
}

export function groupGridCells<T extends GridSession>(sessions: T[]) {
  const cells = new Map<string, T[]>();
  for (const session of sessions) {
    if (!isGridSession(session)) continue;
    const key = cellKey(session.weekStart, session.scheduledDate);
    const list = cells.get(key) ?? [];
    list.push(session);
    cells.set(key, list);
  }
  for (const list of cells.values()) {
    list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);
  }
  return cells;
}

export function cellTextFor(sessions: GridSession[]) {
  return sessions.map(sessionCellText).join("; ");
}

export type CellDiff = {
  keep: Array<{ id: number; sortOrder: number }>;
  update: Array<{ id: number; sortOrder: number; item: ShorthandSession }>;
  create: Array<{ sortOrder: number; item: ShorthandSession }>;
  remove: Array<{ id: number; title: string; linked: boolean }>;
};

/**
 * What saving `text` into a cell does to the sessions already there.
 * Items whose text is unchanged are kept as-is. Changed items take over an
 * existing session — linked ones first, so a logged workout stays attached —
 * and only leftovers are created or removed.
 */
export function diffCell(
  existing: GridSession[],
  text: string,
  fallbackType = "run",
): CellDiff {
  const items = splitCell(text);
  const diff: CellDiff = { keep: [], update: [], create: [], remove: [] };
  const consumed = new Set<number>();
  const unmatched: Array<{ index: number; text: string }> = [];

  items.forEach((item, index) => {
    const hit = existing.find(
      (session) => !consumed.has(session.id) && sessionCellText(session) === item,
    );
    if (hit) {
      consumed.add(hit.id);
      diff.keep.push({ id: hit.id, sortOrder: index });
    } else {
      unmatched.push({ index, text: item });
    }
  });

  const spare = existing
    .filter((session) => !consumed.has(session.id))
    .sort((a, b) => Number(Boolean(b.linkedWorkoutId)) - Number(Boolean(a.linkedWorkoutId)));

  for (const { index, text: itemText } of unmatched) {
    const item = parseShorthandSession(itemText, fallbackType);
    if (!item) continue;
    const reuse = spare.shift();
    if (reuse) diff.update.push({ id: reuse.id, sortOrder: index, item });
    else diff.create.push({ sortOrder: index, item });
  }
  for (const session of spare) {
    diff.remove.push({
      id: session.id,
      title: session.title,
      linked: Boolean(session.linkedWorkoutId),
    });
  }
  return diff;
}

export type GridRowTotals = {
  plannedMiles: number | null;
  plannedMilesMax: number | null;
  plannedMilesEstimated: boolean;
  plannedMilesIncomplete?: boolean;
  plannedMinutesIncomplete?: boolean;
  plannedMinutes: number | null;
  hardCount: number;
  longRunMiles: number | null;
  unparsed: number;
};

/** Live totals for a row of cell texts, same shape the week header uses. */
export function gridRowTotals(
  texts: string[],
  zones?: PaceZones | null,
  fallbackType = "run",
): GridRowTotals {
  const totals: GridRowTotals = {
    plannedMiles: null,
    plannedMilesMax: null,
    plannedMilesEstimated: false,
    plannedMinutes: null,
    hardCount: 0,
    longRunMiles: null,
    unparsed: 0,
  };
  let max = 0;
  for (const text of texts) {
    for (const part of splitCell(text)) {
      const session = parseShorthandSession(part, fallbackType);
      if (!session) continue;
      if (!session.parsed) totals.unparsed += 1;
      const t = sessionTotals(session.detail, zones);
      totals.plannedMilesIncomplete ||= t.milesIncomplete;
      totals.plannedMinutesIncomplete ||= t.minutesIncomplete;
      if (t.miles != null) {
        totals.plannedMiles = (totals.plannedMiles ?? 0) + t.miles;
        max += t.milesMax ?? t.miles;
        totals.plannedMilesEstimated ||= t.milesEstimated;
      }
      if (t.minutes != null) {
        totals.plannedMinutes = (totals.plannedMinutes ?? 0) + t.minutes;
      }
      if (isHardRole(session.detail.sessionRole)) totals.hardCount += 1;
      if (session.detail.sessionRole === "long" && t.miles != null) {
        totals.longRunMiles = Math.max(totals.longRunMiles ?? 0, t.miles);
      }
    }
  }
  if (totals.plannedMiles != null && max > totals.plannedMiles + 1e-9) {
    totals.plannedMilesMax = max;
  }
  if (totals.plannedMinutes != null) {
    totals.plannedMinutes = Math.round(totals.plannedMinutes);
  }
  return totals;
}

const DAY_HEADER = /^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?$/i;
const WEEK_LABEL = /^(?:wk|week)?\s*\d{1,2}$/i;

/**
 * Turn pasted spreadsheet / web-table text into rows of cells. Header rows
 * of day names are dropped, and so is a leading "Week N" / number column.
 */
export function parsePastedGrid(text: string): string[][] {
  const rows = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.split("\t").map((cell) => cell.trim()))
    .filter((cells) => cells.some(Boolean));
  const body = rows.filter(
    (cells) =>
      !cells.filter(Boolean).every((cell) => DAY_HEADER.test(cell) || /^(?:week|wk|#)$/i.test(cell)),
  );
  const leadingWeekColumn =
    body.length > 0 &&
    body.every((cells) => cells.length > 1 && WEEK_LABEL.test(cells[0]));
  return body.map((cells) => (leadingWeekColumn ? cells.slice(1) : cells));
}
