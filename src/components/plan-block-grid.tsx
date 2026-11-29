"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { saveBlockGridAction } from "@/lib/actions";
import {
  ANYTIME_COLUMN,
  GRID_DAY_LABELS,
  columnDate,
  gridRowTotals,
  parsePastedGrid,
} from "@/lib/plan-block-grid";
import { formatPrescriptionTargets } from "@/lib/prescription";
import { formatWeekVolume } from "@/lib/plan-weeks";
import { parseShorthandCell } from "@/lib/workout-shorthand";
import type { PaceZones } from "@/lib/pace-zones";

export type BlockGridRow = {
  weekNumber: number | null;
  /** Week the editor opens for this row. Null when it sits outside the outline. */
  editWeek: number | null;
  weekStart: string;
  isAnchorWeek: boolean;
  isCurrent: boolean;
  phase: string | null;
  /** Eight cells: Mon … Sun, then anytime-this-week. */
  cells: string[];
  /** Sessions in each cell that already have a logged workout. */
  linked: number[];
};

const COLUMNS = [...GRID_DAY_LABELS, "Anytime"];
const PHASE_SUGGESTIONS = ["Base", "Build", "Peak", "Cutback", "Taper", "Race"];

function cellPreview(text: string, fallbackType: string, zones: PaceZones) {
  const sessions = parseShorthandCell(text, fallbackType);
  return {
    unparsed: sessions.filter((s) => !s.parsed).length,
    summary: sessions
      .map((s) =>
        s.parsed
          ? formatPrescriptionTargets(s.detail, zones) ?? s.title
          : `kept as text: ${s.source}`,
      )
      .join(" | "),
  };
}

/**
 * The whole block as a spreadsheet of shorthand cells. Type "10 w/ 6 @ MP",
 * paste a table copied from a plan, move with arrows/Enter, Save once.
 */
