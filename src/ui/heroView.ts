// The map behind every screen: the finished route by night, centred in whatever space the panels leave open.
import { type Vec3, angleBetween, clamp, cross, easeInOutCubic, easeOutCubic, fromUnit, lerp, normalize, northTangent, rotateAround, slerp, toUnit } from '../geo/math'
import { type City, loadCities } from '../geo/places'
import type { Film } from '../scene/film'
import { NIGHT } from '../scene/palette'
import type { Fit, Stage } from '../scene/stage'
import { type FrameState, sampleTimeline } from '../scene/timeline'
import { SLOW, STANDARD, reducedMotion } from './motion'

/** Sharp enough for a phone's screen without drawing more than about a 1080 by 2200 picture. */
const MAX_PIXELS = 2_400_000
/** Room round the stops for their pins, and beside them for their names. */
const PAD_X = 48
const PAD_Y = 40
const EDGE = 16
/** Place names are 38 units tall in the overlay's own scale. On screen they are 14 px, the smallest step of the type scale. */
const NAME_SCALE = 14 / 38

const rect = (selector: string) => {
  const el = document.querySelector(selector)
  if (!(el instanceof HTMLElement) || !el.checkVisibility()) return null
  return el.getBoundingClientRect()
}

/** Whether the phone is on Map, where the map can be moved and tapped. */
const onMap = () => !!document.querySelector('.app[data-view="map"]')

/** The top of what stands at the foot of the map. It is measured from where it will rest, since it rises into place. */
const footTop = () => {
  const el = document.querySelector('.app[data-view="map"] :is(.map-panel, .map-hint)')
  const editor = rect('.editor')
  return el instanceof HTMLElement && editor ? editor.bottom - el.offsetHeight : null
}

/** The part of the screen no panel covers. On a phone it is above the panel. On a laptop it is between the list and the film. */
function openArea(narrow: boolean) {
  const w = window.innerWidth
  const h = window.innerHeight
  if (narrow) {
    // Held sideways, the panels are a column on the left and the map has the rest.
    const column = rect('.editor')
    const tabs = rect('.viewtabs')
    // With no panel over it, the map has the whole width.
    const bare = onMap() && !document.querySelector('.map-panel')
    if (column && column.right < w * 0.7) return bare ? { left: 0, right: w, top: tabs?.bottom ?? 0, bottom: h - EDGE } : { left: column.right, right: w, top: tabs?.bottom ?? 0, bottom: h - EDGE }
    // The panel of the screen before is still on its way out, so only the one that is staying counts.
    const cities = rect('.app[data-view="cities"] .search-field')
    const top = (cities ?? rect('.topbar'))?.bottom ?? 0
    const bottom = footTop() ?? rect('.app[data-view="cities"] .empty[data-screen="cities"]')?.top ?? tabs?.top ?? h
    return { left: 0, right: w, top, bottom }
  }
  const left = rect('.editor')?.right ?? 0
  const right = rect('.preview')?.left ?? w
  // The last column is not worth using once it is too thin to show a route in.
  return { left: right - left < 200 ? 0 : left, right: right - left < 200 ? w : right, top: rect('.topbar')?.bottom ?? 0, bottom: h - EDGE }
}

type Open = ReturnType<typeof openArea>
const mix = (a: Open, b: Open, t: number): Open => ({ left: lerp(a.left, b.left, t), right: lerp(a.right, b.right, t), top: lerp(a.top, b.top, t), bottom: lerp(a.bottom, b.bottom, t) })
const same = (a: Open, b: Open) => (['left', 'right', 'top', 'bottom'] as const).every((k) => Math.abs(a[k] - b[k]) < 0.5)

/** The route draws itself: a moment to look, then this long for each leg, and never longer than the most. */
const DRAW_WAIT = 200
const DRAW_LEG = 340
const DRAW_MOST = 1800
/** How long the camera takes to get to a new route. */
const MOVE = DRAW_WAIT + SLOW

/** As near and as far as the map can be brought by hand. */
const NEAREST = 0.03
const FARTHEST = 4.3
/** The closest to a pole the middle of the map can go. Past this, north stops being up. */
const MAX_LAT = 72
/** After a flick the map runs on, and loses all but a third of its speed in this time. */
const COAST = 260
/** How far from a town a finger can land and still mean it. */
const REACH = 40

/** Before there is a route the map opens over the part of the world the phone's clock is set for. */
const homeView = () => ({ focus: toUnit(35, clamp(-new Date().getTimezoneOffset() / 4, -180, 180)), dist: 2 })

