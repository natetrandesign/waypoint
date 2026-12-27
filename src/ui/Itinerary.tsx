import { type Dispatch, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CarFront, ChevronLeft, ChevronRight, Plane, Sailboat, TrainFront, Trash2 } from 'lucide-react'
import { toUnit } from '../geo/math'
import { placeLine, waterShare } from '../geo/places'
import {
  MODES,
  MODE_LABEL,
  type Mode,
  type Stop,
  type Trip,
  type TripAction,
  formatMiles,
  legDistanceKm,
  samePlace,
  WATER_CROSSING,
  WATER_MIN_KM,
} from '../state/trip'
import { EASE, EASE_MOVE, STANDARD, reducedMotion } from './motion'

const MODE_ICON = { plane: Plane, car: CarFront, train: TrainFront, boat: Sailboat } as const

/** A gentle check, not a block: the globe has no roads or sea lanes, so say when a mode looks odd. */
function legWarning(a: Stop, b: Stop, mode: Mode): string | null {
  if (mode === 'plane') return null
  const water = waterShare(toUnit(a.lat, a.lon), toUnit(b.lat, b.lon))
  if (mode === 'boat') return water < 0.3 ? 'This boat leg runs mostly over land.' : null
  return water > WATER_CROSSING && legDistanceKm(a, b) >= WATER_MIN_KM ? `This ${mode} leg crosses open water. Plane or boat may fit better.` : null
}

function ModePicker({ stop, next, dispatch }: { stop: Stop; next: Stop; dispatch: Dispatch<TripAction> }) {
  const km = legDistanceKm(stop, next)
  const repeat = samePlace(stop, next)
  const warning = useMemo(() => (repeat ? null : legWarning(stop, next, stop.modeToNext)), [stop, next, repeat])
  const name = useId()
  return (
    <div className="leg">
      <fieldset className="segmented segmented-icons">
        <legend className="visually-hidden">
          How you travelled from {stop.name} to {next.name}
        </legend>
        {MODES.map((mode) => {
          const Icon = MODE_ICON[mode]
          return (
            <label key={mode} className="segment" title={MODE_LABEL[mode]}>
              <input
                type="radio"
                name={name}
                value={mode}
                checked={stop.modeToNext === mode}
                onChange={() => dispatch({ type: 'setMode', id: stop.id, mode })}
              />
              {/* Picture only. The name stays for screen readers, and the label's title shows it on hover. */}
              <span>
                <Icon size={20} strokeWidth={1.75} aria-hidden />
                <span className="visually-hidden">{MODE_LABEL[mode]}</span>
              </span>
            </label>
          )
        })}
      </fieldset>
      <span className="leg-distance">{formatMiles(km)}</span>
      {repeat && <p className="leg-warning">Same place as the stop before. The video shows them as one stop.</p>}
      {warning && <p className="leg-warning">{warning}</p>}
    </div>
  )
}

interface Props {
  trip: Trip
  dispatch: Dispatch<TripAction>
  title: ReactNode
  clear: ReactNode
  /** Stops and miles, once there are miles. */
  total: string | null
}

