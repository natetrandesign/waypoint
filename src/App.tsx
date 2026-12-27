import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { Download } from 'lucide-react'
import { loadExportSettings, saveExportSettings } from './export/settings'
import { type Film, buildFilm } from './scene/film'
import { PALETTES } from './scene/palette'
import { DEFAULT_TUNING, type Tuning } from './scene/timeline'
import { loadTrip, saveTrip, tripReducer } from './state/trip'
import { Editor } from './ui/Editor'
import { ExportDialog } from './ui/ExportDialog'
import { Hero } from './ui/Hero'
import { Preview } from './ui/Preview'
import { TunePanel } from './ui/TunePanel'

const showTune = new URLSearchParams(window.location.search).has('tune')

// On a phone the route, the cities and the video each get the whole screen, switched by three tabs.
// A large phone held sideways is wide, but too short for the laptop layout.
const narrowQuery = window.matchMedia('(max-width: 900px), (max-height: 500px)')
const subscribeNarrow = (onChange: () => void) => {
  narrowQuery.addEventListener('change', onChange)
  return () => narrowQuery.removeEventListener('change', onChange)
}
export type View = 'route' | 'cities' | 'video'
const list = () => document.querySelector('.itinerary')
const VIEW_LABEL: Record<View, string> = { route: 'Route', cities: 'Cities', video: 'Video' }

export function App() {
  const [trip, dispatch] = useReducer(tripReducer, undefined, loadTrip)
  const [tuning, setTuning] = useState<Tuning>(DEFAULT_TUNING)
  const [paletteId, setPaletteId] = useState('daylight')
  const [film, setFilm] = useState<Film | null>(null)
  const [filmError, setFilmError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportSettings, setExportSettings] = useState(loadExportSettings)
  const palette = PALETTES[paletteId]
  const narrow = useSyncExternalStore(subscribeNarrow, () => narrowQuery.matches)
  const [view, setView] = useState<View>('route')

  // The place in the list of cities is kept while another tab is open. A hidden list forgets it.
  const left = useRef({ scroll: 0, stops: 0 })
  const show = (next: View) => {
    if (view === 'cities') left.current = { scroll: list()?.scrollTop ?? 0, stops: trip.stops.length }
    setView(next)
  }
  useLayoutEffect(() => {
    if (view !== 'cities') return
    // A stop added from the map is the one to see. Otherwise the list is where it was left.
    if (left.current.stops > 0 && trip.stops.length > left.current.stops) document.querySelector('.station-button[aria-current]')?.scrollIntoView({ block: 'center' })
    else list()?.scrollTo(0, left.current.scroll)
    // Only a change of tab moves the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  useEffect(() => saveTrip(trip), [trip])
  useEffect(() => saveExportSettings(exportSettings), [exportSettings])

  useEffect(() => {
    let stale = false
    buildFilm(trip, tuning).then(
      (f) => {
        if (stale) return
        setFilm(f)
        setFilmError(null)
      },
      (e: unknown) => {
        if (!stale) setFilmError(e instanceof Error ? e.message : String(e))
      },
    )
    return () => {
      stale = true
    }
  }, [trip, tuning])

  // The film can hold fewer stops than the trip: repeats are joined.
  const canExport = useMemo(() => !!film && film.stops.length >= 2, [film])

  return (
    <div className="app" data-view={view} data-stops={trip.stops.length === 0 ? 'none' : 'some'}>
      {!narrow && <Hero film={film} />}
      <header className="topbar">
        <div className="wordmark">
          <h1 className="wordmark-name">Waypoint</h1>
          <span className="wordmark-note">Trip videos from a map</span>
        </div>
        <button
          className="button button-primary"
          disabled={!canExport}
          onClick={() => setExporting(true)}
          title={canExport ? undefined : 'Add at least two stops to export'}
        >
          <Download size={18} strokeWidth={2.2} aria-hidden />
          <span>
            Export<span className="wide-only"> video</span>
          </span>
        </button>
        <nav className="viewtabs" aria-label="Screen">
          {(['route', 'cities', 'video'] as const).map((v) => (
            <button key={v} className="viewtab" aria-pressed={view === v} onClick={() => show(v)}>
              {VIEW_LABEL[v]}
            </button>
          ))}
        </nav>
      </header>

      <main className="workspace">
        <Editor trip={trip} dispatch={dispatch} narrow={narrow} view={view} />
        <section className="stagepane" aria-label="Preview">
          {filmError ? (
            <p className="notice notice-error" role="alert">
              The preview could not be built. {filmError}
            </p>
          ) : (
            <Preview film={film} palette={palette} streakStrength={tuning.streaks} stopCount={film ? film.stops.length : trip.stops.length} pace={exportSettings.pace}
              onPace={(pace) => setExportSettings((s) => ({ ...s, pace }))} visible={narrow ? view === 'video' : trip.stops.length > 0} backdrop={narrow && view !== 'video'} narrow={narrow} />
          )}
        </section>
        {showTune && (
          <TunePanel tuning={tuning} onTuning={setTuning} paletteId={paletteId} onPalette={setPaletteId} />
        )}
      </main>

      {exporting && film && (
        <ExportDialog film={film} palette={palette} streakStrength={tuning.streaks} title={trip.title}
          settings={exportSettings}
          onSettings={setExportSettings}
          onClose={() => setExporting(false)} />
      )}
    </div>
  )
}
