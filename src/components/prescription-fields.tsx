"use client";

import { useState } from "react";
import { PlannedRunSegmentsEditor } from "@/components/planned-run-segments-editor";
import { PlannedStrengthEditor } from "@/components/planned-strength-editor";
import {
  distanceUnits,
  loadUnits,
  plannedIntensities,
  showsEnduranceTargets,
  showsRunSegments,
  showsStrengthExercises,
  showsStrengthTargets,
  type PlannedRunSegment,
  type PlannedStrengthExercise,
  type PrescriptionTargets,
} from "@/lib/prescription";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm";

/**
 * Structured plan targets. Strength centers on exercises; run on segments.
 * Overall strength sets/reps/load and session intensity for runs are omitted.
 */
export function PrescriptionFields({
  defaults,
  activityType = "other",
}: {
  defaults?: PrescriptionTargets | null;
  activityType?: string;
}) {
  const d = defaults ?? {};
  const strength = showsStrengthTargets(activityType);
  const endurance = showsEnduranceTargets(activityType);
  const showExercises = showsStrengthExercises(activityType);
  const showSegments = showsRunSegments(activityType);
  const showAll = !strength && !endurance;

  // Seeded once per mount. Resyncing these from `defaults` in an effect used to
  // look necessary, but `parsePrescription` builds new arrays on every call, so
  // the dependencies never compared equal and any server re-render wiped edits
  // in progress. The caller keys this component on the saved detail instead, so
  // a genuine change to the stored targets remounts it and reseeds these.
  const [exercises, setExercises] = useState<PlannedStrengthExercise[]>(
    () => d.plannedExercises ?? [],
  );
  const [segments, setSegments] = useState<PlannedRunSegment[]>(
    () => d.plannedSegments ?? [],
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {showExercises ? (
        <PlannedStrengthEditor
          value={exercises}
          onChange={setExercises}
          hiddenName="plannedExercisesJson"
        />
      ) : (
        <input type="hidden" name="plannedExercisesJson" value="[]" />
      )}

      {showSegments ? (
        <PlannedRunSegmentsEditor
          value={segments}
          onChange={setSegments}
          hiddenName="plannedSegmentsJson"
        />
      ) : (
        <input type="hidden" name="plannedSegmentsJson" value="[]" />
      )}

      {(endurance || showAll) && (
        <>
          <label className="block text-xs">
            <span className="text-[var(--muted)]">
              {endurance ? "Total distance · optional" : "Planned distance"}
            </span>
            <input
              type="number"
              step="any"
              min="0"
              name="plannedDistance"
              defaultValue={d.plannedDistance ?? ""}
              className={inputClass}
            />
          </label>
          <label className="block text-xs">
            <span className="text-[var(--muted)]">Distance unit</span>
            <select
              name="plannedDistanceUnit"
              defaultValue={d.plannedDistanceUnit ?? "mi"}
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
            <span className="text-[var(--muted)]">
              {endurance
                ? "Total duration (min) · optional"
                : "Planned duration (min)"}
            </span>
            <input
              type="number"
              step="any"
              min="0"
              name="plannedDurationMinutes"
              defaultValue={d.plannedDurationMinutes ?? ""}
              className={inputClass}
            />
          </label>
        </>
      )}

      {showAll ? (
        <label className="block text-xs">
          <span className="text-[var(--muted)]">Intensity</span>
          <select
            name="plannedIntensity"
            defaultValue={d.plannedIntensity ?? ""}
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
      ) : (
        <input type="hidden" name="plannedIntensity" value="" />
      )}

      {(strength || endurance || showAll) && (
        <label className="block text-xs">
          <span className="text-[var(--muted)]">RPE</span>
          <input
            type="number"
            step="any"
            min="0"
            max="10"
            name="plannedRpe"
            defaultValue={d.plannedRpe ?? ""}
            className={inputClass}
          />
        </label>
      )}

      {showAll ? (
        <>
          <label className="block text-xs">
            <span className="text-[var(--muted)]">Sets</span>
            <input
              type="number"
              step="1"
              min="0"
              name="plannedSets"
              defaultValue={d.plannedSets ?? ""}
              className={inputClass}
            />
          </label>
          <label className="block text-xs">
            <span className="text-[var(--muted)]">Reps</span>
            <input
              type="number"
              step="1"
              min="0"
              name="plannedReps"
              defaultValue={d.plannedReps ?? ""}
              className={inputClass}
            />
          </label>
          <label className="block text-xs">
            <span className="text-[var(--muted)]">Load</span>
            <input
              type="number"
              step="any"
              min="0"
              name="plannedLoad"
              defaultValue={d.plannedLoad ?? ""}
              className={inputClass}
            />
          </label>
          <label className="block text-xs sm:col-span-2">
            <span className="text-[var(--muted)]">Load unit</span>
            <select
              name="plannedLoadUnit"
              defaultValue={d.plannedLoadUnit ?? "lb"}
              className={inputClass}
            >
              {loadUnits.map((unit) => (
                <option key={unit} value={unit}>
                  {unit === "bw" ? "bodyweight (×)" : unit}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          <input type="hidden" name="plannedSets" value="" />
          <input type="hidden" name="plannedReps" value="" />
          <input type="hidden" name="plannedLoad" value="" />
          <input type="hidden" name="plannedLoadUnit" value="lb" />
        </>
      )}
    </div>
  );
}
