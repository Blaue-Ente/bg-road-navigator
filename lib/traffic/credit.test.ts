import { describe, expect, it } from "vitest";
import { providerCredit } from "@/lib/traffic/credit";

describe("provider credit", () => {
  it("names TomTom for its entries and nobody for other data", () => {
    expect(providerCredit("tomtom-1")).toBe("© TomTom");
    expect(providerCredit("n123")).toBeNull();
  });
});
