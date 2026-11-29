"use client";

import { useRef, useState } from "react";

export type FormStepDef = {
  /** Short label shown in the step header — "Distance & time". */
  title: string;
  content: React.ReactNode;
};

/** Matches the `md` breakpoint the stepping CSS keys off. */
const MOBILE_QUERY = "(max-width: 767px)";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * One form, revealed a step at a time on phones and all at once from `md` up.
 *
 * Every field stays mounted whichever step is showing — hidden steps are only
 * `display: none`, which does not exempt a control from submission. That is the
 * point of the design: the server action, uncontrolled `defaultValue`s, and the
 * stateful editors (strength sets, the golf scorecard) all keep working exactly
 * as they do on desktop, because there is still only one form and it always
 * holds every field.
 *
 * Validation is driven here rather than by the browser. A `required` control on
 * a hidden step is unfocusable, so native validation would refuse to submit and
 * report nothing the user can see; `noValidate` hands us that job so we can
 * surface the offending step first. See `.stepped-form` in globals.css.
 */
export function SteppedForm({
  id,
  action,
  steps,
  submitLabel,
  submitDisabled = false,
  className = "space-y-5",
  always,
  footer,
}: {
  id?: string;
  action: (formData: FormData) => void | Promise<void>;
  steps: FormStepDef[];
  submitLabel: string;
  submitDisabled?: boolean;
  /** Spacing for the form and each step, so desktop layout is unchanged. */
  className?: string;
  /** Inside the form but outside every step — hidden inputs. */
  always?: React.ReactNode;
  /** Above the step nav on every step — error text belongs here. */
  footer?: React.ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  const lastIndex = steps.length - 1;
  const onLast = index === lastIndex;

  function isMobile() {
    return (
      typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches
    );
  }

  function controlsIn(stepIndex: number): Control[] {
    const root = formRef.current?.querySelector(`[data-step="${stepIndex}"]`);
    if (!root) return [];
    return Array.from(
      root.querySelectorAll<Control>("input, select, textarea"),
    );
  }

  function goTo(target: number) {
    setIndex(target);
    // Start a step at its first question rather than wherever the last one ended.
    anchorRef.current?.scrollIntoView({ block: "start" });
  }

  function next() {
    const invalid = controlsIn(index).find((c) => !c.checkValidity());
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    goTo(Math.min(index + 1, lastIndex));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    for (let step = 0; step < steps.length; step++) {
      const invalid = controlsIn(step).find((c) => !c.checkValidity());
      if (!invalid) continue;

      event.preventDefault();
      if (isMobile() && step !== index) {
        goTo(step);
        // The control is still hidden this frame; report once it is on screen.
        requestAnimationFrame(() => invalid.reportValidity());
      } else {
        invalid.reportValidity();
      }
      return;
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter") return;
    const target = event.target as HTMLElement;
    // Enter is a newline in a textarea, and a real submit on the last step.
    if (target.tagName === "TEXTAREA") return;
    if (!isMobile() || onLast) return;
    event.preventDefault();
    next();
  }

  async function runAction(formData: FormData) {
    await action(formData);
    // React clears an uncontrolled form after its action resolves; a cleared
    // form should be back at its first question, not stranded on the last step.
    setIndex(0);
  }

  return (
    <form
      id={id}
      ref={formRef}
      action={runAction}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      noValidate
      data-on-last={onLast ? "" : undefined}
      className={`stepped-form ${className}`}
    >
      <div ref={anchorRef} className="stepped-form-anchor" />

      <div className="stepped-form-chrome stepped-form-stickyhead sticky z-10 flex-col gap-2 border-b border-[var(--border)] bg-[var(--background)] pb-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium">{steps[index].title}</p>
          <p className="text-xs text-[var(--muted)]">
            Step {index + 1} of {steps.length}
          </p>
        </div>
        <div className="flex gap-1" aria-hidden="true">
          {steps.map((step, i) => (
            <span
              key={step.title}
              className={`h-1 flex-1 rounded-full ${
                i <= index ? "bg-[var(--accent)]" : "bg-[var(--border)]"
              }`}
            />
          ))}
        </div>
      </div>

      {always}

      {steps.map((step, i) => (
        <div
          key={step.title}
          data-step={i}
          data-step-active={i === index ? "" : undefined}
          className={className}
        >
          {step.content}
        </div>
      ))}

      {footer}

      <div className="stepped-form-chrome items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => goTo(Math.max(index - 1, 0))}
          disabled={index === 0}
          className="btn btn-ghost disabled:opacity-40"
        >
          Back
        </button>
        {!onLast ? (
          <button type="button" onClick={next} className="btn btn-primary">
            Next
          </button>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={submitDisabled}
        className="stepped-form-submit btn btn-primary disabled:opacity-60"
      >
        {submitLabel}
      </button>
    </form>
  );
}
