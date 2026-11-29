import { ImportPasteForm } from "@/components/import-paste-form";
import { importCalendarTextAction } from "@/lib/actions";

export default function CalendarImportPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          Calendar transcription
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          One entry per line. Examples:
        </p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs text-[var(--muted)]">
{`2024-03-12 | easy 5 mi | felt good
03/15/2024 - Back squat 5x5 @ 185
2024-03-18 threshold 8k`}
        </pre>
      </header>
      <ImportPasteForm
        name="text"
        label="Transcribed calendar"
        placeholder="2024-03-12 | easy 5 mi"
        action={importCalendarTextAction}
        mono={false}
        rows={16}
      />
    </div>
  );
}
