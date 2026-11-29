"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  goalKinds,
  goalPriorities,
  goalPriorityLabels,
  type Goal,
  type GoalKind,
} from "@/lib/db/schema";
import {
  fieldsForKind,
  primaryFields,
  unitFieldFor,
  type GoalFieldDef,
} from "@/lib/goal-fields";
import { updateGoalAction } from "@/lib/actions";

function unitDefault(unit: GoalFieldDef, saved: string) {
  const options = unit.options ?? [];
  return options.some((option) => option.value === saved)
    ? saved
    : (options[0]?.value ?? "");
}

/**
 * Editing is one page, not the creation wizard's three steps: you come here to
 * change one thing (usually a date), and stepping through basics and targets
 * to reach it would be worse than the problem.
 */
export function GoalEditForm({
  goal,
  fields: savedFields,
}: {
  goal: Goal;
  fields: Record<string, unknown>;
}) {
  const [kind, setKind] = useState<GoalKind>(goal.kind);
  // Tracked only to bound the end date, so a backwards window is caught in the
  // browser rather than by the server-side guard.
  const [startDate, setStartDate] = useState(goal.startDate ?? "");
  const defs = useMemo(() => fieldsForKind(kind), [kind]);
  const kindChanged = kind !== goal.kind;

  const value = (key: string) => {
    const raw = savedFields[key];
    return raw == null ? "" : String(raw);
  };

  const inputClass =
    "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

  return (
    <form
      action={updateGoalAction}
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)]"
    >
      <input type="hidden" name="id" value={goal.id} />

      <div className="space-y-6 p-5 sm:p-6">
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h2 className="font-medium">The outcome</h2>
          </div>
          <label className="block text-sm sm:col-span-2">
            <span className="text-[var(--muted)]">Name</span>
            <input required name="name" defaultValue={goal.name} className={inputClass} />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Kind</span>
            <select
              name="kind"
              className={inputClass}
              value={kind}
              onChange={(event) => setKind(event.target.value as GoalKind)}
            >
              {goalKinds.map((option) => (
                <option key={option} value={option}>
                  {option.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Priority</span>
            <select
              name="priority"
              defaultValue={goal.priority}
              className={inputClass}
            >
              {goalPriorities.map((priority) => (
                <option key={priority} value={priority}>
                  {goalPriorityLabels[priority]}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Start date · optional</span>
            <input
              name="startDate"
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">End date · optional</span>
            <input
              name="endDate"
              type="date"
              min={startDate || undefined}
              defaultValue={goal.endDate ?? ""}
              className={inputClass}
            />
            <span className="mt-1 block text-xs text-[var(--muted)]">
              Both dates set the window progress checks measure pace against,
              and prefill how long repeating retests run for.
            </span>
          </label>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <h2 className="font-medium">Details</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {kindChanged
                ? `These belong to the kind, so saving as “${kind.replaceAll("_", " ")}” replaces the ${goal.kind.replaceAll("_", " ")} details above.`
                : "These fields change to match the goal kind."}
            </p>
          </div>
          {primaryFields(defs).length ? (
            primaryFields(defs).map((field) => {
              const unit = unitFieldFor(defs, field.key);
              return (
                <label key={field.key} className="block text-sm">
                  <span className="text-[var(--muted)]">{field.label} · optional</span>
                  <div className="mt-1 flex gap-2">
                    <input
                      name={`field_${field.key}`}
                      type={
                        field.inputType === "number"
                          ? "number"
                          : field.inputType === "date"
                            ? "date"
                            : "text"
                      }
                      step={field.inputType === "number" ? "any" : undefined}
                      placeholder={field.placeholder}
                      // Switching kind swaps the whole field set, so remount
                      // rather than carry the old kind's value into a new box.
                      key={`${kind}-${field.key}`}
                      defaultValue={kindChanged ? "" : value(field.key)}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                    />
                    {unit ? (
                      <select
                        name={`field_${unit.key}`}
                        aria-label={unit.label}
                        key={`${kind}-${unit.key}`}
                        // Always a defined option value: a saved unit the
                        // current kind does not offer falls back to the first.
                        defaultValue={unitDefault(unit, kindChanged ? "" : value(unit.key))}
                        className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-2"
                      >
                        {unit.options?.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : null}
                  </div>
                </label>
              );
            })
          ) : (
            <p className="text-sm text-[var(--muted)] sm:col-span-2">
              This goal kind does not need extra structured details.
            </p>
          )}
        </section>

        <label className="block text-sm">
          <span className="text-[var(--muted)]">Notes · optional</span>
          <textarea
            name="notes"
            rows={3}
            defaultValue={goal.notes ?? ""}
            className={inputClass}
          />
        </label>

        <p className="text-xs text-[var(--muted)]">
          Targets and measurements are edited on the{" "}
          <Link href={`/goals/${goal.id}`} className="text-[var(--accent)]">
            goal page
          </Link>
          .
        </p>
      </div>

      <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-4">
        <Link href={`/goals/${goal.id}`} className="text-sm text-[var(--muted)]">
          Cancel
        </Link>
        <button
          type="submit"
          className="btn btn-primary"
        >
          Save goal
        </button>
      </div>
    </form>
  );
}
