import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getEVStations } from "@/lib/api-clients/opencharge";
import { EuropeBboxSchema, EuropePointSchema } from "@/lib/server/geo-schema";
import {
  loadFuelStationsAt,
  mergeFuelStationLists,
} from "@/lib/fuel/load-route-stations";
import { withFueloPrices, withOfficialPrices } from "@/lib/fuel/station-prices";
import { haversineKm } from "@/lib/geo/haversine";
import { readPoiConfig } from "@/lib/poi/config";
import {
  bboxFromCoordinates,
  sampleRouteCoordinates,
} from "@/lib/utils/route-fuel-sample";
import type {
  EVStation,
  FuelApiResponse,
  FuelStation,
} from "@/types/fuel.types";
import { limitOr429 } from "@/lib/server/rate-limit";

const FuelQuerySchema = z.object({
  w: z.coerce.number().optional(),
  s: z.coerce.number().optional(),
  e: z.coerce.number().optional(),
  n: z.coerce.number().optional(),
  /** Compact polyline: "lng,lat;lng,lat;..." — samples along the route. */
  route: z.string().max(8_000).optional(),
});

function parseRouteParam(raw: string | undefined): Array<[number, number]> {
  if (!raw?.trim()) return [];
  return raw
    .split(";")
    .slice(0, 40)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const [lngRaw, latRaw] = part.split(",");
      const parsed = EuropePointSchema.safeParse({
        lng: Number(lngRaw),
        lat: Number(latRaw),
      });
      if (!parsed.success) return [];
      return [[parsed.data.lng, parsed.data.lat] as [number, number]];
    });
}

function dedupeEv(stations: EVStation[]): EVStation[] {
  const seen = new Set<string>();
  return stations.filter((s) => {
    const key = s.id || `${s.coords.lng.toFixed(4)},${s.coords.lat.toFixed(4)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function stationsConfigured(): boolean {
  return Boolean(
    readPoiConfig() ||
      process.env.TOMTOM_API_KEY?.trim() ||
      process.env.NAKORDONI_API_KEY?.trim()
  );
}

export async function GET(request: NextRequest) {
  const limited = limitOr429(request, "fuel", 30);
  if (limited) return limited;
  try {
    const searchParams = request.nextUrl.searchParams;
    const parsed = FuelQuerySchema.safeParse({
      w: searchParams.get("w"),
      s: searchParams.get("s"),
      e: searchParams.get("e"),
      n: searchParams.get("n"),
      route: searchParams.get("route") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query parameters", code: "INVALID_QUERY" },
        { status: 400 }
      );
    }

    const routeCoords = parseRouteParam(parsed.data.route);
    const hasEvKey = Boolean(process.env.OPENCHARGE_API_KEY?.trim());
    const configured = stationsConfigured();

    let fuelStations: FuelStation[] = [];
    let evStations: EVStation[] = [];
    let mode: "route" | "bbox" | "default" = "default";

    if (routeCoords.length >= 2) {
      mode = "route";
      const samples = sampleRouteCoordinates(routeCoords, 90, 6);
      const batches = await Promise.all(
        samples.map(async (point) => {
          const [fuel, ev] = await Promise.all([
            loadFuelStationsAt(point.lng, point.lat, 25),
            hasEvKey ? getEVStations(point.lng, point.lat, 25) : Promise.resolve([]),
          ]);
          return { fuel, ev };
        })
      );
      fuelStations = mergeFuelStationLists(batches.map((b) => b.fuel));
      evStations = dedupeEv(batches.flatMap((b) => b.ev));
    } else {
      const bboxCandidate = {
        w: parsed.data.w,
        s: parsed.data.s,
        e: parsed.data.e,
        n: parsed.data.n,
      };
      const hasBbox =
        parsed.data.w !== undefined &&
        parsed.data.s !== undefined &&
        parsed.data.e !== undefined &&
        parsed.data.n !== undefined;
      if (hasBbox) {
        const bboxParsed = EuropeBboxSchema.safeParse(bboxCandidate);
        if (!bboxParsed.success) {
          return NextResponse.json(
            { error: "Invalid bbox", code: "INVALID_BBOX" },
            { status: 400 }
          );
        }
      }
      const centerLng =
        parsed.data.w !== undefined && parsed.data.e !== undefined
          ? (parsed.data.w + parsed.data.e) / 2
          : 23.32;
      const centerLat =
        parsed.data.s !== undefined && parsed.data.n !== undefined
          ? (parsed.data.s + parsed.data.n) / 2
          : 42.7;
      mode = hasBbox ? "bbox" : "default";
      // Search the whole visible area, not just a 25 km disc around its centre.
      const radiusKm = hasBbox
        ? Math.min(
            60,
            Math.max(
              5,
              Math.round(
                haversineKm(
                  { lng: centerLng, lat: centerLat },
                  { lng: parsed.data.e!, lat: parsed.data.n! }
                )
              )
            )
          )
        : 25;

      [fuelStations, evStations] = await Promise.all([
        loadFuelStationsAt(centerLng, centerLat, radiusKm),
        hasEvKey
          ? getEVStations(centerLng, centerLat, radiusKm)
          : Promise.resolve([] as EVStation[]),
      ]);
    }

    // Official prices next to the stations that have none (Germany, Austria).
    const priceCenters =
      routeCoords.length >= 2
        ? sampleRouteCoordinates(routeCoords, 90, 6)
        : [
            {
              lng: ((parsed.data.w ?? 23.32) + (parsed.data.e ?? 23.32)) / 2,
              lat: ((parsed.data.s ?? 42.7) + (parsed.data.n ?? 42.7)) / 2,
            },
          ];
    fuelStations = await withFueloPrices(await withOfficialPrices(fuelStations, priceCenters));

    const bbox =
      routeCoords.length >= 2
        ? bboxFromCoordinates(routeCoords)
        : parsed.data.w !== undefined &&
            parsed.data.s !== undefined &&
            parsed.data.e !== undefined &&
            parsed.data.n !== undefined
          ? {
              w: parsed.data.w,
              s: parsed.data.s,
              e: parsed.data.e,
              n: parsed.data.n,
            }
          : null;

    const response: FuelApiResponse = {
      fuelStations,
      evStations,
      degraded: !configured,
      mode,
      bbox,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error("Fuel API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch fuel data", code: "FUEL_FETCH_FAILED" },
      { status: 500 }
    );
  }
}