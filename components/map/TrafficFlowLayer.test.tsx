import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IdleGate, flowRouteUrl, flowTileTemplate } from "@/components/map/TrafficFlowLayer";

describe("flow tile URLs", () => {
  it("never puts a key in the page: tiles go through our own route", () => {
    expect(flowTileTemplate()).toBe("pflow://{z}/{x}/{y}");
    expect(flowRouteUrl("pflow://9/290/187")).toBe("/api/traffic/flow/9/290/187");
    expect(flowRouteUrl("https://evil.example/1/2/3")).toBeNull();
  });
});

describe("IdleGate", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("lets tiles through at once while the map is still", async () => {
    const gate = new IdleGate(100);
    await expect(gate.wait(new AbortController().signal)).resolves.toBeUndefined();
  });

  it("holds tiles while the map moves and releases them after it settles", async () => {
    const gate = new IdleGate(100);
    gate.start();
    let released = false;
    const waiting = gate.wait(new AbortController().signal).then(() => {
      released = true;
    });
    await vi.advanceTimersByTimeAsync(500);
    expect(released).toBe(false);
    gate.stop();
    await vi.advanceTimersByTimeAsync(99);
    expect(released).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await waiting;
    expect(released).toBe(true);
  });

  it("drops a tile that scrolled away before the map stopped (no request)", async () => {
    const gate = new IdleGate(100);
    gate.start();
    const ctrl = new AbortController();
    const waiting = gate.wait(ctrl.signal);
    ctrl.abort();
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
  });

  it("a new move during the settle time keeps tiles waiting", async () => {
    const gate = new IdleGate(100);
    gate.start();
    gate.stop();
    await vi.advanceTimersByTimeAsync(50);
    gate.start();
    let released = false;
    void gate.wait(new AbortController().signal).then(() => (released = true));
    await vi.advanceTimersByTimeAsync(200);
    expect(released).toBe(false);
  });
});
