import { describe, expect, it } from "vitest";
import { mapTraceLimits } from "@/lib/api-clients/speed-limits";
import { encodePolyline } from "@/lib/geo/encode-polyline";
import { haversineKm } from "@/lib/geo/haversine";
import { decodePolyline } from "@/lib/geo/polyline";
import { buildRouteTrack } from "@/lib/trip/route-track";
import { chunkLine, chunksFor, isOverLimit, limitAt, shownLimit, speedKmh } from "@/lib/trip/speed-limits";

// 50 km north along a meridian, a point every 1.11 km.
const line: Array<[number, number]> = Array.from({ length: 46 }, (_, i) => [23.5, 42 + i * 0.01]);

describe("speed limits along the road", () => {
  it("asks for the piece the driver is on, and the next one in time", () => {
    expect(chunksFor(0, 50)).toEqual([0]);
    expect(chunksFor(15, 50)).toEqual([0, 1]);
    expect(chunksFor(49, 50)).toEqual([2]);
    const track = buildRouteTrack(line, 50);
    const part = chunkLine(track, 1)!;
    expect(part.startKm).toBeGreaterThan(18.5);
    expect(part.startKm).toBeLessThanOrEqual(20);
    expect(part.startKm + part.km).toBeGreaterThanOrEqual(40);
    expect(decodePolyline(part.line)[0]![1]).toBeCloseTo(track.coords[18]![1], 1);
  });

  it("thins a very detailed line but keeps its ends", () => {
    const fine = Array.from({ length: 4001 }, (_, i) => [23.5, 42 + i * 0.00004] as [number, number]);
    const part = chunkLine(buildRouteTrack(fine), 0)!;
    const sent = decodePolyline(part.line);
    expect(sent.length).toBeLessThanOrEqual(1_001);
    expect(sent.at(-1)![1]).toBeCloseTo(fine.at(-1)![1], 5);
    expect(part.line.length).toBeLessThan(12_000);
  });

  it("reads the limits by the matched road, joins equal ones and leaves gaps unknown", () => {
    const shape = encodePolyline(line.slice(0, 11));
    const ranges = mapTraceLimits(
      {
        shape,
        edges: [
          { speed_limit: 50, begin_shape_index: 0, end_shape_index: 2 },
          { speed_limit: 50, begin_shape_index: 2, end_shape_index: 4 },
          { begin_shape_index: 4, end_shape_index: 6 },
          { speed_limit: "unlimited", begin_shape_index: 6, end_shape_index: 8 },
          { speed_limit: 250, begin_shape_index: 8, end_shape_index: 9 },
          { speed_limit: 90, begin_shape_index: 9, end_shape_index: 10 },
        ],
      },
      shape
    )!;
    expect(ranges.map((range) => range.limit)).toEqual([50, 0, 90]);
    expect(limitAt(ranges, 3)).toBe(50);
    expect(limitAt(ranges, 5.5)).toBeNull();
    expect(limitAt(ranges, 7.5)).toBe(0);
  });

  it("refuses an answer about another road", () => {
    const asked = encodePolyline(line.slice(0, 11));
    expect(mapTraceLimits({ shape: encodePolyline(line.slice(0, 6)), edges: [] }, asked)).toBeNull();
    expect(mapTraceLimits({ error: "x" }, asked)).toBeNull();
  });

  it("shows a lorry only limits that can hold for it, and no sign without a limit", () => {
    expect(shownLimit(130, false)).toBe(130);
    expect(shownLimit(130, true)).toBeNull();
    expect(shownLimit(60, true)).toBe(60);
    expect(shownLimit(0, false)).toBeNull();
  });
});

describe("speed now", () => {
  const at = (lat: number, ms: number, speed?: number | null) => ({ lng: 23.5, lat, at: ms, accuracy: 8, speed });
  it("comes from the device, and is zero when standing", () => {
    expect(speedKmh(at(42, 0, 25), null, haversineKm)).toBe(90);
    expect(speedKmh(at(42, 0, 0.4), null, haversineKm)).toBe(0);
  });
  it("is worked out from two positions when the device gives none", () => {
    // 111 m in 5 s is 80 km/h.
    expect(speedKmh(at(42.001, 5_000, null), at(42, 0, null), haversineKm)).toBeCloseTo(80, -1);
    expect(speedKmh(at(42.001, 5_000, -1), null, haversineKm)).toBeNull();
    expect(speedKmh(at(42.001, 60_000, null), at(42, 0, null), haversineKm)).toBeNull();
  });
  it("turns red a few km/h over", () => {
    expect(isOverLimit(53, 50)).toBe(false);
    expect(isOverLimit(54, 50)).toBe(true);
    expect(isOverLimit(200, 0)).toBe(false);
    expect(isOverLimit(90, null)).toBe(false);
  });
});
