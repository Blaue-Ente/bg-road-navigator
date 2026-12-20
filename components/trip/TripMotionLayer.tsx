"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { Map } from "maplibre-gl";
import type { TripPlannerResult } from "@/lib/planner/types";
import { FOLLOW_EVENT_DATA } from "@/lib/map/follow-events";
import { useMapStore } from "@/lib/stores/map.store";
import { routeTrack } from "@/lib/trip/route-track";
import { SmoothMotion } from "@/lib/trip/smooth-motion";

/** The camera moves at most this often (ms); the marker moves every frame. */
const CAMERA_STEP_MS = 33;
/** Following starts at least this close in, so the road can be read. */
const FOLLOW_MIN_ZOOM = 13;

function markerElement(): { root: HTMLDivElement; arrow: HTMLDivElement; dot: HTMLDivElement } {
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  root.style.width = "34px";
  root.style.height = "34px";
  root.style.display = "grid";
  root.style.placeItems = "center";
  root.style.pointerEvents = "none";

  const dot = document.createElement("div");
  dot.className = "h-4 w-4 rounded-full border-2 border-white shadow-md";
  dot.style.background = "#1e40af";
  dot.style.gridArea = "1 / 1";

  const arrow = document.createElement("div");
  arrow.style.gridArea = "1 / 1";
  arrow.style.display = "none";
  arrow.innerHTML =
    '<svg width="34" height="34" viewBox="0 0 34 34"><circle cx="17" cy="17" r="15" fill="#1e40af" stroke="#fff" stroke-width="3"/><path d="M17 7 L24.5 25 L17 21 L9.5 25 Z" fill="#fff"/></svg>';

  root.append(dot, arrow);
  return { root, arrow, dot };
}

function cameraPadding(): maplibregl.PaddingOptions {
  const panel = document.querySelector<HTMLElement>("[data-trip-dashboard]");
  const desktop = window.matchMedia("(min-width: 768px)").matches;
  if (desktop) {
    return {
      top: 90,
      bottom: 40,
      left: panel ? panel.offsetWidth + 36 : 440,
      right: 60,
    };
  }
  const covered = panel
    ? Math.max(0, window.innerHeight - panel.getBoundingClientRect().top)
    : 300;
  return { top: 90, bottom: covered + 24, left: 0, right: 0 };
}

/**
 * The driver's marker in trip mode: it moves every frame along the planned
 * road between GPS fixes (and through short gaps), turns with the direction
 * of travel, and the camera follows it until the driver drags the map.
 */
export function TripMotionLayer({
  map,
  plan,
}: {
  map: Map | null;
  plan: TripPlannerResult;
}) {
  const motionRef = useRef<SmoothMotion | null>(null);
  const userLocation = useMapStore((state) => state.userLocation);
  const setTripFollow = useMapStore((state) => state.setTripFollow);

  const coordinates = plan.route.geometry.coordinates as unknown as Array<
    [number, number]
  >;
  const roadKm = plan.route.distance_km;

  // One motion model for the trip; a new road is handed to it, not a new model.
  useEffect(() => {
    const track = coordinates.length >= 2 ? routeTrack(coordinates, roadKm) : null;
    if (!motionRef.current) motionRef.current = new SmoothMotion(track);
    else motionRef.current.setTrack(track);
  }, [coordinates, roadKm]);

  useEffect(() => {
    if (!userLocation || !motionRef.current) return;
    motionRef.current.push({
      lng: userLocation.lng,
      lat: userLocation.lat,
      atMs: userLocation.at ?? Date.now(),
      accuracyM: userLocation.accuracy ?? null,
      speedMps: userLocation.speed ?? null,
      headingDeg: userLocation.heading ?? null,
    });
  }, [userLocation]);

  // A drag means the driver wants to look around: stop following until asked.
  useEffect(() => {
    if (!map) return;
    setTripFollow(true);
    const pause = () => setTripFollow(false);
    map.on("dragstart", pause);
    return () => {
      map.off("dragstart", pause);
    };
  }, [map, setTripFollow]);

  useEffect(() => {
    if (!map) return;
    const { root, arrow, dot } = markerElement();
    const marker = new maplibregl.Marker({
      element: root,
      rotationAlignment: "map",
      pitchAlignment: "map",
    });
    let added = false;
    let frameId = 0;
    // While a finger or the mouse is on the map, the camera keeps still: every
    // camera step stops MapLibre's gestures, so a pan or pinch could not start.
    const pointers = new Set<number>();
    const container = map.getCanvasContainer();
    const down = (event: PointerEvent) => pointers.add(event.pointerId);
    const up = (event: PointerEvent) => pointers.delete(event.pointerId);
    container.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    let lastCamera = 0;
    let wasFollowing = false;
    let padding: maplibregl.PaddingOptions | null = null;
    let paddingAt = 0;
    // Reading the panel's size forces a layout, so it is read twice a second.
    const currentPadding = (now: number) => {
      if (!padding || now - paddingAt > 500) {
        padding = cameraPadding();
        paddingAt = now;
      }
      return padding;
    };

    const tick = () => {
      frameId = window.requestAnimationFrame(tick);
      const motion = motionRef.current;
      const now = Date.now();
      const frame = motion?.frame(now);
      if (!frame) return;
      marker.setLngLat([frame.lng, frame.lat]);
      if (!added) {
        marker.addTo(map);
        added = true;
      }
      const moving = frame.bearing != null;
      arrow.style.display = moving ? "block" : "none";
      dot.style.display = moving ? "none" : "block";
      if (moving) marker.setRotation(frame.bearing!);

      const follow = useMapStore.getState().tripFollow;
      if (!follow) {
        wasFollowing = false;
        return;
      }
      if (now - lastCamera < CAMERA_STEP_MS) return;
      lastCamera = now;
      // A pinch, a wheel or a zoom button is not a drag; follow at the new zoom.
      if (pointers.size > 0 || map.isZooming() || map.isRotating()) return;
      if (!wasFollowing) {
        wasFollowing = true;
        map.easeTo(
          {
            center: [frame.lng, frame.lat],
            zoom: Math.max(map.getZoom(), FOLLOW_MIN_ZOOM),
            padding: currentPadding(now),
            duration: 600,
          },
          FOLLOW_EVENT_DATA
        );
        lastCamera = now + 600;
        return;
      }
      const nextPadding = currentPadding(now);
      // Standing still: no camera step, so the map does not redraw for nothing.
      const shown = map.project([frame.lng, frame.lat]);
      const current = map.getPadding();
      const centre = map.project(map.getCenter());
      const samePadding =
        current.top === nextPadding.top &&
        current.bottom === nextPadding.bottom &&
        current.left === nextPadding.left &&
        current.right === nextPadding.right;
      if (samePadding && Math.hypot(shown.x - centre.x, shown.y - centre.y) < 0.3) return;
      map.jumpTo({ center: [frame.lng, frame.lat], padding: nextPadding }, FOLLOW_EVENT_DATA);
    };
    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
      container.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      marker.remove();
    };
  }, [map]);

  return null;
}
