import { NextRequest, NextResponse } from "next/server";
import { EuropeBboxSchema } from "@/lib/server/geo-schema";
import { clientIpFromHeaders, rateLimit } from "@/lib/server/rate-limit";
import { WEIGH_STATIONS_GENERATED, weighStationsIn } from "@/lib/truck/weigh-stations";

/**
 * Lorry weigh stations from OpenStreetMap (ODbL), built monthly with the
 * speed cameras (`scripts/speed-cameras/build.py`). Local file only: no
 * outside call. Used by truck mode (beta).
 */
export async function GET(request: NextRequest) {
  const limit = rateLimit(
    `weigh-stations:${clientIpFromHeaders(request.headers)}`,
    120,
    60_000
  );
  if (!limit.ok) {
    return NextResponse.json({ stations: [] }, { status: 429 });
  }
  const params = request.nextUrl.searchParams;
  const parsed = EuropeBboxSchema.safeParse({
    w: Number(params.get("w")),
    s: Number(params.get("s")),
    e: Number(params.get("e")),
    n: Number(params.get("n")),
  });
  if (!parsed.success || parsed.data.e - parsed.data.w > 16 || parsed.data.n - parsed.data.s > 12) {
    return NextResponse.json({ error: "Invalid bbox" }, { status: 400 });
  }
  return NextResponse.json(
    {
      stations: weighStationsIn(parsed.data),
      generated: WEIGH_STATIONS_GENERATED,
      source: "OpenStreetMap contributors, ODbL",
    },
    { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } }
  );
}
