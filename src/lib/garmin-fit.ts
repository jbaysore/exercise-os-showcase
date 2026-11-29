import { createHash } from "node:crypto";
import {
  Decoder,
  Stream,
  Utils,
  type FitMessages,
  type RecordMesg,
  type SessionMesg,
} from "@garmin/fitsdk";

import {
  GARMIN_JSON_MAX_FILE_BYTES,
  stageGarminJsonText,
} from "@/lib/garmin-json-inbox";

const MAX_HEART_RATE_SAMPLES = 200_000;

function errorMessage(error: Error) {
  return error.message.replace(/^FIT Runtime Error\s*/i, "").trim();
}

function isoDate(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const parsed = Utils.convertDateTimeToDate(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

function finiteNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function label(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function activityType(session: SessionMesg) {
  const sport = label(session.sport) || "generic";
  const subSport = label(session.subSport);
  return subSport && subSport !== "generic"
    ? `${sport}_${subSport}`
    : sport;
}

function readableActivityName(value: string) {
  const spaced = value
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  return spaced
    ? spaced.replace(/\b\w/g, (character) => character.toUpperCase())
    : "FIT activity";
}

function fallbackSession(messages: FitMessages): SessionMesg | null {
  const records = messages.recordMesgs ?? [];
  if (!records.length) return null;
  const first = records[0];
  const last = records.at(-1) ?? first;
  const startTime = first.timestamp;
  const startedAt = isoDate(startTime);
  const endedAt = isoDate(last.timestamp);
  const elapsedSeconds =
    startedAt && endedAt
      ? Math.max(
          0,
          (new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000,
        )
      : undefined;
  let heartRateTotal = 0;
  let heartRateCount = 0;
  let maxHeartRate: number | undefined;
  let maxDistance: number | undefined;
  for (const record of records) {
    const heartRate = finiteNumber(record.heartRate);
    if (heartRate != null) {
      heartRateTotal += heartRate;
      heartRateCount += 1;
      maxHeartRate = Math.max(maxHeartRate ?? heartRate, heartRate);
    }
    const distance = finiteNumber(record.distance);
    if (distance != null) {
      maxDistance = Math.max(maxDistance ?? distance, distance);
    }
  }
  const sport = messages.sportMesgs?.[0];

  return {
    startTime,
    timestamp: last.timestamp,
    sport: sport?.sport,
    subSport: sport?.subSport,
    sportProfileName: sport?.name,
    totalElapsedTime: elapsedSeconds,
    totalTimerTime: elapsedSeconds,
    totalDistance: maxDistance,
    avgHeartRate: heartRateCount
      ? Math.round(heartRateTotal / heartRateCount)
      : undefined,
    maxHeartRate,
  };
}

function heartRateSamples(records: RecordMesg[]) {
  const samples: Array<{
    capturedAt: string;
    bpm: number;
    sourceFormat: "fit";
  }> = [];
  let total = 0;
  for (const record of records) {
    const capturedAt = isoDate(record.timestamp);
    const bpm = finiteNumber(record.heartRate);
    if (!capturedAt || bpm == null) continue;
    total += 1;
    if (samples.length < MAX_HEART_RATE_SAMPLES) {
      samples.push({ capturedAt, bpm, sourceFormat: "fit" });
    }
  }
  return {
    samples,
    total,
  };
}

export function decodeGarminFit(input: {
  originalName: string;
  bytes: Uint8Array;
}) {
  if (input.bytes.byteLength > GARMIN_JSON_MAX_FILE_BYTES) {
    throw new Error(
      `${input.originalName} is larger than the 100 MB per-file limit.`,
    );
  }

  const stream = Stream.fromBuffer(input.bytes);
  const decoder = new Decoder(stream);
  if (!decoder.isFIT()) {
    throw new Error(`${input.originalName} is not a valid FIT file.`);
  }
  if (!decoder.checkIntegrity()) {
    throw new Error(`${input.originalName} failed its FIT integrity check.`);
  }

  stream.reset();
  const decoded = decoder.read();
  if (decoded.errors.length) {
    throw new Error(
      `Could not decode ${input.originalName}: ${decoded.errors.map(errorMessage).join("; ")}`,
    );
  }

  const sessions = decoded.messages.sessionMesgs?.length
    ? decoded.messages.sessionMesgs
    : [fallbackSession(decoded.messages)].filter(
        (session): session is SessionMesg => session != null,
      );
  if (!sessions.length) {
    throw new Error(
      `${input.originalName} does not contain a supported FIT activity session.`,
    );
  }

  const contentHash = createHash("sha256").update(input.bytes).digest("hex");
  const activities = sessions.map((session, index) => {
    const type = activityType(session);
    const startedAt = isoDate(session.startTime ?? session.timestamp);
    if (!startedAt) {
      throw new Error(
        `${input.originalName} contains a FIT activity session without a usable timestamp.`,
      );
    }
    return {
      activityId: `fit:${contentHash}:${index + 1}`,
      activityName:
        label(session.sportProfileName) || readableActivityName(type),
      activityType: type,
      startTimeGMT: startedAt,
      duration:
        finiteNumber(session.totalTimerTime) ??
        finiteNumber(session.totalElapsedTime),
      elapsedDuration: finiteNumber(session.totalElapsedTime),
      movingDuration:
        finiteNumber(session.totalMovingTime) ??
        finiteNumber(session.totalTimerTime),
      distance: finiteNumber(session.totalDistance),
      elevationGain: finiteNumber(session.totalAscent),
      averageHR: finiteNumber(session.avgHeartRate),
      maxHeartRate: finiteNumber(session.maxHeartRate),
      averagePower: finiteNumber(session.avgPower),
      totalCalories: finiteNumber(session.totalCalories),
      sourceFormat: "fit",
    };
  });
  const records = decoded.messages.recordMesgs ?? [];
  const heartRates = heartRateSamples(records);

  return {
    json: JSON.stringify({
      heartRateSamples: heartRates.samples,
      activities,
      fit: {
        sourceFormat: "fit",
        sessionCount: activities.length,
        recordCount: records.length,
        heartRateSampleCount: heartRates.samples.length,
        heartRateSamplesTruncated:
          heartRates.total > heartRates.samples.length,
      },
    }),
    sessionCount: activities.length,
    recordCount: records.length,
    heartRateSampleCount: heartRates.samples.length,
  };
}

export function stageGarminFitBytes(input: {
  originalName: string;
  bytes: Uint8Array;
  attemptId?: string;
}) {
  const decoded = decodeGarminFit(input);
  return stageGarminJsonText({
    originalName: input.originalName,
    text: decoded.json,
    sourceByteSize: input.bytes.byteLength,
    attemptId: input.attemptId,
  });
}
