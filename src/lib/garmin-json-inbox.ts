import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { recordAuditEvent } from "@/lib/audit";
import { getDb, getSqliteConnection } from "@/lib/db";
import { garminJsonInbox } from "@/lib/db/schema";
import {
  garminActivityStartTime,
  importGarminActivityList,
  importGarminDailiesList,
  type GarminActivityPayload,
  type GarminDailyPayload,
} from "@/lib/garmin";
import {
  importSleepList,
  type SleepImportPayload,
} from "@/lib/sleep";
import {
  importHeartRateSamples,
  type HeartRateSampleInput,
} from "@/lib/heart-rate";
import { writeImportDiagnostic } from "@/lib/import-diagnostics";
import { GARMIN_DIRECT_FILE_MAX_BYTES } from "@/lib/import-upload-guardrails";

export const GARMIN_JSON_MAX_FILE_BYTES = GARMIN_DIRECT_FILE_MAX_BYTES;

export type GarminJsonTarget =
  | "activities"
  | "daily_metrics"
  | "sleep"
  | "heart_rate";

export type GarminJsonClassification =
  | "activities"
  | "daily_metrics"
  | "sleep"
  | "heart_rate"
  | "mixed"
  | "administrative"
  | "unknown";

export type GarminJsonRecommendation = "use" | "discard" | "review";

type JsonObject = Record<string, unknown>;

type GarminJsonAnalysis = {
  classification: GarminJsonClassification;
  confidence: number;
  recommendation: GarminJsonRecommendation;
  summary: string;
  targets: GarminJsonTarget[];
  detectedRecordCount: number;
  activities: GarminActivityPayload[];
  dailies: GarminDailyPayload[];
  sleeps: SleepImportPayload[];
  heartRates: HeartRateSampleInput[];
};

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizedKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function objectKeyMap(record: JsonObject) {
  const result = new Map<string, string>();
  for (const key of Object.keys(record)) result.set(normalizedKey(key), key);
  return result;
}

function ownValue(record: JsonObject, keys: Map<string, string>, name: string) {
  const key = keys.get(normalizedKey(name));
  return key ? record[key] : undefined;
}

function hasAny(keys: Map<string, string>, names: string[]) {
  return names.some((name) => keys.has(normalizedKey(name)));
}

function walkObjects(root: unknown) {
  const maxObjects = 250_000;
  const maxQueuedValues = 250_000;
  const records: JsonObject[] = [];
  const seen = new Set<object>();
  const stack: Array<{ value: unknown; depth: number }> = [
    { value: root, depth: 0 },
  ];

  while (stack.length && records.length < maxObjects) {
    const current = stack.pop();
    if (!current || current.depth > 20) continue;
    const { value, depth } = current;
    if (typeof value !== "object" || value === null || seen.has(value)) continue;
    seen.add(value);

    if (Array.isArray(value)) {
      const capacity = Math.max(0, maxQueuedValues - stack.length);
      for (
        let index = Math.min(value.length, capacity) - 1;
        index >= 0;
        index -= 1
      ) {
        stack.push({ value: value[index], depth: depth + 1 });
      }
      continue;
    }

    records.push(value as JsonObject);
    for (const child of Object.values(value)) {
      if (
        stack.length < maxQueuedValues &&
        typeof child === "object" &&
        child !== null
      ) {
        stack.push({ value: child, depth: depth + 1 });
      }
    }
  }
  return records;
}

function numeric(value: unknown) {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : null;
}

