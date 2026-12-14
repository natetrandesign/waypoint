// Renders the film frame by frame into an MP4. Frames are stepped, not captured live, so the file is
// smooth and exactly as long as the timeline even on a slow machine.
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from 'mediabunny'
import type { Film } from '../scene/film'
import type { Palette } from '../scene/palette'
import { Stage } from '../scene/stage'
import { sampleTimeline } from '../scene/timeline'

export const EXPORT_WIDTH = 1080
export const EXPORT_HEIGHT = 1920
export const EXPORT_FPS = 30
const BITRATE = 12_000_000
/** Hold the closing frame briefly so the totals can be read before a loop restarts. */
const TAIL_SECONDS = 0.8

export class ExportUnsupportedError extends Error {
  constructor() {
    super('This browser cannot encode H.264 video at 1080 by 1920.')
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
  streakStrength: number
  onProgress: (fraction: number) => void
  signal: AbortSignal
}

export async function exportVideo(film: Film, palette: Palette, options: ExportOptions): Promise<Blob> {
  const supported = await canEncodeVideo('avc', { width: EXPORT_WIDTH, height: EXPORT_HEIGHT, bitrate: BITRATE })
  if (!supported) throw new ExportUnsupportedError()

  const stage = new Stage(EXPORT_WIDTH, EXPORT_HEIGHT, palette)
  stage.streakStrength = options.streakStrength
  stage.setFilm(film)
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
  const source = new CanvasSource(stage.canvas, { codec: 'avc', bitrate: BITRATE })
  output.addVideoTrack(source, { frameRate: EXPORT_FPS })

  try {
    // Terrain and roads load after the stage is built. Wait so the first frames are not bare.
    await stage.ready
    await output.start()
    const duration = film.timeline.duration
    const frames = Math.ceil((duration + TAIL_SECONDS) * EXPORT_FPS)
    for (let i = 0; i < frames; i++) {
      if (options.signal.aborted) {
        await output.cancel()
        throw new ExportCancelledError()
      }
      stage.render(sampleTimeline(film.timeline, Math.min(i / EXPORT_FPS, duration)))
      await source.add(i / EXPORT_FPS, 1 / EXPORT_FPS)
      options.onProgress((i + 1) / frames)
      // Let the page paint the progress bar and notice a cancel click.
      if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0))
    }
    await output.finalize()
    const buffer = output.target.buffer
    if (!buffer) throw new Error('The encoder finished without producing a file')
    return new Blob([buffer], { type: 'video/mp4' })
  } finally {
    stage.dispose()
  }
}
