// The four vehicles of the film, built from real proportions and painted as one fleet: cream, navy glass, a lime line.
import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  Path,
  PMREMGenerator,

  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Mode } from '../state/trip'
import { Body, Kit, type Station, rod, sheet, turned, wing } from './modelKit'
import { type Palette, css, toColor } from './palette'

interface Paints {
  cream: MeshPhysicalMaterial
  lime: MeshPhysicalMaterial
  navy: MeshPhysicalMaterial
  glass: MeshPhysicalMaterial
  metal: MeshStandardMaterial
  dark: MeshStandardMaterial
  rubber: MeshStandardMaterial
  teak: MeshStandardMaterial
  leather: MeshStandardMaterial
  cloth: MeshStandardMaterial
  lamp: MeshBasicMaterial
  red: MeshBasicMaterial
  green: MeshBasicMaterial
}

/** What a vehicle is doing this instant. */
export interface Pose {
  /** Distance covered, in lengths of the vehicle. Turns the wheels. */
  run: number
  /** Seconds of film, for things that move by themselves. */
  t: number
  /** 0 at rest to 1 at full speed. */
  speed: number
  /** 0 on the ground to 1 in the air. */
  air: number
}

export interface Vehicle {
  root: Group
  pose(p: Pose): void
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const RIGHT = 0
const LEFT = Math.PI

function spin(kit: Kit, at: Vector3, parent: Object3D): Group {
  const g = kit.build()
  g.position.copy(at)
  parent.add(g)
  return g
}

// ---------------------------------------------------------------------------------------------- plane

function plane(m: Paints): Vehicle {
  const root = new Group()
  const kit = new Kit()
  const tube = (x: number, y: number, r: number): Station => ({ x, y, up: r, down: r, out: r })
  const hull = new Body([
    tube(0.5, -0.0125, 0.0015),
    tube(0.4965, -0.0122, 0.0105),
    tube(0.486, -0.011, 0.0215),
    tube(0.468, -0.0085, 0.0335),
    tube(0.44, -0.0048, 0.0455),
    tube(0.405, -0.0015, 0.0535),
    tube(0.36, 0, 0.0565),
    tube(0, 0, 0.0565),
    tube(-0.17, 0, 0.0565),
    tube(-0.27, 0.0055, 0.051),
    tube(-0.37, 0.0185, 0.0365),
    tube(-0.45, 0.031, 0.0195),
    tube(-0.492, 0.037, 0.0085),
    tube(-0.5, 0.038, 0.004),
  ])
  kit.add(m.cream, hull.skin(120, 56))

  // Flight deck glass: three panes a side, following the turn of the nose.
  for (const side of [1, -1]) {
    const angle = (a: number) => (side === 1 ? a : Math.PI - a)
    kit.add(m.glass, hull.plate(0.4665, angle(1.2), 0.017, 0.58, 4))
    kit.add(m.glass, hull.plate(0.4565, angle(0.68), 0.021, 0.36, 4))
    kit.add(m.glass, hull.plate(0.4395, angle(0.58), 0.0165, 0.27, 4))
    for (let i = 0; i < 46; i++) {
      const x = 0.385 - i * 0.0142
      // The windows stop for the doors and the exits over the wing.
      if ([3, 4, 21, 23, 43].includes(i)) continue
      kit.add(m.glass, hull.plate(x, angle(0.2), 0.0062, 0.17, 3.2))
    }
    for (const x of [0.336, -0.232]) {
      kit.add(m.dark, hull.stripe(x - 0.0115, x - 0.0105, () => [angle(-0.32), angle(0.52)]))
      kit.add(m.dark, hull.stripe(x + 0.0105, x + 0.0115, () => [angle(-0.32), angle(0.52)]))
      kit.add(m.glass, hull.plate(x, angle(0.24), 0.0045, 0.12, 3))
    }
    // The lime line: level under the windows, then climbing into the tail.
    kit.add(m.lime, hull.stripe(0.452, -0.43, (x) => {
      const climb = Math.max(0, (-0.12 - x) / 0.31)
      const low = -0.2 + climb * climb * 0.9
      return [angle(low), angle(low + 0.085 * Math.min(1, (0.46 - x) / 0.12))]
    }))
  }

  // Belly fairing where the wing passes through.
  kit.add(m.cream, new Body([
    { x: 0.16, y: -0.036, up: 0.004, down: 0.012, out: 0.012, square: 2.4 },
    { x: 0.11, y: -0.036, up: 0.02, down: 0.027, out: 0.047, square: 2.7 },
    { x: 0, y: -0.036, up: 0.022, down: 0.031, out: 0.058, square: 2.9 },
    { x: -0.1, y: -0.036, up: 0.02, down: 0.027, out: 0.05, square: 2.7 },
    { x: -0.175, y: -0.034, up: 0.004, down: 0.01, out: 0.012, square: 2.4 },
  ]).skin(36, 32))

  const ribs = [
    { lead: 0.118, chord: 0.198, out: 0.035, y: -0.034, thick: 0.13 },
    { lead: 0.082, chord: 0.158, out: 0.09, y: -0.03, thick: 0.125 },
    { lead: 0.03, chord: 0.112, out: 0.17, y: -0.022, thick: 0.115 },
    { lead: -0.048, chord: 0.079, out: 0.29, y: -0.008, thick: 0.105 },
    { lead: -0.124, chord: 0.049, out: 0.405, y: 0.007, thick: 0.1 },
    { lead: -0.146, chord: 0.04, out: 0.437, y: 0.0135, thick: 0.1 },
  ]
  const curl = [
    { lead: -0.146, chord: 0.04, out: 0.437, y: 0.0135, thick: 0.1 },
    { lead: -0.155, chord: 0.0365, out: 0.4485, y: 0.02, thick: 0.1 },
    { lead: -0.165, chord: 0.0325, out: 0.4555, y: 0.0325, thick: 0.1 },
    { lead: -0.182, chord: 0.0255, out: 0.461, y: 0.056, thick: 0.095 },
    { lead: -0.2, chord: 0.0145, out: 0.4645, y: 0.0785, thick: 0.09 },
  ]
  const fans: Group[] = []
  for (const side of [1, -1] as const) {
    kit.add(m.cream, wing(ribs, side))
    kit.add(m.lime, wing(curl, side))
    // Hinge lines of the flaps, and the fairings of their tracks under the wing.
    for (const [a, b] of [[0.065, 0.165], [0.175, 0.29], [0.3, 0.385]] as const) {
      const edge = (o: number) => {
        const i = ribs.findIndex((r) => r.out >= o)
        const p = ribs[i - 1]
        const q = ribs[i]
        const t = (o - p.out) / (q.out - p.out)
        const lead = p.lead + (q.lead - p.lead) * t
        const chord = p.chord + (q.chord - p.chord) * t
        return v(lead - chord * 0.75, p.y + (q.y - p.y) * t + chord * 0.043, side * o)
      }
      kit.add(m.dark, rod(edge(a), edge(b), 0.0007, 5))
    }
    for (const o of [0.12, 0.215, 0.315]) {
      const x = o < 0.17 ? -0.045 : -0.055 - (o - 0.17) * 0.62
      kit.add(m.cream, new Body([
        { x: x + 0.05, y: -0.034 + o * 0.075, up: 0.001, down: 0.001, out: 0.001 },
        { x: x + 0.012, y: -0.037 + o * 0.075, up: 0.004, down: 0.0065, out: 0.0038 },
        { x: x - 0.045, y: -0.032 + o * 0.075, up: 0.001, down: 0.001, out: 0.001 },
      ]).skin(12, 12))
    }
    kit.add(m.cream, wing([
      { lead: -0.362, chord: 0.098, out: 0.012, y: 0.03, thick: 0.1 },
      { lead: -0.436, chord: 0.044, out: 0.158, y: 0.043, thick: 0.09 },
      { lead: -0.446, chord: 0.034, out: 0.168, y: 0.044, thick: 0.06 },
    ], side))

    // Engine: a deep polished lip, a cowl that tapers back, a hot core and a fan that turns.
    const e = [0.098, -0.071, side * 0.156] as const
    kit.add(m.metal, turned([[-0.004, 0.0262], [0.002, 0.0268], [0.0055, 0.0292], [0.005, 0.032], [0, 0.0338]]), e)
    kit.add(m.cream, turned([[-0.092, 0.0238], [-0.075, 0.0282], [-0.05, 0.0328], [-0.025, 0.0346], [0, 0.0338]]), e)
    kit.add(m.dark, turned([[-0.092, 0.0238], [-0.088, 0.0225], [-0.06, 0.024], [-0.004, 0.0262]].reverse() as [number, number][]), e)
    kit.add(m.metal, turned([[-0.128, 0.0092], [-0.112, 0.0135], [-0.088, 0.018], [-0.075, 0.019]]), e)
    kit.add(m.dark, turned([[-0.146, 0.0005], [-0.13, 0.006], [-0.118, 0.0085]]), e)
    kit.add(m.lime, turned([[-0.0665, 0.0305], [-0.0595, 0.0316], [-0.0595, 0.0321], [-0.0665, 0.031]]), e)
    kit.add(m.cream, new Body([
      { x: 0.062, y: -0.036, up: 0.002, down: 0.003, out: 0.0015 },
      { x: 0.035, y: -0.033, up: 0.008, down: 0.012, out: 0.0042, square: 3 },
      { x: -0.03, y: -0.031, up: 0.006, down: 0.011, out: 0.004, square: 3 },
      { x: -0.068, y: -0.028, up: 0.002, down: 0.003, out: 0.0015 },
    ]).skin(16, 14), [0, 0, side * 0.156])
    const fan = new Kit()
    fan.add(m.dark, turned([[-0.012, 0.0258], [-0.0119, 0.0004]]))
    for (let i = 0; i < 18; i++) {
      const blade = sheet(5, 1, (a, b) => {
        const r = 0.0055 + a * 0.0202
        const w = (b - 0.5) * (0.0062 + a * 0.003)
        const turn = 0.5 + a * 0.55
        return v(-0.007 - Math.sin(turn) * w, r, Math.cos(turn) * w)
      })
      fan.add(m.metal, blade, new Matrix4().makeRotationX((i / 18) * Math.PI * 2))
    }
    fan.add(m.navy, turned([[0.007, 0.0003], [0.0045, 0.0028], [-0.001, 0.0056], [-0.008, 0.0072]]))
    // One pale curl on the spinner, as painted on real ones, so the turning can be seen.
    fan.add(m.cream, sheet(10, 1, (a, b) => {
      const r = 0.0012 + a * 0.0052
      const t = a * 3.6 + b * 0.55
      return v(0.0072 - a * a * 0.0125, Math.sin(t) * r, Math.cos(t) * r).multiplyScalar(1.02)
    }))
    fans.push(spin(fan, v(...e), root))

    const tip = curl[curl.length - 1]
    kit.add(side === 1 ? m.green : m.red, new SphereGeometry(0.0024, 10, 8), [tip.lead + 0.028, 0.026, side * 0.4545])
  }
  const fin = [
    { lead: -0.292, chord: 0.182, out: 0, y: 0.036, thick: 0.07 },
    { lead: -0.337, chord: 0.143, out: 0, y: 0.062, thick: 0.085 },
    { lead: -0.396, chord: 0.102, out: 0, y: 0.13, thick: 0.085 },
    { lead: -0.443, chord: 0.069, out: 0, y: 0.1865, thick: 0.085 },
    { lead: -0.453, chord: 0.056, out: 0, y: 0.194, thick: 0.05 },
  ]
  kit.add(m.cream, wing(fin.slice(0, 3), 1, true))
  kit.add(m.lime, wing(fin.slice(2), 1, true))
  root.add(kit.build())

  // Landing gear, folded away once airborne.
  const gear = new Kit()
  const leg = (x: number, z: number, r: number, top: number) => {
    gear.add(m.metal, rod(v(x, top, z), v(x, -0.108 + r, z), 0.0034, 8))
    for (const s of [-1, 1]) {
      const wheel = turned([[-0.0042, r * 0.55], [-0.0042, r * 0.9], [-0.002, r], [0.002, r], [0.0042, r * 0.9], [0.0042, r * 0.55]], 20)
      gear.add(m.rubber, wheel, new Matrix4().makeRotationY(Math.PI / 2).setPosition(x, -0.108 + r, z + s * 0.0085))
      gear.add(m.metal, turned([[-0.003, r * 0.56], [0.003, r * 0.56], [0.0032, 0.0005]], 14), new Matrix4().makeRotationY(Math.PI / 2 * s).setPosition(x, -0.108 + r, z + s * 0.0085))
    }
  }
  leg(0.385, 0, 0.0115, -0.045)
  leg(-0.035, 0.078, 0.0155, -0.03)
  leg(-0.035, -0.078, 0.0155, -0.03)
  const gears = gear.build()
  root.add(gears)
  // The wheels are what stands on the ground, so the body is lifted by their length.
  return {
    root,
    pose({ t, air }) {
      fans.forEach((f) => (f.rotation.x = t * 19))
      gears.visible = air < 0.3
      gears.scale.y = Math.max(0.01, 1 - air / 0.3)
      gears.position.y = -0.03 * (1 - gears.scale.y)
    },
  }
}

// ---------------------------------------------------------------------------------------------- train

function train(m: Paints): Vehicle {
  const root = new Group()
  const kit = new Kit()
  const LENGTH = 0.36
  const GAP = 0.012
  const CARS = 4
  const full = CARS * LENGTH + (CARS - 1) * GAP
  const front = full / 2
  const wall = (x: number): Station => ({ x, y: 0.082, up: 0.052, down: 0.05, out: 0.049, square: 4.6 })

  for (let car = 0; car < CARS; car++) {
    const x1 = front - car * (LENGTH + GAP)
    const x0 = x1 - LENGTH
    const lead = car === 0
    const tail = car === CARS - 1
    // Both ends of the train are power cars with a long nose, so it runs either way.
    const nose = (tip: number, inward: 1 | -1): Station[] => {
      const s = (d: number, y: number, up: number, down: number, out: number, square: number): Station => ({ x: tip - inward * d, y, up, down, out, square })
      return [
        s(0, 0.046, 0.0012, 0.0012, 0.004, 2.2),
        s(0.004, 0.0455, 0.0075, 0.009, 0.0175, 2.4),
        s(0.016, 0.0465, 0.0155, 0.0135, 0.029, 2.6),
        s(0.045, 0.052, 0.0285, 0.0195, 0.0405, 2.9),
        s(0.085, 0.064, 0.0455, 0.032, 0.0465, 3.3),
        s(0.125, 0.077, 0.054, 0.045, 0.0487, 4),
        s(0.16, 0.082, 0.052, 0.05, 0.049, 4.6),
      ]
    }
    const stations = [...(lead ? nose(x1, 1) : [wall(x1)]), wall((x0 + x1) / 2), ...(tail ? nose(x0, -1).reverse() : [wall(x0)])]
    const shell = new Body(stations)
    kit.add(m.cream, shell.skin(lead || tail ? 90 : 24, 72))

    const from = lead ? x1 - 0.135 : x1 - 0.012
    const to = tail ? x0 + 0.135 : x0 + 0.012
    for (const side of [RIGHT, LEFT]) {
      const angle = (a: number) => (side === RIGHT ? a : Math.PI - a)
      // One long band of glass, with the seats behind it told apart by slim posts.
      kit.add(m.glass, shell.stripe(from - 0.022, to + 0.022, () => [angle(0.16), angle(0.62)]))
      const bays = Math.round((from - to - 0.044) / 0.0245)
      for (let i = 1; i < bays; i++) {
        const x = from - 0.022 - ((from - to - 0.044) * i) / bays
        kit.add(m.navy, shell.stripe(x + 0.0012, x - 0.0012, () => [angle(0.16), angle(0.62)], 0.0013))
      }
      kit.add(m.lime, shell.stripe(lead ? x1 - 0.03 : x1 - 0.001, tail ? x0 + 0.03 : x0 + 0.001, () => [angle(-0.4), angle(-0.27)]))
      for (const x of [from - 0.008, to + 0.008]) {
        for (const d of [-0.0085, 0.0085]) kit.add(m.dark, shell.stripe(x + d + 0.0005, x + d - 0.0005, () => [angle(-0.78), angle(0.72)], 0.001))
        kit.add(m.glass, shell.plate(x, angle(0.4), 0.0085, 0.42, 5))
      }
    }
    for (const [is, tip, inward] of [[lead, x1, 1], [tail, x0, -1]] as const) {
      if (!is) continue
      kit.add(m.glass, shell.plate(tip - inward * 0.071, Math.PI / 2, 0.052, 1.35, 3.4, 0.0011))
      for (const s of [0.42, Math.PI - 0.42]) {
        kit.add(m.dark, shell.plate(tip - inward * 0.0245, s, 0.021, 0.42, 3))
        kit.add(is === lead && inward === 1 ? m.lamp : m.red, shell.plate(tip - inward * 0.0225, s, 0.0115, 0.2, 3, 0.0018))
      }
    }

    // Below the floor: skirts, then two bogies with their wheels.
    kit.add(m.dark, new RoundedBoxGeometry(LENGTH - (lead || tail ? 0.1 : 0.03), 0.024, 0.082, 3, 0.006), [(x0 + x1) / 2 - (lead ? 0.035 : 0) + (tail ? 0.035 : 0), 0.029, 0])
    for (const x of [x1 - (lead ? 0.115 : 0.062), x0 + (tail ? 0.115 : 0.062)]) {
      kit.add(m.dark, new RoundedBoxGeometry(0.066, 0.014, 0.088, 2, 0.004), [x, 0.021, 0])
      for (const d of [-0.02, 0.02]) for (const s of [-1, 1]) {
        kit.add(m.metal, turned([[-0.0035, 0.0005], [-0.0035, 0.0135], [0.0035, 0.0135], [0.0035, 0.0005]], 22), new Matrix4().makeRotationY(Math.PI / 2).setPosition(x + d, 0.0135, s * 0.034))
      }
    }
    // Roof: flush cooling units, and the arm that takes power from the wire.
    const top = shell.point((x0 + x1) / 2, Math.PI / 2).y
    const units = lead ? [-0.03, -0.12] : tail ? [0.03, 0.12] : [-0.075, 0.055]
    for (const d of units) kit.add(m.dark, new RoundedBoxGeometry(0.062, 0.006, 0.05, 2, 0.0025), [(x0 + x1) / 2 + d, top, 0])
    if (car === 1 || car === 2) {
      const x = car === 1 ? x1 - 0.06 : x0 + 0.06
      const back = car === 1 ? -1 : 1
      kit.add(m.metal, new RoundedBoxGeometry(0.036, 0.004, 0.034, 2, 0.0015), [x, top + 0.004, 0])
      kit.add(m.metal, rod(v(x, top + 0.005, 0), v(x + back * 0.034, top + 0.022, 0), 0.0016, 6))
      kit.add(m.metal, rod(v(x + back * 0.034, top + 0.022, 0), v(x + back * 0.004, top + 0.04, 0), 0.0012, 6))
      kit.add(m.dark, rod(v(x + back * 0.004, top + 0.041, -0.026), v(x + back * 0.004, top + 0.041, 0.026), 0.0014, 6))
    }
    if (!tail) {
      const x = x0 - GAP / 2
      kit.add(m.rubber, new Body([-0.7, 0.7].map((d) => ({ x: x + d * GAP, y: 0.08, up: 0.046, down: 0.044, out: 0.043, square: 4.4 })).reverse() as Station[]).skin(3, 40))
    }
  }
  root.add(kit.build())
  return { root, pose() {} }
}

// ---------------------------------------------------------------------------------------------- car

/** A flat shape in side view, given depth across the car, with softened edges. */
function slab(shape: Shape, width: number, bevel: number): ExtrudeGeometry {
  const g = new ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 20 })
  g.translate(0, 0, -(width - bevel * 2) / 2)
  return g
}

