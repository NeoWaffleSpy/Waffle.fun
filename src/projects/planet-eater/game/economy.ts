import { MATERIAL_ORDER, MATERIALS, type MaterialId } from './materials';

export type ToolId = 'pickaxe' | 'drill';
export type UpgradeId = 'pickaxe' | 'drill';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** Description per level (index = level after buying). */
  levels: readonly { cost: number; desc: string }[];
}

/**
 * Upgrade ladder. Level 0 = not owned. The pickaxe starts at level 1.
 * Phase 2 adds bombs and cannons here; phase 3 orbital weapons.
 */
export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  pickaxe: {
    id: 'pickaxe',
    name: 'Pickaxe',
    levels: [
      { cost: 0, desc: '' },
      { cost: 0, desc: 'Rusty pickaxe' },
      { cost: 60, desc: 'Steel head: bigger bites' },
      { cost: 220, desc: 'Tungsten head: faster swings' },
      { cost: 700, desc: 'Diamond edge' },
    ],
  },
  drill: {
    id: 'drill',
    name: 'Drill',
    levels: [
      { cost: 0, desc: '' },
      { cost: 350, desc: 'Hand drill: hold to bore' },
      { cost: 1200, desc: 'Twin-bit drill: wider bore' },
      { cost: 4000, desc: 'Plasma drill' },
    ],
  },
};

export const UPGRADE_ORDER: readonly UpgradeId[] = ['pickaxe', 'drill'];

export interface ToolStats {
  /** Sphere radius removed per hit (metres). */
  radius: number;
  /** Seconds between hits. */
  interval: number;
  /** Deepest it can dig, as a fraction of the planet radius (r / R). */
  floor: number;
}

export function toolStats(tool: ToolId, level: number): ToolStats {
  if (tool === 'pickaxe') {
    const l = Math.max(1, level);
    return {
      radius: [0, 0.5, 0.65, 0.8, 1.0][l]!,
      interval: [0, 0.45, 0.42, 0.34, 0.3][l]!,
      floor: 0.95,
    };
  }
  const l = Math.max(1, level);
  return {
    radius: [0, 0.85, 1.15, 1.5][l]!,
    interval: [0, 0.12, 0.1, 0.08][l]!,
    floor: [0, 0.92, 0.88, 0.84][l]!,
  };
}

export interface Economy {
  credits: number;
  /** Cubic metres held, per material. */
  cargo: Partial<Record<MaterialId, number>>;
  upgrades: Record<UpgradeId, number>;
  lifetimeEarned: number;
}

export function newEconomy(): Economy {
  return { credits: 0, cargo: {}, upgrades: { pickaxe: 1, drill: 0 }, lifetimeEarned: 0 };
}

export function addCargo(e: Economy, mined: Partial<Record<MaterialId, number>>): void {
  for (const id of MATERIAL_ORDER) {
    const v = mined[id];
    if (v) e.cargo[id] = (e.cargo[id] ?? 0) + v;
  }
}

export function cargoValue(e: Economy): number {
  let total = 0;
  for (const id of MATERIAL_ORDER) total += (e.cargo[id] ?? 0) * MATERIALS[id].value;
  return Math.floor(total);
}

/** How many metres below sea level a tool can reach on a planet of radius R. */
export function toolDepth(tool: ToolId, level: number, radius: number): number {
  return Math.round((1 - toolStats(tool, level).floor) * radius);
}

/** Sell everything aboard. Returns credits earned. */
export function sellAll(e: Economy): number {
  const earned = cargoValue(e);
  e.credits += earned;
  e.lifetimeEarned += earned;
  e.cargo = {};
  return earned;
}

export function nextUpgrade(e: Economy, id: UpgradeId): { cost: number; desc: string } | null {
  return UPGRADES[id].levels[e.upgrades[id] + 1] ?? null;
}

export function buyUpgrade(e: Economy, id: UpgradeId): boolean {
  const next = nextUpgrade(e, id);
  if (!next || e.credits < next.cost) return false;
  e.credits -= next.cost;
  e.upgrades[id]++;
  return true;
}
