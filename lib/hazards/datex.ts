import { constants } from "node:crypto";
import https from "node:https";
import { isDatabaseConfigured } from "@/lib/db";
import { claimNakordoniSlot, readOsmCache, writeOsmCache } from "@/lib/nakordoni/cache-store";
import { runAfterResponse } from "@/lib/server/background";
import { parseRoadStatus } from "@/lib/hazards/road-status";
import { parseDatexSituations } from "@/lib/hazards/datex-parse";
import type { RoadHazard } from "@/lib/hazards/types";

/** One successful read serves every caller for 15 minutes. */
export const DATEX_TTL_MS = 15 * 60 * 1000;

/** With the agency unreachable, its last answer is shown for at most three hours. */
export const DATEX_KEEP_MS = 3 * 60 * 60 * 1000;

const PLAN_WAIT_MS = 8_000;
const CHECK_GAP_MS = 60_000;

export const DATEX_CACHE_KEY = "datex:bg-notices-2";

/**
 * The National Access Point of the Road Infrastructure Agency (DATEX II v3, no
 * key; its guide is linked on traffic.api.bg/road-status/nap). This one feed
 * holds every published closure and restriction with its cause and its stretch.
 */
export const ROAD_STATUS_URL =
  "https://traffic.api.bg/EsriBg.RIA.DatexII.WebApi/api/ClosedRoads/json";
const REFUSED_KEY = "datex:feed-refused";
const REFUSED_PAUSE_MS = 24 * 60 * 60 * 1000;
const FILE_TIMEOUT_MS = 10_000;
const ROAD_STATUS_TIMEOUT_MS = 50_000;
const ROAD_STATUS_MAX_BYTES = 60_000_000;

/** The agency's older files, read only when the new feed gives nothing. */

export const DATEX_INDEX_URL = "https://datasheet.api.bg/";

export const DATEX_FILES_BASE = "https://datasheet.api.bg/files";

export const DATEX_USER_AGENT =
  "BG-Road-Navigator/1.0 (+https://github.com/Blaue-Ente/bg-road-navigator)";

/**
 * The National Access Point still speaks TLS 1.0. Node 20+ refuses that
 * handshake unless legacy renegotiation is allowed. Certificates stay checked.
 */
const legacyAgent = new https.Agent({
  secureOptions: constants.SSL_OP_LEGACY_SERVER_CONNECT ?? 0x4,
  minVersion: "TLSv1",
  rejectUnauthorized: true,
});

const FEED_CODES = ["r03", "r01", "r02", "d02", "d01", "o05", "w05"] as const;

const FEED_SLUG: Record<(typeof FEED_CODES)[number], string> = {
  r03: "roadworks_r03",
  r01: "closed_roads_r01",
  r02: "closed_roadways_r02",
  d02: "danger_on_roadway_d02",
  d01: "accidents_d01",
  o05: "bad_road_conditions_o05",
  w05: "weather_w05",
};

export interface DatexSnapshot {
  fetchedAt: string;
  source?: "traffic" | "datasheet";
  situations: RoadHazard[];
}

export interface DatexResponse {
  status: number;
  body: string;
}

export type DatexTransport = (url: string) => Promise<DatexResponse | null>;

const memory: {
  lastAttemptAt: number;
  lastCheckAt: number;
  lastGood: DatexSnapshot | null;
  loading: Promise<DatexSnapshot | null> | null;
} = { lastAttemptAt: 0, lastCheckAt: 0, lastGood: null, loading: null };

/** What each address last said on this server; for the operator (`debug=1`). */
const answers = new Map<string, string>();

export function roadNoticesStatus() {
  return {
    source: memory.lastGood?.source ?? null,
    fetched_at: memory.lastGood?.fetchedAt ?? null,
    answers: Object.fromEntries(answers),
  };
}

async function ask(url: string): Promise<DatexResponse | null> {
  const started = Date.now();
  const response = await transport(url);
  const name = url === ROAD_STATUS_URL ? "traffic.api.bg" : url.slice(DATEX_INDEX_URL.length) || "datasheet.api.bg";
  answers.set(name, `${response?.status ?? "no answer"} in ${Date.now() - started} ms`);
  return response;
}

const liveTransport: DatexTransport = (url) =>
  url === ROAD_STATUS_URL ? roadStatusGet(url) : httpsDatexGet(url);

let transport: DatexTransport = liveTransport;

export function setDatexTransportForTests(next: DatexTransport | null) {
  transport = next ?? liveTransport;
}

export function resetDatexForTests() {
  memory.lastAttemptAt = 0;
  memory.lastCheckAt = 0;
  memory.lastGood = null;
  memory.loading = null;
  transport = liveTransport;
}

