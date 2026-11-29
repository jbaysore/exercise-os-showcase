import Link from "next/link";
import { notFound } from "next/navigation";
import { PlanModeSwitch } from "@/components/plan-mode-switch";
import { PlanMatchStrip } from "@/components/plan-match-strip";
import { PlanSessionRow } from "@/components/plan-session-row";
import { PlanSettingsDialog } from "@/components/plan-settings-dialog";
import { PlanWeekGrid } from "@/components/plan-week-grid";
import { actualRunMilesByWeek, getPlanPageData } from "@/lib/plans";
import {
  dominantPhase,
  formatWeekRange,
  formatWeekVolume,
} from "@/lib/plan-weeks";
import { PlanProgressionChart } from "@/components/plan-progression-chart";
import { progressionFlags, type ProgressionWeek } from "@/lib/plan-progression";
import { todayLocal } from "@/lib/daily-window";
import { activityReturnLabel, safeActivityReturnTo } from "@/lib/activity-return";

export const dynamic = "force-dynamic";

export default async function PlanDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; returnTo?: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const data = getPlanPageData(id);
  if (!data) notFound();

  const {
    plan,
    goal,
    weeks,
    summary,
    paceZones,
    adherence,
    activityOptions,
    archived,
  } = data;
  const query = await searchParams;
  const view = query.view === "grid" ? "grid" : "list";
  const returnTo = safeActivityReturnTo(query.returnTo, "");
  const actualMiles = weeks.length
    ? actualRunMilesByWeek(weeks[0].weekStart, weeks[weeks.length - 1].weekStart)
    : new Map<string, number>();
  const progression: ProgressionWeek[] = weeks.map((week) => ({
    weekNumber: week.weekNumber,
    weekStart: week.weekStart,
    phase: dominantPhase(week.sessions),
    plannedMiles: week.plannedMilesIncomplete ? null : week.plannedMiles,
    actualMiles: actualMiles.get(week.weekStart) ?? null,
    longRunMiles: week.longRunMiles,
    hardCount: week.hardCount,
    isAnchorWeek: week.isAnchorWeek,
    isPast: week.isPast,
    isCurrent: week.isCurrent,
  }));
  const goalHref = `/goals/${plan.goalId}`;
  const progressHref = `${goalHref}#measurements`;

  return (
    <div className="space-y-8">
      <header className="page-header">
        {returnTo ? <Link href={returnTo} className="text-action mb-3 block text-xs">{activityReturnLabel(returnTo)}</Link> : null}
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/plans" className="hover:text-[var(--foreground)]">
            Plans
          </Link>
          {archived ? " · Archived" : ""}
        </p>
        <h1>{plan.name}</h1>
        <p className="page-sub">
          Goal:{" "}
          <Link href={goalHref} className="text-action">
            {goal?.name ?? plan.goalId}
          </Link>
          {goal?.endDate ? ` · goal ends ${goal.endDate}` : ""}
          {plan.blockEndDate ? ` · block ends ${plan.blockEndDate}` : ""}
          {summary.sessionCount
            ? ` · ${summary.sessionCount} session${summary.sessionCount === 1 ? "" : "s"}`
            : ""}
          {adherence ? ` · ${adherence} adherence` : ""}
        </p>
        {plan.notes ? (
          <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted)]">
            {plan.notes}
          </p>
        ) : null}
        {summary.sessionCount && summary.firstDate && summary.lastDate ? (
          <p className="mt-2 text-sm text-[var(--muted)]">
            {summary.firstDate} → {summary.lastDate}
            {" · "}
            {summary.weekCount} week{summary.weekCount === 1 ? "" : "s"} ·{" "}
            {summary.completedCount} done
          </p>
        ) : null}
        <div className="mt-4 toolbar">
          <PlanModeSwitch planId={plan.id} current="schedule" />
          <PlanSettingsDialog
            planId={plan.id}
            name={plan.name}
            notes={plan.notes}
            archived={archived}
            sessionCount={summary.sessionCount}
          />
          <Link href={progressHref} className="btn btn-ghost btn-sm">
            Measurements
          </Link>
        </div>
      </header>

      <PlanMatchStrip planId={plan.id} />

      {progression.length > 1 ? (
        <PlanProgressionChart weeks={progression} flags={progressionFlags(progression)} />
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="week-heading">Schedule</h2>
        <div className="segment-track">
          <Link
            href={`/plans/${plan.id}`}
            aria-current={view === "list" ? "page" : undefined}
            className={view === "list" ? "segment-active" : undefined}
          >
            List
          </Link>
          <Link
            href={`/plans/${plan.id}?view=grid`}
            aria-current={view === "grid" ? "page" : undefined}
            className={view === "grid" ? "segment-active" : undefined}
          >
            Week grid
          </Link>
        </div>
      </div>

      {weeks.length ? (
        <div className="space-y-4">
          {weeks.map((week) => {
            const volume = formatWeekVolume(week);
            const header = (
              <>
                {week.weekNumber != null ? (
                  <>
                    <span className="week-kicker block">
                      Week {week.weekNumber}
                      {week.isAnchorWeek ? " · final week" : ""}
                      {week.isCurrent ? " · this week" : ""}
                    </span>
                    <span className="week-heading">
                      {formatWeekRange(week.weekStart, week.weekEnd)}
                    </span>
                  </>
                ) : (
                  <span className="week-heading">
                    {formatWeekRange(week.weekStart, week.weekEnd)}
                  </span>
                )}
                <span className="block font-sans text-sm font-normal text-[var(--muted)]">
                  {week.sessionCount} session
                  {week.sessionCount === 1 ? "" : "s"} · {week.completedCount}{" "}
                  done
                  {week.unplacedCount
                    ? ` · ${week.unplacedCount} unplaced`
                    : ""}
                  {volume ? ` · ${volume}` : ""}
                </span>
              </>
            );

            const body =
              view === "grid" ? (
                <PlanWeekGrid
                  weekStart={week.weekStart}
                  sessions={week.sessions}
                  activityOptions={activityOptions}
                  today={todayLocal()}
                  paceZones={paceZones}
                />
              ) : (
                <ul className="panel divide-y divide-[var(--border)]">
                  {week.sessions.map((row) => {
                    const { linkedWorkoutId, checkResultId, ...session } = row;
                    return (
                      <PlanSessionRow
                        key={session.id}
                        session={session}
                        planId={plan.id}
                        activityOptions={activityOptions}
                        linkedWorkoutId={linkedWorkoutId ?? null}
                        checkResultId={checkResultId ?? null}
                        progressHref={progressHref}
                        paceZones={paceZones}
                      />
                    );
                  })}
                </ul>
              );

            if (week.isPast) {
              return (
                <details key={week.weekStart} className="space-y-2">
                  <summary className="cursor-pointer">{header}</summary>
                  <div className="mt-2">{body}</div>
                </details>
              );
            }

            return (
              <section key={week.weekStart} className="space-y-2">
                <h3>{header}</h3>
                {body}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="panel border-dashed px-6 py-12 text-center">
          <h2 className="font-medium">No sessions yet</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Build the schedule to add training days.
          </p>
          <Link
            href={`/plans/${plan.id}/build`}
            className="btn btn-primary mt-4"
          >
            Build schedule
          </Link>
        </div>
      )}
    </div>
  );
}
