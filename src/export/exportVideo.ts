// Renders the film frame by frame into a video file. Frames are stepped, not captured live, so the
// file is smooth and exactly as long as chosen even on a slow machine.
import { BufferTarget, CanvasSource, MovOutputFormat, Mp4OutputFormat, Output, WebMOutputFormat, canEncodeVideo } from 'mediabunny'
import type { Film } from '../scene/film'
import type { Palette } from '../scene/palette'
import { Stage } from '../scene/stage'
import { sampleTimeline } from '../scene/timeline'
import { type ExportSettings, type FormatId, bitrateFor, clipSeconds, formatOf, resolutionOf } from './settings'

/** Hold the closing frame briefly so the totals can be read before a loop restarts. */
export const TAIL_SECONDS = 0.8

export class ExportUnsupportedError extends Error {
  constructor(settings: ExportSettings) {
    const r = resolutionOf(settings.resolution)
    super(`This browser cannot encode ${formatOf(settings.format).label} video at ${r.width} by ${r.height}.`)
    this.name = 'ExportUnsupportedError'
  }
}

export class ExportCancelledError extends Error {
  constructor() {
    super('Export cancelled')
    this.name = 'ExportCancelledError'
  }
}

export interface ExportOptions {
  settings: ExportSettings
  streakStrength: number
  onProgress: (fraction: number) => void
  signal: AbortSignal
}

/** Whether this browser has an encoder for exactly these settings. */
export function canExport(settings: ExportSettings): Promise<boolean> {
  const r = resolutionOf(settings.resolution)
  return canEncodeVideo(formatOf(settings.format).codec, { width: r.width, height: r.height, bitrate: bitrateFor(settings) })
}

function container(format: FormatId) {
  switch (format) {
    case 'mp4':
      return new Mp4OutputFormat({ fastStart: 'in-memory' })
    case 'mov':
      return new MovOutputFormat({ fastStart: 'in-memory' })
    case 'webm':
      return new WebMOutputFormat()
  }
}

/** Seconds of video the file will hold, closing hold included. */
export const exportSeconds = (film: Film, pace: number) => clipSeconds(film.timeline.duration, pace) + TAIL_SECONDS

export async function exportVideo(film: Film, palette: Palette, options: ExportOptions): Promise<Blob> {
  const { settings } = options
  if (!(await canExport(settings))) throw new ExportUnsupportedError(settings)

  const size = resolutionOf(settings.resolution)
  const format = formatOf(settings.format)
  const fps = settings.fps
  const stage = new Stage(size.width, size.height, palette)
  stage.streakStrength = options.streakStrength
  stage.setFilm(film)
  const output = new Output({ format: container(settings.format), target: new BufferTarget() })
  const source = new CanvasSource(stage.canvas, { codec: format.codec, bitrate: bitrateFor(settings) })
  output.addVideoTrack(source, { frameRate: fps })

  try {
    // The world loads after the stage is built. Wait so the first frames are not bare.
    await stage.prepare()
    await output.start()
    const duration = film.timeline.duration
    const frames = Math.ceil(exportSeconds(film, settings.pace) * fps)
    for (let i = 0; i < frames; i++) {
      if (options.signal.aborted) {
        await output.cancel()
        throw new ExportCancelledError()
      }
      // A shorter clip plays the same film faster: file time is film time multiplied by the pace.
      await stage.renderWhole(sampleTimeline(film.timeline, Math.min(i / fps / settings.pace, duration)))
      await source.add(i / fps, 1 / fps)
      options.onProgress((i + 1) / frames)
      // Let the page paint the progress bar and notice a cancel click.
      if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0))
    }
    await output.finalize()
    const buffer = output.target.buffer
    if (!buffer) throw new Error('The encoder finished without producing a file')
    return new Blob([buffer], { type: format.mime })
  } finally {
    stage.dispose()
  }
}
