import type { LimitRange } from "@/lib/trip/speed-limits";
import type { PlaceRow } from "@/lib/offline/places";
import type { TripPlannerResult } from "@/lib/planner/types";
import type { PlanningVia } from "@/lib/stores/route.store";

/**
 * What an offline package keeps, all of it on the device (IndexedDB): map
 * tiles, the map's style, letters and icons, a list of places, and the plan.
 */

export const OFFLINE_DB = "priberi-offline";

export interface OfflinePack {
  id: string;
  from: string;
  to: string;
  distance_km: number;
  created_at: number;
  state: "partial" | "ready";
  /** Bytes on the device, as stored. */
  bytes: number;
  tiles: string[];
  places: number;
  limits: Record<string, LimitRange[]>;
}

export interface OfflinePlanRecord {
  plan: TripPlannerResult;
  via: PlanningVia[];
}

interface Packed {
  d: ArrayBuffer;
  /** 1 when gzipped. */
  g: 0 | 1;
}

type StoreName = "tiles" | "assets" | "packs" | "plans" | "places";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB, 1);
    request.onupgradeneeded = () => {
      for (const name of ["tiles", "assets", "packs", "plans", "places"] satisfies StoreName[]) {
        request.result.createObjectStore(name);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Another tab deletes or upgrades the database: let go of it.
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      db.onclose = () => {
        opening = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("offline store blocked"));
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function get<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function write(store: StoreName, work: (target: IDBObjectStore) => void): Promise<void> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("offline store full"));
    work(tx.objectStore(store));
  });
}

async function squeeze(data: ArrayBuffer): Promise<Packed> {
  if (typeof CompressionStream === "undefined" || data.byteLength < 200) return { d: data, g: 0 };
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"));
  return { d: await new Response(stream).arrayBuffer(), g: 1 };
}

async function expand(row: Packed): Promise<ArrayBuffer> {
  if (!row.g) return row.d;
  const stream = new Blob([row.d]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** Stores a tile and returns the bytes it takes. */
export async function putTile(key: string, data: ArrayBuffer): Promise<number> {
  const row = await squeeze(data);
  await write("tiles", (store) => store.put(row, key));
  return row.d.byteLength;
}

export async function getTile(key: string): Promise<ArrayBuffer | null> {
  const row = await get<Packed>("tiles", key);
  return row ? expand(row) : null;
}

/** Bytes a stored tile takes, or null when it is not there. */
export async function tileBytes(key: string): Promise<number | null> {
  const row = await get<Packed>("tiles", key);
  return row ? row.d.byteLength : null;
}

export async function putAsset(path: string, data: ArrayBuffer): Promise<number> {
  const row = await squeeze(data);
  await write("assets", (store) => store.put(row, path));
  return row.d.byteLength;
}

export async function getAsset(path: string): Promise<ArrayBuffer | null> {
  const row = await get<Packed>("assets", path);
  return row ? expand(row) : null;
}

export async function listPacks(): Promise<OfflinePack[]> {
  const db = await open();
  const packs = await new Promise<OfflinePack[]>((resolve, reject) => {
    const request = db.transaction("packs").objectStore("packs").getAll();
    request.onsuccess = () => resolve(request.result as OfflinePack[]);
    request.onerror = () => reject(request.error);
  });
  return packs.sort((a, b) => b.created_at - a.created_at);
}

export const putPack = (pack: OfflinePack) => write("packs", (store) => store.put(pack, pack.id));

export const putPlan = (id: string, record: OfflinePlanRecord) =>
  write("plans", (store) => store.put(record, id));
export const getPlan = (id: string) => get<OfflinePlanRecord>("plans", id);

export async function putPlaces(id: string, rows: PlaceRow[]): Promise<number> {
  const bytes = new TextEncoder().encode(JSON.stringify(rows));
  const row = await squeeze(bytes.buffer as ArrayBuffer);
  await write("places", (store) => store.put(row, id));
  return row.d.byteLength;
}

export async function getPlaces(id: string): Promise<PlaceRow[]> {
  const row = await get<Packed>("places", id);
  if (!row) return [];
  return JSON.parse(new TextDecoder().decode(await expand(row))) as PlaceRow[];
}

/** Removes a package, and the tiles no other package needs. */
export async function deletePack(id: string): Promise<void> {
  const packs = await listPacks();
  const gone = packs.find((pack) => pack.id === id);
  const kept = new Set(packs.filter((pack) => pack.id !== id).flatMap((pack) => pack.tiles));
  if (gone) {
    await write("tiles", (store) => {
      for (const key of gone.tiles) if (!kept.has(key)) store.delete(key);
    });
  }
  await write("places", (store) => store.delete(id));
  await write("plans", (store) => store.delete(id));
  await write("packs", (store) => store.delete(id));
}

/** Everything offline goes; for "clear data on this device". */
export async function wipeOffline(): Promise<void> {
  const db = await opening?.catch(() => null);
  db?.close();
  opening = null;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(OFFLINE_DB);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
