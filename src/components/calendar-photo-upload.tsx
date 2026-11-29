"use client";

import { useState } from "react";
import {
  approveCalendarPhotoBatchAction,
  readCalendarPhotoAction,
} from "@/lib/actions";
import {
  MAX_IMAGE_BYTES,
  SUPPORTED_IMAGE_TYPES,
} from "@/lib/calendar-photo";

/**
 * Approving a batch reports what actually happened — entries whose day already
 * has a matching workout are skipped rather than duplicated, and the user
 * should see that rather than wonder where they went.
 */
export function CalendarPhotoApprove({
  batchId,
  count,
}: {
  batchId: number;
  count: number;
}) {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setResult(null);
    try {
      const outcome = await approveCalendarPhotoBatchAction(formData);
      const bits = [`${outcome.created} logged`];
      if (outcome.skippedExisting) {
        bits.push(`${outcome.skippedExisting} already in the logbook`);
      }
      if (outcome.failed) bits.push(`${outcome.failed} failed`);
      setResult(bits.join(" · "));
    } catch (e) {
      setResult(e instanceof Error ? e.message : "Could not log these entries");
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={onSubmit} className="flex items-center gap-3">
      <input type="hidden" name="batchId" value={batchId} />
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary btn-sm disabled:opacity-60"
      >
        {pending ? "Logging…" : `Log ${count} entr${count === 1 ? "y" : "ies"}`}
      </button>
      {result ? (
        <span className="text-xs text-[var(--muted)]">{result}</span>
      ) : null}
    </form>
  );
}

/**
 * The size and type checks here are a courtesy — the server re-checks both
 * before spending a vision call, since a client check is only a hint.
 */
export function CalendarPhotoUpload() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(formData: FormData) {
    const photo = formData.get("photo");
    if (photo instanceof File) {
      if (!SUPPORTED_IMAGE_TYPES.includes(photo.type as never)) {
        setError("Use a JPEG, PNG, GIF, or WebP photo.");
        return;
      }
      if (photo.size > MAX_IMAGE_BYTES) {
        setError(
          `That photo is ${(photo.size / 1024 / 1024).toFixed(1)}MB; the limit is ${
            MAX_IMAGE_BYTES / 1024 / 1024
          }MB.`,
        );
        return;
      }
    }

    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const result = await readCalendarPhotoAction(formData);
      setMessage(
        `Read ${result.entries} entr${result.entries === 1 ? "y" : "ies"}${
          result.skipped ? `, skipped ${result.skipped} square(s)` : ""
        }. Review them below.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read that photo");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      action={onSubmit}
      className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <label className="block text-sm">
        <span className="text-[var(--muted)]">Calendar photo</span>
        <input
          type="file"
          name="photo"
          required
          accept={SUPPORTED_IMAGE_TYPES.join(",")}
          className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-[var(--surface-hover)] file:px-3 file:py-1.5 file:text-sm file:text-[var(--foreground)]"
        />
      </label>
      <label className="block max-w-xs text-sm">
        <span className="text-[var(--muted)]">Month (optional)</span>
        <input
          name="month"
          placeholder="2026-07"
          pattern="\d{4}-\d{2}"
          className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
        />
        <span className="mt-1 block text-xs text-[var(--muted)]">
          Set this when the header is cut off or the year is not written on the
          calendar. It overrides whatever the photo appears to say.
        </span>
      </label>
      {message ? <p className="text-sm text-[var(--accent)]">{message}</p> : null}
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary disabled:opacity-60"
      >
        {pending ? "Reading the photo…" : "Read calendar"}
      </button>
    </form>
  );
}
