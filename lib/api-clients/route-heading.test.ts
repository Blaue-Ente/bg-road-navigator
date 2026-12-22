import { afterEach, describe, expect, it, vi } from "vitest";
import { buildOsrmBearings, fetchOsrmRoute } from "@/lib/api-clients/osrm";
import { buildValhallaRouteBody } from "@/lib/api-clients/valhalla";

const from = { lng: 23, lat: 42, heading: 271.6 };
const to = { lng: 24, lat: 42 };

describe("a new road in the driver's direction", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tells Valhalla the heading at the first point only", () => {
    const body = buildValhallaRouteBody([from, to]) as { locations: Array<Record<string, unknown>> };
    expect(body.locations[0]).toMatchObject({ heading: 272, heading_tolerance: 60 });
    expect(body.locations[1]).not.toHaveProperty("heading");
  });

  it("tells OSRM, and asks again without it when no road fits", async () => {
    expect(buildOsrmBearings([to, to])).toBeNull();
    expect(buildOsrmBearings([from, to])).toBe("272,60;");
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      if (url.includes("bearings=")) return new Response("{}", { status: 400 });
      return Response.json({
        code: "Ok",
        routes: [{ distance: 1000, duration: 60, geometry: { type: "LineString", coordinates: [[23, 42], [24, 42]] }, legs: [] }],
      });
    });
    const route = await fetchOsrmRoute([from, to]);
    expect(route?.distance_km).toBe(1);
    expect(urls).toHaveLength(2);
    expect(urls[1]).not.toContain("bearings");
  });
});
