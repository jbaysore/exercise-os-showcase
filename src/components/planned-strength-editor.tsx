"use client";

import {
  loadUnits,
  type LoadUnit,
  type PlannedStrengthExercise,
} from "@/lib/prescription";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm";

function emptyExercise(): PlannedStrengthExercise {
  return {
    name: "",
    sets: null,
    reps: null,
    load: null,
    loadUnit: "lb",
    restSeconds: null,
    notes: null,
  };
}

/**
 * Ordered strength exercise prescriptions for a plan session.
 * Controlled — parent owns the list (wizard state or form hidden JSON).
 */
export function PlannedStrengthEditor({
  value,
  onChange,
  hiddenName,
}: {
  value: PlannedStrengthExercise[];
  onChange: (next: PlannedStrengthExercise[]) => void;
  /** When set, also emit a hidden input for native form posts. */
  hiddenName?: string;
}) {
  const rows = value.length ? value : [emptyExercise()];

  function updateRow(index: number, patch: Partial<PlannedStrengthExercise>) {
    const next = rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
    onChange(next);
  }

  function setNum(
    index: number,
    key: "sets" | "reps" | "load" | "restSeconds",
    raw: string,
  ) {
    if (raw.trim() === "") {
      updateRow(index, { [key]: null });
      return;
    }
    const n = Number(raw);
    updateRow(index, { [key]: Number.isFinite(n) ? n : null });
  }

  return (
    <div className="space-y-3 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-[var(--muted)]">Exercises</p>
        <button
          type="button"
          onClick={() => onChange([...rows, emptyExercise()])}
          className="text-xs text-[var(--accent)] hover:underline"
        >
          Add exercise
        </button>
      </div>
      {hiddenName ? (
        <input
          type="hidden"
          name={hiddenName}
          value={JSON.stringify(
            rows.filter((row) => row.name.trim()),
          )}
        />
      ) : null}
      <ul className="space-y-3">
        {rows.map((row, index) => (
          <li
            key={index}
            className="grid gap-2 rounded-md border border-[var(--border)] p-3 sm:grid-cols-6"
          >
            <label className="block text-xs sm:col-span-6">
              <span className="text-[var(--muted)]">Name</span>
              <input
                value={row.name}
                onChange={(e) => updateRow(index, { name: e.target.value })}
                className={inputClass}
                placeholder="Back squat"
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Sets</span>
              <input
                type="number"
                min="0"
                step="1"
                value={row.sets ?? ""}
                onChange={(e) => setNum(index, "sets", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Reps</span>
              <input
                type="number"
                min="0"
                step="1"
                value={row.reps ?? ""}
                onChange={(e) => setNum(index, "reps", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Load</span>
              <input
                type="number"
                min="0"
                step="any"
                value={row.load ?? ""}
                onChange={(e) => setNum(index, "load", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Unit</span>
              <select
                value={row.loadUnit ?? "lb"}
                onChange={(e) =>
                  updateRow(index, {
                    loadUnit: e.target.value as LoadUnit,
                  })
                }
                className={inputClass}
              >
                {loadUnits.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit === "bw" ? "BW ×" : unit}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Rest (sec)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={row.restSeconds ?? ""}
                onChange={(e) => setNum(index, "restSeconds", e.target.value)}
                className={inputClass}
                placeholder="90"
              />
            </label>
            <div className="flex items-end sm:col-span-6">
              <button
                type="button"
                onClick={() =>
                  onChange(rows.filter((_, i) => i !== index))
                }
                className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]"
                disabled={rows.length <= 1 && !row.name}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
