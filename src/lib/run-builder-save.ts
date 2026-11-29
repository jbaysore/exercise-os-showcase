import { assertDateInWeek } from "@/lib/plan-block";
import { startOfWeekMonday } from "@/lib/daily-window";
import { createPlanSession, getPlan, getPlanSession, updatePlanSession } from "@/lib/plans";
import { mergePrescription } from "@/lib/prescription";
import { runDraftToPrescription, validateRunDraft, type RunBuilderDraft, type RunBuilderErrors } from "@/lib/run-builder";

/** Save through the ordinary audited plan accessors; never recreate an edited session. */
export function saveGuidedRunSession(input: {
  planId: number; id?: number | null; weekStart: string; scheduledDate: string | null;
  title: string; notes: string | null; draft: RunBuilderDraft;
}): { id?: number; errors?: RunBuilderErrors } {
  const errors = validateRunDraft(input.draft);
  if (!input.title.trim()) errors.title = "Enter a title.";
  if (!getPlan(input.planId)) errors.plan = "Plan not found.";
  const session = input.id != null ? getPlanSession(input.id) : null;
  if (input.id != null && (!session || session.planId !== input.planId || session.activityType !== "run" || session.progressCheckId)) errors.plan = "This run is no longer available in this plan.";
  const weekStart = session?.weekStart ?? input.weekStart;
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart) || startOfWeekMonday(weekStart) !== weekStart) throw new Error("Invalid week");
    if (input.scheduledDate) assertDateInWeek(input.scheduledDate, weekStart);
  } catch { errors.scheduledDate = "Choose a day in the selected week, or Anytime."; }
  if (Object.keys(errors).length) return { errors };
  let existing: Record<string, unknown> = {};
  if (session) { try { existing = JSON.parse(session.detailJson); } catch { /* Keep a malformed legacy detail recoverable. */ } }
  const detail = mergePrescription(existing, runDraftToPrescription(input.draft));
  const common = { title: input.title.trim(), scheduledDate: input.scheduledDate, notes: input.notes?.trim() || null, detail };
  const row = session ? updatePlanSession(session.id, common) : createPlanSession({ ...common, planId: input.planId, weekStart, activityType: "run" });
  return { id: row?.id };
}
