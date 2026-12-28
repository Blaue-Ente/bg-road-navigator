import { VectorTile } from "@mapbox/vector-tile";
import PbfReader from "pbf";
import { getMapStyleUrl } from "@/lib/constants/map-style";
import type { MapStyleChoice } from "@/lib/constants/map-style";
import type { Locale } from "@/lib/i18n/locale";
import { checklistPlanKey } from "@/lib/pdf/plan-pdf";
import type { TripPlannerResult } from "@/lib/planner/types";
import type { PlanningVia } from "@/lib/stores/route.store";
import {
  getAsset,
  getPlan,
  getTile,
  listPacks,
  putAsset,
  putPack,
  putPlaces,
  putPlan,
  putTile,
  tileBytes,
  type OfflinePack,
} from "@/lib/offline/db";
import { setHasOfflineMap } from "@/lib/offline/flag";
import { planForOffline } from "@/lib/offline/pack-plan";
import { placesOfTile, type PlaceRow } from "@/lib/offline/places";
import { fetchWayBack } from "@/lib/offline/way-back";
import { keepAppOffline } from "@/lib/offline/shell";
import { packTiles, type LngLat, type PackArea } from "@/lib/offline/tiles";
import { chunkLine, LIMIT_CHUNK_KM, type LimitRange } from "@/lib/trip/speed-limits";
import { routeTrack } from "@/lib/trip/route-track";

const TILES = "https://tiles.openfreemap.org";
/** Few at a time: the map server is a free public one. */
const PARALLEL = 6;
/** The server answers 30 questions about speed limits a minute. */
const LIMITS_PAUSE_MS = 2_100;

const RENEW_AFTER_MS = 7 * 86_400_000;

/** Everything in this circle is kept in full detail, with streets and all places. */
const END_KM = 12;
const START_KM = 4;
const NIGHT_KM = 5;
const STOP_KM = 3;

export function packAreaOf(plan: TripPlannerResult): PackArea {
  const { origin, destination, geometry } = plan.route;
  return {
    line: geometry.coordinates as unknown as LngLat[],
    around: [
      { lng: destination.lng, lat: destination.lat, km: END_KM },
      { lng: origin.lng, lat: origin.lat, km: START_KM },
      ...plan.stops.map((stop) => ({
        ...stop.coords,
        km: stop.kinds.includes("overnight") ? NIGHT_KM : STOP_KM,
      })),
    ],
  };
}

/** Bytes a tile takes on average once stored, measured on real packages. */
const ROAD_TILE = 17_000;
const TOWN_TILE = 45_000;

const detailed = (key: string) => key.startsWith("14/");

/** The size to expect, in MB, before anything is downloaded. */
export const estimateMb = (plan: TripPlannerResult) => estimateAreaMb(packAreaOf(plan));

export function estimateAreaMb(area: PackArea): number {
  const town = packTiles({ line: [], around: area.around }).length;
  const all = packTiles(area).length;
  return Math.max(1, Math.round((town * TOWN_TILE + (all - town) * ROAD_TILE) / 1e6));
}

export const packIdOf = (plan: TripPlannerResult) => checklistPlanKey(plan);

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    }, { once: true });
  });

async function fetchBytes(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error(`${response.status}`);
      return await response.arrayBuffer();
    } catch (error) {
      if (signal.aborted || attempt >= 3 || !navigator.onLine) throw error;
      await pause(800 * 2 ** attempt, signal);
    }
  }
}

/** Latin with Turkish and Romanian, Greek, Cyrillic and the usual signs. */
const LETTER_RANGES = ["0-255", "256-511", "512-767", "768-1023", "1024-1279", "7680-7935", "8192-8447"];

interface StyleFile {
  glyphs?: string;
  sprite?: string;
  layers: Array<{ layout?: { "text-font"?: unknown } }>;
}

async function saveMapParts(choice: MapStyleChoice, signal: AbortSignal): Promise<number> {
  let bytes = 0;
  const keep = async (url: string, fresh = false) => {
    if (!url.startsWith(TILES)) return null;
    const path = decodeURIComponent(url.slice(TILES.length + 1));
    const known = fresh ? null : await getAsset(path);
    if (known) {
      bytes += known.byteLength;
      return known;
    }
    const data = await fetchBytes(url, signal);
    const kept = await putAsset(path, data);
    bytes += kept;
    return data;
  };
  await keep(`${TILES}/planet`, true);
  const files = new Set<string>();
  // The chosen look, and both themes in case the driver changes it on the road.
  const styles = new Set([
    getMapStyleUrl("light", choice),
    getMapStyleUrl("light", "auto"),
    getMapStyleUrl("dark", "auto"),
  ]);
  for (const url of styles) {
    const data = await keep(url, true);
    if (!data) continue;
    const style = JSON.parse(new TextDecoder().decode(data)) as StyleFile;
    if (style.sprite) {
      for (const end of [".json", ".png", "@2x.json", "@2x.png"]) files.add(style.sprite + end);
    }
    const stacks = new Set(["Noto Sans Regular"]);
    for (const layer of style.layers) {
      const font = layer.layout?.["text-font"];
      if (Array.isArray(font) && font.every((name) => typeof name === "string")) stacks.add(font.join(","));
    }
    for (const stack of stacks) {
      for (const range of LETTER_RANGES) {
        const url = style.glyphs?.replace("{fontstack}", stack).replace("{range}", range);
        if (url) files.add(url);
      }
    }
  }
  for (const url of files) await keep(url);
  return bytes;
}

