import {
  DataUtils,
  FloatType,
  HalfFloatType,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FACES } from '../../geometry/cubeSphere';
import type { WorldParams } from '../../worlds/world';
import { terrainGLSL } from './shaders';
import { applyWorldUniforms, createWorldUniforms } from './worldUniforms';

/**
 * Bakes a world's terrain height (terrain() − sea level, the same value Planet
 * Forge shades with) into 6 vertex-centred (n+1)² grids on the equiangular
 * cube-sphere, by rendering the SHARED GLSL on the GPU and reading it back.
 *
 * One source of truth: change the generator in shaders.ts and every game that
 * bakes heights walks on the new terrain. Cost: one render + readback per face
 * (~50–300 ms total at load).
 *
 * Returns heights laid out as [face][j][i] (j = t row, i = s column).
 */
export function bakeHeights(gl: WebGLRenderer, world: WorldParams, n: number): Float32Array {
  const size = n + 1;
  const fragment = /* glsl */ `
${terrainGLSL}
uniform vec3 uN, uU, uV;
uniform float uIntervals;
void main() {
  // gl_FragCoord is the texel centre (i + 0.5) → s = i / n (vertex-centred).
  vec2 st = (gl_FragCoord.xy - 0.5) / uIntervals;
  vec2 ab = tan((st - 0.5) * 1.5707963267948966);
  vec3 dir = normalize(uN + ab.x * uU + ab.y * uV);
  gl_FragColor = vec4(terrain(dir, 8) - uSeaLevel, 0.0, 0.0, 1.0);
}`;
  const material = new ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: fragment,
    uniforms: {
      ...createWorldUniforms(),
      uN: { value: new Vector3() },
      uU: { value: new Vector3() },
      uV: { value: new Vector3() },
      uIntervals: { value: n },
    },
    depthTest: false,
    depthWrite: false,
  });
  applyWorldUniforms(material.uniforms, world);

  // Float targets need EXT_color_buffer_float (near-universal on WebGL2);
  // fall back to half floats if it's missing.
  const full = gl.extensions.has('EXT_color_buffer_float');
  const target = new WebGLRenderTarget(size, size, {
    type: full ? FloatType : HalfFloatType,
    format: RGBAFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  });
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new OrthographicCamera();

  const out = new Float32Array(6 * size * size);
  const pixels = full ? new Float32Array(size * size * 4) : new Uint16Array(size * size * 4);
  const prev = gl.getRenderTarget();
  for (let f = 0; f < 6; f++) {
    const F = FACES[f]!;
    (material.uniforms.uN!.value as Vector3).set(...F.n);
    (material.uniforms.uU!.value as Vector3).set(...F.u);
    (material.uniforms.uV!.value as Vector3).set(...F.v);
    gl.setRenderTarget(target);
    gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    const base = f * size * size;
    for (let k = 0; k < size * size; k++) {
      out[base + k] = full
        ? (pixels as Float32Array)[k * 4]!
        : DataUtils.fromHalfFloat((pixels as Uint16Array)[k * 4]!);
    }
  }
  gl.setRenderTarget(prev);
  target.dispose();
  material.dispose();
  quad.geometry.dispose();
  return out;
}
