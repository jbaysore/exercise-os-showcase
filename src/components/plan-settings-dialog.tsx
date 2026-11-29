"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  deletePlanAction,
  setPlanStatusAction,
  updatePlanAction,
} from "@/lib/actions";

/**
 * Compact dialog for rename / archive / delete — plan chrome, not week work.
 */
export function PlanSettingsDialog({
  planId,
  name,
  notes,
  archived,
  sessionCount,
}: {
  planId: number;
  name: string;
  notes: string | null;
  archived: boolean;
  sessionCount: number;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [draftNotes, setDraftNotes] = useState(notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function start() {
    setDraftName(name);
    setDraftNotes(notes ?? "");
    setError(null);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    setError(null);
  }

  function save() {
    if (!draftName.trim()) {
      setError("Name is required.");
      return;
    }
    const fd = new FormData();
    fd.set("id", String(planId));
    fd.set("name", draftName.trim());
    fd.set("notes", draftNotes);
    startTransition(async () => {
      try {
        await updatePlanAction(fd);
        close();
      } catch {
        setError("Could not save plan settings.");
      }
    });
  }

  const inputClass =
    "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

  return (
    <>
      <button type="button" onClick={start} className="btn btn-ghost btn-sm">
        Plan settings
      </button>

      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClose={close}
        className="panel wizard-dialog wizard-dialog-sm"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 className="text-sm font-medium">Plan settings</h2>
          <button type="button" onClick={close} className="btn btn-ghost btn-sm">
            Close
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Name</span>
            <input
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Notes</span>
            <textarea
              rows={3}
              value={draftNotes}
              onChange={(e) => setDraftNotes(e.target.value)}
              className={inputClass}
            />
          </label>

          {error ? (
            <p role="alert" className="text-xs text-[var(--accent)]">
              {error}
            </p>
          ) : null}

          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="btn btn-primary"
          >
            {pending ? "Saving…" : "Save plan"}
          </button>

          <div className="section-rule">
            <form action={setPlanStatusAction}>
              <input type="hidden" name="id" value={planId} />
              <input
                type="hidden"
                name="status"
                value={archived ? "active" : "archived"}
              />
              <button type="submit" className="btn btn-ghost btn-sm">
                {archived ? "Restore to active" : "Archive plan"}
              </button>
            </form>
          </div>

          <details className="section-rule rounded-md border border-[var(--danger)] bg-[var(--danger-muted)] px-3 py-3">
            <summary className="btn btn-danger btn-sm cursor-pointer list-none">
              Delete plan
            </summary>
            <form action={deletePlanAction} className="mt-3 space-y-3">
              <input type="hidden" name="id" value={planId} />
              <p className="text-xs text-[var(--muted)]">
                Removes this plan and all of its scheduled sessions. Workouts
                and progress-check results stay.
              </p>
              <label className="flex items-start gap-2 text-xs">
                <input
                  required
                  type="checkbox"
                  name="confirm"
                  className="mt-0.5"
                />
                <span>
                  I understand — delete “{name}” and its {sessionCount} session
                  {sessionCount === 1 ? "" : "s"}.
                </span>
              </label>
              <button type="submit" className="btn btn-danger btn-sm">
                Delete permanently
              </button>
            </form>
          </details>
        </div>
      </dialog>
    </>
  );
}
