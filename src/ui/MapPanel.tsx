import { Plus, Search } from 'lucide-react'
import { type City, placeLine } from '../geo/places'
import { distanceKm, toUnit } from '../geo/math'
import { type Stop, formatMiles } from '../state/trip'

/** What the last tap on the map led to. */
export type Tapped = { kind: 'offered' | 'added'; city: City } | { kind: 'missed' } | null

interface Props {
  stops: readonly Stop[]
  tapped: Tapped
  /** True until a city has been added from the map, while people may not know that it can be tapped. */
  hint: boolean
  onAdd: (city: City) => void
  onClose: () => void
  onSearch: () => void
  onCities: () => void
}

const MISSED = 'No city there. Tap closer to a light.'

/** What stands at the foot of the map: the city that was tapped, word that it was added, or what to do first. */
export function MapPanel({ stops, tapped, hint, onAdd, onClose, onSearch, onCities }: Props) {
  const count = stops.length
  const last = stops[count - 1]

  if (tapped?.kind === 'offered') {
    const { city } = tapped
    const km = last && distanceKm(toUnit(last.lat, last.lon), city.unit)
    const here = last && last.lat === city.lat && last.lon === city.lon
    return (
      <div key="offered" className="map-panel" data-screen="map" role="group" aria-label={city.name}>
        <div role="status">
          <h2>{city.name}</h2>
          <p>
            {placeLine(city.country, city.region)}
            {here ? '. This is already your last stop.' : last && `, ${formatMiles(km)} from ${last.name}`}
          </p>
        </div>
        <div className="map-actions">
          {!here && (
            <button className="button button-primary" onClick={() => onAdd(city)}>
              <Plus size={18} strokeWidth={2.2} aria-hidden />
              Add as stop {count + 1}
            </button>
          )}
          <button className="button button-soft" onClick={onClose}>
            {here ? 'Close' : 'Not now'}
          </button>
        </div>
      </div>
    )
  }

  if (tapped?.kind === 'added')
    return (
      <div key="added" className="map-panel" data-screen="map" role="group" aria-label="City added">
        <div role="status">
          <h2>{tapped.city.name} added to Cities</h2>
          <p>It is stop {count}. In Cities you can change the order and how you travel.</p>
        </div>
        <div className="map-actions">
          <button className="button button-primary" onClick={onCities}>
            Open Cities
          </button>
          <button className="button button-soft" onClick={onClose}>
            Keep adding
          </button>
        </div>
      </div>
    )

  const missed = tapped?.kind === 'missed'
  if (count < 2)
    return (
      <div key="first" className="map-panel" data-screen="map">
        <h2>{count === 0 ? 'No route yet' : 'One stop so far'}</h2>
        <p role="status">{missed ? MISSED : count === 0 ? 'Tap a city on the map to start there, or search for one.' : 'Tap the next city on the map, or search for it.'}</p>
        <button className="button button-primary" onClick={onSearch}>
          <Search size={18} strokeWidth={2.2} aria-hidden />
          Search for a city
        </button>
      </div>
    )

  // A route speaks for itself, so after the first city has been added this way it has the screen alone.
  if (!hint && !missed) return null
  return (
    <p key="hint" className="map-hint" data-screen="map" role="status">
      {missed ? MISSED : 'Tap a city to add it'}
    </p>
  )
}
