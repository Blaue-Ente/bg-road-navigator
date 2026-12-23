import { NAKORDONI_BY_CROSSING } from "@/lib/constants/nakordoni-checkpoints";
import { isCheckpointLicensed, isLicensedMarketPair } from "@/lib/nakordoni/markets";
import { isLicensedCheckpointOrigin } from "@/lib/planner/nakordoni-budget";

/**
 * Corridor checkpoints already used by the borders page.
 * Both sides of the crossing must be in NAKORDONI_LICENSED_MARKETS.
 * Serbia (13) and Turkey (14) stay out of the default BG/RO/MK/GR set.
 */
const ORIGIN_BY_CROSSING: Record<string, number> = {
  kalotina: 12,
  kulata: 12,
  "kapitan-andreevo": 12,
  "danube-bridge-vidin": 12,
  "danube-bridge-ruse": 12,
  gyueshevo: 12,
  zlatarevo: 12,
  "malko-tarnovo": 12,
  lesovo: 12,
};

export interface CorridorCheckpoint {
  crossingId: string;
  ppid: string;
  originCountryId: number;
}

export const BORDER_V4_PAIRS = [
  { origin: 12, destination: 5, crossingType: 4 },
  { origin: 12, destination: 13, crossingType: 4 },
  { origin: 12, destination: 14, crossingType: 4 },
  { origin: 12, destination: 15, crossingType: 4 },
  { origin: 12, destination: 19, crossingType: 4 },
] as const;

/** Romania (5) and Greece (19): no border control by land since 2025, so there is no wait to read. */
const NO_CONTROL_COUNTRIES: readonly number[] = [5, 19];

/** Approved neighbours with a border control: what the live refresh asks for. */
export function liveBorderPairs() {
  return BORDER_V4_PAIRS.filter(
    (pair) =>
      !NO_CONTROL_COUNTRIES.includes(pair.destination) &&
      isLicensedMarketPair(pair.origin, pair.destination)
  );
}

export const DIRECTORY_COUNTRIES = [12, 5, 13, 14] as const;

export function corridorCheckpoints(): CorridorCheckpoint[] {
  const rows: CorridorCheckpoint[] = [];
  for (const [crossingId, entry] of Object.entries(NAKORDONI_BY_CROSSING)) {
    const originCountryId = ORIGIN_BY_CROSSING[crossingId] ?? 12;
    if (!isCheckpointLicensed(entry.ppid)) continue;
    if (!isLicensedCheckpointOrigin(originCountryId)) continue;
    rows.push({ crossingId, ppid: entry.ppid, originCountryId });
  }
  rows.sort((a, b) => a.ppid.localeCompare(b.ppid));
  return rows;
}

export function filterLicensedPpids(
  ppids: string[],
  origins: Array<{ ppid: string; origin: number | null }>
): string[] {
  const byPpid = new Map(origins.map((row) => [row.ppid, row.origin]));
  return ppids.filter((ppid) => {
    if (!isCheckpointLicensed(ppid)) return false;
    if (!byPpid.has(ppid)) return true;
    return isLicensedCheckpointOrigin(byPpid.get(ppid));
  });
}

/**
 * Terms 6.2 (and Nakordoni's answer on ticket #433): every checkpoint id kept in
 * code is checked against the directory at least every 30 days, and an id that
 * is no longer listed is not used. The id is checked in the directory of the
 * neighbouring market (the side that is not Bulgaria, 12), which lists the
 * Bulgarian crossings to it. With no directory for that market the id is kept,
 * so a failed directory fetch never switches crossings off.
 */
export function dropMissingFromDirectory(
  ppids: string[],
  directories: Map<number, Set<string>>,
  sidesOf: (ppid: string) => { origin: number; destination: number } | null
): { kept: string[]; dropped: string[] } {
  const kept: string[] = [];
  const dropped: string[] = [];
  for (const ppid of ppids) {
    const sides = sidesOf(ppid);
    const neighbour = sides ? (sides.origin === 12 ? sides.destination : sides.origin) : null;
    const list = neighbour != null ? directories.get(neighbour) : undefined;
    if (!list || list.size === 0 || list.has(ppid)) kept.push(ppid);
    else dropped.push(ppid);
  }
  return { kept, dropped };
}
