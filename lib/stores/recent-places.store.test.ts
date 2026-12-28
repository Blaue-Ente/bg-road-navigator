import { beforeEach, describe, expect, it } from "vitest";
import { matchingRecent, useRecentPlacesStore } from "@/lib/stores/recent-places.store";
import { useSettingsStore } from "@/lib/stores/settings.store";
import type { RoutePoint } from "@/types/route.types";

const place = (id: string, label = id, lng = 23): RoutePoint => ({
  id,
  label,
  coords: { lng, lat: 42 },
  source: "geocoder",
});
const ids = () => useRecentPlacesStore.getState().places.map((row) => row.id);

describe("recent places", () => {
  beforeEach(() => {
    useRecentPlacesStore.getState().clear();
    useSettingsStore.getState().setHistoryRecording(true);
  });

  it("keeps the newest first and each place once", () => {
    const { add } = useRecentPlacesStore.getState();
    add(place("sofia"));
    add(place("nis"));
    add(place("sofia"));
    add(place("nis-again", "nis"));
    expect(ids()).toEqual(["nis-again", "sofia"]);
  });

  it("keeps twenty at most", () => {
    for (let i = 0; i < 25; i++) useRecentPlacesStore.getState().add(place(`p${i}`));
    expect(ids()).toHaveLength(20);
    expect(ids()[0]).toBe("p24");
  });

  it("does not keep the driver's own position, or anything when switched off", () => {
    useRecentPlacesStore.getState().add(place("gps-42,23"));
    useSettingsStore.getState().setHistoryRecording(false);
    useRecentPlacesStore.getState().add(place("sofia"));
    expect(ids()).toEqual([]);
  });

  it("finds by what is typed", () => {
    const rows = [place("a", "Novi Sad"), place("b", "Sofia")];
    expect(matchingRecent(rows, "sad", 2).map((row) => row.id)).toEqual(["a"]);
    expect(matchingRecent(rows, "", 2)).toHaveLength(2);
  });
});
