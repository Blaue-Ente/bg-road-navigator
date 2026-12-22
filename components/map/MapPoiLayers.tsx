"use client";

import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { borderDisplayName } from "@/lib/constants/border-crossings";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatTemplate } from "@/lib/i18n/format-template";
import { localeTag } from "@/lib/i18n/locale";
import { loadSections, sectionName } from "@/lib/trip/speed-sections";
import type { Map } from "maplibre-gl";
import { filterChargers, filterStationsByFuel } from "@/lib/fuel/filters";
import { useMapStore } from "@/lib/stores/map.store";
import { useFuelStations } from "@/lib/hooks/useFuelStations";
import { useSpeedCameras } from "@/lib/hooks/useSpeedCameras";
import { useBorderStatus } from "@/lib/hooks/useBorderStatus";
import { ClusteredPoiLayer } from "@/components/map/ClusteredPoiLayer";
import {
  EUROPEAN_REST_AREAS,
  restAreaLocation,
  restAreaName,
} from "@/lib/constants/rest-areas";
import { BORDER_CROSSINGS } from "@/lib/constants/border-crossings";
import { officialCameraLink } from "@/lib/constants/border-official-links";
import { visibleBounds } from "@/lib/map/visible-bounds";
import { followThrottled } from "@/lib/map/follow-events";

const DEFAULT_BBOX = { w: 22.0, s: 41.0, e: 29.0, n: 44.5 };
/** Below this zoom the view is too wide for a useful station search. */
const MIN_STATION_ZOOM = 8;
/** The dataset is local, so even a country-wide view is cheap; points cluster when far out. */
const MIN_CAMERA_ZOOM = 6;

interface MapView {
  bbox: { w: number; s: number; e: number; n: number };
  zoom: number;
}

function readView(map: Map): MapView {
  const bounds = visibleBounds(map);
  // Snapped outward to 0.1 degree, so small pans reuse the cached answer and the
  // box always covers what is on screen (rounding to the nearest turned a
  // zoomed-in view into an empty or misplaced box, and the cameras vanished).
  const down = (value: number) => Math.floor(value * 10) / 10;
  const up = (value: number) => Math.ceil(value * 10) / 10;
  return {
    bbox: {
      w: down(bounds.w),
      s: down(bounds.s),
      e: up(bounds.e),
      n: up(bounds.n),
    },
    zoom: map.getZoom(),
  };
}

/** The visible area, updated when the map stops moving. */
function useMapView(map: Map | null, enabled: boolean): MapView | null {
  const [view, setView] = useState<MapView | null>(null);
  useEffect(() => {
    if (!map || !enabled) return;
    const update = () => setView(readView(map));
    update();
    const onMoveEnd = followThrottled(update, 5_000);
    map.on("moveend", onMoveEnd.handler);
    return () => {
      onMoveEnd.cancel();
      map.off("moveend", onMoveEnd.handler);
    };
  }, [map, enabled]);
  return view;
}

