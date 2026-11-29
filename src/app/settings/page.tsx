import Link from "next/link";
import { headers } from "next/headers";
import {
  authEnabled,
  clientIpFromHeaders,
  isIpWhitelisted,
} from "@/lib/auth";
import { withBasePath } from "@/lib/base-path";
import { settingsSnapshot } from "@/lib/llm-coach";
import { backupMeta } from "@/lib/backups";
import { LogoutButton } from "@/components/logout-button";
import { RestoreBackupForm } from "@/components/restore-backup-form";
import { SyncSettingsPanel } from "@/components/sync-settings-panel";
import { DesignControls } from "@/components/design-controls";
import { syncStatusSnapshot } from "@/lib/sync";
import { getScheduledSyncStatus } from "@/lib/scheduled-sync";
import {
  listDataExportRequests,
  verifyDataExportRequestLedger,
} from "@/lib/data-export-history";
import { saveActivityDetailFieldsAction } from "@/lib/actions";
import { activityDetailFieldSettings } from "@/lib/activity-detail-fields";
import { workoutTypes } from "@/lib/db/schema";
import { workoutTypeLabel } from "@/lib/workouts";
import { MaxHeartRateForm } from "@/components/max-heart-rate-form";
import { getMaxHeartRate } from "@/lib/physiology";
import { isDemoMode } from "@/lib/demo";

export const dynamic = "force-dynamic";

