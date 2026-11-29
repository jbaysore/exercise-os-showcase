import Link from "next/link";
import {
  approveGarminJsonAction,
  discardGarminJsonAction,
  stageGarminJsonAction,
} from "@/lib/actions";
import {
  listGarminJsonInbox,
  listGarminJsonInboxHistory,
} from "@/lib/garmin-json-inbox";
import { GarminJsonInboxUpload } from "@/components/garmin-json-inbox-upload";
import { GarminJsonInboxQueue } from "@/components/garmin-json-inbox-queue";

export const dynamic = "force-dynamic";

function safeTargets(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export default function GarminJsonInboxPage() {
  const pending = listGarminJsonInbox().map((row) => ({
    id: row.id,
    originalName: row.originalName,
    byteSize: row.byteSize,
    classification: row.classification,
    confidence: row.confidence,
    recommendation: row.recommendation,
    summary: row.summary,
    detectedRecordCount: row.detectedRecordCount,
    targets: safeTargets(row.targetsJson),
    createdAt: row.createdAt,
  }));
  const history = listGarminJsonInboxHistory();

  return (
    <div className="space-y-9">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/imports" className="hover:text-[var(--foreground)]">
            Imports
          </Link>{" "}
          /{" "}
          <Link
            href="/workouts/garmin"
            className="hover:text-[var(--foreground)]"
          >
            Garmin
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Garmin file landing zone
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
          Quarantine JSON and FIT files from Garmin, identify their contents,
          and review a recommendation before anything enters Exercise OS.
          Classification and FIT decoding are deterministic and happen on this
          machine—no file contents are sent to an AI service.
        </p>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
            1 · Stage
          </p>
          <p className="mt-2 text-sm">
            Staged content stays in the local database.
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
            2 · Inspect
          </p>
          <p className="mt-2 text-sm">
            Content patterns determine type and destination; unknown files get
            a field-name and structure explanation without sample values.
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
            3 · Decide
          </p>
          <p className="mt-2 text-sm">
            Approval imports; discard permanently clears staged content.
          </p>
        </div>
      </section>

      <GarminJsonInboxUpload action={stageGarminJsonAction} />

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium">Awaiting your decision</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {pending.length} staged file{pending.length === 1 ? "" : "s"}
            </p>
          </div>
          <p className="max-w-xl text-right text-xs text-[var(--muted)]">
            “Use” is offered only when a supported destination exists. Unknown
            files remain staged instead of being guessed away.
          </p>
        </div>
        <GarminJsonInboxQueue
          items={pending}
          approveAction={approveGarminJsonAction}
          discardAction={discardGarminJsonAction}
        />
      </section>

      <section>
        <h2 className="text-sm font-medium">Recent decisions</h2>
        {history.length ? (
          <ul className="mt-3 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {history.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="break-all">{row.originalName}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {row.classification} · staged copy erased
                  </p>
                </div>
                <span
                  className={
                    row.status === "approved"
                      ? "text-emerald-300"
                      : "text-red-300"
                  }
                >
                  {row.status}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[var(--muted)]">
            No decisions recorded yet.
          </p>
        )}
      </section>
    </div>
  );
}
