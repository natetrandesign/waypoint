import { type Dispatch, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from './restrictToVerticalAxis'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CarFront, GripVertical, Plane, Sailboat, Search, TrainFront, Trash2 } from 'lucide-react'
import { toUnit } from '../geo/math'
import { type City, countryName, loadCities, searchCities, waterShare } from '../geo/places'
import {
  EMPTY_TRIP,
  MODES,
  MODE_LABEL,
  type Mode,
  SAMPLE_TRIP,
  type Stop,
  type Trip,
  type TripAction,
  firstDateConflict,
  formatKm,
  legDistanceKm,
} from '../state/trip'

const MODE_ICON = { plane: Plane, car: CarFront, train: TrainFront, boat: Sailboat } as const

interface Props {
  trip: Trip
  dispatch: Dispatch<TripAction>
}

/** A gentle check, not a block: the globe has no roads or sea lanes, so say when a mode looks odd. */
function legWarning(a: Stop, b: Stop, mode: Mode): string | null {
  if (mode === 'plane') return null
  const water = waterShare(toUnit(a.lat, a.lon), toUnit(b.lat, b.lon))
  if (mode === 'boat') return water < 0.3 ? 'This boat leg runs mostly over land.' : null
  return water > 0.25 ? `This ${mode} leg crosses open water. Plane or boat may fit better.` : null
}

function ModePicker({ stop, next, dispatch }: { stop: Stop; next: Stop; dispatch: Dispatch<TripAction> }) {
  const km = legDistanceKm(stop, next)
  const warning = useMemo(() => legWarning(stop, next, stop.modeToNext), [stop, next])
  const name = useId()
  return (
    <div className="leg">
      <div className="leg-line" aria-hidden />
      <div className="leg-body">
        <fieldset className="segmented">
          <legend className="visually-hidden">
            How you travelled from {stop.name} to {next.name}
          </legend>
          {MODES.map((mode) => {
            const Icon = MODE_ICON[mode]
            return (
              <label key={mode} className="segment">
                <input
                  type="radio"
                  name={name}
                  value={mode}
                  checked={stop.modeToNext === mode}
                  onChange={() => dispatch({ type: 'setMode', id: stop.id, mode })}
                />
                <span>
                  <Icon size={16} strokeWidth={2} aria-hidden />
                  {MODE_LABEL[mode]}
                </span>
              </label>
            )
          })}
        </fieldset>
        <span className="leg-distance">{formatKm(km)}</span>
        {warning && <p className="leg-warning">{warning}</p>}
      </div>
    </div>
  )
}

