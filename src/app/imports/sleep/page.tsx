import Link from "next/link";

import { ImportPasteForm } from "@/components/import-paste-form";
import { importSleepJsonAction } from "@/lib/actions";

export default function SleepImportPage() {
  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href="/imports" className="hover:text-[var(--foreground)]">
            Imports
          </Link>{" "}
          / Sleep
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Import sleep data
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          Paste Garmin-style sleep JSON to add nightly sleep sessions. Manual
          sleep logging remains available in Health.
        </p>
      </header>

      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
        <ImportPasteForm
          name="json"
          label="Sleep JSON"
          placeholder='[{"calendarDate":"2026-07-28","sleepTimeSeconds":27000,"sleepStartTimestampLocal":"2026-07-27T23:10:00","sleepEndTimestampLocal":"2026-07-28T06:40:00"}]'
          action={importSleepJsonAction}
        />
      </section>
    </div>
  );
}
