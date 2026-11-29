"use client";

import { useId, useState } from "react";

import {
  DEFAULT_RUN_SEGMENT_LABELS,
  distanceUnits,
  plannedIntensities,
  type DistanceUnit,
  type PlannedIntensity,
  type PlannedRunSegment,
} from "@/lib/prescription";
import {
  normalizePace,
  paceZoneKeys,
  paceZoneLabels,
} from "@/lib/pace-zones";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm";

export function PlannedDurationInput({ value, onChange, label }: {
  value: number | null | undefined; onChange: (minutes: number | null) => void; label: string;
}) {
  const [unit, setUnit] = useState(value != null && value < 1 ? "sec" : "min");
  return <span className="flex gap-1">
    <input aria-label={label} className={inputClass} type="number" min="0" step="any"
      value={value == null ? "" : Number((value * (unit === "sec" ? 60 : 1)).toFixed(8))}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value) / (unit === "sec" ? 60 : 1))} />
    <select aria-label={`${label} unit`} value={unit} onChange={(e) => setUnit(e.target.value)} className={inputClass}>
      <option value="sec">sec</option><option value="min">min</option>
    </select>
  </span>;
}

function emptySegment(label = "Main"): PlannedRunSegment {
  return {
    label,
    distance: null,
    distanceUnit: "mi",
    durationMinutes: null,
    intensity: null,
    notes: null,
  };
}

export function defaultRunSegments(): PlannedRunSegment[] {
  return DEFAULT_RUN_SEGMENT_LABELS.map((label) => emptySegment(label));
}

/**
 * Ordered run / endurance segments for a plan session.
 */
