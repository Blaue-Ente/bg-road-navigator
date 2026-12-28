import maplibregl from "maplibre-gl";
import { getAsset, getTile } from "@/lib/offline/db";
import { hasOfflineMap } from "@/lib/offline/flag";
import { HOST, offlineKey, PREFIX, PROTOCOL } from "@/lib/offline/keys";

/**
 * Lets the map read what is on the device. With an offline package saved, the
 * map's own addresses are turned into `poff://` ones: tiles and letters come
 * from the package first (no data used, also when roaming), the style from the
 * network first and from the package when that does not answer.
 */

/** Phones often report a connection that carries nothing. */
const STYLE_WAIT_MS = 4_000;

async function fromNetwork(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`map tile source ${response.status}`);
  return response.arrayBuffer();
}

async function load(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const web = HOST + url.slice(PREFIX.length);
  const key = offlineKey(url);
  if (key && "tile" in key) {
    const kept = await getTile(key.tile).catch(() => null);
    return kept ?? fromNetwork(web, signal);
  }
  const path = key?.asset ?? "";
  const letters = path.startsWith("fonts/");
  if (letters || path.startsWith("sprites/")) {
    const kept = await getAsset(path).catch(() => null);
    if (kept) return kept;
    try {
      return await fromNetwork(web, signal);
    } catch (error) {
      // An alphabet that was not kept: those letters stay out, the map does not.
      if (letters && !signal.aborted) return new ArrayBuffer(0);
      throw error;
    }
  }
  const kept = await getAsset(path).catch(() => null);
  if (!kept) return fromNetwork(web, signal);
  if (!navigator.onLine) return kept;
  try {
    return await fromNetwork(web, AbortSignal.any([signal, AbortSignal.timeout(STYLE_WAIT_MS)]));
  } catch (error) {
    if (signal.aborted) throw error;
    return kept;
  }
}

let installed = false;

export function installOfflineProtocol() {
  if (installed) return;
  installed = true;
  maplibregl.addProtocol(PROTOCOL, async (params, abort) => {
    const data = await load(params.url, abort.signal);
    if (params.type === "json") return { data: JSON.parse(new TextDecoder().decode(data)) };
    return { data };
  });
}

/** For the map's `transformRequest`. */
export function offlineRequest(url: string): { url: string } {
  return hasOfflineMap() && url.startsWith(HOST) ? { url: PREFIX + url.slice(HOST.length) } : { url };
}
