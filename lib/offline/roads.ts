import type { VectorTile } from "@mapbox/vector-tile";
import { project, TILE_EXTENT, TILE_MAX_ZOOM, unproject } from "@/lib/offline/tiles";

/**
 * A road search on the downloaded map itself, for when there is no connection.
 * The map tiles hold every road with its class, its one-way direction and
 * whether it is a bridge or tunnel, but NOT turn bans, closures or weight and
 * height limits. So a road found here is a stand-in until the connection is
 * back, and the app says so.
 */

/** Average speeds by road class, km/h. Classes not listed carry no cars. */
const SPEED: Record<string, number> = {
  motorway: 115,
  trunk: 85,
  primary: 58,
  secondary: 46,
  tertiary: 37,
  minor: 23,
  service: 12,
};
const RAMP_SPEED = 45;
const TOP_SPEED = 115;
/** Turning costs time; without this the search zigzags through side streets. */
const TURN_S = 8;
/** Setting off against the travel direction. */
const BACKWARDS_S = 90;

const WORLD = 2 ** 26;
const T_JOIN = 1.6;
const CELL = 64;

/** A node's number holds its world position and whether it is up on a bridge. */
const keyOf = (x: number, y: number, level: number) => (x * WORLD + y) * 2 + level;
const posOf = (key: number): [number, number] => {
  const flat = Math.floor(key / 2);
  const x = Math.floor(flat / WORLD);
  return [x, flat - x * WORLD];
};

export interface RoadEdge {
  to: number;
  /** Seconds and metres. */
  s: number;
  m: number;
  cls: string;
  ramp: boolean;
}

interface Piece {
  points: Array<[number, number]>;
  /** Which of the points is the end of the road, not a cut at the tile border. */
  startIsEnd: boolean;
  endIsEnd: boolean;
  cls: string;
  ramp: boolean;
  oneway: number;
  level: number;
}

/** The part of a segment inside the tile, or null. */
function clip(
  a: [number, number],
  b: [number, number]
): { a: [number, number]; b: [number, number]; cutA: boolean; cutB: boolean } | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [
    [-dx, a[0]],
    [dx, TILE_EXTENT - a[0]],
    [-dy, a[1]],
    [dy, TILE_EXTENT - a[1]],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  const at = (t: number): [number, number] => [Math.round(a[0] + dx * t), Math.round(a[1] + dy * t)];
  return { a: t0 > 0 ? at(t0) : a, b: t1 < 1 ? at(t1) : b, cutA: t0 > 0, cutB: t1 < 1 };
}

function piecesOf(tile: VectorTile): Piece[] {
  const layer = tile.layers.transportation;
  if (!layer) return [];
  const out: Piece[] = [];
  const scale = TILE_EXTENT / layer.extent;
  for (let i = 0; i < layer.length; i++) {
    const feature = layer.feature(i);
    if (feature.type !== 2) continue;
    const cls = String(feature.properties.class ?? "");
    if (!(cls in SPEED)) continue;
    if (feature.properties.access === "no") continue;
    const ramp = Number(feature.properties.ramp ?? 0) === 1;
    const oneway = Number(feature.properties.oneway ?? 0);
    const brunnel = feature.properties.brunnel;
    const level = brunnel === "bridge" || brunnel === "tunnel" ? 1 : 0;
    for (const ring of feature.loadGeometry()) {
      const line = ring.map((p): [number, number] => [Math.round(p.x * scale), Math.round(p.y * scale)]);
      let current: Piece | null = null;
      for (let k = 1; k < line.length; k++) {
        const cut = clip(line[k - 1], line[k]);
        if (!cut) {
          current = null;
          continue;
        }
        if (!current || cut.cutA) {
          current = {
            points: [cut.a],
            startIsEnd: k === 1 && !cut.cutA,
            endIsEnd: false,
            cls,
            ramp,
            oneway,
            level,
          };
          out.push(current);
        }
        const last = current.points.at(-1)!;
        if (last[0] !== cut.b[0] || last[1] !== cut.b[1]) current.points.push(cut.b);
        if (cut.cutB) current = null;
        else if (k === line.length - 1) current.endIsEnd = true;
      }
    }
  }
  return out.filter((piece) => piece.points.length > 1);
}

