import { RunWorkoutForm } from "@/components/run-workout-form";
import { listShoes } from "@/lib/shoes";
import { listEquipment } from "@/lib/equipment";

export const dynamic = "force-dynamic";

export default async function NewRunWorkoutPage({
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
        <h1 className="text-2xl font-semibold tracking-tight">Log run</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Distance, duration, stoppages, type, gear, company, and location.
          {planSessionId
            ? ` Linked to plan session #${planSessionId}.`
            : ""}
        </p>
      </header>
      <RunWorkoutForm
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
