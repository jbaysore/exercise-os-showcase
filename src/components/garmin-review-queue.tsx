"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  dismissGarminActivityReviewAction,
  resolveGarminActivityReviewAction,
} from "@/lib/actions";

const WORKOUT_TYPES = [
  { value: "run", label: "Run" },
  { value: "cycle", label: "Cycle" },
  { value: "walk", label: "Walk" },
  { value: "swim", label: "Swim" },
  { value: "strength", label: "Strength" },
  { value: "calisthenics", label: "Calisthenics" },
  { value: "mobility", label: "Mobility" },
  { value: "other", label: "Other / sport" },
] as const;

export type GarminReviewItem = {
  id: number;
  name: string | null;
  activityType: string | null;
  startedAt: string | null;
  reviewReason: string | null;
  suggestedWorkoutType: string;
  rawDate: string | null;
};

export function GarminReviewQueue({ items }: { items: GarminReviewItem[] }) {
  if (items.length === 0) {
    return (
      <p className="text-sm text-[var(--muted)]">
        Nothing waiting for review.
      </p>
    );
  }

  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <GarminReviewCard key={item.id} item={item} />
      ))}
    </ul>
  );
}

function GarminReviewCard({ item }: { item: GarminReviewItem }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (done) return null;

  function resolve(formData: FormData) {
    setError(null);
    startTransition(async () => {
      try {
        await resolveGarminActivityReviewAction(formData);
        setDone(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Resolve failed");
      }
    });
  }

  function dismiss(formData: FormData) {
    setError(null);
    startTransition(async () => {
      try {
        await dismissGarminActivityReviewAction(formData);
        setDone(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Dismiss failed");
      }
    });
  }

  const reasonLabel =
    item.reviewReason === "bad_date"
      ? "Unparseable date"
      : item.reviewReason === "unknown_type"
        ? "Missing activity type"
        : "Unrecognized Garmin type";

  return (
    <li className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium text-sm">
            {item.name || item.activityType || `Activity #${item.id}`}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Garmin type: {item.activityType || "—"} · {reasonLabel}
            {item.startedAt ? ` · ${item.startedAt}` : null}
            {!item.startedAt && item.rawDate ? ` · raw date “${item.rawDate}”` : null}
          </p>
          <p className="mt-1 text-xs">
            <Link
              href={`/workouts/garmin/${item.id}`}
              className="text-[var(--accent)]"
            >
              View all CSV fields
            </Link>
          </p>
        </div>
      </div>

      <form action={resolve} className="mt-4 space-y-3">
        <input type="hidden" name="id" value={item.id} />
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-[var(--muted)]">
            Exercise OS workout type
            <select
              name="workoutType"
              defaultValue={item.suggestedWorkoutType}
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)]"
            >
              {WORKOUT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-[var(--muted)]">
            Start date/time
            <input
              name="startedAt"
              defaultValue={item.startedAt ?? ""}
              placeholder="YYYY-MM-DDTHH:MM:SS"
              className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-sm text-[var(--foreground)]"
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <input
            type="checkbox"
            name="rememberMapping"
            value="1"
            defaultChecked={Boolean(item.activityType)}
            className="rounded border-[var(--border)]"
          />
          Remember this Garmin type for future imports
        </label>
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={pending}
            className="btn btn-primary disabled:opacity-60"
          >
            {pending ? "Saving…" : "Accept as workout"}
          </button>
          <button
            type="submit"
            formAction={dismiss}
            disabled={pending}
            className="rounded-md border border-[var(--border)] px-4 py-2 text-sm disabled:opacity-60"
          >
            Dismiss
          </button>
        </div>
      </form>
    </li>
  );
}
