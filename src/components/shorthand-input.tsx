"use client";

import { useEffect, useRef, useState } from "react";
import { formatPrescriptionTargets } from "@/lib/prescription";
import { parseShorthandCell } from "@/lib/workout-shorthand";
import type { PaceZones } from "@/lib/pace-zones";

/**
 * A shorthand field with a live read-back of what it will create, so a typo
 * is visible before it becomes a session. Several sessions split by ";" (or
 * new lines when `multiline`).
 */
export function ShorthandInput({
  name,
  placeholder,
  fallbackType = "run",
  zones = null,
  multiline = false,
  required = false,
  autoFocus = false,
  className = "",
  label,
  defaultValue = "",
}: {
  name: string;
  placeholder?: string;
  fallbackType?: string;
  zones?: PaceZones | null;
  multiline?: boolean;
  required?: boolean;
  autoFocus?: boolean;
  className?: string;
  label?: string;
  defaultValue?: string;
}) {
  const [text, setText] = useState(defaultValue);
  // A form action resets its form after submit; clear the field with it.
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  useEffect(() => {
    const form = fieldRef.current?.form;
    if (!form) return;
    const onReset = () => setText(defaultValue);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);
  const sessions = parseShorthandCell(text, fallbackType);
  const inputClass =
    "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm";
  return (
    <label className={`block text-xs ${className}`}>
      {label ? <span className="text-[var(--muted)]">{label}</span> : null}
      {multiline ? (
        <textarea
          ref={fieldRef}
          name={name}
          rows={4}
          value={text}
          required={required}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          className={inputClass}
        />
      ) : (
        <input
          ref={fieldRef}
          name={name}
          value={text}
          required={required}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          className={inputClass}
        />
      )}
      {sessions.length ? (
        <ul className="mt-1 space-y-0.5">
          {sessions.map((s, i) => (
            <li
              key={i}
              className={s.parsed ? "text-[var(--muted)]" : "text-[var(--danger)]"}
            >
              {s.parsed
                ? `${s.title}${formatPrescriptionTargets(s.detail, zones) ? ` · ${formatPrescriptionTargets(s.detail, zones)}` : ""}`
                : `Not recognized — kept as text: ${s.source}`}
            </li>
          ))}
        </ul>
      ) : null}
    </label>
  );
}
