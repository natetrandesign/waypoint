"""Builds the map detail the globe draws on top of the country shapes.

Reads raw open data from data-src/ (not committed, see README for the sources) and writes:

  public/detail/elevation.jpg   grayscale height map, 4096 x 2048
  public/detail/landcover.jpg   R = forest, G = dry land, B = ice, 2048 x 1024
  public/detail/lines.json      roads, rivers, state lines and lake outlines as quantised polylines

Run with:  python3 -I scripts/build_map_detail.py
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data-src"
OUT = ROOT / "public" / "detail"

# Coordinates are stored as integers in thousandths of a degree, about 110 m.
QUANT = 1000
SEA_LEVEL = 24  # value of the ocean in the source height map


def require(name: str) -> Path:
    path = SRC / name
    if not path.exists():
        raise FileNotFoundError(f"Missing source file {path}. See the README section on map data.")
    return path


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def build_elevation() -> None:
    img = Image.open(require("elev_bump_4k.jpg")).convert("L")
    if img.size != (4096, 2048):
        raise ValueError(f"Unexpected height map size {img.size}")
    h = np.asarray(img).astype(np.float32)
    # Stretch so sea level is 0 and the highest ground is 255, then soften the JPEG blocks a touch.
    h = np.clip((h - SEA_LEVEL) / (255.0 - SEA_LEVEL), 0.0, 1.0) * 255.0
    out = Image.fromarray(h.astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(0.8))
    out.save(OUT / "elevation.jpg", quality=90)


def build_landcover() -> None:
    img = Image.open(require("earth-blue-marble.jpg")).convert("RGB").resize((2048, 1024), Image.LANCZOS)
    rgb = np.asarray(img).astype(np.float32) / 255.0
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    ice = smoothstep(0.72, 0.9, np.minimum(np.minimum(r, g), b))
    forest = smoothstep(0.035, 0.07, g - (r + b) / 2.0) * (1.0 - ice)
    dry = smoothstep(0.18, 0.32, r - b) * (1.0 - ice) * (1.0 - forest)
    packed = np.stack([forest, dry, ice], axis=-1)
    out = Image.fromarray((packed * 255.0).astype(np.uint8), "RGB").filter(ImageFilter.GaussianBlur(1.2))
    # subsampling=0 keeps the three masks from bleeding into each other.
    out.save(OUT / "landcover.jpg", quality=86, subsampling=0)


def simplify(points: list[tuple[float, float]], tolerance: float) -> list[tuple[float, float]]:
    """Douglas-Peucker, iterative so long roads do not hit the recursion limit."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        first, last = stack.pop()
        ax, ay = points[first]
        bx, by = points[last]
        dx, dy = bx - ax, by - ay
        norm = (dx * dx + dy * dy) ** 0.5
        worst, index = 0.0, -1
        for i in range(first + 1, last):
            px, py = points[i]
            d = abs(dy * (px - ax) - dx * (py - ay)) / norm if norm > 0 else ((px - ax) ** 2 + (py - ay) ** 2) ** 0.5
            if d > worst:
                worst, index = d, i
        if worst > tolerance and index > 0:
            keep[index] = True
            stack.append((first, index))
            stack.append((index, last))
    return [p for p, k in zip(points, keep) if k]


def quantise(points: list[tuple[float, float]]) -> list[int]:
    flat: list[int] = []
    last = None
    for lon, lat in points:
        q = (round(lon * QUANT), round(lat * QUANT))
        if q != last:
            flat.extend(q)
            last = q
    return flat


def line_parts(geometry: dict) -> list[list[tuple[float, float]]]:
    kind = geometry["type"]
    if kind == "LineString":
        return [geometry["coordinates"]]
    if kind == "MultiLineString":
        return geometry["coordinates"]
    if kind == "Polygon":
        return geometry["coordinates"]
    if kind == "MultiPolygon":
        return [ring for poly in geometry["coordinates"] for ring in poly]
    raise ValueError(f"Unsupported geometry type {kind}")


def collect(name: str, tolerance: float, keep) -> list[list[int]]:
    features = json.loads(require(name).read_text())["features"]
    lines: list[list[int]] = []
    for f in features:
        if f["geometry"] is None or not keep(f["properties"]):
            continue
        for part in line_parts(f["geometry"]):
            flat = quantise(simplify([(p[0], p[1]) for p in part], tolerance))
            if len(flat) >= 4:
                lines.append(flat)
    return lines


def collect_lakes() -> list[list[list[int]]]:
    """Lakes keep their polygon structure (outer ring then holes) so they can be filled."""
    features = json.loads(require("ne_50m_lakes.geojson").read_text())["features"]
    lakes: list[list[list[int]]] = []
    for f in features:
        g = f["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        for rings in polys:
            out = [quantise(simplify([(p[0], p[1]) for p in ring], 0.01)) for ring in rings]
            if len(out[0]) >= 8:
                lakes.append([ring for ring in out if len(ring) >= 8])
    return lakes


def build_lines() -> None:
    def is_main_road(p: dict) -> bool:
        if "Ferry" in (p.get("type") or ""):
            return False
        return p.get("type") in ("Major Highway", "Beltway") or (p.get("scalerank") or 99) <= 5

    data = {
        "quant": QUANT,
        "roads": collect("ne_10m_roads.geojson", 0.02, is_main_road),
        "rivers": collect("ne_50m_rivers_lake_centerlines.geojson", 0.015, lambda p: True),
        "states": collect("ne_50m_admin_1_states_provinces_lines.geojson", 0.02, lambda p: True),
        "lakes": collect_lakes(),
    }
    (OUT / "lines.json").write_text(json.dumps(data, separators=(",", ":")))
    for key in ("roads", "rivers", "states"):
        print(f"{key}: {len(data[key])} lines, {sum(len(l) for l in data[key]) // 2} points")
    print(f"lakes: {len(data['lakes'])} polygons")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    build_elevation()
    build_landcover()
    build_lines()
    for path in sorted(OUT.iterdir()):
        print(f"{path.name}: {path.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
