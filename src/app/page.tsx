import Link from "next/link";
import { PlanMatchStrip } from "@/components/plan-match-strip";
import { ActivitySummaryCard } from "@/components/activity-summary-card";
import { listActivitySummaries } from "@/lib/activity-history";
import { listAuditEvents, recordAuditEvent } from "@/lib/audit";
import { listGoals } from "@/lib/goals";
import { listCalendarSessions, listPlans } from "@/lib/plans";
import { latestSleepSession } from "@/lib/sleep";
import { latestSteps } from "@/lib/steps";
import { latestWeighIn } from "@/lib/weigh-ins";

export const dynamic = "force-dynamic";

function todayLocal() {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function ensureBootEvent() {
  if (!listAuditEvents(5).some((event) => event.action === "app.boot")) {
    recordAuditEvent({
      action: "app.boot",
      entityType: "system",
      entityId: "praxis",
      summary: "Exercise OS local database ready",
    });
  }
}

function logHref(session: ReturnType<typeof listCalendarSessions>[number]) {
  const suffix = `planSessionId=${session.id}`;
  if (session.activityType === "strength") return `/workouts/new/strength?${suffix}`;
  if (session.activityType === "run") return `/workouts/new/run?${suffix}`;
  if (session.activityType === "cycle") return `/workouts/new/cycle?${suffix}`;
  if (session.activityType === "walk") return `/workouts/new/walk?${suffix}`;
  if (session.activityType === "calisthenics") return `/workouts/new/calisthenics?${suffix}`;
  return `/workouts/new/soft?type=${encodeURIComponent(session.activityType)}&${suffix}`;
}

export default function HomePage() {
  ensureBootEvent();
  const today = todayLocal();
  const sessions = listCalendarSessions(today, today);
  const goals = listGoals("active");
  const activePlans = listPlans().filter((plan) => plan.status === "active");
  const recentActivities = listActivitySummaries().slice(0, 3);
  const steps = latestSteps();
  const sleep = latestSleepSession();
  const weighIn = latestWeighIn();
  const dateLabel = new Date(`${today}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="space-y-8">
      <header className="page-header">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">{dateLabel}</p>
        <h1>Today</h1>
      </header>
      <PlanMatchStrip />

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium">On your schedule</h2>
          <Link href="/calendar" className="text-action text-xs">Open calendar</Link>
        </div>
        {sessions.length ? (
          <div className="card-grid gap-3">
            {sessions.map((session) => (
              <article key={session.id} className="panel border-[var(--accent)]/35 bg-[var(--accent-muted)] p-5">
                <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--accent)]">{session.activityType}</p>
                <h3 className="mt-2 text-lg font-semibold">{session.title}</h3>
                <p className="mt-1 text-sm text-[var(--muted)]">{session.goalName} · {session.planName}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {session.linkedWorkoutId ? (
                    <Link href={`/plans/sessions/${session.id}/compare`} className="btn btn-primary">Review actual</Link>
                  ) : (
                    <Link href={logHref(session)} className="btn btn-primary">Log this session</Link>
                  )}
                  <Link href={`/plans/${session.planId}`} className="btn btn-ghost">View plan</Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="panel border-dashed px-6 py-8">
            <h3 className="font-medium">Nothing scheduled today</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">Log something you did, or look ahead on the calendar.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/workouts/new" className="btn btn-primary">Log an activity</Link>
              <Link href="/calendar" className="btn btn-ghost">View calendar</Link>
            </div>
          </div>
        )}
      </section>

      <section className="section-rule">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium">Current signals</h2>
          <Link href="/health" className="text-action text-xs">Health overview</Link>
        </div>
        <div className="tile-grid gap-3">
          <Link href="/steps" className="panel p-4">
            <p className="text-xs text-[var(--muted)]">Steps</p>
            <p className="mt-2 text-xl font-semibold">{steps?.steps?.toLocaleString() ?? "—"}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{steps?.date ?? "No recent data"}</p>
          </Link>
          <Link href="/sleep" className="panel p-4">
            <p className="text-xs text-[var(--muted)]">Sleep</p>
            <p className="mt-2 text-xl font-semibold">{sleep?.durationSeconds != null ? `${(sleep.durationSeconds / 3600).toFixed(1)}h` : "—"}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{sleep?.nightOf ?? "No recent data"}</p>
          </Link>
          <Link href="/weigh-ins" className="panel p-4">
            <p className="text-xs text-[var(--muted)]">Weight</p>
            <p className="mt-2 text-xl font-semibold">{weighIn?.weightLb != null ? `${weighIn.weightLb} lb` : "—"}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{weighIn?.measuredAt ?? "No recent data"}</p>
          </Link>
        </div>
      </section>

      <div className="section-rule grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(16rem,0.7fr)]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium">Recent activity</h2>
            <Link href="/workouts" className="text-action text-xs">Open logbook</Link>
          </div>
          {recentActivities.length ? (
            <div className="space-y-3">{recentActivities.map((activity) => <ActivitySummaryCard key={activity.id} activity={activity} href={`/workouts/${activity.id}`} />)}</div>
          ) : (
            <p className="panel p-5 text-sm text-[var(--muted)]">Your latest completed activities will appear here.</p>
          )}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-medium">Active goals</h2>
            <Link href="/goals" className="text-action text-xs">All goals</Link>
          </div>
          <div className="panel divide-y divide-[var(--border)]">
            {goals.length ? goals.slice(0, 4).map((goal) => {
              const plans = activePlans.filter((plan) => plan.goalId === goal.id);
              return (
                <div key={goal.id} className="px-4 py-3">
                  <Link href={`/goals/${goal.id}`} className="text-sm font-medium hover:text-[var(--accent)]">
                    {goal.name}
                  </Link>
                  <p className="mt-1 text-xs capitalize text-[var(--muted)]">
                    {goal.kind.replaceAll("_", " ")}
                    {goal.endDate ? ` · ${goal.endDate}` : ""}
                  </p>
                  {plans.length ? (
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {plans.map((plan, index) => (
                        <span key={plan.id}>
                          {index > 0 ? " · " : null}
                          <Link href={`/plans/${plan.id}`} className="text-action">
                            {plan.name}
                          </Link>
                        </span>
                      ))}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-[var(--muted)]">No active plan</p>
                  )}
                </div>
              );
            }) : <p className="p-5 text-sm text-[var(--muted)]">No active goals. <Link href="/goals/new" className="text-action">Add one</Link></p>}
          </div>
        </section>
      </div>
    </div>
  );
}
