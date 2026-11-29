import {
  createEquipmentAction,
  retireEquipmentAction,
} from "@/lib/actions";
import {
  equipmentCategoryLabel,
  equipmentUsageCount,
  equipmentUsageMiles,
  listEquipment,
} from "@/lib/equipment";
import { equipmentCategories } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default function EquipmentPage() {
  const items = listEquipment(true).map((e) => ({
    ...e,
    mileage: e.category === "bike" ? equipmentUsageMiles(e.id) : null,
    usageCount: equipmentUsageCount(e.id),
  }));

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Equipment</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          General gear registry beyond shoes — bikes, belts, watches, braces,
          and more. Attach items to workouts from any log form.
        </p>
      </header>

      <form
        action={createEquipmentAction}
        className="grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2"
      >
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Name</span>
          <input
            required
            name="name"
            placeholder="Trek Domane / Lifting belt / Garmin Fenix"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Category</span>
          <select
            name="category"
            defaultValue="other"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          >
            {equipmentCategories.map((c) => (
              <option key={c} value={c}>
                {equipmentCategoryLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Brand</span>
          <input
            name="brand"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Model</span>
          <input
            name="model"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Initial mileage (mi, bikes)</span>
          <input
            name="initialMileageMiles"
            type="number"
            step="0.1"
            min="0"
            defaultValue={0}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Notes</span>
          <textarea
            name="notes"
            rows={2}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="btn btn-primary"
          >
            Add equipment
          </button>
        </div>
      </form>

      <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        {items.length === 0 ? (
          <li className="px-4 py-3 text-sm text-[var(--muted)]">
            No equipment yet.
          </li>
        ) : (
          items.map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <p className="text-sm font-medium">
                  {e.name}{" "}
                  <span className="text-[var(--muted)]">
                    · {equipmentCategoryLabel(e.category)}
                  </span>
                  {e.retired ? (
                    <span className="ml-2 text-xs text-[var(--muted)]">
                      retired
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {[e.brand, e.model].filter(Boolean).join(" · ") || "—"}
                  {e.mileage != null ? ` · ${e.mileage.toFixed(1)} mi` : ""}
                  {` · used on ${e.usageCount} workout${e.usageCount === 1 ? "" : "s"}`}
                </p>
              </div>
              {!e.retired ? (
                <form action={retireEquipmentAction}>
                  <input type="hidden" name="id" value={e.id} />
                  <button type="submit" className="btn btn-ghost btn-sm">
                    Retire
                  </button>
                </form>
              ) : null}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
