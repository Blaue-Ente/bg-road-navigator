import { describe, expect, it } from "vitest";
import { dropMissingFromDirectory } from "@/lib/nakordoni/corridor";

const sides = (ppid: string) =>
  ({ id_390: { origin: 12, destination: 13 }, id_485: { origin: 19, destination: 12 }, id_999: { origin: 12, destination: 13 } } as Record<string, { origin: number; destination: number }>)[ppid] ?? null;

describe("dropMissingFromDirectory (terms 6.2)", () => {
  it("drops an id the neighbouring market's directory no longer lists", () => {
    const dirs = new Map([[13, new Set(["id_390"])]]);
    expect(dropMissingFromDirectory(["id_390", "id_999"], dirs, sides)).toEqual({ kept: ["id_390"], dropped: ["id_999"] });
  });

  it("keeps ids when that market's directory is missing, so a failed fetch switches nothing off", () => {
    expect(dropMissingFromDirectory(["id_485", "id_999"], new Map(), sides).kept).toEqual(["id_485", "id_999"]);
  });
});
