"use client";

import { useMemo, useState } from "react";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import {
  createStrengthWorkoutAction,
  updateStrengthWorkoutAction,
} from "@/lib/actions";
import {
  EquipmentPicker,
  type EquipmentOption,
} from "@/components/equipment-picker";
import { SteppedForm } from "@/components/stepped-form";
import {
  CircuitBlockEditor,
  circuitDraftHasStations,
  circuitDraftToPayload,
  emptyCircuitDraft,
  type CircuitDraft,
} from "@/components/circuit-block-editor";

type SetDraft = {
  reps: string;
  weight: string;
  notes: string;
};

type ExerciseDraft = {
  name: string;
  setupNotes: string;
  restSeconds: string;
  section: "warmup" | "main" | "cooldown";
  sets: SetDraft[];
};

const emptyExercise = (): ExerciseDraft => ({
  name: "",
  setupNotes: "",
  restSeconds: "",
  section: "main",
  sets: [{ reps: "", weight: "", notes: "" }],
});

/** One part of the session, in the order it was done. */
type SessionItem =
  | { kind: "exercise"; key: number; exercise: ExerciseDraft }
  | { kind: "circuit"; key: number; circuit: CircuitDraft };

export type StrengthFormInitial = {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  exercises: Array<ExerciseDraft & { sortOrder?: number }>;
  /** Circuit parts, placed among the exercises by `sortOrder`. */
  circuits?: Array<{ sortOrder: number; draft: CircuitDraft }>;
};

let nextItemKey = 0;
const itemKey = () => ++nextItemKey;

function initialItems(initial?: StrengthFormInitial): SessionItem[] {
  const exercises = (initial?.exercises ?? []).map((ex, index) => ({
    order: ex.sortOrder ?? index,
    item: { kind: "exercise", key: itemKey(), exercise: ex } as SessionItem,
  }));
  const circuits = (initial?.circuits ?? []).map((c) => ({
    order: c.sortOrder,
    item: { kind: "circuit", key: itemKey(), circuit: c.draft } as SessionItem,
  }));
  const items = [...exercises, ...circuits]
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.item);
  return items.length
    ? items
    : [{ kind: "exercise", key: itemKey(), exercise: emptyExercise() }];
}

