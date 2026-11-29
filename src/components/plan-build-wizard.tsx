"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  applyTemplateAction,
  copyWeekSessionsAction,
  createPlanSessionAction,
  saveWeekAsTemplateAction,
  scheduleRetestsAction,
  shiftWeekSessionsAction,
} from "@/lib/actions";
import {
  cadencePresetLabels,
  cadencePresets,
  defaultSessionCadence,
  isAfterGoalEnd,
  ISO_WEEKDAY_LABELS,
  nextCadenceDate,
  type CadencePreset,
  type IsoWeekday,
  type SessionCadence,
} from "@/lib/plan-session-cadence";
import {
  distanceUnits,
  loadUnits,
  plannedIntensities,
  showsRunSegments,
  showsStrengthExercises,
  showsEnduranceTargets,
  showsStrengthTargets,
  type PlannedRunSegment,
  type PlannedStrengthExercise,
} from "@/lib/prescription";
import { PlannedRunSegmentsEditor } from "@/components/planned-run-segments-editor";
import { PlannedStrengthEditor } from "@/components/planned-strength-editor";

/** Keep in sync with `planPhases` in plan-weeks — inlined so this client
 *  module never imports server-only week helpers. */
const PLAN_PHASES = ["Base", "Build", "Peak", "Deload"] as const;

type ActivityOption = { value: string; label: string };
type TemplateOption = { id: number; name: string };
type CheckOption = { id: number; name: string };

type Intent =
  | "detailed"
  | "copy"
  | "shift"
  | "apply"
  | "save"
  | "retest";

const INTENT_LABELS: Record<Intent, string> = {
  detailed: "Add detailed sessions",
  copy: "Copy a week",
  shift: "Shift a week",
  apply: "Apply a template",
  save: "Save week as template",
  retest: "Schedule a retest",
};

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function emptyValues(defaults: {
  thisWeek: string;
  fromWeek: string;
  saveWeek: string;
  scheduleEndDate: string | null;
  defaultActivityType: string;
}) {
  return {
    scheduledDate: todayLocal(),
    title: "",
    activityType: defaults.defaultActivityType,
    phase: "",
    detail: "",
    notes: "",
    plannedDistance: "",
    plannedDistanceUnit: "mi",
    plannedDurationMinutes: "",
    plannedIntensity: "",
    plannedRpe: "",
    plannedSets: "",
    plannedReps: "",
    plannedLoad: "",
    plannedLoadUnit: "lb",
    everyInterval: "",
    everyUnit: "days",
    until: "",
    fromWeekStart: defaults.fromWeek,
    toWeekStart: defaults.thisWeek,
    weekStart: defaults.thisWeek,
    days: "1",
    builtInKind: "maintenance",
    savedTemplateId: "",
    templateName: "",
    applyUnplaced: "",
    saveWeekStart: defaults.saveWeek,
    checkId: "",
    firstDate: todayLocal(),
    retestEveryWeeks: "",
    retestUntil: defaults.scheduleEndDate ?? "",
  };
}

type Values = ReturnType<typeof emptyValues>;

type PrescriptionSnapshot = {
  detail: string;
  plannedDistance: string;
  plannedDistanceUnit: string;
  plannedDurationMinutes: string;
  plannedRpe: string;
  plannedExercises: PlannedStrengthExercise[];
  plannedSegments: PlannedRunSegment[];
};

function prescriptionSnapshot(
  values: Values,
  plannedExercises: PlannedStrengthExercise[],
  plannedSegments: PlannedRunSegment[],
): PrescriptionSnapshot {
  return {
    detail: values.detail,
    plannedDistance: values.plannedDistance,
    plannedDistanceUnit: values.plannedDistanceUnit,
    plannedDurationMinutes: values.plannedDurationMinutes,
    plannedRpe: values.plannedRpe,
    plannedExercises,
    plannedSegments,
  };
}

/** Clear per-session fields; keep type/phase and step the date by cadence. */
function nextDetailedValues(
  previous: Values,
  _scheduleEndDate: string | null,
  cadence: SessionCadence,
): Values {
  return {
    ...previous,
    scheduledDate: nextCadenceDate(previous.scheduledDate, cadence),
    title: "",
    detail: "",
    notes: "",
    plannedDistance: "",
    plannedDistanceUnit: "mi",
    plannedDurationMinutes: "",
    plannedIntensity: "",
    plannedRpe: "",
    plannedSets: "",
    plannedReps: "",
    plannedLoad: "",
    plannedLoadUnit: "lb",
    everyInterval: "",
    everyUnit: previous.everyUnit || "days",
    until: "",
  };
}

