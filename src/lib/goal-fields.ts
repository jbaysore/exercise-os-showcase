import type { GoalKind } from "@/lib/db/schema";

export type GoalFieldOption = { value: string; label: string };

export type GoalFieldDef = {
  key: string;
  label: string;
  placeholder?: string;
  inputType?: "text" | "number" | "date" | "select";
  /** Choices for a select field. */
  options?: GoalFieldOption[];
  /**
   * Marks this field as the unit for another field's key. Unit fields render
   * beside their owner rather than on their own row, and are summarized as a
   * suffix on the owner's value.
   */
  unitFor?: string;
};

/**
 * Stored values are the short codes, so a summary can append them directly.
 * Miles lead because that is the common case here; metric and yards cover
 * track, road, and pool distances.
 */
export const distanceUnitOptions: GoalFieldOption[] = [
  { value: "mi", label: "Miles (mi)" },
  { value: "km", label: "Kilometers (km)" },
  { value: "m", label: "Meters (m)" },
  { value: "yd", label: "Yards (yd)" },
];

/** Codes match what strength goals already stored as free text ("lb", "kg"). */
export const weightUnitOptions: GoalFieldOption[] = [
  { value: "lb", label: "Pounds (lb)" },
  { value: "kg", label: "Kilograms (kg)" },
];

export const goalKindFieldSchemas: Record<GoalKind, GoalFieldDef[]> = {
  race: [
    { key: "raceName", label: "Race name", placeholder: "City Marathon" },
    {
      key: "distance",
      label: "Distance",
      placeholder: "26.2",
      inputType: "number",
    },
    {
      key: "distanceUnit",
      label: "Distance unit",
      inputType: "select",
      options: distanceUnitOptions,
      unitFor: "distance",
    },
    { key: "targetTime", label: "Target time", placeholder: "3:30:00" },
    { key: "surface", label: "Surface", placeholder: "road / trail" },
  ],
  strength: [
    { key: "lift", label: "Primary lift", placeholder: "Back squat" },
    {
      key: "targetWeight",
      label: "Target weight",
      placeholder: "225",
      inputType: "number",
    },
    {
      key: "unit",
      label: "Weight unit",
      inputType: "select",
      options: weightUnitOptions,
      unitFor: "targetWeight",
    },
    { key: "targetReps", label: "Target reps", placeholder: "5", inputType: "number" },
  ],
  consistency: [
    {
      key: "sessionsPerWeek",
      label: "Sessions / week",
      placeholder: "3",
      inputType: "number",
    },
    { key: "activityFocus", label: "Activity focus", placeholder: "run + strength" },
    { key: "minDurationMin", label: "Min duration (min)", inputType: "number" },
  ],
  body_comp: [
    {
      key: "targetBodyFatPct",
      label: "Target body fat %",
      inputType: "number",
    },
    {
      key: "targetWeight",
      label: "Target weight",
      placeholder: "180",
      inputType: "number",
    },
    {
      key: "targetWeightUnit",
      label: "Weight unit",
      inputType: "select",
      options: weightUnitOptions,
      unitFor: "targetWeight",
    },
    { key: "method", label: "Tracking method", placeholder: "DEXA / scale" },
  ],
  rehab: [
    { key: "bodyPart", label: "Body part", placeholder: "Left knee" },
    { key: "protocolNotes", label: "Protocol notes", placeholder: "PT exercises…" },
    { key: "clearance", label: "Clearance criteria", placeholder: "Pain-free jog 20 min" },
  ],
  maintenance: [
    { key: "focusNotes", label: "Focus", placeholder: "Stay healthy, 3x week" },
    { key: "ceilingLoad", label: "Load ceiling notes", placeholder: "No doubles" },
  ],
  sport: [
    { key: "sportName", label: "Sport", placeholder: "Soccer" },
    { key: "level", label: "Level", placeholder: "recreational / competitive" },
    { key: "seasonNotes", label: "Season notes" },
  ],
  skill: [
    { key: "skillName", label: "Skill", placeholder: "Pull-up" },
    { key: "milestone", label: "Milestone", placeholder: "5 strict reps" },
  ],
  other: [
    { key: "target", label: "Target" },
    { key: "metric", label: "Metric" },
  ],
};

export function fieldsForKind(kind: GoalKind): GoalFieldDef[] {
  return goalKindFieldSchemas[kind] ?? goalKindFieldSchemas.other;
}

/** The unit field paired with `key`, if the kind defines one. */
export function unitFieldFor(defs: GoalFieldDef[], key: string) {
  return defs.find((d) => d.unitFor === key);
}

/** Fields that get their own row — unit fields render beside their owner. */
export function primaryFields(defs: GoalFieldDef[]) {
  return defs.filter((d) => !d.unitFor);
}

/**
 * Drop a unit whose owning field was left blank, so an untouched distance
 * cannot leave a stray "mi" behind on the goal.
 */
export function dropOrphanedUnits(
  defs: GoalFieldDef[],
  fields: Record<string, unknown>,
) {
  for (const def of defs) {
    if (!def.unitFor) continue;
    const owner = fields[def.unitFor];
    if (owner == null || String(owner).trim() === "") {
      delete fields[def.key];
    }
  }
  return fields;
}

/**
 * Label for a goal target tier: "A" for the primary target, then B, C, …
 * falling back to a number past Z. Lives here so client components can use it
 * without pulling in the database layer.
 */
export function tierLabel(tier: number) {
  return tier >= 0 && tier < 26
    ? String.fromCharCode(65 + tier)
    : String(tier + 1);
}
