import Link from "next/link";
import { CustomWorkoutTypeForm } from "@/components/custom-workout-type-form";
import { setCustomWorkoutTypeArchivedAction } from "@/lib/actions";
import { listCustomWorkoutTypes } from "@/lib/custom-workout-types";
import { workoutTypes, type BuiltInWorkoutType } from "@/lib/db/schema";
import { customWorkoutTypeKey } from "@/lib/workout-type-keys";
import { workoutTypeLabel } from "@/lib/workouts";

export const dynamic = "force-dynamic";

const BUILT_IN_LOG_ROUTES: Partial<Record<BuiltInWorkoutType, string>> = {
  strength: "/workouts/new/strength",
  run: "/workouts/new/run",
  cycle: "/workouts/new/cycle",
  walk: "/workouts/new/walk",
  calisthenics: "/workouts/new/calisthenics",
  circuit: "/workouts/new/circuit",
  mobility: "/workouts/new/soft?type=mobility",
  other: "/workouts/new/soft?type=other",
};

export default function WorkoutTypesPage() {
  const customTypes = listCustomWorkoutTypes(true);
  const active = customTypes.filter((type) => !type.archived);
  const archived = customTypes.filter((type) => type.archived);

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/workouts" className="hover:text-[var(--foreground)]">
            ← Activities
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Exercise types
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          Add activities Exercise OS does not know about yet. Custom types remain
          separate in history and filters, while using the flexible session
          logger until they need a purpose-built form.
        </p>
      </header>

      <CustomWorkoutTypeForm />

      <section>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-medium">Your exercise types</h2>
          <span className="text-xs text-[var(--muted)]">
            {active.length} active
          </span>
        </div>
        {active.length ? (
          <ul className="card-grid mt-3 gap-3">
            {active.map((type) => (
              <li
                key={type.slug}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-medium">{type.name}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                      {type.description || "Flexible activity log"}
                    </p>
                  </div>
                  <span className="rounded border border-[var(--accent)]/40 bg-[var(--accent-muted)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider">
                    Custom
                  </span>
                </div>
                <div className="mt-4 flex items-center gap-4 text-sm">
                  <Link
                    href={`/workouts/new/custom/${type.slug}`}
                    className="font-medium text-[var(--accent)]"
                  >
                    Log {type.name}
                  </Link>
                  <form action={setCustomWorkoutTypeArchivedAction}>
                    <input
                      type="hidden"
                      name="type"
                      value={customWorkoutTypeKey(type.slug)}
                    />
                    <input type="hidden" name="archived" value="true" />
                    <button type="submit" className="btn btn-ghost btn-sm">
                      Archive
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-lg border border-dashed border-[var(--border)] p-6 text-sm text-[var(--muted)]">
            No custom exercise types yet. Add one above when a new activity
            enters your training life.
          </p>
        )}
      </section>

      {archived.length ? (
        <details className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <summary className="cursor-pointer text-sm font-medium">
            Archived types · {archived.length}
          </summary>
          <ul className="mt-4 divide-y divide-[var(--border)]">
            {archived.map((type) => (
              <li
                key={type.slug}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div>
                  <p className="text-sm font-medium">{type.name}</p>
                  <p className="text-xs text-[var(--muted)]">
                    Past workouts remain in history.
                  </p>
                </div>
                <form action={setCustomWorkoutTypeArchivedAction}>
                  <input
                    type="hidden"
                    name="type"
                    value={customWorkoutTypeKey(type.slug)}
                  />
                  <input type="hidden" name="archived" value="false" />
                  <button type="submit" className="btn btn-ghost btn-sm">
                    Restore
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <section>
        <h2 className="text-sm font-medium">Built into Exercise OS</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {workoutTypes.map((type) => {
            const href = BUILT_IN_LOG_ROUTES[type];
            return href ? (
              <Link
                key={type}
                href={href}
                className="rounded-md border border-[var(--border)] px-3 py-2 text-sm hover:border-[var(--accent)]"
              >
                {workoutTypeLabel(type)}
              </Link>
            ) : (
              <span
                key={type}
                className="rounded-md border border-[var(--border)] px-3 py-2 text-sm text-[var(--muted)]"
              >
                {workoutTypeLabel(type)} · imported
              </span>
            );
          })}
        </div>
      </section>
    </div>
  );
}
