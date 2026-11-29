import Link from "next/link";
import {
  CircuitWorkoutForm,
  type CircuitFormInitial,
} from "@/components/circuit-workout-form";
import {
  circuitDraftFromBlock,
  emptyCircuitDraft,
} from "@/components/circuit-block-editor";
import { listEquipment } from "@/lib/equipment";
import { getCircuitBlock, listRecentCircuits } from "@/lib/workouts";

export const dynamic = "force-dynamic";

function defaultStartedAt() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
}

function shortDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value.slice(0, 10)
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default async function NewCircuitWorkoutPage({
  searchParams,
}: {
  searchParams: Promise<{ planSessionId?: string; block?: string }>;
}) {
  const sp = await searchParams;
  const planSessionId = sp.planSessionId ? Number(sp.planSessionId) : undefined;
  const blockId = sp.block ? Number(sp.block) : null;
  const source = blockId != null && Number.isFinite(blockId) ? getCircuitBlock(blockId) : null;
  const recent = listRecentCircuits();
  const equipment = listEquipment(false);

  // Repeating a past circuit copies its stations and clock, never its results.
  const initial: CircuitFormInitial = {
    startedAt: defaultStartedAt(),
    circuit: source ? { ...circuitDraftFromBlock(source, false), section: "main" } : emptyCircuitDraft(),
  };
  const linkQuery =
    planSessionId != null && Number.isFinite(planSessionId) ? `&planSessionId=${planSessionId}` : "";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            Log activity
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Circuit</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
            Pick your stations, set the on/off clock, and rotate through them for as
            many rounds as you like. Run it live with the timer, or log one you&apos;ve
            already done.
            {planSessionId ? ` Linked to plan session #${planSessionId}.` : ""}
          </p>
        </div>
        <Link href="/workouts/new" className="btn btn-ghost btn-sm">
          Cancel
        </Link>
      </header>

      {recent.length ? (
        <section className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Repeat</span>
          {recent.map((item) => (
            <Link
              key={item.blockId}
              href={`/workouts/new/circuit?block=${item.blockId}${linkQuery}`}
              className={`rounded-lg border px-3 py-1.5 hover:border-[var(--accent)] ${
                item.blockId === blockId ? "border-[var(--accent)]" : "border-[var(--border)]"
              }`}
              title={item.stations.join(" → ")}
            >
              {item.name ?? item.stations.slice(0, 3).join(", ")}
              <span className="ml-2 text-xs text-[var(--muted)]">{shortDate(item.startedAt)}</span>
            </Link>
          ))}
        </section>
      ) : null}

      <CircuitWorkoutForm
        key={source ? `block-${blockId}` : "blank"}
        equipment={equipment}
        initial={initial}
        planSessionId={
          planSessionId != null && Number.isFinite(planSessionId) ? planSessionId : undefined
        }
      />
    </div>
  );
}
