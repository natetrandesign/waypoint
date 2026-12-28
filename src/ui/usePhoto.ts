import { useEffect, useRef, useState } from 'react'
import { PHOTO_SHAPES, routePhoto } from '../export/routePhoto'
import type { Film } from '../scene/film'
import { canShare, fileName } from './ExportDialog'

export type ShapeId = (typeof PHOTO_SHAPES)[number]['id']
export const SHAPE_OPTIONS = PHOTO_SHAPES.map((s) => ({ value: s.id, label: s.label }))

interface Made {
  film: Film
  shape: ShapeId
  url: string
  file: File
}

export interface Photo {
  /** The finished picture, or null while it is being made. */
  made: Made | null
  error: string | null
  /** True when the phone can hand the file on. If sharing fails, downloading takes its place. */
  sharing: boolean
  share: () => Promise<void>
}

/** The route as one picture. It is made ahead of the tap, and again for each shape, so what is shown is the file itself. */
export function usePhoto(film: Film | null, shapeId: ShapeId, wanted: boolean): Photo {
  const [latest, setLatest] = useState<Made | null>(null)
  const [error, setError] = useState<string | null>(null)
  const shape = PHOTO_SHAPES.find((s) => s.id === shapeId)
  if (!shape) throw new Error(`No photo shape called ${shapeId}`)
  const made = latest && latest.film === film && latest.shape === shapeId ? latest : null
  const needed = wanted && !made
  const madeOne = useRef(false)

  useEffect(() => {
    if (!film || !needed) return
    let stale = false
    setError(null)
    // Once there has been a photo, a new one waits for a pause, so a title being typed does not make one for every letter.
    const timer = setTimeout(() => routePhoto(film, shape).then(
      (blob) => {
        if (stale) return
        const file = new File([blob], fileName(film.name, 'jpg'), { type: blob.type })
        madeOne.current = true
        setLatest({ film, shape: shape.id, url: URL.createObjectURL(file), file })
      },
      (e: unknown) => {
        if (!stale) setError(`The photo could not be made. ${e instanceof Error ? e.message : String(e)}`)
      },
    ), madeOne.current ? 350 : 0)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [film, shape, needed])

  useEffect(() => {
    if (!latest) return
    return () => URL.revokeObjectURL(latest.url)
  }, [latest])

  const share = async () => {
    if (!made) return
    setError(null)
    try {
      await navigator.share({ files: [made.file] })
    } catch (e) {
      // Closing the share sheet is a choice, not a failure. The photo stays on screen either way.
      if (e instanceof DOMException && e.name === 'AbortError') return
      setError(`Sharing did not work. Download the photo instead. ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return { made, error, sharing: !!made && canShare(made.file) && !error, share }
}