/** Splits a road where another one ends on it (the map drops such points). */
function joinEnds(pieces: Piece[]) {
  const cells = new Map<number, Array<[Piece, number]>>();
  const cellOf = (x: number, y: number) => Math.floor(x / CELL) * 1000 + Math.floor(y / CELL);
  for (const piece of pieces) {
    for (let i = 1; i < piece.points.length; i++) {
      const [a, b] = [piece.points[i - 1], piece.points[i]];
      const x0 = Math.floor((Math.min(a[0], b[0]) - 2) / CELL);
      const x1 = Math.floor((Math.max(a[0], b[0]) + 2) / CELL);
      const y0 = Math.floor((Math.min(a[1], b[1]) - 2) / CELL);
      const y1 = Math.floor((Math.max(a[1], b[1]) + 2) / CELL);
      for (let x = x0; x <= x1; x++) {
        for (let y = y0; y <= y1; y++) {
          const key = x * 1000 + y;
          const list = cells.get(key);
          if (list) list.push([piece, i]);
          else cells.set(key, [[piece, i]]);
        }
      }
    }
  }
  const splits = new Map<Piece, Array<{ i: number; t: number; p: [number, number] }>>();
  for (const piece of pieces) {
    const ends: Array<[number, number]> = [];
    if (piece.startIsEnd) ends.push(piece.points[0]);
    if (piece.endIsEnd) ends.push(piece.points.at(-1)!);
    for (const p of ends) {
      for (const [other, i] of cells.get(cellOf(p[0], p[1])) ?? []) {
        if (other === piece) continue;
        // A road that ends under a bridge (or over a tunnel) does not meet it.
        if (other.level !== piece.level && other.level === 1) continue;
        const [a, b] = [other.points[i - 1], other.points[i]];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len2 = dx * dx + dy * dy;
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
        if (t <= 0 || t >= 1) continue;
        if (Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) > T_JOIN) continue;
        if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1])) continue;
        const list = splits.get(other) ?? [];
        list.push({ i, t, p });
        splits.set(other, list);
      }
    }
  }
  for (const [piece, list] of splits) {
    list.sort((u, v) => u.i - v.i || u.t - v.t);
    const points: Array<[number, number]> = [piece.points[0]];
    let next = 0;
    for (let i = 1; i < piece.points.length; i++) {
      while (next < list.length && list[next].i === i) points.push(list[next++].p);
      points.push(piece.points[i]);
    }
    piece.points = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  }
}

export type RoadTileLoader = (x: number, y: number) => Promise<VectorTile | null>;

export interface OfflinePath {
  coords: Array<[number, number]>;
  edges: RoadEdge[];
  /** Roads leaving each point (other than the way in), as unit headings. */
  branches: number[];
  distance_m: number;
  duration_s: number;
}

/** Road tiles read as the search reaches them. */
export class RoadGraph {
  private readonly out = new Map<number, RoadEdge[]>();
  private readonly loaded = new Map<string, Promise<boolean>>();
  /** Points on a tile border, so the two halves of a cut road meet. */
  private readonly border = new Map<number, number>();

  constructor(private readonly load: RoadTileLoader) {}

  edges(key: number): readonly RoadEdge[] {
    return this.out.get(key) ?? [];
  }

  ensure(x: number, y: number): Promise<boolean> {
    const id = `${x}/${y}`;
    const known = this.loaded.get(id);
    if (known) return known;
    const job = this.load(x, y).then((tile) => {
      if (!tile) return false;
      this.add(x, y, tile);
      return true;
    });
    this.loaded.set(id, job);
    return job;
  }

  get nodes(): IterableIterator<number> {
    return this.out.keys();
  }

