import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import clips from "@/lib/voice/clips.json";
import phrases from "@/scripts/voice/phrases.json";
import { VoiceGuide, distanceClip, moveClip, type GuideInput } from "@/lib/voice/guide";
import type { PlanStop } from "@/lib/planner/types";
import type { RouteManeuver } from "@/types/route.types";

const man = (type: string, modifier?: string, exit?: number): RouteManeuver => ({
  instruction_bg: type,
  type,
  modifier,
  ...(exit ? { exit } : {}),
  distance_m: 0,
  duration_s: 0,
  coords: { lng: 0, lat: 0 },
});
const turn = (atKm: number, type: string, modifier?: string, exit?: number) => ({
  atKm,
  maneuver: man(type, modifier, exit),
});
const stop = (km: number, kinds: string[]) =>
  ({ id: `s${km}`, kinds, optional: false, distance_from_start_km: km }) as unknown as PlanStop;

/** Drives with one position a second and writes down what is said where. */
function drive(
  guide: VoiceGuide,
  input: Partial<GuideInput> & { from: number; to: number; speedMps: number }
) {
  const said: Array<{ km: number; text: string; urgent: boolean }> = [];
  for (let km = input.from; km < input.to; km += input.speedMps / 1000) {
    const message = guide.observe({
      turns: [],
      stops: [],
      totalKm: 100,
      offRoute: false,
      ...input,
      alongKm: km,
    });
    if (message) said.push({ km, text: message.clips.join(" "), urgent: message.urgent });
  }
  return said;
}
const texts = (said: ReturnType<typeof drive>) => said.map((row) => row.text);

describe("recordings", () => {
  it("exist for every phrase in every language", () => {
    for (const locale of ["bg", "en", "tr", "ro"] as const) {
      expect(phrases[locale]).toHaveLength(phrases.keys.length);
      expect(Object.keys(clips[locale])).toEqual(phrases.keys);
      expect(existsSync(path.join(process.cwd(), "public/voice", `${locale}.mp3`))).toBe(true);
      let end = 0;
      for (const [start, length] of Object.values(clips[locale]) as number[][]) {
        expect(start).toBeGreaterThanOrEqual(end + 0.2);
        expect(length).toBeGreaterThan(0.3);
        expect(length).toBeLessThan(3.5);
        end = start! + length!;
      }
    }
  });
});

describe("words", () => {
  it("rounds to the nearest recorded distance", () => {
    expect(distanceClip(1980)).toBe("d2000");
    expect(distanceClip(1250)).toBe("d1500");
    expect(distanceClip(780)).toBe("d800");
    expect(distanceClip(290)).toBe("d300");
    expect(distanceClip(50)).toBeNull();
  });

  it("names the move", () => {
    expect(moveClip(man("turn", "left"))).toBe("left");
    expect(moveClip(man("end of road", "right"))).toBe("right");
    expect(moveClip(man("turn", "sharp right"))).toBe("sharp-right");
    expect(moveClip(man("turn", "slight left"))).toBe("slight-left");
    expect(moveClip(man("turn", "uturn"))).toBe("uturn");
    expect(moveClip(man("fork", "slight right"))).toBe("keep-right");
    expect(moveClip(man("off ramp", "slight right"))).toBe("exit-right");
    expect(moveClip(man("on ramp"))).toBe("ramp");
    expect(moveClip(man("roundabout", "right", 3))).toBe("exit-3");
    expect(moveClip(man("roundabout", "right"))).toBe("roundabout");
    expect(moveClip(man("exit roundabout", "right"))).toBeNull();
    expect(moveClip(man("arrive"))).toBeNull();
  });
});

describe("VoiceGuide", () => {
  it("tells a motorway exit at 2 km, 800 m and at the exit, once each", () => {
    const said = drive(new VoiceGuide(), {
      from: 0,
      to: 12,
      speedMps: 33,
      turns: [turn(10, "off ramp", "slight right")],
    });
    expect(texts(said)).toEqual(["d2000 exit-right", "d800 exit-right", "exit-right"]);
    expect(said[0]!.km).toBeCloseTo(8, 1);
    expect(said[2]!.km).toBeGreaterThan(9.75);
    expect(said[2]!.km).toBeLessThan(9.85);
    expect(said.map((row) => row.urgent)).toEqual([false, false, true]);
  });

  it("tells a town turn at 300 m and at the corner", () => {
    const said = drive(new VoiceGuide(), {
      from: 0,
      to: 2,
      speedMps: 12,
      turns: [turn(1, "turn", "left")],
    });
    expect(texts(said)).toEqual(["d300 left", "left"]);
    expect(said[1]!.km).toBeGreaterThan(0.94);
  });

  it("joins a move that follows at once, and still says it at its own place", () => {
    const said = drive(new VoiceGuide(), {
      from: 0,
      to: 2,
      speedMps: 12,
      turns: [turn(1, "turn", "left"), turn(1.09, "turn", "right")],
    });
    expect(texts(said)).toEqual(["d300 left", "left then right", "right"]);
  });

  it("is quiet off the road and tells the first move of a new one", () => {
    const guide = new VoiceGuide();
    const turns = [turn(1, "turn", "left")];
    expect(drive(guide, { from: 0, to: 2, speedMps: 12, turns, offRoute: true })).toEqual([]);
    guide.reset();
    expect(texts(drive(guide, { from: 0, to: 2, speedMps: 12, turns }))).toEqual([
      "d1000 left",
      "d300 left",
      "left",
    ]);
  });

  it("announces stops and the destination once, without the optional ones", () => {
    const optional = { ...stop(5, ["rest"]), optional: true } as PlanStop;
    const said = drive(new VoiceGuide(), {
      from: 0,
      to: 30,
      speedMps: 30,
      totalKm: 30,
      stops: [optional, stop(10, ["fuel", "rest"]), stop(20, ["overnight"])],
    });
    expect(texts(said)).toEqual(["d2000 stop-fuel", "d2000 stop-night", "d2000 destination"]);
  });
});
