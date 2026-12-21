import { describe, expect, it } from "vitest";
import { parsePoiCollection } from "@/lib/poi/client";
import { mergeTwins, osmObjectId } from "@/lib/poi/twins";
import type { PoiItem } from "@/lib/poi/types";

const item = (id: string, lat: number, over: Partial<PoiItem> = {}): PoiItem => ({
  id,
  type: "fuel",
  name: "Лукойл",
  brand: "Лукойл",
  operator: null,
  lat,
  lon: 23.33,
  tags: {},
  dist_m: 100,
  along_m: null,
  ...over,
});

describe("places listed twice", () => {
  it("knows the way or relation an area comes from", () => {
    expect(osmObjectId("a1392153844")).toBe("w696076922");
    expect(osmObjectId("a13")).toBe("r6");
    expect(osmObjectId("n254476910")).toBe("n254476910");
  });

  it("keeps the object, not its area, with the tags of both", () => {
    const merged = mergeTwins([
      item("a1392153844", 42.70437, { tags: { "fuel:lpg": "yes" } }),
      item("w696076922", 42.70438, { tags: { opening_hours: "24/7" } }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.id).toBe("w696076922");
    expect(merged[0]!.tags).toEqual({ "fuel:lpg": "yes", opening_hours: "24/7" });
  });

  it("joins a point and an outline of one brand, not the station across the motorway", () => {
    expect(mergeTwins([item("n1", 42.7), item("w2", 42.7002)])).toHaveLength(1);
    expect(mergeTwins([item("n1", 42.7), item("w2", 42.7008)])).toHaveLength(2);
    expect(mergeTwins([item("n1", 42.7), item("w2", 42.7002, { brand: "OMV" })])).toHaveLength(2);
  });

  it("leaves two hotels next to each other alone", () => {
    const hotel = { type: "hotel" as const, name: "Hotel", brand: null };
    expect(mergeTwins([item("n1", 42.7, hotel), item("w2", 42.7001, hotel)])).toHaveLength(2);
  });

  it("is applied to every answer of the places service", () => {
    const answer = { items: [item("w5", 42.7), item("a10", 42.7)], source: "poi" };
    expect(parsePoiCollection(answer)!.items.map((p) => p.id)).toEqual(["w5"]);
  });
});
