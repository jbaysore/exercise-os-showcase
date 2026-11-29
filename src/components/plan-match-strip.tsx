import Link from "next/link";
import {
  confirmPlanMatchAction,
  dismissPlanMatchAction,
} from "@/lib/actions";
import { pendingMatches } from "@/lib/plan-matching";
import { workoutTypeLabel } from "@/lib/workouts";
import type { WorkoutType } from "@/lib/db/schema";

function amount(miles: number | null, minutes: number | null) {
  if (miles != null) return `${Math.round(miles * 10) / 10} mi`;
  if (minutes != null) return `${Math.round(minutes)} min`;
  return null;
}

/**
 * Logged workouts that look like they complete a planned session but were
 * not linked automatically — two candidates, or only an unplaced one. One
 * click confirms; nothing links without it.
 */
export function PlanMatchStrip({ planId }: { planId?: number }) {
  const pending = pendingMatches({ planId });
  if (!pending.length) return null;
  return (
    <section className="panel space-y-3 p-4">
      <h2 className="text-sm font-medium">Match workouts to the plan</h2>
      <ul className="divide-y divide-[var(--border)]">
        {pending.map(({ workout, candidates }) => {
          const best = candidates[0];
          const size = amount(workout.miles, workout.minutes);
          return (
            <li key={workout.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2 text-sm">
              <span>
                <Link href={`/workouts/${workout.id}`} className="text-action">
                  {workoutTypeLabel(workout.type as WorkoutType)} {workout.date}
                  {size ? ` · ${size}` : ""}
                </Link>
                <span className="text-[var(--muted)]"> looks like </span>
                <span className="font-medium">{best.title}</span>
                <span className="text-[var(--muted)]">
                  {best.kind === "same_week" ? " (unplaced this week)" : " (planned that day)"}
                </span>
              </span>
              <form action={confirmPlanMatchAction} className="flex items-center gap-2">
                <input type="hidden" name="workoutId" value={workout.id} />
                <input type="hidden" name="sessionId" value={best.sessionId} />
                {best.kind === "same_week" ? (
                  <label className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
                    <input type="checkbox" name="pinToDay" value="1" defaultChecked />
                    pin to {workout.date.slice(5)}
                  </label>
                ) : null}
                <button type="submit" className="btn btn-primary btn-sm">
                  Link
                </button>
              </form>
              <form action={dismissPlanMatchAction}>
                <input type="hidden" name="workoutId" value={workout.id} />
                <input type="hidden" name="sessionId" value={best.sessionId} />
                {planId != null ? <input type="hidden" name="planId" value={planId} /> : null}
                <button type="submit" className="btn btn-ghost btn-sm">
                  Not this
                </button>
              </form>
              {candidates.length > 1 ? (
                <span className="text-xs text-[var(--muted)]">
                  also: {candidates.slice(1).map((c) => c.title).join(", ")}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
