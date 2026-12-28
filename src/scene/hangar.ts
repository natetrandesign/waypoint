// Draws the vehicle of the moment over the finished world, in a space of its own where the vehicle is one unit long.
// On the globe a car is a hundredth of a unit across, too small for clean shadows. Here it has room for them.
import {
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Matrix4,
  Mesh,
  NeutralToneMapping,
  NoToneMapping,
  VSMShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  Vector3,
  type WebGLRenderer,
} from 'three'
import type { Mode } from '../state/trip'
import { type Palette, toColor } from './palette'
import { type Fleet, buildFleet } from './vehicles'

export interface Placement {
  mode: Mode
  at: Vector3
  up: Vector3
  forward: Vector3
  /** Length of the vehicle, in globe radii. */
  size: number
  /** Height above the ground, in globe radii. */
  height: number
  climb: number
  bank: number
  air: number
  /** Distance covered, in lengths of the vehicle. */
  run: number
  speed: number
  t: number
}

/** The plane stands this high on its wheels. */
const WHEELS_DOWN = 0.108

const FLAT_VERTEX = /* glsl */ `
  varying vec2 vAt;
  void main() {
    vAt = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const NOISE = /* glsl */ `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.1 + 7.0) + 0.2 * vnoise(p * 4.3 + 19.0);
  }
`
// Foam left on the water: a white curl at the bow, two arms that open behind, and churned water between them.
const WAKE_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float run;
  uniform float t;
  varying vec2 vAt;
  ${NOISE}
  void main() {
    float behind = 0.47 - vAt.x;
    float z = abs(vAt.y);
    float arm = 0.012 + behind * 0.2;
    float hull = 0.15 * smoothstep(0.0, 0.5, behind);
    float fade = exp(-behind * 0.8) * smoothstep(0.0, 0.05, behind);
    // The foam stays where it was made, so it slides back as the boat goes on.
    vec2 still = vec2(vAt.x + run, vAt.y);
    float n = fbm(still * vec2(9.0, 15.0) + t * 0.06);
    float fine = fbm(still * vec2(34.0, 46.0));
    float width = 0.012 + behind * 0.055;
    float ridge = exp(-pow((z - max(arm, hull)) / width, 2.0));
    float churn = smoothstep(0.17, 0.02, z) * smoothstep(0.85, 1.15, behind) * exp(-(behind - 0.95) * 0.5);
    float a = ridge * smoothstep(0.3, 0.62, n + 0.12) * 0.95 + churn * smoothstep(0.34, 0.66, n * 0.6 + fine * 0.42) * 0.8;
    a += exp(-pow((z - hull - 0.006) / 0.012, 2.0)) * step(behind, 1.0) * 0.55 * smoothstep(0.3, 0.6, fine + 0.1);
    gl_FragColor = vec4(color, clamp(a * fade * strength, 0.0, 1.0) * (1.0 - smoothstep(2.6, 3.4, behind)));
    #include <colorspace_fragment>
  }
`
// Vapour behind an engine: nothing right at the exhaust, then a clean line that softens and thins.
const VAPOUR_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float strength;
  uniform float run;
  varying vec2 vAt;
  ${NOISE}
  void main() {
    float behind = -vAt.x;
    float z = min(abs(vAt.y - 0.156), abs(vAt.y + 0.156));
    float width = 0.011 + behind * 0.0165;
    float n = fbm(vec2(vAt.x + run, vAt.y * 3.0) * vec2(7.0, 11.0));
    float a = exp(-pow(z / width, 2.0)) * smoothstep(0.16, 0.42, behind) * (1.0 - smoothstep(1.6, 4.4, behind));
    gl_FragColor = vec4(color, a * strength * (0.55 + 0.6 * n));
    #include <colorspace_fragment>
  }
