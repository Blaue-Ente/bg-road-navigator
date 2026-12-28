export interface Point {
  lng: number;
  lat: number;
}

/** Where the device is, or null when it does not say. */
export function readPosition(): Promise<Point | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (fix) => resolve({ lng: fix.coords.longitude, lat: fix.coords.latitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 }
    );
  });
}
