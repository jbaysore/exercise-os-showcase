import Link from "next/link";
import { HealthSubnav } from "@/components/health-subnav";
import {
  countHeartRateSamples,
  heartRateDailySummary,
} from "@/lib/heart-rate";

export const dynamic = "force-dynamic";

export default function HeartRatePage() {
  const total = countHeartRateSamples();
  const days = heartRateDailySummary(90);

  return (
    <div className="space-y-7">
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
          Heart rate
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Intraday Garmin samples imported from approved JSON and FIT files.
          This view summarizes daily minimum, average, and maximum heart rate.
        </p>
      </header>

      <HealthSubnav />

      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
          Stored samples
        </p>
        <p className="mt-2 text-2xl font-semibold">{total.toLocaleString()}</p>
      </div>

      {days.length ? (
        <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <div className="grid grid-cols-[1fr_repeat(4,minmax(0,0.7fr))] gap-2 border-b border-[var(--border)] px-4 py-3 text-xs uppercase tracking-wide text-[var(--muted)]">
            <span>Date</span>
            <span>Min</span>
            <span>Avg</span>
            <span>Max</span>
            <span>Samples</span>
          </div>
          <ul className="divide-y divide-[var(--border)]">
            {days.map((day) => (
              <li
                key={day.date}
                className="grid grid-cols-[1fr_repeat(4,minmax(0,0.7fr))] gap-2 px-4 py-3 text-sm"
              >
                <span className="font-medium">{day.date}</span>
                <span>{day.minimum}</span>
                <span>{day.average}</span>
                <span>{day.maximum}</span>
                <span className="text-[var(--muted)]">
                  {day.samples.toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
          No heart-rate samples yet.{" "}
          <Link href="/imports/garmin-json" className="text-[var(--accent)]">
            Stage Garmin export files
          </Link>{" "}
          to look for them.
        </div>
      )}
    </div>
  );
}
