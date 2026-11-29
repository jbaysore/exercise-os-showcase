"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  commitNlDraftAction,
  createNlDraftAction,
  discardNlDraftAction,
} from "@/lib/actions";

export function EnglishDraftCreator() {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const result = await createNlDraftAction(formData);
      setMessage(`Draft #${result.id} created — review below.`);
      (document.getElementById("nl-form") as HTMLFormElement | null)?.reset();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form id="nl-form" action={onSubmit} className="space-y-4">
      <label className="block text-sm">
        <span className="text-[var(--muted)]">What did you do?</span>
        <textarea
          name="text"
          required
          rows={6}
          className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
          placeholder="2026-07-01 ran an easy 6 miles in 52 min at the river path with Alex. Stretched after."
        />
      </label>
      {message ? <p className="text-sm text-[var(--accent)]">{message}</p> : null}
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary disabled:opacity-60"
      >
        {pending ? "Parsing…" : "Create draft for review"}
      </button>
    </form>
  );
}

export function EnglishDraftReview({
  draft,
}: {
  draft: {
    id: number;
    sourceText: string;
    proposedType: string;
    proposedJson: string;
    parserNotes: string | null;
  };
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [json, setJson] = useState(draft.proposedJson);

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium">
          Draft #{draft.id} · {draft.proposedType}
        </h3>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted)]">
        {draft.sourceText}
      </p>
      {draft.parserNotes ? (
        <p className="mt-2 text-xs text-amber-300/90">{draft.parserNotes}</p>
      ) : null}
      <label className="mt-4 block text-sm">
        <span className="text-[var(--muted)]">
          Proposed structure (edit before commit)
        </span>
        <textarea
          value={json}
          onChange={(e) => setJson(e.target.value)}
          rows={12}
          className="mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs"
        />
      </label>
      {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
      <div className="mt-4 flex gap-3">
        <form
          action={async (fd) => {
            setError(null);
            fd.set("id", String(draft.id));
            fd.set("proposedJson", json);
            try {
              await commitNlDraftAction(fd);
              router.refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Commit failed");
            }
          }}
        >
          <button
            type="submit"
            className="btn btn-primary"
          >
            Commit to log
          </button>
        </form>
        <form
          action={async (fd) => {
            fd.set("id", String(draft.id));
            await discardNlDraftAction(fd);
            router.refresh();
          }}
        >
          <button type="submit" className="btn btn-ghost btn-sm">
            Discard
          </button>
        </form>
      </div>
    </div>
  );
}
