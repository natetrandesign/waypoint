// Tools for building smooth models out of cross sections, the way a boatyard or an aircraft works sets them out.
// Every model has its nose toward +X, its top toward +Y and its right side toward +Z.
import { BufferAttribute, BufferGeometry, Group, type Material, Matrix4, Mesh, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** A cross section at one point along the body: a rounded shape that runs from an ellipse (2) toward a box (6). */
export interface Station {
  x: number
  /** Height of the middle, then how far the shape goes up, down and out from it. */
  y: number
  up: number
  down: number
  out: number
  square?: number
}

const spline = (a: number, b: number, c: number, d: number, t: number) => {
  // Steps that would overshoot are held flat, so a hull never bulges between two stations.
  const m1 = (c - a) / 2
  const m2 = (d - b) / 2
  const slope = c - b
  const hold = (m: number) => (slope === 0 || m * slope < 0 ? 0 : Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(slope)))
  const p = hold(m1)
  const q = hold(m2)
  const t2 = t * t
  const t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * p + (3 * t2 - 2 * t3) * c + (t3 - t2) * q
}

const power = (v: number, n: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / n)

/** A smooth body through a list of stations. It can be asked for any point on its skin. */
export class Body {
  constructor(private readonly stations: readonly Station[]) {
    if (stations.length < 2) throw new Error('A body needs at least two stations')
  }

  private at(x: number): Required<Station> {
    const s = this.stations
    const down = s[0].x > s[s.length - 1].x
    let i = 0
    while (i < s.length - 2 && (down ? x < s[i + 1].x : x > s[i + 1].x)) i++
    const t = Math.min(1, Math.max(0, (x - s[i].x) / (s[i + 1].x - s[i].x)))
    const pick = (k: 'y' | 'up' | 'down' | 'out' | 'square') => {
      const v = (j: number) => s[Math.min(s.length - 1, Math.max(0, j))][k] ?? 2
      return spline(v(i - 1), v(i), v(i + 1), v(i + 2), t)
    }
    return { x, y: pick('y'), up: pick('up'), down: pick('down'), out: pick('out'), square: pick('square') }
  }

  /** Angle 0 is the right side, a quarter turn is the top. */
  point(x: number, angle: number, lift = 0): Vector3 {
    const s = this.at(x)
    const c = Math.cos(angle)
    const n = Math.sin(angle)
    const p = new Vector3(x, s.y + power(n, s.square) * (n > 0 ? s.up : s.down), power(c, s.square) * s.out)
    if (lift) p.add(new Vector3(0, n, c).multiplyScalar(lift))
    return p
  }

  skin(rings: number, around: number): BufferGeometry {
    const first = this.stations[0].x
    const last = this.stations[this.stations.length - 1].x
    const xs: number[] = []
    // Rings crowd toward both ends, where the shape turns fastest.
    for (let i = 0; i <= rings; i++) xs.push(first + (last - first) * (0.5 - 0.5 * Math.cos((Math.PI * i) / rings)))
    const flip = last < first
    return grid(xs.length, around, (i, j) => this.point(xs[i], (flip ? 1 : -1) * (j / around) * Math.PI * 2), true, true)
  }

  /** A plate that lies on the skin: a window, a stripe, a door. Sizes are along the body and round it, in angle. */
  plate(x: number, angle: number, length: number, turn: number, square = 5, lift = 0.0009): BufferGeometry {
    const around = 20
    const rings = Math.max(2, Math.ceil(length / 0.03))
    return grid(rings + 1, around, (i, j) => {
      const a = (j / around) * Math.PI * 2
      const r = i / rings
      return this.point(x + (power(Math.cos(a), square) * length * r) / 2, angle + (power(Math.sin(a), square) * turn * r) / 2, lift)
    }, Math.cos(angle) < 0 || (Math.cos(angle) < 1e-6 && Math.sin(angle) < 0) ? false : true, false)
  }

  /** A band that runs along the skin from one point to another at a steady or changing angle. */
  stripe(x0: number, x1: number, angle: (x: number) => readonly [number, number], lift = 0.0008): BufferGeometry {
    const n = 60
    const faceRight = Math.cos(angle((x0 + x1) / 2)[0]) > 0
    return sheet(n, 3, (u, v) => {
      const x = x0 + (x1 - x0) * u
      const [a, b] = angle(x)
      return this.point(x, a + (b - a) * v, lift)
    }, faceRight === (x1 > x0))
  }
}

