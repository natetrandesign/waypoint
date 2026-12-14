import { describe, expect, it } from 'vitest'
import { toUnit } from './math'
import { countryAt, editDistance, loadCities, nearestCity, placeLine, sampleLocations, searchCities, waterAt, waterShare } from './places'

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

describe('forgiving search', () => {
  it('finds a city by a common short name', async () => {
    const cities = await loadCities()
    expect(searchCities(cities, 'NYC')[0].name).toBe('New York City')
    expect(searchCities(cities, 'München')[0].name).toBe('Munich')
  })
  it('forgives a slip in spelling', async () => {
    const cities = await loadCities()
    expect(searchCities(cities, 'Sprngfield')[0].name).toBe('Springfield')
    expect(searchCities(cities, 'Barcelnoa')[0].name).toBe('Barcelona')
  })
  it('still finds nothing for nonsense', async () => {
    expect(searchCities(await loadCities(), 'qqqqzzzz')).toEqual([])
  })
  it('tells same-named cities apart by region', async () => {
    const lines = searchCities(await loadCities(), 'Springfield').map((c) => placeLine(c.country, c.region))
    expect(new Set(lines).size).toBe(lines.length)
  })
  it('counts edits', () => {
    expect(editDistance('sprngfield', 'springfield', 2)).toBe(1)
    expect(editDistance('barcelnoa', 'barcelona', 2)).toBe(1)
    expect(editDistance('abc', 'xyz', 1)).toBe(2)
  })
})
