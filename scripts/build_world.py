"""Builds the satellite world the film flies over.

Reads NASA Blue Marble imagery from data-src/ (not committed, see README) and writes public/world/:

  land.jpg, form.jpg     the whole globe at 4096 x 2048, for wide shots
  height.jpg             ground height, 4096 x 2048, which shapes the mesh and carries the route
  clouds.jpg             cloud cover, 4096 x 2048, made here from noise carried along by a swirling wind
  l/<x>-<y>.jpg          land colour in 15 degree tiles at full detail, about 1.85 km a pixel
  f/<x>-<y>.jpg          form in the same tiles

"Form" packs three measurements in one picture: R and G are the slope of the ground to the east and to the
north, B is the water. 128 is the shoreline, above it is land, and below it the sea gets deeper toward 0.
Land colour is carried a little way out past the coast, so the shoreline can be cut sharp at any zoom.

Run with:  python3 -I scripts/build_world.py
"""

import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data-src"
OUT = ROOT / "public" / "world"

W, H = 21600, 10800
TILE = 900  # 15 degrees
GUTTER = 8  # neighbouring pixels kept round each tile, so blending at its edge has something to read
PAD = 40  # wider working margin, so blurs and distances agree from tile to tile
FINE = 3  # the coast is drawn at this many times the detail, then measured
BASE = (4096, 2048)
TOP_METRES = 6400.0
DEEP_METRES = 8000.0
SLOPE_SOFT = 0.15


def require(path: Path) -> Path:
    if not path.exists():
        raise FileNotFoundError(f"Missing source file {path}. See the README section on map data.")
    return path


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def decode_arcs(topo: dict) -> list[np.ndarray]:
    scale, move = np.array(topo["transform"]["scale"]), np.array(topo["transform"]["translate"])
    return [np.cumsum(np.array(arc), axis=0) * scale + move for arc in topo["arcs"]]


def carried(ring: np.ndarray) -> np.ndarray:
    """A ring that crosses the date line jumps from 180 to -180. Its longitudes are carried on past 180 instead.
    Antarctica goes all the way round and never comes back, so it is closed along the pole."""
    lon = np.degrees(np.unwrap(np.radians(ring[:, 0])))
    out = np.column_stack([lon, ring[:, 1]])
    if abs(lon[-1] - lon[0]) > 180:
        pole = -90.0 if ring[:, 1].mean() < 0 else 90.0
        out = np.concatenate([out, [[lon[-1], pole], [lon[0], pole]]])
    return out


def land_rings() -> list[np.ndarray]:
    """Every coastline ring of the 10 m land shapes, as longitude and latitude."""
    topo = json.loads(require(ROOT / "node_modules/world-atlas/land-10m.json").read_text())
    arcs = decode_arcs(topo)
    rings = []
    for g in topo["objects"]["land"]["geometries"]:
        polygons = [g["arcs"]] if g["type"] == "Polygon" else g["arcs"]
        for polygon in polygons:
            for ring in polygon:
                parts = [arcs[i] if i >= 0 else arcs[~i][::-1] for i in ring]
                rings.append(carried(np.concatenate([parts[0]] + [p[1:] for p in parts[1:]])))
    return rings


def lake_rings() -> list[np.ndarray]:
    rings = []
    for f in json.loads(require(SRC / "ne_50m_lakes.geojson").read_text())["features"]:
        g = f["geometry"]
        for polygon in [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]:
            rings += [np.array(ring)[:, :2] for ring in polygon]
    return rings


LAND: list[np.ndarray] = []
LAKES: list[np.ndarray] = []
PICTURES: dict[str, np.ndarray] = {}


def start_worker(folder: str) -> None:
    global LAND, LAKES
    LAND, LAKES = land_rings(), lake_rings()
    for name in ("land", "elev", "bath"):
        PICTURES[name] = np.load(f"{folder}/{name}.npy", mmap_mode="r")


def window(name: str, x0: int, y0: int, size: int) -> np.ndarray:
    """A square of a source picture. It wraps round the globe sideways and stops at the poles."""
    xs = np.arange(x0, x0 + size) % W
    ys = np.clip(np.arange(y0, y0 + size), 0, H - 1)
    return np.asarray(PICTURES[name][ys[:, None], xs[None, :]])


def paint(rings: list[np.ndarray], x0: int, y0: int, size: int) -> np.ndarray:
    """Even-odd fill of the rings that touch the window. Holes flip back, so islands in lakes stay land."""
    lon0, lon1 = x0 / W * 360 - 180, (x0 + size) / W * 360 - 180
    lat1, lat0 = 90 - y0 / H * 180, 90 - (y0 + size) / H * 180
    mask = np.zeros((size * FINE, size * FINE), bool)
    for ring in rings:
        for turn in (-360, 0, 360):
            lon, lat = ring[:, 0] + turn, ring[:, 1]
            if lon.max() < lon0 or lon.min() > lon1 or lat.max() < lat0 or lat.min() > lat1:
                continue
            x = ((lon + 180) / 360 * W - x0) * FINE
            y = ((90 - lat) / 180 * H - y0) * FINE
            layer = Image.new("1", (size * FINE, size * FINE))
            ImageDraw.Draw(layer).polygon(list(zip(x.tolist(), y.tolist())), fill=1)
            mask ^= np.asarray(layer)
    return mask


