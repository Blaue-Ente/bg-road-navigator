import { describe, expect, it } from "vitest";
import { announceDanger, dangerAt, dangerZones } from "@/lib/hotspots/danger-zones";
import type { AlertTarget } from "@/lib/hotspots/alerts";
import { alertText, HOTSPOT_ALERTS } from "@/lib/i18n/hotspot-alerts";

// North along a meridian: 0.01° is about 1.11 km.
const line: Array<[number, number]> = Array.from({ length: 11 }, (_, i) => [20, 44 + i * 0.01]);
const roadKm = 11.12;
const spot = (id: string, lat: number, kind: AlertTarget["kind"] = "hotspot", lng = 20) => ({ id, lat, lng, kind });

describe("dangerous stretches", () => {
  it("lie 400 m around an accident place, and end", () => {
    const zones = dangerZones({ line, roadKm, targets: [spot("a", 44.05)] });
    expect(zones).toHaveLength(1);
    expect(zones[0]!.fromKm).toBeCloseTo(5.16, 1);
    expect(zones[0]!.toKm).toBeCloseTo(5.96, 1);
    expect(dangerAt(zones, 3, 1000)).toBeNull();
    expect(dangerAt(zones, 4.4, 1000)).toMatchObject({ inside: false });
    expect(dangerAt(zones, 4.4, 1000)!.distanceM).toBeGreaterThan(700);
    expect(dangerAt(zones, 5.5, 1000)).toMatchObject({ inside: true, distanceM: 0 });
    expect(dangerAt(zones, 6.1, 1000)).toBeNull();
  });

  it("join when they are close, and leave out what is off the road or behind the start", () => {
    const zones = dangerZones({
      line,
      roadKm,
      targets: [
        spot("b", 44.06),
        spot("a", 44.05, "hazard"),
        spot("street", 44.03, "hotspot", 20.01),
        spot("behind", 43.998),
      ],
    });
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ ids: ["a", "b"], kind: "hazard" });
  });

  it("come twice on a road there and back", () => {
    const back = [...line, ...line.slice(0, -1).reverse()];
    const zones = dangerZones({ line: back, roadKm: roadKm * 2, targets: [spot("a", 44.03)] });
    expect(zones.map((zone) => Math.round(zone.fromKm))).toEqual([3, 19]);
  });
});

describe("announcing", () => {
  const zones = dangerZones({ line, roadKm, targets: [spot("a", 44.05)] });
  it("warns once per stretch, also after a new road, and again on the way back", () => {
    const first = announceDanger(dangerAt(zones, 4.4, 1000), {}, 0);
    expect(first.warn).toBe(true);
    const inside = announceDanger(dangerAt(zones, 5.5, 1000), first.told, 60_000);
    expect(inside.warn).toBe(false);
    // Standing in a queue inside it for a quarter of an hour keeps it known.
    const queue = announceDanger(dangerAt(zones, 5.5, 1000), inside.told, 9 * 60_000);
    expect(announceDanger(dangerAt(zones, 5.6, 1000), queue.told, 16 * 60_000).warn).toBe(false);
    expect(announceDanger(dangerAt(zones, 4.4, 1000), queue.told, 60 * 60_000).warn).toBe(true);
    expect(announceDanger(null, {}, 0).warn).toBe(false);
  });

  it("says the distance and what it is", () => {
    expect(alertText("hotspot", 800, "bg")).toBe(HOTSPOT_ALERTS.hotspot(800));
    expect(alertText("hotspot", 800, "bg")).toContain("участък с чести катастрофи");
    expect(alertText("hazard", 400, "bg")).toContain("опасност по пътя");
    expect(alertText("hazard", 0, "bg")).not.toContain("0 м");
  });
});
