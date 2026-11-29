"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type InboxItem = {
  id: number;
  originalName: string;
  byteSize: number;
  classification: string;
  confidence: number;
  recommendation: string;
  summary: string;
  detectedRecordCount: number;
  targets: string[];
  createdAt: string;
};

const targetLabels: Record<string, string> = {
  activities: "Activities + workouts",
  daily_metrics: "Garmin daily metrics + Steps",
  sleep: "Sleep",
  heart_rate: "Heart rate",
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function GarminJsonInboxQueue({
  items,
  approveAction,
  discardAction,
}: {
  items: InboxItem[];
  approveAction: (formData: FormData) => Promise<unknown>;
  discardAction: (formData: FormData) => Promise<unknown>;
}) {
  const router = useRouter();
  const [workingId, setWorkingId] = useState<number | null>(null);
  const [bulkWorking, setBulkWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recommendedItems = items.filter(
    (item) => item.recommendation === "use",
  );

  async function decide(
    item: InboxItem,
    decision: "approve" | "discard",
  ) {
    if (
      decision === "discard" &&
      !window.confirm(
        `Discard ${item.originalName}? Its staged contents will be permanently erased.`,
      )
    ) {
      return;
    }
    setWorkingId(item.id);
    setMessage(null);
    setError(null);
    const formData = new FormData();
    formData.set("id", String(item.id));
    try {
      if (decision === "approve") {
        await approveAction(formData);
      } else {
        await discardAction(formData);
      }
      setMessage(
        decision === "approve"
          ? `Imported ${item.originalName} successfully.`
          : `Discarded ${item.originalName}; staged contents erased.`,
      );
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Decision failed.");
    } finally {
      setWorkingId(null);
    }
  }

  async function approveAllRecommended() {
    setBulkWorking(true);
    setMessage(null);
    setError(null);
    let approvedCount = 0;
    const failedNames: string[] = [];

    for (const item of recommendedItems) {
      const formData = new FormData();
      formData.set("id", String(item.id));
      try {
        await approveAction(formData);
        approvedCount += 1;
      } catch {
        failedNames.push(item.originalName);
      }
    }

    if (approvedCount > 0) {
      setMessage(
        `Imported ${approvedCount} recommended file${approvedCount === 1 ? "" : "s"} successfully.`,
      );
    }
    if (failedNames.length > 0) {
      setError(
        `${failedNames.length} file${failedNames.length === 1 ? "" : "s"} could not be imported: ${failedNames.join(", ")}`,
      );
    }
    router.refresh();
    setBulkWorking(false);
  }

  if (!items.length) {
    return (
      <p className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--muted)]">
        No files are waiting for a decision.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {recommendedItems.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4">
          <p className="text-sm text-[var(--muted)]">
            {recommendedItems.length} file
            {recommendedItems.length === 1 ? " is" : "s are"} recommended for
            import.
          </p>
          <button
            type="button"
            disabled={workingId !== null || bulkWorking}
            onClick={approveAllRecommended}
            className="btn btn-primary disabled:opacity-60"
          >
            {bulkWorking
              ? "Importing recommended files…"
              : `Approve all recommended (${recommendedItems.length})`}
          </button>
        </div>
      ) : null}
      {message ? (
        <p className="text-sm text-[var(--accent)]">{message}</p>
      ) : null}
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      {items.map((item) => {
        const isUse = item.recommendation === "use";
        const isDiscard = item.recommendation === "discard";
        const working = workingId === item.id;
        return (
          <article
            key={item.id}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-all text-sm font-medium">
                  {item.originalName}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {formatBytes(item.byteSize)} · {item.detectedRecordCount.toLocaleString()}{" "}
                  records/structures inspected · {Math.round(item.confidence * 100)}%
                  classifier confidence
                </p>
              </div>
              <span
                className={[
                  "rounded-full border px-2.5 py-1 text-xs font-medium",
                  isUse
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : isDiscard
                      ? "border-red-500/40 bg-red-500/10 text-red-300"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-300",
                ].join(" ")}
              >
                {isUse
                  ? "Recommend use"
                  : isDiscard
                    ? "Recommend discard"
                    : "Needs review"}
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
              {item.summary}
            </p>
            {item.targets.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {item.targets.map((target) => (
                  <span
                    key={target}
                    className="rounded bg-[var(--accent-muted)] px-2 py-1 text-xs"
                  >
                    {targetLabels[target] ?? target}
                  </span>
                ))}
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap gap-2">
              {isUse ? (
                <button
                  type="button"
                  disabled={workingId !== null || bulkWorking}
                  onClick={() => decide(item, "approve")}
                  className="btn btn-primary disabled:opacity-60"
                >
                  {working ? "Importing…" : "Approve and import"}
                </button>
              ) : null}
              <button
                type="button"
                disabled={workingId !== null || bulkWorking}
                onClick={() => decide(item, "discard")}
                className={[
                  "rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-60",
                  isDiscard
                    ? "border-red-500/50 text-red-300"
                    : "border-[var(--border)] text-[var(--muted)]",
                ].join(" ")}
              >
                {working
                  ? "Working…"
                  : isUse
                    ? "Deny recommendation · discard"
                    : isDiscard
                      ? "Accept recommendation · discard"
                      : "Discard staged copy"}
              </button>
              {isDiscard ? (
                <button
                  type="button"
                  disabled={workingId !== null || bulkWorking}
                  onClick={() => {
                    setError(null);
                    setMessage(
                      `Kept ${item.originalName} staged; no data was discarded or imported.`,
                    );
                  }}
                  className="rounded-md border border-[var(--border)] px-3 py-2 text-sm font-medium text-[var(--muted)] disabled:opacity-60"
                >
                  Deny recommendation · keep staged
                </button>
              ) : null}
              {!isUse && !isDiscard ? (
                <span className="self-center text-xs text-[var(--muted)]">
                  Leaving it here keeps the local staged copy for later.
                </span>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
