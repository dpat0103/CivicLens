import struct
import zipfile

import pytest

from ingestion.export_town_map import build_map, read_boundaries


def square(west: float) -> list[tuple[float, float]]:
    return [(west, 40.0), (west, 41.0), (west + 1, 41.0), (west + 1, 40.0), (west, 40.0)]


def boundary_zip(path, towns: dict[str, list]) -> None:
    """A minimal shapefile: the reader only needs polygon records and a GEOID column."""
    shp = b"\0" * 100
    for number, ring in enumerate(towns.values(), start=1):
        content = struct.pack("<i4dii", 5, 0, 0, 0, 0, 1, len(ring)) + struct.pack("<i", 0)
        content += b"".join(struct.pack("<dd", *point) for point in ring)
        shp += struct.pack(">ii", number, len(content) // 2) + content
    header = struct.pack("<4xIHH20x", len(towns), 65, 11)
    field = struct.pack("<11sc4xB15x", b"GEOID", b"C", 10)
    dbf = header + field + b"\r" + b"".join(b" " + fips.encode() for fips in towns)
    with zipfile.ZipFile(path, "w") as archive:
        archive.writestr("towns.shp", shp)
        archive.writestr("towns.dbf", dbf)


def test_reads_wanted_towns_by_geoid(tmp_path):
    source = tmp_path / "towns.zip"
    boundary_zip(source, {"3400000001": square(-75), "3400000000": square(-74)})

    assert read_boundaries(source, {"3400000001"}) == {"3400000001": [square(-75)]}


def test_a_town_without_a_boundary_stops_the_export(tmp_path):
    source = tmp_path / "towns.zip"
    boundary_zip(source, {"3400000001": square(-75)})

    with pytest.raises(ValueError, match="3400000002"):
        read_boundaries(source, {"3400000001", "3400000002"})


def test_neighbours_share_an_edge_that_is_not_part_of_the_outline():
    data = build_map({"a": [square(-75)], "b": [square(-74)]})

    assert data["height"] == 1200
    assert set(data["towns"]) == {"a", "b"}
    assert all(path.startswith("M") and path.endswith("z") for path in data["towns"].values())
    # The pair has seven distinct edges: one shared, six around the outside.
    outline = data["outline"]
    steps = sum(len(line.split("l")[1].split()) // 2 for line in outline.split("M")[1:])
    assert steps == 6


def outline_edges(data: dict) -> int:
    lines = data["outline"].split("M")[1:]
    return sum(len(line.split("l")[1].split()) // 2 for line in lines)


def test_an_edge_folded_back_by_rounding_stays_in_the_outline():
    # An inlet narrower than the grid retraces the western edge twice more.
    ring = [(-75, 40), (-75, 41), (-75, 40), (-75, 41), (-74, 41), (-74, 40), (-75, 40)]

    assert outline_edges(build_map({"a": [ring]})) == 4


def test_a_town_too_small_for_the_grid_stops_the_export():
    speck = [(-75, 40), (-75, 40.00001), (-74.99999, 40), (-75, 40)]

    with pytest.raises(ValueError, match="speck"):
        build_map({"big": [square(-74)], "speck": [speck]})
