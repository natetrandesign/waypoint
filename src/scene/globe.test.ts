import { describe, expect, it } from 'vitest'
import { toUnit } from '../geo/math'
import { buildGlobeGeometry, triangulatePolygon } from './globe'

describe('land across the date line', () => {
  it('keeps an island that crosses it in one piece', () => {
    const out: number[] = []
    triangulatePolygon([[[179, 71], [-179, 71], [-179, 72], [179, 72], [179, 71]]], out)
    const lons = out.filter((_, i) => i % 2 === 0)
    expect(Math.max(...lons) - Math.min(...lons)).toBeCloseTo(2)
  })

  it('leaves the sea between Greenland and Norway empty', () => {
    const at = buildGlobeGeometry().land.getAttribute('position')
    // Open water, with no island within two degrees.
    for (const [lat, lon] of [[71, 2], [69, 0]]) {
      const p = toUnit(lat, lon)
      let nearest = -1
      for (let i = 0; i < at.count; i++) nearest = Math.max(nearest, (at.getX(i) * p[0] + at.getY(i) * p[1] + at.getZ(i) * p[2]) / 1.0003)
      expect((Math.acos(Math.min(1, nearest)) * 180) / Math.PI).toBeGreaterThan(2)
    }
  })
})
