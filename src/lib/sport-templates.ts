/**
 * Optional sport-specific templates for "other" workouts — richer than a bare
 * free-text activity name, without a dedicated table per sport.
 */
export type SportTemplate = {
  id: string;
  label: string;
  activityName: string;
  intensity: string;
  defaultDurationMinutes?: number;
  promptFields: string[]; // freeform prompts merged into the detail text
};

export const sportTemplates: SportTemplate[] = [
  {
    id: "basketball",
    label: "Basketball",
    activityName: "Basketball",
    intensity: "hard",
    defaultDurationMinutes: 60,
    promptFields: ["Opponent / pickup group", "Score / result", "Position played"],
  },
  {
    id: "soccer",
    label: "Soccer",
    activityName: "Soccer",
    intensity: "hard",
    defaultDurationMinutes: 90,
    promptFields: ["Opponent", "Score / result", "Position played"],
  },
  {
    id: "tennis",
    label: "Tennis",
    activityName: "Tennis",
    intensity: "moderate",
    defaultDurationMinutes: 60,
    promptFields: ["Opponent", "Sets / score"],
  },
  {
    id: "golf",
    label: "Golf",
    activityName: "Golf",
    intensity: "easy",
    defaultDurationMinutes: 240,
    promptFields: ["Course", "Score"],
  },
  {
    id: "climbing",
    label: "Climbing",
    activityName: "Climbing",
    intensity: "moderate",
    defaultDurationMinutes: 90,
    promptFields: ["Gym / crag", "Grades sent"],
  },
  {
    id: "swimming",
    label: "Swimming",
    activityName: "Swimming",
    intensity: "moderate",
    defaultDurationMinutes: 45,
    promptFields: ["Pool / open water", "Distance"],
  },
  {
    id: "skiing",
    label: "Skiing / snowboarding",
    activityName: "Skiing",
    intensity: "moderate",
    defaultDurationMinutes: 180,
    promptFields: ["Resort", "Runs / vertical"],
  },
  {
    id: "pt",
    label: "PT / rehab circuit",
    activityName: "PT circuit",
    intensity: "easy",
    defaultDurationMinutes: 30,
    promptFields: ["Protocol", "Pain response"],
  },
];

export function getSportTemplate(id: string) {
  return sportTemplates.find((t) => t.id === id) ?? null;
}
