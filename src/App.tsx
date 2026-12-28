import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { Download, Image } from 'lucide-react'
import { loadExportSettings, saveExportSettings } from './export/settings'
import type { City } from './geo/places'
import { type Film, buildFilm } from './scene/film'
import { PALETTES } from './scene/palette'
import { DEFAULT_TUNING, type Tuning } from './scene/timeline'
import { loadTrip, saveTrip, tripReducer } from './state/trip'
import { Editor } from './ui/Editor'
import { Choice, ExportDialog } from './ui/ExportDialog'
import { Hero } from './ui/Hero'
import { MapPanel, type Tapped } from './ui/MapPanel'
import { PhotoDialog } from './ui/PhotoDialog'
import { Preview, type PreviewHandle } from './ui/Preview'
import { TunePanel } from './ui/TunePanel'
import { type ShapeId, usePhoto } from './ui/usePhoto'

const showTune = new URLSearchParams(window.location.search).has('tune')

// On a phone the map, the cities and what comes out of them each get the whole screen, switched by three tabs.
// A large phone held sideways is wide, but too short for the laptop layout.
const narrowQuery = window.matchMedia('(max-width: 900px), (max-height: 500px)')
const subscribeNarrow = (onChange: () => void) => {
  narrowQuery.addEventListener('change', onChange)
  return () => narrowQuery.removeEventListener('change', onChange)
}
export type View = 'map' | 'cities' | 'share'
/** What a trip is made into. */
type Kind = 'video' | 'photo'
const VIEW_LABEL: Record<View, string> = { map: 'Map', cities: 'Cities', share: 'Share' }
const KINDS: readonly { value: Kind; label: string }[] = [
  { value: 'video', label: 'Video' },
  { value: 'photo', label: 'Photo' },
]

