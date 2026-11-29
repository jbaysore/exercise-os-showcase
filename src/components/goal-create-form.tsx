"use client";

import { useMemo, useRef, useState } from "react";
import {
  goalKinds,
  goalPriorities,
  goalPriorityLabels,
  type GoalKind,
} from "@/lib/db/schema";
import {
  fieldsForKind,
  primaryFields,
  tierLabel,
  unitFieldFor,
} from "@/lib/goal-fields";
import { createGoalAction } from "@/lib/actions";
import { suggestProgressCheck } from "@/lib/progress";

const INITIAL_TARGETS = ["", "", ""];
const STEP_LABELS = ["Basics", "Details", "Targets"];

export function GoalCreateForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<GoalKind>("race");
  const [targets, setTargets] = useState<string[]>(INITIAL_TARGETS);
  const [detailValues, setDetailValues] = useState<Record<string, string>>({});
  const fields = useMemo(() => fieldsForKind(kind), [kind]);
  // Recomputed as the details step is filled in, so the offer on the last step
  // reflects what was actually typed rather than a stale first guess.
  const suggestion = useMemo(
    () => suggestProgressCheck(kind, detailValues),
    [kind, detailValues],
  );

  function updateTarget(index: number, value: string) {
    setTargets((current) => current.map((target, i) => (i === index ? value : target)));
  }

  function updateDetail(key: string, value: string) {
    setDetailValues((current) => ({ ...current, [key]: value }));
  }

  function next() {
    const current = formRef.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    const controls = current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea");
    const invalid = controls ? [...controls].find((control) => !control.checkValidity()) : null;
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    setStep((value) => Math.min(value + 1, STEP_LABELS.length - 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const inputClass = "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

  return (
    <form ref={formRef} action={createGoalAction} className="rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="border-b border-[var(--border)] px-5 py-4">
        <div className="flex items-center gap-2" aria-label={`Step ${step + 1} of ${STEP_LABELS.length}`}>
          {STEP_LABELS.map((label, index) => (
            <div key={label} className="flex flex-1 items-center gap-2">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-medium ${index <= step ? "bg-[var(--accent)] text-[#0b1220]" : "bg-[var(--background)] text-[var(--muted)]"}`}>{index + 1}</span>
              <span className={`hidden text-xs sm:inline ${index === step ? "text-[var(--foreground)]" : "text-[var(--muted)]"}`}>{label}</span>
              {index < STEP_LABELS.length - 1 ? <span className="h-px flex-1 bg-[var(--border)]" /> : null}
            </div>
          ))}
        </div>
      </div>

      <div className="p-5 sm:p-6">
        <section data-step="0" className={step === 0 ? "grid gap-4 sm:grid-cols-2" : "hidden"}>
          <div className="sm:col-span-2">
            <h2 className="font-medium">What are you working toward?</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">Start with the outcome and its place in your priorities.</p>
          </div>
          <label className="block text-sm sm:col-span-2">
            <span className="text-[var(--muted)]">Name</span>
            <input required name="name" className={inputClass} placeholder="Spring marathon" />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Kind</span>
            <select name="kind" className={inputClass} value={kind} onChange={(event) => setKind(event.target.value as GoalKind)}>
              {goalKinds.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Priority</span>
            <select name="priority" defaultValue="medium" className={inputClass}>
              {goalPriorities.map((priority) => <option key={priority} value={priority}>{goalPriorityLabels[priority]}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Start date · optional</span>
            <input name="startDate" type="date" className={inputClass} />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">End date · optional</span>
            <input name="endDate" type="date" className={inputClass} />
          </label>
        </section>

        <section data-step="1" className={step === 1 ? "grid gap-4 sm:grid-cols-2" : "hidden"}>
          <div className="sm:col-span-2">
            <h2 className="font-medium">Describe the goal</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">These fields change to match the kind you selected.</p>
          </div>
          {primaryFields(fields).length ? primaryFields(fields).map((field) => {
            const unit = unitFieldFor(fields, field.key);
            return (
              <label key={field.key} className="block text-sm">
                <span className="text-[var(--muted)]">{field.label} · optional</span>
                <div className="mt-1 flex gap-2">
                  <input
                    name={`field_${field.key}`}
                    type={field.inputType === "number" ? "number" : field.inputType === "date" ? "date" : "text"}
                    step={field.inputType === "number" ? "any" : undefined}
                    placeholder={field.placeholder}
                    onChange={(event) => updateDetail(field.key, event.target.value)}
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                  />
                  {unit ? (
                    <select
                      name={`field_${unit.key}`}
                      aria-label={unit.label}
                      onChange={(event) => updateDetail(unit.key, event.target.value)}
                      className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-2"
                    >
                      {unit.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  ) : null}
                </div>
              </label>
            );
          }) : <p className="text-sm text-[var(--muted)] sm:col-span-2">This goal kind does not need extra structured details.</p>}
        </section>

        <section data-step="2" className={step === 2 ? "space-y-5" : "hidden"}>
          <div>
            <h2 className="font-medium">Set the targets</h2>
            <p className="mt-1 text-xs text-[var(--muted)]">A is the primary target. Add fallback targets only when they are useful.</p>
          </div>
          <fieldset>
            <legend className="sr-only">Targets</legend>
            <div className="space-y-2">
              {targets.map((value, index) => (
                <div key={index} className="flex items-center gap-2">
                  <span className="w-5 shrink-0 text-sm font-medium text-[var(--muted)]">{tierLabel(index)}</span>
                  <input required={index === 0} name={`target_${index}`} value={value} onChange={(event) => updateTarget(index, event.target.value)} placeholder={index === 0 ? "Primary target (required)" : "Optional fallback"} className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2" />
                  {targets.length > 1 && index > 0 ? <button type="button" onClick={() => setTargets((current) => current.filter((_, i) => i !== index))} className="btn btn-ghost btn-sm shrink-0">Remove</button> : null}
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setTargets((current) => [...current, ""])} className="btn btn-ghost btn-sm mt-2">+ Add another target</button>
          </fieldset>
          {suggestion ? (
            <fieldset className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-4">
              <legend className="px-1 text-sm font-medium">Track a number</legend>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="trackCheck"
                  // Remount when a target appears or disappears, so filling in
                  // the number on an earlier step ticks the box it implies.
                  key={`track-${suggestion.targetValue != null}`}
                  defaultChecked={suggestion.targetValue != null}
                  className="mt-1"
                />
                <span>
                  Retest this as the plan runs
                  <span className="mt-1 block text-xs text-[var(--muted)]">
                    Built from what you just entered. Progress is measured from
                    your first result, so nothing is assumed about where you
                    start.
                  </span>
                </span>
              </label>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">What you measure</span>
                  <input
                    name="checkName"
                    defaultValue={suggestion.name}
                    key={`name-${suggestion.name}`}
                    className={inputClass}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-[var(--muted)]">Target · optional</span>
                  <div className="mt-1 flex gap-2">
                    <input
                      name="checkTargetValue"
                      type="number"
                      step="any"
                      defaultValue={suggestion.targetValue ?? ""}
                      key={`target-${suggestion.targetValue ?? ""}`}
                      className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
                    />
                    <input
                      name="checkUnit"
                      defaultValue={suggestion.unit ?? ""}
                      key={`unit-${suggestion.unit ?? ""}`}
                      aria-label="Unit"
                      className="w-20 shrink-0 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-2"
                    />
                  </div>
                </label>
              </div>
              <input
                type="hidden"
                name="checkDirection"
                value={suggestion.direction}
              />
            </fieldset>
          ) : null}
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Notes · optional</span>
            <textarea name="notes" rows={3} className={inputClass} />
          </label>
        </section>
      </div>

      <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-4">
        <button type="button" onClick={() => setStep((value) => Math.max(value - 1, 0))} className={`btn btn-ghost btn-sm ${step === 0 ? "invisible" : ""}`}>Back</button>
        {step < STEP_LABELS.length - 1 ? (
          <button type="button" onClick={next} className="btn btn-primary">Continue</button>
        ) : (
          <button type="submit" className="btn btn-primary">Create goal</button>
        )}
      </div>
    </form>
  );
}
