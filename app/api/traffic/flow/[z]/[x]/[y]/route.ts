import { NextRequest } from "next/server";
import { limitOr429 } from "@/lib/server/rate-limit";
import { resolveSiteUrl } from "@/lib/site/site-url";
import {
  budgetAllows,
  noteCall,
  noteRefusal,
  refreshBudget,
  settleBudget,
} from "@/lib/traffic/provider-budget";
import {
  EMPTY_PNG,
  cdnSeconds,
  flowServerKey,
  parseTile,
  tomtomFlowUrl,
} from "@/lib/traffic/flow-tiles";
import { runAfterResponse } from "@/lib/server/background";

/**
 * One TomTom traffic-flow tile, shared by every driver at the CDN for
 * TomTom's own max-age (30-120 s). Only a CDN miss reaches this code and
 * counts against the month's TomTom calls; nothing is written to our database
 * except the call count.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ z: string; x: string; y: string }> }
) {
  const { z, x, y } = await params;
  const tile = parseTile(z, x, y);
  if (!tile) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  const key = flowServerKey();
  if (!key) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

  const limited = limitOr429(request, "traffic-flow", 300);
  if (limited) return limited;

  await refreshBudget("flow");
  if (!budgetAllows("flow")) return limitedResponse();

  const headers: Record<string, string> = { Accept: "image/png" };
  if (key.needsReferer) {
    const site = resolveSiteUrl();
    headers.Referer = `${site}/`;
    headers.Origin = site;
  }

  let upstream: Response;
  try {
    upstream = await fetch(tomtomFlowUrl(tile, key.key), {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    return new Response(null, { status: 504, headers: { "Cache-Control": "no-store" } });
  }
  void noteCall("flow");
  runAfterResponse(() => settleBudget("flow"), "traffic-flow count");

  if (!upstream.ok) {
    noteRefusal("flow", upstream.status);
    if (upstream.status === 403 || upstream.status === 429) return limitedResponse();
    return new Response(null, {
      status: upstream.status === 404 ? 404 : 502,
      headers: { "Cache-Control": "no-store" },
    });
  }
  const body = new Uint8Array(await upstream.arrayBuffer());
  return pngResponse(body, cdnSeconds(upstream.headers.get("cache-control")));
}

/** An empty tile: the map stays clean, and the layer panel says why. */
function limitedResponse() {
  return pngResponse(EMPTY_PNG, 300, { "X-Flow-Limited": "1" });
}

function pngResponse(body: Uint8Array, seconds: number, extra: Record<string, string> = {}) {
  return new Response(body as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      // The browser keeps it for the same short time; the CDN shares it between drivers.
      "Cache-Control": `public, max-age=${seconds}`,
      "CDN-Cache-Control": `public, max-age=${seconds}`,
      "Vercel-CDN-Cache-Control": `public, max-age=${seconds}`,
      ...extra,
    },
  });
}