const stopKeys = (film: Film) => film.timeline.stops.map((s) => s.join())

/**
 * The night map and how it moves. When the open part of the screen changes, the map glides to it. When the trip changes,
 * the camera moves to the new route and the legs that are new are drawn, each pin landing as the line reaches it.
 */
export class HeroMap {
  private from: Open | null = null
  private to: Open | null = null
  private glideStart = 0
  private film: Film | null = null
  /** The stops the map has already drawn. */
  private drawn: string[] = []
  private firstLeg = 0
  private drawStart = -Infinity
  private shotFrom: { focus: Vec3; dist: number } | null = null
  private shot: { focus: Vec3; dist: number } | null = null
  /** The framing the camera set off from, and when. */
  private fitFrom: Fit | null = null
  private moveStart = -Infinity
  /** Set while the map stays where a person put it, rather than framing the route. */
  private own: { focus: Vec3; dist: number; fit: Fit; moved: boolean } | null = null
  private coast: { x: number; y: number; vx: number; vy: number } | null = null
  private picked: City | null = null
  private pickStart = -Infinity
  private last = 0
  private ratio = 1
  private size = ''
  /** Told when the map leaves the route's framing by hand, and when it goes back. */
  onMoved: (moved: boolean) => void = () => {}
  private readonly stage: Stage

  constructor(stage: Stage) {
    this.stage = stage
  }

  /** Keeps the map where it is. A finger is on it. */
  hold(): void {
    this.coast = null
    if (!this.own && this.shot) this.own = { ...this.shot, fit: this.stage.fit, moved: false }
  }

  /** Moves the map with the fingers: what was under `from` goes to `to`, and it is brought `zoom` times nearer. In CSS pixels. */
  drag(from: Point, to: Point, zoom = 1): void {
    this.hold()
    if (!this.own) return
    const was = this.stage.under(from.x * this.ratio, from.y * this.ratio)
    const is = this.stage.under(to.x * this.ratio, to.y * this.ratio)
    if (!was || !is) return
    let { focus } = this.own
    const angle = angleBetween(is, was)
    if (angle > 1e-7) focus = normalize(rotateAround(focus, normalize(cross(is, was)), angle))
    const dist = clamp(this.own.dist / zoom, NEAREST, FARTHEST)
    // The place between two fingers stays between them.
    if (dist !== this.own.dist) focus = slerp(focus, was, 1 - dist / this.own.dist)
    const { lat, lon } = fromUnit(focus)
    if (Math.abs(lat) > MAX_LAT) focus = toUnit(clamp(lat, -MAX_LAT, MAX_LAT), lon)
    if (!this.own.moved) this.onMoved(true)
    this.own = { ...this.own, focus, dist, moved: true }
  }

  /** The fingers are off. The map runs on at the speed it had, in CSS pixels a millisecond. */
  release(at: Point, vx: number, vy: number): void {
    if (!reducedMotion() && Math.hypot(vx, vy) > 0.1) this.coast = { ...at, vx, vy }
  }

  /** Goes back to framing the route. */
  home(now: number): void {
    if (!this.own) return
    if (this.own.moved) this.onMoved(false)
    this.setOff(reducedMotion() ? -Infinity : now)
  }

  private setOff(now: number): void {
    this.own = null
    this.coast = null
    this.shotFrom = this.shot
    this.fitFrom = this.shot && this.stage.fit
    this.moveStart = now
  }

  /** Rings a town, or none. When none is left, a map nobody has moved goes back to its framing. */
  pick(city: City | null, now: number): void {
    if (!city && this.own && !this.own.moved) this.home(now)
    if (city === this.picked) return
    this.picked = city
    this.pickStart = reducedMotion() ? -Infinity : now
  }

  /** The town meant by a tap, in CSS pixels. */
  townAt(p: Point): City | null {
    return this.stage.townAt(p.x * this.ratio, p.y * this.ratio, REACH * this.ratio)
  }

