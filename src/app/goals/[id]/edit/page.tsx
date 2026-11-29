import Link from "next/link";
import { notFound } from "next/navigation";
import { GoalEditForm } from "@/components/goal-edit-form";
import { getGoal, parseGoalFields } from "@/lib/goals";

export const dynamic = "force-dynamic";

export default async function EditGoalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const goal = getGoal(id);
  if (!goal) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <Link
          href={`/goals/${goal.id}`}
          className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]"
        >
          ← {goal.name}
        </Link>
        <h1 className="mt-6 text-2xl font-semibold tracking-tight">Edit goal</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Change the outcome, its window, or the details behind it. History,
          plans, and progress checks stay attached.
        </p>
      </header>
      <GoalEditForm goal={goal} fields={parseGoalFields(goal)} />
    </div>
  );
}
