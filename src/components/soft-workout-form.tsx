"use client";

import { useRef, useState } from "react";
import {
  createSoftWorkoutAction,
  updateSoftWorkoutAction,
} from "@/lib/actions";
import {
  EquipmentPicker,
  type EquipmentOption,
} from "@/components/equipment-picker";
import { SteppedForm } from "@/components/stepped-form";
import { sportTemplates } from "@/lib/sport-templates";
import type { SoftWorkoutType } from "@/lib/workouts";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

export type SoftFormInitial = {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  activityName?: string | null;
  durationMinutes?: string;
  intensity?: string | null;
  detail?: string;
  sportTemplateId?: string | null;
};

export function SoftWorkoutForm({
  defaultType = "mobility",
  equipment,
  planSessionId,
  workoutId,
  initial,
  selectedEquipmentIds = [],
  lockedTypeLabel,
}: {
  defaultType?: SoftWorkoutType;
  equipment: EquipmentOption[];
  planSessionId?: number;
  workoutId?: number;
  initial?: SoftFormInitial;
  selectedEquipmentIds?: number[];
  lockedTypeLabel?: string;
}) {
  const isEdit = workoutId != null;
  const [type, setType] = useState<SoftWorkoutType>(defaultType);
  const [templateId, setTemplateId] = useState(initial?.sportTemplateId ?? "");
  const activityNameRef = useRef<HTMLInputElement>(null);
  const intensityRef = useRef<HTMLInputElement>(null);
  const durationRef = useRef<HTMLInputElement>(null);

  function applyTemplate(id: string) {
    setTemplateId(id);
    const template = sportTemplates.find((t) => t.id === id);
    if (!template) return;
    if (activityNameRef.current)
      activityNameRef.current.value = template.activityName;
    if (intensityRef.current) intensityRef.current.value = template.intensity;
    if (durationRef.current && template.defaultDurationMinutes) {
      durationRef.current.value = String(template.defaultDurationMinutes);
    }
  }

  const activeTemplate = sportTemplates.find((t) => t.id === templateId);

  return (
    <SteppedForm
      action={isEdit ? updateSoftWorkoutAction : createSoftWorkoutAction}
      submitLabel={isEdit ? "Update session" : "Save session"}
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
          title: "Type & when",
          content: (
            <div className="grid gap-4 sm:grid-cols-2">
              {isEdit || lockedTypeLabel ? (
                <>
                  <input type="hidden" name="type" value={defaultType} />
                  {lockedTypeLabel ? (
                    <div className="text-sm">
                      <span className="text-[var(--muted)]">Exercise type</span>
                      <p className="mt-1 rounded-md border border-[var(--border)] bg-[var(--accent-muted)] px-3 py-2 font-medium">
                        {lockedTypeLabel}
                      </p>
                    </div>
                  ) : null}
                </>
              ) : (
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Type</span>
                  <select
                    name="type"
                    value={type}
                    onChange={(e) => setType(e.target.value as SoftWorkoutType)}
                    className={inputClass}
                  >
                    <option value="mobility">Mobility</option>
                    <option value="other">Other / sport</option>
                  </select>
                </label>
              )}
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
            </div>
          ),
        },
        {
          // The template picker writes into the activity fields through refs,
          // so it has to sit on the same step as the fields it fills.
          title: "Activity",
          content: (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {type === "other" ? (
                  <label className="block text-sm sm:col-span-2">
                    <span className="text-[var(--muted)]">
                      Sport template (optional)
                    </span>
                    <select
                      value={templateId}
                      onChange={(e) => applyTemplate(e.target.value)}
                      className={inputClass}
                    >
                      <option value="">None — freeform</option>
                      {sportTemplates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="hidden"
                      name="sportTemplateId"
                      value={templateId}
                    />
                  </label>
                ) : null}
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Activity name</span>
                  <input
                    ref={activityNameRef}
                    name="activityName"
                    placeholder="Yoga / basketball / PT circuit"
                    defaultValue={initial?.activityName ?? ""}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Duration (min)</span>
                  <input
                    ref={durationRef}
                    name="durationMinutes"
                    type="number"
                    min="0"
                    defaultValue={initial?.durationMinutes}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Intensity</span>
                  <input
                    ref={intensityRef}
                    name="intensity"
                    placeholder="easy / moderate / hard"
                    defaultValue={initial?.intensity ?? ""}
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

              {activeTemplate ? (
                <div className="grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--background)]/40 p-3 sm:grid-cols-2">
                  {activeTemplate.promptFields.map((label) => (
                    <label key={label} className="block text-sm">
                      <span className="text-[var(--muted)]">{label}</span>
                      <input
                        name={`sport_${label.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`}
                        className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                      />
                    </label>
                  ))}
                </div>
              ) : null}
            </>
          ),
        },
        {
          title: "Detail & notes",
          content: (
            <>
              <EquipmentPicker
                equipment={equipment}
                selectedIds={selectedEquipmentIds}
              />
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Detail</span>
                <textarea
                  name="detail"
                  rows={4}
                  defaultValue={initial?.detail ?? ""}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Notes</span>
                <textarea
                  name="notes"
                  rows={2}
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
