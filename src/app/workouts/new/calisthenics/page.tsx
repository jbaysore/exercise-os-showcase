import { StrengthWorkoutForm } from "@/components/strength-workout-form";
import { listEquipment } from "@/lib/equipment";

export const dynamic = "force-dynamic";

export default async function NewCalisthenicsWorkoutPage({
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
          Log calisthenics
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Same exercise/set structure as strength — leave weight blank for
          bodyweight, or add weight for weighted variations (e.g. weighted
          dips, pull-ups).
          {planSessionId ? ` Linked to plan session #${planSessionId}.` : ""}
        </p>
      </header>
      <StrengthWorkoutForm
        mode="calisthenics"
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
