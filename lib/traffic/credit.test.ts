import { describe, expect, it } from "vitest";
import { mapHereIncident, mergeIncidents } from "@/lib/api-clients/here-traffic";
import { mapTomTomIncident } from "@/lib/api-clients/tomtom";
import { providerCredit } from "@/lib/traffic/credit";

describe("provider credit", () => {
  const here = mapHereIncident({
    location: { shape: { links: [{ points: [{ lat: 42.7, lng: 23.3 }] }] } },
    incidentDetails: { id: "1", type: "accident", criticality: "major" },
  });
  const tomtom = mapTomTomIncident({
    geometry: { type: "Point", coordinates: [25, 43] },
    properties: { id: "1", iconCategory: 1, magnitudeOfDelay: 3 },
  });

  it("names the provider of every merged incident", () => {
    expect(mergeIncidents([tomtom!], [here!]).map((incident) => providerCredit(incident.id))).toEqual([
      "© TomTom",
      "© HERE",
    ]);
  });

  it("names nobody for other data", () => {
    expect(providerCredit("n123")).toBeNull();
  });
});
