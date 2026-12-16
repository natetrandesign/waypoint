import { useEffect, useId, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import type { Film } from '../scene/film'
import { DISPLAY, DISPLAY_WEIGHT, SANS } from '../scene/overlay'
import type { Palette } from '../scene/palette'
import { Stage } from '../scene/stage'
import { sampleTimeline } from '../scene/timeline'
import { PACE_MAX, PACE_MIN, PACE_STEP } from '../export/settings'

// The preview is shown small, so it draws 36 percent fewer pixels than 720 by 1280. The export is not affected.
const PREVIEW_WIDTH = 576
const PREVIEW_HEIGHT = 1024

interface Props {
  film: Film | null
  palette: Palette
  streakStrength: number
  stopCount: number
  /** Clip length as a share of the natural length. Playback runs at 1 / pace. */
  pace: number
  onPace: (pace: number) => void
  /** False while the film is not on screen, as on a phone showing the trip tab. */
  visible: boolean
  /** True when the picture sits behind the trip editor: the finished route, still, with no words on it. */
  backdrop: boolean
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function Preview({ film, palette, streakStrength, stopCount, pace, onPace, visible, backdrop }: Props) {
  const paceId = useId()
  const frameRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Stage | null>(null)
  const filmRef = useRef<Film | null>(film)
  const timeRef = useRef(0)
  // Clip length from the export settings. The preview plays at the same speed the file will.
  const paceRef = useRef(pace)
  useEffect(() => {
    paceRef.current = pace
  }, [pace])
  const backdropRef = useRef(backdrop)
  const playingRef = useRef(false)
  const dirtyRef = useRef(true)
  useEffect(() => {
    backdropRef.current = backdrop
    dirtyRef.current = true
  }, [backdrop])
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const duration = film ? film.timeline.duration : 0

  useEffect(() => {
    let frame = 0
    let disposed = false
    let last = performance.now()
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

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
      stage.canvas.className = 'preview-canvas'
      frameRef.current?.appendChild(stage.canvas)
      setReady(true)
      stage.ready.then(
        () => {
          dirtyRef.current = true
        },
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      )

      const tick = (now: number) => {
        frame = requestAnimationFrame(tick)
        const dt = Math.min(0.1, (now - last) / 1000)
        last = now
        const f = filmRef.current
        if (!f) {
          if (!reducedMotion || dirtyRef.current) stage.render(null, reducedMotion ? 0 : now / 1000)
          dirtyRef.current = false
          return
        }
        if (playingRef.current) {
          timeRef.current += dt / paceRef.current
          if (timeRef.current >= f.timeline.duration) {
            timeRef.current = f.timeline.duration
            playingRef.current = false
            setPlaying(false)
          }
          setTime(timeRef.current)
          dirtyRef.current = true
        }
        if (dirtyRef.current) {
          if (backdropRef.current) stage.render(sampleTimeline(f.timeline, f.timeline.duration), 0, true)
          else stage.render(sampleTimeline(f.timeline, timeRef.current))
          dirtyRef.current = false
        }
      }
      frame = requestAnimationFrame(tick)
    }
    start().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))

    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      stageRef.current?.canvas.remove()
      stageRef.current?.dispose()
      stageRef.current = null
    }
    // The stage is created once. Later changes to film, palette and streaks are pushed in below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    filmRef.current = film
    stageRef.current?.setFilm(film)
    if (film && timeRef.current > film.timeline.duration) {
      timeRef.current = film.timeline.duration
      setTime(timeRef.current)
    }
    if (!film) {
      timeRef.current = 0
      setTime(0)
      playingRef.current = false
      setPlaying(false)
    }
    dirtyRef.current = true
  }, [film, ready])

  useEffect(() => {
    stageRef.current?.setPalette(palette)
    if (stageRef.current) stageRef.current.streakStrength = streakStrength
    dirtyRef.current = true
  }, [palette, streakStrength, ready])

  const setPlayingBoth = (value: boolean) => {
    playingRef.current = value
    setPlaying(value)
  }
  const toggle = () => {
    if (!film) return
    if (!playing && timeRef.current >= film.timeline.duration - 0.01) seek(0)
    setPlayingBoth(!playing)
  }
  const seek = (t: number) => {
    timeRef.current = t
    setTime(t)
    dirtyRef.current = true
  }

  // Off screen the film pauses. Coming back on screen, it goes back to the start, and plays unless reduced motion is asked for.
  const wasVisible = useRef(visible)
  useEffect(() => {
    if (visible === wasVisible.current) return
    wasVisible.current = visible
    if (!visible) setPlayingBoth(false)
    else if (filmRef.current) {
      seek(0)
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlayingBoth(true)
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
    <div className="preview">
      <div className="preview-frame" ref={frameRef}>
        {!ready && <p className="preview-loading">Drawing the globe</p>}
        {ready && stopCount === 1 && <p className="preview-hint">Add a second stop to see the journey.</p>}
      </div>
      <div className="transport">
        <button className="button button-round" onClick={toggle} disabled={!film} aria-label={playing ? 'Pause preview' : 'Play preview'}>
          {playing ? <Pause size={20} strokeWidth={2.2} aria-hidden /> : <Play size={20} strokeWidth={2.2} aria-hidden />}
        </button>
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
        <input
          className="scrubber"
          type="range"
          min={0}
          max={duration || 1}
          step={0.01}
          value={Math.min(time, duration || 1)}
          disabled={!film}
          aria-label="Position in the video"
          aria-valuetext={`${clock(time * pace)} of ${clock(duration * pace)}`}
          onChange={(e) => {
            setPlayingBoth(false)
            seek(Number(e.target.value))
          }}
        />
        <span className="timecode">
          {clock(time * pace)} / {clock(duration * pace)}
        </span>
      </div>
      {film && stopCount >= 2 && (
        <div className="clip">
          <div className="clip-head">
            <label htmlFor={paceId}>Clip length</label>
            <span className="clip-value">{clock(duration * pace)}</span>
          </div>
          <input
            id={paceId}
            className="scrubber"
            type="range"
            min={PACE_MIN}
            max={PACE_MAX}
            step={PACE_STEP}
            value={pace}
            aria-valuetext={`${clock(duration * pace)} long`}
            onChange={(e) => onPace(Number(e.target.value))}
          />
          {duration * pace > 60 && <p className="clip-note">Over a minute long. Drag left for a shorter, faster video.</p>}
        </div>
      )}
    </div>
  )
}
