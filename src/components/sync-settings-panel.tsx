"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  disconnectSyncAction,
  saveCronometerTokenAction,
  saveGarminCredentialsAction,
  saveHevyApiKeyAction,
  saveScheduledSyncIntervalAction,
  syncNowAction,
} from "@/lib/actions";

type Row = {
  provider: string;
  status: string;
  lastSyncAt: string | null;
  lastError: string | null;
  hasSecrets: boolean;
  inboxPath: string;
  lastResultJson: string;
};

type Schedule = {
  enabled: boolean;
  intervalMinutes: number;
  initialDelayMinutes: number;
  running: boolean;
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  lastSummary: string | null;
  nextRunAt: string | null;
  providersReady: string[];
};

export function SyncSettingsPanel({
  rows,
  schedule,
  demo = false,
}: {
  rows: Row[];
  schedule: Schedule;
  /** Sandbox demo: credential entry and Sync now are removed, not just disabled. */
  demo?: boolean;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const intervalInput =
    schedule.intervalMinutes % (24 * 60) === 0
      ? {
          value: schedule.intervalMinutes / (24 * 60),
          unit: "days",
        }
      : schedule.intervalMinutes % 60 === 0
        ? { value: schedule.intervalMinutes / 60, unit: "hours" }
        : { value: schedule.intervalMinutes, unit: "minutes" };
  const intervalLabel =
    intervalInput.value === 1
      ? `${intervalInput.value} ${intervalInput.unit.slice(0, -1)}`
      : `${intervalInput.value} ${intervalInput.unit}`;

  async function run(
    key: string,
    fn: (fd: FormData) => Promise<{ message?: string } | void>,
    fd: FormData,
  ) {
    setPending(key);
    setMessage(null);
    try {
      const result = await fn(fd);
      if (result && "message" in result && result.message) {
        setMessage(result.message);
      }
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed");
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="space-y-4">
      <header>
        <h2 className="text-sm font-medium">Live sync</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Tokens stay in local <code className="text-[var(--accent)]">data/sync-secrets.json</code>{" "}
          (never committed). Inbox drop folders work without OAuth. Details in{" "}
          <code className="text-[var(--accent)]">SYNC.md</code>.
        </p>
      </header>

      {demo ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-relaxed text-amber-200">
          <p className="font-medium">Disabled in the demo sandbox.</p>
          <p className="mt-1">
            Garmin, Hevy and Cronometer connections are turned off, no
            credentials are loaded, and the scheduled sync loop never starts.
            The seeded history below is what a real sync would have produced.
          </p>
        </div>
      ) : null}

      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2 text-sm">
        <h3 className="font-medium">Schedule</h3>
        {demo ? (
          <p className="text-[var(--muted)]">
            Not scheduled — the sandbox never contacts a provider.
          </p>
        ) : schedule.enabled ? (
          <>
            <p className="text-[var(--muted)]">
              Automatic sync every{" "}
              <span className="text-[var(--foreground)]">
                {intervalLabel}
              </span>
              {schedule.running ? " · running now…" : null}
            </p>
            <p className="text-[var(--muted)]">
              Ready providers:{" "}
              <span className="text-[var(--foreground)]">
                {schedule.providersReady.length
                  ? schedule.providersReady.join(", ")
                  : "none yet"}
              </span>
            </p>
            {schedule.nextRunAt ? (
              <p className="text-[var(--muted)]">
                Next run:{" "}
                <span className="text-[var(--foreground)]">{schedule.nextRunAt}</span>
              </p>
            ) : null}
            {schedule.lastFinishedAt ? (
              <p className="text-[var(--muted)]">
                Last finished:{" "}
                <span className="text-[var(--foreground)]">
                  {schedule.lastFinishedAt}
                </span>
              </p>
            ) : null}
            {schedule.lastSummary ? (
              <p className="text-xs text-[var(--muted)] break-words">
                {schedule.lastSummary}
              </p>
            ) : (
              <p className="text-xs text-[var(--muted)]">
                First automatic pass ~{schedule.initialDelayMinutes} minutes after
                server start (see logs/sync-schedule.log).
              </p>
            )}
          </>
        ) : (
          <p className="text-[var(--muted)]">
            Disabled — set{" "}
            <code className="text-[var(--accent)]">SYNC_SCHEDULE_ENABLED=true</code>{" "}
            in <code className="text-[var(--accent)]">.env</code>.
          </p>
        )}
        {demo ? null : <form
          className="mt-3 flex flex-wrap items-end gap-2 border-t border-[var(--border)] pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              "schedule-save",
              saveScheduledSyncIntervalAction,
              new FormData(e.currentTarget),
            );
          }}
        >
          <label className="text-xs text-[var(--muted)]">
            Automatic sync interval
            <input
              name="intervalValue"
              type="number"
              min="0.1"
              max="10080"
              step="0.1"
              required
              defaultValue={intervalInput.value}
              className="mt-1 block w-28 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)]"
            />
          </label>
          <label className="text-xs text-[var(--muted)]">
            Unit
            <select
              name="intervalUnit"
              defaultValue={intervalInput.unit}
              className="mt-1 block rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)]"
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={pending === "schedule-save"}
            className="btn btn-primary disabled:opacity-60"
          >
            {pending === "schedule-save" ? "Saving…" : "Save interval"}
          </button>
          <p className="basis-full text-xs text-[var(--muted)]">
            Allowed range: 5 minutes to 7 days. Changes reschedule the shared
            Garmin/future-provider loop immediately.
          </p>
        </form>}
      </div>

      {message ? (
        <p className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm">
          {message}
        </p>
      ) : null}

      <ul className="space-y-4">
        {rows.map((row) => (
          <li
            key={row.provider}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium capitalize">{row.provider}</h3>
              <span className="text-xs text-[var(--muted)]">
                {row.status}
                {row.hasSecrets ? " · credentials on file" : ""}
                {row.lastSyncAt ? ` · last ${row.lastSyncAt}` : ""}
              </span>
            </div>
            {row.lastError ? (
              <p className="text-xs text-red-400">{row.lastError}</p>
            ) : null}
            <p className="text-xs text-[var(--muted)] break-all">
              Inbox: {row.inboxPath}
            </p>

            {demo ? (
              <p className="text-xs text-amber-200/80">
                Connection disabled in the demo sandbox.
              </p>
            ) : null}

            {!demo && row.provider === "garmin" ? (
              <form
                className="grid gap-2 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    "garmin-save",
                    saveGarminCredentialsAction,
                    new FormData(e.currentTarget),
                  );
                }}
              >
                <input
                  name="email"
                  type="email"
                  required
                  placeholder="Garmin email"
                  className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                />
                <input
                  name="password"
                  type="password"
                  required
                  placeholder="Garmin password"
                  className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={pending === "garmin-save"}
                  className="text-sm text-[var(--accent)] sm:col-span-2"
                >
                  Save Garmin Connect login
                </button>
              </form>
            ) : null}

            {!demo && row.provider === "hevy" ? (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    "hevy-save",
                    saveHevyApiKeyAction,
                    new FormData(e.currentTarget),
                  );
                }}
              >
                <input
                  name="apiKey"
                  required
                  placeholder="Hevy API key"
                  className="min-w-[200px] flex-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={pending === "hevy-save"}
                  className="text-sm text-[var(--accent)]"
                >
                  Save Hevy key
                </button>
              </form>
            ) : null}

            {!demo && row.provider === "cronometer" ? (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(
                    "cronometer-save",
                    saveCronometerTokenAction,
                    new FormData(e.currentTarget),
                  );
                }}
              >
                <input
                  name="apiToken"
                  placeholder="Optional Cronometer token"
                  className="min-w-[200px] flex-1 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={pending === "cronometer-save"}
                  className="text-sm text-[var(--accent)]"
                >
                  Save token
                </button>
              </form>
            ) : null}

            {demo ? null : <div className="flex flex-wrap gap-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData();
                  fd.set("provider", row.provider);
                  void run(`sync-${row.provider}`, syncNowAction, fd);
                }}
              >
                <button
                  type="submit"
                  disabled={pending === `sync-${row.provider}`}
                  className="btn btn-primary btn-sm disabled:opacity-60"
                >
                  {pending === `sync-${row.provider}` ? "Syncing…" : "Sync now"}
                </button>
              </form>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const fd = new FormData();
                  fd.set("provider", row.provider);
                  void run(`disc-${row.provider}`, disconnectSyncAction, fd);
                }}
              >
                <button type="submit" className="btn btn-danger btn-sm">
                  Disconnect
                </button>
              </form>
            </div>}
          </li>
        ))}
      </ul>
    </section>
  );
}
