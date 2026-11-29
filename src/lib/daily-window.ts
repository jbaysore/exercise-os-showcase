/**
 * Shared helpers for calendar-window statistics over daily health data.
 *
 * Averages are taken over the last N *calendar* days, not the last N stored
 * rows. Days without data shrink the sample instead of silently pulling in
 * older days, so a "7-day average" always describes the last 7 days.
 */

/** Local calendar date, so "today" matches the user's clock rather than UTC. */
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(isoDate: string, days: number) {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Monday-start ISO date for the week containing `isoDate`. */
export function startOfWeekMonday(isoDate: string) {
  const d = new Date(`${isoDate}T12:00:00`);
  const day = d.getDay(); // 0 Sun
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** First date of an N-day window ending today (inclusive on both ends). */
export function windowStartDate(windowDays: number, today = todayLocal()) {
  return addDays(today, -(Math.max(1, windowDays) - 1));
}

/**
 * A day counts only when it carries a real, positive value. Garmin writes a
 * daily row for every synced date whether or not the watch was worn, so a
 * stored 0 (or a missing field) means "no data", not a genuine zero.
 */
export function hasDailyValue(
  value: number | null | undefined,
): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

export type WindowedAverage = {
  /** Mean across the days that had data, in the source unit. */
  average: number;
  /** How many days in the window actually contributed. */
  daysWithData: number;
  /** Width of the calendar window that was examined. */
  windowDays: number;
};

/**
 * Average `rows` over the last `windowDays` calendar days, ignoring days with
 * no data. Returns null when nothing in the window has data.
 *
 * Rows should already be resolved to one entry per day; if several share a
 * date the last one wins.
 */
export function averageOverWindow<T>(
  rows: T[],
  windowDays: number,
  getDate: (row: T) => string,
  getValue: (row: T) => number | null | undefined,
): WindowedAverage | null {
  const today = todayLocal();
  const start = windowStartDate(windowDays, today);

  const byDate = new Map<string, number>();
  for (const row of rows) {
    const date = getDate(row);
    // ISO dates compare correctly as strings. Future-dated entries are skipped.
    if (date < start || date > today) continue;
    const value = getValue(row);
    if (!hasDailyValue(value)) continue;
    byDate.set(date, value);
  }

  if (!byDate.size) return null;
  const total = [...byDate.values()].reduce((a, b) => a + b, 0);
  return {
    average: total / byDate.size,
    daysWithData: byDate.size,
    windowDays,
  };
}
