"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import type { Map } from "maplibre-gl";
import type { TripPlannerResult } from "@/lib/planner/types";
import { FOLLOW_EVENT_DATA, isFollowEvent } from "@/lib/map/follow-events";
import { isMapReady } from "@/lib/map/is-map-ready";
import { useMapStore } from "@/lib/stores/map.store";
import { useSettingsStore } from "@/lib/stores/settings.store";
import {
  chosenTripView,
  samePose,
  stepPose,
  wantedPose,
  type CameraPose,
  type TripView,
} from "@/lib/trip/camera";
import { indexAtKm, locateOnTrack, routeTrack } from "@/lib/trip/route-track";
import { SmoothMotion } from "@/lib/trip/smooth-motion";

/** The camera moves at most this often (ms); the marker moves every frame. */
const CAMERA_STEP_MS = 33;
/** Following starts at least this close in, so the road can be read. */
const FOLLOW_MIN_ZOOM = 13;
/** The whole-route view is framed again this often as the trip goes on. */
const OVERVIEW_EVERY_MS = 15_000;

/**
 * The app's logo as the driver's marker: the dark disc, the blue ring and the
 * light-blue arrow, turned with the travel direction. A white rim and a
 * shadow keep it visible on dark and light maps.
 */
function markerElement(): HTMLDivElement {
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  root.style.width = "44px";
  root.style.height = "44px";
  root.style.pointerEvents = "none";
  root.style.filter = "drop-shadow(0 2px 4px rgba(0,0,0,0.35))";
  // Same geometry as public/icons/icon-512x512.png, scaled from 512 to 44.
  root.innerHTML =
    '<svg width="44" height="44" viewBox="0 0 512 512">' +
    '<circle cx="256" cy="256" r="236" fill="#ffffff"/>' +
    '<circle cx="256" cy="256" r="214" fill="#0b0f14"/>' +
    '<circle cx="256" cy="256" r="166" fill="none" stroke="#1a9fd4" stroke-width="40"/>' +
    '<path d="M256 143 L341 318 L256 273 L171 318 Z" fill="#33ccff"/>' +
    "</svg>";
  return root;
}

/** How far down the free part of the map the driver sits when looking ahead. */
const AHEAD_SHARE = 0.45;

function cameraPadding(view: TripView): maplibregl.PaddingOptions {
  const panel = document.querySelector<HTMLElement>("[data-trip-dashboard]");
  const desktop = window.matchMedia("(min-width: 768px)").matches;
  // The average-speed card stands above the panel while it is shown.
  const top0 = (document.querySelector<HTMLElement>("[data-trip-section]") ?? panel)?.getBoundingClientRect().top;
  const covered = top0 != null ? Math.max(0, window.innerHeight - top0) : 300;
  const bottom = desktop ? 40 : covered + 24;
  // Looking ahead, most of the free map shows the road in front of the car.
  const free = Math.max(0, window.innerHeight - 90 - bottom);
  const top = view === "chase" || view === "heading" ? 90 + free * AHEAD_SHARE : 90;
  return desktop
    ? { top, bottom, left: panel ? panel.getBoundingClientRect().right + 24 : 440, right: 60 }
    : { top, bottom, left: 0, right: 0 };
}

/**
 * The driver's marker in trip mode: it moves every frame along the planned
 * road between GPS fixes (and through short gaps), turns with the direction
 * of travel, and the camera follows it in the chosen view (from behind and
 * tilted, from above in the driving direction, north up, or the whole rest of
 * the route) until the driver moves the map themselves.
 */
