import { describe, expect, it } from 'vitest'
import { angleBetween, distanceKm, dot, fromUnit, rotateAround, signedAngle, slerp, tangentAt, toUnit } from './math'

const lisbon = toUnit(38.72, -9.14)
const porto = toUnit(41.15, -8.61)
const tokyo = toUnit(35.68, 139.69)

describe('sphere math', () => {
  it('round trips lat and lon', () => {
    const { lat, lon } = fromUnit(toUnit(-33.87, 151.21))
    expect(lat).toBeCloseTo(-33.87, 6)
    expect(lon).toBeCloseTo(151.21, 6)
  })

  it('measures Lisbon to Porto at about 274 km', () => {
    expect(distanceKm(lisbon, porto)).toBeGreaterThan(265)
    expect(distanceKm(lisbon, porto)).toBeLessThan(285)
  })

  it('slerp stays on the sphere and hits both ends', () => {
    const mid = slerp(lisbon, tokyo, 0.5)
    expect(Math.hypot(...mid)).toBeCloseTo(1, 9)
    expect(angleBetween(slerp(lisbon, tokyo, 0), lisbon)).toBeCloseTo(0, 6)
    expect(angleBetween(slerp(lisbon, tokyo, 1), tokyo)).toBeCloseTo(0, 6)
    expect(angleBetween(lisbon, mid)).toBeCloseTo(angleBetween(mid, tokyo), 6)
  })

  it('tangent is perpendicular to position and points toward the destination', () => {
    const t = tangentAt(lisbon, porto, 0)
    expect(dot(t, lisbon)).toBeCloseTo(0, 9)
    expect(dot(t, porto)).toBeGreaterThan(0)
  })

  it('rotateAround by the signed angle maps one tangent onto another', () => {
    const a = tangentAt(lisbon, porto, 0)
    const b = tangentAt(lisbon, tokyo, 0)
    const r = rotateAround(a, lisbon, signedAngle(a, b, lisbon))
    expect(angleBetween(r, b)).toBeCloseTo(0, 6)
  })
})
