import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MAP_LABEL_FONT } from "@/lib/map/label-font";

const root = join(import.meta.dirname, "../..");

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".test.ts"))
    .map((name) => join(dir, name));
}

describe("map label font", () => {
  it("is the one font both map styles serve", () => {
    // OpenFreeMap answers 404 for a list of fonts and for MapLibre's default.
    expect(MAP_LABEL_FONT).toEqual(["Noto Sans Regular"]);
  });

  it("is set on every label layer we add", () => {
    const files = [...sourceFiles("components"), ...sourceFiles("lib")];
    let labelled = 0;
    for (const file of files) {
      const source = readFileSync(join(root, file), "utf8");
      const labels = source.split('"text-field"').length - 1;
      if (labels === 0) continue;
      labelled += labels;
      const fonts = source.split('"text-font": MAP_LABEL_FONT').length - 1;
      expect(fonts, `${file}: every "text-field" needs "text-font": MAP_LABEL_FONT`).toBe(
        labels
      );
    }
    expect(labelled).toBeGreaterThan(0);
  });
});
