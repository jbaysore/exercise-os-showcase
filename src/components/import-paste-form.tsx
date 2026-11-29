"use client";

import { useState } from "react";

export function ImportPasteForm({
  name,
  label,
  placeholder,
  action,
  rows = 14,
  mono = true,
}: {
  name: string;
  label: string;
  placeholder: string;
  action: (formData: FormData) => Promise<unknown>;
  rows?: number;
  mono?: boolean;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(formData: FormData) {
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const result = await action(formData);
      setMessage(
        typeof result === "object" && result
          ? JSON.stringify(result)
          : "Import complete.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={onSubmit} className="space-y-4">
      <label className="block text-sm">
        <span className="text-[var(--muted)]">{label}</span>
        <textarea
          name={name}
          required
          rows={rows}
          placeholder={placeholder}
          className={[
            "mt-2 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm",
            mono ? "font-mono text-xs" : "",
          ].join(" ")}
        />
      </label>
      {message ? (
        <p className="break-all text-sm text-[var(--accent)]">{message}</p>
      ) : null}
      {error ? <p className="text-sm text-red-400">{error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary disabled:opacity-60"
      >
        {pending ? "Working…" : "Import"}
      </button>
    </form>
  );
}
