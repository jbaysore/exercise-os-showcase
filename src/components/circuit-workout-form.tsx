"use client";

import { useState } from "react";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import {
  logCircuitWorkoutAction,
  updateCircuitWorkoutAction,
} from "@/lib/actions";
import {
  EquipmentPicker,
  type EquipmentOption,
} from "@/components/equipment-picker";
import { SteppedForm } from "@/components/stepped-form";
import {
  CircuitBlockEditor,
  circuitDraftToPayload,
  type CircuitDraft,
} from "@/components/circuit-block-editor";

export type CircuitFormInitial = {
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  circuit: CircuitDraft;
};

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

/** A workout that is one circuit from start to finish. */
export function CircuitWorkoutForm({
  equipment,
  planSessionId,
  workoutId,
  initial,
  selectedEquipmentIds = [],
}: {
  equipment: EquipmentOption[];
  planSessionId?: number;
  workoutId?: number;
  initial: CircuitFormInitial;
  selectedEquipmentIds?: number[];
}) {
  const isEdit = workoutId != null;
  const [circuit, setCircuit] = useState<CircuitDraft>(initial.circuit);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    formData.set("circuitJson", JSON.stringify(circuitDraftToPayload(circuit, 0)));
    if (planSessionId != null) formData.set("planSessionId", String(planSessionId));
    if (workoutId != null) formData.set("id", String(workoutId));
    try {
      if (isEdit) await updateCircuitWorkoutAction(formData);
      else await logCircuitWorkoutAction(formData);
    } catch (e) {
      if (isRedirectError(e)) throw e;
      setError(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setPending(false);
    }
  }

  return (
    <SteppedForm
      id="circuit-form"
      action={onSubmit}
      className="space-y-6"
      submitLabel={pending ? "Saving…" : isEdit ? "Update circuit" : "Save circuit"}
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
                  defaultValue={initial.startedAt}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Location</span>
                <input name="location" defaultValue={initial.location ?? ""} className={inputClass} />
              </label>
            </div>
          ),
        },
        {
          title: "Circuit",
          content: <CircuitBlockEditor value={circuit} onChange={setCircuit} parts="setup" />,
        },
        {
          title: "Results",
          content: <CircuitBlockEditor value={circuit} onChange={setCircuit} parts="results" />,
        },
        {
          title: "Gear & notes",
          content: (
            <>
              <EquipmentPicker equipment={equipment} selectedIds={selectedEquipmentIds} />
              <label className="block text-sm">
                <span className="text-[var(--muted)]">Session notes</span>
                <textarea
                  name="notes"
                  rows={3}
                  defaultValue={initial.notes ?? ""}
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
