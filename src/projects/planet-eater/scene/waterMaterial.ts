import { Color, DoubleSide, type IUniform, ShaderMaterial } from 'three';
import type { WorldParams } from '../../../shared/worlds/world';

/**
 * Sea surface at sea level. Shares the ground's sun + fog uniform objects so
 * lighting and fog always match.
 */
export function createWaterMaterial(
  world: WorldParams,
  shared: { uSunDir: IUniform; uFogColor: IUniform; uFogDensity: IUniform },
): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
    uniforms: {
      ...shared,
      uDeep: { value: new Color(world.colors.deep) },
      uShallow: { value: new Color(world.colors.shallow) },
      uSnow: { value: new Color(world.colors.snow) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir, uFogColor, uDeep, uShallow;
      uniform float uFogDensity;
      varying vec3 vWorld;
      void main() {
        vec3 up = normalize(vWorld);
        vec3 V = normalize(cameraPosition - vWorld);
        vec3 L = normalize(uSunDir);
        float facing = abs(dot(up, V));
        float fresnel = pow(1.0 - facing, 4.0);
        float day = smoothstep(-0.12, 0.25, dot(up, L));
        vec3 col = mix(uShallow, uDeep, 0.55 + 0.45 * facing);
        float spec = pow(max(dot(reflect(-L, up), V), 0.0), 80.0) * day;
        vec3 lit = col * (0.06 + day * 0.9) + spec * 0.8 + fresnel * 0.25 * day;
        float alpha = mix(0.6, 0.95, fresnel);
        float fog = 1.0 - exp(-uFogDensity * length(vWorld - cameraPosition));
        gl_FragColor = vec4(mix(lit, uFogColor, clamp(fog, 0.0, 1.0)), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
