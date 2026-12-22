import type { Map } from "maplibre-gl";

export interface ViewBox {
  w: number;
  s: number;
  e: number;
  n: number;
}

/** Tilted less than this, the view is as good as flat. */
const FLAT_PITCH = 15;
/** A tilted view counts this much further than the same view from above. */
const TILT_REACH = 1.6;

/**
 * The area to load data for. A tilted map shows the ground up to the horizon,
 * so its real bounds can be many times the area anyone can read; those are cut
 * to a little more than the same view from straight above.
 */
export function visibleBounds(map: Map): ViewBox {
  const bounds = map.getBounds();
  const box = {
    w: bounds.getWest(),
    s: bounds.getSouth(),
    e: bounds.getEast(),
    n: bounds.getNorth(),
  };
  if (map.getPitch() < FLAT_PITCH) return box;
  const canvas = map.getContainer();
  const centre = map.getCenter();
  return cutBox(box, centre, map.getZoom(), Math.hypot(canvas.clientWidth, canvas.clientHeight));
}

/** `box` limited to the reach of a flat view of `diagonalPx` around `centre`. */
export function cutBox(
  box: ViewBox,
  centre: { lng: number; lat: number },
  zoom: number,
  diagonalPx: number
): ViewBox {
  // MapLibre's world is 512 px wide at zoom 0.
  const lngHalf = ((diagonalPx / 2) * TILT_REACH * 360) / (512 * 2 ** zoom);
  const latHalf = lngHalf * Math.cos((centre.lat * Math.PI) / 180);
  return {
    w: Math.max(box.w, centre.lng - lngHalf),
    s: Math.max(box.s, centre.lat - latHalf),
    e: Math.min(box.e, centre.lng + lngHalf),
    n: Math.min(box.n, centre.lat + latHalf),
  };
}
