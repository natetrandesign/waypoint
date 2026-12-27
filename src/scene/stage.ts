// Draws one frame of the film for a given FrameState. Holds no animation state of its own.
import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { type Vec3, clamp, hash01, lerp, northTangent, rotateAround, slerp, toUnit } from '../geo/math'
import type { City } from '../geo/places'
import type { Mode } from '../state/trip'
import { type MapDetail, loadMapDetail } from './detail'
import type { Film } from './film'
import { buildGlobeGeometry, colorizeLand, ownLand } from './globe'
import { LandMaterial } from './landMaterial'
import { type BeaconPoint, type NameBox, type ScreenPoint, type TownPoint, drawOverlay, drawPlaceNames, drawSky, drawTowns } from './overlay'
import { type Palette, toColor } from './palette'
import { type FrameState, planeAlt } from './timeline'
import { type VehicleSet, buildVehicles } from './vehicles'

const ROUTE_POINTS = 160
const CLOUD_COUNT = 420
const CITY_DOT_RADIUS = 0.0011
/** Below this camera distance the city dots start to shrink. */
const CITY_DOT_FULL_DIST = 0.3
const V = (v: Vec3) => new Vector3(v[0], v[1], v[2])

const HAZE_VERTEX = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`
// Fades the surface into the sky colour toward the horizon, like distance haze.
const HAZE_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
    gl_FragColor = vec4(color, pow(f, 2.6) * strength);
    #include <colorspace_fragment>
  }
`
// Soft glow just outside the edge of the globe.
const GLOW_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform vec3 dusk;
  uniform float duskStrength;
  uniform float strength;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    float f = abs(dot(normalize(vN), normalize(vV)));
    // At night the air nearest the ground still holds the last of the sun.
    vec3 air = mix(color, dusk, smoothstep(0.2, 0.36, f) * duskStrength);
    gl_FragColor = vec4(air, pow(smoothstep(0.0, 0.42, f), 1.6) * strength);
    #include <colorspace_fragment>
  }
`

const OCEAN_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
// Open water lit like the real thing: a little darker away from the sun, with a soft glint where the
// sun bounces toward the camera. The colour itself stays the pastel sea from the palette.
const OCEAN_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform vec3 sunDir;
  uniform float glintStrength;
  varying vec3 vDir;
  void main() {
    vec3 n = normalize(vDir);
    vec3 v = normalize(cameraPosition - vDir);
    float shade = mix(0.88, 1.03, smoothstep(-0.25, 0.9, dot(n, sunDir)));
    float glint = pow(max(dot(n, normalize(sunDir + v)), 0.0), 70.0) * glintStrength;
    gl_FragColor = vec4(color * shade + glint, 1.0);
    #include <colorspace_fragment>
  }
`

const TRAIL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
// A streak that is solid at the vehicle and thins out to nothing behind it, soft at both edges.
const TRAIL_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float along = pow(vUv.x, 1.6);
    float across = 1.0 - smoothstep(0.35, 1.0, abs(vUv.y * 2.0 - 1.0));
    gl_FragColor = vec4(color, along * across * strength);
    #include <colorspace_fragment>
  }
`

// The beam of light standing on the stop the vehicle is heading for: bright at the ground, gone at the top.
const BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    gl_FragColor = vec4(color, pow(1.0 - vUv.y, 1.7) * strength);
    #include <colorspace_fragment>
  }
`

// Towns after dark: a hot point with a soft edge. Bigger towns are larger and brighter.
const LIGHTS_VERTEX = /* glsl */ `
  attribute float weight;
  uniform float size;
  varying float vWeight;
  void main() {
    vWeight = weight;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // Towns further off are smaller, but never so small that they flicker.
    gl_PointSize = max(1.5, size * (0.3 + 1.5 * weight * weight) * clamp(0.9 / -mv.z, 0.35, 1.6));
    gl_Position = projectionMatrix * mv;
  }
`
const LIGHTS_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  varying float vWeight;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float glow = pow(max(0.0, 1.0 - d), 2.4);
    gl_FragColor = vec4(color + glow * glow * 0.35, glow * (0.32 + 0.68 * vWeight));
    #include <colorspace_fragment>
  }
