import { and, asc, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  coachProposals,
  goals,
  planSessions,
  plans,
  workouts,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { latestBodyMetric } from "@/lib/body-metrics";
import {
  createPlanSession,
  listPlanSessions,
  updatePlanSession,
} from "@/lib/plans";
import {
  adherenceNoteFor,
  rankAdherenceNotes,
  type AdherenceNote,
} from "@/lib/adherence";
import { listGoals, parseGoalFields } from "@/lib/goals";
import { listWorkouts } from "@/lib/workouts";
import { listQualitativeHistory } from "@/lib/qualitative";
import { injurySuggestionNotes, residualInjuryRisks } from "@/lib/injuries";
import {
  describeResidualRisk,
  residualGuidance,
  type InjuryRiskGroup,
} from "@/lib/injury-risk";
import { checksByGoal, overdueRetests } from "@/lib/progress-checks";
import {
  daysUntil,
  progressNoteFor,
  rankProgressNotes,
  schedulePercent,
  type ProgressNote,
} from "@/lib/progress";
import { averageSteps, latestSteps } from "@/lib/steps";
import { averageSleepHours, latestSleepSession } from "@/lib/sleep";
import { latestWeighIn } from "@/lib/weigh-ins";
import { addDays, startOfWeekMonday, todayLocal } from "@/lib/daily-window";

export { addDays, todayLocal, startOfWeekMonday };

export type DailySuggestion = {
  title: string;
  rationale: string;
  activityType: "run" | "strength" | "rest" | "mobility";
  relatedGoalId?: number | null;
  relatedSessionId?: number | null;
};

export type ReorderOption = {
  sessionId: number;
  title: string;
  currentlyOn: string;
  activityType: string;
  reason: string;
};

export type LoadSummary = {
  sessionsLast7: number;
  sessionsLast14: number;
  byTypeLast7: Record<string, number>;
  runMilesLast7: number;
  daysSinceLast: number | null;
  lastType: string | null;
};

export type NextSessionAlternative = {
  label: string;
  detail: string;
  reorderSessionId?: number;
  reorderToDate?: string;
};

export type NextSessionNarrative = {
  headline: string;
  detail: string;
  primarySessionId?: number | null;
  primaryGoalId?: number | null;
  alternatives: NextSessionAlternative[];
};

/** Body-part keyword groups used to decide which activities an injury constrains. */
const LOWER_BODY_KEYWORDS = [
  "knee",
  "ankle",
  "foot",
  "feet",
  "shin",
  "achilles",
  "calf",
  "hamstring",
  "quad",
  "hip",
  "glute",
  "it band",
];
const UPPER_BODY_KEYWORDS = [
  "shoulder",
  "elbow",
  "wrist",
  "hand",
  "forearm",
  "bicep",
  "tricep",
  "rotator",
];
const SPINE_KEYWORDS = ["back", "spine", "si joint", "neck"];

/** Does a body part bear load during this activity type? */
function bodyPartAffects(activityType: string, bodyPart: string) {
  const part = bodyPart.toLowerCase();
  const lower = LOWER_BODY_KEYWORDS.some((k) => part.includes(k));
  const upper = UPPER_BODY_KEYWORDS.some((k) => part.includes(k));
  const spine = SPINE_KEYWORDS.some((k) => part.includes(k));
  if (activityType === "run" || activityType === "walk" || activityType === "cycle") {
    return lower || spine;
  }
  if (activityType === "strength" || activityType === "calisthenics") {
    return lower || upper || spine;
  }
  return spine || lower || upper;
}

/** Which injuries are relevant to a given activity type, for richer coach text. */
export function injuryConstraintsFor(
  activityType: string,
  injuryNotes: ReturnType<typeof injurySuggestionNotes>,
) {
  return injuryNotes.filter((i) => bodyPartAffects(activityType, i.bodyPart));
}

/** Closed-injury risks that bear on a given activity type. */
export function residualRisksFor(
  activityType: string,
  residualRisks: InjuryRiskGroup[],
) {
  return residualRisks.filter((r) => bodyPartAffects(activityType, r.bodyPart));
}

function describeResidualRisks(risks: InjuryRiskGroup[]) {
  return risks.map((r) => describeResidualRisk(r)).join("; ");
}

function describeConstraints(constraints: ReturnType<typeof injuryConstraintsFor>) {
  return constraints
    .map(
      (c) =>
        `${c.bodyPart} (${c.status}${c.severity ? `, ${c.severity}` : ""})${
          c.constraints ? `: ${c.constraints}` : " — reduce impact/intensity in that area"
        }`,
    )
    .join("; ");
}

export function buildCoachSnapshot() {
  const today = todayLocal();
  const weekStart = startOfWeekMonday(today);
  const weekEnd = addDays(weekStart, 6);
  const activeGoals = listGoals("active");
  const recentWorkouts = listWorkouts(14);
  const body = latestBodyMetric();
  const qualitative = listQualitativeHistory().slice(0, 5);
  const injuryNotes = injurySuggestionNotes();
  const residualRisks = residualInjuryRisks();
  const steps = latestSteps();
  const avgSteps = averageSteps(7);
  const sleep = latestSleepSession();
  const avgSleepHours = averageSleepHours(7);
  const weighIn = latestWeighIn();

  const db = getDb();
  const weekSessions = db
    .select({
      id: planSessions.id,
      title: planSessions.title,
      scheduledDate: planSessions.scheduledDate,
      activityType: planSessions.activityType,
      detailJson: planSessions.detailJson,
      planId: planSessions.planId,
      goalId: goals.id,
      goalName: goals.name,
      linkedWorkoutId: workouts.id,
    })
    .from(planSessions)
    .innerJoin(plans, eq(planSessions.planId, plans.id))
    .innerJoin(goals, eq(plans.goalId, goals.id))
    .leftJoin(workouts, eq(workouts.planSessionId, planSessions.id))
    .where(
      and(
        eq(goals.status, "active"),
        isNotNull(planSessions.scheduledDate),
        gte(planSessions.scheduledDate, weekStart),
        lte(planSessions.scheduledDate, weekEnd),
      ),
    )
    .orderBy(asc(planSessions.scheduledDate))
    .all()
    .filter((s): s is typeof s & { scheduledDate: string } =>
      Boolean(s.scheduledDate),
    );

  const todaySessions = weekSessions.filter((s) => s.scheduledDate === today);
  const upcomingUnlogged = weekSessions.filter(
    (s) => s.scheduledDate >= today && !s.linkedWorkoutId,
  );

  const progressNotes = buildProgressNotes(today, activeGoals);
  const adherenceNotes = buildAdherenceNotes(today, activeGoals);

  const conflicts = detectConflicts(weekSessions);
  const loadSummary = buildLoadSummary(today, recentWorkouts);
  const suggestions = buildDailySuggestions({
    today,
    activeGoals,
    todaySessions,
    upcomingUnlogged,
    recentWorkouts,
    body,
    qualitative,
    injuryNotes,
    residualRisks,
    steps,
    avgSteps,
    sleep,
    avgSleepHours,
    weighIn,
    loadSummary,
    progressNotes,
    adherenceNotes,
  });
  const reorderOptions = buildReorderOptions(today, upcomingUnlogged);
  const nextSession = buildNextSessionNarrative({
    today,
    activeGoals,
    todaySessions,
    upcomingUnlogged,
    injuryNotes,
    residualRisks,
    avgSleepHours,
  });

  return {
    today,
    weekStart,
    weekEnd,
    activeGoals,
    body,
    steps,
    avgSteps,
    sleep,
    avgSleepHours,
    weighIn,
    todaySessions,
    upcomingUnlogged,
    suggestions,
    reorderOptions,
    conflicts,
    injuryNotes,
    residualRisks,
    progressNotes,
    adherenceNotes,
    loadSummary,
    nextSession,
    recentWorkoutsCount: recentWorkouts.length,
  };
}

/**
 * Read every active goal's progress checks into ranked coach notes. Like the
 * injury signals, these only ever change what the coach *says* — no plan is
 * edited and no retest is auto-logged.
 */
function buildProgressNotes(
  today: string,
  activeGoals: ReturnType<typeof listGoals>,
): ProgressNote[] {
  if (!activeGoals.length) return [];

  const checks = checksByGoal(activeGoals.map((g) => g.id));
  if (!checks.size) return [];

  const overdueByCheck = new Map<number, Array<{ scheduledDate: string }>>();
  for (const retest of overdueRetests(today)) {
    const list = overdueByCheck.get(retest.checkId) ?? [];
    list.push({ scheduledDate: retest.scheduledDate });
    overdueByCheck.set(retest.checkId, list);
  }

  const notes: ProgressNote[] = [];
  for (const goal of activeGoals) {
    for (const check of checks.get(goal.id) ?? []) {
      const note = progressNoteFor({
        goalId: goal.id,
        goalName: goal.name,
        checkId: check.id,
        checkName: check.name,
        unit: check.unit,
        targetValue: check.targetValue,
        summary: check.summary,
        schedulePct: schedulePercent(
          { startDate: goal.startDate, endDate: goal.endDate },
          today,
        ),
        dueRetests: overdueByCheck.get(check.id) ?? [],
        daysRemaining: goal.endDate ? daysUntil(today, goal.endDate) : null,
      });
      if (note) notes.push(note);
    }
  }
  return rankProgressNotes(notes);
}

/** One adherence line per active plan — text only, never edits a schedule. */
function buildAdherenceNotes(
  today: string,
  activeGoals: ReturnType<typeof listGoals>,
): AdherenceNote[] {
  if (!activeGoals.length) return [];
  const db = getDb();
  const activePlans = db
    .select()
    .from(plans)
    .where(eq(plans.status, "active"))
    .all()
    .filter((plan) => activeGoals.some((g) => g.id === plan.goalId));

  const notes: AdherenceNote[] = [];
  for (const plan of activePlans) {
    const goal = activeGoals.find((g) => g.id === plan.goalId);
    if (!goal) continue;
    const note = adherenceNoteFor({
      planId: plan.id,
      planName: plan.name,
      goalId: goal.id,
      goalName: goal.name,
      sessions: listPlanSessions(plan.id),
      today,
    });
    if (note) notes.push(note);
  }
  return rankAdherenceNotes(notes);
}

function buildLoadSummary(
  today: string,
  recentWorkouts: ReturnType<typeof listWorkouts>,
): LoadSummary {
  const sevenDaysAgo = addDays(today, -7);
  const fourteenDaysAgo = addDays(today, -14);
  const last7 = recentWorkouts.filter((w) => w.startedAt.slice(0, 10) >= sevenDaysAgo);
  const last14 = recentWorkouts.filter((w) => w.startedAt.slice(0, 10) >= fourteenDaysAgo);

  const byTypeLast7: Record<string, number> = {};
  for (const w of last7) {
    byTypeLast7[w.type] = (byTypeLast7[w.type] ?? 0) + 1;
  }

  const runMilesLast7 = 0; // distance lives on run_workouts; kept simple here (session counts drive the narrative)

  const mostRecent = recentWorkouts[0];
  let daysSinceLast: number | null = null;
  if (mostRecent) {
    const last = new Date(`${mostRecent.startedAt.slice(0, 10)}T12:00:00`);
    const now = new Date(`${today}T12:00:00`);
    daysSinceLast = Math.max(0, Math.round((now.getTime() - last.getTime()) / 86400000));
  }

  return {
    sessionsLast7: last7.length,
    sessionsLast14: last14.length,
    byTypeLast7,
    runMilesLast7,
    daysSinceLast,
    lastType: mostRecent?.type ?? null,
  };
}

function buildNextSessionNarrative(input: {
  today: string;
  activeGoals: ReturnType<typeof listGoals>;
  todaySessions: Array<{
    id: number;
    title: string;
    goalId: number;
    goalName: string;
    activityType: string;
  }>;
  upcomingUnlogged: Array<{
    id: number;
    title: string;
    scheduledDate: string;
    goalId: number;
    goalName: string;
    activityType: string;
  }>;
  injuryNotes: ReturnType<typeof injurySuggestionNotes>;
  residualRisks: InjuryRiskGroup[];
  avgSleepHours: ReturnType<typeof averageSleepHours>;
}): NextSessionNarrative | null {
  if (!input.activeGoals.length) return null;

  const lowSleep = input.avgSleepHours != null && input.avgSleepHours.average < 6.5;

  if (input.todaySessions.length) {
    const primary = input.todaySessions[0];
    const constraints = injuryConstraintsFor(primary.activityType, input.injuryNotes);
    const cautionBits: string[] = [];
    if (constraints.length) {
      cautionBits.push(`Adapt for ${describeConstraints(constraints)}.`);
    }
    // Closed injuries only earn a mention when nothing open already covers
    // that site, so the same body part is never flagged twice.
    const priorRisks = residualRisksFor(primary.activityType, input.residualRisks)
      .filter((r) => r.tier !== "low");
    if (priorRisks.length) {
      const worst = priorRisks[0];
      cautionBits.push(
        `Prior injury history loads here: ${describeResidualRisks(priorRisks)}. ${residualGuidance(worst.tier)}`,
      );
    }
    if (lowSleep) {
      cautionBits.push(
        `Recent sleep is averaging under 6.5h — consider trimming volume or intensity ~10-20%.`,
      );
    }

    const alternatives: NextSessionAlternative[] = input.todaySessions
      .slice(1)
      .map((s) => ({
        label: `Do “${s.title}” instead`,
        detail: `Also scheduled today for “${s.goalName}”. Pick whichever fits your day.`,
      }));

    const nextUpcoming = input.upcomingUnlogged.find((s) => s.scheduledDate > input.today);
    if (nextUpcoming) {
      alternatives.push({
        label: `Pull “${nextUpcoming.title}” forward from ${nextUpcoming.scheduledDate}`,
        detail: "Swap the order of this week's sessions if that fits better — propose the move and accept to apply it.",
        reorderSessionId: nextUpcoming.id,
        reorderToDate: input.today,
      });
    }
    if (cautionBits.length) {
      alternatives.push({
        label: "Easier variant today",
        detail: cautionBits.join(" "),
      });
    }

    return {
      headline: `Do this next: ${primary.title}`,
      detail: `Scheduled today for “${primary.goalName}”.${
        cautionBits.length ? ` ${cautionBits.join(" ")}` : " Conditions look normal — proceed as planned."
      }`,
      primarySessionId: primary.id,
      primaryGoalId: primary.goalId,
      alternatives,
    };
  }

  if (input.upcomingUnlogged.length) {
    const next = input.upcomingUnlogged[0];
    const constraints = injuryConstraintsFor(next.activityType, input.injuryNotes);
    const alternatives: NextSessionAlternative[] = [
      {
        label: `Do it today instead of ${next.scheduledDate}`,
        detail: "Reorder onto today — the rest of the week can reshuffle around it.",
        reorderSessionId: next.id,
        reorderToDate: input.today,
      },
    ];
    if (constraints.length) {
      alternatives.push({
        label: "Modify for open injury",
        detail: `Adapt for ${describeConstraints(constraints)}.`,
      });
    }
    const priorRisks = residualRisksFor(next.activityType, input.residualRisks).filter(
      (r) => r.tier !== "low",
    );
    if (priorRisks.length) {
      alternatives.push({
        label: "Modify for prior injury history",
        detail: `${describeResidualRisks(priorRisks)}. ${residualGuidance(priorRisks[0].tier)}`,
      });
    }
    return {
      headline: `Next on plan: ${next.title}`,
      detail: `Scheduled ${next.scheduledDate} for “${next.goalName}”. Nothing from this goal is due today.`,
      primarySessionId: next.id,
      primaryGoalId: next.goalId,
      alternatives,
    };
  }

  return {
    headline: "No upcoming sessions scheduled",
    detail:
      "You have an active goal but nothing queued this week. Use “Propose a week plan” below to co-create the next block.",
    alternatives: [],
  };
}

function detectConflicts(
  weekSessions: Array<{
    id: number;
    scheduledDate: string;
    title: string;
    activityType: string;
    goalId: number;
    goalName: string;
    linkedWorkoutId: number | null;
  }>,
) {
  const byDate = new Map<string, typeof weekSessions>();
  for (const s of weekSessions) {
    if (s.linkedWorkoutId) continue;
    const list = byDate.get(s.scheduledDate) ?? [];
    list.push(s);
    byDate.set(s.scheduledDate, list);
  }
  const conflicts: Array<{
    date: string;
    sessions: typeof weekSessions;
    message: string;
  }> = [];
  for (const [date, sessions] of byDate) {
    const goalIds = new Set(sessions.map((s) => s.goalId));
    if (goalIds.size > 1 && sessions.length > 1) {
      conflicts.push({
        date,
        sessions,
        message: `Multiple goals have sessions on ${date}. Which takes priority today?`,
      });
    }
  }
  return conflicts;
}

function buildDailySuggestions(input: {
  today: string;
  activeGoals: ReturnType<typeof listGoals>;
  todaySessions: Array<{
    id: number;
    title: string;
    goalId: number;
    goalName: string;
    activityType: string;
  }>;
  upcomingUnlogged: Array<{
    id: number;
    title: string;
    scheduledDate: string;
    goalId: number;
    goalName: string;
    activityType: string;
  }>;
  recentWorkouts: ReturnType<typeof listWorkouts>;
  body: ReturnType<typeof latestBodyMetric>;
  qualitative: ReturnType<typeof listQualitativeHistory>;
  injuryNotes: ReturnType<typeof injurySuggestionNotes>;
  residualRisks: InjuryRiskGroup[];
  steps: ReturnType<typeof latestSteps>;
  avgSteps: ReturnType<typeof averageSteps>;
  sleep: ReturnType<typeof latestSleepSession>;
  avgSleepHours: ReturnType<typeof averageSleepHours>;
  weighIn: ReturnType<typeof latestWeighIn>;
  loadSummary: LoadSummary;
  progressNotes: ProgressNote[];
  adherenceNotes: AdherenceNote[];
}): DailySuggestion[] {
  const out: DailySuggestion[] = [];

  const typeBits = Object.entries(input.loadSummary.byTypeLast7)
    .map(([type, count]) => `${type} x${count}`)
    .join(", ");
  out.push({
    title: "Recent load",
    rationale: `${input.loadSummary.sessionsLast7} session(s) in the last 7 days${
      typeBits ? ` (${typeBits})` : ""
    }; ${input.loadSummary.sessionsLast14} in the last 14. ${
      input.loadSummary.daysSinceLast == null
        ? "No logged workouts yet."
        : input.loadSummary.daysSinceLast === 0
          ? "Last session was today."
          : `Last session was ${input.loadSummary.daysSinceLast} day(s) ago (${input.loadSummary.lastType}).`
    }`,
    activityType: "mobility",
  });

  const recoveryBits: string[] = [];
  if (input.avgSleepHours != null) {
    const { average, daysWithData, windowDays } = input.avgSleepHours;
    recoveryBits.push(
      `sleep avg ${average.toFixed(1)}h/night (${daysWithData} of last ${windowDays} nights)`,
    );
  }
  if (input.avgSteps != null) {
    const { average, daysWithData, windowDays } = input.avgSteps;
    recoveryBits.push(
      `steps avg ${average.toLocaleString()}/day (${daysWithData} of last ${windowDays} days)`,
    );
  }
  if (input.weighIn) {
    recoveryBits.push(`latest weigh-in ${input.weighIn.weightLb} lb on ${input.weighIn.measuredAt}`);
  }
  if (recoveryBits.length) {
    const lowSleep =
      input.avgSleepHours != null && input.avgSleepHours.average < 6.5;
    out.push({
      title: lowSleep ? "Recovery context (low recent sleep)" : "Recovery context",
      rationale: `${recoveryBits.join(" · ")}.${
        lowSleep ? " Consider easier volume or mobility today." : ""
      }`,
      activityType: "mobility",
    });
  }

  if (input.injuryNotes.length) {
    out.push({
      title: "Account for open injuries",
      rationale: `Active/recovering: ${input.injuryNotes
        .map((i) => i.blurb)
        .join(" · ")}. Suggestions below should be adapted — Exercise OS will not auto-edit your plan.`,
      activityType: "mobility",
    });
  }

  if (input.residualRisks.length) {
    const worst = input.residualRisks[0];
    out.push({
      title:
        worst.tier === "high"
          ? "Prior injury sites still carry real risk"
          : "Prior injury sites worth respecting",
      rationale: `Closed but not forgotten: ${input.residualRisks
        .map((r) => describeResidualRisk(r))
        .join(" · ")}. ${residualGuidance(worst.tier)} Risk weighting rises with severity and repeat episodes, and fades the longer the site stays healthy.`,
      activityType: "mobility",
    });
  }

  // Measured progress sits above the day's session pick: whether the plan is
  // working is a bigger question than what to do this afternoon.
  for (const note of input.progressNotes.slice(0, 3)) {
    out.push({
      title: note.title,
      rationale: note.detail,
      activityType: "mobility",
      relatedGoalId: note.goalId,
    });
  }

  // Exactly one adherence line — whether the schedule is being followed —
  // never an instruction to rewrite it.
  const adherence = input.adherenceNotes[0];
  if (adherence) {
    out.push({
      title: adherence.title,
      rationale: adherence.detail,
      activityType: "mobility",
      relatedGoalId: adherence.goalId,
    });
  }

  if (input.todaySessions.length) {
    for (const s of input.todaySessions) {
      out.push({
        title: `Do planned: ${s.title}`,
        rationale: `On today’s calendar for goal “${s.goalName}”.`,
        activityType:
          s.activityType === "strength"
            ? "strength"
            : s.activityType === "run"
              ? "run"
              : "mobility",
        relatedGoalId: s.goalId,
        relatedSessionId: s.id,
      });
    }
  } else if (input.upcomingUnlogged.length && input.activeGoals.length) {
    const next = input.upcomingUnlogged[0];
    out.push({
      title: `Next on plan: ${next.title}`,
      rationale: `Scheduled ${next.scheduledDate} for “${next.goalName}”. You can do it today and reorder the week if needed.`,
      activityType:
        next.activityType === "strength"
          ? "strength"
          : next.activityType === "run"
            ? "run"
            : "mobility",
      relatedGoalId: next.goalId,
      relatedSessionId: next.id,
    });
  }

  // No-goal / supplementary suggestions from recent training pattern
  const recentTypes = input.recentWorkouts.slice(0, 5).map((w) => w.type);
  const lastWasRun = recentTypes[0] === "run";
  const lastWasStrength = recentTypes[0] === "strength";
  const runHeavy =
    recentTypes.filter((t) => t === "run").length >= 3 &&
    recentTypes.filter((t) => t === "strength").length === 0;

  if (!input.activeGoals.length || !input.todaySessions.length) {
    if (lastWasRun || runHeavy) {
      const constraints = injuryConstraintsFor("strength", input.injuryNotes);
      const priorRisks = residualRisksFor("strength", input.residualRisks).filter(
        (r) => r.tier !== "low",
      );
      out.push({
        title: "Strength session (suggestion)",
        rationale: `Recent logs lean run-heavy. A strength day would balance load if you have no harder priority.${
          constraints.length ? ` Adapt for ${describeConstraints(constraints)}.` : ""
        }${
          priorRisks.length
            ? ` Prior injury history at ${describeResidualRisks(priorRisks)} — ease into loaded ranges there.`
            : ""
        }`,
        activityType: "strength",
      });
    } else if (lastWasStrength) {
      const constraints = injuryConstraintsFor("run", input.injuryNotes);
      const priorRisks = residualRisksFor("run", input.residualRisks).filter(
        (r) => r.tier !== "low",
      );
      out.push({
        title: "Easy run or mobility (suggestion)",
        rationale: `Last session was strength. An easy aerobic day or mobility keeps volume without stacking intensity.${
          constraints.length
            ? ` Adapt for ${describeConstraints(constraints)} — consider bike/pool/mobility instead of running.`
            : ""
        }${
          priorRisks.length
            ? ` Prior injury history at ${describeResidualRisks(priorRisks)} — keep it easy and stop at any familiar twinge.`
            : ""
        }`,
        activityType: constraints.length ? "mobility" : "run",
      });
    } else {
      out.push({
        title: "Choose: easy run or full-body strength",
        rationale:
          "No active goal day locked in. Either keeps the habit loop going — you decide.",
        activityType: "run",
      });
    }
  }

  if (input.body?.bodyFatPct != null && input.body.bodyFatPct > 0) {
    const bodyCompGoal = input.activeGoals.find((g) => g.kind === "body_comp");
    if (bodyCompGoal) {
      const fields = parseGoalFields(bodyCompGoal);
      out.push({
        title: `Body-comp check-in for “${bodyCompGoal.name}”`,
        rationale: `Latest ${input.body.label}: body fat ${input.body.bodyFatPct}%${
          fields.target ? `; goal target ${String(fields.target)}` : ""
        }. Prefer sessions that support the goal (steady cardio + strength) unless race priority conflicts.`,
        activityType: "strength",
        relatedGoalId: bodyCompGoal.id,
      });
    } else if (!input.activeGoals.length) {
      out.push({
        title: "Optional body-comp oriented day",
        rationale: `Latest metrics (${input.body.label}) are on file. No body-comp goal is active — create one if you want suggestions to optimize toward DEXA/lab targets.`,
        activityType: "run",
      });
    }
  }

  if (input.qualitative[0] && !input.activeGoals.length) {
    out.push({
      title: "Open training day",
      rationale: `Background context on file (e.g. “${input.qualitative[0].title}”). Without a focused goal, keep today’s work sustainable and repeatable.`,
      activityType: "mobility",
    });
  }

  // Deduplicate by title
  const seen = new Set<string>();
  return out.filter((s) => {
    if (seen.has(s.title)) return false;
    seen.add(s.title);
    return true;
  });
}

function buildReorderOptions(
  today: string,
  upcoming: Array<{
    id: number;
    title: string;
    scheduledDate: string;
    activityType: string;
  }>,
): ReorderOption[] {
  const weekEnd = addDays(startOfWeekMonday(today), 6);
  return upcoming
    .filter((s) => s.scheduledDate > today && s.scheduledDate <= weekEnd)
    .slice(0, 5)
    .map((s) => ({
      sessionId: s.id,
      title: s.title,
      currentlyOn: s.scheduledDate,
      activityType: s.activityType,
      reason: `Doing “${s.title}” today would work; remaining days this week can be reshuffled.`,
    }));
}

export function listPendingProposals() {
  const db = getDb();
  return db
    .select()
    .from(coachProposals)
    .where(eq(coachProposals.status, "pending"))
    .orderBy(desc(coachProposals.id))
    .all();
}

export function createWeekPlanProposal(input: {
  goalId: number;
  planId: number;
  weekStart: string;
  sessions?: Array<{
    scheduledDate: string;
    title: string;
    activityType: string;
    detail: string;
  }>;
  llmNote?: string | null;
}) {
  const goal = listGoals().find((g) => g.id === input.goalId);
  if (!goal) throw new Error("Goal not found");

  const injuryNotes = injurySuggestionNotes();
  const residualRisks = residualInjuryRisks();
  const sessions =
    input.sessions ??
    proposeWeekSessions(goal.kind, input.weekStart, injuryNotes, residualRisks);
  const db = getDb();
  const injuryBlurb =
    injuryNotes.length > 0
      ? ` Open injuries considered in the proposal text (not auto-applied): ${injuryNotes
          .map((i) => i.blurb)
          .join("; ")}.`
      : "";
  const residualBlurb = residualRisks.length
    ? ` Prior injury sites also weighted (severity, recurrence, and how long ago): ${residualRisks
        .map((r) => describeResidualRisk(r))
        .join("; ")}.`
    : "";
  const llmBlurb = input.llmNote ? ` ${input.llmNote}` : "";
  const row = db
    .insert(coachProposals)
    .values({
      kind: "week_plan",
      status: "pending",
      goalId: input.goalId,
      planId: input.planId,
      title: `Week of ${input.weekStart} for “${goal.name}”`,
      summary: `Proposed ${sessions.length} sessions. Review and accept to add them to the plan — nothing is applied until you approve.${injuryBlurb}${residualBlurb}${llmBlurb}`,
      payloadJson: JSON.stringify({
        weekStart: input.weekStart,
        sessions,
        injuryContext: injuryNotes,
        residualRiskContext: residualRisks,
        llm: Boolean(input.llmNote),
      }),
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "coach.propose_week",
    entityType: "coach_proposal",
    entityId: String(row.id),
    summary: row.title,
  });
  return row;
}

import {
  materializeWeekTemplate,
  weekTemplateForKind,
  type WeekTemplateSession,
} from "@/lib/plan-templates";

function proposeWeekSessions(
  kind: string,
  weekStart: string,
  injuryNotes: ReturnType<typeof injurySuggestionNotes> = [],
  residualRisks: InjuryRiskGroup[] = [],
) {
  const list = weekTemplateForKind(kind);
  const reshaped = list.map((t) =>
    applyInjuryReshaping(t, injuryNotes, residualRisks),
  );

  return materializeWeekTemplate(reshaped, weekStart);
}

/**
 * Reshape a single template session's title/detail (never the underlying
 * activityType enum stored elsewhere) when an open injury constrains it, or
 * when a closed injury at that site still carries re-aggravation risk.
 * This only affects proposal *text* at creation time — accepted plans are
 * never edited after the fact.
 *
 * Closed injuries add caution, never a swap: an open injury changes what the
 * session should be, while history only changes how carefully it's approached.
 */
function applyInjuryReshaping(
  session: WeekTemplateSession,
  injuryNotes: ReturnType<typeof injurySuggestionNotes>,
  residualRisks: InjuryRiskGroup[] = [],
): WeekTemplateSession {
  const constraints = injuryConstraintsFor(session.activityType, injuryNotes);
  const priorRisks = residualRisksFor(session.activityType, residualRisks).filter(
    (r) => r.tier !== "low",
  );
  const residualNote = priorRisks.length
    ? ` Prior injury history: ${describeResidualRisks(priorRisks)}. ${residualGuidance(priorRisks[0].tier)}`
    : "";

  if (!constraints.length) {
    return residualNote
      ? { ...session, detail: `${session.detail}.${residualNote}` }
      : session;
  }

  const constraintText = describeConstraints(constraints);
  const severe = constraints.some(
    (c) => c.severity === "severe" && c.status !== "resolved",
  );

  if (session.activityType === "run" && severe) {
    return {
      ...session,
      title: `${session.title} (low-impact swap suggested)`,
      detail: `${session.detail}. Modified for open injury — consider swapping running for bike/pool/elliptical at similar effort. Adapt for ${constraintText}.${residualNote}`,
    };
  }

  if (session.activityType === "strength") {
    const lower = LOWER_BODY_KEYWORDS;
    const upper = UPPER_BODY_KEYWORDS;
    const lowerHit = constraints.some((c) =>
      lower.some((k) => c.bodyPart.toLowerCase().includes(k)),
    );
    const upperHit = constraints.some((c) =>
      upper.some((k) => c.bodyPart.toLowerCase().includes(k)),
    );
    let swapNote: string;
    if (lowerHit && !upperHit) {
      swapNote =
        "Favor upper body / core work; substitute lower-body compounds with pain-free ranges or machines.";
    } else if (upperHit && !lowerHit) {
      swapNote =
        "Favor lower body / core work; avoid overhead pressing and heavy pulling until cleared.";
    } else {
      swapNote =
        "Reduce load and range where aggravated; substitute pain-free accessory work.";
    }
    return {
      ...session,
      detail: `${session.detail}. Modified for open injury — ${swapNote} Adapt for ${constraintText}.${residualNote}`,
    };
  }

  return {
    ...session,
    detail: `${session.detail}. Adapt for ${constraintText}.${residualNote}`,
  };
}

export function acceptProposal(id: number) {
  const db = getDb();
  const proposal = db
    .select()
    .from(coachProposals)
    .where(eq(coachProposals.id, id))
    .get();
  if (!proposal || proposal.status !== "pending") {
    throw new Error("Proposal not found or not pending");
  }

  const payload = JSON.parse(proposal.payloadJson) as {
    sessions?: Array<{
      scheduledDate: string;
      title: string;
      activityType: string;
      detail: string;
    }>;
    reorder?: { sessionId: number; toDate: string };
    moves?: Array<{ sessionId: number; toDate: string }>;
  };

  if (proposal.kind === "week_plan" && proposal.planId && payload.sessions) {
    for (const s of payload.sessions) {
      createPlanSession({
        planId: proposal.planId,
        scheduledDate: s.scheduledDate,
        title: s.title,
        activityType: s.activityType,
        detail: { prescription: s.detail, proposedBy: "coach" },
      });
    }
  }

  // Moves go through updatePlanSession rather than a raw update so an accepted
  // reshuffle leaves the same plan_session.update trail a manual edit would.
  if (proposal.kind === "reorder" && payload.moves?.length) {
    for (const move of payload.moves) {
      updatePlanSession(move.sessionId, { scheduledDate: move.toDate });
    }
  } else if (proposal.kind === "reorder" && payload.reorder) {
    updatePlanSession(payload.reorder.sessionId, {
      scheduledDate: payload.reorder.toDate,
    });
  }

  if (proposal.kind === "conflict") {
    throw new Error(
      "Conflict proposals require an explicit vote — use Resolve conflict, not Accept.",
    );
  }

  const row = db
    .update(coachProposals)
    .set({
      status: "accepted",
      resolvedAt: sql`(datetime('now'))`,
    })
    .where(eq(coachProposals.id, id))
    .returning()
    .get();

  recordAuditEvent({
    action: "coach.accept",
    entityType: "coach_proposal",
    entityId: String(id),
    summary: `Accepted proposal: ${proposal.title}`,
  });
  return row;
}

/**
 * Continuous co-create: edit a pending proposal's payload (sessions/moves)
 * before deciding to accept or reject. Never touches accepted/applied data.
 */
export function updateProposalPayload(id: number, payloadJson: string) {
  const db = getDb();
  const proposal = db
    .select()
    .from(coachProposals)
    .where(eq(coachProposals.id, id))
    .get();
  if (!proposal || proposal.status !== "pending") {
    throw new Error("Proposal not found or not pending");
  }
  if (proposal.kind === "conflict") {
    throw new Error("Conflict proposals are resolved via vote, not edited");
  }

  let parsed: {
    sessions?: Array<{
      scheduledDate?: string;
      title?: string;
      activityType?: string;
      detail?: string;
    }>;
    moves?: Array<{ sessionId?: number; fromDate?: string; toDate?: string; title?: string }>;
    reorder?: { sessionId?: number; toDate?: string; fromDate?: string };
    [key: string]: unknown;
  };
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    throw new Error("Invalid JSON — fix the syntax before saving");
  }

  let summary = proposal.summary;
  if (proposal.kind === "week_plan") {
    if (!Array.isArray(parsed.sessions) || !parsed.sessions.length) {
      throw new Error("Payload must include a non-empty sessions array");
    }
    for (const s of parsed.sessions) {
      if (!s.scheduledDate || !s.title || !s.activityType) {
        throw new Error(
          "Each session needs scheduledDate, title, and activityType",
        );
      }
    }
    summary = `Proposed ${parsed.sessions.length} session(s) (edited by you). Review and accept to add them to the plan — nothing is applied until you approve.`;
  } else if (proposal.kind === "reorder") {
    if (!Array.isArray(parsed.moves) && !parsed.reorder) {
      throw new Error("Payload must include a moves array or a reorder object");
    }
    summary = `${
      Array.isArray(parsed.moves) ? parsed.moves.length : 1
    } move(s) (edited by you). Accept applies them together.`;
  }

  const row = db
    .update(coachProposals)
    .set({ payloadJson: JSON.stringify(parsed), summary })
    .where(eq(coachProposals.id, id))
    .returning()
    .get();

  recordAuditEvent({
    action: "coach.edit_proposal",
    entityType: "coach_proposal",
    entityId: String(id),
    summary: `Edited pending proposal #${id} (${proposal.kind}) before accept`,
  });
  return row;
}