  /** The number for a border point, reused when the neighbour tile put one within two units. */
  private node(x: number, y: number, level: number, atBorder: boolean): number {
    const key = keyOf(x, y, level);
    if (!atBorder) return key;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const known = this.border.get(keyOf(x + dx, y + dy, level));
        if (known != null) return known;
      }
    }
    this.border.set(key, key);
    return key;
  }

  private add(tx: number, ty: number, tile: VectorTile) {
    const pieces = piecesOf(tile);
    joinEnds(pieces);
    const n = 2 ** TILE_MAX_ZOOM * TILE_EXTENT;
    const lat = unproject(0, (ty + 0.5), TILE_MAX_ZOOM)[1];
    const unitM = (40_075_017 * Math.cos((lat * Math.PI) / 180)) / n;
    for (const piece of pieces) {
      const speed = (piece.ramp ? Math.min(RAMP_SPEED, SPEED[piece.cls]) : SPEED[piece.cls]) / 3.6;
      const last = piece.points.length - 1;
      let from: number | null = null;
      piece.points.forEach((p, i) => {
        const inner = i > 0 && i < last;
        const atBorder = p[0] === 0 || p[1] === 0 || p[0] === TILE_EXTENT || p[1] === TILE_EXTENT;
        const cut = atBorder && ((i === 0 && !piece.startIsEnd) || (i === last && !piece.endIsEnd));
        const level = piece.level && (inner || cut) ? 1 : 0;
        const key = this.node(tx * TILE_EXTENT + p[0], ty * TILE_EXTENT + p[1], level, atBorder);
        if (from != null && from !== key) {
          const q = piece.points[i - 1];
          const m = Math.hypot(p[0] - q[0], p[1] - q[1]) * unitM;
          const base = { m, s: m / speed, cls: piece.cls, ramp: piece.ramp };
          if (piece.oneway !== -1) this.link(from, { to: key, ...base });
          if (piece.oneway !== 1) this.link(key, { to: from, ...base });
        }
        from = key;
      });
    }
  }

  private link(from: number, edge: RoadEdge) {
    const list = this.out.get(from);
    if (list) list.push(edge);
    else this.out.set(from, [edge]);
    if (!this.out.has(edge.to)) this.out.set(edge.to, []);
  }
}

class Heap {
  private readonly keys: number[] = [];
  private readonly costs: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(key: number, cost: number) {
    let i = this.keys.length;
    this.keys.push(key);
    this.costs.push(cost);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (this.costs[up] <= cost) break;
      this.keys[i] = this.keys[up];
      this.costs[i] = this.costs[up];
      i = up;
    }
    this.keys[i] = key;
    this.costs[i] = cost;
  }
  pop(): number {
    const top = this.keys[0];
    const key = this.keys.pop()!;
    const cost = this.costs.pop()!;
    const n = this.keys.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= n) break;
        if (child + 1 < n && this.costs[child + 1] < this.costs[child]) child++;
        if (this.costs[child] >= cost) break;
        this.keys[i] = this.keys[child];
        this.costs[i] = this.costs[child];
        i = child;
      }
      this.keys[i] = key;
      this.costs[i] = cost;
    }
    return top;
  }
}

const lngLatOf = (key: number): [number, number] => {
  const [x, y] = posOf(key);
  return unproject(x / TILE_EXTENT, y / TILE_EXTENT, TILE_MAX_ZOOM);
};

const headingOf = (from: number, to: number): number => {
  const [ax, ay] = posOf(from);
  const [bx, by] = posOf(to);
  return ((Math.atan2(bx - ax, ay - by) * 180) / Math.PI + 360) % 360;
};

const turnBy = (a: number, b: number) => ((b - a + 540) % 360) - 180;

interface Anchor {
  /** The stretch of road, in its travel direction. */
  from: number;
  to: number;
  edge: RoadEdge;
  /** How far along the stretch the nearest point is, 0 to 1. */
  t: number;
  /** Metres from the asked point to the road. */
  offM: number;
  heading: number;
}

/** Points on the roads around, nearest first; each travel direction is its own entry. */
async function anchors(graph: RoadGraph, lng: number, lat: number, maxM: number): Promise<Anchor[]> {
  const [px, py] = project(lng, lat, TILE_MAX_ZOOM);
  const jobs: Array<Promise<boolean>> = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) jobs.push(graph.ensure(Math.floor(px) + dx, Math.floor(py) + dy));
  }
  await Promise.all(jobs);
  const x = px * TILE_EXTENT;
  const y = py * TILE_EXTENT;
  const unitM = (40_075_017 * Math.cos((lat * Math.PI) / 180)) / (2 ** TILE_MAX_ZOOM * TILE_EXTENT);
  const reach = maxM / unitM;
  const found: Anchor[] = [];
  for (const key of graph.nodes) {
    const [ax, ay] = posOf(key);
    for (const edge of graph.edges(key)) {
      const [bx, by] = posOf(edge.to);
      if (Math.min(ax, bx) - reach > x || Math.max(ax, bx) + reach < x) continue;
      if (Math.min(ay, by) - reach > y || Math.max(ay, by) + reach < y) continue;
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const offM = Math.hypot(ax + dx * t - x, ay + dy * t - y) * unitM;
      if (offM > maxM) continue;
      found.push({ from: key, to: edge.to, edge, t, offM, heading: headingOf(key, edge.to) });
    }
  }
  return found.sort((a, b) => a.offM - b.offM);
}

