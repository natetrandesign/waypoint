// Map detail that loads after the first paint: terrain height, land cover, lakes, rivers, main roads
// and state lines. Built by scripts/build_map_detail.py from Natural Earth and NASA data.
import { BufferAttribute, BufferGeometry, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, type Texture, TextureLoader } from 'three'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { toUnit } from '../geo/math'
import { triangulatePolygon } from './globe'

// Stacked a hair apart, between the land (1.0003) and the route (1.0009).
const LAKE_RADIUS = 1.00038
const DETAIL_LINE_RADIUS = 1.00052
/** Longer segments are split so a straight chord never dips under the curved land. */
const MAX_SEGMENT_DEG = 0.75

export interface MapDetail {
  elevation: Texture
  landcover: Texture
  lakes: BufferGeometry
  lakeShores: BufferGeometry
  rivers: LineSegmentsGeometry
  roads: LineSegmentsGeometry
  states: BufferGeometry
}

interface LinesFile {
  quant: number
  roads: number[][]
  rivers: number[][]
  states: number[][]
  lakes: number[][][]
}

function segmentPositions(lines: readonly number[][], quant: number, radius: number): Float32Array {
  const out: number[] = []
  const push = (lon0: number, lat0: number, lon1: number, lat1: number) => {
    const a = toUnit(lat0, lon0)
    const b = toUnit(lat1, lon1)
    out.push(a[0] * radius, a[1] * radius, a[2] * radius, b[0] * radius, b[1] * radius, b[2] * radius)
  }
  for (const line of lines) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      const lon0 = line[i] / quant
      const lat0 = line[i + 1] / quant
      const lon1 = line[i + 2] / quant
      const lat1 = line[i + 3] / quant
      // Skip the seam where the source data was cut at the antimeridian.
      if (Math.abs(lon1 - lon0) > 180) continue
      const steps = Math.max(1, Math.ceil(Math.hypot(lon1 - lon0, lat1 - lat0) / MAX_SEGMENT_DEG))
      for (let s = 0; s < steps; s++) {
        const u0 = s / steps
        const u1 = (s + 1) / steps
        push(lon0 + (lon1 - lon0) * u0, lat0 + (lat1 - lat0) * u0, lon0 + (lon1 - lon0) * u1, lat0 + (lat1 - lat0) * u1)
      }
    }
  }
  return new Float32Array(out)
}

function thinLines(lines: readonly number[][], quant: number): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(segmentPositions(lines, quant, DETAIL_LINE_RADIUS), 3))
  return g
}

function wideLines(lines: readonly number[][], quant: number): LineSegmentsGeometry {
  const g = new LineSegmentsGeometry()
  g.setPositions(segmentPositions(lines, quant, DETAIL_LINE_RADIUS))
  return g
}

function lakeMesh(lakes: readonly number[][][], quant: number): BufferGeometry {
  const lonLat: number[] = []
  for (const rings of lakes) {
    const polygon = rings.map((ring) => {
      const pts: number[][] = []
      for (let i = 0; i < ring.length; i += 2) pts.push([ring[i] / quant, ring[i + 1] / quant])
      return pts
    })
    triangulatePolygon(polygon, lonLat)
  }
  const positions = new Float32Array((lonLat.length / 2) * 3)
  for (let i = 0, j = 0; i < lonLat.length; i += 2, j += 3) {
    const u = toUnit(lonLat[i + 1], lonLat[i])
    positions[j] = u[0] * LAKE_RADIUS
    positions[j + 1] = u[1] * LAKE_RADIUS
    positions[j + 2] = u[2] * LAKE_RADIUS
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(positions, 3))
  return g
}

async function loadDataTexture(url: string): Promise<Texture> {
  const texture = await new TextureLoader().loadAsync(url)
  // These hold measurements, not colours, so they must not be gamma decoded.
  texture.colorSpace = NoColorSpace
  texture.wrapS = RepeatWrapping
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = 8
  return texture
}

async function load(): Promise<MapDetail> {
  const base = `${import.meta.env.BASE_URL}detail/`
  const response = await fetch(`${base}lines.json`)
  if (!response.ok) throw new Error(`Could not load map lines (${response.status} ${response.statusText})`)
  const [elevation, landcover, file] = await Promise.all([
    loadDataTexture(`${base}elevation.jpg`),
    loadDataTexture(`${base}landcover.jpg`),
    response.json() as Promise<LinesFile>,
  ])
  return {
    elevation,
    landcover,
    lakes: lakeMesh(file.lakes, file.quant),
    lakeShores: thinLines(file.lakes.flat(), file.quant),
    rivers: wideLines(file.rivers, file.quant),
    roads: wideLines(file.roads, file.quant),
    states: thinLines(file.states, file.quant),
  }
}

let cached: Promise<MapDetail> | null = null

/** Shared by the preview and the exporter, so the files are fetched and parsed once. */
export function loadMapDetail(): Promise<MapDetail> {
  cached ??= load()
  return cached
}
