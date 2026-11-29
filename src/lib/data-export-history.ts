import { createHash, randomUUID } from "node:crypto";
import os from "node:os";
import { desc } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { recordAuditEvent } from "@/lib/audit";
import {
  clientIp,
  isIpWhitelisted,
  isLoopback,
  isTailscaleIp,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  dataExportRequests,
  type DataExportRequest,
} from "@/lib/db/schema";

const GENESIS_HASH = "0".repeat(64);

type ExportRequestHashFields = Omit<DataExportRequest, "id" | "recordHash">;

function canonicalRequest(fields: ExportRequestHashFields) {
  return JSON.stringify({
    requestId: fields.requestId,
    requestedAt: fields.requestedAt,
    clientIp: fields.clientIp,
    requestLocation: fields.requestLocation,
    forwardedFor: fields.forwardedFor,
    realIp: fields.realIp,
    host: fields.host,
    origin: fields.origin,
    userAgent: fields.userAgent,
    referer: fields.referer,
    acceptLanguage: fields.acceptLanguage,
    requestPath: fields.requestPath,
    requestMethod: fields.requestMethod,
    serverMachineName: fields.serverMachineName,
    serverPlatform: fields.serverPlatform,
    serverArch: fields.serverArch,
    previousHash: fields.previousHash,
  });
}

function hashRequest(fields: ExportRequestHashFields) {
  return createHash("sha256").update(canonicalRequest(fields)).digest("hex");
}

function requestLocation(ip: string) {
  if (isLoopback(ip)) return "local machine (loopback)";
  if (isTailscaleIp(ip)) return "Tailscale network";
  if (isIpWhitelisted(ip)) return "configured trusted network";
  return "remote network";
}

export function recordDataExportRequest(request: NextRequest) {
  const db = getDb();
  const previous = db
    .select({ recordHash: dataExportRequests.recordHash })
    .from(dataExportRequests)
    .orderBy(desc(dataExportRequests.id))
    .limit(1)
    .get();
  const ip = clientIp(request);
  const fields: ExportRequestHashFields = {
    requestId: randomUUID(),
    requestedAt: new Date().toISOString(),
    clientIp: ip,
    requestLocation: requestLocation(ip),
    forwardedFor: request.headers.get("x-forwarded-for"),
    realIp: request.headers.get("x-real-ip"),
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    userAgent: request.headers.get("user-agent"),
    referer: request.headers.get("referer"),
    acceptLanguage: request.headers.get("accept-language"),
    requestPath: request.nextUrl.pathname,
    requestMethod: request.method,
    serverMachineName: os.hostname(),
    serverPlatform: `${os.platform()} ${os.release()}`,
    serverArch: os.arch(),
    previousHash: previous?.recordHash ?? GENESIS_HASH,
  };
  const row = db
    .insert(dataExportRequests)
    .values({ ...fields, recordHash: hashRequest(fields) })
    .returning()
    .get();

  recordAuditEvent({
    action: "data_export.request",
    entityType: "data_export_request",
    entityId: row.requestId,
    summary: `Requested full XLSX export from ${row.clientIp}`,
    metadataJson: JSON.stringify({
      requestLocation: row.requestLocation,
      serverMachineName: row.serverMachineName,
    }),
  });
  return row;
}

export function listDataExportRequests(limit = 20) {
  return getDb()
    .select()
    .from(dataExportRequests)
    .orderBy(desc(dataExportRequests.id))
    .limit(limit)
    .all();
}

export function verifyDataExportRequestLedger() {
  const rows = getDb()
    .select()
    .from(dataExportRequests)
    .orderBy(dataExportRequests.id)
    .all();
  let previousHash = GENESIS_HASH;
  for (const row of rows) {
    const fields: ExportRequestHashFields = {
      requestId: row.requestId,
      requestedAt: row.requestedAt,
      clientIp: row.clientIp,
      requestLocation: row.requestLocation,
      forwardedFor: row.forwardedFor,
      realIp: row.realIp,
      host: row.host,
      origin: row.origin,
      userAgent: row.userAgent,
      referer: row.referer,
      acceptLanguage: row.acceptLanguage,
      requestPath: row.requestPath,
      requestMethod: row.requestMethod,
      serverMachineName: row.serverMachineName,
      serverPlatform: row.serverPlatform,
      serverArch: row.serverArch,
      previousHash: row.previousHash,
    };
    if (
      row.previousHash !== previousHash ||
      row.recordHash !== hashRequest(fields)
    ) {
      return { valid: false, count: rows.length, brokenAtId: row.id };
    }
    previousHash = row.recordHash;
  }
  return { valid: true, count: rows.length, brokenAtId: null };
}
