"use client";

import { useMemo } from "react";
import { CircuitTimer, type CircuitTimerResult } from "@/components/circuit-timer";
import {
  circuitDurationSeconds,
  describeCircuit,
  formatClock,
  parseRepsJson,
  type CircuitClock,
} from "@/lib/circuit";

export type StationDraft = {
  name: string;
  weight: string;
  notes: string;
  /** One entry per round; "" = not counted. */
  reps: string[];
};

/** Every field as typed, so the editor stays fully controlled. */
export type CircuitDraft = {
  name: string;
  section: "warmup" | "main" | "cooldown";
  work: string;
  rest: string;
  rounds: string;
  roundRest: string;
  /** "" = all rounds. */
  roundsCompleted: string;
  durationMinutes: string;
  durationSecs: string;
  stations: StationDraft[];
};

type StoredBlock = {
  name: string | null;
  section: string;
  workSeconds: number;
  restSeconds: number;
  rounds: number;
  roundRestSeconds: number;
  roundsCompleted: number | null;
  durationSeconds: number | null;
  exercises: Array<{
    name: string;
    weight: number | null;
    notes: string | null;
    repsJson: string;
  }>;
};

const PRESETS = [
  { label: "40 / 20", work: 40, rest: 20 },
  { label: "45 / 15", work: 45, rest: 15 },
  { label: "30 / 30", work: 30, rest: 30 },
  { label: "Tabata 20 / 10", work: 20, rest: 10 },
] as const;

const emptyStation = (): StationDraft => ({ name: "", weight: "", notes: "", reps: [] });

export function emptyCircuitDraft(section: CircuitDraft["section"] = "main"): CircuitDraft {
  return {
    name: "",
    section,
    work: "40",
    rest: "20",
    rounds: "3",
    roundRest: "60",
    roundsCompleted: "",
    durationMinutes: "",
    durationSecs: "",
    stations: [emptyStation(), emptyStation(), emptyStation()],
  };
}

/**
 * A stored block as an editable draft. `withResults: false` copies only the
 * stations and clock — repeating a circuit, not re-logging its reps.
 */
export function circuitDraftFromBlock(block: StoredBlock, withResults = true): CircuitDraft {
  const section =
    block.section === "warmup" || block.section === "cooldown" ? block.section : "main";
  return {
    name: block.name ?? "",
    section,
    work: String(block.workSeconds),
    rest: String(block.restSeconds),
    rounds: String(block.rounds),
    roundRest: String(block.roundRestSeconds),
    roundsCompleted:
      withResults && block.roundsCompleted != null ? String(block.roundsCompleted) : "",
    durationMinutes:
      withResults && block.durationSeconds != null
        ? String(Math.floor(block.durationSeconds / 60))
        : "",
    durationSecs:
      withResults && block.durationSeconds != null ? String(block.durationSeconds % 60) : "",
    stations: block.exercises.map((ex) => ({
      name: ex.name,
      weight: ex.weight != null ? String(ex.weight) : "",
      notes: ex.notes ?? "",
      reps: withResults
        ? parseRepsJson(ex.repsJson).map((r) => (r != null ? String(r) : ""))
        : [],
    })),
  };
}

