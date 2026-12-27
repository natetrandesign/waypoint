// Land is real geometry, not a texture, so coastlines stay crisp when the chase camera is close.
import earcut from 'earcut'
import { feature, mesh } from 'topojson-client'
import type { FeatureCollection, MultiLineString, MultiPolygon, Polygon } from 'geojson'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { BufferAttribute, BufferGeometry } from 'three'
import world50 from 'world-atlas/countries-50m.json'
import { hash01, toUnit } from '../geo/math'
import { type Palette, oklchToSrgb } from './palette'

// Layers sit a hair apart. The gaps are tiny on purpose: the chase camera gets close enough that a
// large gap would make the land look like it floats above the sea.
const LAND_RADIUS = 1.0003
const LINE_RADIUS = 1.0005
/** Longest triangle edge in degrees before it is split, so flat triangles follow the curve of the globe. */
const MAX_EDGE_DEG = 1.5

type P2 = readonly [number, number]

function subdivide(a: P2, b: P2, c: P2, out: number[]): void {
  const ab = Math.hypot(a[0] - b[0], a[1] - b[1])
  const bc = Math.hypot(b[0] - c[0], b[1] - c[1])
  const ca = Math.hypot(c[0] - a[0], c[1] - a[1])
  const longest = Math.max(ab, bc, ca)
  if (longest <= MAX_EDGE_DEG) {
    out.push(a[0], a[1], b[0], b[1], c[0], c[1])
    return
  }
  // Always split the longest edge at its midpoint. The neighbouring triangle sees the same edge and
  // splits it at the same point, so no cracks open between them.
  if (longest === ab) {
    const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    subdivide(a, m, c, out)
    subdivide(m, b, c, out)
  } else if (longest === bc) {
    const m: P2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]
    subdivide(a, b, m, out)
    subdivide(a, m, c, out)
  } else {
    const m: P2 = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]
    subdivide(a, b, m, out)
    subdivide(m, b, c, out)
  }
}

/**
 * An outline that crosses the date line jumps from 180 to -180. Left alone, that jump becomes a strip of land right
 * round the globe, so the longitudes are carried on past 180 instead. A ring that goes round a pole never comes back
 * to where it started, and is left as it is.
 */
function acrossDateLine(ring: number[][]): number[][] {
  let turn = 0
  const carried = ring.map(([lon, lat], i) => {
    const step = i > 0 ? lon - ring[i - 1][0] : 0
    if (step > 180) turn -= 360
    else if (step < -180) turn += 360
    return [lon + turn, lat]
  })
  return turn === 0 ? carried : ring
}

export function triangulatePolygon(rings: number[][][], out: number[]): void {
  const flat: number[] = []
  const holes: number[] = []
  rings.map(acrossDateLine).forEach((ring, i) => {
    if (i > 0) holes.push(flat.length / 2)
    // GeoJSON rings repeat the first point at the end. earcut wants it once.
    for (let j = 0; j < ring.length - 1; j++) flat.push(ring[j][0], ring[j][1])
  })
  const idx = earcut(flat, holes, 2)
  for (let i = 0; i < idx.length; i += 3) {
    const p = (k: number): P2 => [flat[idx[k] * 2], flat[idx[k] * 2 + 1]]
    subdivide(p(i), p(i + 1), p(i + 2), out)
  }
}

export interface GlobeGeometry {
  land: BufferGeometry
  borders: BufferGeometry
  coast: BufferGeometry
}

let cached: GlobeGeometry | null = null

export function buildGlobeGeometry(): GlobeGeometry {
  if (cached) return cached
  const topo = world50 as unknown as Topology
  const countriesObject = topo.objects.countries as GeometryCollection<{ name: string }>
  const countries = feature(topo, countriesObject) as FeatureCollection<Polygon | MultiPolygon, { name: string }>

  const positions: number[] = []
  const seeds: number[] = []
  countries.features.forEach((f, index) => {
    const lonLat: number[] = []
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    for (const rings of polys) triangulatePolygon(rings, lonLat)
    const seed = hash01(index * 7919 + 13)
    for (let i = 0; i < lonLat.length; i += 2) {
      const u = toUnit(lonLat[i + 1], lonLat[i])
      positions.push(u[0] * LAND_RADIUS, u[1] * LAND_RADIUS, u[2] * LAND_RADIUS)
      seeds.push(seed)
    }
  })
  const land = new BufferGeometry()
  land.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  land.setAttribute('seed', new BufferAttribute(new Float32Array(seeds), 1))

  const lines = (m: MultiLineString): BufferGeometry => {
    const pts: number[] = []
    for (const line of m.coordinates) {
      for (let i = 0; i < line.length - 1; i++) {
        const [lon0, lat0] = line[i]
        const [lon1, lat1] = line[i + 1]
        // Skip the artificial seams where the data was cut at the antimeridian and the south pole.
        if (Math.abs(lon0) > 179.99 && Math.abs(lon1) > 179.99) continue
        if (lat0 < -89.9 && lat1 < -89.9) continue
        const a = toUnit(lat0, lon0)
        const b = toUnit(lat1, lon1)
        pts.push(a[0] * LINE_RADIUS, a[1] * LINE_RADIUS, a[2] * LINE_RADIUS)
        pts.push(b[0] * LINE_RADIUS, b[1] * LINE_RADIUS, b[2] * LINE_RADIUS)
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3))
    return g
  }

  cached = {
    land,
    borders: lines(mesh(topo, countriesObject, (a, b) => a !== b)),
    coast: lines(mesh(topo, countriesObject, (a, b) => a === b)),
  }
  return cached
}

/** The land for one stage. The shape is shared, the colours are not, since two stages can show it in different light. */
export function ownLand(shared: BufferGeometry): BufferGeometry {
  const land = new BufferGeometry()
  land.setAttribute('position', shared.getAttribute('position'))
  land.setAttribute('seed', shared.getAttribute('seed'))
  land.setAttribute('color', new BufferAttribute(new Float32Array(shared.getAttribute('position').count * 3), 3))
  return land
}

/** Give each country its own slightly different green so the map reads as illustrated, not flat. */
export function colorizeLand(land: BufferGeometry, palette: Palette): void {
  const seed = land.getAttribute('seed') as BufferAttribute
  const color = land.getAttribute('color') as BufferAttribute
  const cache = new Map<number, [number, number, number]>()
  for (let i = 0; i < seed.count; i++) {
    const s = seed.getX(i)
    let rgb = cache.get(s)
    if (!rgb) {
      const [l, c, h] = palette.land
      const dl = (hash01(Math.round(s * 1e6)) - 0.5) * 2 * palette.landSpread[0]
      const dh = (s - 0.5) * 2 * palette.landSpread[1]
      // Vertex colours are read as linear by three, so convert from sRGB.
      const srgb = oklchToSrgb([l + dl, c, h + dh])
      rgb = srgb.map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))) as [number, number, number]
      cache.set(s, rgb)
    }
    color.setXYZ(i, rgb[0], rgb[1], rgb[2])
  }
  color.needsUpdate = true
}
