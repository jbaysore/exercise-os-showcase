import { WalkWorkoutForm } from "@/components/walk-workout-form";
import { listShoes } from "@/lib/shoes";
import { listEquipment } from "@/lib/equipment";

export const dynamic = "force-dynamic";

export default async function NewWalkWorkoutPage({
  searchParams,
}: {
  searchParams: Promise<{ planSessionId?: string }>;
}) {
  const shoes = listShoes(true);
  const equipment = listEquipment(false);
  const sp = await searchParams;
  const planSessionId = sp.planSessionId ? Number(sp.planSessionId) : undefined;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Log walk</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Distance, duration, steps, and location — a first-class type
          distinct from runs.
          {planSessionId ? ` Linked to plan session #${planSessionId}.` : ""}
        </p>
      </header>
      <WalkWorkoutForm
        shoes={shoes}
        equipment={equipment}
        planSessionId={
          planSessionId != null && Number.isFinite(planSessionId)
            ? planSessionId
            : undefined
        }
      />
    </div>
  );
}
