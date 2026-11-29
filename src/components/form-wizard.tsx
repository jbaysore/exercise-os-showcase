"use client";

import { useEffect, useRef, useState, useTransition } from "react";

export type WizardField = {
  name: string;
  label: string;
  type?: "text" | "number" | "date" | "datetime-local" | "textarea" | "select";
  options?: { value: string; label: string }[];
  placeholder?: string;
  /** Number input granularity, e.g. "0.1". */
  step?: string;
  min?: string;
  required?: boolean;
  defaultValue?: string;
  /** Prefill with the local calendar date, resolved in the browser. */
  defaultToday?: boolean;
};

export type WizardStep = {
  question: string;
  hint?: string;
  /** One field for a simple question, several when they are really one answer. */
  fields: WizardField[];
};

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function initialValues(steps: WizardStep[]) {
  const values: Record<string, string> = {};
  for (const step of steps) {
    for (const field of step.fields) {
      values[field.name] = field.defaultToday
        ? todayLocal()
        : (field.defaultValue ?? "");
    }
  }
  return values;
}

/**
 * A modal, stepped wizard over a server action. Kept generic so every
 * "log something" flow behaves the same rather than each page rolling its own.
 */
export function FormWizard({
  triggerLabel,
  title,
  steps,
  action,
  saveLabel = "Save",
}: {
  triggerLabel: string;
  title: string;
  steps: WizardStep[];
  action: (formData: FormData) => Promise<void>;
  saveLabel?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [values, setValues] = useState(() => initialValues(steps));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const step = steps[index];
  const isLast = index === steps.length - 1;

  // Drive the native dialog so focus trapping and Escape come from the platform.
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
  }, [open, index]);

  function start() {
    setValues(initialValues(steps));
    setIndex(0);
    setError(null);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setError(null);
  }

  /** Validate only the fields on one screen, so Next never trips on a later question. */
  function problemWith(target: WizardStep) {
    for (const field of target.fields) {
      const value = (values[field.name] ?? "").trim();
      if (field.required && !value) {
        return `${field.label} is required.`;
      }
      if (field.type === "number" && value) {
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return `${field.label} must be a number.`;
        if (field.min != null && parsed < Number(field.min)) {
          return `${field.label} must be ${field.min} or more.`;
        }
      }
    }
    return null;
  }

  function next() {
    const problem = problemWith(step);
    if (problem) return setError(problem);
    setError(null);
    setIndex((i) => Math.min(i + 1, steps.length - 1));
  }

  function back() {
    setError(null);
    setIndex((i) => Math.max(i - 1, 0));
  }

  function save() {
    // Re-check every screen; Back/Next means the last one is not the only risk.
    const firstBad = steps.findIndex((s) => problemWith(s));
    if (firstBad !== -1) {
      setIndex(firstBad);
      setError(problemWith(steps[firstBad]));
      return;
    }

    const formData = new FormData();
    for (const [name, value] of Object.entries(values)) {
      formData.set(name, value.trim());
    }

    startTransition(async () => {
      try {
        await action(formData);
        close();
      } catch {
        setError("Could not save that. Check the values and try again.");
      }
    });
  }

  function update(name: string, value: string) {
    setError(null);
    setValues((v) => ({ ...v, [name]: value }));
  }

  const inputClass =
    "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

  return (
    <>
      <button type="button" onClick={start} className="btn btn-primary">
        {triggerLabel}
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
          <span className="text-xs text-[var(--muted)]">
            Step {index + 1} of {steps.length}
          </span>
        </div>

        <div ref={bodyRef} className="px-5 py-5">
          <p className="text-sm font-medium">{step.question}</p>
          {step.hint ? (
            <p className="mt-1 text-xs text-[var(--muted)]">{step.hint}</p>
          ) : null}

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {step.fields.map((field) => {
              const single = step.fields.length === 1;
              const wide = single || field.type === "textarea";
              return (
                <label
                  key={field.name}
                  className={`block text-sm ${wide ? "sm:col-span-2" : ""}`}
                >
                  <span className="text-[var(--muted)]">
                    {field.label}
                    {/* A bare suffix, since labels often already end in "(kg)". */}
                    {!field.required ? " · optional" : null}
                  </span>
                  {field.type === "textarea" ? (
                    <textarea
                      rows={2}
                      value={values[field.name] ?? ""}
                      placeholder={field.placeholder}
                      onChange={(e) => update(field.name, e.target.value)}
                      className={inputClass}
                    />
                  ) : field.type === "select" ? (
                    <select
                      value={values[field.name] ?? ""}
                      onChange={(e) => update(field.name, e.target.value)}
                      className={inputClass}
                    >
                      {field.options?.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type ?? "text"}
                      step={field.step}
                      min={field.min}
                      value={values[field.name] ?? ""}
                      placeholder={field.placeholder}
                      onChange={(e) => update(field.name, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        if (isLast) save();
                        else next();
                      }}
                      className={inputClass}
                    />
                  )}
                </label>
              );
            })}
          </div>

          {error ? (
            <p role="alert" className="mt-3 text-xs text-[var(--accent)]">
              {error}
            </p>
          ) : null}

          <div className="mt-5 flex justify-center gap-2" aria-hidden="true">
            {steps.map((s, i) => (
              <span
                key={s.question}
                className={`h-1.5 w-1.5 rounded-full ${
                  i === index ? "bg-[var(--accent)]" : "bg-[var(--border)]"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border)] px-5 py-3.5">
          <button type="button" onClick={close} className="btn btn-ghost btn-sm">
            Cancel
          </button>
          <div className="flex items-center gap-2">
            {index > 0 ? (
              <button
                type="button"
                onClick={back}
                disabled={pending}
                className="btn btn-ghost"
              >
                Back
              </button>
            ) : null}
            {isLast ? (
              <button
                type="button"
                onClick={save}
                disabled={pending}
                className="btn btn-primary"
              >
                {pending ? "Saving…" : saveLabel}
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
