/**
 * Circuit maths — pure, no DB. A circuit is a set of stations worked in
 * rotation on a fixed clock: `workSeconds` on each station, `restSeconds` off
 * between stations, repeated for `rounds` rounds. `roundRestSeconds`, when set,
 * replaces the normal rest after the last station of a round; when it is zero
 * the normal rest still separates rounds, so the clock never runs two stations
 * back to back unless you asked for zero rest.
 *
 * The timer and the stored duration both come from `circuitTimeline()`, so the
 * clock you trained on and the number in the log can never disagree.
 */

export type CircuitClock = {
  stationCount: number;
  rounds: number;
  workSeconds: number;
  restSeconds: number;
  roundRestSeconds: number;
};

export type CircuitInterval = {
  kind: "work" | "rest" | "roundRest";
  /** 1-based. */
  round: number;
  /** Station worked, or for rest the station just finished. */
  stationIndex: number;
  seconds: number;
};

function whole(value: number) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/**
 * Every interval of the circuit in order. Nothing follows the final station —
 * the circuit is over, so there is no rest left to run.
 */
export function circuitTimeline(clock: CircuitClock): CircuitInterval[] {
  const stations = whole(clock.stationCount);
  const rounds = whole(clock.rounds);
  const work = whole(clock.workSeconds);
  const rest = whole(clock.restSeconds);
  const roundRest = whole(clock.roundRestSeconds);
  if (!stations || !rounds || !work) return [];

  const out: CircuitInterval[] = [];
  for (let round = 1; round <= rounds; round++) {
    for (let station = 0; station < stations; station++) {
      out.push({ kind: "work", round, stationIndex: station, seconds: work });
      const lastStation = station === stations - 1;
      const lastRound = round === rounds;
      if (lastStation && lastRound) continue;
      if (lastStation && roundRest) {
        out.push({ kind: "roundRest", round, stationIndex: station, seconds: roundRest });
      } else if (rest) {
        out.push({ kind: "rest", round, stationIndex: station, seconds: rest });
      }
    }
  }
  return out;
}

/**
 * Clock time for the first `roundsDone` rounds (all of them by default). A
 * circuit stopped after round 2 ends on round 2's last station, so the rest
 * that would have led into round 3 is not counted.
 */
export function circuitDurationSeconds(clock: CircuitClock, roundsDone?: number | null) {
  const done =
    roundsDone == null ? whole(clock.rounds) : Math.min(whole(roundsDone), whole(clock.rounds));
  return circuitTimeline({ ...clock, rounds: done }).reduce((sum, i) => sum + i.seconds, 0);
}

/** Seconds spent working across the first `roundsDone` rounds. */
export function circuitWorkSeconds(clock: CircuitClock, roundsDone?: number | null) {
  const done =
    roundsDone == null ? whole(clock.rounds) : Math.min(whole(roundsDone), whole(clock.rounds));
  return whole(clock.stationCount) * done * whole(clock.workSeconds);
}

/**
 * Reads a stored reps array. Anything that is not a non-negative number is an
 * untracked round (null) — never coerced to zero.
 */
export function parseRepsJson(value: string | null | undefined): Array<number | null> {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null,
    );
  } catch {
    return [];
  }
}

/** Reps array for storage: trailing untracked rounds dropped. */
export function repsToJson(reps: Array<number | null | undefined>) {
  const clean = reps.map((v) =>
    typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null,
  );
  while (clean.length && clean[clean.length - 1] == null) clean.pop();
  return JSON.stringify(clean);
}

/** Total reps for a station, or null when no round was counted. */
export function stationTotalReps(reps: Array<number | null>) {
  const counted = reps.filter((v): v is number => v != null);
  return counted.length ? counted.reduce((a, b) => a + b, 0) : null;
}

export function formatIntervalSeconds(seconds: number) {
  const s = whole(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}:${String(rem).padStart(2, "0")}` : `${m} min`;
}

/** Clock face for the timer — "0:40", "12:05". */
export function formatClock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "5 stations × 3 rounds · 40s on / 20s off · 1 min between rounds" */
export function describeCircuit(clock: CircuitClock) {
  const parts = [
    `${clock.stationCount} station${clock.stationCount === 1 ? "" : "s"} × ${clock.rounds} round${
      clock.rounds === 1 ? "" : "s"
    }`,
    `${formatIntervalSeconds(clock.workSeconds)} on / ${formatIntervalSeconds(clock.restSeconds)} off`,
  ];
  if (whole(clock.roundRestSeconds)) {
    parts.push(`${formatIntervalSeconds(clock.roundRestSeconds)} between rounds`);
  }
  return parts.join(" · ");
}
