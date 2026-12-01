import { describe, expect, it } from 'vitest';
import {
  dirToFaceIndex,
  dirToFaceST,
  faceToDir,
  type Vec3,
} from '../../../shared/geometry/cubeSphere';
import { snoise3 } from '../../../shared/geometry/snoise';
import { buyUpgrade, cargoValue, addCargo, newEconomy, sellAll } from './economy';
import { PlanetTerrain } from './terrain';

const R = 250;
const N = 64;
/** A perfect sphere: base height 0 everywhere. */
function flatPlanet(): PlanetTerrain {
  return new PlanetTerrain(R, N, new Float32Array(6 * (N + 1) * (N + 1)), [0, 0, 0], {
    micro: false,
  });
}

/** Volume of the part of a sphere (radius a, centre at distance d) inside a ball of radius R. */
function lensVolume(a: number, d: number, Rb: number): number {
  return (
    (Math.PI *
      (Rb + a - d) ** 2 *
      (d * d + 2 * d * a - 3 * a * a + 2 * d * Rb + 6 * a * Rb - 3 * Rb * Rb)) /
    (12 * d)
  );
}

describe('cube-sphere mapping', () => {
  it('round-trips directions through face coordinates', () => {
    const out: Vec3 = [0, 0, 0];
    const st = { s: 0, t: 0 };
    for (let f = 0; f < 6; f++) {
      for (const [s, t] of [
        [0.1, 0.2],
        [0.5, 0.5],
        [0.93, 0.07],
      ] as const) {
        faceToDir(f, s, t, out);
        expect(dirToFaceIndex(...out)).toBe(f);
        dirToFaceST(f, ...out, st);
        expect(st.s).toBeCloseTo(s, 9);
        expect(st.t).toBeCloseTo(t, 9);
      }
    }
  });
});

describe('PlanetTerrain', () => {
  it('starts as a sphere of the sea-level radius', () => {
    const p = flatPlanet();
    expect(p.radiusAt(1, 2, 3)).toBeCloseTo(R, 6);
    expect(p.radiusAt(0, -1, 0)).toBeCloseTo(R, 6);
  });

  it('removes the analytic volume of the brush ∩ planet and lowers the ground', () => {
    const p = flatPlanet();
    const d = R - 0.2; // brush centre just below the surface
    const res = p.carve(0.3 * d, 0.4 * d, Math.sqrt(1 - 0.25) * d, 1);
    const expected = lensVolume(1, d, R);
    expect(res.volume).toBeGreaterThan(expected * 0.9);
    expect(res.volume).toBeLessThan(expected * 1.1);
    // Centre of the pit is ~0.8 m lower (brush bottom at d − 1).
    const dir: Vec3 = [0.3, 0.4, Math.sqrt(1 - 0.25)];
    expect(p.radiusAt(...dir)).toBeCloseTo(d - 1, 1);
    expect(res.dirty.length).toBeGreaterThan(0);
    expect(p.removedVolume).toBeCloseTo(res.volume, 9);
  });

  it('carving twice in the same place removes nothing new', () => {
    const p = flatPlanet();
    const c: Vec3 = [0, R, 0];
    p.carve(...c, 1);
    expect(p.carve(...c, 1).volume).toBeLessThan(1e-6);
  });

  it('digs continuously across a cube-face seam', () => {
    const p = flatPlanet();
    // Direction exactly on the edge between faces +X and +Z.
    const k = Math.SQRT1_2;
    const res = p.carve(k * (R - 0.3), 0, k * (R - 0.3), 1.2);
    expect(new Set(res.dirty.map((r) => r.face))).toEqual(new Set([0, 4]));
    // Ground just either side of the seam is lowered by the same amount.
    const a = 0.002;
    const left = p.radiusAt(Math.cos(Math.PI / 4 + a), 0, Math.sin(Math.PI / 4 + a));
    const right = p.radiusAt(Math.cos(Math.PI / 4 - a), 0, Math.sin(Math.PI / 4 - a));
    expect(left).toBeLessThan(R - 0.5);
    expect(Math.abs(left - right)).toBeLessThan(0.05);
  });

  it('raycasts onto the ground and into fresh pits', () => {
    const p = flatPlanet();
    const eye: Vec3 = [0, R + 1.7, 0];
    const hit = p.raycast(eye, [0, -1, 0], 4)!;
    expect(hit[1]).toBeCloseTo(R, 1);
    p.carve(0, R, 0, 1);
    const deeper = p.raycast(eye, [0, -1, 0], 4)!;
    expect(deeper[1]).toBeCloseTo(R - 1, 1);
    expect(p.raycast(eye, [0, 1, 0], 4)).toBeNull();
  });

  it('records what was mined and round-trips edits through save data', () => {
    const p = flatPlanet();
    const res = p.carve(0, R - 0.5, 0, 1.5);
    const mined = Object.values(res.mined).reduce((a, b) => a + b, 0);
    expect(mined).toBeCloseTo(res.volume, 6);
    expect(res.mined.soil).toBeGreaterThan(0);

    const { keys, data } = p.exportEdits();
    const q = flatPlanet();
    q.importEdits(keys, data, p.removedVolume);
    expect(q.radiusAt(0, 1, 0)).toBeCloseTo(p.radiusAt(0, 1, 0), 9);
    expect(q.tileCount).toBe(p.tileCount);
  });
});