/**
 * Seconds for the way between a point and a road. Roads clearly farther than
 * the nearest cost much more, but stay possible: the nearest one can be a yard
 * or a car park the map does not join to the rest.
 */
function reachS(offM: number, nearestM: number): number {
  const extra = Math.max(0, offM - nearestM - 20);
  return offM / 3 + extra * 1.5;
}

/** Past this many points the search gives up: the road is not on the kept map. */
const MAX_VISITS = 600_000;

export async function searchRoad(
  graph: RoadGraph,
  from: { lng: number; lat: number },
  to: { lng: number; lat: number },
  options: {
    /** Travel direction at the start, and the one to arrive in. */
    heading?: number | null;
    arriveHeading?: number | null;
    pause?: () => Promise<void>;
  } = {}
): Promise<OfflinePath | null> {
  const [starts, ends] = await Promise.all([
    anchors(graph, from.lng, from.lat, 400),
    anchors(graph, to.lng, to.lat, 600),
  ]);
  if (!starts.length || !ends.length) return null;
  // Driving ends part of the way along a stretch, entered at its beginning.
  const goals = new Map<number, { s: number; end: Anchor }>();
  const usable = ends.filter(
    (end) => options.arriveHeading == null || Math.abs(turnBy(options.arriveHeading, end.heading)) <= 60
  );
  for (const end of usable) {
    const s = reachS(end.offM, ends[0].offM) + end.edge.s * end.t;
    if (s < (goals.get(end.from)?.s ?? Infinity)) goals.set(end.from, { s, end });
  }
  if (!goals.size) return null;
  const cos = Math.cos((to.lat * Math.PI) / 180);
  const unitM = (40_075_017 * cos) / (2 ** TILE_MAX_ZOOM * TILE_EXTENT);
  const [gx, gy] = project(to.lng, to.lat, TILE_MAX_ZOOM).map((v) => v * TILE_EXTENT);
  // Slightly under the straight-line time, so a better road is never missed.
  const left = (key: number) => {
    const [x, y] = posOf(key);
    return Math.max(0, (Math.hypot(x - gx, y - gy) * unitM * 0.97 - 700) / (TOP_SPEED / 3.6));
  };

  const cost = new Map<number, number>();
  const prev = new Map<number, { from: number; edge: RoadEdge }>();
  const begun = new Map<number, Anchor>();
  const done = new Set<number>();
  const heap = new Heap();
  // Both on one stretch, in its direction: no crossing in between.
  let direct: { start: Anchor; end: Anchor; total: number } | null = null;
  for (const start of starts) {
    let s = reachS(start.offM, starts[0].offM);
    if (options.heading != null && Math.abs(turnBy(options.heading, start.heading)) > 100) s += BACKWARDS_S;
    for (const end of usable) {
      if (end.from !== start.from || end.to !== start.to || end.t <= start.t) continue;
      const total = s + (end.t - start.t) * start.edge.s + reachS(end.offM, ends[0].offM);
      if (!direct || total < direct.total) direct = { start, end, total };
    }
    s += start.edge.s * (1 - start.t);
    if (s >= (cost.get(start.to) ?? Infinity)) continue;
    cost.set(start.to, s);
    begun.set(start.to, start);
    heap.push(start.to, s + left(start.to));
  }
  let best: { key: number; total: number } | null = null;
  let visits = 0;
  while (heap.size) {
    const key = heap.pop();
    if (done.has(key)) continue;
    done.add(key);
    const here = cost.get(key)!;
    if (best && here + left(key) >= best.total) break;
    const goal = goals.get(key);
    if (goal && (!best || here + goal.s < best.total)) best = { key, total: here + goal.s };
    if (++visits > MAX_VISITS) return null;
    if (options.pause && visits % 20_000 === 0) await options.pause();
    const [x, y] = posOf(key);
    const tx = Math.floor(x / TILE_EXTENT);
    const ty = Math.floor(y / TILE_EXTENT);
    await graphReady(graph, x, y, tx, ty);
    const cameBy = prev.get(key);
    const heading = cameBy ? headingOf(cameBy.from, key) : (begun.get(key)?.heading ?? null);
    const edges = graph.edges(key);
    for (const edge of edges) {
      if (done.has(edge.to) || cameBy?.from === edge.to) continue;
      let s = edge.s;
      if (heading != null && edges.length > 2) {
        const turn = Math.abs(turnBy(heading, headingOf(key, edge.to)));
        if (turn > 150) s += 40;
        else if (turn > 35) s += TURN_S;
      }
      const next = here + s;
      if (next >= (cost.get(edge.to) ?? Infinity)) continue;
      cost.set(edge.to, next);
      prev.set(edge.to, { from: key, edge });
      heap.push(edge.to, next + left(edge.to));
    }
  }
  const pointOn = (anchor: Anchor): [number, number] => {
    const [ax, ay] = posOf(anchor.from);
    const [bx, by] = posOf(anchor.to);
    return unproject(
      (ax + (bx - ax) * anchor.t) / TILE_EXTENT,
      (ay + (by - ay) * anchor.t) / TILE_EXTENT,
      TILE_MAX_ZOOM
    );
  };
  const part = (edge: RoadEdge, share: number): RoadEdge => ({ ...edge, m: edge.m * share, s: edge.s * share });
  if (direct && (!best || direct.total <= best.total)) {
    const edge = part(direct.start.edge, direct.end.t - direct.start.t);
    return {
      coords: [pointOn(direct.start), pointOn(direct.end)],
      edges: [edge],
      branches: [1, 0],
      distance_m: edge.m,
      duration_s: edge.s,
    };
  }
  if (!best) return null;

  const keys: number[] = [best.key];
  const edges: RoadEdge[] = [];
  for (let step = prev.get(best.key); step; step = prev.get(step.from)) {
    keys.push(step.from);
    edges.push(step.edge);
  }
  keys.reverse();
  edges.reverse();
  const start = begun.get(keys[0]);
  const end = goals.get(best.key)!.end;
  if (!start) return null;
  const branches = keys.map((key, i) => {
    const next = new Set(graph.edges(key).map((edge) => edge.to));
    next.delete(i > 0 ? keys[i - 1] : start.from);
    return next.size;
  });
  const whole = [part(start.edge, 1 - start.t), ...edges, part(end.edge, end.t)];
  const coords = [pointOn(start), ...keys.map(lngLatOf), pointOn(end)];
  const count = [1, ...branches, 0];
  // A start or an end right on a crossing leaves a stretch of no length.
  if (whole.length > 1 && whole[0].m < 1) {
    whole.shift();
    coords.shift();
    count.shift();
  }
  if (whole.length > 1 && whole.at(-1)!.m < 1) {
    whole.pop();
    coords.pop();
    count.pop();
  }
  return {
    coords,
    edges: whole,
    branches: count,
    distance_m: whole.reduce((sum, edge) => sum + edge.m, 0),
    duration_s: whole.reduce((sum, edge) => sum + edge.s, 0),
  };
}

/** Border points belong to two (or four) tiles: all of them must be read. */
const READY = new WeakMap<RoadGraph, Set<string>>();
async function graphReady(graph: RoadGraph, x: number, y: number, tx: number, ty: number) {
  let ready = READY.get(graph);
  if (!ready) READY.set(graph, (ready = new Set()));
  const px = x - tx * TILE_EXTENT;
  const py = y - ty * TILE_EXTENT;
  const xs = px <= 2 ? [tx, tx - 1] : px >= TILE_EXTENT - 2 ? [tx, tx + 1] : [tx];
  const ys = py <= 2 ? [ty, ty - 1] : py >= TILE_EXTENT - 2 ? [ty, ty + 1] : [ty];
  for (const ax of xs) {
    for (const ay of ys) {
      const id = `${ax}/${ay}`;
      if (ready.has(id)) continue;
      await graph.ensure(ax, ay);
      ready.add(id);
    }
  }
}
