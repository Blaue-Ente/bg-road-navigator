import { describe, expect, it } from "vitest";
import { hotspotsInBbox } from "@/lib/hotspots/load";
import type { Hotspot } from "@/lib/hotspots/types";

function spot(id: string, lng: number, severity: number): Hotspot {
  return {
    id,
    country: "BG",
    lng,
    lat: 42.5,
    count: severity,
    fatal: 0,
    serious: 0,
    slight: severity,
    severity,
    year_from: 2024,
    year_to: 2024,
    source_id: "test",
  };
}

const BBOX = { west: 22, south: 41, east: 29, north: 44 };

describe("hotspotsInBbox", () => {
  it("keeps every place inside the box when there are few", () => {
    const result = hotspotsInBbox(
      [spot("a", 23, 1), spot("out", 30, 9), spot("b", 24, 2)],
      BBOX
    );
    expect(result.truncated).toBe(false);
    expect(result.hotspots.map((h) => h.id)).toEqual(["a", "b"]);
  });

  it("keeps the worst places, not the first ones, when the box holds too many", () => {
    const result = hotspotsInBbox(
      [spot("mild", 23, 1), spot("bad", 24, 8), spot("worst", 25, 12), spot("low", 26, 2)],
      BBOX,
      2
    );
    expect(result.truncated).toBe(true);
    expect(result.hotspots.map((h) => h.id)).toEqual(["worst", "bad"]);
  });
});
