#!/usr/bin/env python3
"""
What OpenStreetMap knows about average-speed control, to design and check the
section build: every enforcement relation, and for Bulgaria also the toll
gantries, the milestones and the camera tags.

Run: python3 scripts/speed-cameras/probe.py <workdir> <out.json> BG RO ...
"""
import json
import os
import subprocess
import sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(__file__))
from build import COUNTRIES, download  # noqa: E402


def extract(pbf: str, out: str, *filters: str) -> ET.Element:
    subprocess.run(["osmium", "tags-filter", "-f", "osm", "-o", out, "--overwrite", pbf, *filters], check=True)
    return ET.parse(out).getroot()


def tags(el) -> dict:
    return {t.get("k"): t.get("v") for t in el.findall("tag")}


def main() -> None:
    work, out, codes = sys.argv[1], sys.argv[2], sys.argv[3:]
    os.makedirs(work, exist_ok=True)
    result = {}
    for code in codes:
        pbf = os.path.join(work, f"{code}.osm.pbf")
        download(COUNTRIES[code], pbf)
        root = extract(pbf, os.path.join(work, "e.osm"), "r/type=enforcement")
        nodes = {n.get("id"): (float(n.get("lon")), float(n.get("lat")), tags(n)) for n in root.findall("node")}
        ways = {w.get("id"): [nd.get("ref") for nd in w.findall("nd")] for w in root.findall("way")}
        rows = []
        for rel in root.findall("relation"):
            members = []
            for m in rel.findall("member"):
                kind, ref, role = m.get("type"), m.get("ref"), m.get("role")
                if kind == "node" and ref in nodes:
                    members.append([role, "n", *nodes[ref][:2], nodes[ref][2]])
                elif kind == "way" and ref in ways:
                    ends = [nodes[r][:2] for r in (ways[ref][0], ways[ref][-1]) if r in nodes]
                    members.append([role, "w", ends])
                else:
                    members.append([role, kind, None])
            rows.append({"id": rel.get("id"), "tags": tags(rel), "members": members})
        average = [r for r in rows if r["tags"].get("enforcement") == "average_speed"]
        result[code] = {"relations": len(rows), "average": average if code == "BG" else average[:250], "average_count": len(average)}
        cams = extract(pbf, os.path.join(work, "c.osm"), "n/highway=speed_camera", "n/enforcement", "n/highway=toll_gantry", "w/highway=toll_gantry", *(["n/highway=milestone"] if code == "BG" else []))
        points = [(round(float(n.get("lon")), 5), round(float(n.get("lat")), 5), tags(n)) for n in cams.findall("node") if n.findall("tag")]
        if code == "BG":
            result[code]["all_relations"] = rows
            result[code]["points"] = points
        else:
            result[code]["node_average"] = [p for p in points if "average" in json.dumps(p[2])][:100]
        os.remove(pbf)
        print(code, len(rows), len(average), flush=True)
    with open(out, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
