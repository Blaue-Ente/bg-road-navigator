import type { SpeedSection } from "@/lib/trip/section-control";

/** [from lng, from lat, to lng, to lat, limit or 0, km or 0, country, name]. */
export type SectionRow = [number, number, number, number, number, number, string, string?];

/**
 * Nothing about controls is shown while driving here. Germany, France,
 * Switzerland, Austria and Czechia ban such help or are said to; for Italy,
 * Greece and Turkey the sources disagree, so they are left out as well.
 * TomTom does not offer camera warnings in North Macedonia and Cyprus because
 * the law there forbids them.
 */
export const SECTION_OFF_COUNTRIES = new Set(["DE", "FR", "CH", "AT", "CZ", "IT", "GR", "TR", "MK", "CY"]);

export function sectionsFromRows(rows: readonly SectionRow[]): SpeedSection[] {
  return rows
    .filter((row) => !SECTION_OFF_COUNTRIES.has(row[6]))
    .map(([fromLng, fromLat, toLng, toLat, limit, km, , name]) => ({
      id: `${fromLng},${fromLat}>${toLng},${toLat}`,
      from: [fromLng, fromLat],
      to: [toLng, toLat],
      limit: limit > 0 ? limit : null,
      km: km > 0 ? km : null,
      name: name || null,
    }));
}

const LATIN: Record<string, string> = Object.fromEntries(
  "а a|б b|в v|г g|д d|е e|ж zh|з z|и i|й y|к k|л l|м m|н n|о o|п p|р r|с s|т t|у u|ф f|х h|ц ts|ч ch|ш sh|щ sht|ъ a|ь y|ю yu|я ya"
    .split("|")
    .map((pair) => pair.split(" "))
);

/** A Bulgarian place name for readers of the Latin alphabet (official rules). */
export function sectionName(name: string, locale: string): string {
  if (locale === "bg") return name;
  return name.replace(/[а-я]/gi, (letter) => {
    const small = LATIN[letter.toLowerCase()] ?? letter;
    return letter === letter.toLowerCase() ? small : small.charAt(0).toUpperCase() + small.slice(1);
  });
}

let loading: Promise<SpeedSection[]> | null = null;

/** The sections, loaded with the first trip and then kept. */
export function loadSections(): Promise<SpeedSection[]> {
  loading ??= import("@/lib/data/speed-sections.json")
    .then((file) => sectionsFromRows((file.default as unknown as { sections: SectionRow[] }).sections))
    .catch(() => {
      loading = null;
      return [];
    });
  return loading;
}
