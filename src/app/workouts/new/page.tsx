import Link from "next/link";
import { listCustomWorkoutTypes } from "@/lib/custom-workout-types";

const builtInTypes = [
  { href: "/workouts/new/strength", label: "Strength", detail: "Sets, reps, weight, and setup notes" },
  { href: "/workouts/new/run", label: "Run", detail: "Distance, pace, shoes, and run type" },
  { href: "/workouts/new/cycle", label: "Ride", detail: "Distance, duration, elevation, and power" },
  { href: "/workouts/new/walk", label: "Walk", detail: "Distance, steps, terrain, and shoes" },
  { href: "/workouts/new/calisthenics", label: "Calisthenics", detail: "Bodyweight exercises, sets, and reps" },
  { href: "/workouts/new/circuit", label: "Circuit", detail: "Stations on an on/off clock, with a live interval timer" },
  { href: "/workouts/new/golf", label: "Golf", detail: "Full scorecard: score, putts, fairways, and greens" },
  { href: "/workouts/new/soft", label: "Mobility or other", detail: "A flexible log for yoga, PT, and sports" },
] as const;

export const dynamic = "force-dynamic";

export default function NewWorkoutPage() {
  const customTypes = listCustomWorkoutTypes();
  return (
    <div className="space-y-6">
      <header className="page-header flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Quick action</p>
          <h1>What did you do?</h1>
          <p className="page-sub">Choose an activity type to open the right logger.</p>
        </div>
        <Link href="/workouts" className="btn btn-ghost btn-sm">Cancel</Link>
      </header>

      <section className="card-grid gap-3">
        {builtInTypes.map((type) => (
          <Link key={type.href} href={type.href} className="panel panel-raised p-4 transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--surface-hover)]">
            <h2 className="font-medium">{type.label}</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{type.detail}</p>
          </Link>
        ))}
      </section>

      {customTypes.length ? (
        <section>
          <h2 className="mb-3 text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">Your exercise types</h2>
          <div className="flex flex-wrap gap-2">
            {customTypes.map((type) => (
              <Link key={type.slug} href={`/workouts/new/custom/${type.slug}`} className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm hover:border-[var(--accent)]">{type.name}</Link>
            ))}
          </div>
        </section>
      ) : null}

      <p className="border-t border-[var(--border)] pt-4 text-xs text-[var(--muted)]">
        Missing an activity? <Link href="/workouts/types" className="text-[var(--accent)]">Add an exercise type</Link>
      </p>
    </div>
  );
}
