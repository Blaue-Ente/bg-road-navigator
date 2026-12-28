import { afterEach, describe, expect, it, vi } from "vitest";
import { wayBackPlan } from "@/lib/offline/pack-plan";
import { fetchWayBack, hasWayBack } from "@/lib/offline/way-back";
import type { TripPlannerResult } from "@/lib/planner/types";
import type { DetourRoute } from "@/lib/trip/reroute";

const sofia = { label: "Sofia", lng: 23.32, lat: 42.7 };
const edirne = { label: "Edirne", lng: 26.56, lat: 41.68 };
const post = { lng: 26.33, lat: 41.72 };

const planOf = (over: object = {}) =>
  ({
    depart_at: "2026-12-28T08:00:00.000Z",
    locale: "en",
    stops: [{ id: "a" }],
    vehicle: { level: 0.2, consumption_per_100: 6 },
    preferences: { pet: true },
    border: {
      chosen: { border_id: "kapitan-andreevo", coords: post, wait: { source: "live", minutes: 300 } },
      alternatives: [],
      note: "",
    },
    route: { origin: sofia, destination: edirne, distance_km: 320, duration_min: 320, routing_source: "valhalla" },
    ...over,
  }) as unknown as TripPlannerResult;

const road = (km: number, over: object = {}): DetourRoute => ({
  geometry: {
    type: "LineString",
    coordinates: [
      [edirne.lng, edirne.lat],
      [post.lng, post.lat],
      [sofia.lng, sofia.lat],
    ],
  },
  distance_km: km,
  duration_min: 200,
  maneuvers: [],
  ...over,
});

describe("wayBackPlan", () => {
  const now = new Date("2026-12-30T09:00:00.000Z");
  const back = wayBackPlan({ plan: planOf(), road: road(320), locale: "en", warning: "signs", now });

  it("turns the trip round and keeps the car", () => {
    expect(back.route.origin.label).toBe("Edirne");
    expect(back.route.destination.label).toBe("Sofia");
    expect(back.vehicle).toMatchObject({ level: 1, consumption_per_100: 6 });
    expect(back.preferences).toMatchObject({ pet: true });
    expect(back.stops).toEqual([]);
  });

  it("counts our own usual wait, never the provider's old one", () => {
    const wait = back.border.chosen!.wait;
    expect(wait.source).toBe("local_typical");
    expect(wait.minutes).toBeLessThan(300);
    expect(back.route.total_min).toBe(200 + wait.minutes);
    expect(Date.parse(back.route.arrive_at!)).toBe(now.getTime() + back.route.total_min * 60_000);
  });

  it("leaves out a border the road does not pass", () => {
    const line = { type: "LineString" as const, coordinates: [[20, 44], [21, 45]] };
    const other = wayBackPlan({
      plan: planOf(),
      road: road(320, { geometry: line }),
      locale: "en",
      warning: "",
      now,
    });
    expect(other.border.chosen).toBeNull();
    expect(other.route.total_min).toBe(200);
  });
});

describe("fetchWayBack", () => {
  afterEach(() => vi.unstubAllGlobals());
  // A minute per kilometre; the road there took 320.
  const serve = (...kms: number[]) => {
    const asked: Array<Array<{ coords: { radius_m?: number } }>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        asked.push(JSON.parse(init.body).points);
        return Response.json({ ...road(kms[0]!, { duration_min: kms.shift()! }), routing_source: "valhalla" });
      })
    );
    return asked;
  };

  it("asks for the road from the end to the start over the same crossing", async () => {
    const asked = serve(321);
    expect((await fetchWayBack(planOf(), "en"))?.distance_km).toBe(321);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toHaveLength(3);
    expect(asked[0]![1]!.coords.radius_m).toBeGreaterThan(0);
  });

  it("tries without the crossing when that road is longer than the way there", async () => {
    const asked = serve(480, 330);
    expect((await fetchWayBack(planOf(), "en"))?.distance_km).toBe(330);
    expect(asked[1]).toHaveLength(2);
  });

  it("offers nothing for a round trip", () => {
    expect(hasWayBack(planOf({ route: { origin: sofia, destination: sofia } }))).toBe(false);
  });
});
