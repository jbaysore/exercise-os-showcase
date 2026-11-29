import { isDemoMode } from "@/lib/demo";

/**
 * Persistent sandbox marker. Sticky rather than fixed so it also reads
 * correctly when the demo is opened directly instead of inside Hub's iframe —
 * this data is fabricated and must never be mistaken for a real training log.
 */
export function DemoBanner() {
  if (!isDemoMode()) return null;

  return (
    <div
      className="sticky top-0 z-50 flex h-[var(--shell-top)] items-center justify-center gap-2 border-b border-amber-400/40 bg-amber-500/15 px-3 text-[0.6875rem] font-medium text-amber-200 backdrop-blur"
      role="note"
    >
      <span className="rounded-sm bg-amber-400/25 px-1.5 py-0.5 font-semibold uppercase tracking-[0.14em] text-amber-100">
        Demo
      </span>
      <span className="truncate">
        Sandbox copy of Exercise OS — every figure below is fabricated. Changes
        you make are wiped when the sandbox resets.
      </span>
    </div>
  );
}
