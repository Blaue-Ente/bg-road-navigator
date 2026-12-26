import { describe, expect, it } from "vitest";
import { hazardsAlongRoute, hazardsFor } from "@/lib/hazards/along-route";
import { parseRoadStatus } from "@/lib/hazards/road-status";
import type { RoadHazard } from "@/lib/hazards/types";

const NOW = new Date("2026-12-26T12:00:00Z");

interface Notice {
  id: string;
  type?: string;
  cause?: string;
  road?: string;
  from?: string;
  until?: string;
  overT?: number;
  pos?: string;
  text?: string;
}

const record = (notice: Notice) => ({
  sitRoadOrCarriagewayOrLaneManagement: {
    idG: notice.id,
    roadOrCarriagewayOrLaneManagementType: { value: notice.type ?? "laneClosures" },
    ...(notice.cause ? { cause: { causeType: { value: notice.cause } } } : {}),
    validity: {
      validityTimeSpecification: {
        overallStartTime: notice.from ?? "2026-12-20T00:00:00+02:00",
        overallEndTime: notice.until ?? "9999-12-31T00:00:00+02:00",
      },
    },
    ...(notice.overT
      ? {
          forVehiclesWithCharacteristicsOf: [
            { grossWeightCharacteristic: [{ grossVehicleWeight: notice.overT }] },
          ],
        }
      : {}),
    generalPublicComment: [
      {
        comment: { values: [{ lang: "bg", value: notice.text ?? "текст" }] },
        commentType: { value: "description" },
      },
    ],
    locationReference: {
      locSingleRoadLinearLocation: {
        linearWithinLinearElement: [
          {
            linearElement: {
              locLinearElementByLineString: {
                roadName: { values: [{ lang: "bg", value: notice.road ?? "I-1 (E-79)" }] },
                gmlLineString: {
                  locGmlLineString: { posList: notice.pos ?? "42.5 24 42.5 24.05 42.5 24.1" },
                },
              },
            },
            fromPoint: { locDistanceFromLinearElementStart: { distanceAlong: 26695.4 } },
          },
        ],
      },
    },
  },
});

const parse = (...notices: Notice[]) =>
  parseRoadStatus(
    JSON.stringify({
      sitSituationPublication: {
        situation: notices.map((notice) => ({
          situationRecord: [
            record(notice),
            { sitSpeedManagement: { idG: `${notice.id}_speed` } },
          ],
        })),
      },
    }),
    NOW
  )!;

describe("the Road Agency's current feed", () => {
  it("reads road, kilometre, stretch and period, latitude first", () => {
    const [row] = parse({ id: "a", type: "roadClosed", cause: "roadMaintenance" });
    expect(row).toMatchObject({
      id: "a",
      kind: "closed",
      road_km_bg: "път I-1, км 26+695",
      valid_until: null,
      lng: 24.05,
      lat: 42.5,
    });
    // Points on a straight road are thinned out.
    expect(row!.line).toEqual([
      [24, 42.5],
      [24.1, 42.5],
    ]);
  });

  it("takes the kind from the cause unless the road is closed", () => {
    expect(
      parse(
        { id: "a", cause: "roadMaintenance" },
        { id: "b", cause: "nonWeatherRelatedRoadConditions" },
        { id: "c", cause: "obstruction" }
      ).map((row) => row.kind)
    ).toEqual(["roadworks", "conditions", "danger"]);
  });

  it("does not call a road closed for a height limit", () => {
    const text = "Ограничено за МПС с височина над 4,00 м през тунелите.";
    const [row] = parse({
      id: "a",
      type: "roadClosed",
      cause: "nonWeatherRelatedRoadConditions",
      text,
    });
    expect(row!.kind).toBe("conditions");
  });

  it("drops what is over and refuses anything that is not the feed", () => {
    expect(parse({ id: "a", until: "2026-12-26T10:00:00+02:00" })).toEqual([]);
    expect(parseRoadStatus("<html>403</html>", NOW)).toBeNull();
    expect(parseRoadStatus("{}", NOW)).toBeNull();
  });
});

describe("who a notice is for", () => {
  const trip = { from: NOW.getTime(), to: NOW.getTime() + 86_400_000 };
  const ids = (rows: RoadHazard[]) => rows.map((row) => row.id);

  it("shows a lorry-only closure to a heavy lorry, never to a car", () => {
    const rows = parse({ id: "a", type: "roadClosed", overT: 12 });
    expect(ids(hazardsFor(rows, { ...trip, weightT: null }))).toEqual([]);
    expect(ids(hazardsFor(rows, { ...trip, weightT: 12 }))).toEqual([]);
    expect(ids(hazardsFor(rows, { ...trip, weightT: 40 }))).toEqual(["a"]);
  });

  it("leaves out works that start after the trip", () => {
    const rows = parse({ id: "a", from: "2027-01-04T00:00:00+02:00" });
    expect(ids(hazardsFor(rows, { ...trip, weightT: null }))).toEqual([]);
  });

  const east: Array<[number, number]> = [
    [23.9, 42.5],
    [24.2, 42.5],
  ];
  const west = [...east].reverse();
  const inBulgaria = () => "BG";

  it("counts a road the route follows, not one it crosses", () => {
    const rows = parse(
      { id: "same" },
      { id: "cross", pos: "42.4 24.05 42.6 24.05" },
      // The old road 50 m beside it.
      { id: "beside", pos: "42.50045 24 42.50045 24.1" }
    );
    const found = hazardsAlongRoute(rows, east, inBulgaria);
    expect(ids(found)).toEqual(["same"]);
    // Placed where the driver meets it, without the server-side line.
    expect(found[0]!.lng).toBeCloseTo(24, 2);
    expect(found[0]!.line).toBeUndefined();
    expect(hazardsAlongRoute(rows, west, inBulgaria)[0]!.lng).toBeCloseTo(24.1, 2);
  });

  it("keeps only the driver's own carriageway on a motorway", () => {
    const rows = parse(
      { id: "to-sofia", road: 'АМ "Тракия" - посока София' },
      { id: "to-burgas", road: 'АМ "Тракия" - посока Бургас' }
    );
    expect(rows[0]!.road_km_bg).toBe("АМ Тракия, посока София, км 26+695");
    expect(ids(hazardsAlongRoute(rows, east, inBulgaria))).toEqual(["to-burgas"]);
    expect(ids(hazardsAlongRoute(rows, west, inBulgaria))).toEqual(["to-sofia"]);
  });
});