`

/** One strip behind the vehicle in its own space: nose is +X, so the strip runs toward -X. */
function trailStrip(length: number, width: number, x: number, y: number, z: number, splay: number): PlaneGeometry {
  const g = new PlaneGeometry(length, width)
  g.rotateX(-Math.PI / 2)
  g.translate(-length / 2, 0, 0)
  g.rotateY(splay)
  g.translate(x, y, z)
  return g
}

/** A box on the canvas, in its own pixels. */
export interface Area {
  x: number
  y: number
  width: number
  height: number
}

/** The map behind the app's own screens: the route is centred in `area`, names stay between `left` and `right`, and `scale` sizes them. */
export interface Still {
  area: Area
  left: number
  right: number
  scale: number
  /** Another framing to start from. At 0 it is kept as it is, and by 1 the stops are framed in `area`. */
  hold?: { fit: Fit; t: number }
  /** Given when towns can be tapped. The larger ones between `top` and `bottom` are named, and `picked` is ringed. */
  towns?: { picked: City | null; grow: number; top: number; bottom: number }
}

/** How the film's upright frame lies on a still picture: how tall it is, and how far its corner is off the picture's. */
export interface Fit {
  h: number
  x: number
  y: number
}

interface RouteLine {
  line: Line2
  casing: Line2
  /** The whole leg, drawn faintly ahead of the vehicle while it is on this leg. */
  ghost: Line2
}

const UP_Y = new Vector3(0, 1, 0)

export class Stage {
  /** The finished frame: sky, globe and words. This is what the preview shows and the export records. */
  readonly canvas: HTMLCanvasElement
  width: number
  height: number

  private readonly ctx: CanvasRenderingContext2D
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(40, 9 / 16, 0.01, 10)
  private readonly ocean: Mesh<SphereGeometry, ShaderMaterial>
  private readonly land: Mesh<BufferGeometry, LandMaterial>
  private lights: Points<BufferGeometry, ShaderMaterial> | null = null
  private readonly landMaterial = new LandMaterial()
  private readonly lakeMaterial = new MeshBasicMaterial()
  private readonly shoreMaterial = new LineBasicMaterial({ transparent: true, opacity: 0.7 })
  private readonly stateMaterial = new LineBasicMaterial({ transparent: true, opacity: 0 })
  private readonly riverMaterial: LineMaterial
  private readonly roadMaterial: LineMaterial
  private readonly roadCasingMaterial: LineMaterial
  private readonly detailGroup = new Group()
  private readonly trailMaterial = new ShaderMaterial({
    vertexShader: TRAIL_VERTEX,
    fragmentShader: TRAIL_FRAGMENT,
    uniforms: { color: { value: toColor([1, 0, 0]) }, strength: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  })
  /** What each mode leaves behind it: twin contrails for the plane, a V shaped wake for the boat. */
  private readonly trails: Partial<Record<Mode, Group>> = {}
  private disposed = false
  /** Resolves once terrain, lakes, rivers and roads are on the globe. The exporter waits for it. */
  readonly ready: Promise<void>
  private readonly borders: LineSegments<never, LineBasicMaterial>
  private readonly coast: LineSegments<never, LineBasicMaterial>
  private readonly haze: Mesh<SphereGeometry, ShaderMaterial>
  private readonly glow: Mesh<SphereGeometry, ShaderMaterial>
  private readonly clouds: InstancedMesh
  private readonly sun = new DirectionalLight(0xffffff, 2.2)
  private readonly vehicles: VehicleSet
  private readonly vehicleRoot = new Group()
  private readonly shadow: Mesh<CircleGeometry, MeshBasicMaterial>
  private readonly routeGroup = new Group()
  private readonly pinGroup = new Group()
  private readonly graticule: LineSegments<BufferGeometry, LineBasicMaterial>
  private cityDots: InstancedMesh | null = null
  private cityDotSource: Vec3[] | null = null
  private cityDotScale = 1
  private readonly cityDotMaterial = new MeshBasicMaterial({ transparent: true, opacity: 0.9 })
  private routes: RouteLine[] = []
  private pins: Group[] = []
  private pinRing = new MeshBasicMaterial()
  private pinDot = new MeshBasicMaterial()
  private lineMaterial: LineMaterial
  private casingMaterial: LineMaterial
  private ghostMaterial: LineMaterial
  /** Marks the stop the vehicle is heading for: a beam, a turning marker above it and rings on the ground. */
  private readonly beacon = new Group()
  private readonly beam: Mesh<CylinderGeometry, ShaderMaterial>
  private readonly beaconHead: Mesh<OctahedronGeometry, MeshLambertMaterial>
  private readonly beaconRings: Mesh<RingGeometry, MeshBasicMaterial>[] = []
  /** A small, soft copy of the picture under the words. The overlay cuts its frosted cards from it. */
  private readonly frostMid: HTMLCanvasElement
  private readonly frost: HTMLCanvasElement
  private film: Film | null = null
  private palette: Palette
  private unit: number
  private painted = false
  streakStrength = 1
  /** How the last still picture was framed. */
  fit: Fit = { h: 0, x: 0, y: 0 }
  private towns: readonly City[] = []
  private townNames: (NameBox & { town: City })[] = []

  constructor(width: number, height: number, palette: Palette) {
    this.width = width
    this.height = height
    this.unit = height / 1920
    this.palette = palette
    this.canvas = document.createElement('canvas')
    this.canvas.width = width
    this.canvas.height = height
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('This browser could not create a 2D canvas')
    this.ctx = ctx

    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true })
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(width, height, false)
    this.renderer.setClearColor(0x000000, 0)
    this.camera.aspect = width / height

    const geo = buildGlobeGeometry()
    this.ocean = new Mesh(
      new SphereGeometry(1, 256, 128),
      new ShaderMaterial({
        vertexShader: OCEAN_VERTEX,
        fragmentShader: OCEAN_FRAGMENT,
        uniforms: { color: { value: toColor(palette.ocean) }, sunDir: { value: new Vector3(0, 1, 0) }, glintStrength: { value: 0.2 } },
      }),
    )
    this.land = new Mesh(ownLand(geo.land), this.landMaterial)
    this.borders = new LineSegments(geo.borders as never, new LineBasicMaterial({ transparent: true, opacity: 0.34 }))
    this.coast = new LineSegments(geo.coast as never, new LineBasicMaterial({ transparent: true, opacity: 0.95 }))
    this.haze = new Mesh(
      new SphereGeometry(1.004, 96, 48),
      new ShaderMaterial({
        vertexShader: HAZE_VERTEX,
        fragmentShader: HAZE_FRAGMENT,
        uniforms: { color: { value: toColor(palette.atmosphere) }, strength: { value: 0.85 } },
        transparent: true,
        depthWrite: false,
      }),
    )
    this.glow = new Mesh(
      new SphereGeometry(1.07, 96, 48),
      new ShaderMaterial({
        vertexShader: HAZE_VERTEX,
        fragmentShader: GLOW_FRAGMENT,
        uniforms: { color: { value: toColor(palette.atmosphere) }, strength: { value: 0.7 }, dusk: { value: toColor(palette.atmosphere) }, duskStrength: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: BackSide,
      }),
    )
    this.graticule = this.buildGraticule()
    this.scene.add(this.glow, this.ocean, this.graticule, this.land, this.detailGroup, this.borders, this.coast)

    const px = height / 1920
    this.riverMaterial = new LineMaterial({ linewidth: 3.2 * px, transparent: true, opacity: 0 })
    this.roadCasingMaterial = new LineMaterial({ linewidth: 5.5 * px, transparent: true, opacity: 0, depthWrite: false })
    this.roadMaterial = new LineMaterial({ linewidth: 2.6 * px, transparent: true, opacity: 0 })
    for (const m of [this.riverMaterial, this.roadCasingMaterial, this.roadMaterial]) m.resolution.set(width, height)

    this.clouds = this.buildClouds()
    this.scene.add(this.clouds)

    this.lineMaterial = new LineMaterial({ linewidth: (7 * height) / 1920, transparent: true })
    this.casingMaterial = new LineMaterial({ linewidth: (15 * height) / 1920, transparent: true, opacity: 0.28, depthWrite: false })
    this.ghostMaterial = new LineMaterial({ linewidth: (4 * height) / 1920, transparent: true, opacity: 0, depthWrite: false })
    this.lineMaterial.resolution.set(width, height)
    this.casingMaterial.resolution.set(width, height)
    this.ghostMaterial.resolution.set(width, height)
    this.scene.add(this.routeGroup, this.pinGroup)

    this.beam = new Mesh(
      new CylinderGeometry(0.35, 1, 1, 28, 1, true).translate(0, 0.5, 0),
      new ShaderMaterial({
        vertexShader: TRAIL_VERTEX,
        fragmentShader: BEAM_FRAGMENT,
        uniforms: { color: { value: toColor(palette.accent) }, strength: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    )
    this.beaconHead = new Mesh(new OctahedronGeometry(1), new MeshLambertMaterial())
    const ring = new RingGeometry(0.8, 1, 56).rotateX(-Math.PI / 2)
    for (let i = 0; i < 2; i++) {
      const mesh = new Mesh(ring, new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide }))
      this.beaconRings.push(mesh)
      this.beacon.add(mesh)
    }
    this.beam.renderOrder = 5
    this.beaconHead.renderOrder = 6
    this.beacon.add(this.beam, this.beaconHead)
    this.beacon.visible = false
    this.scene.add(this.beacon)

    this.frostMid = document.createElement('canvas')
    this.frostMid.width = Math.ceil(width / 4)
    this.frostMid.height = Math.ceil(height / 4)
    this.frost = document.createElement('canvas')
    this.frost.width = Math.ceil(width / 16)
    this.frost.height = Math.ceil(height / 16)

    this.shadow = new Mesh(new CircleGeometry(1, 28), new MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false }))
    this.shadow.visible = false
    this.scene.add(this.shadow)

    this.vehicles = buildVehicles(palette)
    for (const g of Object.values(this.vehicles.groups)) {
      g.visible = false
      this.vehicleRoot.add(g)
    }
    const trail = (mode: Mode, strips: PlaneGeometry[]) => {
      const group = new Group()
      for (const g of strips) group.add(new Mesh(g, this.trailMaterial))
      group.visible = false
      this.trails[mode] = group
      this.vehicleRoot.add(group)
    }
    trail('plane', [trailStrip(2.6, 0.075, -0.05, -0.05, 0.2, 0), trailStrip(2.6, 0.075, -0.05, -0.05, -0.2, 0)])
    trail('boat', [trailStrip(2.1, 0.16, -0.25, 0.012, 0.06, 0.27), trailStrip(2.1, 0.16, -0.25, 0.012, -0.06, -0.27)])
    this.vehicleRoot.matrixAutoUpdate = false
    this.scene.add(this.vehicleRoot)
    this.scene.add(new AmbientLight(0xffffff, 1.9), this.sun, this.sun.target)
    this.scene.add(this.haze)

    this.setPalette(palette)
    this.ready = loadMapDetail().then((detail) => this.attachDetail(detail))
  }

  /**
   * The same stage at another size. On a phone the map behind the screens and the film take turns on one stage.
   * Lines and pins are sized by `unit`, which is one of the film's 1920 parts of the height unless the picture is a wider shape.
   */
  resize(width: number, height: number, unit = height / 1920): void {
    if (width === this.width && height === this.height && unit === this.unit) return
    this.unit = unit
    this.width = width
    this.height = height
    this.canvas.width = width
    this.canvas.height = height
    this.renderer.setSize(width, height, false)
    const widths: [LineMaterial, number][] = [
      [this.riverMaterial, 3.2],
      [this.roadCasingMaterial, 5.5],
      [this.roadMaterial, 2.6],
      [this.lineMaterial, 7],
      [this.casingMaterial, 15],
      [this.ghostMaterial, 4],
    ]
    for (const [m, w] of widths) {
      m.linewidth = w * unit
      m.resolution.set(width, height)
    }
    this.frostMid.width = Math.ceil(width / 4)
    this.frostMid.height = Math.ceil(height / 4)
    this.frost.width = Math.ceil(width / 16)
    this.frost.height = Math.ceil(height / 16)
  }

  /** Every town in the city list, as a light. Only the night palette shows them. */
  setTowns(towns: readonly City[]): void {
    if (this.lights || this.disposed) return
    this.towns = towns
    const positions = new Float32Array(towns.length * 3)
    const weights = new Float32Array(towns.length)
    towns.forEach((t, i) => {
      positions.set([t.unit[0] * 1.0008, t.unit[1] * 1.0008, t.unit[2] * 1.0008], i * 3)
      // 15,000 people is 0 and 15 million is 1, on a log scale.
      weights[i] = clamp(Math.log10(Math.max(t.population, 15000) / 15000) / 3, 0, 1)
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    g.setAttribute('weight', new BufferAttribute(weights, 1))
    this.lights = new Points(
      g,
      new ShaderMaterial({
        vertexShader: LIGHTS_VERTEX,
        fragmentShader: LIGHTS_FRAGMENT,
        uniforms: { color: { value: toColor(this.palette.night?.lights ?? this.palette.accent) }, size: { value: 10 } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    )
    this.lights.frustumCulled = false
    this.lights.renderOrder = 0.8
    this.lights.visible = !!this.palette.night
    this.scene.add(this.lights)
  }

  private attachDetail(detail: MapDetail): void {
    if (this.disposed) return
    this.landMaterial.setTextures(detail.elevation, detail.landcover)
    const lakes = new Mesh(detail.lakes, this.lakeMaterial)
    const shores = new LineSegments(detail.lakeShores, this.shoreMaterial)
    const states = new LineSegments(detail.states, this.stateMaterial)
    const rivers = new LineSegments2(detail.rivers, this.riverMaterial)
    const roadCasing = new LineSegments2(detail.roads, this.roadCasingMaterial)
    const roads = new LineSegments2(detail.roads, this.roadMaterial)
    // Drawn in this order so roads cross rivers and state lines, never the other way round.
    ;[lakes, shores, states, rivers, roadCasing, roads].forEach((o, i) => {
      o.renderOrder = i * 0.1
      o.frustumCulled = false
      this.detailGroup.add(o)
    })
  }

  /** Faint lines every 15 degrees. They sit under the land, so they only show on water and give the sea a sense of speed. */
  private buildGraticule(): LineSegments<BufferGeometry, LineBasicMaterial> {
    const pts: number[] = []
    const r = 1.00015
    const seg = (lat0: number, lon0: number, lat1: number, lon1: number) => {
      const a = toUnit(lat0, lon0)
      const b = toUnit(lat1, lon1)
      pts.push(a[0] * r, a[1] * r, a[2] * r, b[0] * r, b[1] * r, b[2] * r)
    }
    for (let lon = -180; lon < 180; lon += 15) for (let lat = -80; lat < 80; lat += 1) seg(lat, lon, lat + 1, lon)
    for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 1) seg(lat, lon, lat, lon + 1)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3))
    return new LineSegments(g, new LineBasicMaterial({ transparent: true, opacity: 0.3 }))
  }

  private setCityDots(dots: Vec3[]): void {
    if (this.cityDotSource === dots) return
    this.cityDotSource = dots
    if (this.cityDots) {
      this.scene.remove(this.cityDots)
      this.cityDots.dispose()
    }
    const mesh = new InstancedMesh(new CircleGeometry(CITY_DOT_RADIUS, 32), this.cityDotMaterial, dots.length)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.cityDots = mesh
    this.cityDotScale = 0
    this.scene.add(mesh)
    this.scaleCityDots(1)
  }

  /**
   * The dots are sized for the whole-globe shots. Close in, a fixed size would swell into a blob bigger
   * than the stop pin, so they shrink with the camera distance to stay a small point on the map.
   */
  private scaleCityDots(scale: number): void {
    const mesh = this.cityDots
    const dots = this.cityDotSource
    if (!mesh || !dots || Math.abs(scale - this.cityDotScale) < 0.01 * this.cityDotScale) return
    this.cityDotScale = scale
    const m = new Matrix4()
    const q = new Quaternion()
    const forward = new Vector3(0, 0, 1)
    const size = new Vector3(scale, scale, scale)
    dots.forEach((d, i) => {
      const dir = V(d)
      q.setFromUnitVectors(forward, dir)
      m.compose(dir.clone().multiplyScalar(1.0006), q, size)
      mesh.setMatrixAt(i, m)
    })
    mesh.instanceMatrix.needsUpdate = true
  }

  private buildClouds(): InstancedMesh {
    const mesh = new InstancedMesh(
      new IcosahedronGeometry(1, 2),
      new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }),
      CLOUD_COUNT,
    )
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    const m = new Matrix4()
    const q = new Quaternion()
    const up = new Vector3(0, 1, 0)
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const y = 1 - 2 * hash01(i * 5 + 1)
      const phi = hash01(i * 5 + 2) * Math.PI * 2
      const r = Math.sqrt(1 - y * y)
      const dir = new Vector3(r * Math.cos(phi), y, r * Math.sin(phi))
      const size = 0.004 + hash01(i * 5 + 3) * 0.011
      q.setFromUnitVectors(up, dir)
      m.compose(dir.clone().multiplyScalar(1.016 + hash01(i * 5 + 4) * 0.03), q, new Vector3(size * 1.5, size * 0.5, size * 1.1))
      mesh.setMatrixAt(i, m)
    }
    return mesh
  }

  setPalette(p: Palette): void {
    if (this.palette === p && this.painted) return
    this.painted = true
    this.palette = p
    const night = p.night
    this.ocean.material.uniforms.glintStrength.value = night ? 0 : 0.2
    this.glow.material.uniforms.dusk.value = toColor(night?.dusk ?? p.atmosphere)
    this.glow.material.uniforms.duskStrength.value = night ? 1 : 0
    this.clouds.visible = !night
    // Seen edge on, the haze would draw a pale seam between the ground and the dusk, so by night it lies closer.
    this.haze.scale.setScalar(night ? 0.9972 : 1)
    if (this.lights) {
      this.lights.visible = !!night
      if (night) this.lights.material.uniforms.color.value = toColor(night.lights)
    }
    this.ocean.material.uniforms.color.value = toColor(p.ocean)
    colorizeLand(this.land.geometry, p)
    this.borders.material.color.copy(toColor(p.ink))
    this.landMaterial.setPalette(p)
    this.lakeMaterial.color.copy(toColor(p.ocean))
    this.riverMaterial.color.copy(toColor(p.ocean))
    this.shoreMaterial.color.copy(toColor(p.border))
    this.stateMaterial.color.copy(toColor(p.ink))
    this.roadMaterial.color.copy(toColor(p.road))
    this.roadCasingMaterial.color.copy(toColor(p.ink))
    this.graticule.material.color.copy(toColor(p.border))
    this.cityDotMaterial.color.copy(toColor(p.border))
    this.coast.material.color.copy(toColor(p.border))
    this.haze.material.uniforms.color.value = toColor(p.atmosphere)
    this.glow.material.uniforms.color.value = toColor(p.atmosphere)
    this.lineMaterial.color.copy(toColor(p.accent))
    // By night the route lights the ground beside it. By day it needs a dark edge.
    this.casingMaterial.color.copy(toColor(night ? p.accent : p.ink))
    this.casingMaterial.opacity = night ? 0.2 : 0.28
    this.ghostMaterial.color.copy(toColor(p.accent))
    this.beam.material.uniforms.color.value = toColor(p.accent)
    this.beaconHead.material.color.copy(toColor(p.accent))
    for (const r of this.beaconRings) r.material.color.copy(toColor(p.accent))
    this.pinRing.color.copy(toColor(p.ink))
    this.pinDot.color.copy(toColor(p.accent))
    this.shadow.material.color.copy(toColor(p.ink))
    this.trailMaterial.uniforms.color.value = toColor(p.snow)
    this.vehicles.setPalette(p)
  }

  setFilm(film: Film | null): void {
    this.film = film
    for (const r of this.routes) {
      r.line.geometry.dispose()
      r.casing.geometry.dispose()
      r.ghost.geometry.dispose()
    }
    this.routeGroup.clear()
    this.pinGroup.clear()
    this.routes = []
    this.pins = []
    if (!film) return
    this.setCityDots(film.cityDots)

    for (const leg of film.timeline.legs) {
      const pts: number[] = []
      for (let i = 0; i < ROUTE_POINTS; i++) {
        const u = i / (ROUTE_POINTS - 1)
        const p = slerp(leg.a, leg.b, u)
        const r = 1.0009 + planeAlt(leg.cruiseAlt, u)
        pts.push(p[0] * r, p[1] * r, p[2] * r)
      }
      const make = (material: LineMaterial, order: number) => {
        const g = new LineGeometry()
        g.setPositions(pts)
        const line = new Line2(g, material)
        line.renderOrder = order
        line.frustumCulled = false
        this.routeGroup.add(line)
        return line
      }
      this.routes.push({ ghost: make(this.ghostMaterial, 0.9), casing: make(this.casingMaterial, 1), line: make(this.lineMaterial, 2) })
    }

    const circle = new CircleGeometry(1, 36)
    for (const stop of film.timeline.stops) {
      const pin = new Group()
      const ring = new Mesh(circle, this.pinRing)
      const dot = new Mesh(circle, this.pinDot)
      dot.scale.setScalar(0.62)
      dot.position.z = 0.01
      ring.renderOrder = 3
      dot.renderOrder = 4
      pin.add(ring, dot)
      pin.position.copy(V(stop)).multiplyScalar(1.0011)
      pin.lookAt(V(stop).multiplyScalar(2))
      this.pinGroup.add(pin)
      this.pins.push(pin)
    }
  }

  /** A slow turn of the bare globe, shown before any stop exists. */
  private idleState(seconds: number): FrameState {
    const focus = toUnit(18, -30 + seconds * 6)
    return {
      t: seconds,
      phase: 'intro',
      focus,
      focusAlt: 0,
      heading: rotateAround(northTangent(focus), focus, 0.12),
      cam: { dist: 4.3, pitch: 88, fov: 38, yaw: 0 },
      vehicle: null,
      legProgress: [],
      stopReveal: [],
      card: null,
      leg: null,
      speed: 0,
      titleAlpha: 0,
      outroAlpha: 0,
    }
  }

  /** Before any stop exists, the app's own screens look out over the horizon, moving slowly east across Europe. */
  private windowSeat(seconds: number): FrameState {
    const focus = toUnit(43.5, 3 + seconds * 0.12)
    return { ...this.idleState(0), t: seconds, focus, heading: rotateAround(northTangent(focus), focus, -0.55), cam: { dist: 0.62, pitch: 21, fov: 46, yaw: 0 } }
  }

  /**
   * The film frames the route in a 9:16 picture. The app's own screens have other shapes with panels over them, so the
   * same shot is slid and scaled, without moving the camera, until the stops fill the open area.
   */
  private frameStops(area: Area): Fit {
    this.camera.aspect = 9 / 16
    this.camera.clearViewOffset()
    this.camera.updateMatrixWorld()
    const xs: number[] = []
    const ys: number[] = []
    const v = new Vector3()
    for (const stop of this.film?.timeline.stops ?? []) {
      const p = V(stop)
      if (p.dot(this.camera.position.clone().sub(p)) <= 0) continue
      v.copy(p).project(this.camera)
      xs.push(v.x * 0.5 + 0.5)
      ys.push(-v.y * 0.5 + 0.5)
    }
    const [x0, x1, y0, y1] = xs.length ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] : [0.5, 0.5, 0.5, 0.5]
    const fit = Math.min(area.width / Math.max(((x1 - x0) * 9) / 16, 0.01), area.height / Math.max(y1 - y0, 0.01))
    // One place has no size of its own to fit, so it is not brought as close.
    const tall = 1920 * this.unit
    const h = clamp(fit, tall * 0.5, tall * (xs.length > 1 ? 2.4 : 1.6))
    const w = (h * 9) / 16
    return { h, x: ((x0 + x1) / 2) * w - (area.x + area.width / 2), y: ((y0 + y1) / 2) * h - (area.y + area.height / 2) }
  }

  /** The map from straight above, before there is a route to frame. */
  overview(focus: Vec3, dist: number): FrameState {
    return { ...this.idleState(0), focus, heading: northTangent(focus), cam: { dist, pitch: 86, fov: 38, yaw: 0 } }
  }

  /** The place on the globe under a point of the last picture, or null past the globe's edge. */
  under(x: number, y: number): Vec3 | null {
    const eye = this.camera.position
    const ray = new Vector3((x / this.width) * 2 - 1, 1 - (y / this.height) * 2, 0.5).unproject(this.camera).sub(eye).normalize()
    const b = eye.dot(ray)
    const inside = b * b - (eye.lengthSq() - 1)
    if (inside < 0) return null
    const p = eye.clone().addScaledVector(ray, -b - Math.sqrt(inside)).normalize()
    return [p.x, p.y, p.z]
  }

  /** Where a place is in the last picture, or null when it is round the back of the globe. */
  whereIs(place: Vec3): { x: number; y: number } | null {
    const p = V(place)
    if (p.dot(this.camera.position.clone().sub(p)) <= 0) return null
    p.project(this.camera)
    return p.z < 1 ? { x: (p.x * 0.5 + 0.5) * this.width, y: (-p.y * 0.5 + 0.5) * this.height } : null
  }

  /** The town someone means by a tap: the name that was tapped, or else a town within `reach`, where size counts as well as distance. */
  townAt(x: number, y: number, reach: number): City | null {
    const named = this.townNames.find((n) => x > n.x0 - reach / 4 && x < n.x1 + reach / 4 && Math.abs(y - n.y) < reach / 2)
    if (named) return named.town
    let best: City | null = null
    let most = -Infinity
    for (const { town, x: tx, y: ty } of this.townPoints()) {
      const away = Math.hypot(tx - x, ty - y) / reach
      if (away > 1) continue
      const score = Math.log10(town.population) - 3 * away
      if (score > most) {
        most = score
        best = town
      }
    }
    return best
  }

  /** Every town in the last picture, largest first. */
  private *townPoints(): Generator<TownPoint<City>> {
    for (const town of this.towns) {
      const at = this.whereIs(town.unit)
      if (at && at.x > 0 && at.x < this.width && at.y > 0 && at.y < this.height) yield { town, ...at }
    }
  }

  /** The light the picture gives off, as a CSS colour: bright places count for most, as they do in a dark cabin. */
  glowColor(): string {
    const small = this.frost.getContext('2d', { willReadFrequently: true })
    if (!small) throw new Error('This browser could not create a 2D canvas to measure the light')
    small.drawImage(this.canvas, 0, 0, this.frost.width, this.frost.height)
    const { data } = small.getImageData(0, 0, this.frost.width, this.frost.height)
    let [r, g, b, total] = [0, 0, 0, 0]
    for (let i = 0; i < data.length; i += 4) {
      const weight = ((data[i] * 2 + data[i + 1] * 3 + data[i + 2]) / 1530) ** 3
      r += data[i] * weight
      g += data[i + 1] * weight
      b += data[i + 2] * weight
      total += weight
    }
    if (total === 0) return 'rgb(128 140 170)'
    return `rgb(${Math.round(r / total)} ${Math.round(g / total)} ${Math.round(b / total)})`
  }

  /**
   * With a still view given, the film's words are left off and each place is named beside its pin instead.
   * It is for the map behind the app's own screens. The film and the export never pass one.
   */
  render(frame: FrameState | null, idleSeconds = 0, still: Still | null = null): void {
    const state = frame ?? (still ? this.windowSeat(idleSeconds) : this.idleState(idleSeconds))
    const up = V(state.focus)
    const travel = V(state.heading)
    const heading = travel.clone().applyAxisAngle(up, state.cam.yaw)
    const pitch = (state.cam.pitch * Math.PI) / 180
    const dist = state.cam.dist
    const vehicleIn = state.vehicle ? clamp(state.vehicle.scale, 0, 1) : 0

    const anchor = up.clone().multiplyScalar(1 + state.focusAlt + dist * 0.02 * vehicleIn)
    const back = heading.clone().multiplyScalar(-Math.cos(pitch)).addScaledVector(up, Math.sin(pitch))
    this.camera.position.copy(anchor).addScaledVector(back, dist)
    // Look a little ahead of the vehicle so it sits in the lower third with the road in front of it.
    // On the closing shot, aim a little below the middle of the route. The route then sits in the upper
    // part of the frame, clear of the mileage block.
    const target = anchor.clone().addScaledVector(travel, dist * 0.2 * vehicleIn).addScaledVector(heading, -dist * 0.05 * state.outroAlpha)
    this.camera.up.copy(heading).multiplyScalar(Math.sin(pitch)).addScaledVector(up, Math.cos(pitch))
    this.camera.lookAt(target)
    this.camera.fov = state.cam.fov
    this.camera.near = Math.max(0.0004, dist * 0.03)
    this.camera.far = this.camera.position.length() + 1.3
    this.camera.aspect = this.width / this.height
    this.camera.clearViewOffset()
    this.camera.updateMatrixWorld()
    // How tall the film's frame would be at this framing. Pins keep one size on screen whatever it is.
    let framed = this.height
    if (still && frame) {
      const goal = this.frameStops(still.area)
      const { fit, t } = still.hold ?? { fit: goal, t: 1 }
      this.fit = { h: lerp(fit.h, goal.h, t), x: lerp(fit.x, goal.x, t), y: lerp(fit.y, goal.y, t) }
      framed = this.fit.h
      this.camera.setViewOffset((framed * 9) / 16, framed, this.fit.x, this.fit.y, this.width, this.height)
      this.camera.updateMatrixWorld()
    }
    // From the window the horizon sits in the upper part of the open area, with the ground below the words.
    else if (still) this.camera.setViewOffset(this.width, this.height, 0, this.height * 0.5 - (still.area.y + still.area.height * (this.width > this.height ? 0.42 : 0.62)), this.width, this.height)

    const right = new Vector3().crossVectors(heading, up)
    this.sun.target.position.copy(anchor)
    this.sun.position.copy(anchor).addScaledVector(up, 1).addScaledVector(right, 0.7).addScaledVector(heading, -0.5)

    // Small detail fades in as the camera comes down, so the whole-globe shots stay clean.
    const closeness = clamp((Math.log(1.5) - Math.log(dist)) / (Math.log(1.5) - Math.log(0.22)), 0, 1)
    this.scaleCityDots(Math.min(1, dist / CITY_DOT_FULL_DIST))
    // By night the towns are lit, so the plain dots step aside.
    if (this.cityDots) this.cityDots.visible = !this.palette.night
    if (this.lights) this.lights.material.uniforms.size.value = Math.min(this.height, this.width * 2) * (frame ? 0.014 + 0.012 * closeness : 0.006 + 0.008 * closeness)
    const sunDir = this.sun.position.clone().sub(anchor).normalize()
    this.landMaterial.uniforms.sunDir.value.copy(sunDir)
    this.ocean.material.uniforms.sunDir.value.copy(sunDir)
    this.landMaterial.uniforms.closeness.value = closeness
    this.stateMaterial.opacity = 0.2 * closeness
    this.riverMaterial.opacity = 0.95 * closeness
    this.roadMaterial.opacity = 0.9 * closeness
    this.roadCasingMaterial.opacity = 0.16 * closeness
    this.detailGroup.children.forEach((o, i) => {
      if (i > 1) o.visible = closeness > 0.01
    })

    // Where the vehicle is heading: the rest of the leg drawn faintly, and a beacon standing on the stop.
    const legU = state.leg ? state.leg.u : 0
    const ahead = state.leg && !still ? clamp((legU - 0.03) / 0.08, 0, 1) * clamp((0.96 - legU) / 0.08, 0, 1) : 0
    this.ghostMaterial.opacity = 0.5 * ahead
    this.routes.forEach((r, i) => {
      const count = Math.round((state.legProgress[i] ?? 0) * (ROUTE_POINTS - 1))
      r.line.geometry.instanceCount = count
      r.casing.geometry.instanceCount = count
      r.line.visible = r.casing.visible = count > 0
      r.ghost.visible = ahead > 0.001 && state.leg?.index === i
    })
    let beaconPoint: BeaconPoint | null = null
    this.beacon.visible = false
    if (this.film && state.leg && ahead > 0.001) {
      const to = V(this.film.timeline.legs[state.leg.index].b)
      // Sized from the camera, so it reads at any zoom, and it grows as the vehicle closes in.
      const size = dist * 0.55 + this.camera.position.distanceTo(to) * 0.22
      this.beacon.visible = true
      this.beacon.position.copy(to).multiplyScalar(1.001)
      this.beacon.quaternion.setFromUnitVectors(UP_Y, to)
      this.beam.scale.set(size * 0.014, size * 0.5 * ahead, size * 0.014)
      this.beam.material.uniforms.strength.value = 0.9 * ahead
      const headHeight = size * 0.17
      this.beaconHead.position.set(0, headHeight + Math.sin(state.t * 2.2) * size * 0.006, 0)
      this.beaconHead.scale.set(size * 0.022 * ahead, size * 0.034 * ahead, size * 0.022 * ahead)
      this.beaconHead.rotation.y = state.t * 1.7
      this.beaconRings.forEach((r, i) => {
        const phase = (state.t * 0.55 + i * 0.5) % 1
        r.scale.setScalar(size * (0.018 + 0.07 * phase))
        r.material.opacity = (1 - phase) * 0.85 * ahead
      })
      // The name tag hangs above the marker. It is hidden when the globe is in the way.
      const top = to.clone().multiplyScalar(1.001 + headHeight + size * 0.05)
      const ray = top.clone().sub(this.camera.position)
      const reach = ray.length()
      ray.divideScalar(reach)
      const along = clamp(-this.camera.position.dot(ray), 0, reach)
      const clear = this.camera.position.clone().addScaledVector(ray, along).length() > 1.0004
      const v = top.clone().project(this.camera)
      if (clear && v.z < 1) beaconPoint = { x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height, alpha: ahead }
    }
    this.pins.forEach((pin, i) => {
      const reveal = state.stopReveal[i] ?? 0
      pin.visible = reveal > 0.001
      pin.scale.setScalar(Math.max(0.0001, reveal * dist * 0.0135 * (still ? (0.72 * 1920 * this.unit) / framed : 1)))
    })

    for (const g of Object.values(this.vehicles.groups)) g.visible = false
    for (const g of Object.values(this.trails)) g.visible = false
    this.shadow.visible = false
    if (state.vehicle && state.vehicle.scale > 0.001) this.placeVehicle(state, dist)

    this.renderer.render(this.scene, this.camera)

    const points: ScreenPoint[] = []
    if (this.film) {
      const v = new Vector3()
      for (const stop of this.film.timeline.stops) {
        const p = V(stop)
        const facing = p.dot(this.camera.position.clone().sub(p)) > 0
        v.copy(p).project(this.camera)
        points.push({ x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height, visible: facing && v.z < 1 })
      }
    }

    drawSky(this.ctx, this.width, this.height, this.palette)
    this.ctx.drawImage(this.renderer.domElement, 0, 0, this.width, this.height)
    if (frame && still) {
      const names = { right: still.right, top: 0, bottom: this.height, gap: 42 * still.scale, left: still.left }
      const taken = this.film ? drawPlaceNames(this.ctx, this.film, this.palette, points, still.scale, state.stopReveal, names) : []
      const { towns } = still
      const at = towns?.picked && this.whereIs(towns.picked.unit)
      this.townNames = towns ? drawTowns(this.ctx, this.palette, this.townPoints(), at ? { town: towns.picked!, ...at } : null, towns.grow, points, taken, still.scale, { ...names, top: towns.top, bottom: towns.bottom }) : []
    }
    if (this.film && frame && !still) {
      const mid = this.frostMid.getContext('2d')
      const small = this.frost.getContext('2d')
      if (!mid || !small) throw new Error('This browser could not create a 2D canvas for the frosted cards')
      mid.drawImage(this.canvas, 0, 0, this.frostMid.width, this.frostMid.height)
      small.drawImage(this.frostMid, 0, 0, this.frost.width, this.frost.height)
      drawOverlay(this.ctx, this.width, this.height, state, this.film, this.palette, points, this.streakStrength, this.frost, beaconPoint)
    }
  }

  private placeVehicle(state: FrameState, dist: number): void {
    const v = state.vehicle!
    const mode: Mode = v.mode
    const size = dist * 0.27 * v.scale
    const up = V(v.pos)
    const forward = V(v.heading).applyAxisAngle(new Vector3().crossVectors(V(v.heading), up).normalize(), v.climb)
    const side = new Vector3().crossVectors(forward, up).normalize()
    const top = new Vector3().crossVectors(side, forward).normalize()

    // Small motions that tell the modes apart: the plane banks, the boat rolls, the car and train sit flat.
    const wobble = new Matrix4()
    let lift = 0
    if (mode === 'plane') {
      wobble.makeRotationX(Math.sin(state.t * 1.4) * 0.1)
      lift = size * 0.1
    } else if (mode === 'boat') {
      wobble.makeRotationX(Math.sin(state.t * 2.3) * 0.09).multiply(new Matrix4().makeRotationZ(Math.sin(state.t * 1.7) * 0.05))
      lift = Math.sin(state.t * 2.3) * size * 0.012
    } else if (mode === 'car') {
      lift = Math.abs(Math.sin(state.t * 9)) * size * 0.008
    }

    const position = up.clone().multiplyScalar(1.0009 + v.alt).addScaledVector(top, lift + size * 0.03)
    const basis = new Matrix4().makeBasis(forward, top, side).multiply(wobble)
    basis.scale(new Vector3(size, size, size)).setPosition(position)
    this.vehicleRoot.matrix.copy(basis)
    this.vehicleRoot.matrixWorldNeedsUpdate = true
    this.vehicles.groups[mode].visible = true
    const trail = this.trails[mode]
    if (trail) {
      trail.visible = true
      // The trail only shows while the vehicle is moving, and grows with its speed.
      this.trailMaterial.uniforms.strength.value = (mode === 'plane' ? 0.85 : 0.7) * clamp(state.speed * 1.6, 0, 1) * v.scale
    }

    this.shadow.visible = true
    this.shadow.position.copy(up).multiplyScalar(1.0007)
    this.shadow.lookAt(up.clone().multiplyScalar(2))
    const spread = 1 + v.alt / Math.max(dist, 1e-4)
    this.shadow.scale.set(size * 0.42 * spread, size * 0.26 * spread, 1)
    this.shadow.material.opacity = 0.22 / spread
  }

  dispose(): void {
    this.disposed = true
    this.setFilm(null)
    this.landMaterial.dispose()
    this.land.geometry.dispose()
    this.lights?.geometry.dispose()
    this.lights?.material.dispose()
    this.ocean.material.dispose()
    this.trailMaterial.dispose()
    for (const g of Object.values(this.trails)) for (const m of g.children) (m as Mesh).geometry.dispose()
    this.lakeMaterial.dispose()
    this.shoreMaterial.dispose()
    this.stateMaterial.dispose()
    this.riverMaterial.dispose()
    this.roadMaterial.dispose()
    this.roadCasingMaterial.dispose()
    this.vehicles.dispose()
    this.ocean.geometry.dispose()
    this.haze.geometry.dispose()
    this.glow.geometry.dispose()
    this.clouds.geometry.dispose()
    this.graticule.geometry.dispose()
    this.cityDots?.dispose()
    this.cityDotMaterial.dispose()
    this.shadow.geometry.dispose()
    this.lineMaterial.dispose()
    this.casingMaterial.dispose()
    this.ghostMaterial.dispose()
    this.beam.geometry.dispose()
    this.beam.material.dispose()
    this.beaconHead.geometry.dispose()
    this.beaconHead.material.dispose()
    this.beaconRings[0].geometry.dispose()
    for (const r of this.beaconRings) r.material.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
