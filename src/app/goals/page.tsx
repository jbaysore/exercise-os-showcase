import Link from "next/link";
import { listGoals } from "@/lib/goals";
import {
  goalPriorityLabels,
  type GoalPriority,
} from "@/lib/db/schema";
import { checksByGoal } from "@/lib/progress-checks";
import { formatDelta, formatValue } from "@/lib/progress";
import { listPlans } from "@/lib/plans";

export const dynamic = "force-dynamic";

const filters = [
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
  { id: "done", label: "Done" },
] as const;

type FilterId = (typeof filters)[number]["id"];

function matchesFilter(status: string, filter: FilterId) {
  if (filter === "active") return status === "active";
  if (filter === "paused") return status === "paused";
  return status === "completed" || status === "abandoned";
}

function priorityClass(priority: string) {
  return priority === "high" ? "text-[var(--accent)]" : undefined;
}

export default async function GoalsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const raw = (await searchParams).status;
  const filter: FilterId =
    raw === "paused" || raw === "done" ? raw : "active";
  const goals = listGoals().filter((g) => matchesFilter(g.status, filter));
  const allPlans = listPlans();
  const progressByGoal = checksByGoal(goals.map((g) => g.id));

  return (
    <div className="space-y-8">
      <header className="page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            Goals
          </p>
          <h1>Goals</h1>
          <p className="page-sub">
            The outcomes your schedule and plans are working toward.
          </p>
        </div>
        <Link href="/goals/new" className="btn btn-primary">
          + Add goal
        </Link>
      </header>

      <nav aria-label="Goal status" className="toolbar !gap-2 !py-1.5">
        <div className="segment-track">
          {filters.map((item) => {
            const href = item.id === "active" ? "/goals" : `/goals?status=${item.id}`;
            const active = filter === item.id;
            return (
              <Link
                key={item.id}
                href={href}
                aria-current={active ? "page" : undefined}
                className={active ? "segment-active" : undefined}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>

      {goals.length ? (
        <ul className="panel divide-y divide-[var(--border)]">
          {goals.map((g) => {
            const checks = progressByGoal.get(g.id) ?? [];
            const plans = allPlans.filter(
              (plan) => plan.goalId === g.id && plan.status === "active",
            );
            return (
              <li key={g.id}>
                <Link
                  href={`/goals/${g.id}`}
                  className="block px-4 py-3 hover:bg-[var(--surface-hover)]"
                >
                  <p className="text-sm font-medium">
                    {g.name}{" "}
                    <span className="capitalize text-[var(--muted)]">
                      · {g.kind.replaceAll("_", " ")}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    <span className={priorityClass(g.priority)}>
                      {goalPriorityLabels[g.priority as GoalPriority] ??
                        g.priority}{" "}
                      priority
                    </span>
                    {` · ${g.status}`}
                    {g.startDate ? ` · ${g.startDate}` : ""}
                    {g.endDate ? ` → ${g.endDate}` : ""}
                  </p>
                  {plans.length ? (
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      {plans.map((plan) => plan.name).join(" · ")}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      No active plan
                    </p>
                  )}
                  {checks.length ? (
                    <ul className="mt-2 space-y-0.5 text-xs text-[var(--muted)]">
                      {checks.map((c) => (
                        <li key={c.id}>
                          {c.name}:{" "}
                          {c.summary.latest ? (
                            <>
                              <span className="text-[var(--foreground)]">
                                {formatValue(c.summary.latest.value, c.unit)}
                              </span>
                              {c.summary.count > 1 &&
                              c.summary.changeFromBaseline != null
                                ? ` (${formatDelta(c.summary.changeFromBaseline, c.unit)} from baseline)`
                                : " (baseline)"}
                            </>
                          ) : (
                            "no results yet"
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="panel border-dashed px-6 py-12 text-center">
          <h2 className="font-medium">
            {filter === "active"
              ? "No active goals"
              : filter === "paused"
                ? "No paused goals"
                : "No completed or abandoned goals"}
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {filter === "active"
              ? "Create a goal, then attach a plan and scheduled sessions."
              : "Switch the filter to see other goals."}
          </p>
          {filter === "active" ? (
            <Link href="/goals/new" className="btn btn-primary mt-4">
              Create your first goal
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}
