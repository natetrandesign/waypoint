import { type City, CITY_ALIASES, countryName, editDistance, normalizeName } from '../geo/places'
import { distanceKm } from '../geo/math'
import type { Mode, PlaceInput } from '../state/trip'

/**
 * Turns a spoken description of a trip into stops and transport modes, on the device, with rules.
 * No model and no network: it reads the words against the city list the search already uses.
 *
 * The rules, in short:
 * - Filler words (um, uh, ah, er, hmm, you know) are dropped before anything else.
 * - A city counts when it follows a travel word ("to", "in", "from", "then") or when speech recognition
 *   capitalised it and it is a big city. "It was nice" is not Nice. "We drove to Nice" is.
 * - A transport word ("flew", "train", "ferry", "drove") belongs to the next city reached, unless it
 *   comes straight after a city as "by train", where it describes the leg that just ended.
 * - "From X" names where a leg starts, so it never adds a repeat. "Flew into Vegas from Denver" puts
 *   Denver first.
 * - "No wait", "I mean" or "sorry" right before a city replaces the city said just before.
 * - "Portland, Maine" and "Cambridge, near Boston" pick that one. Otherwise big cities win, and a
 *   nearby one beats a far one, more so on a road leg.
 */

export interface VoiceStop {
  place: PlaceInput
  /** How the traveller reached this stop, when they said so. Null on the first stop and when not said. */
  arrivalMode: Mode | null
  /** The words that named it, as heard. */
  heard: string
  /** True when the name was not in the city list as heard and the nearest spelling was used. */
  guessed: boolean
}

export interface ParsedTrip {
  stops: VoiceStop[]
  /** Plain sentences about anything heard but not used. */
  notes: string[]
  /** The transcript with filler words taken out, for showing back. */
  cleaned: string
}

// ---------------------------------------------------------------------------------------------
// Words

/** Sounds people make while thinking. Dropped everywhere. */
const FILLER_WORDS = new Set([
  'um', 'umm', 'ummm', 'uhm', 'uh', 'uhh', 'uhhh', 'ah', 'ahh', 'ahhh', 'er', 'erm', 'err', 'hmm', 'hmmm', 'hm', 'mm', 'mmm', 'mhm', 'eh',
])
/** Phrases that carry no meaning in this kind of talk. Dropped too. */
const FILLER_PHRASES = [['you', 'know'], ['i', 'guess'], ['kind', 'of'], ['sort', 'of']]

const MODE_WORDS: Record<string, Mode> = {}
const addModes = (mode: Mode, words: string[]) => words.forEach((w) => (MODE_WORDS[w] = mode))
addModes('plane', ['flew', 'fly', 'flying', 'flown', 'flight', 'flights', 'plane', 'planes', 'airplane', 'aeroplane', 'jet', 'airline', 'layover', 'redeye'])
addModes('car', ['drove', 'drive', 'driving', 'driven', 'car', 'cars', 'rental', 'bus', 'buses', 'coach', 'taxi', 'cab', 'uber', 'lyft', 'shuttle', 'rideshare', 'motorcycle', 'hitchhiked'])
addModes('train', ['train', 'trains', 'rail', 'railway', 'amtrak', 'eurostar', 'tgv', 'shinkansen'])
addModes('boat', ['boat', 'boats', 'ferry', 'ferries', 'cruise', 'cruised', 'cruising', 'sailed', 'sail', 'sailing', 'ship', 'catamaran', 'yacht'])
const MODE_PHRASES: [string[], Mode][] = [
  [['road', 'trip'], 'car'],
  [['red', 'eye'], 'plane'],
]

/** Words that lead to a place that is reached. A place said again later counts again only after one of these. */
const MOVE_CUES = new Set(['to', 'into', 'onto', 'toward', 'towards', 'reached', 'reach', 'hit', 'visited', 'visit', 'visiting', 'then', 'and', 'back', 'via', 'through', 'arrived'])
/** Words that place the speaker somewhere without saying they travelled there. */
const PLACE_CUES = new Set(['in', 'at', 'from', 'leaving', 'left', 'after', 'of'])
/** Words that say a leg starts here: the city after them is a departure, not a new stop. */
const FROM_CUES = new Set(['from', 'leaving', 'left', 'after'])

