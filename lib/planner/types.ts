import type { RouteManeuver } from "@/types/route.types";
import type { VignetteLink } from "@/lib/constants/vignettes";
import type { PriceBand } from "@/lib/fuel-prices/bands";
import type { RoadHazard } from "@/lib/hazards/types";
import type { Hotspot } from "@/lib/hotspots/types";
import type { TripPreferences } from "@/lib/planner/preferences";
import type { PlanCosts } from "@/lib/costs/estimate";
import type { GeoPoint } from "@/types/route.types";
import type { Locale } from "@/lib/i18n/locale";

/** Stable codes Stage 3 can branch on. Bulgarian copy lives in the *_bg fields. */
export type WaitSource =
  | "forecast"
  | "day_stats"
  | "current"
  | "local_typical"
  | "unavailable"
  | "hatarinfo";

export type StopKind = "fuel" | "charge" | "rest" | "overnight" | "sight";

export type PlanPriceSource =
  | "e-control"
  | "tankerkoenig"
  | "nakordoni"
  | "fuelo"
  | "community";

export type { PriceBand };

/** National Weekly Oil Bulletin figure for one country on this route. */
export interface FuelCountryAverage {
  country_code: string;
  /** Historic name; holds text in the plan's locale. */
  country_name_bg: string;
  fuel: "diesel" | "petrol" | "lpg" | "electric";
  price_eur_per_l: number | null;
  week: string | null;
  /** Historic name; holds text in the plan's locale. */
  week_label_bg: string | null;
  source: "ec-oil-bulletin" | "fuelo" | null;
  /** Historic name; holds text in the plan's locale. */
  source_label_bg: string;
  /** Historic name; holds text in the plan's locale. */
  label_bg: string;
}

export interface FuelAdvice {
  cheaper_than_avg_per_l: number;
  est_savings_eur: number;
  basis: "official" | "community";
  liters: number;
  national_avg_per_l: number;
  station_per_l: number;
}

export interface PlaceFlagSummary {
  flag: string;
  weight: number;
}

export interface ChecklistItem {
  id: string;
  title: string;
  detail: string;
  country_code: string | null;
  href: string | null;
  link_label?: string | null;
  link_role?: "shop" | "info" | null;
  charge_kind?: "vignette" | "distance_toll";
  validity_bg?: string | null;
  checked_on?: string | null;
}

export interface SafetyNote {
  id: string;
  kind: "law" | "advice";
  title: string;
  detail: string;
}

export interface PlanChecklist {
  vignettes: ChecklistItem[];
  toll_sections: ChecklistItem[];
  documents: ChecklistItem[];
  winter: ChecklistItem[];
  kit: ChecklistItem[];
  /** What to bring and arrange. Absent on plans saved before it existed. */
  prep?: ChecklistItem[];
  /** Bulgarian rules. Empty when the route does not enter Bulgaria. */
  safety: SafetyNote[];
  safety_closing: string | null;
  /** Official pages for the Bulgarian part of the trip. No scraping. */
  bg_links: ChecklistItem[];
}

export interface RouteWeatherSegment {
  eta: string;
  lat: number;
  lng: number;
  distance_from_start_km: number;
  /** Expected whereabouts at `eta`, e.g. "Niš, Serbia". Absent on older saved plans. */
  place?: string | null;
  temperature_c: number | null;
  weather_code: number | null;
  wind_kmh: number | null;
  precipitation_mm: number | null;
  /** Historic name; holds text in the plan's locale. */
  summary_bg: string;
}

export interface RouteWeatherWarning {
  source: "meteoalarm" | "open-meteo";
  severity: "minor" | "moderate" | "severe";
  title: string;
  detail: string;
  country_code: string | null;
}

export interface RouteWeather {
  segments: RouteWeatherSegment[];
  warnings: RouteWeatherWarning[];
  attribution: string;
}

export interface WhyReason {
  code:
    | "border_wait"
    | "time_delta"
    | "distance_delta"
    | "incident"
    | "preference"
    | "road_hazard"
    | "attention_segment";
  title: string;
  detail: string;
  delta_min: number | null;
  delta_km: number | null;
}

export interface OsmAttribution {
  text: "© OpenStreetMap contributors";
  license: "ODbL";
  href: "https://www.openstreetmap.org/copyright";
}

export interface NakordoniAttribution {
  text: string;
  href: string;
  terms: string;
}

