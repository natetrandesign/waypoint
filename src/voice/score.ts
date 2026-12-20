import { CITY_ALIASES, normalizeName } from '../geo/places'
import type { ParsedTrip } from './parse'

/** One spoken test trip and what it should come out as. Written blind, before the parser was seen. */
export interface SimCase {
  id: number
  voice_note: string
  script: string
  truth: {
    stops: { name: string; country: string; region: string | null }[]
    modes: ('plane' | 'car' | 'train' | 'boat' | 'unspecified')[]
  }
}

export interface CaseScore {
  id: number
  /** Stops in the right place, out of the stops expected. */
  stopsRight: number
  stopsTotal: number
  /** True when the count and every stop match, in order. */
  routeRight: boolean
  modesRight: number
  modesTotal: number
  /** Route and every mode right. */
  perfect: boolean
  got: string
}

/** The script as a speech engine would hear it: pause marks removed. */
export const spoken = (script: string) => script.replace(/\[\[pause \d+(\.\d+)?\]\]/g, ' ').replace(/\s+/g, ' ').trim()

export function scoreCase(c: SimCase, parsed: ParsedTrip): CaseScore {
  const want = c.truth.stops
  const got = parsed.stops
  let stopsRight = 0
  want.forEach((w, i) => {
    const s = got[i]
    if (!s) return
    // English names count for the local spelling the city list uses: Geneva for Genève.
    const wantName = normalizeName(w.name)
    const gotName = normalizeName(s.place.name)
    const nameOk = gotName === wantName || CITY_ALIASES[wantName] === gotName
    const regionOk = !w.region || s.place.region === w.region
    if (nameOk && s.place.country === w.country && regionOk) stopsRight++
  })
  const routeRight = got.length === want.length && stopsRight === want.length
  let modesRight = 0
  c.truth.modes.forEach((m, i) => {
    const s = got[i + 1]
    if (!s) return
    const g = s.arrivalMode ?? 'unspecified'
    if (g === m) modesRight++
  })
  const gotText = got.map((s, i) => (i === 0 ? '' : ` -${s.arrivalMode ?? '?'}-> `) + `${s.place.name} ${s.place.region ?? s.place.country}`).join('')
  return {
    id: c.id,
    stopsRight,
    stopsTotal: want.length,
    routeRight,
    modesRight,
    modesTotal: c.truth.modes.length,
    perfect: routeRight && modesRight === c.truth.modes.length,
    got: gotText,
  }
}

export function summarize(scores: CaseScore[]) {
  const sum = (f: (s: CaseScore) => number) => scores.reduce((a, s) => a + f(s), 0)
  return {
    stops: `${sum((s) => s.stopsRight)}/${sum((s) => s.stopsTotal)}`,
    routes: `${scores.filter((s) => s.routeRight).length}/${scores.length}`,
    modes: `${sum((s) => s.modesRight)}/${sum((s) => s.modesTotal)}`,
    perfect: `${scores.filter((s) => s.perfect).length}/${scores.length}`,
  }
}
