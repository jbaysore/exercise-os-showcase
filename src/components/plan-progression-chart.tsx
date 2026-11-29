"use client";

import { useState } from "react";
import {
  mileTicks,
  type ProgressionFlag,
  type ProgressionWeek,
} from "@/lib/plan-progression";

/*
 * Dark-surface categorical slots 1–3 (validated against #161616: CVD ΔE ≥ 9.4,
 * normal-vision ≥ 26.5, all ≥ 3:1). Text never wears these.
 */
const PLANNED = "#3987e5";
const ACTUAL = "#d95926";
const LONG = "#199e70";
const SURFACE = "var(--surface)";

const BAND = 56;
const BAR = 18;
const GAP = 2;
const HEIGHT = 220;
const TOP = 26;
const BOTTOM = 34;
const LEFT = 40;
const RIGHT = 12;

function fmt(miles: number | null) {
  if (miles == null) return "—";
  return Number.isInteger(miles) ? `${miles}` : miles.toFixed(1);
}

/** Column with a 4px rounded data end and a square baseline. */
function column(x: number, y: number, width: number, base: number) {
  const h = base - y;
  if (h <= 0) return "";
  const r = Math.min(4, h, width / 2);
  return [
    `M${x},${base}`,
    `V${y + r}`,
    `Q${x},${y} ${x + r},${y}`,
    `H${x + width - r}`,
    `Q${x + width},${y} ${x + width},${y + r}`,
    `V${base}`,
    "Z",
  ].join(" ");
}

