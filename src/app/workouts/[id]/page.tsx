import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteWorkoutAction } from "@/lib/actions";
import {
  getWorkoutBundle,
  workoutTypeLabel,
  type CircuitBlockWithStations,
} from "@/lib/workouts";
import { getShoe } from "@/lib/shoes";
import { listEquipment } from "@/lib/equipment";
import { formatMiles } from "@/lib/distance";
import { formatToPar, percentOf, scoreName } from "@/lib/golf";
import {
  describeCircuit,
  formatClock,
  parseRepsJson,
  stationTotalReps,
} from "@/lib/circuit";
import { formatRestSeconds } from "@/lib/prescription";
import {
  avgPaceSecondsPerMile,
  formatPace,
  parseMileSplitsJson,
} from "@/lib/garmin-run-metrics";
import { parseHrZoneSecondsJson } from "@/lib/hr-zones";
import { getMaxHeartRate } from "@/lib/physiology";
import { activityReturnLabel, safeActivityReturnTo, withActivityReturnTo } from "@/lib/activity-return";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  const { id: idRaw } = await params;
  const query = await searchParams;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  const bundle = getWorkoutBundle(id);
  if (!bundle) notFound();
  const returnTo = safeActivityReturnTo(query.returnTo);

  const {
    workout,
    strength,
    run,
    cycle,
    walk,
    swim,
    golf,
    circuit,
    circuits,
    soft,
    equipmentIds,
  } = bundle;
  // A strength session's exercises and circuit parts, in the order done.
  const sessionParts = strength
    ? [
        ...strength.map((ex) => ({ kind: "exercise" as const, order: ex.sortOrder, ex })),
        ...circuits.map((block) => ({ kind: "circuit" as const, order: block.sortOrder, block })),
      ].sort((a, b) => a.order - b.order)
    : [];
  const userMaxHr = getMaxHeartRate();
  const shoe = run?.shoeId
    ? getShoe(run.shoeId)
    : walk?.shoeId
      ? getShoe(walk.shoeId)
      : null;
  const attachedEquipment = equipmentIds.length
    ? listEquipment(true).filter((e) => equipmentIds.includes(e.id))
    : [];

  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          <Link href={returnTo} className="hover:text-[var(--foreground)]">
            {activityReturnLabel(returnTo)}
          </Link>
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          {workoutTypeLabel(workout.type)}
        </h1>
        <p className="mt-2 font-mono text-sm text-[var(--muted)]">
          {workout.startedAt}
          {workout.location ? ` · ${workout.location}` : ""}
          {workout.source !== "manual" ? ` · ${workout.source}` : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-4 text-xs">
          <Link href={`/workouts/${workout.id}/edit`} className="text-[var(--accent)]">
            Edit workout
          </Link>
          {workout.planSessionId ? (
            <Link
              href={withActivityReturnTo(`/plans/sessions/${workout.planSessionId}/compare`, returnTo)}
              className="text-[var(--accent)]"
            >
              Planned vs actual
            </Link>
          ) : null}
          <form action={deleteWorkoutAction}>
            <input type="hidden" name="id" value={workout.id} />
            <button type="submit" className="btn btn-danger btn-sm">
              Delete workout
            </button>
          </form>
        </div>
      </header>

      {workout.notes ? (
        <p className="text-sm text-[var(--muted)]">{workout.notes}</p>
      ) : null}

      {attachedEquipment.length > 0 ? (
        <p className="text-xs text-[var(--muted)]">
          Equipment:{" "}
          {attachedEquipment.map((e) => e.name).join(", ")}
        </p>
      ) : null}

      {strength ? (
        <div className="space-y-4">
          {sessionParts.map((part) =>
            part.kind === "circuit" ? (
              <CircuitDetail
                key={`circuit-${part.block.id}`}
                circuit={part.block}
                compact
              />
            ) : (
            <section
              key={part.ex.id}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-medium">{part.ex.name}</h2>
                <span className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                  {part.ex.section}
                </span>
              </div>
              {part.ex.setupNotes ? (
                <p className="mt-1 text-sm text-[var(--muted)]">{part.ex.setupNotes}</p>
              ) : null}
              {part.ex.restSeconds != null ? (
                <p className="mt-1 text-sm text-[var(--muted)]">
                  Rest between sets: {formatRestSeconds(part.ex.restSeconds)}
                </p>
              ) : null}
              <ul className="mt-3 space-y-1 text-sm">
                {part.ex.sets.map((s) => (
                  <li key={s.id} className="font-mono text-[var(--foreground)]">
                    Set {s.setNumber}: {s.reps} reps
                    {s.weight != null ? ` @ ${s.weight} ${s.weightUnit}` : ""}
                    {s.notes ? (
                      <span className="text-[var(--muted)]"> — {s.notes}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ),
          )}
        </div>
      ) : null}

      {run ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[var(--muted)]">Distance</dt>
              <dd>{formatMiles(run.distanceMiles)}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Duration</dt>
              <dd>
                {run.durationSeconds != null
                  ? `${Math.floor(run.durationSeconds / 60)}m ${
                      run.durationSeconds % 60
                    }s`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Pace</dt>
              <dd>
                {formatPace(
                  avgPaceSecondsPerMile(run.distanceMiles, run.durationSeconds),
                ) ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Type</dt>
              <dd>{run.runType ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Avg HR</dt>
              <dd>{run.avgHr != null ? Math.round(run.avgHr) : "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Max HR</dt>
              <dd>{run.maxHr != null ? Math.round(run.maxHr) : "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Elevation</dt>
              <dd>
                {run.elevationFt != null
                  ? `${Math.round(run.elevationFt)} ft`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Calories</dt>
              <dd>{run.calories != null ? Math.round(run.calories) : "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Aerobic TE</dt>
              <dd>
                {run.aerobicTrainingEffect != null
                  ? run.aerobicTrainingEffect
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Avg cadence</dt>
              <dd>
                {run.avgCadence != null
                  ? `${Math.round(run.avgCadence)} spm`
                  : "—"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--muted)]">HR zones (your max HR)</dt>
              <dd>
                {(() => {
                  const zones = parseHrZoneSecondsJson(run.hrZoneSecondsJson);
                  if (!zones) {
                    return (
                      <span className="text-[var(--muted)]">
                        {userMaxHr == null
                          ? "Set max HR in Settings → Physiology, then import HR samples to compute zones."
                          : "No zone times yet — needs an HR sample stream for this activity (not Garmin’s zone buckets)."}
                      </span>
                    );
                  }
                  return (
                    <ul className="mt-1 flex flex-wrap gap-3 font-mono text-xs">
                      {zones.map((secs, i) => (
                        <li key={i}>
                          Z{i + 1}: {Math.floor(secs / 60)}m {secs % 60}s
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--muted)]">Mile splits</dt>
              <dd>
                {(() => {
                  const splits = parseMileSplitsJson(run.mileSplitsJson);
                  if (!splits?.length) return "—";
                  return (
                    <ul className="mt-1 space-y-0.5 font-mono text-xs">
                      {splits.map((s) => (
                        <li key={s.mile}>
                          Mile {s.mile}: {Math.floor(s.durationSeconds / 60)}:
                          {String(s.durationSeconds % 60).padStart(2, "0")}
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Company</dt>
              <dd>{run.company ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Shoes</dt>
              <dd>{shoe?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Insoles</dt>
              <dd>{run.insoleNotes ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Stretching</dt>
              <dd>{run.stretching ?? "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--muted)]">Stoppages</dt>
              <dd className="whitespace-pre-wrap">
                {(() => {
                  try {
                    const stops = JSON.parse(run.stoppagesJson) as unknown[];
                    return stops.length ? stops.join("\n") : "—";
                  } catch {
                    return run.stoppagesJson || "—";
                  }
                })()}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Warm-up</dt>
              <dd>{run.warmupNotes ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Cool-down</dt>
              <dd>{run.cooldownNotes ?? "—"}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {cycle ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[var(--muted)]">Distance</dt>
              <dd>{formatMiles(cycle.distanceMiles)}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Duration</dt>
              <dd>
                {cycle.durationSeconds != null
                  ? `${Math.floor(cycle.durationSeconds / 60)}m ${
                      cycle.durationSeconds % 60
                    }s`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Type</dt>
              <dd>{cycle.cycleType ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Elevation</dt>
              <dd>{cycle.elevationFt ?? "—"} ft</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Avg power</dt>
              <dd>{cycle.avgPower ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Avg HR</dt>
              <dd>{cycle.avgHr ?? "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--muted)]">Bike notes</dt>
              <dd>{cycle.bikeNotes ?? "—"}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {walk ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[var(--muted)]">Distance</dt>
              <dd>{formatMiles(walk.distanceMiles)}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Duration</dt>
              <dd>
                {walk.durationSeconds != null
                  ? `${Math.floor(walk.durationSeconds / 60)}m ${
                      walk.durationSeconds % 60
                    }s`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Steps</dt>
              <dd>{walk.steps?.toLocaleString() ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Terrain</dt>
              <dd>{walk.terrain ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Shoes</dt>
              <dd>{shoe?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Company</dt>
              <dd>{walk.company ?? "—"}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {circuit ? <CircuitDetail circuit={circuit} /> : null}

      {golf ? (
        <section className="space-y-4">
          <div className="tile-grid gap-3">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--muted)]">Score</p>
              <p className="mt-2 text-2xl font-semibold">
                {golf.totalScore ?? "—"}{" "}
                <span className="text-base font-normal text-[var(--accent)]">
                  {golf.totalScore != null && golf.coursePar != null
                    ? formatToPar(golf.totalScore - golf.coursePar)
                    : ""}
                </span>
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {golf.holesPlayed} holes
                {golf.coursePar != null ? ` · par ${golf.coursePar}` : ""}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--muted)]">Putts</p>
              <p className="mt-2 text-2xl font-semibold">{golf.totalPutts ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--muted)]">Fairways</p>
              <p className="mt-2 text-2xl font-semibold">
                {golf.fairwaysHit != null && golf.fairwayAttempts
                  ? `${golf.fairwaysHit}/${golf.fairwayAttempts}`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {percentOf(golf.fairwaysHit, golf.fairwayAttempts ?? 0) != null
                  ? `${percentOf(golf.fairwaysHit, golf.fairwayAttempts ?? 0)}%`
                  : "not tracked"}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--muted)]">Greens</p>
              <p className="mt-2 text-2xl font-semibold">
                {golf.greensInRegulation != null
                  ? `${golf.greensInRegulation}/${golf.holesPlayed}`
                  : "—"}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
            <dl className="field-grid gap-3">
              <div>
                <dt className="text-[var(--muted)]">Course</dt>
                <dd>{golf.courseName}</dd>
              </div>
              <div>
                <dt className="text-[var(--muted)]">Tees</dt>
                <dd>{golf.tees ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[var(--muted)]">Getting around</dt>
                <dd className="capitalize">{golf.transport ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[var(--muted)]">Distance covered</dt>
                <dd>
                  {golf.distanceMiles != null
                    ? formatMiles(golf.distanceMiles)
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--muted)]">Penalties</dt>
                <dd>{golf.penalties ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[var(--muted)]">Weather</dt>
                <dd>{golf.weather ?? "—"}</dd>
              </div>
            </dl>
          </div>

          {golf.holes.length ? (
            <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
              <table className="w-full min-w-[34rem] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
                    <th className="py-2 pr-3 font-medium">Hole</th>
                    <th className="py-2 pr-3 font-medium">Par</th>
                    <th className="py-2 pr-3 font-medium">Score</th>
                    <th className="py-2 pr-3 font-medium">Putts</th>
                    <th className="py-2 pr-3 font-medium">Fairway</th>
                    <th className="py-2 pr-3 font-medium">GIR</th>
                    <th className="py-2 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {golf.holes.map((hole) => (
                    <tr key={hole.id} className="border-t border-[var(--border)]">
                      <td className="py-1.5 pr-3 text-[var(--muted)]">{hole.holeNumber}</td>
                      <td className="py-1.5 pr-3">{hole.par ?? "—"}</td>
                      <td className="py-1.5 pr-3 font-medium">{hole.strokes ?? "—"}</td>
                      <td className="py-1.5 pr-3">{hole.putts ?? "—"}</td>
                      <td className="py-1.5 pr-3">
                        {hole.fairwayHit == null ? "—" : hole.fairwayHit ? "Hit" : "Miss"}
                      </td>
                      <td className="py-1.5 pr-3">
                        {hole.greenInRegulation == null
                          ? "—"
                          : hole.greenInRegulation
                            ? "Yes"
                            : "No"}
                      </td>
                      <td className="py-1.5 capitalize text-[var(--muted)]">
                        {scoreName(hole.strokes, hole.par) ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {swim ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[var(--muted)]">Distance</dt>
              <dd>
                {swim.distanceMeters != null
                  ? `${Math.round(swim.distanceMeters)} m (${(
                      swim.distanceMeters / 0.9144
                    ).toFixed(0)} yd)`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Duration</dt>
              <dd>
                {swim.durationSeconds != null
                  ? `${Math.floor(swim.durationSeconds / 60)}m ${
                      swim.durationSeconds % 60
                    }s`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Type</dt>
              <dd>{swim.swimType ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Avg HR</dt>
              <dd>{swim.avgHr ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Pool length</dt>
              <dd>{swim.poolLength ?? "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--muted)]">Notes</dt>
              <dd>{swim.notes ?? "—"}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {soft ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-[var(--muted)]">Activity</dt>
              <dd>{soft.activityName ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Duration</dt>
              <dd>
                {soft.durationSeconds != null
                  ? `${Math.round(soft.durationSeconds / 60)} min`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Intensity</dt>
              <dd>{soft.intensity ?? "—"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--muted)]">Detail</dt>
              <dd className="whitespace-pre-wrap">
                {(() => {
                  try {
                    const d = JSON.parse(soft.detailJson) as {
                      notes?: string;
                      sportFields?: Record<string, string>;
                    };
                    const fieldLines = d.sportFields
                      ? Object.entries(d.sportFields)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join("\n")
                      : "";
                    return [d.notes, fieldLines].filter(Boolean).join("\n") || "—";
                  } catch {
                    return soft.detailJson || "—";
                  }
                })()}
              </dd>
            </div>
          </dl>
        </section>
      ) : null}
    </div>
  );
}

/**
 * One circuit block. A circuit workout gets headline tiles; a circuit inside a
 * strength session (`compact`) gets a one-line summary so it sits among the
 * exercise cards.
 */
function CircuitDetail({
  circuit,
  compact = false,
}: {
  circuit: CircuitBlockWithStations;
  compact?: boolean;
}) {
  const stations = circuit.exercises.map((ex) => ({
    ...ex,
    reps: parseRepsJson(ex.repsJson),
  }));
  const roundsDone = circuit.roundsCompleted ?? circuit.rounds;
  const shownRounds = Math.max(
    circuit.rounds,
    ...stations.map((s) => s.reps.length),
  );
  const totals = stations.map((s) => stationTotalReps(s.reps));
  const counted = totals.filter((t): t is number => t != null);
  const totalReps = counted.length ? counted.reduce((a, b) => a + b, 0) : null;
  const anyReps = stations.some((s) => s.reps.some((r) => r != null));

  const clockLine = describeCircuit({
    stationCount: stations.length,
    rounds: circuit.rounds,
    workSeconds: circuit.workSeconds,
    restSeconds: circuit.restSeconds,
    roundRestSeconds: circuit.roundRestSeconds,
  });

  return (
    <section className="space-y-4">
      {compact ? null : (
      <div className="tile-grid gap-3">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--muted)]">Clock</p>
          <p className="mt-2 text-2xl font-semibold">
            {circuit.workSeconds}s / {circuit.restSeconds}s
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            on / off
            {circuit.roundRestSeconds ? ` · ${circuit.roundRestSeconds}s between rounds` : ""}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--muted)]">Rounds</p>
          <p className="mt-2 text-2xl font-semibold">
            {roundsDone}/{circuit.rounds}
          </p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {stations.length} station{stations.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--muted)]">Time</p>
          <p className="mt-2 text-2xl font-semibold">
            {circuit.durationSeconds != null ? formatClock(circuit.durationSeconds) : "—"}
          </p>
        </div>
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs text-[var(--muted)]">Total reps</p>
          <p className="mt-2 text-2xl font-semibold">{totalReps ?? "—"}</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {totalReps == null ? "not counted" : "across counted rounds"}
          </p>
        </div>
      </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
        {compact ? (
          <div className="mb-3 space-y-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-medium">
                <span className="text-[var(--accent)]">Circuit</span>
                {circuit.name ? ` · ${circuit.name}` : ""}
              </h2>
              <span className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
                {circuit.section}
              </span>
            </div>
            <p className="text-sm text-[var(--muted)]">
              {clockLine} · {roundsDone}/{circuit.rounds} rounds
              {circuit.durationSeconds != null ? ` · ${formatClock(circuit.durationSeconds)}` : ""}
              {totalReps != null ? ` · ${totalReps} reps` : ""}
            </p>
          </div>
        ) : (
          <p className="mb-3 text-sm">
            {circuit.name ? <span className="font-medium">{circuit.name} · </span> : null}
            <span className="text-[var(--muted)]">{clockLine}</span>
          </p>
        )}
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
              <th className="py-2 pr-3 font-medium">#</th>
              <th className="py-2 pr-3 font-medium">Station</th>
              <th className="py-2 pr-3 font-medium">Weight</th>
              {anyReps
                ? Array.from({ length: shownRounds }, (_, r) => (
                    <th key={r} className="py-2 pr-3 font-medium">
                      R{r + 1}
                    </th>
                  ))
                : null}
              {anyReps ? <th className="py-2 font-medium">Total</th> : null}
            </tr>
          </thead>
          <tbody>
            {stations.map((station, index) => (
              <tr key={station.id} className="border-t border-[var(--border)]">
                <td className="py-1.5 pr-3 text-[var(--muted)]">{index + 1}</td>
                <td className="py-1.5 pr-3 font-medium">
                  {station.name}
                  {station.notes ? (
                    <span className="block text-xs font-normal text-[var(--muted)]">
                      {station.notes}
                    </span>
                  ) : null}
                </td>
                <td className="py-1.5 pr-3">
                  {station.weight != null ? `${station.weight} ${station.weightUnit}` : "—"}
                </td>
                {anyReps
                  ? Array.from({ length: shownRounds }, (_, r) => (
                      <td key={r} className="py-1.5 pr-3">
                        {station.reps[r] ?? "—"}
                      </td>
                    ))
                  : null}
                {anyReps ? <td className="py-1.5 font-medium">{totals[index] ?? "—"}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs">
          <Link href={`/workouts/new/circuit?block=${circuit.id}`} className="text-[var(--accent)]">
            {compact ? "Run this circuit on its own" : "Do this circuit again"}
          </Link>
        </p>
      </div>
    </section>
  );
}
