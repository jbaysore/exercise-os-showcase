import {
  createWalkWorkoutAction,
  updateWalkWorkoutAction,
} from "@/lib/actions";
import {
  EquipmentPicker,
  type EquipmentOption,
} from "@/components/equipment-picker";
import { SteppedForm } from "@/components/stepped-form";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

export type WalkFormInitial = {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  distanceMiles?: number | null;
  durationMinutes?: string;
  durationSeconds?: string;
  steps?: number | null;
  terrain?: string | null;
  shoeId?: number | null;
  company?: string | null;
};

export function WalkWorkoutForm({
  shoes,
  equipment,
  planSessionId,
  workoutId,
  initial,
  selectedEquipmentIds = [],
}: {
  shoes: Array<{ id: number; name: string; retired: boolean }>;
  equipment: EquipmentOption[];
  planSessionId?: number;
  workoutId?: number;
  initial?: WalkFormInitial;
  selectedEquipmentIds?: number[];
}) {
  const isEdit = workoutId != null;
  return (
    <SteppedForm
      action={isEdit ? updateWalkWorkoutAction : createWalkWorkoutAction}
      submitLabel={isEdit ? "Update walk" : "Save walk"}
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
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Steps</span>
                <input
                  name="steps"
                  type="number"
                  min="0"
                  defaultValue={initial?.steps ?? undefined}
                  className={inputClass}
                />
              </label>
            </div>
          ),
        },
        {
          title: "Terrain & company",
          content: (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Terrain</span>
                <input
                  name="terrain"
                  placeholder="treadmill / trail / street / track"
                  defaultValue={initial?.terrain ?? ""}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Shoes</span>
                <select
                  name="shoeId"
                  className={inputClass}
                  defaultValue={
                    initial?.shoeId != null ? String(initial.shoeId) : ""
                  }
                >
                  <option value="">None</option>
                  {shoes
                    .filter((s) => !s.retired || s.id === initial?.shoeId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Company</span>
                <input
                  name="company"
                  defaultValue={initial?.company ?? ""}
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
