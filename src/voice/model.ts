import { type City, CITY_ALIASES, normalizeName, searchCities } from '../geo/places'
import type { Mode, PlaceInput } from '../state/trip'
import spec from './model-spec.json'
import { cleanTranscript, type ParsedTrip, type VoiceStop } from './parse'

/**
 * The model reading of a spoken trip, as an alternative to the rules in parse.ts.
 * A language model gets the transcript with the system prompt and output schema in model-spec.json and
 * answers with city names, country codes and modes. This file checks that answer and finds each city in
 * the same city list the search uses, so both readers hand the app the same ParsedTrip.
 * Nothing here calls a model: the caller does, so the scoring can replay recorded answers.
 */

export const MODEL_SYSTEM_PROMPT: string = spec.system
export const MODEL_OUTPUT_SCHEMA = spec.schema

export interface ModelStop {
  name: string
  country: string
  region: string | null
  arrivalMode: Mode | null
}

export interface ModelTrip {
  stops: ModelStop[]
  notes: string[]
}

const MODES: ReadonlySet<string> = new Set(['plane', 'car', 'train', 'boat'])

/** Checks a model answer against the schema. Throws on anything malformed instead of guessing. */
export function readModelTrip(value: unknown): ModelTrip {
  const fail = (why: string): never => {
    throw new Error(`Model answer is malformed: ${why}`)
  }
  if (typeof value !== 'object' || value === null) return fail('not an object')
  const { stops, notes } = value as Record<string, unknown>
  if (!Array.isArray(stops)) return fail('stops is not a list')
  if (!Array.isArray(notes) || notes.some((n) => typeof n !== 'string')) return fail('notes is not a list of text')
  const read = stops.map((s, i): ModelStop => {
    if (typeof s !== 'object' || s === null) return fail(`stop ${i + 1} is not an object`)
    const { name, country, region, arrivalMode } = s as Record<string, unknown>
    if (typeof name !== 'string' || name.trim() === '') return fail(`stop ${i + 1} has no name`)
    if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) return fail(`stop ${i + 1} country "${String(country)}" is not a two-letter code`)
    if (region !== null && typeof region !== 'string') return fail(`stop ${i + 1} region is not text or null`)
    if (arrivalMode !== null && !(typeof arrivalMode === 'string' && MODES.has(arrivalMode))) return fail(`stop ${i + 1} mode "${String(arrivalMode)}" is unknown`)
    return { name, country, region, arrivalMode: arrivalMode as Mode | null }
  })
  return { stops: read, notes: notes as string[] }
}

// "Saint Louis" and "St. Louis" are the same name to a listener.
const comparable = (s: string) => normalizeName(s).replace(/^saint /, 'st ')

/** The city the model meant: same name and country, its state when given, largest first. Null when none is close. */
function findCity(stop: ModelStop, cities: readonly City[]): { city: City; guessed: boolean } | null {
  const want = comparable(stop.name)
  const alias = CITY_ALIASES[normalizeName(stop.name)]
  const inCountry = cities.filter((c) => c.country === stop.country)
  let pool = inCountry.filter((c) => {
    const n = comparable(c.name)
    return n === want || (alias !== undefined && normalizeName(c.name) === alias)
  })
  let guessed = false
  if (pool.length === 0) {
    // The model's spelling differs from the list's ("Kyiv" and "Kiev"): fall back to the search's near matches.
    pool = searchCities(inCountry, stop.name, 5)
    guessed = true
  }
  if (pool.length === 0) return null
  const inRegion = stop.region ? pool.filter((c) => c.region === stop.region) : []
  // Cities are sorted by population, so the first is the best known.
  return { city: (inRegion[0] ?? pool[0]), guessed }
}

const toPlace = (c: City): PlaceInput => ({ name: c.name, country: c.country, region: c.region, lat: c.lat, lon: c.lon })

/** Turns a checked model answer into the same shape the rules reader returns. */
export function resolveModelTrip(trip: ModelTrip, transcript: string, cities: readonly City[]): ParsedTrip {
  const stops: VoiceStop[] = []
  const notes = [...trip.notes]
  for (const s of trip.stops) {
    const found = findCity(s, cities)
    if (!found) {
      notes.push(`Could not find ${s.name} in the city list.`)
      continue
    }
    stops.push({ place: toPlace(found.city), arrivalMode: stops.length === 0 ? null : s.arrivalMode, heard: s.name, guessed: found.guessed })
  }
  return { stops, notes, cleaned: cleanTranscript(transcript) }
}
