import { describe, expect, it } from 'vitest'
import { angleBetween, dot } from '../geo/math'
import { EMPTY_TRIP, SAMPLE_TRIP } from '../state/trip'
import { buildTimeline, sampleTimeline } from './timeline'

describe('timeline', () => {
  it('is null for an empty trip and works for a single stop', () => {
    expect(buildTimeline(EMPTY_TRIP)).toBeNull()
    const one = buildTimeline({ ...SAMPLE_TRIP, title: 'One', stops: [SAMPLE_TRIP.stops[0]] })!
    expect(one.legs).toHaveLength(0)
    expect(sampleTimeline(one, one.duration / 2).vehicle).toBeNull()
  })

  it('runs intro, a hold per stop, a leg between each, then outro', () => {
    const tl = buildTimeline(SAMPLE_TRIP)!
    expect(tl.segments.map((s) => s.kind).join(' ')).toBe(
      'intro hold leg hold leg hold leg hold leg hold outro',
    )
    expect(tl.duration).toBeGreaterThan(20)
    expect(tl.duration).toBeLessThan(60)
  })

  it('never jumps: camera and focus move smoothly frame to frame', () => {
    const tl = buildTimeline(SAMPLE_TRIP)!
    const dt = 1 / 60
    let prev = sampleTimeline(tl, 0)
    for (let t = dt; t <= tl.duration; t += dt) {
      const s = sampleTimeline(tl, t)
      for (const v of [...s.focus, ...s.heading, s.cam.dist, s.cam.pitch, s.cam.fov]) expect(Number.isFinite(v)).toBe(true)
      expect(Math.abs(dot(s.heading, s.focus))).toBeLessThan(1e-6)
      // Limits are relative to how far the camera is, so a zoomed-in jump is still caught.
      expect(angleBetween(prev.focus, s.focus)).toBeLessThan(Math.max(prev.cam.dist, s.cam.dist) * 0.2 + 1e-4)
      expect(Math.abs(Math.log(s.cam.dist / prev.cam.dist))).toBeLessThan(0.12)
      expect(angleBetween(prev.heading, s.heading)).toBeLessThan(0.12)
      expect(Math.abs(s.cam.pitch - prev.cam.pitch)).toBeLessThan(3)
      prev = s
    }
  })

  it('moves like something with weight: no whip round at a stop, no sudden start', () => {
    const tl = buildTimeline(SAMPLE_TRIP)!
    const fps = 60
    const speeds = (t: number) => {
      const a = sampleTimeline(tl, t)
      const b = sampleTimeline(tl, t + 1 / fps)
      return { turn: angleBetween(a.heading, b.heading) * fps, zoom: Math.log(b.cam.dist / a.cam.dist) * fps, pan: (angleBetween(a.focus, b.focus) * fps) / a.cam.dist }
    }
    let prev = speeds(0)
    for (let t = 1 / fps; t < tl.duration - 1 / fps; t += 1 / fps) {
      const s = speeds(t)
      expect(s.turn).toBeLessThan((100 * Math.PI) / 180)
      expect(Math.abs(s.turn - prev.turn) * fps).toBeLessThan(2.6)
      expect(Math.abs(s.zoom - prev.zoom) * fps).toBeLessThan(5)
      expect(Math.abs(s.pan - prev.pan) * fps).toBeLessThan(1)
      prev = s
    }
  })

  it('draws each leg once and leaves it drawn', () => {
    const tl = buildTimeline(SAMPLE_TRIP)!
    const end = sampleTimeline(tl, tl.duration)
    expect(end.legProgress.every((p) => p === 1)).toBe(true)
    expect(end.stopReveal.every((r) => r > 0.99)).toBe(true)
    expect(end.outroAlpha).toBe(1)
    const start = sampleTimeline(tl, 0)
    expect(start.legProgress.every((p) => p === 0)).toBe(true)
  })

  it('shows the vehicle only while a leg is in motion, with the right mode', () => {
    const tl = buildTimeline(SAMPLE_TRIP)!
    const leg0 = tl.segments.find((s) => s.kind === 'leg' && s.index === 0)!
    const mid = sampleTimeline(tl, (leg0.t0 + leg0.t1) / 2)
    expect(mid.vehicle?.mode).toBe('train')
    expect(mid.vehicle?.alt).toBe(0)
    const leg1 = tl.segments.find((s) => s.kind === 'leg' && s.index === 1)!
    const fly = sampleTimeline(tl, (leg1.t0 + leg1.t1) / 2)
    expect(fly.vehicle?.mode).toBe('plane')
    expect(fly.vehicle!.alt).toBeGreaterThan(0)
    const hold = tl.segments.find((s) => s.kind === 'hold' && s.index === 1)!
    expect(sampleTimeline(tl, (hold.t0 + hold.t1) / 2).vehicle).toBeNull()
  })
})
