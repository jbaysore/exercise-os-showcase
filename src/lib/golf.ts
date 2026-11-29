/**
 * Golf scoring maths, kept pure so it can be tested without a database.
 *
 * Two things drive the design. First, a round is often entered incompletely —
 * you remember the score and the putts but not every fairway — so every
 * derived stat reports what it was computed *from* rather than quietly
 * treating a blank as a miss. Second, fairway percentage excludes par 3s,
 * because you don't drive a par 3 and counting it as a missed fairway would
 * understate every round.
 */

export type HoleInput = {
  holeNumber: number;
  par?: number | null;
  strokes?: number | null;
  putts?: number | null;
  fairwayHit?: boolean | null;
  greenInRegulation?: boolean | null;
  penalties?: number | null;
};

export type RoundTotals = {
  holesEntered: number;
  totalScore: number | null;
  coursePar: number | null;
  toPar: number | null;
  totalPutts: number | null;
  fairwaysHit: number | null;
  /** Driving holes actually recorded — the denominator for fairway percentage. */
  fairwayAttempts: number;
  greensInRegulation: number | null;
  /** Holes where GIR was recorded either way. */
  girAttempts: number;
  penalties: number | null;
};

/** Par 3s have no tee shot to hit a fairway with. */
export function isDrivingHole(par: number | null | undefined) {
  return typeof par === "number" && par >= 4;
}

function sumOrNull(values: Array<number | null | undefined>) {
  const present = values.filter((v): v is number => typeof v === "number");
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
}

/** Roll a scorecard up into round totals. */
export function summarizeHoles(holes: HoleInput[]): RoundTotals {
  const played = holes.filter(
    (h) => typeof h.strokes === "number" && h.strokes > 0,
  );
  const totalScore = sumOrNull(played.map((h) => h.strokes));
  const coursePar = sumOrNull(played.map((h) => h.par));

  // Only count fairways on holes where a driving hole was actually recorded.
  const drivingHoles = holes.filter(
    (h) => isDrivingHole(h.par) && typeof h.fairwayHit === "boolean",
  );
  const girHoles = holes.filter(
    (h) => typeof h.greenInRegulation === "boolean",
  );

  return {
    holesEntered: played.length,
    totalScore,
    coursePar,
    toPar:
      totalScore != null && coursePar != null ? totalScore - coursePar : null,
    totalPutts: sumOrNull(holes.map((h) => h.putts)),
    fairwaysHit: drivingHoles.length
      ? drivingHoles.filter((h) => h.fairwayHit === true).length
      : null,
    fairwayAttempts: drivingHoles.length,
    greensInRegulation: girHoles.length
      ? girHoles.filter((h) => h.greenInRegulation === true).length
      : null,
    girAttempts: girHoles.length,
    penalties: sumOrNull(holes.map((h) => h.penalties)),
  };
}

export type ScoreName =
  | "albatross"
  | "eagle"
  | "birdie"
  | "par"
  | "bogey"
  | "double"
  | "triple+";

/** What a hole is called, relative to its par. */
export function scoreName(
  strokes: number | null | undefined,
  par: number | null | undefined,
): ScoreName | null {
  if (typeof strokes !== "number" || typeof par !== "number") return null;
  if (strokes <= 0 || par <= 0) return null;
  const delta = strokes - par;
  if (delta <= -3) return "albatross";
  if (delta === -2) return "eagle";
  if (delta === -1) return "birdie";
  if (delta === 0) return "par";
  if (delta === 1) return "bogey";
  if (delta === 2) return "double";
  return "triple+";
}

/** How the round broke down — the shape of a scorecard at a glance. */
export function scoreDistribution(holes: HoleInput[]) {
  const counts: Record<ScoreName, number> = {
    albatross: 0,
    eagle: 0,
    birdie: 0,
    par: 0,
    bogey: 0,
    double: 0,
    "triple+": 0,
  };
  for (const hole of holes) {
    const name = scoreName(hole.strokes, hole.par);
    if (name) counts[name] += 1;
  }
  return counts;
}

/** "+5" / "E" / "-2" — how golfers actually read a score. */
export function formatToPar(toPar: number | null | undefined) {
  if (typeof toPar !== "number") return "—";
  if (toPar === 0) return "E";
  return toPar > 0 ? `+${toPar}` : String(toPar);
}

/** Percentage helper that refuses to divide by an empty sample. */
export function percentOf(hit: number | null, attempts: number) {
  if (hit == null || attempts <= 0) return null;
  return Math.round((hit / attempts) * 100);
}

/** Standard par for a hole count, used to prefill a blank scorecard. */
export function defaultParFor(holeNumber: number, holesPlayed: number) {
  // A generic par-72 eighteen: par 4s with a 3 and a 5 in each nine.
  const nine = [4, 4, 3, 5, 4, 4, 3, 4, 5];
  const index = (holeNumber - 1) % 9;
  if (holesPlayed === 9 && holeNumber > 9) return null;
  return nine[index] ?? 4;
}
