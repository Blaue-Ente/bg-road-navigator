import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getHereIncidents,
  hereKey,
  mergeIncidents,
} from "@/lib/api-clients/here-traffic";
import { getTomTomIncidents, tomtomKey } from "@/lib/api-clients/tomtom";
import { roadNoticesStatus } from "@/lib/hazards/datex";
import { loadOfficialIncidents, withOfficial } from "@/lib/hazards/on-map";
import { runAfterResponse } from "@/lib/server/background";
import { EuropeBboxSchema } from "@/lib/server/geo-schema";
import { limitOr429 } from "@/lib/server/rate-limit";
import { callsThisMonth, monthlyLimit, refreshBudget } from "@/lib/traffic/provider-budget";

/** Long enough for the agency's big file to finish loading after the answer. */
export const maxDuration = 60;

/** The operator's check waits to see how the read ends. */
const OFFICIAL_DEBUG_WAIT_MS = 30_000;

const MAX_INCIDENTS = 400;
const SEVERITY_RANK = { critical: 0, major: 1, moderate: 2, minor: 3 } as const;

const TrafficQuerySchema = z.object({
  bbox: z.string().max(80).optional(),
  zoom: z.coerce.number().min(3).max(18).optional(),
  debug: z.enum(["0", "1"]).default("0"),
});

/** What all servers asked this month; plain numbers for the operator. */
async function monthlyCalls() {
  const products = ["here", "incidents", "flow", "search"] as const;
  await Promise.all(products.map((product) => refreshBudget(product)));
  return Object.fromEntries(
    products.map((product) => [
      product === "here" ? "here_incidents" : `tomtom_${product}`,
      { used: callsThisMonth(product), limit: monthlyLimit(product) },
    ])
  );
}

export async function GET(request: NextRequest) {
  const limited = limitOr429(request, "traffic", 60);
  if (limited) return limited;
  try {
    const searchParams = request.nextUrl.searchParams;
    const parsed = TrafficQuerySchema.safeParse({
      bbox: searchParams.get("bbox") ?? undefined,
      zoom: searchParams.get("zoom") ?? undefined,
      debug: searchParams.get("debug") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query parameters", code: "INVALID_QUERY" },
        { status: 400 }
      );
    }

    let boundingBox: { w: number; s: number; e: number; n: number } | null =
      null;
    if (parsed.data.bbox) {
      const parts = parsed.data.bbox.split(",").map(Number);
      const candidate = {
        w: parts[0],
        s: parts[1],
        e: parts[2],
        n: parts[3],
      };
      const bboxParsed = EuropeBboxSchema.safeParse(candidate);
      if (!bboxParsed.success) {
        return NextResponse.json(
          { error: "Invalid bbox", code: "INVALID_BBOX" },
          { status: 400 }
        );
      }
      boundingBox = bboxParsed.data;
    }

    let tomtomError: string | null = null;
    let hereError: string | null = null;
    // Each provider answers per one-degree tile and shares those tiles between
    // drivers for a few minutes (see lib/traffic/tiles.ts), so this stays cheap.
    // HERE is the main source. TomTom has few free calls a month and is asked
    // only when HERE has no key or a tile of it failed.
    // Bulgaria's own Road Infrastructure Agency comes first: its notices are official.
    const [official, here] = boundingBox
      ? await Promise.all([
          loadOfficialIncidents(
            boundingBox,
            (task) => runAfterResponse(task, "road notices"),
            parsed.data.debug === "1" ? OFFICIAL_DEBUG_WAIT_MS : undefined
          ),
          getHereIncidents(boundingBox, { onError: (message) => (hereError = message) }),
        ])
      : [[], []];
    const needsTomTom = boundingBox !== null && (hereKey() === null || hereError !== null);
    const tomtom =
      boundingBox && needsTomTom
        ? await getTomTomIncidents(boundingBox, { onError: (message) => (tomtomError = message) })
        : [];
    const incidents = withOfficial(official, mergeIncidents(here, tomtom))
      .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
      .slice(0, MAX_INCIDENTS);

    return NextResponse.json({
      flow: [],
      incidents,
      ...(parsed.data.debug === "1"
        ? {
            official_notices: official.length,
            official_status: roadNoticesStatus(),
            tomtom_configured: Boolean(tomtomKey()),
            tomtom_error: tomtomError,
            here_configured: Boolean(hereKey()),
            here_error: hereError,
            calls_this_month: await monthlyCalls(),
          }
        : {}),
    });
  } catch (error) {
    console.error("Traffic API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch traffic data", code: "TRAFFIC_FETCH_FAILED" },
      { status: 500 }
    );
  }
}
