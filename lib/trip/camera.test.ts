import { describe, expect, it } from "vitest";
import {
  CHASE_PITCH,
  angleBetween,
  nextTripView,
  samePose,
  stepPose,
  wantedPose,
  zoomForSpeed,
} from "@/lib/trip/camera";

const flat = { bearing: 0, pitch: 0, zoom: 14 };
const ask = { current: flat, travelBearing: 90, speedMps: 10, keepZoom: false, minZoom: 13 };

describe("trip camera", () => {
  it("goes round all the views", () => {
    expect(nextTripView("chase")).toBe("heading");
    expect(nextTripView("overview")).toBe("chase");
  });

  it("looks from behind, from above, or north up", () => {
    expect(wantedPose({ ...ask, view: "chase" })).toMatchObject({ bearing: 90, pitch: CHASE_PITCH });
    expect(wantedPose({ ...ask, view: "heading" })).toMatchObject({ bearing: 90, pitch: 0 });
    expect(wantedPose({ ...ask, view: "north" })).toEqual({ bearing: 0, pitch: 0, zoom: 14 });
    expect(wantedPose({ ...ask, view: "north", current: { ...flat, zoom: 7 } }).zoom).toBe(13);
  });

  it("keeps the direction while standing still, and the driver's own zoom", () => {
    const current = { bearing: 200, pitch: CHASE_PITCH, zoom: 11 };
    const wanted = wantedPose({ ...ask, view: "chase", current, travelBearing: null, keepZoom: true });
    expect(wanted).toEqual(current);
  });

  it("is closer in town than on a motorway", () => {
    expect(zoomForSpeed(0)).toBe(17);
    expect(zoomForSpeed(11)).toBeCloseTo(16.35, 5);
    expect(zoomForSpeed(60)).toBe(14.4);
  });

  it("turns the short way round and settles", () => {
    let pose = { bearing: 350, pitch: 0, zoom: 14 };
    const wanted = { bearing: 20, pitch: 58, zoom: 16 };
    pose = stepPose(pose, wanted, 33);
    expect(pose.bearing).toBeGreaterThan(350);
    for (let i = 0; i < 400; i++) pose = stepPose(pose, wanted, 33);
    expect(samePose(pose, wanted)).toBe(true);
    expect(angleBetween(350, 20)).toBe(30);
    expect(angleBetween(0, 180)).toBe(180);
  });

  it("never jumps after a long pause between frames", () => {
    const pose = stepPose(flat, { bearing: 170, pitch: 58, zoom: 17 }, 60_000);
    expect(pose.bearing).toBeLessThan(90);
  });
});
