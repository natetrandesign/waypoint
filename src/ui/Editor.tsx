import { type Dispatch, type ReactNode, type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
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
  /** On a phone, goes to another screen. Wider, everything is always there. */
  onView: (view: View) => void
  /** What stands at the foot of the map on a phone. It is given the way to the search field. */
  map: (onSearch: () => void) => ReactNode
}

function PlaceSearch({ inputRef, dispatch, autoFocus, count, onVoice }: { inputRef: RefObject<HTMLInputElement | null>; dispatch: Dispatch<TripAction>; autoFocus: boolean; count: number; onVoice: () => void }) {
  const [query, setQuery] = useState('')
  const [cities, setCities] = useState<City[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [added, setAdded] = useState<{ text: string; count: number } | null>(null)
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
    <>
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
            // The keyboard stays up after a stop is added, over the tabs. Return with nothing typed puts it away.
            if (e.key === 'Enter' && !query) e.currentTarget.blur()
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
    </>
  )
}

/** The whole trip in one line. */
function tripTotal(stops: readonly Stop[]): string {
  const km = stops.slice(1).reduce((sum, stop, i) => sum + legDistanceKm(stops[i], stop), 0)
  return `${stops.length} stops, ${formatMiles(km)}`
}

/** The trip's name, at the top of the list of cities, where it can be changed. */
function TripTitle({ trip, dispatch }: { trip: Trip; dispatch: Dispatch<TripAction> }) {
  const id = useId()
  return (
    <div className="field field-title">
      <label htmlFor={id} className="visually-hidden">
        Trip title
      </label>
      {/* The unseen copy sets the height, so a long title takes a second line instead of being cut. */}
      <div className="title-grow">
        <span aria-hidden>{trip.title || autoTitle(trip.stops)}</span>
        <textarea
          id={id}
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
}

export function Editor({ trip, dispatch, narrow, onView, map }: Props) {
  const [confirmingClear, setConfirmingClear] = useState(false)
  const [voice, setVoice] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const count = trip.stops.length

  /** From the map to the search field. The field has to be there before the tap is over, or iOS keeps its keyboard down. */
  const openSearch = () => {
    flushSync(() => onView('cities'))
    searchRef.current?.focus()
  }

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
      <div className="search" data-screen="cities">
        <PlaceSearch inputRef={searchRef} dispatch={dispatch} autoFocus={!narrow && count === 0} count={count} onVoice={() => setVoice(true)} />
      </div>
      {/* A whole route has arrived at once, so show it. */}
      {voice && <VoiceDialog stops={trip.stops} dispatch={dispatch} onAdded={() => onView('map')} onClose={() => setVoice(false)} />}

      {count === 0 ? (
        <div className="empty" data-screen="cities">
          <h2>Where did the trip start?</h2>
          <div className="empty-panel">
            <p>Search for your first stop above and add the rest in the order you went. Or say the whole route out loud.</p>
            <div className="empty-actions">
              <button className="button button-primary" onClick={() => setVoice(true)}>
                <Mic size={18} strokeWidth={2.2} aria-hidden />
                Say your route
              </button>
              <button
                className="button button-soft"
                onClick={() => {
                  dispatch({ type: 'replace', trip: SAMPLE_TRIP })
                  onView('map')
                }}
              >
                Try the sample
              </button>
            </div>
          </div>
        </div>
      ) : (
        <Itinerary trip={trip} dispatch={dispatch} title={<TripTitle trip={trip} dispatch={dispatch} />} clear={clear} total={count > 1 ? tripTotal(trip.stops) : null} />
      )}

      {narrow && count > 1 && (
        <p className="visually-hidden" data-screen="map">
          {trip.title || autoTitle(trip.stops)}. {tripTotal(trip.stops)}. Cities can also be added by name in Cities.
        </p>
      )}
      {narrow && map(openSearch)}
    </section>
  )
}
