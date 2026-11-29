import Link from "next/link";
import { notFound } from "next/navigation";
import { SoftWorkoutForm } from "@/components/soft-workout-form";
import { getCustomWorkoutTypeBySlug } from "@/lib/custom-workout-types";
import { listEquipment } from "@/lib/equipment";
import { customWorkoutTypeKey } from "@/lib/workout-type-keys";

export const dynamic = "force-dynamic";

export default async function NewCustomWorkoutPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const definition = getCustomWorkoutTypeBySlug(slug);
  if (!definition || definition.archived) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link
            href="/workouts/types"
            className="hover:text-[var(--foreground)]"
          >
            ← Exercise types
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Log {definition.name}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          {definition.description ||
            "Record the useful details now; this type can gain specialized fields later."}
        </p>
      </header>
      <SoftWorkoutForm
        defaultType={customWorkoutTypeKey(definition.slug)}
        lockedTypeLabel={definition.name}
        equipment={listEquipment(false)}
      />
    </div>
  );
}
