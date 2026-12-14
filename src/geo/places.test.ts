import { describe, expect, it } from 'vitest'
import { toUnit } from './math'
import { countryAt, loadCities, nearestCity, sampleLocations, searchCities, waterAt, waterShare } from './places'

describe('places', () => {
  it('finds the country under a point', () => {
    expect(countryAt(40.4, -3.7)).toBe('Spain')
    expect(countryAt(35.68, 139.69)).toBe('Japan')
    expect(countryAt(64.5, 100)).toBe('Russia')
    expect(countryAt(30, -40)).toBeNull()
  })

  it('names the water when there is no country', () => {
    expect(waterAt(30, -40)).toBe('Atlantic Ocean')
    expect(waterAt(36, 18)).toBe('Mediterranean Sea')
    expect(waterAt(0, -150)).toBe('Pacific Ocean')
  })

  it('searches cities by prefix, ignoring accents and case', async () => {
    const cities = await loadCities()
    expect(searchCities(cities, 'lisb')[0].name).toBe('Lisbon')
    expect(searchCities(cities, 'sao pau')[0].name).toBe('São Paulo')
    expect(searchCities(cities, 'x')).toEqual([])
    expect(searchCities(cities, 'zzzzqq')).toEqual([])
  })

  it('finds a sizeable city near a point', async () => {
    const cities = await loadCities()
    expect(nearestCity(cities, toUnit(48.86, 2.35), 100, 100000)?.name).toBe('Paris')
    expect(nearestCity(cities, toUnit(30, -40), 150, 100000)).toBeNull()
  })

  it('samples a leg and reports what it passes over', async () => {
    const cities = await loadCities()
    const s = sampleLocations(toUnit(38.72, -9.13), toUnit(41.39, 2.16), cities, 150)
    expect(s[0].primary).toBe('Portugal')
    expect(s[s.length - 1].primary).toBe('Spain')
  })

  it('measures how much of a leg is over water', () => {
    expect(waterShare(toUnit(40.42, -3.7), toUnit(48.86, 2.35))).toBeLessThan(0.3)
    expect(waterShare(toUnit(38.72, -9.13), toUnit(40.71, -74.0))).toBeGreaterThan(0.8)
  })
})
