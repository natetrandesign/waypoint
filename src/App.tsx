import { useEffect, useLayoutEffect, useMemo, useReducer, useState, useSyncExternalStore } from 'react'
import { Download } from 'lucide-react'
import { loadExportSettings, saveExportSettings } from './export/settings'
import { type Film, buildFilm } from './scene/film'
import { PALETTES } from './scene/palette'
import { DEFAULT_TUNING, type Tuning } from './scene/timeline'
import { loadTrip, saveTrip, tripReducer } from './state/trip'
import { Editor } from './ui/Editor'
import { ExportDialog } from './ui/ExportDialog'
import { Preview } from './ui/Preview'
import { TunePanel } from './ui/TunePanel'

const showTune = new URLSearchParams(window.location.search).has('tune')

// On a phone the trip and the video each get the whole screen, switched by two tabs.
const narrowQuery = window.matchMedia('(max-width: 900px)')
const subscribeNarrow = (onChange: () => void) => {
  narrowQuery.addEventListener('change', onChange)
  return () => narrowQuery.removeEventListener('change', onChange)
}
type View = 'trip' | 'video'

// Three looks on trial. The choice is kept on the device, and ?style=night in the address overrides it.
const STYLES = [
  { id: 'chart', label: 'Chart' },
  { id: 'night', label: 'Night' },
  { id: 'studio', label: 'Studio' },
] as const
type StyleId = (typeof STYLES)[number]['id']
const STYLE_KEY = 'waypoint.style.v1'
const isStyle = (v: string | null): v is StyleId => STYLES.some((s) => s.id === v)
function loadStyle(): StyleId {
  const asked = new URLSearchParams(window.location.search).get('style')
  if (isStyle(asked)) return asked
  const saved = localStorage.getItem(STYLE_KEY)
  return isStyle(saved) ? saved : 'chart'
}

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
  const [view, setView] = useState<View>('trip')
  const [style, setStyle] = useState<StyleId>(loadStyle)
  useLayoutEffect(() => {
    document.documentElement.dataset.style = style
    localStorage.setItem(STYLE_KEY, style)
  }, [style])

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

  // The film can hold fewer stops than the trip: a span leaves some out, and repeats are joined.
  const canExport = useMemo(() => !!film && film.stops.length >= 2, [film])

  return (
    <div className="app">
      <header className="topbar">
        <div className="wordmark">
          <span className="wordmark-name">Waypoint</span>
          <span className="wordmark-note">Trip videos from a map</span>
        </div>
        <button
          className="button button-primary"
          disabled={!canExport}
          onClick={() => setExporting(true)}
          title={canExport ? undefined : 'Add at least two stops to export'}
        >
          <Download size={18} strokeWidth={2.2} aria-hidden />
          Export<span className="wide-only"> video</span>
        </button>
        <nav className="viewtabs" aria-label="Screen">
          {(['trip', 'video'] as const).map((v) => (
            <button key={v} className="viewtab" aria-pressed={view === v} onClick={() => setView(v)}>
              {v === 'trip' ? 'Trip' : 'Video'}
            </button>
          ))}
        </nav>
      </header>

      <main className="workspace" data-view={view}>
        <Editor trip={trip} dispatch={dispatch} />
        <section className="stagepane" aria-label="Preview">
          {filmError ? (
            <p className="notice notice-error" role="alert">
              The preview could not be built. {filmError}
            </p>
          ) : (
            <Preview film={film} palette={palette} streakStrength={tuning.streaks} stopCount={film ? film.stops.length : trip.stops.length} pace={exportSettings.pace}
              onPace={(pace) => setExportSettings((s) => ({ ...s, pace }))} visible={!narrow || view === 'video'} />
          )}
        </section>
        {showTune && (
          <TunePanel tuning={tuning} onTuning={setTuning} paletteId={paletteId} onPalette={setPaletteId} />
        )}
      </main>

      <footer className="stylebar">
        <span id="stylebar-label">Style</span>
        <div className="stylebar-set" role="group" aria-labelledby="stylebar-label">
          {STYLES.map((s) => (
            <button key={s.id} aria-pressed={style === s.id} onClick={() => setStyle(s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      </footer>

      {exporting && film && (
        <ExportDialog film={film} palette={palette} streakStrength={tuning.streaks} title={trip.title}
          settings={exportSettings}
          onSettings={setExportSettings}
          onClose={() => setExporting(false)} />
      )}
    </div>
  )
}
