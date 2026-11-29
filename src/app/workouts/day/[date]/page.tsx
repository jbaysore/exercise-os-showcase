import Link from "next/link";
import { notFound } from "next/navigation";
import { safeActivityReturnTo } from "@/lib/activity-return";
import { ActivitySummaryCard } from "@/components/activity-summary-card";
import {
  formatActivityDuration,
  listActivitySummaries,
} from "@/lib/activity-history";

export const dynamic = "force-dynamic";

function parseDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== Number(match[1]) ||
    date.getMonth() !== Number(match[2]) - 1 ||
    date.getDate() !== Number(match[3])
  ) {
    return null;
  }
  return date;
}

function isoDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function adjacentDate(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return isoDate(next);
}

function safeReturnTo(value: string | undefined) {
  return safeActivityReturnTo(value, "/workouts?view=calendar&period=month");
}

export default async function ActivityDayPage({
  params,
  searchParams,
}: {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { date: dateValue } = await params;
  const date = parseDate(dateValue);
  if (!date) notFound();
  const query = await searchParams;
  const returnTo = safeReturnTo(query.returnTo);
  const activities = listActivitySummaries().filter(
    (activity) => activity.date === dateValue,
  );
  const totalSeconds = activities.reduce(
    (sum, activity) => sum + (activity.durationSeconds ?? 0),
    0,
  );
  const hasDuration = activities.some((activity) => activity.durationSeconds != null);
  const totalMiles = activities.reduce(
    (sum, activity) => sum + (activity.distanceMiles ?? 0),
    0,
  );
  const typeCounts = new Map<string, number>();
  for (const activity of activities) {
    typeCounts.set(activity.typeLabel, (typeCounts.get(activity.typeLabel) ?? 0) + 1);
  }
  const currentHref = `/workouts/day/${dateValue}?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <Link href={returnTo} className="text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
          ← Back to activities
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-[var(--muted)]">Historical activity day</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {date.toLocaleDateString(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </h1>
          </div>
          <div className="flex gap-2">
            <Link href={`/workouts/day/${adjacentDate(date, -1)}?returnTo=${encodeURIComponent(returnTo)}`} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm" aria-label="Previous day">←</Link>
            <Link href={`/workouts/day/${adjacentDate(date, 1)}?returnTo=${encodeURIComponent(returnTo)}`} className="rounded-md border border-[var(--border)] px-3 py-2 text-sm" aria-label="Next day">→</Link>
          </div>
        </div>
      </header>

      <section className="tile-grid gap-3">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Activities</p>
          <p className="mt-2 text-2xl font-semibold">{activities.length}</p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Duration</p>
          <p className="mt-2 text-2xl font-semibold">
            {hasDuration ? formatActivityDuration(totalSeconds) : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Distance</p>
          <p className="mt-2 text-2xl font-semibold">
            {totalMiles ? `${totalMiles.toFixed(2)} mi` : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Types</p>
          <p className="mt-2 text-sm">
            {[...typeCounts.entries()].map(([label, count]) => `${label} ${count}`).join(" · ") || "—"}
          </p>
        </div>
      </section>

      {activities.length ? (
        <div className="space-y-3">
          {activities.map((activity) => (
            <ActivitySummaryCard
              key={activity.id}
              activity={activity}
              detailed
              href={`/workouts/${activity.id}?returnTo=${encodeURIComponent(currentHref)}`}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-[var(--border)] p-8 text-center text-sm text-[var(--muted)]">
          No completed activities on this day.
        </div>
      )}
    </div>
  );
}
