import {
  addGoalTargetAction,
  removeGoalTargetAction,
  setGoalStatusAction,
} from "@/lib/actions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProgressCheckPanel } from "@/components/progress-check-panel";
import { formatCompletionRate } from "@/lib/adherence";
import {
  getGoal,
  listGoalTargets,
  parseGoalFields,
} from "@/lib/goals";
import {
  fieldsForKind,
  primaryFields,
  tierLabel,
  unitFieldFor,
} from "@/lib/goal-fields";
import {
  goalPriorityLabels,
  type GoalKind,
  type GoalPriority,
} from "@/lib/db/schema";
import { listPlans } from "@/lib/plans";
import { listProgressChecks, listRetestsForGoal } from "@/lib/progress-checks";
import { activityReturnLabel, safeActivityReturnTo, withActivityReturnTo } from "@/lib/activity-return";

export const dynamic = "force-dynamic";

function priorityClass(priority: string) {
  return priority === "high" ? "text-[var(--accent)]" : undefined;
}

export default async function GoalHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const goal = getGoal(id);
  if (!goal) notFound();

  const fields = parseGoalFields(goal);
  const defs = fieldsForKind(goal.kind as GoalKind);
  const targets = listGoalTargets(goal.id);
  const plans = listPlans().filter((plan) => plan.goalId === goal.id);
  const activePlans = plans.filter((plan) => plan.status === "active");
  const archivedPlans = plans.filter((plan) => plan.status === "archived");
  const checks = listProgressChecks(goal.id);
  const retests = listRetestsForGoal(goal.id);
  const calendarReturn = safeActivityReturnTo((await searchParams).returnTo, "");
  const returnTo = calendarReturn ? withActivityReturnTo(`/goals/${goal.id}`, calendarReturn) : `/goals/${goal.id}`;

  return (
    <div className="space-y-8">
      <header className="page-header">
        {calendarReturn ? <Link href={calendarReturn} className="text-action mb-3 block text-xs">{activityReturnLabel(calendarReturn)}</Link> : null}
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/goals" className="hover:text-[var(--foreground)]">
            Goals
          </Link>
        </p>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1>{goal.name}</h1>
            <p className="page-sub">
              <span className="capitalize">
                {goal.kind.replaceAll("_", " ")}
              </span>
              {" · "}
              <span className={priorityClass(goal.priority)}>
                {goalPriorityLabels[goal.priority as GoalPriority] ??
                  goal.priority}{" "}
                priority
              </span>
              {` · ${goal.status}`}
              {goal.startDate ? ` · ${goal.startDate}` : ""}
              {goal.endDate ? ` → ${goal.endDate}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/goals/${goal.id}/edit`} className="btn btn-ghost">
              Edit
            </Link>
            <GoalStatusActions id={goal.id} status={goal.status} />
          </div>
        </div>
        <ul className="mt-3 space-y-0.5 text-sm text-[var(--muted)]">
          {primaryFields(defs).map((d) => {
            const value = fields[d.key];
            if (value == null || String(value) === "") return null;
            const unitDef = unitFieldFor(defs, d.key);
            const unit = unitDef ? fields[unitDef.key] : null;
            return (
              <li key={d.key}>
                {d.label}: {String(value)}
                {unit ? ` ${String(unit)}` : ""}
              </li>
            );
          })}
        </ul>
        {goal.notes ? (
          <p className="mt-3 whitespace-pre-wrap text-sm text-[var(--muted)]">
            {goal.notes}
          </p>
        ) : null}
        {!goal.startDate || !goal.endDate ? (
          <p className="mt-3 text-xs text-[var(--muted)]">
            This goal has no{" "}
            {goal.startDate ? "end" : goal.endDate ? "start" : "start or end"}{" "}
            date, so measurements can show progress from your baseline but
            cannot say whether you are ahead or behind schedule.{" "}
            <Link href={`/goals/${goal.id}/edit`} className="text-action">
              Add one
            </Link>
            .
          </p>
        ) : null}
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Targets</h2>
        <p className="text-sm text-[var(--muted)]">
          Ranked outcomes for this goal. A is the primary target; later letters
          are fallbacks if A slips.
        </p>
        {targets.length ? (
          <ul className="panel divide-y divide-[var(--border)]">
            {targets.map((t) => (
              <li
                key={t.id}
                className="flex items-center gap-2 px-4 py-3 text-sm"
              >
                <span
                  className={
                    t.tier === 0
                      ? "w-5 shrink-0 font-medium text-[var(--accent)]"
                      : "w-5 shrink-0 text-[var(--muted)]"
                  }
                >
                  {tierLabel(t.tier)}
                </span>
                <span className="flex-1">{t.description}</span>
                <form action={removeGoalTargetAction}>
                  <input type="hidden" name="id" value={t.id} />
                  <button
                    type="submit"
                    className="btn btn-danger btn-sm"
                    aria-label="Remove target"
                  >
                    ×
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-[var(--muted)]">
            No targets yet — add target A below.
          </p>
        )}
        <form action={addGoalTargetAction} className="flex items-center gap-2">
          <input type="hidden" name="goalId" value={goal.id} />
          <span className="w-5 shrink-0 text-xs font-medium text-[var(--muted)]">
            {tierLabel(targets.length)}
          </span>
          <input
            required
            name="description"
            placeholder="Add a target"
            className="w-56 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm"
          />
          <button type="submit" className="btn btn-ghost btn-sm">
            Add
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-medium">Plans</h2>
          {goal.status === "active" ? (
            <Link
              href={`/plans/new?goalId=${goal.id}`}
              className="btn btn-ghost btn-sm"
            >
              + Plan for this goal
            </Link>
          ) : null}
        </div>
        {activePlans.length ? (
          <ul className="panel divide-y divide-[var(--border)]">
            {activePlans.map((plan) => (
              <PlanHubRow key={plan.id} plan={plan} />
            ))}
          </ul>
        ) : (
          <div className="panel border-dashed px-6 py-8">
            <p className="text-sm text-[var(--muted)]">
              No active plan yet. A plan is the schedule that works toward this
              goal.
            </p>
            {goal.status === "active" ? (
              <Link
                href={`/plans/new?goalId=${goal.id}`}
                className="btn btn-primary mt-4"
              >
                Create a plan
              </Link>
            ) : null}
          </div>
        )}
        {archivedPlans.length ? (
          <details>
            <summary className="btn btn-ghost btn-sm inline-flex cursor-pointer list-none">
              Archived · {archivedPlans.length}
            </summary>
            <ul className="panel mt-3 divide-y divide-[var(--border)]">
              {archivedPlans.map((plan) => (
                <PlanHubRow key={plan.id} plan={plan} />
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <div id="measurements">
        <ProgressCheckPanel
          goalId={goal.id}
          goalWindow={{ startDate: goal.startDate, endDate: goal.endDate }}
          checks={checks}
          returnTo={returnTo}
          retests={retests}
        />
      </div>
    </div>
  );
}

function PlanHubRow({
  plan,
}: {
  plan: ReturnType<typeof listPlans>[number];
}) {
  const adherence = formatCompletionRate(plan.adherenceRate);
  return (
    <li>
      <Link
        href={`/plans/${plan.id}`}
        className="flex items-baseline justify-between gap-2 px-4 py-3 hover:bg-[var(--surface-hover)]"
      >
        <div>
          <p className="text-sm font-medium">{plan.name}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {plan.sessionCount
              ? `${plan.sessionCount} session${plan.sessionCount === 1 ? "" : "s"}`
              : "No sessions yet"}
            {plan.nextSessionDate
              ? ` · next ${plan.nextSessionDate}${
                  plan.nextSessionTitle ? ` (${plan.nextSessionTitle})` : ""
                }`
              : ""}
            {adherence ? ` · ${adherence} adherence` : ""}
          </p>
        </div>
        <span className="text-xs text-[var(--accent)]">
          {plan.status === "archived" ? "Archived" : "Open"}
        </span>
      </Link>
    </li>
  );
}

function GoalStatusActions({ id, status }: { id: number; status: string }) {
  return (
    <>
      {status === "active" ? (
        <>
          <form action={setGoalStatusAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value="completed" />
            <button type="submit" className="btn btn-ghost">
              Complete
            </button>
          </form>
          <form action={setGoalStatusAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value="paused" />
            <button type="submit" className="btn btn-ghost">
              Pause
            </button>
          </form>
          <form action={setGoalStatusAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value="abandoned" />
            <button type="submit" className="btn btn-ghost">
              Abandon
            </button>
          </form>
        </>
      ) : null}
      {status === "paused" ? (
        <>
          <form action={setGoalStatusAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value="active" />
            <button type="submit" className="btn btn-primary">
              Activate
            </button>
          </form>
          <form action={setGoalStatusAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value="completed" />
            <button type="submit" className="btn btn-ghost">
              Complete
            </button>
          </form>
          <form action={setGoalStatusAction}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value="abandoned" />
            <button type="submit" className="btn btn-ghost">
              Abandon
            </button>
          </form>
        </>
      ) : null}
      {status === "completed" || status === "abandoned" ? (
        <form action={setGoalStatusAction}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="status" value="active" />
          <button type="submit" className="btn btn-primary">
            Activate
          </button>
        </form>
      ) : null}
    </>
  );
}
