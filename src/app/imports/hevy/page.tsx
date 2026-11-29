import { ImportPasteForm } from "@/components/import-paste-form";
import { importHevyJsonAction } from "@/lib/actions";

export default function HevyImportPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Hevy import</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Paste a workout object, an array, or {"{ workouts: [] }"}. Weights in
          kg are converted to lb.
        </p>
      </header>
      <ImportPasteForm
        name="json"
        label="Hevy JSON"
        placeholder='{"id":"abc","title":"Push","start_time":"2026-07-01T17:00:00","exercises":[{"title":"Bench Press","sets":[{"reps":5,"weight_kg":100}]}]}'
        action={importHevyJsonAction}
      />
    </div>
  );
}
