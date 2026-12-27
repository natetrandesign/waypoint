import { useEffect, useRef, useState } from 'react'
import type { Film } from '../scene/film'
import { SANS } from '../scene/overlay'
import { NIGHT } from '../scene/palette'
import { Stage } from '../scene/stage'
import { drawHero, lightTowns, shareLight } from './heroView'

/** The night map behind the laptop layout. A phone has room for one picture at a time, so there the preview's own stage draws it. */
export function Hero({ film }: { film: Film | null }) {
  const holder = useRef<HTMLDivElement>(null)
  const filmRef = useRef(film)
  const stageRef = useRef<Stage | null>(null)
  const dirty = useRef(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let frame = 0
    let disposed = false
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const redraw = () => {
      dirty.current = true
    }
    const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
    const start = async () => {
      await document.fonts.load(`600 40px ${SANS}`)
      if (disposed) return
      const stage = new Stage(window.innerWidth, window.innerHeight, NIGHT)
      stageRef.current = stage
      stage.setFilm(filmRef.current)
      stage.canvas.className = 'hero-canvas'
      holder.current?.appendChild(stage.canvas)
      stage.ready.then(redraw, fail)
      lightTowns(stage).then(redraw, fail)
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick)
        const drifting = !filmRef.current && !still
        if (!dirty.current && !drifting) return
        drawHero(stage, filmRef.current, still ? 0 : now / 1000, false)
        if (dirty.current) shareLight(stage)
        dirty.current = false
      }
      frame = requestAnimationFrame(tick)
    }
    window.addEventListener('resize', redraw)
    start().catch(fail)
    return () => {
      disposed = true
      window.removeEventListener('resize', redraw)
      cancelAnimationFrame(frame)
      stageRef.current?.canvas.remove()
      stageRef.current?.dispose()
      stageRef.current = null
    }
  }, [])

  useEffect(() => {
    filmRef.current = film
    stageRef.current?.setFilm(film)
    dirty.current = true
  }, [film])

  return (
    <div className="hero" ref={holder} aria-hidden={!error}>
      {error && (
        <p className="notice notice-error" role="alert">
          The map could not be drawn. {error}
        </p>
      )}
    </div>
  )
}
