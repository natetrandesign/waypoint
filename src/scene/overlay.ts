// The words on top of the globe. Drawn on the same canvas that gets exported, so the video carries them.
// All sizes are in 1080 x 1920 units and scaled by k, which keeps the preview and the export identical.
import { easeOutCubic, hash01, smoothstep } from '../geo/math'
import { MODE_LABEL, formatCount } from '../state/trip'
import type { Film } from './film'
import { type Palette, css } from './palette'
import type { FrameState } from './timeline'

// Piazzolla, an angular book serif, for names and numbers. Archivo, a plain sturdy sans, for everything small.
export const DISPLAY = '"Piazzolla Variable"'
export const DISPLAY_WEIGHT = 750
export const SANS = '"Archivo Variable"'

// Corners in 1080 x 1920 units. A label sits 36 inside its card, so its corner is the card's less 36 and the two share a centre.
const CARD_CORNER = 44
const LABEL_CORNER = CARD_CORNER - 36

export interface ScreenPoint {
  x: number
  y: number
  visible: boolean
}

/** Where the destination beacon's name tag goes on screen. */
export interface BeaconPoint {
  x: number
  y: number
  alpha: number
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

/** Breaks a title into lines of display type that fit the width. */
function wrap(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (line && displayWidth(ctx, next, size) > maxWidth) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

// Piazzolla's own space is narrow enough at large sizes that "May 2026" reads as one word. In ems of the type size.
const DISPLAY_GAP = 0.23

/** Sets the display face at this size, and measures the text as displayText draws it. */
function displayWidth(ctx: CanvasRenderingContext2D, text: string, size: number): number {
  ctx.font = `${DISPLAY_WEIGHT} ${size}px ${DISPLAY}`
  const words = text.split(' ')
  return words.reduce((sum, word) => sum + ctx.measureText(word).width, 0) + (words.length - 1) * DISPLAY_GAP * size
}

/** Draws names and titles a word at a time, because not every browser can set the word gap on a canvas. */
function displayText(ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, size: number, align: 'left' | 'center'): void {
  const total = displayWidth(ctx, text, size)
  let left = align === 'center' ? x - total / 2 : x
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const word of text.split(' ')) {
    ctx.fillText(word, left, baseline)
    left += ctx.measureText(word).width + DISPLAY_GAP * size
  }
  ctx.textAlign = align
}

/** Shrinks the display type until the text fits on one line. Returns the size used. */
function fitDisplay(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number): number {
  let s = size
  while (displayWidth(ctx, text, s) > maxWidth && s > size * 0.45) s -= size * 0.05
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
  ctx.roundRect(left, y, width, height, LABEL_CORNER * k)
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

// How much pale tint lies over the blurred picture. Low, so the land keeps its colour behind the words.
const GLASS_TINT = 0.46
// Some cards lie over black space, where the low tint would leave navy words on dark grey:
// the opening title, the closing cards of a wide trip, and flights, whose low camera sees past the horizon.
const GLASS_TINT_OVER_SPACE = 0.8

/**
 * A frosted card: the blurred picture shows through a pale tint, with a hairline round the edge.
 * The words sit on these instead of on a dark band, so the map stays visible around and behind them.
 */
function glass(ctx: CanvasRenderingContext2D, frost: HTMLCanvasElement, w: number, h: number, k: number, p: Palette, x: number, y: number, gw: number, gh: number, alpha: number, tint = GLASS_TINT): void {
  if (alpha < 0.01) return
  const sx = frost.width / w
  const sy = frost.height / h
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, gw, gh, CARD_CORNER * k)
  ctx.clip()
  ctx.globalAlpha = alpha
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(frost, x * sx, y * sy, gw * sx, gh * sy, x, y, gw, gh)
  ctx.fillStyle = css(p.glass, tint)
  ctx.fillRect(x, y, gw, gh)
  // Half of this line is clipped away, which leaves a thin bright edge inside the card.
  ctx.lineWidth = 4 * k
  ctx.strokeStyle = css(p.glass, 0.6)
  ctx.beginPath()
  ctx.roundRect(x, y, gw, gh, CARD_CORNER * k)
  ctx.stroke()
  ctx.restore()
}

/** Width of a number drawn by steadyNumber at this size. */
function steadyWidth(ctx: CanvasRenderingContext2D, text: string, size: number): number {
  ctx.font = `${DISPLAY_WEIGHT} ${size}px ${DISPLAY}`
  const slot = ctx.measureText('0').width
  return [...text].reduce((sum, c) => sum + (c >= '0' && c <= '9' ? slot : ctx.measureText(c).width), 0)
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
    // Pale, not lime: the lime is kept for the route and the place it leads to.
    ctx.strokeStyle = css(p.snow, alpha * 0.8)
    ctx.lineWidth = (1.5 + 3.5 * phase) * k
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0)
    ctx.lineTo(cx + Math.cos(angle) * (r0 + len), cy + Math.sin(angle) * (r0 + len))
    ctx.stroke()
  }
}

