import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { resolveDbPath } from "@/lib/db";
import { authEnabled, loadHomeIps } from "@/lib/auth";
import { isDemoMode } from "@/lib/demo";
import { listOpenInjuries, residualInjuryRisks } from "@/lib/injuries";
import { describeResidualRisk } from "@/lib/injury-risk";
import { listGoals } from "@/lib/goals";
import { checksByGoal } from "@/lib/progress-checks";
import { formatValue } from "@/lib/progress";
import { listWorkouts } from "@/lib/workouts";
import type { StrengthExerciseInput } from "@/lib/workouts";
import { latestBodyMetric } from "@/lib/body-metrics";
import { recordAuditEvent } from "@/lib/audit";
import { coachProposals } from "@/lib/db/schema";
import type { ProposedWorkout } from "@/lib/nl-workout";

export function llmConfigured() {
  // The sandbox demo never spends on a model call; Coach falls back to the
  // local rule engine, which is the more interesting surface to show anyway.
  if (isDemoMode()) return false;
  return Boolean(process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY);
}

export function settingsSnapshot() {
  return {
    authEnabled: authEnabled(),
    authHomeIps: loadHomeIps(),
    authBypassTailnet: parseBoolEnv(process.env.AUTH_BYPASS_TAILNET, true),
    llmConfigured: llmConfigured(),
    llmProvider: process.env.ANTHROPIC_API_KEY
      ? "anthropic"
      : process.env.OPENAI_API_KEY
        ? "openai"
        : null,
    databasePath: resolveDbPath(),
    port: 3100,
  };
}

function parseBoolEnv(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === null || val === "") return fallback;
  const v = String(val).trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return fallback;
}

type WeekSession = {
  scheduledDate: string;
  title: string;
  activityType: string;
  detail: string;
};

/**
 * Optional LLM week proposal. Only sends a sanitized summary — not raw DB dumps.
 * Falls back to null if no key / failure so rule coach remains primary.
 */
export async function proposeWeekWithLlm(input: {
  goalName: string;
  goalKind: string;
  weekStart: string;
}): Promise<{ sessions: WeekSession[]; modelNote: string } | null> {
  if (!llmConfigured()) return null;

  const recent = listWorkouts(8).map((w) => `${w.type} @ ${w.startedAt}`);
  const injuries = listOpenInjuries().map(
    (i) => `${i.bodyPart}: ${i.title} (${i.status}; ${i.activityConstraints || "no constraints"})`,
  );
  const body = latestBodyMetric();
  const goals = listGoals("active").map((g) => `${g.name} [${g.kind}]`);
  const priorInjuries = residualInjuryRisks().map((r) => describeResidualRisk(r));
  const progress = measuredProgressLines();

  const prompt = `You are helping a sole athlete co-create a training week. They have the decisive vote; you only propose.

Goal: ${input.goalName} (kind: ${input.goalKind})
Week starting Monday: ${input.weekStart}
Active goals: ${goals.join("; ") || "none"}
Recent workouts: ${recent.join("; ") || "none"}
Open injuries (suggest around these; never assume auto-changes): ${injuries.join("; ") || "none"}
Closed injuries with residual re-aggravation risk — weight these by severity, how recently they closed, and how many times they have recurred; higher risk means gentler progression and a longer warm-up at that site, not removing the work: ${priorInjuries.join("; ") || "none"}
Measured progress on tracked checks — percentages are measured from the athlete's own baseline, not from zero, so do not recompute them against the target: ${progress.join("; ") || "none tracked"}
Latest body metrics label: ${body ? `${body.label} BF%=${body.bodyFatPct ?? "?"}` : "none"}

Return ONLY valid JSON:
{"sessions":[{"scheduledDate":"YYYY-MM-DD","title":"...","activityType":"run|strength|cycle|mobility|other","detail":"..."}]}
Propose 3-6 sessions within that week. Be concise. activityType must be one of those enums.`;

  const result = await callLlm(prompt, 1200, "Return only JSON for training week proposals.");
  if (!result) return null;
  const sessions = parseSessionsJson(result.text);
  if (!sessions) return null;
  recordAuditEvent({
    action: "coach.llm_propose",
    entityType: "coach",
    entityId: input.weekStart,
    summary: `LLM week proposal generated for “${input.goalName}”`,
    metadataJson: JSON.stringify({ provider: result.provider, count: sessions.length }),
  });
  return {
    sessions,
    modelNote: `Generated with ${
      result.provider === "anthropic" ? "Anthropic" : "OpenAI"
    } (sanitized summary only).`,
  };
}

