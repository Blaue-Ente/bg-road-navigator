import { describe, expect, it } from "vitest";
import {
  EMPTY_PNG,
  FLOW_DAILY_LIMIT_DEFAULT,
  cdnSeconds,
  flowDailyLimit,
  flowServerKey,
  parseTile,
  tomtomFlowUrl,
} from "@/lib/traffic/flow-tiles";

describe("flow tiles", () => {
  it("prefers the server-only key and names our site for the old browser key", () => {
    expect(flowServerKey({ TOMTOM_TILES_KEY: " s ", NEXT_PUBLIC_TOMTOM_TILES_KEY: "b" })).toEqual({
      key: "s",
      needsReferer: false,
    });
    expect(flowServerKey({ NEXT_TOMTOM_TILES_KEY: "b" })).toEqual({ key: "b", needsReferer: true });
    expect(flowServerKey({})).toBeNull();
  });

  it("accepts only real tiles inside the layer's zoom range", () => {
    expect(parseTile("9", "290", "187.png")).toEqual({ z: 9, x: 290, y: 187 });
    expect(parseTile("6", "35", "23")).toBeNull();
    expect(parseTile("8", "256", "1")).toBeNull();
    expect(parseTile("8", "-1", "1")).toBeNull();
    expect(parseTile("8", "1a", "1")).toBeNull();
  });

  it("asks TomTom for relative0 512 px tiles without thickness", () => {
    const url = tomtomFlowUrl({ z: 9, x: 1, y: 2 }, "k&y");
    expect(url).toContain("/tile/flow/relative0/9/1/2.png");
    expect(url).toContain("key=k%26y");
    expect(url).toContain("tileSize=512");
    expect(url).not.toContain("thickness");
  });

  it("shares a tile for TomTom's max-age, kept between 30 and 120 s", () => {
    expect(cdnSeconds("public, max-age=60")).toBe(60);
    expect(cdnSeconds("max-age=5")).toBe(30);
    expect(cdnSeconds("max-age=3600")).toBe(120);
    expect(cdnSeconds(null)).toBe(60);
  });

  it("stops at 80 % of TomTom's daily tiles unless told otherwise", () => {
    expect(flowDailyLimit({})).toBe(FLOW_DAILY_LIMIT_DEFAULT);
    expect(flowDailyLimit({ TOMTOM_FLOW_DAILY_LIMIT: "5000" })).toBe(5000);
    expect(flowDailyLimit({ TOMTOM_FLOW_DAILY_LIMIT: "x" })).toBe(FLOW_DAILY_LIMIT_DEFAULT);
  });

  it("has a valid PNG for the used-up day", () => {
    expect([...EMPTY_PNG.slice(1, 4)].map((c) => String.fromCharCode(c)).join("")).toBe("PNG");
  });
});