function StopItem({ stop, index, next, dispatch }: { stop: Stop; index: number; next: Stop | null; dispatch: Dispatch<TripAction> }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id })
  const dateId = useId()
  return (
    <li ref={setNodeRef} className={isDragging ? 'stop-item is-dragging' : 'stop-item'} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <div className="stop">
        <button className="grip" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Reorder ${stop.name}, stop ${index + 1}`}>
          <GripVertical size={18} strokeWidth={2} aria-hidden />
        </button>
        <span className="stop-number" aria-hidden>
          {index + 1}
        </span>
        <div className="stop-place">
          <span className="stop-name">{stop.name}</span>
          <span className="stop-country">{countryName(stop.country)}</span>
        </div>
        <div className="stop-date">
          <label htmlFor={dateId}>Arrived</label>
          <input
            id={dateId}
            type="date"
            value={stop.date ?? ''}
            onChange={(e) => dispatch({ type: 'setDate', id: stop.id, date: e.target.value || null })}
          />
        </div>
        <button className="icon-button" onClick={() => dispatch({ type: 'removeStop', id: stop.id })} aria-label={`Remove ${stop.name}`}>
          <Trash2 size={17} strokeWidth={2} aria-hidden />
        </button>
      </div>
      {next && <ModePicker stop={stop} next={next} dispatch={dispatch} />}
    </li>
  )
}

function PlaceSearch({ dispatch, autoFocus }: { dispatch: Dispatch<TripAction>; autoFocus: boolean }) {
  const [query, setQuery] = useState('')
  const [cities, setCities] = useState<City[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const listId = useId()

  useEffect(() => {
    loadCities().then(setCities, (e: unknown) => setLoadError(e instanceof Error ? e.message : String(e)))
  }, [])

  const results = useMemo(() => (cities ? searchCities(cities, query) : []), [cities, query])
  const open = query.trim().length >= 2
  useEffect(() => setActive(0), [query])

  const choose = (c: City) => {
    dispatch({ type: 'addStop', id: crypto.randomUUID(), place: { name: c.name, country: c.country, lat: c.lat, lon: c.lon } })
    setQuery('')
    inputRef.current?.focus()
  }

  return (
    <div className="search">
      <label htmlFor={inputId}>Add a stop</label>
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
          placeholder="City name"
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
      </div>
      {loadError && (
        <p className="notice notice-error" role="alert">
          The city list could not load. {loadError}
        </p>
      )}
      {open && !loadError && (
        <ul className="results" id={listId} role="listbox" aria-label="Matching cities">
          {!cities && <li className="results-empty">Loading cities</li>}
          {cities && results.length === 0 && (
            <li className="results-empty">No city found for "{query.trim()}". Try the nearest larger town.</li>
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
              <span className="result-country">{countryName(c.country)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Editor({ trip, dispatch }: Props) {
  const titleId = useId()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const conflict = firstDateConflict(trip.stops)

  const stopLabel = (id: string | number) => {
    const index = trip.stops.findIndex((s) => s.id === id)
    if (index < 0) throw new Error(`Unknown stop id ${id}`)
    return { name: trip.stops[index].name, place: index + 1 }
  }
  // Screen reader text for reordering. The library default reads out raw ids.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${stopLabel(active.id).name}, stop ${stopLabel(active.id).place} of ${trip.stops.length}.`,
    onDragOver: ({ active, over }) => (over ? `${stopLabel(active.id).name} is over place ${stopLabel(over.id).place} of ${trip.stops.length}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `${stopLabel(active.id).name} dropped at place ${stopLabel(over.id).place} of ${trip.stops.length}.` : `${stopLabel(active.id).name} dropped.`),
    onDragCancel: ({ active }) => `Reordering cancelled. ${stopLabel(active.id).name} is back at place ${stopLabel(active.id).place}.`,
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = trip.stops.findIndex((s) => s.id === active.id)
    const to = trip.stops.findIndex((s) => s.id === over.id)
    dispatch({ type: 'moveStop', from, to })
  }

  return (
    <section className="editor" aria-label="Itinerary">
      <div className="field field-title">
        <label htmlFor={titleId}>Trip title</label>
        <input
          id={titleId}
          type="text"
          value={trip.title}
          placeholder="Iberia, May 2026"
          maxLength={48}
          onChange={(e) => dispatch({ type: 'setTitle', title: e.target.value })}
        />
      </div>

      {trip.stops.length === 0 ? (
        <div className="empty">
          <h2>Where did the trip start?</h2>
          <p>Add your first stop below, then the next ones in the order you went. Or look at a finished one first.</p>
          <button className="button button-soft" onClick={() => dispatch({ type: 'replace', trip: SAMPLE_TRIP })}>
            Load the sample trip
          </button>
        </div>
      ) : (
        <>
          {conflict >= 0 && (
            <div className="notice notice-warn" role="status">
              <p>
                {trip.stops[conflict].name} has an earlier date than a stop before it. Drag it up, or sort the stops by date.
              </p>
              <button className="button button-soft button-small" onClick={() => dispatch({ type: 'sortByDate' })}>
                Sort stops by date
              </button>
            </div>
          )}
          <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}
            accessibility={{
              announcements,
              screenReaderInstructions: { draggable: 'Press space to pick up a stop. Use the up and down arrow keys to move it, space to drop it, escape to cancel.' },
            }}
          >
            <SortableContext items={trip.stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <ol className="stops">
                {trip.stops.map((stop, i) => (
                  <StopItem key={stop.id} stop={stop} index={i} next={trip.stops[i + 1] ?? null} dispatch={dispatch} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        </>
      )}

      <PlaceSearch dispatch={dispatch} autoFocus={trip.stops.length === 0} />

      {trip.stops.length > 0 && (
        <div className="editor-foot">
          <button
            className="button button-quiet"
            onClick={() => {
              if (window.confirm('Remove every stop and start over?')) dispatch({ type: 'replace', trip: EMPTY_TRIP })
            }}
          >
            Clear the trip
          </button>
        </div>
      )}
    </section>
  )
}
