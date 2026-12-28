// The whole film is a pure function of time. Preview and export both call sampleTimeline(t),
// so the exported video is frame-for-frame what the preview showed.
import {
  type Vec3,
  add,
  angleBetween,
  clamp,
  easeInOutCubic,
  easeOutBack,
  lerp,
  normalize,
  northTangent,
  rotateAround,
  signedAngle,
  slerp,
  pace,
  smoothstep,
  tangentAt,
  toUnit,
  travel,
} from '../geo/math'
import type { Mode, Trip } from '../state/trip'

export interface Tuning {
  introSeconds: number
  holdSeconds: number
  outroSeconds: number
  legMinSeconds: number
  legMaxSeconds: number
  /** Multiplies how close the camera sits at a stop. Lower is closer. */
  stopZoom: number
  stopPitch: number
  /** Multiplies how far the camera pulls back mid-flight. */
  planePullback: number
  /** Multiplies chase distance for car, train and boat. */
  groundChase: number
  /** Degrees of field of view added at top speed. */
  fovKick: number
  /** Strength of the speed streaks, 0 to 2. */
  streaks: number
  /** Radians of spin as the camera dives in at the start. */
  introSpin: number
  /** Radians the chase camera swings to the side so the vehicle is seen at three quarters. */
  chaseYaw: number
}

export const DEFAULT_TUNING: Tuning = {
  introSeconds: 3.2,
  holdSeconds: 1.9,
  outroSeconds: 4.6,
  legMinSeconds: 3.8,
  legMaxSeconds: 7.2,
  stopZoom: 1,
  stopPitch: 52,
  planePullback: 1,
  groundChase: 1,
  fovKick: 6,
  // The ground itself shows the speed now, so the drawn streaks are off unless the tuning panel turns them up.
  streaks: 0,
  introSpin: 0.9,
  chaseYaw: 0.82,
}

export interface Camera {
  /** Distance from the focus point, in globe radii. */
  dist: number
  /** Degrees above the horizon. 90 looks straight down. */
  pitch: number
  fov: number
  /** Radians the camera swings to one side of the direction of travel, for a three-quarter view. */
  yaw: number
}

export interface VehicleState {
  mode: Mode
  pos: Vec3
  heading: Vec3
  /** Height above the surface, in globe radii. */
  alt: number
  /** Nose up angle in radians. */
  climb: number
  /** 0 to 1, for growing in and out at each end of a leg. */
  scale: number
  /** Lean to one side in radians, as it settles onto its course. */
  bank: number
  /** 0 on the ground to 1 at cruising height. */
  air: number
  /** Distance covered on this leg, in globe radii. */
  run: number
}

export type Phase = 'intro' | 'hold' | 'leg' | 'outro'

export interface FrameState {
  t: number
  phase: Phase
  focus: Vec3
  focusAlt: number
  heading: Vec3
  cam: Camera
  vehicle: VehicleState | null
  /** How much of each leg's line is drawn, 0 to 1. */
  legProgress: number[]
  /** Pin pop for each stop, 0 to about 1.1 with overshoot. */
  stopReveal: number[]
  /** Stop whose arrival card is on screen, with its opacity. */
  card: { stop: number; alpha: number } | null
  /** Leg in flight, the eased position along it, and the seconds since it began. */
  leg: { index: number; u: number; seconds: number } | null
  /** 0 to 1, drives streaks and the field of view kick. */
  speed: number
  titleAlpha: number
  outroAlpha: number
}

interface LegPlan {
  mode: Mode
  a: Vec3
  b: Vec3
  angle: number
  cruiseAlt: number
  cam: Camera
}

interface Segment {
  kind: Phase
  t0: number
  t1: number
  /** Stop index for hold, leg index for leg. */
  index: number
}

export interface Timeline {
  duration: number
  stops: Vec3[]
  legs: LegPlan[]
  segments: Segment[]
  stopCams: Camera[]
  /** Heading on arrival and on departure at each stop. */
  headingIn: Vec3[]
  headingOut: Vec3[]
  centroid: Vec3
  outroDist: number
  tuning: Tuning
}

const GLOBE_DIST = 3.3
/** The furthest the closing shot pulls back. The whole globe fits the width of the frame, so a trip across an ocean keeps its pins. */
export const WIDEST_DIST = 4.6
/** How much further out the opening shot sits than a normal stop shot. */
const OPENING_WIDEN = 3
/** Seconds before the dive ends that the first pin pops and its name card starts to fade in. */
const OPENING_LEAD = 0.6
const MODE_SPEED: Record<Mode, number> = { plane: 1, train: 0.7, car: 0.55, boat: 0.35 }

