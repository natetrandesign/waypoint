// The words on top of the globe. Drawn on the same canvas that gets exported, so the video carries them.
// All sizes are in 1080 x 1920 units and scaled by k, which keeps the preview and the export identical.
import { easeOutCubic, hash01, smoothstep } from '../geo/math'
import { MODE_LABEL, formatCount } from '../state/trip'
import type { Film } from './film'
import { type Palette, css } from './palette'
import type { FrameState } from './timeline'

// National Park is drawn from US trail signs and Overpass from highway signs: both are wayfinding type.
export const DISPLAY = '"National Park Variable"'
export const DISPLAY_WEIGHT = 600
export const SANS = '"Overpass Variable"'

export interface ScreenPoint {
  x: number
  y: number
  visible: boolean
}

/** Small square stars at fixed places. Each one fades with the weight given for its height in the band. */
function stars(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette, seed: number, count: number, y0: number, y1: number, weight: (v: number) => number): void {
  const k = h / 1920
  for (let i = 0; i < count; i++) {
    const v = hash01(seed + i * 4 + 1)
    const a = (0.25 + 0.6 * hash01(seed + i * 4 + 2)) * weight(v)
    if (a < 0.02) continue
    const size = (1.6 + 2.6 * hash01(seed + i * 4 + 3) ** 3) * k
    ctx.fillStyle = css(p.star, a)
    ctx.fillRect(hash01(seed + i * 4) * w - size / 2, y0 + v * (y1 - y0) - size / 2, size, size)
  }
}

// The sky never changes between frames, so it is painted once per size and palette and then copied.
const skyCache = new Map<string, HTMLCanvasElement>()

export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const key = `${p.id}:${w}x${h}`
  let sky = skyCache.get(key)
  if (!sky) {
    sky = document.createElement('canvas')
    sky.width = w
    sky.height = h
    const c = sky.getContext('2d')
    if (!c) throw new Error('This browser could not create a 2D canvas for the sky')
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, css(p.skyTop))
    g.addColorStop(1, css(p.skyBottom))
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    stars(c, w, h, p, 11, 260, 0, h, () => 0.85)
    // Keep two at most (the preview and one export size). A 4K sky is 33 MB, so old ones are let go.
    if (skyCache.size >= 2) skyCache.delete(skyCache.keys().next().value as string)
    skyCache.set(key, sky)
  }
  ctx.drawImage(sky, 0, 0)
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

/**
 * Draws a number with every digit in a slot of the same width, so a counting figure does not shake
 * from side to side as its digits change. Returns the width drawn.
 */
function steadyNumber(ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, size: number, align: 'left' | 'center'): number {
  ctx.font = `${DISPLAY_WEIGHT} ${size}px ${DISPLAY}`
  const slot = ctx.measureText('0').width
  const chars = [...text]
  const widths = chars.map((c) => (c >= '0' && c <= '9' ? slot : ctx.measureText(c).width))
  const total = widths.reduce((a, b) => a + b, 0)
  let cx = align === 'center' ? x - total / 2 : x
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  chars.forEach((c, i) => {
    ctx.fillText(c, cx + widths[i] / 2, baseline)
    cx += widths[i]
  })
  return total
}

const MODE_SHADE = [1, 0.62, 0.4, 0.24]

