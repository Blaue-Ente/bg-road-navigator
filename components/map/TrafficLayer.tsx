"use client";

import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";

import { useEffect } from "react";
import { keepPopupClear } from "@/lib/map/popup-clear";
import maplibregl from "maplibre-gl";
import type { Map } from "maplibre-gl";
import type { TrafficIncident } from "@/types/traffic.types";
import { escapeHtml } from "@/lib/geo/escape-html";
import { formatTemplate } from "@/lib/i18n/format-template";
import { formatHazardUntil, hazardPopupBody } from "@/lib/hazards/present";
import { roadKmDisplay } from "@/lib/hazards/road-km";
import { useRouteStore } from "@/lib/stores/route.store";
import { useMapStore } from "@/lib/stores/map.store";
import { poiIconSvg } from "@/lib/map/poi-icons";
import { TRAFFIC_KIND_STYLE, trafficPinSize } from "@/lib/map/traffic-kinds";

export interface TrafficLayerProps {
  map: Map | null;
  incidents?: TrafficIncident[];
}

export function TrafficLayer({ map, incidents = [] }: TrafficLayerProps) {
  const m = useMessages();
  const locale = useLocale();
  const planned = useRouteStore((s) => s.tripPlan?.road_hazards);
  const enabled = useMapStore((s) => s.layers.traffic);
  const groups = useMapStore((s) => s.trafficGroups);

  useEffect(() => {
    if (!map || !enabled) return;

    const markers: maplibregl.Marker[] = [];
    // The plan draws its own marker for the notices along its road.
    const inPlan = new Set((planned ?? []).map((hazard) => hazard.id));

    incidents.forEach((incident) => {
      const style = TRAFFIC_KIND_STYLE[incident.type] ?? TRAFFIC_KIND_STYLE.other;
      if (!groups[style.group]) return;
      const official = incident.official;
      if (official && inPlan.has(official.id)) return;

      const size = trafficPinSize(incident.severity);
      const el = document.createElement("div");
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.filter = "drop-shadow(0 1px 2px rgba(0,0,0,.4))";
      el.innerHTML = poiIconSvg(style.icon, style.color, size);

      const label = m.trafficKind[incident.type] ?? m.trafficKind.other;
      const delay =
        incident.delay_min > 0
          ? `<p>${escapeHtml(
              formatTemplate(m.map.trafficDelay, {
                minutes: String(incident.delay_min),
                minUnit: m.units.min,
              })
            )}</p>`
          : "";
      const until = official ? formatHazardUntil(official.valid_until, locale) : null;
      const road = official && roadKmDisplay(official.road_km_bg, official.text_bg, locale);
      const text = official ? hazardPopupBody(official, locale) : "";
      const title = official
        ? `${road ? `<p><b>${escapeHtml(road)}</b></p>` : ""}${
            text !== road ? `<p>${escapeHtml(text)}</p>` : ""
          }${until ? `<p>${escapeHtml(`${m.sheet.hazardsUntil} ${until}`)}</p>` : ""}`
        : incident.title && incident.title !== label
          ? `<p>${escapeHtml(incident.title)}</p>`
          : "";

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([incident.coords.lng, incident.coords.lat])
        .setPopup(
          keepPopupClear(map, new maplibregl.Popup({ offset: size / 2 + 6 })).setHTML(`
          <div class="max-h-60 overflow-y-auto p-2 text-sm">
            <strong style="color:${style.color}">${escapeHtml(label)}</strong>
            ${title}${delay}
          </div>
        `)
        )
        .addTo(map);

      markers.push(marker);
    });

    return () => {
      markers.forEach((marker) => marker.remove());
    };
  }, [map, incidents, enabled, groups, m, locale, planned]);

  return null;
}
