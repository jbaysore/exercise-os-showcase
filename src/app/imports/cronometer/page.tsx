import { ImportPasteForm } from "@/components/import-paste-form";
import { importCronometerCsvAction } from "@/lib/actions";
import { listNutritionEntries } from "@/lib/cronometer";

export const dynamic = "force-dynamic";

export default function CronometerImportPage() {
  const entries = listNutritionEntries(30);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          Cronometer import
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Paste a Cronometer CSV export (daily summary or foods). Headers are
          matched flexibly for date, calories, protein, carbs, fat, fiber.
        </p>
      </header>
      <ImportPasteForm
        name="csv"
        label="Cronometer CSV"
        placeholder={"Date,Calories,Protein (g),Carbs (g),Fat (g),Fiber (g)\n2026-07-01,2200,160,200,70,30"}
        action={importCronometerCsvAction}
      />

      <section>
        <h2 className="text-sm font-medium">Recent nutrition entries</h2>
        {entries.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {entries.map((e) => (
              <li key={e.id} className="px-4 py-3 text-sm">
                <p className="font-medium">{e.entryDate}</p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {e.calories ?? "—"} kcal · P {e.proteinG ?? "—"} · C{" "}
                  {e.carbsG ?? "—"} · F {e.fatG ?? "—"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
