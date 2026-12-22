import { useEffect, useState } from "react";
import type { Map } from "maplibre-gl";
import { isMapReady } from "@/lib/map/is-map-ready";
import { useMapStore } from "@/lib/stores/map.store";
import { followThrottled } from "@/lib/map/follow-events";

/** Whose accident places are in view; empty while their layer is off. */
export function useHotspotCredits(map: Map | null): string[] {
  const enabled = useMapStore((state) => state.layers.hotspots);
  const [credits, setCredits] = useState<string[]>([]);

  useEffect(() => {
    if (!enabled || !isMapReady(map)) return;

    let cancelled = false;

    const load = () => {
      if (!isMapReady(map)) return;
      const bounds = map.getBounds();
      const params = new URLSearchParams({
        west: String(bounds.getWest()),
        south: String(bounds.getSouth()),
        east: String(bounds.getEast()),
        north: String(bounds.getNorth()),
      });
      void fetch(`/api/hotspots?${params.toString()}`)
        .then((response) => (response.ok ? response.json() : null))
        .then(
          (payload: { credits?: string[] } | null) => {
            if (!payload || cancelled) return;
            setCredits(payload.credits ?? []);
          }
        )
        .catch(() => undefined);
    };

    if (map.isStyleLoaded()) load();
    else map.once("load", load);
    const onMoveEnd = followThrottled(load, 10_000);
    map.on("moveend", onMoveEnd.handler);

    return () => {
      cancelled = true;
      onMoveEnd.cancel();
      map.off("moveend", onMoveEnd.handler);
    };
  }, [map, enabled]);

  return enabled ? credits : [];
}
