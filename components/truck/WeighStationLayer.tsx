"use client";

import { useEffect, useMemo, useState } from "react";
import { keepPopupClear } from "@/lib/map/popup-clear";
import maplibregl from "maplibre-gl";
import type { Map } from "maplibre-gl";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { escapeHtml } from "@/lib/geo/escape-html";
import { isMapReady } from "@/lib/map/is-map-ready";
import { useMapStore } from "@/lib/stores/map.store";
import { useRouteStore } from "@/lib/stores/route.store";
import { useTruckStore } from "@/lib/stores/truck.store";
import { snapOutward } from "@/lib/traffic/tiles";
import type { WeighStation } from "@/lib/truck/weigh-stations";
import { stationsToShow } from "@/lib/truck/weigh-filter";

const SOURCE = "weigh-stations";
const LAYER = "weigh-stations-points";
const MIN_ZOOM = 7;

/**
 * Lorry weigh stations (OpenStreetMap) in truck mode: shown while a
 * truck is chosen, or while the shown plan is a truck plan.
 */
export function WeighStationLayer({ map }: { map: Map | null }) {
  const m = useMessages();
  const chosen = useTruckStore((state) => state.enabled);
  const truckPlan = useRouteStore((state) => Boolean(state.tripPlan?.truck));
  const routeLine = useRouteStore((state) =>
    state.tripPlan?.truck
      ? (state.tripPlan.route.geometry.coordinates as unknown as Array<[number, number]>)
      : null
  );
  const bounds = useMapStore((state) => state.view.bounds);
  const zoom = useMapStore((state) => state.view.zoom);
  const on = chosen || truckPlan;
  const [stations, setStations] = useState<WeighStation[]>([]);

  const box = useMemo(
    () => (on && bounds && zoom >= MIN_ZOOM ? snapOutward(bounds) : null),
    [on, bounds, zoom]
  );
  const key = box ? `${box.w},${box.s},${box.e},${box.n}` : null;

  useEffect(() => {
    if (!key) return;
    const [w, s, e, n] = key.split(",");
    const controller = new AbortController();
    void fetch(`/api/weigh-stations?w=${w}&s=${s}&e=${e}&n=${n}`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { stations?: WeighStation[] } | null) => {
        if (body?.stations) setStations(body.stations);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [key]);

  // Road-control stations always; any other weighbridge only on the planned road.
  const shown = useMemo(() => stationsToShow(stations, routeLine), [stations, routeLine]);

  useEffect(() => {
    if (!map) return;
    const visible = Boolean(key);
    const data: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: (visible ? shown : []).map((station) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [station.lng, station.lat] },
        properties: { name: station.name },
      })),
    };
    const apply = () => {
      if (!isMapReady(map)) return;
      const source = map.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined;
      if (source) {
        source.setData(data);
        return;
      }
      map.addSource(SOURCE, { type: "geojson", data });
      map.addLayer({
        id: LAYER,
        type: "circle",
        source: SOURCE,
        paint: {
          "circle-radius": 7,
          "circle-color": "#7c3aed",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });
    };
    if (map.isStyleLoaded()) apply();
    else map.once("load", apply);
  }, [map, shown, key]);

  useEffect(() => {
    if (!map) return;
    const popup = keepPopupClear(
      map,
      new maplibregl.Popup({ closeButton: true, maxWidth: "240px" })
    );
    const onClick = (
      event: maplibregl.MapMouseEvent & { features?: maplibregl.GeoJSONFeature[] }
    ) => {
      const name = String(event.features?.[0]?.properties?.name ?? "");
      popup
        .setLngLat(event.lngLat)
        .setHTML(
          `<div class="p-2 text-sm"><strong>${escapeHtml(m.truck.weighStations)}</strong>${
            name ? `<p>${escapeHtml(name)}</p>` : ""
          }<p class="text-xs">© OpenStreetMap</p></div>`
        )
        .addTo(map);
    };
    map.on("click", LAYER, onClick);
    return () => {
      map.off("click", LAYER, onClick);
      popup.remove();
    };
  }, [map, m]);

  return null;
}