async function saveLimits(plan: TripPlannerResult, signal: AbortSignal) {
  const limits: Record<string, LimitRange[]> = {};
  const km = Math.max(1, plan.route.distance_km);
  const track = routeTrack(plan.route.geometry.coordinates as unknown as Array<[number, number]>, km);
  for (let chunk = 0; chunk < Math.ceil(km / LIMIT_CHUNK_KM); chunk++) {
    const part = chunkLine(track, chunk);
    if (!part) continue;
    try {
      const response = await fetch(`/api/speed-limits?line=${encodeURIComponent(part.line)}`, { signal });
      if (response.ok) {
        const body = (await response.json()) as { available: boolean; ranges: LimitRange[] };
        if (!body.available) break;
        limits[part.line] = body.ranges;
      }
    } catch (error) {
      if (signal.aborted) throw error;
      // Limits are an extra: without them there is simply no sign.
    }
    await pause(LIMITS_PAUSE_MS, signal);
  }
  return limits;
}

export class NoRoomError extends Error {}

/** Everything a trip needs without a connection. */
export async function downloadPack(input: {
  plan: TripPlannerResult;
  via: PlanningVia[];
  styleChoice: MapStyleChoice;
  locale: Locale;
  signal: AbortSignal;
  onProgress: (share: number) => void;
}): Promise<OfflinePack> {
  const { plan, signal } = input;
  const id = packIdOf(plan);
  // Without an answer the road back is looked for on the kept map when needed.
  const back =
    (await fetchWayBack(plan, input.locale)) ?? (await getPlan(id).catch(() => undefined))?.back ?? null;
  signal.throwIfAborted();
  const area = packAreaOf(plan);
  return fetchPack({
    ...input,
    area: back ? { ...area, roads: [back.geometry.coordinates as unknown as Array<[number, number]>] } : area,
    head: {
      id,
      from: plan.route.origin.label,
      to: plan.route.destination.label,
      distance_km: plan.route.distance_km,
    },
    before: () => putPlan(id, { plan: planForOffline(plan), via: input.via, back }),
    limits: () => saveLimits(plan, signal),
  });
}

/**
 * Fetches a package. Started again after a break it goes on where it stopped:
 * tiles already on the device are kept.
 */
export async function fetchPack(input: {
  area: PackArea;
  head: Pick<OfflinePack, "id" | "from" | "to" | "distance_km" | "kind" | "center">;
  before?: () => Promise<void>;
  limits?: () => Promise<Record<string, LimitRange[]>>;
  styleChoice: MapStyleChoice;
  locale: Locale;
  signal: AbortSignal;
  onProgress: (share: number) => void;
}): Promise<OfflinePack> {
  const { area, signal, onProgress } = input;
  const tiles = packTiles(area);
  const full = new Set(packTiles({ line: [], around: area.around }).filter(detailed));
  // Without this a phone may clear the package when it runs short of room.
  await navigator.storage?.persist?.().catch(() => false);
  const room = await navigator.storage?.estimate?.().catch(() => null);
  if (room?.quota && room.quota - (room.usage ?? 0) < estimateAreaMb(area) * 1.2e6) throw new NoRoomError();

  const id = input.head.id;
  const earlier = (await listPacks()).find((pack) => pack.id === id);
  // Updating an old package takes the map anew; otherwise only what is missing.
  const renew = earlier?.state === "ready" && Date.now() - earlier.created_at > RENEW_AFTER_MS;
  const pack: OfflinePack = {
    ...input.head,
    created_at: Date.now(),
    // An update that breaks off must not take the trip that was saved before.
    state: earlier?.state ?? "partial",
    bytes: 0,
    // A changed road leaves tiles behind; they stay listed, so deleting finds them.
    tiles: [...new Set([...tiles, ...(earlier?.tiles ?? [])])],
    places: earlier?.places ?? 0,
    limits: earlier?.limits ?? {},
  };
  await input.before?.();
  await putPack(pack);

  const listing = await fetchBytes(`${TILES}/planet`, signal);
  const source = (JSON.parse(new TextDecoder().decode(listing)) as { tiles: string[] }).tiles[0];
  const places: PlaceRow[] = [];
  let next = 0;
  let done = 0;
  // Not `bytes += await …`: with several at once that loses the others' sums.
  const add = (bytes: number) => {
    pack.bytes += bytes;
  };
  const limits = input.limits?.() ?? Promise.resolve({});
  // Its failure is looked at below, after the map.
  limits.catch(() => undefined);
  const work = async () => {
    while (next < tiles.length) {
      const key = tiles[next++];
      signal.throwIfAborted();
      const [z, x, y] = key.split("/");
      let data: ArrayBuffer | null = null;
      const known = renew ? null : await tileBytes(key);
      if (known == null) {
        data = await fetchBytes(source.replace("{z}", z).replace("{x}", x).replace("{y}", y), signal);
        add(await putTile(key, data));
      } else {
        add(known);
        if (detailed(key)) data = await getTile(key);
      }
      if (data?.byteLength && detailed(key)) {
        const tile = new VectorTile(new PbfReader(new Uint8Array(data)));
        for (const row of placesOfTile(tile, { x: Number(x), y: Number(y) }, full.has(key))) places.push(row);
      }
      done += 1;
      onProgress((done / tiles.length) * 0.94);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, work));
  add(await saveMapParts(input.styleChoice, signal));
  add(await putPlaces(id, places));
  pack.places = places.length;
  onProgress(0.96);
  await keepAppOffline(input.locale);
  onProgress(0.98);
  pack.limits = { ...pack.limits, ...(await limits) };
  pack.state = "ready";
  await putPack(pack);
  setHasOfflineMap(true);
  onProgress(1);
  return pack;
}
