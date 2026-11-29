"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { proposeWeekReshuffleAction } from "@/lib/actions";

type SessionOption = {
  id: number;
  title: string;
  scheduledDate: string;
  activityType: string;
  goalName: string;
};

export function WeekReshuffleForm({
  today,
  sessions,
}: {
  today: string;
  sessions: SessionOption[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sessions.length === 0) return null;

  async function onSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    try {
      await proposeWeekReshuffleAction(formData);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to propose reshuffle");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      action={onSubmit}
      className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
    >
      <p className="text-sm text-[var(--muted)]">
        Check sessions that should land on <strong>{today}</strong>. Accepting
        the proposal moves those onto today and redistributes the rest of this
        week’s unlogged sessions.
      </p>
      <ul className="space-y-2">
        {sessions.map((s) => (
          <li key={s.id}>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="sessionId"
                value={s.id}
                className="mt-1"
              />
              <span>
                <span className="font-medium">{s.title}</span>
                <span className="text-[var(--muted)]">
                  {" "}
                  · {s.scheduledDate} · {s.goalName} · {s.activityType}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <input type="hidden" name="anchorDate" value={today} />
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary btn-sm"
      >
        {pending ? "Proposing…" : "Propose week reshuffle"}
      </button>
    </form>
  );
}
