// Everything a frame needs besides the time: the timeline plus the words that go on screen.
import { toUnit, travel } from '../geo/math'
import { type LocationSample, countryName, loadCities, nearestCity, sampleLocations } from '../geo/places'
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
  /** What the location says along the way, in seconds from the start of the leg. */
  places: PassingPlace[]
}

/** A place the film passes: the country over the nearest city, or one line alone where there is no city near. */
export interface PassingPlace {
  from: number
  to: number
  over: string | null
  name: string
}

// A place name stays at least this long, so it can be read. Shorter ones give way to their neighbours.
const READ_SECONDS = 1.4

function passing(track: readonly LocationSample[], seconds: number, spelled: ReadonlyMap<string, string>): PassingPlace[] {
  const steps = Math.ceil(seconds * 10)
  const join = (all: readonly PassingPlace[]) => {
    const joined: PassingPlace[] = []
    for (const place of all) {
      const last = joined[joined.length - 1]
      if (last && last.name === place.name && last.over === place.over) last.to = place.to
      else joined.push({ ...place })
    }
    return joined
  }
  const every = Array.from({ length: steps }, (_, i): PassingPlace => {
    const s = track[Math.round(travel((i + 0.5) / steps) * (track.length - 1))]
    const over = s.overWater ? s.primary : (s.nearCountry ?? s.primary)
    return { from: (i / steps) * seconds, to: ((i + 1) / steps) * seconds, ...(s.near ? { over, name: `Near ${spelled.get(s.near) ?? s.near}` } : { over: null, name: over }) }
  })
  // A city passed too quickly to read is left out, and the country is named alone. Its time never goes to a city further off.
  const places = join(join(every).map((p) => (p.over && p.to - p.from < READ_SECONDS ? { ...p, over: null, name: p.over } : p)))
  for (;;) {
    const short = places.reduce((a, b) => (b.to - b.from < a.to - a.from ? b : a))
    if (places.length === 1 || short.to - short.from >= READ_SECONDS) return places
    const at = places.indexOf(short)
    const before = places[at - 1]
    const after = places[at + 1]
    // The longer neighbour takes its time. Two of the same name that now touch become one.
    if (before && (!after || before.to - before.from >= after.to - after.from)) before.to = short.to
    else after.from = short.from
    places.splice(at, 1)
    if (before && after && before.name === after.name && before.over === after.over) {
      before.to = after.to
      places.splice(places.indexOf(after), 1)
    }
  }
}

export interface Film {
  timeline: Timeline
  /** What the trip is called, for the file and for screen readers. */
  name: string
  /** The title in the picture, or null for none. */
  title: string | null
  dateRange: string | null
  stops: FilmStop[]
  legs: FilmLeg[]
  /** Running total for the odometer and the closing card. */
  totalMiles: number
  milesByMode: { mode: Mode; miles: number }[]
  stats: { value: string; label: string }[]
}

export async function buildFilm(full: Trip, tuning: Tuning): Promise<Film | null> {
  // The same place twice in a row is one stop on film: there is no journey between them.
  // Dates are out of the app for now. A trip saved with dates keeps them, but the film leaves them off, since they can no longer be changed.
  const trip: Trip = { ...full, stops: mergeRepeats(full.stops).map((s) => ({ ...s, date: null })) }
  const timeline = buildTimeline(trip, tuning)
  if (!timeline) return null
  const cities = await loadCities()
  // The city list has some names in their own language. Near a stop, the trip's own spelling is used.
  const spelled = new Map(trip.stops.map((s) => [nearestCity(cities, toUnit(s.lat, s.lon), 15, 100000)?.name ?? s.name, s.name]))
  const legs: FilmLeg[] = []
  let totalMiles = 0
  for (let i = 0; i < trip.stops.length - 1; i++) {
    const a = trip.stops[i]
    const b = trip.stops[i + 1]
    const km = legDistanceKm(a, b)
    const time = timeline.segments.find((s) => s.kind === 'leg' && s.index === i)!
    legs.push({
      mode: a.modeToNext,
      km,
      distanceLabel: formatMiles(km),
      milesBefore: totalMiles,
      miles: kmToMiles(km),
      toName: b.name,
      // From the air you see further, so a city counts as "near" from further away.
      places: passing(sampleLocations(toUnit(a.lat, a.lon), toUnit(b.lat, b.lon), cities, a.modeToNext === 'plane' ? 220 : 90), time.t1 - time.t0, spelled),
    })
    totalMiles += kmToMiles(km)
  }
  const milesByMode = MODES.map((mode) => ({ mode, miles: legs.filter((l) => l.mode === mode).reduce((sum, l) => sum + l.miles, 0) })).filter((m) => m.miles >= 0.5)
  const name = trip.title.trim() || autoTitle(trip.stops)
  const days = tripDays(trip.stops)
  const places = placeCount(trip.stops)
  const stats = [{ value: String(places), label: places === 1 ? 'place' : 'places' }]
  if (days) stats.push({ value: String(days), label: 'days' })
  return {
    timeline,
    name,
    title: trip.showTitle ? name : null,
    dateRange: formatDateRange(trip.stops),
    stops: trip.stops.map((s) => ({ name: s.name, country: countryName(s.country), date: s.date ? formatDate(s.date) : null })),
    legs,
    totalMiles,
    milesByMode,
    stats,
  }
}