/**
 * One line per tracked check, for the prompt only. Same sanitizing rule as the
 * rest of this file: a short summary, never a raw table dump — and no result
 * history, since the baseline and the latest reading carry the whole story.
 */
function measuredProgressLines() {
  const active = listGoals("active");
  const byGoal = checksByGoal(active.map((g) => g.id));
  const lines: string[] = [];

  for (const goal of active) {
    for (const check of byGoal.get(goal.id) ?? []) {
      const { summary } = check;
      if (!summary.latest || !summary.baseline) {
        lines.push(`${goal.name} — ${check.name}: no baseline recorded yet`);
        continue;
      }
      const target =
        check.targetValue != null
          ? `, target ${formatValue(check.targetValue, check.unit)}`
          : "";
      const pct =
        summary.percentComplete != null
          ? `, ${Math.round(summary.percentComplete)}% of the way from baseline`
          : "";
      lines.push(
        `${goal.name} — ${check.name}: baseline ${formatValue(
          summary.baseline.value,
          check.unit,
        )} on ${summary.baseline.measuredOn}, latest ${formatValue(
          summary.latest.value,
          check.unit,
        )} on ${summary.latest.measuredOn}${target}${pct} (${
          check.direction === "lower" ? "lower is better" : "higher is better"
        })`,
      );
    }
  }
  return lines;
}

/**
 * Shared low-level LLM caller. Tries Anthropic first if configured, else
 * OpenAI. Returns null on any failure so callers can fall back gracefully.
 */
