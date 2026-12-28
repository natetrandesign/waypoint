// Sphere math on plain tuples so it can be unit tested without a renderer.
// Convention matches three.js: +Y is the north pole, the globe has radius 1.

export type Vec3 = readonly [number, number, number]

export const EARTH_RADIUS_KM = 6371
const DEG = Math.PI / 180

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
/**
 * How a journey covers ground: it gathers speed, holds a steady pace, then slows. `ramp` is the share of the time spent
 * on each end. Speed itself starts and ends gently, so nothing jerks.
 */
export const travel = (t: number, ramp = 0.36) => {
  const x = clamp(t, 0, 1)
  const gather = (u: number) => ramp * (u * u * u - (u * u * u * u) / 2)
  const covered = x < ramp ? gather(x / ramp) : x > 1 - ramp ? 1 - ramp - gather((1 - x) / ramp) : ramp / 2 + (x - ramp)
  return covered / (1 - ramp)
}
/** The pace of `travel`: 0 at both ends, 1 through the steady middle. */
export const pace = (t: number, ramp = 0.36) => smoothstep(0, ramp, t) * (1 - smoothstep(1 - ramp, 1, t))
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3)
export const easeOutBack = (t: number) => {
  const c = 1.70158
  const x = clamp(t, 0, 1) - 1
  return 1 + (c + 1) * x * x * x + c * x * x
}

export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const length = (a: Vec3) => Math.sqrt(dot(a, a))
export const normalize = (a: Vec3): Vec3 => {
  const l = length(a)
  if (l === 0) throw new Error('Cannot normalize a zero vector')
  return [a[0] / l, a[1] / l, a[2] / l]
}

export function toUnit(lat: number, lon: number): Vec3 {
  const phi = lat * DEG
  const lam = lon * DEG
  return [Math.cos(phi) * Math.cos(lam), Math.sin(phi), -Math.cos(phi) * Math.sin(lam)]
}

export function fromUnit(v: Vec3): { lat: number; lon: number } {
  return { lat: Math.asin(clamp(v[1], -1, 1)) / DEG, lon: Math.atan2(-v[2], v[0]) / DEG }
}

export const angleBetween = (a: Vec3, b: Vec3) => Math.acos(clamp(dot(a, b), -1, 1))
export const distanceKm = (a: Vec3, b: Vec3) => angleBetween(a, b) * EARTH_RADIUS_KM

/** Great-circle interpolation between two unit vectors. */
export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const omega = angleBetween(a, b)
  if (omega < 1e-9) return a
  const s = Math.sin(omega)
  const ka = Math.sin((1 - t) * omega) / s
  const kb = Math.sin(t * omega) / s
  return normalize(add(scale(a, ka), scale(b, kb)))
}

/** Any unit vector perpendicular to p, pointing roughly north. Used when a path has no direction yet. */
export function northTangent(p: Vec3): Vec3 {
  const north: Vec3 = [0, 1, 0]
  const t = sub(north, scale(p, dot(north, p)))
  if (length(t) < 1e-6) return [1, 0, 0]
  return normalize(t)
}

/** Direction of travel along the great circle from a to b at parameter t, tangent to the sphere. */
export function tangentAt(a: Vec3, b: Vec3, t: number): Vec3 {
  if (angleBetween(a, b) < 1e-9) return northTangent(a)
  const p = slerp(a, b, t)
  const axis = normalize(cross(a, b))
  return normalize(cross(axis, p))
}

/** Rotate v around a unit axis by angle (Rodrigues). */
export function rotateAround(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)))
}

/** Signed angle that rotates tangent `from` onto tangent `to` around the surface normal `up`. */
export function signedAngle(from: Vec3, to: Vec3, up: Vec3): number {
  return Math.atan2(dot(cross(from, to), up), dot(from, to))
}

/** Deterministic pseudo random in [0, 1) from an integer seed. */
export function hash01(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}
