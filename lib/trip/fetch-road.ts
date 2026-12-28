import type { Locale } from "@/lib/i18n/locale";
import type { TripPlannerResult } from "@/lib/planner/types";
import type { DetourRoute } from "@/lib/trip/reroute";
import type { Route } from "@/types/route.types";

const SERVER_WAIT_MS = 15_000;

/** A road from our server through the given points, or null when there is none to follow. */
export async function fetchRoad(input: {
  points: ReadonlyArray<{ lng: number; lat: number; label?: string; radius_m?: number }>;
  heading: number | null;
  locale: Locale;
  plan: TripPlannerResult;
}): Promise<DetourRoute | null> {
  const { points, heading, locale, plan } = input;
  const truck = plan.truck;
  const response = await fetch("/api/route", {
    method: "POST",
    // A phone can show a connection that carries nothing: do not wait on it.
    signal: AbortSignal.timeout(SERVER_WAIT_MS),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      locale,
      ...(truck ? { truck } : {}),
      // The new road goes on in the driver's direction, not back with a U-turn.
      ...(heading != null ? { heading } : {}),
      points: points.map((point, i) => ({
        id: `p${i}`,
        label: (point.label || "point").slice(0, 160),
        coords: {
          lng: point.lng,
          lat: point.lat,
          ...(point.radius_m != null ? { radius_m: point.radius_m } : {}),
        },
        source: "user",
      })),
    }),
  });
  if (!response.ok) return null;
  const route = (await response.json()) as Route;
  // A straight-line estimate is no road to follow.
  if (route.routing_source === "estimate" || (route.geometry?.coordinates?.length ?? 0) < 2) {
    return null;
  }
  // The fallback router knows only cars. A lorry is not sent down such a road
  // without a word, unless its plan came from there and already says so.
  if (truck && route.routing_source !== "valhalla" && plan.route.routing_source === "valhalla") {
    return null;
  }
  return {
    geometry: route.geometry,
    distance_km: route.distance_km,
    duration_min: route.duration_min,
    maneuvers: route.maneuvers,
  };
}
