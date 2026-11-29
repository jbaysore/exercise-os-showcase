import Link from "next/link";
import { ImportHealthRepairForm } from "@/components/import-health-repair-form";
import { repairImportHealthAction } from "@/lib/actions";
import { scanImportHealth } from "@/lib/import-health";

export const dynamic = "force-dynamic";

export default async function ImportHealthPage({
  searchParams,
}: {
  searchParams: Promise<{
    repaired?: string;
    skipped?: string;
    backup?: string;
  }>;
}) {
  const params = await searchParams;
  const report = scanImportHealth();
  const repaired = Number(params.repaired ?? 0);
  const skipped = Number(params.skipped ?? 0);

  return (
    <div className="space-y-7">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/imports" className="hover:text-[var(--foreground)]">
            Imports
          </Link>{" "}
          / Health
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Import Health
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
              Deterministic, read-only integrity checks identify known importer
              mistakes. Nothing is changed until you select issues and approve
              a backed-up repair.
            </p>
          </div>
          <Link
            href="/imports/health"
            className="rounded-md border border-[var(--border)] px-3 py-2 text-sm hover:bg-[var(--surface-hover)]"
          >
            Run scan again
          </Link>
        </div>
      </header>

      {repaired > 0 || skipped > 0 ? (
        <section className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-4 text-sm">
          <p className="font-medium">
            Repaired {repaired} issue{repaired === 1 ? "" : "s"}.
          </p>
          {params.backup ? (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Safety backup: <code>{params.backup}</code> in the database’s
              local <code>backups</code> folder.
            </p>
          ) : null}
          {skipped ? (
            <p className="mt-1 text-xs text-[var(--muted)]">
              {skipped} stale selection{skipped === 1 ? " was" : "s were"}
              already absent and safely skipped.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
            Issues found
          </p>
          <p className="mt-2 text-2xl font-semibold">{report.issueCount}</p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
            Safe to repair
          </p>
          <p className="mt-2 text-2xl font-semibold text-emerald-300">
            {report.repairableCount}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
            Manual review
          </p>
          <p className="mt-2 text-2xl font-semibold text-amber-300">
            {report.blockedCount}
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
          Active detector
        </p>
        <h2 className="mt-2 text-sm font-medium">
          {report.detectors[0].title} · v{report.detectors[0].version}
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {report.detectors[0].description}
        </p>
        <p className="mt-2 text-xs text-[var(--muted)]">
          Scan generated {report.generatedAt}
        </p>
      </section>

      {report.issues.length ? (
        <ImportHealthRepairForm
          issues={report.issues}
          action={repairImportHealthAction}
        />
      ) : (
        <section className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-6">
          <h2 className="text-sm font-medium text-emerald-200">
            No known import corruption found
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            All active detector checks passed. Future detector versions can be
            added without changing or automatically rewriting existing data.
          </p>
        </section>
      )}
    </div>
  );
}