function timestamp(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const millis = value < 10_000_000_000 ? value * 1000 : value;
    const parsed = new Date(millis);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  if (typeof value !== "string" || !value.trim()) return null;
  const numericValue = Number(value);
  if (/^\d{10,13}$/.test(value) && Number.isFinite(numericValue)) {
    return timestamp(numericValue);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function dateValue(record: JsonObject, keys: Map<string, string>) {
  const value =
    ownValue(record, keys, "calendarDate") ??
    ownValue(record, keys, "date") ??
    ownValue(record, keys, "nightOf");
  return typeof value === "string" ? value : undefined;
}

function hasValidActivityStart(
  record: JsonObject,
  keys: Map<string, string>,
) {
  return Boolean(
    garminActivityStartTime(
      ownValue(record, keys, "startTimeLocal"),
      ownValue(record, keys, "startTimeGMT"),
    ),
  );
}

function activityPayload(
  record: JsonObject,
  keys: Map<string, string>,
): GarminActivityPayload {
  return {
    ...record,
    activityId: String(ownValue(record, keys, "activityId")),
    activityName: String(
      ownValue(record, keys, "activityName") ??
        ownValue(record, keys, "name") ??
        "",
    ),
    activityType:
      (ownValue(record, keys, "activityType") as
        | string
        | { typeKey?: string; typeId?: number }
        | undefined) ??
      (ownValue(record, keys, "activityTypeKey") as string | undefined),
    startTimeLocal: ownValue(record, keys, "startTimeLocal") as
      | string
      | undefined,
    startTimeGMT: ownValue(record, keys, "startTimeGMT") as
      | string
      | undefined,
    distance: numeric(ownValue(record, keys, "distance")) ?? undefined,
    duration: numeric(ownValue(record, keys, "duration")) ?? undefined,
    elapsedDuration:
      numeric(ownValue(record, keys, "elapsedDuration")) ?? undefined,
    movingDuration:
      numeric(ownValue(record, keys, "movingDuration")) ?? undefined,
  };
}

function dailyPayload(
  record: JsonObject,
  keys: Map<string, string>,
): GarminDailyPayload {
  return {
    ...record,
    calendarDate: dateValue(record, keys),
    totalSteps:
      numeric(ownValue(record, keys, "totalSteps")) ??
      numeric(ownValue(record, keys, "steps")) ??
      undefined,
    restingHeartRate:
      numeric(ownValue(record, keys, "restingHeartRate")) ??
      numeric(ownValue(record, keys, "restingHr")) ??
      undefined,
    maxHeartRate:
      numeric(ownValue(record, keys, "maxHeartRate")) ??
      numeric(ownValue(record, keys, "maxHr")) ??
      undefined,
    averageStressLevel:
      numeric(ownValue(record, keys, "averageStressLevel")) ?? undefined,
    bodyBatteryHighestValue:
      numeric(ownValue(record, keys, "bodyBatteryHighestValue")) ?? undefined,
    bodyBatteryLowestValue:
      numeric(ownValue(record, keys, "bodyBatteryLowestValue")) ?? undefined,
    sleepTimeSeconds:
      numeric(ownValue(record, keys, "sleepTimeSeconds")) ?? undefined,
    totalKilocalories:
      numeric(ownValue(record, keys, "totalKilocalories")) ?? undefined,
  };
}

function sleepPayload(
  record: JsonObject,
  keys: Map<string, string>,
): SleepImportPayload {
  return {
    ...record,
    calendarDate: dateValue(record, keys),
    sleepStartTimestampLocal: ownValue(
      record,
      keys,
      "sleepStartTimestampLocal",
    ) as string | undefined,
    sleepEndTimestampLocal: ownValue(
      record,
      keys,
      "sleepEndTimestampLocal",
    ) as string | undefined,
    sleepTimeSeconds:
      numeric(ownValue(record, keys, "sleepTimeSeconds")) ?? undefined,
    durationSeconds:
      numeric(ownValue(record, keys, "durationSeconds")) ?? undefined,
  };
}

function directHeartRateSample(
  record: JsonObject,
  keys: Map<string, string>,
): HeartRateSampleInput | null {
  const bpm =
    numeric(ownValue(record, keys, "heartRate")) ??
    numeric(ownValue(record, keys, "beatsPerMinute")) ??
    numeric(ownValue(record, keys, "bpm"));
  const capturedAt = timestamp(
    ownValue(record, keys, "timestamp") ??
      ownValue(record, keys, "capturedAt") ??
      ownValue(record, keys, "measurementTime") ??
      ownValue(record, keys, "dateTime"),
  );
  return bpm != null && capturedAt
    ? { capturedAt, bpm, raw: record }
    : null;
}

function heartRateSeries(
  record: JsonObject,
  keys: Map<string, string>,
): HeartRateSampleInput[] {
  const raw =
    ownValue(record, keys, "heartRateValues") ??
    ownValue(record, keys, "heartRateSamples");
  if (!Array.isArray(raw)) return [];
  const samples: HeartRateSampleInput[] = [];

  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      const capturedAt = timestamp(item[0]);
      const bpm = numeric(item[1]);
      if (capturedAt && bpm != null) {
        samples.push({ capturedAt, bpm, raw: item });
      }
    } else if (isObject(item)) {
      const itemKeys = objectKeyMap(item);
      const sample = directHeartRateSample(item, itemKeys);
      if (sample) samples.push(sample);
    }
  }
  return samples;
}