/** Newest file per feed code. The date in the filename changes through the day. */
export function discoverDatexFiles(html: string): string[] {
  const best = new Map<string, { date: string; file: string }>();
  const re = /(\d{8})_([a-z0-9_]+)_([a-z]\d{2})\.xml/gi;
  for (const match of html.matchAll(re)) {
    const date = match[1]!;
    const slug = match[2]!.toLowerCase();
    const code = match[3]!.toLowerCase();
    if (!(FEED_CODES as readonly string[]).includes(code)) continue;
    const prev = best.get(code);
    if (prev && prev.date >= date) continue;
    best.set(code, { date, file: `${date}_${slug}_${code}.xml` });
  }
  return FEED_CODES.flatMap((code) => {
    const row = best.get(code);
    return row ? [`${DATEX_FILES_BASE}/${row.file}`] : [];
  });
}

export function sofiaDateStamp(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sofia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return parts.replaceAll("-", "");
}

export function fallbackDatexUrls(now: Date): string[] {
  const stamp = sofiaDateStamp(now);
  return FEED_CODES.map(
    (code) => `${DATEX_FILES_BASE}/${stamp}_${FEED_SLUG[code]}.xml`
  );
}

/**
 * Notices for a plan. The first read after a quiet time takes a while (one big
 * file), so the plan waits only `waitMs`; the read goes on after the answer.
 */
export async function loadRoadHazards(
  now = Date.now(),
  waitMs = PLAN_WAIT_MS
): Promise<RoadHazard[]> {
  const loading = loadDatexSnapshot(now);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const snapshot = await Promise.race([
    loading,
    new Promise<"slow">((resolve) => {
      timer = setTimeout(() => resolve("slow"), waitMs);
    }),
  ]);
  clearTimeout(timer);
  if (snapshot === "slow") {
    runAfterResponse(() => loading, "road notices");
    return memory.lastGood?.situations ?? [];
  }
  return snapshot?.situations ?? [];
}

/**
 * Notices for the whole country. A copy under 15 minutes old is used as it is.
 * An older one (up to three hours) is still returned at once and renewed after
 * the answer. A failed read keeps the previous copy.
 */
export async function loadDatexSnapshot(
  now = Date.now()
): Promise<DatexSnapshot | null> {
  const isFresh = (row: DatexSnapshot) => now - Date.parse(row.fetchedAt) < DATEX_TTL_MS;
  const usable = (row: DatexSnapshot | null) =>
    row && now - Date.parse(row.fetchedAt) < DATEX_KEEP_MS ? row : null;

  if (memory.lastGood && isFresh(memory.lastGood)) return memory.lastGood;
  if (memory.loading) return usable(memory.lastGood) ?? memory.loading;
  if (now - memory.lastCheckAt >= CHECK_GAP_MS) {
    memory.lastCheckAt = now;
    // Past this server's own copy: another server may have renewed it.
    const stored = await readOsmCache(DATEX_CACHE_KEY, now, { skipMemory: isDatabaseConfigured() });
    if (isSnapshot(stored)) memory.lastGood = stored;
    if (memory.lastGood && isFresh(memory.lastGood)) return memory.lastGood;
  }
  const old = usable(memory.lastGood);
  if (now - memory.lastAttemptAt < DATEX_TTL_MS) return old;
  memory.lastAttemptAt = now;
  const loading = renew(now).finally(() => {
    memory.loading = null;
  });
  memory.loading = loading;
  if (!old) return loading;
  runAfterResponse(() => loading, "road notices");
  return old;
}

async function renew(now: number): Promise<DatexSnapshot | null> {
  try {
    const current = await readRoadStatus(now);
    let situations = current;
    if (!situations) {
      // A recent copy of the full list is better than the short one of the old files.
      const kept = memory.lastGood;
      if (kept?.source === "traffic" && now - Date.parse(kept.fetchedAt) < DATEX_KEEP_MS) {
        return kept;
      }
      const bodies = await fetchBodies(now);
      if (bodies.length === 0) {
        console.warn("[road notices] datasheet.api.bg gave no files");
        return memory.lastGood;
      }
      situations = parseBodies(bodies, now);
    }
    const snapshot: DatexSnapshot = {
      fetchedAt: new Date(now).toISOString(),
      source: current ? "traffic" : "datasheet",
      situations,
    };
    memory.lastGood = snapshot;
    await writeOsmCache({
      key: DATEX_CACHE_KEY,
      kind: "datex",
      payload: snapshot,
      ttlMs: DATEX_KEEP_MS,
      now: new Date(now),
    });
    return snapshot;
  } catch (error) {
    console.warn("[road notices] read failed:", (error as Error).name);
    return memory.lastGood;
  }
}

