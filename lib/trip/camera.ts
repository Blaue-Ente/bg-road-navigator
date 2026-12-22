/**
 * How the map looks at the driver in trip mode. Pure: `TripMotionLayer` asks
 * for the wanted camera and moves a small step towards it every frame.
 */
export const TRIP_VIEWS = ["chase", "heading", "north", "overview"] as const;
export type TripView = (typeof TRIP_VIEWS)[number];

/**
 * The view until the driver picks one: from behind, or a still map with north
 * up for people who asked their device for less motion.
 */
export function chosenTripView(stored: TripView | null): TripView {
  if (stored) return stored;
  const calm =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return calm ? "north" : "chase";
}

export interface CameraPose {
  bearing: number;
  pitch: number;
  zoom: number;
}

/** Tilt of the view from behind the car. MapLibre's default limit is 60. */
export const CHASE_PITCH = 58;

/** Zoom by speed (m/s): close in town, further out on a motorway. */
const ZOOM_BY_SPEED: ReadonlyArray<readonly [number, number]> = [
  [0, 17],
  [8, 16.7],
  [14, 16],
  [22, 15.2],
  [36, 14.4],
];
/** Seen from straight above, the same road needs a little more room. */
const FLAT_ZOOM_OUT = 0.6;

export function nextTripView(view: TripView): TripView {
  return TRIP_VIEWS[(TRIP_VIEWS.indexOf(view) + 1) % TRIP_VIEWS.length]!;
}

export function zoomForSpeed(speedMps: number): number {
  const speed = Math.max(0, speedMps);
  for (let i = 1; i < ZOOM_BY_SPEED.length; i++) {
    const [fromSpeed, fromZoom] = ZOOM_BY_SPEED[i - 1]!;
    const [toSpeed, toZoom] = ZOOM_BY_SPEED[i]!;
    if (speed <= toSpeed) {
      return fromZoom + ((toZoom - fromZoom) * (speed - fromSpeed)) / (toSpeed - fromSpeed);
    }
  }
  return ZOOM_BY_SPEED.at(-1)![1];
}

/** The smaller angle between two directions, 0 to 180. */
export function angleBetween(a: number, b: number): number {
  return Math.abs(signedTurn(a, b));
}

/** From `a` to `b` the short way round, -180 to 180. */
function signedTurn(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

/**
 * The camera a view wants. Views that turn with the driver keep the last
 * direction while it is unknown (standing still). `keepZoom` is the driver's
 * own zoom, once they have changed it.
 */
export function wantedPose(input: {
  view: Exclude<TripView, "overview">;
  current: CameraPose;
  travelBearing: number | null;
  speedMps: number;
  keepZoom: boolean;
  minZoom: number;
}): CameraPose {
  const { view, current } = input;
  if (view === "north") {
    return { bearing: 0, pitch: 0, zoom: Math.max(current.zoom, input.keepZoom ? 0 : input.minZoom) };
  }
  const auto = zoomForSpeed(input.speedMps) - (view === "heading" ? FLAT_ZOOM_OUT : 0);
  return {
    bearing: input.travelBearing ?? current.bearing,
    pitch: view === "chase" ? CHASE_PITCH : 0,
    zoom: input.keepZoom ? current.zoom : auto,
  };
}

/** Seconds in which about two thirds of the way to the wanted camera is made. */
const TURN_S = 0.6;
const TILT_S = 0.5;
const ZOOM_S = 1.8;

/** One small step from the current camera to the wanted one. */
export function stepPose(current: CameraPose, wanted: CameraPose, dtMs: number): CameraPose {
  const dt = Math.min(0.25, Math.max(0, dtMs / 1000));
  const share = (seconds: number) => 1 - Math.exp(-dt / seconds);
  const turn = signedTurn(current.bearing, wanted.bearing);
  return {
    bearing:
      Math.abs(turn) < 0.05
        ? wanted.bearing
        : (((current.bearing + turn * share(TURN_S)) % 360) + 360) % 360,
    pitch: current.pitch + (wanted.pitch - current.pitch) * share(TILT_S),
    zoom: current.zoom + (wanted.zoom - current.zoom) * share(ZOOM_S),
  };
}

/** The two cameras look the same on the screen. */
export function samePose(a: CameraPose, b: CameraPose): boolean {
  return (
    angleBetween(a.bearing, b.bearing) < 0.1 &&
    Math.abs(a.pitch - b.pitch) < 0.1 &&
    Math.abs(a.zoom - b.zoom) < 0.004
  );
}
