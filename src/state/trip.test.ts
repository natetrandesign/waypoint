import { describe, expect, it } from 'vitest'
import { EMPTY_TRIP, SAMPLE_TRIP, firstDateConflict, formatDate, formatDateRange, tripDays, tripReducer } from './trip'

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
