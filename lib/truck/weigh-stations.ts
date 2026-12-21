import data from "@/lib/data/weigh-stations.json";

export interface WeighStation {
  lng: number;
  lat: number;
  name: string;
  /** Road control (weigh station tag or a toll, road or police operator). */
  official: boolean;
}

const POINTS = (data.points as Array<[number, number, string, number?]>).map(
  ([lng, lat, name, official]) => ({ lng, lat, name, official: official === 1 })
);

/** When the file was built from OpenStreetMap, or null while it is still empty. */
export const WEIGH_STATIONS_GENERATED: string | null = data.generated ?? null;

/** Lorry weigh stations (OpenStreetMap, ODbL) inside a box, at most `max`. */
export function weighStationsIn(
  box: { w: number; s: number; e: number; n: number },
  max = 4000
): WeighStation[] {
  const out: WeighStation[] = [];
  for (const point of POINTS) {
    if (point.lng < box.w || point.lng > box.e || point.lat < box.s || point.lat > box.n) continue;
    out.push(point);
    if (out.length >= max) break;
  }
  return out;
}