function rounded(points: readonly (readonly [number, number])[], radius: number, Type: typeof Shape | typeof Path = Shape): Shape {
  const s = new Type() as Shape
  const n = points.length
  points.forEach(([x, y], i) => {
    const [px, py] = points[(i + n - 1) % n]
    const [qx, qy] = points[(i + 1) % n]
    const a = Math.hypot(px - x, py - y)
    const b = Math.hypot(qx - x, qy - y)
    const r = Math.min(radius, a / 2, b / 2)
    const sx = x + ((px - x) / a) * r
    const sy = y + ((py - y) / a) * r
    if (i === 0) s.moveTo(sx, sy)
    else s.lineTo(sx, sy)
    s.quadraticCurveTo(x, y, x + ((qx - x) / b) * r, y + ((qy - y) / b) * r)
  })
  s.closePath()
  return s
}

function car(m: Paints): Vehicle {
  const root = new Group()
  const body = new Kit()
  const WHEEL = 0.077
  const AXLES = [0.247, -0.247] as const
  const WIDTH = 0.34

  // Lower body in one piece, with the wheel arches cut out of it.
  const low = new Shape()
  const arch = 0.095
  low.moveTo(0.375, 0.093)
  low.quadraticCurveTo(0.392, 0.095, 0.393, 0.118)
  low.lineTo(0.389, 0.198)
  low.quadraticCurveTo(0.387, 0.222, 0.362, 0.2245)
  low.quadraticCurveTo(0.24, 0.236, 0.128, 0.238)
  low.lineTo(-0.372, 0.236)
  low.quadraticCurveTo(-0.39, 0.236, -0.391, 0.218)
  low.lineTo(-0.392, 0.112)
  low.quadraticCurveTo(-0.392, 0.095, -0.376, 0.093)
  for (const x of [...AXLES].reverse()) {
    const dip = Math.asin((0.093 - WHEEL) / arch)
    low.lineTo(x - Math.cos(dip) * arch, 0.093)
    low.absarc(x, WHEEL, arch, Math.PI - dip, dip, true)
  }
  low.closePath()
  body.add(m.cream, slab(low, WIDTH, 0.014))
  // Floor and wells behind the arches, so nothing shows through.
  body.add(m.dark, new BoxGeometry(0.7, 0.1, WIDTH - 0.1), [0, 0.13, 0])

  // Cabin: a dark glass core, and a cream frame with the windows cut from it, leaning in toward the roof.
  const lean = (g: ExtrudeGeometry | BoxGeometry) => {
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - Math.max(0, p.getY(i) - 0.236) * 0.62))
    g.computeVertexNormals()
    return g
  }
  const frame = rounded([[0.137, 0.228], [-0.374, 0.228], [-0.362, 0.372], [0.062, 0.372]], 0.016)
  for (const hole of [
    [[0.102, 0.25], [-0.043, 0.25], [-0.043, 0.349], [0.051, 0.349]],
    [[-0.067, 0.25], [-0.196, 0.25], [-0.196, 0.349], [-0.067, 0.349]],
    [[-0.22, 0.25], [-0.346, 0.25], [-0.338, 0.349], [-0.22, 0.349]],
  ] as [number, number][][]) frame.holes.push(rounded(hole, 0.013, Path))
  body.add(m.cream, lean(slab(frame, WIDTH - 0.022, 0.006)))
  body.add(m.glass, lean(slab(rounded([[0.124, 0.232], [-0.362, 0.232], [-0.352, 0.36], [0.052, 0.36]], 0.01), WIDTH - 0.034, 0.004)))
  // Windscreen and back window lie on the sloping ends of the frame.
  const pane = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, out: number) => {
    const dx = x1 - x0
    const dy = y1 - y0
    const l = Math.hypot(dx, dy)
    const nx = (dy / l) * out
    const ny = (-dx / l) * out
    return sheet(14, 14, (a, b) => {
      // Corners are drawn in, so the pane is not a hard rectangle.
      const e = Math.min(1, Math.min(b, 1 - b) / 0.09)
      const inset = (1 - Math.sqrt(1 - (1 - e) * (1 - e))) * 0.05
      const w = w0 + (w1 - w0) * b
      const s = (a - 0.5) * 2 * (1 - inset)
      return v(x0 + dx * b + nx * 0.0025 - s * s * 0.004 * out, y0 + dy * b + ny * 0.0025, s * w)
    }, out < 0)
  }
  body.add(m.glass, pane(0.1302, 0.246, 0.0692, 0.362, 0.143, 0.133, 1))
  body.add(m.glass, pane(-0.3712, 0.262, -0.3634, 0.356, 0.118, 0.112, -1))
  body.add(m.cream, new RoundedBoxGeometry(0.446, 0.018, 0.29, 5, 0.008), [-0.15, 0.377, 0])

  for (const s of [1, -1]) {
    const z = (s * WIDTH) / 2
    body.add(m.lime, new RoundedBoxGeometry(0.735, 0.0075, 0.003, 2, 0.0012), [0, 0.2105, z])
    // Arch trims, sills and door gaps.
    for (const x of AXLES) {
      const rim = new Shape()
      rim.absarc(0, 0, arch + 0.012, -0.12, Math.PI + 0.12, false)
      rim.absarc(0, 0, arch - 0.002, Math.PI + 0.12, -0.12, true)
      const g = new ExtrudeGeometry(rim, { depth: 0.012, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.003, bevelSegments: 3, curveSegments: 30 })
      body.add(m.dark, g, [x, WHEEL, s > 0 ? z - 0.008 : z - 0.004])
    }
    body.add(m.dark, new RoundedBoxGeometry(0.27, 0.012, 0.03, 3, 0.005), [0, 0.088, z * 1.01])
    for (const x of [0.112, -0.055, -0.208]) body.add(m.dark, new BoxGeometry(0.0016, 0.128, 0.001), [x, 0.166, z])
    for (const x of [-0.028, -0.18]) body.add(m.metal, new RoundedBoxGeometry(0.03, 0.006, 0.007, 2, 0.0028), [x, 0.193, z + s * 0.002])
    body.add(m.dark, new RoundedBoxGeometry(0.012, 0.03, 0.03, 3, 0.005), [0.107, 0.268, z + s * 0.017])
    body.add(m.dark, rod(v(0.107, 0.25, z * 0.95), v(0.107, 0.262, z + s * 0.012), 0.004, 8))
    // Lamps: a glass bowl in a polished ring at the front, a red block at the back.
    const lamp = [0.388, 0.176, s * 0.118] as const
    body.add(m.metal, turned([[0, 0.0315], [0.007, 0.031], [0.009, 0.0285], [0.006, 0.0265]]), lamp)
    body.add(m.lamp, turned([[0.005, 0.0268], [0.0085, 0.019], [0.0105, 0.0004]]), lamp)
    body.add(m.lime, new RoundedBoxGeometry(0.004, 0.012, 0.03, 2, 0.0018), [0.3915, 0.129, s * 0.122])
    body.add(m.red, new RoundedBoxGeometry(0.005, 0.044, 0.017, 2, 0.002), [-0.3925, 0.186, s * 0.146])
  }
  // Grille with cream bars, bumpers, plate, wipers and the crease lines of the bonnet.
  body.add(m.dark, new RoundedBoxGeometry(0.008, 0.052, 0.155, 3, 0.003), [0.3895, 0.177, 0])
  for (let i = 0; i < 7; i++) body.add(m.cream, new RoundedBoxGeometry(0.006, 0.044, 0.0065, 2, 0.0025), [0.3935, 0.177, -0.06 + i * 0.02])
  body.add(m.dark, new RoundedBoxGeometry(0.036, 0.034, 0.35, 4, 0.011), [0.4, 0.104, 0])
  body.add(m.dark, new RoundedBoxGeometry(0.032, 0.032, 0.35, 4, 0.01), [-0.4, 0.106, 0])
  body.add(m.metal, new RoundedBoxGeometry(0.004, 0.016, 0.07, 2, 0.001), [0.4175, 0.105, 0])
  for (const s of [1, -1]) {
    body.add(m.dark, rod(v(0.35, 0.2275, s * 0.092), v(0.15, 0.239, s * 0.112), 0.0009, 5))
    body.add(m.dark, rod(v(0.1345, 0.249, s * 0.02 + 0.02), v(0.104, 0.306, s * 0.055 - 0.005), 0.0016, 5))
  }

  // Roof rack, packed for the trip.
  for (const s of [1, -1]) {
    body.add(m.dark, rod(v(0.05, 0.402, s * 0.122), v(-0.35, 0.402, s * 0.122), 0.0042, 8))
    for (const x of [0.03, -0.15, -0.33]) body.add(m.dark, rod(v(x, 0.382, s * 0.122), v(x, 0.402, s * 0.122), 0.0038, 8))
  }
  for (let i = 0; i < 6; i++) body.add(m.dark, rod(v(0.04 - i * 0.076, 0.4, -0.122), v(0.04 - i * 0.076, 0.4, 0.122), 0.003, 6))
  const bag = (paint: Material, x: number, z: number, l: number, h: number, w: number) => {
    body.add(paint, new RoundedBoxGeometry(l, h, w, 4, 0.011), [x, 0.405 + h / 2, z])
    for (const d of [-0.28, 0.28]) body.add(m.leather, new RoundedBoxGeometry(0.009, h + 0.003, w + 0.003, 2, 0.002), [x + l * d, 0.405 + h / 2, z])
    body.add(m.leather, rod(v(x - 0.014, 0.408 + h / 2, z + (w / 2) * Math.sign(z || 1) + 0.004 * Math.sign(z || 1)), v(x + 0.014, 0.408 + h / 2, z + (w / 2 + 0.004) * Math.sign(z || 1)), 0.003, 6))
  }
  bag(m.navy, -0.245, 0.048, 0.155, 0.052, 0.118)
  bag(m.teak, -0.245, -0.066, 0.13, 0.044, 0.088)
  bag(m.leather, -0.082, -0.03, 0.1, 0.038, 0.15)

  // Tyres with tread, pressed steel wheels, five holes and a cap.
  const roll = (parts: Kit, face: 1 | -1) => {
    const across = new Matrix4().makeRotationY((-Math.PI / 2) * face)
    parts.add(m.rubber, turned([[-0.027, 0.047], [-0.028, 0.066], [-0.022, 0.0755], [-0.01, WHEEL], [0.01, WHEEL], [0.022, 0.0755], [0.028, 0.066], [0.027, 0.047]], 44), across)
    for (let i = 0; i < 34; i++) for (const s of [-1, 1]) {
      const a = ((i + (s > 0 ? 0.5 : 0)) / 34) * Math.PI * 2
      const block = new BoxGeometry(0.018, 0.0035, 0.0088)
      block.applyMatrix4(new Matrix4().makeTranslation(s * 0.0125, WHEEL, 0))
      block.applyMatrix4(new Matrix4().makeRotationX(a))
      parts.add(m.rubber, block, across)
    }
    parts.add(m.cream, turned([[0.02, 0.0478], [0.0265, 0.047], [0.0265, 0.0435], [0.016, 0.0415], [0.0125, 0.034], [0.019, 0.022], [0.0215, 0.015], [0.021, 0.0004]].map(([x, r]) => [x, r] as const), 40), across)
    for (let i = 0; i < 8; i++) {
      const hole = turned([[0.0165, 0.0056], [0.0166, 0.0002]], 12)
      hole.applyMatrix4(new Matrix4().makeTranslation(0.0005, 0.032, 0))
      hole.applyMatrix4(new Matrix4().makeRotationX((i / 8) * Math.PI * 2))
      parts.add(m.dark, hole, across)
    }
    parts.add(m.metal, turned([[0.0205, 0.0145], [0.026, 0.0125], [0.028, 0.0004]], 24), across)
  }
  const wheels: Group[] = []
  for (const x of AXLES) for (const s of [1, -1] as const) {
    const k = new Kit()
    roll(k, s)
    wheels.push(spin(k, v(x, WHEEL, s * (WIDTH / 2 - 0.029)), root))
  }
  const spare = new Kit()
  roll(spare, 1)
  const spareWheel = spare.build()
  spareWheel.rotation.y = -Math.PI / 2
  spareWheel.position.set(-0.424, 0.192, 0.02)
  spareWheel.scale.setScalar(0.92)
  const shell = body.build()
  const sprung = new Group()
  sprung.add(shell, spareWheel)
  root.add(sprung)
  return {
    root,
    pose({ run, t, speed }) {
      wheels.forEach((w) => (w.rotation.z = -run / WHEEL))
      // The body rides on its springs. The wheels stay on the road.
      sprung.position.y = (Math.sin(t * 7.3) * 0.0016 + Math.sin(t * 11.9 + 1) * 0.0009) * speed
      sprung.rotation.x = Math.sin(t * 3.1) * 0.006 * speed
    },
  }
}

