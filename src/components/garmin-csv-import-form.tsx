"use client";

import { useState } from "react";

export function GarminCsvImportForm({
  action,
}: {
  action: (formData: FormData) => Promise<unknown>;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const result = await action(formData);
      setMessage(
        typeof result === "object" && result
          ? JSON.stringify(result)
          : "Import complete.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={onSubmit} className="space-y-4">
      <label className="block text-sm">
        <span className="text-[var(--muted)]">Garmin activities CSV file</span>
        <input
          type="file"
          name="file"
          accept=".csv,text/csv"
          required
          className="mt-2 block w-full text-sm text-[var(--foreground)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--accent)] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[#0b1220]"
        />
      </label>
      <p className="text-xs text-[var(--muted)]">
        Export from Garmin Connect → Activities → download CSV. Distance is
        treated as miles (US Connect export). Known types import as workouts;
        unrecognized types land in Needs review. Re-import skips duplicates and
        enriches matching live-sync rows.
      </p>
      {message ? (
        <p className="break-all text-sm text-[var(--accent)]">{message}</p>
      ) : null}
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary disabled:opacity-60"
      >
        {pending ? "Importing…" : "Import CSV"}
      </button>
    </form>
  );
}
