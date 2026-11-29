import Link from "next/link";
import { listGarminDailies } from "@/lib/garmin";
import { listGarminActivities } from "@/lib/garmin-csv";
import { syncStatusSnapshot } from "@/lib/sync";
import { countHeartRateSamples, latestHeartRateDay } from "@/lib/heart-rate";

export const dynamic = "force-dynamic";

export default function GarminPage() {
  const dailies = listGarminDailies(14);
  const activities = listGarminActivities(40);
  const garminSync = syncStatusSnapshot().find((r) => r.provider === "garmin");
  const heartRateCount = countHeartRateSamples();
  const heartRateDay = latestHeartRateDay();

  return (
    <div className="space-y-10">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Garmin</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          One-way import from Garmin Connect. Live sync covers recent activity;
          use the file landing zone for JSON, FIT, or ZIP data, or the CSV
          importer for activity history.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/settings"
            className="btn btn-primary"
          >
            Open Settings → Live sync
          </Link>
          <Link
            href="/imports/garmin-json"
            className="rounded-md border border-[var(--border)] px-4 py-2 text-sm font-medium"
          >
            Review Garmin files
          </Link>
          <Link
            href="/imports/garmin-csv"
            className="rounded-md border border-[var(--border)] px-4 py-2 text-sm font-medium"
          >
            Import activity CSV
          </Link>
        </div>
      </header>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 text-sm space-y-2">
        <h2 className="font-medium">Connection</h2>
        <p className="text-[var(--muted)]">
          Status:{" "}
          <span className="text-[var(--foreground)]">
            {garminSync?.status ?? "unknown"}
          </span>
          {garminSync?.hasSecrets ? " · credentials saved" : " · no credentials yet"}
        </p>
        {garminSync?.lastSyncAt ? (
          <p className="text-[var(--muted)]">
            Last sync:{" "}
            <span className="text-[var(--foreground)]">{garminSync.lastSyncAt}</span>
          </p>
        ) : null}
        {garminSync?.lastError ? (
          <p className="text-red-400">Last error: {garminSync.lastError}</p>
        ) : null}
      </section>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-medium">Heart rate</h2>
          <Link href="/heart-rate" className="text-xs text-[var(--accent)]">
            Open heart-rate history →
          </Link>
        </div>
        {heartRateCount ? (
          <p className="mt-2 text-[var(--muted)]">
            {heartRateCount.toLocaleString()} intraday samples stored
            {heartRateDay
              ? ` · latest ${heartRateDay.date}: ${heartRateDay.minimum}–${heartRateDay.maximum} bpm`
              : ""}
          </p>
        ) : (
          <p className="mt-2 text-[var(--muted)]">
            No intraday samples yet. The Garmin file landing zone can identify
            and import common JSON and FIT heart-rate formats.
          </p>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Recent activities</h2>
        {activities.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            None yet. Save Garmin login in Settings and Sync now.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {activities.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/workouts/garmin/${a.id}`}
                  className="block px-4 py-3 text-sm hover:bg-[var(--surface-hover)]"
                >
                  <p className="font-medium">
                    {a.name || a.activityType || a.garminActivityId}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {a.startedAt}
                    {a.workoutId != null
                      ? ` · workout #${a.workoutId}`
                      : " · stored only"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Recent daily metrics</h2>
        {dailies.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No dailies imported yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {dailies.map((d) => (
              <li key={d.id} className="px-4 py-3 text-sm">
                <p className="font-medium">{d.calendarDate}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  steps {d.steps ?? "—"} · RHR {d.restingHr ?? "—"} · sleep{" "}
                  {d.sleepSeconds != null
                    ? `${Math.round(d.sleepSeconds / 3600)}h`
                    : "—"}{" "}
                  · BB {d.bodyBatteryLow ?? "—"}–{d.bodyBatteryHigh ?? "—"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
