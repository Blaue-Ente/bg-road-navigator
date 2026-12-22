import { describe, expect, it } from "vitest";
import file from "@/lib/data/speed-sections.json";
import { haversineKm } from "@/lib/geo/haversine";
import { countryCodeAtPoint } from "@/lib/geo/countries-along-route";
import {
  SECTION_OFF_COUNTRIES,
  sectionName,
  sectionsFromRows,
  type SectionRow,
} from "@/lib/trip/speed-sections";

const rows = file.sections as unknown as SectionRow[];

describe("average-speed sections data", () => {
  it("covers Bulgaria in both directions with points that fit the published lengths", () => {
    const bg = rows.filter((row) => row[6] === "BG");
    expect(bg.length).toBeGreaterThanOrEqual(74);
    for (const [aLng, aLat, bLng, bLat, limit, km, , name] of bg) {
      const flight = haversineKm({ lng: aLng, lat: aLat }, { lng: bLng, lat: bLat });
      expect(flight, name).toBeLessThanOrEqual(km * 1.02);
      expect(flight, name).toBeGreaterThan(km * 0.7);
      expect([90, 120, 140]).toContain(limit);
      expect(bg.some((row) => row[0] === bLng && row[1] === bLat && row[2] === aLng)).toBe(true);
      expect(countryCodeAtPoint(aLng, aLat), name).toBe("BG");
    }
  });

  it("has nothing where such help is banned or disputed", () => {
    expect(rows.filter((row) => SECTION_OFF_COUNTRIES.has(row[6]))).toEqual([]);
    expect(sectionsFromRows([[11, 48, 11.1, 48, 100, 7, "DE"]])).toEqual([]);
  });

  it("writes the names in Latin letters for other languages", () => {
    expect(sectionName("A1 Щърково – Цалапица", "en")).toBe("A1 Shtarkovo – Tsalapitsa");
    expect(sectionName("A1 Щърково – Цалапица", "bg")).toBe("A1 Щърково – Цалапица");
  });
});
