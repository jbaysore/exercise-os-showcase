import {
  createCycleWorkoutAction,
  updateCycleWorkoutAction,
} from "@/lib/actions";
import {
  EquipmentPicker,
  type EquipmentOption,
} from "@/components/equipment-picker";
import { SteppedForm } from "@/components/stepped-form";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

export type CycleFormInitial = {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  distanceMiles?: number | null;
  durationMinutes?: string;
  durationSeconds?: string;
  cycleType?: string | null;
  elevationFt?: number | null;
  avgPower?: number | null;
  avgHr?: number | null;
  bikeNotes?: string | null;
};

export function CycleWorkoutForm({
  equipment,
  planSessionId,
  workoutId,
  initial,
  selectedEquipmentIds = [],
}: {
  equipment: EquipmentOption[];
  planSessionId?: number;
  workoutId?: number;
  initial?: CycleFormInitial;
  selectedEquipmentIds?: number[];
}) {
  const isEdit = workoutId != null;
  return (
    <SteppedForm
      action={isEdit ? updateCycleWorkoutAction : createCycleWorkoutAction}
      submitLabel={isEdit ? "Update ride" : "Save ride"}
      always={
        <>
          {workoutId != null ? (
            <input type="hidden" name="id" value={workoutId} />
          ) : null}
          {planSessionId != null ? (
            <input type="hidden" name="planSessionId" value={planSessionId} />
          ) : null}
        </>
      }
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
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Location</span>
                <input
                  name="location"
                  defaultValue={initial?.location ?? ""}
                  className={inputClass}
                />
              </label>
            </div>
          ),
        },
        {
          title: "Distance & time",
          content: (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Distance (miles)</span>
                <input
                  name="distanceMiles"
                  type="number"
                  step="0.01"
                  min="0"
                  defaultValue={initial?.distanceMiles ?? undefined}
                  className={inputClass}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Duration (min)</span>
                  <input
                    name="durationMinutes"
                    type="number"
                    min="0"
                    defaultValue={initial?.durationMinutes}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">+ seconds</span>
                  <input
                    name="durationSeconds"
                    type="number"
                    min="0"
                    max="59"
                    defaultValue={initial?.durationSeconds}
                    className={inputClass}
                  />
                </label>
              </div>
            </div>
          ),
        },
        {
          title: "Ride & effort",
          content: (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Type</span>
                <input
                  name="cycleType"
                  placeholder="road / indoor / gravel / …"
                  defaultValue={initial?.cycleType ?? ""}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Elevation (ft)</span>
                <input
                  name="elevationFt"
                  type="number"
                  step="1"
                  defaultValue={initial?.elevationFt ?? undefined}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Avg power</span>
                <input
                  name="avgPower"
                  type="number"
                  defaultValue={initial?.avgPower ?? undefined}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Avg HR</span>
                <input
                  name="avgHr"
                  type="number"
                  defaultValue={initial?.avgHr ?? undefined}
                  className={inputClass}
                />
              </label>
            </div>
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
                <span className="text-[var(--muted)]">Bike notes</span>
                <input
                  name="bikeNotes"
                  defaultValue={initial?.bikeNotes ?? ""}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Notes</span>
                <textarea
                  name="notes"
                  rows={3}
                  defaultValue={initial?.notes ?? ""}
                  className={inputClass}
                />
              </label>
            </>
          ),
        },
      ]}
    />
  );
}
