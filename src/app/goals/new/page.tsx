import Link from "next/link";
import { GoalCreateForm } from "@/components/goal-create-form";

export default function NewGoalPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <Link href="/goals" className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]">← Goals</Link>
        <p className="mt-6 text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Guided setup</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Create a goal</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">Define the outcome first. Plans and scheduled sessions come next.</p>
      </header>
      <GoalCreateForm />
    </div>
  );
}
