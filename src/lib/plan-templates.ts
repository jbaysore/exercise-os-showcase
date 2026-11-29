/**
 * Week templates — one definition for the coach and the plan UI.
 *
 * Built-ins are the per-goal-kind outlines that used to live only inside
 * coach proposals. Saved templates are user-named weeks stored in
 * plan_templates / plan_template_sessions.
 */

import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  planSessions,
  planTemplateSessions,
  planTemplates,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { addDays, startOfWeekMonday } from "@/lib/daily-window";
import { mixSlotDayOffset } from "@/lib/plan-block";
import { createPlanSession } from "@/lib/plans";

export type WeekTemplateSession = {
  offset: number;
  title: string;
  activityType: string;
  detail: string;
};

export const builtInWeekTemplateKinds = [
  "race",
  "strength",
  "body_comp",
  "consistency",
  "rehab",
  "maintenance",
  "sport",
  "skill",
] as const;

export type BuiltInWeekTemplateKind =
  (typeof builtInWeekTemplateKinds)[number];

export const builtInWeekTemplates: Record<
  BuiltInWeekTemplateKind,
  WeekTemplateSession[]
> = {
  race: [
    { offset: 0, title: "Easy run", activityType: "run", detail: "Easy 4–6 mi; conversational pace" },
    { offset: 1, title: "Strength / mobility", activityType: "strength", detail: "Full body, keep legs fresh" },
    { offset: 2, title: "Quality run", activityType: "run", detail: "Tempo or threshold block + warm-up/cool-down" },
    { offset: 4, title: "Easy run", activityType: "run", detail: "Easy aerobic; optional strides" },
    { offset: 6, title: "Long run", activityType: "run", detail: "Long easy run; fuel as practiced" },
  ],
  strength: [
    { offset: 0, title: "Lower strength", activityType: "strength", detail: "Squat pattern + hinge + accessories" },
    { offset: 2, title: "Upper strength", activityType: "strength", detail: "Press + pull + arms" },
    { offset: 4, title: "Full body", activityType: "strength", detail: "Compounds, moderate volume" },
    { offset: 5, title: "Easy cardio", activityType: "run", detail: "Optional easy 20–40 min" },
  ],
  body_comp: [
    { offset: 0, title: "Strength", activityType: "strength", detail: "Full body compounds" },
    { offset: 1, title: "Zone 2 cardio", activityType: "run", detail: "30–50 min easy" },
    { offset: 3, title: "Strength", activityType: "strength", detail: "Full body" },
    { offset: 4, title: "Zone 2 cardio", activityType: "run", detail: "30–50 min easy" },
    { offset: 6, title: "Longer easy cardio", activityType: "run", detail: "45–70 min easy" },
  ],
  consistency: [
    { offset: 0, title: "Movement day", activityType: "run", detail: "Any 20+ min activity" },
    { offset: 2, title: "Movement day", activityType: "strength", detail: "Short strength circuit" },
    { offset: 4, title: "Movement day", activityType: "run", detail: "Any 20+ min activity" },
  ],
  rehab: [
    { offset: 0, title: "Rehab / PT work", activityType: "other", detail: "Protocol exercises; stop if pain increases" },
    { offset: 2, title: "Rehab / PT work", activityType: "other", detail: "Protocol exercises" },
    { offset: 4, title: "Rehab / PT work", activityType: "other", detail: "Protocol exercises" },
  ],
  maintenance: [
    { offset: 1, title: "Easy run", activityType: "run", detail: "Keep the engine topped off" },
    { offset: 3, title: "Strength", activityType: "strength", detail: "Full body maintenance" },
    { offset: 5, title: "Easy run or sport", activityType: "run", detail: "Enjoyable aerobic work" },
  ],
  sport: [
    { offset: 0, title: "Skill / practice", activityType: "other", detail: "Sport-specific practice block" },
    { offset: 2, title: "Conditioning", activityType: "run", detail: "Supportive conditioning; keep it specific" },
    { offset: 4, title: "Strength support", activityType: "strength", detail: "Injury-preventive strength" },
    { offset: 6, title: "Game / scrimmage or long practice", activityType: "other", detail: "Primary sport day" },
  ],
  skill: [
    { offset: 0, title: "Skill session", activityType: "other", detail: "Focused technique work" },
    { offset: 2, title: "Skill session", activityType: "other", detail: "Focused technique work" },
    { offset: 4, title: "Light strength / mobility", activityType: "mobility", detail: "Support recovery and range" },
  ],
};

export function weekTemplateForKind(kind: string): WeekTemplateSession[] {
  if (kind in builtInWeekTemplates) {
    return builtInWeekTemplates[kind as BuiltInWeekTemplateKind];
  }
  return builtInWeekTemplates.maintenance;
}

export function materializeWeekTemplate(
  sessions: WeekTemplateSession[],
  weekStart: string,
) {
  return sessions.map((t) => ({
    scheduledDate: addDays(weekStart, t.offset),
    title: t.title,
    activityType: t.activityType,
    detail: t.detail,
  }));
}

export function listSavedPlanTemplates() {
  return getDb()
    .select()
    .from(planTemplates)
    .orderBy(asc(planTemplates.name))
    .all();
}

export function getSavedPlanTemplate(id: number) {
  const db = getDb();
  const template = db
    .select()
    .from(planTemplates)
    .where(eq(planTemplates.id, id))
    .get();
  if (!template) return null;
  const sessions = db
    .select()
    .from(planTemplateSessions)
    .where(eq(planTemplateSessions.templateId, id))
    .orderBy(asc(planTemplateSessions.sortOrder), asc(planTemplateSessions.dayOffset))
    .all();
  return { ...template, sessions };
}

