"""Where each of SCB's DeSO areas lies, as src/data/desoPoints.json, for the Värmekarta on the map page.

Data: SCB, DeSO 2025 (open geodata). Download it from SCB
(https://www.scb.se/vara-tjanster/oppna-data/oppna-geodata/deso--demografiska-statistikomraden/),
as GeoPackage (.gpkg, or the .zip it comes in) or GeoJSON, and run:

    python3 scripts/omraden/deso_points.py DeSO_2025.gpkg

or fetch it as GeoJSON from SCB's map server in pages of 1 000 (stat:DeSO_2025, startIndex 0 to
6000, outputFormat=application/json), join the pages' features into one file, and give that.

A file of points (population-weighted centre points) is used as it is; a file of areas gives
each area's middle, of its largest part when it is in several (an island and the mainland).
SWEREF 99 TM (SCB's own) and WGS 84 are both understood. No packages needed.

Output: {"0180C4040": [59.3293, 18.0686], ...}, four decimals (about ten metres).
"""
import io
import json
import math
import re
import sqlite3
import struct
import sys
import tempfile
import zipfile
from pathlib import Path

DESO = re.compile(r'^\d{4}[A-C]\d{4}$')


def sweref_to_wgs(n: float, e: float) -> tuple[float, float]:
    """SWEREF 99 TM (northing, easting) to latitude and longitude, Lantmäteriet's formulas."""
    a, f, lon0, k0, fe = 6378137.0, 1 / 298.257222101, 15.0, 0.9996, 500000.0
    e2 = f * (2 - f)
    m = f / (2 - f)
    a_roof = a / (1 + m) * (1 + m * m / 4 + m ** 4 / 64)
    d = [m / 2 - 2 * m * m / 3 + 37 * m ** 3 / 96 - m ** 4 / 360,
         m * m / 48 + m ** 3 / 15 - 437 * m ** 4 / 1440,
         17 * m ** 3 / 480 - 37 * m ** 4 / 840,
         4397 * m ** 4 / 161280]
    A = e2 + e2 ** 2 + e2 ** 3 + e2 ** 4
    B = -(7 * e2 ** 2 + 17 * e2 ** 3 + 30 * e2 ** 4) / 6
    C = (224 * e2 ** 3 + 889 * e2 ** 4) / 120
    D = -(4279 * e2 ** 4) / 1260
    xi = n / (k0 * a_roof)
    eta = (e - fe) / (k0 * a_roof)
    xp = xi - sum(d[i] * math.sin(2 * (i + 1) * xi) * math.cosh(2 * (i + 1) * eta) for i in range(4))
    ep = eta - sum(d[i] * math.cos(2 * (i + 1) * xi) * math.sinh(2 * (i + 1) * eta) for i in range(4))
    phi = math.asin(math.sin(xp) / math.cosh(ep))
    dl = math.atan(math.sinh(ep) / math.cos(xp))
    s = math.sin(phi) ** 2
    lat = phi + math.sin(phi) * math.cos(phi) * (A + B * s + C * s * s + D * s ** 3)
    return math.degrees(lat), lon0 + math.degrees(dl)


