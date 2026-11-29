/**
 * Progress-check maths — pure, no database and no network.
 *
 * A progress check is a repeatable measurement attached to a goal ("max
 * push-ups in one set"), retested as a plan runs. Two rules shape everything
 * here:
 *
 * 1. **The baseline is the first result you recorded, never zero.** A day-1
 *    max test of 15 toward a goal of 30 is the start line, so being at 22 is
 *    47% of the work done — not 73%. Percentages are measured baseline →
 *    target for exactly that reason.
 * 2. **Direction is a property of the check, not the number.** Push-ups get
 *    better going up, a mile time gets better going down. Everything that
 *    calls something an improvement asks the check which way is forward.
 *
 * A check with no results has no baseline and no progress — it reports nulls
 * rather than pretending you are at zero.
 */

import type { GoalKind, ProgressDirection } from "@/lib/db/schema";

export type ProgressPoint = {
  id?: number;
  measuredOn: string; // YYYY-MM-DD
  value: number;
};

export type ProgressCheckShape = {
  direction: ProgressDirection;
  targetValue?: number | null;
};

export type ProgressSummary = {
  count: number;
  baseline: ProgressPoint | null;
  latest: ProgressPoint | null;
  /** The result before `latest`, so a page can show the most recent move. */
  previous: ProgressPoint | null;
  /** latest − baseline in raw units; sign is not yet direction-aware. */
  changeFromBaseline: number | null;
  /** latest − previous in raw units. */
  changeFromPrevious: number | null;
  /** Direction-aware: did the latest result move toward the goal? */
  improved: boolean | null;
  /**
   * Share of the baseline → target journey completed, 0–100. Can exceed 100
   * (overshoot) or go negative (moved backwards); callers clamp for display.
   * Null when the check has no target, or no result to measure.
   */
  percentComplete: number | null;
  /** Units still to cover, direction-aware and never negative once reached. */
  remaining: number | null;
  reachedTarget: boolean;
};

/** How far through a date window today is, 0–100. Null unless both ends are known. */
export function schedulePercent(
  window: { startDate?: string | null; endDate?: string | null },
  today: string,
): number | null {
  const { startDate, endDate } = window;
  if (!startDate || !endDate) return null;
  const total = daysBetween(startDate, endDate);
  if (total <= 0) return null;
  const elapsed = daysBetween(startDate, today);
  return round(clamp((elapsed / total) * 100, 0, 100));
}

export type PaceVerdict = "ahead" | "on track" | "behind";

/**
 * Progress against the calendar. The ±10 point band keeps a plan from being
 * called "behind" over a rounding difference — retests are sparse and a single
 * measurement moves the number a long way.
 */
export function paceVerdict(
  percentComplete: number | null,
  schedulePct: number | null,
): PaceVerdict | null {
  if (percentComplete == null || schedulePct == null) return null;
  if (percentComplete >= schedulePct + 10) return "ahead";
  if (percentComplete <= schedulePct - 10) return "behind";
  return "on track";
}

/** Oldest first. Same-day retests keep insertion order via id. */
export function orderResults<T extends ProgressPoint>(results: T[]): T[] {
  return [...results].sort(
    (a, b) =>
      a.measuredOn.localeCompare(b.measuredOn) || (a.id ?? 0) - (b.id ?? 0),
  );
}

export function summarizeProgressCheck(
  check: ProgressCheckShape,
  results: ProgressPoint[],
): ProgressSummary {
  const ordered = orderResults(results);
  const baseline = ordered[0] ?? null;
  const latest = ordered.at(-1) ?? null;
  const previous = ordered.length > 1 ? ordered[ordered.length - 2] : null;
  const target = check.targetValue ?? null;

  const empty: ProgressSummary = {
    count: 0,
    baseline: null,
    latest: null,
    previous: null,
    changeFromBaseline: null,
    changeFromPrevious: null,
    improved: null,
    percentComplete: null,
    remaining: null,
    reachedTarget: false,
  };
  if (!baseline || !latest) return empty;

  const changeFromBaseline = round(latest.value - baseline.value);
  const changeFromPrevious = previous
    ? round(latest.value - previous.value)
    : null;
  const reachedTarget =
    target != null &&
    (check.direction === "lower"
      ? latest.value <= target
      : latest.value >= target);

  return {
    count: ordered.length,
    baseline,
    latest,
    previous,
    changeFromBaseline,
    changeFromPrevious,
    // With a single result there is nothing to compare against yet, so the
    // baseline itself is neither an improvement nor a regression.
    improved:
      ordered.length > 1 ? isImprovement(changeFromBaseline, check.direction) : null,
    percentComplete: percentToTarget(baseline.value, latest.value, target, reachedTarget),
    remaining:
      target == null ? null : reachedTarget ? 0 : round(Math.abs(target - latest.value)),
    reachedTarget,
  };
}

