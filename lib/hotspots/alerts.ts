/** Default look-ahead. The settings screen can change it. */
export const DEFAULT_ALERT_AHEAD_M = 1000;

/** A place with many accidents, or an event on the road (works, danger). */
export type AlertKind = "hotspot" | "hazard";

export interface AlertTarget {
  id: string;
  lng: number;
  lat: number;
  kind: AlertKind;
}
