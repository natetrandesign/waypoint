// Builds src/data/cities.json from the all-the-cities package (GeoNames data, CC BY 4.0).
// Rows are [name, countryCode, lat, lon, population, region?], sorted by population descending.
// The region is kept only where GeoNames uses letters for it (US states, for example), to tell same-named cities apart.
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const all = require('all-the-cities')
const MIN_POPULATION = 15000

const rows = all
  .filter((c) => c.population >= MIN_POPULATION)
  .sort((a, b) => b.population - a.population)
  .map((c) => {
    const row = [
      c.name,
      c.country,
      Math.round(c.loc.coordinates[1] * 1000) / 1000,
      Math.round(c.loc.coordinates[0] * 1000) / 1000,
      c.population,
    ]
    if (/^[A-Z]{2,3}$/.test(c.adminCode ?? '')) row.push(c.adminCode)
    return row
  })

writeFileSync(new URL('../src/data/cities.json', import.meta.url), JSON.stringify(rows))
console.log(`wrote ${rows.length} cities`)
