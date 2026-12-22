import { describe, expect, it, vi } from "vitest";
import { createPool } from "@/lib/db/pool";

describe("createPool", () => {
  it("takes an idle connection closed by the server without throwing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = new Error("terminating connection due to administrator command");
    expect(() => createPool().emit("error", error, undefined as never)).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
