// What the traveller can choose about the exported file. Kept apart from the encoder so the rules
// (sizes, bitrates, clip length) can be unit tested without a browser.

/** 'premium' marks the options planned for paid accounts. Nothing is locked yet: every option works for everyone. */
export type Tier = 'free' | 'premium'

export const FRAME_RATES = [
  { fps: 24, label: '24', tier: 'free' },
  { fps: 30, label: '30', tier: 'free' },
  { fps: 60, label: '60', tier: 'premium' },
] as const satisfies readonly { fps: number; label: string; tier: Tier }[]
export type FrameRate = (typeof FRAME_RATES)[number]['fps']

export const RESOLUTIONS = [
  { id: '720', label: '720p', width: 720, height: 1280, tier: 'free' },
  { id: '1080', label: '1080p', width: 1080, height: 1920, tier: 'free' },
  { id: '1440', label: '2K', width: 1440, height: 2560, tier: 'premium' },
  { id: '2160', label: '4K', width: 2160, height: 3840, tier: 'premium' },
] as const satisfies readonly { id: string; label: string; width: number; height: number; tier: Tier }[]
export type ResolutionId = (typeof RESOLUTIONS)[number]['id']

export const FORMATS = [
  { id: 'mp4', label: 'MP4', codec: 'avc', extension: 'mp4', mime: 'video/mp4', note: 'Plays everywhere. Best for Instagram and TikTok.' },
  { id: 'mov', label: 'MOV', codec: 'avc', extension: 'mov', mime: 'video/quicktime', note: 'Same picture as MP4, in the QuickTime wrapper editing apps on Mac prefer.' },
  { id: 'webm', label: 'WebM', codec: 'vp9', extension: 'webm', mime: 'video/webm', note: 'Smaller file for websites. Instagram does not accept it.' },
] as const satisfies readonly { id: string; label: string; codec: 'avc' | 'vp9'; extension: string; mime: string; note: string }[]
export type FormatId = (typeof FORMATS)[number]['id']

/** Clip length as a share of the natural length. 0.5 is half as long, so twice as fast. */
export const PACE_MIN = 0.5
export const PACE_MAX = 1.5
export const PACE_STEP = 0.05

export interface ExportSettings {
  fps: FrameRate
  resolution: ResolutionId
  format: FormatId
  pace: number
}

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = { fps: 30, resolution: '1080', format: 'mp4', pace: 1 }

export function resolutionOf(id: ResolutionId) {
  const r = RESOLUTIONS.find((x) => x.id === id)
  if (!r) throw new Error(`Unknown resolution: ${id}`)
  return r
}

export function formatOf(id: FormatId) {
  const f = FORMATS.find((x) => x.id === id)
  if (!f) throw new Error(`Unknown file type: ${id}`)
  return f
}

const BASE_BITRATE = 12_000_000
const BASE_PIXELS = 1080 * 1920

/**
 * Bits per second for the encoder. Starts from 12 Mbps at 1080p30 H.264, which measured well on this
 * film, and grows a little slower than the pixel and frame counts because bigger frames compress better.
 */
export function bitrateFor(settings: ExportSettings): number {
  const r = resolutionOf(settings.resolution)
  const pixels = Math.pow((r.width * r.height) / BASE_PIXELS, 0.85)
  const frames = Math.pow(settings.fps / 30, 0.6)
  const codec = formatOf(settings.format).codec === 'vp9' ? 0.75 : 1
  return Math.round((BASE_BITRATE * pixels * frames * codec) / 100_000) * 100_000
}

export const clipSeconds = (naturalSeconds: number, pace: number) => naturalSeconds * pace

/** A rough guide only. Calm films come out smaller, busy ones larger. */
export const estimateMegabytes = (settings: ExportSettings, seconds: number) => (bitrateFor(settings) * seconds) / 8 / 1_000_000

/** "0:28" */
export function formatClock(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** Throws on anything that is not a complete, known set of settings. */
export function parseExportSettings(value: unknown): ExportSettings {
  if (typeof value !== 'object' || value === null) throw new Error('Saved export settings are not an object')
  const v = value as Record<string, unknown>
  if (!FRAME_RATES.some((f) => f.fps === v.fps)) throw new Error(`Saved export settings have an unknown frame rate: ${String(v.fps)}`)
  if (!RESOLUTIONS.some((r) => r.id === v.resolution)) throw new Error(`Saved export settings have an unknown resolution: ${String(v.resolution)}`)
  if (!FORMATS.some((f) => f.id === v.format)) throw new Error(`Saved export settings have an unknown file type: ${String(v.format)}`)
  if (typeof v.pace !== 'number' || !(v.pace >= PACE_MIN && v.pace <= PACE_MAX)) throw new Error(`Saved export settings have a clip length out of range: ${String(v.pace)}`)
  return { fps: v.fps as FrameRate, resolution: v.resolution as ResolutionId, format: v.format as FormatId, pace: v.pace }
}

export const STORAGE_KEY = 'waypoint.export.v1'

export function loadExportSettings(): ExportSettings {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return DEFAULT_EXPORT_SETTINGS
  return parseExportSettings(JSON.parse(raw))
}

export function saveExportSettings(settings: ExportSettings): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
}
