import { snoise3 } from '../../../shared/geometry/snoise';

/**
 * What the planet is made of. Rock layers depend on depth toward the core;
 * ore veins are 3D noise blobs. The ground shader draws the SAME layers and
 * veins (same noise, same thresholds) so what you see on a pit wall is what
 * lands in your cargo.
 */
export interface MaterialDef {
  id: MaterialId;
  name: string;
  /** Credits per cubic metre. */
  value: number;
  color: string;
}

export type MaterialId =
  'soil' | 'stone' | 'basalt' | 'mantle' | 'core' | 'copper' | 'iron' | 'gold' | 'crystal';

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  soil: { id: 'soil', name: 'Soil', value: 2, color: '#7a5a3c' },
  stone: { id: 'stone', name: 'Stone', value: 5, color: '#8b8580' },
  basalt: { id: 'basalt', name: 'Basalt', value: 12, color: '#4a4a52' },
  mantle: { id: 'mantle', name: 'Mantle rock', value: 40, color: '#9a3b22' },
  core: { id: 'core', name: 'Core metal', value: 120, color: '#ffb347' },
  copper: { id: 'copper', name: 'Copper ore', value: 60, color: '#d9783a' },
  iron: { id: 'iron', name: 'Iron ore', value: 90, color: '#b04a3a' },
  gold: { id: 'gold', name: 'Gold ore', value: 260, color: '#ffd23f' },
  crystal: { id: 'crystal', name: 'Crystal', value: 700, color: '#7ff0ff' },
};

export const MATERIAL_ORDER: readonly MaterialId[] = [
  'soil',
  'stone',
  'basalt',
  'mantle',
  'core',
  'copper',
  'iron',
  'gold',
  'crystal',
];

/** Soil depth below the ORIGINAL surface (metres). */
export const SOIL_DEPTH = 1.5;

/** Layer boundaries as fractions of the radius (r / R). Mirrored in the shader. */
export const LAYER_STONE = 0.9;
export const LAYER_BASALT = 0.7;
export const LAYER_MANTLE = 0.45;

/** Veins: noise frequency (per metre) and threshold. Mirrored in the shader. */
export const VEIN_FREQ = 1 / 9;
export const VEIN_THRESHOLD = 0.62;

/** Material at world point (x, y, z), `below` metres under the original surface. */
export function materialAt(
  x: number,
  y: number,
  z: number,
  r: number,
  radius: number,
  below: number,
  veinOffset: readonly [number, number, number],
): MaterialId {
  const f = r / radius; // 1 = sea level, 0 = centre
  if (f < 0.2) return 'core';
  const n = snoise3(
    x * VEIN_FREQ + veinOffset[0],
    y * VEIN_FREQ + veinOffset[1],
    z * VEIN_FREQ + veinOffset[2],
  );
  if (n > VEIN_THRESHOLD && below > SOIL_DEPTH * 0.5) {
    if (f > 0.93) return 'copper';
    if (f > 0.75) return 'iron';
    if (f > 0.5) return 'gold';
    return 'crystal';
  }
  if (below < SOIL_DEPTH) return 'soil';
  if (f > LAYER_STONE) return 'stone';
  if (f > LAYER_BASALT) return 'basalt';
  if (f > LAYER_MANTLE) return 'mantle';
  return 'core';
}
