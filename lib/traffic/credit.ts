/**
 * Whose data an entry is, from the prefix its client gives the id. HERE and
 * TomTom both ask to be named with their data. Null for our own and open data.
 */
export function providerCredit(id: string): "© TomTom" | "© HERE" | null {
  if (id.startsWith("tomtom-")) return "© TomTom";
  if (id.startsWith("here-")) return "© HERE";
  return null;
}
