import { Vector3 } from 'three';
import type { Vec3 } from '../../../shared/geometry/cubeSphere';
import { mulberry32 } from '../../../shared/random';
import { hash32 } from '../../../shared/worlds/dmath';
import { type WorldParams, worldFromSeed } from '../../../shared/worlds/world';
import { type PlanetSize, REACH, SIZES } from './config';
import { addCargo, cargoValue, newEconomy, type Economy, type ToolId, toolStats } from './economy';
import { Player } from './player';
import type { SaveGame } from './save';
import { type CarveResult, PlanetTerrain } from './terrain';

/** Planet types whose seas are drained in this game get a "dried" label. */
const DRIED: Record<string, string> = {
  'Ocean world': 'Dried ocean world',
  Archipelago: 'Dried archipelago',
};

/**
 * World for this game: the shared generator, uninhabited (no cities) and dry.
 * Seas are drained: the basins stay (same shape as in Planet Forge) but there's
 * no water to block the view or slow you down; seabeds are walkable and mineable.
 */
export function minerWorld(seed: number): WorldParams {
  const w = worldFromSeed(seed);
  const dried = DRIED[w.archetype];
  return {
    ...w,
    archetype: dried ?? w.archetype,
    // No seas, little evaporation: drained worlds keep a third of their clouds.
    cloudCover: dried ? w.cloudCover * 0.35 : w.cloudCover,
    cities: 0,
  };
}

/**
 * All mutable game state outside React: terrain, economy, player, tools.
 * The scene drives it every frame; the UI reads snapshots through the store.
 */
export class Game {
  readonly seed: number;
  readonly size: PlanetSize;
  readonly world: WorldParams;
  readonly terrain: PlanetTerrain;
  readonly economy: Economy;
  readonly player = new Player();
  landing: Vec3 | null;
  tool: ToolId = 'pickaxe';
  /** Headlamp: 'auto' lights it at dusk; F switches to manual on/off. */
  lampMode: 'auto' | 'on' | 'off' = 'auto';
  private cooldown = 0;

  constructor(seed: number, size: PlanetSize, base: Float32Array, save: SaveGame | null) {
    this.seed = seed;
    this.size = size;
    this.world = minerWorld(seed);
    const spec = SIZES[size];
    const rand = mulberry32(hash32(seed, 0x6f726573));
    const veins: [number, number, number] = [rand() * 200, rand() * 200, rand() * 200];
    this.terrain = new PlanetTerrain(spec.radius, spec.baseIntervals, base, veins);
    this.economy = save ? save.economy : newEconomy();
    this.landing = save?.landing ?? null;
    if (save) this.terrain.importEdits(save.tileKeys, save.tileData, save.removedVolume);
  }

  /** Fraction of the planet's volume eaten (0..1). */
  get eaten(): number {
    return this.terrain.removedVolume / this.terrain.totalVolume;
  }

  /** A dry landing spot: the saved one, or the first land found from a seeded scan. */
  landingDir(): Vector3 {
    if (this.landing) return new Vector3(...this.landing);
    const rand = mulberry32(this.seed ^ 0x1a2b3c);
    const R = this.terrain.radius;
    for (let k = 0; k < 400; k++) {
      const v = new Vector3(rand() * 2 - 1, rand() * 1.2 - 0.6, rand() * 2 - 1).normalize();
      if (this.terrain.radiusAt(v.x, v.y, v.z) > R + 0.5) return v;
    }
    return new Vector3(0, 0.3, 1).normalize();
  }

  setLanding(dir: Vec3): void {
    this.landing = dir;
  }

  /** F: flip the lamp to the opposite of what it's doing now (manual from then on). */
  toggleLamp(currentlyOn: boolean): void {
    this.lampMode = currentlyOn ? 'off' : 'on';
  }

  selectTool(t: ToolId): boolean {
    if (t === 'drill' && this.economy.upgrades.drill === 0) return false;
    this.tool = t;
    return true;
  }

  /**
   * Advance tool timing; when `using` and ready, dig where the player looks.
   * Returns the carve result (for chunk rebuilds + UI), or null.
   */
  useTool(dt: number, using: boolean): (CarveResult & { value: number }) | null {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!using || this.cooldown > 0) return null;
    const stats = toolStats(this.tool, this.economy.upgrades[this.tool]);
    const eye = this.player.eye(new Vector3());
    const dir = this.player.viewDir(new Vector3());
    const hit = this.terrain.raycast([eye.x, eye.y, eye.z], [dir.x, dir.y, dir.z], REACH);
    if (!hit) return null;
    this.cooldown = stats.interval;
    // Centre the brush a little inside the surface so each hit bites in.
    const push = stats.radius * (this.tool === 'drill' ? 0.45 : 0.3);
    const res = this.terrain.carve(
      hit[0] + dir.x * push,
      hit[1] + dir.y * push,
      hit[2] + dir.z * push,
      stats.radius,
      this.terrain.radius * stats.floor,
    );
    if (res.volume <= 0) return res.hitFloor ? { ...res, value: 0 } : null;
    const before = cargoValue(this.economy);
    addCargo(this.economy, res.mined);
    return { ...res, value: cargoValue(this.economy) - before };
  }

  toSave(): SaveGame {
    const { keys, data } = this.terrain.exportEdits();
    const p = this.player.pos;
    const len = p.length();
    return {
      version: 1,
      seed: this.seed,
      size: this.size,
      economy: structuredClone(this.economy),
      removedVolume: this.terrain.removedVolume,
      tileKeys: keys,
      tileData: data,
      landing: len > 0 ? [p.x / len, p.y / len, p.z / len] : this.landing,
      savedAt: Date.now(),
    };
  }
}
