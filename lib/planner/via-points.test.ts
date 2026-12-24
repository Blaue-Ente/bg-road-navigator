import { describe, expect, it } from "vitest";
import {
  BORDER_POINT_RADIUS_M,
  borderPoints,
  borderThroughPoint,
  routeThroughPoints,
} from "@/lib/planner/via-points";

const SOFIA = { lng: 23.32, lat: 42.7 };
const NIS = { lng: 21.9, lat: 43.32 };
const BELGRADE = { lng: 20.46, lat: 44.82 };
const BORDER = { lng: 22.9, lat: 43.0 };

describe("routeThroughPoints", () => {
  it("keeps the previous origin, border, destination order when there is no via", () => {
    expect(routeThroughPoints(SOFIA, [], BELGRADE, borderPoints([BORDER])[0])).toEqual([
      { ...SOFIA, role: "break" },
      { ...BORDER, role: "through", radius_m: BORDER_POINT_RADIUS_M },
      { ...BELGRADE, role: "break" },
    ]);
  });

  it("orders a via and a border by progress toward the destination", () => {
    const chain = routeThroughPoints(SOFIA, [NIS], BELGRADE, borderPoints([BORDER])[0]);
    expect(chain.map((point) => point.lng)).toEqual([
      SOFIA.lng,
      BORDER.lng,
      NIS.lng,
      BELGRADE.lng,
    ]);
    // Only the border post may be met on any of its lanes.
    expect(chain.map((point) => point.radius_m != null)).toEqual([false, true, false, false]);
    expect(chain[0]?.role).toBe("break");
    expect(chain[3]?.role).toBe("break");
  });

  it("sends a lorry over its own lane, exactly, and a car over any of the car lanes", () => {
    const post = { lng: 26.353, lat: 41.717 };
    expect(borderThroughPoint("kapitan-andreevo", post, true)).toEqual({ lng: 26.35295, lat: 41.71792 });
    expect(borderThroughPoint("kapitan-andreevo", post, false).radius_m).toBe(BORDER_POINT_RADIUS_M);
    expect(borderThroughPoint("kalotina", BORDER, true)).toEqual({ ...BORDER, radius_m: BORDER_POINT_RADIUS_M });
  });
});
