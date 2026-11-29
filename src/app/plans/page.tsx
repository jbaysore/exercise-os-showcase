import Link from "next/link";
import { formatCompletionRate } from "@/lib/adherence";
import { listGoals } from "@/lib/goals";
import { listPlans, type PlanListItem } from "@/lib/plans";

export const dynamic = "force-dynamic";

function PlanRow({
  plan,
  badge,
}: {
  plan: PlanListItem;
  badge: string;
}) {
  const adherence = formatCompletionRate(plan.adherenceRate);
  const range =
    plan.firstDate && plan.lastDate
      ? plan.firstDate === plan.lastDate
        ? plan.firstDate
        : `${plan.firstDate} → ${plan.lastDate}`
      : null;

  return (
    <li>
      <Link
        href={`/plans/${plan.id}`}
        className="flex items-baseline justify-between gap-2 px-4 py-3 hover:bg-[var(--surface-hover)]"
      >
        <div>
          <p className="text-sm font-medium">{plan.name}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {range ? range : "No sessions yet"}
            {plan.sessionCount
              ? ` · ${plan.sessionCount} session${plan.sessionCount === 1 ? "" : "s"}`
              : ""}
            {plan.nextSessionDate
              ? ` · next ${plan.nextSessionDate}${
                  plan.nextSessionTitle ? ` (${plan.nextSessionTitle})` : ""
                }`
              : ""}
            {adherence ? ` · ${adherence} adherence` : ""}
          </p>
        </div>
        <span className="text-xs text-[var(--accent)]">{badge}</span>
      </Link>
    </li>
  );
}

function groupByGoal(plans: PlanListItem[]) {
  const groups: {
    goalId: number;
    goalName: string;
    goalEndDate: string | null;
    plans: PlanListItem[];
  }[] = [];
  const indexByGoal = new Map<number, number>();
  for (const plan of plans) {
    const existing = indexByGoal.get(plan.goalId);
    if (existing != null) {
      groups[existing].plans.push(plan);
      continue;
    }
    indexByGoal.set(plan.goalId, groups.length);
    groups.push({
      goalId: plan.goalId,
      goalName: plan.goalName,
      goalEndDate: plan.goalEndDate,
      plans: [plan],
    });
  }
  return groups;
}

export default function PlansPage() {
  const goals = listGoals();
  const plans = listPlans();
  const active = plans.filter((p) => p.status === "active");
  const archived = plans.filter((p) => p.status === "archived");
  const activeGroups = groupByGoal(active).sort((a, b) => {
    const aGoal = goals.find((g) => g.id === a.goalId);
    const bGoal = goals.find((g) => g.id === b.goalId);
    const aRank = aGoal ? goals.indexOf(aGoal) : 999;
    const bRank = bGoal ? goals.indexOf(bGoal) : 999;
    return aRank - bRank;
  });
  const archivedGroups = groupByGoal(archived);

  return (
    <div className="space-y-8">
      <header className="page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            Plans
          </p>
          <h1>Plans</h1>
          <p className="page-sub">
            Training blocks attached to a goal. Each plan belongs to one goal.
          </p>
        </div>
        <Link href="/plans/new" className="btn btn-primary">
          + Add plan
        </Link>
      </header>

      {activeGroups.length ? (
        <div className="space-y-6">
          {activeGroups.map((group) => (
            <section key={group.goalId} className="space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-medium">
                  <Link href={`/goals/${group.goalId}`} className="hover:text-[var(--accent)]">
                    {group.goalName}
                  </Link>
                  {group.goalEndDate ? (
                    <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                      ends {group.goalEndDate}
                    </span>
                  ) : null}
                </h2>
                <Link
                  href={`/plans/new?goalId=${group.goalId}`}
                  className="btn btn-ghost btn-sm"
                >
                  + Plan
                </Link>
              </div>
              <ul className="panel divide-y divide-[var(--border)]">
                {group.plans.map((p) => (
                  <PlanRow key={p.id} plan={p} badge="Open" />
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="panel border-dashed px-6 py-12 text-center">
          <h2 className="font-medium">No active plans</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Create a goal first, then build its schedule.
          </p>
          <Link href="/plans/new" className="btn btn-primary mt-4">
            Create a plan
          </Link>
        </div>
      )}

      {archivedGroups.length ? (
        <details className="section-rule">
          <summary className="btn btn-ghost btn-sm inline-flex cursor-pointer list-none">
            Archived · {archived.length}
          </summary>
          <div className="mt-3 space-y-4">
            {archivedGroups.map((group) => (
              <section key={group.goalId} className="space-y-2">
                <h2 className="text-sm font-medium">
                  <Link href={`/goals/${group.goalId}`} className="hover:text-[var(--accent)]">
                    {group.goalName}
                  </Link>
                </h2>
                <ul className="panel divide-y divide-[var(--border)]">
                  {group.plans.map((p) => (
                    <PlanRow key={p.id} plan={p} badge="Archived" />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
