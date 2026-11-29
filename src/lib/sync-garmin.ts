import type { SyncResult } from "@/lib/sync-types";
import {
  importGarminActivityList,
  importGarminDailiesList,
  type GarminActivityPayload,
  type GarminDailyPayload,
} from "@/lib/garmin";
import {
  applyMileSplitsToRunWorkout,
  backfillRunMetricsFromGarminRaw,
} from "@/lib/garmin-run-enrichment";
import { getDb } from "@/lib/db";
import { garminDailies } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

type GarminCreds = { email?: string; password?: string };

type GarminSession = {
  /** Device-identity OAuth2 access token (preferred). */
  bearer?: string;
  /** Legacy web JWT cookie value. */
  jwtWeb?: string;
};

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const NATIVE_UA = "GCM-Android-5.23";

const DI_TOKEN_URL = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
const DI_GRANT_TYPE =
  "https://connectapi.garmin.com/di-oauth2-service/oauth/grant/service_ticket";
const DI_CLIENT_IDS = [
  "GARMIN_CONNECT_MOBILE_ANDROID_DI_2025Q2",
  "GARMIN_CONNECT_MOBILE_ANDROID_DI_2024Q4",
  "GARMIN_CONNECT_MOBILE_ANDROID_DI",
  "GARMIN_CONNECT_MOBILE_IOS_DI",
] as const;

const SSO = "https://sso.garmin.com/sso";
const SSO_EMBED = `${SSO}/embed`;
const CONNECTAPI = "https://connectapi.garmin.com";

/**
 * Live Garmin Connect pull using the unofficial SSO + Connect API.
 * Login uses the embed widget + CSRF flow (bypasses Cloudflare on direct POST),
 * then exchanges the service ticket for a DI Bearer token (JWT_WEB fallback).
 */
export async function fetchGarminLive(
  creds?: GarminCreds,
): Promise<SyncResult> {
  if (!creds?.email || !creds?.password) {
    return {
      provider: "garmin",
      ok: false,
      mode: "connect",
      message:
        "No Garmin credentials. Save email/password in Settings, or drop JSON into data/inbox/garmin.",
    };
  }

  const session = await loginGarminConnect(creds.email, creds.password);

  const activities = await getJson<GarminActivityPayload[]>(
    `${CONNECTAPI}/activitylist-service/activities/search/activities?start=0&limit=40`,
    session,
  );

  const activityResult = importGarminActivityList(
    Array.isArray(activities) ? activities : [],
  );

  let splitsEnriched = 0;
  for (const result of activityResult.results) {
    if (result.status !== "imported") continue;
    const row = result.row;
    if (row.workoutId == null) continue;
    const typeKey = (row.activityType ?? "").toLowerCase();
    if (
      !typeKey.includes("run") &&
      !typeKey.includes("trail") &&
      !typeKey.includes("treadmill") &&
      !typeKey.includes("track")
    ) {
      continue;
    }
    try {
      const splits = await fetchActivitySplits(session, row.garminActivityId);
      if (splits != null) {
        const applied = applyMileSplitsToRunWorkout(row.workoutId, splits);
        if (applied.updated) splitsEnriched += 1;
      }
    } catch {
      // Splits are best-effort; activity import already succeeded.
    }
  }

  // Backfill Tier 1 scalars on older linked runs that only have raw_json.
  let backfillUpdated = 0;
  try {
    backfillUpdated = backfillRunMetricsFromGarminRaw(200).updated;
  } catch {
    // non-fatal
  }

  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 14);
  const startStr = start.toISOString().slice(0, 10);
  const endStr = end.toISOString().slice(0, 10);

  let dailiesImported = 0;
  let dailiesUpdated = 0;
  try {
    let list: GarminDailyPayload[] = [];
    try {
      const dailies = await getJson<{
        userCalendarList?: GarminDailyPayload[];
        calendarItems?: GarminDailyPayload[];
      } | GarminDailyPayload[]>(
        `${CONNECTAPI}/usersummary-service/usersummary/daily/list?startDate=${startStr}&endDate=${endStr}`,
        session,
      );
      list = Array.isArray(dailies)
        ? dailies
        : dailies.userCalendarList ?? dailies.calendarItems ?? [];
    } catch {
      // list endpoint shapes vary / sometimes 400 — fall through to per-day
      list = [];
    }
    if (list.length) {
      const r = importGarminDailiesList(list);
      dailiesImported = r.imported;
      dailiesUpdated = r.updated;
    } else {
      for (let i = 0; i < 14; i++) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        const date = d.toISOString().slice(0, 10);
        try {
          const daily = await getJson<GarminDailyPayload>(
            `${CONNECTAPI}/usersummary-service/usersummary/daily/${date}`,
            session,
          );
          const r = importGarminDailiesList([{ ...daily, calendarDate: date }]);
          dailiesImported += r.imported;
          dailiesUpdated += r.updated;
        } catch {
          // day may be missing
        }
      }
    }
  } catch (error) {
    return {
      provider: "garmin",
      ok: true,
      mode: "connect",
      message: `Pulled ${activityResult.imported} activities (${activityResult.duplicates} dup). Dailies partial: ${
        error instanceof Error ? error.message : "failed"
      }`,
      details: { activities: activityResult, dailiesError: String(error) },
    };
  }

  let hrvDays = 0;
  try {
    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const date = d.toISOString().slice(0, 10);
      try {
        const hrv = await getJson<Record<string, unknown>>(
          `${CONNECTAPI}/hrv-service/hrv/${date}`,
          session,
        );
        const readiness = await getJson<Record<string, unknown>>(
          `${CONNECTAPI}/metrics-service/metrics/trainingreadiness/${date}`,
          session,
        ).catch(() => null);
        mergeExtrasIntoDaily(date, { hrv, trainingReadiness: readiness });
        hrvDays += 1;
      } catch {
        // day may lack HRV
      }
    }
  } catch {
    // optional deeper pull
  }

  return {
    provider: "garmin",
    ok: true,
    mode: "connect",
    message: `Garmin Connect: ${activityResult.imported} activities (${activityResult.duplicates} dup), ${dailiesImported} dailies new / ${dailiesUpdated} updated, HRV/readiness enriched on ${hrvDays} day(s), mile splits on ${splitsEnriched}, backfilled ${backfillUpdated} run(s)`,
    details: {
      activities: activityResult,
      dailiesImported,
      dailiesUpdated,
      hrvDays,
      splitsEnriched,
      backfillUpdated,
      auth: session.bearer ? "di_bearer" : "jwt_web",
    },
  };
}

