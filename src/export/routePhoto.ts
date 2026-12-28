// One picture of the finished route: the night map from the app's own screens, every stop named, with the title and the miles.
import type { Film } from '../scene/film'
import { DISPLAY, DISPLAY_WEIGHT, SANS, displayText, wrap } from '../scene/overlay'
import { NIGHT, css } from '../scene/palette'
import { Stage } from '../scene/stage'
import { sampleTimeline } from '../scene/timeline'
import { loadCities } from '../geo/places'
import { formatCount } from '../state/trip'

/** All 1080 wide, which is what Instagram keeps. `foot` is where the words end: a story has the app's own buttons below them. */
export const PHOTO_SHAPES = [
  { id: 'story', label: 'Story', width: 1080, height: 1920, head: 230, foot: 288, title: 112 },
  { id: 'post', label: 'Post', width: 1080, height: 1350, head: 64, foot: 80, title: 104 },
  { id: 'square', label: 'Square', width: 1080, height: 1080, head: 64, foot: 72, title: 88 },
] as const
export type PhotoShape = (typeof PHOTO_SHAPES)[number]

const MARGIN = 80
const SUMMARY = 44

export const photoSummary = (film: Film) => `${film.stops.length} stops, ${formatCount(film.totalMiles)} miles`

export async function routePhoto(film: Film, shape: PhotoShape): Promise<Blob> {
  const { width, height } = shape
  const [cities] = await Promise.all([loadCities(), document.fonts.load(`${DISPLAY_WEIGHT} 40px ${DISPLAY}`), document.fonts.load(`600 40px ${SANS}`)])
  const stage = new Stage(width, height, NIGHT)
  try {
    // A line on the map is as thick in a square as it is in a story.
    stage.resize(width, height, 1)
    stage.setTowns(cities)
    stage.setFilm(film)
    await stage.ready

    const ctx = stage.canvas.getContext('2d')
    if (!ctx) throw new Error('This browser could not create a 2D canvas')
    const lines = film.title === null ? [] : wrap(ctx, film.title, shape.title, width - 2 * MARGIN)
    const lead = shape.title * 1.05
    const summaryY = height - shape.foot
    const titleTop = summaryY - SUMMARY * 1.7 - lines.length * lead
    const area = { x: 212, y: shape.head + 60, width: width - 424, height: titleTop - shape.head - 160 }
    stage.render(sampleTimeline(film.timeline, film.timeline.duration), 0, { area, left: 40, right: width - 40, scale: 1 })

    const shade = ctx.createLinearGradient(0, titleTop - 200, 0, height)
    shade.addColorStop(0, css(NIGHT.scrim, 0))
    shade.addColorStop(0.45, css(NIGHT.scrim, 0.8))
    shade.addColorStop(1, css(NIGHT.scrim, 0.92))
    ctx.fillStyle = shade
    ctx.fillRect(0, titleTop - 200, width, height - titleTop + 200)

    ctx.fillStyle = css(NIGHT.text)
    lines.forEach((line, i) => displayText(ctx, line, MARGIN, titleTop + shape.title * 0.8 + i * lead, shape.title, 'left'))
    ctx.font = `600 ${SUMMARY}px ${SANS}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(photoSummary(film), MARGIN, summaryY)

    return await new Promise<Blob>((resolve, reject) => {
      stage.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The browser finished without making a picture'))), 'image/jpeg', 0.94)
    })
  } finally {
    stage.dispose()
  }
}