/** Rows of points joined round into a tube or a fan. */
export function grid(rows: number, around: number, at: (row: number, step: number) => Vector3, outward: boolean, capped: boolean): BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) pos.push(...at(i, j).toArray())
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j
      const b = i * around + ((j + 1) % around)
      const c = a + around
      const d = b + around
      if (outward) index.push(a, c, b, b, c, d)
      else index.push(a, b, c, b, d, c)
    }
  }
  if (capped) {
    for (const [row, turn] of [[0, !outward], [rows - 1, outward]] as const) {
      const centre = new Vector3()
      for (let j = 0; j < around; j++) centre.add(at(row, j))
      centre.divideScalar(around)
      const k = pos.length / 3
      pos.push(...centre.toArray())
      for (let j = 0; j < around; j++) {
        const a = row * around + j
        const b = row * around + ((j + 1) % around)
        if (turn) index.push(a, k, b)
        else index.push(a, b, k)
      }
    }
  }
  return finish(pos, index)
}

/** An open sheet, bent any way: a sail, a stripe, a deck. */
export function sheet(nu: number, nv: number, at: (u: number, v: number) => Vector3, flip = false, withUv = false): BufferGeometry {
  const pos: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let i = 0; i <= nu; i++) {
    for (let j = 0; j <= nv; j++) {
      pos.push(...at(i / nu, j / nv).toArray())
      uv.push(i / nu, j / nv)
      if (i === nu || j === nv) continue
      const a = i * (nv + 1) + j
      const c = a + nv + 1
      if (flip) index.push(a, a + 1, c, a + 1, c + 1, c)
      else index.push(a, c, a + 1, a + 1, c, c + 1)
    }
  }
  const g = finish(pos, index)
  if (withUv) g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  return g
}

function finish(pos: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/** One rib of a wing: where its front edge is, how long it is front to back and how thick. */
export interface Rib {
  lead: number
  chord: number
  /** Distance out from the body, then height. For a fin the two are swapped by the caller. */
  out: number
  y: number
  thick: number
}

/** A wing with a real airfoil: round at the front, thin at the back, a little fuller on top. */
export function wing(ribs: readonly Rib[], side: 1 | -1, upright = false): BufferGeometry {
  const half = 14
  const outline: [number, number][] = []
  const foil = (t: number) => 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1036 * t * t * t * t)
  for (let i = 0; i <= half; i++) {
    const t = 0.5 + 0.5 * Math.cos((Math.PI * i) / half)
    outline.push([t, foil(t)])
  }
  for (let i = 1; i < half; i++) {
    const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / half)
    outline.push([t, -foil(t) * (upright ? 1 : 0.62)])
  }
  const at = (i: number, j: number) => {
    const r = ribs[i]
    const [t, h] = outline[j]
    const x = r.lead - t * r.chord
    const lift = h * r.thick * r.chord
    return upright ? new Vector3(x, r.y, r.out + lift) : new Vector3(x, r.y + lift, side * r.out)
  }
  return grid(ribs.length, outline.length, at, upright ? false : side === -1, true)
}

/** A solid of revolution along X: engine cases, wheels, lamps. The profile is pairs of x and radius. */
export function turned(profile: readonly (readonly [number, number])[], around = 28): BufferGeometry {
  return grid(profile.length, around, (i, j) => {
    const a = (j / around) * Math.PI * 2
    return new Vector3(profile[i][0], Math.sin(a) * profile[i][1], Math.cos(a) * profile[i][1])
  }, profile[profile.length - 1][0] > profile[0][0], false)
}

/** A straight round bar between two points. */
export function rod(a: Vector3, b: Vector3, radius: number, around = 8, taper = 1): BufferGeometry {
  const axis = b.clone().sub(a).normalize()
  const s = Math.abs(axis.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)
  const u = new Vector3().crossVectors(axis, s).normalize()
  const w = new Vector3().crossVectors(axis, u)
  return grid(2, around, (i, j) => {
    const t = (j / around) * Math.PI * 2
    const r = i ? radius * taper : radius
    return (i ? b : a).clone().addScaledVector(u, Math.cos(t) * r).addScaledVector(w, Math.sin(t) * r)
  }, false, true)
}

/** Gathers the parts of a model by material, then joins each set into one mesh so a whole vehicle is a few draws. */
export class Kit {
  private readonly parts = new Map<Material, BufferGeometry[]>()

  add(material: Material, geometry: BufferGeometry, move?: Matrix4 | readonly [number, number, number]): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone()
    if (move) g.applyMatrix4(move instanceof Matrix4 ? move : new Matrix4().makeTranslation(...move))
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
    if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
    geometry.dispose()
    const list = this.parts.get(material)
    if (list) list.push(g)
    else this.parts.set(material, [g])
    return this
  }

  build(): Group {
    const group = new Group()
    for (const [material, list] of this.parts) {
      const mesh = new Mesh(mergeGeometries(list), material)
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
      list.forEach((g) => g.dispose())
    }
    return group
  }
}