`

export class Hangar {
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(40, 9 / 16, 0.05, 80)
  private readonly sun = new DirectionalLight(0xffffff, 2.15)
  private readonly fill = new HemisphereLight(0xffffff, 0xffffff, 0.7)
  private readonly fleet: Fleet
  private readonly floor: Mesh<PlaneGeometry, ShadowMaterial>
  private readonly wake: Mesh<PlaneGeometry, ShaderMaterial>
  private readonly vapour: Mesh<PlaneGeometry, ShaderMaterial>

  constructor(private readonly renderer: WebGLRenderer, palette: Palette, sharp: boolean) {
    this.fleet = buildFleet(renderer, palette)
    renderer.shadowMap.enabled = true
    // Shadows are read as plain numbers. The compared kind comes out as one solid sheet in the iOS Simulator.
    renderer.shadowMap.type = VSMShadowMap
    this.scene.environment = this.fleet.environment
    this.scene.environmentIntensity = 0.92
    for (const one of Object.values(this.fleet.vehicles)) {
      one.root.visible = false
      one.root.rotation.order = 'YZX'
      this.scene.add(one.root)
    }
    const { shadow } = this.sun
    this.sun.castShadow = true
    shadow.mapSize.setScalar(sharp ? 2048 : 1024)
    Object.assign(shadow.camera, { left: -0.95, right: 0.95, top: 0.95, bottom: -0.95, near: 0.1, far: 14 })
    shadow.normalBias = 0.0035
    shadow.bias = -0.0004
    shadow.radius = 3
    shadow.blurSamples = 10
    this.floor = new Mesh(new PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.4, depthWrite: false }))
    this.floor.receiveShadow = true
    const flat = (fragmentShader: string, length: number, width: number) =>
      new Mesh(
        new PlaneGeometry(length, width).rotateX(-Math.PI / 2).translate(0.5 - length / 2, 0, 0),
        new ShaderMaterial({ vertexShader: FLAT_VERTEX, fragmentShader, uniforms: { color: { value: toColor(palette.snow) }, strength: { value: 0 }, run: { value: 0 }, t: { value: 0 } }, transparent: true, depthWrite: false, side: DoubleSide }),
      )
    this.wake = flat(WAKE_FRAGMENT, 4.2, 3)
    this.vapour = flat(VAPOUR_FRAGMENT, 5.2, 0.7)
    this.vapour.position.y = -0.071
    this.fleet.vehicles.plane.root.add(this.vapour)
    this.scene.add(this.sun, this.sun.target, this.fill, this.floor, this.wake)
    this.setPalette(palette)
  }

  /** Gets every vehicle ready to draw, so the first one to appear does not hold up the film. */
  warm(): void {
    const forward = new Vector3(1, 0, 0)
    const up = new Vector3(0, 1, 0)
    const eye = new PerspectiveCamera(40, 1, 0.1, 10)
    eye.position.set(0, 1, 2)
    eye.lookAt(0, 0, 0)
    for (const mode of ['plane', 'car', 'train', 'boat'] as const) {
      this.draw(eye, up, { mode, at: new Vector3(), up, forward, size: 1, height: 0, climb: 0, bank: 0, air: 1, run: 0, speed: 1, t: 0 })
    }
  }

  setPalette(p: Palette): void {
    this.fleet.setPalette(p)
    this.sun.color.copy(toColor([0.98, 0.03, 88]))
    this.fill.color.copy(toColor([0.86, 0.06, 245]))
    this.fill.groundColor.copy(toColor(p.world?.leaf ?? p.land))
    this.floor.material.color.copy(toColor([0.18, 0.05, 260]))
  }

  draw(camera: PerspectiveCamera, sunDir: Vector3, p: Placement): void {
    const side = new Vector3().crossVectors(p.forward, p.up).normalize()
    const nose = new Vector3().crossVectors(p.up, side).normalize()
    const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(nose, p.up, side))
    const back = turn.clone().invert()
    const eye = this.camera
    eye.position.copy(camera.position).sub(p.at).applyQuaternion(back).divideScalar(p.size)
    eye.quaternion.copy(back).multiply(camera.quaternion)
    eye.fov = camera.fov
    eye.aspect = camera.aspect
    const off = eye.position.length()
    eye.near = Math.max(0.05, off * 0.08)
    eye.far = off * 6 + 10
    eye.updateProjectionMatrix()

    for (const one of Object.values(this.fleet.vehicles)) one.root.visible = false
    const vehicle = this.fleet.vehicles[p.mode]
    const { root } = vehicle
    root.visible = true
    vehicle.pose({ run: p.run, t: p.t, speed: p.speed, air: p.air })
    root.rotation.set(0, 0, 0)
    root.position.set(0, 0, 0)
    if (p.mode === 'plane') {
      root.position.y = WHEELS_DOWN
      root.rotation.z = p.climb
      root.rotation.x = p.bank * p.air + Math.sin(p.t * 0.9) * 0.022 * p.air
    } else if (p.mode === 'boat') {
      // Heeled over by the wind, lifting and dipping to the swell.
      root.rotation.x = 0.13 * (0.4 + 0.6 * p.speed) + Math.sin(p.t * 1.15) * 0.028
      root.rotation.z = Math.sin(p.t * 1.5 + 0.6) * 0.02 + p.speed * 0.012
      root.position.y = Math.sin(p.t * 1.5) * 0.007 - 0.012
    } else if (p.mode === 'car') {
      root.rotation.z = Math.sin(p.t * 1.1) * 0.004
    }

    const light = sunDir.clone().applyQuaternion(back)
    this.sun.position.copy(light).multiplyScalar(5)
    this.sun.target.position.set(0, 0.12, 0)
    this.sun.target.updateMatrixWorld()
    // The reflected sky turns with the world, so highlights slide along the body when the course changes.
    this.scene.environmentRotation.y = Math.atan2(light.x, light.z) - Math.atan2(0.35, 0.55)

    this.floor.position.y = -p.height / p.size
    this.floor.material.opacity = 0.42 * (1 - 0.45 * Math.min(1, p.height / p.size / 2))
    this.wake.visible = p.mode === 'boat'
    this.wake.position.y = 0.0015
    for (const [m, strength] of [[this.wake, 0.35 + 0.65 * p.speed], [this.vapour, 0.62 * p.speed * Math.max(0, p.air * 2 - 1)]] as const) {
      m.material.uniforms.strength.value = strength
      m.material.uniforms.run.value = p.run
      m.material.uniforms.t.value = p.t
    }

    const r = this.renderer
    r.autoClear = false
    r.clearDepth()
    r.toneMapping = NeutralToneMapping
    r.render(this.scene, eye)
    r.toneMapping = NoToneMapping
    r.autoClear = true
  }

  dispose(): void {
    this.fleet.dispose()
    this.sun.shadow.map?.dispose()
    for (const m of [this.floor, this.wake, this.vapour]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
