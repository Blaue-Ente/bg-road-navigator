import { absorbStrays } from "@/lib/geo/country-smooth";
import { haversineKm } from "@/lib/geo/haversine";

interface Sampled {
  /** Country at each sample, short stray runs absorbed. */
  labels: Array<string | null>;
  samples: number;
  /** Road kilometres per line kilometre. */
  scale: number;
  lineKm: number;
}

function sampleCountries(
  coordinates: Array<[number, number]>,
  totalKm: number,
  countryAt: (lng: number, lat: number) => string | null,
  stepKm: number
): Sampled | null {
  if (coordinates.length < 2 || totalKm <= 0) return null;
  // Cumulative length of the line, to place each sample.
  const cumulative = [0];
  for (let index = 1; index < coordinates.length; index += 1) {
    const a = coordinates[index - 1]!;
    const b = coordinates[index]!;
    cumulative.push(
      cumulative[index - 1]! + haversineKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] })
    );
  }
  const lineKm = cumulative[cumulative.length - 1]!;
  if (lineKm <= 0) return null;
  const samples = Math.max(2, Math.min(600, Math.ceil(lineKm / stepKm)));
  // Where each sample lies, then the country there; a gap counts for the country before it.
  const labels: Array<string | null> = [];
  const positions: number[] = [];
  let segment = 1;
  let previous: string | null = null as string | null;
  for (let sample = 0; sample < samples; sample += 1) {
    const at = ((sample + 0.5) / samples) * lineKm;
    while (segment < cumulative.length - 1 && cumulative[segment]! < at) segment += 1;
    const from = coordinates[segment - 1]!;
    const to = coordinates[segment]!;
    const span = cumulative[segment]! - cumulative[segment - 1]!;
    const ratio = span > 0 ? (at - cumulative[segment - 1]!) / span : 0;
    const lng = from[0] + (to[0] - from[0]) * ratio;
    const lat = from[1] + (to[1] - from[1]) * ratio;
    const country: string | null = countryAt(lng, lat) ?? previous;
    if (country) previous = country;
    labels.push(country);
    positions.push(at);
  }
  // A short run between two stretches of one other country is an outline error, not a transit.
  return {
    labels: absorbStrays(labels, positions, lineKm / samples),
    samples,
    scale: totalKm / lineKm,
    lineKm,
  };
}

/**
 * Kilometres of the route in each country, from points sampled along the line.
 * `countryAt` answers with a country code or null (open sea, unknown), and a gap
 * simply counts for the country before it.
 */
export function kmByCountry(
  coordinates: Array<[number, number]>,
  totalKm: number,
  countryAt: (lng: number, lat: number) => string | null,
  stepKm = 5
): Record<string, number> {
  const sampled = sampleCountries(coordinates, totalKm, countryAt, stepKm);
  if (!sampled) return {};
  const out: Record<string, number> = {};
  const each = (sampled.lineKm / sampled.samples) * sampled.scale;
  for (const country of sampled.labels) {
    if (!country) continue;
    out[country] = (out[country] ?? 0) + each;
  }
  for (const code of Object.keys(out)) out[code] = Math.round(out[code]! * 10) / 10;
  return out;
}

export interface CountryRange {
  country: string;
  fromKm: number;
  toKm: number;
}

/**
 * The same sampling as `kmByCountry`, as ordered stretches: which country the
 * road is in from which road kilometre to which.
 */
export function countryRanges(
  coordinates: Array<[number, number]>,
  totalKm: number,
  countryAt: (lng: number, lat: number) => string | null,
  stepKm = 5
): CountryRange[] {
  const sampled = sampleCountries(coordinates, totalKm, countryAt, stepKm);
  if (!sampled) return [];
  const step = totalKm / sampled.samples;
  const ranges: CountryRange[] = [];
  sampled.labels.forEach((country, index) => {
    if (!country) return;
    const last = ranges[ranges.length - 1];
    if (last && last.country === country) last.toKm = (index + 1) * step;
    else ranges.push({ country, fromKm: index * step, toKm: (index + 1) * step });
  });
  if (ranges.length > 0) {
    ranges[0]!.fromKm = 0;
    ranges[ranges.length - 1]!.toKm = totalKm;
  }
  return ranges;
}