export function TripMotionLayer({
  map,
  plan,
}: {
  map: Map | null;
  plan: TripPlannerResult;
}) {
  const motionRef = useRef<SmoothMotion | null>(null);
  const roadRef = useRef<{ coords: Array<[number, number]>; km: number } | null>(null);
  const userLocation = useMapStore((state) => state.userLocation);
  const setTripFollow = useMapStore((state) => state.setTripFollow);

  const coordinates = plan.route.geometry.coordinates as unknown as Array<
    [number, number]
  >;
  const roadKm = plan.route.distance_km;

  // One motion model for the trip; a new road is handed to it, not a new model.
  useEffect(() => {
    const track = coordinates.length >= 2 ? routeTrack(coordinates, roadKm) : null;
    roadRef.current = { coords: coordinates, km: roadKm };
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
    // Turning or tilting by hand is looking around too; camera steps carry no
    // original event.
    const pauseByHand = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) setTripFollow(false);
    };
    map.on("dragstart", pause);
    map.on("rotatestart", pauseByHand);
    map.on("pitchstart", pauseByHand);
    return () => {
      map.off("dragstart", pause);
      map.off("rotatestart", pauseByHand);
      map.off("pitchstart", pauseByHand);
    };
  }, [map, setTripFollow]);

  useEffect(() => {
    if (!map) return;
    const root = markerElement();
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
    let lastStep = 0;
    let shownView: TripView | null = null;
    let overviewAt = 0;
    let overviewRoad: unknown = null;
    // The driver's own zoom (pinch, wheel, buttons) stays until the view changes.
    let ownZoom = false;
    const onZoom = (event: unknown) => {
      if (!isFollowEvent(event)) ownZoom = true;
    };
    map.on("zoomstart", onZoom);
    let padding: maplibregl.PaddingOptions | null = null;
    let paddingAt = 0;
    // Reading the panel's size forces a layout, so it is read twice a second.
    const currentPadding = (now: number, view: TripView) => {
      if (!padding || now - paddingAt > 500) {
        padding = cameraPadding(view);
        paddingAt = now;
      }
      return padding;
    };
    const showOverview = (now: number, at: { lng: number; lat: number }) => {
      const road = roadRef.current;
      const bounds = new maplibregl.LngLatBounds([at.lng, at.lat], [at.lng, at.lat]);
      if (road && road.coords.length >= 2) {
        const track = routeTrack(road.coords, road.km);
        const from = indexAtKm(track, locateOnTrack(track, at).alongKm);
        for (const point of road.coords.slice(from)) bounds.extend(point);
      }
      map.jumpTo({ padding: currentPadding(now, "overview") }, FOLLOW_EVENT_DATA);
      map.fitBounds(
        bounds,
        { padding: 28, bearing: 0, pitch: 0, maxZoom: 15, duration: 700 },
        FOLLOW_EVENT_DATA
      );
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
      // Without a direction (standing still off the road) it keeps the last one.
      if (frame.bearing != null) marker.setRotation(frame.bearing);

      const follow = useMapStore.getState().tripFollow;
      if (!follow) {
        shownView = null;
        return;
      }
      if (now - lastCamera < CAMERA_STEP_MS) return;
      lastCamera = now;
      // A pinch, a wheel or a zoom button is not a drag; follow at the new zoom.
      if (pointers.size > 0 || map.isZooming() || map.isRotating()) return;
      const view = chosenTripView(useSettingsStore.getState().tripView);
      const entering = shownView !== view;
      if (entering) {
        shownView = view;
        ownZoom = false;
        padding = null;
      }
      if (view === "overview") {
        // Framed on entry, for a new road, and now and then as the rest shrinks.
        const newRoad = overviewRoad !== roadRef.current;
        if (entering || newRoad || (!ownZoom && now - overviewAt > OVERVIEW_EVERY_MS)) {
          overviewAt = now;
          overviewRoad = roadRef.current;
          showOverview(now, frame);
          lastCamera = now + 700;
        }
        return;
      }
      const current: CameraPose = {
        bearing: map.getBearing(),
        pitch: map.getPitch(),
        zoom: map.getZoom(),
      };
      const wanted = wantedPose({
        view,
        current,
        travelBearing: frame.bearing,
        speedMps: motion?.speed ?? 0,
        keepZoom: ownZoom,
        minZoom: FOLLOW_MIN_ZOOM,
      });
      const nextPadding = currentPadding(now, view);
      if (entering) {
        map.easeTo(
          { center: [frame.lng, frame.lat], ...wanted, padding: nextPadding, duration: 600 },
          FOLLOW_EVENT_DATA
        );
        lastCamera = now + 600;
        lastStep = now + 600;
        return;
      }
      const pose = stepPose(current, wanted, now - lastStep);
      lastStep = now;
      // Standing still: no camera step, so the map does not redraw for nothing.
      const shown = map.project([frame.lng, frame.lat]);
      const set = map.getPadding();
      const centre = map.project(map.getCenter());
      const samePadding =
        set.top === nextPadding.top &&
        set.bottom === nextPadding.bottom &&
        set.left === nextPadding.left &&
        set.right === nextPadding.right;
      if (
        samePadding &&
        samePose(current, wanted) &&
        Math.hypot(shown.x - centre.x, shown.y - centre.y) < 0.3
      ) {
        return;
      }
      map.jumpTo(
        { center: [frame.lng, frame.lat], ...pose, padding: nextPadding },
        FOLLOW_EVENT_DATA
      );
    };
    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
      container.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      map.off("zoomstart", onZoom);
      marker.remove();
      // The trip is over (or the plan is open): north up and flat again. A map
      // that is being replaced (another style) has nothing to put back.
      if (isMapReady(map)) {
        map.jumpTo({ bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
      }
    };
  }, [map]);

  return null;
}
