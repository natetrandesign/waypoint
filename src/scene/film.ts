// Everything a frame needs besides the time: the timeline plus the words that go on screen.
import { type Vec3, toUnit } from '../geo/math'
import { type LocationSample, countryName, loadCities, sampleLocations } from '../geo/places'
import { type Mode, type Trip, formatDate, formatDateRange, formatKm, legDistanceKm, totalKm, tripDays } from '../state/trip'
import { type Timeline, type Tuning, buildTimeline } from './timeline'

export interface FilmStop {
  name: string
  country: string
  date: string | null
}

export interface FilmLeg {
  mode: Mode
  km: number
  kmLabel: string
  toName: string
  track: LocationSample[]
}

export interface Film {
  timeline: Timeline
  title: string
  dateRange: string | null
  stops: FilmStop[]
  legs: FilmLeg[]
  stats: { value: string; label: string }[]
  /** Large cities, drawn as small dots so the land has landmarks to fly past. */
  cityDots: Vec3[]
}

let dotCache: Vec3[] | null = null
function bigCities(cities: readonly { population: number; unit: Vec3 }[]): Vec3[] {
  dotCache ??= cities.filter((c) => c.population >= 400000).map((c) => c.unit)
  return dotCache
}

export async function buildFilm(trip: Trip, tuning: Tuning): Promise<Film | null> {
  const timeline = buildTimeline(trip, tuning)
  if (!timeline) return null
  const cities = await loadCities()
  const legs: FilmLeg[] = []
  for (let i = 0; i < trip.stops.length - 1; i++) {
    const a = trip.stops[i]
    const b = trip.stops[i + 1]
    const km = legDistanceKm(a, b)
    legs.push({
      mode: a.modeToNext,
      km,
      kmLabel: formatKm(km),
      toName: b.name,
      // From the air you see further, so a city counts as "near" from further away.
      track: sampleLocations(toUnit(a.lat, a.lon), toUnit(b.lat, b.lon), cities, a.modeToNext === 'plane' ? 220 : 90),
    })
  }
  const days = tripDays(trip.stops)
  const stats = [{ value: String(trip.stops.length), label: trip.stops.length === 1 ? 'stop' : 'stops' }]
  if (legs.length > 0) stats.push({ value: Math.round(totalKm(trip.stops)).toLocaleString('en-US'), label: 'km' })
  if (days) stats.push({ value: String(days), label: 'days' })
  return {
    timeline,
    title: trip.title.trim() || 'My trip',
    dateRange: formatDateRange(trip.stops),
    stops: trip.stops.map((s) => ({ name: s.name, country: countryName(s.country), date: s.date ? formatDate(s.date) : null })),
    legs,
    stats,
    cityDots: bigCities(cities),
  }
}
