// The map behind every screen: the finished route by night, centred in whatever space the panels leave open.
import { loadCities } from '../geo/places'
import type { Film } from '../scene/film'
import { NIGHT } from '../scene/palette'
import type { Stage } from '../scene/stage'
import { sampleTimeline } from '../scene/timeline'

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
  if (!(el instanceof HTMLElement) || !el.checkVisibility({ visibilityProperty: true })) return null
  return el.getBoundingClientRect()
}

/** The part of the screen no panel covers. On a phone it is between the search field and the panel. On a laptop it is between the list and the film. */
function openArea(narrow: boolean) {
  const w = window.innerWidth
  const h = window.innerHeight
  if (narrow) {
    // Held sideways, the panels are a column on the left and the map has the rest.
    const column = rect('.editor')
    if (column && column.right < w * 0.7) return { left: column.right, right: w, top: rect('.viewtabs')?.bottom ?? 0, bottom: h - EDGE }
    const top = rect('.search-field')?.bottom ?? 0
    const bottom = rect('.route-panel, .empty')?.top ?? h
    return { left: 0, right: w, top, bottom }
  }
  const left = rect('.editor')?.right ?? 0
  const right = rect('.preview')?.left ?? w
  // The last column is not worth using once it is too thin to show a route in.
  return { left: right - left < 200 ? 0 : left, right: right - left < 200 ? w : right, top: rect('.topbar')?.bottom ?? 0, bottom: h - EDGE }
}

export function drawHero(stage: Stage, film: Film | null, seconds: number, narrow: boolean): void {
  const w = window.innerWidth
  const h = window.innerHeight
  const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (w * h)))
  stage.resize(Math.round(w * ratio), Math.round(h * ratio))
  stage.setPalette(NIGHT)
  const open = openArea(narrow)
  const padX = Math.min(PAD_X, (open.right - open.left) / 4)
  const padY = Math.min(PAD_Y, (open.bottom - open.top) / 4)
  const area = {
    x: (open.left + padX) * ratio,
    y: (open.top + padY) * ratio,
    width: (open.right - open.left - 2 * padX) * ratio,
    height: (open.bottom - open.top - 2 * padY) * ratio,
  }
  stage.render(film ? sampleTimeline(film.timeline, film.timeline.duration) : null, seconds, { area, right: (open.right - EDGE) * ratio, scale: NAME_SCALE * ratio })
}

/** Panels pick up a little of the light the map gives off. */
export function shareLight(stage: Stage): void {
  document.documentElement.style.setProperty('--light', stage.glowColor())
}

/** Lights the towns once the city list is in. */
export async function lightTowns(stage: Stage): Promise<void> {
  stage.setTowns(await loadCities())
}
