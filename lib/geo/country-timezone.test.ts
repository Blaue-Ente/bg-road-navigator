import { describe, expect, it } from "vitest";
import { timeZoneLabel, timeZoneLabelBg } from "@/lib/geo/country-timezone";

describe("timeZoneLabel", () => {
  it("names the zone by country, not by a city the driver may not pass", () => {
    expect(timeZoneLabel("Europe/Sofia", "bg")).toBe("време в България");
    expect(timeZoneLabelBg("Europe/Belgrade")).toBe("време в Сърбия");
  });

  it("is localized", () => {
    expect(timeZoneLabel("Europe/Vienna", "en")).toBe("Austria time");
    expect(timeZoneLabel("Europe/Belgrade", "tr")).toBe("Sırbistan saati");
    expect(timeZoneLabel("Europe/Bucharest", "ro")).toBe("ora din România");
  });

  it("falls back to catalog local time label", () => {
    expect(timeZoneLabel("America/New_York", "en")).toMatch(/local time/i);
  });
});
