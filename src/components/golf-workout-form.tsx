"use client";

import { useMemo, useState } from "react";
import { logGolfWorkoutAction } from "@/lib/actions";
import { SteppedForm } from "@/components/stepped-form";
import {
  defaultParFor,
  formatToPar,
  percentOf,
  scoreDistribution,
  scoreName,
  summarizeHoles,
  type HoleInput,
} from "@/lib/golf";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm";

type HoleRow = {
  holeNumber: number;
  par: string;
  strokes: string;
  putts: string;
  fairwayHit: "" | "hit" | "miss";
  gir: "" | "yes" | "no";
  penalties: string;
};

function blankHoles(count: number): HoleRow[] {
  return Array.from({ length: count }, (_, i) => ({
    holeNumber: i + 1,
    par: String(defaultParFor(i + 1, count) ?? 4),
    strokes: "",
    putts: "",
    fairwayHit: "",
    gir: "",
    penalties: "",
  }));
}

function toNumber(value: string) {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) ? n : null;
}

/**
 * Scorecard entry. The hole grid is the point — totals are derived from it
 * live, so what you see while entering is exactly what gets stored. Every
 * per-hole field is optional: fill in only strokes and you still get a valid
 * round, which is the difference between a scorecard you keep using and one
 * you abandon halfway through a season.
 */
