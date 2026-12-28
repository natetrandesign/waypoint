import { describe, expect, it } from 'vitest'
import { EMPTY_TRIP, SAMPLE_TRIP, firstDateConflict, formatDate, formatDateRange, autoTitle, defaultMode, formatMiles, mergeRepeats, placeCount, tripDays, tripReducer } from './trip'

const place = (name: string, lat: number, lon: number) => ({ name, country: 'XX', lat, lon })

describe('trip reducer', () => {
  it('adds stops and guesses the mode of the leg from its distance', () => {
    let t = tripReducer(EMPTY_TRIP, { type: 'addStop', id: 'a', place: place('Lisbon', 38.72, -9.13) })
    t = tripReducer(t, { type: 'addStop', id: 'b', place: place('Porto', 41.15, -8.61) })
    t = tripReducer(t, { type: 'addStop', id: 'c', place: place('Tokyo', 35.68, 139.69) })
    expect(t.stops.map((s) => s.name)).toEqual(['Lisbon', 'Porto', 'Tokyo'])
    expect(t.stops[0].modeToNext).toBe('car')
    expect(t.stops[1].modeToNext).toBe('plane')
  })

  it('moves a stop and keeps its date with it', () => {
    const t = tripReducer(SAMPLE_TRIP, { type: 'moveStop', from: 0, to: 2 })
    expect(t.stops.map((s) => s.id)).toEqual(['s-porto', 's-seville', 's-lisbon', 's-barcelona', 's-lisbon-2'])
    expect(t.stops[2].date).toBe('2026-05-03')
  })

  it('rejects a move outside the list', () => {
    expect(() => tripReducer(SAMPLE_TRIP, { type: 'moveStop', from: 0, to: 9 })).toThrow()
  })

  it('flags dates that run backwards and sortByDate fixes them', () => {
    expect(firstDateConflict(SAMPLE_TRIP.stops)).toBe(-1)
    const moved = tripReducer(SAMPLE_TRIP, { type: 'moveStop', from: 0, to: 2 })
    expect(firstDateConflict(moved.stops)).toBe(2)
    const sorted = tripReducer(moved, { type: 'sortByDate' })
    expect(firstDateConflict(sorted.stops)).toBe(-1)
    expect(sorted.stops[0].id).toBe('s-lisbon')
  })

  it('sortByDate leaves undated stops where they are', () => {
    const t = tripReducer(SAMPLE_TRIP, { type: 'setDate', id: 's-seville', date: null })
    const moved = tripReducer(t, { type: 'moveStop', from: 0, to: 4 })
    const sorted = tripReducer(moved, { type: 'sortByDate' })
    expect(sorted.stops[1].id).toBe('s-seville')
  })
})

describe('dates', () => {
  it('formats without time zone drift', () => {
    expect(formatDate('2026-03-06')).toBe('Mar 6, 2026')
  })
  it('formats ranges', () => {
    expect(formatDateRange(SAMPLE_TRIP.stops)).toBe('May 3 to 18, 2026')
    expect(tripDays(SAMPLE_TRIP.stops)).toBe(16)
  })
})

describe('mileage', () => {
  it('formats kilometres as whole miles', () => {
    expect(formatMiles(1609.344)).toBe('1,000 mi')
  })
})

describe('repeated stops', () => {
  const stop = (id: string, lat: number, lon: number, date: string | null, mode: 'plane' | 'car' = 'plane') => ({ id, name: id, country: 'US', lat, lon, date, modeToNext: mode })
  it('joins the same place twice in a row and keeps other stops', () => {
    const merged = mergeRepeats([stop('a', 1, 1, null), stop('a2', 1, 1, '2026-05-02', 'car'), stop('b', 2, 2, null)])
    expect(merged.map((s) => s.id)).toEqual(['a', 'b'])
    expect(merged[0].date).toBe('2026-05-02')
    expect(merged[0].modeToNext).toBe('car')
  })
  it('keeps a return to an earlier place when another stop is between', () => {
    expect(mergeRepeats([stop('a', 1, 1, null), stop('b', 2, 2, null), stop('a2', 1, 1, null)])).toHaveLength(3)
  })
  it('joins a run of three', () => {
    expect(mergeRepeats([stop('a', 1, 1, '2026-01-01'), stop('a2', 1, 1, '2026-01-05'), stop('a3', 1, 1, null)])).toHaveLength(1)
  })
})

describe('first guess at travel mode', () => {
  it('keeps a road trip on the road for long drives', () => {
    expect(defaultMode('car', 1200, 0)).toBe('car')
    expect(defaultMode(null, 1200, 0)).toBe('plane')
    expect(defaultMode('car', 2500, 0)).toBe('plane')
  })
  it('flies across open water', () => {
    expect(defaultMode('car', 300, 0.8)).toBe('plane')
  })
  it('drives a short first leg', () => {
    expect(defaultMode(null, 180, 0.1)).toBe('car')
  })
})

describe('places and titles', () => {
  const stop = (name: string, lat: number, lon: number) => ({ id: name + lat, name, country: 'US', lat, lon, date: null, modeToNext: 'plane' as const })
  const loop = [stop('San Francisco', 37.8, -122.4), stop('Tokyo', 35.7, 139.7), stop('San Francisco', 37.8, -122.4)]
  it('does not count the return home as a new place', () => {
    expect(placeCount(loop)).toBe(2)
  })
  it('keeps the words of a title that is left off', () => {
    const off = tripReducer(SAMPLE_TRIP, { type: 'showTitle', show: false })
    expect(off).toEqual({ ...SAMPLE_TRIP, showTitle: false })
    expect(tripReducer(off, { type: 'showTitle', show: true })).toEqual(SAMPLE_TRIP)
  })

  it('names an untitled trip from its stops', () => {
    expect(autoTitle(loop)).toBe('San Francisco round trip')
    expect(autoTitle(loop.slice(0, 2))).toBe('San Francisco to Tokyo')
    expect(autoTitle([])).toBe('My trip')
  })
})