// ---------------------------------------------------------------------------------------------- boat

function boat(m: Paints, cloths: Texture[]): Vehicle {
  const root = new Group()
  const kit = new Kit()
  // Half the beam and the height of the side at each point from the bow (0) to the stern (1).
  const beam = (s: number) => 0.148 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.02 + s * 0.79)), 0.82) * (s > 0.63 ? 1 - Math.pow((s - 0.63) / 0.37, 2) * 0.06 : 1)
  const side = (s: number) => 0.073 + 0.036 * Math.pow(1 - s, 2.1) + 0.006 * s * s
  const along = (s: number, h: number) => 0.5 - s * 0.97 - (1 - h) * 0.055 * Math.pow(1 - s, 3) - (1 - h) * -0.035 * Math.pow(s, 8)
  const hull = (s: number, h: number, face: number, lift = 0) => {
    // Sides flare at the bow and are full and upright further back.
    const flare = 0.5 + 0.38 * Math.min(1, s * 2.3)
    const w = beam(s) * (flare + (1 - flare) * Math.pow(h, 0.75)) + lift
    return v(along(s, h), h * side(s), face * w)
  }
  const strake = (paint: Material, h0: number, h1: number, lift: number, s0 = 0, s1 = 1) => {
    for (const f of [1, -1]) kit.add(paint, sheet(64, 10, (a, b) => hull(s0 + (s1 - s0) * a, h0 + (h1 - h0) * b, f, lift), f < 0))
  }
  strake(m.cream, 0, 1, 0)
  strake(m.lime, 0.13, 0.215, 0.0009)
  strake(m.navy, 0.84, 0.94, 0.0009, 0.012, 0.995)
  // Stern, deck with a slight crown, and a capping rail.
  kit.add(m.cream, sheet(12, 10, (a, b) => hull(1, b, a * 2 - 1).setZ(hull(1, b, 1).z * (a * 2 - 1)), true))
  const deck = (s: number, a: number, up = 0) => v(along(s, 1), side(s) - 0.0045 + 0.006 * (1 - a * a) + up, a * beam(s) * 0.985)
  kit.add(m.teak, sheet(70, 16, (a, b) => deck(0.012 + a * 0.985, b * 2 - 1), false, true))
  for (const f of [1, -1]) for (let i = 0; i < 40; i++) {
    const p = (s: number) => v(along(s, 1), side(s) + 0.0015, f * beam(s) * 0.985)
    kit.add(m.teak, rod(p(i / 40), p((i + 1) / 40), 0.0034, 6))
  }

  // Coachroof, its long windows, hatches, and the open cockpit behind it.
  const roof = new Body([
    { x: 0.215, y: 0.082, up: 0.002, down: 0.004, out: 0.02, square: 2.6 },
    { x: 0.17, y: 0.082, up: 0.017, down: 0.006, out: 0.05, square: 3 },
    { x: 0.08, y: 0.08, up: 0.032, down: 0.006, out: 0.073, square: 3.6 },
    { x: -0.06, y: 0.077, up: 0.04, down: 0.006, out: 0.082, square: 4 },
    { x: -0.128, y: 0.077, up: 0.043, down: 0.006, out: 0.082, square: 4.2 },
    { x: -0.134, y: 0.077, up: 0.036, down: 0.004, out: 0.076, square: 4 },
  ])
  kit.add(m.cream, roof.skin(50, 48))
  for (const a of [0.42, Math.PI - 0.42]) {
    kit.add(m.glass, roof.plate(0.045, a, 0.15, 0.4, 3.4, 0.0012))
    kit.add(m.glass, roof.plate(-0.083, a, 0.066, 0.4, 3.4, 0.0012))
  }
  kit.add(m.glass, new RoundedBoxGeometry(0.044, 0.005, 0.044, 2, 0.002), [0.105, 0.1105, 0])
  kit.add(m.dark, new RoundedBoxGeometry(0.052, 0.006, 0.046, 2, 0.002), [-0.1, 0.1205, 0])
  kit.add(m.cream, new RoundedBoxGeometry(0.262, 0.024, 0.2, 4, 0.009), [-0.275, 0.082, 0])
  kit.add(m.teak, new RoundedBoxGeometry(0.236, 0.006, 0.172, 2, 0.002), [-0.275, 0.093, 0])
  kit.add(m.dark, new RoundedBoxGeometry(0.226, 0.004, 0.07, 2, 0.0015), [-0.272, 0.0955, 0])
  kit.add(m.navy, new RoundedBoxGeometry(0.19, 0.009, 0.034, 3, 0.004), [-0.255, 0.0985, 0.062])
  kit.add(m.navy, new RoundedBoxGeometry(0.19, 0.009, 0.034, 3, 0.004), [-0.255, 0.0985, -0.062])
  // Wheel and its stand.
  kit.add(m.cream, new RoundedBoxGeometry(0.018, 0.044, 0.022, 3, 0.006), [-0.338, 0.116, 0])
  const helm = (a: number, r: number) => v(-0.35, 0.138 + Math.sin(a) * r, Math.cos(a) * r)
  for (let i = 0; i < 28; i++) kit.add(m.metal, rod(helm((i / 28) * Math.PI * 2, 0.034), helm(((i + 1) / 28) * Math.PI * 2, 0.034), 0.0019, 6))
  for (let i = 0; i < 6; i++) kit.add(m.metal, rod(helm(0, 0), helm((i / 6) * Math.PI * 2, 0.034), 0.0011, 5))

  // Rig: mast, boom, spreaders, wires.
  const MAST = 0.09
  const HEAD = 0.98
  kit.add(m.metal, rod(v(MAST, 0.1, 0), v(MAST - 0.008, HEAD, 0), 0.0062, 12, 0.72))
  for (const h of [0.42, 0.69]) for (const s of [1, -1]) kit.add(m.metal, rod(v(MAST - 0.003, h, 0), v(MAST - 0.02, h + 0.006, s * 0.062 * (1.15 - h * 0.45)), 0.0021, 6))
  const wire = (a: Vector3, b: Vector3) => kit.add(m.metal, rod(a, b, 0.00085, 4))
  wire(v(0.488, 0.112, 0), v(MAST - 0.006, HEAD - 0.05, 0))
  wire(v(-0.462, 0.085, 0), v(MAST - 0.008, HEAD, 0))
  for (const s of [1, -1]) {
    wire(v(MAST - 0.02, 0.085, s * 0.138), v(MAST - 0.02, 0.426, s * 0.0595))
    wire(v(MAST - 0.02, 0.426, s * 0.0595), v(MAST - 0.02, 0.696, s * 0.052))
    wire(v(MAST - 0.02, 0.696, s * 0.052), v(MAST - 0.007, HEAD - 0.04, 0))
    // Guard rails.
    let last: Vector3[] | null = null
    for (let i = 0; i <= 9; i++) {
      const q = 0.05 + i * 0.1
      const foot = v(along(q, 1), side(q), s * beam(q) * 0.95)
      const top = foot.clone().add(v(0, 0.044, 0))
      kit.add(m.metal, rod(foot, top, 0.0013, 5))
      if (last) {
        wire(last[0], top)
        wire(last[1], foot.clone().lerp(top, 0.52))
      }
      last = [top, foot.clone().lerp(top, 0.52)]
    }
  }
  root.add(kit.build())

  // Sails and boom swing together. Cloth is curved by the wind, deepest a third of the way back.
  const swing = new Group()
  swing.position.set(MAST - 0.006, 0, 0)
  const boomKit = new Kit()
  boomKit.add(m.metal, rod(v(0, 0.172, 0), v(-0.41, 0.178, 0), 0.0052, 10))
  boomKit.add(m.navy, new Body([
    { x: 0, y: 0.183, up: 0.004, down: 0.004, out: 0.005 },
    { x: -0.05, y: 0.185, up: 0.0095, down: 0.007, out: 0.0105 },
    { x: -0.33, y: 0.188, up: 0.008, down: 0.007, out: 0.009 },
    { x: -0.39, y: 0.187, up: 0.003, down: 0.003, out: 0.004 },
  ]).skin(24, 14))
  swing.add(boomKit.build())
  const cloth = (map: Texture, shape: (a: number, b: number) => Vector3) => {
    const mat = m.cloth.clone()
    mat.map = map
    // Sunlight comes through thin cloth, so the side turned away still glows a little.
    mat.emissiveMap = map
    mat.emissive.setScalar(0.3)
    const mesh = new Mesh(sheet(36, 48, shape, false, true), mat)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
  // a runs back from the front edge, b runs up from the foot.
  const belly = (a: number) => Math.sin(Math.PI * Math.pow(a, 0.72))
  const main = cloth(cloths[0], (a, b) => {
    const chord = 0.392 * (1 - b) + 0.03 * b + 0.066 * Math.sin(Math.PI * b) * (0.55 + 0.45 * b)
    return v(-0.004 - a * chord - b * 0.006, 0.192 + b * 0.765 - a * 0.012 * (1 - b), belly(a) * chord * 0.13 * (0.55 + b * 0.5) + a * chord * b * 0.13)
  })
  swing.add(main)
  const stay = (b: number) => v(0.482, 0.135, 0).lerp(v(MAST + 0.004, HEAD - 0.075, 0), b)
  const jib = cloth(cloths[1], (a, b) => {
    const p = stay(b * 0.985)
    const chord = 0.415 * (1 - b) + 0.004
    return p.add(v(-a * chord, a * (1 - b) * -0.008, belly(a) * chord * 0.17 + a * chord * 0.2))
  })
  root.add(swing, jib)
  return {
    root,
    pose({ t }) {
      swing.rotation.y = -0.2 + Math.sin(t * 0.7) * 0.018
      jib.scale.z = 1 + Math.sin(t * 1.6) * 0.045
      main.scale.z = 1 + Math.sin(t * 1.2 + 1) * 0.05
    },
  }
}