export function StrengthWorkoutForm({
  mode = "strength",
  equipment,
  planSessionId,
  workoutId,
  initial,
  selectedEquipmentIds = [],
}: {
  mode?: "strength" | "calisthenics";
  equipment: EquipmentOption[];
  planSessionId?: number;
  workoutId?: number;
  initial?: StrengthFormInitial;
  selectedEquipmentIds?: number[];
}) {
  const isEdit = workoutId != null;
  const [items, setItems] = useState<SessionItem[]>(() => initialItems(initial));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Exercises and circuits share one position sequence, so the session reads
  // back in the order it was done.
  const exercisesJson = useMemo(
    () =>
      JSON.stringify(
        items
          .map((item, sortOrder) => ({ item, sortOrder }))
          .filter(
            (entry): entry is { item: Extract<SessionItem, { kind: "exercise" }>; sortOrder: number } =>
              entry.item.kind === "exercise" && Boolean(entry.item.exercise.name.trim()),
          )
          .map(({ item: { exercise: ex }, sortOrder }) => {
            const restRaw = ex.restSeconds.trim();
            const restSeconds = restRaw === "" ? null : Number(restRaw);
            return {
              name: ex.name.trim(),
              setupNotes: ex.setupNotes.trim() || null,
              restSeconds:
                restSeconds != null &&
                Number.isFinite(restSeconds) &&
                restSeconds >= 0
                  ? Math.round(restSeconds)
                  : null,
              section: ex.section,
              sortOrder,
              sets: ex.sets
                .map((s, i) => ({
                  setNumber: i + 1,
                  reps: Number(s.reps),
                  weight: s.weight ? Number(s.weight) : null,
                  weightUnit: "lb",
                  notes: s.notes.trim() || null,
                }))
                .filter((s) => Number.isFinite(s.reps) && s.reps > 0),
            };
          })
          .filter((ex) => ex.sets.length > 0),
      ),
    [items],
  );
  const circuitsJson = useMemo(
    () =>
      JSON.stringify(
        items.flatMap((item, sortOrder) =>
          item.kind === "circuit" && circuitDraftHasStations(item.circuit)
            ? [circuitDraftToPayload(item.circuit, sortOrder)]
            : [],
        ),
      ),
    [items],
  );

  function updateExercise(key: number, exercise: ExerciseDraft) {
    setItems((prev) =>
      prev.map((item) => (item.key === key && item.kind === "exercise" ? { ...item, exercise } : item)),
    );
  }

  function updateCircuit(key: number, circuit: CircuitDraft) {
    setItems((prev) =>
      prev.map((item) => (item.key === key && item.kind === "circuit" ? { ...item, circuit } : item)),
    );
  }

  function moveItem(index: number, delta: number) {
    setItems((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function removeItem(key: number) {
    setItems((prev) => prev.filter((item) => item.key !== key));
  }

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    formData.set("exercisesJson", exercisesJson);
    formData.set("circuitsJson", circuitsJson);
    formData.set("type", mode);
    if (planSessionId != null) {
      formData.set("planSessionId", String(planSessionId));
    }
    if (workoutId != null) {
      formData.set("id", String(workoutId));
    }
    try {
      if (isEdit) {
        await updateStrengthWorkoutAction(formData);
      } else {
        await createStrengthWorkoutAction(formData);
        setItems(initialItems());
        (
          document.getElementById("strength-form") as HTMLFormElement | null
        )?.reset();
      }
    } catch (e) {
      if (isRedirectError(e)) throw e;
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setPending(false);
    }
  }

  return (
    <SteppedForm
      id="strength-form"
      action={onSubmit}
      className="space-y-6"
      submitLabel={
        pending
          ? "Saving…"
          : isEdit
            ? `Update ${mode} workout`
            : `Save ${mode} workout`
      }
      submitDisabled={pending}
      footer={error ? <p className="text-sm text-red-400">{error}</p> : null}
      steps={[
        {
          title: "When & where",
          content: (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Date / time</span>
                <input
                  required
                  name="startedAt"
                  type="datetime-local"
                  defaultValue={initial?.startedAt}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Location</span>
                <input
                  name="location"
                  defaultValue={initial?.location ?? ""}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                />
              </label>
            </div>
          ),
        },
        {
          title: "Exercises & circuits",
          content: (
            <>
              <div className="space-y-4">
                {items.map((item, itemIndex) => {
                  const controls = (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Move up"
                        disabled={itemIndex === 0}
                        onClick={() => moveItem(itemIndex, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Move down"
                        disabled={itemIndex === items.length - 1}
                        onClick={() => moveItem(itemIndex, 1)}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={item.kind === "circuit" ? "Remove circuit" : "Remove exercise"}
                        disabled={items.length === 1}
                        onClick={() => removeItem(item.key)}
                      >
                        ×
                      </button>
                    </div>
                  );
                  if (item.kind === "circuit") {
                    return (
                      <div
                        key={item.key}
                        className="rounded-lg border border-[var(--accent)]/40 bg-[var(--surface)] p-4"
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--accent)]">
                            Circuit
                          </p>
                          {controls}
                        </div>
                        <CircuitBlockEditor
                          value={item.circuit}
                          onChange={(circuit) => updateCircuit(item.key, circuit)}
                          showSection
                        />
                      </div>
                    );
                  }
                  const ex = item.exercise;
                  return (
                  <div
                    key={item.key}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <div className="mb-2 flex justify-end">{controls}</div>
                    <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                      <label className="block text-sm">
                        <span className="text-[var(--muted)]">Exercise</span>
                        <input
                          value={ex.name}
                          onChange={(e) => {
                            updateExercise(item.key, { ...ex, name: e.target.value });
                          }}
                          className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                          placeholder="Back squat"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="text-[var(--muted)]">Section</span>
                        <select
                          value={ex.section}
                          onChange={(e) => {
                            updateExercise(item.key, {
                              ...ex,
                              section: e.target
                                .value as ExerciseDraft["section"],
                            });
                          }}
                          className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                        >
                          <option value="warmup">Warm-up</option>
                          <option value="main">Main</option>
                          <option value="cooldown">Cool-down</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_140px]">
                      <label className="block text-sm">
                        <span className="text-[var(--muted)]">
                          Setup / positional notes
                        </span>
                        <input
                          value={ex.setupNotes}
                          onChange={(e) => {
                            updateExercise(item.key, {
                              ...ex,
                              setupNotes: e.target.value,
                            });
                          }}
                          className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="text-[var(--muted)]">
                          Rest between sets (sec)
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={ex.restSeconds}
                          onChange={(e) => {
                            updateExercise(item.key, {
                              ...ex,
                              restSeconds: e.target.value,
                            });
                          }}
                          placeholder="90"
                          className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                        />
                      </label>
                    </div>

                    <div className="mt-4 space-y-2">
                      <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                        Sets
                      </p>
                      {ex.sets.map((set, setIndex) => (
                        <div
                          key={setIndex}
                          className="grid grid-cols-[70px_1fr_1fr_1.4fr] gap-2"
                        >
                          <div className="flex items-center text-xs text-[var(--muted)]">
                            Set {setIndex + 1}
                          </div>
                          <input
                            value={set.reps}
                            onChange={(e) => {
                              const sets = [...ex.sets];
                              sets[setIndex] = { ...set, reps: e.target.value };
                              updateExercise(item.key, { ...ex, sets });
                            }}
                            placeholder="Reps"
                            className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm"
                          />
                          <input
                            value={set.weight}
                            onChange={(e) => {
                              const sets = [...ex.sets];
                              sets[setIndex] = {
                                ...set,
                                weight: e.target.value,
                              };
                              updateExercise(item.key, { ...ex, sets });
                            }}
                            placeholder={
                              mode === "calisthenics"
                                ? "Added weight (blank = bodyweight)"
                                : "Weight (lb)"
                            }
                            className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm"
                          />
                          <input
                            value={set.notes}
                            onChange={(e) => {
                              const sets = [...ex.sets];
                              sets[setIndex] = {
                                ...set,
                                notes: e.target.value,
                              };
                              updateExercise(item.key, { ...ex, sets });
                            }}
                            placeholder="Notes"
                            className="rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm"
                          />
                        </div>
                      ))}
                      <button
                        type="button"
                        className="text-sm text-[var(--accent)]"
                        onClick={() => {
                          updateExercise(item.key, {
                            ...ex,
                            sets: [
                              ...ex.sets,
                              { reps: "", weight: "", notes: "" },
                            ],
                          });
                        }}
                      >
                        + Add set
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className="rounded-md border border-[var(--border)] px-3 py-2 text-sm"
                  onClick={() =>
                    setItems((prev) => [
                      ...prev,
                      { kind: "exercise", key: itemKey(), exercise: emptyExercise() },
                    ])
                  }
                >
                  + Add exercise
                </button>
                <button
                  type="button"
                  className="rounded-md border border-[var(--border)] px-3 py-2 text-sm"
                  onClick={() =>
                    setItems((prev) => {
                      const circuit = {
                        kind: "circuit" as const,
                        key: itemKey(),
                        circuit: emptyCircuitDraft(),
                      };
                      // A fresh form's untouched first exercise gives way, so
                      // "start with a circuit" is one click.
                      const untouched =
                        prev.length === 1 &&
                        prev[0].kind === "exercise" &&
                        !prev[0].exercise.name.trim();
                      return untouched ? [circuit, ...prev] : [...prev, circuit];
                    })
                  }
                >
                  + Add circuit
                </button>
              </div>
              <p className="text-xs text-[var(--muted)]">
                A circuit rotates through its stations on an on/off clock; use the arrows to put it
                before or after your one-by-one exercises.
              </p>
            </>
          ),
        },
        {
          title: "Gear & notes",
          content: (
            <>
              <EquipmentPicker
                equipment={equipment}
                selectedIds={selectedEquipmentIds}
              />
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Session notes</span>
                <textarea
                  name="notes"
                  rows={3}
                  defaultValue={initial?.notes ?? ""}
                  className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                />
              </label>
            </>
          ),
        },
      ]}
    />
  );
}
