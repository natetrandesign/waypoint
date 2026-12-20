import { describe, expect, it } from 'vitest'
import { loadCities } from '../geo/places'
import { readModelTrip, resolveModelTrip } from './model'

describe('model answers', () => {
  it('finds the state the model named', async () => {
    const cities = await loadCities()
    const trip = readModelTrip({
      stops: [
        { name: 'Boston', country: 'US', region: 'MA', arrivalMode: null },
        { name: 'Portland', country: 'US', region: 'ME', arrivalMode: 'car' },
      ],
      notes: [],
    })
    const parsed = resolveModelTrip(trip, 'Boston then drove to Portland, Maine', cities)
    expect(parsed.stops.map((s) => `${s.place.name} ${s.place.region}`)).toEqual(['Boston MA', 'Portland ME'])
    expect(parsed.stops[1].arrivalMode).toBe('car')
  })

  it('takes Saint Louis and English names the list spells another way', async () => {
    const cities = await loadCities()
    const trip = readModelTrip({
      stops: [
        { name: 'Saint Louis', country: 'US', region: 'MO', arrivalMode: null },
        { name: 'Geneva', country: 'CH', region: null, arrivalMode: 'plane' },
      ],
      notes: [],
    })
    const parsed = resolveModelTrip(trip, '', cities)
    expect(parsed.stops.map((s) => `${s.place.name} ${s.place.country}`)).toEqual(['St. Louis US', 'Genève CH'])
  })

  it('leaves out a city it cannot find and says so, and the next stop becomes the start', async () => {
    const cities = await loadCities()
    const trip = readModelTrip({
      stops: [
        { name: 'Qwzxville', country: 'US', region: null, arrivalMode: null },
        { name: 'Denver', country: 'US', region: 'CO', arrivalMode: 'plane' },
      ],
      notes: [],
    })
    const parsed = resolveModelTrip(trip, '', cities)
    expect(parsed.stops).toHaveLength(1)
    expect(parsed.stops[0].arrivalMode).toBeNull()
    expect(parsed.notes).toEqual(['Could not find Qwzxville in the city list.'])
  })

  it('refuses a malformed answer', () => {
    expect(() => readModelTrip({ stops: [{ name: 'Rome', country: 'Italy', region: null, arrivalMode: null }], notes: [] })).toThrow('two-letter')
    expect(() => readModelTrip({ stops: [{ name: 'Rome', country: 'IT', region: null, arrivalMode: 'bike' }], notes: [] })).toThrow('unknown')
    expect(() => readModelTrip({ stops: [] })).toThrow('notes')
  })
})
