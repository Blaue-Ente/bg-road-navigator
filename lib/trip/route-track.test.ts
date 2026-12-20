import { describe, expect, it } from "vitest";
import { distanceToPolylineKm } from "@/lib/planner/line";
import {
  buildRouteTrack,
  indexAtKm,
  locateOnTrack,
  pointOnTrack,
  routeTrack,
} from "@/lib/trip/route-track";

// A straight line along the equator: 0.1° of longitude is about 11.1 km.
const straight = Array.from({ length: 11 }, (_, i) => [i * 0.1, 0] as [number, number]);

// A tight wiggle of 4,000 vertices (like a mountain road): every other vertex
// sits 300 m to the side, so skipping vertices cuts across the bends.
const wiggle = Array.from(
  { length: 4000 },
  (_, i) => [i * 0.002, i % 2 === 0 ? 0 : 0.0027] as [number, number]
);

describe("route track", () => {
  it("measures along the line and scales to road kilometres", () => {
    const track = buildRouteTrack(straight, 120);
    expect(track.lineKm).toBeCloseTo(111.2, 0);
    const fix = locateOnTrack(track, { lng: 0.5, lat: 0.001 });
    expect(fix.distanceKm).toBeCloseTo(0.111, 2);
    expect(fix.alongKm).toBeCloseTo(60, 0);
  });

  it("finds a point on a vertex the old sampling skipped", () => {
    const onBend = { lng: wiggle[1001]![0], lat: wiggle[1001]![1] };
    const fix = locateOnTrack(buildRouteTrack(wiggle), onBend);
    expect(fix.distanceKm).toBeLessThan(0.01);
    // The planner helper samples long lines and misses the bend by hundreds of metres.
    expect(distanceToPolylineKm(wiggle, onBend).distanceKm).toBeGreaterThan(0.1);
  });

  it("keeps the stretch being driven when the road passes the same spot twice", () => {
    // Out along the equator and back 50 m to the north.
    const outAndBack = [
      ...Array.from({ length: 50 }, (_, i) => [i * 0.01, 0] as [number, number]),
      ...Array.from({ length: 50 }, (_, i) => [0.49 - i * 0.01, 0.0005] as [number, number]),
    ];
    const track = buildRouteTrack(outAndBack);
    const point = { lng: 0.1, lat: 0.00025 };
    const goingOut = locateOnTrack(track, point, 8);
    const comingBack = locateOnTrack(track, point, 88);
    expect(goingOut.index).toBeLessThan(50);
    expect(comingBack.index).toBeGreaterThan(50);
  });

  it("falls back to the whole line when the hint is far off", () => {
    const track = buildRouteTrack(wiggle);
    const far = { lng: wiggle[3900]![0], lat: wiggle[3900]![1] };
    expect(locateOnTrack(track, far, 0).index).toBeGreaterThan(3800);
  });

  it("gives the point and direction at a kilometre", () => {
    const track = buildRouteTrack(straight);
    const point = pointOnTrack(track, track.lineKm / 2);
    expect(point.lng).toBeCloseTo(0.5, 4);
    expect(point.bearing).toBeCloseTo(90, 3);
    expect(indexAtKm(track, 0)).toBe(0);
    expect(indexAtKm(track, 1e9)).toBe(straight.length - 2);
  });

  it("reuses one track per coordinates array", () => {
    expect(routeTrack(straight, 111)).toBe(routeTrack(straight, 111));
  });
});
