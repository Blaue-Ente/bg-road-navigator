import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchValhallaRoute } from "@/lib/api-clients/valhalla";
import { fetchRouteThrough } from "@/lib/planner/via-route";

const vienna = { lng: 16.3738, lat: 48.2082 };
const sofia = { lng: 23.3219, lat: 42.6977 };
const config = { baseUrl: "https://geo.example", apiKey: "test-key-123" };
const answer = {
  trip: {
    status: 0,
    units: "kilometers",
    summary: { length: 1009, time: 36000 },
    legs: [{ shape: "_izlhA_c`|oO_ibE_ibE", summary: { length: 1009, time: 36000 }, maneuvers: [] }],
  },
};

type Sent = { url: string; body: { locations: Array<Record<string, unknown>> } };

function stub(reply: (sent: Sent) => Response): Sent[] {
  const calls: Sent[] = [];
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const sent = { url: String(url), body: init?.body ? JSON.parse(String(init.body)) : { locations: [] } };
    calls.push(sent);
    return reply(sent);
  });
  return calls;
}

const noPath = () => Response.json({ error_code: 442, error: "No path could be found for input" }, { status: 400 });
const onlyWithRadius = (sent: Sent) =>
  sent.body.locations.every((point) => point.radius === 200) ? Response.json(answer) : noPath();

describe("a point no car can leave (a pedestrian centre)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("gives a border post its radius on the first try, and never less on the second", async () => {
    vi.stubEnv("OCI_GEO_BASE_URL", config.baseUrl);
    vi.stubEnv("OCI_GEO_API_KEY", config.apiKey);
    const calls = stub(onlyWithRadius);
    await fetchRouteThrough([
      { ...vienna, role: "break" },
      { lng: 22.8344, lat: 42.997, role: "through", radius_m: 100 },
      { ...sofia, role: "break" },
    ]);
    expect(calls[0]!.body.locations.map((point) => point.radius)).toEqual([undefined, 100, undefined]);
    expect(calls[1]!.body.locations.map((point) => point.radius)).toEqual([200, 200, 200]);
  });

  it("asks again with a radius instead of giving up our router", async () => {
    const calls = stub(onlyWithRadius);
    const result = await fetchValhallaRoute([vienna, sofia], config, { excludeUnpaved: true });
    expect(result.ok && result.route.distance_km).toBe(1009);
    expect(calls).toHaveLength(2);
    expect(calls[0].body.locations[0]).not.toHaveProperty("radius");
    expect(calls[1].body).toMatchObject({ costing_options: { auto: { exclude_unpaved: true } } });
  });

  it("does so for a road through a border as well, keeping the through point", async () => {
    vi.stubEnv("OCI_GEO_BASE_URL", config.baseUrl);
    vi.stubEnv("OCI_GEO_API_KEY", config.apiKey);
    const calls = stub(onlyWithRadius);
    const route = await fetchRouteThrough([
      { ...vienna, role: "break" },
      { lng: 22.76, lat: 43.0, role: "through" },
      { ...sofia, role: "break" },
    ]);
    expect(route?.provider).toBe("valhalla");
    expect(calls).toHaveLength(2);
    expect(calls[1].body.locations[1]).toMatchObject({ type: "through", radius: 200 });
  });

  it("asks once only when it answers at once, or fails for another reason", async () => {
    const fine = stub(() => Response.json(answer));
    await fetchValhallaRoute([vienna, sofia], config);
    expect(fine).toHaveLength(1);
    const limit = stub(() => Response.json({ error_code: 154 }, { status: 400 }));
    expect(await fetchValhallaRoute([vienna, sofia], config)).toEqual({ ok: false, outcome: "client" });
    expect(limit).toHaveLength(1);
    const never = stub(noPath);
    expect(await fetchValhallaRoute([vienna, sofia], config)).toEqual({ ok: false, outcome: "client" });
    expect(never).toHaveLength(2);
  });
});
