import { describe, expect, it } from "vitest";
import { mapValhallaResponse } from "@/lib/api-clients/valhalla";

const answer = {
  trip: {
    status: 0,
    units: "kilometers",
    summary: { length: 170, time: 6300 },
    legs: [{
      shape: "_izlhA_c`|oO_ibE_ibE",
      summary: { length: 170, time: 6300 },
      maneuvers: [
        // 10 km in 30 min of town, then 160 km of motorway at 128 km/h.
        { type: 1, length: 10, time: 1800, begin_shape_index: 0 },
        { type: 25, length: 160, time: 4500, begin_shape_index: 0 },
      ],
    }],
  },
};

describe("lorry times on a motorway", () => {
  it("slows the fast stretch to 80 km/h and leaves the slow one", () => {
    const lorry = mapValhallaResponse(answer, "bg", 80);
    expect(lorry?.duration_min).toBe(150);
    expect(lorry?.maneuvers.map((item) => item.duration_s)).toEqual([1800, 7200]);
  });

  it("keeps a car's own times", () => {
    expect(mapValhallaResponse(answer)?.duration_min).toBe(105);
  });
});
