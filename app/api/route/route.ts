import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchDrivingRoute } from "@/lib/api-clients/routing";
import { getCorridorById } from "@/lib/utils/route-planner";
import {
  buildEstimatedRoute,
  resolveRoutePointsFromCityIds,
} from "@/lib/utils/route-builder";
import { nearestBgBorder } from "@/lib/geo/border-on-route";
import { parseLocale, type Locale } from "@/lib/i18n/locale";
import type { RoutePoint } from "@/types/route.types";
import { limitOr429 } from "@/lib/server/rate-limit";
import { resolveTruck, TruckProfileSchema } from "@/lib/planner/truck";

const EuropePointSchema = z.object({
  id: z.string().min(1).max(240),
  label: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(240).optional(),
  coords: z.object({
    lng: z.number().finite().min(-25).max(45),
    lat: z.number().finite().min(34).max(72),
    /** A border post: any road within this many metres will do. */
    radius_m: z.number().finite().min(0).max(500).optional(),
  }),
  source: z.enum(["curated", "geocoder", "user"]),
});

const RouteBodySchema = z.object({
  city_ids: z.array(z.string().min(1).max(80)).min(2).max(12).optional(),
  corridor_id: z.string().max(80).optional(),
  origin_id: z.string().max(80).optional(),
  destination_id: z.string().max(80).optional(),
  points: z.array(EuropePointSchema).min(2).max(12).optional(),
  locale: z.enum(["bg", "en", "tr", "ro"]).optional(),
  /** Truck mode (beta): ask for a road this lorry may use. */
  truck: TruckProfileSchema.optional(),
  /** Travel direction at the first point (a reroute while driving). */
  heading: z.number().finite().min(0).max(360).optional(),
});

export async function POST(request: NextRequest) {
  const limited = limitOr429(request, "route", 30);
  if (limited) return limited;
  try {
    const body = await request.json();
    const parsed = RouteBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body", code: "INVALID_BODY" },
        { status: 400 }
      );
    }

    let points: RoutePoint[] | undefined;

    if (parsed.data.corridor_id) {
      const corridor = getCorridorById(parsed.data.corridor_id);
      if (!corridor) {
        return NextResponse.json(
          { error: "Corridor not found", code: "CORRIDOR_NOT_FOUND" },
          { status: 404 }
        );
      }
      points = resolveRoutePointsFromCityIds(corridor.cityIds);
    } else if (parsed.data.points) {
      points = parsed.data.points;
    } else if (parsed.data.origin_id && parsed.data.destination_id) {
      points = resolveRoutePointsFromCityIds([
        parsed.data.origin_id,
        parsed.data.destination_id,
      ]);
    } else if (parsed.data.city_ids) {
      points = resolveRoutePointsFromCityIds(parsed.data.city_ids);
    }

    if (!points || points.length < 2) {
      return NextResponse.json(
        {
          error: "At least two valid points required",
          code: "INSUFFICIENT_POINTS",
        },
        { status: 400 }
      );
    }

    const heading = parsed.data.heading;
    const coords = points.map((point, index) =>
      index === 0 && heading != null ? { ...point.coords, heading } : point.coords
    );
    const locale: Locale = parseLocale(parsed.data.locale);
    const truck = parsed.data.truck ? resolveTruck(parsed.data.truck) : null;
    const routed = await fetchDrivingRoute(
      coords,
      truck
        ? {
            truck: {
              weight_t: truck.weight_t,
              axle_load_t: truck.axle_load_t,
              height_m: truck.height_m,
              width_m: truck.width_m,
              length_m: truck.length_m,
              axles: truck.axles,
              hazmat: truck.hazmat,
            },
          }
        : undefined,
      locale
    );

    const input = {
      points,
      corridorId: parsed.data.corridor_id,
    };

    if (routed) {
      const route = buildEstimatedRoute(input, {
        distance_km: routed.distance_km,
        duration_min: routed.duration_min,
        geometry: routed.geometry,
        routing_source: routed.provider,
        alternatives: routed.alternatives.map((alt, index) => ({
          id: `${routed.provider}-alt-${index}`,
          distance_km: alt.distance_km,
          duration_min: alt.duration_min,
          geometry: alt.geometry,
          weight: alt.weight,
          maneuvers: alt.maneuvers,
        })),
        maneuvers: routed.maneuvers,
      });
      return NextResponse.json({
        ...route,
        border_crossing: nearestBgBorder(
          route.geometry.coordinates as [number, number][]
        ),
      });
    }

    const route = buildEstimatedRoute(input, { routing_source: "estimate" });
    return NextResponse.json({
      ...route,
      border_crossing: nearestBgBorder(
        route.geometry.coordinates as [number, number][]
      ),
    });
  } catch (error) {
    console.error("Route API error:", error);
    return NextResponse.json(
      { error: "Failed to calculate route", code: "ROUTE_FAILED" },
      { status: 500 }
    );
  }
}
