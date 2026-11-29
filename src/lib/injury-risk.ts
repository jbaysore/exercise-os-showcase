/**
 * Residual re-aggravation risk from *closed* injuries.
 *
 * A resolved injury is not a clean slate: a previously injured site carries a
 * higher chance of the same problem returning. Three things move that risk,
 * and this module models exactly those three:
 *
 * 1. **Severity** — a severe episode leaves more residual risk than a mild one.
 * 2. **Time** — risk fades as the site stays healthy, so each episode's weight
 *    halves every `HALF_LIFE_MONTHS` and is dropped entirely past
 *    `MAX_LOOKBACK_MONTHS`.
 * 3. **Recurrence** — repeat episodes at the same site multiply the risk.
 *
 * The output is advisory context only. Like every other injury signal in
 * Exercise OS it feeds suggestion *text*; it never edits a plan.
 */

import { todayLocal } from "@/lib/daily-window";

/** Base weight of a single episode before aging and recurrence are applied. */
const SEVERITY_WEIGHT: Record<string, number> = {
  mild: 0.25,
  moderate: 0.55,
  severe: 1,
};
const DEFAULT_SEVERITY_WEIGHT = SEVERITY_WEIGHT.moderate;

/**
 * Months for one episode's contribution to halve. Set so a severe injury is
 * still visible as background context ~3 years later rather than vanishing.
 */
const HALF_LIFE_MONTHS = 18;
/** Past this an episode is history, not live risk — it stops counting at all. */
const MAX_LOOKBACK_MONTHS = 60;
/** Weight used when an episode has no usable date (≈ one half-life old). */
const UNDATED_DECAY = 0.5;

/** Each repeat episode at the same site adds this much multiplier, up to the cap. */
const RECURRENCE_STEP = 0.45;
const RECURRENCE_CAP = 2.5;

/** Below this a residual risk is noise and is not surfaced. */
export const MIN_RESIDUAL_SCORE = 0.12;
const MODERATE_TIER_SCORE = 0.3;
const HIGH_TIER_SCORE = 0.6;

const AVG_DAYS_PER_MONTH = 30.4375;

export type InjuryRiskTier = "low" | "moderate" | "high";