export function MapPoiLayers({ map }: { map: Map | null }) {
  const m = useMessages();
  const locale = useLocale();
  const layers = useMapStore((s) => s.layers);
  const fuelFilter = useMapStore((s) => s.fuelFilter);
  const wantFuel = layers.fuel || layers.ev;
  const view = useMapView(map, wantFuel || layers.speedCameras);
  const zoomedIn = view == null || view.zoom >= MIN_STATION_ZOOM;
  const { data } = useFuelStations(view?.bbox ?? DEFAULT_BBOX, {
    enabled: wantFuel && view != null && zoomedIn,
  });
  const cameraZoomOk = view != null && view.zoom >= MIN_CAMERA_ZOOM;
  const { data: cameraData } = useSpeedCameras(
    view?.bbox ?? null,
    layers.speedCameras && cameraZoomOk
  );
  const { data: borders } = useBorderStatus({
    region: "bulgaria",
    enabled: layers.borders || layers.cameras,
  });

  const fuelPoints = useMemo(
    () =>
      filterStationsByFuel(data?.fuelStations ?? [], fuelFilter.fuels).map((station) => ({
        id: station.id,
        lng: station.coords.lng,
        lat: station.coords.lat,
        title: station.brand || station.name,
        subtitle: station.address,
      })),
    [data?.fuelStations, fuelFilter.fuels]
  );

  const evPoints = useMemo(
    () =>
      filterChargers(data?.evStations ?? [], {
        minKw: fuelFilter.minKw,
        connectors: fuelFilter.connectors,
      }).map((station) => ({
        id: station.id,
        lng: station.coords.lng,
        lat: station.coords.lat,
        title: station.name,
        subtitle: station.operator,
      })),
    [data?.evStations, fuelFilter.minKw, fuelFilter.connectors]
  );

  const borderPoints = useMemo(
    () =>
      (borders ?? []).flatMap((border) =>
        border.coords
          ? [
              {
                id: border.crossing_id,
                lng: border.coords.lng,
                lat: border.coords.lat,
                title: borderDisplayName(locale, {
                  crossing_id: border.crossing_id,
                  name_bg: border.name_bg,
                  name_en: border.name_en,
                  name_i18n: border.name_i18n,
                }),
                subtitle: formatTemplate(m.map.borderWaitCars, {
                  minutes: String(border.wait_time_cars),
                  minUnit: m.units.min,
                  cars: m.map.cars,
                }),
              },
            ]
          : []
      ),
    [borders, locale, m]
  );

  const speedCameraPoints = useMemo(
    () =>
      (cameraData?.cameras ?? []).map((camera) => ({
        id: camera.id,
        lng: camera.lng,
        lat: camera.lat,
        title:
          camera.maxspeed != null
            ? formatTemplate(m.map.speedCameraLimit, {
                limit: String(camera.maxspeed),
              })
            : m.map.speedCamera,
        subtitle: m.map.speedCameraNote,
        glyph: camera.maxspeed != null ? String(camera.maxspeed) : "",
      })),
    [cameraData?.cameras, m]
  );

  const { data: sections } = useQuery({
    queryKey: ["speed-sections"],
    enabled: layers.speedCameras && cameraZoomOk,
    staleTime: Infinity,
    queryFn: loadSections,
  });
  const sectionPoints = useMemo(() => {
    const at = new globalThis.Map<string, { lng: number; lat: number; lines: string[] }>();
    for (const section of sections ?? []) {
      const [lng, lat] = section.from;
      const parts = [
        ...(section.name ? [sectionName(section.name, locale)] : []),
        ...(section.km ? [`${section.km.toLocaleString(localeTag(locale), { maximumFractionDigits: 1 })} ${m.units.km}`] : []),
        ...(section.limit ? [`${section.limit} ${m.units.kmSlashH}`] : []),
      ];
      const key = `${lng},${lat}`;
      const known = at.get(key) ?? { lng, lat, lines: [] };
      known.lines.push(parts.join(" · "));
      at.set(key, known);
    }
    return [...at].map(([key, { lng, lat, lines }]) => ({
      id: `section-${key}`,
      lng,
      lat,
      title: m.trip.sectionAhead,
      subtitle: [...lines.filter(Boolean), m.map.sectionNote].join(". "),
    }));
  }, [sections, locale, m]);

  const restPoints = useMemo(
    () =>
      EUROPEAN_REST_AREAS.map((area) => ({
        id: area.id,
        lng: area.coords.lng,
        lat: area.coords.lat,
        title: restAreaName(locale, area),
        subtitle: restAreaLocation(locale, area),
      })),
    [locale]
  );

  const cameraPoints = useMemo(
    () =>
      BORDER_CROSSINGS.filter(
        (c) => c.webcam_urls?.length || officialCameraLink(c)
      ).map((crossing) => ({
        id: `cam-${crossing.id}`,
        lng: crossing.coords.lng,
        lat: crossing.coords.lat,
        title: formatTemplate(m.map.cameraMarker, {
          name: borderDisplayName(locale, crossing),
        }),
        subtitle: crossing.country_pair,
      })),
    [locale, m]
  );

  return (
    <>
      {layers.speedCameras && view != null && !cameraZoomOk && (
        <p
          role="status"
          className="waze-panel pointer-events-none absolute left-1/2 top-28 z-20 max-w-[min(20rem,calc(100vw-2rem))] -translate-x-1/2 px-3 py-2 text-center text-xs text-[var(--waze-text-secondary)]"
        >
          {m.map.zoomForCameras}
        </p>
      )}
      {layers.speedCameras && cameraZoomOk && cameraData?.ok === false && (
        <p
          role="status"
          className="waze-panel pointer-events-none absolute left-1/2 top-28 z-20 max-w-[min(20rem,calc(100vw-2rem))] -translate-x-1/2 px-3 py-2 text-center text-xs text-[var(--waze-text-secondary)]"
        >
          {m.map.camerasUnavailable}
        </p>
      )}
      {wantFuel && !zoomedIn && (
        <p
          role="status"
          className="waze-panel pointer-events-none absolute left-1/2 top-28 z-20 max-w-[min(20rem,calc(100vw-2rem))] -translate-x-1/2 px-3 py-2 text-center text-xs text-[var(--waze-text-secondary)]"
        >
          {m.map.zoomForStations}
        </p>
      )}
      <ClusteredPoiLayer
        map={map}
        sourceId="poi-fuel"
        icon="fuel"
        navigateLabel={m.map.navigateTo}
        points={fuelPoints}
        color="#f59e0b"
        enabled={layers.fuel && zoomedIn}
      />
      <ClusteredPoiLayer
        map={map}
        sourceId="poi-ev"
        icon="ev"
        navigateLabel={m.map.navigateTo}
        points={evPoints}
        color="#22c55e"
        enabled={layers.ev && zoomedIn}
      />
      <ClusteredPoiLayer
        map={map}
        sourceId="poi-borders"
        icon="border"
        navigateLabel={m.map.navigateTo}
        points={borderPoints}
        color="#38bdf8"
        enabled={layers.borders}
      />
      <ClusteredPoiLayer
        map={map}
        sourceId="poi-rest"
        icon="rest"
        navigateLabel={m.map.navigateTo}
        points={restPoints}
        color="#a78bfa"
        enabled={layers.rest}
      />
      <ClusteredPoiLayer
        map={map}
        sourceId="poi-speed-cameras"
        icon="speed"
        navigateLabel={m.map.navigateTo}
        points={speedCameraPoints}
        color="#0f766e"
        enabled={layers.speedCameras && cameraZoomOk}
      />
      <ClusteredPoiLayer
        map={map}
        sourceId="poi-speed-sections"
        icon="speed"
        navigateLabel={m.map.navigateTo}
        points={sectionPoints}
        color="#be185d"
        enabled={layers.speedCameras && cameraZoomOk}
      />
      <ClusteredPoiLayer
        map={map}
        sourceId="poi-cameras"
        icon="webcam"
        navigateLabel={m.map.navigateTo}
        points={cameraPoints}
        color="#fb7185"
        enabled={layers.cameras}
      />
    </>
  );
}
