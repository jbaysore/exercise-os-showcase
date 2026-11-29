import Link from "next/link";
import { HealthSubnav } from "@/components/health-subnav";
import {
  createManualNutritionEntryAction,
  deleteNutritionEntryAction,
} from "@/lib/actions";
import {
  getNutritionDay,
  listNutritionDays,
  listNutritionEntriesForDay,
  nutritionTrendSummary,
} from "@/lib/nutrition";
import { FormWizard } from "@/components/form-wizard";

export const dynamic = "force-dynamic";

export default async function NutritionPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const sp = await searchParams;
  const days = listNutritionDays(30);
  const selectedDate = sp.date || days[0]?.date || new Date().toISOString().slice(0, 10);
  const selectedDay = getNutritionDay(selectedDate);
  const entries = listNutritionEntriesForDay(selectedDate);
  const trend = nutritionTrendSummary(14);
  const maxCalories = Math.max(1, ...days.map((d) => d.calories ?? 0));

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Nutrition</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Day view and trends across{" "}
          <Link href="/imports/cronometer" className="text-[var(--accent)]">
            Cronometer imports
          </Link>{" "}
          plus manual entries.
        </p>
        {trend.daysWithData > 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">
            {trend.daysWithData} of last {trend.windowDays} days logged: avg{" "}
            <span className="font-mono text-[var(--accent)]">
              {trend.avgCalories ?? "—"} kcal
            </span>
            {trend.avgProteinG != null ? (
              <>
                {" "}
                ·{" "}
                <span className="font-mono text-[var(--accent)]">
                  {trend.avgProteinG}g
                </span>{" "}
                protein
              </>
            ) : null}
          </p>
        ) : null}
      </header>

      <HealthSubnav />

      {days.length > 1 ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-medium">Calories — trend</h2>
          <div className="mt-4 flex h-28 items-end gap-1">
            {days
              .slice()
              .reverse()
              .map((d) => {
                const h = d.calories != null ? (d.calories / maxCalories) * 100 : 3;
                const isSelected = d.date === selectedDate;
                return (
                  <Link
                    key={d.date}
                    href={`/nutrition?date=${d.date}`}
                    title={`${d.date}: ${d.calories ?? "—"} kcal`}
                    className={`flex-1 rounded-t ${
                      isSelected ? "bg-[var(--accent)]" : "bg-[var(--accent)]/40"
                    }`}
                    style={{ height: `${Math.max(3, h)}%` }}
                  />
                );
              })}
          </div>
        </section>
      ) : null}

      <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium">Day view — {selectedDate}</h2>
          <form className="flex items-center gap-2" action="/nutrition">
            <input
              type="date"
              name="date"
              defaultValue={selectedDate}
              className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm"
            />
            <button
              type="submit"
              className="rounded-md border border-[var(--border)] px-2 py-1 text-xs"
            >
              Go
            </button>
          </form>
        </div>
        {selectedDay ? (
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            <div>
              <dt className="text-[var(--muted)]">Calories</dt>
              <dd className="font-mono">{selectedDay.calories ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Protein</dt>
              <dd className="font-mono">{selectedDay.proteinG ?? "—"}g</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Carbs</dt>
              <dd className="font-mono">{selectedDay.carbsG ?? "—"}g</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Fat</dt>
              <dd className="font-mono">{selectedDay.fatG ?? "—"}g</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Fiber</dt>
              <dd className="font-mono">{selectedDay.fiberG ?? "—"}g</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-4 text-sm text-[var(--muted)]">
            No entries for this day yet.
          </p>
        )}

        {entries.length > 0 ? (
          <ul className="mt-4 divide-y divide-[var(--border)] border-t border-[var(--border)]">
            {entries.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
              >
                <span className="text-[var(--muted)]">
                  {e.source}
                  {e.calories != null ? ` · ${e.calories} kcal` : ""}
                  {e.notes ? ` · ${e.notes}` : ""}
                </span>
                {e.source === "manual" ? (
                  <form action={deleteNutritionEntryAction}>
                    <input type="hidden" name="id" value={e.id} />
                    <button type="submit" className="btn btn-danger btn-sm">
                      Delete
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <FormWizard
        triggerLabel="+ Add manual entry"
        title="Add nutrition entry"
        saveLabel="Add entry"
        action={createManualNutritionEntryAction}
        steps={[
          {
            question: "Which day is this for?",
            hint: "Defaults to the day you are viewing.",
            fields: [
              {
                name: "entryDate",
                label: "Date",
                type: "date",
                required: true,
                defaultValue: selectedDate,
              },
            ],
          },
          {
            question: "What did the day add up to?",
            hint: "Fill in whatever you tracked — all optional.",
            fields: [
              { name: "calories", label: "Calories", type: "number", min: "0" },
              { name: "proteinG", label: "Protein (g)", type: "number", min: "0" },
              { name: "carbsG", label: "Carbs (g)", type: "number", min: "0" },
              { name: "fatG", label: "Fat (g)", type: "number", min: "0" },
              { name: "fiberG", label: "Fiber (g)", type: "number", min: "0" },
            ],
          },
          {
            question: "Anything worth noting?",
            fields: [{ name: "notes", label: "Notes" }],
          },
        ]}
      />
    </div>
  );
}
