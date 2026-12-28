import { type Dispatch, type Ref, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { Film } from '../scene/film'
import { DISPLAY, DISPLAY_WEIGHT, SANS } from '../scene/overlay'
import type { Palette } from '../scene/palette'
import { Stage } from '../scene/stage'
import { sampleTimeline } from '../scene/timeline'
import { exportSeconds } from '../export/exportVideo'
import type { View } from '../App'
import type { Trip, TripAction } from '../state/trip'
import { Choice } from './ExportDialog'
import type { City } from '../geo/places'
import { HeroMap, lightTowns, shareLight, touchMap } from './heroView'
import { letGo, reducedMotion } from './motion'
import { PhotoView } from './PhotoView'
import { TitleField } from './TitleField'
import { type Photo, SHAPE_OPTIONS, type ShapeId } from './usePhoto'
import { PACE_MAX, PACE_MIN, PACE_STEP, formatClock } from '../export/settings'

// The preview is shown small, so it draws 36 percent fewer pixels than 720 by 1280. The export is not affected.
const PREVIEW_WIDTH = 720
const PREVIEW_HEIGHT = 1280

export interface PreviewHandle {
  /** Call just before one picture gives way to another. The one on show now fades over the next. */
  letGo: (to: View) => void
  /** Frames the whole route again after the map has been moved. */
  home: () => void
}

interface Props {
  ref: Ref<PreviewHandle>
  trip: Trip
  dispatch: Dispatch<TripAction>
  film: Film | null
  palette: Palette
  streakStrength: number
  stopCount: number
  /** Clip length as a share of the natural length. Playback runs at 1 / pace. */
  pace: number
  onPace: (pace: number) => void
  /** False while the film is not on screen, as on a phone showing another tab or the photo. */
  visible: boolean
  /** On a phone, the photo when that is what is being shared. It takes the film's place. */
  photo: Photo | null
  shape: ShapeId
  onShape: (shape: ShapeId) => void
  /** True on a phone away from Share: this stage draws the night map behind the screen instead of the film. */
  backdrop: boolean
  narrow: boolean
  view: View
  /** The city that was tapped on Map. It is ringed there. */
  picked: City | null
  /** A tap on Map, with the city it landed on, or null when there was none near. */
  onPick: (city: City | null) => void
  onMoved: (moved: boolean) => void
}

/** Where the clip ends, in film time. The file holds the last frame for a moment, so the preview does too. */
const endOf = (film: Film, pace: number) => exportSeconds(film, pace) / pace

export function Preview({ trip, dispatch, film, palette, streakStrength, stopCount, pace, onPace, visible, backdrop, narrow, view, photo, shape, onShape, picked, onPick, onMoved, ref }: Props) {
  const paceId = useId()
  const controlsId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage | null>(null)
  const mapRef = useRef<HeroMap | null>(null)
  const lightRef = useRef<HTMLCanvasElement>(null)
  const filmRef = useRef<Film | null>(film)
  const paletteRef = useRef(palette)
  const timeRef = useRef(0)
  // Clip length from the export settings. The preview plays at the same speed the file will.
  const paceRef = useRef(pace)
  useEffect(() => {
    paceRef.current = pace
  }, [pace])
  const backdropRef = useRef(backdrop)
  const visibleRef = useRef(visible)
  const playingRef = useRef(false)
  const viewRef = useRef(view)
  const dirtyRef = useRef(true)
  // Before the screen is painted, so no frame shows the old picture in the new place.
  useLayoutEffect(() => {
    backdropRef.current = backdrop
    visibleRef.current = visible
    viewRef.current = view
    dirtyRef.current = true
  }, [backdrop, visible, view])
  useImperativeHandle(ref, () => ({
    letGo: (to) => {
      if (!stageRef.current || !rootRef.current) return
      // The map opens out as the film or photo comes forward. That leaves the way it came, to the right.
      letGo(rootRef.current.querySelector<HTMLImageElement>('.photo img') ?? stageRef.current.canvas, rootRef.current, { transform: to === 'share' ? 'scale(1.06)' : view === 'share' ? 'translateX(48px) scale(0.94)' : 'none' })
    },
    home: () => {
      mapRef.current?.home(performance.now())
      dirtyRef.current = true
    },
  }))
  const panelsRef = useRef<ResizeObserver | null>(null)
  useEffect(() => {
    if (backdrop) document.querySelectorAll('.map-panel, .map-hint, .empty').forEach((panel) => panelsRef.current?.observe(panel))
    return () => panelsRef.current?.disconnect()
  })
  const [playing, setPlaying] = useState(false)
  /** On a phone held upright the film has the screen, and its controls come up when it is tapped. */
  const [controls, setControls] = useState(false)
  const [time, setTime] = useState(0)
  const [ready, setReady] = useState(false)
  /** The film's satellite world is only fetched once the film is first shown. */
  const [worldIn, setWorldIn] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const end = film ? endOf(film, pace) : 0
  const length = formatClock(end * pace)

  useEffect(() => {
    let frame = 0
    let disposed = false
    let last = performance.now()
    const redraw = () => {
      dirtyRef.current = true
    }
    const still = reducedMotion()

    const start = async () => {
      // Canvas text falls back to a system font unless the web fonts are loaded first.
      await Promise.all([
        document.fonts.load(`${DISPLAY_WEIGHT} 40px ${DISPLAY}`),
        document.fonts.load(`450 40px ${SANS}`),
        document.fonts.load(`600 40px ${SANS}`),
      ])
      if (disposed) return
      const stage = new Stage(PREVIEW_WIDTH, PREVIEW_HEIGHT, palette)
      stage.streakStrength = streakStrength
      stage.setFilm(filmRef.current)
      stageRef.current = stage
      stage.onDetail = redraw
      stage.onFail = (e) => setError(e instanceof Error ? e.message : String(e))
      stage.canvas.className = 'preview-canvas'
      frameRef.current?.appendChild(stage.canvas)
      setReady(true)
      stage.ready.then(
        () => {
          dirtyRef.current = true
        },
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      )

      let askedForWorld = false
      /** The film at its own size, in its own daylight, and the light it throws on the screen round it. */
      const drawFilm = (f: Film | null, seconds: number) => {
        stage.resize(PREVIEW_WIDTH, PREVIEW_HEIGHT)
        stage.setPalette(paletteRef.current)
        if (!askedForWorld) {
          askedForWorld = true
          stage.prepare().then(() => setWorldIn(true), stage.onFail)
        }
        stage.render(f ? sampleTimeline(f.timeline, Math.min(timeRef.current, f.timeline.duration)) : null, seconds)
        const light = lightRef.current?.getContext('2d')
        if (light) light.drawImage(stage.canvas, 0, 0, light.canvas.width, light.canvas.height)
      }

      const map = new HeroMap(stage)
      mapRef.current = map
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick)
        const dt = Math.min(0.1, (now - last) / 1000)
        last = now
        const f = filmRef.current
        if (!f) {
          const seconds = still ? 0 : now / 1000
          if (!still || dirtyRef.current) {
            if (backdropRef.current) {
              // From the window the ground drifts by. On Map it keeps still, to be tapped.
              if (!dirtyRef.current && viewRef.current === 'map') return
              const moving = map.draw(null, now, seconds, true)
              if (dirtyRef.current && !moving) shareLight(stage)
              dirtyRef.current = moving
              return
            } else if (visibleRef.current) drawFilm(null, seconds)
          }
          dirtyRef.current = false
          return
        }
        if (playingRef.current) {
          timeRef.current += dt / paceRef.current
          const last = endOf(f, paceRef.current)
          if (timeRef.current >= last) {
            timeRef.current = last
            playingRef.current = false
            setPlaying(false)
          }
          setTime(timeRef.current)
          dirtyRef.current = true
        }
        if (dirtyRef.current) {
          if (backdropRef.current) {
            const moving = map.draw(f, now, 0, true)
            // Reading the light back off the picture is slow, so it waits until the map is at rest.
            if (!moving) shareLight(stage)
            dirtyRef.current = moving
          } else {
            if (visibleRef.current) drawFilm(f, 0)
            dirtyRef.current = visibleRef.current && stage.settling
          }
        }
      }
      frame = requestAnimationFrame(tick)
    }
    window.addEventListener('resize', redraw)
    // The route is centred over the panel, so it is drawn again when the panel changes height.
    const panels = new ResizeObserver(redraw)
    panelsRef.current = panels
    start().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))

    return () => {
      disposed = true
      window.removeEventListener('resize', redraw)
      panels.disconnect()
      panelsRef.current = null
      cancelAnimationFrame(frame)
      stageRef.current?.canvas.remove()
      stageRef.current?.dispose()
      stageRef.current = null
      mapRef.current = null
    }
    // The stage is created once. Later changes to film, palette and streaks are pushed in below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // From the horizon to the route and back is a change of view, so one picture gives way to the other.
    if (!film !== !filmRef.current && backdropRef.current && stageRef.current && rootRef.current) letGo(stageRef.current.canvas, rootRef.current)
    filmRef.current = film
    stageRef.current?.setFilm(film)
    if (film && timeRef.current > endOf(film, pace)) {
      timeRef.current = endOf(film, pace)
      setTime(timeRef.current)
    }
    if (!film) {
      timeRef.current = 0
      setTime(0)
      playingRef.current = false
      setPlaying(false)
    }
    dirtyRef.current = true
  }, [film, ready, pace])

  useEffect(() => {
    paletteRef.current = palette
    if (stageRef.current) stageRef.current.streakStrength = streakStrength
    dirtyRef.current = true
  }, [palette, streakStrength, ready])

  // Only the night map shows the towns, so a laptop, where this stage only plays the film, does without.
  useEffect(() => {
    if (!narrow || !ready || !stageRef.current) return
    lightTowns(stageRef.current).then(
      () => {
        dirtyRef.current = true
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    )
  }, [narrow, ready])

  // The latest of each, so the map is listened to once.
  const mapEvents = useRef({ onPick, onMoved })
  useEffect(() => {
    mapEvents.current = { onPick, onMoved }
  })
  useEffect(() => {
    const map = mapRef.current
    if (!narrow || !ready || !map || !frameRef.current) return
    map.onMoved = (moved) => mapEvents.current.onMoved(moved)
    return touchMap(frameRef.current, map, (city) => mapEvents.current.onPick(city), () => {
      dirtyRef.current = true
    })
  }, [narrow, ready])
  useEffect(() => {
    mapRef.current?.pick(picked, performance.now())
    dirtyRef.current = true
  }, [picked, ready])

  const setPlayingBoth = (value: boolean) => {
    playingRef.current = value
    setPlaying(value)
  }
  const toggle = () => {
    if (!film) return
    if (!playing && timeRef.current >= end - 0.01) seek(0)
    setPlayingBoth(!playing)
  }
  const seek = (t: number) => {
    timeRef.current = t
    setTime(t)
    dirtyRef.current = true
  }

  // The keyboard would cover the title at the foot of a phone, so the picture and its controls rise over it.
  useEffect(() => {
    const root = rootRef.current
    const seen = window.visualViewport
    if (!narrow || !root || !seen) return
    let foot: number | null = null
    const lift = () => root.style.setProperty('--lift', `${foot === null ? 0 : Math.max(0, foot + 16 - seen.offsetTop - seen.height)}px`)
    const onFocus = (e: FocusEvent) => {
      if (!(e.target instanceof HTMLInputElement) || e.target.type !== 'text') return
      foot = e.target.getBoundingClientRect().bottom
      lift()
    }
    const onBlur = () => {
      foot = null
      lift()
    }
    root.addEventListener('focusin', onFocus)
    root.addEventListener('focusout', onBlur)
    seen.addEventListener('resize', lift)
    seen.addEventListener('scroll', lift)
    return () => {
      root.removeEventListener('focusin', onFocus)
      root.removeEventListener('focusout', onBlur)
      seen.removeEventListener('resize', lift)
      seen.removeEventListener('scroll', lift)
    }
  }, [narrow])

  /** Holds the film where its title stands, so a change to the title is seen as it is made. */
  const showOpening = () => {
    if (!film) return
    setPlayingBoth(false)
    const opening = film.timeline.segments[0]
    seek(opening.t0 + (opening.t1 - opening.t0) * 0.3)
  }

  // Off screen the film pauses. Coming back on screen, it goes back to the start, and plays unless reduced motion is asked for.
  const wasVisible = useRef(visible)
  useEffect(() => {
    if (visible === wasVisible.current) return
    wasVisible.current = visible
    if (!visible) {
      setPlayingBoth(false)
      setControls(false)
    } else if (filmRef.current) {
      seek(0)
      if (!reducedMotion()) setPlayingBoth(true)
    }
  })

  if (error) {
    return (
      <p className="notice notice-error" role="alert">
        The 3D preview could not start. {error}
      </p>
    )
  }

  return (
    <div className="preview" ref={rootRef}>
      {/* A few pixels of the film, blurred wide, so the room round the picture is lit by the picture. */}
      <canvas className="film-light" ref={lightRef} width={18} height={32} aria-hidden />
      {photo && (
        <PhotoView
          photo={photo}
          onLoad={(e) => {
            const light = lightRef.current?.getContext('2d')
            if (light) light.drawImage(e.currentTarget, 0, 0, light.canvas.width, light.canvas.height)
          }}
        />
      )}
      <div className="preview-frame" ref={frameRef} hidden={!!photo}>
        {(!ready || (!backdrop && !worldIn)) && !error && <p className="preview-loading">Drawing the globe</p>}
        {ready && stopCount === 1 && <p className="preview-hint">Add a second stop to see the journey.</p>}
      </div>
      {photo && (
        <div className="controls controls-photo">
          <TitleField trip={trip} dispatch={dispatch} />
          <Choice legend="Shape" plain value={shape} options={SHAPE_OPTIONS} onChange={onShape} />
          {photo.error && (
            <p className="notice notice-error" role="alert">
              {photo.error}
            </p>
          )}
        </div>
      )}
      {narrow && film && !photo && !backdrop && (
        <button className="film-tap" onClick={() => setControls((open) => !open)} aria-expanded={controls} aria-controls={controlsId} aria-label={controls ? 'Hide controls' : 'Show controls'}>
          <span className="film-tap-mark">
            <SlidersHorizontal size={20} strokeWidth={2.2} aria-hidden />
          </span>
        </button>
      )}
      <div className="controls controls-film" id={controlsId} data-open={controls} hidden={!!photo}>
        <div className="transport">
          <button className="button button-round" onClick={toggle} disabled={!film} aria-label={playing ? 'Pause preview' : 'Play preview'}>
            {playing ? <Pause size={20} strokeWidth={2.2} aria-hidden /> : <Play size={20} strokeWidth={2.2} aria-hidden />}
          </button>
          {/* On a phone the slider needs the room. Play goes back to the start by itself once the film has ended. */}
          {!narrow && (
            <button
              className="button button-round button-soft"
              onClick={() => {
                seek(0)
                setPlayingBoth(true)
              }}
              disabled={!film}
              aria-label="Play from the start"
            >
              <RotateCcw size={18} strokeWidth={2.2} aria-hidden />
            </button>
          )}
          <input
            className="scrubber"
            type="range"
            min={0}
            max={end || 1}
            step={0.01}
            value={Math.min(time, end || 1)}
            disabled={!film}
            aria-label="Position in the video"
            aria-valuetext={`${formatClock(time * pace)} of ${length}`}
            onChange={(e) => {
              setPlayingBoth(false)
              seek(Number(e.target.value))
            }}
          />
          <span className="timecode">
            {formatClock(time * pace)}
            {!narrow && ` / ${length}`}
          </span>
        </div>
        {film && stopCount >= 2 && (
          <div className="clip">
            <div className="clip-head">
              <label htmlFor={paceId}>{narrow ? 'Length' : 'Clip length'}</label>
              <span className="clip-value">{length}</span>
            </div>
            <input
              id={paceId}
              className="scrubber"
              type="range"
              min={PACE_MIN}
              max={PACE_MAX}
              step={PACE_STEP}
              value={pace}
              aria-valuetext={`${length} long`}
              onChange={(e) => onPace(Number(e.target.value))}
            />
            {end * pace > 60 && <p className="clip-note">Over a minute long. Drag left for a shorter, faster video.</p>}
          </div>
        )}
        {film && stopCount >= 2 && <TitleField trip={trip} dispatch={dispatch} onEdit={showOpening} />}
      </div>
    </div>
  )
}
