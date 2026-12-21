import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSharedCacheForTests } from "@/lib/cache/shared-cache";
import { getEVStations, mergeChargerTwins } from "@/lib/api-clients/opencharge";
import type { EVStation } from "@/types/fuel.types";

const station = (id: number, lat: number, lng: number) => ({
  ID: id,
  AddressInfo: { Title: `S${id}`, Latitude: lat, Longitude: lng, Distance: 99 },
  Connections: [{ PowerKW: 50, ConnectionType: { Title: "CCS" } }],
  StatusType: { IsOperational: true },
});

describe("getEVStations", () => {
  const calls: string[] = [];

  beforeEach(() => {
    clearSharedCacheForTests();
    calls.length = 0;
    vi.stubEnv("OPENCHARGE_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(url);
        return new Response(
          JSON.stringify([station(1, 43.3, 21.9), station(2, 43.31, 21.91), station(3, 44.5, 23)]),
          { status: 200 }
        );
      })
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("shares one call between nearby drivers and recomputes distances from the real point", async () => {
    const first = await getEVStations(21.9, 43.3, 10);
    const second = await getEVStations(21.91, 43.31, 10);
    expect(calls).toHaveLength(1);
    expect(first.map((s) => s.name)).toEqual(["S1", "S2"]);
    expect(first[0]!.distance_km).toBeLessThan(1);
    expect(first[0]!.distance_km).not.toBe(99);
    expect(second.map((s) => s.name)).toContain("S2");
    // The far station is outside the radius from either real point.
    expect(second.some((s) => s.name === "S3")).toBe(false);
  });

  it("does not keep a failed call", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 500 })));
    expect(await getEVStations(21.9, 43.3, 10)).toEqual([]);
    const ok = vi.fn(async () => new Response(JSON.stringify([station(1, 43.3, 21.9)]), { status: 200 }));
    vi.stubGlobal("fetch", ok);
    expect((await getEVStations(21.9, 43.3, 10)).length).toBe(1);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("is empty without a key", async () => {
    vi.stubEnv("OPENCHARGE_API_KEY", "");
    expect(await getEVStations(21.9, 43.3, 10)).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it("asks for the full answer and calls a missing status unknown", async () => {
    const full = {
      ...station(7, 43.3, 21.9),
      OperatorInfo: { Title: "Eldrive" },
      StatusType: { IsOperational: false },
      Connections: [{ PowerKW: 50, ConnectionType: { Title: "CCS (Type 2) " } }],
    };
    const bare = {
      ...station(8, 43.31, 21.9),
      OperatorInfo: { Title: "(Unknown Operator)" },
      StatusType: null,
      Connections: null,
    };
    const answer = vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify([full, bare]), { status: 200 });
    });
    vi.stubGlobal("fetch", answer);
    const [first, second] = await getEVStations(21.9, 43.3, 10);
    expect(calls[0]).toContain("compact=false");
    expect(first).toMatchObject({
      operator: "Eldrive", availability: "unavailable", connector_types: ["CCS (Type 2)"],
    });
    expect(second).toMatchObject({ operator: "", availability: "unknown", connector_types: [] });
  });

  it("joins a charger entered twice, not two of different power or operator", () => {
    const row = (id: string, over: Partial<EVStation> = {}): EVStation => ({
      id, name: "West Mall", operator: "", coords: { lng: 23.27, lat: 42.71 }, power_kw: 22,
      connector_types: [], availability: "unknown", price_kwh: null, distance_km: 1, ...over,
    });
    expect(
      mergeChargerTwins([
        row("a", { availability: "unavailable" }),
        row("b", { operator: "Kome", connector_types: ["CHAdeMO"] }),
      ])
    ).toEqual([row("a", { operator: "Kome", connector_types: ["CHAdeMO"] })]);
    expect(mergeChargerTwins([row("a"), row("b", { power_kw: 150 })])).toHaveLength(2);
    expect(
      mergeChargerTwins([row("a", { operator: "X" }), row("b", { operator: "Y" })])
    ).toHaveLength(2);
  });
});
