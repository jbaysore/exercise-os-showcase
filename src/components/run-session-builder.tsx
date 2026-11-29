"use client";

import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { saveGuidedRunSessionAction } from "@/lib/actions";
import { addDays } from "@/lib/daily-window";
import { paceZoneKeys, paceZoneLabels, type PaceZones } from "@/lib/pace-zones";
import { formatPrescriptionTargets, formatRunSegment, sessionTotals } from "@/lib/prescription";
import {
  chooseRunKind, chooseWorkoutKind, emptyRunBlock, emptyRunDraft, runDraftFromPrescription,
  runDraftToPrescription, runKinds, suggestedRunTitle, validateRunDraft, workoutKinds,
  type RunBlockDraft, type RunBuilderDraft, type RunBuilderErrors, type RunKind, type WorkoutKind,
} from "@/lib/run-builder";
import { PlannedRunSegmentsEditor } from "@/components/planned-run-segments-editor";

const inputClass = "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm";
type Step = "kind" | "workout" | "targets" | "extras" | "review";
const stepLabels: Record<Step, string> = { kind: "Run type", workout: "Workout type", targets: "Targets", extras: "Warm-up & cooldown", review: "Review" };

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  const id = useId();
  return <label className="block text-sm">
    <span id={`${id}-label`} className="text-[var(--muted)]">{label}</span>
    <span className="block">{Children.map(children, (child) =>
      isValidElement<{ "aria-labelledby"?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }>(child) && ["input", "select", "textarea"].includes(child.type as string)
        ? cloneElement(child, { "aria-labelledby": `${id}-label`, "aria-invalid": Boolean(error), "aria-describedby": error ? id : undefined }) : child)}</span>
    {error ? <span id={id} className="mt-1 block text-xs text-[var(--danger)]">{error}</span> : null}
  </label>;
}

