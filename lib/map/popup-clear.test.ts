import { describe, expect, it } from "vitest";
import { popupShift } from "@/lib/map/popup-clear";

const free = { left: 8, top: 84, right: 336, bottom: 470 };

describe("popupShift", () => {
  it("leaves a popup alone that is already in the clear", () => {
    expect(popupShift({ left: 20, top: 100, right: 300, bottom: 200 }, free)).toEqual([0, 0]);
  });

  it("moves the map when the buttons cover the close button", () => {
    // The case from the video: a 280 px popup opened to the right of a pin at x=121.
    expect(popupShift({ left: 121, top: 340, right: 401, bottom: 440 }, free)).toEqual([65, 0]);
  });

  it("moves away from the left edge, the search bar and the bottom panels", () => {
    expect(popupShift({ left: -30, top: 60, right: 200, bottom: 160 }, free)).toEqual([-38, -24]);
    expect(popupShift({ left: 20, top: 420, right: 300, bottom: 520 }, free)).toEqual([0, 50]);
  });

  it("keeps the close button in view when the popup does not fit", () => {
    const [x, y] = popupShift({ left: -20, top: 70, right: 360, bottom: 700 }, free);
    expect(360 - x).toBe(free.right);
    expect(70 - y).toBe(free.top);
    // Too tall and too low: its top stays under the search bar, not above it.
    expect(popupShift({ left: 20, top: 200, right: 300, bottom: 700 }, free)).toEqual([0, 116]);
  });
});
