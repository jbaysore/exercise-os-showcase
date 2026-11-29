import { CycleWorkoutForm } from "@/components/cycle-workout-form";
import { listEquipment } from "@/lib/equipment";

export const dynamic = "force-dynamic";

export default async function NewCyclePage({
  searchParams,
}: {
  searchParams: Promise<{ planSessionId?: string }>;
}) {
  const sp = await searchParams;
  const planSessionId = sp.planSessionId ? Number(sp.planSessionId) : undefined;
  const equipment = listEquipment(false);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Log ride</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Cycling with distance, duration, elevation, power, and HR. Attach a
          registered bike below to accumulate its mileage.
        </p>
      </header>
      <CycleWorkoutForm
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