export interface WaitEstimate {
  source: WaitSource;
  /** Always true: Explorer data is delayed, and every fallback is an estimate. */
  estimate: true;
  minutes: number;
  /** What `minutes` counts. Day-stats publishes a typical-week median queue. */
  metric: "wait_min" | "typical_queue" | "none";
  quality: "high" | "low" | null;
  queue_now: number | null;
  observed_at: string | null;
  age_min: number | null;
  age_label: string;
  label_bg: string;
  attribution: NakordoniAttribution | null;
  /** True when both markets of this crossing are outside the Nakordoni license. */
  unlicensed_market?: boolean;
  /** TomTom delay near the crossing. Present only for an unlicensed market. */
  traffic_delay_min?: number | null;
  /** Wait at departure-time "now" when it differs from arrival-time wait. */
  now_minutes?: number | null;
  /** When the "now" value was measured; it is hidden once older than an hour. */
  now_observed_at?: string | null;
  /** Border reach instant used for the arrival wait estimate. */
  eta_iso?: string | null;
}

export interface BorderChoice {
  border_id: string;
  name_bg: string;
  name_en: string;
  coords: GeoPoint;
  ppid: string | null;
  drive_min: number;
  distance_km: number;
  community_penalty_min: number;
  total_min: number;
  chosen: boolean;
  reason_code:
    | "lowest_total"
    | "slower_than_best"
    | "preferred"
    | "serbia_hungary"
    | "on_path";
  reason: string;
  wait: WaitEstimate;
}

export interface PlanPrice {
  amount: number;
  currency: "EUR";
  unit: "L";
  source: PlanPriceSource;
  observed_at: string;
}

/** A hotel the map names near an overnight stop. Ratings and prices are not part of it. */
export interface PlanHotel {
  name: string;
  stars: number | null;
  coords: GeoPoint;
  /** Extra driving off the route, in km, when known. */
  detour_km: number | null;
}

export interface PlanStop {
  id: string;
  kinds: StopKind[];
  title: string;
  reason: string;
  coords: GeoPoint;
  distance_from_start_km: number;
  /** Driving time from departure, excluding border wait. */
  driving_min: number;
  eta: string;
  detour_km: number | null;
  brand: string | null;
  place_name: string | null;
  on_motorway_service: boolean;
  place_id: string | null;
  place_source: "osm" | "openstreetmap" | "openchargemap" | "calculated";
  price: PlanPrice | null;
  advice: FuelAdvice | null;
  /**
   * How many stations with a known price near this stop it was the cheapest of,
   * itself included. Null or absent (older plans) when not known to be.
   */
  cheapest_of?: number | null;
  /** Null when the stop is not a fuel stop. Grey means no station price. */
  price_band: PriceBand | null;
  /** Historic name; holds text in the plan's locale. */
  average_label_bg: string | null;
  /** Historic name; holds text in the plan's locale. */
  price_label_bg: string | null;
  /** Historic name; holds text in the plan's locale. */
  price_delta_label_bg: string | null;
  /** Historic name; holds text in the plan's locale. */
  price_source_label_bg: string | null;
  flags: PlaceFlagSummary[];
  /** Scenic sights are optional and can be skipped. */
  optional: boolean;
  /** "price unknown" when `price` is null. Never a guessed amount. */
  price_note: "price unknown" | null;
  /** False on overnight stops. Hotel ratings are not wired up. */
  ratings_available: false | null;
  lodging_note: string | null;
  /** OSM star class, 1–5, when the place tag says so. Null when unknown. */
  stars: number | null;
  /** The hotel the map names near an overnight stop, when one is named. */
  hotel?: PlanHotel | null;
  /** Minutes asleep after this stop; set only on the overnight anchor stop. */
  sleep_min?: number | null;
  /** IANA zone for the 08:00 wake after this overnight stop. */
  wake_time_zone?: string | null;
  /** Minutes spent at this stop off the driving clock. */
  dwell_min?: number | null;
  /** IANA zone at this stop for display. */
  time_zone?: string | null;
}

export interface CommunityNote {
  /** A stretch (bad road): road kilometres where it starts and ends. */
  from_km?: number;
  to_km?: number;
  id: string;
  category: string;
  title: string;
  penalty_min: number;
  distance_km: number;
  age_label: string;
}

export type RouteChoice =
  | { kind: "border"; border_id: string }
  | { kind: "valhalla_alternate" };

export interface RouteOptionSummary {
  id: "primary" | "alternative";
  role: "primary" | "alternative";
  source: "border" | "valhalla" | "direct";
  border_id: string | null;
  label: string;
  distance_km: number;
  drive_min: number;
  wait_min: number;
  total_min: number;
  countries: string[];
  vignette_codes: string[];
  toll_codes: string[];
  geometry: GeoJSON.LineString;
}

export interface RouteOptionsBlock {
  primary: RouteOptionSummary;
  alternative: RouteOptionSummary | null;
  unavailable_reason:
    | null
    | "same_country"
    | "too_short"
    | "no_divergent_path"
    | "constraints";
}

/** A chain restaurant close to the road, with the time the plan expects to pass it. */
export interface PlanFoodSpot {
  id: string;
  chain: string;
  name: string;
  coords: GeoPoint;
  distance_from_start_km: number;
  eta: string;
  detour_km: number;
}

