import { BORDER_CROSSINGS } from "@/lib/constants/border-crossings";
import type { Locale } from "@/lib/i18n/locale";
import { catalog } from "@/lib/i18n/locale";
import { OSM_ATTRIBUTION } from "@/lib/planner/osm-attribution";
import { DEFAULT_TRIP_PREFERENCES } from "@/lib/planner/preferences";
import type { BorderChoice, TripPlannerResult, WaitEstimate } from "@/lib/planner/types";
import { localTypicalMinutes } from "@/lib/planner/wait";
import { borderKmOf, minutesBetween } from "@/lib/trip/pace";
import type { DetourRoute } from "@/lib/trip/reroute";
import type { Route } from "@/types/route.types";

/** A wait from a provider becomes our own table's: theirs may not be kept. */
function ownWait(border: BorderChoice, plan: TripPlannerResult, at?: Date): BorderChoice {
  if (!at && border.wait.source === "local_typical" && !border.wait.traffic_delay_min) return border;
  const words = catalog(plan.locale ?? "bg").planner.wait;
  const crossing = BORDER_CROSSINGS.find((row) => row.id === border.border_id);
  const eta = at ?? (border.wait.eta_iso ? new Date(border.wait.eta_iso) : new Date(plan.depart_at));
  const minutes = localTypicalMinutes(crossing?.typical_wait_minutes ?? null, eta, "Europe/Sofia");
  const wait: WaitEstimate = {
    source: minutes == null ? "unavailable" : "local_typical",
    estimate: true,
    minutes: minutes ?? 0,
    metric: minutes == null ? "none" : "wait_min",
    quality: null,
    queue_now: null,
    observed_at: null,
    age_min: null,
    age_label: "",
    label_bg: minutes == null ? words.noWaitData : words.localTypical,
    attribution: null,
    eta_iso: at?.toISOString() ?? border.wait.eta_iso ?? null,
  };
  return { ...border, reason: "", wait };
}

/**
 * The plan as it may stay on the device for weeks: without waits, prices and
 * delays from providers whose terms allow them only for a short time (and which
 * would be old by the time they are read), and without the second road.
 */
export function planForOffline(plan: TripPlannerResult): TripPlannerResult {
  return {
    ...plan,
    offline: "trip",
    border: {
      chosen: plan.border.chosen ? ownWait(plan.border.chosen, plan) : null,
      alternatives: plan.border.alternatives.map((border) => ownWait(border, plan)),
      note: "",
    },
    why_this_route: plan.why_this_route.filter(
      (reason) => reason.code !== "border_wait" && reason.code !== "incident"
    ),
    fuel_averages: [],
    recommended_fuel: null,
    stops: plan.stops.map((stop) => ({
      ...stop,
      price: null,
      advice: null,
      cheapest_of: null,
      price_band: stop.price_band ? "grey" : null,
      average_label_bg: null,
      price_label_bg: null,
      price_delta_label_bg: null,
      price_source_label_bg: null,
      price_note: stop.price_note ?? (stop.price ? "price unknown" : null),
    })),
    route_options: undefined,
  };
}

/** What the map and the trip bar read, made from a plan. */
export function routeOfPlan(plan: TripPlannerResult): Route {
  const { origin, destination } = plan.route;
  return {
    id: `offline-${plan.generated_at}`,
    origin: { id: "origin", label: origin.label, coords: { lng: origin.lng, lat: origin.lat } },
    destination: {
      id: "destination",
      label: destination.label,
      coords: { lng: destination.lng, lat: destination.lat },
    },
    waypoints: [],
    distance_km: plan.route.distance_km,
    duration_min: plan.route.duration_min,
    geometry: plan.route.geometry,
    maneuvers: plan.route.maneuvers,
    routing_source: plan.route.routing_source,
    alternatives: [],
  };
}

/** A plan for a road found on the device: the road and its turns, nothing else. */
export function drivePlan(input: {
  from: { lng: number; lat: number; label: string };
  to: { lng: number; lat: number; label: string };
  road: DetourRoute;
  locale: Locale;
  warning: string;
  now: Date;
}): TripPlannerResult {
  const { from, to, road, now } = input;
  const at = now.toISOString();
  return {
    generated_at: at,
    planner: "deterministic",
    offline: "road",
    locale: input.locale,
    depart_at: at,
    vehicle: {
      vehicle_type: "car",
      fuel_type: "diesel",
      energy: "fuel",
      capacity: 50,
      consumption_per_100: 7,
      level: 1,
      reserve: 0.1,
      from_profile: false,
    },
    route: {
      distance_km: road.distance_km,
      duration_min: road.duration_min,
      total_min: road.duration_min,
      arrive_at: new Date(now.getTime() + road.duration_min * 60_000).toISOString(),
      breaks_min: 0,
      // The type knows the two servers only; "osrm" is the one that says "cars only".
      routing_source: "osrm",
      origin: from,
      destination: to,
      geometry: road.geometry,
      maneuvers: road.maneuvers,
      border_waypoint: null,
    },
    border: { chosen: null, alternatives: [], note: "" },
    stops: [],
    fuel_averages: [],
    community: { penalty_min: 0, notes: [] },
    tolls: [],
    export: { google_url: null, apple_url: null, waze_url: null, leg_count: 0 },
    warnings: [input.warning],
    preferences: { ...DEFAULT_TRIP_PREFERENCES },
    attribution: OSM_ATTRIBUTION,
    checklist: {
      vignettes: [],
      toll_sections: [],
      documents: [],
      winter: [],
      kit: [],
      safety: [],
      safety_closing: null,
      bg_links: [],
    },
    road_hazards: [],
    road_hazard_attribution: null,
    attention_segments: [],
    attention_attribution: null,
    weather: { segments: [], warnings: [], attribution: "" },
    why_this_route: [],
    recommended_fuel: null,
  };
}

/**
 * The way back of a saved trip: its road the other way round, the same car and
 * habits, and the border with our own usual wait for the new hour. The stops
 * are not taken over: most lie on the other side of the road.
 */
export function wayBackPlan(input: {
  plan: TripPlannerResult;
  road: DetourRoute;
  locale: Locale;
  warning: string;
  now: Date;
}): TripPlannerResult {
  const { plan, now } = input;
  const back: TripPlannerResult = {
    ...drivePlan({ ...input, from: plan.route.destination, to: plan.route.origin }),
    vehicle: { ...plan.vehicle, level: 1 },
    preferences: plan.preferences,
    ...(plan.truck ? { truck: plan.truck } : {}),
  };
  back.route.routing_source = plan.truck ? plan.route.routing_source : "osrm";
  const chosen = plan.border.chosen;
  if (!chosen) return back;
  back.border = { chosen, alternatives: [], note: "" };
  const atKm = borderKmOf(back);
  if (atKm == null) return { ...back, border: { chosen: null, alternatives: [], note: "" } };
  const there = new Date(now.getTime() + minutesBetween(back.route, 0, atKm) * 60_000);
  const border = ownWait(chosen, plan, there);
  const total = back.route.duration_min + border.wait.minutes;
  return {
    ...back,
    border: { chosen: border, alternatives: [], note: "" },
    route: {
      ...back.route,
      total_min: total,
      arrive_at: new Date(now.getTime() + total * 60_000).toISOString(),
    },
  };
}
