import { useEffect, useMemo, useReducer, useState } from 'react'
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

export function App() {
  const [trip, dispatch] = useReducer(tripReducer, undefined, loadTrip)
  const [tuning, setTuning] = useState<Tuning>(DEFAULT_TUNING)
  const [paletteId, setPaletteId] = useState('daylight')
  const [film, setFilm] = useState<Film | null>(null)
  const [filmError, setFilmError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [exportSettings, setExportSettings] = useState(loadExportSettings)
  const palette = PALETTES[paletteId]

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

  const canExport = useMemo(() => !!film && trip.stops.length >= 2, [film, trip.stops.length])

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
          Export video
        </button>
      </header>

      <main className="workspace">
        <Editor trip={trip} dispatch={dispatch} />
        <section className="stagepane" aria-label="Preview">
          {filmError ? (
            <p className="notice notice-error" role="alert">
              The preview could not be built. {filmError}
            </p>
          ) : (
            <Preview film={film} palette={palette} streakStrength={tuning.streaks} stopCount={trip.stops.length} pace={exportSettings.pace} />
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