export function PlanProgressionChart({
  weeks,
  flags,
}: {
  weeks: ProgressionWeek[];
  flags: ProgressionFlag[];
}) {
  const [hover, setHover] = useState<number | null>(null);
  const values = weeks.flatMap((w) => [w.plannedMiles, w.actualMiles, w.longRunMiles]);
  const max = Math.max(0, ...values.filter((v): v is number => v != null));
  if (max === 0) return null;
  const ticks = mileTicks(max);
  const top = ticks[ticks.length - 1];
  const width = LEFT + RIGHT + weeks.length * BAND;
  const base = HEIGHT - BOTTOM;
  const y = (miles: number) => base - ((base - TOP) * miles) / top;
  const flagged = new Set(flags.map((f) => f.weekStart));
  const hasActual = weeks.some((w) => w.actualMiles != null);
  const hovered = hover != null ? weeks[hover] : null;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="week-heading">Block progression</h2>
        <ul className="flex flex-wrap gap-4 text-xs text-[var(--muted)]">
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: PLANNED }} />
            Planned miles
          </li>
          {hasActual ? (
            <li className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ACTUAL }} />
              Run miles
            </li>
          ) : null}
          <li className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: LONG }} />
            Long run
          </li>
        </ul>
      </div>

      <div className="relative overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-2">
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          width={width}
          height={HEIGHT}
          role="img"
          aria-label="Planned and actual weekly miles with long-run distance, by week"
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} stroke="var(--border)" strokeWidth={1} />
              <text x={LEFT - 6} y={y(tick) + 3} textAnchor="end" fontSize={10} fill="var(--muted)">
                {tick}
              </text>
            </g>
          ))}
          {weeks.map((week, i) => {
            const x0 = LEFT + i * BAND;
            const prevPhase = i > 0 ? weeks[i - 1].phase : null;
            const showPhase = week.phase && week.phase !== prevPhase;
            const pair = BAR * 2 + GAP;
            const start = x0 + (BAND - pair) / 2;
            return (
              <g key={week.weekStart}>
                {hover === i ? (
                  <rect x={x0} y={TOP - 4} width={BAND} height={base - TOP + 4} fill="var(--surface-hover)" />
                ) : null}
                {showPhase ? (
                  <>
                    <line x1={x0} x2={x0} y1={8} y2={base} stroke="var(--border-strong)" strokeWidth={1} />
                    <text x={x0 + 4} y={16} fontSize={10} fill="var(--muted)">
                      {week.phase}
                    </text>
                  </>
                ) : null}
                {week.plannedMiles != null ? (
                  <path d={column(start, y(week.plannedMiles), BAR, base)} fill={PLANNED} />
                ) : null}
                {week.actualMiles != null ? (
                  <path d={column(start + BAR + GAP, y(week.actualMiles), BAR, base)} fill={ACTUAL} />
                ) : null}
                {week.longRunMiles != null ? (
                  <circle
                    cx={x0 + BAND / 2}
                    cy={y(week.longRunMiles)}
                    r={4.5}
                    fill={LONG}
                    stroke={SURFACE}
                    strokeWidth={2}
                  />
                ) : null}
                <text
                  x={x0 + BAND / 2}
                  y={base + 14}
                  textAnchor="middle"
                  fontSize={10}
                  fill={week.isCurrent ? "var(--foreground)" : "var(--muted)"}
                  fontWeight={week.isCurrent ? 600 : 400}
                >
                  {week.weekNumber ?? week.weekStart.slice(5)}
                  {flagged.has(week.weekStart) ? " ⚠" : ""}
                </text>
                {week.isAnchorWeek ? (
                  <text x={x0 + BAND / 2} y={base + 27} textAnchor="middle" fontSize={9} fill="var(--muted)">
                    end
                  </text>
                ) : null}
                <rect
                  x={x0}
                  y={0}
                  width={BAND}
                  height={HEIGHT}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`Week ${week.weekNumber ?? week.weekStart}: planned ${fmt(week.plannedMiles)} mi, run ${fmt(week.actualMiles)} mi, long run ${fmt(week.longRunMiles)} mi`}
                  onPointerEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                />
              </g>
            );
          })}
          <line x1={LEFT} x2={width - RIGHT} y1={base} y2={base} stroke="var(--border-strong)" strokeWidth={1} />
        </svg>
        {hovered && hover != null ? (
          <div
            className="pointer-events-none absolute top-2 rounded-md border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 text-xs shadow"
            style={{ left: Math.min(LEFT + hover * BAND + BAND + 8, width - 150) }}
          >
            <p className="text-[var(--muted)]">
              Week {hovered.weekNumber ?? "—"} · {hovered.weekStart}
              {hovered.phase ? ` · ${hovered.phase}` : ""}
            </p>
            {[
              ["Planned", hovered.plannedMiles, PLANNED],
              ...(hasActual ? [["Run", hovered.actualMiles, ACTUAL]] : []),
              ["Long run", hovered.longRunMiles, LONG],
            ].map(([name, value, color]) => (
              <p key={name as string} className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-3" style={{ background: color as string }} />
                <strong className="text-[var(--foreground)]">{fmt(value as number | null)} mi</strong>
                <span className="text-[var(--muted)]">{name as string}</span>
              </p>
            ))}
            {hovered.hardCount ? (
              <p className="text-[var(--muted)]">{hovered.hardCount} hard</p>
            ) : null}
          </div>
        ) : null}
      </div>

      {flags.length ? (
        <ul className="space-y-1 text-sm text-[var(--muted)]">
          {flags.map((flag) => (
            <li key={`${flag.weekStart}-${flag.kind}`}>⚠ {flag.text}</li>
          ))}
        </ul>
      ) : null}

      <details className="text-sm">
        <summary className="cursor-pointer text-action">Table</summary>
        <table className="mt-2 w-full text-left text-xs">
          <thead className="text-[var(--muted)]">
            <tr>
              <th className="py-1">Week</th>
              <th>Phase</th>
              <th>Planned mi</th>
              <th>Run mi</th>
              <th>Long run mi</th>
              <th>Hard</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.weekStart} className="border-t border-[var(--border)]">
                <td className="py-1">
                  {week.weekNumber ?? "—"} · {week.weekStart}
                </td>
                <td>{week.phase ?? "—"}</td>
                <td>{fmt(week.plannedMiles)}</td>
                <td>{fmt(week.actualMiles)}</td>
                <td>{fmt(week.longRunMiles)}</td>
                <td>{week.hardCount || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