// ---------------------------------------------------------------------------------------------- shared

function drawn(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser could not create a 2D canvas for the vehicle paint')
  draw(c)
  const t = new CanvasTexture(canvas)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** The sky the paint and glass reflect: pale at the horizon, deep above, a soft sun, green and blue below. */
function surroundings(renderer: WebGLRenderer): Texture {
  const scene = new Scene()
  const dome = new Mesh(
    new SphereGeometry(10, 48, 32),
    new ShaderMaterial({
      side: BackSide,
      vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 d;
        void main() {
          vec3 n = normalize(d);
          vec3 sky = mix(vec3(0.86, 0.92, 0.97), vec3(0.16, 0.34, 0.66), pow(max(n.y, 0.0), 0.55));
          vec3 ground = mix(vec3(0.34, 0.42, 0.4), vec3(0.1, 0.16, 0.13), pow(max(-n.y, 0.0), 0.6));
          vec3 c = mix(ground, sky, smoothstep(-0.03, 0.03, n.y));
          float sun = max(dot(n, normalize(vec3(0.35, 0.75, 0.55))), 0.0);
          c += vec3(1.0, 0.94, 0.82) * (pow(sun, 700.0) * 30.0 + pow(sun, 30.0) * 0.7);
          // A bank of white cloud low on one side gives long, clean highlights down a curved body.
          c += vec3(0.9) * smoothstep(0.1, 0.2, n.y) * smoothstep(0.5, 0.3, n.y) * smoothstep(0.0, 0.7, n.z);
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    }),
  )
  scene.add(dome)
  const maker = new PMREMGenerator(renderer)
  const map = maker.fromScene(scene, 0.01, 0.1, 100).texture
  maker.dispose()
  dome.geometry.dispose()
  dome.material.dispose()
  return map
}

export interface Fleet {
  vehicles: Record<Mode, Vehicle>
  environment: Texture
  setPalette(p: Palette): void
  dispose(): void
}

export function buildFleet(renderer: WebGLRenderer, palette: Palette): Fleet {
  // Both faces are drawn, since a plate that lies on a skin may be wound either way.
  const paint = (roughness: number) => new MeshPhysicalMaterial({ side: DoubleSide, roughness, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.08 })
  const planks = drawn(16, 512, (c) => {
    c.fillStyle = '#c39a68'
    c.fillRect(0, 0, 16, 512)
    for (let i = 0; i < 26; i++) {
      c.fillStyle = `rgb(${186 + ((i * 37) % 22)} ${144 + ((i * 53) % 20)} ${96 + ((i * 29) % 18)})`
      c.fillRect(0, i * 19.7, 16, 18)
      c.fillStyle = '#4b3b2c'
      c.fillRect(0, i * 19.7 + 18, 16, 1.7)
    }
  })
  planks.wrapS = planks.wrapT = RepeatWrapping
  const lime = css(palette.accent)
  // u runs across the sail and v up it. Panels are sewn level, with battens, and one lime band near the head.
  const sail = (battens: number[]) =>
    drawn(512, 1024, (c) => {
      c.fillStyle = '#fbf7ec'
      c.fillRect(0, 0, 512, 1024)
      c.fillStyle = 'rgb(150 146 134 / 0.42)'
      for (let i = 1; i < 13; i++) c.fillRect(0, i * 79, 512, 2)
      c.fillStyle = 'rgb(120 118 108 / 0.55)'
      for (const b of battens) c.fillRect(150, 1024 * (1 - b), 362, 4)
      c.fillStyle = lime
      c.fillRect(0, 1024 * 0.2, 512, 34)
      c.fillStyle = 'rgb(33 48 74)'
      c.fillRect(0, 0, 10, 1024)
    })
  const cloths = [sail([0.22, 0.42, 0.62]), sail([])]
  const m: Paints = {
    cream: paint(0.38),
    lime: paint(0.42),
    navy: paint(0.36),
    glass: new MeshPhysicalMaterial({ side: DoubleSide, roughness: 0.06, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.25 }),
    metal: new MeshStandardMaterial({ roughness: 0.24, metalness: 1, color: 0xd8dade, side: DoubleSide }),
    dark: new MeshStandardMaterial({ roughness: 0.62, metalness: 0.1, side: DoubleSide }),
    rubber: new MeshStandardMaterial({ side: DoubleSide, roughness: 0.88, metalness: 0 }),
    teak: new MeshStandardMaterial({ side: DoubleSide, roughness: 0.6, metalness: 0, map: planks }),
    leather: new MeshStandardMaterial({ side: DoubleSide, roughness: 0.55, metalness: 0 }),
    cloth: new MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: DoubleSide }),
    lamp: new MeshBasicMaterial({ side: DoubleSide, color: new Color(1, 0.97, 0.86) }),
    red: new MeshBasicMaterial({ side: DoubleSide, color: new Color(0.72, 0.05, 0.05) }),
    green: new MeshBasicMaterial({ side: DoubleSide, color: new Color(0.1, 0.75, 0.35) }),
  }
  const setPalette = (p: Palette) => {
    m.cream.color.copy(toColor([0.9, 0.032, 86]))
    m.lime.color.copy(toColor([p.accent[0] - 0.04, p.accent[1] + 0.02, p.accent[2]]))
    m.navy.color.copy(toColor([0.32, 0.065, 258]))
    m.glass.color.copy(toColor([0.2, 0.04, 255]))
    m.dark.color.copy(toColor([0.3, 0.016, 255]))
    m.rubber.color.copy(toColor([0.24, 0.008, 255]))
    m.leather.color.copy(toColor([0.52, 0.085, 55]))
  }
  setPalette(palette)
  const environment = surroundings(renderer)
  const vehicles: Record<Mode, Vehicle> = { plane: plane(m), car: car(m), train: train(m), boat: boat(m, cloths) }
  return {
    vehicles,
    environment,
    setPalette,
    dispose() {
      for (const one of Object.values(vehicles)) {
        one.root.traverse((o) => {
          if (!(o instanceof Mesh)) return
          o.geometry.dispose()
          ;(o.material as Material).dispose()
        })
      }
      ;[planks, ...cloths, environment].forEach((t) => t.dispose())
    },
  }
}

