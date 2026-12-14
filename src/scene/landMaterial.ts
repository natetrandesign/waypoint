// Land shading. The country colour comes in per vertex. On top of it the shader paints forest, dry
// land, high ground and snow, then lights the slopes from the sun so mountains read as relief.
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

  void main() {
    vec3 n = normalize(vDir);
    vec3 col = vTint;

    if (detail > 0.0) {
      float lat = asin(clamp(n.y, -1.0, 1.0));
      float lon = atan(-n.z, n.x);
      vec2 uv = vec2(lon / (2.0 * PI) + 0.5, lat / PI + 0.5);

      float h = texture2D(elevation, uv).r;
      vec3 cover = texture2D(landcover, uv).rgb;

      // Ground cover first, so the relief shades all of it the same way.
      vec3 ground = mix(col, forestColor, cover.r * 0.62);
      ground = mix(ground, dryColor, cover.g * 0.7);
      ground = mix(ground, highColor, smoothstep(0.1, 0.42, h) * 0.8);
      float snow = max(cover.b, smoothstep(0.46, 0.66, h));
      ground = mix(ground, snowColor, snow * 0.92);

      // Slope from neighbouring height samples, turned into a tilted surface normal.
      vec2 px = vec2(1.0 / 4096.0, 1.0 / 2048.0) * 1.25;
      float dE = texture2D(elevation, uv + vec2(px.x, 0.0)).r - texture2D(elevation, uv - vec2(px.x, 0.0)).r;
      float dN = texture2D(elevation, uv + vec2(0.0, px.y)).r - texture2D(elevation, uv - vec2(0.0, px.y)).r;
      vec3 east = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-6, 0.0, 0.0));
      vec3 north = cross(n, east);
      vec3 tilted = normalize(n - (east * dE / max(cos(lat), 0.25) + north * dN) * relief);
      float lit = dot(tilted, sunDir) - dot(n, sunDir);
      // Shadows lean toward a cool green and never go grey, so slopes stay pastel.
      ground = mix(ground, ground * shadeColor, clamp(-lit, 0.0, 0.42) * 1.9);
      ground = mix(ground, lightColor, clamp(lit, 0.0, 0.5) * 0.85);

      // Contour lines, one screen pixel wide, that appear as the camera comes down.
      float level = h * 26.0 + 0.37;
      float lw = fwidth(level);
      float toLine = 0.5 - abs(fract(level) - 0.5);
      float contour = 1.0 - smoothstep(0.5, 1.3, toLine / max(lw, 1e-5));
      contour *= (1.0 - smoothstep(0.12, 0.3, lw)) * smoothstep(0.03, 0.09, h) * (1.0 - snow);
      ground = mix(ground, inkColor, contour * 0.16 * closeness);

      // Forest stipple: small tree dots on a jittered grid, only where the camera is close enough to see them.
      vec2 cell = uv * vec2(3600.0, 1800.0);
      float cw = max(fwidth(cell.x), fwidth(cell.y));
      vec2 id = floor(cell);
      vec2 f = fract(cell);
      vec2 centre = 0.3 + 0.4 * vec2(hash(id), hash(id + 7.3));
      float radius = 0.17 + 0.1 * hash(id + 3.1);
      float tree = 1.0 - smoothstep(radius - cw, radius + cw, length(f - centre));
      tree *= step(hash(id + 1.7), cover.r * 1.15 - 0.2) * (1.0 - smoothstep(0.1, 0.3, cw));
      ground = mix(ground, forestDeep, tree * 0.5 * closeness);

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
        relief: { value: 9 },
        sunDir: { value: new Vector3(0, 1, 0) },
        forestColor: { value: new Color() },
        forestDeep: { value: new Color() },
        dryColor: { value: new Color() },
        highColor: { value: new Color() },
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
    this.uniforms.snowColor.value = toColor(p.snow)
    this.uniforms.lightColor.value = toColor(p.haze)
    this.uniforms.shadeColor.value = toColor(p.shade)
    this.uniforms.inkColor.value = toColor(p.ink)
  }
}
