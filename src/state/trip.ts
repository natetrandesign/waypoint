import { distanceKm, toUnit } from '../geo/math'
import { waterShare } from '../geo/places'

export type Mode = 'plane' | 'car' | 'train' | 'boat'
export const MODES: readonly Mode[] = ['plane', 'car', 'train', 'boat']
export const MODE_LABEL: Record<Mode, string> = { plane: 'Plane', car: 'Car', train: 'Train', boat: 'Boat' }

export interface Stop {
  id: string
  name: string
  /** ISO 3166 two letter country code. */
  country: string
  /** State or similar, when the city list has one. Tells same-named cities apart. */
  region?: string
  lat: number
  lon: number
  /** Arrival date as YYYY-MM-DD, or null when not set. */
  date: string | null
  /** How the traveller left this stop. Ignored on the last stop. */
  modeToNext: Mode
}

/** How far back the mileage count looks, in months, from the latest dated stop. */
export const SPANS = [3, 6, 9, 12] as const
export type SpanMonths = (typeof SPANS)[number]
export const DEFAULT_SPAN: SpanMonths = 12

export interface Trip {
  title: string
  stops: Stop[]
  spanMonths: SpanMonths
}

export interface PlaceInput {
  name: string
  country: string
  region?: string
  lat: number
  lon: number
}

export type TripAction =
  | { type: 'addStop'; place: PlaceInput; id: string }
  | { type: 'removeStop'; id: string }
  | { type: 'moveStop'; from: number; to: number }
  | { type: 'setDate'; id: string; date: string | null }
  | { type: 'setMode'; id: string; mode: Mode }
  | { type: 'setTitle'; title: string }
  | { type: 'setSpan'; months: SpanMonths }
  | { type: 'sortByDate' }
  | { type: 'replace'; trip: Trip }

export const EMPTY_TRIP: Trip = { title: '', stops: [], spanMonths: DEFAULT_SPAN }

/** An illustrative trip. Dates and transport modes are made up for the demo. */
export const SAMPLE_TRIP: Trip = {
  title: 'Iberia, May 2026',
  spanMonths: DEFAULT_SPAN,
  stops: [
    { id: 's-lisbon', name: 'Lisbon', country: 'PT', lat: 38.717, lon: -9.133, date: '2026-05-03', modeToNext: 'train' },
    { id: 's-porto', name: 'Porto', country: 'PT', lat: 41.15, lon: -8.61, date: '2026-05-06', modeToNext: 'plane' },
    { id: 's-seville', name: 'Seville', country: 'ES', lat: 37.383, lon: -5.973, date: '2026-05-10', modeToNext: 'car' },
    { id: 's-barcelona', name: 'Barcelona', country: 'ES', lat: 41.389, lon: 2.159, date: '2026-05-14', modeToNext: 'plane' },
    { id: 's-lisbon-2', name: 'Lisbon', country: 'PT', lat: 38.717, lon: -9.133, date: '2026-05-18', modeToNext: 'plane' },
  ],
}

export const legDistanceKm = (a: Stop, b: Stop) => distanceKm(toUnit(a.lat, a.lon), toUnit(b.lat, b.lon))

/** First guess for a new leg so the traveller only corrects the exceptions. */
/** A leg with more than this share of its path over water is treated as a sea crossing. */
export const WATER_CROSSING = 0.5
/** Below this length the coarse coastline cannot tell a coast road from a sea crossing, so water is ignored. */
export const WATER_MIN_KM = 250

/**
 * First guess at how a new leg was travelled. Long hops and sea crossings fly. Otherwise a trip that
 * is already going by car or train keeps going that way, so a road trip does not turn into flights.
 */
export function defaultMode(previous: Mode | null, km: number, water: number): Mode {
  if ((water > WATER_CROSSING && km >= WATER_MIN_KM) || km > 1600) return 'plane'
  if (previous === 'car' || previous === 'train') return previous
  return km > 800 ? 'plane' : 'car'
}

