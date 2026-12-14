// The words on top of the globe. Drawn on the same canvas that gets exported, so the video carries them.
// All sizes are in 1080 x 1920 units and scaled by k, which keeps the preview and the export identical.
import { hash01, smoothstep } from '../geo/math'
import { MODE_LABEL } from '../state/trip'
import type { Film } from './film'
import { type Palette, css } from './palette'
import type { FrameState } from './timeline'

export const SERIF = '"Instrument Serif"'
export const SANS = '"Hanken Grotesk Variable"'

export interface ScreenPoint {
  x: number
  y: number
  visible: boolean
}

export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, css(p.skyTop))
  g.addColorStop(1, css(p.skyBottom))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

/** Shrinks the font until the text fits on one line. Returns the size used. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, family: string, size: number, maxWidth: number, weight = 400): number {
  let s = size
  ctx.font = `${weight} ${s}px ${family}`
  while (ctx.measureText(text).width > maxWidth && s > size * 0.45) {
    s -= size * 0.05
    ctx.font = `${weight} ${s}px ${family}`
  }
  return s
}

function pill(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, k: number, p: Palette, align: 'left' | 'center' = 'left'): number {
  ctx.font = `600 ${34 * k}px ${SANS}`
  const padX = 26 * k
  const height = 64 * k
  const width = ctx.measureText(text).width + padX * 2
  const left = align === 'center' ? x - width / 2 : x
  ctx.fillStyle = css(p.pill)
  ctx.beginPath()
  ctx.roundRect(left, y, width, height, height / 2)
  ctx.fill()
  ctx.fillStyle = css(p.pillText)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, left + padX, y + height / 2 + 2 * k)
  return width
}

function scrims(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette, top: number, bottom: number): void {
  if (top > 0.01) {
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.34)
    g.addColorStop(0, css(p.scrim, 0.92 * top))
    g.addColorStop(0.55, css(p.scrim, 0.6 * top))
    g.addColorStop(1, css(p.scrim, 0))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h * 0.34)
  }
  if (bottom > 0.01) {
    const g = ctx.createLinearGradient(0, h * 0.6, 0, h)
    g.addColorStop(0, css(p.scrim, 0))
    g.addColorStop(0.45, css(p.scrim, 0.7 * bottom))
    g.addColorStop(1, css(p.scrim, 0.95 * bottom))
    ctx.fillStyle = g
    ctx.fillRect(0, h * 0.6, w, h * 0.4)
  }
}

function streaks(ctx: CanvasRenderingContext2D, w: number, h: number, k: number, state: FrameState, p: Palette, strength: number): void {
  const amount = state.speed * strength
  if (amount < 0.03) return
  const cx = w / 2
  const cy = h * 0.4
  const reach = Math.hypot(w, h) * 0.62
  ctx.lineCap = 'round'
  for (let i = 0; i < 54; i++) {
    const angle = hash01(i * 3 + 1) * Math.PI * 2
    const phase = (hash01(i * 3 + 2) + state.t * (0.9 + hash01(i * 3 + 3) * 1.3)) % 1
    const r0 = (0.16 + phase * 0.95) * reach
    const len = (60 + 340 * phase) * k * amount
    const alpha = Math.sin(Math.PI * phase) * Math.min(1, amount) * 0.75
    ctx.strokeStyle = css(p.accent, alpha)
    ctx.lineWidth = (1.5 + 3.5 * phase) * k
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0)
    ctx.lineTo(cx + Math.cos(angle) * (r0 + len), cy + Math.sin(angle) * (r0 + len))
    ctx.stroke()
  }
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: FrameState,
  film: Film,
  p: Palette,
  points: ScreenPoint[],
  streakStrength: number,
): void {
  const k = h / 1920
  const margin = 76 * k
  const maxText = w - margin * 2

  streaks(ctx, w, h, k, state, p, streakStrength)

  const cardAlpha = state.card ? state.card.alpha : 0
  const legAlpha = state.leg ? smoothstep(0.02, 0.1, state.leg.u) * (1 - smoothstep(0.9, 0.98, state.leg.u)) : 0
  scrims(ctx, w, h, p, Math.max(state.titleAlpha, legAlpha, state.outroAlpha), Math.max(cardAlpha, state.outroAlpha))

  // Trip title while the camera dives in.
  if (state.titleAlpha > 0.01) {
    ctx.globalAlpha = state.titleAlpha
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.text)
    ctx.font = `400 ${128 * k}px ${SERIF}`
    const lines = wrap(ctx, film.title, maxText).slice(0, 3)
    let y = 400 * k - (1 - state.titleAlpha) * 24 * k
    for (const line of lines) {
      ctx.fillText(line, w / 2, y)
      y += 124 * k
    }
    if (film.dateRange) {
      ctx.font = `450 ${40 * k}px ${SANS}`
      ctx.fillStyle = css(p.textMuted)
      ctx.fillText(film.dateRange, w / 2, y - 44 * k)
    }
    ctx.globalAlpha = 1
  }

  // Where we are right now, while a leg is in motion.
  if (state.leg && legAlpha > 0.01) {
    const leg = film.legs[state.leg.index]
    const last = leg.track.length - 1
    const at = Math.round(state.leg.u * last)
    const sample = leg.track[at]
    let since = at
    while (since > 0 && leg.track[since - 1].primary === sample.primary) since--
    const fresh = smoothstep(0, 1.2, state.leg.u * last - since + 0.5)
    ctx.globalAlpha = legAlpha
    pill(ctx, `${MODE_LABEL[leg.mode]} to ${leg.toName} · ${leg.kmLabel}`, margin, 250 * k, k, p)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.globalAlpha = legAlpha * (0.25 + 0.75 * fresh)
    ctx.fillStyle = css(p.text)
    const size = fitFont(ctx, sample.primary, SERIF, 108 * k, maxText)
    ctx.fillText(sample.primary, margin, 344 * k + size)
    if (sample.near) {
      ctx.font = `450 ${38 * k}px ${SANS}`
      ctx.fillStyle = css(p.textMuted)
      ctx.fillText(`near ${sample.near}`, margin + 4 * k, 344 * k + size + 60 * k)
    }
    ctx.globalAlpha = 1
  }

  // Arrival card: the stop, its country and the date.
  if (state.card && cardAlpha > 0.01 && state.outroAlpha < 0.01) {
    const stop = film.stops[state.card.stop]
    const rise = (1 - cardAlpha) * 36 * k
    ctx.globalAlpha = cardAlpha
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = `600 ${32 * k}px ${SANS}`
    ctx.fillStyle = css(p.textMuted)
    ctx.fillText(`Stop ${state.card.stop + 1} of ${film.stops.length}`, margin + 4 * k, 1290 * k + rise)
    ctx.fillStyle = css(p.text)
    const size = fitFont(ctx, stop.name, SERIF, 156 * k, maxText)
    ctx.fillText(stop.name, margin, 1300 * k + size + rise)
    const rowY = 1300 * k + size + 44 * k + rise
    let x = margin
    if (stop.date) x += pill(ctx, stop.date, margin, rowY, k, p) + 22 * k
    ctx.font = `450 ${38 * k}px ${SANS}`
    ctx.fillStyle = css(p.textMuted)
    ctx.textBaseline = 'middle'
    ctx.fillText(stop.country, x, rowY + 34 * k)
    ctx.globalAlpha = 1
  }

  // Closing shot: the whole route, labelled, with the totals.
  if (state.outroAlpha > 0.01) {
    ctx.globalAlpha = state.outroAlpha
    const placed: { x: number; y: number }[] = []
    const seen = new Set<string>()
    ctx.font = `600 ${38 * k}px ${SANS}`
    film.stops.forEach((stop, i) => {
      const pt = points[i]
      if (!pt || !pt.visible || seen.has(stop.name)) return
      // Labels sit to the right of their pin, or to the left when they would run off the frame.
      const flip = pt.x + 30 * k + ctx.measureText(stop.name).width > w - margin * 0.5
      const lx = flip ? pt.x - 30 * k : pt.x + 30 * k
      const ly = pt.y - 4 * k
      if (placed.some((q) => Math.abs(q.x - lx) < 220 * k && Math.abs(q.y - ly) < 52 * k)) return
      seen.add(stop.name)
      placed.push({ x: lx, y: ly })
      ctx.textAlign = flip ? 'right' : 'left'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 9 * k
      ctx.strokeStyle = css(p.scrim, 0.85)
      ctx.strokeText(stop.name, lx, ly)
      ctx.fillStyle = css(p.text)
      ctx.fillText(stop.name, lx, ly)
    })

    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.text)
    ctx.font = `400 ${104 * k}px ${SERIF}`
    const lines = wrap(ctx, film.title, maxText).slice(0, 2)
    let y = 360 * k
    for (const line of lines) {
      ctx.fillText(line, w / 2, y)
      y += 104 * k
    }
    if (film.dateRange) {
      ctx.font = `450 ${38 * k}px ${SANS}`
      ctx.fillStyle = css(p.textMuted)
      ctx.fillText(film.dateRange, w / 2, y - 38 * k)
    }

    const col = maxText / film.stats.length
    film.stats.forEach((s, i) => {
      const cx = margin + col * (i + 0.5)
      ctx.fillStyle = css(p.text)
      ctx.font = `400 ${118 * k}px ${SERIF}`
      ctx.fillText(s.value, cx, 1510 * k)
      ctx.fillStyle = css(p.textMuted)
      ctx.font = `600 ${32 * k}px ${SANS}`
      ctx.fillText(s.label, cx, 1562 * k)
    })
    ctx.globalAlpha = 1
  }
}