function wholeOr(value: string, fallback: number) {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

function roundCountOf(draft: CircuitDraft) {
  return Math.min(100, Math.max(1, wholeOr(draft.rounds, 1)));
}

export function circuitClockOf(draft: CircuitDraft): CircuitClock {
  return {
    stationCount: draft.stations.filter((s) => s.name.trim()).length,
    rounds: roundCountOf(draft),
    workSeconds: wholeOr(draft.work, 0),
    restSeconds: wholeOr(draft.rest, 0),
    roundRestSeconds: wholeOr(draft.roundRest, 0),
  };
}

/** True once a draft has anything worth saving. */
export function circuitDraftHasStations(draft: CircuitDraft) {
  return draft.stations.some((s) => s.name.trim());
}

/** The JSON payload the server's circuit validator reads. */
export function circuitDraftToPayload(draft: CircuitDraft, sortOrder?: number) {
  const rounds = roundCountOf(draft);
  const minutes = draft.durationMinutes.trim();
  const secs = draft.durationSecs.trim();
  const durationSeconds =
    minutes === "" && secs === "" ? null : wholeOr(minutes, 0) * 60 + wholeOr(secs, 0);
  return {
    name: draft.name.trim() || null,
    section: draft.section,
    sortOrder,
    workSeconds: Number(draft.work),
    restSeconds: wholeOr(draft.rest, 0),
    rounds: Number(draft.rounds),
    roundRestSeconds: wholeOr(draft.roundRest, 0),
    roundsCompleted: draft.roundsCompleted === "" ? null : Number(draft.roundsCompleted),
    durationSeconds,
    exercises: draft.stations
      .filter((s) => s.name.trim())
      .map((s) => {
        const weight = s.weight.trim() === "" ? null : Number(s.weight);
        return {
          name: s.name.trim(),
          weight: weight != null && Number.isFinite(weight) && weight > 0 ? weight : null,
          weightUnit: "lb",
          notes: s.notes.trim() || null,
          reps: Array.from({ length: rounds }, (_, r) => {
            const raw = (s.reps[r] ?? "").trim();
            const n = Number(raw);
            return raw !== "" && Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
          }),
        };
      }),
  };
}

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";
const cellClass =
  "w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm";

/**
 * Stations, clock, live timer and results for one circuit. Fully controlled,
 * so the standalone circuit logger and a strength session's circuit parts use
 * the same editor. `parts` picks what to show, letting the circuit logger
 * split setup and results across its own steps.
 */
export function CircuitBlockEditor({
  value,
  onChange,
  parts = "all",
  showSection = false,
}: {
  value: CircuitDraft;
  onChange: (next: CircuitDraft) => void;
  parts?: "all" | "setup" | "results";
  showSection?: boolean;
}) {
  const clock = useMemo(() => circuitClockOf(value), [value]);
  const named = value.stations.filter((s) => s.name.trim());
  const roundCount = roundCountOf(value);
  const doneRounds = value.roundsCompleted === "" ? null : Number(value.roundsCompleted);
  const clockSeconds = circuitDurationSeconds(clock, doneRounds);

  const set = (patch: Partial<CircuitDraft>) => onChange({ ...value, ...patch });
  const setStations = (stations: StationDraft[]) => set({ stations });
  const updateStation = (index: number, patch: Partial<StationDraft>) =>
    setStations(value.stations.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  function moveStation(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= value.stations.length) return;
    const next = [...value.stations];
    [next[index], next[target]] = [next[target], next[index]];
    setStations(next);
  }

  function onTimerFinish(result: CircuitTimerResult) {
    set({
      roundsCompleted: result.roundsCompleted >= clock.rounds ? "" : String(result.roundsCompleted),
      durationMinutes: String(Math.floor(result.elapsedSeconds / 60)),
      durationSecs: String(result.elapsedSeconds % 60),
    });
  }

  const setup = (
    <>
      <div className={showSection ? "grid gap-3 sm:grid-cols-[1fr_140px]" : ""}>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Circuit name (optional)</span>
          <input
            value={value.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Kettlebell full body"
            className={inputClass}
          />
        </label>
        {showSection ? (
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Section</span>
            <select
              value={value.section}
              onChange={(e) => set({ section: e.target.value as CircuitDraft["section"] })}
              className={inputClass}
            >
              <option value="warmup">Warm-up</option>
              <option value="main">Main</option>
              <option value="cooldown">Cool-down</option>
            </select>
          </label>
        ) : null}
      </div>

      <div className="space-y-2">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          Stations, in rotation order
        </p>
        {value.stations.map((station, index) => (
          <div key={index} className="grid grid-cols-[2rem_1fr_7rem_auto] items-center gap-2">
            <span className="text-xs text-[var(--muted)]">{index + 1}</span>
            <input
              value={station.name}
              onChange={(e) => updateStation(index, { name: e.target.value })}
              placeholder={["Kettlebell swing", "Push-up", "Goblet squat"][index] ?? "Exercise"}
              aria-label={`Station ${index + 1} exercise`}
              className={cellClass}
            />
            <input
              value={station.weight}
              onChange={(e) => updateStation(index, { weight: e.target.value })}
              inputMode="decimal"
              placeholder="lb (opt.)"
              aria-label={`Station ${index + 1} weight`}
              className={cellClass}
            />
            <div className="flex gap-1">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Move station up"
                disabled={index === 0}
                onClick={() => moveStation(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Move station down"
                disabled={index === value.stations.length - 1}
                onClick={() => moveStation(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Remove station"
                disabled={value.stations.length === 1}
                onClick={() => setStations(value.stations.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="text-sm text-[var(--accent)]"
          onClick={() => setStations([...value.stations, emptyStation()])}
        >
          + Add station
        </button>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Clock</span>
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => set({ work: String(preset.work), rest: String(preset.rest) })}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Work (sec)</span>
            <input
              required
              type="number"
              min="1"
              step="1"
              value={value.work}
              onChange={(e) => set({ work: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Rest (sec)</span>
            <input
              type="number"
              min="0"
              step="1"
              value={value.rest}
              onChange={(e) => set({ rest: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Rounds</span>
            <input
              required
              type="number"
              min="1"
              max="100"
              step="1"
              value={value.rounds}
              onChange={(e) => set({ rounds: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Rest between rounds (sec)</span>
            <input
              type="number"
              min="0"
              step="1"
              value={value.roundRest}
              onChange={(e) => set({ roundRest: e.target.value })}
              placeholder="0 = same as rest"
              className={inputClass}
            />
          </label>
        </div>
        {clock.stationCount && clock.workSeconds ? (
          <p className="text-xs text-[var(--muted)]">
            {describeCircuit(clock)} · {formatClock(circuitDurationSeconds(clock))} total
          </p>
        ) : null}
      </div>

      <CircuitTimer
        stations={named.map((s) => s.name.trim())}
        clock={clock}
        onFinish={onTimerFinish}
      />
    </>
  );

  const results = (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Rounds finished</span>
          <select
            value={value.roundsCompleted}
            onChange={(e) => set({ roundsCompleted: e.target.value })}
            className={inputClass}
          >
            <option value="">All {roundCount}</option>
            {Array.from({ length: roundCount }, (_, r) => roundCount - 1 - r).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Time (min)</span>
          <input
            type="number"
            min="0"
            step="1"
            value={value.durationMinutes}
            onChange={(e) => set({ durationMinutes: e.target.value })}
            placeholder={clockSeconds ? String(Math.floor(clockSeconds / 60)) : ""}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Time (sec)</span>
          <input
            type="number"
            min="0"
            max="59"
            step="1"
            value={value.durationSecs}
            onChange={(e) => set({ durationSecs: e.target.value })}
            placeholder={clockSeconds ? String(clockSeconds % 60) : ""}
            className={inputClass}
          />
        </label>
      </div>
      <p className="text-xs text-[var(--muted)]">
        Leave time blank to log the clock&apos;s {formatClock(clockSeconds)}. Reps are optional — a
        blank round is recorded as not counted, not zero.
      </p>

      {named.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
                <th className="py-2 pr-3 font-medium">Station</th>
                {Array.from({ length: roundCount }, (_, r) => (
                  <th key={r} className="py-2 pr-2 font-medium">
                    R{r + 1}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {value.stations.map((station, index) =>
                station.name.trim() ? (
                  <tr key={index} className="border-t border-[var(--border)]">
                    <td className="py-1.5 pr-3">{station.name}</td>
                    {Array.from({ length: roundCount }, (_, r) => (
                      <td key={r} className="py-1.5 pr-2">
                        <input
                          value={station.reps[r] ?? ""}
                          onChange={(e) => {
                            const reps = [...station.reps];
                            while (reps.length <= r) reps.push("");
                            reps[r] = e.target.value;
                            updateStation(index, { reps });
                          }}
                          inputMode="numeric"
                          placeholder="reps"
                          aria-label={`${station.name} round ${r + 1} reps`}
                          className={`${cellClass} min-w-[3.5rem]`}
                        />
                      </td>
                    ))}
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );

  if (parts === "setup") return setup;
  if (parts === "results") return results;
  return (
    <div className="space-y-4">
      {setup}
      <div className="space-y-3 border-t border-[var(--border)] pt-4">
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Results</p>
        {results}
      </div>
    </div>
  );
}
