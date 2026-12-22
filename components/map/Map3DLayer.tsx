"use client";

import { useEffect } from "react";
import type { Map } from "maplibre-gl";
import { isMapReady } from "@/lib/map/is-map-ready";
import {
  BUILDINGS_MIN_PITCH,
  BUILDINGS_MIN_ZOOM,
  RELIEF_MAX_ZOOM,
  RELIEF_TILES,
  buildingSource,
  firstLayerOf,
  ownExtrusions,
} from "@/lib/map/three-d";
import { useSettingsStore } from "@/lib/stores/settings.store";
import { useThemeStore } from "@/lib/stores/theme.store";
import { useMapStyleStore } from "@/lib/stores/map-style.store";

const BUILDINGS = "bg-buildings-3d";
const RELIEF = "bg-relief";
const RELIEF_SHADE = "bg-relief-shade";

/** Buildings with their height, and (when switched on) mountains and valleys. */
export function Map3DLayer({ map }: { map: Map | null }) {
  const buildings = useSettingsStore((state) => state.buildings3d);
  const relief = useSettingsStore((state) => state.relief3d);
  const scheme = useThemeStore((state) => state.scheme);
  const choice = useMapStyleStore((state) => state.choice);
  const dark = choice === "dark" || (choice === "auto" && scheme === "dark");

  useEffect(() => {
    if (!map || !isMapReady(map)) return;
    const style = map.getStyle();
    for (const id of ownExtrusions(style, BUILDINGS)) {
      map.setLayoutProperty(id, "visibility", "none");
    }
    const from = buildingSource(style);
    if (!buildings || !from) return;
    let shown = map.getPitch() >= BUILDINGS_MIN_PITCH;
    map.addLayer(
      {
        id: BUILDINGS,
        type: "fill-extrusion",
        source: from.source,
        "source-layer": from.sourceLayer,
        minzoom: BUILDINGS_MIN_ZOOM,
        filter: ["!=", ["get", "hide_3d"], true],
        layout: { visibility: shown ? "visible" : "none" },
        paint: {
          "fill-extrusion-color": dark ? "#33414f" : "#d8d3ca",
          "fill-extrusion-opacity": 0.8,
          "fill-extrusion-height": [
            "interpolate",
            ["linear"],
            ["zoom"],
            BUILDINGS_MIN_ZOOM,
            0,
            BUILDINGS_MIN_ZOOM + 1,
            ["coalesce", ["get", "render_height"], ["get", "height"], 6],
          ],
          "fill-extrusion-base": [
            "interpolate",
            ["linear"],
            ["zoom"],
            BUILDINGS_MIN_ZOOM,
            0,
            BUILDINGS_MIN_ZOOM + 1,
            ["coalesce", ["get", "render_min_height"], ["get", "min_height"], 0],
          ],
        },
      },
      firstLayerOf(style, "symbol")
    );
    // Drawn only on a tilted map: from above they would just cost battery.
    const onPitch = () => {
      const next = map.getPitch() >= BUILDINGS_MIN_PITCH;
      if (next === shown) return;
      shown = next;
      map.setLayoutProperty(BUILDINGS, "visibility", next ? "visible" : "none");
    };
    map.on("pitch", onPitch);
    return () => {
      map.off("pitch", onPitch);
      if (isMapReady(map) && map.getLayer(BUILDINGS)) map.removeLayer(BUILDINGS);
    };
  }, [map, buildings, dark]);

  useEffect(() => {
    if (!map || !relief || !isMapReady(map)) return;
    const source = {
      type: "raster-dem" as const,
      tiles: [RELIEF_TILES],
      tileSize: 256,
      maxzoom: RELIEF_MAX_ZOOM,
      encoding: "terrarium" as const,
    };
    // MapLibre wants the terrain and its shading on two sources of the same tiles.
    map.addSource(RELIEF, source);
    map.addSource(RELIEF_SHADE, source);
    map.addLayer(
      {
        id: RELIEF_SHADE,
        type: "hillshade",
        source: RELIEF_SHADE,
        paint: {
          "hillshade-exaggeration": 0.45,
          "hillshade-shadow-color": dark ? "#000000" : "#5b5348",
          "hillshade-highlight-color": dark ? "#4a5a6b" : "#ffffff",
        },
      },
      firstLayerOf(map.getStyle(), "line")
    );
    map.setTerrain({ source: RELIEF, exaggeration: 1.2 });
    return () => {
      if (!isMapReady(map)) return;
      map.setTerrain(null);
      if (map.getLayer(RELIEF_SHADE)) map.removeLayer(RELIEF_SHADE);
      if (map.getSource(RELIEF_SHADE)) map.removeSource(RELIEF_SHADE);
      if (map.getSource(RELIEF)) map.removeSource(RELIEF);
    };
  }, [map, relief, dark]);

  return null;
}
