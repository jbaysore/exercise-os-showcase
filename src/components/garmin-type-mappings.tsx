"use client";

import { useState, useTransition } from "react";
import { deleteGarminTypeMappingAction } from "@/lib/actions";

export function GarminTypeMappingsList({
  mappings,
}: {
  mappings: { id: number; garminType: string; workoutType: string }[];
}) {
  if (mappings.length === 0) return null;

  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5">
      <h2 className="text-sm font-medium">Saved type mappings</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Remove a mapping if it was wrong — the next import of that Garmin type
        will use heuristics or Needs review again.
      </p>
      <ul className="mt-3 divide-y divide-[var(--border)]">
        {mappings.map((m) => (
          <MappingRow key={m.id} mapping={m} />
        ))}
      </ul>
    </section>
  );
}

function MappingRow({
  mapping,
}: {
  mapping: { id: number; garminType: string; workoutType: string };
}) {
  const [pending, startTransition] = useTransition();
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (gone) return null;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2 text-xs">
      <span className="font-mono text-[var(--muted)]">
        {mapping.garminType} → {mapping.workoutType}
      </span>
      <form
        action={(fd) => {
          setError(null);
          startTransition(async () => {
            try {
              await deleteGarminTypeMappingAction(fd);
              setGone(true);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Delete failed");
            }
          });
        }}
      >
        <input type="hidden" name="id" value={mapping.id} />
        <button
          type="submit"
          disabled={pending}
          className="text-red-400/90 hover:text-red-300 disabled:opacity-60"
        >
          {pending ? "Removing…" : "Remove"}
        </button>
      </form>
      {error ? <p className="w-full text-red-400">{error}</p> : null}
    </li>
  );
}