  /** Draws the map as it is at `now`, in milliseconds. Returns true while it is still moving. */
  draw(film: Film | null, now: number, seconds: number, narrow: boolean): boolean {
    const w = window.innerWidth
    const h = window.innerHeight
    const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h)))
    this.stage.resize(Math.round(w * ratio), Math.round(h * ratio))
    this.stage.setPalette(NIGHT)
    const still = reducedMotion()
    this.ratio = ratio
    const tappable = narrow && onMap()
    // Turning the phone, or leaving Map, puts the route back in its frame.
    if (this.size !== `${w} ${h}`) {
      if (this.size) this.home(-Infinity)
      this.fitFrom = null
      this.size = `${w} ${h}`
    } else if (!tappable) this.home(now)
    const dt = Math.min(50, now - this.last)
    this.last = now
    if (this.coast) {
      const { x, y, vx, vy } = this.coast
      const to = { x: x + vx * dt, y: y + vy * dt }
      this.drag({ x, y }, to)
      const slow = Math.exp(-dt / COAST)
      this.coast = Math.hypot(vx, vy) * slow > 0.02 ? { ...to, vx: vx * slow, vy: vy * slow } : null
    }

    const target = openArea(narrow)
    const gliding = () => clamp((now - this.glideStart) / SLOW, 0, 1)
    let open = this.from && this.to ? mix(this.from, this.to, easeInOutCubic(gliding())) : target
    if (!this.to || !same(this.to, target)) {
      this.from = this.to ? open : target
      this.to = target
      this.glideStart = this.from === target || still ? -Infinity : now
      open = still ? target : this.from
    }

    let frame: FrameState | null = null
    let drawing = false
    if (film) {
      // Behind the list of cities a change goes in at once. It is drawn when the route is next on show.
      if (!narrow || tappable) this.meet(film, still ? -Infinity : now)
      else this.drawStart = -Infinity
      const t = now - this.drawStart
      const legs = film.timeline.legs.length - this.firstLeg
      const length = Math.min(DRAW_MOST, legs * DRAW_LEG)
      const line = legs > 0 ? this.firstLeg + legs * easeInOutCubic(clamp((t - DRAW_WAIT) / length, 0, 1)) : film.timeline.legs.length
      drawing = t < DRAW_WAIT + length + STANDARD
      const end = sampleTimeline(film.timeline, film.timeline.duration)
      this.shot = this.aim({ focus: end.focus, dist: end.cam.dist }, now)
      frame = {
        ...end,
        focus: this.shot.focus,
        heading: northTangent(this.shot.focus),
        cam: { ...end.cam, dist: this.shot.dist },
        legProgress: end.legProgress.map((_, i) => clamp(line - i, 0, 1)),
        // A pin starts to land just before the line gets to it.
        stopReveal: drawing ? end.stopReveal.map((_, i) => (i <= this.firstLeg && this.firstLeg > 0 ? 1 : i === 0 ? easeOutCubic(t / STANDARD) : easeOutCubic((line - i + 0.35) / 0.35))) : end.stopReveal,
      }
    } else {
      this.film = null
      this.drawn = []
      this.shot = tappable ? this.aim(homeView(), now) : null
      if (this.shot) frame = this.stage.overview(this.shot.focus, this.shot.dist)
    }
    const moving = this.own ? 0 : clamp((now - this.moveStart) / MOVE, 0, 1)

    const padX = Math.min(PAD_X, (open.right - open.left) / 4)
    const padY = Math.min(PAD_Y, (open.bottom - open.top) / 4)
    const area = {
      x: (open.left + padX) * ratio,
      y: (open.top + padY) * ratio,
      width: (open.right - open.left - 2 * padX) * ratio,
      height: (open.bottom - open.top - 2 * padY) * ratio,
    }
    // A panel has come up over the town it is about, so the map makes way for it.
    if (this.own && this.picked && gliding() < 1) {
      const at = this.stage.whereIs(this.picked.unit)
      const low = at ? Math.max(0, at.y - (open.bottom - PAD_Y) * ratio) : 0
      const left = at ? Math.max(0, (open.left + PAD_X) * ratio - at.x) : 0
      if (low || left) this.own.fit = { ...this.own.fit, x: this.own.fit.x - left, y: this.own.fit.y + low }
    }
    const grow = easeOutCubic((now - this.pickStart) / STANDARD)
    this.stage.render(frame, seconds, {
      area,
      left: (open.left + EDGE) * ratio,
      right: (open.right - EDGE) * ratio,
      scale: NAME_SCALE * ratio,
      hold: this.own ? { fit: this.own.fit, t: 0 } : this.fitFrom && moving < 1 ? { fit: this.fitFrom, t: easeInOutCubic(moving) } : undefined,
      towns: tappable ? { picked: this.picked, grow, top: (open.top + EDGE) * ratio, bottom: (open.bottom - EDGE) * ratio } : undefined,
    })
    return drawing || gliding() < 1 || (!this.own && moving < 1) || !!this.coast || (!!this.picked && grow < 1)
  }

  /** Where the camera is: where it was put by hand, or on its way to the goal, or there. */
  private aim(goal: { focus: Vec3; dist: number }, now: number): { focus: Vec3; dist: number } {
    if (this.own) return { focus: this.own.focus, dist: this.own.dist }
    const t = easeInOutCubic(clamp((now - this.moveStart) / MOVE, 0, 1))
    const from = this.shotFrom
    if (!from || t >= 1) return goal
    return { focus: slerp(from.focus, goal.focus, t), dist: Math.exp(lerp(Math.log(from.dist), Math.log(goal.dist), t)) }
  }

  /** A new film can be the same route with another title. Only stops that were not there before are drawn. */
  private meet(film: Film, now: number): void {
    if (film === this.film) return
    this.film = film
    const keys = stopKeys(film)
    if (keys.join('|') === this.drawn.join('|')) return
    let kept = 0
    while (kept < keys.length && keys[kept] === this.drawn[kept]) kept++
    this.firstLeg = Math.max(0, kept - 1)
    if (this.own?.moved) this.onMoved(false)
    this.setOff(now)
    this.drawStart = now
    this.drawn = keys
  }
}

