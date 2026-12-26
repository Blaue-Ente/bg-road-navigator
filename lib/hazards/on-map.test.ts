import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetDatexForTests, setDatexTransportForTests } from "@/lib/hazards/datex";
import { loadOfficialIncidents, officialIncidents, withOfficial } from "@/lib/hazards/on-map";
import type { RoadHazard } from "@/lib/hazards/types";

const NOW = Date.parse("2026-12-26T12:00:00Z");
const SOFIA = { w: 23, s: 42.4, e: 23.8, n: 43 };
const hazard = (over: Partial<RoadHazard> = {}): RoadHazard => ({
  id: "a",
  kind: "closed",
  label_bg: "x",
  text_bg: "text",
  road_km_bg: "II-18, 5",
  valid_until: "2026-12-31T23:59:59+0200",
  lng: 23.3,
  lat: 42.7,
  ...over,
});

describe("official notices on the map", () => {
  beforeEach(() => {
    resetDatexForTests();
    vi.stubEnv("DATABASE_URL", "");
  });
  afterEach(() => {
    resetDatexForTests();
    vi.unstubAllEnvs();
  });

  it("keeps running notices inside the view", () => {
    const rows = officialIncidents(
      [
        hazard(),
        hazard({ id: "far", lng: 27 }),
        hazard({ id: "old", valid_until: "2026-12-20T00:00:00+0200" }),
        hazard({ id: "open", kind: "roadworks", valid_until: null }),
      ],
      SOFIA,
      NOW
    );
    expect(rows.map((row) => [row.id, row.type])).toEqual([
      ["api-bg-a", "road_closure"],
      ["api-bg-open", "construction"],
    ]);
  });

  it("drops only a commercial report of the same thing in the same place", () => {
    const official = officialIncidents([hazard()], SOFIA, NOW);
    const same = { ...official[0]!, id: "here-1", coords: { lng: 23.301, lat: 42.7 } };
    const other = { ...same, id: "here-2", type: "accident" as const };
    const far = { ...same, id: "here-3", coords: { lng: 23.4, lat: 42.7 } };
    expect(withOfficial(official, [same, other, far]).map((row) => row.id)).toEqual([
      "api-bg-a",
      "here-2",
      "here-3",
    ]);
  });

  it("asks nothing outside Bulgaria", async () => {
    const transport = vi.fn(async () => null);
    setDatexTransportForTests(transport);
    await loadOfficialIncidents({ w: 13, s: 52, e: 14, n: 53 }, () => {});
    expect(transport).not.toHaveBeenCalled();
  });

  it("does not hold the map for a slow agency server, and lets the read finish", async () => {
    let release = () => {};
    setDatexTransportForTests(
      () => new Promise((resolve) => (release = () => resolve(null)))
    );
    const later = vi.fn();
    expect(await loadOfficialIncidents(SOFIA, later, 5)).toEqual([]);
    expect(later).toHaveBeenCalledTimes(1);
    release();
  });
});
