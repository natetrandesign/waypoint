// The world the film flies over: NASA satellite land and sea floor, raised into real mountains, lit by one sun,
// with drifting cloud and a band of air at the edge. The files are built by scripts/build_world.py.
//
// The whole globe comes in one soft picture. Where the camera is close, sharp tiles of 15 degrees are laid over it.
// They live side by side in one large texture and are swapped as the camera travels.
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  type PerspectiveCamera,
  RedFormat,
  RepeatWrapping,
  RGFormat,
  ShaderMaterial,
  SphereGeometry,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'
import type { Vec3 } from '../geo/math'
import { type Oklch, toColor } from './palette'

const COLUMNS = 24
const ROWS = 12
const TILE = 900
const GUTTER = 8
const SLOT = TILE + GUTTER * 2
/** The tallest ground in the height map, in globe radii, times how much taller the film draws it. */
export const RISE = (6400 / 6371000) * 3.6
export const CLOUD_RADIUS = 1.0085
/** Radians one pixel of the whole globe picture covers. Any finer than this and tiles are worth having. */
const BASE_PIXEL = (2 * Math.PI) / 4096

const RINGS = 300
const SPOKES = 420

interface WorldImages {
  land: Texture
  form: Texture
  height: Texture
  clouds: Texture
  /** The same heights as the texture, for placing the route and the vehicles. */
  ground: Uint8ClampedArray
  width: number
  rows: number
}

const base = () => `${import.meta.env.BASE_URL}world/`

