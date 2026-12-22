#!/usr/bin/env python3
"""
Builds lib/data/speed-cameras.json: every fixed speed camera (OpenStreetMap
highway=speed_camera) in the countries the app covers, and, from the same
downloads, lib/data/weigh-stations.json: lorry weigh stations
(amenity=weighbridge, highway=weigh_station and the rarer amenity=weigh_station
/ weight_station), without private ones, for truck mode, and
lib/data/speed-sections.json: average-speed control (see sections.py).

Needs `osmium` (osmium-tool) and internet access to download.geofabrik.de.
Data: (c) OpenStreetMap contributors, ODbL. France and Switzerland are left out
on purpose: showing camera positions there is banned.

Run: python3 scripts/speed-cameras/build.py [workdir]
"""
import json
import os
import re
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone

from sections import SECTION_COUNTRIES, sections_in, write as write_sections

# country code -> Geofabrik path under https://download.geofabrik.de/
COUNTRIES = {
    "BG": "europe/bulgaria",
    "RS": "europe/serbia",
    "RO": "europe/romania",
    "HU": "europe/hungary",
    "GR": "europe/greece",
    "MK": "europe/macedonia",
    "TR": "europe/turkey",
    "DE": "europe/germany",
    "AT": "europe/austria",
    "PL": "europe/poland",
    "CZ": "europe/czech-republic",
    "SK": "europe/slovakia",
    "SI": "europe/slovenia",
    "HR": "europe/croatia",
    "NL": "europe/netherlands",
    "BE": "europe/belgium",
    "DK": "europe/denmark",
    "IT": "europe/italy",
    "ES": "europe/spain",
    "PT": "europe/portugal",
}

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "lib", "data", "speed-cameras.json")
WEIGH_OUT = os.path.join(os.path.dirname(__file__), "..", "..", "lib", "data", "weigh-stations.json")
# Road-control stations, as opposed to the many farm, municipal and company
# weighbridges that share amenity=weighbridge: tagged as a weigh station, or
# run by a toll, road or police authority (name or operator).
OFFICIAL_WEIGH = re.compile(
    r"útdíj|nemzeti|\btoll\b|maut|\bbag\b|bundesamt|polizei|police|polic[ií]a|polizia|policja|"
    r"guardia civil|gendarm|inspekcja|\bitd\b|\bgitd\b|asfinag|autobahn|autostrad|\banas\b|\bdgt\b|"
    r"carabinieri|rijkswaterstaat|\bdars\b|cnair|putevi|hrvatske ceste|ceste|пътн|агенция|"
    r"weigh station|weigh-in-motion|\bwim\b|kontrol|ellenőrz|controllo|control de pesos",
    re.I,
)
WEIGH_FILTERS = [
    "nwr/amenity=weighbridge",
    "nwr/highway=weigh_station",
    "nwr/amenity=weigh_station",
    "nwr/amenity=weight_station",
]


def download(path: str, dest: str) -> None:
    url = f"https://download.geofabrik.de/{path}-latest.osm.pbf"
    req = urllib.request.Request(url, headers={"User-Agent": "BG-Road-Navigator-data-build/1.0"})
    with urllib.request.urlopen(req, timeout=600) as response, open(dest, "wb") as out:
        while chunk := response.read(1 << 20):
            out.write(chunk)


def maxspeed(raw) -> int:
    match = re.match(r"^(\d{2,3})(?:\s*km/h)?$", str(raw or ""), re.I)
    if not match:
        return 0
    value = int(match.group(1))
    return value if 20 <= value <= 140 else 0