function mergeExtrasIntoDaily(
  date: string,
  extras: Record<string, unknown>,
) {
  const db = getDb();
  const row = db
    .select()
    .from(garminDailies)
    .where(eq(garminDailies.calendarDate, date))
    .get();
  if (!row) return;
  let raw: Record<string, unknown> = {};
  try {
    raw = JSON.parse(row.rawJson) as Record<string, unknown>;
  } catch {
    raw = {};
  }
  db.update(garminDailies)
    .set({
      rawJson: JSON.stringify({ ...raw, ...extras }),
    })
    .where(eq(garminDailies.calendarDate, date))
    .run();
}

class CookieJar {
  private map = new Map<string, string>();

  absorb(res: Response) {
    const set =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : [];
    const lines =
      set.length > 0
        ? set
        : (() => {
            const raw = res.headers.get("set-cookie");
            return raw ? raw.split(/,(?=[^;]+?=)/) : [];
          })();
    for (const line of lines) {
      const pair = line.split(";")[0]?.trim();
      if (!pair?.includes("=")) continue;
      const i = pair.indexOf("=");
      this.map.set(pair.slice(0, i), pair.slice(i + 1));
    }
  }

  header() {
    return [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  get(name: string) {
    return this.map.get(name);
  }
}

function pageTitle(html: string) {
  return (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || "").trim();
}

function classifySsoFailure(status: number, text: string): string {
  const title = pageTitle(text);
  const lower = text.toLowerCase();
  const titleLower = title.toLowerCase();

  if (
    status === 403 ||
    /attention required|cf-challenge|just a moment/i.test(text) ||
    titleLower.includes("cloudflare")
  ) {
    return `Garmin SSO blocked by Cloudflare (HTTP ${status}${
      title ? `, page “${title}”` : ""
    }).`;
  }
  if (status === 429) {
    return "Garmin SSO rate-limited (HTTP 429). Wait and retry later.";
  }
  if (
    titleLower.includes("mfa") ||
    titleLower.includes("authentication application") ||
    /loginentermfa|verify.?mfa/i.test(lower)
  ) {
    return `Garmin SSO requires MFA (page “${title || "MFA"}”). Entering MFA codes is not supported yet.`;
  }
  if (
    /locked|invalid|incorrect|account error/i.test(titleLower) ||
    /invalid.*(username|password|credentials)/i.test(lower)
  ) {
    return `Garmin SSO rejected credentials (page “${title || "unknown"}”).`;
  }
  if (status >= 500) {
    return `Garmin SSO server error (HTTP ${status}).`;
  }
  return `Garmin SSO login failed (HTTP ${status}${
    title ? `, page “${title}”` : ""
  }) — no service ticket in response.`;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function browserHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "User-Agent": BROWSER_UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Site": "same-origin",
    ...extra,
  };
}

async function loginGarminConnect(
  email: string,
  password: string,
): Promise<GarminSession> {
  const jar = new CookieJar();
  const embedParams = new URLSearchParams({
    id: "gauth-widget",
    embedWidget: "true",
    gauthHost: SSO,
  });
  const signinParams = new URLSearchParams({
    id: "gauth-widget",
    embedWidget: "true",
    gauthHost: SSO_EMBED,
    service: SSO_EMBED,
    source: SSO_EMBED,
    redirectAfterAccountLoginUrl: SSO_EMBED,
    redirectAfterAccountCreationUrl: SSO_EMBED,
  });

  // 1) Establish SSO embed cookies
  const embedRes = await fetch(`${SSO_EMBED}?${embedParams}`, {
    headers: browserHeaders({ "Sec-Fetch-Site": "none" }),
    redirect: "manual",
  });
  jar.absorb(embedRes);
  if (embedRes.status === 429) {
    throw new Error("Garmin SSO rate-limited on embed (HTTP 429).");
  }
  if (embedRes.status === 403) {
    throw new Error(classifySsoFailure(embedRes.status, await embedRes.text()));
  }

  // 2) Load sign-in form for CSRF
  const getRes = await fetch(`${SSO}/signin?${signinParams}`, {
    headers: browserHeaders({
      Referer: SSO_EMBED,
      Cookie: jar.header(),
    }),
    redirect: "manual",
  });
  jar.absorb(getRes);
  const getHtml = await getRes.text();
  if (getRes.status === 403 || /attention required|cloudflare/i.test(getHtml)) {
    throw new Error(classifySsoFailure(getRes.status, getHtml));
  }
  const csrf = getHtml.match(/name="_csrf"\s+value="([^"]+)"/i)?.[1];
  if (!csrf) {
    throw new Error(
      `Garmin SSO sign-in form missing CSRF token (HTTP ${getRes.status}, page “${pageTitle(getHtml) || "unknown"}”).`,
    );
  }

