import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { planSessions, plans, goals, workouts } from "@/lib/db/schema";
import { getWorkoutBundle, workoutTypeLabel } from "@/lib/workouts";
import { describeCircuit, parseRepsJson, stationTotalReps } from "@/lib/circuit";
import { formatMiles } from "@/lib/distance";
import {
  comparePrescription,
  formatRestSeconds,
  parsePrescription,
  plannedVariances,
  type ActualMetrics,
  type DistanceUnit,
  type LoadUnit,
} from "@/lib/prescription";
import { logHrefForActivity } from "@/lib/plan-activity-types";

export function getPlanSessionCompare(planSessionId: number) {
  const db = getDb();
  const session = db
    .select({
      id: planSessions.id,
      title: planSessions.title,
      scheduledDate: planSessions.scheduledDate,
      activityType: planSessions.activityType,
      detailJson: planSessions.detailJson,
      notes: planSessions.notes,
      planId: planSessions.planId,
      planName: plans.name,
      goalName: goals.name,
    })
    .from(planSessions)
    .innerJoin(plans, eq(planSessions.planId, plans.id))
    .innerJoin(goals, eq(plans.goalId, goals.id))
    .where(eq(planSessions.id, planSessionId))
    .get();

  if (!session) return null;

  const linked = db
    .select()
    .from(workouts)
    .where(eq(workouts.planSessionId, planSessionId))
    .get();

  const actual = linked ? getWorkoutBundle(linked.id) : null;
  const targets = parsePrescription(session.detailJson);
  const actualMetrics = actual ? actualMetricsFromBundle(actual) : null;
  const variances = comparePrescription(targets, actualMetrics);

  return {
    session: {
      ...session,
      prescription: targets.prescription ?? "",
      targets,
    },
    actual,
    actualSummary: actual ? summarizeActual(actual) : null,
    actualMetrics,
    variances,
    plannedVariances: plannedVariances(variances),
    logHref: logHrefForActivity(session.activityType, session.id),
  };
}

/** Pull comparable numbers out of a logged workout bundle. */
export function actualMetricsFromBundle(
  bundle: NonNullable<ReturnType<typeof getWorkoutBundle>>,
): ActualMetrics {
  const { strength, run, cycle, walk, swim, soft } = bundle;

  if (run) {
    return {
      distance: run.distanceMiles,
      distanceUnit: "mi",
      durationMinutes: secondsToMinutes(run.durationSeconds),
      intensity: run.runType,
    };
  }
  if (walk) {
    return {
      distance: walk.distanceMiles,
      distanceUnit: "mi",
      durationMinutes: secondsToMinutes(walk.durationSeconds),
    };
  }
  if (cycle) {
    return {
      distance: cycle.distanceMiles,
      distanceUnit: "mi",
      durationMinutes: secondsToMinutes(cycle.durationSeconds),
    };
  }
  if (swim) {
    return {
      distance: swim.distanceMeters,
      distanceUnit: "m" satisfies DistanceUnit,
      durationMinutes: secondsToMinutes(swim.durationSeconds),
    };
  }
  if (strength) {
    const sets = strength.flatMap((ex) => ex.sets);
    const withWeight = sets.filter((s) => s.weight != null);
    const avgReps = sets.length
      ? sets.reduce((sum, s) => sum + s.reps, 0) / sets.length
      : null;
    const avgLoad = withWeight.length
      ? withWeight.reduce((sum, s) => sum + (s.weight ?? 0), 0) /
        withWeight.length
      : null;
    const unit = (withWeight[0]?.weightUnit ?? "lb") as LoadUnit;
    return {
      sets: sets.length || null,
      reps: avgReps != null ? Math.round(avgReps * 10) / 10 : null,
      load: avgLoad != null ? Math.round(avgLoad * 10) / 10 : null,
      loadUnit: avgLoad != null ? unit : null,
      durationMinutes: null,
    };
  }
  if (soft) {
    return {
      durationMinutes: secondsToMinutes(soft.durationSeconds),
      intensity: soft.intensity,
    };
  }
  return {};
}

function secondsToMinutes(seconds: number | null | undefined) {
  return seconds != null ? Math.round((seconds / 60) * 10) / 10 : null;
}

function summarizeActual(
  bundle: NonNullable<ReturnType<typeof getWorkoutBundle>>,
) {
  const { workout, strength, run, cycle, walk, swim, soft, golf, circuits } = bundle;
  const lines: string[] = [
    `${workoutTypeLabel(workout.type)} · ${workout.startedAt}`,
  ];
  if (workout.location) lines.push(`Location: ${workout.location}`);
  if (workout.notes) lines.push(`Notes: ${workout.notes}`);

  if (strength) {
    for (const ex of strength) {
      const sets = ex.sets
        .map(
          (s) =>
            `${s.reps}${s.weight != null ? `@${s.weight}${s.weightUnit}` : ""}`,
        )
        .join(", ");
      const rest =
        ex.restSeconds != null ? ` rest ${formatRestSeconds(ex.restSeconds)}` : "";
      lines.push(`${ex.section}: ${ex.name} — ${sets}${rest}`);
    }
  }
  if (run) {
    lines.push(
      `Run: ${formatMiles(run.distanceMiles, "?")} · ${run.durationSeconds ?? "?"}s · ${run.runType ?? "?"}`,
    );
  }
  if (walk) {
    lines.push(
      `Walk: ${formatMiles(walk.distanceMiles, "?")} · ${walk.durationSeconds ?? "?"}s`,
    );
  }
  if (cycle) {
    lines.push(
      `Cycle: ${formatMiles(cycle.distanceMiles, "?")} · ${cycle.durationSeconds ?? "?"}s · ${cycle.cycleType ?? "?"}`,
    );
  }
  if (swim) {
    lines.push(
      `Swim: ${swim.distanceMeters != null ? `${swim.distanceMeters} m` : "?"} · ${swim.durationSeconds ?? "?"}s`,
    );
  }
  if (golf) {
    lines.push(
      `Golf: ${golf.courseName} · ${golf.totalScore ?? "?"} strokes`,
    );
  }
  for (const circuit of circuits) {
    lines.push(
      `Circuit${circuit.name ? ` "${circuit.name}"` : ""}: ${describeCircuit({
        stationCount: circuit.exercises.length,
        rounds: circuit.rounds,
        workSeconds: circuit.workSeconds,
        restSeconds: circuit.restSeconds,
        roundRestSeconds: circuit.roundRestSeconds,
      })}${
        circuit.roundsCompleted != null ? ` · ${circuit.roundsCompleted} rounds finished` : ""
      } · ${circuit.durationSeconds ?? "?"}s`,
    );
    for (const ex of circuit.exercises) {
      const total = stationTotalReps(parseRepsJson(ex.repsJson));
      lines.push(
        `  ${ex.name}${ex.weight != null ? ` @${ex.weight}${ex.weightUnit}` : ""}${
          total != null ? ` — ${total} reps` : ""
        }`,
      );
    }
  }
  if (soft) {
    lines.push(
      `${soft.activityName ?? workout.type}: ${soft.durationSeconds ?? "?"}s · ${soft.intensity ?? "?"}`,
    );
  }
  return lines.join("\n");
}