describe('economy', () => {
  it('sells cargo for credits and buys upgrades', () => {
    const e = newEconomy();
    addCargo(e, { soil: 10, copper: 1 });
    expect(cargoValue(e)).toBe(10 * 2 + 60);
    expect(sellAll(e)).toBe(80);
    expect(e.credits).toBe(80);
    expect(cargoValue(e)).toBe(0);
    expect(buyUpgrade(e, 'pickaxe')).toBe(true); // 60
    expect(e.upgrades.pickaxe).toBe(2);
    expect(buyUpgrade(e, 'drill')).toBe(false); // can't afford 350
  });
});

describe('snoise3 (TS port of the GLSL noise)', () => {
  it('stays in [-1, 1], is continuous, and varies', () => {
    let min = Infinity;
    let max = -Infinity;
    for (let k = 0; k < 4000; k++) {
      // Offsets keep samples off exact lattice points, where the corner sort ties
      // and the simplex degenerates (a measure-zero quirk the GLSL shares).
      const v = snoise3(k * 0.137 + 0.0123, k * 0.071 - 3.0417, k * 0.029 + 7.0091);
      min = Math.min(min, v);
      max = Math.max(max, v);
      const near = snoise3(k * 0.137 + 0.0124, k * 0.071 - 3.0417, k * 0.029 + 7.0091);
      expect(Math.abs(near - v)).toBeLessThan(0.01);
    }
    expect(min).toBeGreaterThanOrEqual(-1);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(1);
  });
});

describe('micro relief', () => {
  it('adds sub-metre bumps that stay put when digging nearby', () => {
    const p = new PlanetTerrain(R, N, new Float32Array(6 * (N + 1) * (N + 1)), [0, 0, 0]);
    let min = Infinity;
    let max = -Infinity;
    for (let k = 0; k < 200; k++) {
      const r = p.radiusAt(Math.cos(k * 0.01), Math.sin(k * 0.01), 0.3);
      min = Math.min(min, r);
      max = Math.max(max, r);
    }
    expect(max - min).toBeGreaterThan(0.2);
    expect(max - min).toBeLessThan(2);
    const far = p.radiusAt(0, 0, 1);
    p.carve(0, R, 0, 1.5);
    expect(p.radiusAt(0, 0, 1)).toBe(far);
  });
});

describe('depth limits', () => {
  it('never cuts below the tool floor and reports hitting it', () => {
    const p = flatPlanet();
    const floor = R - 1.2;
    let hit = false;
    for (let k = 0; k < 10; k++) {
      const r = p.radiusAt(0, 1, 0);
      const res = p.carve(0, r - 0.3, 0, 0.8, floor);
      hit ||= res.hitFloor;
    }
    expect(p.radiusAt(0, 1, 0)).toBeGreaterThanOrEqual(floor - 1e-3);
    expect(hit).toBe(true);
  });

  it('keeps the core intact, even with legacy saves that dug past it', () => {
    const p = flatPlanet();
    expect(p.coreRadius).toBeCloseTo(R * 0.2, 9);
    // A pre-core save: removal deeper than the whole planet.
    const { keys, data } = (() => {
      const q = flatPlanet();
      q.carve(0, R, 0, 1);
      return q.exportEdits();
    })();
    data.fill(10_000);
    p.importEdits(keys, data, 0);
    expect(p.radiusAt(0, 1, 0)).toBeCloseTo(p.coreRadius, 6);
  });

  it('refuses (instantly) a brush that would reach the planet centre', () => {
    const p = flatPlanet();
    const t0 = performance.now();
    const res = p.carve(0, 1, 0, 5);
    expect(res.volume).toBe(0);
    expect(performance.now() - t0).toBeLessThan(20);
  });
});