export interface TripPlannerResult {
  generated_at: string;
  planner: "deterministic";
  /** Present on new plans; text fields match this locale. */
  locale?: Locale;
  depart_at: string;
  vehicle: {
    /** The garage car this plan was made for, when one was used. */
    vehicle_id?: string | null;
    vehicle_type: "car" | "ev" | "truck" | "motorcycle";
    fuel_type: "diesel" | "petrol" | "lpg" | "electric";
    energy: "fuel" | "charge";
    capacity: number;
    consumption_per_100: number;
    level: number;
    reserve: number;
    from_profile: boolean;
  };
  route: {
    distance_km: number;
    duration_min: number;
    total_min: number;
    /** Wall-clock arrival at destination, including overnight sleep. */
    arrive_at?: string;
    /** Sum of stop dwell minutes on the route. */
    breaks_min?: number;
    routing_source: "valhalla" | "osrm";
    /** What an "interesting road" request did to the road; absent on the fast pace. */
    scenic?: import("@/lib/api-clients/road-route").ScenicInfo;
    origin: {
      label: string;
      lng: number;
      lat: number;
      time_zone?: string;
    };
    destination: {
      label: string;
      lng: number;
      lat: number;
      time_zone?: string;
    };
    geometry: GeoJSON.LineString;
    /** Turn list for the beta "next turn" view. Absent on older plans. */
    maneuvers?: RouteManeuver[];
    border_waypoint: { label: string; lng: number; lat: number } | null;
    /**
     * Set when trip mode replanned the road from the driver's position
     * (`lib/trip/reroute.ts`): kilometres then count from that point, and these
     * carry the driving since the last rest and since the last night.
     */
    rest_carry_km?: number;
    day_carry_km?: number;
    /**
     * The same in minutes at the wheel. Kilometres alone are not enough: the
     * new road may be a short, slow one, and its average says nothing about
     * the motorway already behind.
     */
    rest_carry_min?: number;
    day_carry_min?: number;
    /** Ids of the last rest and night behind; keep a notice the same one across new roads. */
    rest_anchor?: string | null;
    day_anchor?: string | null;
    /** Driving minutes by kilometre, joined from the new and the planned road. */
    pace?: import("@/lib/trip/pace").Pace;
    reroute_count?: number;
    /** Kilometres driven since the tank (or battery) was last at `level`. */
    fuel_carry?: { km: number; level: number };
    /** The stop the last new road leads to; refusing it asks for another road. */
    leads_to?: string | null;
    /** Stops added on the way; the road goes out of its way for them. */
    added_stops?: Array<{ id: string; km: number }>;
    /** Pauses on this road long enough to be a rest (`lib/trip/pause.ts`). */
    pauses?: Array<{ id: string; km: number; min: number }>;
  };
  border: {
    chosen: BorderChoice | null;
    alternatives: BorderChoice[];
    note: string;
  };
  stops: PlanStop[];
  /** One row per country the route crosses, in travel order. */
  fuel_averages: FuelCountryAverage[];
  community: {
    penalty_min: number;
    notes: CommunityNote[];
  };
  tolls: VignetteLink[];
  export: {
    google_url: string | null;
    apple_url: string | null;
    waze_url: string | null;
    leg_count: number;
  };
  warnings: string[];
  preferences: TripPreferences;
  attribution: OsmAttribution;
  checklist: PlanChecklist;
  /** Rough trip costs. Absent on plans saved before they existed. */
  costs?: PlanCosts;
  /** The day the driver comes back, when given; the costs then include the way back. */
  return_at?: string | null;
  /** Fast-food chains along the way. Absent on plans saved before it existed. */
  food_spots?: PlanFoodSpot[];
  /** АПИ situations on the Bulgarian part of the route. Empty when none match. */
  road_hazards: RoadHazard[];
  road_hazard_attribution: string | null;
  /** Clustered injury and fatal accidents on the driven line. */
  attention_segments: Hotspot[];
  attention_attribution: string | null;
  weather: RouteWeather;
  why_this_route: WhyReason[];
  recommended_fuel: { stop_id: string; advice: FuelAdvice } | null;
  route_options?: RouteOptionsBlock;
  /** Who drives when; only with several drivers who chose to swap at night. */
  driver_plan?: import("@/lib/planner/driver-plan").DriverPlan | null;
  /** Read from the device: a saved trip, or a road found on the offline map. */
  offline?: "trip" | "road";
  /** Truck mode (beta): the lorry the plan was made for (resent by replans). */
  truck?: Required<import("@/lib/planner/truck").TruckProfile> | null;
  /** Truck mode: where the planned driving meets a weekend, holiday or night ban. */
  truck_bans?: import("@/lib/truck/ban-check").BanHit[];
}
