import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { workoutDrafts } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import {
  createRunWorkout,
  createStrengthWorkout,
  type StrengthExerciseInput,
} from "@/lib/workouts";
import { parseEnglishWorkoutWithLlm } from "@/lib/llm-coach";

export type ProposedRun = {
  type: "run";
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  distanceMiles?: number | null;
  durationSeconds?: number | null;
  runType?: string | null;
  company?: string | null;
  stretching?: string | null;
  stoppages?: string[];
};

export type ProposedStrength = {
  type: "strength";
  startedAt: string;
  location?: string | null;
  notes?: string | null;
  exercises: StrengthExerciseInput[];
};

export type ProposedWorkout = ProposedRun | ProposedStrength | { type: "unknown"; startedAt: string; notes: string };

/**
 * Best-effort English → structured draft. User must review before commit.
 */
export function parseEnglishWorkout(text: string): {
  proposed: ProposedWorkout;
  parserNotes: string[];
} {
  const notes: string[] = [];
  const startedAt = extractDateTime(text) ?? new Date().toISOString().slice(0, 16);
  const location = extractLocation(text);

  const looksRun =
    /\b(ran|run|jogged|jog|miles?|km|tempo|threshold|long run)\b/i.test(text);
  const looksStrength =
    /\b(squat|bench|deadlift|press|sets?|reps?|lifted|gym|ohp|rdl|pull-?ups?|push-?ups?)\b/i.test(
      text,
    );

  if (looksRun && !looksStrength) {
    const distanceMiles = extractMiles(text);
    const durationSeconds = extractDurationSeconds(text);
    const runType = guessRunType(text);
    if (!distanceMiles) notes.push("Could not find distance — fill in during review.");
    if (!durationSeconds) notes.push("Could not find duration — fill in during review.");
    return {
      proposed: {
        type: "run",
        startedAt,
        location,
        notes: text.trim(),
        distanceMiles,
        durationSeconds,
        runType,
        company: extractCompany(text),
        stretching: /\bstretch/i.test(text) ? "yes" : null,
        stoppages: extractStoppages(text),
      },
      parserNotes: notes,
    };
  }

  if (looksStrength) {
    const exercises = extractStrengthExercises(text);
    if (!exercises.length) {
      notes.push("Could not parse exercises clearly — edit the draft JSON or rephrase.");
      exercises.push({
        name: "Session (unparsed)",
        setupNotes: text.trim(),
        section: "main",
        sets: [{ setNumber: 1, reps: 0, weight: null, notes: "review required" }],
      });
    }
    return {
      proposed: {
        type: "strength",
        startedAt,
        location,
        notes: text.trim(),
        exercises,
      },
      parserNotes: notes,
    };
  }

  notes.push("Could not tell run vs strength — marked unknown.");
  return {
    proposed: {
      type: "unknown",
      startedAt,
      notes: text.trim(),
    },
    parserNotes: notes,
  };
}

/**
 * Best-effort English → structured draft, review-before-commit either way.
 * Tries an LLM (when OPENAI_API_KEY / ANTHROPIC_API_KEY is set) first for a
 * more capable parse, and falls back to the deterministic heuristic parser
 * above on missing keys, request failure, or unparseable output.
 */
export async function createWorkoutDraft(sourceText: string) {
  let proposed: ProposedWorkout;
  let parserNotes: string[];

  const llmResult = await parseEnglishWorkoutWithLlm(sourceText);
  if (llmResult) {
    proposed = llmResult.proposed;
    parserNotes = llmResult.parserNotes;
  } else {
    const heuristic = parseEnglishWorkout(sourceText);
    proposed = heuristic.proposed;
    parserNotes = heuristic.parserNotes;
  }

  const db = getDb();
  const row = db
    .insert(workoutDrafts)
    .values({
      sourceText: sourceText.trim(),
      proposedType: proposed.type === "unknown" ? "unknown" : proposed.type,
      proposedJson: JSON.stringify(proposed),
      status: "pending",
      parserNotes: parserNotes.join(" ") || null,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "nl_draft.create",
    entityType: "workout_draft",
    entityId: String(row.id),
    summary: `Created NL workout draft #${row.id} (${row.proposedType})`,
  });
  return row;
}

export function listPendingDrafts() {
  const db = getDb();
  return db
    .select()
    .from(workoutDrafts)
    .where(eq(workoutDrafts.status, "pending"))
    .orderBy(desc(workoutDrafts.id))
    .all();
}

export function getDraft(id: number) {
  const db = getDb();
  return db.select().from(workoutDrafts).where(eq(workoutDrafts.id, id)).get();
}

export function updateDraftProposed(id: number, proposedJson: string, proposedType: string) {
  const db = getDb();
  return db
    .update(workoutDrafts)
    .set({
      proposedJson,
      proposedType: proposedType as "strength" | "run" | "unknown",
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(workoutDrafts.id, id))
    .returning()
    .get();
}

export function discardDraft(id: number) {
  const db = getDb();
  const row = db
    .update(workoutDrafts)
    .set({ status: "discarded", updatedAt: sql`(datetime('now'))` })
    .where(eq(workoutDrafts.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "nl_draft.discard",
      entityType: "workout_draft",
      entityId: String(id),
      summary: `Discarded NL draft #${id}`,
    });
  }
  return row;
}