function dateRange(analysis: {
  activities: GarminActivityPayload[];
  dailies: GarminDailyPayload[];
  sleeps: SleepImportPayload[];
  heartRates: HeartRateSampleInput[];
}) {
  const values = [
    ...analysis.activities.flatMap((item) => [
      item.startTimeLocal,
      item.startTimeGMT,
    ]),
    ...analysis.dailies.map((item) => item.calendarDate || item.date),
    ...analysis.sleeps.map(
      (item) => item.nightOf || item.calendarDate || item.date,
    ),
    ...analysis.heartRates.map((item) => item.capturedAt),
  ]
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.slice(0, 10))
    .filter((value) => /^\d{4}-\d{2}-\d{2}$/.test(value))
    .sort();
  if (!values.length) return "";
  return values[0] === values.at(-1)
    ? ` on ${values[0]}`
    : ` from ${values[0]} to ${values.at(-1)}`;
}

function unknownSubjectGuess(normalizedKeys: Set<string>) {
  const hasKeyword = (...keywords: string[]) =>
    [...normalizedKeys].some((key) =>
      keywords.some((keyword) => key.includes(keyword)),
    );

  if (
    hasKeyword(
      "bloodoxygen",
      "pulseox",
      "respiration",
      "temperature",
      "weight",
      "bodyfat",
      "hydration",
      "menstrual",
      "pregnancy",
    )
  ) {
    return "health or body-metric data in an unsupported shape";
  }
  if (hasKeyword("latitude", "longitude", "geofence", "location", "address")) {
    return "location or travel data";
  }
  if (hasKeyword("friend", "connection", "challenge", "leaderboard", "group")) {
    return "social, connection, or challenge data";
  }
  if (hasKeyword("badge", "achievement", "award", "goal")) {
    return "goal, badge, or achievement history";
  }
  if (hasKeyword("activity", "exercise", "sport", "training", "workout")) {
    return "fitness or activity data in an unsupported shape";
  }
  if (hasKeyword("device", "firmware", "sensor", "serial", "gear", "equipment")) {
    return "device or gear information";
  }
  if (hasKeyword("profile", "birth", "gender", "height", "email", "username")) {
    return "account or profile information";
  }
  if (hasKeyword("setting", "preference", "configuration", "notification")) {
    return "application preferences or settings";
  }
  return "an unidentified Garmin data collection";
}