async function picture(path: string): Promise<ImageBitmap> {
  const response = await fetch(base() + path)
  if (!response.ok) throw new Error(`Could not load the map picture ${path} (${response.status} ${response.statusText})`)
  // These hold measurements as well as colour, so the browser must not adjust them.
  return createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

function globe(image: ImageBitmap, single: boolean): Texture {
  const t = new Texture(image)
  // Every picture is read with its first row at the top, so north is 0 down the side.
  t.flipY = false
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.wrapS = RepeatWrapping
  t.anisotropy = 8
  if (single) t.format = RedFormat
  t.needsUpdate = true
  return t
}

let cached: Promise<WorldImages> | null = null
/** Shared by the preview and the exporter, so the pictures are fetched once. */
function loadImages(): Promise<WorldImages> {
  cached ??= Promise.all(['land.jpg', 'form.jpg', 'height.jpg', 'clouds.jpg'].map(picture)).then(([land, form, height, clouds]) => {
    const canvas = document.createElement('canvas')
    canvas.width = height.width
    canvas.height = height.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('This browser could not create a 2D canvas to read the terrain')
    ctx.drawImage(height, 0, 0)
    const rgba = ctx.getImageData(0, 0, height.width, height.height).data
    const ground = new Uint8ClampedArray(height.width * height.height)
    for (let i = 0; i < ground.length; i++) ground[i] = rgba[i * 4]
    return { land: globe(land, false), form: globe(form, false), height: globe(height, true), clouds: globe(clouds, true), ground, width: height.width, rows: height.height }
  })
  return cached
}

const COMMON = /* glsl */ `
  const float PI = 3.141592653589793;
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.5 * vnoise(p);
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + 11.3;
    v += 0.27 * vnoise(p);
    p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.01 + 27.1;
    return v + 0.15 * vnoise(p) + 0.04;
  }
  /** Longitude runs across from 0 to 1, latitude runs down from the north pole. */
  vec2 place(vec3 n) {
    return vec2(atan(-n.z, n.x) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(n.y, -1.0, 1.0)) / PI);
  }
`

// A disc of rings, fine under the camera and coarse toward the far side, wrapped onto the globe.
const SURFACE_VERTEX = /* glsl */ `
  uniform sampler2D heightMap;
  uniform vec3 middle;
  uniform vec3 across;
  uniform vec3 along;
  uniform float reach;
  uniform float rise;
  attribute vec2 polar;
  varying vec3 vDir;
  varying vec3 vWorld;
  ${COMMON}
  void main() {
    float r = PI * (exp(polar.x * reach) - 1.0) / (exp(reach) - 1.0);
    vec3 dir = normalize(middle * cos(r) + (across * cos(polar.y) + along * sin(polar.y)) * sin(r));
    float h = textureLod(heightMap, place(dir), 0.0).r;
    vDir = dir;
    vWorld = dir * (1.0 + h * rise);
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`

const SURFACE_FRAGMENT = /* glsl */ `
  uniform sampler2D landMap;
  uniform sampler2D formMap;
  uniform sampler2D cloudMap;
  uniform sampler2D landTiles;
  uniform sampler2D formTiles;
  uniform sampler2D slots;
  uniform float grid;
  uniform float loaded;
  uniform vec3 sunDir;
  uniform vec3 shallow;
  uniform vec3 sea;
  uniform vec3 deep;
  uniform vec3 air;
  uniform vec3 leaf;
  uniform float time;
  uniform float drift;
  uniform float cloudShade;
  uniform float viewSpan;
  varying vec3 vDir;
  varying vec3 vWorld;
  ${COMMON}

  void main() {
    vec3 n = normalize(vDir);
    vec2 uv = place(n);
    // Where the map wraps, neighbouring pixels sit at 0 and 1. The shorter way round is the true step.
    vec2 dx = dFdx(uv);
    vec2 dy = dFdy(uv);
    dx.x -= floor(dx.x + 0.5);
    dy.x -= floor(dy.x + 0.5);

    vec3 land = textureGrad(landMap, uv, dx, dy).rgb;
    vec3 form = textureGrad(formMap, uv, dx, dy).rgb;

    // Sharp tiles, where there is one and the camera is near enough to see the difference.
    const vec2 FULL = vec2(21600.0, 10800.0);
    float texel = max(length(dx * FULL), length(dy * FULL));
    vec2 cell = uv * vec2(${COLUMNS.toFixed(1)}, ${ROWS.toFixed(1)});
    vec2 slot = texelFetch(slots, ivec2(clamp(cell, vec2(0.0), vec2(${COLUMNS - 1}.0, ${ROWS - 1}.0))), 0).rg * 255.0;
    if (slot.x < 200.0) {
      float side = grid * ${SLOT.toFixed(1)};
      vec2 corner = vec2(mod(slot.x, grid), floor(slot.x / grid)) * ${SLOT.toFixed(1)};
      vec2 at = (corner + ${GUTTER.toFixed(1)} + fract(cell) * ${TILE.toFixed(1)}) / side;
      vec2 gx = dx * FULL / side;
      vec2 gy = dy * FULL / side;
      float w = (slot.y / 255.0) * (1.0 - smoothstep(3.5, 5.5, texel));
      if (w > 0.0) {
        land = mix(land, textureGrad(landTiles, at, gx, gy).rgb, w);
        form = mix(form, textureGrad(formTiles, at, gx, gy).rgb, w);
      }
    }

    // Detail finer than the pictures hold, only once a satellite pixel is bigger than a screen pixel.
    float near = 1.0 - smoothstep(0.12, 0.6, texel);
    // The noise is laid out on the six sides of a cube, since longitude and latitude would shear it into streaks.
    vec3 side3 = abs(n);
    float big = max(side3.x, max(side3.y, side3.z));
    float next = side3.x + side3.y + side3.z - big - min(side3.x, min(side3.y, side3.z));
    vec2 q = (big == side3.x ? n.yz : big == side3.y ? n.zx + 3.0 : n.xy + 6.0) / big * 3438.0;
    near *= smoothstep(0.0, 0.012, big - next);
    float rough = near > 0.0 ? fbm(q * 1.3) : 0.5;
    float grain = near > 0.0 ? fbm(q * 5.1 + 40.0) : 0.5;

    float water = form.b + ((rough - 0.5) * 0.05 + (grain - 0.5) * 0.02) * near;
    float edge = max(fwidth(water), 0.0015);
    float dry = clamp((water - 0.502) / edge + 0.5, 0.0, 1.0) * loaded;

    // Slope of the ground, unpacked. It is read a little steeper than it is, so ranges stand up in the light.
    vec2 packed = clamp((form.rg - 0.50196) * 2.0, -0.97, 0.97);
    vec2 slope = 0.15 * packed / (1.0 - abs(packed));
    float steep = length(slope);
    vec3 east = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-6, 0.0, 0.0));
    vec3 north = cross(n, east);

    vec3 view = normalize(cameraPosition - vWorld);
    float facing = max(dot(n, view), 0.0);
    float day = smoothstep(-0.18, 0.35, dot(n, sunDir));
    float overcast = texture2D(cloudMap, uv + vec2(drift, 0.0) + vec2(dot(sunDir, east), -dot(sunDir, north)) * vec2(0.5, 1.0) * 0.0016).r;
    float shade = 1.0 - 0.5 * smoothstep(0.12, 0.8, overcast) * cloudShade;

    vec3 col = vec3(0.0);
    if (dry > 0.0) {
      vec3 ground = pow(land, vec3(2.2));
      float light = dot(ground, vec3(0.2126, 0.7152, 0.0722));
      // Where the satellite saw plants, lean toward the leaf green of the brand. Sand and snow are left alone.
      float plants = smoothstep(0.0, 0.05, ground.g - max(ground.r, ground.b) * 0.92) * (1.0 - smoothstep(0.22, 0.45, light));
      ground = mix(ground, leaf * light * 4.6, plants * 0.42);
      ground = mix(vec3(light), ground, 1.12) * 1.36;
      ground *= 1.0 + ((rough - 0.5) * 0.7 + (grain - 0.5) * 0.55) * near * (0.35 + 0.65 * plants + smoothstep(0.03, 0.2, steep) * 0.4);

      vec2 fine = near > 0.0 ? vec2(fbm(q * 1.3 + vec2(0.35, 0.0)) - rough, fbm(q * 1.3 - vec2(0.0, 0.35)) - rough) * near * (0.12 + min(steep, 0.3) * 1.6) : vec2(0.0);
      vec2 tilt = slope * 3.1 + fine;
      vec3 bumped = normalize(n - east * tilt.x - north * tilt.y);
      float lit = max(dot(bumped, sunDir), 0.0);
      float flatLit = max(dot(n, sunDir), 0.0);
      // Sunlight is warm and the shade is filled by blue sky. Level ground keeps its own colour.
      vec3 sun = vec3(1.13, 1.04, 0.9) * lit * shade;
      vec3 sky = vec3(0.3, 0.38, 0.52) * (0.75 + 0.25 * dot(bumped, n));
      col = ground * (sun * 1.12 + sky * 0.92) * mix(1.0, 0.92, flatLit);
    }
    if (dry < 1.0) {
      // Away from the shore the sea floor is read soft, since the picture's own blocks would show in such even colour.
      vec3 soft = textureGrad(formMap, uv, dx + vec2(0.0005, 0.0), dy + vec2(0.0, 0.001)).rgb;
      float open = smoothstep(0.08, 0.24, 0.502 - water);
      float depth = clamp((0.502 - mix(water, soft.b, open)) / 0.49, 0.0, 1.0);
      vec2 bed = clamp((soft.rg - 0.50196) * 2.0, -0.97, 0.97);
      bed = mix(slope, 0.15 * bed / (1.0 - abs(bed)), open);
      vec3 body = mix(shallow, sea, smoothstep(0.02, 0.2, depth));
      body = mix(body, deep, smoothstep(0.2, 0.92, depth));
      // The sea floor shows through, faintly, as ridges and trenches.
      vec3 floorN = normalize(n - (east * bed.x + north * bed.y) * 2.4);
      body *= 1.0 + clamp(dot(floorN, sunDir) - dot(n, sunDir), -0.35, 0.35) * 0.75;
      // Wind on the water: long swells close in, and only their shine from further out.
      float ripple = 1.0 - smoothstep(0.1, 0.8, texel);
      vec2 swell = ripple > 0.0 ? vec2(fbm(q * vec2(2.2, 5.0) + vec2(time * 0.35, time * 0.2)), fbm(q * vec2(4.6, 2.6) - vec2(time * 0.25, time * 0.3) + 9.0)) - 0.5 : vec2(0.0);
      vec3 waved = normalize(n + (east * swell.x + north * swell.y) * 0.11 * ripple);
      float glint = pow(max(dot(waved, normalize(sunDir + view)), 0.0), 90.0);
      float sheen = pow(max(dot(n, normalize(sunDir + view)), 0.0), 9.0);
      float mirror = pow(1.0 - max(dot(waved, view), 0.0), 4.0);
      vec3 wet = body * (0.42 + 0.66 * max(dot(n, sunDir), 0.0)) * mix(1.0, shade, 0.7);
      wet += (swell.x + swell.y) * 0.05 * ripple * body;
      wet = mix(wet, air, mirror * 0.45);
      wet += vec3(1.0, 0.95, 0.82) * (glint * 0.34 + sheen * 0.036) * shade;
      // Surf: a thin pale line where the water meets the land, broken up so it is not an outline.
      float surf = smoothstep(0.03, 0.0, 0.502 - water) * near * smoothstep(0.35, 0.65, grain + 0.12 * sin(time * 0.8 + rough * 12.0));
      wet = mix(wet, vec3(0.9, 0.95, 0.95), surf * 0.55);
      col = mix(wet, col, dry);
    }

    col *= mix(0.16, 1.0, day);
    // Air between the camera and the ground: more of it at a low angle and further off.
    float far = 1.0 - exp(-max(distance(cameraPosition, vWorld) - viewSpan, 0.0) / (viewSpan * 5.0 + 0.12));
    float thick = clamp(pow(1.0 - facing, 3.4) * 0.85 + far * 0.38 * (1.0 - facing), 0.0, 0.94);
    col = mix(col, air * mix(0.12, 1.0, day), thick);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

const SHELL_VERTEX = /* glsl */ `
  varying vec3 vDir;
  varying vec3 vWorld;
  void main() {
    vDir = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const CLOUD_FRAGMENT = /* glsl */ `
  uniform sampler2D cloudMap;
  uniform vec3 sunDir;
  uniform vec3 air;
  uniform vec3 middle;
  uniform float clearing;
  uniform float drift;
  uniform float strength;
  varying vec3 vDir;
  varying vec3 vWorld;
  ${COMMON}
  void main() {
    vec3 n = normalize(vDir);
    vec2 uv = place(n);
    vec2 dx = dFdx(uv);
    vec2 dy = dFdy(uv);
    dx.x -= floor(dx.x + 0.5);
    dy.x -= floor(dy.x + 0.5);
    vec2 at = uv + vec2(drift, 0.0);
    float body = textureGrad(cloudMap, at, dx, dy).r;
    vec2 q = at * vec2(4096.0, 2048.0);
    float texel = max(length(dx * vec2(4096.0, 2048.0)), length(dy * vec2(4096.0, 2048.0)));
    float close = 1.0 - smoothstep(0.1, 0.7, texel);
    // Close to, the edges break into billows.
    float puff = close > 0.0 ? fbm(q * 0.9) * 0.6 + fbm(q * 3.3 + 5.0) * 0.4 : 0.5;
    float d = clamp(body + (puff - 0.5) * 0.9 * close * smoothstep(0.02, 0.3, body), 0.0, 1.0);
    vec3 east = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-6, 0.0, 0.0));
    vec3 north = normalize(vec3(0.0, 1.0, 0.0) - n * n.y);
    vec2 toSun = vec2(dot(sunDir, east) * 0.5, -dot(sunDir, north));
    float behind = textureGrad(cloudMap, at + toSun * 0.0011, dx, dy).r;
    float lit = clamp(0.86 + (body - behind) * 1.6 + (puff - 0.5) * 0.35 * close, 0.5, 1.08);
    float day = smoothstep(-0.18, 0.35, dot(n, sunDir));
    vec3 view = normalize(cameraPosition - vWorld);
    float facing = abs(dot(n, view));
    // The sky is kept open round what the camera is looking at.
    float open = smoothstep(clearing, clearing * 3.2, acos(clamp(dot(n, middle), -1.0, 1.0)));
    float alpha = smoothstep(0.04, 0.75, d) * 0.93 * strength * open * smoothstep(0.0, 0.16, facing);
    vec3 col = mix(vec3(0.5, 0.6, 0.76), vec3(1.0, 0.985, 0.955), lit) * lit * mix(0.14, 1.0, day);
    col = mix(col, air * mix(0.12, 1.0, day), pow(1.0 - facing, 3.0) * 0.6);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`

// The air itself. Each line of sight is as bright as the lowest height it passes through.
const AIR_FRAGMENT = /* glsl */ `
  uniform vec3 air;
  uniform vec3 high;
  uniform vec3 sunDir;
  uniform float depth;
  varying vec3 vDir;
  varying vec3 vWorld;
  void main() {
    vec3 ray = normalize(vWorld - cameraPosition);
    vec3 lowest = cameraPosition + ray * max(-dot(cameraPosition, ray), 0.0);
    float height = max(length(lowest) - 1.0, 0.0);
    float day = smoothstep(-0.25, 0.4, dot(normalize(lowest), sunDir));
    float thick = exp(-height / depth);
    float thin = exp(-height / (depth * 3.2));
    vec3 col = mix(high, air, thick);
    gl_FragColor = vec4(col, clamp(thick * 0.95 + thin * 0.5, 0.0, 1.0) * mix(0.1, 1.0, day));
    #include <colorspace_fragment>
  }
`

interface TileEntry {
  slot: number
  /** When it arrived, for the fade. 0 while it is on its way. */
  born: number
  wanted: number
  arrives: Promise<void>
}

export interface WorldLook {
  shallow: Oklch
  sea: Oklch
  deep: Oklch
  leaf: Oklch
  air: Oklch
  high: Oklch
}

export class World {
  readonly group = new Group()
  readonly sunDir = new Vector3(0, 1, 0)
  private images: WorldImages | null = null
  private readonly surface: Mesh<BufferGeometry, ShaderMaterial>
  private readonly clouds: Mesh<SphereGeometry, ShaderMaterial>
  private readonly air: Mesh<SphereGeometry, ShaderMaterial>
  private readonly grid: number
  private landTiles: WebGLRenderTarget | null = null
  private formTiles: WebGLRenderTarget | null = null
  private readonly slotData = new Uint8Array(COLUMNS * ROWS * 2).fill(255)
  private readonly slotMap: DataTexture
  private readonly tiles = new Map<number, TileEntry>()
  private loading: Promise<void> | null = null
  private failure: Error | null = null
  private disposed = false
  /** Called when a tile arrives, so a paused picture can be drawn again. */
  onArrive: () => void = () => {}

  /** `sharp` keeps more tiles at once. The exporter needs them, a small preview does not. */
  constructor(private readonly renderer: WebGLRenderer, sharp: boolean, look: WorldLook) {
    this.grid = sharp ? 4 : 3
    this.slotMap = new DataTexture(this.slotData, COLUMNS, ROWS, RGFormat)
    this.slotMap.minFilter = this.slotMap.magFilter = NearestFilter
    this.slotMap.needsUpdate = true

    const polar = new Float32Array((RINGS + 1) * (SPOKES + 1) * 2)
    const index: number[] = []
    for (let i = 0, k = 0; i <= RINGS; i++) {
      for (let j = 0; j <= SPOKES; j++) {
        polar[k++] = i / RINGS
        polar[k++] = (j / SPOKES) * Math.PI * 2
        if (i === RINGS || j === SPOKES) continue
        const a = i * (SPOKES + 1) + j
        const b = a + SPOKES + 1
        index.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
    const disc = new BufferGeometry()
    disc.setAttribute('polar', new BufferAttribute(polar, 2))
    disc.setIndex(index)

    const colour = (c: Oklch) => ({ value: toColor(c) })
    const sun = { value: this.sunDir }
    const middle = { value: new Vector3(0, 0, 1) }
    const drift = { value: 0 }
    const air = colour(look.air)
    const cloudMap = { value: null as Texture | null }
    this.surface = new Mesh(
      disc,
      new ShaderMaterial({
        vertexShader: SURFACE_VERTEX,
        fragmentShader: SURFACE_FRAGMENT,
        uniforms: {
          heightMap: { value: null }, landMap: { value: null }, formMap: { value: null }, cloudMap,
          landTiles: { value: null }, formTiles: { value: null }, slots: { value: this.slotMap }, grid: { value: this.grid }, loaded: { value: 0 },
          middle, across: { value: new Vector3() }, along: { value: new Vector3() }, reach: { value: 5 }, rise: { value: RISE },
          sunDir: sun, shallow: colour(look.shallow), sea: colour(look.sea), deep: colour(look.deep), leaf: colour(look.leaf), air,
          time: { value: 0 }, drift, cloudShade: { value: 1 }, viewSpan: { value: 1 },
        },
        // The ground gives way to lines drawn on it, so a route never sinks into the slope it lies on.
        polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 24,
        side: 2,
      }),
    )
    this.clouds = new Mesh(
      new SphereGeometry(CLOUD_RADIUS, 192, 96),
      new ShaderMaterial({
        vertexShader: SHELL_VERTEX,
        fragmentShader: CLOUD_FRAGMENT,
        uniforms: { cloudMap, sunDir: sun, air, middle, clearing: { value: 0.02 }, drift, strength: { value: 1 } },
        transparent: true,
        depthWrite: false,
      }),
    )
    this.air = new Mesh(
      new SphereGeometry(1.16, 96, 64),
      new ShaderMaterial({
        vertexShader: SHELL_VERTEX,
        fragmentShader: AIR_FRAGMENT,
        uniforms: { air, high: colour(look.high), sunDir: sun, depth: { value: 0.011 } },
        transparent: true,
        depthWrite: false,
        side: BackSide,
      }),
    )
    for (const m of [this.surface, this.clouds, this.air]) m.frustumCulled = false
    this.surface.visible = this.clouds.visible = false
    this.air.renderOrder = -1
    this.clouds.renderOrder = 4.5
    this.group.add(this.air, this.surface, this.clouds)
  }

  setLook(look: WorldLook): void {
    const u = this.surface.material.uniforms
    for (const key of ['shallow', 'sea', 'deep', 'leaf', 'air'] as const) (u[key].value as Color).copy(toColor(look[key]))
    ;(this.air.material.uniforms.high.value as Color).copy(toColor(look.high))
  }

  /** Fetches the whole-globe pictures, the first time the film is shown. */
  load(): Promise<void> {
    this.loading ??= loadImages().then((images) => {
      if (this.disposed) return
      const make = () => {
        const side = this.grid * SLOT
        const target = new WebGLRenderTarget(side, side, { depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 4 })
        this.renderer.initRenderTarget(target)
        return target
      }
      this.landTiles = make()
      this.formTiles = make()
      this.images = images
      const u = this.surface.material.uniforms
      u.heightMap.value = images.height
      u.landMap.value = images.land
      u.formMap.value = images.form
      u.cloudMap.value = images.clouds
      u.landTiles.value = this.landTiles.texture
      u.formTiles.value = this.formTiles.texture
      u.loaded.value = 1
      this.surface.visible = this.clouds.visible = true
    })
    return this.loading
  }

  get loaded(): boolean {
    return this.images !== null
  }

  /** Height of the ground above the sea at a place, in globe radii, as the mesh draws it. */
  heightAt(p: Vec3 | Vector3): number {
    const g = this.images
    if (!g) return 0
    const [x, y, z] = p instanceof Vector3 ? [p.x, p.y, p.z] : p
    const u = (Math.atan2(-z, x) / (2 * Math.PI) + 0.5) * g.width - 0.5
    const v = (0.5 - Math.asin(Math.min(1, Math.max(-1, y / Math.hypot(x, y, z)))) / Math.PI) * g.rows - 0.5
    const x0 = Math.floor(u)
    const y0 = Math.floor(v)
    const read = (i: number, j: number) => g.ground[Math.min(g.rows - 1, Math.max(0, j)) * g.width + ((i % g.width) + g.width) % g.width]
    const fx = u - x0
    const fy = v - y0
    const top = read(x0, y0) * (1 - fx) + read(x0 + 1, y0) * fx
    const low = read(x0, y0 + 1) * (1 - fx) + read(x0 + 1, y0 + 1) * fx
    return ((top * (1 - fy) + low * fy) / 255) * RISE
  }

  /** Sets up the world for one frame. `look` is the ground the camera is aimed at. */
  frame(camera: PerspectiveCamera, look: Vector3, dist: number, time: number): void {
    const u = this.surface.material.uniforms
    const middle = u.middle.value as Vector3
    middle.copy(look).normalize()
    const across = u.across.value as Vector3
    across.set(0, 1, 0).cross(middle)
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0)
    across.normalize()
    ;(u.along.value as Vector3).crossVectors(middle, across)
    // The first ring is a small part of the view, and each one after it is wider by the same share.
    const height = camera.position.length() - 1
    u.reach.value = Math.log(Math.PI / Math.max(0.012, Math.min(height, dist) * 0.5))
    u.time.value = time
    u.drift.value = time * 0.00004
    u.viewSpan.value = dist
    const wide = Math.min(1, Math.max(0, (Math.log(dist) - Math.log(0.05)) / (Math.log(0.6) - Math.log(0.05))))
    this.clouds.material.uniforms.clearing.value = Math.max(0.015, dist * 0.55) * (1 - 0.92 * Math.min(1, Math.max(0, (dist - 0.8) / 1.2)))
    this.clouds.material.uniforms.strength.value = 0.7 + 0.3 * wide
    u.cloudShade.value = 0.35 + 0.65 * wide
  }

  /** The tiles a view needs, nearest first. */
  private needs(camera: Camera, pixels: number): number[] {
    const found = new Map<number, number>()
    const persp = camera as PerspectiveCamera
    const pixel = (2 * Math.tan((persp.fov * Math.PI) / 360)) / pixels
    const eye = camera.position
    const ray = new Vector3()
    for (let j = 0; j <= 14; j++) {
      for (let i = 0; i <= 8; i++) {
        ray.set((i / 8) * 2.1 - 1.05, (j / 14) * 2.1 - 1.05, 0.5).unproject(camera).sub(eye).normalize()
        const b = eye.dot(ray)
        const c = eye.lengthSq() - 1
        const d = b * b - c
        if (d < 0) continue
        const t = -b - Math.sqrt(d)
        if (t <= 0 || t * pixel > BASE_PIXEL * 0.75) continue
        const p = ray.multiplyScalar(t).add(eye)
        const x = Math.min(COLUMNS - 1, Math.floor((Math.atan2(-p.z, p.x) / (2 * Math.PI) + 0.5) * COLUMNS))
        const y = Math.min(ROWS - 1, Math.floor((0.5 - Math.asin(Math.min(1, Math.max(-1, p.y))) / Math.PI) * ROWS))
        const id = y * COLUMNS + x
        found.set(id, Math.min(found.get(id) ?? Infinity, t))
      }
    }
    return [...found].sort((a, b) => a[1] - b[1]).slice(0, this.grid * this.grid).map(([id]) => id)
  }

  /** Asks for the tiles of this view now, and of the views the film is about to reach. */
  request(now: Camera, soon: readonly Camera[], pixels: number): number[] {
    if (!this.images) return []
    if (this.failure) throw this.failure
    const stamp = performance.now()
    const current = this.needs(now, pixels)
    const all = [...current]
    for (const c of soon) for (const id of this.needs(c, pixels)) if (!all.includes(id)) all.push(id)
    const wanted = all.slice(0, this.grid * this.grid)
    for (const id of wanted) {
      const entry = this.tiles.get(id)
      if (entry) entry.wanted = stamp
    }
    for (const id of wanted) if (!this.tiles.has(id)) this.fetchTile(id, stamp)

    // Tiles come in over a quarter of a second, so sharpness is never seen to snap into place.
    let changed = false
    for (const [id, entry] of this.tiles) {
      const alpha = entry.born ? Math.min(255, Math.round(((stamp - entry.born) / 260) * 255)) : 0
      if (this.slotData[id * 2 + 1] !== alpha && this.slotData[id * 2] !== 255) {
        this.slotData[id * 2 + 1] = alpha
        changed = true
      }
    }
    if (changed) this.slotMap.needsUpdate = true
    return current
  }

  /** Whether a tile is still fading in, so the picture should be drawn again. */
  get settling(): boolean {
    const now = performance.now()
    for (const t of this.tiles.values()) if (t.born && now - t.born < 300) return true
    return false
  }

  private fetchTile(id: number, stamp: number): void {
    const used = new Set([...this.tiles.values()].map((t) => t.slot))
    let slot = -1
    for (let i = 0; i < this.grid * this.grid; i++) if (!used.has(i)) slot = i
    if (slot < 0) {
      const old = [...this.tiles].filter(([, t]) => t.wanted < stamp && t.born).sort((a, b) => a[1].wanted - b[1].wanted)[0]
      if (!old) return
      slot = old[1].slot
      this.tiles.delete(old[0])
      this.slotData[old[0] * 2] = 255
      this.slotMap.needsUpdate = true
    }
    const name = `${id % COLUMNS}-${Math.floor(id / COLUMNS)}.jpg`
    const entry: TileEntry = { slot, born: 0, wanted: stamp, arrives: Promise.resolve() }
    this.tiles.set(id, entry)
    entry.arrives = Promise.all([picture(`l/${name}`), picture(`f/${name}`)]).then(
      ([land, form]) => {
        if (this.disposed || !this.landTiles || !this.formTiles) return
        const at = new Vector2((slot % this.grid) * SLOT, Math.floor(slot / this.grid) * SLOT)
        for (const [image, target] of [[land, this.landTiles], [form, this.formTiles]] as const) {
          const source = new Texture(image)
          source.flipY = false
          this.renderer.copyTextureToTexture(source, target.texture, null, at)
          source.dispose()
          image.close()
        }
        entry.born = performance.now()
        this.slotData[id * 2] = slot
        this.slotData[id * 2 + 1] = 0
        this.slotMap.needsUpdate = true
        this.onArrive()
      },
      (e: unknown) => {
        this.failure = e instanceof Error ? e : new Error(String(e))
        this.onArrive()
      },
    )
  }

  /** For the exporter: waits until every tile of this view is in, at full strength. */
  async settle(camera: Camera, soon: readonly Camera[], pixels: number): Promise<void> {
    for (let turn = 0; turn < 3; turn++) {
      const ids = this.request(camera, soon, pixels)
      await Promise.all(ids.map((id) => this.tiles.get(id)?.arrives))
      if (this.failure) throw this.failure
      if (ids.every((id) => this.tiles.get(id)?.born)) break
    }
    for (const [id, t] of this.tiles) {
      if (!t.born) continue
      t.born = Math.min(t.born, performance.now() - 1000)
      this.slotData[id * 2 + 1] = 255
    }
    this.slotMap.needsUpdate = true
  }

  dispose(): void {
    this.disposed = true
    for (const m of [this.surface, this.clouds, this.air]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    this.landTiles?.dispose()
    this.formTiles?.dispose()
    this.slotMap.dispose()
  }
}
