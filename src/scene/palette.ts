// Every colour is authored in OKLCH so equal lightness looks equal across the blues, greens and yellows.
// The same tokens feed the WebGL scene, the canvas overlay and (by hand) src/ui/styles.css.
import { Color, SRGBColorSpace } from 'three'

export type Oklch = readonly [l: number, c: number, h: number]

export function oklchToSrgb([L, C, h]: Oklch): [number, number, number] {
  const a = C * Math.cos((h * Math.PI) / 180)
  const b = C * Math.sin((h * Math.PI) / 180)
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3)
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3)
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3)
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  const gamma = (x: number) => {
    const v = Math.min(1, Math.max(0, x))
    return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
  }
  return [gamma(lin[0]), gamma(lin[1]), gamma(lin[2])]
}

export const toColor = (c: Oklch) => new Color().setRGB(...oklchToSrgb(c), SRGBColorSpace)
export function css(c: Oklch, alpha = 1): string {
  const [r, g, b] = oklchToSrgb(c).map((v) => Math.round(v * 255))
  return `rgb(${r} ${g} ${b} / ${alpha})`
}

export interface Palette {
  id: string
  label: string
  skyTop: Oklch
  skyBottom: Oklch
  ocean: Oklch
  /** Land colours vary around this: lightness +/- landSpread[0], hue +/- landSpread[1]. */
  land: Oklch
  landSpread: readonly [number, number]
  border: Oklch
  /** Ground cover painted over the country colour: forest, forest stipple, dry land, high ground, snow. */
  forest: Oklch
  forestDeep: Oklch
  dry: Oklch
  high: Oklch
  snow: Oklch
  /** Bare rock on steep, high slopes. */
  rock: Oklch
  /** Multiplied into slopes that face away from the sun. */
  shade: Oklch
  /** Main roads. Paler than the land, never the accent. */
  road: Oklch
  /** Warm light on sunlit slopes. */
  haze: Oklch
  /** Thin blue rim of air at the edge of the globe, seen against space. */
  atmosphere: Oklch
  star: Oklch
  /** Route line, pins, streaks, destination beacon. */
  accent: Oklch
  ink: Oklch
  /** Overlay text and the soft wash behind it. */
  text: Oklch
  textMuted: Oklch
  scrim: Oklch
  /** The satellite world of the film: water from the shallows down, the green that plants lean toward, and the air. */
  world?: { shallow: Oklch; sea: Oklch; deep: Oklch; leaf: Oklch; air: Oklch; high: Oklch }
  /** Only for the map behind the app's own screens. The film never has it. */
  night?: {
    /** Lit towns and lit roads. */
    lights: Oklch
    /** The last of the dusk along the horizon. */
    dusk: Oklch
  }
}

// The navy close to black that the interface uses as its primary. Matches --navy in src/ui/styles.css.
const INK: Oklch = [0.21, 0.04, 255]

export const PALETTES: Record<string, Palette> = {
  daylight: {
    id: 'daylight',
    label: 'Daylight',
    // Space behind the globe: the interface navy taken almost to black, so the sea and land carry the colour.
    skyTop: [0.12, 0.028, 262],
    skyBottom: [0.18, 0.045, 255],
    ocean: [0.8, 0.075, 232],
    // Land is a real leaf green now, deep enough that relief, snow and the lime route stand off it.
    land: [0.7, 0.115, 143],
    landSpread: [0.02, 7],
    border: [0.985, 0.04, 100],
    forest: [0.53, 0.105, 147],
    forestDeep: [0.4, 0.085, 150],
    dry: [0.8, 0.07, 88],
    high: [0.66, 0.055, 70],
    snow: [0.985, 0.008, 220],
    rock: [0.56, 0.02, 75],
    shade: [0.58, 0.07, 215],
    road: [0.99, 0.018, 95],
    haze: [0.975, 0.035, 98],
    atmosphere: [0.86, 0.07, 232],
    star: [0.97, 0.03, 98],
    // Lime: the yellow accent pushed toward green, so the route reads on deep green land.
    accent: [0.93, 0.2, 121],
    ink: INK,
    text: [0.97, 0.02, 98],
    textMuted: [0.86, 0.03, 240],
    scrim: [0.12, 0.028, 262],
    world: {
      shallow: [0.8, 0.085, 202],
      sea: [0.57, 0.11, 234],
      deep: [0.38, 0.095, 247],
      leaf: [0.7, 0.13, 138],
      air: [0.84, 0.065, 236],
      high: [0.5, 0.14, 255],
    },
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    skyTop: [0.25, 0.05, 250],
    skyBottom: [0.4, 0.07, 222],
    ocean: [0.8, 0.07, 230],
    land: [0.86, 0.09, 152],
    landSpread: [0.03, 14],
    border: [0.985, 0.04, 100],
    forest: [0.8, 0.1, 156],
    forestDeep: [0.68, 0.11, 158],
    dry: [0.91, 0.06, 92],
    high: [0.925, 0.04, 84],
    snow: [0.985, 0.008, 220],
    rock: [0.6, 0.02, 75],
    shade: [0.8, 0.06, 190],
    road: [0.99, 0.018, 95],
    haze: [0.93, 0.06, 215],
    atmosphere: [0.93, 0.06, 215],
    star: [0.97, 0.03, 98],
    accent: [0.975, 0.085, 100],
    ink: INK,
    text: [0.975, 0.03, 98],
    textMuted: [0.86, 0.04, 222],
    scrim: [0.25, 0.05, 250],
    world: {
      shallow: [0.74, 0.08, 205],
      sea: [0.52, 0.09, 238],
      deep: [0.34, 0.08, 252],
      leaf: [0.64, 0.1, 146],
      air: [0.84, 0.06, 40],
      high: [0.48, 0.12, 285],
    },
  },
}

/**
 * The map behind the app's own screens, as seen from the window of a night flight: land and sea by moonlight, towns and
 * roads lit, a thin band of dusk at the horizon. The route keeps the film's lime. It is not a film palette, so it is
 * not offered in the tuning panel and never reaches an exported video.
 */
export const NIGHT: Palette = {
  ...PALETTES.daylight,
  world: undefined,
  id: 'night',
  label: 'Night',
  skyTop: [0.13, 0.03, 268],
  skyBottom: [0.21, 0.055, 262],
  ocean: [0.255, 0.05, 258],
  land: [0.35, 0.035, 205],
  landSpread: [0.012, 8],
  border: [0.56, 0.055, 238],
  forest: [0.295, 0.035, 190],
  forestDeep: [0.25, 0.03, 195],
  dry: [0.41, 0.03, 90],
  high: [0.43, 0.025, 250],
  snow: [0.66, 0.025, 245],
  rock: [0.38, 0.02, 255],
  shade: [0.45, 0.05, 260],
  road: [0.7, 0.09, 72],
  haze: [0.6, 0.04, 240],
  atmosphere: [0.52, 0.1, 252],
  night: { lights: [0.86, 0.11, 76], dusk: [0.74, 0.12, 52] },
}

export const DEFAULT_PALETTE = PALETTES.daylight
