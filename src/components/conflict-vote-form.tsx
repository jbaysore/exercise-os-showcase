"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { resolveConflictVoteAction } from "@/lib/actions";

type ConflictSession = {
  id: number;
  title: string;
  goalName: string;
  activityType?: string;
};

export function ConflictVoteForm({
  proposalId,
  date,
  sessions,
}: {
  proposalId: number;
  date: string;
  sessions: ConflictSession[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    try {
      await resolveConflictVoteAction(formData);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vote failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      action={onSubmit}
      className="mt-4 space-y-3 border-t border-[var(--border)] pt-4"
    >
      <input type="hidden" name="proposalId" value={proposalId} />
      <p className="text-xs uppercase tracking-[0.14em] text-amber-400/90">
        Your decisive vote · {date}
      </p>
      <fieldset className="space-y-2">
        <legend className="text-sm text-[var(--muted)]">
          Winning session (stays on this day)
        </legend>
        {sessions.map((s) => (
          <label key={s.id} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="winnerSessionId"
              value={s.id}
              required
              className="mt-1"
            />
            <span>
              <span className="font-medium">{s.goalName}</span>: {s.title}
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm text-[var(--muted)]">Losers</legend>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="radio"
            name="loserAction"
            value="defer"
            defaultChecked
            className="mt-1"
          />
          <span>Defer to following days (calendar changes)</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="radio" name="loserAction" value="keep" className="mt-1" />
          <span>Keep on the same day (acknowledge conflict only)</span>
        </label>
      </fieldset>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary btn-sm"
      >
        {pending ? "Applying…" : "Resolve conflict"}
      </button>
    </form>
  );
}