function unknownStructuralSummary(input: {
  root: unknown;
  objects: JsonObject[];
  fieldCounts: Map<string, { display: string; count: number }>;
}) {
  const rootDescription = Array.isArray(input.root)
    ? `a top-level list with ${input.root.length.toLocaleString()} item${input.root.length === 1 ? "" : "s"}`
    : isObject(input.root)
      ? `a top-level object with ${Object.keys(input.root).length.toLocaleString()} field${Object.keys(input.root).length === 1 ? "" : "s"}`
      : `a top-level ${typeof input.root} value`;
  const commonFields = [...input.fieldCounts.values()]
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, 12)
    .map((entry) => entry.display);
  const normalizedKeys = new Set(input.fieldCounts.keys());

  const dates: string[] = [];
  for (const object of input.objects) {
    for (const [key, value] of Object.entries(object)) {
      const normalized = normalizedKey(key);
      if (
        !normalized.includes("date") &&
        !normalized.includes("time") &&
        !normalized.includes("timestamp")
      ) {
        continue;
      }
      const parsed = timestamp(value);
      if (parsed) dates.push(parsed.slice(0, 10));
    }
  }
  dates.sort();
  const dateDescription = dates.length
    ? dates[0] === dates.at(-1)
      ? ` Date-like fields point to ${dates[0]}.`
      : ` Date-like fields span ${dates[0]} to ${dates.at(-1)}.`
    : "";
  const fieldsDescription = commonFields.length
    ? ` Common fields: ${commonFields.join(", ")}.`
    : " No recurring object fields were found.";

  return `No supported import pattern matched. It contains ${rootDescription}; ${input.objects.length.toLocaleString()} object structure${input.objects.length === 1 ? " was" : "s were"} inspected. Based only on field names, it may be ${unknownSubjectGuess(normalizedKeys)}.${fieldsDescription}${dateDescription} No sample values were included in this explanation. Keep it staged until its purpose is clear, or discard it manually.`;
}

export function analyzeGarminJson(text: string): GarminJsonAnalysis {
  const root = JSON.parse(text) as unknown;
  const objects = walkObjects(root);
  const activities: GarminActivityPayload[] = [];
  const dailies: GarminDailyPayload[] = [];
  const sleeps: SleepImportPayload[] = [];
  const heartRateMap = new Map<string, HeartRateSampleInput>();
  const allNormalizedKeys = new Set<string>();
  const fieldCounts = new Map<string, { display: string; count: number }>();

  for (const record of objects) {
    const keys = objectKeyMap(record);
    for (const [key, display] of keys.entries()) {
      allNormalizedKeys.add(key);
      const current = fieldCounts.get(key);
      fieldCounts.set(key, {
        display: current?.display ?? display,
        count: (current?.count ?? 0) + 1,
      });
    }

    const isHydration = hasAny(keys, [
      "hydrationSource",
      "valueInML",
      "estimatedSweatLossInML",
      "measuredSweatLossInML",
    ]);
    const isActivity =
      !isHydration &&
      keys.has("activityid") &&
      hasValidActivityStart(record, keys) &&
      hasAny(keys, [
        "activitytype",
        "activitytypekey",
        "activityname",
        "distance",
        "duration",
      ]);
    const isSleep =
      hasAny(keys, [
        "sleepstarttimestamplocal",
        "sleependtimestamplocal",
        "sleepscores",
        "sleepstages",
      ]) ||
      (keys.has("sleeptimeseconds") &&
        hasAny(keys, ["calendardate", "date", "nightof"]));
    const isDaily =
      hasAny(keys, ["calendardate", "date"]) &&
      hasAny(keys, [
        "totalsteps",
        "steps",
        "restingheartrate",
        "restinghr",
        "maxheartrate",
        "averagestresslevel",
        "bodybatteryhighestvalue",
        "bodybatterylowestvalue",
        "totalkilocalories",
      ]);

    if (isActivity) activities.push(activityPayload(record, keys));
    if (isSleep) sleeps.push(sleepPayload(record, keys));
    if (isDaily) dailies.push(dailyPayload(record, keys));

    const directSample = directHeartRateSample(record, keys);
    if (directSample) {
      heartRateMap.set(
        `${directSample.capturedAt}:${directSample.bpm}`,
        directSample,
      );
    }
    for (const sample of heartRateSeries(record, keys)) {
      heartRateMap.set(`${sample.capturedAt}:${sample.bpm}`, sample);
    }
  }

  const heartRates = [...heartRateMap.values()];
  const targets: GarminJsonTarget[] = [];
  if (activities.length) targets.push("activities");
  if (dailies.length) targets.push("daily_metrics");
  if (sleeps.length) targets.push("sleep");
  if (heartRates.length) targets.push("heart_rate");

  const counts = {
    activities: activities.length,
    daily_metrics: dailies.length,
    sleep: sleeps.length,
    heart_rate: heartRates.length,
  };
  const detectedRecordCount = Object.values(counts).reduce(
    (total, count) => total + count,
    0,
  );

  if (targets.length) {
    const parts = targets.map((target) => {
      const label = {
        activities: "activities",
        daily_metrics: "daily metric records (steps/wellness)",
        sleep: "sleep records",
        heart_rate: "heart-rate samples",
      }[target];
      return `${counts[target].toLocaleString()} ${label}`;
    });
    const classification =
      targets.length === 1
        ? ({
            activities: "activities",
            daily_metrics: "daily_metrics",
            sleep: "sleep",
            heart_rate: "heart_rate",
          } as const)[targets[0]]
        : "mixed";
    const analysisData = { activities, dailies, sleeps, heartRates };
    return {
      classification,
      confidence: 0.95,
      recommendation: "use",
      summary: `Recognized ${parts.join(", ")}${dateRange(analysisData)}. Approval will import only those records.`,
      targets,
      detectedRecordCount,
      ...analysisData,
    };
  }

  const administrativeKeywords = [
    "consent",
    "privacy",
    "legal",
    "termsofuse",
    "permission",
    "marketing",
    "notificationpreference",
    "subscription",
    "oauth",
    "authentication",
    "accountsetting",
    "devicesetting",
  ];
  const administrativeMatches = administrativeKeywords.filter((keyword) =>
    [...allNormalizedKeys].some((key) => key.includes(keyword)),
  );

  if (administrativeMatches.length) {
    return {
      classification: "administrative",
      confidence: administrativeMatches.length > 1 ? 0.92 : 0.82,
      recommendation: "discard",
      summary:
        "This appears to contain account, consent, preference, or device-setting history and no supported fitness records.",
      targets: [],
      detectedRecordCount: objects.length,
      activities,
      dailies,
      sleeps,
      heartRates,
    };
  }

  return {
    classification: "unknown",
    confidence: 0.35,
    recommendation: "review",
    summary: unknownStructuralSummary({ root, objects, fieldCounts }),
    targets: [],
    detectedRecordCount: objects.length,
    activities,
    dailies,
    sleeps,
    heartRates,
  };
}