/** Snapshot a plan week into a named reusable template. */
export function saveWeekAsTemplate(input: {
  planId: number;
  weekStart: string;
  name: string;
  notes?: string | null;
}) {
  const weekStart = startOfWeekMonday(input.weekStart);
  const db = getDb();
  const source = db
    .select()
    .from(planSessions)
    .where(and(eq(planSessions.planId, input.planId), eq(planSessions.weekStart, weekStart)))
    .orderBy(asc(planSessions.scheduledDate), asc(planSessions.sortOrder))
    .all()
    // Retests belong to the check, not a reusable training week.
    .filter((s) => !s.progressCheckId);

  if (!source.length) {
    throw new Error("That week has no training sessions to save");
  }

  const template = db
    .insert(planTemplates)
    .values({
      name: input.name.trim(),
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();

  db.insert(planTemplateSessions)
    .values(
      source.map((s, index) => {
        const dayOffset = s.scheduledDate
          ? Math.round(
              (new Date(`${s.scheduledDate}T12:00:00`).getTime() -
                new Date(`${weekStart}T12:00:00`).getTime()) /
                86_400_000,
            )
          : null;
        return {
          templateId: template.id,
          dayOffset,
          title: s.title,
          activityType: s.activityType,
          detailJson: s.detailJson,
          notes: s.notes,
          phase: s.phase,
          sortOrder: index,
        };
      }),
    )
    .run();

  recordAuditEvent({
    action: "plan_template.create",
    entityType: "plan_template",
    entityId: String(template.id),
    summary: `Saved week of ${weekStart} as template “${template.name}” (${source.length} sessions)`,
  });
  return template;
}

/** Apply a built-in or saved template onto a plan, anchored at weekStart. */
export function applyTemplateToPlan(input: {
  planId: number;
  weekStart: string;
  builtInKind?: string | null;
  savedTemplateId?: number | null;
  /** When true, ignore day offsets and add every session as unplaced. */
  unplaced?: boolean;
}) {
  const weekStart = startOfWeekMonday(input.weekStart);
  let created = 0;

  if (input.savedTemplateId != null) {
    const saved = getSavedPlanTemplate(input.savedTemplateId);
    if (!saved) throw new Error("Template not found");
    for (const session of saved.sessions) {
      let detail: Record<string, unknown> = {};
      try {
        detail = JSON.parse(session.detailJson) as Record<string, unknown>;
      } catch {
        detail = { prescription: session.detailJson };
      }
      const asUnplaced = Boolean(input.unplaced || session.dayOffset == null);
      createPlanSession({
        planId: input.planId,
        scheduledDate: asUnplaced
          ? null
          : addDays(weekStart, session.dayOffset ?? 0),
        weekStart: asUnplaced ? weekStart : undefined,
        title: session.title,
        activityType: session.activityType,
        detail,
        notes: session.notes,
        phase: session.phase,
        sortOrder: session.sortOrder,
      });
      created += 1;
    }
    recordAuditEvent({
      action: "plan_template.apply",
      entityType: "plan",
      entityId: String(input.planId),
      summary: `Applied template “${saved.name}” to week of ${weekStart} (${created} sessions)`,
    });
    return created;
  }

  const kind = input.builtInKind || "maintenance";
  const sessions = materializeWeekTemplate(weekTemplateForKind(kind), weekStart);
  for (const session of sessions) {
    createPlanSession({
      planId: input.planId,
      scheduledDate: input.unplaced ? null : session.scheduledDate,
      weekStart: input.unplaced ? weekStart : undefined,
      title: session.title,
      activityType: session.activityType,
      detail: { prescription: session.detail },
    });
    created += 1;
  }
  recordAuditEvent({
    action: "plan_template.apply",
    entityType: "plan",
    entityId: String(input.planId),
    summary: `Applied built-in “${kind}” template to week of ${weekStart} (${created} sessions)`,
  });
  return created;
}

/** Save a weekly mix as a reusable template, including any weekdays. */
export function saveMixAsTemplate(input: {
  name: string;
  slots: {
    title: string;
    activityType: string;
    detail?: Record<string, unknown>;
    notes?: string | null;
    phase?: string | null;
    dayOffset?: number | null;
  }[];
  notes?: string | null;
}) {
  if (!input.name.trim()) throw new Error("A template needs a name");
  const slots = input.slots.filter((s) => s.title.trim());
  if (!slots.length) throw new Error("A mix needs at least one session");

  const db = getDb();
  const template = db
    .insert(planTemplates)
    .values({
      name: input.name.trim(),
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();

  db.insert(planTemplateSessions)
    .values(
      slots.map((slot, index) => ({
        templateId: template.id,
        dayOffset: mixSlotDayOffset(slot.dayOffset),
        title: slot.title.trim(),
        activityType: slot.activityType || "other",
        detailJson: JSON.stringify(slot.detail ?? {}),
        notes: slot.notes?.trim() || null,
        phase: slot.phase?.trim() || null,
        sortOrder: index,
      })),
    )
    .run();

  const placed = slots.filter((slot) => mixSlotDayOffset(slot.dayOffset) != null)
    .length;
  recordAuditEvent({
    action: "plan_template.create",
    entityType: "plan_template",
    entityId: String(template.id),
    summary: `Saved mix “${template.name}” (${slots.length} sessions${placed ? `, ${placed} on a weekday` : ""})`,
  });
  return template;
}
