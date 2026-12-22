import { describe, expect, it } from "vitest";
import {
  nextTurn,
  placeManeuvers,
  turnArrow,
} from "@/lib/trip/next-turn";
import { lineLengthKm } from "@/lib/planner/line";
import type { RouteManeuver } from "@/types/route.types";

const line: Array<[number, number]> = Array.from({ length: 11 }, (_, i) => [
  i * 0.1,
  0,
]);

function maneuver(
  type: string,
  lng: number,
  modifier?: string
): RouteManeuver {
  return {
    instruction_bg: type,
    type,
    modifier,
    distance_m: 0,
    duration_s: 0,
    coords: { lng, lat: 0 },
  };
}

describe("placeManeuvers and nextTurn", () => {
  const turns = placeManeuvers(
    [
      maneuver("depart", 0),
      maneuver("continue", 0.2),
      maneuver("turn", 0.5, "right"),
      maneuver("turn", 0.2, "left"),
      maneuver("arrive", 1),
    ],
    line,
    lineLengthKm(line)
  );

  it("drops quiet maneuvers and sorts by position", () => {
    expect(turns.map((turn) => turn.maneuver.type)).toEqual([
      "turn",
      "turn",
      "arrive",
    ]);
    expect(turns[0]?.maneuver.modifier).toBe("left");
  });

  it("finds the next turn and the distance to it", () => {
    const next = nextTurn(turns, 10);
    expect(next?.turn.maneuver.modifier).toBe("left");
    expect(next?.distanceM).toBeGreaterThan(11_000);
    expect(next?.distanceM).toBeLessThan(12_500);
    expect(nextTurn(turns, 30)?.turn.maneuver.modifier).toBe("right");
  });

  it("has no turn after the last one", () => {
    expect(nextTurn(turns, 200)).toBeNull();
  });
});

describe("placeManeuvers on a real road shape", () => {
  it("is right to a few metres on a line with thousands of points", () => {
    const fine: Array<[number, number]> = Array.from({ length: 5001 }, (_, i) => [
      i * 0.0002,
      Math.sin(i / 7) * 0.0002,
    ]);
    const at = fine[3777]!;
    const [turn] = placeManeuvers(
      [{ ...maneuver("turn", at[0], "left"), coords: { lng: at[0], lat: at[1] } }],
      fine,
      lineLengthKm(fine)
    );
    expect(Math.abs(turn!.atKm - lineLengthKm(fine.slice(0, 3778)))).toBeLessThan(0.002);
  });

  it("keeps two passes of the same crossing apart", () => {
    const loop: Array<[number, number]> = [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1], [0, 0], [0, -0.1]];
    const turns = placeManeuvers(
      [
        { ...maneuver("turn", 0.1, "left") },
        { ...maneuver("turn", 0, "left"), coords: { lng: 0, lat: 0.1 } },
        { ...maneuver("continue", 0, "straight") },
        { ...maneuver("turn", 0, "right") },
      ],
      loop,
      lineLengthKm(loop)
    );
    expect(turns).toHaveLength(3);
    expect(turns[2]!.atKm).toBeGreaterThan(40);
  });

  it("keeps a bend the road makes without changing its name", () => {
    const turns = placeManeuvers([maneuver("continue", 0.3, "left"), maneuver("continue", 0.5, "slight left")], line, lineLengthKm(line));
    expect(turns.map((turn) => turn.maneuver.modifier)).toEqual(["left"]);
  });
});

describe("turnArrow", () => {
  it("maps types and modifiers", () => {
    expect(turnArrow(maneuver("turn", 0, "sharp left"))).toBe("left");
    expect(turnArrow(maneuver("turn", 0, "slight right"))).toBe("right");
    expect(turnArrow(maneuver("turn", 0, "uturn"))).toBe("uturn");
    expect(turnArrow(maneuver("roundabout", 0))).toBe("roundabout");
    expect(turnArrow(maneuver("arrive", 0))).toBe("arrive");
    expect(turnArrow(maneuver("fork", 0, "straight"))).toBe("straight");
  });
});
