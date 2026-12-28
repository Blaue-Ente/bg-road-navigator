import type { Locale } from "@/lib/i18n/locale";
import type { PackArea } from "@/lib/offline/tiles";

/**
 * Towns that can be downloaded on their own, without a trip: the town in full
 * and the main roads to the towns around it, so a driver without a connection
 * can get to the next one or back over the border. The list and the roads are
 * built by `scripts/offline-cities/build.mjs`.
 */

export interface CityNode {
  id: string;
  country: string;
  /** As written there; `en` when that is not in Latin letters. */
  name: string;
  en?: string;
  bg: string;
  lng: number;
  lat: number;
}

export interface OfflineCity extends CityNode {
  /** Radius kept in full. */
  km: number;
}

export interface CityData {
  cities: OfflineCity[];
  /** The first towns over a border: somewhere to drive to, not to download. */
  exits: CityNode[];
  links: Array<{ a: string; b: string; km: number; line: Array<[number, number]> }>;
}

/** Order of the countries on the page. */
export const CITY_COUNTRIES = ["TR", "RS", "MK", "XK", "AL"] as const;

let loading: Promise<CityData> | null = null;

/** The list is only loaded by those who open the page. */
export function loadCities(): Promise<CityData> {
  loading ??= import("@/lib/data/offline-cities.json").then(
    (file) => file.default as unknown as CityData,
    (error) => {
      loading = null;
      throw error;
    }
  );
  return loading;
}

const PREFIX = "city-";
export const cityPackId = (cityId: string) => `${PREFIX}${cityId}`;

export const cityName = (city: CityNode, locale: Locale): string =>
  locale === "bg" ? city.bg : (city.en ?? city.name);

export function cityArea(data: CityData, city: OfflineCity): PackArea {
  return {
    line: [],
    roads: data.links.filter((link) => link.a === city.id || link.b === city.id).map((link) => link.line),
    around: [{ lng: city.lng, lat: city.lat, km: city.km }],
  };
}

/** The towns the package's roads lead to, nearest first. */
export function neighboursOfCity(data: CityData, packId: string): Array<{ node: CityNode; km: number }> {
  const id = packId.slice(PREFIX.length);
  const nodes = new Map([...data.cities, ...data.exits].map((node) => [node.id, node]));
  return data.links
    .flatMap((link) => {
      const other = link.a === id ? link.b : link.b === id ? link.a : null;
      const node = other ? nodes.get(other) : undefined;
      return node ? [{ node, km: link.km }] : [];
    })
    .sort((a, b) => a.km - b.km);
}

export const cityOfPack = (data: CityData, packId: string) =>
  data.cities.find((city) => cityPackId(city.id) === packId) ?? null;
