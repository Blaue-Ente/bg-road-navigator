import { haversineKm } from "@/lib/geo/haversine";
import { hazardLabel } from "@/lib/hazards/present";
import type { RoadHazard, RoadHazardKind } from "@/lib/hazards/types";

/**
 * The agency's ClosedRoads feed (DATEX II v3 JSON). A situation holds one main
 * record (the one with the public comment) and helper records for the speed
 * limit, the traffic control or the detour, which the comment already tells.
 */
type Json = Record<string, unknown>;
type Line = Array<[number, number]>;

/** Metres a thinned-out stretch may differ from the original. */
const THIN_M = 15;

const obj = (value: unknown): Json | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const enumOf = (value: unknown): string => {
  const inner = obj(value)?.value;
  return typeof inner === "string" ? inner : "";
};

function textBg(value: unknown): string {
  const rows = list(obj(value)?.values).map(obj);
  const row = rows.find((item) => item?.lang === "bg") ?? rows[0];
  return typeof row?.value === "string" ? row.value.trim() : "";
}

/** Null when this is not the feed at all, so the caller can try elsewhere. */
export function parseRoadStatus(body: string, now: Date): RoadHazard[] | null {
  let root: Json | null;
  try {
    root = obj(JSON.parse(body.replace(/^\uFEFF/, "")));
  } catch {
    return null;
  }
  const publication = obj(root?.sitSituationPublication);
  if (!publication) return null;
  const rows: RoadHazard[] = [];
  const seen = new Set<string>();
  for (const situation of list(publication.situation)) {
    for (const wrapped of list(obj(situation)?.situationRecord)) {
      const record = obj(Object.values(obj(wrapped) ?? {})[0]);
      if (!record || list(record.generalPublicComment).length === 0) continue;
      const hazard = toHazard(record, now);
      if (!hazard || seen.has(hazard.id)) continue;
      seen.add(hazard.id);
      rows.push(hazard);
    }
  }
  return rows;
}

function toHazard(record: Json, now: Date): RoadHazard | null {
  const id = typeof record.idG === "string" ? record.idG : "";
  const comment = list(record.generalPublicComment)
    .map(obj)
    .find((item) => enumOf(item?.commentType) === "description");
  const text = textBg(comment?.comment);
  const place = stretchOf(record.locationReference);
  if (!id || !text || !place) return null;

  const period = obj(obj(record.validity)?.validityTimeSpecification);
  const from = isoOrNull(period?.overallStartTime);
  const until = isoOrNull(period?.overallEndTime);
  if (until && Date.parse(until) <= now.getTime()) return null;

  const kind = kindOf(record, text);
  const overT = weightLimit(record.forVehiclesWithCharacteristicsOf);
  const toSofia = carriageway(place.name);
  const middle = middleOf(place.line);
  return {
    id,
    kind,
    label_bg: hazardLabel(kind),
    text_bg: text,
    road_km_bg: roadLabel(place.name, place.fromM),
    valid_from: from,
    valid_until: until,
    ...(overT === null ? {} : { over_t: overT }),
    ...(toSofia === null ? {} : { to_sofia: toSofia }),
    line: place.line,
    lng: middle[0],
    lat: middle[1],
  };
}

/** "Closed" to vehicles over some height or width only, such as a low tunnel. */
const SIZE_LIMIT = /(?:височина|широчина|ширина|дължина)\s+над/i;

function kindOf(record: Json, text: string): RoadHazardKind {
  const type = enumOf(record.roadOrCarriagewayOrLaneManagementType);
  if (type === "roadClosed" && !SIZE_LIMIT.test(text)) return "closed";
  switch (enumOf(obj(record.cause)?.causeType)) {
    case "roadMaintenance":
      return "roadworks";
    case "nonWeatherRelatedRoadConditions":
    case "poorEnvironment":
      return "conditions";
    default:
      return "danger";
  }
}

/** The lightest vehicle a restriction is about; null when it is for everybody. */
function weightLimit(value: unknown): number | null {
  const limits = list(value)
    .flatMap((item) => list(obj(item)?.grossWeightCharacteristic))
    .map((item) => obj(item)?.grossVehicleWeight)
    .filter((tonnes): tonnes is number => typeof tonnes === "number" && tonnes > 0);
  return limits.length > 0 ? Math.min(...limits) : null;
}

