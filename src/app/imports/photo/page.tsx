import Link from "next/link";
import {
  discardCalendarPhotoBatchAction,
  rejectCalendarPhotoEntryAction,
  updateCalendarPhotoEntryAction,
} from "@/lib/actions";
import {
  listCalendarPhotoBatches,
  listCalendarPhotoEntries,
} from "@/lib/calendar-photo-import";
import { visionConfigured } from "@/lib/calendar-vision";
import { workoutTypes } from "@/lib/db/schema";
import { workoutTypeLabel } from "@/lib/workouts";
import {
  CalendarPhotoApprove,
  CalendarPhotoUpload,
} from "@/components/calendar-photo-upload";

export const dynamic = "force-dynamic";

function confidenceLabel(confidence: number) {
  if (confidence >= 0.8) return "clear";
  if (confidence >= 0.6) return "readable";
  return "unsure";
}

export default function CalendarPhotoImportPage() {
  const configured = visionConfigured();
  const batches = listCalendarPhotoBatches("pending");

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          Calendar photo
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          Photograph the wall calendar you write workouts on. Exercise OS reads the
          grid, turns each day square into a proposed entry, and waits for you
          to approve them. Nothing reaches your logbook until you do.
        </p>
        <p className="mt-2 max-w-2xl text-xs text-[var(--muted)]">
          The photo is sent to Anthropic for transcription — the same provider
          already used by{" "}
          <Link href="/imports/english" className="text-[var(--accent)]">
            English → structured
          </Link>{" "}
          and the coach. The image is not stored: only the text read out of it
          is saved, and only until you approve or discard the batch.
        </p>
      </header>

      {configured ? (
        <CalendarPhotoUpload />
      ) : (
        <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-sm text-[var(--muted)]">
          Reading photos needs a vision model. Set{" "}
          <code className="text-[var(--accent)]">ANTHROPIC_API_KEY</code> in{" "}
          <code className="text-[var(--accent)]">.env</code> and restart Exercise OS.
        </div>
      )}

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Pending review</h2>
        {batches.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No calendar photos waiting for review.
          </p>
        ) : (
          batches.map((batch) => {
            const entries = listCalendarPhotoEntries(batch.id).filter(
              (entry) => entry.status === "pending",
            );
            const flagged = entries.filter((entry) => entry.needsReview).length;
            return (
              <article
                key={batch.id}
                className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{batch.filename}</p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {batch.month ?? "month unknown"}
                      {batch.monthSource === "user" ? " (you set this)" : ""} ·{" "}
                      {entries.length} entr{entries.length === 1 ? "y" : "ies"}
                      {flagged ? ` · ${flagged} need a look` : ""}
                    </p>
                    {batch.readNotes ? (
                      <p className="mt-2 max-w-2xl text-xs text-[var(--muted)]">
                        Photo notes: {batch.readNotes}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex gap-3 text-xs">
                    <CalendarPhotoApprove
                      batchId={batch.id}
                      count={entries.length}
                    />
                    <form action={discardCalendarPhotoBatchAction}>
                      <input type="hidden" name="batchId" value={batch.id} />
                      <button type="submit" className="btn btn-ghost btn-sm">
                        Discard
                      </button>
                    </form>
                  </div>
                </div>

                <ul className="space-y-2">
                  {entries.map((entry) => (
                    <li
                      key={entry.id}
                      className={`rounded-lg border p-3 ${
                        entry.needsReview
                          ? "border-[var(--accent)]/40 bg-[var(--accent-muted)]"
                          : "border-[var(--border)] bg-[var(--background)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-[var(--muted)]">
                          Square read as “{entry.rawText}” ·{" "}
                          {confidenceLabel(entry.confidence)}
                          {entry.note ? ` · ${entry.note}` : ""}
                        </p>
                        <form action={rejectCalendarPhotoEntryAction}>
                          <input type="hidden" name="id" value={entry.id} />
                          <button
                            type="submit"
                            className="btn btn-danger btn-sm"
                          >
                            Drop
                          </button>
                        </form>
                      </div>
                      <form
                        action={updateCalendarPhotoEntryAction}
                        className="field-grid mt-2 gap-2"
                      >
                        <input type="hidden" name="id" value={entry.id} />
                        <label className="text-xs text-[var(--muted)]">
                          Date
                          <input
                            type="date"
                            name="entryDate"
                            defaultValue={entry.entryDate}
                            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--foreground)]"
                          />
                        </label>
                        <label className="text-xs text-[var(--muted)]">
                          Title
                          <input
                            name="title"
                            defaultValue={entry.title}
                            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--foreground)]"
                          />
                        </label>
                        <label className="text-xs text-[var(--muted)]">
                          Type
                          <select
                            name="workoutType"
                            defaultValue={entry.workoutType}
                            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--foreground)]"
                          >
                            {workoutTypes.map((type) => (
                              <option key={type} value={type}>
                                {workoutTypeLabel(type)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="flex items-end">
                          <button
                            type="submit"
                            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-xs"
                          >
                            Save edit
                          </button>
                        </div>
                      </form>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