  // Brief pause — mirrors anti-WAF delay used by working Connect clients
  await sleep(2000);

  // 3) POST credentials
  const postRes = await fetch(`${SSO}/signin?${signinParams}`, {
    method: "POST",
    headers: {
      ...browserHeaders({
        Referer: `${SSO}/signin?${signinParams}`,
        Cookie: jar.header(),
        Origin: "https://sso.garmin.com",
      }),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      username: email,
      password,
      embed: "true",
      _csrf: csrf,
    }).toString(),
    redirect: "manual",
  });
  jar.absorb(postRes);
  const postHtml = await postRes.text();
  const title = pageTitle(postHtml);
  const titleLower = title.toLowerCase();

  if (
    titleLower.includes("mfa") ||
    titleLower.includes("authentication application")
  ) {
    throw new Error(
      `Garmin SSO requires MFA (page “${title}”). MFA codes are not supported in Exercise OS yet.`,
    );
  }
  if (
    /locked|invalid|incorrect|account error|unable to sign in|unable to login/i.test(
      titleLower,
    )
  ) {
    throw new Error(`Garmin SSO authentication failed (page “${title}”).`);
  }
  if (title !== "Success") {
    throw new Error(classifySsoFailure(postRes.status, postHtml));
  }

  const ticket =
    postHtml.match(/\?ticket=(ST-[^"&\s]+)/)?.[1] ||
    postHtml.match(/ticket=(ST-[^"&\s]+)/)?.[1];
  if (!ticket) {
    throw new Error(
      "Garmin SSO Success page had no service ticket (ST-…). Form may have changed.",
    );
  }

  // Optional Cloudflare LB pin
  try {
    const pin = await fetch("https://sso.garmin.com/portal/sso/embed", {
      headers: browserHeaders({ Cookie: jar.header(), Referer: SSO_EMBED }),
      redirect: "manual",
    });
    jar.absorb(pin);
  } catch {
    // best-effort
  }

  // 4) Prefer DI Bearer exchange; fall back to JWT_WEB cookie
  const bearer = await exchangeDiToken(ticket, SSO_EMBED);
  if (bearer) {
    return { bearer };
  }

  const jwtWeb = await consumeTicketForJwtWeb(ticket, jar);
  if (jwtWeb) {
    return { jwtWeb };
  }

  throw new Error(
    "Garmin SSO ticket obtained, but DI token exchange and JWT_WEB cookie fallback both failed.",
  );
}

function basicAuth(clientId: string) {
  return `Basic ${Buffer.from(`${clientId}:`, "utf8").toString("base64")}`;
}

async function exchangeDiToken(
  ticket: string,
  serviceUrl: string,
): Promise<string | null> {
  for (const clientId of DI_CLIENT_IDS) {
    const res = await fetch(DI_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: basicAuth(clientId),
        Accept: "application/json,text/html;q=0.9,*/*;q=0.8",
        "Content-Type": "application/x-www-form-urlencoded",
        "Cache-Control": "no-cache",
        "User-Agent": NATIVE_UA,
        "X-Garmin-Client-Platform": "Android",
        "X-App-Ver": "10861",
        "X-Lang": "en",
      },
      body: new URLSearchParams({
        client_id: clientId,
        service_ticket: ticket,
        grant_type: DI_GRANT_TYPE,
        service_url: serviceUrl,
      }).toString(),
    });
    if (res.status === 429) {
      throw new Error("Garmin DI token exchange rate-limited (HTTP 429).");
    }
    if (!res.ok) continue;
    try {
      const data = (await res.json()) as { access_token?: string };
      if (data.access_token) return data.access_token;
    } catch {
      // try next client id
    }
  }
  return null;
}

async function consumeTicketForJwtWeb(
  ticket: string,
  jar: CookieJar,
): Promise<string | undefined> {
  const targets = [
    `${SSO_EMBED}?ticket=${encodeURIComponent(ticket)}`,
    `https://connect.garmin.com/modern/?ticket=${encodeURIComponent(ticket)}`,
  ];

  for (const startUrl of targets) {
    let url: string = startUrl;
    for (let hop = 0; hop < 8; hop++) {
      const res = await fetch(url, {
        headers: browserHeaders({ Cookie: jar.header() }),
        redirect: "manual",
      });
      jar.absorb(res);
      const jwt = jar.get("JWT_WEB");
      if (jwt) return jwt;
      const loc = res.headers.get("location");
      if (!loc) break;
      url = new URL(loc, url).href;
    }
  }
  return jar.get("JWT_WEB");
}

async function fetchActivitySplits(
  session: GarminSession,
  activityId: string,
): Promise<unknown | null> {
  const paths = [
    `${CONNECTAPI}/activity-service/activity/${activityId}/splits`,
    `${CONNECTAPI}/activity-service/activity/${activityId}/nonStatSplits`,
    `${CONNECTAPI}/activity-service/activity/${activityId}/laps`,
  ];
  for (const url of paths) {
    try {
      return await getJson<unknown>(url, session);
    } catch {
      // try next shape
    }
  }
  return null;
}

async function getJson<T>(url: string, session: GarminSession): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (session.bearer) {
    headers.Authorization = `Bearer ${session.bearer}`;
    headers["User-Agent"] = NATIVE_UA;
    headers["X-Garmin-Client-Platform"] = "Android";
    headers["X-App-Ver"] = "10861";
    headers["X-Lang"] = "en";
  } else if (session.jwtWeb) {
    headers.Cookie = `JWT_WEB=${session.jwtWeb}`;
    headers.NK = "NT";
    headers.Origin = "https://connect.garmin.com";
    headers.Referer = "https://connect.garmin.com/modern/";
    headers["DI-Backend"] = "connectapi.garmin.com";
    headers["User-Agent"] = BROWSER_UA;
  } else {
    throw new Error("No Garmin session credentials");
  }

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Garmin API ${res.status} for ${url}`);
  }
  return (await res.json()) as T;
}
