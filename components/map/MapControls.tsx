"use client";

import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { catalog } from "@/lib/i18n/locale";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { useSettingsStore } from "@/lib/stores/settings.store";
import type { Map } from "maplibre-gl";
import {
  useGeolocation,
  locateStatusMessageCode,
} from "@/lib/hooks/useGeolocation";
import { CloseIcon, LocateIcon, PlusIcon, MinusIcon } from "@/components/icons/NavIcons";
import { LayerPanel } from "@/components/map/LayerPanel";
import { MapViewButton } from "@/components/map/MapViewButton";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import { useMapStore } from "@/lib/stores/map.store";
import { usePresence } from "@/lib/hooks/usePresence";

/** How long a location problem stays on the map before it hides itself. */
const MESSAGE_MS = 8_000;

export interface MapControlsProps {
  map: Map | null;
  /** The driving view is up: the 3D button changes how the map follows. */
  inTrip?: boolean;
}

function ControlButton({
  onClick,
  label,
  children,
  accent,
  busy,
  expanded,
  className = "",
  "data-tap": dataTap,
}: {
  onClick: () => void;
  label: string;
  children: ReactNode;
  accent?: boolean;
  busy?: boolean;
  expanded?: boolean;
  className?: string;
  "data-tap"?: string;
}) {
  return (
    <button
      type="button"
      data-tap={dataTap}
      onClick={onClick}
      className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-sm transition active:scale-95 ${
        accent
          ? "border-transparent bg-[var(--waze-accent)] text-white"
          : "border-[var(--waze-border)] bg-[var(--waze-surface)] text-[var(--waze-text)]"
      } ${className}`}
      aria-label={label}
      aria-busy={busy || undefined}
      aria-expanded={expanded}
    >
      {children}
    </button>
  );
}

export function MapControls({ map, inTrip = false }: MapControlsProps) {
  const m = useMessages();
  const locale = useLocale();
  const { getCurrentLocation } = useGeolocation();
  const locateStatus = useMapStore((s) => s.locateStatus);
  const layersOpen = useMapStore((s) => s.layersPanelOpen);
  const setLayersPanelOpen = useMapStore((s) => s.setLayersPanelOpen);
  const geoCode = locateStatusMessageCode(locateStatus);
  const message = geoCode ? catalog(locale).location.geo[geoCode] : null;
  // A problem (denied, no GPS, timeout) shows for a while, then gets out of
  // the way; pressing the locate button again shows it again.
  const [attempt, setAttempt] = useState(0);
  const [hiddenKey, setHiddenKey] = useState<string | null>(null);
  const messageKey = geoCode && geoCode !== "locating" ? `${geoCode}:${attempt}` : null;
  const showMessage = Boolean(message) && (geoCode === "locating" || messageKey !== hiddenKey);

  useEffect(() => {
    if (!messageKey) return;
    const timer = window.setTimeout(() => setHiddenKey(messageKey), MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [messageKey]);

  const zoomIn = useCallback(() => {
    if (map) map.zoomIn();
  }, [map]);

  const zoomOut = useCallback(() => {
    if (map) map.zoomOut();
  }, [map]);

  const locate = useCallback(async () => {
    if (!map) return;
    // In trip mode the button brings the camera back to the driver.
    if (useTripSessionStore.getState().active && useMapStore.getState().userLocation) {
      useMapStore.getState().setTripFollow(true);
      return;
    }
    setAttempt((value) => value + 1);
    const position = await getCurrentLocation();
    if (position) {
      map.flyTo({
        center: [position.coords.longitude, position.coords.latitude],
        zoom: 12,
      });
    }
  }, [map, getCurrentLocation]);

  const toggleLayers = useCallback(() => {
    setLayersPanelOpen(!layersOpen);
  }, [layersOpen, setLayersPanelOpen]);

  // On a short phone the trip panel would cover the last buttons; the map zooms
  // by itself there, and two fingers still work.
  const zoomClass = inTrip ? "max-md:[@media(max-height:700px)]:hidden" : "";

  const layersPresence = usePresence(layersOpen, 150);
  const onHome = usePathname() === "/";
  const storedHidden = useSettingsStore((s) => s.mapOverlaysHidden);
  const setHidden = useSettingsStore((s) => s.setMapOverlaysHidden);
  const hidden = onHome && storedHidden;
  const toggleHidden = useCallback(() => {
    if (!storedHidden) setLayersPanelOpen(false);
    setHidden(!storedHidden);
  }, [storedHidden, setHidden, setLayersPanelOpen]);

  return (
    <>
      {layersOpen ? (
        <button
          type="button"
          data-tap="layers-backdrop"
          className="fixed inset-x-0 z-[35] bg-transparent max-md:bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] max-md:top-[calc(5.75rem+env(safe-area-inset-top,0px))] md:hidden"
          aria-label={m.nav.close}
          onClick={() => setLayersPanelOpen(false)}
        />
      ) : null}

      <div
        data-map-controls
        className="absolute z-30 flex flex-col items-end gap-2"
        style={{
          top: "calc(5.25rem + env(safe-area-inset-top, 0px))",
          right: "calc(0.75rem + env(safe-area-inset-right, 0px))",
        }}
      >
        {onHome ? (
          <ControlButton
            onClick={toggleHidden}
            label={hidden ? m.mapControls.showOverlays : m.mapControls.hideOverlays}
            expanded={!hidden}
            data-tap="overlays-toggle"
          >
            {hidden ? <Eye size={20} aria-hidden /> : <EyeOff size={20} aria-hidden />}
          </ControlButton>
        ) : null}
        {hidden ? null : (
          <>
            <ControlButton onClick={zoomIn} label={m.mapControls.zoomIn} className={zoomClass}>
              <PlusIcon size={20} />
            </ControlButton>
            <ControlButton onClick={zoomOut} label={m.mapControls.zoomOut} className={zoomClass}>
              <MinusIcon size={20} />
            </ControlButton>
          </>
        )}
        <ControlButton
          onClick={locate}
          label={m.mapControls.myLocation}
          accent
          busy={locateStatus === "locating"}
        >
          <LocateIcon size={20} />
        </ControlButton>
        {hidden && !inTrip ? null : <MapViewButton map={map} inTrip={inTrip} />}
        {hidden ? null : (
          <ControlButton
            onClick={toggleLayers}
            label={m.mapControls.layers}
            expanded={layersOpen}
            data-tap="layers-toggle"
          >
            <span className="text-sm font-bold" aria-hidden>
              ≡
            </span>
          </ControlButton>
        )}

        {layersPresence.mounted ? (
          <div
            data-tap="layers-panel-desktop"
            data-state={layersPresence.state}
            inert={!layersOpen}
            className="motion-pop relative z-[50] hidden w-[min(18rem,calc(100vw-1.5rem))] [--motion-origin:top_right] md:block"
            style={{
              maxHeight:
                "min(70vh, calc(100dvh - 9rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)))",
            }}
          >
            <LayerPanel />
          </div>
        ) : null}

        <div role="status" aria-live="polite" className="contents">
          {showMessage ? (
            <p className="motion-pop mt-1 flex max-w-[13rem] items-start gap-1 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] py-1 pr-1 pl-2.5 text-xs leading-snug text-[var(--waze-text-secondary)] shadow-sm [--motion-origin:top_right]">
              <span className="py-1.5">{message}</span>
              {messageKey ? (
                <button
                  type="button"
                  onClick={() => setHiddenKey(messageKey)}
                  className="-my-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--waze-text-muted)] hover:text-[var(--waze-text)]"
                  aria-label={m.mapControls.dismiss}
                >
                  <CloseIcon size={14} />
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>

      {layersPresence.mounted ? (
        <div
          data-tap="layers-panel-mobile"
          data-state={layersPresence.state}
          inert={!layersOpen}
          className="motion-pop pointer-events-auto fixed right-3 z-[50] [--motion-origin:top_right] max-md:block md:hidden"
          style={{
            top: "calc(5.75rem + env(safe-area-inset-top, 0px))",
            maxHeight:
              "calc(100dvh - 5.75rem - 4.75rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 0.5rem)",
            width: "min(18rem, calc(100vw - 1.5rem))",
          }}
        >
          <LayerPanel scrollable />
        </div>
      ) : null}
    </>
  );
}