async function callLlm(
  prompt: string,
  maxTokens: number,
  systemPrompt?: string,
): Promise<{ text: string; provider: "anthropic" | "openai" } | null> {
  try {
    if (process.env.ANTHROPIC_API_KEY) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": process.env.ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
          max_tokens: maxTokens,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };
      const text = data.content?.find((c) => c.type === "text")?.text ?? "";
      return text ? { text, provider: "anthropic" } : null;
    }

    if (process.env.OPENAI_API_KEY) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          temperature: 0.4,
          messages: [
            {
              role: "system",
              content: systemPrompt ?? "Return only JSON.",
            },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content ?? "";
      return text ? { text, provider: "openai" } : null;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Optional LLM English → structured workout parse, using the same review-
 * before-commit flow as the heuristic parser in nl-workout.ts. Falls back to
 * null (caller uses the rule-based parser) if no key / failure / bad JSON.
 */
export async function parseEnglishWorkoutWithLlm(sourceText: string): Promise<{
  proposed: ProposedWorkout;
  parserNotes: string[];
} | null> {
  if (!llmConfigured()) return null;

  const prompt = `Convert this workout description into structured JSON for a sole athlete's training log. They will review and edit this draft before it is saved — never invent numbers that aren't implied by the text; use null when unknown.

Description: """${sourceText.trim()}"""

Return ONLY one JSON object matching exactly one of these shapes (no extra commentary):
Run: {"type":"run","startedAt":"YYYY-MM-DDTHH:mm","location":string|null,"notes":string,"distanceMiles":number|null,"durationSeconds":number|null,"runType":"easy"|"threshold"|"long"|"interval"|"race"|"other"|null,"company":string|null,"stretching":string|null,"stoppages":string[]}
Strength: {"type":"strength","startedAt":"YYYY-MM-DDTHH:mm","location":string|null,"notes":string,"exercises":[{"name":string,"section":"warmup"|"main"|"cooldown","setupNotes":string|null,"restSeconds":number|null,"sets":[{"setNumber":number,"reps":number,"weight":number|null,"weightUnit":"lb"|"kg","notes":string|null}]}]}
Unknown (use only if neither run nor strength fits): {"type":"unknown","startedAt":"YYYY-MM-DDTHH:mm","notes":string}

If no date/time is mentioned, use today's date with a plausible time.`;

  const result = await callLlm(
    prompt,
    1500,
    "Return only JSON describing a single structured workout.",
  );
  if (!result) return null;

  const proposed = parseProposedWorkoutJson(result.text);
  if (!proposed) return null;

  recordAuditEvent({
    action: "coach.llm_parse_nl",
    entityType: "workout_draft",
    entityId: "pending",
    summary: `LLM parsed NL workout description (${proposed.type})`,
    metadataJson: JSON.stringify({ provider: result.provider }),
  });

  return {
    proposed,
    parserNotes: [
      `Parsed with ${
        result.provider === "anthropic" ? "Anthropic" : "OpenAI"
      } — review carefully before committing (numbers/dates may need correction).`,
    ],
  };
}

function parseProposedWorkoutJson(raw: string): ProposedWorkout | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const startedAt =
      typeof parsed.startedAt === "string" && parsed.startedAt.length >= 10
        ? parsed.startedAt.slice(0, 16)
        : new Date().toISOString().slice(0, 16);

    if (parsed.type === "run") {
      return {
        type: "run",
        startedAt,
        location: typeof parsed.location === "string" ? parsed.location.slice(0, 120) : null,
        notes: typeof parsed.notes === "string" ? parsed.notes.slice(0, 2000) : null,
        distanceMiles: typeof parsed.distanceMiles === "number" ? parsed.distanceMiles : null,
        durationSeconds:
          typeof parsed.durationSeconds === "number"
            ? Math.round(parsed.durationSeconds)
            : null,
        runType: typeof parsed.runType === "string" ? parsed.runType.slice(0, 32) : null,
        company: typeof parsed.company === "string" ? parsed.company.slice(0, 80) : null,
        stretching:
          typeof parsed.stretching === "string" ? parsed.stretching.slice(0, 32) : null,
        stoppages: Array.isArray(parsed.stoppages)
          ? parsed.stoppages.filter((s): s is string => typeof s === "string").slice(0, 10)
          : [],
      };
    }

    if (parsed.type === "strength") {
      const exercisesRaw = Array.isArray(parsed.exercises) ? parsed.exercises : [];
      const exercises: StrengthExerciseInput[] = exercisesRaw
        .filter((e): e is Record<string, unknown> => typeof e === "object" && e !== null)
        .slice(0, 20)
        .map((e) => ({
          name: typeof e.name === "string" && e.name.trim() ? e.name.slice(0, 80) : "Exercise",
          section: (e.section === "warmup" || e.section === "cooldown"
            ? e.section
            : "main") as "warmup" | "main" | "cooldown",
          setupNotes: typeof e.setupNotes === "string" ? e.setupNotes.slice(0, 200) : null,
          restSeconds:
            typeof e.restSeconds === "number" && Number.isFinite(e.restSeconds) && e.restSeconds >= 0
              ? Math.round(e.restSeconds)
              : null,
          sets: Array.isArray(e.sets)
            ? (e.sets as unknown[])
                .filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null)
                .slice(0, 20)
                .map((s, i) => ({
                  setNumber: typeof s.setNumber === "number" ? s.setNumber : i + 1,
                  reps: typeof s.reps === "number" ? s.reps : 0,
                  weight: typeof s.weight === "number" ? s.weight : null,
                  weightUnit: typeof s.weightUnit === "string" ? s.weightUnit : "lb",
                  notes: typeof s.notes === "string" ? s.notes.slice(0, 200) : null,
                }))
            : [],
        }))
        .filter((e) => e.sets.length > 0);
      if (!exercises.length) return null;
      return {
        type: "strength",
        startedAt,
        location: typeof parsed.location === "string" ? parsed.location.slice(0, 120) : null,
        notes: typeof parsed.notes === "string" ? parsed.notes.slice(0, 2000) : null,
        exercises,
      };
    }

    return {
      type: "unknown",
      startedAt,
      notes: typeof parsed.notes === "string" ? parsed.notes.slice(0, 2000) : "",
    };
  } catch {
    return null;
  }
}

function parseSessionsJson(text: string): WeekSession[] | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as { sessions?: WeekSession[] };
    if (!Array.isArray(parsed.sessions) || !parsed.sessions.length) return null;
    return parsed.sessions
      .filter(
        (s) =>
          s &&
          typeof s.scheduledDate === "string" &&
          typeof s.title === "string" &&
          typeof s.activityType === "string",
      )
      .map((s) => ({
        scheduledDate: s.scheduledDate.slice(0, 10),
        title: String(s.title).slice(0, 120),
        activityType: String(s.activityType).slice(0, 32),
        detail: String(s.detail ?? "").slice(0, 2000),
      }));
  } catch {
    return null;
  }
}

export function listRecentLlmProposals(limit = 5) {
  const db = getDb();
  return db
    .select()
    .from(coachProposals)
    .where(eq(coachProposals.kind, "week_plan"))
    .orderBy(desc(coachProposals.id))
    .limit(limit)
    .all()
    .filter((p) => {
      try {
        const payload = JSON.parse(p.payloadJson) as { llm?: boolean };
        return Boolean(payload.llm);
      } catch {
        return false;
      }
    });
}
