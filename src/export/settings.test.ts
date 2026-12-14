import { describe, expect, it } from 'vitest'
import { DEFAULT_EXPORT_SETTINGS, FORMATS, FRAME_RATES, RESOLUTIONS, bitrateFor, clipSeconds, estimateMegabytes, formatClock, parseExportSettings } from './settings'

describe('export settings', () => {
  it('keeps the measured 12 Mbps at the default 1080p30 MP4', () => {
    expect(bitrateFor(DEFAULT_EXPORT_SETTINGS)).toBe(12_000_000)
  })
  it('raises the bitrate with resolution and frame rate, and lowers it for VP9', () => {
    const at = (patch: Partial<typeof DEFAULT_EXPORT_SETTINGS>) => bitrateFor({ ...DEFAULT_EXPORT_SETTINGS, ...patch })
    expect(at({ resolution: '720' })).toBeLessThan(at({ resolution: '1080' }))
    expect(at({ resolution: '1440' })).toBeGreaterThan(at({ resolution: '1080' }))
    expect(at({ resolution: '2160' })).toBeGreaterThan(at({ resolution: '1440' }))
    expect(at({ fps: 60 })).toBeGreaterThan(at({ fps: 30 }))
    expect(at({ fps: 24 })).toBeLessThan(at({ fps: 30 }))
    expect(at({ format: 'webm' })).toBeLessThan(at({ format: 'mp4' }))
    expect(at({ format: 'mov' })).toBe(at({ format: 'mp4' }))
  })
  it('keeps every size vertical 9:16 with even pixel counts', () => {
    for (const r of RESOLUTIONS) {
      expect(r.width * 16).toBe(r.height * 9)
      expect(r.width % 2).toBe(0)
      expect(r.height % 2).toBe(0)
    }
  })
  it('shortens the clip when the pace drops', () => {
    expect(clipSeconds(40, 0.5)).toBe(20)
    expect(clipSeconds(40, 1.5)).toBe(60)
  })
  it('estimates size from bitrate and length', () => {
    expect(estimateMegabytes(DEFAULT_EXPORT_SETTINGS, 40)).toBeCloseTo(60, 5)
  })
  it('formats seconds as a clock', () => {
    expect(formatClock(28.4)).toBe('0:28')
    expect(formatClock(75)).toBe('1:15')
  })
  it('accepts every listed option and rejects unknown ones', () => {
    for (const f of FRAME_RATES) for (const r of RESOLUTIONS) for (const t of FORMATS) {
      expect(parseExportSettings({ fps: f.fps, resolution: r.id, format: t.id, pace: 1 }).resolution).toBe(r.id)
    }
    expect(() => parseExportSettings({ ...DEFAULT_EXPORT_SETTINGS, fps: 25 })).toThrow(/frame rate/)
    expect(() => parseExportSettings({ ...DEFAULT_EXPORT_SETTINGS, resolution: '8k' })).toThrow(/resolution/)
    expect(() => parseExportSettings({ ...DEFAULT_EXPORT_SETTINGS, format: 'gif' })).toThrow(/file type/)
    expect(() => parseExportSettings({ ...DEFAULT_EXPORT_SETTINGS, pace: 3 })).toThrow(/clip length/)
    expect(() => parseExportSettings(null)).toThrow()
  })
})
