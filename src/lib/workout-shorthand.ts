/**
 * Running-log shorthand ↔ structured plan sessions.
 *
 * Pure and local — no model call, no cost. Plans from books and websites are
 * written as "10 w/ 6 @ MP", "WU 2, 6x800 @ 5K w/ 400 jog, CD 2", "XT 40 min",
 * "Rest". This reads that notation into prescription targets, and writes
 * targets back as the same notation so a block grid can round-trip.
 *
 * Rule carried from the rest of the app: text that does not parse is kept
 * verbatim as free-text prescription and reported as unparsed — never half
 * guessed into numbers.
 */

import { normalizePace, paceLabel, zoneFromAlias } from "@/lib/pace-zones";
import { plannedIntensities } from "@/lib/prescription";
import type {
  DistanceUnit,
  PlannedRunSegment,
  PlannedSegmentRecovery,
  PrescriptionTargets,
  SessionRole,
} from "@/lib/prescription";

// Plan-only types; mirrored in plan-activity-types (which needs the DB).
export const REST_ACTIVITY_TYPE = "rest";
export const CROSS_ACTIVITY_TYPE = "cross";

export type ShorthandSession = {
  title: string;
  activityType: string;
  /** Structured targets for detail_json (prescription text when unparsed). */
  detail: PrescriptionTargets;
  notes: string | null;
  /** False when the text was kept as free text. */
  parsed: boolean;
  /** The trimmed source text. */
  source: string;
};

type Amount = {
  distance: number | null;
  distanceMax: number | null;
  distanceUnit: DistanceUnit | null;
  minutes: number | null;
  minutesMax: number | null;
};

const NUM = String.raw`\d+(?:\.\d+)?`;

/** Role words that can lead or trail a run. */
const ROLE_WORDS: Array<[RegExp, SessionRole, string | null, string]> = [
  // [pattern, role, implied pace zone, title word]
  [/^(?:easy|e|general aerobic|ga|aerobic)\b/, "easy", "easy", "Easy"],
  [/^(?:recovery|rec|r)\b/, "recovery", "recovery", "Recovery"],
  [/^(?:long run|long|lr)\b/, "long", "long", "Long run"],
  [/^(?:medium[- ]long|mlr|ml)\b/, "medium_long", null, "Medium-long"],
  [/^(?:tempo|threshold|lt)\b/, "workout", "lt", "Tempo"],
  [/^(?:marathon pace|mp|gmp)\b/, "workout", "mp", "MP run"],
  [/^(?:hmp|half marathon pace)\b/, "workout", "hmp", "HMP run"],
  [/^(?:vo2 ?max|vo2|intervals?|speed|track)\b/, "workout", null, "Intervals"],
  [/^(?:hills?|hill repeats)\b/, "workout", null, "Hills"],
  [/^(?:progression|prog)\b/, "workout", null, "Progression"],
  [/^(?:fartlek)\b/, "workout", null, "Fartlek"],
];

const HARD_ZONES = new Set(["mp", "hmp", "lt", "10k", "5k"]);

const CROSS_WORDS: Array<[RegExp, string, string[] | null, string]> = [
  [/^(?:xt|cross[- ]?train(?:ing)?|cross)\b/, CROSS_ACTIVITY_TYPE, null, "Cross-train"],
  [/^(?:elliptical)\b/, CROSS_ACTIVITY_TYPE, null, "Elliptical"],
  [/^(?:bike|cycle|cycling|ride|spin)\b/, "cycle", null, "Bike"],
  [/^(?:swim|swimming)\b/, "swim", null, "Swim"],
  [/^(?:walk|hike)\b/, "walk", null, "Walk"],
  [/^(?:strength|gym|lift|lifting|weights|core)\b/, "strength", null, "Strength"],
  [/^(?:yoga|mobility|stretch(?:ing)?)\b/, "mobility", null, "Mobility"],
];

class Cursor {
  constructor(public rest: string) {}
  skip() {
    this.rest = this.rest.replace(/^\s+/, "");
  }
  eat(re: RegExp): RegExpExecArray | null {
    this.skip();
    const m = re.exec(this.rest);
    if (!m || m.index !== 0) return null;
    this.rest = this.rest.slice(m[0].length);
    return m;
  }
  done() {
    this.skip();
    return this.rest.length === 0;
  }
}

