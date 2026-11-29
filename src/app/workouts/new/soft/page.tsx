import { SoftWorkoutForm } from "@/components/soft-workout-form";
import { getCustomWorkoutType } from "@/lib/custom-workout-types";
import { listEquipment } from "@/lib/equipment";
import type { SoftWorkoutType } from "@/lib/workouts";
import { isCustomWorkoutType } from "@/lib/workout-type-keys";

export const dynamic = "force-dynamic";

export default async function NewSoftPage({
  searchParams,
}: {
  searchParams: Promise<{ planSessionId?: string; type?: string }>;
}) {
  const sp = await searchParams;
  const planSessionId = sp.planSessionId ? Number(sp.planSessionId) : undefined;
  let defaultType: SoftWorkoutType =
    sp.type === "other" ? "other" : "mobility";
  let lockedTypeLabel: string | undefined;
  if (isCustomWorkoutType(sp.type)) {
    const customType = getCustomWorkoutType(sp.type);
    if (customType && !customType.archived) {
      defaultType = sp.type;
      lockedTypeLabel = customType.name;
    }
  }
  const equipment = listEquipment(false);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          {lockedTypeLabel ? `Log ${lockedTypeLabel}` : "Log mobility / other"}
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {lockedTypeLabel
            ? "Complete this planned session with a flexible activity log."
            : "Yoga, sports, PT, and anything that is not strength, run, or ride. Pick a sport template for a quick, richer log."}
        </p>
      </header>
      <SoftWorkoutForm
        defaultType={defaultType}
        lockedTypeLabel={lockedTypeLabel}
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