export function PlanBlockGrid({
  planId,
  rows,
  zones,
  fallbackType,
}: {
  planId: number;
  rows: BlockGridRow[];
  zones: PaceZones;
  fallbackType: string;
}) {
  const router = useRouter();
  const initial = useMemo(
    () => rows.map((row) => ({ cells: [...row.cells], phase: row.phase ?? "" })),
    [rows],
  );
  const [grid, setGrid] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const tableRef = useRef<HTMLTableElement>(null);

  const dirtyCells: Array<{ r: number; c: number }> = [];
  const dirtyPhases: number[] = [];
  grid.forEach((row, r) => {
    row.cells.forEach((text, c) => {
      if (text.trim() !== initial[r].cells[c].trim()) dirtyCells.push({ r, c });
    });
    if (row.phase.trim() !== initial[r].phase.trim()) dirtyPhases.push(r);
  });
  const dirtyCount = dirtyCells.length + dirtyPhases.length;

  function setCell(r: number, c: number, text: string) {
    setGrid((current) =>
      current.map((row, i) =>
        i === r
          ? { ...row, cells: row.cells.map((cell, j) => (j === c ? text : cell)) }
          : row,
      ),
    );
  }

  function focusCell(r: number, c: number) {
    const el = tableRef.current?.querySelector<HTMLInputElement>(
      `input[data-r="${r}"][data-c="${c}"]`,
    );
    if (el) {
      el.focus();
      el.select();
    }
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) {
    const el = event.currentTarget;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd = el.selectionStart === el.value.length;
    if (event.key === "ArrowDown" || (event.key === "Enter" && !event.shiftKey)) {
      event.preventDefault();
      focusCell(Math.min(rows.length - 1, r + 1), c);
    } else if (event.key === "ArrowUp" || (event.key === "Enter" && event.shiftKey)) {
      event.preventDefault();
      focusCell(Math.max(0, r - 1), c);
    } else if (event.key === "ArrowLeft" && atStart && c > 0) {
      event.preventDefault();
      focusCell(r, c - 1);
    } else if (event.key === "ArrowRight" && atEnd && c < ANYTIME_COLUMN) {
      event.preventDefault();
      focusCell(r, c + 1);
    }
  }

  function onPaste(event: React.ClipboardEvent<HTMLInputElement>, r: number, c: number) {
    const text = event.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.trim().includes("\n")) return;
    event.preventDefault();
    const pasted = parsePastedGrid(text);
    setGrid((current) =>
      current.map((row, i) => {
        const source = pasted[i - r];
        if (i < r || !source) return row;
        const cells = [...row.cells];
        source.forEach((value, k) => {
          const col = c + k;
          if (col >= 0 && col <= ANYTIME_COLUMN) {
            cells[col] = value;
          }
        });
        return { ...row, cells };
      }),
    );
    setMessage(
      `Pasted ${pasted.length} row${pasted.length === 1 ? "" : "s"} — check the previews, then Save.`,
    );
  }

  function save(allowLinkedRemovals = false) {
    setError(null);
    setMessage(null);
    const cells = dirtyCells.map(({ r, c }) => ({
      weekStart: rows[r].weekStart,
      date: columnDate(rows[r].weekStart, c),
      text: grid[r].cells[c],
    }));
    const phases = dirtyPhases.map((r) => ({
      weekStart: rows[r].weekStart,
      phase: grid[r].phase.trim() || null,
    }));
    startTransition(async () => {
      try {
        const result = await saveBlockGridAction({
          planId,
          cells,
          phases,
          allowLinkedRemovals,
        });
        if (!result.ok) {
          const list = result.linkedRemovals
            .map((row) => `• ${row.title} (week of ${row.weekStart})`)
            .join("\n");
          if (
            window.confirm(
              `These sessions already have a logged workout and would be removed:\n${list}\n\nThe workouts stay in your logbook, unlinked. Remove them?`,
            )
          ) {
            save(true);
          }
          return;
        }
        setMessage(
          `Saved · ${result.created} added, ${result.updated} changed, ${result.removed} removed`,
        );
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save the grid");
      }
    });
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-3xl text-sm text-[var(--muted)]">
          One session per cell, or several split by <code>;</code>. Shorthand like{" "}
          <code>8 easy</code>, <code>45 min easy</code>, <code>10 w/ 6 @ MP</code>,{" "}
          <code>WU 2, 6x800 @ 5K w/ 400 jog, CD 2</code>, <code>XT 40</code>,{" "}
          <code>Rest</code>. Paste a table copied from a spreadsheet or plan page into
          any cell to fill from there. Enter / arrows move. Click a week to edit it
          on its own.
        </p>
        <div className="toolbar">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!dirtyCount || pending}
            onClick={() => {
              setGrid(initial);
              setMessage(null);
            }}
          >
            Discard
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!dirtyCount || pending}
            onClick={() => save()}
          >
            {pending ? "Saving…" : dirtyCount ? `Save ${dirtyCount} change${dirtyCount === 1 ? "" : "s"}` : "Saved"}
          </button>
        </div>
      </div>
      {message ? <p className="text-sm text-[var(--accent)]">{message}</p> : null}
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)]">
        <table ref={tableRef} className="block-grid w-full min-w-[92rem] table-fixed border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-[0.1em] text-[var(--muted)]">
              <th className="w-[4.5rem] px-2 py-2">Week</th>
              <th className="w-[6rem] px-2 py-2">Phase</th>
              {COLUMNS.map((label) => (
                <th key={label} className={`px-2 py-2 ${label === "Anytime" ? "w-[12rem]" : ""}`}>
                  {label}
                </th>
              ))}
              <th className="w-[9rem] px-2 py-2">Totals</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => {
              const totals = gridRowTotals(grid[r].cells, zones, fallbackType);
              const volume = formatWeekVolume(totals);
              return (
                <tr
                  key={row.weekStart}
                  className={`border-t border-[var(--border)] align-top ${row.isCurrent ? "bg-[var(--accent-muted)]" : ""}`}
                >
                  <td className="whitespace-nowrap px-2 py-2">
                    {row.editWeek != null ? (
                      <Link
                        href={`/plans/${planId}/build?week=${row.editWeek}`}
                        className="group block rounded-sm"
                        title={`Edit week ${row.editWeek}`}
                        onClick={(event) => {
                          if (!dirtyCount) return;
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey ||
                            event.button !== 0
                          ) {
                            return;
                          }
                          const leave = window.confirm(
                            "This block has unsaved changes. Leave without saving?",
                          );
                          if (!leave) event.preventDefault();
                        }}
                      >
                        <span className="block font-medium group-hover:text-[var(--accent)] group-hover:underline">
                          {row.weekNumber != null ? `Wk ${row.weekNumber}` : `Wk ${row.editWeek}`}
                          {row.isAnchorWeek ? " · end" : ""}
                        </span>
                        <span className="text-xs text-[var(--muted)]">
                          {row.weekStart.slice(5)}
                        </span>
                      </Link>
                    ) : (
                      <>
                        <span className="block font-medium">—</span>
                        <span className="text-xs text-[var(--muted)]">
                          {row.weekStart.slice(5)}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="px-1 py-1">
                    <input
                      list="block-grid-phases"
                      value={grid[r].phase}
                      onChange={(e) =>
                        setGrid((current) =>
                          current.map((item, i) => (i === r ? { ...item, phase: e.target.value } : item)),
                        )
                      }
                      className={`w-20 rounded border bg-[var(--background)] px-1.5 py-1 text-xs ${dirtyPhases.includes(r) ? "border-[var(--accent)]" : "border-[var(--border)]"}`}
                      placeholder="Phase"
                    />
                  </td>
                  {COLUMNS.map((label, c) => {
                    const text = grid[r].cells[c];
                    const preview = text.trim() ? cellPreview(text, fallbackType, zones) : null;
                    const dirty = text.trim() !== initial[r].cells[c].trim();
                    const border = preview?.unparsed
                      ? "border-[var(--danger)]"
                      : dirty
                        ? "border-[var(--accent)]"
                        : "border-[var(--border)]";
                    return (
                      <td key={label} className="px-1 py-1">
                        <input
                          data-r={r}
                          data-c={c}
                          value={text}
                          onChange={(e) => setCell(r, c, e.target.value)}
                          onKeyDown={(e) => onKeyDown(e, r, c)}
                          onPaste={(e) => onPaste(e, r, c)}
                          title={preview?.summary}
                          aria-label={`Week ${row.weekNumber ?? row.weekStart} ${label}`}
                          className={`w-full rounded border bg-[var(--background)] px-1.5 py-1 ${border}`}
                        />
                        {preview ? (
                          <span
                            className={`mt-0.5 block truncate text-[11px] ${preview.unparsed ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}
                            title={preview.summary}
                          >
                            {preview.unparsed ? "Not recognized — kept as text" : preview.summary}
                          </span>
                        ) : null}
                        {row.linked[c] ? (
                          <span className="block text-[11px] text-[var(--accent)]">
                            ✓ {row.linked[c]} logged
                          </span>
                        ) : null}
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 text-xs text-[var(--muted)]">
                    {volume ?? "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <datalist id="block-grid-phases">
        {PHASE_SUGGESTIONS.map((phase) => (
          <option key={phase} value={phase} />
        ))}
      </datalist>
    </section>
  );
}