export function rejectProposal(id: number) {
  const db = getDb();
  const proposal = db
    .select()
    .from(coachProposals)
    .where(eq(coachProposals.id, id))
    .get();
  if (!proposal || proposal.status !== "pending") {
    throw new Error("Proposal not found or not pending");
  }
  const row = db
    .update(coachProposals)
    .set({
      status: "rejected",
      resolvedAt: sql`(datetime('now'))`,
    })
    .where(eq(coachProposals.id, id))
    .returning()
    .get();
  recordAuditEvent({
    action: "coach.reject",
    entityType: "coach_proposal",
    entityId: String(id),
    summary: `Rejected proposal: ${proposal.title}`,
  });
  return row;
}

export function proposeReorder(sessionId: number, toDate: string) {
  const db = getDb();
  const session = db
    .select()
    .from(planSessions)
    .where(eq(planSessions.id, sessionId))
    .get();
  if (!session) throw new Error("Session not found");

  const row = db
    .insert(coachProposals)
    .values({
      kind: "reorder",
      status: "pending",
      planId: session.planId,
      title: `Move “${session.title}” to ${toDate}`,
      summary: `Currently on ${session.scheduledDate}. Accept to reschedule — other days are unchanged until you move them.`,
      payloadJson: JSON.stringify({
        reorder: { sessionId, toDate, fromDate: session.scheduledDate },
      }),
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "coach.propose_reorder",
    entityType: "coach_proposal",
    entityId: String(row.id),
    summary: row.title,
  });
  return row;
}