/** The name of each place beside its pin, for a still view of the whole route. Names that would cover one another are left out. */
export function drawPlaceNames(ctx: CanvasRenderingContext2D, film: Film, p: Palette, points: ScreenPoint[], k: number, area: { right: number; top: number; bottom: number; gap: number }): void {
  const placed: { x: number; y: number }[] = []
  const seen = new Set<string>()
  ctx.font = `600 ${38 * k}px ${SANS}`
  film.stops.forEach((stop, i) => {
    const pt = points[i]
    if (!pt || !pt.visible || seen.has(stop.name)) return
    // Labels sit to the right of their pin, or to the left when they would run off the frame.
    const flip = pt.x + area.gap + ctx.measureText(stop.name).width > area.right
    const lx = flip ? pt.x - area.gap : pt.x + area.gap
    const ly = pt.y - 4 * k
    if (ly < area.top || ly > area.bottom) return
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
  frost: HTMLCanvasElement,
  beacon: BeaconPoint | null,
): void {
  const k = h / 1920
  const margin = 76 * k
  const maxText = w - margin * 2
  // Cards run a little wider than the words, so the words keep the 76 unit margin.
  const edge = 40 * k
  const cardWidth = w - edge * 2
  const card = (y: number, bottom: number, alpha: number, x = edge, width = cardWidth, tint?: number) => glass(ctx, frost, w, h, k, p, x, y * k, width, (bottom - y) * k, alpha, tint)

  streaks(ctx, w, h, k, state, p, streakStrength)

  const cardAlpha = state.card ? state.card.alpha : 0
  const legAlpha = state.leg ? smoothstep(0.02, 0.1, state.leg.u) * (1 - smoothstep(0.9, 0.98, state.leg.u)) : 0
  // Trip title while the camera dives in.
  if (state.titleAlpha > 0.01) {
    const lines = wrap(ctx, film.title, 104 * k, maxText).slice(0, 3)
    card(262, film.dateRange ? 400 + lines.length * 104 : 344 + lines.length * 104, state.titleAlpha, edge, cardWidth, GLASS_TINT_OVER_SPACE)
    ctx.globalAlpha = state.titleAlpha
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.glassText)
    let y = 400 * k
    for (const line of lines) {
      displayText(ctx, line, w / 2, y, 104 * k, 'center')
      y += 104 * k
    }
    if (film.dateRange) {
      ctx.font = `500 ${40 * k}px ${SANS}`
      ctx.fillStyle = css(p.glassMuted)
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
    const size = fitDisplay(ctx, sample.primary, 104 * k, maxText)
    // The card starts at 232, below the top 12% (230 of 1920) where Instagram draws its own interface.
    const nameBase = 364 * k + size

    // The marker's name tag first, so the cards sit over it if they ever meet.
    if (beacon && beacon.y > 620 * k && beacon.y < 1340 * k) {
      ctx.font = `600 ${34 * k}px ${SANS}`
      const tagWidth = ctx.measureText(leg.toName).width + 52 * k
      const tx = Math.min(Math.max(beacon.x - tagWidth / 2, edge), w - edge - tagWidth)
      const ty = beacon.y - 78 * k
      ctx.globalAlpha = legAlpha * beacon.alpha
      ctx.strokeStyle = css(p.ink, 0.9)
      ctx.lineWidth = 3 * k
      ctx.beginPath()
      ctx.moveTo(beacon.x, ty + 60 * k)
      ctx.lineTo(beacon.x, beacon.y)
      ctx.stroke()
      ctx.fillStyle = css(p.accent)
      ctx.beginPath()
      ctx.roundRect(tx, ty, tagWidth, 60 * k, LABEL_CORNER * k)
      ctx.fill()
      ctx.fillStyle = css(p.ink)
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(leg.toName, tx + 26 * k, ty + 32 * k)
    }

    const legTint = leg.mode === 'plane' ? GLASS_TINT_OVER_SPACE : GLASS_TINT
    card(232, sample.near ? (nameBase + 96 * k) / k : (nameBase + 44 * k) / k, legAlpha, edge, cardWidth, legTint)
    ctx.globalAlpha = legAlpha
    pill(ctx, `${MODE_LABEL[leg.mode]} to ${leg.toName}, ${leg.distanceLabel}`, margin, 270 * k, k, p)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.globalAlpha = legAlpha * (0.25 + 0.75 * fresh)
    ctx.fillStyle = css(p.glassText)
    displayText(ctx, sample.primary, margin, nameBase, size, 'left')
    if (sample.near) {
      ctx.font = `500 ${38 * k}px ${SANS}`
      ctx.fillStyle = css(p.glassMuted)
      ctx.fillText(`near ${sample.near}`, margin + 4 * k, nameBase + 60 * k)
    }

    // Odometer: the running total, so every leg visibly adds to the miles.
    const odo = formatCount(leg.milesBefore + leg.miles * state.leg.u)
    const odoWidth = steadyWidth(ctx, odo, 150 * k)
    ctx.font = `500 ${44 * k}px ${SANS}`
    const unitWidth = ctx.measureText('mi').width
    ctx.font = `600 ${32 * k}px ${SANS}`
    const odoCard = Math.max(odoWidth + 16 * k + unitWidth, ctx.measureText('Miles so far').width) + (margin - edge) * 2
    card(1380, 1616, legAlpha, edge, odoCard)
    ctx.globalAlpha = legAlpha
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.glassMuted)
    ctx.fillText('Miles so far', margin + 4 * k, 1440 * k)
    ctx.fillStyle = css(p.glassText)
    steadyNumber(ctx, odo, margin, 1574 * k, 150 * k, 'left')
    ctx.textAlign = 'left'
    ctx.font = `500 ${44 * k}px ${SANS}`
    ctx.fillStyle = css(p.glassMuted)
    ctx.fillText('mi', margin + odoWidth + 16 * k, 1574 * k)
    ctx.globalAlpha = 1
  }

  // Arrival card: the stop, its country and the date.
  if (state.card && cardAlpha > 0.01 && state.outroAlpha < 0.01) {
    const stop = film.stops[state.card.stop]
    const rise = (1 - cardAlpha) * 36 * k
    const size = fitDisplay(ctx, stop.name, 128 * k, maxText)
    // The place leads. Date, country and the stop count follow on one line, the count at the right margin.
    card(1256 + rise / k, 1270 + (size + 44 * k + rise) / k + 64 + 40, cardAlpha)
    ctx.globalAlpha = cardAlpha
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.glassText)
    displayText(ctx, stop.name, margin, 1270 * k + size + rise, size, 'left')
    const rowY = 1270 * k + size + 44 * k + rise
    let x = margin
    if (stop.date) x += pill(ctx, stop.date, margin, rowY, k, p) + 22 * k
    ctx.font = `500 ${38 * k}px ${SANS}`
    ctx.fillStyle = css(p.glassMuted)
    ctx.textBaseline = 'middle'
    ctx.fillText(stop.country, x, rowY + 34 * k)
    ctx.textAlign = 'right'
    ctx.font = `600 ${32 * k}px ${SANS}`
    ctx.fillText(`${state.card.stop + 1} of ${film.stops.length}`, w - margin, rowY + 34 * k)
    ctx.textAlign = 'left'
    ctx.globalAlpha = 1
  }

  // Closing shot: the whole route, labelled, with the totals.
  if (state.outroAlpha > 0.01) {
    ctx.globalAlpha = state.outroAlpha
    const lines = wrap(ctx, film.title, 86 * k, maxText).slice(0, 2)
    // Place names stay out of the title at the top and the mileage block at the bottom.
    const labelTop = (360 + 90 * (lines.length - 1) + 70) * k
    const labelBottom = film.totalMiles > 0 ? 1134 * k : 1504 * k
    // A wide trip pulls the closing shot back until black space shows round the globe, so its cards take the firmer tint.
    const outroTint = state.cam.dist > 1 ? GLASS_TINT_OVER_SPACE : GLASS_TINT
    card(246, film.dateRange ? 362 + lines.length * 90 : 314 + lines.length * 90, state.outroAlpha, edge, cardWidth, outroTint)
    // The totals card ends at 1632, above the bottom 15% where Instagram draws its own interface.
    card(film.totalMiles > 0 ? 1164 : 1534, 1632, state.outroAlpha, edge, cardWidth, outroTint)
    drawPlaceNames(ctx, film, p, points, k, { right: w - margin * 0.5, top: labelTop, bottom: labelBottom, gap: 30 * k })

    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.glassText)
    let y = 360 * k
    for (const line of lines) {
      displayText(ctx, line, w / 2, y, 86 * k, 'center')
      y += 90 * k
    }
    if (film.dateRange) {
      ctx.font = `450 ${38 * k}px ${SANS}`
      ctx.fillStyle = css(p.glassMuted)
      ctx.fillText(film.dateRange, w / 2, y - 38 * k)
    }

    // The total is the point of the closing card: it counts up, then the bar shows how it was travelled.
    const grow = easeOutCubic(state.outroAlpha)
    // A single stop has no journey, so there are no miles to show.
    if (film.totalMiles > 0) {
    ctx.fillStyle = css(p.glassMuted)
    ctx.font = `600 ${32 * k}px ${SANS}`
    ctx.fillText('Miles travelled', w / 2, 1226 * k)
    ctx.fillStyle = css(p.glassText)
    steadyNumber(ctx, formatCount(film.totalMiles * grow), w / 2, 1404 * k, 184 * k, 'center')

      const barWidth = maxText - 96 * k
      const barLeft = (w - barWidth) / 2
      const barHeight = 18 * k
      const gap = 6 * k
      let x = barLeft
      film.milesByMode.forEach((m, i) => {
        const full = (m.miles / film.totalMiles) * (barWidth - gap * (film.milesByMode.length - 1))
        const width = Math.max(barHeight, full) * grow
        ctx.fillStyle = css(p.glassText, MODE_SHADE[i])
        ctx.beginPath()
        ctx.roundRect(x, 1450 * k, width, barHeight, barHeight / 2)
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
        ctx.fillStyle = css(p.glassText, MODE_SHADE[i])
        ctx.fillRect(lx, 1510 * k, dot, dot)
        ctx.fillStyle = css(p.glassMuted)
        ctx.fillText(text, lx + dot + 12 * k, 1522 * k)
        lx += widths[i] + spacing
      })
    }

    ctx.globalAlpha = state.outroAlpha * smoothstep(0.7, 1, state.outroAlpha)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = css(p.glassMuted)
    ctx.font = `600 ${32 * k}px ${SANS}`
    ctx.fillText(film.stats.map((st) => `${st.value} ${st.label}`).join(', '), w / 2, 1590 * k)
    ctx.globalAlpha = 1
  }
}
