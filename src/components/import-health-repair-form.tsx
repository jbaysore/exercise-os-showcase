"use client";

import type { FormEvent } from "react";
import { useFormStatus } from "react-dom";
import type { ImportHealthIssue } from "@/lib/import-health";

function RepairButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-red-400 px-4 py-2 text-sm font-medium text-[#190b0b] disabled:opacity-60"
    >
      {pending ? "Backing up and repairing…" : "Back up and repair selected"}
    </button>
  );
}

export function ImportHealthRepairForm({
  issues,
  action,
}: {
  issues: ImportHealthIssue[];
  action: (formData: FormData) => void | Promise<void>;
}) {
  function confirmRepair(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const selected = form.querySelectorAll<HTMLInputElement>(
      'input[name="issueId"]:checked',
    );
    if (!selected.length) {
      event.preventDefault();
      window.alert("Select at least one repairable issue.");
      return;
    }
    if (
      !window.confirm(
        `Create a local database backup, then permanently remove ${selected.length} selected import issue${selected.length === 1 ? "" : "s"}?`,
      )
    ) {
      event.preventDefault();
    }
  }

  return (
    <form action={action} onSubmit={confirmRepair} className="space-y-4">
      <ul className="space-y-3">
        {issues.map((issue) => (
          <li
            key={issue.issueId}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                name="issueId"
                value={issue.issueId}
                disabled={!issue.repairable}
                defaultChecked={issue.repairable}
                aria-label={`Select ${issue.title}`}
                className="mt-1 accent-[var(--accent)] disabled:opacity-40"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-medium">{issue.title}</h3>
                  <span
                    className={
                      issue.repairable
                        ? "text-xs text-emerald-300"
                        : "text-xs text-amber-300"
                    }
                  >
                    {issue.repairable ? "Safe automated repair" : "Manual review required"}
                  </span>
                </div>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {issue.summary}
                </p>
                <dl className="mt-3 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-[var(--muted)]">Source date</dt>
                    <dd className="font-mono">
                      {issue.evidence.sourceTimestampLocal ??
                        issue.evidence.sourceCalendarDate ??
                        "Unknown"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Incorrect stored date</dt>
                    <dd className="font-mono">
                      {issue.evidence.storedStartedAt ?? "None"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Affected rows</dt>
                    <dd>
                      Garmin #{issue.evidence.garminActivityRowId}
                      {issue.evidence.workoutId
                        ? ` · workout #${issue.evidence.workoutId}`
                        : " · no linked workout"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Hydration source</dt>
                    <dd>{issue.evidence.hydrationSource ?? "Garmin hydration log"}</dd>
                  </div>
                </dl>
                {issue.blockingReason ? (
                  <p className="mt-3 rounded-md border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                    {issue.blockingReason}
                  </p>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>

      {issues.some((issue) => issue.repairable) ? (
        <div className="rounded-lg border border-red-400/30 bg-red-400/5 p-4">
          <p className="mb-3 text-xs leading-relaxed text-[var(--muted)]">
            A restorable SQLite snapshot is written to the local backups folder
            before the transaction starts. Only selected rows that still match
            the detector’s safe repair signature will be removed.
          </p>
          <RepairButton />
        </div>
      ) : null}
    </form>
  );
}