function scrims(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette, top: number, bottom: number, topEnd: number, bottomStart: number): void {
  if (top > 0.01) {
    // Full strength over the top four fifths, where the words are, then a short fade into the map.
    const g = ctx.createLinearGradient(0, 0, 0, h * topEnd)
    g.addColorStop(0, css(p.scrim, 0.9 * top))
    g.addColorStop(0.8, css(p.scrim, 0.74 * top))
    g.addColorStop(1, css(p.scrim, 0))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h * topEnd)
    // The same stars as the open sky, so the band behind the words reads as space and not as a grey bar.
    stars(ctx, w, h, p, 501, 46, 0, h * 0.2, (v) => top * (1 - v) * 0.8)
  }
  if (bottom > 0.01) {
    // The band starts only as high as the words on screen need, so the map keeps the rest of the frame.
    const g = ctx.createLinearGradient(0, h * bottomStart, 0, h)
    g.addColorStop(0, css(p.scrim, 0))
    g.addColorStop(0.2, css(p.scrim, 0.86 * bottom))
    g.addColorStop(1, css(p.scrim, 0.92 * bottom))
    ctx.fillStyle = g
    ctx.fillRect(0, h * bottomStart, w, h * (1 - bottomStart))
    stars(ctx, w, h, p, 901, 46, h * 0.84, h, (v) => bottom * v * 0.8)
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
  // A title that wraps needs a taller band, or its lower lines would sit on the bright map.
  let extraTitle = 0
  if (state.titleAlpha > 0.01) {
    ctx.font = `${DISPLAY_WEIGHT} ${104 * k}px ${DISPLAY}`
    extraTitle = 104 * (wrap(ctx, film.title, maxText).slice(0, 3).length - 1)
  }
  if (state.outroAlpha > 0.01) {
    ctx.font = `${DISPLAY_WEIGHT} ${86 * k}px ${DISPLAY}`
    extraTitle = Math.max(extraTitle, 90 * (wrap(ctx, film.title, maxText).slice(0, 2).length - 1))
  }
  scrims(ctx, w, h, p, Math.max(state.titleAlpha, legAlpha, state.outroAlpha), Math.max(cardAlpha, state.outroAlpha, legAlpha * 0.9),
    (653 + extraTitle) / 1920,
    // Odometer only: low band. Arrival card and closing card: high enough for their first small label.
    Math.max(0.57, 0.66 - 0.06 * cardAlpha - 0.09 * state.outroAlpha),
  )

  // Trip title while the camera dives in.
  if (state.titleAlpha > 0.01) {
    ctx.globalAlpha = state.titleAlpha
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.text)
    ctx.font = `${DISPLAY_WEIGHT} ${104 * k}px ${DISPLAY}`
    const lines = wrap(ctx, film.title, maxText).slice(0, 3)
    let y = 400 * k - (1 - state.titleAlpha) * 24 * k
    for (const line of lines) {
      ctx.fillText(line, w / 2, y)
      y += 104 * k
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
    pill(ctx, `${MODE_LABEL[leg.mode]} to ${leg.toName}, ${leg.distanceLabel}`, margin, 250 * k, k, p)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.globalAlpha = legAlpha * (0.25 + 0.75 * fresh)
    ctx.fillStyle = css(p.text)
    const size = fitFont(ctx, sample.primary, DISPLAY, 90 * k, maxText, DISPLAY_WEIGHT)
    ctx.fillText(sample.primary, margin, 344 * k + size)
    if (sample.near) {
      ctx.font = `450 ${38 * k}px ${SANS}`
      ctx.fillStyle = css(p.textMuted)
      ctx.fillText(`near ${sample.near}`, margin + 4 * k, 344 * k + size + 60 * k)
    }

    // Odometer: the running total, so every leg visibly adds to the miles.
    ctx.globalAlpha = legAlpha
    ctx.textAlign = 'left'
    ctx.font = `600 ${32 * k}px ${SANS}`
    ctx.fillStyle = css(p.textMuted)
    ctx.fillText('Miles so far', margin + 4 * k, 1436 * k)
    ctx.fillStyle = css(p.text)
    const odoWidth = steadyNumber(ctx, formatCount(leg.milesBefore + leg.miles * state.leg.u), margin, 1570 * k, 150 * k, 'left')
    ctx.textAlign = 'left'
    ctx.font = `450 ${44 * k}px ${SANS}`
    ctx.fillStyle = css(p.textMuted)
    ctx.fillText('mi', margin + odoWidth + 16 * k, 1570 * k)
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
    const size = fitFont(ctx, stop.name, DISPLAY, 128 * k, maxText, DISPLAY_WEIGHT)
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
    ctx.font = `${DISPLAY_WEIGHT} ${86 * k}px ${DISPLAY}`
    const lines = wrap(ctx, film.title, maxText).slice(0, 2)
    // Place names stay out of the title at the top and the mileage block at the bottom.
    const labelTop = (360 + 90 * (lines.length - 1) + 70) * k
    const labelBottom = film.totalMiles > 0 ? 1205 * k : 1560 * k
    ctx.font = `600 ${38 * k}px ${SANS}`
    film.stops.forEach((stop, i) => {
      const pt = points[i]
      if (!pt || !pt.visible || seen.has(stop.name)) return
      // Labels sit to the right of their pin, or to the left when they would run off the frame.
      const flip = pt.x + 30 * k + ctx.measureText(stop.name).width > w - margin * 0.5
      const lx = flip ? pt.x - 30 * k : pt.x + 30 * k
      const ly = pt.y - 4 * k
      if (ly < labelTop || ly > labelBottom) return
      if (placed.some((q) => Math.abs(q.x - lx) < 220 * k && Math.abs(q.y - ly) < 52 * k)) return
      seen.add(stop.name)
      placed.push({ x: lx, y: ly })
      ctx.textAlign = flip ? 'right' : 'left'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 13 * k
      ctx.strokeStyle = css(p.scrim, 0.9)
      ctx.strokeText(stop.name, lx, ly)
      ctx.fillStyle = css(p.text)
      ctx.fillText(stop.name, lx, ly)
    })

    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.text)
    ctx.font = `${DISPLAY_WEIGHT} ${86 * k}px ${DISPLAY}`
    let y = 360 * k
    for (const line of lines) {
      ctx.fillText(line, w / 2, y)
      y += 90 * k
    }
    if (film.dateRange) {
      ctx.font = `450 ${38 * k}px ${SANS}`
      ctx.fillStyle = css(p.textMuted)
      ctx.fillText(film.dateRange, w / 2, y - 38 * k)
    }

    // The total is the point of the closing card: it counts up, then the bar shows how it was travelled.
    const grow = easeOutCubic(state.outroAlpha)
    // A single stop has no journey, so there are no miles to show.
    if (film.totalMiles > 0) {
    ctx.fillStyle = css(p.textMuted)
    ctx.font = `600 ${32 * k}px ${SANS}`
    ctx.fillText('Miles travelled', w / 2, 1262 * k)
    ctx.fillStyle = css(p.text)
    steadyNumber(ctx, formatCount(film.totalMiles * grow), w / 2, 1440 * k, 184 * k, 'center')

      const barWidth = maxText - 96 * k
      const barLeft = (w - barWidth) / 2
      const barHeight = 18 * k
      const gap = 6 * k
      let x = barLeft
      film.milesByMode.forEach((m, i) => {
        const full = (m.miles / film.totalMiles) * (barWidth - gap * (film.milesByMode.length - 1))
        const width = Math.max(barHeight, full) * grow
        ctx.fillStyle = css(p.text, MODE_SHADE[i])
        ctx.beginPath()
        ctx.roundRect(x, 1486 * k, width, barHeight, barHeight / 2)
        ctx.fill()
        x += Math.max(barHeight, full) + gap
      })

      // Legend: one swatch and figure per mode, centred as a row.
      // It arrives after the number has mostly counted up, so the eye reads total first, breakdown second.
      const late = smoothstep(0.7, 1, state.outroAlpha)
      ctx.globalAlpha = state.outroAlpha * late
      ctx.font = `450 ${34 * k}px ${SANS}`
      const dot = 20 * k
      const items = film.milesByMode.map((m) => `${MODE_LABEL[m.mode]} ${formatCount(m.miles)}`)
      const widths = items.map((t) => dot + 12 * k + ctx.measureText(t).width)
      const spacing = 36 * k
      let lx = (w - (widths.reduce((a, c) => a + c, 0) + spacing * (items.length - 1))) / 2
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      items.forEach((text, i) => {
        ctx.fillStyle = css(p.text, MODE_SHADE[i])
        ctx.beginPath()
        ctx.arc(lx + dot / 2, 1556 * k, dot / 2, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = css(p.textMuted)
        ctx.fillText(text, lx + dot + 12 * k, 1558 * k)
        lx += widths[i] + spacing
      })
    }

    ctx.globalAlpha = state.outroAlpha * smoothstep(0.7, 1, state.outroAlpha)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.textMuted)
    ctx.font = `600 ${32 * k}px ${SANS}`
    ctx.fillText(film.stats.map((st) => `${st.value} ${st.label}`).join(', '), w / 2, 1626 * k)
    ctx.globalAlpha = 1
  }
}