/** Said right before a city, these replace the city said just before it. */
const CORRECTIONS = [['no', 'wait'], ['wait', 'no'], ['no', 'sorry'], ['sorry'], ['i', 'mean'], ['scratch', 'that'], ['actually', 'no'], ['or', 'rather']]
/** How many words a correction may sit before the city that replaces. */
const CORRECTION_REACH = 4

/**
 * Big cities named like everyday words. Capitalised by speech recognition at the start of a sentence
 * they would otherwise count with no travel word in front, so they need one.
 */
const WORDLIKE = new Set([
  'man', 'van', 'sale', 'aba', 'oral', 'mobile', 'reading', 'split', 'nice', 'orange', 'surprise', 'paradise', 'independence', 'mary',
  'aurora', 'corona', 'mesa', 'brent', 'derby', 'riverside', 'garland', 'centurion', 'batman', 'tamale', 'natal', 'providence', 'concord',
  'warren', 'midland', 'chandler', 'gilbert', 'cork', 'bo', 'male', 'boulder', 'delta', 'vista', 'union', 'normal', 'most', 'temple',
  'mission', 'sunrise', 'troy', 'bath', 'bend', 'franklin', 'auburn', 'of', 'much', 'same', 'best', 'date', 'deal', 'along', 'young',
])
/** Below this population a city needs a capital letter or a travel word in front to count. */
const BIG_CITY = 100_000

/** Spoken forms the city list spells another way, on top of the search's own aliases. */
const VOICE_ALIASES: Record<string, string> = {
  'new york': 'new york city',
  'the big apple': 'new york city',
  'washington d c': 'washington dc',
  'st petersburg': 'saint petersburg',
  'ho chi minh': 'ho chi minh city',
}

const US_STATES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE',
  florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY',
  louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york state': 'NY',
  'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA',
  washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
}
const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'US', 'the us': 'US', 'the usa': 'US', 'the states': 'US', america: 'US', 'the united states': 'US', uk: 'GB', 'the uk': 'GB',
  england: 'GB', scotland: 'GB', wales: 'GB', britain: 'GB', 'great britain': 'GB', holland: 'NL', 'the netherlands': 'NL',
}

// ---------------------------------------------------------------------------------------------
// Tokens

interface Token {
  raw: string
  norm: string
  /** Starts with a capital letter. */
  cap: boolean
  /** Ends a sentence: . ! ? */
  hard: boolean
  /** A comma, dash or trailing dots: a soft break that a city name may not span... except "Washington, D.C.". */
  soft: boolean
}

