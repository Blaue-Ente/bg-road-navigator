import { describe, expect, it } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import { SECURITY_HEADERS } from "@/lib/server/security-headers";
import {
  RELIEF_HOST,
  RELIEF_TILES,
  buildingSource,
  firstLayerOf,
  ownExtrusions,
} from "@/lib/map/three-d";
import { cutBox } from "@/lib/map/visible-bounds";

const style = {
  layers: [
    { id: "background", type: "background" },
    { id: "building", type: "fill", source: "openmaptiles", "source-layer": "building" },
    { id: "road", type: "line", source: "openmaptiles", "source-layer": "transportation" },
    { id: "building-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building" },
    { id: "place", type: "symbol", source: "openmaptiles", "source-layer": "place" },
  ],
} as unknown as StyleSpecification;

describe("3D map", () => {
  it("finds the style's buildings and replaces its own 3D layer", () => {
    expect(buildingSource(style)).toEqual({ source: "openmaptiles", sourceLayer: "building" });
    expect(buildingSource({ layers: [style.layers[0]!] })).toBeNull();
    expect(ownExtrusions(style, "ours")).toEqual(["building-3d"]);
    expect(firstLayerOf(style, "symbol")).toBe("place");
    expect(firstLayerOf(style, "line")).toBe("road");
  });

  it("may load the relief tiles under the page's security policy", () => {
    const csp = SECURITY_HEADERS.find((h) => h.key === "Content-Security-Policy")!.value;
    const connect = csp.split("; ").find((part) => part.startsWith("connect-src"))!;
    expect(connect.split(" ")).toContain(RELIEF_HOST);
    expect(RELIEF_TILES.startsWith(`${RELIEF_HOST}/`)).toBe(true);
  });

  it("cuts a tilted view to what can be read, never beyond the real bounds", () => {
    const centre = { lng: 23, lat: 42 };
    const horizon = { w: 10, s: 41.99, e: 40, n: 60 };
    const cut = cutBox(horizon, centre, 14, 900);
    expect(cut.e - cut.w).toBeLessThan(0.08);
    expect(cut.n).toBeLessThan(42.05);
    const small = { w: 22.999, s: 41.999, e: 23.001, n: 42.001 };
    expect(cutBox(small, centre, 14, 900)).toEqual(small);
  });
});
