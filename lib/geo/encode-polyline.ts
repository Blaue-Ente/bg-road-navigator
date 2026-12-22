/** The inverse of `decodePolyline`: [lng, lat] points to a polyline string. */
export function encodePolyline(
  points: ReadonlyArray<readonly [number, number]>,
  precision = 6
): string {
  const factor = 10 ** precision;
  let out = "";
  let lastLat = 0;
  let lastLng = 0;
  const push = (delta: number) => {
    let value = delta < 0 ? ~(delta << 1) : delta << 1;
    while (value >= 0x20) {
      out += String.fromCharCode((0x20 | (value & 0x1f)) + 63);
      value >>= 5;
    }
    out += String.fromCharCode(value + 63);
  };
  for (const [lng, lat] of points) {
    const y = Math.round(lat * factor);
    const x = Math.round(lng * factor);
    push(y - lastLat);
    push(x - lastLng);
    lastLat = y;
    lastLng = x;
  }
  return out;
}