export function App() {
  const [trip, dispatch] = useReducer(tripReducer, undefined, loadTrip)
  const [tuning, setTuning] = useState<Tuning>(DEFAULT_TUNING)
  const [paletteId, setPaletteId] = useState('daylight')
  const [film, setFilm] = useState<Film | null>(null)
  const [filmError, setFilmError] = useState<string | null>(null)
  const [exporting, setExporting] = useState<Kind | null>(null)
  const [chosen, setChosen] = useState<Kind>('video')
  const [shape, setShape] = useState<ShapeId>('story')
  const [exportSettings, setExportSettings] = useState(loadExportSettings)
  const palette = PALETTES[paletteId]
  const narrow = useSyncExternalStore(subscribeNarrow, () => narrowQuery.matches)
  // A trip that has no cities starts where they are listed. After that the route is what there is to see.
  const [view, setView] = useState<View>(() => (trip.stops.length === 0 ? 'cities' : 'map'))
  const [tapped, setTapped] = useState<Tapped>(null)
  const [mapUsed, setMapUsed] = useState(false)
  const [mapMoved, setMapMoved] = useState(false)
  const preview = useRef<PreviewHandle>(null)
  const show = (next: View) => {
    // Before there is a route, Map looks straight down and Cities looks out to the horizon, so there too one picture gives way to the other.
    if (narrow && next !== view && (next === 'share' || view === 'share' || !film)) preview.current?.letGo(next)
    if (next === 'map') setTapped(null)
    setView(next)
  }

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

  // Until there is a route there is nothing to choose between, so Share says what is missing where the film will be.
  const sharing = narrow && view === 'share'
  const kind: Kind = canExport ? chosen : 'video'
  const photo = usePhoto(film, shape, sharing && kind === 'photo')
  const needsStops = canExport ? undefined : 'Add at least two stops to export'

  const addFromMap = (city: City) => {
    dispatch({ type: 'addStop', id: crypto.randomUUID(), place: { name: city.name, country: city.country, region: city.region, lat: city.lat, lon: city.lon } })
    setTapped({ kind: 'added', city })
    setMapUsed(true)
  }

  // On a phone the icon says it, beside the choice of video or photo. A laptop shows both exports at once, so there each has its words.
  const exportVideo = (
    <button className={narrow ? 'button button-primary button-round' : 'button button-primary'} disabled={!canExport} onClick={() => setExporting('video')} title={needsStops} aria-label="Export video">
      <Download size={narrow ? 20 : 18} strokeWidth={2.2} aria-hidden />
      {!narrow && 'Export video'}
    </button>
  )
  // The photo is already made and on screen, so this hands it straight over.
  const exportPhoto = photo.made && !photo.sharing ? (
    <a className="button button-primary button-round" href={photo.made.url} download={photo.made.file.name} aria-label="Export photo">
      <Download size={20} strokeWidth={2.2} aria-hidden />
    </a>
  ) : (
    <button className="button button-primary button-round" disabled={!photo.made} onClick={() => void photo.share()} aria-label="Export photo">
      <Download size={20} strokeWidth={2.2} aria-hidden />
    </button>
  )

  return (
    <div className="app" data-view={view} data-stops={trip.stops.length === 0 ? 'none' : 'some'}>
      {!narrow && <Hero film={film} />}
      <header className="topbar">
        <div className={sharing && canExport ? 'wordmark visually-hidden' : 'wordmark'}>
          <h1 className="wordmark-name">Waypoint</h1>
          <span className="wordmark-note">Trip videos from a map</span>
        </div>
        {/* On a phone, Share is where a trip leaves the app: choose what it becomes, see it, send it. A laptop has room for both. */}
        {sharing && canExport && (
          <div className="share-choice">
            <Choice legend="What to share" plain value={kind} options={KINDS} onChange={setChosen} />
          </div>
        )}
        {narrow && view === 'map' && mapMoved && trip.stops.length > 0 && (
          <button className="button button-glass" onClick={() => { setTapped(null); preview.current?.home() }}>
            Whole trip
          </button>
        )}
        {(sharing || !narrow) && (
          <div className="exports">
            {!narrow && (
              <button className="button button-glass" disabled={!canExport} onClick={() => setExporting('photo')} title={needsStops}>
                <Image size={18} strokeWidth={2.2} aria-hidden />
                Export photo
              </button>
            )}
            {sharing && kind === 'photo' ? exportPhoto : exportVideo}
          </div>
        )}
        <nav className="viewtabs" aria-label="Screen">
          {(['map', 'cities', 'share'] as const).map((v) => (
            <button key={v} className="viewtab" aria-pressed={view === v} onClick={() => show(v)}>
              {VIEW_LABEL[v]}
            </button>
          ))}
        </nav>
      </header>

      <main className="workspace">
        <Editor trip={trip} dispatch={dispatch} narrow={narrow} onView={show}
          map={(onSearch) => <MapPanel stops={trip.stops} tapped={tapped} hint={!mapUsed} onAdd={addFromMap} onClose={() => setTapped(null)} onSearch={onSearch} onCities={() => show('cities')} />} />
        <section className="stagepane" aria-label="Preview">
          {filmError ? (
            <p className="notice notice-error" role="alert">
              The preview could not be built. {filmError}
            </p>
          ) : (
            <Preview ref={preview} view={view} film={film} palette={palette} streakStrength={tuning.streaks} stopCount={film ? film.stops.length : trip.stops.length} pace={exportSettings.pace}
              onPace={(pace) => setExportSettings((s) => ({ ...s, pace }))} visible={narrow ? sharing && kind === 'video' : trip.stops.length > 0} backdrop={narrow && !sharing} narrow={narrow}
              trip={trip} dispatch={dispatch} photo={sharing && kind === 'photo' ? photo : null} shape={shape} onShape={setShape}
              picked={tapped && tapped.kind !== 'missed' ? tapped.city : null} onPick={(city) => setTapped(city ? { kind: 'offered', city } : { kind: 'missed' })} onMoved={setMapMoved} />
          )}
        </section>
        {showTune && (
          <TunePanel tuning={tuning} onTuning={setTuning} paletteId={paletteId} onPalette={setPaletteId} />
        )}
      </main>

      {exporting === 'photo' && film && <PhotoDialog film={film} shape={shape} onShape={setShape} onClose={() => setExporting(null)} />}
      {exporting === 'video' && film && (
        <ExportDialog film={film} palette={palette} streakStrength={tuning.streaks} title={trip.title}
          settings={exportSettings}
          onSettings={setExportSettings}
          onClose={() => setExporting(null)} />
      )}
    </div>
  )
}
