/**
 * Pass-level date stepping for bulk detailed session entry.
 * Cadence is UI state only — unrelated to "repeat every N weeks" recurrence.
 */

export const cadencePresets = [
  "daily",
  "every_2",
  "weekdays",
  "mwf",
  "tth",
  "custom",
] as const;

export type CadencePreset = (typeof cadencePresets)[number];

/** ISO weekday: Monday = 1 … Sunday = 7. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type SessionCadence = {
  preset: CadencePreset;
  /** Used when preset is `custom`. */
  customDays: IsoWeekday[];
};

export const cadencePresetLabels: Record<CadencePreset, string> = {
  daily: "Every day",
  every_2: "Every other day",
  weekdays: "Weekdays (Mon–Fri)",
  mwf: "Mon / Wed / Fri",
  tth: "Tue / Thu",
  custom: "Custom weekdays",
};

export const ISO_WEEKDAY_LABELS: { day: IsoWeekday; label: string }[] = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 7, label: "Sun" },
];

export function defaultSessionCadence(): SessionCadence {
  return { preset: "daily", customDays: [1, 3, 5] };
}

function addDays(isoDate: string, days: number) {
  const d = new Date(`${isoDate}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Convert JS getDay() (Sun=0) to ISO weekday (Mon=1 … Sun=7). */
export function isoWeekday(isoDate: string): IsoWeekday {
  const js = new Date(`${isoDate}T12:00:00`).getDay();
  return (js === 0 ? 7 : js) as IsoWeekday;
}

function weekdaySet(cadence: SessionCadence): Set<IsoWeekday> | null {
  switch (cadence.preset) {
    case "weekdays":
      return new Set([1, 2, 3, 4, 5]);
    case "mwf":
      return new Set([1, 3, 5]);
    case "tth":
      return new Set([2, 4]);
    case "custom": {
      const days = cadence.customDays.length
        ? cadence.customDays
        : ([1, 2, 3, 4, 5] as IsoWeekday[]);
      return new Set(days);
    }
    default:
      return null;
  }
}

export function matchesCadence(isoDate: string, cadence: SessionCadence) {
  if (cadence.preset === "daily" || cadence.preset === "every_2") return true;
  const set = weekdaySet(cadence);
  return set ? set.has(isoWeekday(isoDate)) : true;
}

/**
 * First date strictly after `fromIso` that belongs on this cadence.
 * `every_2` steps by two calendar days from `fromIso`.
 */
export function nextCadenceDate(fromIso: string, cadence: SessionCadence) {
  if (cadence.preset === "daily") return addDays(fromIso, 1);
  if (cadence.preset === "every_2") return addDays(fromIso, 2);

  let cursor = addDays(fromIso, 1);
  for (let i = 0; i < 14; i++) {
    if (matchesCadence(cursor, cadence)) return cursor;
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

/** True when `date` is after the goal end (exclusive of the end date itself). */
export function isAfterGoalEnd(date: string, goalEndDate: string | null) {
  if (!goalEndDate) return false;
  return date > goalEndDate;
}

export function cadenceSummary(cadence: SessionCadence) {
  if (cadence.preset !== "custom") return cadencePresetLabels[cadence.preset];
  if (!cadence.customDays.length) return "Custom weekdays";
  const labels = ISO_WEEKDAY_LABELS.filter((row) =>
    cadence.customDays.includes(row.day),
  ).map((row) => row.label);
  return labels.join(" / ");
}