export function stageGarminJsonText(input: {
  originalName: string;
  text: string;
  sourceByteSize?: number;
  attemptId?: string;
}) {
  const decodedByteSize = Buffer.byteLength(input.text, "utf8");
  const byteSize = input.sourceByteSize ?? decodedByteSize;
  if (
    byteSize > GARMIN_JSON_MAX_FILE_BYTES ||
    decodedByteSize > GARMIN_JSON_MAX_FILE_BYTES
  ) {
    throw new Error(
      `${input.originalName} is larger than the 100 MB per-file limit.`,
    );
  }
  const analysis = analyzeGarminJson(input.text);
  writeImportDiagnostic("content_analyzed", {
    attemptId: input.attemptId,
    importer: "garmin_file",
    file: {
      name: input.originalName.slice(0, 255),
      byteSize,
      format: input.originalName.toLowerCase().endsWith(".fit") ? "fit" : "json",
    },
    analysis: {
      classification: analysis.classification,
      confidence: analysis.confidence,
      recommendation: analysis.recommendation,
      targets: analysis.targets,
      detectedRecordCount: analysis.detectedRecordCount,
      summary: analysis.summary,
    },
  });
  const contentHash = createHash("sha256").update(input.text).digest("hex");
  const db = getDb();
  const existing = db
    .select()
    .from(garminJsonInbox)
    .where(eq(garminJsonInbox.contentHash, contentHash))
    .get();
  if (existing) {
    return {
      status: "duplicate" as const,
      id: existing.id,
      classification: existing.classification,
      recommendation: existing.recommendation,
    };
  }

  const cleanName =
    input.originalName.replace(/^.*[\\/]/, "").slice(0, 255) ||
    "garmin-export.json";
  const row = db
    .insert(garminJsonInbox)
    .values({
      originalName: cleanName,
      contentHash,
      byteSize,
      classification: analysis.classification,
      confidence: analysis.confidence,
      recommendation: analysis.recommendation,
      summary: analysis.summary,
      detectedRecordCount: analysis.detectedRecordCount,
      targetsJson: JSON.stringify(analysis.targets),
      status: "pending",
      rawJson: input.text,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "garmin.json_stage",
    entityType: "garmin_json_inbox",
    entityId: String(row.id),
    summary: `Staged Garmin file for review: ${analysis.classification}`,
    metadataJson: JSON.stringify({
      byteSize,
      classification: analysis.classification,
      recommendation: analysis.recommendation,
      detectedRecordCount: analysis.detectedRecordCount,
    }),
  });
  return {
    status: "staged" as const,
    id: row.id,
    classification: row.classification,
    recommendation: row.recommendation,
  };
}

