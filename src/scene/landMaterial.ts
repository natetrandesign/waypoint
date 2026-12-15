// Land shading. The country colour comes in per vertex. On top of it the shader paints forest, dry
// land, high ground, bare rock and snow, then lights the slopes from the sun at two sizes, shades the
// valleys and adds fine creases near the camera, so mountains read as solid relief.
import { Color, ShaderMaterial, type Texture, Vector3 } from 'three'
import { type Palette, toColor } from './palette'

const VERTEX = /* glsl */ `
  varying vec3 vDir;
  varying vec3 vTint;
  void main() {
    vDir = position;
    vTint = color;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform sampler2D elevation;
  uniform sampler2D landcover;
  uniform float detail;
  uniform float closeness;
  uniform float relief;
  uniform vec3 sunDir;
  uniform vec3 forestColor;
  uniform vec3 forestDeep;
  uniform vec3 dryColor;
  uniform vec3 highColor;
  uniform vec3 rockColor;
  uniform vec3 snowColor;
  uniform vec3 lightColor;
  uniform vec3 shadeColor;
  uniform vec3 inkColor;
  varying vec3 vDir;
  varying vec3 vTint;

  const float PI = 3.141592653589793;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  // Three layers of noise: the small creases the height map is too coarse to hold.
  float fbm(vec2 p) {
    return 0.5 * vnoise(p) + 0.3 * vnoise(p * 2.07 + 11.3) + 0.2 * vnoise(p * 4.13 + 27.1);
  }

  void main() {
    vec3 n = normalize(vDir);
    vec3 col = vTint;

    if (detail > 0.0) {
      float lat = asin(clamp(n.y, -1.0, 1.0));
      float lon = atan(-n.z, n.x);
      vec2 uv = vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5);

      float h = texture2D(elevation, uv).r;
      // The cover map is coarse. Near the camera its edges are pushed about by noise, so forest and
      // scrub meet along a ragged line and not a soft blur.
      vec2 wq = uv * vec2(1500.0, 750.0);
      float warp = closeness * (1.0 - smoothstep(0.4, 1.2, max(fwidth(wq.x), fwidth(wq.y))));
      vec2 nudge = vec2(fbm(wq), fbm(wq + 37.0)) - 0.5;
      vec3 cover = texture2D(landcover, uv + nudge * warp * vec2(1.0 / 2048.0, 1.0 / 1024.0) * 5.0).rgb;

      // Slope at two sizes: the fine one draws ridges, the wide one gives whole ranges a lit and a dark side.
      vec2 px = vec2(1.0 / 4096.0, 1.0 / 2048.0);
      vec2 a = px * 1.25;
      vec2 b = px * 4.0;
      float hE = texture2D(elevation, uv + vec2(b.x, 0.0)).r;
      float hW = texture2D(elevation, uv - vec2(b.x, 0.0)).r;
      float hN = texture2D(elevation, uv + vec2(0.0, b.y)).r;
      float hS = texture2D(elevation, uv - vec2(0.0, b.y)).r;
      float dE = texture2D(elevation, uv + vec2(a.x, 0.0)).r - texture2D(elevation, uv - vec2(a.x, 0.0)).r + (hE - hW) * 0.4;
      float dN = texture2D(elevation, uv + vec2(0.0, a.y)).r - texture2D(elevation, uv - vec2(0.0, a.y)).r + (hN - hS) * 0.4;
      float slope = length(vec2(dE, dN));
      // Valleys sit lower than the ground around them and collect shade.
      float hollow = clamp(((hE + hW + hN + hS) * 0.25 - h) * 22.0, -0.5, 1.0);

      // Fine creases, only near the camera and only while each one is bigger than a pixel.
      vec2 q = uv * vec2(5600.0, 2800.0);
      float qw = max(fwidth(q.x), fwidth(q.y));
      float fine = closeness * (1.0 - smoothstep(0.3, 1.0, qw));
      float m0 = 0.5;
      if (fine > 0.01) {
        m0 = fbm(q);
        float rough = (0.45 + smoothstep(0.03, 0.22, h) + slope * 16.0) * fine;
        dE += (fbm(q + vec2(0.7, 0.0)) - m0) * 0.045 * rough;
        dN += (fbm(q + vec2(0.0, 0.7)) - m0) * 0.045 * rough;
      }

      // Ground cover first, so the relief shades all of it the same way.
      vec3 ground = mix(col, forestColor, cover.r * 0.85);
      ground = mix(ground, dryColor, cover.g * 0.75);
      ground = mix(ground, highColor, smoothstep(0.08, 0.34, h) * 0.75);
      ground = mix(ground, rockColor, smoothstep(0.012, 0.05, slope) * smoothstep(0.08, 0.3, h) * 0.6);
      float snow = max(cover.b, smoothstep(0.44, 0.62, h + (m0 - 0.5) * 0.08 * fine));
      ground = mix(ground, snowColor, snow * 0.95);
      ground *= 1.0 + (m0 - 0.5) * 0.24 * fine;

      vec3 east = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-6, 0.0, 0.0));
      vec3 north = cross(n, east);
      vec3 tilted = normalize(n - (east * dE / max(cos(lat), 0.25) + north * dN) * relief);
      float lit = dot(tilted, sunDir) - dot(n, sunDir);
      // Shadows lean cool and deep, sunlit slopes warm, so ranges read as solid forms.
      ground = mix(ground, ground * shadeColor, clamp(-lit, 0.0, 0.5) * 1.9);
      ground = mix(ground, lightColor, clamp(lit, 0.0, 0.5) * 0.5);
      ground = mix(ground, ground * shadeColor, clamp(hollow, 0.0, 1.0) * 0.45 * (1.0 - snow));

      // Contour lines, one screen pixel wide, that appear as the camera comes down.
      float level = h * 26.0 + 0.37;
      float lw = fwidth(level);
      float toLine = 0.5 - abs(fract(level) - 0.5);
      float contour = 1.0 - smoothstep(0.5, 1.3, toLine / max(lw, 1e-5));
      contour *= (1.0 - smoothstep(0.12, 0.3, lw)) * smoothstep(0.03, 0.09, h) * (1.0 - snow);
      ground = mix(ground, inkColor, contour * 0.1 * closeness);

      // Forest stipple: small tree dots on a jittered grid, only where the camera is close enough to see them.
      vec2 cell = uv * vec2(3600.0, 1800.0);
      float cw = max(fwidth(cell.x), fwidth(cell.y));
      vec2 id = floor(cell);
      vec2 f = fract(cell);
      vec2 centre = 0.3 + 0.4 * vec2(hash(id), hash(id + 7.3));
      float radius = 0.17 + 0.1 * hash(id + 3.1);
      float tree = 1.0 - smoothstep(radius - cw, radius + cw, length(f - centre));
      tree *= step(hash(id + 1.7), cover.r * 1.15 - 0.2) * (1.0 - smoothstep(0.1, 0.3, cw));
      ground = mix(ground, forestDeep, tree * 0.55 * closeness);

      col = mix(col, ground, detail);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

export class LandMaterial extends ShaderMaterial {
  constructor() {
    super({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      vertexColors: true,
      uniforms: {
        elevation: { value: null },
        landcover: { value: null },
        detail: { value: 0 },
        closeness: { value: 0 },
        relief: { value: 20 },
        sunDir: { value: new Vector3(0, 1, 0) },
        forestColor: { value: new Color() },
        forestDeep: { value: new Color() },
        dryColor: { value: new Color() },
        highColor: { value: new Color() },
        rockColor: { value: new Color() },
        snowColor: { value: new Color() },
        lightColor: { value: new Color() },
        shadeColor: { value: new Color() },
        inkColor: { value: new Color() },
      },
    })
  }

  setTextures(elevation: Texture, landcover: Texture): void {
    this.uniforms.elevation.value = elevation
    this.uniforms.landcover.value = landcover
    this.uniforms.detail.value = 1
  }

  setPalette(p: Palette): void {
    this.uniforms.forestColor.value = toColor(p.forest)
    this.uniforms.forestDeep.value = toColor(p.forestDeep)
    this.uniforms.dryColor.value = toColor(p.dry)
    this.uniforms.highColor.value = toColor(p.high)
    this.uniforms.rockColor.value = toColor(p.rock)
    this.uniforms.snowColor.value = toColor(p.snow)
    this.uniforms.lightColor.value = toColor(p.haze)
    this.uniforms.shadeColor.value = toColor(p.shade)
    this.uniforms.inkColor.value = toColor(p.ink)
  }
}