function RunBlockFields({ value, onChange, prefix, errors, repeated = false }: {
  value: RunBlockDraft; onChange: (next: RunBlockDraft) => void; prefix: string; errors: RunBuilderErrors; repeated?: boolean;
}) {
  const paceListId = useId();
  const update = (patch: Partial<RunBlockDraft>) => onChange({ ...value, ...patch });
  const error = (key: string) => errors[`${prefix}.${key}`];
  return <div className="grid gap-4 sm:grid-cols-2">
    <Field label={repeated ? "Each repetition is based on" : "Based on"} error={error("unit")}>
      <select className={inputClass} value={value.basis} onChange={(e) => update({ basis: e.target.value as "distance" | "time", unit: e.target.value === "time" ? "min" : "mi" })}>
        <option value="distance">Distance</option><option value="time">Time</option>
      </select>
    </Field>
    <Field label="Unit">
      <select className={inputClass} value={value.unit} onChange={(e) => update({ unit: e.target.value as RunBlockDraft["unit"] })}>
        {(value.basis === "distance" ? ["mi", "km", "m"] : ["sec", "min"]).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
      </select>
    </Field>
    <Field label={repeated ? "Amount per repetition" : "Amount"} error={error("amount")}>
      <input type="number" min="0" step="any" className={inputClass} value={value.amount} onChange={(e) => update({ amount: e.target.value })} />
    </Field>
    {repeated ? <Field label="Repetitions" error={error("repeat")}>
      <input type="number" min="1" step="1" className={inputClass} value={value.repeat} onChange={(e) => update({ repeat: e.target.value })} />
    </Field> : null}
    <Field label="Effort" error={error("effort")}>
      <select className={inputClass} value={value.effort} onChange={(e) => update({ effort: e.target.value as RunBlockDraft["effort"] })}>
        <option value="none">Unspecified</option><option value="pace">Pace zone or specific pace</option><option value="rpe">RPE</option>
      </select>
    </Field>
    {value.effort === "pace" ? <Field label="Pace" error={error("pace")}>
      <input className={inputClass} list={paceListId} value={value.pace} onChange={(e) => update({ pace: e.target.value })} placeholder="MP, 5K, or 8:30/mi" />
      <datalist id={paceListId}>{paceZoneKeys.map((key) => <option key={key} value={paceZoneLabels[key]} />)}</datalist>
    </Field> : value.effort === "rpe" ? <Field label="RPE · this block only" error={error("rpe")}>
      <input type="number" min="1" max="10" step="any" className={inputClass} value={value.rpe} onChange={(e) => update({ rpe: e.target.value })} />
    </Field> : null}
    {repeated && Number(value.repeat) > 1 ? <>
      <Field label="Recovery between repetitions" error={error("recovery")}>
        <select className={inputClass} value={value.recovery} onChange={(e) => update({ recovery: e.target.value as RunBlockDraft["recovery"], recoveryUnit: e.target.value === "distance" ? "m" : "min" })}>
          <option value="none">None</option><option value="full">Full recovery</option><option value="time">Time</option><option value="distance">Distance</option>
        </select>
      </Field>
      {value.recovery === "time" || value.recovery === "distance" ? <>
        <Field label="Recovery amount" error={error("recoveryAmount")}>
          <input type="number" min="0" step="any" className={inputClass} value={value.recoveryAmount} onChange={(e) => update({ recoveryAmount: e.target.value })} />
        </Field>
        <Field label="Recovery unit" error={error("recoveryUnit")}>
          <select className={inputClass} value={value.recoveryUnit} onChange={(e) => update({ recoveryUnit: e.target.value as RunBlockDraft["recoveryUnit"] })}>
            {(value.recovery === "distance" ? ["m", "mi", "km"] : ["sec", "min"]).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
          </select>
        </Field>
      </> : null}
      {value.recovery === "full" ? <p className="self-end text-xs text-[var(--muted)]">Recover fully before starting the next repetition. No fixed time or distance.</p> : null}
    </> : null}
  </div>;
}

export function RunSessionBuilder({ planId, weekStart, scheduledDate = "", zones = null, session, label = "Build a run", className = "btn btn-ghost btn-sm" }: {
  planId: number; weekStart: string; scheduledDate?: string; zones?: PaceZones | null;
  session?: { id: number; title: string; detailJson: string; notes: string | null; scheduledDate: string | null };
  label?: string; className?: string;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RunBuilderDraft>(emptyRunDraft);
  const [step, setStep] = useState<Step>("kind");
  const [title, setTitle] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(scheduledDate);
  const [errors, setErrors] = useState<RunBuilderErrors>({});
  const [saveError, setSaveError] = useState("");
  const [pending, startTransition] = useTransition();
  const steps: Step[] = ["kind", ...(draft.kind === "workout" ? ["workout" as const] : []), "targets", ...(draft.kind === "workout" && draft.workout !== "custom" ? ["extras" as const] : []), "review"];
  const index = steps.indexOf(step);
  const valid = Object.keys(validateRunDraft(draft)).length === 0;
  const prescription = valid ? runDraftToPrescription(draft) : null;
  const totals = prescription ? sessionTotals(prescription, zones) : null;

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current?.close();
  }, [open]);
  useEffect(() => { if (open) heading.current?.focus(); }, [open, step]);

  function start() {
    setDraft(session ? runDraftFromPrescription(session.detailJson) : emptyRunDraft());
    setTitle(session?.title ?? null); setNotes(session?.notes ?? "");
    setDate(session ? session.scheduledDate ?? "" : scheduledDate);
    setErrors({}); setSaveError(""); setStep(session ? "targets" : "kind"); setOpen(true);
  }
  function update(next: RunBuilderDraft) { setDraft(next); setErrors({}); setSaveError(""); }
  function next() {
    const all = validateRunDraft(draft);
    const relevant = Object.fromEntries(Object.entries(all).filter(([key]) =>
      step === "kind" ? key === "kind" : step === "workout" ? key === "workout" : step === "targets" ? key.startsWith("main") || key === "blocks" : key.startsWith("warmup") || key.startsWith("cooldown")));
    setErrors(relevant);
    if (!Object.keys(relevant).length) setStep(steps[index + 1]);
  }
  function save() {
    const all = validateRunDraft(draft);
    if (!(title ?? suggestedRunTitle(draft)).trim()) all.title = "Enter a title.";
    if (Object.keys(all).length) { setErrors(all); return; }
    const fd = new FormData();
    fd.set("planId", String(planId)); fd.set("weekStart", weekStart); fd.set("scheduledDate", date);
    if (session) fd.set("id", String(session.id));
    fd.set("title", title ?? suggestedRunTitle(draft)); fd.set("notes", notes); fd.set("draftJson", JSON.stringify(draft));
    startTransition(async () => {
      try {
        const result = await saveGuidedRunSessionAction(fd);
        if (result.errors) { setErrors(result.errors); setSaveError(result.errors.plan ?? "Check the highlighted fields."); return; }
        setOpen(false); router.refresh();
      } catch { setSaveError("Could not save this run. Your answers are still here; please try again."); }
    });
  }

  const kinds = step === "kind" ? runKinds : workoutKinds;
  return <>
    <button type="button" className={className} onClick={start}>{label}</button>
    <dialog ref={dialog} aria-labelledby={titleId} className="panel wizard-dialog" onCancel={(e) => { e.preventDefault(); if (!pending) setOpen(false); }} onClose={() => setOpen(false)}>
      <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
        <h2 id={titleId} className="font-medium">{session ? "Edit run" : "Build a run"}</h2>
        <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      <div className="space-y-5 px-5 py-5">
        <ol aria-label="Run builder progress" className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
          {steps.map((item, i) => <li key={item} aria-current={step === item ? "step" : undefined} className={step === item ? "text-[var(--accent)]" : ""}>{i > 0 ? "→ " : ""}{stepLabels[item]}</li>)}
        </ol>
        <h3 ref={heading} tabIndex={-1} className="text-lg font-medium outline-none">{step === "kind" ? "What kind of run?" : step === "workout" ? "What kind of workout?" : stepLabels[step]}</h3>
        {step === "kind" || step === "workout" ? <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(kinds).map(([key, text]) => <button key={key} type="button" aria-pressed={(step === "kind" ? draft.kind : draft.workout) === key}
            className="rounded-lg border border-[var(--border)] bg-[var(--background)] p-4 text-left text-sm hover:border-[var(--accent)] aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-muted)]"
            onClick={() => { update(step === "kind" ? chooseRunKind(draft, key as RunKind) : chooseWorkoutKind(draft, key as WorkoutKind)); setStep(step === "kind" && key === "workout" ? "workout" : "targets"); }}>{text}</button>)}
        </div> : null}
        {step === "targets" ? draft.workout === "custom" && draft.kind === "workout" ? <>
          <p className="text-sm text-[var(--muted)]">Arrange the blocks in the order you will run them. Each block can have its own effort and repetitions.</p>
          {formatPrescriptionTargets({ ...draft.base, plannedSegments: null }, zones) ? <p className="text-xs text-[var(--muted)]">Existing session targets are kept: {formatPrescriptionTargets({ ...draft.base, plannedSegments: null }, zones)}</p> : null}
          <PlannedRunSegmentsEditor value={draft.blocks} emptyDefaults={false} onChange={(blocks) => update({ ...draft, blocks })} />
          {errors.blocks ? <p role="alert" className="text-sm text-[var(--danger)]">{errors.blocks}</p> : null}
          {draft.base.prescription ? <p className="whitespace-pre-wrap text-sm text-[var(--muted)]">Existing instructions: {draft.base.prescription}</p> : null}
        </> : <RunBlockFields prefix="main" value={draft.main} onChange={(main) => update({ ...draft, main })} errors={errors} repeated={draft.kind === "workout" && draft.workout !== "tempo"} /> : null}
        {step === "extras" ? <div className="space-y-5">
          {(["warmup", "cooldown"] as const).map((key) => <section key={key} className="space-y-3 rounded-md border border-[var(--border)] p-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft[key] != null} onChange={(e) => update({ ...draft, [key]: e.target.checked ? emptyRunBlock() : null })} />{key === "warmup" ? "Include warm-up" : "Include cooldown"}</label>
            {draft[key] ? <RunBlockFields prefix={key} value={draft[key]!} onChange={(value) => update({ ...draft, [key]: value })} errors={errors} /> : null}
          </section>)}
        </div> : null}
        {step === "review" ? <div className="space-y-4">
          <Field label="Title" error={errors.title}><input className={inputClass} value={title ?? suggestedRunTitle(draft)} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Day" error={errors.scheduledDate}><select className={inputClass} value={date} onChange={(e) => setDate(e.target.value)}>
            <option value="">Anytime this week</option>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, i) => <option key={day} value={addDays(weekStart, i)}>{day} · {addDays(weekStart, i)}</option>)}
          </select></Field>
          <div className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--background)] p-4" aria-label="Workout preview">
            {prescription?.plannedSegments?.length ? <ol className="space-y-2 text-sm">{prescription.plannedSegments.map((seg, i) => <li key={i}>{i + 1}. {formatRunSegment(seg, zones)}{seg.notes ? <span className="block text-xs text-[var(--muted)]">{seg.notes}</span> : null}</li>)}</ol> : <p className="text-sm">{prescription ? formatPrescriptionTargets(prescription, zones) || prescription.prescription : "Complete the targets before saving."}</p>}
            {totals?.milesIncomplete || totals?.minutesIncomplete ? <p className="text-xs text-[var(--muted)]">Total {totals.milesIncomplete ? "distance" : ""}{totals.milesIncomplete && totals.minutesIncomplete ? " and " : ""}{totals.minutesIncomplete ? "time" : ""} incomplete: some blocks or recoveries have no fixed amount or pace.</p> : null}
          </div>
          <Field label="Notes · optional"><textarea className={inputClass} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </div> : null}
        {saveError || errors.kind || errors.workout || (step === "review" && !valid) ? <p role="alert" className="text-sm text-[var(--danger)]">{saveError || errors.kind || errors.workout || "Go back and complete the run targets."}</p> : null}
        {step !== "review" && prescription ? <p className="text-xs text-[var(--muted)]" aria-live="polite">{formatPrescriptionTargets(prescription, zones)}</p> : null}
      </div>
      <div className="flex justify-between border-t border-[var(--border)] px-5 py-3">
        <button type="button" className="btn btn-ghost" disabled={index === 0 || pending} onClick={() => { setErrors({}); setStep(steps[index - 1]); }}>Back</button>
        {step === "review" ? <button type="button" className="btn btn-primary" disabled={pending} onClick={save}>{pending ? "Saving…" : session ? "Save run" : "Add run"}</button> : step === "kind" || step === "workout" ? null : <button type="button" className="btn btn-primary" onClick={next}>Next</button>}
      </div>
    </dialog>
  </>;
}