function legCamera(mode: Mode, angle: number, tuning: Tuning): Camera {
  switch (mode) {
    case 'plane':
      return { dist: clamp(angle * 0.55, 0.09, 0.8) * tuning.planePullback, pitch: 21 + clamp(angle * 13, 0, 12), fov: 44, yaw: tuning.chaseYaw }
    case 'train':
      return { dist: clamp(angle * 0.55, 0.05, 0.2) * tuning.groundChase, pitch: 24, fov: 42, yaw: tuning.chaseYaw }
    case 'car':
      return { dist: clamp(angle * 0.5, 0.045, 0.18) * tuning.groundChase, pitch: 25, fov: 42, yaw: tuning.chaseYaw }
    case 'boat':
      return { dist: clamp(angle * 0.55, 0.05, 0.22) * tuning.groundChase, pitch: 23, fov: 40, yaw: tuning.chaseYaw }
  }
}

/** Returns null when there is nothing to animate yet. */
export function buildTimeline(trip: Trip, tuning: Tuning = DEFAULT_TUNING): Timeline | null {
  const n = trip.stops.length
  if (n === 0) return null
  const stops = trip.stops.map((s) => toUnit(s.lat, s.lon))

  const legs: LegPlan[] = []
  for (let i = 0; i < n - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    const angle = angleBetween(a, b)
    const mode = trip.stops[i].modeToNext
    legs.push({
      mode,
      a,
      b,
      angle,
      cruiseAlt: mode === 'plane' ? clamp(angle * 0.13, 0.018, 0.13) : 0,
      // Alternate sides leg by leg so the film does not repeat the same angle.
      cam: { ...legCamera(mode, angle, tuning), yaw: legCamera(mode, angle, tuning).yaw * (i % 2 === 0 ? 1 : -1) },
    })
  }

  const headingIn: Vec3[] = []
  const headingOut: Vec3[] = []
  for (let k = 0; k < n; k++) {
    const arriving = k > 0 ? tangentAt(legs[k - 1].a, legs[k - 1].b, 1) : null
    const leaving = k < n - 1 ? tangentAt(legs[k].a, legs[k].b, 0) : null
    const fallback = northTangent(stops[k])
    headingOut.push(leaving ?? rotateAround(arriving ?? fallback, stops[k], 0.6))
    headingIn.push(arriving ?? leaving ?? fallback)
  }

  const stopCams: Camera[] = stops.map((_, k) => {
    const near = Math.min(k > 0 ? legs[k - 1].angle : Infinity, k < n - 1 ? legs[k].angle : Infinity)
    const base = Number.isFinite(near) ? near * 0.9 : 0.2
    // The dive lands on a wider shot of the first stop than the others get. It is the first place the
    // viewer sees, so it should read as a stretch of coast or country, not a tight crop of coarse coastline.
    const dist = k === 0 ? clamp(base * OPENING_WIDEN, 0.14, 0.4) : clamp(base, 0.075, 0.34)
    return { dist: dist * tuning.stopZoom, pitch: tuning.stopPitch, fov: 38, yaw: 0 }
  })

  const segments: Segment[] = []
  let t = 0
  const push = (kind: Phase, seconds: number, index: number) => {
    segments.push({ kind, t0: t, t1: t + seconds, index })
    t += seconds
  }
  push('intro', tuning.introSeconds, 0)
  for (let k = 0; k < n; k++) {
    const turn = Math.abs(signedAngle(headingIn[k], headingOut[k], stops[k]))
    push('hold', tuning.holdSeconds + (turn / Math.PI) * 0.7, k)
    if (k < n - 1) {
      const span = Math.sqrt(clamp(legs[k].angle / 1.5, 0, 1))
      push('leg', lerp(tuning.legMinSeconds, tuning.legMaxSeconds, span), k)
    }
  }
  push('outro', tuning.outroSeconds, 0)

  const sum = stops.reduce<Vec3>((acc, s) => add(acc, s), [0, 0, 0])
  const centroid = Math.hypot(...sum) > 1e-6 ? normalize(sum) : stops[n - 1]
  const spread = Math.max(...stops.map((s) => angleBetween(centroid, s)))
  // 6.5 times the spread just fits the route across a 9:16 frame. 8.5 leaves room for the labels.
  const outroDist = clamp(spread * 8.5, 0.16, WIDEST_DIST)

  return { duration: t, stops, legs, segments, stopCams, headingIn, headingOut, centroid, outroDist, tuning }
}

