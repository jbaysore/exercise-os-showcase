import Link from "next/link";
import { GarminCsvImportForm } from "@/components/garmin-csv-import-form";
import { GarminReviewQueue } from "@/components/garmin-review-queue";
import { GarminTypeMappingsList } from "@/components/garmin-type-mappings";
import { importGarminActivitiesCsvAction } from "@/lib/actions";
import {
  GARMIN_CSV_COLUMNS,
  countGarminActivities,
  countGarminActivitiesNeedingReview,
  listGarminActivities,
  listGarminActivitiesNeedingReview,
  listGarminTypeMappings,
} from "@/lib/garmin-csv";

export const dynamic = "force-dynamic";

function suggestedTypeFromRaw(rawJson: string) {
  try {
    const parsed = JSON.parse(rawJson) as {
      suggestedWorkoutType?: string;
      rawDate?: string;
    };
    return {
      suggested: parsed.suggestedWorkoutType || "other",
      rawDate: parsed.rawDate ?? null,
    };
  } catch {
    return { suggested: "other", rawDate: null };
  }
}

export default function GarminCsvImportPage() {
  const activities = listGarminActivities(25);
  const total = countGarminActivities();
  const pendingCount = countGarminActivitiesNeedingReview();
  const pending = listGarminActivitiesNeedingReview(50);
  const mappings = listGarminTypeMappings();

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/imports" className="hover:text-[var(--foreground)]">
            Imports
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Garmin activity history CSV
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Bulk-import Connect’s Activities CSV. Known types (including swim)
          become workouts immediately; unrecognized types and bad dates go to
          Needs review so you can map them into run, ride, walk, swim,
          strength, mobility, or other.
        </p>
      </header>

      <GarminCsvImportForm action={importGarminActivitiesCsvAction} />

      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium">Needs review</h2>
          <p className="text-xs text-[var(--muted)]">{pendingCount} pending</p>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Accept creates a real workout. Check “Remember this Garmin type” so
          future imports of the same Activity Type auto-map.
        </p>
        <GarminReviewQueue
          items={pending.map((a) => {
            const meta = suggestedTypeFromRaw(a.rawJson);
            return {
              id: a.id,
              name: a.name,
              activityType: a.activityType,
              startedAt: a.startedAt,
              reviewReason: a.reviewReason,
              suggestedWorkoutType: meta.suggested,
              rawDate: meta.rawDate,
            };
          })}
        />
      </section>

      <GarminTypeMappingsList
        mappings={mappings.map((m) => ({
          id: m.id,
          garminType: m.garminType,
          workoutType: m.workoutType,
        }))}
      />

      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="text-sm font-medium">Expected columns</h2>
        <p className="mt-2 text-xs text-[var(--muted)]">
          Headers are matched flexibly (including trademark symbols). All of
          these are retained:
        </p>
        <p className="mt-3 font-mono text-[11px] leading-relaxed text-[var(--muted)]">
          {GARMIN_CSV_COLUMNS.join(" · ")}
        </p>
      </section>

      <section>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium">Stored activities</h2>
          <p className="text-xs text-[var(--muted)]">{total} total</p>
        </div>
        {activities.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {activities.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/workouts/garmin/${a.id}`}
                  className="block px-4 py-3 text-sm hover:bg-[var(--surface-hover)]"
                >
                  <p className="font-medium">
                    {a.name || a.activityType || a.garminActivityId}
                    {a.reviewStatus === "needs_review" ? (
                      <span className="ml-2 text-xs text-amber-400">
                        needs review
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {a.startedAt ?? "no date"}
                    {a.activityType ? ` · ${a.activityType}` : ""}
                    {a.workoutId != null
                      ? ` · workout #${a.workoutId}`
                      : " · no workout yet"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-[var(--muted)]">
          <Link href="/workouts/garmin" className="text-[var(--accent)]">
            All Garmin activity / sync status →
          </Link>
        </p>
      </section>
    </div>
  );
}
