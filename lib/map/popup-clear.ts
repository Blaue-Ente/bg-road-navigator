import type { Map, Popup } from "maplibre-gl";

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Space kept between a popup and whatever stands next to it. */
const GAP = 8;

/**
 * How far the map has to move so that the popup lies inside the free area.
 * A popup that is too big for it keeps its top right corner in view: the
 * close button is there.
 */
export function popupShift(popup: Box, free: Box): [number, number] {
  let x = 0;
  if (popup.right > free.right) x = popup.right - free.right;
  else if (popup.left < free.left) {
    x = Math.max(popup.left - free.left, popup.right - free.right);
  }
  let y = 0;
  if (popup.top < free.top) y = popup.top - free.top;
  else if (popup.bottom > free.bottom) {
    y = Math.min(popup.bottom - free.bottom, popup.top - free.top);
  }
  return [Math.round(x), Math.round(y)];
}

/** The part of the map that no button, search bar or bottom panel covers. */
function freeArea(map: Map): Box {
  const view = map.getContainer().getBoundingClientRect();
  const free = {
    left: view.left + GAP,
    top: view.top + GAP,
    right: view.right - GAP,
    bottom: view.bottom - GAP,
  };
  const controls = document
    .querySelector("[data-map-controls]")
    ?.getBoundingClientRect();
  if (controls?.width) {
    // The controls start right below the search bar.
    free.right = Math.min(free.right, controls.left - GAP);
    free.top = Math.max(free.top, controls.top);
  }
  const panels = document
    .querySelector('[data-overlay-slot="column"]')
    ?.getBoundingClientRect();
  // On a wide screen the panels fill only the left corner.
  if (panels?.height && panels.width > view.width / 2) {
    free.bottom = Math.min(free.bottom, panels.top - GAP);
  }
  return free;
}

/**
 * Popups live inside the map, under the buttons over it, so one that opened
 * near the edge hid its text and its close button there. The map now moves
 * just enough to show the whole popup.
 */
export function keepPopupClear(map: Map, popup: Popup): Popup {
  popup.on("open", () => {
    // MapLibre focuses the close button, and the browser scrolls the map box
    // sideways to show it; MapLibre undoes that only later. Measured in
    // between, the popup looks closer to the middle than it is.
    map.getContainer().scrollTo(0, 0);
    const box = popup.getElement()?.getBoundingClientRect();
    if (!box) return;
    const shift = popupShift(box, freeArea(map));
    if (shift[0] || shift[1]) map.panBy(shift, { duration: 250 });
  });
  return popup;
}
