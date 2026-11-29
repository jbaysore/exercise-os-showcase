"use client";

import { useState, useTransition } from "react";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { saveMaxHeartRateAction } from "@/lib/actions";

export function MaxHeartRateForm({ initialMaxHr }: { initialMaxHr: number | null }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  return (
    <form
      className="space-y-3"
      action={(formData) => {
        setError(null);
        setSaved(false);
        startTransition(async () => {
          try {
            await saveMaxHeartRateAction(formData);
            setSaved(true);
          } catch (e) {
            if (isRedirectError(e)) throw e;
            setError(e instanceof Error ? e.message : "Could not save");
          }
        });
      }}
    >
      <p className="text-sm text-[var(--muted)]">
        Exercise OS uses this for HR zones (classic % of max). Garmin&apos;s
        auto-adjusted max HR is ignored — their zone buckets are not imported.
      </p>
      <label className="block text-sm max-w-xs">
        <span className="text-[var(--muted)]">Max heart rate (bpm)</span>
        <input
          name="maxHr"
          type="number"
          min="100"
          max="250"
          step="1"
          defaultValue={initialMaxHr ?? ""}
          placeholder="e.g. 190"
          className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
        />
      </label>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      {saved ? (
        <p className="text-sm text-[var(--muted)]">Saved.</p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save max HR"}
      </button>
    </form>
  );
}