/** The fields of an `injuries` row this model needs. */
export type InjuryEpisodeInput = {
  id: number;
  bodyPart: string;
  title: string;
  severity: string;
  status: string;
  onsetDate?: string | null;
  resolvedDate?: string | null;
  activityConstraints?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type InjuryRiskGroup = {
  /** Normalized body part — the grouping key. */
  key: string;
  /** Body part as most recently spelled by the user. */
  bodyPart: string;
  /** Closed episodes recent enough to still count. */
  episodes: number;
  /** Closed episodes that aged out past `MAX_LOOKBACK_MONTHS`. */
  agedOutEpisodes: number;
  /** True while an active/recovering injury exists at this site. */
  hasOpenEpisode: boolean;
  /** Distinct episode titles, most recent first. */
  titles: string[];
  /** Worst severity among the counted episodes. */
  peakSeverity: string;
  /** Months since the most recent counted episode closed. */
  monthsSinceLast: number | null;
  /** Reference date of the most recent counted episode. */
  lastDate: string | null;
  /** Constraints recorded on past episodes, most recent first. */
  pastConstraints: string[];
  /** 0–1 residual risk. */
  score: number;
  tier: InjuryRiskTier;
};

/**
 * Group key for "the same injury". Keyed on body part rather than title
 * wording: re-aggravation risk attaches to the site, and free-text titles vary
 * between episodes ("patellar irritation" vs "runner's knee"). Tokens are
 * sorted so "Left knee" and "Knee (left)" match, while "left knee" and
 * "right knee" stay correctly separate.
 */
export function normalizeBodyPart(bodyPart: string) {
  return bodyPart
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .sort()
    .join(" ");
}

function toIsoDate(value: string | null | undefined) {
  if (!value) return null;
  const date = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

/**
 * When an episode "closed", best-effort: the resolved date if recorded, else
 * onset, else whatever timestamp the row carries.
 */
function episodeDate(episode: InjuryEpisodeInput) {
  return (
    toIsoDate(episode.resolvedDate) ??
    toIsoDate(episode.onsetDate) ??
    toIsoDate(episode.updatedAt) ??
    toIsoDate(episode.createdAt)
  );
}

function monthsBetween(fromDate: string, today: string) {
  const from = Date.parse(`${fromDate}T12:00:00`);
  const to = Date.parse(`${today}T12:00:00`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const days = (to - from) / (1000 * 60 * 60 * 24);
  return Math.max(0, days / AVG_DAYS_PER_MONTH);
}

function severityWeight(severity: string) {
  return SEVERITY_WEIGHT[severity?.toLowerCase()] ?? DEFAULT_SEVERITY_WEIGHT;
}

function severityRank(severity: string) {
  return severityWeight(severity);
}

export function recurrenceMultiplier(episodes: number) {
  if (episodes <= 1) return 1;
  return Math.min(RECURRENCE_CAP, 1 + RECURRENCE_STEP * (episodes - 1));
}

/** Exponential fade: full weight today, half at one half-life, none past lookback. */
export function recencyDecay(monthsSince: number | null) {
  if (monthsSince == null) return UNDATED_DECAY;
  if (monthsSince > MAX_LOOKBACK_MONTHS) return 0;
  return 0.5 ** (monthsSince / HALF_LIFE_MONTHS);
}

export function riskTier(score: number): InjuryRiskTier {
  if (score >= HIGH_TIER_SCORE) return "high";
  if (score >= MODERATE_TIER_SCORE) return "moderate";
  return "low";
}

/**
 * Summarize every body part with injury history, highest risk first.
 *
 * Groups that still have an open injury are returned too (with
 * `hasOpenEpisode`), because the episode count is useful context for the open
 * injury — but their residual score should not be surfaced as a separate
 * warning, since the open injury already constrains training.
 */
export function summarizeInjuryRisk(
  rows: InjuryEpisodeInput[],
  today = todayLocal(),
): InjuryRiskGroup[] {
  const groups = new Map<string, InjuryEpisodeInput[]>();
  for (const row of rows) {
    const key = normalizeBodyPart(row.bodyPart);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const out: InjuryRiskGroup[] = [];
  for (const [key, episodes] of groups) {
    const closed = episodes.filter((e) => e.status === "resolved");
    const hasOpenEpisode = episodes.length > closed.length;

    const dated = closed
      .map((episode) => {
        const date = episodeDate(episode);
        const monthsSince = date ? monthsBetween(date, today) : null;
        return { episode, date, monthsSince, decay: recencyDecay(monthsSince) };
      })
      // Most recent first; undated episodes sort last.
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

    const counted = dated.filter((d) => d.decay > 0);
    const agedOutEpisodes = dated.length - counted.length;

    const peakEpisodeScore = counted.reduce(
      (max, d) => Math.max(max, severityWeight(d.episode.severity) * d.decay),
      0,
    );
    const score = Math.min(
      1,
      peakEpisodeScore * recurrenceMultiplier(counted.length),
    );

    const peakSeverity = counted.reduce(
      (worst, d) =>
        severityRank(d.episode.severity) > severityRank(worst)
          ? d.episode.severity
          : worst,
      counted.length ? counted[0].episode.severity : "mild",
    );

    const mostRecent = counted[0] ?? null;
    const displayBodyPart =
      [...episodes]
        .sort((a, b) =>
          (episodeDate(b) ?? "").localeCompare(episodeDate(a) ?? ""),
        )[0]?.bodyPart ?? episodes[0].bodyPart;

    out.push({
      key,
      bodyPart: displayBodyPart,
      episodes: counted.length,
      agedOutEpisodes,
      hasOpenEpisode,
      titles: [...new Set(counted.map((d) => d.episode.title))],
      peakSeverity,
      monthsSinceLast: mostRecent?.monthsSince ?? null,
      lastDate: mostRecent?.date ?? null,
      pastConstraints: counted
        .map((d) => d.episode.activityConstraints?.trim())
        .filter((c): c is string => Boolean(c)),
      score,
      tier: riskTier(score),
    });
  }

  return out.sort((a, b) => b.score - a.score);
}

/** Only the closed-injury risks worth mentioning, highest first. */
export function residualRisksFrom(
  rows: InjuryEpisodeInput[],
  today = todayLocal(),
) {
  return summarizeInjuryRisk(rows, today).filter(
    (group) =>
      !group.hasOpenEpisode &&
      group.episodes > 0 &&
      group.score >= MIN_RESIDUAL_SCORE,
  );
}

/** Human phrasing for how long a site has been healthy. */
export function describeInjuryAge(monthsSinceLast: number | null) {
  if (monthsSinceLast == null) return "date unrecorded";
  if (monthsSinceLast < 1.5) return "closed within the last month";
  if (monthsSinceLast < 12) return `closed ~${Math.round(monthsSinceLast)} mo ago`;
  const years = monthsSinceLast / 12;
  return `closed ~${years.toFixed(years < 2 ? 1 : 0)} yr ago`;
}

/** What to actually do about a residual risk, by tier. */
export function residualGuidance(tier: InjuryRiskTier) {
  if (tier === "high") {
    return "Treat this as a live constraint: extend the warm-up on that site, hold weekly progressions near 10%, and back off at the first sign of the original symptoms.";
  }
  if (tier === "moderate") {
    return "Worth a longer warm-up and a conservative progression on that site — avoid stacking new intensity there two sessions running.";
  }
  return "Background context — no change needed unless symptoms return.";
}

/** One-line summary used in coach text, proposals, and the LLM prompt. */
export function describeResidualRisk(group: InjuryRiskGroup) {
  const bits = [
    `${group.peakSeverity} at worst`,
    describeInjuryAge(group.monthsSinceLast),
    group.episodes > 1 ? `${group.episodes} episodes` : "1 episode",
  ];
  const constraint = group.pastConstraints[0];
  return `${group.bodyPart} — ${group.tier} re-aggravation risk (${bits.join(", ")})${
    constraint ? `; previously: ${constraint}` : ""
  }`;
}