export function PlannedRunSegmentsEditor({
  value,
  onChange,
  hiddenName,
  emptyDefaults = true,
}: {
  value: PlannedRunSegment[];
  onChange: (next: PlannedRunSegment[]) => void;
  hiddenName?: string;
  emptyDefaults?: boolean;
}) {
  const labelListId = useId();
  const paceListId = useId();
  const rows = value.length || !emptyDefaults ? value : defaultRunSegments();

  function updateRow(index: number, patch: Partial<PlannedRunSegment>) {
    const next = rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
    onChange(next);
  }

  function setNum(
    index: number,
    key: "distance" | "durationMinutes",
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
        <p className="text-xs font-medium text-[var(--muted)]">Segments</p>
        <button
          type="button"
          onClick={() => onChange([...rows, emptySegment("Interval")])}
          className="text-xs text-[var(--accent)] hover:underline"
        >
          Add segment
        </button>
      </div>
      {hiddenName ? (
        <input
          type="hidden"
          name={hiddenName}
          value={JSON.stringify(
            rows.filter(
              (row) =>
                row.label.trim() &&
                (row.distance != null ||
                  row.durationMinutes != null ||
                  row.intensity ||
                  row.pace ||
                  row.rpe != null ||
                  row.notes),
            ),
          )}
        />
      ) : null}
      <ul className="space-y-3">
        {rows.map((row, index) => (
          <li
            key={index}
            className="grid gap-2 rounded-md border border-[var(--border)] p-3 sm:grid-cols-6"
          >
            <label className="block text-xs sm:col-span-2">
              <span className="text-[var(--muted)]">Label</span>
              <input
                list={labelListId}
                value={row.label}
                onChange={(e) => updateRow(index, { label: e.target.value })}
                className={inputClass}
                placeholder="Main"
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Distance</span>
              <input
                type="number"
                min="0"
                step="any"
                value={row.distance ?? ""}
                onChange={(e) => setNum(index, "distance", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Unit</span>
              <select
                value={row.distanceUnit ?? "mi"}
                onChange={(e) =>
                  updateRow(index, {
                    distanceUnit: e.target.value as DistanceUnit,
                  })
                }
                className={inputClass}
              >
                {distanceUnits.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Time</span>
              <PlannedDurationInput label={`${row.label} time`} value={row.durationMinutes} onChange={(durationMinutes) => updateRow(index, { durationMinutes })} />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Intensity</span>
              <select
                value={row.intensity ?? ""}
                onChange={(e) =>
                  updateRow(index, {
                    intensity: (e.target.value ||
                      null) as PlannedIntensity | null,
                  })
                }
                className={inputClass}
              >
                <option value="">—</option>
                {plannedIntensities.map((intensity) => (
                  <option key={intensity} value={intensity}>
                    {intensity}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Repeat ×</span>
              <input
                type="number"
                min="1"
                step="1"
                value={row.repeat ?? ""}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  updateRow(index, {
                    repeat: e.target.value ? n : null,
                  });
                }}
                className={inputClass}
                placeholder="1"
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">Pace · zone or 7:45</span>
              <input
                list={paceListId}
                value={row.pace ?? ""}
                onChange={(e) => updateRow(index, { pace: e.target.value || null })}
                onBlur={(e) =>
                  updateRow(index, { pace: normalizePace(e.target.value) ?? (e.target.value || null) })
                }
                className={inputClass}
                placeholder="MP"
              />
            </label>
            <label className="block text-xs">
              <span className="text-[var(--muted)]">RPE · this segment</span>
              <input type="number" min="1" max="10" step="any" value={row.rpe ?? ""} className={inputClass}
                onChange={(e) => updateRow(index, { rpe: e.target.value === "" ? null : Number(e.target.value) })} />
            </label>
            {row.repeat ? (
              <>
                <label className="block text-xs">
                  <span className="text-[var(--muted)]">Recovery</span>
                  <select value={row.recovery?.kind === "full" ? "full" : row.recovery ? "measured" : "none"} className={inputClass}
                    onChange={(e) => updateRow(index, { recovery: e.target.value === "none" ? null : {
                      kind: e.target.value as "full" | "measured", distance: null, distanceUnit: null, durationMinutes: null, label: null,
                    } })}>
                    <option value="none">None</option><option value="measured">Time or distance</option><option value="full">Full recovery</option>
                  </select>
                </label>
                {row.recovery && row.recovery.kind !== "full" ? <>
                <label className="block text-xs">
                  <span className="text-[var(--muted)]">Recovery dist</span>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={row.recovery?.distance ?? ""}
                    onChange={(e) => {
                      const n = e.target.value === "" ? null : Number(e.target.value);
                      updateRow(index, {
                        recovery: {
                          distance: n,
                          distanceUnit: row.recovery?.distanceUnit ?? "m",
                          durationMinutes: row.recovery?.durationMinutes ?? null,
                          label: row.recovery?.label ?? "jog",
                        },
                      });
                    }}
                    className={inputClass}
                  />
                </label>
                <label className="block text-xs">
                  <span className="text-[var(--muted)]">Unit</span>
                  <select
                    value={row.recovery?.distanceUnit ?? "m"}
                    onChange={(e) =>
                      updateRow(index, {
                        recovery: {
                          distance: row.recovery?.distance ?? null,
                          distanceUnit: e.target.value as DistanceUnit,
                          durationMinutes: row.recovery?.durationMinutes ?? null,
                          label: row.recovery?.label ?? "jog",
                        },
                      })
                    }
                    className={inputClass}
                  >
                    {distanceUnits.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs">
                  <span className="text-[var(--muted)]">Recovery time</span>
                  <PlannedDurationInput label={`${row.label} recovery time`} value={row.recovery?.durationMinutes}
                    onChange={(n) => {
                      updateRow(index, {
                        recovery: {
                          distance: row.recovery?.distance ?? null,
                          distanceUnit: row.recovery?.distanceUnit ?? "m",
                          durationMinutes: n,
                          label: row.recovery?.label ?? "jog",
                        },
                      });
                    }}
                  />
                </label>
                </> : null}
              </>
            ) : null}
            <label className="block text-xs sm:col-span-6">
              <span className="text-[var(--muted)]">Segment notes · optional</span>
              <input value={row.notes ?? ""} className={inputClass} onChange={(e) => updateRow(index, { notes: e.target.value || null })} />
            </label>
            <div className="flex items-end sm:col-span-6">
              <button type="button" disabled={index === 0} className="btn btn-ghost btn-sm" aria-label={`Move ${row.label} up`}
                onClick={() => { const next = [...rows]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; onChange(next); }}>↑</button>
              <button type="button" disabled={index === rows.length - 1} className="btn btn-ghost btn-sm" aria-label={`Move ${row.label} down`}
                onClick={() => { const next = [...rows]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; onChange(next); }}>↓</button>
              <button
                type="button"
                onClick={() =>
                  onChange(rows.filter((_, i) => i !== index))
                }
                className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]"
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
      <datalist id={paceListId}>
        {paceZoneKeys.map((key) => (
          <option key={key} value={paceZoneLabels[key]} />
        ))}
      </datalist>
      <datalist id={labelListId}>
        {[...DEFAULT_RUN_SEGMENT_LABELS, "Interval", "Hills", "Tempo", "Strides", "Recovery"].map(
          (label) => (
            <option key={label} value={label} />
          ),
        )}
      </datalist>
    </div>
  );
}
