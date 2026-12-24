"use client";

import { drawPoiIcon, poiIconId } from "@/lib/map/poi-icons";

import { useEffect } from "react";
import maplibregl from "maplibre-gl";
import type { Map } from "maplibre-gl";
import { escapeHtml } from "@/lib/geo/escape-html";
import { attentionTitle, hotspotDetail } from "@/lib/hotspots/present";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type { Hotspot } from "@/lib/hotspots/types";
import { isMapReady } from "@/lib/map/is-map-ready";
import { MAP_LABEL_FONT } from "@/lib/map/label-font";
import { useMapStore } from "@/lib/stores/map.store";
import { visibleBounds } from "@/lib/map/visible-bounds";
import { keepPopupClear } from "@/lib/map/popup-clear";
import { followThrottled } from "@/lib/map/follow-events";

/** Pin colour per rank: high, medium, other. */
const HOTSPOT_COLORS = [
  ["high", "#b91c1c"],
  ["medium", "#d97706"],
  ["low", "#ca8a04"],
] as const;

const SOURCE = "attention-hotspots";
const LAYER = "attention-hotspots";
const CLUSTERS = "attention-hotspots-clusters";
const CLUSTER_COUNT = "attention-hotspots-count";

/** Hundreds of warning signs at country zoom hide the map; below this they join into numbered circles. */
const CLUSTER_MAX_ZOOM = 10;
/** Below this zoom the layer stays hidden: country-wide circles crowded the map (e.g. all of Germany). */
export const HOTSPOT_MIN_ZOOM = 9;

/**
 * A circle's rank from the share of serious places in it. "Any fatal place"
 * made almost every Bulgarian circle red (a third of the places there had a
 * death), so a circle turns red only when at least 40% of it does.
 */
const CLUSTER_SHARE = 0.4;
const CLUSTER_RANK = [
  "case",
  [">=", ["/", ["get", "high"], ["get", "point_count"]], CLUSTER_SHARE],
  "high",
  [
    ">=",
    ["/", ["+", ["get", "high"], ["get", "medium"]], ["get", "point_count"]],
    CLUSTER_SHARE,
  ],
  "medium",
  "low",
] as maplibregl.ExpressionSpecification;

