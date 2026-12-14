import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import {
  EXPORT_FPS,
  EXPORT_HEIGHT,
  EXPORT_WIDTH,
  ExportCancelledError,
  ExportUnsupportedError,
  exportVideo,
} from '../export/exportVideo'
import type { Film } from '../scene/film'
import type { Palette } from '../scene/palette'

interface Props {
  film: Film
  palette: Palette
  streakStrength: number
  title: string
  onClose: () => void
}

type Status =
  | { kind: 'ready' }
  | { kind: 'running'; fraction: number }
  | { kind: 'done'; url: string; megabytes: number }
  | { kind: 'error'; message: string }

const fileName = (title: string) =>
  `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'trip'
  }.mp4`

export function ExportDialog({ film, palette, streakStrength, title, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [status, setStatus] = useState<Status>({ kind: 'ready' })

  useEffect(() => {
    dialogRef.current?.showModal()
    return () => abortRef.current?.abort()
  }, [])

  useEffect(() => {
    if (status.kind !== 'done') return
    const { url } = status
    return () => URL.revokeObjectURL(url)
  }, [status])

  const run = async () => {
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ kind: 'running', fraction: 0 })
    try {
      const blob = await exportVideo(film, palette, {
        streakStrength,
        signal: controller.signal,
        onProgress: (fraction) => setStatus({ kind: 'running', fraction }),
      })
      setStatus({ kind: 'done', url: URL.createObjectURL(blob), megabytes: blob.size / 1_000_000 })
    } catch (e) {
      if (e instanceof ExportCancelledError) setStatus({ kind: 'ready' })
      else if (e instanceof ExportUnsupportedError) {
        setStatus({
          kind: 'error',
          message: 'This browser cannot encode MP4 video. Try a current version of Chrome, Edge or Safari on a computer.',
        })
      } else setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }

  const seconds = Math.round(film.timeline.duration)

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-labelledby="export-title"
      onCancel={(e) => {
        // Escape should not silently throw away a half-finished render.
        if (status.kind === 'running') e.preventDefault()
      }}
      onClose={onClose}
    >
      <h2 id="export-title">Export video</h2>

      {status.kind === 'ready' && (
        <>
          <p className="dialog-lead">
            {seconds} seconds, vertical {EXPORT_WIDTH} by {EXPORT_HEIGHT}, {EXPORT_FPS} frames a second, MP4. No sound.
          </p>
          <p className="dialog-note">The video is made on this device. Nothing is uploaded.</p>
          <div className="dialog-actions">
            <button className="button button-soft" onClick={() => dialogRef.current?.close()}>
              Not now
            </button>
            <button className="button button-primary" onClick={run} autoFocus>
              Make the video
            </button>
          </div>
        </>
      )}

      {status.kind === 'running' && (
        <>
          <p className="dialog-lead" aria-live="polite">
            Rendering frame by frame. {Math.round(status.fraction * 100)}%
          </p>
          <progress className="progress" max={1} value={status.fraction} aria-label="Export progress" />
          <p className="dialog-note">Keep this tab open until it finishes.</p>
          <div className="dialog-actions">
            <button className="button button-soft" onClick={() => abortRef.current?.abort()}>
              Cancel export
            </button>
          </div>
        </>
      )}

      {status.kind === 'done' && (
        <>
          <video className="dialog-video" src={status.url} controls playsInline loop muted />
          <p className="dialog-note">{status.megabytes.toFixed(1)} MB</p>
          <div className="dialog-actions">
            <button className="button button-soft" onClick={() => dialogRef.current?.close()}>
              Back to editing
            </button>
            <a className="button button-primary" href={status.url} download={fileName(title)}>
              <Download size={18} strokeWidth={2.2} aria-hidden />
              Download video
            </a>
          </div>
        </>
      )}

      {status.kind === 'error' && (
        <>
          <p className="notice notice-error" role="alert">
            {status.message}
          </p>
          <div className="dialog-actions">
            <button className="button button-soft" onClick={() => dialogRef.current?.close()}>
              Close
            </button>
            <button className="button button-primary" onClick={run}>
              Try again
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
