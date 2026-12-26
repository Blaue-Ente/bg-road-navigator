/** Four labels the plan shows. Weather sits with лоши условия. */
export type RoadHazardKind = "roadworks" | "closed" | "danger" | "conditions";

export interface RoadHazard {
  id: string;
  kind: RoadHazardKind;
  /** Ремонт, Затворен път, Опасност, or Лоши условия. */
  label_bg: string;
  text_bg: string;
  /** Road and kilometre taken from the official comment, when it names them. */
  road_km_bg: string | null;
  valid_until: string | null;
  /** Start of the notice; one that begins later is not shown yet. */
  valid_from?: string | null;
  /** The notice applies only to vehicles heavier than this many tonnes. */
  over_t?: number;
  /** On a motorway with a carriageway of its own per direction: is it the one to Sofia? */
  to_sofia?: boolean;
  /** The whole stretch, thinned out. Stays on the server. */
  line?: Array<[number, number]>;
  lng: number;
  lat: number;
}
