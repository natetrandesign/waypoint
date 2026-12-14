import { describe, expect, it } from 'vitest'
import { EMPTY_TRIP, SAMPLE_TRIP, type Stop, type Trip, firstDateConflict, formatDate, formatDateRange, autoTitle, defaultMode, formatMiles, mergeRepeats, placeCount, monthsBefore, stopsInSpan, tripDays, tripReducer } from './trip'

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

describe('mileage span', () => {
  const stop = (id: string, date: string | null): Stop => ({ id, name: id, country: 'XX', lat: 0, lon: 0, date, modeToNext: 'plane' })
  const trip = (spanMonths: Trip['spanMonths'], stops: Stop[]): Trip => ({ title: '', stops, spanMonths })

  it('formats kilometres as whole miles', () => {
    expect(formatMiles(1609.344)).toBe('1,000 mi')
  })
  it('steps back whole months and clamps to shorter months', () => {
    expect(monthsBefore('2026-05-18', 3)).toBe('2026-02-18')
    expect(monthsBefore('2026-05-31', 3)).toBe('2026-02-28')
    expect(monthsBefore('2026-02-10', 6)).toBe('2025-08-10')
    expect(monthsBefore('2026-05-18', 12)).toBe('2025-05-18')
  })
  it('keeps only the stops inside the window that ends at the latest date', () => {
    const stops = [stop('a', '2025-06-01'), stop('b', '2025-12-20'), stop('c', '2026-03-01'), stop('d', '2026-05-18')]
    expect(stopsInSpan(trip(3, stops)).stops.map((s) => s.id)).toEqual(['c', 'd'])
    expect(stopsInSpan(trip(6, stops)).stops.map((s) => s.id)).toEqual(['b', 'c', 'd'])
    expect(stopsInSpan(trip(9, stops)).stops.map((s) => s.id)).toEqual(['b', 'c', 'd'])
    const year = stopsInSpan(trip(12, stops))
    expect(year.stops.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(year.from).toBe('2025-05-18')
    expect(year.to).toBe('2026-05-18')
  })
  it('lets a stop without a date follow the dated stop before it', () => {
    const stops = [stop('lead', null), stop('a', '2025-06-01'), stop('mid', null), stop('d', '2026-05-18'), stop('tail', null)]
    const span = stopsInSpan(trip(3, stops))
    expect(span.stops.map((s) => s.id)).toEqual(['d', 'tail'])
    expect([...span.outside].sort()).toEqual(['a', 'lead', 'mid'])
  })
  it('keeps every stop when nothing is dated', () => {
    const span = stopsInSpan(trip(3, [stop('a', null), stop('b', null)]))
    expect(span.stops).toHaveLength(2)
    expect(span.from).toBeNull()
  })
  it('changes the span through the reducer', () => {
    expect(tripReducer(SAMPLE_TRIP, { type: 'setSpan', months: 6 }).spanMonths).toBe(6)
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
  it('names an untitled trip from its stops', () => {
    expect(autoTitle(loop)).toBe('San Francisco round trip')
    expect(autoTitle(loop.slice(0, 2))).toBe('San Francisco to Tokyo')
    expect(autoTitle([])).toBe('My trip')
  })
})
