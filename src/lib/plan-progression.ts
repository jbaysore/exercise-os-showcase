/**
 * Block progression — weekly planned vs actual miles and long-run length,
 * with the three shape checks marathon plans are usually built around.
 *
 * Pure: no DB. Flags are information only. They never edit a plan; the user
 * has the deciding vote on every week.
 */

export type ProgressionWeek = {
  weekNumber: number | null;
  weekStart: string;
  phase: string | null;
  plannedMiles: number | null;
  actualMiles: number | null;
  longRunMiles: number | null;
  hardCount: number;
  isAnchorWeek: boolean;
  isPast: boolean;
  isCurrent: boolean;
};

export type ProgressionFlag = {
  weekStart: string;
  weekNumber: number | null;
  kind: "jump" | "no_cutback" | "long_share";
  text: string;
};

/** Week-over-week planned increase that gets called out. */
export const JUMP_LIMIT = 0.1;
/** Weeks of build without a lighter week before it is worth a look. */
export const CUTBACK_AFTER = 4;
/** A cutback is at least this much below the recent peak. */
const CUTBACK_DROP = 0.1;
/**
 * Long run share of the week that gets called out. Published plans run 30–40%
 * at moderate volume (16 of 40 mi), so only real outliers are flagged.
 */
export const LONG_SHARE_LIMIT = 0.4;
/** Below this the long-run share is meaningless (base weeks of 12 mi). */
const LONG_SHARE_MIN_WEEK = 20;

function label(week: ProgressionWeek) {
  return week.weekNumber != null ? `Week ${week.weekNumber}` : `Week of ${week.weekStart}`;
}

function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}

export function progressionFlags(weeks: ProgressionWeek[]): ProgressionFlag[] {
  const flags: ProgressionFlag[] = [];
  let buildRun = 0;
  for (let i = 0; i < weeks.length; i += 1) {
    const week = weeks[i];
    const miles = week.plannedMiles;
    const recent = weeks
      .slice(Math.max(0, i - 3), i)
      .map((w) => w.plannedMiles)
      .filter((m): m is number => m != null);
    // Compare with the recent peak, so stepping back up after a cutback
    // is not mistaken for a jump.
    const peak = recent.length ? Math.max(...recent) : null;
    if (miles != null && peak != null && peak > 0 && miles > peak * (1 + JUMP_LIMIT)) {
      flags.push({
        weekStart: week.weekStart,
        weekNumber: week.weekNumber,
        kind: "jump",
        text: `${label(week)} plans ${pct(miles / peak - 1)} more miles than the recent peak (${Math.round(peak)} → ${Math.round(miles)}).`,
      });
    }

    if (miles == null) {
      buildRun = 0;
    } else {
      const isCutback = peak != null && miles <= peak * (1 - CUTBACK_DROP);
      buildRun = isCutback ? 0 : buildRun + 1;
      if (buildRun === CUTBACK_AFTER + 1 && !week.isAnchorWeek) {
        flags.push({
          weekStart: week.weekStart,
          weekNumber: week.weekNumber,
          kind: "no_cutback",
          text: `${label(week)} is the ${CUTBACK_AFTER + 1}th straight week without a lighter week.`,
        });
      }
    }

    if (
      !week.isAnchorWeek &&
      miles != null &&
      miles >= LONG_SHARE_MIN_WEEK &&
      week.longRunMiles != null &&
      week.longRunMiles > miles * LONG_SHARE_LIMIT
    ) {
      flags.push({
        weekStart: week.weekStart,
        weekNumber: week.weekNumber,
        kind: "long_share",
        text: `${label(week)}'s long run is ${pct(week.longRunMiles / miles)} of the week (${Math.round(week.longRunMiles)} of ${Math.round(miles)} mi).`,
      });
    }
  }
  return flags;
}

/** A clean axis maximum and ticks for miles. */
export function mileTicks(max: number): number[] {
  if (max <= 0) return [0];
  const step = max <= 25 ? 5 : max <= 60 ? 10 : 20;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}
