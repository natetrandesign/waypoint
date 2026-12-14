// Low-poly vehicles built from primitives. Each is about one unit long, nose toward +X, up is +Y.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  Shape,
} from 'three'
import type { Mode } from '../state/trip'
import { type Palette, toColor } from './palette'

interface Mats {
  body: MeshLambertMaterial
  accent: MeshLambertMaterial
  ink: MeshLambertMaterial
  blue: MeshLambertMaterial
}

const box = (w: number, h: number, d: number, m: MeshLambertMaterial, x = 0, y = 0, z = 0) => {
  const mesh = new Mesh(new BoxGeometry(w, h, d), m)
  mesh.position.set(x, y, z)
  return mesh
}

function plane(m: Mats): Group {
  const g = new Group()
  const fuselage = new Mesh(new CapsuleGeometry(0.075, 0.74, 6, 14), m.body)
  fuselage.rotation.z = -Math.PI / 2
  g.add(fuselage)
  const nose = new Mesh(new ConeGeometry(0.03, 0.08, 10), m.ink)
  nose.rotation.z = -Math.PI / 2
  nose.position.x = 0.47
  g.add(nose)
  for (const side of [1, -1]) {
    // Negative rotation sweeps the wing back toward the tail.
    const wing = box(0.2, 0.02, 0.5, m.body, -0.02, -0.01, side * 0.28)
    wing.rotation.y = -side * 0.38
    g.add(wing)
    const tip = box(0.2, 0.024, 0.09, m.accent, -0.104, -0.01, side * 0.49)
    tip.rotation.y = -side * 0.38
    g.add(tip)
    const engine = new Mesh(new CylinderGeometry(0.032, 0.032, 0.13, 10), m.blue)
    engine.rotation.z = Math.PI / 2
    engine.position.set(0.04, -0.05, side * 0.2)
    g.add(engine)
    const tailplane = box(0.12, 0.018, 0.2, m.body, -0.4, 0.02, side * 0.11)
    tailplane.rotation.y = -side * 0.3
    g.add(tailplane)
  }
  const fin = box(0.16, 0.19, 0.02, m.accent, -0.4, 0.12, 0)
  fin.rotation.z = 0.5
  g.add(fin)
  g.add(box(0.5, 0.022, 0.152, m.ink, 0.06, 0.028, 0))
  return g
}

function wheels(g: Group, m: Mats, xs: number[], y: number, z: number, r: number): void {
  for (const x of xs) {
    for (const side of [1, -1]) {
      const w = new Mesh(new CylinderGeometry(r, r, 0.05, 12), m.ink)
      w.rotation.x = Math.PI / 2
      w.position.set(x, y, side * z)
      g.add(w)
    }
  }
}

function car(m: Mats): Group {
  const g = new Group()
  g.add(box(0.78, 0.15, 0.36, m.accent, 0, 0.14, 0))
  g.add(box(0.4, 0.14, 0.31, m.body, -0.05, 0.28, 0))
  g.add(box(0.41, 0.085, 0.318, m.ink, -0.05, 0.275, 0))
  g.add(box(0.36, 0.03, 0.3, m.body, -0.05, 0.345, 0))
  g.add(box(0.03, 0.05, 0.3, m.body, 0.385, 0.16, 0))
  wheels(g, m, [0.24, -0.26], 0.075, 0.18, 0.075)
  // Roof rack with a bag, because this is a trip.
  g.add(box(0.2, 0.06, 0.2, m.blue, -0.08, 0.39, 0))
  return g
}

function train(m: Mats): Group {
  const g = new Group()
  const carLength = 0.42
  for (let i = 0; i < 3; i++) {
    const x = 0.46 - i * (carLength + 0.04)
    g.add(box(carLength, 0.2, 0.2, m.body, x, 0.15, 0))
    g.add(box(carLength + 0.002, 0.05, 0.204, m.accent, x, 0.09, 0))
    g.add(box(carLength - 0.08, 0.06, 0.206, m.ink, x, 0.19, 0))
    g.add(box(carLength - 0.04, 0.02, 0.16, m.blue, x, 0.26, 0))
    wheels(g, m, [x + 0.13, x - 0.13], 0.035, 0.085, 0.035)
  }
  const nose = new Mesh(new CapsuleGeometry(0.1, 0.1, 4, 10), m.body)
  nose.rotation.z = -Math.PI / 2
  nose.scale.set(1, 1, 1)
  nose.position.set(0.7, 0.15, 0)
  g.add(nose)
  g.add(box(0.06, 0.05, 0.16, m.ink, 0.76, 0.19, 0))
  // Centre the three cars around the origin.
  g.children.forEach((c) => (c.position.x -= 0.1))
  return g
}

function boat(m: Mats): Group {
  const g = new Group()
  const outline = new Shape()
  outline.moveTo(0.5, 0)
  outline.quadraticCurveTo(0.2, 0.2, -0.4, 0.16)
  outline.lineTo(-0.45, 0)
  outline.lineTo(-0.4, -0.16)
  outline.quadraticCurveTo(0.2, -0.2, 0.5, 0)
  const hull = new Mesh(new ExtrudeGeometry(outline, { depth: 0.12, bevelEnabled: false }), m.body)
  hull.rotation.x = -Math.PI / 2
  hull.position.y = 0.0
  g.add(hull)
  g.add(box(0.8, 0.025, 0.3, m.accent, 0, 0.125, 0))
  g.add(box(0.24, 0.09, 0.18, m.blue, -0.18, 0.18, 0))
  const mast = new Mesh(new CylinderGeometry(0.012, 0.012, 0.7, 8), m.ink)
  mast.position.set(0.05, 0.47, 0)
  g.add(mast)
  const sail = (pts: number[], mat: MeshLambertMaterial) => {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3))
    geo.computeVertexNormals()
    g.add(new Mesh(geo, mat))
  }
  sail([0.035, 0.8, 0, 0.035, 0.2, 0, -0.36, 0.2, 0.04], m.body)
  sail([0.065, 0.74, 0, 0.42, 0.18, -0.03, 0.065, 0.18, 0], m.accent)
  return g
}

export interface VehicleSet {
  groups: Record<Mode, Group>
  setPalette(p: Palette): void
  dispose(): void
}

export function buildVehicles(palette: Palette): VehicleSet {
  const mats: Mats = {
    body: new MeshLambertMaterial({ side: DoubleSide }),
    accent: new MeshLambertMaterial({ side: DoubleSide }),
    ink: new MeshLambertMaterial(),
    blue: new MeshLambertMaterial(),
  }
  const setPalette = (p: Palette) => {
    mats.body.color.copy(toColor([0.985, 0.012, 95]))
    mats.accent.color.copy(toColor([p.accent[0] - 0.05, p.accent[1] + 0.07, p.accent[2] - 6]))
    mats.ink.color.copy(toColor(p.ink))
    mats.blue.color.copy(toColor([p.ocean[0] - 0.16, p.ocean[1] + 0.04, p.ocean[2] + 6]))
  }
  setPalette(palette)
  const groups: Record<Mode, Group> = { plane: plane(mats), car: car(mats), train: train(mats), boat: boat(mats) }
  return {
    groups,
    setPalette,
    dispose() {
      for (const g of Object.values(groups)) {
        g.traverse((o) => {
          if (o instanceof Mesh) o.geometry.dispose()
        })
      }
      Object.values(mats).forEach((m) => m.dispose())
    },
  }
}
