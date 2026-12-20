"use client";

import { useEffect } from "react";
import maplibregl, { type Map } from "maplibre-gl";
import { useMapStore } from "@/lib/stores/map.store";
import { FLOW_MAX_ZOOM, FLOW_MIN_ZOOM } from "@/lib/traffic/flow-tiles";
import { isFollowEvent } from "@/lib/map/follow-events";

const SOURCE_ID = "tomtom-flow";
const LAYER_ID = "tomtom-flow-layer";
const PROTOCOL = "pflow";
/** Quiet time after the map stops before waiting tiles are fetched. */
export const FLOW_SETTLE_MS = 250;

/** True when the server has a TomTom tiles key (set at build time; the key itself never reaches the page). */
export function flowAvailable(): boolean {
  return process.env.NEXT_PUBLIC_TRAFFIC_FLOW === "1";
}

/** Tile template for MapLibre; the protocol handler turns it into our own route. */
export function flowTileTemplate(): string {
  return `${PROTOCOL}://{z}/{x}/{y}`;
}

/** Our same-origin route for one tile. */
export function flowRouteUrl(protocolUrl: string): string | null {
  const match = protocolUrl.match(/^pflow:\/\/(\d+)\/(\d+)\/(\d+)$/);
  return match ? `/api/traffic/flow/${match[1]}/${match[2]}/${match[3]}` : null;
}

/**
 * Holds tile requests while the map moves. Tiles that leave the screen before
 * the map settles are aborted by MapLibre and never fetched, so a pan or a
 * zoom across many levels costs only the tiles of where it stops.
 */
export class IdleGate {
  private moving = false;
  private waiters = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private settleMs = FLOW_SETTLE_MS) {}

  start() {
    this.moving = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.moving = false;
      const ready = [...this.waiters];
      this.waiters.clear();
      ready.forEach((resolve) => resolve());
    }, this.settleMs);
  }

  /** Resolves once the map is still; rejects when the tile is no longer wanted. */
  wait(signal: AbortSignal): Promise<void> {
    if (signal.aborted) return Promise.reject(abortError());
    if (!this.moving && !this.timer) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const done = () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      };
      const onAbort = () => {
        this.waiters.delete(done);
        reject(abortError());
      };
      this.waiters.add(done);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }
}

function abortError() {
  return new DOMException("Tile no longer needed", "AbortError");
}

const gate = new IdleGate();
let protocolAdded = false;

function ensureProtocol() {
  if (protocolAdded) return;
  protocolAdded = true;
  maplibregl.addProtocol(PROTOCOL, async (params, abortController) => {
    const url = flowRouteUrl(params.url);
    if (!url) throw new Error("Bad flow tile URL");
    await gate.wait(abortController.signal);
    const response = await fetch(url, { signal: abortController.signal });
    if (!response.ok) throw new Error(`Flow tile ${response.status}`);
    return {
      data: await response.arrayBuffer(),
      cacheControl: response.headers.get("cache-control"),
      expires: response.headers.get("expires"),
    };
  });
}

/** First symbol layer of the style, so road names and labels stay above the colours. */
function firstSymbolLayer(map: Map): string | undefined {
  return map.getStyle().layers?.find((layer) => layer.type === "symbol")?.id;
}

/**
 * Traffic intensity as coloured roads (TomTom raster flow tiles, "relative0":
 * free flow green, slow yellow, heavy red, closed dark). Tiles come from our
 * own route, which shares each one between drivers at the CDN and keeps the
 * TomTom key and the day's call budget on the server.
 */
export function TrafficFlowLayer({ map }: { map: Map | null }) {
  const enabled = useMapStore((s) => s.layers.trafficFlow);

  useEffect(() => {
    if (!map || !enabled || !flowAvailable()) return;
    ensureProtocol();

    // Follow steps while driving are not a pan: tiles keep loading.
    const onStart = (event: unknown) => {
      if (!isFollowEvent(event)) gate.start();
    };
    const onEnd = (event: unknown) => {
      if (!isFollowEvent(event)) gate.stop();
    };
    map.on("movestart", onStart);
    map.on("moveend", onEnd);
    if (map.isMoving()) gate.start();

    const add = () => {
      if (map.getSource(SOURCE_ID)) return;
      map.addSource(SOURCE_ID, {
        type: "raster",
        tiles: [flowTileTemplate()],
        tileSize: 512,
        minzoom: FLOW_MIN_ZOOM,
        maxzoom: FLOW_MAX_ZOOM,
        attribution: "© TomTom",
      });
      map.addLayer(
        {
          id: LAYER_ID,
          type: "raster",
          source: SOURCE_ID,
          minzoom: FLOW_MIN_ZOOM,
          paint: { "raster-opacity": 0.85 },
        },
        firstSymbolLayer(map)
      );
    };

    if (map.isStyleLoaded()) add();
    else map.once("style.load", add);

    return () => {
      map.off("style.load", add);
      map.off("movestart", onStart);
      map.off("moveend", onEnd);
      gate.stop();
      try {
        if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID);
        if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      } catch {
        // The map is already being torn down.
      }
    };
  }, [map, enabled]);

  return null;
}
