import type { RoadHazard } from "@/lib/hazards/types";
import type { GeoPoint } from "@/types/route.types";

export interface TrafficFlow {
  roadId: string;
  coordinates: GeoPoint[];
  speed: number;
  freeSpeed: number;
  confidence: number;
}

export interface TrafficIncident {
  id: string;
  type:
    | "accident"
    | "road_closure"
    | "construction"
    | "lane_restriction"
    | "congestion"
    | "weather"
    | "hazard"
    | "other";
  title: string;
  description: string;
  coords: GeoPoint;
  severity: "minor" | "moderate" | "major" | "critical";
  delay_min: number;
  published_at: string;
  updated_at: string;
  /** Set when the Bulgarian Road Infrastructure Agency reported it. */
  official?: RoadHazard;
}

export interface TrafficFlowResponse {
  flow: TrafficFlow[];
  incidents: TrafficIncident[];
}