def cameras_in(pbf: str, work: str, code: str) -> list:
    filtered = os.path.join(work, f"{code}-cams.osm.pbf")
    seq = os.path.join(work, f"{code}-cams.geojsonseq")
    subprocess.run(
        ["osmium", "tags-filter", "-o", filtered, "--overwrite", pbf, "n/highway=speed_camera"],
        check=True,
    )
    subprocess.run(
        ["osmium", "export", "-f", "geojsonseq", "--geometry-types=point", "-o", seq, "--overwrite", filtered],
        check=True,
    )
    points = []
    with open(seq, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip().lstrip("\x1e")
            if not line:
                continue
            feature = json.loads(line)
            lng, lat = feature["geometry"]["coordinates"][:2]
            points.append([round(lng, 5), round(lat, 5), maxspeed(feature.get("properties", {}).get("maxspeed"))])
    return points


def centre(geometry: dict):
    """A point for any geometry: the point itself, else the mean of its vertices."""
    kind = geometry.get("type")
    coords = geometry.get("coordinates")
    if kind == "Point":
        return coords[:2]
    flat = []

    def walk(item):
        if isinstance(item, (list, tuple)) and item and isinstance(item[0], (int, float)):
            flat.append(item[:2])
        elif isinstance(item, (list, tuple)):
            for sub in item:
                walk(sub)

    walk(coords)
    if not flat:
        return None
    return [sum(p[0] for p in flat) / len(flat), sum(p[1] for p in flat) / len(flat)]


def weigh_stations_in(pbf: str, work: str, code: str) -> list:
    filtered = os.path.join(work, f"{code}-weigh.osm.pbf")
    seq = os.path.join(work, f"{code}-weigh.geojsonseq")
    subprocess.run(
        ["osmium", "tags-filter", "-o", filtered, "--overwrite", pbf, *WEIGH_FILTERS],
        check=True,
    )
    subprocess.run(
        ["osmium", "export", "-f", "geojsonseq", "-o", seq, "--overwrite", filtered],
        check=True,
    )
    points = []
    with open(seq, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip().lstrip("\x1e")
            if not line:
                continue
            feature = json.loads(line)
            tags = feature.get("properties", {}) or {}
            if str(tags.get("access", "")).lower() in ("private", "no"):
                continue
            at = centre(feature.get("geometry") or {})
            if not at:
                continue
            name = str(tags.get("name") or tags.get("operator") or "")[:80]
            words = f"{tags.get('name') or ''} {tags.get('operator') or ''}"
            official = (
                tags.get("highway") == "weigh_station"
                or tags.get("amenity") in ("weigh_station", "weight_station")
                or bool(OFFICIAL_WEIGH.search(words))
            )
            points.append([round(at[0], 5), round(at[1], 5), name, 1 if official else 0])
    return points


def main() -> None:
    work = sys.argv[1] if len(sys.argv) > 1 else "/tmp/speed-cameras"
    os.makedirs(work, exist_ok=True)
    seen = set()
    points = []
    built = []
    weigh_seen = set()
    weigh = []
    sections = []
    for code, path in COUNTRIES.items():
        pbf = os.path.join(work, f"{code}.osm.pbf")
        print(f"{code}: downloading {path}", flush=True)
        download(path, pbf)
        found = cameras_in(pbf, work, code)
        for station in weigh_stations_in(pbf, work, code):
            key = (station[0], station[1])
            if key in weigh_seen:
                continue
            weigh_seen.add(key)
            weigh.append(station)
        if code in SECTION_COUNTRIES:
            sections += sections_in(pbf, work, code)
        os.remove(pbf)
        added = 0
        for point in found:
            key = (point[0], point[1])
            if key in seen:
                continue
            seen.add(key)
            points.append(point)
            added += 1
        built.append(code)
        print(f"{code}: {added} cameras", flush=True)
    points.sort()
    payload = {
        "generated": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "source": "OpenStreetMap contributors, ODbL",
        "countries": built,
        "points": points,
    }
    with open(OUT, "w", encoding="utf-8") as out:
        json.dump(payload, out, separators=(",", ":"))
        out.write("\n")
    print(f"wrote {len(points)} cameras from {len(built)} countries to {os.path.normpath(OUT)}")
    weigh.sort()
    with open(WEIGH_OUT, "w", encoding="utf-8") as out:
        json.dump(
            {
                "generated": payload["generated"],
                "source": "OpenStreetMap contributors, ODbL",
                "countries": built,
                "points": weigh,
            },
            out,
            ensure_ascii=False,
            separators=(",", ":"),
        )
        out.write("\n")
    print(f"wrote {len(weigh)} weigh stations to {os.path.normpath(WEIGH_OUT)}")
    write_sections(sections)


if __name__ == "__main__":
    main()
