import { Color, DoubleSide, ShaderMaterial, Vector3 } from 'three';
import { surfaceGLSL, terrainGLSL } from '../../../shared/three/worlds/shaders';
import {
  applyWorldUniforms,
  createWorldUniforms,
} from '../../../shared/three/worlds/worldUniforms';
import type { WorldParams } from '../../../shared/worlds/world';
import {
  LAYER_BASALT,
  LAYER_MANTLE,
  LAYER_STONE,
  MATERIALS,
  SOIL_DEPTH,
  VEIN_FREQ,
  VEIN_THRESHOLD,
} from '../game/materials';

const vertex = /* glsl */ `
attribute float aH;
attribute float aDug;
varying vec3 vWorld;
varying vec3 vN;
varying float vH;
varying float vDug;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vH = aH;
  vDug = aDug;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/**
 * Original surface: the SHARED biome function (same as Planet Forge).
 * Dug ground: rock strata by depth + ore veins, using the same noise, offsets
 * and thresholds as materialAt() on the CPU, so visible veins = paid veins.
 */
const fragment = /* glsl */ `
${terrainGLSL}
${surfaceGLSL}
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uRadius;
uniform vec3 uVeinOffset;
uniform vec3 uSoil, uStone, uBasalt, uMantle, uCore, uCopper, uIron, uGold, uCrystal;
uniform vec3 uLampPos;
uniform vec3 uLampDir;
uniform float uLamp;
const vec3 NIGHT_AMBIENT = vec3(0.075, 0.085, 0.13);
const vec3 LAMP_COLOR = vec3(1.0, 0.93, 0.8);
varying vec3 vWorld;
varying vec3 vN;
varying float vH;
varying float vDug;

const float SOIL_DEPTH = ${SOIL_DEPTH.toFixed(3)};
const float LAYER_STONE = ${LAYER_STONE.toFixed(3)};
const float LAYER_BASALT = ${LAYER_BASALT.toFixed(3)};
const float LAYER_MANTLE = ${LAYER_MANTLE.toFixed(3)};
const float VEIN_FREQ = ${VEIN_FREQ.toFixed(8)};
const float VEIN_THRESHOLD = ${VEIN_THRESHOLD.toFixed(3)};

vec3 strata(vec3 p, float r, float below, out float glow) {
  float f = r / uRadius;
  glow = 0.0;
  vec3 layer = f > LAYER_STONE ? uStone : f > LAYER_BASALT ? uBasalt : f > LAYER_MANTLE ? uMantle : uCore;
  layer = mix(uSoil, layer, smoothstep(SOIL_DEPTH * 0.8, SOIL_DEPTH * 1.05, below));
  // Sedimentary banding, warped so it doesn't look ruled.
  float band = sin(r * 2.3 + snoise(p * 0.07) * 4.0) * 0.5 + 0.5;
  layer *= 0.8 + 0.2 * band;
  float vn = snoise(p * VEIN_FREQ + uVeinOffset);
  if (vn > VEIN_THRESHOLD && below > SOIL_DEPTH * 0.5) {
    vec3 ore = f > 0.93 ? uCopper : f > 0.75 ? uIron : f > 0.5 ? uGold : uCrystal;
    float sparkle = step(0.6, snoise(p * 9.0)) * 0.35;
    layer = mix(layer, ore * (1.0 + sparkle), smoothstep(VEIN_THRESHOLD, VEIN_THRESHOLD + 0.04, vn));
    glow = f < 0.5 ? 0.25 : 0.0;
  }
  if (f < 0.2) glow = 0.6;
  return layer;
}

