"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { withBasePath } from "@/lib/base-path";

export function RestoreBackupForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOk(false);

    const form = e.currentTarget;
    const fileInput = form.elements.namedItem("file") as HTMLInputElement;
    const file = fileInput.files?.[0];
    if (!file) {
      setError("Choose a .sqlite backup file first.");
      return;
    }

    const confirmed = window.confirm(
      "Replace the current Exercise OS database with this backup?\n\nThis cannot be undone from the UI. Download a backup first if you are unsure.",
    );
    if (!confirmed) return;

    setPending(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch(withBasePath("/api/backup/restore"), {
        method: "POST",
        body,
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Restore failed");
      }
      setOk(true);
      fileInput.value = "";
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label className="block text-sm">
        <span className="text-[var(--muted)]">SQLite backup file</span>
        <input
          name="file"
          type="file"
          accept=".sqlite,.db,application/octet-stream"
          className="mt-1 block w-full text-sm text-[var(--muted)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--border)] file:px-3 file:py-1.5 file:text-[var(--foreground)]"
        />
      </label>
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      {ok ? (
        <p className="text-sm text-[var(--accent)]">
          Database restored. Refresh other open tabs if needed.
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-red-400/40 px-4 py-2 text-sm text-red-300 disabled:opacity-60"
      >
        {pending ? "Restoring…" : "Restore from backup"}
      </button>
    </form>
  );
}
