"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createCustomWorkoutTypeAction } from "@/lib/actions";

export function CustomWorkoutTypeForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setResult(null);
    const next = await createCustomWorkoutTypeAction(
      new FormData(event.currentTarget),
    );
    setPending(false);
    setResult(next);
    if (next.ok) {
      formRef.current?.reset();
      router.refresh();
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <div>
        <h2 className="font-medium">Add an exercise type</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
          New types use a flexible session log today and can gain specialized
          fields later without changing past entries.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Name</span>
          <input
            required
            minLength={2}
            maxLength={60}
            name="name"
            placeholder="Pickleball"
            disabled={pending}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm sm:row-span-2">
          <span className="text-[var(--muted)]">Description (optional)</span>
          <textarea
            name="description"
            maxLength={500}
            rows={4}
            placeholder="What belongs in this type, or what you want to track later."
            disabled={pending}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
      </div>
      {result ? (
        <p
          role="status"
          className={`text-sm ${result.ok ? "text-emerald-300" : "text-red-400"}`}
        >
          {result.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary disabled:opacity-60"
      >
        {pending ? "Adding…" : "Add exercise type"}
      </button>
    </form>
  );
}