interface Point {
  x: number
  y: number
}

/** A finger that has gone less than this is still tapping. */
const TAP_SLOP = 8

/** Lets fingers move the map and tap towns on it. Returns the way to stop. `redraw` is called whenever the map has to be drawn again. */
export function touchMap(el: HTMLElement, map: HeroMap, onTap: (city: City | null) => void, redraw: () => void): () => void {
  const fingers = new Map<number, Point>()
  const listening = new AbortController()
  let start: Point = { x: 0, y: 0 }
  let dragging = false
  let at = 0
  let [vx, vy] = [0, 0]
  const middle = (): Point & { spread: number } => {
    const all = [...fingers.values()]
    const x = all.reduce((sum, p) => sum + p.x, 0) / all.length
    const y = all.reduce((sum, p) => sum + p.y, 0) / all.length
    return { x, y, spread: all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0 }
  }
  const on = (type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel', f: (e: PointerEvent) => void) => el.addEventListener(type, f, { signal: listening.signal })
  on('pointerdown', (e) => {
    if (!onMap() || fingers.size === 2) return
    el.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    map.hold()
    ;[vx, vy] = [0, 0]
    if (fingers.size === 1) {
      start = { x: e.clientX, y: e.clientY }
      dragging = false
    } else dragging = true
  })
  on('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return
    const now = { x: e.clientX, y: e.clientY }
    if (!dragging && Math.hypot(now.x - start.x, now.y - start.y) < TAP_SLOP) return
    const before = middle()
    fingers.set(e.pointerId, now)
    const after = middle()
    // The first step past a tap only starts the drag, so the map does not jump.
    if (dragging) {
      map.drag(before, after, before.spread > 0 ? after.spread / before.spread : 1)
      const dt = Math.max(1, e.timeStamp - at)
      vx = vx * 0.6 + ((after.x - before.x) / dt) * 0.4
      vy = vy * 0.6 + ((after.y - before.y) / dt) * 0.4
      redraw()
    }
    dragging = true
    at = e.timeStamp
  })
  const lift = (e: PointerEvent) => {
    if (!fingers.has(e.pointerId)) return
    const p = middle()
    fingers.delete(e.pointerId)
    if (fingers.size > 0) {
      ;[vx, vy] = [0, 0]
      return
    }
    if (e.type === 'pointercancel') return
    // A finger that stopped before it was lifted leaves the map where it is.
    if (dragging && e.timeStamp - at < 60) map.release(p, vx, vy)
    redraw()
  }
  on('pointerup', lift)
  on('pointercancel', lift)
  // A tap counts at its click, the last event of a touch. Any sooner and the panel it opens could be under the finger in
  // time to take that click, and press a button nobody meant to press.
  el.addEventListener(
    'click',
    () => {
      if (!onMap() || dragging) return
      onTap(map.townAt(start))
      redraw()
    },
    { signal: listening.signal },
  )
  return () => listening.abort()
}

/** Panels pick up a little of the light the map gives off. */
export function shareLight(stage: Stage): void {
  document.documentElement.style.setProperty('--light', stage.glowColor())
}

/** Lights the towns once the city list is in. */
export async function lightTowns(stage: Stage): Promise<void> {
  stage.setTowns(await loadCities())
}
