import { describe, expect, it } from "vitest";
import { pointsNearLine, stationsToShow } from "@/lib/truck/weigh-filter";
import { weighStationsIn } from "@/lib/truck/weigh-stations";

// A 100 km road along latitude 42.6 with only its two ends as vertices
// (like a long straight motorway stretch).
const road: Array<[number, number]> = [
  [23.0, 42.6],
  [24.22, 42.6],
];
const at = (lng: number, metresNorth: number) => ({
  lng,
  lat: 42.6 + metresNorth / 110_574,
});

describe("pointsNearLine", () => {
  it("keeps points on the road, also far from any vertex", () => {
    const kept = pointsNearLine([at(23.6, 50), at(23.6, 250), at(23.6, 600), at(25, 0)], road);
    expect(kept).toEqual([at(23.6, 50), at(23.6, 250)]);
  });

  it("gives nothing without a road", () => {
    expect(pointsNearLine([at(23.6, 0)], [])).toEqual([]);
  });
});

describe("stationsToShow", () => {
  const stations = [
    { ...at(23.5, 20), name: "on the road", official: false },
    { ...at(23.5, 5000), name: "farm scale", official: false },
    { ...at(22.0, 9000), name: "toll control", official: true },
  ];

  it("shows road-control stations only, without a truck plan", () => {
    expect(stationsToShow(stations, null).map((s) => s.name)).toEqual(["toll control"]);
  });

  it("adds any weighbridge on the planned road", () => {
    expect(stationsToShow(stations, road).map((s) => s.name)).toEqual([
      "toll control",
      "on the road",
    ]);
  });
});

describe("weigh station data", () => {
  it("carries the road-control flag", () => {
    const hungary = weighStationsIn({ w: 16, s: 45.7, e: 22.9, n: 48.6 });
    expect(hungary.some((station) => station.official)).toBe(true);
    expect(hungary.some((station) => !station.official)).toBe(true);
  });
});