/**
 * Pull selected sessions onto `anchorDate` and redistribute the rest of this
 * week's unlogged sessions across remaining weekdays — one proposal, many moves.
 */
export function proposeWeekReshuffle(input: {
  doTodaySessionIds: number[];
  anchorDate?: string;
}) {
  const today = input.anchorDate ?? todayLocal();
  const weekStart = startOfWeekMonday(today);
  const weekEnd = addDays(weekStart, 6);
  const doToday = new Set(input.doTodaySessionIds);
  if (doToday.size === 0) {
    throw new Error("Pick at least one session to keep on the anchor day");
  }

  const db = getDb();
  const allWeek = db
    .select({
      id: planSessions.id,
      title: planSessions.title,
      scheduledDate: planSessions.scheduledDate,
      activityType: planSessions.activityType,
      planId: planSessions.planId,
      linkedWorkoutId: workouts.id,
    })
    .from(planSessions)
    .innerJoin(plans, eq(planSessions.planId, plans.id))
    .innerJoin(goals, eq(plans.goalId, goals.id))
    .leftJoin(workouts, eq(workouts.planSessionId, planSessions.id))
    .where(
      and(
        eq(goals.status, "active"),
        isNotNull(planSessions.scheduledDate),
        gte(planSessions.scheduledDate, weekStart),
        lte(planSessions.scheduledDate, weekEnd),
      ),
    )
    .all()
    .filter(
      (s): s is typeof s & { scheduledDate: string } =>
        Boolean(s.scheduledDate) && !s.linkedWorkoutId,
    );

  const selected = allWeek.filter((s) => doToday.has(s.id));
  if (selected.length !== doToday.size) {
    throw new Error("One or more selected sessions were not found this week");
  }

  const rest = allWeek
    .filter((s) => !doToday.has(s.id))
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

  const freeDays: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(weekStart, i);
    if (d !== today) freeDays.push(d);
  }

  const moves: Array<{
    sessionId: number;
    fromDate: string;
    toDate: string;
    title: string;
  }> = [];

  for (const s of selected) {
    if (s.scheduledDate !== today) {
      moves.push({
        sessionId: s.id,
        fromDate: s.scheduledDate,
        toDate: today,
        title: s.title,
      });
    }
  }

  rest.forEach((s, index) => {
    const toDate = freeDays[index % Math.max(freeDays.length, 1)] ?? addDays(today, 1);
    if (s.scheduledDate !== toDate) {
      moves.push({
        sessionId: s.id,
        fromDate: s.scheduledDate,
        toDate,
        title: s.title,
      });
    }
  });

  if (moves.length === 0) {
    throw new Error("Nothing to reshuffle — selected sessions are already placed");
  }

  const row = db
    .insert(coachProposals)
    .values({
      kind: "reorder",
      status: "pending",
      title: `Week reshuffle around ${today}`,
      summary: `Move ${selected.length} session(s) onto ${today} and redistribute ${rest.length} other(s) across the week. Accept applies all moves together.`,
      payloadJson: JSON.stringify({
        reshuffle: true,
        anchorDate: today,
        doTodaySessionIds: [...doToday],
        moves,
      }),
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "coach.propose_reshuffle",
    entityType: "coach_proposal",
    entityId: String(row.id),
    summary: row.title,
    metadataJson: JSON.stringify({ moveCount: moves.length }),
  });
  return row;
}