function normalize(text: string) {
  return text.split(/(\[[^\]]*\]|\{[^}]*\})/).map((part) => /^[\[{]/.test(part) ? part : part
    .toLowerCase()
    .replace(/[×]/g, "x")
    .replace(/[–—]/g, "-")
    .replace(/→|->/g, ",")
    .replace(/\bw\/\s*/g, "w/ ")
    .replace(/\bwith\b/g, "w/")
    .replace(/\s+/g, " ")).join("").trim();
}

function unitOf(raw: string | undefined): "mi" | "km" | "m" | "min" | "h" | "s" | null {
  if (!raw) return null;
  if (/^(?:mi|miles?)$/.test(raw)) return "mi";
  if (/^(?:km|k)$/.test(raw)) return "km";
  if (/^(?:m|meters?|metres?)$/.test(raw)) return "m";
  if (/^(?:min|mins|minutes?|')$/.test(raw)) return "min";
  if (/^(?:h|hr|hrs|hours?)$/.test(raw)) return "h";
  if (/^(?:s|sec|secs|seconds?|")$/.test(raw)) return "s";
  return null;
}

const UNIT = String.raw`(mi|miles?|km|k|meters?|metres?|m|mins?|minutes?|min|hrs?|hours?|h|secs?|seconds?|s|'|")?`;

/**
 * An amount at the cursor: "8", "8-10 mi", "45 min", "1:30", "800" (meters
 * when used as a rep), "90s". `context` decides what a bare number means.
 */
function eatAmount(
  cur: Cursor,
  context: "session" | "rep" | "recovery" | "time",
): Amount | null {
  const hm = cur.eat(/^(\d{1,2}):([0-5]\d)(?![\d:])(?!\s*\/)/);
  if (hm) {
    // A recovery "2:00" is two minutes; a session "1:30" is ninety.
    const minutes =
      context === "recovery"
        ? Number(hm[1]) + Number(hm[2]) / 60
        : Number(hm[1]) * 60 + Number(hm[2]);
    return { distance: null, distanceMax: null, distanceUnit: null, minutes, minutesMax: null };
  }
  const m = cur.eat(new RegExp(String.raw`^(${NUM})(?:\s*-\s*(${NUM}))?\s*${UNIT}(?![a-z0-9])`));
  if (!m) return null;
  const lo = Number(m[1]);
  const hi = m[2] != null ? Number(m[2]) : null;
  let unit = unitOf(m[3]);
  if (!unit) {
    if (context === "time") unit = "min";
    else if (context === "recovery") unit = lo >= 100 ? "m" : "min";
    else if (context === "rep") unit = lo >= 100 ? "m" : "mi";
    else unit = "mi";
  }
  if (unit === "min" || unit === "h" || unit === "s") {
    const factor = unit === "h" ? 60 : unit === "s" ? 1 / 60 : 1;
    return {
      distance: null,
      distanceMax: null,
      distanceUnit: null,
      minutes: lo * factor,
      minutesMax: hi != null ? hi * factor : null,
    };
  }
  return {
    distance: lo,
    distanceMax: hi,
    distanceUnit: unit,
    minutes: null,
    minutesMax: null,
  };
}

/** "@ MP", "@ 7:45", "@ 5k pace", or a trailing bare zone word. */
function eatPace(cur: Cursor, allowBare: boolean): string | null {
  if (cur.eat(/^@\s*unspecified\b/)) return null;
  const save = cur.rest;
  const at = cur.eat(/^@\s*([a-z0-9:/ ]+?)(?:\s+pace)?(?=$|[,+;{!]|\s+rpe\b|\s+w\/|\s+\+|\s*\()/);
  if (at) {
    const pace = normalizePace(at[1]);
    if (pace) return pace;
    cur.rest = save;
    return null;
  }
  if (!allowBare) return null;
  const bare = cur.eat(/^(easy|recovery|rec|long|mp|gmp|hmp|lt|tempo|threshold|10k|5k)(?:\s+pace)?\b/);
  return bare ? normalizePace(bare[1]) : null;
}

const SEGMENT_LABELS: Array<[RegExp, string]> = [
  [/^(?:wu|warm[- ]?up)\b/, "Warm-up"],
  [/^(?:cd|cool[- ]?down)\b/, "Cool-down"],
  [/^(?:strides?)\b/, "Strides"],
  [/^hills?:\s*/, "Hills"],
  [/^tempo:\s*/, "Tempo"],
  [/^main:\s*/, "Main"],
  [/^interval:\s*/, "Interval"],
  [/^recovery:\s*/, "Recovery"],
];

function eatRpe(cur: Cursor) {
  const m = cur.eat(/^@?\s*rpe\s+(\d+(?:\.\d+)?)(?![\d.])/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 10 ? n : NaN;
}
function eatEncoded(cur: Cursor, re: RegExp) {
  const m = cur.eat(re);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}
function encodeTag(text: string) {
  return encodeURIComponent(text).replace(/\(/g, "%28").replace(/\)/g, "%29");
}

function eatRecovery(cur: Cursor): PlannedSegmentRecovery | null {
  const save = cur.rest;
  if (!cur.eat(/^w\/\s*/)) return null;
  if (cur.eat(/^full\s+recovery\b/)) {
    return { kind: "full", distance: null, distanceUnit: null, durationMinutes: null,
      label: eatEncoded(cur, /^\[([^\]]*)\]/) };
  }
  const amount = eatAmount(cur, "recovery");
  if (!amount) {
    cur.rest = save;
    return null;
  }
  const hasExtra = cur.eat(/^\/\s*/);
  const extra = hasExtra ? eatAmount(cur, "time") : null;
  if (hasExtra && extra?.minutes == null) { cur.rest = save; return null; }
  const word = cur.eat(/^(jog|jogging|rest|rec|recovery|walk|easy|float)\b/);
  return {
    distance: amount.distance,
    distanceUnit: amount.distanceUnit,
    durationMinutes: extra?.minutes ?? amount.minutes,
    label: word ? (word[1] === "jogging" ? "jog" : word[1] === "rec" ? "recovery" : word[1]) : eatEncoded(cur, /^\[([^\]]*)\]/),
  };
}

/**
 * One segment: "[label] [N x] amount [@ pace | zone] [w/ recovery] [label]".
 * Returns null unless the whole string is consumed.
 */
function parseSegment(text: string): PlannedRunSegment | null {
  const cur = new Cursor(text.trim());
  let label: string | null = eatEncoded(cur, /^\[([^\]]+)\]/);
  for (const [re, name] of SEGMENT_LABELS) {
    if (label) break;
    if (cur.eat(re)) {
      label = name;
      break;
    }
  }
  const rep = cur.eat(/^(\d+)\s*x\s*/);
  const amount = eatAmount(cur, rep ? "rep" : "session");
  // A legacy/custom block may carry both a distance and a time.
  const hasExtra = cur.eat(/^\/\s*/);
  const extra = hasExtra ? eatAmount(cur, "time") : null;
  if (hasExtra && extra?.minutes == null) return null;
  let rpe = eatRpe(cur);
  const pace = rpe == null ? eatPace(cur, true) : null;
  if (rpe == null) rpe = eatRpe(cur);
  const intensity = cur.eat(/^!(easy|moderate|threshold|interval|hard|race)\b/);
  const recovery = rep ? eatRecovery(cur) : null;
  if (!label) {
    for (const [re, name] of SEGMENT_LABELS) {
      if (cur.eat(re)) {
        label = name;
        break;
      }
    }
  }
  const notes = eatEncoded(cur, /^\{([^}]*)\}/);
  if (!cur.done() || (rpe != null && !Number.isFinite(rpe))) return null;
  if (!amount && !label) return null;
  if (!label) label = rep ? "Interval" : pace ? paceLabel(pace) : "Main";
  return {
    label,
    distance: amount?.distance ?? null,
    distanceUnit: amount?.distanceUnit ?? null,
    durationMinutes: extra?.minutes ?? amount?.minutes ?? null,
    intensity: intensity ? intensity[1] as typeof plannedIntensities[number] : null,
    rpe,
    repeat: rep ? Number(rep[1]) : null,
    recovery,
    pace,
    notes,
  };
}

function fmtNum(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function fmtAmount(
  distance: number | null | undefined,
  distanceMax: number | null | undefined,
  unit: DistanceUnit | null | undefined,
  minutes: number | null | undefined,
  minutesMax: number | null | undefined,
  compactMeters = false,
) {
  if (distance != null) {
    const u = unit ?? "mi";
    const range = distanceMax != null ? `${fmtNum(distance)}-${fmtNum(distanceMax)}` : fmtNum(distance);
    return compactMeters && u === "m" ? `${range}m` : `${range} ${u}`;
  }
  if (minutes != null) {
    if (minutesMax == null && (minutes < 1 || (!Number.isInteger(minutes) && minutes < 10))) {
      return `${fmtNum(minutes * 60)}s`;
    }
    const range = minutesMax != null ? `${fmtNum(minutes)}-${fmtNum(minutesMax)}` : fmtNum(minutes);
    return `${range} min`;
  }
  return "";
}

function hasHardPace(segments: PlannedRunSegment[]) {
  return segments.some(
    (seg) => (seg.pace && HARD_ZONES.has(seg.pace)) || (seg.repeat && seg.label !== "Strides") || seg.label === "Hills" || seg.label === "Tempo",
  );
}

function titleAmount(amount: Amount | null) {
  if (!amount) return "";
  return fmtAmount(amount.distance, amount.distanceMax, amount.distanceUnit, amount.minutes, amount.minutesMax);
}

function capitalize(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

function unparsed(source: string, fallbackType: string): ShorthandSession {
  return {
    title: source.length > 60 ? `${source.slice(0, 57)}…` : source,
    activityType: fallbackType,
    detail: { prescription: source },
    notes: null,
    parsed: false,
    source,
  };
}

/** Parse one session ("10 w/ 6 @ MP (hilly)"). */
export function parseShorthandSession(
  raw: string,
  fallbackType = "run",
): ShorthandSession | null {
  const source = raw.trim();
  if (!source) return null;
  let notes: string | null = null;
  let body = source;
  // Notes may contain parentheses, semicolons or newlines. Generated notes
  // escape parentheses so the block grid can still split multiple sessions.
  let noteStart = -1;
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "\\") { i++; continue; }
    if (body[i] === "(") { if (depth === 0) noteStart = i; depth++; }
    if (body[i] === ")") depth--;
  }
  if (noteStart >= 0 && depth === 0 && body.endsWith(")")) {
    notes = body.slice(noteStart + 1, -1).replace(/\\([\\()])/g, "$1").trim() || null;
    body = body.slice(0, noteStart).trim();
  }
  let text = normalize(body);
  const result = (s: Omit<ShorthandSession, "notes" | "parsed" | "source">): ShorthandSession => ({
    ...s,
    notes,
    parsed: true,
    source,
  });

  if (/^(?:rest|off|rest day|day off)$/.test(text)) {
    return result({ title: "Rest", activityType: REST_ACTIVITY_TYPE, detail: { sessionRole: "rest" } });
  }

  // Race: "Race", "Race 26.2", "race: city marathon".
  const raceCur = new Cursor(text);
  if (raceCur.eat(/^race(?: day)?\b:?/)) {
    const amount = eatAmount(raceCur, "session");
    const label = raceCur.rest.trim();
    if (amount && !raceCur.done()) return unparsed(source, fallbackType);
    return result({
      title: label ? `Race · ${capitalize(body.trim().replace(/^race(?: day)?:?\s*/i, ""))}` : amount ? `Race ${titleAmount(amount)}` : "Race",
      activityType: "run",
      detail: {
        sessionRole: "race",
        plannedDistance: amount?.distance ?? null,
        plannedDistanceUnit: amount?.distanceUnit ?? null,
        plannedDurationMinutes: amount?.minutes ?? null,
      },
    });
  }

  // Cross-training / strength / other modalities: "XT 40 min", "bike 45".
  for (const [re, type, modalities, word] of CROSS_WORDS) {
    const cur = new Cursor(text);
    if (!cur.eat(re)) continue;
    const amount = eatAmount(cur, "time");
    const pace = type === "walk" ? null : eatPace(cur, false);
    if (!cur.done() || pace) return unparsed(source, fallbackType);
    const isCross = type === CROSS_ACTIVITY_TYPE;
    return result({
      title: amount ? `${word} ${titleAmount(amount)}` : word,
      activityType: type,
      detail: {
        sessionRole: isCross || type === "cycle" || type === "swim" ? "cross" : null,
        crossModalities: isCross ? modalities : null,
        plannedDistance: amount?.distance ?? null,
        plannedDistanceMax: amount?.distanceMax ?? null,
        plannedDistanceUnit: amount?.distanceUnit ?? null,
        plannedDurationMinutes: amount?.minutes ?? null,
        plannedDurationMax: amount?.minutesMax ?? null,
      },
    });
  }

  // Runs.
  const explicitWorkout = /^workout:\s*/.test(text);
  if (explicitWorkout) text = text.replace(/^workout:\s*/, "");
  const parts = text.split(/\s*,\s*|\s+then\s+/).filter(Boolean);
  // A lone rep set or labelled block ("8 x 400 @ 5k w/ 90s jog") is a
  // one-segment workout.
  if (parts.length === 1 && /^(?:\d+\s*x|wu\b|warm|cd\b|cool|strides?\b|\[|hills?:|tempo:|main:|interval:|recovery:)/.test(text)) {
    const seg = parseSegment(text);
    if (seg) {
      return result({
        title: segmentTitle(seg),
        activityType: "run",
        detail: {
          sessionRole: explicitWorkout || hasHardPace([seg]) ? "workout" : null,
          plannedSegments: [seg],
        },
      });
    }
  }
  if (parts.length > 1) {
    const segments = parts.map((part) => parseSegment(part));
    if (segments.some((seg) => !seg)) return unparsed(source, fallbackType);
    const segs = segments as PlannedRunSegment[];
    const main = segs.find((seg) => seg.label !== "Warm-up" && seg.label !== "Cool-down") ?? segs[0];
    return result({
      title: segmentTitle(main),
      activityType: "run",
      detail: {
        sessionRole: explicitWorkout || hasHardPace(segs) ? "workout" : null,
        plannedSegments: segs,
      },
    });
  }

  const cur = new Cursor(text);
  let role: SessionRole | null = null;
  let rolePace: string | null = null;
  let roleTitle: string | null = null;
  const takeRole = () => {
    for (const [re, r, pace, title] of ROLE_WORDS) {
      if (cur.eat(re)) {
        role = r;
        rolePace = pace;
        roleTitle = title;
        return true;
      }
    }
    return false;
  };
  takeRole();
  const amount = eatAmount(cur, "session");
  if (!role && amount) takeRole();
  if (cur.eat(/^run\b/) && !role) takeRole();
  let rpe = eatRpe(cur);
  const unspecifiedPace = /^\s*@\s*unspecified\b/.test(cur.rest);
  const pace = rpe == null ? eatPace(cur, !role) : null;
  if (rpe == null) rpe = eatRpe(cur);
  if (rpe != null && !Number.isFinite(rpe)) return unparsed(source, fallbackType);
  const segments: PlannedRunSegment[] = [];
  while (!cur.done()) {
    const clause = cur.eat(/^(?:w\/|\+|and\b)\s*([^+]+?)(?=\s*\+|$)/);
    if (!clause) break;
    const seg = parseSegment(clause[1]);
    if (!seg) return unparsed(source, fallbackType);
    segments.push(seg);
  }
  if (!cur.done() || (!amount && !role)) return unparsed(source, fallbackType);
  if (!amount && !segments.length && !pace) {
    // A lone role word ("Easy", "Long") says what, not how much — keep it,
    // structured by role only.
  }

  const workSegments = segments.filter((seg) => seg.label !== "Strides");
  const sessionPace = pace ?? (workSegments.length || rpe != null || unspecifiedPace ? null : rolePace);
  let finalRole: SessionRole | null = role;
  if (!finalRole) {
    const zone = sessionPace ? zoneFromAlias(sessionPace) ?? sessionPace : null;
    if (zone && HARD_ZONES.has(zone)) finalRole = "workout";
    else if (zone === "easy") finalRole = "easy";
    else if (zone === "recovery") finalRole = "recovery";
    else if (zone === "long") finalRole = "long";
    else if (hasHardPace(workSegments)) finalRole = "workout";
  }

  return result({
    title: runTitle(finalRole, roleTitle, amount, sessionPace, workSegments),
    activityType: "run",
    detail: {
      sessionRole: finalRole,
      plannedDistance: amount?.distance ?? null,
      plannedDistanceMax: amount?.distanceMax ?? null,
      plannedDistanceUnit: amount?.distanceUnit ?? null,
      plannedDurationMinutes: amount?.minutes ?? null,
      plannedDurationMax: amount?.minutesMax ?? null,
      plannedPace: sessionPace,
      plannedRpe: rpe,
      plannedSegments: segments.length ? segments : null,
    },
  });
}

function segmentTitle(seg: PlannedRunSegment) {
  const amount = fmtAmount(seg.distance, null, seg.distanceUnit, seg.durationMinutes, null, true);
  const pace = seg.pace ? ` @ ${paceLabel(seg.pace)}` : "";
  if (seg.label === "Strides") return seg.repeat ? `Strides ${seg.repeat}x${amount}` : "Strides";
  return seg.repeat ? `${seg.repeat}x${amount}${pace}` : `${amount}${pace}`.trim() || seg.label;
}

const ROLE_TITLES: Partial<Record<SessionRole, string>> = {
  easy: "Easy",
  recovery: "Recovery",
  long: "Long run",
  medium_long: "Medium-long",
};

function runTitle(
  role: SessionRole | null,
  roleTitle: string | null,
  amount: Amount | null,
  pace: string | null,
  workSegments: PlannedRunSegment[],
) {
  const size = titleAmount(amount);
  if (workSegments.length) {
    const inner = workSegments.map(segmentTitle).join(" + ");
    const lead = role === "long" ? "Long run " : role === "medium_long" ? "Medium-long " : roleTitle && role === "workout" ? `${roleTitle} ` : "";
    return `${lead}${size ? `${size} w/ ` : ""}${inner}`.trim();
  }
  const word = roleTitle ?? (role ? ROLE_TITLES[role] : null);
  if (word) return `${word} ${size}`.trim();
  if (pace) return `${size} @ ${paceLabel(pace)}`.trim();
  return `Run ${size}`.trim();
}

/** Split a grid cell into session strings: ";" or a new line separates. */
export function splitCell(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\") { i++; continue; }
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth = Math.max(0, depth - 1);
    else if ((text[i] === ";" || text[i] === "\n") && depth === 0) { parts.push(text.slice(start, i).trim()); start = i + 1; }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
}

export function parseShorthandCell(text: string, fallbackType = "run") {
  return splitCell(text)
    .map((part) => parseShorthandSession(part, fallbackType))
    .filter((s): s is ShorthandSession => s != null);
}

const ROLE_PREFIX: Partial<Record<SessionRole, string>> = {
  easy: "Easy",
  recovery: "Rec",
  long: "Long",
  medium_long: "ML",
};

const ROLE_ZONE: Partial<Record<SessionRole, string>> = {
  easy: "easy",
  recovery: "recovery",
  long: "long",
};

function fmtSegment(seg: PlannedRunSegment) {
  const amount = fmtAmount(seg.distance, null, seg.distanceUnit, seg.durationMinutes, null, true);
  const parts: string[] = [];
  if (seg.label === "Warm-up") parts.push("WU");
  else if (seg.label === "Cool-down") parts.push("CD");
  else if (["Hills", "Tempo", "Main", "Recovery"].includes(seg.label)) parts.push(`${seg.label}:`);
  else if (seg.label === "Strides" && !seg.repeat) parts.push("Strides");
  else if (seg.label !== "Interval" && seg.label !== "Strides" && (seg.label !== (seg.pace ? paceLabel(seg.pace) : "") || !seg.repeat)) parts.push(`[${encodeTag(seg.label)}]`);
  else if (seg.label === "Interval" && !seg.repeat) parts.push("Interval:");
  parts.push(seg.repeat || seg.recovery ? `${seg.repeat ?? 1}x${amount}` : amount);
  if (seg.distance != null && seg.durationMinutes != null) parts.push(`/ ${fmtAmount(null, null, null, seg.durationMinutes, null, true)}`);
  if (seg.pace) parts.push(`@ ${paceLabel(seg.pace)}`);
  if (seg.rpe != null) parts.push(`${seg.pace ? "" : "@ "}RPE ${seg.rpe}`);
  if (seg.intensity) parts.push(`!${seg.intensity}`);
  if (seg.recovery) {
    const rec = fmtAmount(seg.recovery.distance, null, seg.recovery.distanceUnit, seg.recovery.durationMinutes, null, true);
    const extra = seg.recovery.distance != null && seg.recovery.durationMinutes != null ? ` / ${fmtAmount(null, null, null, seg.recovery.durationMinutes, null, true)}` : "";
    const label = seg.recovery.label;
    const word = label && /^(jog|jogging|rest|rec|recovery|walk|easy|float)$/.test(label) ? label : label ? `[${encodeTag(label)}]` : "";
    parts.push(seg.recovery.kind === "full" ? `w/ full recovery${label ? ` [${encodeTag(label)}]` : ""}` : `w/ ${rec}${extra}${word ? ` ${word}` : ""}`);
  }
  if (seg.label === "Strides" && seg.repeat) parts.push("strides");
  if (seg.notes) parts.push(`{${encodeTag(seg.notes)}}`);
  return parts.filter(Boolean).join(" ");
}

/**
 * Write a session back as shorthand. Sessions with no structured targets
 * render as their free text (or title), so an untouched grid cell saves as a
 * no-op.
 */
export function toShorthand(session: {
  title: string;
  activityType: string;
  detail: PrescriptionTargets;
  notes?: string | null;
}): string {
  const d = session.detail;
  const notes = session.notes ? ` (${session.notes.replace(/[\\()]/g, "\\$&")})` : "";
  const amount = fmtAmount(d.plannedDistance, d.plannedDistanceMax, d.plannedDistanceUnit, d.plannedDurationMinutes, d.plannedDurationMax);
  if (session.activityType === REST_ACTIVITY_TYPE || d.sessionRole === "rest") return `Rest${notes}`;
  if (d.sessionRole === "race") {
    const name = session.title.startsWith("Race · ")
      ? `: ${session.title.slice("Race · ".length)}`
      : "";
    return `Race${name || (amount ? ` ${amount}` : "")}${notes}`;
  }
  const modality = CROSS_WORDS.find(([, type]) => type === session.activityType);
  if (modality && session.activityType !== "run") {
    const word = session.activityType === CROSS_ACTIVITY_TYPE ? "XT" : modality[3];
    return `${word}${amount ? ` ${amount}` : ""}${notes}`;
  }
  const structured =
    d.plannedDistance != null || d.plannedDurationMinutes != null || d.plannedSegments?.length || d.sessionRole;
  if (session.activityType !== "run" || !structured) {
    return `${d.prescription?.trim() || session.title}${notes}`;
  }
  const segs = d.plannedSegments ?? [];
  if (!amount && segs.length >= 1 && !d.plannedPace && (d.sessionRole === "workout" || d.sessionRole == null)) {
    return `${d.sessionRole === "workout" && !hasHardPace(segs) ? "Workout: " : ""}${segs.map(fmtSegment).join(", ")}${notes}`;
  }
  const parts: string[] = [];
  const prefix = d.sessionRole ? ROLE_PREFIX[d.sessionRole] : null;
  if (prefix) parts.push(prefix);
  if (amount) parts.push(amount);
  const impliedZone = d.sessionRole ? ROLE_ZONE[d.sessionRole] : null;
  const emitPace = d.plannedPace && (d.plannedPace !== impliedZone || d.plannedRpe != null);
  if (emitPace) parts.push(`@ ${paceLabel(d.plannedPace!)}`);
  if (!d.plannedPace && impliedZone && d.plannedRpe == null) parts.push("@ unspecified");
  if (d.plannedRpe != null) parts.push(`${emitPace ? "" : "@ "}RPE ${d.plannedRpe}`);
  for (const [index, seg] of segs.entries()) {
    parts.push(seg.label === "Strides" || index > 0 ? `+ ${fmtSegment(seg)}` : `w/ ${fmtSegment(seg)}`);
  }
  return `${parts.join(" ")}${notes}`;
}

const WEEKDAY_PREFIX = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\s*[:\-–]\s*/i;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/**
 * "Sat: Long 16" → { dayOffset: 5, text: "Long 16" }. Used where a line names
 * its weekday (fill weeks); no prefix keeps the session unplaced.
 */
export function splitWeekdayPrefix(line: string): { dayOffset: number | null; text: string } {
  const match = WEEKDAY_PREFIX.exec(line.trim());
  if (!match) return { dayOffset: null, text: line.trim() };
  return {
    dayOffset: WEEKDAYS.indexOf(match[1].toLowerCase()),
    text: line.trim().slice(match[0].length),
  };
}