export function tripReducer(trip: Trip, action: TripAction): Trip {
  switch (action.type) {
    case 'addStop': {
      const stops = trip.stops.slice()
      const next: Stop = { id: action.id, ...action.place, date: null, modeToNext: 'plane' }
      const prev = stops[stops.length - 1]
      if (prev) {
        const before = stops.length >= 2 ? stops[stops.length - 2].modeToNext : null
        const water = samePlace(prev, next) ? 0 : waterShare(toUnit(prev.lat, prev.lon), toUnit(next.lat, next.lon))
        stops[stops.length - 1] = { ...prev, modeToNext: defaultMode(before, legDistanceKm(prev, next), water) }
      }
      stops.push(next)
      return { ...trip, stops }
    }
    case 'removeStop':
      return { ...trip, stops: trip.stops.filter((s) => s.id !== action.id) }
    case 'moveStop': {
      const { from, to } = action
      const n = trip.stops.length
      if (from < 0 || from >= n || to < 0 || to >= n) throw new Error(`moveStop out of range: ${from} to ${to}`)
      const stops = trip.stops.slice()
      const [moved] = stops.splice(from, 1)
      stops.splice(to, 0, moved)
      return { ...trip, stops }
    }
    case 'setDate':
      return { ...trip, stops: trip.stops.map((s) => (s.id === action.id ? { ...s, date: action.date } : s)) }
    case 'setMode':
      return { ...trip, stops: trip.stops.map((s) => (s.id === action.id ? { ...s, modeToNext: action.mode } : s)) }
    case 'setTitle':
      return { ...trip, title: action.title }
    case 'setSpan':
      return { ...trip, spanMonths: action.months }
    case 'sortByDate': {
      // Stable sort. Stops without a date keep their place relative to their neighbours.
      const dated = trip.stops.filter((s) => s.date).sort((a, b) => a.date!.localeCompare(b.date!))
      let i = 0
      return { ...trip, stops: trip.stops.map((s) => (s.date ? dated[i++] : s)) }
    }
    case 'replace':
      return action.trip
  }
}

/** Index of the first stop whose date is earlier than a dated stop before it, or -1. */
export function firstDateConflict(stops: readonly Stop[]): number {
  let latest: string | null = null
  for (let i = 0; i < stops.length; i++) {
    const d = stops[i].date
    if (!d) continue
    if (latest && d < latest) return i
    latest = d
  }
  return -1
}

export function totalKm(stops: readonly Stop[]): number {
  let km = 0
  for (let i = 1; i < stops.length; i++) km += legDistanceKm(stops[i - 1], stops[i])
  return km
}

/** Whole days from the first dated stop to the last, inclusive. Null when fewer than two dates. */
export const samePlace = (a: Stop, b: Stop) => a.lat === b.lat && a.lon === b.lon

/**
 * Joins stops that repeat the place right before them. There is nothing to travel between them, so
 * the film shows one stop. The joined stop keeps the first date given and the way onward of the last.
 */
export function mergeRepeats(stops: readonly Stop[]): Stop[] {
  const merged: Stop[] = []
  for (const stop of stops) {
    const last = merged[merged.length - 1]
    if (last && samePlace(last, stop)) merged[merged.length - 1] = { ...last, date: last.date ?? stop.date, modeToNext: stop.modeToNext }
    else merged.push(stop)
  }
  return merged
}

/** How many different places a list of stops covers. Coming back to the start is not a new place. */
export const placeCount = (stops: readonly Stop[]) => new Set(stops.map((s) => `${s.lat},${s.lon}`)).size

/** A title for a trip nobody named: "Lisbon to Paris", or "San Francisco round trip" when it ends where it began. */
export function autoTitle(stops: readonly Stop[]): string {
  if (stops.length === 0) return 'My trip'
  const first = stops[0]
  const last = stops[stops.length - 1]
  if (stops.length === 1) return first.name
  return samePlace(first, last) ? `${first.name} round trip` : `${first.name} to ${last.name}`
}