/**
 * Decisive conflict vote: winner stays on the date; losers are deferred
 * (next free days) or left as-is with explicit acknowledgment.
 */
export function resolveConflictVote(input: {
  proposalId: number;
  winnerSessionId: number;
  loserAction: "defer" | "keep";
}) {
  const db = getDb();
  const proposal = db
    .select()
    .from(coachProposals)
    .where(eq(coachProposals.id, input.proposalId))
    .get();
  if (!proposal || proposal.status !== "pending" || proposal.kind !== "conflict") {
    throw new Error("Conflict proposal not found or not pending");
  }

  const payload = JSON.parse(proposal.payloadJson) as {
    date: string;
    sessionIds: number[];
    message?: string;
  };
  if (!payload.sessionIds.includes(input.winnerSessionId)) {
    throw new Error("Winner must be one of the conflicting sessions");
  }

  const losers = payload.sessionIds.filter((id) => id !== input.winnerSessionId);
  const moves: Array<{ sessionId: number; fromDate: string; toDate: string }> =
    [];

  if (input.loserAction === "defer") {
    let offset = 1;
    for (const loserId of losers) {
      const session = db
        .select()
        .from(planSessions)
        .where(eq(planSessions.id, loserId))
        .get();
      if (!session) continue;
      const toDate = addDays(payload.date, offset);
      offset += 1;
      db.update(planSessions)
        .set({
          scheduledDate: toDate,
          weekStart: startOfWeekMonday(toDate),
          updatedAt: sql`(datetime('now'))`,
        })
        .where(eq(planSessions.id, loserId))
        .run();
      moves.push({
        sessionId: loserId,
        fromDate: session.scheduledDate ?? session.weekStart,
        toDate,
      });
    }
  }

  db.update(coachProposals)
    .set({
      status: "accepted",
      resolvedAt: sql`(datetime('now'))`,
      payloadJson: JSON.stringify({
        ...payload,
        resolution: {
          winnerSessionId: input.winnerSessionId,
          loserAction: input.loserAction,
          moves,
          resolvedAt: new Date().toISOString(),
        },
      }),
    })
    .where(eq(coachProposals.id, input.proposalId))
    .run();

  recordAuditEvent({
    action: "coach.conflict_vote",
    entityType: "coach_proposal",
    entityId: String(input.proposalId),
    summary: `Conflict on ${payload.date}: winner session #${input.winnerSessionId} (${input.loserAction} losers)`,
    metadataJson: JSON.stringify({
      winnerSessionId: input.winnerSessionId,
      loserAction: input.loserAction,
      moves,
    }),
  });
}