export function GolfWorkoutForm({
  defaultStartedAt,
}: {
  defaultStartedAt: string;
}) {
  const [holeCount, setHoleCount] = useState(18);
  const [holes, setHoles] = useState<HoleRow[]>(() => blankHoles(18));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function resize(count: number) {
    setHoleCount(count);
    setHoles((current) => {
      const next = blankHoles(count);
      // Keep whatever has already been typed when switching 9 <-> 18.
      for (let i = 0; i < Math.min(count, current.length); i++) {
        next[i] = { ...current[i], holeNumber: i + 1 };
      }
      return next;
    });
  }

  function setHole(index: number, patch: Partial<HoleRow>) {
    setHoles((current) =>
      current.map((hole, i) => (i === index ? { ...hole, ...patch } : hole)),
    );
  }

  const parsed: HoleInput[] = useMemo(
    () =>
      holes.map((hole) => ({
        holeNumber: hole.holeNumber,
        par: toNumber(hole.par),
        strokes: toNumber(hole.strokes),
        putts: toNumber(hole.putts),
        fairwayHit: hole.fairwayHit === "" ? null : hole.fairwayHit === "hit",
        greenInRegulation: hole.gir === "" ? null : hole.gir === "yes",
        penalties: toNumber(hole.penalties),
      })),
    [holes],
  );

  const totals = useMemo(() => summarizeHoles(parsed), [parsed]);
  const distribution = useMemo(() => scoreDistribution(parsed), [parsed]);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    try {
      formData.set("holesJson", JSON.stringify(parsed));
      formData.set("holesPlayed", String(holeCount));
      await logGolfWorkoutAction(formData);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this round");
      setPending(false);
    }
  }

  return (
    <SteppedForm
      action={onSubmit}
      className="space-y-6"
      submitLabel={pending ? "Saving…" : "Save round"}
      submitDisabled={pending}
      footer={error ? <p className="text-sm text-red-400">{error}</p> : null}
      steps={[
        {
          title: "Course & round",
          content: (
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="field-grid gap-4">
                <label className="block text-sm sm:col-span-2">
                  <span className="text-[var(--muted)]">Course</span>
                  <input
                    name="courseName"
                    required
                    placeholder="Pebble Beach"
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Date and time</span>
                  <input
                    type="datetime-local"
                    name="startedAt"
                    required
                    defaultValue={defaultStartedAt}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Tees</span>
                  <input
                    name="tees"
                    placeholder="Blue"
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Holes</span>
                  <select
                    value={holeCount}
                    onChange={(e) => resize(Number(e.target.value))}
                    className={inputClass}
                  >
                    <option value={18}>18</option>
                    <option value={9}>9</option>
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Getting around</span>
                  <select
                    name="transport"
                    defaultValue="walked"
                    className={inputClass}
                  >
                    <option value="walked">Walked</option>
                    <option value="riding">Riding</option>
                    <option value="mixed">Mixed</option>
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">
                    Duration (minutes)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    name="durationMinutes"
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">
                    Distance walked (miles)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    name="distanceMiles"
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Weather</span>
                  <input
                    name="weather"
                    placeholder="Windy, 70°"
                    className={inputClass}
                  />
                </label>
              </div>
            </section>
          ),
        },
        {
          // The totals tiles stay on this step: they are derived from the card
          // live, and splitting them off would hide that relationship.
          title: "Scorecard",
          content: (
            <>
              <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="text-sm font-medium">Scorecard</h2>
                  <p className="text-xs text-[var(--muted)]">
                    Fill in what you tracked — strokes alone is enough.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[46rem] border-collapse text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
                        <th className="py-2 pr-2 font-medium">Hole</th>
                        <th className="py-2 pr-2 font-medium">Par</th>
                        <th className="py-2 pr-2 font-medium">Score</th>
                        <th className="py-2 pr-2 font-medium">Putts</th>
                        <th className="py-2 pr-2 font-medium">Fairway</th>
                        <th className="py-2 pr-2 font-medium">GIR</th>
                        <th className="py-2 pr-2 font-medium">Pen.</th>
                        <th className="py-2 font-medium">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {holes.map((hole, index) => {
                        const par = toNumber(hole.par);
                        const name = scoreName(toNumber(hole.strokes), par);
                        const isPar3 = par === 3;
                        return (
                          <tr
                            key={hole.holeNumber}
                            className="border-t border-[var(--border)]"
                          >
                            <td className="py-1.5 pr-2 text-[var(--muted)]">
                              {hole.holeNumber}
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                min="3"
                                max="6"
                                value={hole.par}
                                onChange={(e) =>
                                  setHole(index, { par: e.target.value })
                                }
                                className="w-14 rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                min="1"
                                max="20"
                                inputMode="numeric"
                                value={hole.strokes}
                                onChange={(e) =>
                                  setHole(index, { strokes: e.target.value })
                                }
                                className="w-16 rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                min="0"
                                max="10"
                                inputMode="numeric"
                                value={hole.putts}
                                onChange={(e) =>
                                  setHole(index, { putts: e.target.value })
                                }
                                className="w-16 rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                              />
                            </td>
                            <td className="py-1.5 pr-2">
                              {isPar3 ? (
                                <span className="text-xs text-[var(--muted)]">
                                  —
                                </span>
                              ) : (
                                <select
                                  value={hole.fairwayHit}
                                  onChange={(e) =>
                                    setHole(index, {
                                      fairwayHit: e.target
                                        .value as HoleRow["fairwayHit"],
                                    })
                                  }
                                  className="rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                                >
                                  <option value="">–</option>
                                  <option value="hit">Hit</option>
                                  <option value="miss">Miss</option>
                                </select>
                              )}
                            </td>
                            <td className="py-1.5 pr-2">
                              <select
                                value={hole.gir}
                                onChange={(e) =>
                                  setHole(index, {
                                    gir: e.target.value as HoleRow["gir"],
                                  })
                                }
                                className="rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                              >
                                <option value="">–</option>
                                <option value="yes">Yes</option>
                                <option value="no">No</option>
                              </select>
                            </td>
                            <td className="py-1.5 pr-2">
                              <input
                                type="number"
                                min="0"
                                max="9"
                                value={hole.penalties}
                                onChange={(e) =>
                                  setHole(index, { penalties: e.target.value })
                                }
                                className="w-14 rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                              />
                            </td>
                            <td className="py-1.5 text-xs capitalize text-[var(--muted)]">
                              {name ?? ""}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="tile-grid gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)]">Score</p>
                  <p className="mt-2 text-2xl font-semibold">
                    {totals.totalScore ?? "—"}{" "}
                    <span className="text-base font-normal text-[var(--accent)]">
                      {totals.toPar != null ? formatToPar(totals.toPar) : ""}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {totals.holesEntered} of {holeCount} holes
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)]">Putts</p>
                  <p className="mt-2 text-2xl font-semibold">
                    {totals.totalPutts ?? "—"}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)]">Fairways</p>
                  <p className="mt-2 text-2xl font-semibold">
                    {totals.fairwaysHit != null
                      ? `${totals.fairwaysHit}/${totals.fairwayAttempts}`
                      : "—"}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {percentOf(totals.fairwaysHit, totals.fairwayAttempts) !=
                    null
                      ? `${percentOf(totals.fairwaysHit, totals.fairwayAttempts)}%`
                      : "not tracked"}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)]">Greens</p>
                  <p className="mt-2 text-2xl font-semibold">
                    {totals.greensInRegulation != null
                      ? `${totals.greensInRegulation}/${totals.girAttempts}`
                      : "—"}
                  </p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {percentOf(totals.greensInRegulation, totals.girAttempts) !=
                    null
                      ? `${percentOf(totals.greensInRegulation, totals.girAttempts)}%`
                      : "not tracked"}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)]">Card</p>
                  <p className="mt-2 text-sm">
                    {distribution.birdie +
                      distribution.eagle +
                      distribution.albatross}{" "}
                    under · {distribution.par} par ·{" "}
                    {distribution.bogey +
                      distribution.double +
                      distribution["triple+"]}{" "}
                    over
                  </p>
                </div>
              </section>
            </>
          ),
        },
        {
          title: "Notes",
          content: (
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Notes</span>
              <textarea name="notes" rows={3} className={inputClass} />
            </label>
          ),
        },
      ]}
    />
  );
}
