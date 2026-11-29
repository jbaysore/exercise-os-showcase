import Link from "next/link";
import { notFound } from "next/navigation";
import { PlanBuildWizard } from "@/components/plan-build-wizard";
import { PaceZonesPanel } from "@/components/pace-zones-panel";
import { PlanBlockGrid, type BlockGridRow } from "@/components/plan-block-grid";
import {
  ANYTIME_COLUMN,
  cellKey,
  cellTextFor,
  columnDate,
  groupGridCells,
} from "@/lib/plan-block-grid";
import { parseGoalFields } from "@/lib/goals";
import { PlanBulkToolbar } from "@/components/plan-bulk-form";
import { PlanOutlineForm } from "@/components/plan-outline-form";
import { PlanSettingsDialog } from "@/components/plan-settings-dialog";
import { PlanWeekAddSlotForm } from "@/components/plan-week-add-slot-form";
import { PlanWeekGrid } from "@/components/plan-week-grid";
import { PlanWeekMixForm } from "@/components/plan-week-mix-form";
import { PlanWeekNav } from "@/components/plan-week-nav";
import { PlanWeekCopy } from "@/components/plan-week-copy";
import {
  PlanBuildWorkspace,
  PlanSelectToggle,
} from "@/components/plan-build-workspace";
import { PlanModeSwitch } from "@/components/plan-mode-switch";
import { getPlanPageData } from "@/lib/plans";
import {
  formatWeekRange,
  dominantPhase,
  formatWeekVolume,
  type PlanWeek,
} from "@/lib/plan-weeks";
import { builtInWeekTemplateKinds } from "@/lib/plan-templates";
import { defaultActivityTypeForGoalKind } from "@/lib/plan-activity-types";
import { listProgressChecks } from "@/lib/progress-checks";
import { todayLocal } from "@/lib/daily-window";
import type { PlanSession } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

function clampWeek(raw: string | undefined, count: number, fallback: number) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(count, Math.max(1, Math.floor(n)));
}