export function createConflictProposal(conflict: {
  date: string;
  sessionIds: number[];
  message: string;
  sessions?: Array<{
    id: number;
    title: string;
    goalName: string;
    activityType: string;
  }>;
}) {
  const db = getDb();
  const row = db
    .insert(coachProposals)
    .values({
      kind: "conflict",
      status: "pending",
      title: `Conflict on ${conflict.date}`,
      summary: conflict.message,
      payloadJson: JSON.stringify(conflict),
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "coach.conflict",
    entityType: "coach_proposal",
    entityId: String(row.id),
    summary: row.title,
  });
  return row;
}

export function ensureConflictProposals() {
  const snap = buildCoachSnapshot();
  const existing = listPendingProposals().filter((p) => p.kind === "conflict");
  for (const c of snap.conflicts) {
    const already = existing.some((p) => p.title.includes(c.date));
    if (!already) {
      createConflictProposal({
        date: c.date,
        sessionIds: c.sessions.map((s) => s.id),
        message: c.message,
        sessions: c.sessions.map((s) => ({
          id: s.id,
          title: s.title,
          goalName: s.goalName,
          activityType: s.activityType,
        })),
      });
    }
  }
}

/** Used by plan detail: existing sessions count for proposal UX */
export function planSessionCount(planId: number) {
  return listPlanSessions(planId).length;
}
