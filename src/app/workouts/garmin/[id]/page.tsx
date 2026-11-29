import Link from "next/link";
import { notFound } from "next/navigation";
import {
  garminCsvFieldsForDisplay,
  getGarminActivity,
} from "@/lib/garmin-csv";
import {
  groupActivityDetailFields,
  resolveGarminActivityWorkoutType,
} from "@/lib/activity-detail-fields";
import { workoutTypeLabel } from "@/lib/workouts";

export const dynamic = "force-dynamic";

export default async function GarminActivityDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const activity = getGarminActivity(id);
  if (!activity) notFound();

  const fields = garminCsvFieldsForDisplay(activity.rawJson);
  const workoutType = resolveGarminActivityWorkoutType(activity);
  const groupedFields = groupActivityDetailFields(workoutType, fields);
  const hasCsv = fields.some((f) =>
    [
      "Activity Type",
      "Distance",
      "Avg HR",
      "Elapsed Time",
      "Title",
    ].includes(f.label),
  );

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link
            href="/workouts/garmin"
            className="hover:text-[var(--foreground)]"
          >
            Garmin
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {activity.name || activity.activityType || "Garmin activity"}
        </h1>
        <p className="mt-2 font-mono text-sm text-[var(--muted)]">
          {activity.startedAt}
          {activity.activityType ? ` · ${activity.activityType}` : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-[var(--muted)]">
          <span>id {activity.garminActivityId}</span>
          {activity.workoutId != null ? (
            <Link
              href={`/workouts/${activity.workoutId}`}
              className="text-[var(--accent)]"
            >
              Linked workout #{activity.workoutId}
            </Link>
          ) : (
            <span>No linked workout</span>
          )}
          <Link href="/imports/garmin-csv" className="text-[var(--accent)]">
            CSV import
          </Link>
        </div>
      </header>

      {activity.reviewStatus === "needs_review" ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <p className="font-medium text-amber-200">Needs review</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Reason: {activity.reviewReason ?? "unmapped"}. Map this into a
            Exercise OS workout type under CSV import.
          </p>
          <p className="mt-2">
            <Link href="/imports/garmin-csv" className="text-[var(--accent)]">
              Open review queue →
            </Link>
          </p>
        </div>
      ) : null}

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">Core fields</h2>
          <p className="text-xs text-[var(--muted)]">
            {workoutTypeLabel(workoutType)} configuration
          </p>
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {groupedFields.core.map((field) => (
            <div
              key={field.label}
              className="rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-muted)] px-4 py-3"
            >
              <dt className="text-xs font-medium uppercase tracking-[0.1em] text-[var(--accent)]">
                {field.label}
              </dt>
              <dd className="mt-1 break-words text-base font-medium">
                {field.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">
            {hasCsv ? "Auxiliary export fields" : "Auxiliary stored fields"}
          </h2>
          <Link href="/settings" className="text-xs text-[var(--accent)]">
            Configure fields
          </Link>
        </div>
        {groupedFields.auxiliary.length ? (
          <dl className="mt-3 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {groupedFields.auxiliary.map((field) => (
              <div
                key={field.label}
                className="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-[minmax(12rem,14rem)_1fr] sm:gap-4"
              >
                <dt className="text-xs text-[var(--muted)]">{field.label}</dt>
                <dd className="break-words text-sm">{field.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">
            No auxiliary fields have data for this activity.
          </p>
        )}
      </section>
    </div>
  );
}
