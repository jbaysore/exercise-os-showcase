import { StrengthWorkoutForm } from "@/components/strength-workout-form";
import { listEquipment } from "@/lib/equipment";

export const dynamic = "force-dynamic";

export default async function NewStrengthWorkoutPage({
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
        <h1 className="text-2xl font-semibold tracking-tight">
          Log strength workout
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Capture exercises, sets, reps, weight, setup notes, and warm-up /
          cool-down sections.
          {planSessionId
            ? ` Linked to plan session #${planSessionId}.`
            : ""}
        </p>
      </header>
      <StrengthWorkoutForm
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