const settingsSections = [
  { value: "general", label: "General" },
  { value: "sync", label: "Data sources" },
  { value: "data", label: "Backup & export" },
  { value: "advanced", label: "Advanced" },
] as const;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const requestedSection = (await searchParams).section;
  const section = settingsSections.some((item) => item.value === requestedSection)
    ? requestedSection
    : "general";
  const settings = settingsSnapshot();
  const backup = backupMeta();
  const syncRows = syncStatusSnapshot();
  const schedule = getScheduledSyncStatus();
  const exportRequests = listDataExportRequests(10);
  const exportLedger = verifyDataExportRequestLedger();
  const hdrs = await headers();
  const seenIp = clientIpFromHeaders(hdrs);
  const ipTrusted = isIpWhitelisted(seenIp);
  const maxHr = getMaxHeartRate();
  const demo = isDemoMode();

  return (
    <div className="space-y-8">
      <header className="page-header">
        <h1>Settings</h1>
        <p className="page-sub">
          Local configuration. Secrets stay in env files — never in git.
        </p>
      </header>

      <nav aria-label="Settings sections" className="toolbar !gap-2 !py-1.5">
        <div className="segment-track">
          {settingsSections.map((item) => (
            <Link
              key={item.value}
              href={item.value === "general" ? "/settings" : `/settings?section=${item.value}`}
              aria-current={section === item.value ? "page" : undefined}
              className={section === item.value ? "segment-active" : undefined}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>

      {section === "general" ? <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-sm">
        <h2 className="font-medium">Runtime</h2>
        {demo ? (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
            Sandbox demo build — separate process, separate database, no live
            provider connections. Nothing here reaches the real training log.
          </p>
        ) : null}
        <p className="text-[var(--muted)]">
          App URL:{" "}
          <span className="text-[var(--foreground)]">
            {demo ? "http://127.0.0.1:3110/praxis-demo" : "http://localhost:3100"}
          </span>
        </p>
        <p className="break-all text-[var(--muted)]">
          Database:{" "}
          <span className="font-mono text-xs text-[var(--foreground)]">
            {settings.databasePath}
          </span>
        </p>
        <p className="text-[var(--muted)]">
          Auth gate:{" "}
          <span className="text-[var(--foreground)]">
            {settings.authEnabled
              ? "enabled (AUTH_PASSWORD set)"
              : "disabled (local open)"}
          </span>
        </p>
        {settings.authEnabled ? (
          <>
            <p className="text-[var(--muted)]">
              Your IP (as Exercise OS sees it):{" "}
              <span className="font-mono text-[var(--foreground)]">{seenIp}</span>
              {ipTrusted ? " — trusted (no password)" : " — needs password"}
            </p>
            <p className="text-[var(--muted)]">
              AUTH_HOME_IPS:{" "}
              <span className="font-mono text-xs text-[var(--foreground)]">
                {settings.authHomeIps.length
                  ? settings.authHomeIps.join(", ")
                  : "(none — set in .env)"}
              </span>
            </p>
            <p className="text-[var(--muted)]">
              Tailnet bypass:{" "}
              <span className="text-[var(--foreground)]">
                {settings.authBypassTailnet ? "on" : "off"}
              </span>
            </p>
          </>
        ) : null}
        <p className="text-[var(--muted)]">
          LLM coach:{" "}
          <span className="text-[var(--foreground)]">
            {settings.llmConfigured
              ? `enabled (${settings.llmProvider})`
              : demo
                ? "disabled in the demo — Coach runs on the local rule engine"
                : "disabled — set OPENAI_API_KEY or ANTHROPIC_API_KEY"}
          </span>
        </p>
        {authEnabled() ? <LogoutButton /> : null}
        <p className="text-xs text-[var(--muted)]">
          Remote access: see{" "}
          <Link href="/history" className="text-[var(--accent)]">
            History
          </Link>{" "}
          after changes, and <code className="text-[var(--accent)]">REMOTE.md</code>{" "}
          in the repo.
        </p>
      </section> : null}

      {section === "sync" ? (
        <SyncSettingsPanel rows={syncRows} schedule={schedule} demo={demo} />
      ) : null}

      {section === "general" ? <DesignControls /> : null}

      {section === "general" ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <h2 className="font-medium">Physiology</h2>
          <MaxHeartRateForm initialMaxHr={maxHr} />
        </section>
      ) : null}

      {section === "advanced" ? <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-medium">Activity detail fields</h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
            Choose the core Garmin export fields for each Exercise OS workout type.
            Core fields are emphasized and remain visible when blank. Unchecked
            fields are auxiliary and appear only when that activity has a value.
          </p>
        </div>
        <div className="space-y-2">
          {workoutTypes.map((type) => {
            const fields = activityDetailFieldSettings(type);
            const coreCount = fields.filter(
              (field) => field.prominence === "core",
            ).length;
            return (
              <details
                key={type}
                className="rounded-md border border-[var(--border)] bg-[var(--background)]"
              >
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
                  {workoutTypeLabel(type)}
                  <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                    {coreCount} core · {fields.length - coreCount} auxiliary
                  </span>
                </summary>
                <form
                  action={saveActivityDetailFieldsAction}
                  className="border-t border-[var(--border)] p-4"
                >
                  <input type="hidden" name="workoutType" value={type} />
                  <p className="mb-3 text-xs text-[var(--muted)]">
                    Checked fields are core. Clear a field to make it auxiliary.
                  </p>
                  <div className="field-grid gap-2">
                    {fields.map((field) => (
                      <label
                        key={field.label}
                        className="flex items-center gap-2 rounded border border-[var(--border)] px-3 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          name="coreField"
                          value={field.label}
                          defaultChecked={field.prominence === "core"}
                          className="accent-[var(--accent)]"
                        />
                        <span>{field.label}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary mt-4"
                  >
                    Save {workoutTypeLabel(type).toLowerCase()} fields
                  </button>
                </form>
              </details>
            );
          })}
        </div>
      </section> : null}

      {section === "data" ? <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div>
          <h2 className="text-sm font-medium">Full Excel data export</h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
            Download every Exercise OS database table in one workbook. Each source
            table receives a filtered Excel table; nested JSON, binary data,
            XML-unsafe text, and oversized values are preserved in indexed,
            chunked Non-Tabular Data sheets instead of being truncated.
          </p>
        </div>
        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
          The workbook can contain highly sensitive health and identifying
          information. Environment variables and saved integration credentials
          are deliberately excluded.
        </div>
        <a
          href={withBasePath("/api/export/xlsx")}
          className="btn btn-primary"
        >
          Download full data export (.xlsx)
        </a>

        <div className="border-t border-[var(--border)] pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">Protected request history</h3>
            <p
              className={
                exportLedger.valid
                  ? "text-xs text-emerald-300"
                  : "text-xs text-red-300"
              }
            >
              {exportLedger.valid
                ? `Hash chain verified · ${exportLedger.count} request${exportLedger.count === 1 ? "" : "s"}`
                : `Integrity failure at row ${exportLedger.brokenAtId}`}
            </p>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
            Every request is recorded before generation with UTC time, visible
            client IP and network location, request headers, and the Exercise OS
            server machine name. Database triggers reject edits and deletion;
            chained hashes expose out-of-band tampering. Browsers do not reveal
            a remote client machine name, so the server hostname is the machine
            identifier recorded.
          </p>
          {exportRequests.length ? (
            <div className="mt-3 overflow-x-auto rounded-md border border-[var(--border)]">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead className="bg-[var(--surface-hover)] text-[var(--muted)]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Requested (UTC)</th>
                    <th className="px-3 py-2 font-medium">IP / location</th>
                    <th className="px-3 py-2 font-medium">Server machine</th>
                    <th className="px-3 py-2 font-medium">Request ID</th>
                    <th className="px-3 py-2 font-medium">Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {exportRequests.map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap px-3 py-2">
                        {row.requestedAt}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono">{row.clientIp}</span>
                        <span className="block text-[var(--muted)]">
                          {row.requestLocation}
                        </span>
                      </td>
                      <td className="px-3 py-2">{row.serverMachineName}</td>
                      <td className="px-3 py-2 font-mono">
                        {row.requestId.slice(0, 12)}…
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {row.recordHash.slice(0, 12)}…
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-sm text-[var(--muted)]">
              No full data exports have been requested yet.
            </p>
          )}
        </div>
      </section> : null}

      {section === "data" ? <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <h2 className="text-sm font-medium">Backup</h2>
        <p className="text-sm text-[var(--muted)]">
          Download a full SQLite snapshot ({backup.filename} pattern). Keep
          backups off git.
        </p>
        <a
          href={withBasePath("/api/backup")}
          className="btn btn-primary"
        >
          Download database backup
        </a>
      </section> : null}

      {section === "data" ? <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
        <h2 className="text-sm font-medium">Restore</h2>
        <p className="text-sm text-[var(--muted)]">
          Replace the live database with a previously downloaded{" "}
          <code className="text-[var(--accent)]">.sqlite</code> backup. You will
          be asked to confirm. Download a fresh backup first if unsure.
        </p>
        {demo ? (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            Restore is hidden in the demo. The sandbox database is rebuilt from{" "}
            <code>demo/seed.mjs</code> on every reset, so uploading one over the
            top would only survive until the next restart.
          </p>
        ) : (
          <RestoreBackupForm />
        )}
      </section> : null}
    </div>
  );
}
