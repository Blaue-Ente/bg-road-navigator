#!/usr/bin/env python3
"""
Average-speed control: builds lib/data/speed-sections.json. Every section is
two cameras, `[from lng, from lat, to lng, to lat, limit, km, country, name]`
(limit and km are 0 when not known).

Bulgaria comes from sections-bg.json: the sections, lengths and limits are the
published ones, the points are OpenStreetMap toll gantries (or, marked
"computed", the place on the road at the published length from the other
camera). Elsewhere they are OpenStreetMap relations type=enforcement +
enforcement=average_speed. Countries where help with speed controls is banned
or disputed are left out (SECTION_OFF_COUNTRIES in lib/trip/speed-sections.ts),
and so is Serbia: there the time is taken between toll booths, from many
entries to many exits.

Run: python3 scripts/speed-cameras/sections.py <workdir> [RO SI ...]
Data: (c) OpenStreetMap contributors, ODbL.
"""
import json
import math
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "lib", "data", "speed-sections.json")
SECTION_COUNTRIES = ["RO", "SI", "HR", "HU", "SK", "AT", "CZ", "PL", "NL", "BE", "DK", "ES", "PT"]
# Points this close are lanes of one camera, not two cameras.
SAME_KM = 0.12
MIN_KM = 0.4
MAX_KM = 80


def km(a, b) -> float:
    return math.hypot(
        (a[0] - b[0]) * 111.195 * math.cos(math.radians((a[1] + b[1]) / 2)), (a[1] - b[1]) * 111.195
    )


def limit(raw) -> int:
    """Kilometres per hour, or 0 when missing or written in another way."""
    found = re.fullmatch(r"\s*(\d{2,3})(\s*km/h)?\s*", raw or "")
    return int(found[1]) if found and 20 <= int(found[1]) <= 150 else 0


def one_place(points):
    """The camera when all points are its lanes, else None."""
    if not points or any(km(points[0], p) > SAME_KM for p in points):
        return None
    return points[0]


def tags(element) -> dict:
    return {t.get("k"): t.get("v") for t in element.findall("tag")}


def rows_from(root: ET.Element, code: str) -> list:
    nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in root.findall("node")}
    rows = {}
    for relation in root.findall("relation"):
        info = tags(relation)
        if info.get("enforcement") != "average_speed":
            continue
        role = {"from": [], "to": []}
        for member in relation.findall("member"):
            point = nodes.get(member.get("ref")) if member.get("type") == "node" else None
            if point and member.get("role") in role:
                role[member.get("role")].append(point)
        start, end = one_place(role["from"]), one_place(role["to"])
        if not start or not end or not MIN_KM <= km(start, end) <= MAX_KM:
            continue
        key = tuple(round(v, 5) for v in (*start, *end))
        rows[key] = [*key, limit(info.get("maxspeed")), 0, code]
    return list(rows.values())


def sections_in(pbf: str, work: str, code: str) -> list:
    out = os.path.join(work, "sections.osm")
    subprocess.run(
        ["osmium", "tags-filter", "-f", "osm", "-o", out, "--overwrite", pbf, "r/enforcement=average_speed"],
        check=True,
    )
    rows = rows_from(ET.parse(out).getroot(), code)
    os.remove(out)
    return rows


def bulgaria() -> list:
    with open(os.path.join(HERE, "sections-bg.json"), encoding="utf-8") as handle:
        listed = json.load(handle)
    rows = []
    for row in listed:
        for a, b, one, two in ((row["a"], row["b"], row["from"], row["to"]), (row["b"], row["a"], row["to"], row["from"])):
            rows.append([*a, *b, row["limit"], row["km"], "BG", f"{row['road']} {one} – {two}"])
    return rows


def write(rows: list) -> None:
    rows = sorted(bulgaria() + rows, key=lambda row: (row[6], row[:4]))
    with open(OUT, "w", encoding="utf-8") as out:
        out.write(
            '{"generated":"%s","source":"OpenStreetMap contributors, ODbL","sections":[\n'
            % datetime.now(timezone.utc).strftime("%Y-%m-%d")
        )
        out.write(",\n".join(json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows))
        out.write("\n]}\n")
    print(f"wrote {len(rows)} average-speed sections to {os.path.normpath(OUT)}")


def main() -> None:
    from build import COUNTRIES, download

    work, codes = sys.argv[1], sys.argv[2:] or SECTION_COUNTRIES
    os.makedirs(work, exist_ok=True)
    rows = []
    for code in codes:
        pbf = os.path.join(work, f"{code}.osm.pbf")
        download(COUNTRIES[code], pbf)
        found = sections_in(pbf, work, code)
        os.remove(pbf)
        print(f"{code}: {len(found)} average-speed sections", flush=True)
        rows += found
    if sys.argv[2:]:
        # Only some countries were asked for: the others stay as they are.
        with open(OUT, encoding="utf-8") as handle:
            rows += [r for r in json.load(handle)["sections"] if r[6] != "BG" and r[6] not in codes]
    write(rows)


if __name__ == "__main__":
    main()
