const ZONES: Record<string, string> = {
  TR: "Europe/Istanbul", GR: "Europe/Athens", RO: "Europe/Bucharest", BG: "Europe/Sofia",
  RS: "Europe/Belgrade", MK: "Europe/Skopje", AL: "Europe/Tirane", XK: "Europe/Belgrade",
  BA: "Europe/Sarajevo", ME: "Europe/Podgorica", HR: "Europe/Zagreb", SI: "Europe/Ljubljana",
  HU: "Europe/Budapest", AT: "Europe/Vienna", DE: "Europe/Berlin", IT: "Europe/Rome",
};

/** The time of day in a country of the guide. */
export function clockIn(country: string, at: number, locale: string): string {
  return new Date(at).toLocaleTimeString(locale, {
    timeZone: ZONES[country],
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
