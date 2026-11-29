import {
  createRunWorkoutAction,
  updateRunWorkoutAction,
} from "@/lib/actions";
import {
  EquipmentPicker,
  type EquipmentOption,
} from "@/components/equipment-picker";
import { SteppedForm } from "@/components/stepped-form";

export type RunFormInitial = {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  distanceMiles?: number | null;
  durationMinutes?: string;
  durationSeconds?: string;
  runType?: string | null;
  company?: string | null;
  shoeId?: number | null;
  insoleNotes?: string | null;
  stoppages?: string;
  warmupNotes?: string | null;
  cooldownNotes?: string | null;
  stretching?: string | null;
  avgHr?: number | null;
  maxHr?: number | null;
  elevationFt?: number | null;
  calories?: number | null;
  aerobicTrainingEffect?: number | null;
  avgCadence?: number | null;
  hrZoneSecondsJson?: string | null;
  mileSplitsJson?: string | null;
};

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

export function RunWorkoutForm({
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
  initial?: RunFormInitial;
  selectedEquipmentIds?: number[];
}) {
  const isEdit = workoutId != null;
  return (
    <SteppedForm
      action={isEdit ? updateRunWorkoutAction : createRunWorkoutAction}
      submitLabel={isEdit ? "Update run" : "Save run"}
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
          title: "Session",
          content: (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Run type</span>
                <input
                  name="runType"
                  placeholder="easy / threshold / long / …"
                  defaultValue={initial?.runType ?? ""}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Company</span>
                <input
                  name="company"
                  defaultValue={initial?.company ?? ""}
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
                <span className="text-[var(--muted)]">Insoles</span>
                <input
                  name="insoleNotes"
                  defaultValue={initial?.insoleNotes ?? ""}
                  className={inputClass}
                />
              </label>
            </div>
          ),
        },
        {
          title: "Effort",
          content: (
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Avg HR</span>
                <input
                  name="avgHr"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={initial?.avgHr ?? undefined}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Max HR</span>
                <input
                  name="maxHr"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={initial?.maxHr ?? undefined}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Elevation (ft)</span>
                <input
                  name="elevationFt"
                  type="number"
                  step="any"
                  defaultValue={initial?.elevationFt ?? undefined}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Calories</span>
                <input
                  name="calories"
                  type="number"
                  step="any"
                  defaultValue={initial?.calories ?? undefined}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Aerobic TE</span>
                <input
                  name="aerobicTrainingEffect"
                  type="number"
                  step="0.1"
                  min="0"
                  max="5"
                  defaultValue={initial?.aerobicTrainingEffect ?? undefined}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Avg cadence (spm)</span>
                <input
                  name="avgCadence"
                  type="number"
                  step="any"
                  defaultValue={initial?.avgCadence ?? undefined}
                  className={inputClass}
                />
              </label>
            </div>
          ),
        },
        {
          title: "Gear & splits",
          content: (
            <>
              <EquipmentPicker
                equipment={equipment}
                selectedIds={selectedEquipmentIds}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">
                    HR zones JSON (Z1–Z5 seconds)
                  </span>
                  <input
                    name="hrZoneSecondsJson"
                    placeholder="[90,280,980,673,0]"
                    defaultValue={initial?.hrZoneSecondsJson ?? ""}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Mile splits JSON</span>
                  <input
                    name="mileSplitsJson"
                    placeholder='[{"mile":1,"durationSeconds":502}]'
                    defaultValue={initial?.mileSplitsJson ?? ""}
                    className={inputClass}
                  />
                </label>
              </div>
            </>
          ),
        },
        {
          title: "Around the run",
          content: (
            <>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">
                  Stoppages (one per line)
                </span>
                <textarea
                  name="stoppages"
                  rows={3}
                  defaultValue={initial?.stoppages ?? ""}
                  className={inputClass}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Warm-up</span>
                  <textarea
                    name="warmupNotes"
                    rows={2}
                    defaultValue={initial?.warmupNotes ?? ""}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Cool-down</span>
                  <textarea
                    name="cooldownNotes"
                    rows={2}
                    defaultValue={initial?.cooldownNotes ?? ""}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Stretching</span>
                  <input
                    name="stretching"
                    placeholder="none / yes / details"
                    defaultValue={initial?.stretching ?? ""}
                    className={inputClass}
                  />
                </label>
              </div>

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
