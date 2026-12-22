import { describe, expect, it, vi } from "vitest";
import {
  maxTrafficDelayMin,
  trafficDelayNearBorder,
} from "@/lib/planner/border-traffic";

/** A TomTom v5 incident on the crossing's latitude. */
const jam = (id: string, lng: number, delay: number) => ({
  geometry: { type: "Point", coordinates: [lng, 41.88] },
  properties: { id, iconCategory: 6, magnitudeOfDelay: 3, delay },
});

describe("border traffic delay", () => {
  it("picks the longest incident delay", () => {
    expect(
      maxTrafficDelayMin([{ delayMin: 3 }, { delayMin: 12 }, {}])
    ).toBe(12);
    expect(maxTrafficDelayMin([])).toBeNull();
  });

  it("skips the network when TomTom is not configured", async () => {
    const fetchImpl = vi.fn();
    const delay = await trafficDelayNearBorder({
      coords: { lng: 22.9, lat: 42.98 },
      apiKey: "",
      fetchImpl,
    });
    expect(delay).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reads the delay near the crossing and does not put the key in the path", async () => {
    const seen: string[] = [];
    const delay = await trafficDelayNearBorder({
      coords: { lng: 26.3, lat: 41.88 },
      apiKey: "tomtom-secret",
      fetchImpl: async (input) => {
        seen.push(String(input));
        return Response.json({
          incidents: [jam("near", 26.35, 600), jam("nearer", 26.31, 120), jam("far", 26.9, 3600)],
        });
      },
    });
    expect(delay).toBe(10);
    expect(seen[0]).toContain("bbox=");
    expect(seen[0]).toContain("key=tomtom-secret");
    expect(seen[0]?.split("?")[0]).not.toContain("tomtom-secret");
  });
});
