import Link from "next/link";
import { notFound } from "next/navigation";
import { StrengthWorkoutForm } from "@/components/strength-workout-form";
import { RunWorkoutForm } from "@/components/run-workout-form";
import { CycleWorkoutForm } from "@/components/cycle-workout-form";
import { WalkWorkoutForm } from "@/components/walk-workout-form";
import { SoftWorkoutForm } from "@/components/soft-workout-form";
import { CircuitWorkoutForm } from "@/components/circuit-workout-form";
import { circuitDraftFromBlock } from "@/components/circuit-block-editor";
import { getWorkoutBundle, workoutTypeLabel } from "@/lib/workouts";
import { listShoes } from "@/lib/shoes";
import { listEquipment } from "@/lib/equipment";
import {
  splitDurationSeconds,
  toDatetimeLocalValue,
} from "@/lib/datetime";
import { isCustomWorkoutType } from "@/lib/workout-type-keys";

export const dynamic = "force-dynamic";

export default async function EditWorkoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const bundle = getWorkoutBundle(id);
  if (!bundle) notFound();

  const { workout, strength, run, cycle, walk, swim, circuit, circuits, soft, equipmentIds } =
    bundle;
  const startedAt = toDatetimeLocalValue(workout.startedAt);
  const equipment = listEquipment(false);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link
            href={`/workouts/${workout.id}`}
            className="hover:text-[var(--foreground)]"
          >
            ← {workoutTypeLabel(workout.type)} #{workout.id}
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Edit {workoutTypeLabel(workout.type).toLowerCase()}
        </h1>
      </header>

      {workout.type === "strength" || workout.type === "calisthenics" ? (
        <StrengthWorkoutForm
          mode={workout.type === "calisthenics" ? "calisthenics" : "strength"}
          equipment={equipment}
          selectedEquipmentIds={equipmentIds}
          workoutId={workout.id}
          initial={{
            startedAt,
            location: workout.location,
            notes: workout.notes,
            circuits: circuits.map((block) => ({
              sortOrder: block.sortOrder,
              draft: circuitDraftFromBlock(block),
            })),
            exercises: (strength ?? []).map((ex) => ({
              sortOrder: ex.sortOrder,
              name: ex.name,
              setupNotes: ex.setupNotes ?? "",
              restSeconds:
                ex.restSeconds != null ? String(ex.restSeconds) : "",
              section: (ex.section as "warmup" | "main" | "cooldown") || "main",
              sets: ex.sets.length
                ? ex.sets.map((s) => ({
                    reps: String(s.reps),
                    weight: s.weight != null ? String(s.weight) : "",
                    notes: s.notes ?? "",
                  }))
                : [{ reps: "", weight: "", notes: "" }],
            })),
          }}
        />
      ) : null}

      {workout.type === "run" && run ? (
        <RunWorkoutForm
          workoutId={workout.id}
          shoes={listShoes()}
          equipment={equipment}
          selectedEquipmentIds={equipmentIds}
          initial={{
            startedAt,
            location: workout.location,
            notes: workout.notes,
            distanceMiles: run.distanceMiles,
            ...(() => {
              const d = splitDurationSeconds(run.durationSeconds);
              return {
                durationMinutes: d.minutes,
                durationSeconds: d.seconds,
              };
            })(),
            runType: run.runType,
            company: run.company,
            shoeId: run.shoeId,
            insoleNotes: run.insoleNotes,
            stoppages: (() => {
              try {
                const stops = JSON.parse(run.stoppagesJson) as unknown[];
                return stops.map(String).join("\n");
              } catch {
                return run.stoppagesJson || "";
              }
            })(),
            warmupNotes: run.warmupNotes,
            cooldownNotes: run.cooldownNotes,
            stretching: run.stretching,
            avgHr: run.avgHr,
            maxHr: run.maxHr,
            elevationFt: run.elevationFt,
            calories: run.calories,
            aerobicTrainingEffect: run.aerobicTrainingEffect,
            avgCadence: run.avgCadence,
            hrZoneSecondsJson: run.hrZoneSecondsJson,
            mileSplitsJson: run.mileSplitsJson,
          }}
        />
      ) : null}

      {workout.type === "cycle" && cycle ? (
        <CycleWorkoutForm
          workoutId={workout.id}
          equipment={equipment}
          selectedEquipmentIds={equipmentIds}
          initial={{
            startedAt,
            location: workout.location,
            notes: workout.notes,
            distanceMiles: cycle.distanceMiles,
            ...(() => {
              const d = splitDurationSeconds(cycle.durationSeconds);
              return {
                durationMinutes: d.minutes,
                durationSeconds: d.seconds,
              };
            })(),
            cycleType: cycle.cycleType,
            elevationFt: cycle.elevationFt,
            avgPower: cycle.avgPower,
            avgHr: cycle.avgHr,
            bikeNotes: cycle.bikeNotes,
          }}
        />
      ) : null}

      {workout.type === "walk" && walk ? (
        <WalkWorkoutForm
          workoutId={workout.id}
          shoes={listShoes()}
          equipment={equipment}
          selectedEquipmentIds={equipmentIds}
          initial={{
            startedAt,
            location: workout.location,
            notes: workout.notes,
            distanceMiles: walk.distanceMiles,
            ...(() => {
              const d = splitDurationSeconds(walk.durationSeconds);
              return {
                durationMinutes: d.minutes,
                durationSeconds: d.seconds,
              };
            })(),
            steps: walk.steps,
            terrain: walk.terrain,
            shoeId: walk.shoeId,
            company: walk.company,
          }}
        />
      ) : null}

      {workout.type === "swim" && swim ? (
        <p className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
          Swim #{workout.id}: {swim.distanceMeters != null
            ? `${Math.round(swim.distanceMeters)} m`
            : "no distance"}
          {swim.swimType ? ` · ${swim.swimType}` : ""}. Full swim edit form is
          not wired yet — use the workout detail page for now, or rematch from
          Garmin review if you need to change type.
        </p>
      ) : null}

      {workout.type === "circuit" && circuit ? (
        <CircuitWorkoutForm
          workoutId={workout.id}
          equipment={equipment}
          selectedEquipmentIds={equipmentIds}
          initial={{
            startedAt,
            location: workout.location,
            notes: workout.notes,
            circuit: circuitDraftFromBlock(circuit),
          }}
        />
      ) : null}

      {(workout.type === "mobility" ||
        workout.type === "other" ||
        isCustomWorkoutType(workout.type)) &&
      soft ? (
        <SoftWorkoutForm
          workoutId={workout.id}
          defaultType={workout.type}
          equipment={equipment}
          selectedEquipmentIds={equipmentIds}
          initial={{
            startedAt,
            location: workout.location,
            notes: workout.notes,
            activityName: soft.activityName,
            durationMinutes:
              soft.durationSeconds != null
                ? String(Math.round(soft.durationSeconds / 60))
                : "",
            intensity: soft.intensity,
            detail: (() => {
              try {
                const d = JSON.parse(soft.detailJson) as { notes?: string };
                return d.notes ?? soft.detailJson ?? "";
              } catch {
                return soft.detailJson || "";
              }
            })(),
          }}
        />
      ) : null}
    </div>
  );
}
