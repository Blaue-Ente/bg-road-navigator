import { describe, expect, it } from "vitest";
import type { ProvidedRoadRoute } from "@/lib/api-clients/road-route";
import {
  avoidedOnRoute,
  crossingTouches,
  effectiveAvoid,
  routeAvoidingCountries,
  steeringCrossings,
} from "./avoid-countries";

function road(points: Array<[number, number]>, minutes: number): ProvidedRoadRoute {
  return {
    provider: "valhalla",
    distance_km: minutes,
    duration_min: minutes,
    geometry: { type: "LineString", coordinates: points },
    maneuvers: [],
    alternatives: [],
  } as unknown as ProvidedRoadRoute;
}

const BUDAPEST: [number, number] = [19.04, 47.5];
const SZEGED: [number, number] = [20.15, 46.25];
const BELGRADE: [number, number] = [20.46, 44.81];
const NIS: [number, number] = [21.9, 43.32];
const ARAD: [number, number] = [21.31, 46.18];
const CRAIOVA: [number, number] = [23.8, 44.32];
const CALAFAT: [number, number] = [22.93, 43.99];
const VIDIN: [number, number] = [22.88, 43.99];

const throughSerbia = road([BUDAPEST, SZEGED, BELGRADE, NIS, VIDIN], 500);
const throughRomania = road([BUDAPEST, ARAD, CRAIOVA, CALAFAT, VIDIN], 560);

describe("avoid countries", () => {
  it("never avoids the countries the trip starts or ends in", () => {
    expect(effectiveAvoid(["rs", "BG", "HU"], "HU", "BG")).toEqual(["RS"]);
  });

  it("knows which crossings touch an avoided country", () => {
    expect(crossingTouches("BG - RS", ["RS"])).toBe(true);
    expect(crossingTouches("BG - RO", ["RS"])).toBe(false);
  });

  it("finds the avoided countries a road enters", () => {
    expect(avoidedOnRoute(throughSerbia, ["RS"])).toEqual(["RS"]);
    expect(avoidedOnRoute(throughRomania, ["RS"])).toEqual([]);
  });

  it("offers no steering crossing on an avoided border", () => {
    const rows = steeringCrossings({
      origin: { lng: BUDAPEST[0], lat: BUDAPEST[1] },
      destination: { lng: VIDIN[0], lat: VIDIN[1] },
      avoid: ["RS"],
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((row) => ["kalotina", "bregovo", "horgos"].includes(row.id))).toBe(false);
  });

  it("steers a Serbian road through Romania", async () => {
    const result = await routeAvoidingCountries({
      direct: throughSerbia,
      origin: { lng: BUDAPEST[0], lat: BUDAPEST[1] },
      destination: { lng: VIDIN[0], lat: VIDIN[1] },
      avoid: ["RS"],
      fetchThrough: async () => throughRomania,
    });
    expect(result.status).toBe("steered");
    expect(result.route.duration_min).toBe(560);
  });

  it("keeps the road and reports failure when nothing avoids the country", async () => {
    const result = await routeAvoidingCountries({
      direct: throughSerbia,
      origin: { lng: BUDAPEST[0], lat: BUDAPEST[1] },
      destination: { lng: VIDIN[0], lat: VIDIN[1] },
      avoid: ["RS"],
      fetchThrough: async () => throughSerbia,
    });
    expect(result.status).toBe("failed");
    expect(result.entered).toEqual(["RS"]);
  });

  it("drops alternatives that enter an avoided country", async () => {
    const direct = {
      ...throughRomania,
      alternatives: [{ ...throughSerbia }],
    } as unknown as ProvidedRoadRoute;
    const result = await routeAvoidingCountries({
      direct,
      origin: { lng: BUDAPEST[0], lat: BUDAPEST[1] },
      destination: { lng: VIDIN[0], lat: VIDIN[1] },
      avoid: ["RS"],
      fetchThrough: async () => null,
    });
    expect(result.status).toBe("clean");
    expect(result.route.alternatives).toEqual([]);
  });
});
