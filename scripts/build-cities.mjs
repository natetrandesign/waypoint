// Builds src/data/cities.json from the all-the-cities package (GeoNames data, CC BY 4.0).
// Rows are [name, countryCode, lat, lon, population], sorted by population descending.
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const all = require('all-the-cities')
const MIN_POPULATION = 15000

const rows = all
  .filter((c) => c.population >= MIN_POPULATION)
  .sort((a, b) => b.population - a.population)
  .map((c) => [
    c.name,
    c.country,
    Math.round(c.loc.coordinates[1] * 1000) / 1000,
    Math.round(c.loc.coordinates[0] * 1000) / 1000,
    c.population,
  ])

writeFileSync(new URL('../src/data/cities.json', import.meta.url), JSON.stringify(rows))
console.log(`wrote ${rows.length} cities`)
