import Link from "next/link";
import { createPlanAction } from "@/lib/actions";
import { listGoals } from "@/lib/goals";

export const dynamic = "force-dynamic";

export default async function NewPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ goalId?: string }>;
}) {
  const activeGoals = listGoals("active");
  const requested = Number((await searchParams).goalId);
  const defaultGoalId =
    Number.isFinite(requested) &&
    activeGoals.some((goal) => goal.id === requested)
      ? String(requested)
      : "";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header>
        <Link href="/plans" className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]">← Plans</Link>
        <p className="mt-6 text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Guided setup</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Create a plan</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Attach the plan to a goal now; you will add sessions next.</p>
      </header>

      {activeGoals.length ? (
        <form action={createPlanAction} className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Goal</span>
            <select required name="goalId" defaultValue={defaultGoalId} className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2">
              <option value="" disabled>Select goal</option>
              {activeGoals.map((goal) => <option key={goal.id} value={goal.id}>{goal.name}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Plan name</span>
            <input required name="name" className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2" placeholder="Build phase" />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="text-[var(--muted)]">Notes · optional</span>
            <textarea name="notes" rows={3} className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2" />
          </label>
          <div className="flex justify-end sm:col-span-2">
            <button type="submit" className="btn btn-primary">Create and add sessions</button>
          </div>
        </form>
      ) : (
        <div className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center">
          <p className="text-sm text-[var(--muted)]">A plan needs an active goal.</p>
          <Link href="/goals/new" className="mt-3 inline-block text-sm font-medium text-[var(--accent)]">Create a goal first</Link>
        </div>
      )}
    </div>
  );
}