/**
 * Branching modal for secondary build flows. Quick add stays on the page;
 * this covers detailed sessions, week tools, templates, and retest scheduling.
 */
export function PlanBuildWizard({
  planId,
  goalId,
  returnTo,
  scheduleEndDate,
  defaultActivityType,
  activityOptions,
  savedTemplates,
  builtInKinds,
  checks,
  thisWeek,
  fromWeek,
  saveWeek,
  quiet = false,
}: {
  planId: number;
  goalId: number;
  returnTo: string;
  scheduleEndDate: string | null;
  defaultActivityType: string;
  activityOptions: ActivityOption[];
  savedTemplates: TemplateOption[];
  /** Built-in template kind ids from the server — never import plan-templates here. */
  builtInKinds: readonly string[];
  checks: CheckOption[];
  thisWeek: string;
  fromWeek: string;
  saveWeek: string;
  quiet?: boolean;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pendingIntent, setPendingIntent] = useState<Intent | null>(null);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState(() =>
    emptyValues({
      thisWeek,
      fromWeek,
      saveWeek,
      scheduleEndDate,
      defaultActivityType,
    }),
  );
  const [error, setError] = useState<string | null>(null);
  const [savedThisPass, setSavedThisPass] = useState(0);
  const [cadence, setCadence] = useState<SessionCadence>(defaultSessionCadence);
  const [lastPrescription, setLastPrescription] =
    useState<PrescriptionSnapshot | null>(null);
  const [plannedExercises, setPlannedExercises] = useState<
    PlannedStrengthExercise[]
  >([]);
  const [plannedSegments, setPlannedSegments] = useState<PlannedRunSegment[]>(
    [],
  );
  /** null until answered on the clone step; drives whether step 3 fields populate. */
  const [wantsClone, setWantsClone] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();

  const branchSteps = intent
    ? stepsFor(intent, checks.length > 0)
    : [];
  const onChooser = !intent;
  const branchIndex = intent ? step : -1;
  const isLast = Boolean(intent && step === branchSteps.length - 1);
  const detailedLast = intent === "detailed" && isLast;
  /** Chooser is not a session step; detailed shows "Session step X of Y". */
  const stepLabel = onChooser
    ? null
    : intent === "detailed"
      ? `Session step ${step + 1} of ${branchSteps.length}`
      : `Step ${step + 1} of ${branchSteps.length}`;
  const nextDate =
    intent === "detailed" && values.scheduledDate
      ? nextCadenceDate(values.scheduledDate, cadence)
      : null;
  const nextPastGoalEnd = Boolean(
    nextDate && isAfterGoalEnd(nextDate, scheduleEndDate),
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const first = bodyRef.current?.querySelector<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >("input, select, textarea");
    first?.focus();
  }, [open, step, intent, savedThisPass]);

  function valueDefaults() {
    return emptyValues({
      thisWeek,
      fromWeek,
      saveWeek,
      scheduleEndDate,
      defaultActivityType,
    });
  }

  function resetPassAssist() {
    setCadence(defaultSessionCadence());
    setLastPrescription(null);
    setPlannedExercises([]);
    setPlannedSegments([]);
    setSavedThisPass(0);
    setWantsClone(null);
  }

  function start() {
    setPendingIntent(null);
    setIntent(null);
    setStep(0);
    setValues(valueDefaults());
    setError(null);
    resetPassAssist();
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setError(null);
    resetPassAssist();
  }

  function update(name: keyof Values, value: string) {
    setError(null);
    setValues((v) => ({ ...v, [name]: value }));
  }

  function setCadencePreset(preset: CadencePreset) {
    setCadence((c) => ({ ...c, preset }));
  }

  function toggleCustomDay(day: IsoWeekday) {
    setCadence((c) => {
      const has = c.customDays.includes(day);
      const customDays = has
        ? c.customDays.filter((d) => d !== day)
        : [...c.customDays, day].sort((a, b) => a - b);
      return { ...c, preset: "custom", customDays };
    });
  }

  function chooseClone(yes: boolean) {
    setError(null);
    setWantsClone(yes);
    if (yes) {
      setValues((v) => ({
        ...v,
        until: v.until || scheduleEndDate || "",
      }));
    } else {
      setValues((v) => ({
        ...v,
        everyInterval: "",
        until: "",
      }));
    }
  }

  function confirmChooser() {
    if (!pendingIntent) {
      setError("Pick what you want to do.");
      return;
    }
    setError(null);
    resetPassAssist();
    setIntent(pendingIntent);
    setStep(0);
  }

  function next() {
    if (onChooser) {
      confirmChooser();
      return;
    }
    const problem = validateBranchStep(
      intent!,
      branchIndex,
      values,
      checks,
      wantsClone,
    );
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    if (isLast) save({ chain: false });
    else {
      if (intent === "detailed" && step + 1 === 2) {
        setWantsClone(null);
      }
      setStep((s) => s + 1);
    }
  }

  function back() {
    setError(null);
    if (onChooser) return;
    if (step === 0) {
      setIntent(null);
      resetPassAssist();
      return;
    }
    if (intent === "detailed" && step === 2) {
      setWantsClone(null);
    }
    setStep((s) => s - 1);
  }

  function skipDay() {
    if (intent !== "detailed") return;
    if (nextPastGoalEnd) {
      setError(
        scheduleEndDate
          ? `Next date would be after the plan ends (${scheduleEndDate}).`
          : "Cannot skip further.",
      );
      return;
    }
    setError(null);
    setValues((v) => nextDetailedValues(v, scheduleEndDate, cadence));
    setPlannedExercises([]);
    setPlannedSegments([]);
    setWantsClone(null);
    setStep(0);
  }

  function copyLastPrescription() {
    if (!lastPrescription) return;
    setError(null);
    const { plannedExercises: ex, plannedSegments: seg, ...scalars } =
      lastPrescription;
    setValues((v) => ({
      ...v,
      detail: scalars.detail,
      plannedDistance: scalars.plannedDistance,
      plannedDistanceUnit: scalars.plannedDistanceUnit,
      plannedDurationMinutes: scalars.plannedDurationMinutes,
      plannedRpe: scalars.plannedRpe,
      plannedIntensity: "",
      plannedSets: "",
      plannedReps: "",
      plannedLoad: "",
      plannedLoadUnit: "lb",
      notes: "",
    }));
    setPlannedExercises(ex);
    setPlannedSegments(seg);
  }

  function save({ chain }: { chain: boolean }) {
    if (!intent) return;
    if (chain && intent === "detailed" && nextPastGoalEnd) {
      setError(
        scheduleEndDate
          ? `Next session would fall after ${scheduleEndDate}. Save and finish, or change the date.`
          : "Cannot add another session past the plan end.",
      );
      return;
    }
    for (let i = 0; i < branchSteps.length; i++) {
      const problem = validateBranchStep(intent, i, values, checks, wantsClone);
      if (problem) {
        setStep(i);
        setError(problem);
        return;
      }
    }

    const fd = new FormData();
    fd.set("planId", String(planId));
    const snapshot =
      intent === "detailed" && wantsClone !== true
        ? { ...values, everyInterval: "", until: "" }
        : values;
    const exerciseSnap = plannedExercises;
    const segmentSnap = plannedSegments;

    startTransition(async () => {
      try {
        if (intent === "detailed") {
          fillDetailed(fd, snapshot, exerciseSnap, segmentSnap);
          await createPlanSessionAction(fd);
          router.refresh();
          if (chain) {
            setLastPrescription(
              prescriptionSnapshot(snapshot, exerciseSnap, segmentSnap),
            );
            setSavedThisPass((n) => n + 1);
            setValues(nextDetailedValues(snapshot, scheduleEndDate, cadence));
            setPlannedExercises([]);
            setPlannedSegments([]);
            setWantsClone(null);
            setStep(0);
            setError(null);
            return;
          }
          close();
          return;
        } else if (intent === "copy") {
          fd.set("fromWeekStart", snapshot.fromWeekStart);
          fd.set("toWeekStart", snapshot.toWeekStart);
          await copyWeekSessionsAction(fd);
        } else if (intent === "shift") {
          fd.set("weekStart", snapshot.weekStart);
          fd.set("days", snapshot.days);
          await shiftWeekSessionsAction(fd);
        } else if (intent === "apply") {
          fd.set("weekStart", snapshot.weekStart);
          fd.set("builtInKind", snapshot.builtInKind);
          if (snapshot.savedTemplateId) {
            fd.set("savedTemplateId", snapshot.savedTemplateId);
          }
          if (snapshot.applyUnplaced === "1") fd.set("unplaced", "1");
          await applyTemplateAction(fd);
        } else if (intent === "save") {
          fd.set("weekStart", snapshot.saveWeekStart);
          fd.set("name", snapshot.templateName);
          await saveWeekAsTemplateAction(fd);
        } else if (intent === "retest") {
          fd.set("goalId", String(goalId));
          fd.set("checkId", snapshot.checkId);
          fd.set("firstDate", snapshot.firstDate);
          fd.set("everyWeeks", snapshot.retestEveryWeeks);
          fd.set("until", snapshot.retestUntil);
          fd.set("returnTo", returnTo);
          await scheduleRetestsAction(fd);
        }
        close();
      } catch {
        setError("Could not save that. Check the values and try again.");
      }
    });
  }

  const inputClass =
    "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

  const intents: Intent[] = checks.length
    ? ["detailed", "copy", "shift", "apply", "save", "retest"]
    : ["detailed", "copy", "shift", "apply", "save"];

  const title =
    intent === "detailed"
      ? savedThisPass > 0
        ? `Add detailed sessions · #${savedThisPass + 1}`
        : "Add a detailed session"
      : intent
        ? INTENT_LABELS[intent]
        : "Build wizard";

  const chainStatus =
    intent === "detailed"
      ? [
          savedThisPass > 0
            ? `Saved · ${savedThisPass} session${savedThisPass === 1 ? "" : "s"} this pass`
            : null,
          nextDate ? `Next · ${nextDate}` : null,
          scheduleEndDate ? `through ${scheduleEndDate}` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;

  return (
    <>
      <button
        type="button"
        onClick={start}
        className={
          quiet
            ? "btn btn-ghost"
            : "flex w-full flex-col items-start gap-1 rounded-lg border-2 border-[var(--accent)] bg-[var(--accent-muted)] px-5 py-4 text-left transition-colors hover:brightness-[1.04]"
        }
      >
        {quiet ? (
          "More ways to build"
        ) : (
          <>
            <span className="text-base font-semibold text-[var(--foreground)]">
              More ways to build
            </span>
            <span className="text-sm text-[var(--muted)]">
              Open the wizard — detailed sessions, copy or shift a week,
              templates, or schedule a retest.
            </span>
          </>
        )}
      </button>

      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClose={close}
        className="panel wizard-dialog"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="text-sm font-medium">{title}</h2>
          {stepLabel ? (
            <span className="text-xs text-[var(--muted)]">{stepLabel}</span>
          ) : (
            <span className="text-xs text-[var(--muted)]">Choose</span>
          )}
        </div>

        <div ref={bodyRef} className="px-5 py-5">
          {intent === "detailed" && step === 0 ? (
            <div className="panel mb-4 space-y-2 px-3 py-3">
              <div className="flex flex-wrap items-end gap-3">
                <label className="block min-w-[10rem] flex-1 text-xs">
                  <span className="text-[var(--muted)]">Cadence this pass</span>
                  <select
                    value={cadence.preset}
                    onChange={(e) =>
                      setCadencePreset(e.target.value as CadencePreset)
                    }
                    className={inputClass}
                  >
                    {cadencePresets.map((preset) => (
                      <option key={preset} value={preset}>
                        {cadencePresetLabels[preset]}
                      </option>
                    ))}
                  </select>
                </label>
                {chainStatus ? (
                  <p className="pb-2 text-xs text-[var(--muted)]">{chainStatus}</p>
                ) : null}
              </div>
              {cadence.preset === "custom" ? (
                <div className="flex flex-wrap gap-2">
                  {ISO_WEEKDAY_LABELS.map(({ day, label }) => {
                    const checked = cadence.customDays.includes(day);
                    return (
                      <label
                        key={day}
                        className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs ${
                          checked
                            ? "border-[var(--accent)] bg-[var(--accent-muted)]"
                            : "border-[var(--border)]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          onChange={() => toggleCustomDay(day)}
                        />
                        {label}
                      </label>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : intent === "detailed" && chainStatus ? (
            <p className="mb-3 text-xs text-[var(--muted)]">{chainStatus}</p>
          ) : null}
          {intent === "detailed" && nextPastGoalEnd ? (
            <p
              role="status"
              className="panel mb-3 bg-[var(--accent-muted)] px-3 py-2 text-xs"
            >
              The next cadence date
              {nextDate ? ` (${nextDate})` : ""} falls after the plan end
              {scheduleEndDate ? ` (${scheduleEndDate})` : ""}. You can save and finish
              this session, but Save and add next / Skip day are blocked.
            </p>
          ) : null}

          {onChooser ? (
            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium">
                What do you want to do?
              </legend>
              <p className="text-xs text-[var(--muted)]">
                Quick add stays on the page. Use detailed sessions to walk
                through a long plan one day at a time.
              </p>
              {intents.map((option) => (
                <label
                  key={option}
                  className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm ${
                    pendingIntent === option
                      ? "border-[var(--accent)] bg-[var(--accent-muted)]"
                      : "border-[var(--border)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="intent"
                    value={option}
                    checked={pendingIntent === option}
                    onChange={() => {
                      setPendingIntent(option);
                      setError(null);
                    }}
                  />
                  {INTENT_LABELS[option]}
                </label>
              ))}
            </fieldset>
          ) : (
            <BranchFields
              intent={intent!}
              stepIndex={branchIndex}
              values={values}
              update={update}
              inputClass={inputClass}
              activityOptions={activityOptions}
              savedTemplates={savedTemplates}
              builtInKinds={builtInKinds}
              checks={checks}
              canCopyLast={Boolean(lastPrescription)}
              onCopyLast={copyLastPrescription}
              plannedExercises={plannedExercises}
              onPlannedExercises={setPlannedExercises}
              plannedSegments={plannedSegments}
              onPlannedSegments={setPlannedSegments}
              wantsClone={wantsClone}
              onChooseClone={chooseClone}
              scheduleEndDate={scheduleEndDate}
            />
          )}

          {error ? (
            <p role="alert" className="mt-3 text-xs text-[var(--accent)]">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3.5">
          <button type="button" onClick={close} className="btn btn-ghost btn-sm">
            {savedThisPass > 0 ? "Done" : "Cancel"}
          </button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {!onChooser ? (
              <button
                type="button"
                onClick={back}
                disabled={pending}
                className="btn btn-ghost"
              >
                Back
              </button>
            ) : null}
            {intent === "detailed" ? (
              <button
                type="button"
                onClick={skipDay}
                disabled={pending || nextPastGoalEnd}
                className="btn btn-ghost"
                title="Advance the date by the cadence without saving"
              >
                Skip day
              </button>
            ) : null}
            {onChooser ? (
              <button
                type="button"
                onClick={confirmChooser}
                className="btn btn-primary"
              >
                Next
              </button>
            ) : detailedLast ? (
              <>
                <button
                  type="button"
                  onClick={() => save({ chain: false })}
                  disabled={pending}
                  className="btn btn-ghost"
                >
                  {pending ? "Saving…" : "Save and finish"}
                </button>
                <button
                  type="button"
                  onClick={() => save({ chain: true })}
                  disabled={pending || nextPastGoalEnd}
                  className="btn btn-primary"
                >
                  {pending ? "Saving…" : "Save and add next"}
                </button>
              </>
            ) : isLast ? (
              <button
                type="button"
                onClick={() => save({ chain: false })}
                disabled={pending}
                className="btn btn-primary"
              >
                {pending ? "Saving…" : "Save"}
              </button>
            ) : (
              <button type="button" onClick={next} className="btn btn-primary">
                Next
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

function stepsFor(intent: Intent, hasChecks: boolean) {
  switch (intent) {
    case "detailed":
      return ["basics", "workout", "extras"];
    case "copy":
      return ["copy"];
    case "shift":
      return ["shift"];
    case "apply":
      return ["apply"];
    case "save":
      return ["save"];
    case "retest":
      return hasChecks ? ["retest"] : [];
  }
}

function fillDetailed(
  fd: FormData,
  values: Values,
  plannedExercises: PlannedStrengthExercise[],
  plannedSegments: PlannedRunSegment[],
) {
  const strength = showsStrengthExercises(values.activityType);
  const endurance = showsRunSegments(values.activityType);
  fd.set("scheduledDate", values.scheduledDate);
  fd.set("title", values.title);
  fd.set("activityType", values.activityType);
  fd.set("phase", values.phase);
  // Single notes field maps to prescription text in detail_json.
  fd.set("detail", values.detail);
  fd.set("notes", "");
  fd.set("plannedDistance", endurance ? values.plannedDistance : "");
  fd.set("plannedDistanceUnit", endurance ? values.plannedDistanceUnit : "mi");
  fd.set(
    "plannedDurationMinutes",
    endurance || (!strength && !endurance) ? values.plannedDurationMinutes : "",
  );
  // Run family: intensity lives on segments only.
  fd.set("plannedIntensity", endurance ? "" : values.plannedIntensity);
  fd.set("plannedRpe", values.plannedRpe);
  // Strength: per-exercise load; clear stale overall scalars.
  fd.set("plannedSets", strength ? "" : values.plannedSets);
  fd.set("plannedReps", strength ? "" : values.plannedReps);
  fd.set("plannedLoad", strength ? "" : values.plannedLoad);
  fd.set("plannedLoadUnit", strength ? "lb" : values.plannedLoadUnit);
  fd.set("everyInterval", values.everyInterval);
  fd.set("everyUnit", values.everyUnit);
  fd.set("until", values.until);
  fd.set(
    "plannedExercisesJson",
    JSON.stringify(strength ? plannedExercises : []),
  );
  fd.set(
    "plannedSegmentsJson",
    JSON.stringify(endurance ? plannedSegments : []),
  );
}

function validateBranchStep(
  intent: Intent,
  stepIndex: number,
  values: Values,
  checks: CheckOption[],
  wantsClone: boolean | null = null,
) {
  if (intent === "detailed") {
    if (stepIndex === 0) {
      if (!values.scheduledDate.trim()) return "Date is required.";
      if (!values.title.trim()) return "Title is required.";
    }
    if (stepIndex === 2) {
      if (wantsClone == null) {
        return "Say whether this session should be cloned.";
      }
      if (wantsClone) {
        if (!values.everyInterval.trim()) {
          return "Set how often to clone this session.";
        }
        const n = Number(values.everyInterval);
        if (!Number.isFinite(n) || n <= 0) {
          return "Repeat interval must be a positive number.";
        }
        if (!values.until.trim()) return "Cloned sessions need an end date.";
      }
    }
  }
  if (intent === "copy") {
    if (!values.fromWeekStart || !values.toWeekStart) {
      return "Both week dates are required.";
    }
  }
  if (intent === "shift") {
    if (!values.weekStart) return "Week date is required.";
    const days = Number(values.days);
    if (!Number.isFinite(days) || days === 0) {
      return "Days must be a non-zero number.";
    }
  }
  if (intent === "apply") {
    if (!values.weekStart) return "Week start is required.";
  }
  if (intent === "save") {
    if (!values.saveWeekStart) return "Week is required.";
    if (!values.templateName.trim()) return "Template name is required.";
  }
  if (intent === "retest") {
    if (!checks.length) return "Add a progress check on the goal first.";
    if (!values.checkId) return "Pick a progress check.";
    if (!values.firstDate) return "First retest date is required.";
    if (values.retestEveryWeeks.trim()) {
      const n = Number(values.retestEveryWeeks);
      if (!Number.isFinite(n) || n <= 0) return "Repeat weeks must be positive.";
      if (!values.retestUntil.trim()) {
        return "Repeating retests need an end date.";
      }
    }
  }
  return null;
}

function BranchFields({
  intent,
  stepIndex,
  values,
  update,
  inputClass,
  activityOptions,
  savedTemplates,
  builtInKinds,
  checks,
  canCopyLast,
  onCopyLast,
  plannedExercises,
  onPlannedExercises,
  plannedSegments,
  onPlannedSegments,
  wantsClone,
  onChooseClone,
  scheduleEndDate,
}: {
  intent: Intent;
  stepIndex: number;
  values: Values;
  update: (name: keyof Values, value: string) => void;
  inputClass: string;
  activityOptions: ActivityOption[];
  savedTemplates: TemplateOption[];
  builtInKinds: readonly string[];
  checks: CheckOption[];
  canCopyLast: boolean;
  onCopyLast: () => void;
  plannedExercises: PlannedStrengthExercise[];
  onPlannedExercises: (next: PlannedStrengthExercise[]) => void;
  plannedSegments: PlannedRunSegment[];
  onPlannedSegments: (next: PlannedRunSegment[]) => void;
  wantsClone: boolean | null;
  onChooseClone: (yes: boolean) => void;
  scheduleEndDate: string | null;
}) {
  if (intent === "detailed" && stepIndex === 0) {
    const strength = showsStrengthTargets(values.activityType);
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-sm font-medium sm:col-span-2">When and what?</p>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Date</span>
          <input
            type="date"
            value={values.scheduledDate}
            onChange={(e) => update("scheduledDate", e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Activity type</span>
          <select
            value={values.activityType}
            onChange={(e) => update("activityType", e.target.value)}
            className={inputClass}
          >
            {activityOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Title</span>
          <input
            value={values.title}
            onChange={(e) => update("title", e.target.value)}
            className={inputClass}
            placeholder={strength ? "Lower strength" : "Easy 6"}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Phase · optional</span>
          <input
            list="wizard-plan-phases"
            value={values.phase}
            onChange={(e) => update("phase", e.target.value)}
            className={inputClass}
            placeholder="Base / Build / Peak / Deload"
          />
          <datalist id="wizard-plan-phases">
            {PLAN_PHASES.map((phase) => (
              <option key={phase} value={phase} />
            ))}
          </datalist>
        </label>
        {canCopyLast ? (
          <div className="sm:col-span-2">
            <button type="button" onClick={onCopyLast} className="text-action text-xs">
              Copy last prescription and targets
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  if (intent === "detailed" && stepIndex === 1) {
    const strength = showsStrengthTargets(values.activityType);
    const endurance = showsEnduranceTargets(values.activityType);
    const showAll = !strength && !endurance;
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-sm font-medium sm:col-span-2">
          {strength
            ? "Exercises & effort"
            : endurance
              ? "Segments & totals"
              : "Plan"}
        </p>
        {showsStrengthExercises(values.activityType) ? (
          <PlannedStrengthEditor
            value={plannedExercises}
            onChange={onPlannedExercises}
          />
        ) : null}
        {showsRunSegments(values.activityType) ? (
          <PlannedRunSegmentsEditor
            value={plannedSegments}
            onChange={onPlannedSegments}
          />
        ) : null}
        {(endurance || showAll) && (
          <>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">
                {endurance ? "Total distance · optional" : "Distance"}
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={values.plannedDistance}
                onChange={(e) => update("plannedDistance", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Distance unit</span>
              <select
                value={values.plannedDistanceUnit}
                onChange={(e) => update("plannedDistanceUnit", e.target.value)}
                className={inputClass}
              >
                {distanceUnits.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">
                {endurance ? "Total duration (min) · optional" : "Duration (min)"}
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={values.plannedDurationMinutes}
                onChange={(e) =>
                  update("plannedDurationMinutes", e.target.value)
                }
                className={inputClass}
              />
            </label>
          </>
        )}
        {showAll ? (
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Intensity</span>
            <select
              value={values.plannedIntensity}
              onChange={(e) => update("plannedIntensity", e.target.value)}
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
        ) : null}
        {showAll ? (
          <>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Sets</span>
              <input
                type="number"
                step="1"
                min="0"
                value={values.plannedSets}
                onChange={(e) => update("plannedSets", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Reps</span>
              <input
                type="number"
                step="1"
                min="0"
                value={values.plannedReps}
                onChange={(e) => update("plannedReps", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Load</span>
              <input
                type="number"
                step="any"
                min="0"
                value={values.plannedLoad}
                onChange={(e) => update("plannedLoad", e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Load unit</span>
              <select
                value={values.plannedLoadUnit}
                onChange={(e) => update("plannedLoadUnit", e.target.value)}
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
        ) : null}
        <label className="block text-sm">
          <span className="text-[var(--muted)]">RPE · optional</span>
          <input
            type="number"
            step="any"
            min="0"
            max="10"
            value={values.plannedRpe}
            onChange={(e) => update("plannedRpe", e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Notes · optional</span>
          <textarea
            rows={3}
            value={values.detail}
            onChange={(e) => update("detail", e.target.value)}
            className={inputClass}
            placeholder={
              strength
                ? "Pause at bottom; belt on work sets"
                : endurance
                  ? "Fuel as practiced; watch the hills"
                  : "Anything to remember"
            }
          />
        </label>
      </div>
    );
  }

  if (intent === "detailed" && stepIndex === 2) {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-sm font-medium sm:col-span-2">
          Clone this session?
        </p>
        <p className="text-xs text-[var(--muted)] sm:col-span-2">
          Say yes to schedule copies on a fixed interval. No leaves a single
          session on the calendar.
        </p>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button
            type="button"
            onClick={() => onChooseClone(true)}
            className={`btn ${wantsClone === true ? "btn-primary" : "btn-ghost"}`}
          >
            Yes — clone it
          </button>
          <button
            type="button"
            onClick={() => onChooseClone(false)}
            className={`btn ${wantsClone === false ? "btn-primary" : "btn-ghost"}`}
          >
            No — just this once
          </button>
        </div>

        {wantsClone === true ? (
          <>
            <p className="text-xs text-[var(--muted)] sm:col-span-2">
              How often should copies land
              {scheduleEndDate ? ` (plan ends ${scheduleEndDate})` : ""}?
            </p>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Every</span>
              <input
                type="number"
                min="1"
                step="1"
                value={values.everyInterval}
                onChange={(e) => update("everyInterval", e.target.value)}
                className={inputClass}
                placeholder="2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-[var(--muted)]">Interval</span>
              <select
                value={values.everyUnit}
                onChange={(e) => update("everyUnit", e.target.value)}
                className={inputClass}
              >
                <option value="days">days</option>
                <option value="weeks">weeks</option>
              </select>
            </label>
            <label className="block text-sm sm:col-span-2">
              <span className="text-[var(--muted)]">Until</span>
              <input
                type="date"
                value={values.until}
                onChange={(e) => update("until", e.target.value)}
                className={inputClass}
              />
            </label>
          </>
        ) : wantsClone === false ? (
          <p className="text-sm text-[var(--muted)] sm:col-span-2">
            This session stays a one-off. Save when you are ready.
          </p>
        ) : null}
      </div>
    );
  }

  if (intent === "copy") {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-sm font-medium sm:col-span-2">
          Copy training sessions to another week
        </p>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">From week</span>
          <input
            type="date"
            value={values.fromWeekStart}
            onChange={(e) => update("fromWeekStart", e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">To week</span>
          <input
            type="date"
            value={values.toWeekStart}
            onChange={(e) => update("toWeekStart", e.target.value)}
            className={inputClass}
          />
        </label>
      </div>
    );
  }

  if (intent === "shift") {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-sm font-medium sm:col-span-2">
          Move every session in a week by N days
        </p>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Week</span>
          <input
            type="date"
            value={values.weekStart}
            onChange={(e) => update("weekStart", e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Days (+/−)</span>
          <input
            type="number"
            value={values.days}
            onChange={(e) => update("days", e.target.value)}
            className={inputClass}
          />
        </label>
      </div>
    );
  }

  if (intent === "apply") {
    return (
      <div className="grid gap-3">
        <p className="text-sm font-medium">Apply a week template</p>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Week start</span>
          <input
            type="date"
            value={values.weekStart}
            onChange={(e) => update("weekStart", e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Built-in</span>
          <select
            value={values.builtInKind}
            onChange={(e) => update("builtInKind", e.target.value)}
            className={inputClass}
          >
            {builtInKinds.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
        </label>
        {savedTemplates.length ? (
          <label className="block text-sm">
            <span className="text-[var(--muted)]">
              Or saved template (overrides built-in)
            </span>
            <select
              value={values.savedTemplateId}
              onChange={(e) => update("savedTemplateId", e.target.value)}
              className={inputClass}
            >
              <option value="">— use built-in —</option>
              {savedTemplates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={values.applyUnplaced === "1"}
            onChange={(e) =>
              update("applyUnplaced", e.target.checked ? "1" : "")
            }
          />
          <span>Add as unplaced slots (no weekday yet)</span>
        </label>
      </div>
    );
  }

  if (intent === "save") {
    return (
      <div className="grid gap-3">
        <p className="text-sm font-medium">Save this week as a template</p>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Week</span>
          <input
            type="date"
            value={values.saveWeekStart}
            onChange={(e) => update("saveWeekStart", e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Template name</span>
          <input
            value={values.templateName}
            onChange={(e) => update("templateName", e.target.value)}
            className={inputClass}
          />
        </label>
      </div>
    );
  }

  if (intent === "retest") {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <p className="text-sm font-medium sm:col-span-2">
          Schedule a retest on this plan
        </p>
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Progress check</span>
          <select
            value={values.checkId}
            onChange={(e) => update("checkId", e.target.value)}
            className={inputClass}
          >
            <option value="">— pick a check —</option>
            {checks.map((check) => (
              <option key={check.id} value={check.id}>
                {check.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">First retest</span>
          <input
            type="date"
            value={values.firstDate}
            onChange={(e) => update("firstDate", e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Every (weeks)</span>
          <input
            type="number"
            min="0"
            value={values.retestEveryWeeks}
            onChange={(e) => update("retestEveryWeeks", e.target.value)}
            className={inputClass}
            placeholder="once only"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="text-[var(--muted)]">Until (if repeating)</span>
          <input
            type="date"
            value={values.retestUntil}
            onChange={(e) => update("retestUntil", e.target.value)}
            className={inputClass}
          />
        </label>
      </div>
    );
  }

  return null;
}
