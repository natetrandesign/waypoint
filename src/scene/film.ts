// Everything a frame needs besides the time: the timeline plus the words that go on screen.
import { type Vec3, toUnit } from '../geo/math'
import { type LocationSample, countryName, loadCities, sampleLocations } from '../geo/places'
import { MODES, type Mode, type Trip, formatDate, formatDateRange, autoTitle, formatMiles, kmToMiles, legDistanceKm, mergeRepeats, placeCount, tripDays } from '../state/trip'
import { type Timeline, type Tuning, buildTimeline } from './timeline'

export interface FilmStop {
  name: string
  country: string
  date: string | null
}

export interface FilmLeg {
  mode: Mode
  km: number
  distanceLabel: string
  /** Miles travelled before this leg starts, and the miles this leg adds. */
  milesBefore: number
  miles: number
  toName: string
  track: LocationSample[]
}

export interface Film {
  timeline: Timeline
  title: string
  dateRange: string | null
  stops: FilmStop[]
  legs: FilmLeg[]
  /** Running total for the odometer and the closing card. */
  totalMiles: number
  milesByMode: { mode: Mode; miles: number }[]
  stats: { value: string; label: string }[]
  /** Large cities, drawn as small dots so the land has landmarks to fly past. */
  cityDots: Vec3[]
}

let dotCache: Vec3[] | null = null
function bigCities(cities: readonly { population: number; unit: Vec3 }[]): Vec3[] {
  dotCache ??= cities.filter((c) => c.population >= 400000).map((c) => c.unit)
  return dotCache
}

export async function buildFilm(full: Trip, tuning: Tuning): Promise<Film | null> {
  // The same place twice in a row is one stop on film: there is no journey between them.
  // Dates are out of the app for now. A trip saved with dates keeps them, but the film leaves them off, since they can no longer be changed.
  const trip: Trip = { ...full, stops: mergeRepeats(full.stops).map((s) => ({ ...s, date: null })) }
  const timeline = buildTimeline(trip, tuning)
  if (!timeline) return null
  const cities = await loadCities()
  const legs: FilmLeg[] = []
  let totalMiles = 0
  for (let i = 0; i < trip.stops.length - 1; i++) {
    const a = trip.stops[i]
    const b = trip.stops[i + 1]
    const km = legDistanceKm(a, b)
    legs.push({
      mode: a.modeToNext,
      km,
      distanceLabel: formatMiles(km),
      milesBefore: totalMiles,
      miles: kmToMiles(km),
      toName: b.name,
      // From the air you see further, so a city counts as "near" from further away.
      track: sampleLocations(toUnit(a.lat, a.lon), toUnit(b.lat, b.lon), cities, a.modeToNext === 'plane' ? 220 : 90),
    })
    totalMiles += kmToMiles(km)
  }
  const milesByMode = MODES.map((mode) => ({ mode, miles: legs.filter((l) => l.mode === mode).reduce((sum, l) => sum + l.miles, 0) })).filter((m) => m.miles >= 0.5)
  const days = tripDays(trip.stops)
  const places = placeCount(trip.stops)
  const stats = [{ value: String(places), label: places === 1 ? 'place' : 'places' }]
  if (days) stats.push({ value: String(days), label: 'days' })
  return {
    timeline,
    title: trip.title.trim() || autoTitle(trip.stops),
    dateRange: formatDateRange(trip.stops),
    stops: trip.stops.map((s) => ({ name: s.name, country: countryName(s.country), date: s.date ? formatDate(s.date) : null })),
    legs,
    totalMiles,
    milesByMode,
    stats,
    cityDots: bigCities(cities),
  }
}
