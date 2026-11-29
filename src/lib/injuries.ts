import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { injuries } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import {
  normalizeBodyPart,
  residualRisksFrom,
  summarizeInjuryRisk,
  type InjuryRiskGroup,
} from "@/lib/injury-risk";

export function listInjuries(status?: string) {
  const db = getDb();
  const rows = db
    .select()
    .from(injuries)
    .orderBy(asc(injuries.status), desc(injuries.onsetDate), desc(injuries.id))
    .all();
  return status ? rows.filter((r) => r.status === status) : rows;
}

export function listOpenInjuries() {
  const db = getDb();
  return db
    .select()
    .from(injuries)
    .where(eq(injuries.status, "active"))
    .all()
    .concat(
      db.select().from(injuries).where(eq(injuries.status, "recovering")).all(),
    );
}

export function createInjury(input: {
  bodyPart: string;
  title: string;
  severity?: string;
  status?: string;
  onsetDate?: string | null;
  resolvedDate?: string | null;
  notes?: string | null;
  activityConstraints?: string | null;
}) {
  const db = getDb();
  const row = db
    .insert(injuries)
    .values({
      bodyPart: input.bodyPart.trim(),
      title: input.title.trim(),
      severity: input.severity ?? "moderate",
      status: input.status ?? "active",
      onsetDate: input.onsetDate || null,
      resolvedDate: input.resolvedDate || null,
      notes: input.notes?.trim() || null,
      activityConstraints: input.activityConstraints?.trim() || null,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "injury.create",
    entityType: "injury",
    entityId: String(row.id),
    summary: `Logged injury “${row.title}” (${row.bodyPart})`,
  });
  return row;
}

export function updateInjury(
  id: number,
  input: Partial<{
    bodyPart: string;
    title: string;
    severity: string;
    status: string;
    onsetDate: string | null;
    resolvedDate: string | null;
    notes: string | null;
    activityConstraints: string | null;
  }>,
) {
  const db = getDb();
  const patch: Record<string, unknown> = {
    updatedAt: sql`(datetime('now'))`,
  };
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined) patch[k] = typeof v === "string" ? v : v;
  }
  if (typeof input.title === "string") patch.title = input.title.trim();
  if (typeof input.bodyPart === "string") patch.bodyPart = input.bodyPart.trim();

  const row = db
    .update(injuries)
    .set(patch)
    .where(eq(injuries.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "injury.update",
      entityType: "injury",
      entityId: String(id),
      summary: `Updated injury “${row.title}” → ${row.status}`,
    });
  }
  return row;
}

export function injurySuggestionNotes() {
  const open = listOpenInjuries();
  // Prior closed episodes at the same site raise the stakes on an open injury,
  // so carry that count into the note text.
  const history = summarizeInjuryRisk(listInjuries());
  const priorByPart = new Map(
    history.map((g) => [g.key, g.episodes + g.agedOutEpisodes]),
  );

  return open.map((i) => {
    const priorEpisodes = priorByPart.get(normalizeBodyPart(i.bodyPart)) ?? 0;
    const historyBit = priorEpisodes
      ? ` — ${priorEpisodes} prior episode${priorEpisodes > 1 ? "s" : ""} at this site`
      : "";
    return {
      id: i.id,
      title: i.title,
      bodyPart: i.bodyPart,
      severity: i.severity,
      status: i.status,
      constraints: i.activityConstraints,
      priorEpisodes,
      blurb: `${i.bodyPart} — ${i.title} (${i.status}, ${i.severity})${
        i.activityConstraints ? `: ${i.activityConstraints}` : ""
      }${historyBit}`,
    };
  });
}

/**
 * Closed injuries that still carry meaningful re-aggravation risk. Advisory
 * only — these shape suggestion text and never edit a plan.
 */
export function residualInjuryRisks(): InjuryRiskGroup[] {
  return residualRisksFrom(listInjuries());
}

/** Risk lookup for every body part with history, keyed by normalized part. */
export function injuryRiskByBodyPart() {
  return new Map(summarizeInjuryRisk(listInjuries()).map((g) => [g.key, g]));
}
