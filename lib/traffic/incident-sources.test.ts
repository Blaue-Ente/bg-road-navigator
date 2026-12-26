import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/traffic/route";
import { clearSharedCacheForTests } from "@/lib/cache/shared-cache";
import { resetDatexForTests, setDatexTransportForTests } from "@/lib/hazards/datex";
import { resetBudgetsForTests } from "@/lib/traffic/provider-budget";

const ask = async () => {
  const response = await GET(
    new NextRequest("https://priberi.me/api/traffic?bbox=23.2,42.2,23.8,42.8&debug=1")
  );
  return (await response.json()) as {
    incidents: Array<{ id: string }>;
    calls_this_month: Record<string, { used: number }>;
  };
};

const crash = {
  incidents: [
    {
      geometry: { type: "Point", coordinates: [23.5, 42.5] },
      properties: { id: "1", iconCategory: 1, magnitudeOfDelay: 3 },
    },
  ],
};

function providers(here: () => Response) {
  const hosts: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    const { host } = new URL(url);
    hosts.push(host);
    return host.includes("hereapi") ? here() : Response.json(crash);
  });
  return hosts;
}

describe("where road incidents come from", () => {
  beforeEach(() => {
    clearSharedCacheForTests();
    resetBudgetsForTests();
    resetDatexForTests();
    setDatexTransportForTests(async () => null);
    vi.stubEnv("HERE_API_KEY", "h");
    vi.stubEnv("TOMTOM_API_KEY", "t");
    vi.stubEnv("DATABASE_URL", "");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("does not ask TomTom while HERE answers, even with no incidents", async () => {
    const hosts = providers(() => Response.json({ results: [] }));
    const body = await ask();
    expect(hosts).toEqual(["data.traffic.hereapi.com"]);
    expect(body.calls_this_month.here_incidents!.used).toBe(1);
    expect(body.calls_this_month.tomtom_incidents!.used).toBe(0);
  });

  it("asks TomTom when HERE refuses", async () => {
    const hosts = providers(() => new Response("{}", { status: 429 }));
    const body = await ask();
    expect(hosts).toEqual(["data.traffic.hereapi.com", "api.tomtom.com"]);
    expect(body.incidents.map((incident) => incident.id)).toEqual(["tomtom-1"]);
  });
});