function stretchOf(
  reference: unknown
): { name: string; fromM: number | null; line: Line } | null {
  const linear = obj(obj(reference)?.locSingleRoadLinearLocation);
  const line: Line = [];
  let name = "";
  let fromM: number | null = null;
  for (const part of list(linear?.linearWithinLinearElement).map(obj)) {
    const element = obj(obj(part?.linearElement)?.locLinearElementByLineString);
    const posList = obj(obj(element?.gmlLineString)?.locGmlLineString)?.posList;
    if (typeof posList !== "string") continue;
    const numbers = posList.trim().split(/\s+/).map(Number);
    for (let i = 0; i + 1 < numbers.length; i += 2) {
      // Latitude first, as EPSG:4326 has it.
      const lat = numbers[i]!;
      const lng = numbers[i + 1]!;
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) line.push([lng, lat]);
    }
    name ||= textBg(element?.roadName);
    const along = obj(obj(part?.fromPoint)?.locDistanceFromLinearElementStart)?.distanceAlong;
    if (fromM === null && typeof along === "number") fromM = along;
  }
  return line.length > 0 ? { name, fromM, line: thin(line) } : null;
}

/** "I-1 (E-79)" at 376000 m reads "път I-1, км 376+000", as in the agency's own texts. */
function roadLabel(name: string, fromM: number | null): string | null {
  const clean = name.replace(/\s*\([EЕ]-\d+\)/, "").replaceAll('"', "").replace(" - ", ", ").trim();
  if (!clean) return null;
  const road = /^[IVX]+-/.test(clean) ? `път ${clean}` : clean;
  if (fromM === null) return road;
  const metres = Math.round(fromM);
  return `${road}, км ${Math.floor(metres / 1000)}+${String(metres % 1000).padStart(3, "0")}`;
}

/**
 * Trakia, Struma and Hemus all start in Sofia and are listed once per
 * carriageway. Other roads give null: the notice counts both ways.
 */
function carriageway(name: string): boolean | null {
  if (!/Тракия|Струма|Хемус/.test(name)) return null;
  const direction = name.match(/посока\s+(.+)$/)?.[1];
  return direction ? /София/.test(direction) : null;
}

/** The feed writes "no end known" as the year 9999. */
function isoOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isNaN(time) || time > Date.UTC(2100, 0) ? null : value;
}

function middleOf(line: Line): [number, number] {
  const steps = line.slice(1).map((point, i) => lengthKm(line[i]!, point));
  let left = steps.reduce((sum, step) => sum + step, 0) / 2;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]!;
    if (left <= step && step > 0) {
      const share = left / step;
      const [a, b] = [line[i]!, line[i + 1]!];
      return [round5(a[0] + (b[0] - a[0]) * share), round5(a[1] + (b[1] - a[1]) * share)];
    }
    left -= step;
  }
  return line[0]!;
}

const lengthKm = (a: [number, number], b: [number, number]) =>
  haversineKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
const round5 = (value: number) => Math.round(value * 1e5) / 1e5;

/** Douglas-Peucker without recursion: one stretch can have over 10,000 points. */
function thin(line: Line): Line {
  const keep = new Uint8Array(line.length);
  keep[0] = 1;
  keep[line.length - 1] = 1;
  const kx = 111_320 * Math.cos((line[0]![1] * Math.PI) / 180);
  const ky = 110_574;
  const open: Array<[number, number]> = [[0, line.length - 1]];
  while (open.length > 0) {
    const [from, to] = open.pop()!;
    const [ax, ay] = line[from]!;
    const dx = (line[to]![0] - ax) * kx;
    const dy = (line[to]![1] - ay) * ky;
    const length2 = dx * dx + dy * dy;
    let worst = THIN_M;
    let at = -1;
    for (let i = from + 1; i < to; i += 1) {
      const px = (line[i]![0] - ax) * kx;
      const py = (line[i]![1] - ay) * ky;
      const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, (px * dx + py * dy) / length2));
      const off = Math.hypot(px - t * dx, py - t * dy);
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    open.push([from, at], [at, to]);
  }
  return line.filter((_, i) => keep[i] === 1).map(([lng, lat]) => [round5(lng), round5(lat)]);
}
