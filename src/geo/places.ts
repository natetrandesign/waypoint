import { geoBounds, geoContains } from 'd3-geo'
import { feature } from 'topojson-client'
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import type { Topology } from 'topojson-specification'
import world110 from 'world-atlas/countries-110m.json'
import { type Vec3, angleBetween, EARTH_RADIUS_KM, fromUnit, slerp, toUnit } from './math'

export interface City {
  name: string
  country: string
  lat: number
  lon: number
  population: number
  unit: Vec3
}

type CountryFeature = Feature<Polygon | MultiPolygon, { name: string }>

interface CountryEntry {
  name: string
  feature: CountryFeature
  bounds: [[number, number], [number, number]]
}

const countries: CountryEntry[] = (
  feature(world110 as unknown as Topology, (world110 as unknown as Topology).objects.countries) as FeatureCollection<
    Polygon | MultiPolygon,
    { name: string }
  >
).features.map((f) => ({ name: f.properties.name, feature: f, bounds: geoBounds(f) }))

function inBounds(b: [[number, number], [number, number]], lon: number, lat: number): boolean {
  const [[w, s], [e, n]] = b
  if (lat < s || lat > n) return false
  // d3 reports west > east when a shape crosses the antimeridian.
  return w <= e ? lon >= w && lon <= e : lon >= w || lon <= e
}

/** Country name at a point, or null over water. Uses 110m outlines, so small islands can miss. */
export function countryAt(lat: number, lon: number): string | null {
  for (const c of countries) {
    if (inBounds(c.bounds, lon, lat) && geoContains(c.feature, [lon, lat])) return c.name
  }
  return null
}

interface WaterBox {
  name: string
  s: number
  n: number
  w: number
  e: number
}

// Coarse boxes, checked in order, so the smaller seas come first. Good enough for "roughly where".
const WATERS: WaterBox[] = [
  { name: 'Mediterranean Sea', s: 30, n: 46, w: -6, e: 36 },
  { name: 'Caribbean Sea', s: 9, n: 22, w: -88, e: -60 },
  { name: 'Gulf of Mexico', s: 18, n: 31, w: -98, e: -81 },
  { name: 'South China Sea', s: 0, n: 23, w: 100, e: 121 },
  { name: 'Sea of Japan', s: 34, n: 48, w: 127, e: 142 },
  { name: 'North Sea', s: 51, n: 61, w: -4, e: 9 },
  { name: 'Baltic Sea', s: 53, n: 66, w: 9, e: 30 },
  { name: 'Arabian Sea', s: 5, n: 25, w: 51, e: 75 },
  { name: 'Bay of Bengal', s: 5, n: 22, w: 80, e: 95 },
  { name: 'Arctic Ocean', s: 72, n: 90, w: -180, e: 180 },
  { name: 'Southern Ocean', s: -90, n: -58, w: -180, e: 180 },
  { name: 'Indian Ocean', s: -58, n: 26, w: 20, e: 120 },
  { name: 'Atlantic Ocean', s: -58, n: 72, w: -70, e: 20 },
  { name: 'Atlantic Ocean', s: 8, n: 72, w: -100, e: -70 },
  { name: 'Pacific Ocean', s: -58, n: 72, w: 120, e: 180 },
  { name: 'Pacific Ocean', s: -58, n: 72, w: -180, e: -70 },
]

export function waterAt(lat: number, lon: number): string {
  for (const b of WATERS) if (lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e) return b.name
  return 'Open water'
}

type CityRow = [string, string, number, number, number]
let cityCache: City[] | null = null
let normCache: string[] | null = null

const normalizeName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Cities with 15,000 people or more, largest first. Loaded on demand because the file is about 1 MB. */
export async function loadCities(): Promise<City[]> {
  if (cityCache) return cityCache
  const rows = (await import('../data/cities.json')).default as unknown as CityRow[]
  cityCache = rows.map(([name, country, lat, lon, population]) => ({
    name,
    country,
    lat,
    lon,
    population,
    unit: toUnit(lat, lon),
  }))
  return cityCache
}

export function searchCities(cities: readonly City[], query: string, limit = 8): City[] {
  const q = normalizeName(query)
  if (q.length < 2) return []
  if (!normCache || normCache.length !== cities.length) normCache = cities.map((c) => normalizeName(c.name))
  const starts: City[] = []
  const contains: City[] = []
  // Cities are sorted by population, so the first matches are the best known ones.
  for (let i = 0; i < cities.length && starts.length < limit; i++) {
    const n = normCache[i]
    if (n.startsWith(q)) starts.push(cities[i])
    else if (contains.length < limit && n.includes(q)) contains.push(cities[i])
  }
  return starts.concat(contains).slice(0, limit)
}

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
export function countryName(code: string): string {
  return regionNames.of(code) ?? code
}

export function nearestCity(cities: readonly City[], p: Vec3, maxKm: number, minPopulation: number): City | null {
  const maxAngle = maxKm / EARTH_RADIUS_KM
  let best: City | null = null
  let bestScore = -Infinity
  for (const c of cities) {
    if (c.population < minPopulation) break
    const a = angleBetween(p, c.unit)
    if (a > maxAngle) continue
    // Prefer big cities, but let a close one beat a far one.
    const score = Math.log10(c.population) - (a / maxAngle) * 1.5
    if (score > bestScore) {
      bestScore = score
      best = c
    }
  }
  return best
}

export interface LocationSample {
  /** Position along the leg, 0 to 1. */
  u: number
  /** Country, or the sea when over water. */
  primary: string
  /** A sizeable city nearby, or null. */
  near: string | null
  overWater: boolean
}

/** What the viewer is roughly over at evenly spaced points of a great-circle leg. */
export function sampleLocations(
  a: Vec3,
  b: Vec3,
  cities: readonly City[],
  nearKm: number,
  count = 25,
): LocationSample[] {
  const out: LocationSample[] = []
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1)
    const p = slerp(a, b, u)
    const { lat, lon } = fromUnit(p)
    const country = countryAt(lat, lon)
    const city = nearestCity(cities, p, nearKm, 100000)
    out.push({ u, primary: country ?? waterAt(lat, lon), near: city ? city.name : null, overWater: country === null })
  }
  return out
}

/** Share of a leg's interior points that sit over water, 0 to 1. */
export function waterShare(a: Vec3, b: Vec3, count = 21): number {
  let water = 0
  let n = 0
  for (let i = 1; i < count - 1; i++) {
    const { lat, lon } = fromUnit(slerp(a, b, i / (count - 1)))
    if (countryAt(lat, lon) === null) water++
    n++
  }
  return water / n
}
