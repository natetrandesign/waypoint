import { type Dispatch, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Mic, Search } from 'lucide-react'
import { type City, loadCities, placeLine, searchCities } from '../geo/places'
import type { View } from '../App'
import { EMPTY_TRIP, SAMPLE_TRIP, type Stop, type Trip, type TripAction, autoTitle, formatMiles, legDistanceKm } from '../state/trip'
import { Itinerary } from './Itinerary'
import { VoiceDialog } from './VoiceDialog'

interface Props {
  trip: Trip
  dispatch: Dispatch<TripAction>
  narrow: boolean
  /** On a phone, which screen is showing. Wider, the whole editor is always there. */
  view: View
}

function PlaceSearch({ dispatch, autoFocus, count, onVoice }: { dispatch: Dispatch<TripAction>; autoFocus: boolean; count: number; onVoice: () => void }) {
  const [query, setQuery] = useState('')
  const [cities, setCities] = useState<City[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [added, setAdded] = useState<{ text: string; count: number } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const listId = useId()

  useEffect(() => {
    loadCities().then(setCities, (e: unknown) => setLoadError(e instanceof Error ? e.message : String(e)))
  }, [])

  // Once another stop is added or one is removed, the message is out of date.
  const addedText = added && added.count === count && !query ? added.text : ''
  const results = useMemo(() => (cities ? searchCities(cities, query) : []), [cities, query])
  const open = query.trim().length >= 2
  useEffect(() => setActive(0), [query])

  const choose = (c: City) => {
    dispatch({ type: 'addStop', id: crypto.randomUUID(), place: { name: c.name, country: c.country, region: c.region, lat: c.lat, lon: c.lon } })
    setAdded({ text: `Added ${c.name} as stop ${count + 1}.`, count: count + 1 })
    setQuery('')
    inputRef.current?.focus()
  }

  return (
    <div className="search">
      <label htmlFor={inputId} className="visually-hidden">
        Add a stop
      </label>
      <div className="search-field">
        <Search size={18} strokeWidth={2} aria-hidden />
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="Add a stop: city name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (!open) return
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(a + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter' && results[active]) {
              e.preventDefault()
              choose(results[active])
            } else if (e.key === 'Escape') setQuery('')
          }}
        />
        {/* With no stops yet, "Say your route" is the main button below, so it is not offered twice. */}
        {count > 0 && (
          <button className="search-voice" onClick={onVoice} aria-label="Plan the route by voice" title="Plan the route by voice">
            <Mic size={18} strokeWidth={2} aria-hidden />
          </button>
        )}
      </div>
      {/* The new stop joins the end of the list, which can be off screen, so say it here too. */}
      <p className={addedText ? 'search-added' : 'visually-hidden'} role="status">
        {addedText}
      </p>
      {loadError && (
        <p className="notice notice-error" role="alert">
          The city list could not load. {loadError}
        </p>
      )}
      {open && !loadError && (
        <ul className="results" id={listId} role="listbox" aria-label="Matching cities">
          {!cities && <li className="results-empty">Loading cities</li>}
          {cities && results.length === 0 && (
            <li className="results-empty">No city found for "{query.trim()}". Check the spelling, or try the nearest larger town.</li>
          )}
          {results.map((c, i) => (
            <li
              key={`${c.name}-${c.lat}-${c.lon}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'result is-active' : 'result'}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                choose(c)
              }}
            >
              <span className="result-name">{c.name}</span>
              <span className="result-country">{placeLine(c.country, c.region)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** What the map is showing, in one line, so the route keeps the rest of the screen. */
function routeSummary(stops: readonly Stop[]): string {
  if (stops.length === 1) return 'Search above to add the next stop.'
  const km = stops.slice(1).reduce((sum, stop, i) => sum + legDistanceKm(stops[i], stop), 0)
  return `${stops.length} stops, ${formatMiles(km)}`
}

export function Editor({ trip, dispatch, narrow, view }: Props) {
  const titleId = useId()
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [voice, setVoice] = useState(false)
  const onRoute = narrow && view === 'route'

  const title = (
    <div className="field field-title">
      <label htmlFor={titleId} className="visually-hidden">
        Trip title
      </label>
      {/* The unseen copy sets the height, so a long title takes a second line instead of being cut. */}
      <div className="title-grow">
        <span aria-hidden>{trip.title || autoTitle(trip.stops)}</span>
        <textarea
          id={titleId}
          rows={1}
          value={trip.title}
          placeholder={autoTitle(trip.stops)}
          maxLength={48}
          onChange={(e) => dispatch({ type: 'setTitle', title: e.target.value.replace(/\s*\n\s*/g, ' ') })}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            e.currentTarget.blur()
          }}
        />
      </div>
    </div>
  )
  const clear = (
    <div className="itinerary-clear">
      {confirmingClear ? (
        <>
          <p>Remove every stop and start over?</p>
          <button
            className="button button-primary button-small"
            onClick={() => {
              setConfirmingClear(false)
              dispatch({ type: 'replace', trip: EMPTY_TRIP })
            }}
          >
            Remove every stop
          </button>
          <button className="button button-soft button-small" onClick={() => setConfirmingClear(false)} autoFocus>
            Keep the trip
          </button>
        </>
      ) : (
        <button className="button button-quiet" aria-label="Clear the trip" onClick={() => setConfirmingClear(true)}>
          Clear
        </button>
      )}
    </div>
  )

  return (
    <section className="editor" aria-label="Itinerary">
      <PlaceSearch dispatch={dispatch} autoFocus={trip.stops.length === 0} count={trip.stops.length} onVoice={() => setVoice(true)} />
      {voice && <VoiceDialog stops={trip.stops} dispatch={dispatch} onClose={() => setVoice(false)} />}

      {trip.stops.length === 0 ? (
        <div className="empty">
          <h2>Where did the trip start?</h2>
          <div className="empty-panel">
            <p>Search for your first stop above and add the rest in the order you went. Or say the whole route out loud.</p>
            <div className="empty-actions">
              <button className="button button-primary" onClick={() => setVoice(true)}>
                <Mic size={18} strokeWidth={2.2} aria-hidden />
                Say your route
              </button>
              <button className="button button-soft" onClick={() => dispatch({ type: 'replace', trip: SAMPLE_TRIP })}>
                Try the sample
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {onRoute && (
            <div className="route-panel">
              {title}
              <p>{routeSummary(trip.stops)}</p>
            </div>
          )}
          {/* Kept while the map is showing, so the same stop is still open on the way back. */}
          <Itinerary trip={trip} dispatch={dispatch} hidden={onRoute} title={onRoute ? null : title} clear={clear} />
        </>
      )}
    </section>
  )
}