const smoother = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}
/** Leaving the ground, level through the middle, and back down. It starts and ends flat, like a runway. */
const flight = (e: number) => smoother(e / 0.46) * smoother((1 - e) / 0.46)
export const planeAlt = (cruise: number, e: number) => cruise * flight(e)
const mixCam = (a: Camera, b: Camera, t: number): Camera => ({
  // Distance reads better on a log scale: a pull back looks even from start to end.
  dist: Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), t)),
  pitch: lerp(a.pitch, b.pitch, t),
  fov: lerp(a.fov, b.fov, t),
  yaw: lerp(a.yaw, b.yaw, t),
})

/** Seconds the camera takes to answer a change. It carries weight, so no move starts or stops dead. */
const CAMERA_WEIGHT = 0.42
const WINDOW = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((x) => ({ x, w: Math.pow(Math.cos((x * Math.PI) / 2.3), 2) }))

/**
 * The film at one instant. The camera is a weighted blend of where it would be just before and just after, which gives
 * it inertia while the film stays a pure function of time: the export is still exactly what the preview showed.
 */
export function sampleTimeline(tl: Timeline, time: number): FrameState {
  const state = sampleRaw(tl, time)
  let total = 0
  let focus: Vec3 = [0, 0, 0]
  let heading: Vec3 = [0, 0, 0]
  let alt = 0
  let dist = 0
  let pitch = 0
  let fov = 0
  let yaw = 0
  for (const { x, w } of WINDOW) {
    const s = x === 0 ? state : sampleRaw(tl, time + x * CAMERA_WEIGHT)
    const mix = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0] * w, a[1] + b[1] * w, a[2] + b[2] * w]
    focus = mix(focus, s.focus)
    heading = mix(heading, s.heading)
    alt += s.focusAlt * w
    dist += Math.log(s.cam.dist) * w
    pitch += s.cam.pitch * w
    fov += s.cam.fov * w
    yaw += s.cam.yaw * w
    total += w
  }
  state.focus = normalize(focus)
  // The blend of two headings can point slightly into the ground, so it is laid flat again.
  const lean = heading[0] * state.focus[0] + heading[1] * state.focus[1] + heading[2] * state.focus[2]
  const flat: Vec3 = [heading[0] - state.focus[0] * lean, heading[1] - state.focus[1] * lean, heading[2] - state.focus[2] * lean]
  if (Math.hypot(...flat) > 1e-4) state.heading = normalize(flat)
  state.focusAlt = alt / total
  // A slow drift that never stops until the last card, so a held shot still breathes.
  const calm = 1 - smoothstep(tl.duration - 1.6, tl.duration, time)
  state.cam = {
    dist: Math.exp(dist / total) * (1 + 0.022 * Math.sin(time * 0.62) * calm),
    pitch: pitch / total,
    fov: fov / total,
    yaw: yaw / total + 0.05 * Math.sin(time * 0.43 + 0.8) * calm,
  }
  return state
}

/**
 * How far the camera has come round at a stop, from the way in to the way out. The turn starts before the vehicle is
 * in and ends after the next one is away, so even a full about turn is an unhurried orbit.
 */
function turned(tl: Timeline, stop: number, t: number): number {
  const at = tl.segments.findIndex((s) => s.kind === 'hold' && s.index === stop)
  const hold = tl.segments[at]
  const spill = (s: Segment | undefined) => (s?.kind === 'leg' ? (s.t1 - s.t0) * 0.27 : 0)
  const from = hold.t0 - spill(tl.segments[at - 1])
  const to = hold.t1 + spill(tl.segments[at + 1])
  return smoother((t - from) / (to - from))
}
const turnAt = (tl: Timeline, k: number) => signedAngle(tl.headingIn[k], tl.headingOut[k], tl.stops[k])