export function tripDays(stops: readonly Stop[]): number | null {
  const dates = stops.map((s) => s.date).filter((d): d is string => !!d).sort()
  if (dates.length < 2) return null
  const ms = Date.parse(dates[dates.length - 1] + 'T00:00:00Z') - Date.parse(dates[0] + 'T00:00:00Z')
  return Math.round(ms / 86400000) + 1
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Mar 6, 2026". Parsed by hand so the result never shifts with the viewer's time zone. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${iso}`)
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`
}

export function formatDateRange(stops: readonly Stop[]): string | null {
  const dates = stops.map((s) => s.date).filter((d): d is string => !!d).sort()
  if (dates.length === 0) return null
  const a = dates[0]
  const b = dates[dates.length - 1]
  if (a === b) return formatDate(a)
  const [ay, am, ad] = a.split('-').map(Number)
  const [by, bm, bd] = b.split('-').map(Number)
  if (ay === by && am === bm) return `${MONTHS[am - 1]} ${ad} to ${bd}, ${ay}`
  if (ay === by) return `${MONTHS[am - 1]} ${ad} to ${MONTHS[bm - 1]} ${bd}, ${ay}`
  return `${formatDate(a)} to ${formatDate(b)}`
}

export const KM_PER_MILE = 1.609344
export const kmToMiles = (km: number) => km / KM_PER_MILE
export const formatCount = (n: number) => Math.round(n).toLocaleString('en-US')
export const formatMiles = (km: number) => `${formatCount(kmToMiles(km))} mi`

/** The same calendar day a number of months earlier, clamped to the end of shorter months. */
export function monthsBefore(iso: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) throw new Error(`Not a YYYY-MM-DD date: ${iso}`)
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) - months
  const year = Math.floor(total / 12)
  const month = total - year * 12
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const day = Math.min(Number(m[3]), lastDay)
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export interface SpanWindow {
  /** First and last day counted, or null when no stop has a date. */
  from: string | null
  to: string | null
  /** Stops inside the window, in trip order. */
  stops: Stop[]
  /** Ids of stops that fall before the window and are left out. */
  outside: Set<string>
}

/**
 * The stops that count toward the mileage for the chosen span. The window ends at the latest dated
 * stop and reaches back spanMonths from there. A stop without a date goes with the dated stop before
 * it, or the one after it when it comes first.
 */
export function stopsInSpan(trip: Trip): SpanWindow {
  const dates = trip.stops.map((s) => s.date).filter((d): d is string => !!d)
  if (dates.length === 0) return { from: null, to: null, stops: trip.stops, outside: new Set() }
  const to = dates.reduce((a, b) => (a > b ? a : b))
  const from = monthsBefore(to, trip.spanMonths)
  const outside = new Set<string>()
  let carried: string | null = null
  const effective = trip.stops.map((s) => {
    if (s.date) carried = s.date
    return carried
  })
  let next: string | null = null
  for (let i = trip.stops.length - 1; i >= 0; i--) {
    if (trip.stops[i].date) next = trip.stops[i].date
    const date = effective[i] ?? next
    if (date === null) throw new Error('A dated trip produced a stop with no effective date')
    if (date < from) outside.add(trip.stops[i].id)
  }
  return { from, to, stops: trip.stops.filter((s) => !outside.has(s.id)), outside }
}

const STORAGE_KEY = 'waypoint.trip.v1'

export function loadTrip(): Trip {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return EMPTY_TRIP
  const parsed = JSON.parse(raw) as Omit<Trip, 'spanMonths'> & { spanMonths?: unknown }
  if (typeof parsed.title !== 'string' || !Array.isArray(parsed.stops)) {
    throw new Error('Saved trip in localStorage has an unexpected shape')
  }
  // Trips saved before the span setting existed have no value for it.
  if (parsed.spanMonths === undefined) return { ...parsed, spanMonths: DEFAULT_SPAN }
  if (!SPANS.includes(parsed.spanMonths as SpanMonths)) {
    throw new Error(`Saved trip has an unknown span: ${String(parsed.spanMonths)}`)
  }
  return parsed as Trip
}

export function saveTrip(trip: Trip): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trip))
}