/**
 * The full list, asked by one server in 15 minutes. When the site refuses us
 * (401 or 403) nobody asks again for a day.
 */
async function readRoadStatus(now: number): Promise<RoadHazard[] | null> {
  if (await readOsmCache(REFUSED_KEY, now)) return null;
  if (!(await mayAsk(now))) return null;
  const response = await ask(ROAD_STATUS_URL);
  if (response?.status === 401 || response?.status === 403) {
    await writeOsmCache({
      key: REFUSED_KEY,
      kind: "datex",
      payload: { status: response.status },
      ttlMs: REFUSED_PAUSE_MS,
      now: new Date(now),
    });
    return null;
  }
  return parseRoadStatus(response?.body ?? "", new Date(now));
}

/** One server at a time; without a database each server decides for itself. */
async function mayAsk(now: number): Promise<boolean> {
  if (!isDatabaseConfigured()) return true;
  try {
    return await claimNakordoniSlot("lock:road-notices", DATEX_TTL_MS - 30_000, new Date(now));
  } catch {
    return false;
  }
}

async function fetchBodies(now: number): Promise<string[]> {
  const index = await ask(DATEX_INDEX_URL);
  // Without a connection the seven files would only wait as well.
  if (!index) return [];
  const discovered =
    index.status >= 200 && index.status < 300
      ? discoverDatexFiles(index.body)
      : [];
  if (discovered.length > 0) {
    const responses = await Promise.all(
      discovered.map((url) => ask(url))
    );
    return responses.flatMap((response) => {
      const body = xmlBody(response);
      return body ? [body] : [];
    });
  }
  const today = fallbackDatexUrls(new Date(now));
  const todayResponses = await Promise.all(today.map((url) => ask(url)));
  const bodies: string[] = [];
  const missing: string[] = [];
  today.forEach((url, index) => {
    const response = todayResponses[index];
    const body = xmlBody(response);
    if (body) bodies.push(body);
    else if (response?.status === 404) missing.push(url);
  });
  if (missing.length === 0) return bodies;
  const yesterdayStamp = sofiaDateStamp(new Date(now - 86_400_000));
  const yesterday = missing.map((url) =>
    url.replace(/\/\d{8}_/, `/${yesterdayStamp}_`)
  );
  const yesterdayResponses = await Promise.all(
    yesterday.map((url) => ask(url))
  );
  for (const response of yesterdayResponses) {
    const body = xmlBody(response);
    if (body) bodies.push(body);
  }
  return bodies;
}

function parseBodies(bodies: string[], now: number): RoadHazard[] {
  const seen = new Set<string>();
  const rows: RoadHazard[] = [];
  const at = new Date(now);
  for (const body of bodies) {
    for (const hazard of parseDatexSituations(body, { now: at })) {
      if (seen.has(hazard.id)) continue;
      seen.add(hazard.id);
      rows.push(hazard);
    }
  }
  return rows;
}

function xmlBody(response: DatexResponse | null | undefined): string | null {
  if (!response || response.status !== 200) return null;
  if (!response.body.includes("payloadPublication")) return null;
  return response.body;
}

function isSnapshot(value: unknown): value is DatexSnapshot {
  if (!value || typeof value !== "object") return false;
  const row = value as DatexSnapshot;
  return typeof row.fetchedAt === "string" && Array.isArray(row.situations);
}

async function roadStatusGet(url: string): Promise<DatexResponse | null> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": DATEX_USER_AGENT },
      signal: AbortSignal.timeout(ROAD_STATUS_TIMEOUT_MS),
      cache: "no-store",
    });
    const size = Number(response.headers.get("content-length") ?? 0);
    if (!response.ok || size > ROAD_STATUS_MAX_BYTES) {
      await response.body?.cancel();
      console.warn(`[road notices] traffic.api.bg answered ${response.status}`);
      return { status: response.status, body: "" };
    }
    return { status: response.status, body: await response.text() };
  } catch (error) {
    console.warn("[road notices] traffic.api.bg did not answer:", (error as Error).name);
    return null;
  }
}

function httpsDatexGet(url: string): Promise<DatexResponse | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: DatexResponse | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolve(value);
    };
    const req = https.get(
      url,
      {
        agent: legacyAgent,
        headers: {
          Accept: "application/xml, text/xml, text/html;q=0.9, */*;q=0.8",
          "User-Agent": DATEX_USER_AGENT,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 8_000_000) {
            req.destroy();
            finish(null);
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          finish({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      }
    );
    // Not req.setTimeout: that clock starts only once the connection stands, and
    // this host sometimes never answers the connection attempt.
    const deadline = setTimeout(() => {
      req.destroy();
      finish(null);
    }, FILE_TIMEOUT_MS);
    req.on("error", () => finish(null));
  });
}