void main() {
  float r = length(vWorld);
  vec3 up = vWorld / max(r, 1e-4);
  vec3 n = normalize(vN);
  if (dot(n, up) < -0.2) n = -n; // skirts / back faces
  float spec;
  float cityMask;
  vec3 col = surfaceColor(up, vH, n, up, spec, cityMask);

  // Dry planet: former seas are exposed seabeds (sand → rock with depth,
  // salt crusts in the shallows) instead of water.
  if (vH < 0.0) {
    float depth = clamp(-vH * 3.0, 0.0, 1.0);
    vec3 bed = mix(uBeach * 0.85, uRock * 0.8, smoothstep(0.02, 0.35, depth));
    // Deepest basins: dark silt with a hint of the old sea's colour.
    bed = mix(bed, mix(uRock, uDeep, 0.35) * 0.6, smoothstep(0.5, 1.0, depth));
    float mottle = snoise(vWorld * 0.03) * 0.5 + 0.5;
    bed *= 0.85 + 0.3 * mottle;
    float salt = smoothstep(0.6, 0.8, snoise(vWorld * 0.11) * 0.5 + 0.5)
               * (1.0 - smoothstep(0.0, 0.15, depth));
    col = mix(bed, vec3(0.86, 0.84, 0.78), salt * 0.45);
  }

  float dug = smoothstep(0.04, 0.2, vDug);
  float glow = 0.0;
  if (dug > 0.001) {
    float g;
    col = mix(col, strata(vWorld, r, vDug, g), dug);
    glow = g * dug;
  }
  // Ground-level grain so close-ups don't look like flat paint.
  float grain = snoise(vWorld * 1.4) * 0.5 + snoise(vWorld * 5.3) * 0.25;
  col *= 0.92 + 0.13 * grain;

  vec3 L = normalize(uSunDir);
  float day = smoothstep(-0.12, 0.25, dot(up, L));
  float diffuse = max(dot(n, L), 0.0);
  // Night never goes fully black: cool starlight ambient (the sky justifies it).
  vec3 ambient = mix(NIGHT_AMBIENT, uAtmo * 0.28 * uHasAtmo + 0.07, day);
  vec3 lit = col * (ambient + diffuse * day * 1.05);
  lit += col * glow;

  // Headlamp: a cone from the eye along the view, inverse-square falloff.
  if (uLamp > 0.001) {
    vec3 toP = vWorld - uLampPos;
    float d = length(toP);
    vec3 l = toP / max(d, 1e-4);
    float cone = smoothstep(0.76, 0.93, dot(l, uLampDir));
    float atten = 1.0 / (1.0 + 0.022 * d * d);
    float lambert = max(dot(n, -l), 0.0);
    lit += col * LAMP_COLOR * uLamp * atten * (cone * lambert * 2.6 + 0.07);
  }

  float dist = length(vWorld - cameraPosition);
  float fog = 1.0 - exp(-uFogDensity * dist);
  lit = mix(lit, uFogColor, clamp(fog, 0.0, 1.0));

  gl_FragColor = vec4(lit, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createGroundMaterial(
  world: WorldParams,
  radius: number,
  veinOffset: readonly [number, number, number],
  sunDir: Vector3,
): ShaderMaterial {
  const mat = (id: keyof typeof MATERIALS) => ({ value: new Color(MATERIALS[id].color) });
  const material = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    defines: { FRAGMENT_OCTAVES: 8 },
    side: DoubleSide,
    uniforms: {
      ...createWorldUniforms(),
      uSunDir: { value: sunDir },
      uFogColor: { value: new Color('#000000') },
      uFogDensity: { value: 0 },
      uRadius: { value: radius },
      uVeinOffset: { value: new Vector3(...veinOffset) },
      uLampPos: { value: new Vector3() },
      uLampDir: { value: new Vector3(0, 0, -1) },
      uLamp: { value: 0 },
      uSoil: mat('soil'),
      uStone: mat('stone'),
      uBasalt: mat('basalt'),
      uMantle: mat('mantle'),
      uCore: mat('core'),
      uCopper: mat('copper'),
      uIron: mat('iron'),
      uGold: mat('gold'),
      uCrystal: mat('crystal'),
    },
  });
  applyWorldUniforms(material.uniforms, world);
  return material;
}
