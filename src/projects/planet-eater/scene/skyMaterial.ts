import { BackSide, Color, ShaderMaterial, type Vector3 } from 'three';
import { fbm3, simplex3 } from '../../../shared/three/noise.glsl';

/**
 * Procedural sky: no texture. A unit sphere around the camera, pushed to the
 * far plane (z = w) so it's always behind everything.
 *
 * - Night: three hashed star layers (a few bright, many medium, a dust of faint
 *   ones), each star with its own jittered position, size, brightness, warm or
 *   cool tint and slow twinkle, plus a faint noise-modulated galactic band.
 * - Day: horizon → zenith gradient in the atmosphere's colour, a sun glow and
 *   disc, and a warm twilight band near the sun at dawn and dusk.
 */
const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // depth = 1: behind everything
}
`;

const fragment = /* glsl */ `
${simplex3}
${fbm3}
uniform vec3 uSunDir;
uniform vec3 uUp;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uNight;
uniform float uDay;
uniform float uTwilight;
uniform float uTime;
varying vec3 vDir;

vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}

// One star layer: each cell of a 3D grid (sampled on the view sphere) may hold
// a star at a random spot inside it.
vec3 starLayer(vec3 d, float scale, float density, float bright) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  vec3 h = hash33(cell);
  if (h.x > density) return vec3(0.0);
  vec3 pos = 0.2 + 0.6 * hash33(cell + 17.0);
  float dist = length(fract(p) - pos);
  float size = mix(0.11, 0.27, h.y * h.y * h.y);
  float core = smoothstep(size, 0.0, dist);
  float twinkle = 0.78 + 0.22 * sin(uTime * (0.8 + h.z * 3.0) + h.y * 40.0);
  vec3 tint = h.z < 0.18 ? vec3(1.0, 0.82, 0.62) : h.z > 0.82 ? vec3(0.72, 0.82, 1.0) : vec3(1.0);
  return tint * core * core * bright * twinkle * (0.45 + h.y);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 sun = normalize(uSunDir);
  float elev = dot(d, uUp);
  float sunAmt = max(dot(d, sun), 0.0);

  // ---- night
  vec3 bandN = normalize(vec3(0.32, 0.81, 0.49));
  float band = exp(-pow(dot(d, bandN) * 3.0, 2.0));
  float dust = fbm(d * 3.2, 4, 2.0, 0.5) * 0.5 + 0.5;
  vec3 stars = starLayer(d, 55.0, 0.08, 1.8)
             + starLayer(d, 150.0, 0.3 + band * 0.2, 0.9)
             + starLayer(d, 340.0, 0.16 + band * 0.35, 0.45);
  vec3 milky = vec3(0.5, 0.56, 0.85) * band * dust * dust * 0.1;
  vec3 night = uNight * (0.7 + 0.3 * (1.0 - clamp(elev, 0.0, 1.0))) + milky + stars;

  // ---- day
  vec3 day = mix(uHorizon, uZenith, smoothstep(0.0, 0.65, clamp(elev, 0.0, 1.0)));
  day += vec3(1.0, 0.92, 0.75) * pow(sunAmt, 20.0) * 0.35;

  // Stars fade fast at dawn, so mix on a curve.
  vec3 col = mix(night, day, uDay);
  // Warm twilight glow around the sun near the horizon.
  col += vec3(1.0, 0.48, 0.22) * pow(sunAmt, 5.0) * uTwilight * 0.7
       * (1.0 - smoothstep(0.0, 0.45, abs(elev)));
  // Sun disc.
  col += vec3(1.0, 0.95, 0.82) * smoothstep(0.9993, 0.9997, sunAmt) * 3.0;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSkyMaterial(sunDir: Vector3): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    side: BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir },
      uUp: { value: sunDir.clone().set(0, 1, 0) },
      uZenith: { value: new Color() },
      uHorizon: { value: new Color() },
      uNight: { value: new Color('#070a17') },
      uDay: { value: 0 },
      uTwilight: { value: 0 },
      uTime: { value: 0 },
    },
  });
}