def soft_height(elev: np.ndarray) -> np.ndarray:
    """Heights come in steps of 25 m. Plains are smoothed hard so the steps do not show, ranges stay crisp."""
    h = elev.astype(np.float32) / 255.0 * TOP_METRES
    calm, sharp = ndimage.gaussian_filter(h, 3.2), ndimage.gaussian_filter(h, 0.75)
    rugged = ndimage.gaussian_filter(np.abs(h - calm), 4.0)
    k = smoothstep(12.0, 60.0, rugged)
    return calm * (1 - k) + sharp * k


def build_tile(job: tuple[int, int]) -> tuple[int, int, np.ndarray, np.ndarray, np.ndarray]:
    tx, ty = job
    size = TILE + 2 * PAD
    x0, y0 = tx * TILE - PAD, ty * TILE - PAD
    ground = paint(LAND, x0, y0, size) & ~paint(LAKES, x0, y0, size)
    if ground.all() or not ground.any():
        shore = np.full((size, size), 99.0 if ground.all() else -99.0, np.float32)
    else:
        far = ndimage.distance_transform_edt(ground) - ndimage.distance_transform_edt(~ground)
        shore = (far / FINE).reshape(size, FINE, size, FINE).mean((1, 3)).astype(np.float32)

    lat = np.radians(90 - (np.arange(y0, y0 + size) + 0.5) / H * 180)[:, None]
    step = 40_030_000.0 / W
    wide = np.maximum(np.cos(lat), 0.08) * step

    high = soft_height(window("elev", x0, y0, size))
    deep = ndimage.gaussian_filter((255.0 - window("bath", x0, y0, size).astype(np.float32)) / 255.0, 1.6)
    # The sea floor is drawn with a lighter hand than the land, since it is seen through water.
    shape = np.where(shore > 0, high, high * 0.0 - deep * DEEP_METRES * 0.45)
    shape = np.where(np.abs(shore) < 2.5, high * smoothstep(-0.5, 2.5, shore), shape)
    east = np.gradient(shape, axis=1) / wide
    north = -np.gradient(shape, axis=0) / step
    fade = smoothstep(0.6, 2.4, np.abs(shore))
    pack = lambda s: 128.0 + 127.0 * (s * fade) / (np.abs(s * fade) + SLOPE_SOFT)
    water = np.where(shore >= 0, 128.0 + np.minimum(shore * 12.0, 127.0), 128.0 - np.minimum(-shore * 12.0, 18.0) - np.sqrt(np.clip(deep, 0, 1)) * 108.0 * smoothstep(0.0, 6.0, -shore))
    form = np.clip(np.stack([pack(east), pack(north), water], -1), 0, 255)

    rgb = window("land", x0, y0, size).astype(np.float32) / 255.0
    # Water in the source is blue black. It must not bleed into the beaches, so land is grown over it.
    wet = (rgb[..., 2] > rgb[..., 0] * 1.05 + 0.01) & (rgb.max(-1) < 0.2)
    good = (shore > 1.0) & ~wet
    if good.any():
        gap, (iy, ix) = ndimage.distance_transform_edt(~good, return_indices=True)
        grown = rgb[iy, ix]
        blur = np.stack([ndimage.gaussian_filter(grown[..., c], 2.0) for c in range(3)], -1)
        mix = smoothstep(0.0, 3.0, gap)[..., None]
        rgb = grown * (1 - mix) + blur * mix
        # Far out at sea nothing reads the colour, so it settles to one flat tone that costs no bytes.
        lost = smoothstep(14.0, 30.0, gap)[..., None]
        rgb = rgb * (1 - lost) + np.array([0.3, 0.32, 0.22]) * lost
    else:
        rgb[:] = (0.3, 0.32, 0.22)
    # The source is very dark. Lifting it before it is saved keeps the shadows from breaking into blocks.
    rgb = np.clip(rgb, 0, 1) ** 0.62

    cut = slice(PAD - GUTTER, PAD + TILE + GUTTER)
    Image.fromarray((rgb[cut, cut] * 255 + 0.5).astype(np.uint8)).save(OUT / "l" / f"{tx}-{ty}.jpg", quality=80, optimize=True)
    Image.fromarray((form[cut, cut] + 0.5).astype(np.uint8)).save(OUT / "f" / f"{tx}-{ty}.jpg", quality=84, subsampling=0, optimize=True)

    core = slice(PAD, PAD + TILE)
    half = lambda a: a[core, core].reshape(TILE // 2, 2, TILE // 2, 2, -1).mean((1, 3))
    return tx, ty, half(rgb), half(form), half((high * smoothstep(-0.5, 2.0, shore))[..., None])


def build_clouds() -> None:
    """Noise pushed along a swirling wind field, so it curls into fronts and streets as real weather does."""
    w, h = BASE
    lon, lat = np.meshgrid((np.arange(w) + 0.5) / w * 2 * np.pi, np.pi / 2 - (np.arange(h) + 0.5) / h * np.pi)
    point = np.stack([np.cos(lat) * np.cos(lon), np.sin(lat), np.cos(lat) * np.sin(lon)]).astype(np.float32)
    rng = np.random.default_rng(11)

    def field(p: np.ndarray, scale: float, octaves: int, seed: int, gain: float = 0.55) -> np.ndarray:
        total, amp, norm = np.zeros(p.shape[1:], np.float32), 1.0, 0.0
        grid = np.random.default_rng(seed).random((64, 64, 64), dtype=np.float32)
        for _ in range(octaves):
            total += amp * ndimage.map_coordinates(grid, p * scale + 17.0, order=1, mode="grid-wrap")
            norm += amp
            amp, scale = amp * gain, scale * 2.03
        return total / norm

    # Wind turns about a handful of storm centres, clockwise south of the equator and the other way north.
    p = point.copy()
    for _ in range(34):
        y = rng.choice([-1, 1]) * rng.uniform(0.3, 0.92)
        a = rng.uniform(0, 2 * np.pi)
        c = np.array([np.sqrt(1 - y * y) * np.cos(a), y, np.sqrt(1 - y * y) * np.sin(a)], np.float32)
        near = np.exp(-((1 - np.tensordot(c, p, 1)) / rng.uniform(0.004, 0.02)))
        angle = near * rng.uniform(0.7, 1.9) * np.sign(y)
        cross = np.stack([c[1] * p[2] - c[2] * p[1], c[2] * p[0] - c[0] * p[2], c[0] * p[1] - c[1] * p[0]])
        p = p * np.cos(angle) + cross * np.sin(angle) + c[:, None, None] * np.tensordot(c, p, 1) * (1 - np.cos(angle))
    bend = np.stack([field(p, 3.0, 3, s) - 0.5 for s in (1, 2, 3)])
    q = p + bend * 0.32
    q[1] *= 1.7
    mass, fine = field(q, 3.4, 4, 5), field(q + bend * 0.1, 16.0, 6, 6, 0.62)
    belt = 0.05 * np.cos(lat * 6.0) - 0.05 * np.exp(-((np.abs(np.degrees(lat)) - 24) / 9) ** 2)
    cover = smoothstep(0.5, 0.86, mass * 0.56 + fine * 0.58 + belt)
    Image.fromarray((np.clip(cover, 0, 1) * 255).astype(np.uint8)).save(OUT / "clouds.jpg", quality=82)


def main() -> int:
    import tempfile

    for part in ("l", "f"):
        (OUT / part).mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        for name, file in (("land", "world.200407.3x21600x10800.jpg"), ("elev", "gebco_08_rev_elev_21600x10800.jpg"), ("bath", "gebco_08_rev_bath_21600x10800.jpg")):
            img = Image.open(require(SRC / file))
            if img.size != (W, H):
                raise ValueError(f"{file} is {img.size}, expected {(W, H)}")
            np.save(f"{folder}/{name}.npy", np.asarray(img.convert("RGB" if name == "land" else "L")))
        land, form = np.zeros((H // 2, W // 2, 3), np.float32), np.zeros((H // 2, W // 2, 3), np.float32)
        high = np.zeros((H // 2, W // 2, 1), np.float32)
        jobs = [(x, y) for y in range(H // TILE) for x in range(W // TILE)]
        with ProcessPoolExecutor(8, initializer=start_worker, initargs=(folder,)) as pool:
            clouds = pool.submit(build_clouds)
            for tx, ty, a, b, c in pool.map(build_tile, jobs, chunksize=4):
                s = (slice(ty * TILE // 2, (ty + 1) * TILE // 2), slice(tx * TILE // 2, (tx + 1) * TILE // 2))
                land[s], form[s], high[s] = a, b, c
            clouds.result()

    def shrink(a: np.ndarray) -> np.ndarray:
        return np.stack([np.asarray(Image.fromarray(a[..., c]).resize(BASE, Image.Resampling.BOX)) for c in range(a.shape[-1])], -1)

    Image.fromarray((np.clip(shrink(land), 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / "land.jpg", quality=90, optimize=True)
    Image.fromarray((np.clip(shrink(form), 0, 255) + 0.5).astype(np.uint8)).save(OUT / "form.jpg", quality=96, subsampling=0, optimize=True)
    ground = ndimage.gaussian_filter(shrink(high)[..., 0], 1.1, mode=("nearest", "wrap"))
    Image.fromarray((np.clip(ground / TOP_METRES, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / "height.jpg", quality=92)

    for name in ("land.jpg", "form.jpg", "height.jpg", "clouds.jpg"):
        print(f"{name}: {(OUT / name).stat().st_size / 1024:.0f} KB")
    for part in ("l", "f"):
        files = list((OUT / part).glob("*.jpg"))
        print(f"{part}/: {len(files)} tiles, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
