import { createShoeAction, retireShoeAction } from "@/lib/actions";
import { listShoes, shoeMileageMiles } from "@/lib/shoes";

export const dynamic = "force-dynamic";

export default function ShoesPage() {
  const shoes = listShoes(true).map((s) => ({
    ...s,
    mileage: shoeMileageMiles(s.id),
  }));

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Shoes</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          First-class gear with mileage from linked runs.
        </p>
      </header>

      <form
        action={createShoeAction}
        className="grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-2"
      >
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Name</span>
          <input
            required
            name="name"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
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
          <span className="text-[var(--muted)]">Initial mileage (mi)</span>
          <input
            name="initialMileageMiles"
            type="number"
            step="0.1"
            min="0"
            defaultValue={0}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Insole notes</span>
          <input
            name="insoleNotes"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="btn btn-primary"
          >
            Add shoe
          </button>
        </div>
      </form>

      <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        {shoes.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
          >
            <div>
              <p className="text-sm font-medium">
                {s.name}
                {s.retired ? (
                  <span className="ml-2 text-xs text-[var(--muted)]">retired</span>
                ) : null}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {[s.brand, s.model].filter(Boolean).join(" · ") || "—"}
                {" · "}
                {s.mileage.toFixed(1)} mi
              </p>
            </div>
            {!s.retired ? (
              <form action={retireShoeAction}>
                <input type="hidden" name="id" value={s.id} />
                <button type="submit" className="btn btn-ghost btn-sm">
                  Retire
                </button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
