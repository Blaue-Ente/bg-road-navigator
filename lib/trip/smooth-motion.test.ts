import { describe, expect, it } from "vitest";
import { buildRouteTrack } from "@/lib/trip/route-track";
import { SmoothMotion } from "@/lib/trip/smooth-motion";

// 111 km east along the equator; 0.001° of longitude is about 111 m.
const line = Array.from({ length: 101 }, (_, i) => [i * 0.01, 0] as [number, number]);
const track = buildRouteTrack(line);
const T0 = 1_000_000;

function run(motion: SmoothMotion, fromMs: number, toMs: number) {
  let frame = motion.frame(fromMs);
  for (let t = fromMs + 16; t <= toMs; t += 16) frame = motion.frame(t);
  return frame!;
}

describe("SmoothMotion", () => {
  it("shows nothing before the first fix", () => {
    expect(new SmoothMotion(track).frame(T0)).toBeNull();
  });

  it("starts on the fix and stays on the line", () => {
    const motion = new SmoothMotion(track);
    motion.push({ lng: 0.1, lat: 0.0002, atMs: T0, accuracyM: 10, speedMps: 0 });
    const frame = motion.frame(T0)!;
    expect(frame.onRoute).toBe(true);
    expect(frame.lat).toBeCloseTo(0, 6);
    expect(frame.lng).toBeCloseTo(0.1, 5);
    expect(frame.bearing).toBeCloseTo(90, 3);
  });

  it("keeps moving along the road between fixes and through a gap", () => {
    const motion = new SmoothMotion(track);
    motion.push({ lng: 0.1, lat: 0, atMs: T0, speedMps: 30 });
    // Ten seconds without a fix at 30 m/s: about 300 m further on (0.0027°).
    const frame = run(motion, T0, T0 + 10_000);
    expect(frame.lng).toBeGreaterThan(0.1 + 0.0025);
    expect(frame.lng).toBeLessThan(0.1 + 0.0029);
  });

  it("stops carrying forward after a long loss of signal", () => {
    const motion = new SmoothMotion(track);
    motion.push({ lng: 0.1, lat: 0, atMs: T0, speedMps: 30 });
    const frame = run(motion, T0, T0 + 120_000);
    // Capped at 30 s: about 900 m, not 3.6 km.
    expect(frame.lng).toBeLessThan(0.1 + 0.0085);
  });

  it("glides to a new fix instead of jumping", () => {
    const motion = new SmoothMotion(track);
    motion.push({ lng: 0.1, lat: 0, atMs: T0, speedMps: 0 });
    run(motion, T0, T0 + 1000);
    motion.push({ lng: 0.102, lat: 0, atMs: T0 + 1000, speedMps: 0 });
    const first = motion.frame(T0 + 1016)!;
    expect(first.lng).toBeGreaterThan(0.1);
    expect(first.lng).toBeLessThan(0.1006);
    const settled = run(motion, T0 + 1016, T0 + 4000);
    expect(settled.lng).toBeCloseTo(0.102, 4);
  });

  it("does not wobble backwards when the car slows down", () => {
    const motion = new SmoothMotion(track);
    motion.push({ lng: 0.1, lat: 0, atMs: T0, speedMps: 20 });
    const ahead = run(motion, T0, T0 + 2000).lng;
    // The next fix is a few metres behind the carried-forward position.
    motion.push({ lng: ahead - 0.0002, lat: 0, atMs: T0 + 2000, speedMps: 0 });
    const after = run(motion, T0 + 2000, T0 + 3000).lng;
    expect(after).toBeGreaterThanOrEqual(ahead - 1e-9);
  });

  it("works off the line from the heading and speed", () => {
    const motion = new SmoothMotion(track);
    motion.push({ lng: 0.5, lat: 0.05, atMs: T0, speedMps: 20, headingDeg: 0 });
    const frame = run(motion, T0, T0 + 5000);
    expect(frame.onRoute).toBe(false);
    // About 100 m north: 0.0009° of latitude.
    expect(frame.lat).toBeGreaterThan(0.05 + 0.0007);
    expect(frame.lng).toBeCloseTo(0.5, 6);
  });

  it("works without a planned line", () => {
    const motion = new SmoothMotion(null);
    motion.push({ lng: 23.3, lat: 42.7, atMs: T0 });
    expect(motion.frame(T0)).toMatchObject({ lng: 23.3, lat: 42.7, onRoute: false });
  });

  it("glides onto a new line after a reroute", () => {
    const motion = new SmoothMotion(track);
    motion.push({ lng: 0.3, lat: 0.004, atMs: T0, speedMps: 0 });
    const before = run(motion, T0, T0 + 1000);
    expect(before.onRoute).toBe(false);
    const detour = buildRouteTrack([
      [0.3, 0.004],
      [0.4, 0.004],
    ]);
    motion.setTrack(detour);
    const next = motion.frame(T0 + 1016)!;
    expect(next.onRoute).toBe(true);
    expect(Math.abs(next.lng - before.lng)).toBeLessThan(0.0005);
  });
});
