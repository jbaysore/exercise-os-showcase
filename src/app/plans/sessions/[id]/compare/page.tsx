import Link from "next/link";
import { notFound } from "next/navigation";
import { getPlanSessionCompare } from "@/lib/compare";
import { formatPrescriptionTargets } from "@/lib/prescription";
import { workoutTypeLabel } from "@/lib/workouts";
import { activityReturnLabel, safeActivityReturnTo, withActivityReturnTo } from "@/lib/activity-return";

export const dynamic = "force-dynamic";

export default async function PlannedVsActualPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const compare = getPlanSessionCompare(id);
  if (!compare) notFound();
  const returnTo = safeActivityReturnTo((await searchParams).returnTo, "");

  const {
    session,
    actual,
    actualSummary,
    plannedVariances: rows,
    logHref,
  } = compare;
  const targetSummary = formatPrescriptionTargets(session.targets);

  return (
    <div className="space-y-6">
      <header>
        {returnTo ? <Link href={returnTo} className="text-action mb-3 block text-xs">{activityReturnLabel(returnTo)}</Link> : null}
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link
            href={`/plans/${session.planId}`}
            className="hover:text-[var(--foreground)]"
          >
            ← {session.planName}
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Planned vs actual
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {session.scheduledDate ?? "unplaced"} · {session.title} · {session.goalName}
        </p>
      </header>

      {rows.length ? (
        <section className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[28rem] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                <th className="px-4 py-3 font-medium">Field</th>
                <th className="px-4 py-3 font-medium">Planned</th>
                <th className="px-4 py-3 font-medium">Actual</th>
                <th className="px-4 py-3 font-medium">Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((row) => (
                <tr key={row.field}>
                  <td className="px-4 py-3 text-[var(--muted)]">{row.label}</td>
                  <td className="px-4 py-3">{row.planned ?? "—"}</td>
                  <td className="px-4 py-3">
                    {actual ? (row.actual ?? "—") : "—"}
                  </td>
                  <td className="px-4 py-3 text-[var(--muted)]">
                    {actual ? (row.deltaLabel ?? "—") : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-[var(--muted)]">
            Planned
          </h2>
          <p className="mt-3 text-sm">
            Activity:{" "}
            <span className="text-[var(--foreground)]">
              {session.activityType}
            </span>
          </p>
          {targetSummary ? (
            <p className="mt-2 text-sm text-[var(--muted)]">{targetSummary}</p>
          ) : null}
          <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-[var(--foreground)]">
            {session.prescription || "—"}
          </pre>
          {session.notes ? (
            <p className="mt-3 text-sm text-[var(--muted)]">{session.notes}</p>
          ) : null}
        </section>

        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="text-sm font-medium uppercase tracking-[0.14em] text-[var(--muted)]">
            Actual
          </h2>
          {actual ? (
            <>
              <p className="mt-3 text-sm">
                {workoutTypeLabel(actual.workout.type)} ·{" "}
                <Link
                  href={returnTo ? withActivityReturnTo(`/workouts/${actual.workout.id}`, returnTo) : `/workouts/${actual.workout.id}`}
                  className="text-[var(--accent)]"
                >
                  workout #{actual.workout.id}
                </Link>
              </p>
              <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-[var(--foreground)]">
                {actualSummary}
              </pre>
            </>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">
              No workout linked yet.{" "}
              {logHref ? (
                <Link href={logHref} className="text-[var(--accent)]">
                  Log it
                </Link>
              ) : (
                <span>Log from Log activity — this type cannot link back yet.</span>
              )}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