export function commitDraft(id: number, proposedJson?: string) {
  const db = getDb();
  const draft = getDraft(id);
  if (!draft || draft.status !== "pending") {
    throw new Error("Draft not found or not pending");
  }
  const raw = proposedJson ?? draft.proposedJson;
  const proposed = JSON.parse(raw) as ProposedWorkout;

  let workoutId: number | null = null;
  if (proposed.type === "run") {
    const bundle = createRunWorkout({
      startedAt: proposed.startedAt,
      location: proposed.location,
      notes: proposed.notes,
      source: "nl_description",
      run: {
        distanceMiles: proposed.distanceMiles,
        durationSeconds: proposed.durationSeconds,
        runType: proposed.runType,
        company: proposed.company,
        stretching: proposed.stretching,
        stoppages: proposed.stoppages ?? [],
      },
    });
    workoutId = bundle?.workout.id ?? null;
  } else if (proposed.type === "strength") {
    const bundle = createStrengthWorkout({
      startedAt: proposed.startedAt,
      location: proposed.location,
      notes: proposed.notes,
      source: "nl_description",
      exercises: proposed.exercises,
    });
    workoutId = bundle?.workout.id ?? null;
  } else {
    throw new Error("Cannot commit unknown draft — set type to run or strength in the JSON");
  }

  const row = db
    .update(workoutDrafts)
    .set({
      status: "committed",
      proposedJson: raw,
      workoutId,
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(workoutDrafts.id, id))
    .returning()
    .get();

  recordAuditEvent({
    action: "nl_draft.commit",
    entityType: "workout_draft",
    entityId: String(id),
    summary: `Committed NL draft #${id} → workout #${workoutId}`,
    metadataJson: JSON.stringify({ workoutId }),
  });

  return row;
}

function extractDateTime(text: string) {
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?/);
  if (iso) {
    return iso[2] ? `${iso[1]}T${iso[2].padStart(5, "0")}` : `${iso[1]}T12:00`;
  }
  return null;
}

function extractLocation(text: string) {
  const m = text.match(/\bat\s+([A-Z][\w\s.&'-]{2,40})/);
  return m ? m[1].trim() : null;
}

function extractMiles(text: string) {
  const mi = text.match(/(\d+(?:\.\d+)?)\s*(?:mi|miles?)\b/i);
  if (mi) return Number(mi[1]);
  const km = text.match(/(\d+(?:\.\d+)?)\s*km\b/i);
  if (km) return Number(km[1]) * 0.621371;
  return null;
}

function extractDurationSeconds(text: string) {
  const hm = text.match(/(\d+)\s*(?:h|hr|hours?)\s*(\d+)?\s*(?:m|min)?/i);
  if (hm) return Number(hm[1]) * 3600 + Number(hm[2] ?? 0) * 60;
  const min = text.match(/in\s+(\d+)\s*(?:min|minutes?)\b/i) || text.match(/(\d+)\s*(?:min|minutes?)\b/i);
  if (min) return Number(min[1]) * 60;
  return null;
}

function guessRunType(text: string) {
  const t = text.toLowerCase();
  if (t.includes("threshold") || t.includes("tempo")) return "threshold";
  if (t.includes("long")) return "long";
  if (t.includes("interval")) return "interval";
  if (t.includes("easy")) return "easy";
  if (t.includes("race")) return "race";
  return "other";
}

function extractCompany(text: string) {
  const m = text.match(/\bwith\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/);
  return m ? m[1] : null;
}

function extractStoppages(text: string) {
  if (/\bno\s+stops?\b/i.test(text)) return [];
  const m = text.match(/\bstopped?\b[^.]*\./i);
  return m ? [m[0].trim()] : [];
}

function extractStrengthExercises(text: string): StrengthExerciseInput[] {
  const exercises: StrengthExerciseInput[] = [];
  // e.g. "Back squat 5x5 @ 185" or "Bench: 8,8,6 at 135"
  const pattern =
    /([A-Za-z][A-Za-z0-9\s\-\/]{1,40}?)\s+(\d+)\s*[x×]\s*(\d+)(?:\s*@\s*(\d+(?:\.\d+)?))?/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const name = match[1].trim();
    const setsCount = Number(match[2]);
    const reps = Number(match[3]);
    const weight = match[4] ? Number(match[4]) : null;
    const sets = Array.from({ length: Math.min(setsCount, 20) }, (_, i) => ({
      setNumber: i + 1,
      reps,
      weight,
      weightUnit: "lb",
      notes: null as string | null,
    }));
    exercises.push({ name, section: "main", sets });
  }

  const colonPattern =
    /([A-Za-z][A-Za-z0-9\s\-\/]{1,40}?):\s*([\d,\s]+)(?:\s*(?:@|at)\s*(\d+(?:\.\d+)?))?/gi;
  while ((match = colonPattern.exec(text)) !== null) {
    const name = match[1].trim();
    if (exercises.some((e) => e.name.toLowerCase() === name.toLowerCase())) continue;
    const repsList = match[2]
      .split(/[,\s]+/)
      .map((r) => Number(r))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (!repsList.length) continue;
    const weight = match[3] ? Number(match[3]) : null;
    exercises.push({
      name,
      section: "main",
      sets: repsList.map((reps, i) => ({
        setNumber: i + 1,
        reps,
        weight,
        weightUnit: "lb",
        notes: null,
      })),
    });
  }

  return exercises;
}
