import { describe, expect, it } from "vitest";
import { fuelPageViewModel } from "@/lib/fuel/fuel-page-view";

describe("fuelPageViewModel", () => {
  it("uses unavailable copy on fetch error", () => {
    expect(fuelPageViewModel({ fetchStatus: "error", stationCount: 0 })).toEqual({
      listStatus: "error",
      emptyCopyKey: "unavailable",
      showRetry: true,
      showPlanLink: true,
    });
  });

  it("uses noneHere when the API succeeded but the list is empty", () => {
    expect(
      fuelPageViewModel({ fetchStatus: "ok", stationCount: 0, degraded: false })
    ).toMatchObject({ emptyCopyKey: "noneHere" });
  });

  it("uses unavailable when degraded with no stations", () => {
    expect(
      fuelPageViewModel({ fetchStatus: "ok", stationCount: 0, degraded: true })
    ).toMatchObject({ emptyCopyKey: "unavailable" });
  });
});