/** The trip as one line of stops running down the page, drawn like the route on the map. One stop at a time is open for editing. */
export function Itinerary({ trip, dispatch, title, clear, total }: Props) {
  const { stops } = trip
  const [chosenId, setChosenId] = useState(stops[0].id)
  const [moved, setMoved] = useState('')
  const lineRef = useRef<HTMLOListElement>(null)
  const earlierRef = useRef<HTMLButtonElement>(null)
  const laterRef = useRef<HTMLButtonElement>(null)
  const lastMove = useRef<-1 | 1 | null>(null)
  // If the chosen stop has gone, for example after the trip is replaced, the first one is open.
  const index = Math.max(0, stops.findIndex((s) => s.id === chosenId))
  const stop = stops[index]
  const next = stops[index + 1] ?? null
  const previous = stops[index - 1] ?? null

  // A stop that has just been added is the one to work on.
  const count = useRef(stops.length)
  useEffect(() => {
    if (stops.length > count.current) setChosenId(stops[stops.length - 1].id)
    count.current = stops.length
  }, [stops])

  // Stops slide from where they were to where they are, so two that trade places are seen to trade places.
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const before = tops.current
    const now = new Map<string, number>()
    const still = before.size === 0 || reducedMotion()
    stops.forEach((s, i) => {
      const row = lineRef.current?.children[i]
      if (!(row instanceof HTMLElement)) return
      now.set(s.id, row.offsetTop)
      if (still) return
      const was = before.get(s.id)
      if (was === undefined) row.animate([{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], { duration: STANDARD, easing: EASE })
      else if (was !== row.offsetTop) row.animate([{ transform: `translateY(${was - row.offsetTop}px)` }, { transform: 'none' }], { duration: STANDARD, easing: EASE_MOVE })
    })
    tops.current = now
  }, [stops, index])

  useEffect(() => {
    lineRef.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index, stops.length])

  // Moving a stop can drop the keyboard focus, or leave it on a button that has just been switched off.
  useEffect(() => {
    if (lastMove.current === null) return
    const [same, other] = lastMove.current < 0 ? [earlierRef, laterRef] : [laterRef, earlierRef]
    lastMove.current = null
    const target = same.current?.disabled ? other : same
    target.current?.focus()
  }, [index])

  const move = (by: -1 | 1) => {
    lastMove.current = by
    setMoved(`${stop.name} is now stop ${index + by + 1} of ${stops.length}.`)
    setChosenId(stop.id)
    dispatch({ type: 'moveStop', from: index, to: index + by })
  }
  const remove = () => {
    const neighbour = stops[index + 1] ?? stops[index - 1]
    if (neighbour) setChosenId(neighbour.id)
    dispatch({ type: 'removeStop', id: stop.id })
  }

  const open = (
    <div className="open-stop">
      <span className="stop-country">{placeLine(stop.country, stop.region)}</span>
      {next ? (
        <ModePicker key={stop.id} stop={stop} next={next} dispatch={dispatch} />
      ) : previous ? (
        // Nothing leaves from the last stop, so it has the way in. A city just added is the last stop.
        <div className="way-in">
          <p>From {previous.name}</p>
          <ModePicker key={stop.id} stop={previous} next={stop} dispatch={dispatch} />
        </div>
      ) : (
        <p className="line-end">Search above to add the next stop.</p>
      )}
      <div className="open-stop-tools">
        <button ref={earlierRef} className="button button-soft button-small" disabled={index === 0} onClick={() => move(-1)}>
          <ChevronLeft size={16} strokeWidth={2.2} aria-hidden />
          Earlier
        </button>
        <button ref={laterRef} className="button button-soft button-small" disabled={!next} onClick={() => move(1)}>
          Later
          <ChevronRight size={16} strokeWidth={2.2} aria-hidden />
        </button>
        <button className="icon-button" onClick={remove} aria-label={`Remove ${stop.name}`}>
          <Trash2 size={17} strokeWidth={2} aria-hidden />
        </button>
      </div>
    </div>
  )

  return (
    <div className="itinerary" data-screen="cities">
      <div className="itinerary-head">
        {title}
        {clear}
      </div>
      {total && <p className="trip-total">{total}</p>}
      <p className="visually-hidden" role="status">
        {moved}
      </p>
      <ol className="line" ref={lineRef}>
        {stops.map((s, i) => {
          const Icon = MODE_ICON[s.modeToNext]
          const after = stops[i + 1]
          return (
            <li key={s.id} className="station">
              <button className="station-button" aria-current={i === index ? 'step' : undefined} aria-label={`${s.name}, stop ${i + 1} of ${stops.length}`} onClick={() => setChosenId(s.id)}>
                <span className="station-pin">{i + 1}</span>
                <span className="station-name">{s.name}</span>
              </button>
              {i === index && open}
              {after && (
                <div className="station-way" aria-hidden>
                  {i !== index && <Icon size={16} strokeWidth={2} />}
                  {i !== index && <span>{formatMiles(legDistanceKm(s, after))}</span>}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
