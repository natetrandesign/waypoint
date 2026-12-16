import { useEffect, useId, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { ExportCancelledError, ExportUnsupportedError, canExport, exportSeconds, exportVideo } from '../export/exportVideo'
import {
  type ExportSettings,
  FORMATS,
  FRAME_RATES,
  PACE_MAX,
  PACE_MIN,
  PACE_STEP,
  RESOLUTIONS,
  estimateMegabytes,
  formatClock,
  formatOf,
  resolutionOf,
} from '../export/settings'
import type { Film } from '../scene/film'
import type { Palette } from '../scene/palette'

interface Props {
  film: Film
  palette: Palette
  streakStrength: number
  title: string
  settings: ExportSettings
  onSettings: (settings: ExportSettings) => void
  onClose: () => void
}

type Status =
  | { kind: 'ready' }
  | { kind: 'running'; fraction: number }
  | { kind: 'done'; url: string; megabytes: number; extension: string }
  | { kind: 'error'; message: string }

/** Which options this browser can encode, given the other current choices. Null while still checking. */
interface Support {
  resolutions: Record<string, boolean>
  formats: Record<string, boolean>
}

const fileName = (title: string, extension: string) =>
  `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'trip'
  }.${extension}`

interface ChoiceProps<T extends string | number> {
  legend: string
  value: T
  options: readonly { value: T; label: string; disabled?: boolean }[]
  onChange: (value: T) => void
}

function Choice<T extends string | number>({ legend, value, options, onChange }: ChoiceProps<T>) {
  const name = useId()
  return (
    <fieldset className="setting">
      <legend className="setting-label">{legend}</legend>
      <div className="segmented segmented-wide">
        {options.map((o) => (
          <label key={o.value} className={o.disabled ? 'segment is-disabled' : 'segment'} title={o.disabled ? 'This browser cannot encode this option' : undefined}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} disabled={o.disabled} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ExportDialog({ film, palette, streakStrength, title, settings, onSettings, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const paceId = useId()
  const [status, setStatus] = useState<Status>({ kind: 'ready' })
  const [support, setSupport] = useState<Support | null>(null)

  useEffect(() => {
    dialogRef.current?.showModal()
    return () => abortRef.current?.abort()
  }, [])

  useEffect(() => {
    if (status.kind !== 'done') return
    const { url } = status
    return () => URL.revokeObjectURL(url)
  }, [status])

  // Ask the browser what it can encode. Each option is checked against the other current choices.
  useEffect(() => {
    let stale = false
    const check = async (): Promise<Support> => {
      const resolutions = await Promise.all(RESOLUTIONS.map((r) => canExport({ ...settings, resolution: r.id })))
      const formats = await Promise.all(FORMATS.map((f) => canExport({ ...settings, format: f.id })))
      return {
        resolutions: Object.fromEntries(RESOLUTIONS.map((r, i) => [r.id, resolutions[i]])),
        formats: Object.fromEntries(FORMATS.map((f, i) => [f.id, formats[i]])),
      }
    }
    check().then(
      (s) => {
        if (!stale) setSupport(s)
      },
      (e: unknown) => {
        if (!stale) setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
      },
    )
    return () => {
      stale = true
    }
  }, [settings])

  const run = async () => {
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ kind: 'running', fraction: 0 })
    try {
      const blob = await exportVideo(film, palette, {
        settings,
        streakStrength,
        signal: controller.signal,
        onProgress: (fraction) => setStatus({ kind: 'running', fraction }),
      })
      setStatus({ kind: 'done', url: URL.createObjectURL(blob), megabytes: blob.size / 1_000_000, extension: formatOf(settings.format).extension })
    } catch (e) {
      if (e instanceof ExportCancelledError) setStatus({ kind: 'ready' })
      else if (e instanceof ExportUnsupportedError) {
        setStatus({ kind: 'error', message: `${e.message} Pick a smaller size or another file type, or try a current version of Chrome, Edge or Safari on a computer.` })
      } else setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
  }

  const size = resolutionOf(settings.resolution)
  const format = formatOf(settings.format)
  const seconds = exportSeconds(film, settings.pace)
  const megabytes = estimateMegabytes(settings, seconds)
  const supported = support ? support.resolutions[settings.resolution] && support.formats[settings.format] : null
  const speed = 1 / settings.pace

  // Export starts disabled while the browser is asked what it can encode, so it takes focus once, when it is first ready.
  const exportRef = useRef<HTMLButtonElement>(null)
  const focusedExport = useRef(false)
  useEffect(() => {
    if (supported !== true || focusedExport.current) return
    focusedExport.current = true
    exportRef.current?.focus()
  }, [supported])

  return (
    <dialog
      ref={dialogRef}
      className="dialog"
      aria-label="Export video"
      onCancel={(e) => {
        // Escape should not silently throw away a half-finished render.
        if (status.kind === 'running') e.preventDefault()
      }}
      onClose={onClose}
    >
      {status.kind === 'ready' && (
        <>
          <div className="settings">
            <Choice
              legend="Size"
              value={settings.resolution}
              options={RESOLUTIONS.map((r) => ({ value: r.id, label: r.label, disabled: support ? !support.resolutions[r.id] : false }))}
              onChange={(resolution) => onSettings({ ...settings, resolution })}
            />
            <Choice
              legend="Frames a second"
              value={settings.fps}
              options={FRAME_RATES.map((f) => ({ value: f.fps, label: f.label }))}
              onChange={(fps) => onSettings({ ...settings, fps })}
            />
            <div className="setting">
              <div className="setting-head">
                <label className="setting-label" htmlFor={paceId}>
                  Clip length
                </label>
                <span className="setting-value">
                  {formatClock(seconds)}
                  <span className="setting-aside">{Number(speed.toFixed(2))}x</span>
                </span>
              </div>
              <input
                id={paceId}
                className="scrubber"
                type="range"
                min={PACE_MIN}
                max={PACE_MAX}
                step={PACE_STEP}
                value={settings.pace}
                aria-valuetext={`${formatClock(seconds)}, ${Number(speed.toFixed(2))} times speed`}
                onChange={(e) => onSettings({ ...settings, pace: Number(e.target.value) })}
              />
            </div>
            <Choice
              legend="File type"
              value={settings.format}
              options={FORMATS.map((f) => ({ value: f.id, label: f.label, disabled: support ? !support.formats[f.id] : false }))}
              onChange={(format) => onSettings({ ...settings, format })}
            />
            <p className="dialog-note">{format.note}</p>
          </div>

          <p className="dialog-summary" aria-live="polite">
            <span className="visually-hidden">Estimated file size: </span>About {Math.round(megabytes)} MB
          </p>
          {supported === false && (
            <p className="notice notice-error" role="alert">
              This browser cannot encode {format.label} at {size.width} by {size.height}. Pick a smaller size or another file type.
            </p>
          )}
          <div className="dialog-actions">
            <button className="button button-soft" onClick={() => dialogRef.current?.close()}>
              Not now
            </button>
            <button ref={exportRef} className="button button-primary" onClick={run} disabled={supported !== true}>
              Export
            </button>
          </div>
        </>
      )}

      {status.kind === 'running' && (
        <>
          {/* Not a live region: the figure changes every frame. The progress bar carries the value for screen readers. */}
          <p className="dialog-lead">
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
            <button className="button button-soft" onClick={() => setStatus({ kind: 'ready' })}>
              Change settings
            </button>
            <a className="button button-primary" href={status.url} download={fileName(title, status.extension)}>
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
            <button className="button button-primary" onClick={() => setStatus({ kind: 'ready' })}>
              Back to settings
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