function sampleRaw(tl: Timeline, time: number): FrameState {
  const t = clamp(time, 0, tl.duration)
  const n = tl.stops.length
  const seg = tl.segments.find((s) => t < s.t1) ?? tl.segments[tl.segments.length - 1]
  const local = t - seg.t0
  const span = seg.t1 - seg.t0
  const tau = clamp(local / span, 0, 1)

  const legProgress = tl.legs.map(() => 0)
  const stopReveal = tl.stops.map(() => 0)
  for (const s of tl.segments) {
    // The first pin pops while the dive is still settling, so the place is marked the moment the camera lands.
    const start = s.kind === 'hold' && s.index === 0 ? s.t0 - OPENING_LEAD : s.t0
    if (start > t) break
    if (s.kind === 'leg') legProgress[s.index] = s === seg ? travel(tau) : 1
    if (s.kind === 'hold') stopReveal[s.index] = easeOutBack((t - start) / 0.55)
  }

  const state: FrameState = {
    t,
    phase: seg.kind,
    focus: tl.stops[0],
    focusAlt: 0,
    heading: tl.headingOut[0],
    cam: tl.stopCams[0],
    vehicle: null,
    legProgress,
    stopReveal,
    card: null,
    leg: null,
    speed: 0,
    titleAlpha: 0,
    outroAlpha: 0,
  }

  if (seg.kind === 'intro') {
    const dive = easeInOutCubic(clamp((tau - 0.2) / 0.8, 0, 1))
    state.cam = mixCam({ dist: GLOBE_DIST, pitch: 88, fov: 38, yaw: 0 }, tl.stopCams[0], dive)
    state.heading = rotateAround(tl.headingIn[0], tl.stops[0], (1 - dive) * -tl.tuning.introSpin)
    state.titleAlpha = smoothstep(0, 0.14, tau) * (1 - smoothstep(0.5, 0.72, tau))
    state.speed = Math.sin(Math.PI * dive) * 0.85
    state.cam.fov += state.speed * tl.tuning.fovKick * 0.6
    // The first stop's name arrives with its pin, after the title has gone.
    const cardIn = smoothstep(span - OPENING_LEAD, span, local)
    if (cardIn > 0) state.card = { stop: 0, alpha: cardIn }
  } else if (seg.kind === 'hold') {
    const k = seg.index
    state.focus = tl.stops[k]
    state.heading = rotateAround(tl.headingIn[k], tl.stops[k], turnAt(tl, k) * turned(tl, k, t))
    state.cam = tl.stopCams[k]
    const fadeOut = k === n - 1 ? 1 : 1 - smoothstep(span - 0.35, span, local)
    // The first card is already up from the end of the dive. The others fade in on arrival.
    const fadeIn = k === 0 ? 1 : smoothstep(0, 0.3, local)
    state.card = { stop: k, alpha: fadeIn * fadeOut }
  } else if (seg.kind === 'leg') {
    const leg = tl.legs[seg.index]
    const e = travel(tau)
    const speed = pace(tau)
    const pos = slerp(leg.a, leg.b, e)
    const heading = tangentAt(leg.a, leg.b, e)
    const alt = planeAlt(leg.cruiseAlt, e)
    const de = 0.01
    const slope = (planeAlt(leg.cruiseAlt, e + de) - planeAlt(leg.cruiseAlt, e - de)) / (2 * de * Math.max(leg.angle, 1e-6))
    state.focus = pos
    state.focusAlt = alt
    const k = seg.index
    state.heading = rotateAround(heading, pos, turnAt(tl, k + 1) * turned(tl, k + 1, t) - turnAt(tl, k) * (1 - turned(tl, k, t)))
    const stopCam = mixCam(tl.stopCams[seg.index], tl.stopCams[seg.index + 1], e)
    // The camera pulls out before the vehicle is up to speed and comes in while it slows, and in between it swings
    // slowly from the side toward the tail, so the vehicle is seen in the round.
    const chase = { ...leg.cam, yaw: leg.cam.yaw * lerp(1.12, 0.42, smoothstep(0, 1, tau)) }
    state.cam = mixCam(stopCam, chase, smoother(tau / 0.34) * smoother((1 - tau) / 0.34))
    state.speed = speed * MODE_SPEED[leg.mode]
    state.cam.fov += state.speed * tl.tuning.fovKick
    state.vehicle = {
      mode: leg.mode,
      pos,
      heading,
      alt,
      climb: Math.atan(slope) * 0.62,
      scale: smoother(tau / 0.13) * smoother((1 - tau) / 0.1),
      // It leans into its course as it climbs away, and once more, less, as it lines up to land.
      bank: Math.sign(leg.cam.yaw) * (0.3 * Math.exp(-Math.pow((tau - 0.24) / 0.1, 2)) - 0.18 * Math.exp(-Math.pow((tau - 0.74) / 0.09, 2))),
      air: flight(e),
      run: e * leg.angle,
    }
    state.leg = { index: seg.index, u: e, seconds: local }
  } else {
    const last = n - 1
    const e = easeInOutCubic(tau)
    state.focus = slerp(tl.stops[last], tl.centroid, e)
    const startAngle = signedAngle(northTangent(tl.stops[last]), tl.headingOut[last], tl.stops[last])
    state.heading = rotateAround(northTangent(state.focus), state.focus, startAngle * (1 - e))
    const from = tl.stopCams[last]
    state.cam = mixCam(from, { dist: tl.outroDist, pitch: 86, fov: 38, yaw: 0 }, e)
    state.card = { stop: last, alpha: 1 - smoothstep(0, 0.18, tau) }
    state.outroAlpha = smoothstep(0.45, 0.75, tau)
    state.speed = Math.sin(Math.PI * e) * 0.5
  }

  return state
}
