import { haversineKm } from "@/lib/geo/haversine";
import { decodePolyline } from "@/lib/geo/polyline";
import {
  failureFromError,
  failureFromStatus,
  logGeo,
  ociFetch,
  VALHALLA_TIMEOUT_MS,
  type OciGeoConfig,
} from "@/lib/api-clients/oci-geo";
import type { LimitRange } from "@/lib/trip/speed-limits";

/**
 * Posted speed limits along a road, from OpenStreetMap's `maxspeed` through
 * our Valhalla (`trace_attributes`). OSRM knows none, so without Valhalla
 * there is no sign.
 */
interface TraceResponse {
  shape?: string;
  units?: string;
  edges?: Array<{
    speed_limit?: number | "unlimited";
    begin_shape_index?: number;
    end_shape_index?: number;
  }>;
}

const KM_PER_MILE = 1.609344;
/** The matched road must be the road that was asked about. */
const LENGTH_SHARE = 0.04;

function lineKm(points: Array<[number, number]>): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const [aLng, aLat] = points[i - 1]!;
    const [bLng, bLat] = points[i]!;
    cum.push(cum[i - 1]! + haversineKm({ lng: aLng, lat: aLat }, { lng: bLng, lat: bLat }));
  }
  return cum;
}

/** Null when the answer does not describe this line. */
export function mapTraceLimits(payload: unknown, line: string): LimitRange[] | null {
  if (!payload || typeof payload !== "object") return null;
  const data = payload as TraceResponse;
  if (!Array.isArray(data.edges)) return null;
  const asked = lineKm(decodePolyline(line, 6)).at(-1) ?? 0;
  const matched = lineKm(decodePolyline(data.shape ?? "", 6));
  const total = matched.at(-1) ?? 0;
  if (asked <= 0 || Math.abs(total - asked) > Math.max(0.1, asked * LENGTH_SHARE)) return null;
  const scale = asked / total;
  const toKmh = data.units === "miles" ? KM_PER_MILE : 1;
  const round = (km: number) => Math.round(km * 1000) / 1000;

  const ranges: LimitRange[] = [];
  for (const edge of data.edges) {
    const from = matched[edge.begin_shape_index ?? -1];
    const to = matched[edge.end_shape_index ?? -1];
    if (from == null || to == null || to <= from) continue;
    const raw = edge.speed_limit;
    const limit =
      raw === "unlimited" ? 0 : typeof raw === "number" ? Math.round(raw * toKmh) : null;
    if (limit == null || (limit !== 0 && (limit < 5 || limit > 140))) continue;
    const row = { from_km: round(from * scale), to_km: round(to * scale), limit };
    const last = ranges.at(-1);
    if (last && last.limit === limit && row.from_km - last.to_km < 0.005) last.to_km = row.to_km;
    else ranges.push(row);
  }
  return ranges;
}

export function buildTraceBody(line: string): Record<string, unknown> {
  return {
    encoded_polyline: line,
    // The line is Valhalla's own road: walk it, and match it only if that fails.
    shape_match: "walk_or_snap",
    costing: "auto",
    units: "kilometers",
    filters: {
      action: "include",
      attributes: ["edge.speed_limit", "edge.begin_shape_index", "edge.end_shape_index", "shape"],
    },
  };
}

export async function fetchSpeedLimits(
  line: string,
  config: OciGeoConfig
): Promise<LimitRange[] | null> {
  let outcome: string;
  try {
    const response = await ociFetch(
      `${config.baseUrl}/valhalla/trace_attributes`,
      config.apiKey,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildTraceBody(line)),
        next: { revalidate: 0 },
      },
      VALHALLA_TIMEOUT_MS
    );
    if (response.ok && response.status < 300) {
      const ranges = mapTraceLimits(await response.json(), line);
      if (ranges) return ranges;
      outcome = "mismatch";
    } else {
      outcome = `${failureFromStatus(response.status)}-${response.status}`;
    }
  } catch (error) {
    outcome = failureFromError(error);
  }
  logGeo("routing", { provider: "valhalla", request: "speed_limits", outcome });
  return null;
}