export default async function PlanBuildPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ week?: string; view?: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const data = getPlanPageData(id);
  if (!data) notFound();

  const {
    plan,
    goal,
    sessions,
    weeks,
    activityOptions,
    savedTemplates,
    thisWeek,
    archived,
    paceZones,
  } = data;
  const { week: weekRaw, view: viewRaw } = await searchParams;
  const blockView = viewRaw === "block";
  const buildPath = `/plans/${plan.id}/build`;
  const goalHref = `/goals/${plan.goalId}`;
  const progressHref = `${goalHref}#measurements`;
  const defaultActivityType = defaultActivityTypeForGoalKind(goal?.kind);
  const checks = listProgressChecks(plan.goalId).map((check) => ({
    id: check.id,
    name: check.name,
  }));
  const outlined = Boolean(plan.blockWeekCount && plan.blockEndDate);
  const hasRaceSession = sessions.some(
    (session) =>
      session.scheduledDate === (plan.blockEndDate ?? "") &&
      session.title.toLowerCase() === "race",
  );

  const weekCount = outlined ? plan.blockWeekCount! : weeks.length;
  const defaultWeek = outlined ? weekCount : Math.max(1, weeks.length);
  const focusedNumber =
    weekCount > 0 ? clampWeek(weekRaw, weekCount, defaultWeek) : 1;
  const focusedWeek: PlanWeek | undefined = outlined
    ? weeks.find((week) => week.weekNumber === focusedNumber)
    : weeks[focusedNumber - 1];
  const previousWeek: PlanWeek | undefined =
    focusedNumber > 1
      ? outlined
        ? weeks.find((week) => week.weekNumber === focusedNumber - 1)
        : weeks[focusedNumber - 2]
      : undefined;

  const wizard = (
    <PlanBuildWizard
      planId={plan.id}
      goalId={plan.goalId}
      returnTo={`${buildPath}?week=${focusedNumber}`}
      scheduleEndDate={plan.blockEndDate ?? goal?.endDate ?? null}
      defaultActivityType={defaultActivityType}
      activityOptions={activityOptions}
      savedTemplates={savedTemplates.map((template) => ({
        id: template.id,
        name: template.name,
      }))}
      builtInKinds={builtInWeekTemplateKinds}
      checks={checks}
      thisWeek={thisWeek}
      fromWeek={focusedWeek?.weekStart ?? weeks[0]?.weekStart ?? thisWeek}
      saveWeek={focusedWeek?.weekStart ?? weeks.at(-1)?.weekStart ?? thisWeek}
      quiet
    />
  );

  return (
    <div className="space-y-8">
      <header className="page-header">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/plans" className="hover:text-[var(--foreground)]">
            Plans
          </Link>
          {" · "}
          {plan.name}
          {archived ? " · Archived" : ""}
        </p>
        <h1>Build schedule</h1>
        <p className="page-sub">
          <Link href={goalHref} className="text-action">
            {goal?.name ?? `Goal ${plan.goalId}`}
          </Link>
        </p>
        <div className="mt-4 toolbar">
          <PlanModeSwitch planId={plan.id} current="build" />
          <PlanSettingsDialog
            planId={plan.id}
            name={plan.name}
            notes={plan.notes}
            archived={archived}
            sessionCount={sessions.length}
          />
        </div>
      </header>

      {outlined ? (
        <div className="text-sm text-[var(--muted)]">
          <p>
            {plan.blockWeekCount} weeks · block ends {plan.blockEndDate}
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer text-action">Edit outline</summary>
            <div className="mt-3">
              <PlanOutlineForm
                planId={plan.id}
                goalEndDate={goal?.endDate ?? null}
                blockEndDate={plan.blockEndDate}
                blockWeekCount={plan.blockWeekCount}
                hasRaceSession={hasRaceSession}
                embedded
              />
            </div>
          </details>
          {goal?.kind === "race" ? (
            <div className="mt-2">
              <PaceZonesPanel
                planId={plan.id}
                goalId={goal.id}
                goalFields={parseGoalFields(goal)}
                zones={paceZones}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <PlanOutlineForm
          planId={plan.id}
          goalEndDate={goal?.endDate ?? null}
          blockEndDate={plan.blockEndDate}
          blockWeekCount={plan.blockWeekCount}
          hasRaceSession={hasRaceSession}
        />
      )}

      {weeks.length ? (
        <div className="segment-track">
          <Link
            href={`${buildPath}?week=${focusedNumber}`}
            aria-current={!blockView ? "page" : undefined}
            className={!blockView ? "segment-active" : undefined}
          >
            Week
          </Link>
          <Link
            href={`${buildPath}?view=block`}
            aria-current={blockView ? "page" : undefined}
            className={blockView ? "segment-active" : undefined}
          >
            Whole block
          </Link>
        </div>
      ) : null}

      {blockView ? (
        <PlanBlockGrid
          key={`${plan.blockEndDate}:${plan.blockWeekCount}:${gridVersion(sessions)}`}
          planId={plan.id}
          rows={blockGridRows(weeks, sessions, outlined)}
          zones={paceZones}
          fallbackType={defaultActivityType}
        />
      ) : (
      <PlanBuildWorkspace
        advanced={wizard}
      >
      {focusedWeek ? (
        <section className="space-y-4">
          <PlanWeekNav
            buildPath={buildPath}
            weekNumber={focusedNumber}
            weekCount={weekCount}
            range={formatWeekRange(focusedWeek.weekStart, focusedWeek.weekEnd)}
            isAnchorWeek={focusedWeek.isAnchorWeek}
            isCurrent={focusedWeek.isCurrent}
            outlined={outlined}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-[var(--muted)]">
              {[
                formatWeekVolume(focusedWeek),
                focusedWeek.unplacedCount
                  ? `${focusedWeek.unplacedCount} unplaced`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="flex flex-wrap items-end gap-2">
              {previousWeek &&
              previousWeek.sessions.some((row) => !row.progressCheckId) ? (
                <PlanWeekCopy
                  planId={plan.id}
                  fromWeekStart={previousWeek.weekStart}
                  fromWeekNumber={focusedNumber - 1}
                  toWeekStart={focusedWeek.weekStart}
                  existingCount={
                    focusedWeek.sessions.filter((row) => !row.progressCheckId).length
                  }
                />
              ) : null}
              <PlanSelectToggle
                bulkToolbar={<PlanBulkToolbar planId={plan.id} />}
              />
            </div>
          </div>
          <PlanWeekGrid
            weekStart={focusedWeek.weekStart}
            sessions={
              focusedWeek.sessions as Array<
                PlanSession & {
                  linkedWorkoutId: number | null;
                  checkResultId: number | null;
                }
              >
            }
            activityOptions={activityOptions}
            today={todayLocal()}
            planId={plan.id}
            editable
            progressHref={progressHref}
            paceZones={paceZones}
            addFallbackType={defaultActivityType}
          />
          <PlanWeekAddSlotForm
            planId={plan.id}
            weekStart={focusedWeek.weekStart}
            defaultActivityType={defaultActivityType}
            paceZones={paceZones}
          />
        </section>
      ) : outlined ? (
        <p className="text-sm text-[var(--muted)]">That week is not in this block.</p>
      ) : (
        <p className="text-sm text-[var(--muted)]">
          Outline the block to get a week-by-week editor.
        </p>
      )}

      {outlined && plan.blockEndDate ? (
        <PlanWeekMixForm
          key={focusedNumber}
          planId={plan.id}
          blockWeekCount={plan.blockWeekCount!}
          anchorDate={plan.blockEndDate}
          defaultActivityType={defaultActivityType}
          paceZones={paceZones}
          embedded
        />
      ) : null}
      </PlanBuildWorkspace>
      )}
    </div>
  );
}

/** Changes whenever any session changes, so the grid resets after a save. */
function gridVersion(sessions: Array<{ id: number; updatedAt: string; sortOrder: number }>) {
  let hash = 5381;
  for (const s of sessions) {
    for (const ch of `${s.id}:${s.updatedAt}:${s.sortOrder};`) {
      hash = ((hash << 5) + hash + ch.charCodeAt(0)) | 0;
    }
  }
  return `${sessions.length}-${hash}`;
}

function blockGridRows(
  weeks: PlanWeek[],
  sessions: Parameters<typeof groupGridCells>[0],
  outlined: boolean,
): BlockGridRow[] {
  const cells = groupGridCells(sessions);
  return weeks.map((week, index) => {
    const keys = Array.from({ length: ANYTIME_COLUMN + 1 }, (_, c) =>
      cellKey(week.weekStart, columnDate(week.weekStart, c)),
    );
    const phase = dominantPhase(week.sessions);
    return {
      weekNumber: week.weekNumber,
      editWeek: week.weekNumber ?? (outlined ? null : index + 1),
      weekStart: week.weekStart,
      isAnchorWeek: week.isAnchorWeek,
      isCurrent: week.isCurrent,
      phase,
      cells: keys.map((key) => cellTextFor(cells.get(key) ?? [])),
      linked: keys.map(
        (key) => (cells.get(key) ?? []).filter((s) => s.linkedWorkoutId).length,
      ),
    };
  });
}
