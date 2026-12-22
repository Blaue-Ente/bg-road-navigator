"use client";

import type { Map } from "maplibre-gl";
import { useHotspotCredits } from "@/components/map/useHotspotCredits";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { RELIEF_CREDIT_URL } from "@/lib/map/three-d";
import { useMapStore } from "@/lib/stores/map.store";
import { useSettingsStore } from "@/lib/stores/settings.store";

const ATTRIBUTION_LINKS = [
  { href: "https://openfreemap.org", label: "OpenFreeMap" },
  { href: "https://openmaptiles.org", label: "OpenMapTiles" },
  {
    href: "https://www.openstreetmap.org/copyright",
    label: "OpenStreetMap",
  },
] as const;

/**
 * Every source of what the map shows, behind one small button. The list opens
 * above the row the button sits in (not above the button), so a phone shows it
 * whole.
 */
export function MapAttributionButton({ map }: { map: Map | null }) {
  const m = useMessages();
  const flowOn = useMapStore((s) => s.layers.trafficFlow);
  const incidentsOn = useMapStore((s) => s.layers.traffic);
  const hotspotCredits = useHotspotCredits(map);
  const reliefOn = useSettingsStore((s) => s.relief3d);

  return (
    <details
      data-overlay-slot="map-attribution"
      className="pointer-events-auto group shrink-0"
    >
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-full border border-[var(--waze-border)] bg-[var(--waze-surface)] px-3 text-[11px] font-medium text-[var(--waze-text-secondary)] shadow marker:content-none [&::-webkit-details-marker]:hidden">
        {m.map.osmAttributionShort}
      </summary>
      <div
        id="map-basemap-attribution"
        className="absolute bottom-full left-0 z-30 mb-2 max-h-[min(14rem,28dvh)] [overflow-wrap:anywhere] overflow-y-auto w-[min(20rem,calc(100vw-6rem))] rounded-lg border border-[var(--waze-border)] bg-[var(--waze-surface)] px-3 py-2 text-[11px] leading-snug text-[var(--waze-text-secondary)] shadow"
      >
        <p className="flex flex-wrap items-center gap-x-1 gap-y-1">
          <a
            href={ATTRIBUTION_LINKS[0].href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--waze-accent-text)] underline"
          >
            {ATTRIBUTION_LINKS[0].label}
          </a>
          <span aria-hidden className="text-[var(--waze-text-muted)]">
            ©
          </span>
          <a
            href={ATTRIBUTION_LINKS[1].href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--waze-accent-text)] underline"
          >
            {ATTRIBUTION_LINKS[1].label}
          </a>
          <span className="text-[var(--waze-text-muted)]">
            {m.map.attributionDataFrom}{" "}
          </span>
          <a
            href={ATTRIBUTION_LINKS[2].href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--waze-accent-text)] underline"
          >
            {ATTRIBUTION_LINKS[2].label}
          </a>
        </p>
        {incidentsOn && <p className="mt-1">{m.map.incidentsCredit}</p>}
        {flowOn && <p className="mt-1">{m.map.flowCredit}</p>}
        {reliefOn && (
          <p className="mt-1">
            {m.threeD.reliefCredit}{" "}
            <a
              href={RELIEF_CREDIT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--waze-accent-text)] underline"
            >
              Mapzen Terrain Tiles
            </a>
          </p>
        )}
        {hotspotCredits.length > 0 && (
          <details id="hotspot-credits">
            <summary className="flex min-h-11 cursor-pointer items-center underline decoration-dotted underline-offset-2">
              {m.map.msg741964e944}
            </summary>
            <ul className="list-disc pl-4">
              {hotspotCredits.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </details>
  );
}