export function listGarminJsonInbox(status = "pending", limit = 100) {
  const db = getDb();
  return db
    .select()
    .from(garminJsonInbox)
    .where(eq(garminJsonInbox.status, status))
    .orderBy(desc(garminJsonInbox.createdAt), desc(garminJsonInbox.id))
    .limit(limit)
    .all();
}

export function listGarminJsonInboxHistory(limit = 30) {
  return getDb()
    .select()
    .from(garminJsonInbox)
    .orderBy(desc(garminJsonInbox.createdAt), desc(garminJsonInbox.id))
    .limit(limit)
    .all()
    .filter((row) => row.status !== "pending");
}

export function approveGarminJsonInboxItem(id: number) {
  const db = getDb();
  const row = db
    .select()
    .from(garminJsonInbox)
    .where(eq(garminJsonInbox.id, id))
    .get();
  if (!row || row.status !== "pending" || !row.rawJson) {
    throw new Error("This staged file is no longer available.");
  }

  const analysis = analyzeGarminJson(row.rawJson);
  if (analysis.recommendation !== "use" || !analysis.targets.length) {
    throw new Error(
      "Exercise OS cannot safely route this file yet. Keep it staged or discard it.",
    );
  }

  const results: Record<string, unknown> = {};
  if (analysis.activities.length) {
    results.activities = importGarminActivityList(analysis.activities);
  }
  if (analysis.dailies.length) {
    results.dailyMetrics = importGarminDailiesList(analysis.dailies);
  }
  if (analysis.sleeps.length) {
    results.sleep = importSleepList(analysis.sleeps);
  }
  if (analysis.heartRates.length) {
    results.heartRate = importHeartRateSamples(analysis.heartRates);
  }

  db.update(garminJsonInbox)
    .set({
      status: "approved",
      rawJson: null,
      resultJson: JSON.stringify(results),
      decidedAt: new Date().toISOString(),
    })
    .where(eq(garminJsonInbox.id, id))
    .run();
  // Remove old payload frames from the WAL after secure_delete has cleared the
  // value in the main database.
  getSqliteConnection().pragma("wal_checkpoint(TRUNCATE)");
  recordAuditEvent({
    action: "garmin.json_approve",
    entityType: "garmin_json_inbox",
    entityId: String(id),
    summary: `Approved staged Garmin file for ${analysis.targets.join(", ")}`,
    metadataJson: JSON.stringify({ targets: analysis.targets, results }),
  });
  return results;
}

export function discardGarminJsonInboxItem(id: number) {
  const db = getDb();
  const row = db
    .select()
    .from(garminJsonInbox)
    .where(eq(garminJsonInbox.id, id))
    .get();
  if (!row || row.status !== "pending") {
    throw new Error("This staged file is no longer pending.");
  }

  db.update(garminJsonInbox)
    .set({
      status: "discarded",
      rawJson: null,
      resultJson: JSON.stringify({ discarded: true }),
      decidedAt: new Date().toISOString(),
    })
    .where(eq(garminJsonInbox.id, id))
    .run();
  // The discarded health/account payload must not linger in WAL frames.
  getSqliteConnection().pragma("wal_checkpoint(TRUNCATE)");
  recordAuditEvent({
    action: "garmin.json_discard",
    entityType: "garmin_json_inbox",
    entityId: String(id),
    summary: `Discarded staged Garmin file (${row.classification})`,
    metadataJson: JSON.stringify({
      byteSize: row.byteSize,
      classification: row.classification,
    }),
  });
  return { discarded: true };
}
