import { beforeAll, describe, expect, it } from 'vitest'
import { type City, loadCities, searchCities } from '../geo/places'
import { cleanTranscript, parseTrip } from './parse'

let cities: City[]
beforeAll(async () => {
  cities = await loadCities()
})

const route = (text: string) => parseTrip(text, cities).stops.map((s, i) => (i === 0 ? s.place.name : `${s.arrivalMode ?? '?'} ${s.place.name}`))

describe('cleaning a transcript', () => {
  it('takes out ums, ahs and other fillers', () => {
    expect(cleanTranscript('Um, so we, uh, started in Lisbon, you know, and then, er, ah, flew to Paris. Hmm.')).toBe(
      'So we, started in Lisbon, and then, flew to Paris.',
    )
  })
  it('folds a stutter', () => {
    expect(cleanTranscript('we we flew to to Rome')).toBe('We flew to Rome')
  })
})

describe('reading a spoken trip', () => {
  it('reads stops in order with the way each was reached', () => {
    expect(route('Um, we started in Lisbon, uh, took the train up to Porto, and then we flew to Barcelona.')).toEqual([
      'Lisbon',
      'train Porto',
      'plane Barcelona',
    ])
  })

  it('leaves a leg open when the way was never said', () => {
    expect(route('Started in Lisbon, then Madrid, then we drove to Seville')).toEqual(['Lisbon', '? Madrid', 'car Sevilla'])
  })

  it('does not take everyday words for cities', () => {
    expect(route('We flew to Rome. It was nice, I was reading most of the way on my mobile, then drove to Florence.')).toEqual([
      'Rome',
      'car Florence',
    ])
  })

  it('takes a mode said after the city for the leg that ended there', () => {
    expect(route('Lisbon first, then we got to Porto by train, then on to Madrid')).toEqual(['Lisbon', 'train Porto', '? Madrid'])
  })

  it('replaces a city the speaker corrects', () => {
    expect(route('We started in Paris, then went to Lyon, no wait, it was Dijon, by train')).toEqual(['Paris', 'train Dijon'])
  })

  it('reads "from" as where a leg starts, even when said second', () => {
    expect(route('We flew into Vegas from Denver, then drove to Phoenix')).toEqual(['Denver', 'plane Las Vegas', 'car Phoenix'])
  })

  it('uses the state or nearby city the speaker names', () => {
    const stops = parseTrip('From Boston we drove up to Portland, Maine, then to Cambridge, the one near Boston', cities).stops
    expect(stops.map((s) => s.place.region)).toEqual(['MA', 'ME', 'MA'])
  })

  it('keeps a round trip but not a place only remembered', () => {
    expect(route('We drove from Sydney to Canberra and then drove back to Sydney. I loved the food in Canberra.')).toEqual([
      'Sydney',
      'car Canberra',
      'car Sydney',
    ])
  })

  it('guesses a misheard city name and says so', () => {
    const parsed = parseTrip('We started in Lisbon and took the train to Puerto', cities)
    expect(parsed.stops.map((s) => s.place.name)).toEqual(['Lisbon', 'Porto'])
    expect(parsed.stops[1].guessed).toBe(true)
    expect(parsed.notes.join(' ')).toContain('Puerto')
  })

  it('says when a country was named instead of a city', () => {
    expect(parseTrip('We flew to Japan', cities).notes[0]).toContain('Japan is a country')
  })
})

describe('city search aliases', () => {
  it('finds Geneva in Switzerland when it is typed in English', () => {
    expect(searchCities(cities, 'Geneva')[0].country).toBe('CH')
  })
})

describe('the examples shown before speaking', () => {
  it('each read as the trip it describes', async () => {
    const { VOICE_EXAMPLES } = await import('./examples')
    expect(VOICE_EXAMPLES.map(route)).toEqual([
      ['Lisbon', 'train Porto', 'plane Barcelona'],
      ['Chicago', 'plane Denver', 'car Salt Lake City'],
      ['Helsinki', 'boat Tallinn', 'car Riga'],
    ])
  })
})
