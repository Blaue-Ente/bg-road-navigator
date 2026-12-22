import { NextRequest, NextResponse } from "next/server";
import { readOciGeoConfig } from "@/lib/api-clients/oci-geo";
import { fetchSpeedLimits } from "@/lib/api-clients/speed-limits";
import { decodePolyline } from "@/lib/geo/polyline";
import { limitOr429 } from "@/lib/server/rate-limit";
import { MAX_LIMIT_POINTS } from "@/lib/trip/speed-limits";

const MAX_LINE_CHARS = 12_000;

/**
 * GET /api/speed-limits?line=<polyline6>: posted limits along a piece of the
 * planned road (OpenStreetMap). `available: false` when this server has no
 * source for them.
 */
export async function GET(request: NextRequest) {
  const limited = limitOr429(request, "speed-limits", 30);
  if (limited) return limited;
  const line = request.nextUrl.searchParams.get("line") ?? "";
  const points = line.length <= MAX_LINE_CHARS ? decodePolyline(line, 6) : [];
  const valid =
    points.length >= 2 &&
    points.length <= MAX_LIMIT_POINTS &&
    points.every(([lng, lat]) => lng >= -25 && lng <= 45 && lat >= 34 && lat <= 72);
  if (!valid) {
    return NextResponse.json({ error: "Invalid line", code: "INVALID_LINE" }, { status: 400 });
  }
  const noStore = { headers: { "Cache-Control": "no-store" } };
  const config = readOciGeoConfig();
  if (!config) return NextResponse.json({ available: false, ranges: [] }, noStore);
  const ranges = await fetchSpeedLimits(line, config);
  if (!ranges) {
    return NextResponse.json({ error: "Limits unavailable", code: "UPSTREAM" }, { status: 502, ...noStore });
  }
  return NextResponse.json(
    { available: true, ranges },
    { headers: { "Cache-Control": "private, max-age=86400" } }
  );
}
