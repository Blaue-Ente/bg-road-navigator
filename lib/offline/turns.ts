import type { VectorTile } from "@mapbox/vector-tile";
import type { Locale } from "@/lib/i18n/locale";
import { maneuverInstruction } from "@/lib/utils/maneuvers";
import type { DetourRoute } from "@/lib/trip/reroute";
import type { OfflinePath } from "@/lib/offline/roads";
import { project, TILE_MAX_ZOOM } from "@/lib/offline/tiles";
import type { RouteManeuver } from "@/types/route.types";

/** Two bends this close are one move (crossing a road with two carriageways). */
const JOIN_M = 45;
/** Less than this is the road bending, not a turn. */
const TURN_DEG = 35;

const bearing = (a: readonly [number, number], b: readonly [number, number]) => {
  const cos = Math.cos((a[1] * Math.PI) / 180);
  return (Math.atan2((b[0] - a[0]) * cos, b[1] - a[1]) * 180) / Math.PI;
};
const delta = (a: number, b: number) => ((b - a + 540) % 360) - 180;

export function modifierOf(turn: number): string {
  const side = turn < 0 ? "left" : "right";
  const size = Math.abs(turn);
  if (size > 165) return "uturn";
  if (size > 120) return `sharp ${side}`;
  if (size > 50) return side;
  if (size > 18) return `slight ${side}`;
  return "straight";
}

/** The name of the road at a point, from the map's own labels. */
export function streetNameAt(
  tile: VectorTile,
  at: { x: number; y: number },
  lng: number,
  lat: number,
  heading: number
): string | null {
  const layer = tile.layers.transportation_name;
  if (!layer) return null;
  const [px, py] = project(lng, lat, TILE_MAX_ZOOM);
  const x = (px - at.x) * layer.extent;
  const y = (py - at.y) * layer.extent;
  // About 12 m in Turkey's latitudes.
  let best = 25;
  let name: string | null = null;
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    const label = String(feature.properties.name || feature.properties.ref || "");
    if (!label) continue;
    for (const line of feature.loadGeometry()) {
      for (let k = 1; k < line.length; k++) {
        const [a, b] = [line[k - 1], line[k]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const off = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
        if (off >= best) continue;
        const along = Math.abs(delta(heading, (Math.atan2(dx, -dy) * 180) / Math.PI));
        if (Math.min(along, 180 - along) > 25) continue;
        best = off;
        name = label;
      }
    }
  }
  return name;
}

interface Move {
  at: number;
  type: string;
  modifier: string;
}

/** Where the road asks something of the driver. */
export function movesOf(path: Pick<OfflinePath, "coords" | "edges" | "branches">): Move[] {
  const { coords, edges, branches } = path;
  const cum = [0];
  for (const edge of edges) cum.push(cum.at(-1)! + edge.m);
  // Directions over some 15 m, so a kink at the crossing itself does not count.
  const before = (i: number) => {
    let k = i - 1;
    while (k > 0 && cum[i] - cum[k] < 15) k--;
    return bearing(coords[k], coords[i]);
  };
  const after = (i: number) => {
    let k = i + 1;
    while (k < coords.length - 1 && cum[k] - cum[i] < 15) k++;
    return bearing(coords[i], coords[k]);
  };
  const moves: Move[] = [];
  for (let i = 1; i < edges.length; i++) {
    const into = edges[i - 1];
    const out = edges[i];
    const turn = delta(before(i), after(i));
    if (!into.ramp && out.ramp) {
      const fast = into.cls === "motorway" || into.cls === "trunk";
      moves.push({
        at: i,
        type: fast ? "off ramp" : "turn",
        modifier: Math.abs(turn) < 3 ? "slight right" : modifierOf(Math.abs(turn) < 19 ? Math.sign(turn) * 19 : turn),
      });
      continue;
    }
    if (into.ramp && !out.ramp && Math.abs(turn) < TURN_DEG) {
      if (out.cls === "motorway" || out.cls === "trunk") moves.push({ at: i, type: "merge", modifier: "" });
      continue;
    }
    // Nowhere else to go: the road only bends.
    if (branches[i] < 2 || Math.abs(turn) < TURN_DEG) continue;
    const last = moves.at(-1);
    if (last && last.type === "turn" && cum[i] - cum[last.at] < JOIN_M) {
      const whole = delta(before(last.at), after(i));
      if (Math.abs(whole) < TURN_DEG) moves.pop();
      else last.modifier = modifierOf(whole);
      continue;
    }
    moves.push({ at: i, type: "turn", modifier: modifierOf(turn) });
  }
  return moves;
}

/** The found road in the shape a reroute from the server has. */
export async function toDetour(
  path: OfflinePath,
  locale: Locale,
  tileAt: (x: number, y: number) => Promise<VectorTile | null>
): Promise<DetourRoute> {
  const { coords, edges } = path;
  const marks: Move[] = [
    { at: 0, type: "depart", modifier: "" },
    ...movesOf(path),
    { at: edges.length, type: "arrive", modifier: "" },
  ];
  const maneuvers: RouteManeuver[] = [];
  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    const part = edges.slice(mark.at, marks[i + 1]?.at ?? edges.length);
    let name: string | null = null;
    // A little way into the new road, away from the crossing's other labels.
    if (part.length) {
      let k = mark.at;
      for (let m = 0; k < mark.at + part.length - 1 && m + edges[k].m < 25; k++) m += edges[k].m;
      const mid: [number, number] = [
        (coords[k][0] + coords[k + 1][0]) / 2,
        (coords[k][1] + coords[k + 1][1]) / 2,
      ];
      const [tx, ty] = project(mid[0], mid[1], TILE_MAX_ZOOM).map(Math.floor);
      const tile = await tileAt(tx, ty);
      if (tile) name = streetNameAt(tile, { x: tx, y: ty }, mid[0], mid[1], bearing(coords[k], coords[k + 1]));
    }
    const step = {
      ...(name ? { name } : {}),
      maneuver: { type: mark.type, ...(mark.modifier ? { modifier: mark.modifier } : {}) },
    };
    maneuvers.push({
      instruction_bg: maneuverInstruction(step, locale),
      type: mark.type,
      ...(mark.modifier ? { modifier: mark.modifier } : {}),
      ...(name ? { street: name } : {}),
      distance_m: Math.round(part.reduce((sum, edge) => sum + edge.m, 0)),
      duration_s: Math.round(part.reduce((sum, edge) => sum + edge.s, 0)),
      coords: { lng: coords[mark.at][0], lat: coords[mark.at][1] },
    });
  }
  return {
    geometry: { type: "LineString", coordinates: coords },
    distance_km: Math.round(path.distance_m / 100) / 10,
    duration_min: Math.max(1, Math.round(path.duration_s / 60)),
    maneuvers,
  };
}