def wkb_shapes(buf: bytes, at: int = 0):
    """(kind, rings or point, next offset) for WKB: points, polygons and their multi forms."""
    order = '<' if buf[at] == 1 else '>'
    raw = struct.unpack_from(order + 'I', buf, at + 1)[0]
    if raw & 0xE0000000:  # EWKB: Z and M as flags
        kind, dims = raw & 0xFF, 2 + bool(raw & 0x80000000) + bool(raw & 0x40000000)
    else:  # ISO: 1003 is a polygon with Z, 2003 with M, 3003 with both
        kind, dims = raw % 1000, 2 + {0: 0, 1: 1, 2: 1, 3: 2}[raw // 1000]
    at += 5
    if kind == 1:
        x, y = struct.unpack_from(order + 'dd', buf, at)
        return [('point', (x, y))], at + 8 * dims
    if kind == 3:
        rings = []
        (count,) = struct.unpack_from(order + 'I', buf, at)
        at += 4
        for _ in range(count):
            (points,) = struct.unpack_from(order + 'I', buf, at)
            at += 4
            ring = [struct.unpack_from(order + 'dd', buf, at + i * 8 * dims) for i in range(points)]
            at += points * 8 * dims
            rings.append(ring)
        return [('polygon', rings)], at
    if kind in (4, 6, 7):
        (count,) = struct.unpack_from(order + 'I', buf, at)
        at += 4
        out = []
        for _ in range(count):
            parts, at = wkb_shapes(buf, at)
            out += parts
        return out, at
    raise ValueError(f'Okänd geometri {kind}')


def gpkg_wkb(blob: bytes) -> bytes:
    """The WKB inside a GeoPackage geometry, after its header."""
    if blob[:2] != b'GP':
        return blob
    flags = blob[3]
    envelope = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[(flags >> 1) & 7]
    return blob[8 + envelope:]


def ring_centroid(ring) -> tuple[float, float, float]:
    """Area and middle of a ring (shoelace formula)."""
    area = cx = cy = 0.0
    x0, y0 = ring[0]
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        # Relative to the first point, so large coordinates keep their precision
        x1, y1, x2, y2 = x1 - x0, y1 - y0, x2 - x0, y2 - y0
        c = x1 * y2 - x2 * y1
        area += c
        cx += (x1 + x2) * c
        cy += (y1 + y2) * c
    if abs(area) < 1e-12:
        xs, ys = zip(*ring)
        return 0.0, sum(xs) / len(xs), sum(ys) / len(ys)
    return abs(area) / 2, cx / (3 * area) + x0, cy / (3 * area) + y0


def middle(shapes) -> tuple[float, float]:
    """The point, or the middle of the largest polygon's outer ring."""
    for kind, value in shapes:
        if kind == 'point':
            return value
    best = max((ring_centroid(rings[0]) for kind, rings in shapes if kind == 'polygon' and rings), key=lambda c: c[0])
    return best[1], best[2]


def to_wgs(x: float, y: float) -> tuple[float, float]:
    """(lat, lng) from a point in SWEREF 99 TM (x easting, y northing) or already in degrees."""
    if abs(x) <= 180 and abs(y) <= 90:
        return y, x
    return sweref_to_wgs(y, x)


def from_gpkg(path: Path) -> dict[str, tuple[float, float]]:
    db = sqlite3.connect(path)
    out = {}
    for (table, column) in db.execute('SELECT table_name, column_name FROM gpkg_geometry_columns'):
        names = [r[1] for r in db.execute(f'PRAGMA table_info("{table}")')]
        rows = db.execute(f'SELECT * FROM "{table}"').fetchall()
        code_at = next((i for i, n in enumerate(names) if rows and sum(bool(DESO.match(str(r[i]))) for r in rows[:50]) > 25), None)
        if code_at is None:
            continue
        geom_at = names.index(column)
        for r in rows:
            if DESO.match(str(r[code_at])) and r[geom_at]:
                shapes, _ = wkb_shapes(gpkg_wkb(bytes(r[geom_at])))
                out[str(r[code_at])] = to_wgs(*middle(shapes))
    return out


def geojson_middle(geometry) -> tuple[float, float]:
    kind, c = geometry['type'], geometry['coordinates']
    if kind == 'Point':
        return tuple(c[:2])
    polygons = [c] if kind == 'Polygon' else c
    best = max((ring_centroid([tuple(p[:2]) for p in poly[0]]) for poly in polygons), key=lambda r: r[0])
    return best[1], best[2]


def from_geojson(data: dict) -> dict[str, tuple[float, float]]:
    out = {}
    for feature in data.get('features', []):
        props = feature.get('properties') or {}
        code = next((str(v) for v in props.values() if DESO.match(str(v))), None)
        if code and feature.get('geometry'):
            out[code] = to_wgs(*geojson_middle(feature['geometry']))
    return out


def read(path: Path) -> dict[str, tuple[float, float]]:
    if path.suffix.lower() == '.zip':
        with zipfile.ZipFile(path) as z:
            name = next(n for n in z.namelist() if n.lower().endswith(('.gpkg', '.geojson', '.json')))
            with tempfile.TemporaryDirectory() as tmp:
                inner = Path(tmp) / Path(name).name
                inner.write_bytes(z.read(name))
                return read(inner)
    if path.suffix.lower() == '.gpkg':
        return from_gpkg(path)
    return from_geojson(json.load(io.open(path, encoding='utf-8')))


def main():
    points = read(Path(sys.argv[1]))
    # Sweden lies within these; anything outside is a mistake in the file or its projection
    bad = [c for c, (lat, lng) in points.items() if not (55 <= lat <= 69.2 and 10.5 <= lng <= 24.3)]
    if bad or len(points) < 5000:
        sys.exit(f'{len(points)} områden, {len(bad)} utanför Sverige (till exempel {bad[:3]}). Fel fil?')
    out = Path(__file__).resolve().parents[2] / 'src' / 'data' / 'desoPoints.json'
    data = {c: [round(lat, 4), round(lng, 4)] for c, (lat, lng) in sorted(points.items())}
    out.write_text(json.dumps(data, separators=(',', ':')) + '\n', encoding='utf-8')
    print(f'{len(data)} DeSO -> {out}')


if __name__ == '__main__':
    main()
