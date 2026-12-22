/**
 * The provider to name on a single entry, from the prefix its client gives the
 * id. Null for our own and open data.
 */
export function providerCredit(id: string): "© TomTom" | null {
  return id.startsWith("tomtom-") ? "© TomTom" : null;
}
