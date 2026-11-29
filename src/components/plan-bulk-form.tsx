"use client";

import { type FormEvent } from "react";
import {
  bulkDeletePlanSessionsAction,
  bulkMovePlanSessionsAction,
} from "@/lib/actions";

/** Toolbar + form shell. Session checkboxes associate via `form={PLAN_BULK_FORM_ID}`. */
export const PLAN_BULK_FORM_ID = "plan-bulk-form";

export function PlanBulkToolbar({ planId }: { planId: number }) {
  function confirmDelete(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent)
      .submitter as HTMLButtonElement | null;
    if (submitter?.name !== "intent" || submitter.value !== "delete") return;

    const checked = document.querySelectorAll<HTMLInputElement>(
      `input[form="${PLAN_BULK_FORM_ID}"][name="sessionId"]:checked`,
    );
    if (!checked.length) {
      event.preventDefault();
      return;
    }
    if (
      !window.confirm(
        `Delete ${checked.length} selected session${checked.length === 1 ? "" : "s"}? Logged workouts are kept.`,
      )
    ) {
      event.preventDefault();
    }
  }

  return (
    <form
      id={PLAN_BULK_FORM_ID}
      action={bulkDeletePlanSessionsAction}
      onSubmit={confirmDelete}
      className="toolbar items-end gap-3 text-xs"
    >
      <input type="hidden" name="planId" value={planId} />
      <label className="block">
        <span className="text-[var(--muted)]">Move selected by days</span>
        <input
          type="number"
          name="days"
          defaultValue={1}
          className="mt-1 w-24 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1"
        />
      </label>
      <button
        type="submit"
        formAction={bulkMovePlanSessionsAction}
        className="btn btn-ghost btn-sm"
      >
        Move selected
      </button>
      <button
        type="submit"
        name="intent"
        value="delete"
        className="btn btn-danger btn-sm"
      >
        Delete selected
      </button>
    </form>
  );
}