/** Did a raw delta move toward the goal? Zero is not an improvement. */
export function isImprovement(delta: number, direction: ProgressDirection) {
  return direction === "lower" ? delta < 0 : delta > 0;
}

function percentToTarget(
  baseline: number,
  latest: number,
  target: number | null,
  reachedTarget: boolean,
) {
  if (target == null) return null;
  const span = target - baseline;
  // Starting on the target leaves no journey to measure — report completion
  // rather than dividing by zero.
  if (span === 0) return reachedTarget ? 100 : null;
  return round(((latest - baseline) / span) * 100);
}

/** "15", "8.5 min" — trailing zeros trimmed so whole numbers read as whole. */
export function formatValue(value: number, unit?: string | null) {
  const text = String(round(value));
  return unit ? `${text} ${unit}` : text;
}

/** Signed change with its unit: "+7 reps", "-1.5 min". */
export function formatDelta(delta: number, unit?: string | null) {
  const rounded = round(delta);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${formatValue(rounded, unit)}`;
}

export type SuggestedCheck = {
  name: string;
  unit: string | null;
  direction: ProgressDirection;
  /** Only ever a number the user already typed — never a guess. */
  targetValue: number | null;
};

/**
 * The check a goal of this kind obviously wants, derived from what the goal
 * already says. A strength goal that names a lift and a target weight has
 * described a measurement; offering to track it saves retyping.
 *
 * The rule is the same one the calendar importer follows: **nothing is
 * invented**. A target only appears when the goal carries that number, and a
 * kind with no obvious measurement returns null rather than a vague "progress"
 * check the user would have to rename.
 */
export function suggestProgressCheck(
  kind: GoalKind,
  fields: Record<string, unknown>,
): SuggestedCheck | null {
  const text = (key: string) => {
    const value = fields[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  const number = (key: string) => {
    const value = fields[key];
    const n = typeof value === "number" ? value : Number(String(value ?? ""));
    return Number.isFinite(n) && String(value ?? "").trim() !== "" ? n : null;
  };

  switch (kind) {
    case "strength": {
      const lift = text("lift");
      const reps = number("targetReps");
      if (!lift) return null;
      return {
        name: reps ? `${lift} — heaviest set of ${reps}` : `${lift} — heaviest set`,
        unit: text("unit") ?? "lb",
        direction: "higher",
        targetValue: number("targetWeight"),
      };
    }
    case "body_comp": {
      const bodyFat = number("targetBodyFatPct");
      if (bodyFat != null) {
        return {
          name: "Body fat",
          unit: "%",
          direction: "lower",
          targetValue: bodyFat,
        };
      }
      const weight = number("targetWeight");
      if (weight == null) return null;
      return {
        name: "Body weight",
        unit: text("targetWeightUnit") ?? "lb",
        direction: "lower",
        targetValue: weight,
      };
    }
    case "consistency": {
      const perWeek = number("sessionsPerWeek");
      if (perWeek == null) return null;
      return {
        name: "Sessions this week",
        unit: "sessions",
        direction: "higher",
        targetValue: perWeek,
      };
    }
    case "skill": {
      const skill = text("skillName");
      if (!skill) return null;
      // The milestone is prose ("5 strict reps"), so there is no number to
      // lift out of it — the user names the target themselves.
      return { name: `${skill} — max reps`, unit: "reps", direction: "higher", targetValue: null };
    }
    case "race": {
      const distance = number("distance");
      if (distance == null) return null;
      return {
        name: "Longest continuous distance",
        unit: text("distanceUnit") ?? "mi",
        direction: "higher",
        targetValue: distance,
      };
    }
    default:
      return null;
  }
}

/**
 * Coach-facing read of one check. Pure text assembly so the wording is
 * testable and the coach stays a suggestion engine — like every other coach
 * signal, this shapes what gets *said* and never edits a plan.
 */
export type ProgressNote = {
  /** Ranked so the coach can lead with the one that matters most. */
  severity: "info" | "watch" | "urgent";
  title: string;
  detail: string;
  goalId: number;
  checkId: number;
};

export type ProgressNoteInput = {
  goalId: number;
  goalName: string;
  checkId: number;
  checkName: string;
  unit?: string | null;
  targetValue?: number | null;
  summary: ProgressSummary;
  /** How far through the goal window today is, from `schedulePercent`. */
  schedulePct: number | null;
  /** Scheduled retests for this check that are due on or before today. */
  dueRetests?: Array<{ scheduledDate: string }>;
  /** Days until the goal ends, when it has an end date. */
  daysRemaining?: number | null;
};

export function progressNoteFor(input: ProgressNoteInput): ProgressNote | null {
  const { summary, checkName, goalName, unit } = input;
  const base = { goalId: input.goalId, checkId: input.checkId };
  const overdue = (input.dueRetests ?? []).length;

  // An overdue retest outranks any reading of the numbers: the numbers are
  // stale until it happens.
  if (overdue) {
    const oldest = [...(input.dueRetests ?? [])].sort((a, b) =>
      a.scheduledDate.localeCompare(b.scheduledDate),
    )[0];
    return {
      ...base,
      severity: "watch",
      title: `Retest due: ${checkName}`,
      detail: `Scheduled for ${oldest.scheduledDate} on “${goalName}”${
        overdue > 1 ? ` (${overdue} retests outstanding)` : ""
      }. Until you retest, progress on this goal is a guess.`,
    };
  }

  if (!summary.latest) {
    return {
      ...base,
      severity: "watch",
      title: `No baseline yet: ${checkName}`,
      detail: `“${goalName}” tracks ${checkName} but has no result recorded. Test it once and every later number means something.`,
    };
  }

  if (summary.reachedTarget) {
    return {
      ...base,
      severity: "info",
      title: `Target reached: ${checkName}`,
      detail: `${formatValue(summary.latest.value, unit)} on ${summary.latest.measuredOn} meets the target for “${goalName}”. Worth deciding whether to close the goal or raise the bar.`,
    };
  }

  // A single result is a baseline, not a trend. It cannot be behind pace —
  // it is where the pace is measured from — so this outranks the pace check.
  if (summary.count === 1) {
    return {
      ...base,
      severity: "info",
      title: `Baseline only: ${checkName}`,
      detail: `${formatValue(summary.latest.value, unit)} on ${summary.latest.measuredOn} is the only reading for “${goalName}”. Schedule a retest to see whether the plan is working.`,
    };
  }

  // Losing ground is its own signal and does not depend on the calendar —
  // checked before pace so the note never reads "-20% of the way".
  if (summary.improved === false) {
    const lost = (summary.changeFromBaseline ?? 0) !== 0;
    return {
      ...base,
      severity: lost ? "urgent" : "watch",
      title: `${lost ? "Lost ground" : "No movement"}: ${checkName}`,
      detail: lost
        ? `${formatValue(summary.latest.value, unit)} is ${formatDelta(
            summary.changeFromBaseline!,
            unit,
          )} against the ${formatValue(summary.baseline!.value, unit)} baseline on “${goalName}”. Worth asking whether the plan, recovery, or the test conditions changed.`
        : `${formatValue(summary.latest.value, unit)} is level with the baseline on “${goalName}”. One flat retest is noise; two is a signal to change something.`,
    };
  }

  const verdict = paceVerdict(summary.percentComplete, input.schedulePct);
  if (verdict === "behind" && summary.percentComplete != null) {
    const runway =
      input.daysRemaining != null && input.daysRemaining >= 0
        ? ` ${input.daysRemaining} day(s) left`
        : "";
    return {
      ...base,
      severity: "urgent",
      title: `Behind pace: ${checkName}`,
      detail: `${Math.round(summary.percentComplete)}% of the way from baseline with ${Math.round(
        input.schedulePct ?? 0,
      )}% of the goal window gone${runway}${
        summary.remaining != null
          ? `, ${formatValue(summary.remaining, unit)} still to find`
          : ""
      }. Consider more frequent work on “${goalName}” or moving the target — Exercise OS will not change either for you.`,
    };
  }

  return {
    ...base,
    severity: "info",
    title: `On track: ${checkName}`,
    detail: `${formatValue(summary.latest.value, unit)}${
      summary.changeFromBaseline != null
        ? ` (${formatDelta(summary.changeFromBaseline, unit)} from baseline)`
        : ""
    } on “${goalName}”${
      verdict ? `, ${verdict} against the goal window` : ""
    }.`,
  };
}

const SEVERITY_RANK: Record<ProgressNote["severity"], number> = {
  urgent: 0,
  watch: 1,
  info: 2,
};

/** Most-actionable first, so the coach can take the top few. */
export function rankProgressNotes(notes: ProgressNote[]) {
  return [...notes].sort(
    (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
  );
}

/** Whole days from `from` to `to`; negative once `to` is in the past. */
export function daysUntil(from: string, to: string) {
  return daysBetween(from, to);
}

function daysBetween(from: string, to: string) {
  const a = Date.parse(`${from}T12:00:00Z`);
  const b = Date.parse(`${to}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Two decimals is plenty for body-weight reps, loads, and minutes alike. */
function round(value: number) {
  return Math.round(value * 100) / 100;
}