export function HotspotLayer({ map }: { map: Map | null }) {
  const locale = useLocale();
  const enabled = useMapStore((state) => state.layers.hotspots);

  useEffect(() => {
    if (!enabled || !isMapReady(map)) return;

    let cancelled = false;
    const popup = keepPopupClear(
      map,
      new maplibregl.Popup({
        closeButton: true,
        maxWidth: "min(280px, calc(100vw - 5.5rem))",
      })
    );

    const draw = (hotspots: Hotspot[]) => {
      if (!isMapReady(map) || cancelled) return;
      const data: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features: hotspots.map((hotspot) => ({
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [hotspot.lng, hotspot.lat],
          },
          properties: {
            rank:
              hotspot.fatal > 0
                ? "high"
                : hotspot.serious > 0
                  ? "medium"
                  : "low",
            label: hotspotDetail(hotspot, locale),
          },
        })),
      };
      const existing = map.getSource(SOURCE) as
        maplibregl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(data);
        return;
      }
      map.addSource(SOURCE, {
        type: "geojson",
        data,
        cluster: true,
        clusterMaxZoom: CLUSTER_MAX_ZOOM,
        clusterRadius: 44,
        // How many serious places each circle holds, for its colour.
        clusterProperties: {
          high: ["+", ["case", ["==", ["get", "rank"], "high"], 1, 0]],
          medium: ["+", ["case", ["==", ["get", "rank"], "medium"], 1, 0]],
        },
      });
      for (const [, color] of HOTSPOT_COLORS) {
        const id = poiIconId("alert", color);
        if (map.hasImage(id)) continue;
        const image = drawPoiIcon("alert", color);
        if (image) map.addImage(id, image, { pixelRatio: 2 });
      }
      map.addLayer({
        id: CLUSTERS,
        type: "circle",
        source: SOURCE,
        minzoom: HOTSPOT_MIN_ZOOM,
        filter: ["has", "point_count"],
        paint: {
          "circle-color": [
            "match",
            CLUSTER_RANK,
            "high",
            HOTSPOT_COLORS[0][1],
            "medium",
            HOTSPOT_COLORS[1][1],
            HOTSPOT_COLORS[2][1],
          ],
          "circle-radius": ["step", ["get", "point_count"], 12, 10, 15, 50, 19],
          "circle-opacity": 0.88,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
          "circle-stroke-opacity": 0.9,
        },
      });
      map.addLayer({
        id: CLUSTER_COUNT,
        type: "symbol",
        source: SOURCE,
        minzoom: HOTSPOT_MIN_ZOOM,
        filter: ["has", "point_count"],
        layout: {
          "text-field": ["get", "point_count_abbreviated"],
          "text-font": MAP_LABEL_FONT,
          "text-size": 11,
          "text-allow-overlap": true,
          "text-ignore-placement": true,
        },
        paint: {
          // White reads on the dark red; the orange and yellow need dark text.
          "text-color": ["match", CLUSTER_RANK, "high", "#ffffff", "#0b0f14"],
        },
      });
      map.addLayer({
        id: LAYER,
        type: "symbol",
        source: SOURCE,
        minzoom: HOTSPOT_MIN_ZOOM,
        filter: ["!", ["has", "point_count"]],
        layout: {
          "icon-image": [
            "match",
            ["get", "rank"],
            "high",
            poiIconId("alert", HOTSPOT_COLORS[0]![1]),
            "medium",
            poiIconId("alert", HOTSPOT_COLORS[1]![1]),
            poiIconId("alert", HOTSPOT_COLORS[2]![1]),
          ],
          "icon-size": 0.55,
          "icon-allow-overlap": true,
        },
      });
    };

    const load = () => {
      if (!isMapReady(map)) return;
      // Hidden below this zoom, so there is nothing to fetch.
      if (map.getZoom() < HOTSPOT_MIN_ZOOM) return;
      const bounds = visibleBounds(map);
      const params = new URLSearchParams({
        west: String(bounds.w),
        south: String(bounds.s),
        east: String(bounds.e),
        north: String(bounds.n),
      });
      void fetch(`/api/hotspots?${params.toString()}`)
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: { hotspots?: Hotspot[] } | null) => {
          if (!payload || cancelled) return;
          draw(payload.hotspots ?? []);
        })
        .catch(() => undefined);
    };

    const onClick = (
      event: maplibregl.MapMouseEvent & {
        features?: maplibregl.GeoJSONFeature[];
      }
    ) => {
      const label = event.features?.[0]?.properties?.label;
      if (typeof label !== "string") return;
      popup
        .setLngLat(event.lngLat)
        .setHTML(
          `<div class="p-2 text-sm"><strong>${escapeHtml(attentionTitle(locale))}</strong><p>${escapeHtml(label)}</p></div>`
        )
        .addTo(map);
    };

    const onClusterClick = (
      event: maplibregl.MapMouseEvent & {
        features?: maplibregl.GeoJSONFeature[];
      }
    ) => {
      const feature = event.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      const source = map.getSource(SOURCE) as
        maplibregl.GeoJSONSource | undefined;
      if (typeof clusterId !== "number" || !source) return;
      void source
        .getClusterExpansionZoom(clusterId)
        .then((zoom) => {
          if (!isMapReady(map)) return;
          map.easeTo({ center: event.lngLat, zoom });
        })
        .catch(() => undefined);
    };

    const onEnter = () => {
      map.getCanvas().style.cursor = "pointer";
    };
    const onLeave = () => {
      map.getCanvas().style.cursor = "";
    };

    if (map.isStyleLoaded()) load();
    else map.once("load", load);
    // Following the driver moves the map every frame; reload every few seconds.
    const onMoveEnd = followThrottled(load, 5_000);
    map.on("moveend", onMoveEnd.handler);
    map.on("click", LAYER, onClick);
    map.on("click", CLUSTERS, onClusterClick);
    for (const id of [LAYER, CLUSTERS]) {
      map.on("mouseenter", id, onEnter);
      map.on("mouseleave", id, onLeave);
    }

    return () => {
      cancelled = true;
      popup.remove();
      onMoveEnd.cancel();
      map.off("moveend", onMoveEnd.handler);
      map.off("click", LAYER, onClick);
      map.off("click", CLUSTERS, onClusterClick);
      for (const id of [LAYER, CLUSTERS]) {
        map.off("mouseenter", id, onEnter);
        map.off("mouseleave", id, onLeave);
      }
      if (isMapReady(map)) {
        for (const id of [LAYER, CLUSTER_COUNT, CLUSTERS]) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        if (map.getSource(SOURCE)) map.removeSource(SOURCE);
      }
    };
  }, [map, enabled, locale]);

  return null;
}
