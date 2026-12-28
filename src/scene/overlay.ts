// The words on top of the globe. Drawn on the same canvas that gets exported, so the video carries them.
// All sizes are in 1080 x 1920 units and scaled by k, which keeps the preview and the export identical.
import { clamp, hash01, lerp, smoothstep } from '../geo/math'
import { MODE_LABEL, formatCount } from '../state/trip'
import type { Film, PassingPlace } from './film'
import { type Palette, css } from './palette'
import type { FrameState } from './timeline'

// Piazzolla, an angular book serif, for names and numbers. Archivo, a plain sturdy sans, for everything small.
export const DISPLAY = '"Piazzolla Variable"'
export const DISPLAY_WEIGHT = 750
export const SANS = '"Archivo Variable"'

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
function fill(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number): string[] {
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

/** The same number of lines, as even as they can be, so the last word is never left on a line of its own when it can be helped. */
export function wrap(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number): string[] {
  const widest = fill(ctx, text, size, maxWidth)
  if (widest.length === 1) return widest
  let lines = widest
  for (let width = maxWidth - size / 4; width > maxWidth / 3; width -= size / 4) {
    const next = fill(ctx, text, size, width)
    if (next.length > widest.length || next.some((line) => displayWidth(ctx, line, size) > width)) break
    lines = next
  }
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
export function displayText(ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, size: number, align: 'left' | 'center'): void {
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

/**
 * Draws a number with every digit in a slot of the same width, so a counting figure does not shake
 * from side to side as its digits change. Returns the width drawn.
 */
function steadyNumber(ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, size: number, align: 'left' | 'right'): number {
  ctx.font = `${DISPLAY_WEIGHT} ${size}px ${DISPLAY}`
  const slot = ctx.measureText('0').width
  const chars = [...text]
  const widths = chars.map((c) => (c >= '0' && c <= '9' ? slot : ctx.measureText(c).width))
  const total = widths.reduce((a, b) => a + b, 0)
  let cx = align === 'right' ? x - total : x
  if (align === 'left') {
    // A narrow first digit has space on both sides of its slot. The figure moves over so its ink starts on the edge.
    const first = ctx.measureText(chars[0])
    cx -= (widths[0] - first.width) / 2 - first.actualBoundingBoxLeft
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  chars.forEach((c, i) => {
    ctx.fillText(c, cx + widths[i] / 2, baseline)
    cx += widths[i]
  })
  return total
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

/** Where a name was written: its two ends, and the line it is centred on. */
export interface NameBox {
  x0: number
  x1: number
  y: number
}

/** The open part of a still map. A name may go to either side of its pin, whichever the route and the other names leave clear. */
interface NameArea {
  left: number
  right: number
  top: number
  bottom: number
  gap: number
}

/** How much of the route runs under a name, as a count of points along the lines. Another stop's pin counts for a whole line. */
function routeUnder(points: readonly ScreenPoint[], own: ScreenPoint, box: { x0: number; x1: number; y: number }, half: number): number {
  const inside = (x: number, y: number) => x > box.x0 && x < box.x1 && Math.abs(y - box.y) < half
  let under = 0
  points.forEach((a, i) => {
    if (inside(a.x, a.y) && Math.hypot(a.x - own.x, a.y - own.y) > 1) under += 60
    const b = points[i + 1]
    if (b) for (let s = 0; s <= 60; s++) if (inside(a.x + ((b.x - a.x) * s) / 60, a.y + ((b.y - a.y) * s) / 60)) under++
  })
  return under
}

/** The name of each place beside its pin, for a still view of the whole route. Names that would cover one another are left out. */
export function drawPlaceNames(ctx: CanvasRenderingContext2D, film: Film, p: Palette, points: ScreenPoint[], k: number, reveal: readonly number[], area: NameArea): NameBox[] {
  const boxes: NameBox[] = []
  const seen = new Set<string>()
  const alpha = ctx.globalAlpha
  ctx.font = `600 ${38 * k}px ${SANS}`
  film.stops.forEach((stop, i) => {
    const pt = points[i]
    if (!pt || !pt.visible || seen.has(stop.name)) return
    const wide = ctx.measureText(stop.name).width
    const ly = pt.y - 4 * k
    if (ly < area.top || ly > area.bottom) return
    const { left, right, gap } = area
    const sides = [false, true].map((toLeft) => {
      const box = toLeft ? { x0: pt.x - gap - wide, x1: pt.x - gap, y: ly } : { x0: pt.x + gap, x1: pt.x + gap + wide, y: ly }
      const free = box.x0 >= left && box.x1 <= right && !boxes.some((b) => box.x0 < b.x1 + 16 * k && box.x1 > b.x0 - 16 * k && Math.abs(b.y - ly) < 46 * k)
      return { toLeft, box, cost: free ? routeUnder(points, pt, box, 24 * k) : Infinity }
    })
    const best = sides[1].cost < sides[0].cost ? sides[1] : sides[0]
    if (best.cost === Infinity) return
    const flip = best.toLeft
    boxes.push(best.box)
    const lx = flip ? pt.x - area.gap : pt.x + area.gap
    seen.add(stop.name)
    // A name comes up with its pin.
    ctx.globalAlpha = alpha * clamp(reveal[i], 0, 1)
    ctx.textAlign = flip ? 'right' : 'left'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 13 * k
    ctx.strokeStyle = css(p.scrim, 0.9)
    ctx.strokeText(stop.name, lx, ly)
    ctx.fillStyle = css(p.text)
    ctx.fillText(stop.name, lx, ly)
    ctx.globalAlpha = alpha
  })
  return boxes
}

/** The most towns named at once. More would hide the map they are on. */
const TOWN_NAMES = 10

export interface TownPoint<T> {
  town: T
  x: number
  y: number
}

/**
 * Names the largest towns in view, quietly, so there is something to aim at. They keep clear of the route, its own
 * names and one another. The one that was tapped has a ring and is always named. Returns where each name went.
 */
export function drawTowns<T extends { name: string }>(ctx: CanvasRenderingContext2D, p: Palette, towns: Iterable<TownPoint<T>>, picked: TownPoint<T> | null, grow: number, points: readonly ScreenPoint[], taken: readonly NameBox[], k: number, area: NameArea): (NameBox & { town: T })[] {
  const placed: (NameBox & { town: T })[] = []
  const boxes: NameBox[] = [...taken]
  const alpha = ctx.globalAlpha
  const name = (at: TownPoint<T>, chosen: boolean) => {
    ctx.font = `${chosen ? 600 : 450} ${38 * k}px ${SANS}`
    const wide = ctx.measureText(at.town.name).width
    const gap = chosen ? area.gap : 22 * k
    const sides: { align: CanvasTextAlign; x: number; box: NameBox }[] = [
      { align: 'left', x: at.x + gap, box: { x0: at.x + gap, x1: at.x + gap + wide, y: at.y } },
      { align: 'right', x: at.x - gap, box: { x0: at.x - gap - wide, x1: at.x - gap, y: at.y } },
    ]
    // The one that was tapped is always named, so it can also have its name over its ring.
    if (chosen) sides.push({ align: 'center', x: at.x, box: { x0: at.x - wide / 2, x1: at.x + wide / 2, y: at.y - 76 * k } })
    const own = { x: at.x, y: at.y, visible: true }
    const inside = ({ box }: (typeof sides)[number]) => box.x0 >= area.left && box.x1 <= area.right
    const apart = (s: (typeof sides)[number]) => inside(s) && !boxes.some((b) => s.box.x0 < b.x1 + 48 * k && s.box.x1 > b.x0 - 48 * k && Math.abs(b.y - s.box.y) < 72 * k)
    const free = (s: (typeof sides)[number]) => apart(s) && routeUnder(points, own, s.box, 28 * k) === 0
    // The one that was tapped may lie across the route, but not across another name if that can be helped.
    const side = sides.find(free) ?? (chosen ? (sides.find(apart) ?? sides.find(inside) ?? sides[0]) : undefined)
    if (!side) return
    boxes.push(side.box)
    placed.push({ ...side.box, town: at.town })
    ctx.globalAlpha = alpha * (chosen ? grow : 1)
    ctx.textAlign = side.align
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 13 * k
    ctx.strokeStyle = css(p.scrim, chosen ? 0.9 : 0.7)
    ctx.strokeText(at.town.name, side.x, side.box.y)
    ctx.fillStyle = css(p.text, chosen ? 1 : 0.86)
    ctx.fillText(at.town.name, side.x, side.box.y)
    if (!chosen) {
      ctx.beginPath()
      ctx.arc(at.x, at.y, 6 * k, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = alpha
  }
  if (picked) {
    // A stop's own pin already carries its name.
    if (!points.some((q) => q.visible && Math.hypot(q.x - picked.x, q.y - picked.y) < 24 * k)) name(picked, true)
    ctx.beginPath()
    ctx.arc(picked.x, picked.y, (44 - 18 * grow) * k, 0, Math.PI * 2)
    ctx.globalAlpha = alpha * grow
    ctx.lineWidth = 15 * k
    ctx.strokeStyle = css(p.scrim, 0.9)
    ctx.stroke()
    ctx.lineWidth = 7 * k
    ctx.strokeStyle = css(p.text)
    ctx.stroke()
    ctx.globalAlpha = alpha
  }
  const most = placed.length + TOWN_NAMES
  const seen: TownPoint<T>[] = picked ? [picked] : []
  for (const at of towns) {
    if (placed.length >= most) break
    if (at.town === picked?.town || at.y < area.top || at.y > area.bottom) continue
    if (points.some((q) => q.visible && Math.hypot(q.x - at.x, q.y - at.y) < 60 * k)) continue
    // A suburb waits until the map is near enough to tell it from its city.
    if (seen.some((q) => Math.hypot(q.x - at.x, q.y - at.y) < 80 * k)) continue
    seen.push(at)
    name(at, false)
  }
  return placed
}

// The film's text grid, in 1080 x 1920 units. No cards: the picture darkens toward the bottom edge, and a little toward
// the top, and the words stand on that. TOP and BOTTOM keep clear of where Instagram and TikTok draw their own interface.
const EDGE = 80
const RIGHT = 1080 - EDGE
/** Names on the map keep under this. */
const TOP = 240
const BOTTOM = 1540
const INNER = RIGHT - EDGE
const GUTTER = 48
/** Right edge of the miles, clear of the column of buttons those apps draw low on the right. */
const MILES_RIGHT = 920

const SMALL = 38
/** The country over a city, and the unit beside the miles. */
const OVER = 56

// The place stands at the lower left and the miles at the right, on the same baseline. Sizes are tried in order until the
// words fit: for a stop, for the trip's title, and for a place that is only passed, which is smaller than a stop.
const PLACE = [136, 112, 92, 76]
const TITLE = [112, 92, 76, 64]
const PASSING = [92, 76, 64]
const MILES = 112

const small = (weight: number, size = SMALL) => `${weight} ${size}px ${SANS}`

/** Height of the capitals in the font that is set. Space is measured from these, so it looks as equal as it is. */
const capHeight = (ctx: CanvasRenderingContext2D, letter = 'H') => ctx.measureText(letter).actualBoundingBoxAscent

function displayCap(ctx: CanvasRenderingContext2D, size: number, letter = 'H'): number {
  ctx.font = `${DISPLAY_WEIGHT} ${size}px ${DISPLAY}`
  return capHeight(ctx, letter)
}

function smallCap(ctx: CanvasRenderingContext2D): number {
  ctx.font = small(500)
  return capHeight(ctx)
}

/** Draws a line of display type with the ink of its first letter, not the space beside it, on the left edge. */
function displayLine(ctx: CanvasRenderingContext2D, text: string, baseline: number, size: number): void {
  ctx.font = `${DISPLAY_WEIGHT} ${size}px ${DISPLAY}`
  ctx.textAlign = 'left'
  displayText(ctx, text, EDGE + ctx.measureText(text[0]).actualBoundingBoxLeft, baseline, size, 'left')
}

/** Darkens the picture from one edge: an eased rise to nearly full strength at `full`, then level to the edge, so no line shows where it begins. */
function shade(ctx: CanvasRenderingContext2D, w: number, p: Palette, from: number, full: number, edge: number, strength: number): void {
  const g = ctx.createLinearGradient(0, from, 0, edge)
  const rise = (full - from) / (edge - from)
  for (let i = 0; i <= 12; i++) g.addColorStop((i / 12) * rise, css(p.scrim, 0.86 * strength * smoothstep(0, 1, i / 12)))
  g.addColorStop(1, css(p.scrim, strength))
  ctx.fillStyle = g
  ctx.fillRect(0, Math.min(from, edge), w, Math.abs(edge - from))
}

/** The first size at which the text takes the fewest lines it can, two at most, or the last size at which every word fits. */
function setLines(ctx: CanvasRenderingContext2D, text: string, sizes: readonly number[], width: number, most: number): { lines: string[]; size: number } {
  for (let count = 1; count <= most; count++) {
    for (const size of sizes) {
      const lines = wrap(ctx, text, size, width)
      if (lines.length <= count && lines.every((l) => displayWidth(ctx, l, size) <= width)) return { lines, size }
    }
  }
  const last = sizes[sizes.length - 1]
  const lines = wrap(ctx, text, last, width)
  return { lines, size: Math.min(...lines.map((l) => fitDisplay(ctx, l, last, width))) }
}

/** Space from the baseline of the country to the top of the name under it. */
const OVER_GAP = 32

/** The place block: a smaller line over the name, standing on the baseline given. Returns where its top is. */
function placeTop(ctx: CanvasRenderingContext2D, over: string | null, lines: number, size: number, baseline: number): number {
  const top = baseline - (lines - 1) * size - displayCap(ctx, size)
  return over ? top - OVER_GAP - displayCap(ctx, OVER) : top
}

/** Where the words of the closing shot go: the title's lines, the miles by transport, and the top of the lower block. */
function closingWords(ctx: CanvasRenderingContext2D, film: Film) {
  const line = smallCap(ctx)
  const table = (film.milesByMode.length > 1 ? line * 2 + 20 : line) + 64
  const { lines, size } = film.title === null ? { lines: [], size: 0 } : setLines(ctx, film.title, TITLE, placeWidth(ctx, film), 3)
  const baseline = BOTTOM - table
  const top = lines.length ? placeTop(ctx, film.dateRange, lines.length, size, baseline) : baseline
  return { lines, size, table, baseline, top, line }
}

/** The width left for the place. On one line with the miles it ends before the widest they will get. */
function placeWidth(ctx: CanvasRenderingContext2D, film: Film): number {
  if (film.totalMiles === 0) return INNER
  return MILES_RIGHT - EDGE - GUTTER - Math.max(steadyWidth(ctx, formatCount(film.totalMiles), MILES), 170)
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
  beacon: BeaconPoint | null,
  settled: ScreenPoint[],
): void {
  const k = h / 1920
  streaks(ctx, w, h, k, state, p, streakStrength)

  ctx.save()
  ctx.scale(k, k)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const place = (over: string | null, lines: readonly string[], size: number, baseline: number, alpha: number, overAlpha = alpha) => {
    if (over && overAlpha > 0.01) {
      ctx.globalAlpha = overAlpha
      ctx.fillStyle = css(p.text, 0.86)
      displayLine(ctx, over, baseline - (lines.length - 1) * size - displayCap(ctx, size) - OVER_GAP, OVER)
    }
    ctx.globalAlpha = alpha
    ctx.fillStyle = css(p.text)
    lines.forEach((l, i) => displayLine(ctx, l, baseline - (lines.length - 1 - i) * size, size))
  }
  const wide = placeWidth(ctx, film)
  const opening = state.titleAlpha > 0.01 && film.title !== null ? setLines(ctx, film.title, PLACE, INNER, 3) : null
  const stop = state.card && state.card.alpha > 0.01 && state.outroAlpha < 0.01 ? film.stops[state.card.stop] : null
  const arrival = stop && setLines(ctx, stop.name, PLACE, wide, 2)

  // The dark reaches as high as the words do. It rises and falls with them, so the light never jumps.
  const usual = placeTop(ctx, 'H', 1, PLACE[0], BOTTOM)
  let reach = usual
  const raise = (top: number, alpha: number) => {
    reach += Math.min(0, top - usual) * alpha
  }
  if (opening) raise(placeTop(ctx, film.dateRange, opening.lines.length, opening.size, BOTTOM), state.titleAlpha)
  if (arrival) raise(placeTop(ctx, 'H', arrival.lines.length, arrival.size, BOTTOM), state.card!.alpha)
  if (state.outroAlpha > 0.01) raise(closingWords(ctx, film).top, state.outroAlpha)
  shade(ctx, w / k, p, 520, 0, 0, 0.4)
  shade(ctx, w / k, p, reach - 340, reach + 130, 1920, 0.84)

  // Opening: the title stands where every place will.
  if (opening) {
    place(film.dateRange, opening.lines, opening.size, BOTTOM, state.titleAlpha)
  }

  // On the way: the country, and the city we are nearest. It is timed by the clock and not by the distance, which
  // hardly moves near a stop, so the name of the stop follows at once.
  if (state.leg) {
    const leg = film.legs[state.leg.index]
    const { seconds } = state.leg
    const end = leg.places[leg.places.length - 1].to
    const legAlpha = smoothstep(0, 0.3, seconds) * (1 - smoothstep(end - 0.3, end, seconds))
    // The name of the place ahead, while it is in the open part of the picture. It goes once, before the vehicle gets there.
    if (beacon) {
      const y = beacon.y / k
      const clear = smoothstep(TOP + 160, TOP + 220, y) * (1 - smoothstep(1060, 1140, y))
      ctx.font = small(600)
      const wide = ctx.measureText(leg.toName).width
      ctx.globalAlpha = legAlpha * beacon.alpha * clear * (1 - smoothstep(0.5, 0.62, state.leg.u))
      outlined(ctx, p, leg.toName, clamp(beacon.x / k - wide / 2, EDGE, RIGHT - wide), y - 40)
    }
    leg.places.forEach((at, i) => {
      if (seconds < at.from || seconds >= at.to) return
      // One name is gone before the next comes. A country that stays does not blink: it moves between its two places,
      // over the city when there is one and on the line itself when there is not.
      const before = leg.places[i - 1]
      const after = leg.places[i + 1]
      const fadeIn = before ? smoothstep(0, FADE, seconds - at.from) : 1
      const fadeOut = after ? 1 - smoothstep(-FADE, 0, seconds - at.to) : 1
      const { lines, size } = setLines(ctx, at.name, PASSING, wide, 2)
      const spot = (it: PassingPlace) => {
        const own = setLines(ctx, it.name, PASSING, wide, 2)
        if (it.over) return { country: it.over, size: OVER, baseline: BOTTOM - (own.lines.length - 1) * own.size - displayCap(ctx, own.size) - OVER_GAP }
        return own.lines.length === 1 ? { country: it.name, size: own.size, baseline: BOTTOM } : null
      }
      const here = spot(at)
      const from = before ? spot(before) : null
      const next = after ? spot(after) : null
      const stays = !!here && from?.country === here.country
      const nameAlpha = legAlpha * fadeIn * fadeOut
      if (!here) {
        place(null, lines, size, BOTTOM, nameAlpha)
        return
      }
      const t = stays ? smoothstep(0, 0.35, seconds - at.from) : 1
      ctx.globalAlpha = legAlpha * (stays ? 1 : fadeIn) * (next?.country === here.country ? 1 : fadeOut)
      ctx.fillStyle = css(p.text, at.over ? 0.86 : 1)
      displayLine(ctx, here.country, lerp(stays ? from!.baseline : here.baseline, here.baseline, t), lerp(stays ? from!.size : here.size, here.size, t))
      // The city waits until the country is out of its way.
      if (at.over) place(null, lines, size, BOTTOM, legAlpha * fadeOut * (before ? smoothstep(stays && !before.over ? 0.25 : 0, stays && !before.over ? 0.5 : FADE, seconds - at.from) : 1))
    })
  }

  // At a stop: its country over its name.
  if (stop && arrival && state.card) {
    place([stop.country, stop.date].filter(Boolean).join(', '), arrival.lines, arrival.size, BOTTOM + (1 - state.card.alpha) * 28, state.card.alpha)
  }

  // Closing shot: the whole route, named, over the title.
  let lift = 0
  if (state.outroAlpha > 0.01) {
    // The miles rise first, and the title comes once they are in place.
    const alpha = smoothstep(0.5, 1, state.outroAlpha)
    const { lines, size, table, baseline, line } = closingWords(ctx, film)
    const units = (at: ScreenPoint[]) => at.map((q) => ({ ...q, x: q.x / k, y: q.y / k }))
    closingNames(ctx, film, p, units(points), units(settled), alpha, state.stopReveal, closingBand(ctx, film))
    if (lines.length) place(film.dateRange, lines, size, baseline, alpha)
    lift = table
    const modes = film.milesByMode
    ctx.globalAlpha = alpha * smoothstep(0.6, 1, alpha)
    ctx.textAlign = 'left'
    // One way of travelling needs no split: its miles are the total.
    if (modes.length < 2) {
      const facts = [...film.stats.map((st) => `${st.value} ${st.label}`), ...modes.map((m) => `all by ${MODE_LABEL[m.mode].toLowerCase()}`)]
      ctx.font = small(500)
      ctx.fillStyle = css(p.text, 0.86)
      ctx.fillText(facts.join(', '), EDGE, BOTTOM)
    } else {
      const columns = [...modes.map((m) => [formatCount(m.miles), MODE_LABEL[m.mode]]), ...film.stats.map((st) => [st.value, st.label[0].toUpperCase() + st.label.slice(1)])]
      columns.forEach(([value, label], i) => {
        const x = EDGE + (i * INNER) / Math.max(4, columns.length)
        ctx.font = small(650)
        ctx.fillStyle = css(p.text)
        ctx.fillText(value, x, BOTTOM - line - 20)
        ctx.font = small(500)
        ctx.fillStyle = css(p.text, 0.86)
        ctx.fillText(label, x, BOTTOM)
      })
    }
  }

  // The miles run through the whole film. They come in as the first leg begins and never leave.
  const milesAlpha = smoothstep(0.01, 0.06, state.legProgress[0] ?? 0)
  if (milesAlpha > 0.01) {
    const miles = film.legs.reduce((sum, leg, i) => sum + leg.miles * (state.legProgress[i] ?? 0), 0)
    const baseline = BOTTOM - lift * smoothstep(0, 0.5, state.outroAlpha)
    const figure = displayCap(ctx, MILES, '0')
    ctx.globalAlpha = milesAlpha
    ctx.fillStyle = css(p.text)
    steadyNumber(ctx, formatCount(miles), MILES_RIGHT, baseline, MILES, 'right')
    // The unit stands over the figure, as the country does over the city.
    ctx.font = `${DISPLAY_WEIGHT} ${OVER}px ${DISPLAY}`
    ctx.textAlign = 'right'
    ctx.fillText('miles', MILES_RIGHT, baseline - figure - OVER_GAP)
    ctx.textAlign = 'left'
  }
  ctx.restore()
}

/** Seconds for one name to give way to the next. */
const FADE = 0.22

/** The open part of the closing shot, in 1080 x 1920 units. The camera puts the route in the middle of it. */
export function closingBand(ctx: CanvasRenderingContext2D, film: Film): { top: number; bottom: number } {
  const words = closingWords(ctx, film)
  const miles = words.baseline - displayCap(ctx, MILES, '0') - OVER_GAP - displayCap(ctx, OVER)
  return { top: TOP, bottom: (film.totalMiles > 0 ? Math.min(words.top, miles) : words.top) - 40 }
}

/** A name on the map itself: light letters with a dark edge, so it reads over any ground. */
function outlined(ctx: CanvasRenderingContext2D, p: Palette, text: string, x: number, y: number): void {
  ctx.lineJoin = 'round'
  ctx.lineWidth = 13
  ctx.strokeStyle = css(p.scrim, 0.9)
  ctx.fillStyle = css(p.text)
  ctx.strokeText(text, x, y)
  ctx.fillText(text, x, y)
}

/**
 * The stops' names on the closing shot. Stops can be close together there, so a name may go to either side of its pin,
 * over it or under it. Its place is chosen from where the pins come to rest, so it never hops while the camera moves.
 */
function closingNames(ctx: CanvasRenderingContext2D, film: Film, p: Palette, points: ScreenPoint[], settled: ScreenPoint[], alpha: number, reveal: readonly number[], band: { top: number; bottom: number }): void {
  type Spot = { stop: number; align: CanvasTextAlign; dx: number; dy: number; x0: number; x1: number; y: number }
  const half = smallCap(ctx) / 2
  ctx.font = small(600)
  const stops = film.stops.map((_, i) => i).filter((i) => settled[i].visible && film.stops.findIndex((s) => s.name === film.stops[i].name) === i)
  const spots = stops.map((stop) => {
    const { x, y } = settled[stop]
    const wide = ctx.measureText(film.stops[stop].name).width
    const all: Spot[] = [
      { stop, align: 'left', dx: 40, dy: 0, x0: x + 40, x1: x + 40 + wide, y },
      { stop, align: 'right', dx: -40, dy: 0, x0: x - 40 - wide, x1: x - 40, y },
      { stop, align: 'center', dx: 0, dy: -64, x0: x - wide / 2, x1: x + wide / 2, y: y - 64 },
      { stop, align: 'center', dx: 0, dy: 64, x0: x - wide / 2, x1: x + wide / 2, y: y + 64 },
    ]
    return all
      .filter((s) => s.x0 >= EDGE && s.x1 <= 1080 - EDGE && s.y - half >= band.top + 24 && s.y + half <= band.bottom - 24)
      .filter((s) => !settled.some((q, i) => i !== stop && q.visible && Math.hypot(q.x - x, q.y - y) > 1 && q.x > s.x0 - 40 && q.x < s.x1 + 40 && Math.abs(q.y - s.y) < 48))
      .map((s) => ({ ...s, cost: routeUnder(settled, settled[stop], s, 28) }))
  })
  // Which names fit depends on who chooses first, so each stop gets a turn at that. The best set names the most places over the least route.
  let best: { names: Spot[]; cost: number } = { names: [], cost: Infinity }
  for (let first = 0; first < Math.min(stops.length, 8); first++) {
    const names: Spot[] = []
    let cost = 0
    for (let n = 0; n < spots.length; n++) {
      const free = spots[(first + n) % spots.length].filter((s) => !names.some((o) => s.x0 < o.x1 + 24 && s.x1 > o.x0 - 24 && Math.abs(s.y - o.y) < 52))
      if (free.length === 0) {
        cost += 1000
        continue
      }
      const pick = free.reduce((a, b) => (b.cost < a.cost ? b : a))
      names.push(pick)
      cost += pick.cost
    }
    if (cost < best.cost) best = { names, cost }
  }
  for (const { stop, align, dx, dy } of best.names) {
    const at = points[stop]
    if (!at.visible) continue
    // A name comes up with its pin.
    ctx.globalAlpha = alpha * clamp(reveal[stop], 0, 1)
    ctx.textAlign = align
    outlined(ctx, p, film.stops[stop].name, at.x + dx, at.y + dy + half)
  }
  ctx.textAlign = 'left'
}