/** Splits into words and punctuation. Punctuation is kept as its own token so sentences can be told apart. */
function tokenize(text: string): Token[] {
  const out: Token[] = []
  // Letters (with apostrophes and inner dots, as in D.C.), or one punctuation mark.
  const re = /[\p{L}\p{N}][\p{L}\p{N}'’.]*[\p{L}\p{N}]|[\p{L}\p{N}]|\.\.\.|…|[.!?]|[,;:—–-]/gu
  for (const m of text.matchAll(re)) {
    const raw = m[0]
    if (/^[.!?]$/.test(raw)) out.push({ raw, norm: '', cap: false, hard: true, soft: false })
    else if (/^([,;:—–-]|\.\.\.|…)$/.test(raw)) out.push({ raw, norm: '', cap: false, hard: false, soft: true })
    else out.push({ raw, norm: normalizeName(raw.replace(/’/g, "'")).replace(/'/g, ''), cap: /^\p{Lu}/u.test(raw), hard: false, soft: false })
  }
  return out
}

const isWord = (t: Token) => !t.hard && !t.soft

function matchesAt(tokens: Token[], i: number, phrase: string[]): boolean {
  for (let k = 0; k < phrase.length; k++) if (!tokens[i + k] || tokens[i + k].norm !== phrase[k]) return false
  return true
}

/** Takes the fillers out and returns the tokens left. Also folds a word said twice in a row ("we we flew"). */
function dropFillers(tokens: Token[]): Token[] {
  const out: Token[] = []
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (isWord(t) && FILLER_WORDS.has(t.norm)) continue
    const phrase = FILLER_PHRASES.find((p) => matchesAt(tokens, i, p))
    if (phrase) {
      i += phrase.length - 1
      continue
    }
    const prev = out[out.length - 1]
    if (prev && isWord(t) && isWord(prev) && prev.norm === t.norm && !t.cap) continue
    // Two breaks in a row, left where a filler was, become one.
    if (prev && !isWord(t) && !isWord(prev)) {
      if (t.hard && !prev.hard) out[out.length - 1] = t
      continue
    }
    out.push(t)
  }
  return out
}

/** The transcript with the fillers out, as readable text. */
export function cleanTranscript(text: string): string {
  const kept = dropFillers(tokenize(text))
  let s = ''
  for (const t of kept) {
    if (!isWord(t) && t.raw !== '-' && t.raw !== '—' && t.raw !== '–') s += t.raw
    else s += (s ? ' ' : '') + t.raw
  }
  // A sentence that started with a filler starts with a capital letter again.
  return s
    .replace(/^[\s,;:]+/, '')
    .replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, a: string, b: string) => a + b.toUpperCase())
}

// ---------------------------------------------------------------------------------------------
// Gazetteer

export interface Gazetteer {
  byName: Map<string, City[]>
  countries: Map<string, string>
  maxWords: number
}

let gazetteerCache: { cities: readonly City[]; gazetteer: Gazetteer } | null = null

/** Indexes the city list by spoken name. Built once per city list. */
export function buildGazetteer(cities: readonly City[]): Gazetteer {
  if (gazetteerCache && gazetteerCache.cities === cities) return gazetteerCache.gazetteer
  const byName = new Map<string, City[]>()
  const codes = new Set<string>()
  for (const c of cities) {
    const key = normalizeName(c.name)
    const list = byName.get(key)
    if (list) list.push(c)
    else byName.set(key, [c])
    codes.add(c.country)
  }
  // Aliases add the cities they point at. "Geneva" then holds Geneva, Illinois and Genève, and the scoring picks.
  for (const [alias, target] of Object.entries({ ...CITY_ALIASES, ...VOICE_ALIASES })) {
    const targets = byName.get(target)
    if (!targets || alias === target) continue
    const merged = (byName.get(alias) ?? []).concat(targets).sort((a, b) => b.population - a.population)
    byName.set(alias, merged)
  }
  const countries = new Map<string, string>()
  for (const code of codes) countries.set(normalizeName(countryName(code)), code)
  for (const [name, code] of Object.entries(COUNTRY_ALIASES)) countries.set(name, code)
  const gazetteer = { byName, countries, maxWords: 4 }
  gazetteerCache = { cities, gazetteer }
  return gazetteer
}

// ---------------------------------------------------------------------------------------------
// Parsing

interface Match {
  key: string
  candidates: City[]
  start: number
  /** Index after the last token of the name. */
  end: number
}

/** The longest city name starting at token i. Commas inside are allowed, for "Washington, D.C.". */
function nameAt(tokens: Token[], i: number, g: Gazetteer): Match | null {
  if (!isWord(tokens[i])) return null
  const words: string[] = []
  const ends: number[] = []
  for (let j = i; j < tokens.length && words.length < g.maxWords; j++) {
    const t = tokens[j]
    if (t.hard) break
    if (t.soft) {
      if (t.raw === ',' && words.length > 0) continue
      break
    }
    words.push(t.norm)
    ends.push(j + 1)
  }
  for (let n = words.length; n >= 1; n--) {
    const key = words.slice(0, n).join(' ')
    const candidates = g.byName.get(key)
    if (candidates) return { key, candidates, start: i, end: ends[n - 1] }
  }
  return null
}

/** The word before token i, across commas and dots but not across a sentence end. Null at the start of a sentence. */
function wordBefore(tokens: Token[], i: number): Token | null {
  for (let j = i - 1; j >= 0; j--) {
    if (tokens[j].hard) return null
    if (isWord(tokens[j])) return tokens[j]
  }
  return null
}

/** Whether a sentence starts at token i: the first word, or the first after . ! ? */
function startsSentence(tokens: Token[], i: number): boolean {
  for (let j = i - 1; j >= 0; j--) {
    if (tokens[j].hard) return true
    if (isWord(tokens[j])) return false
  }
  return true
}

interface Qualifier {
  country?: string
  region?: string
  /** "Near Boston": the city to be close to. */
  near?: City
  /** Index after the qualifier's last token, so its words are not read again. */
  end: number
}

/**
 * Reads what follows a city for a hint about which one: "Portland, Maine", "Paris, France",
 * "Cambridge, like the one near Boston". "Not Oregon" and "not England" are read and skipped.
 */
function readQualifier(tokens: Token[], from: number, g: Gazetteer): Qualifier | null {
  let i = from
  let q: Qualifier | null = null
  const skip = new Set(['like', 'the', 'one', 'in', 'i', 'mean', 'yeah', 'not', 'that', 'is', 'thats'])
  for (let steps = 0; i < tokens.length && steps < 10; steps++) {
    const t = tokens[i]
    if (t.hard) break
    if (t.soft) {
      i++
      continue
    }
    const negated = wordBefore(tokens, i)?.norm === 'not'
    const two = tokens[i + 1] && isWord(tokens[i + 1]) ? `${t.norm} ${tokens[i + 1].norm}` : null
    const three = two && tokens[i + 2] && isWord(tokens[i + 2]) ? `${two} ${tokens[i + 2].norm}` : null
    const state = (three && US_STATES[three] && 3) || (two && US_STATES[two] && 2) || (US_STATES[t.norm] && 1) || 0
    const countryLen = (three && g.countries.has(three) && 3) || (two && g.countries.has(two) && 2) || (g.countries.has(t.norm) && 1) || 0
    if (state) {
      const name = [t.norm, tokens[i + 1]?.norm, tokens[i + 2]?.norm].slice(0, state).join(' ')
      if (!negated) q = { ...(q ?? { end: i }), region: US_STATES[name], country: 'US' }
      i += state
      if (q) q.end = i
      continue
    }
    if (countryLen) {
      const name = [t.norm, tokens[i + 1]?.norm, tokens[i + 2]?.norm].slice(0, countryLen).join(' ')
      if (!negated) q = { ...(q ?? { end: i }), country: g.countries.get(name) }
      i += countryLen
      if (q) q.end = i
      continue
    }
    if (t.norm === 'near' || t.norm === 'outside' || t.norm === 'by' || (t.norm === 'close' && tokens[i + 1]?.norm === 'to')) {
      const at = t.norm === 'close' ? i + 2 : i + 1
      const m = nameAt(tokens, at, g)
      if (m) {
        q = { ...(q ?? { end: at }), near: m.candidates[0], end: m.end }
        i = m.end
        continue
      }
      break
    }
    if (skip.has(t.norm)) {
      i++
      continue
    }
    break
  }
  return q
}

/** Which of the cities with this name was meant. */
function pick(candidates: City[], q: Qualifier | null, previous: City | null, arrival: Mode | null): City {
  let pool = candidates
  if (q?.region) pool = pool.filter((c) => c.region === q.region && c.country === q.country)
  else if (q?.country) pool = pool.filter((c) => c.country === q.country)
  if (pool.length === 0) pool = candidates
  if (q?.near) {
    const near = q.near
    return pool.reduce((best, c) => (distanceKm(c.unit, near.unit) < distanceKm(best.unit, near.unit) ? c : best))
  }
  if (!previous || pool.length === 1) return pool[0]
  // Size wins, but nearness counts: much more on a road or rail leg, where the next stop is rarely a continent away.
  const reach = arrival === 'car' || arrival === 'train' ? 2000 : 5000
  const score = (c: City) => Math.log10(c.population) - distanceKm(c.unit, previous.unit) / reach
  return pool.reduce((best, c) => (score(c) > score(best) ? c : best))
}

const toPlace = (c: City): PlaceInput => ({ name: c.name, country: c.country, region: c.region, lat: c.lat, lon: c.lon })
const same = (a: City, b: City) => a.lat === b.lat && a.lon === b.lon

interface Working {
  city: City
  key: string
  arrival: Mode | null
  heard: string
  guessed: boolean
  /** Token index of the name's first word. */
  start: number
  /** Token index after the name, for telling what comes right after it. */
  end: number
}

/** Reads a transcript into stops and modes. `cities` is the full list from loadCities. */
export function parseTrip(transcript: string, cities: readonly City[]): ParsedTrip {
  const g = buildGazetteer(cities)
  const tokens = dropFillers(tokenize(transcript))
  const stops: Working[] = []
  const notes: { at: number; text: string; guess?: string }[] = []
  let pending: Mode | null = null
  let correctionAt = -Infinity
  /** Where the correction words started. A correction replaces only what was said just before it. */
  let correctionStart = -Infinity
  /** The last transport word and the stop it was given to, or null while it waits for the next stop. */
  let lastMode: { at: number; stop: Working | null } | null = null
  /** Tokens already read as part of a qualifier, which must not be read as places. */
  let skipUntil = 0

  const wordsBetween = (a: number, b: number) => tokens.slice(a, b).filter(isWord).length
  const hardBetween = (a: number, b: number) => tokens.slice(a, b).some((t) => t.hard)

  for (let i = 0; i < tokens.length; i++) {
    if (i < skipUntil) continue
    const t = tokens[i]
    if (!isWord(t)) continue

    const correction = CORRECTIONS.find((p) => matchesAt(tokens, i, p))
    if (correction) {
      correctionStart = i
      correctionAt = i + correction.length
      i += correction.length - 1
      continue
    }

    const modePhrase = MODE_PHRASES.find(([p]) => matchesAt(tokens, i, p))
    const mode = modePhrase ? modePhrase[1] : MODE_WORDS[t.norm]
    if (mode) {
      const last = stops[stops.length - 1]
      const end = i + (modePhrase ? modePhrase[0].length : 1)
      // "Train, wait, no, it was a bus": the new mode replaces the one just said, wherever that one went.
      const correctsMode = lastMode && Number.isFinite(correctionAt) && correctionStart > lastMode.at && wordsBetween(lastMode.at, correctionStart) <= 3 && wordsBetween(correctionAt, i) <= CORRECTION_REACH
      if (correctsMode && lastMode!.stop) {
        lastMode!.stop.arrival = mode
        lastMode = { at: i, stop: lastMode!.stop }
        correctionAt = -Infinity
        if (modePhrase) i += modePhrase[0].length - 1
        continue
      }
      // A mode right after a city can describe the leg that ended there: "got to Porto by train", "Busan on the
      // bullet train". "By" and "via" always look back. "On a" looks back unless a place word follows, as in
      // "hopped on a flight to Hanoi", which looks ahead to Hanoi.
      const before = wordBefore(tokens, i)
      const beforeThat = before ? wordBefore(tokens, tokens.indexOf(before)) : null
      const lead = before && ['a', 'the'].includes(before.norm) ? beforeThat : before
      const after = tokens[end] && isWord(tokens[end]) ? tokens[end].norm : null
      const looksAhead = after !== null && ['to', 'into', 'over', 'across', 'up', 'down', 'out', 'back'].includes(after)
      const byForm = lead && (['by', 'via'].includes(lead.norm) || (lead.norm === 'on' && !looksAhead))
      if (last && stops.length > 1 && last.arrival === null && byForm && wordsBetween(last.end, i) <= 4 && !hardBetween(last.end, i)) {
        last.arrival = mode
        lastMode = { at: i, stop: last }
      } else {
        pending = mode
        lastMode = { at: i, stop: null }
      }
      if (modePhrase) i += modePhrase[0].length - 1
      continue
    }

    const correcting = Number.isFinite(correctionAt) && correctionAt <= i && wordsBetween(correctionAt, i) <= CORRECTION_REACH
    let m = nameAt(tokens, i, g)
    let guessed = false
    if (!m) {
      const unknown = unknownName(tokens, i, g, correcting, stops[stops.length - 1]?.city ?? null, pending)
      if (unknown && 'note' in unknown) notes.push({ at: i, text: unknown.note })
      else if (unknown) {
        m = unknown
        guessed = true
      }
      if (!m) continue
    }
    const before = wordBefore(tokens, m.start)
    const cue = before?.norm ?? null
    const moveCue = cue !== null && MOVE_CUES.has(cue)
    const anyCue = moveCue || (cue !== null && PLACE_CUES.has(cue))
    const capital = tokens[m.start].cap
    const words = m.key.split(' ').length
    const biggest = m.candidates[0].population
    const sentenceStart = startsSentence(tokens, m.start)
    // A guessed spelling has already passed a stricter test in unknownName.
    const accepted =
      guessed ||
      (anyCue && (capital || words > 1 || biggest >= BIG_CITY)) ||
      (!anyCue && capital && biggest >= BIG_CITY && !(WORDLIKE.has(m.key) && (sentenceStart || words === 1)))
    if (!accepted) continue

    const q = readQualifier(tokens, m.end, g)
    skipUntil = q ? q.end : m.end
    i = skipUntil - 1
    const last = stops[stops.length - 1] ?? null
    const heard = tokens.slice(m.start, m.end).filter(isWord).map((x) => x.raw).join(' ')
    if (guessed) notes.push({ at: i, text: '', guess: heard })

    // The same name again, now with a hint ("Portland. Portland, Maine"): settle which one it was.
    if (last && last.key === m.key) {
      if (q) last.city = pick(m.candidates, q, stops[stops.length - 2]?.city ?? null, last.arrival)
      last.end = skipUntil
      continue
    }

    // "Lyon, no wait, Dijon": the earlier city is dropped and the new one takes its place and its way of arriving.
    if (last && Number.isFinite(correctionAt) && correctionStart >= last.end && wordsBetween(last.end, correctionStart) <= 3 && correctionAt <= m.start && wordsBetween(correctionAt, m.start) <= CORRECTION_REACH) {
      stops.pop()
      pending = pending ?? last.arrival
      correctionAt = -Infinity
    }
    const prev = stops[stops.length - 1] ?? null
    const city = pick(m.candidates, q, prev?.city ?? null, pending)
    if (prev && same(prev.city, city)) {
      prev.end = skipUntil
      continue
    }

    if (cue !== null && FROM_CUES.has(cue)) {
      const fromStop: Working = { city, key: m.key, arrival: null, heard, guessed, start: m.start, end: skipUntil }
      if (stops.length === 0) {
        stops.push(fromStop)
      } else if (stops.some((s) => same(s.city, city))) {
        // A departure from somewhere already on the trip adds nothing.
      } else if (stops.length >= 1 && wordsBetween(prev!.end, m.start) <= 6 && !hardBetween(prev!.end, m.start)) {
        // "Flew into Vegas from Denver": Denver goes before Vegas. A mode said before Vegas was waiting for a
        // second stop to belong to, and now it has one.
        stops.splice(stops.length - 1, 0, fromStop)
        if (prev!.arrival === null && pending) {
          prev!.arrival = pending
          pending = null
        }
      } else {
        stops.push(fromStop)
      }
      continue
    }

    // A place already on the trip, said again without a travel word ("I read a lot in Tokyo"), is a memory, not a stop.
    if (!moveCue && stops.some((s) => same(s.city, city))) continue

    stops.push({ city, key: m.key, arrival: stops.length === 0 ? null : pending, heard, guessed, start: m.start, end: skipUntil })
    if (stops.length > 1 && pending) {
      if (lastMode && lastMode.stop === null) lastMode.stop = stops[stops.length - 1]
      pending = null
    }
  }

  // A word that found no city is not worth a note when a city came right after it: the speaker corrected themselves.
  const shown: string[] = []
  for (const n of notes) {
    if (n.guess !== undefined) {
      const stop = stops.find((s) => s.guessed && s.heard === n.guess)
      if (stop) shown.push(`Heard "${n.guess}" and used ${stop.city.name}. Check it is right.`)
    } else if (!stops.some((s) => s.start > n.at && wordsBetween(n.at, s.start) <= 4)) shown.push(n.text)
  }

  return {
    stops: stops.map((s, i) => ({ place: toPlace(s.city), arrivalMode: i === 0 ? null : s.arrival, heard: s.heard, guessed: s.guessed })),
    notes: [...new Set(shown)],
    cleaned: cleanTranscript(transcript),
  }
}

/** Travel words strong enough to trust a misspelt city after them. "And" and "then" are not: "and Took the train". */
const GUESS_CUES = new Set(['to', 'into', 'onto', 'in', 'at', 'from', 'visited', 'reached', 'toward', 'towards', 'via', 'through'])

/**
 * A capitalised word that is no city, after a travel word or a correction. Speech recognition often
 * misspells places ("Puerto" for Porto, "Dijian" for Dijon), so the nearest big city with the same
 * first letter is used, and the person is told. A country or an unknown name becomes a note instead.
 */
function unknownName(tokens: Token[], i: number, g: Gazetteer, correcting: boolean, previous: City | null, arrival: Mode | null): Match | { note: string } | null {
  const t = tokens[i]
  if (!t.cap || t.norm.length < 4) return null
  const cue = wordBefore(tokens, i)?.norm
  if (!correcting && !(cue && GUESS_CUES.has(cue))) return null
  if (g.countries.has(t.norm) || US_STATES[t.norm]) return { note: `${t.raw} is a country or state. Name a city in it to add a stop.` }
  const allowed = t.norm.length >= 6 ? 2 : 1
  // A guess on a road, rail or ferry leg must be within reach of the stop before. Tianjin is not a ferry ride from Helsinki.
  const reachKm = previous && arrival && arrival !== 'plane' ? GUESS_REACH_KM : Infinity
  let bestDistance = allowed + 1
  let pool: City[] = []
  for (const [key, list] of g.byName) {
    if (key[0] !== t.norm[0] || key.includes(' ') || Math.abs(key.length - t.norm.length) > allowed) continue
    const big = list.filter((c) => c.population >= BIG_CITY && (!previous || distanceKm(c.unit, previous.unit) <= reachKm))
    if (big.length === 0) continue
    const distance = editDistance(t.norm, key, allowed)
    if (distance > allowed || distance > bestDistance) continue
    if (distance < bestDistance) pool = []
    bestDistance = distance
    pool.push(...big)
  }
  if (pool.length === 0) return { note: `No city called "${t.raw}" was found.` }
  // Equally close spellings are settled like any same-named cities: by size and by nearness to the last stop.
  const city = pick(pool.sort((a, b) => b.population - a.population), null, previous, arrival)
  return { key: t.norm, candidates: [city], start: i, end: i + 1 }
}

/** How far a guessed city may be from the stop before it on a road, rail or ferry leg. */
const GUESS_REACH_KM = 1500
