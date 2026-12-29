"""Turn the Census county-subdivision boundary file into SVG paths for the town map.

Input is the cartographic boundary zip for New Jersey, for example
https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_34_cousub_500k.zip
"""

import argparse
import io
import json
import math
import struct
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

POLYGON = 5
HEIGHT = 1200


def read_dbf(data: bytes, field: str) -> list[str]:
    count, header_size, record_size = struct.unpack("<IHH", data[4:12])
    offset = 1  # each record starts with a deletion flag
    for start in range(32, header_size - 1, 32):
        name = data[start : start + 11].split(b"\0")[0].decode("ascii")
        width = data[start + 16]
        if name == field:
            records = range(header_size, header_size + count * record_size, record_size)
            return [data[r + offset : r + offset + width].decode("ascii").strip() for r in records]
        offset += width
    raise ValueError(f"The boundary file has no {field} column.")


def read_shp(data: bytes) -> list[list[list[tuple[float, float]]]]:
    """Return the rings of every polygon record, in file order."""
    stream = io.BytesIO(data[100:])
    shapes = []
    while header := stream.read(8):
        content = stream.read(struct.unpack(">ii", header)[1] * 2)
        if struct.unpack_from("<i", content)[0] != POLYGON:
            raise ValueError("The boundary file must contain only polygons.")
        parts_count, points_count = struct.unpack_from("<ii", content, 36)
        parts = [*struct.unpack_from(f"<{parts_count}i", content, 44), points_count]
        start = 44 + 4 * parts_count
        points = [struct.unpack_from("<dd", content, start + 16 * i) for i in range(points_count)]
        shapes.append([points[a:b] for a, b in zip(parts, parts[1:])])
    return shapes


def path(points: list[tuple[int, int]], closed: bool) -> str:
    (x, y), rest = points[0], points[1:]
    steps = []
    for next_x, next_y in rest:
        steps.append(f"{next_x - x} {next_y - y}")
        x, y = next_x, next_y
    return f"M{points[0][0]} {points[0][1]}l{' '.join(steps)}{'z' if closed else ''}"


def outline(rings: list[list[tuple[int, int]]]) -> str:
    """The border of the whole area: every edge used an odd number of times.

    Neighbours use a shared edge twice. Rounding can fold a narrow inlet onto a
    border edge, which then counts three times and is still part of the border.
    """
    edges = Counter(tuple(sorted((a, b))) for ring in rings for a, b in zip(ring, ring[1:] + ring[:1]))
    neighbours = defaultdict(list)
    for (a, b), uses in sorted(edges.items()):
        if uses % 2:
            neighbours[a].append(b)
            neighbours[b].append(a)
    lines = []
    for start in sorted(neighbours):
        while neighbours[start]:
            line = [start]
            while neighbours[line[-1]]:
                here = line[-1]
                there = neighbours[here].pop()
                neighbours[there].remove(here)
                line.append(there)
            lines.append(path(line, closed=False))
    return "".join(lines)


def build_map(shapes: dict[str, list[list[tuple[float, float]]]]) -> dict:
    """Project to a flat grid. Neighbours round to the same points, so no gaps open."""
    every = [point for rings in shapes.values() for ring in rings for point in ring]
    west, east = min(x for x, _ in every), max(x for x, _ in every)
    south, north = min(y for _, y in every), max(y for _, y in every)
    shrink = math.cos(math.radians((south + north) / 2))
    scale = HEIGHT / (north - south)

    def project(ring):
        points = []
        for lon, lat in ring:
            point = (round((lon - west) * shrink * scale), round((north - lat) * scale))
            if not points or point != points[-1]:
                points.append(point)
        # The file repeats the first point to close a ring; "z" does that here.
        return points[:-1] if len(points) > 1 and points[0] == points[-1] else points

    projected = {
        fips: [r for r in map(project, rings) if len(r) > 2] for fips, rings in sorted(shapes.items())
    }
    collapsed = [fips for fips, rings in projected.items() if not rings]
    if collapsed:
        raise ValueError(f"Towns too small for the map grid: {', '.join(collapsed)}")
    return {
        "width": math.ceil((east - west) * shrink * scale),
        "height": HEIGHT,
        "outline": outline([ring for rings in projected.values() for ring in rings]),
        "towns": {
            fips: "".join(path(ring, closed=True) for ring in rings) for fips, rings in projected.items()
        },
    }


def read_boundaries(source: Path, wanted: set[str]) -> dict[str, list]:
    with zipfile.ZipFile(source) as archive:
        names = {Path(name).suffix: name for name in archive.namelist()}
        ids = read_dbf(archive.read(names[".dbf"]), "GEOID")
        shapes = read_shp(archive.read(names[".shp"]))
    found = {fips: rings for fips, rings in zip(ids, shapes, strict=True) if fips in wanted}
    if missing := sorted(wanted - found.keys()):
        raise ValueError(f"No boundary for {len(missing)} towns, including {missing[:5]}.")
    return found


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--boundaries", required=True, type=Path, help="Census cartographic zip")
    parser.add_argument("--catalog", required=True, type=Path, help="town-catalog.json")
    parser.add_argument("--output", required=True, type=Path, help="town-map.json")
    args = parser.parse_args()

    locations = json.loads(args.catalog.read_text(encoding="utf-8"))["locations"]
    data = build_map(read_boundaries(args.boundaries, {town["fips"] for town in locations}))
    args.output.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Mapped {len(data['towns'])} towns into {args.output.stat().st_size:,} bytes.")


if __name__ == "__main__":
    main()
