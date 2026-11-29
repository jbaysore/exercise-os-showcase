"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GARMIN_DIRECT_FILE_MAX_BYTES,
  GARMIN_ZIP_UPLOAD_MAX_BYTES,
  formatImportBytes,
  preflightGarminUpload,
} from "@/lib/import-upload-guardrails";

type StageResult = {
  staged: number;
  duplicates: number;
  failed: number;
  ignored: number;
  errors: string[];
};

export function GarminJsonInboxUpload({
  action,
}: {
  action: (formData: FormData) => Promise<StageResult>;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const files = [...(inputRef.current?.files ?? [])];
    if (!files.length) {
      setErrors(["Choose one or more Garmin JSON, FIT, or ZIP files."]);
      return;
    }

    setPending(true);
    setMessage(null);
    setErrors([]);
    let staged = 0;
    let duplicates = 0;
    let failed = 0;
    let ignored = 0;
    const nextErrors: string[] = [];

    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const preflight = preflightGarminUpload({
        name: file.name,
        size: file.size,
      });
      if (!preflight.ok) {
        const rejectionMetadata = new FormData();
        rejectionMetadata.set("rejectedFileName", file.name);
        rejectionMetadata.set("rejectedFileSize", String(file.size));
        rejectionMetadata.set("rejectedFileType", file.type);
        try {
          const result = await action(rejectionMetadata);
          failed += result.failed || 1;
          nextErrors.push(
            `${file.name}: ${result.errors[0] ?? preflight.reason}`,
          );
        } catch {
          failed += 1;
          nextErrors.push(`${file.name}: ${preflight.reason}`);
        }
        continue;
      }
      setProgress(`Inspecting ${index + 1} of ${files.length}: ${file.name}`);
      const formData = new FormData();
      formData.set("file", file);
      try {
        const result = await action(formData);
        staged += result.staged;
        duplicates += result.duplicates;
        failed += result.failed;
        ignored += result.ignored;
        nextErrors.push(
          ...result.errors.map((error) => `${file.name}: ${error}`),
        );
      } catch {
        failed += 1;
        nextErrors.push(
          `${file.name}: The upload could not reach the local importer. No data was staged; you can try again safely.`,
        );
      }
    }

    setProgress("");
    setPending(false);
    setMessage(
      [
        `${staged.toLocaleString()} staged for review`,
        duplicates
          ? `${duplicates.toLocaleString()} duplicate${duplicates === 1 ? "" : "s"} skipped`
          : "",
        ignored
          ? `${ignored.toLocaleString()} unsupported file${ignored === 1 ? "" : "s"} ignored`
          : "",
        failed
          ? `${failed.toLocaleString()} file${failed === 1 ? "" : "s"} safely rejected`
          : "",
      ]
        .filter(Boolean)
        .join(", ") + ".",
    );
    setErrors(nextErrors);
    if (inputRef.current) inputRef.current.value = "";
    router.refresh();
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] p-5"
    >
      <label className="block text-sm">
        <span className="font-medium">
          Garmin JSON, FIT, or ZIP files
        </span>
        <input
          ref={inputRef}
          type="file"
          accept=".json,.fit,.zip"
          multiple
          required
          disabled={pending}
          className="mt-3 block w-full text-sm text-[var(--foreground)] file:mr-3 file:rounded-md file:border-0 file:bg-[var(--accent)] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[#0b1220] disabled:opacity-60"
        />
      </label>
      <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
        Select many files or upload a ZIP containing a large batch. Exercise OS
        stages each JSON or FIT file separately, ignores other archive
        contents, and does not import any fitness records until you approve a
        recommendation. FIT decoding happens locally. Direct JSON/FIT files
        are limited to {formatImportBytes(GARMIN_DIRECT_FILE_MAX_BYTES)}; ZIP
        uploads are limited to {formatImportBytes(GARMIN_ZIP_UPLOAD_MAX_BYTES)}
        and 250 MB expanded.
      </p>
      {progress ? (
        <p className="mt-3 truncate text-xs text-[var(--muted)]">{progress}</p>
      ) : null}
      {message ? (
        <p className="mt-3 text-sm text-[var(--accent)]">{message}</p>
      ) : null}
      {errors.length ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-red-400">
          {errors.map((error, index) => (
            <li key={`${index}-${error}`}>{error}</li>
          ))}
        </ul>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary mt-4 disabled:opacity-60"
      >
        {pending ? "Inspecting locally…" : "Stage and inspect files"}
      </button>
    </form>
  );
}
