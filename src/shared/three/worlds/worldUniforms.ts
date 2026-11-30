import { Color, type IUniform, Vector3 } from 'three';
import { type Palette, TERRAIN_TYPES, type WorldParams } from '../../worlds/world';

/** Palette entry → shader uniform. Add a colour to Palette + here + the shader. */
const PALETTE_UNIFORMS: Record<keyof Palette, string> = {
  deep: 'uDeep',
  shallow: 'uShallow',
  beach: 'uBeach',
  tundra: 'uTundra',
  taiga: 'uTaiga',
  grass: 'uGrass',
  forest: 'uForest',
  jungle: 'uJungle',
  savanna: 'uSavanna',
  desert: 'uDesert',
  rock: 'uRock',
  snow: 'uSnow',
  city: 'uCity',
  lights: 'uLights',
  atmosphere: 'uAtmo',
};

export interface WorldShifts {
  seaShift?: number;
  tempShift?: number;
  humidShift?: number;
}

/**
 * Every uniform used by terrainGLSL + surfaceGLSL, with placeholder values.
 * Any material that renders a world (Planet Forge, a game's ground) starts here.
 */
export function createWorldUniforms(): Record<string, IUniform> {
  return {
    uOffset: { value: new Vector3() },
    uScale: { value: 1 },
    uSeaLevel: { value: 0 },
    uMountains: { value: 0.5 },
    uTerrain: { value: 0 },
    uWarp: { value: 0 },
    uTemp: { value: 0 },
    uHumid: { value: 0 },
    uLife: { value: 1 },
    uCities: { value: 0 },
    uOceanGloss: { value: 1 },
    uHasAtmo: { value: 1 },
    ...Object.fromEntries(
      Object.values(PALETTE_UNIFORMS).map((name) => [name, { value: new Color() }]),
    ),
  };
}

/** Writes a world's parameters into uniforms made by createWorldUniforms(). */
export function applyWorldUniforms(
  u: Record<string, IUniform>,
  world: WorldParams,
  { seaShift = 0, tempShift = 0, humidShift = 0 }: WorldShifts = {},
): void {
  (u.uOffset!.value as Vector3).set(...world.offset);
  u.uScale!.value = world.scale;
  u.uSeaLevel!.value = world.seaLevel + seaShift;
  u.uMountains!.value = world.mountains;
  u.uTerrain!.value = TERRAIN_TYPES.indexOf(world.terrain);
  u.uWarp!.value = world.warp;
  u.uTemp!.value = world.temperature + tempShift;
  u.uHumid!.value = world.humidity + humidShift;
  u.uLife!.value = world.life;
  u.uCities!.value = world.cities;
  u.uOceanGloss!.value = world.oceanGloss;
  u.uHasAtmo!.value = world.hasAtmosphere ? 1 : 0;
  for (const [key, name] of Object.entries(PALETTE_UNIFORMS) as [keyof Palette, string][]) {
    (u[name]!.value as Color).set(world.colors[key]);
  }
}
