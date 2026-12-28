import { describe, expect, it } from "vitest";
import { cityArea, cityName, cityPackId, CITY_COUNTRIES, loadCities, neighboursOfCity } from "@/lib/offline/cities";
import { estimateAreaMb } from "@/lib/offline/download";
import { packTiles, project } from "@/lib/offline/tiles";

const data = await loadCities();
const tileOf = (at: { lng: number; lat: number }) => `14/${project(at.lng, at.lat, 14).map(Math.floor).join("/")}`;

describe("town packages", () => {
  it("has towns in every country and a road out of each", () => {
    for (const country of CITY_COUNTRIES) {
      expect(data.cities.filter((city) => city.country === country).length).toBeGreaterThan(4);
    }
    for (const city of data.cities) {
      expect(neighboursOfCity(data, cityPackId(city.id)).length, city.id).toBeGreaterThan(0);
    }
  });

  it("holds the town and the whole road to each neighbour", () => {
    const edirne = data.cities.find((city) => city.id === "edirne")!;
    const tiles = new Set(packTiles(cityArea(data, edirne)));
    expect(tiles.has(tileOf(edirne))).toBe(true);
    for (const { node } of neighboursOfCity(data, cityPackId("edirne"))) {
      expect(tiles.has(tileOf(node)), node.id).toBe(true);
    }
  });

  it("stays small enough to download on a phone", () => {
    for (const city of data.cities) expect(estimateAreaMb(cityArea(data, city)), city.id).toBeLessThan(150);
  });

  it("names a town in letters the reader knows", () => {
    for (const city of [...data.cities, ...data.exits]) {
      expect(cityName(city, "en")).toMatch(/^[\p{Script=Latin}\s-]+$/u);
    }
  });
});
