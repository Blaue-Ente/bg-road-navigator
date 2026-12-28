import type { VectorTile } from "@mapbox/vector-tile";
import { describe, expect, it } from "vitest";
import { offlineKey } from "@/lib/offline/keys";
import { foldName, houseInTile, houseNumberOf, PlaceIndex, placesOfTile } from "@/lib/offline/places";
import { drivePlan, planForOffline } from "@/lib/offline/pack-plan";
import { RoadGraph, searchRoad } from "@/lib/offline/roads";
import { packTiles, project, tileKey, unproject } from "@/lib/offline/tiles";
import { modifierOf, movesOf, toDetour } from "@/lib/offline/turns";
import type { BorderChoice, PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { spliceDetour } from "@/lib/trip/reroute";

type Pt = [number, number];
interface Shape {
  p: Record<string, unknown>;
  g: Pt[];
}
/** A vector tile made by hand; one unit is about 0.45 m here. */
function tileOf(layers: Record<string, Shape[]>): VectorTile {
  const built: Record<string, unknown> = {};
  for (const [name, shapes] of Object.entries(layers)) {
    built[name] = {
      extent: 4096,
      length: shapes.length,
      feature: (i: number) => ({
        type: shapes[i].g.length > 1 ? 2 : 1,
        properties: shapes[i].p,
        loadGeometry: () => [shapes[i].g.map(([x, y]) => ({ x, y }))],
      }),
    };
  }
  return { layers: built } as unknown as VectorTile;
}

const X = 9512;
const Y = 6144;
const at = (x: number, y: number) => {
  const [lng, lat] = unproject(X + x / 4096, Y + y / 4096, 14);
  return { lng, lat };
};
const road = (g: Pt[], p: Record<string, unknown> = {}): Shape => ({ p: { class: "minor", ...p }, g });
const graphOf = (tiles: Record<string, VectorTile>) =>
  new RoadGraph(async (x, y) => tiles[`${x}/${y}`] ?? null);
const one = (roads: Shape[]) => graphOf({ [`${X}/${Y}`]: tileOf({ transportation: roads }) });

describe("offline tiles", () => {
  it("projects there and back", () => {
    const [x, y] = project(28.9784, 41.0082, 14);
    const [lng, lat] = unproject(x, y, 14);
    expect(lng).toBeCloseTo(28.9784, 6);
    expect(lat).toBeCloseTo(41.0082, 6);
  });

  it("keeps the road, the circle and the whole way down from the world", () => {
    const tiles = packTiles({
      line: [[26, 41], [26.2, 41]],
      around: [{ lng: 26.5, lat: 41.2, km: 5 }],
    });
    expect(tiles[0]).toBe("0/0/0");
    expect(new Set(tiles).size).toBe(tiles.length);
    const has = (lng: number, lat: number) => {
      const [x, y] = project(lng, lat, 14);
      return tiles.includes(tileKey({ z: 14, x: Math.floor(x), y: Math.floor(y) }));
    };
    // The middle of a long straight piece, a side street 2 km off, the circle's edge.
    expect(has(26.1, 41)).toBe(true);
    expect(has(26.1, 41.018)).toBe(true);
    expect(has(26.5, 41.24)).toBe(true);
    expect(has(26.1, 41.1)).toBe(false);
    expect(has(26.5, 41.35)).toBe(false);
  });
});

describe("offline map addresses", () => {
  it("keys tiles without their weekly version", () => {
    const host = "https://tiles.openfreemap.org/";
    expect(offlineKey(`${host}planet/20261220_080001_pt/14/9512/6144.pbf`)).toEqual({ tile: "14/9512/6144" });
    expect(offlineKey(`${host}fonts/Noto%20Sans%20Regular/0-255.pbf`)).toEqual({
      asset: "fonts/Noto Sans Regular/0-255.pbf",
    });
    expect(offlineKey("poff://tiles.openfreemap.org/planet")).toEqual({ asset: "planet" });
    expect(offlineKey("https://example.com/planet/1/2/3/4.pbf")).toBeNull();
  });
});

describe("offline road search", () => {
  it("joins a street that ends in the middle of another one", async () => {
    const path = await searchRoad(
      one([road([[0, 2000], [4000, 2000]]), road([[2000, 2001], [2000, 3500]])]),
      at(200, 2000),
      at(2000, 3400)
    );
    expect(path).not.toBeNull();
    expect(path!.coords.at(-1)![1]).toBeCloseTo(at(2000, 3400).lat, 5);
  });

  it("never drives against a one-way street", async () => {
    const roads = [
      road([[500, 2000], [3500, 2000]], { oneway: 1 }),
      road([[500, 2000], [500, 3000], [3500, 3000], [3500, 2000]]),
    ];
    const with_ = await searchRoad(one(roads), at(500, 2000), at(3500, 2000));
    const against = await searchRoad(one(roads), at(3500, 2000), at(500, 2000));
    expect(against!.distance_m).toBeGreaterThan(with_!.distance_m * 1.4);
  });

  it("does not turn from a bridge onto the road under it", async () => {
    const path = await searchRoad(
      one([
        road([[500, 2000], [1500, 2000], [2500, 2000], [3500, 2000]], { brunnel: "bridge" }),
        road([[2000, 500], [2000, 2000], [2000, 3500]]),
      ]),
      at(500, 2000),
      at(2000, 3400)
    );
    expect(path).toBeNull();
  });

  it("goes on over a tile border", async () => {
    const left = tileOf({ transportation: [road([[3000, 2000], [4160, 2000]])] });
    const right = tileOf({ transportation: [road([[-64, 2001], [1000, 2001]])] });
    const path = await searchRoad(
      graphOf({ [`${X}/${Y}`]: left, [`${X + 1}/${Y}`]: right }),
      at(3000, 2000),
      at(4096 + 1000, 2000)
    );
    expect(path).not.toBeNull();
  });

  it("starts in the travel direction and arrives on the right side", async () => {
    const loop = [
      road([[500, 2000], [3500, 2000]], { oneway: 1 }),
      road([[3500, 2100], [500, 2100]], { oneway: 1 }),
      road([[3500, 2000], [3500, 2100]]),
      road([[500, 2100], [500, 2000]]),
    ];
    const west = await searchRoad(one(loop), at(500, 2000), at(2000, 2060), { arriveHeading: 270 });
    // East first, round the end, then back west.
    expect(west!.distance_m).toBeGreaterThan(1500);
  });
});

describe("offline turns", () => {
  it("names the move", () => {
    expect(modifierOf(-90)).toBe("left");
    expect(modifierOf(30)).toBe("slight right");
    expect(modifierOf(140)).toBe("sharp right");
    expect(modifierOf(179)).toBe("uturn");
  });

  it("speaks at a crossing, with the street's name, and not at a bend", async () => {
    const tile = tileOf({
      transportation: [
        road([[200, 2000], [2000, 2000], [4000, 2000]]),
        road([[2000, 2000], [2000, 3000], [3000, 3000]]),
      ],
      transportation_name: [{ p: { name: "Atatürk Caddesi" }, g: [[2000, 2000], [2000, 3000]] }],
    });
    const path = await searchRoad(graphOf({ [`${X}/${Y}`]: tile }), at(200, 2000), at(3000, 3000));
    expect(movesOf(path!)).toHaveLength(1);
    const detour = await toDetour(path!, "bg", async () => tile);
    expect(detour.maneuvers!.map((row) => row.type)).toEqual(["depart", "turn", "arrive"]);
    expect(detour.maneuvers![1]).toMatchObject({ modifier: "right", street: "Atatürk Caddesi" });
  });
});

describe("offline places", () => {
  const tile = tileOf({
    poi: [
      { p: { class: "fuel", name: "Opet" }, g: [[1000, 1000]] },
      { p: { class: "clothing_store", name: "Mode" }, g: [[1000, 1000]] },
      { p: { class: "attraction", name: "Ayasofya", "name:bg": "Света София" }, g: [[900, 900]] },
      { p: { class: "fuel", name: "Over the edge" }, g: [[-20, 1000]] },
    ],
    place: [{ p: { class: "city", name: "İstanbul", "name:bg": "Истанбул" }, g: [[2000, 2000]] }],
    transportation_name: [{ p: { name: "Çırağan Caddesi" }, g: [[0, 3000], [2000, 3000], [4000, 3000]] }],
    housenumber: [
      { p: { housenumber: "12a" }, g: [[1500, 3040]] },
      { p: { housenumber: "12a" }, g: [[1500, 3900]] },
    ],
  });
  const place = { x: X, y: Y };

  it("keeps streets and sights only where all is asked for", () => {
    expect(placesOfTile(tile, place, false).map((row) => row[1])).toEqual(["Opet", "İstanbul"]);
    expect(placesOfTile(tile, place, true).map((row) => row[1])).toEqual([
      "Opet",
      "Ayasofya",
      "İstanbul",
      "Çırağan Caddesi",
    ]);
  });

  it("finds names typed without Turkish letters or in Bulgarian", () => {
    const index = new PlaceIndex(placesOfTile(tile, place, true));
    const near = at(1000, 1000);
    expect(foldName("Çırağan")).toBe("ciragan");
    expect(index.search("ciragan cad", near)[0].name).toBe("Çırağan Caddesi");
    expect(index.search("Истанбул", near)[0].name).toBe("İstanbul");
    expect(index.nearest("fuel", near).map((row) => row.name)).toEqual(["Opet"]);
    expect(index.search("zzz", near)).toEqual([]);
  });

  it("finds a street written in one word or in two", () => {
    const index = new PlaceIndex([[15, "Talat Paşa Caddesi", "", 26.55, 41.67]]);
    const near = { lng: 26.55, lat: 41.67 };
    for (const typed of ["Talatpaşa Caddesi", "talat pasa", "talatpasa"]) {
      expect(index.search(typed, near)[0]?.name, typed).toBe("Talat Paşa Caddesi");
    }
    expect(index.search("tala tpaz", near)).toEqual([]);
  });

  it("finds a house on its own street", () => {
    expect(houseNumberOf("Çırağan Caddesi 12 a")).toBe("12A");
    expect(houseNumberOf("Çırağan Caddesi")).toBeNull();
    const house = houseInTile(tile, place, "Çırağan Caddesi", "12A");
    expect(house!.lat).toBeCloseTo(at(1500, 3040).lat, 4);
    expect(houseInTile(tile, place, "Çırağan Caddesi", "99")).toBeNull();
  });
});

describe("the plan kept on the device", () => {
  const line = Array.from({ length: 101 }, (_, i): Pt => [26 + i * 0.01, 41]);
  const base = drivePlan({
    from: { lng: 26, lat: 41, label: "A" },
    to: { lng: 27, lat: 41, label: "B" },
    road: { geometry: { type: "LineString", coordinates: line }, distance_km: 84, duration_min: 60, maneuvers: [] },
    locale: "bg",
    warning: "signs",
    now: new Date("2026-12-28T10:00:00Z"),
  });

  it("holds no wait, price or delay from a provider", () => {
    const plan = {
      ...base,
      stops: [
        {
          id: "s1",
          price: { amount: 1.5 },
          price_band: "green",
          price_label_bg: "1.50",
          price_source_label_bg: "Fuelo",
        } as unknown as PlanStop,
      ],
      fuel_averages: [{ country: "TR" }],
      border: {
        note: "58 min",
        alternatives: [],
        chosen: {
          border_id: "kapitan-andreevo",
          reason: "58 min",
          wait: { source: "current", minutes: 5123, attribution: { text: "Nakordoni" }, traffic_delay_min: 7 },
        } as unknown as BorderChoice,
      },
    } as unknown as TripPlannerResult;
    const text = JSON.stringify(planForOffline(plan));
    expect(text).not.toMatch(/Nakordoni|Fuelo|5123|58 min|"amount"|traffic_delay_min/);
  });

  it("comes back to the planned road between two stops", () => {
    const stop = { id: "s2", kinds: ["fuel"], optional: false, distance_from_start_km: 60 } as unknown as PlanStop;
    const plan = { ...base, stops: [stop] };
    const next = spliceDetour({
      plan,
      alongKm: 20,
      detour: {
        geometry: { type: "LineString", coordinates: [[26.24, 41.01], [26.36, 41]] },
        distance_km: 12,
        duration_min: 10,
        maneuvers: [],
      },
      target: { stop: null, atKm: 30, rejoin: true },
    });
    expect(next.route.distance_km).toBeCloseTo(66, 1);
    expect(next.stops[0].distance_from_start_km).toBeCloseTo(42, 1);
    expect(next.route.geometry.coordinates.at(-1)).toEqual([27, 41]);
  });
});
