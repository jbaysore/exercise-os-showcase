"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  acceptProposalAction,
  rejectProposalAction,
  updateProposalPayloadAction,
} from "@/lib/actions";

type ProposalPayload = {
  sessions?: Array<{
    scheduledDate?: string;
    title?: string;
    activityType?: string;
    detail?: string;
  }>;
  moves?: Array<{ fromDate?: string; toDate?: string; title?: string }>;
  reorder?: { fromDate?: string; toDate?: string };
};

function prettyPrint(payloadJson: string) {
  try {
    return JSON.stringify(JSON.parse(payloadJson), null, 2);
  } catch {
    return payloadJson;
  }
}

/**
 * A pending coach proposal card supporting continuous co-create: you can
 * edit the underlying sessions/moves JSON before accepting, reject outright,
 * or accept as-is. Nothing is written to your calendar until Accept.
 */
export function ProposalCard({
  proposal,
}: {
  proposal: {
    id: number;
    kind: string;
    title: string;
    summary: string;
    payloadJson: string;
  };
}) {
  const router = useRouter();
  const [json, setJson] = useState(() => prettyPrint(proposal.payloadJson));
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"save" | "accept" | "reject" | null>(null);

  let payload: ProposalPayload = {};
  try {
    payload = JSON.parse(json) as ProposalPayload;
  } catch {
    // Editor keeps the raw (possibly invalid) text; preview below just skips.
  }

  const preview: string[] = [];
  if (payload.sessions?.length) {
    for (const s of payload.sessions) {
      preview.push(
        `${s.scheduledDate ?? "?"}: ${s.title ?? "session"} (${s.activityType ?? "other"})`,
      );
    }
  } else if (payload.moves?.length) {
    for (const m of payload.moves) {
      preview.push(`${m.title ?? "session"}: ${m.fromDate ?? "?"} → ${m.toDate ?? "?"}`);
    }
  } else if (payload.reorder) {
    preview.push(`${payload.reorder.fromDate ?? "?"} → ${payload.reorder.toDate ?? "?"}`);
  }

  async function handleSave() {
    setPending("save");
    setError(null);
    try {
      const fd = new FormData();
      fd.set("id", String(proposal.id));
      fd.set("payloadJson", json);
      await updateProposalPayloadAction(fd);
      setEditing(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setPending(null);
    }
  }

  async function handleAccept() {
    setPending("accept");
    setError(null);
    try {
      const fd = new FormData();
      fd.set("id", String(proposal.id));
      await acceptProposalAction(fd);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Accept failed");
      setPending(null);
    }
  }

  async function handleReject() {
    setPending("reject");
    setError(null);
    try {
      const fd = new FormData();
      fd.set("id", String(proposal.id));
      await rejectProposalAction(fd);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reject failed");
      setPending(null);
    }
  }

  return (
    <li className="panel p-4">
      <p className="text-sm font-medium">{proposal.title}</p>
      <p className="mt-1 text-sm text-[var(--muted)]">{proposal.summary}</p>
      {preview.length > 0 ? (
        <pre className="mt-3 whitespace-pre-wrap font-mono text-xs text-[var(--muted)]">
          {preview.join("\n")}
        </pre>
      ) : null}
      {editing ? (
        <div className="mt-3 space-y-2">
          <label className="block text-xs text-[var(--muted)]">
            Edit sessions/moves JSON — co-create before you decide
          </label>
          <textarea
            value={json}
            onChange={(e) => setJson(e.target.value)}
            rows={12}
            className="w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-mono text-xs"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={pending !== null}
              className="btn btn-primary btn-sm"
            >
              {pending === "save" ? "Saving…" : "Save changes"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setJson(prettyPrint(proposal.payloadJson));
                setError(null);
              }}
              className="btn btn-ghost btn-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-sm text-red-400">{error}</p> : null}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!editing ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="btn btn-ghost btn-sm"
          >
            Edit before accepting
          </button>
        ) : null}
        <button
          type="button"
          onClick={handleAccept}
          disabled={pending !== null}
          className="btn btn-primary btn-sm"
        >
          {pending === "accept" ? "Accepting…" : "Accept"}
        </button>
        <button
          type="button"
          onClick={handleReject}
          disabled={pending !== null}
          className="btn btn-danger btn-sm"
        >
          {pending === "reject" ? "Rejecting…" : "Reject"}
        </button>
      </div>
    </li>
  );
}
