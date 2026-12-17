"""Where each of SCB's DeSO areas lies, as src/data/desoPoints.json, for the Värmekarta on the map page.

Data: SCB, DeSO 2025 (open geodata). Download it from SCB
(https://www.scb.se/vara-tjanster/oppna-data/oppna-geodata/deso--demografiska-statistikomraden/),
as GeoPackage (.gpkg, or the .zip it comes in) or GeoJSON, and run:

    python3 scripts/omraden/deso_points.py DeSO_2025.gpkg [befolkning_1km_2025.csv]

or fetch it as GeoJSON from SCB's map server in pages of 1 000 (stat:DeSO_2025, startIndex 0 to
6000, outputFormat=application/json), join the pages' features into one file, and give that.

A file of points (population-weighted centre points) is used as it is. A file of areas gives
each area's middle, of its largest part when it is in several (an island and the mainland).
With SCB's population per square kilometre as well (befolkning_1km_2025 from the same map server,
as CSV with rutid_scb and beftotalt), an area larger than three square kilometres is placed where
its people live instead: a large area in the countryside has its crimes in its village, not in
the forest in its middle.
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


def inside(x: float, y: float, rings) -> bool:
    """Whether a point is in a polygon (its outer ring, not in a hole): ray casting."""
    hit = False
    for ring in rings:
        j = len(ring) - 1
        for i in range(len(ring)):
            (xi, yi), (xj, yj) = ring[i], ring[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                hit = not hit
            j = i
    return hit


def thin(ring, most: int = 400):
    """Every n-th corner, at most `most`: plenty for squares of a kilometre."""
    step = max(1, len(ring) // most)
    return ring[::step]


def read_population(path: Path) -> dict[tuple[int, int], tuple[float, float, int]]:
    """SCB's population per square kilometre (befolkning_1km, as CSV with rutid_scb and beftotalt):
    each square's middle in SWEREF 99 TM and its people, by the square's kilometre."""
    squares = {}
    with io.open(path, encoding='utf-8') as f:
        head = f.readline().strip().split(',')
        at, people = head.index('rutid_scb'), head.index('beftotalt')
        for line in f:
            cells = line.strip().split(',')
            rid, n = cells[at], int(cells[people] or 0)
            if n <= 0 or len(rid) != 13:
                continue
            e, north = int(rid[:6]), int(rid[6:])
            squares[(e // 1000, north // 1000)] = (e + 500.0, north + 500.0, n)
    return squares


# A small area is drawn by its middle: a square kilometre says too little inside a few blocks
SMALL_M2 = 3_000_000


def where_people_live(shapes, squares) -> tuple[float, float] | None:
    """The middle of the area weighted by where its people live, from the squares whose middle is
    in it; None when it is small, has no squares, or is not in SWEREF 99 TM."""
    polygons = [rings for kind, rings in shapes if kind == 'polygon' and rings]
    if not polygons or abs(polygons[0][0][0][0]) <= 180:
        return None
    if sum(ring_centroid(rings[0])[0] for rings in polygons) < SMALL_M2:
        return None
    sx = sy = total = 0.0
    for rings in polygons:
        xs = [x for x, _ in rings[0]]
        ys = [y for _, y in rings[0]]
        thinned = [thin(r) for r in rings]
        for ke in range(int(min(xs)) // 1000, int(max(xs)) // 1000 + 1):
            for kn in range(int(min(ys)) // 1000, int(max(ys)) // 1000 + 1):
                square = squares.get((ke, kn))
                if square and inside(square[0], square[1], thinned):
                    sx += square[0] * square[2]
                    sy += square[1] * square[2]
                    total += square[2]
    return (sx / total, sy / total) if total else None


def to_wgs(x: float, y: float) -> tuple[float, float]:
    """(lat, lng) from a point in SWEREF 99 TM (x easting, y northing) or already in degrees."""
    if abs(x) <= 180 and abs(y) <= 90:
        return y, x
    return sweref_to_wgs(y, x)


def from_gpkg(path: Path) -> dict:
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
                out[str(r[code_at])] = shapes
    return out


def geojson_shapes(geometry):
    kind, c = geometry['type'], geometry['coordinates']
    if kind == 'Point':
        return [('point', tuple(c[:2]))]
    polygons = [c] if kind == 'Polygon' else c
    return [('polygon', [[tuple(p[:2]) for p in ring] for ring in poly]) for poly in polygons]


def from_geojson(data: dict) -> dict:
    out = {}
    for feature in data.get('features', []):
        props = feature.get('properties') or {}
        code = next((str(v) for v in props.values() if DESO.match(str(v))), None)
        if code and feature.get('geometry'):
            out[code] = geojson_shapes(feature['geometry'])
    return out


def read(path: Path) -> dict:
    """Each DeSO code's shapes, as the file has them."""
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
    areas = read(Path(sys.argv[1]))
    squares = read_population(Path(sys.argv[2])) if len(sys.argv) > 2 else {}
    points, weighted = {}, 0
    for code, shapes in areas.items():
        lived = where_people_live(shapes, squares) if squares else None
        weighted += lived is not None
        points[code] = to_wgs(*(lived or middle(shapes)))
    if squares:
        print(f'{weighted} områden placerade där folk bor, resten i sin mitt')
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
