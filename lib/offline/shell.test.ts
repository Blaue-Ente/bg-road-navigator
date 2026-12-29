import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIRS = ["components/trip", "components/offline", "components/guide", "components/map", "lib/trip", "lib/offline"];

describe("parts kept for offline", () => {
  it("names every part these screens load only when needed", () => {
    const kept = readFileSync("lib/offline/shell.ts", "utf8");
    const missing = DIRS.flatMap((dir) =>
      readdirSync(dir)
        .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test.") && file !== "shell.ts")
        .flatMap((file) =>
          [...readFileSync(join(dir, file), "utf8").matchAll(/(typeof )?import\("(@\/[^"]+)"\)/g)]
            // The database and this list are part of the screens that are open anyway.
            .filter((match) => !match[1] && !["@/lib/offline/db", "@/lib/offline/shell"].includes(match[2]!))
            .filter((match) => !kept.includes(`import("${match[2]}")`))
            .map((match) => `${dir}/${file}: ${match[2]}`)
        )
    );
    expect(missing).toEqual([]);
  });
});
