/** Known before the map is made, so it must be readable at once. */
export const OFFLINE_FLAG = "bg-road-offline";

export function hasOfflineMap(): boolean {
  try {
    return localStorage.getItem(OFFLINE_FLAG) === "1";
  } catch {
    return false;
  }
}

export function setHasOfflineMap(yes: boolean) {
  try {
    if (yes) localStorage.setItem(OFFLINE_FLAG, "1");
    else localStorage.removeItem(OFFLINE_FLAG);
  } catch {
    // Without storage there is no package either.
  }
}
