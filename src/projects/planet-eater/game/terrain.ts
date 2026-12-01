import {
  cellSolidAngle,
  dirToFaceIndex,
  dirToFaceST,
  FACE_ANGLE,
  FACES,
  faceToDir,
  type Vec3,
} from '../../../shared/geometry/cubeSphere';
import { CORE_FRACTION, EDIT_CELL, RELIEF, TILE } from './config';
import { type MaterialId, materialAt } from './materials';
import { snoise3 } from '../../../shared/geometry/snoise';

/** A changed area of one cube face, in (s, t) ∈ [0, 1]. */
export interface DirtyRect {
  face: number;
  s0: number;
  s1: number;
  t0: number;
  t1: number;
}

export interface CarveResult {
  /** Cubic metres removed. */
  volume: number;
  /** True when the dig depth limit (tool floor or core) stopped the cut. */
  hitFloor: boolean;
  mined: Partial<Record<MaterialId, number>>;
  dirty: DirtyRect[];
}

export interface SurfaceSample {
  /** Current surface radius (metres from the centre). */
  radius: number;
  /** Original terrain height (terrain() − sea level): drives biome colours. */
  h: number;
  /** Metres dug below the original surface. */
  dug: number;
}

const FACE_CORNER_ANGLE = 0.9553166; // angle from a face centre to its corner (≈54.7°)

/**
 * The planet as a radial heightmap on the equiangular cube-sphere:
 *
 *   radius(dir) = R · (1 + base(dir) · RELIEF) + micro(dir) − removal(dir)
 *
 * - `micro` adds walking-scale bumps (≈1 m and 0.3 m) the planet-scale
 *   generator doesn't have. It's computed from the position on the sea-level
 *   sphere, so it never changes as you dig, and lives in TS (not the bake) so
 *   collision, meshes and mining all agree exactly.
 * - `base` is baked once from the shared GLSL generator (never edited).
 * - `removal` is metres dug, stored in sparse 64×64 tiles at EDIT_CELL
 *   resolution, allocated only where the player has dug.
 *
 * Carving subtracts a sphere: every radial column the sphere crosses is cut
 * down to the sphere's lower surface, so pits are open to the sky (a heightmap
 * can't hold caves; by design). The removed volume is exact per column:
 * Ω · (r₁³ − r₀³) / 3.
 */
export class PlanetTerrain {
  readonly radius: number;
  readonly baseN: number;
  readonly editN: number;
  readonly totalVolume: number;
  /** Nothing is ever below this radius: the unmineable core. */
  readonly coreRadius: number;
  readonly veinOffset: readonly [number, number, number];
  removedVolume = 0;

  private readonly base: Float32Array;
  private readonly baseSize: number;
  private readonly tilesPerSide: number;
  private readonly tiles = new Map<number, Float32Array>();
  private readonly dir: Vec3 = [0, 0, 0];
  private readonly st = { s: 0, t: 0 };
  private readonly micro: boolean;

  constructor(
    radius: number,
    baseN: number,
    base: Float32Array,
    veinOffset: readonly [number, number, number],
    { micro = true }: { micro?: boolean } = {},
  ) {
    this.micro = micro;
    this.radius = radius;
    this.baseN = baseN;
    this.baseSize = baseN + 1;
    this.base = base;
    this.veinOffset = veinOffset;
    this.editN = Math.round((radius * FACE_ANGLE) / EDIT_CELL);
    this.tilesPerSide = Math.ceil((this.editN + 1) / TILE);
    this.totalVolume = (4 / 3) * Math.PI * radius ** 3;
    this.coreRadius = radius * CORE_FRACTION;
  }

  // ---------- sampling ----------

  /** Original terrain height (bilinear on the baked grid). */
  baseH(f: number, s: number, t: number): number {
    const n = this.baseN;
    const x = Math.min(Math.max(s, 0), 1) * n;
    const y = Math.min(Math.max(t, 0), 1) * n;
    const i = Math.min(Math.floor(x), n - 1);
    const j = Math.min(Math.floor(y), n - 1);
    const fx = x - i;
    const fy = y - j;
    const row = this.baseSize;
    const o = f * row * row + j * row + i;
    const b = this.base;
    const a = b[o]! + (b[o + 1]! - b[o]!) * fx;
    const c = b[o + row]! + (b[o + row + 1]! - b[o + row]!) * fx;
    return a + (c - a) * fy;
  }

  private tileKey(f: number, tx: number, ty: number): number {
    return (f * this.tilesPerSide + ty) * this.tilesPerSide + tx;
  }

  /** Removal (metres) at edit-grid vertex (i, j) of face f. */
  editGet(f: number, i: number, j: number): number {
    const tile = this.tiles.get(this.tileKey(f, (i / TILE) | 0, (j / TILE) | 0));
    return tile ? tile[(j % TILE) * TILE + (i % TILE)]! : 0;
  }

  private editAdd(f: number, i: number, j: number, amount: number): void {
    const key = this.tileKey(f, (i / TILE) | 0, (j / TILE) | 0);
    let tile = this.tiles.get(key);
    if (!tile) {
      tile = new Float32Array(TILE * TILE);
      this.tiles.set(key, tile);
    }
    tile[(j % TILE) * TILE + (i % TILE)]! += amount;
  }

  /** Removal (bilinear on the edit grid). */
  removal(f: number, s: number, t: number): number {
    if (this.tiles.size === 0) return 0;
    const n = this.editN;
    const x = Math.min(Math.max(s, 0), 1) * n;
    const y = Math.min(Math.max(t, 0), 1) * n;
    const i = Math.min(Math.floor(x), n - 1);
    const j = Math.min(Math.floor(y), n - 1);
    const fx = x - i;
    const fy = y - j;
    const a = this.editGet(f, i, j);
    const b = this.editGet(f, i + 1, j);
    const c = this.editGet(f, i, j + 1);
    const d = this.editGet(f, i + 1, j + 1);
    if (a === 0 && b === 0 && c === 0 && d === 0) return 0;
    const top = a + (b - a) * fx;
    const bottom = c + (d - c) * fx;
    return top + (bottom - top) * fy;
  }

  /** Original (undug) surface radius for terrain height h along unit dir. */
  baseRadius(h: number, dx: number, dy: number, dz: number): number {
    const R = this.radius;
    let r = R * (1 + h * RELIEF);
    if (this.micro) {
      const x = dx * R;
      const y = dy * R;
      const z = dz * R;
      const bump = snoise3(x / 6, y / 6, z / 6) * 0.55 + snoise3(x / 1.7, y / 1.7, z / 1.7) * 0.15;
      r += bump * (h > 0 ? 1 : 0.4); // calmer sea floor
    }
    return r;
  }

  /** Full surface sample at face coordinates (used by mesh builders). */
  sampleFace(f: number, s: number, t: number, out: SurfaceSample, dir?: Vec3): SurfaceSample {
    const d = dir ?? faceToDir(f, s, t, this.dir);
    const h = this.baseH(f, s, t);
    const dug = this.removal(f, s, t);
    out.h = h;
    out.dug = dug;
    // Never below the core (also repairs saves from before the core existed).
    out.radius = Math.max(this.coreRadius, this.baseRadius(h, d[0], d[1], d[2]) - dug);
    return out;
  }

  /** Full surface sample along a direction (finds the right face). */
  sampleDir(d: Vec3, out: SurfaceSample): SurfaceSample {
    const f = dirToFaceIndex(d[0], d[1], d[2]);
    dirToFaceST(f, d[0], d[1], d[2], this.st);
    return this.sampleFace(f, this.st.s, this.st.t, out, d);
  }

  /** Surface radius along a (not necessarily unit) direction. */
  radiusAt(x: number, y: number, z: number): number {
    const f = dirToFaceIndex(x, y, z);
    dirToFaceST(f, x, y, z, this.st);
    const h = this.baseH(f, this.st.s, this.st.t);
    const inv = 1 / Math.sqrt(x * x + y * y + z * z);
    const base = this.baseRadius(h, x * inv, y * inv, z * inv);
    return Math.max(this.coreRadius, base - this.removal(f, this.st.s, this.st.t));
  }

  // ---------- editing ----------

  /**
   * Remove a sphere of radius `brush` centred at world point c, never cutting
   * below radius `floor` (the tool's depth limit; never below the core).
   */
  carve(cx: number, cy: number, cz: number, brush: number, floor = 0): CarveResult {
    const result: CarveResult = { volume: 0, mined: {}, dirty: [], hitFloor: false };
    const cl = Math.sqrt(cx * cx + cy * cy + cz * cz);
    // Safety: a brush that reaches the planet's centre would hit every column
    // on the planet (millions of samples). Tools can't get there anyway.
    if (cl < brush * 2) return result;
    const minR = Math.max(floor, this.coreRadius);
    const dx = cx / cl;
    const dy = cy / cl;
    const dz = cz / cl;
    const ang = cl > brush ? Math.asin(brush / cl) : Math.PI;
    const n = this.editN;
    const c2 = cl * cl - brush * brush;
    const dir = this.dir;

    for (let f = 0; f < 6; f++) {
      const F = FACES[f]!;
      const cosToFace = dx * F.n[0] + dy * F.n[1] + dz * F.n[2];
      if (ang < Math.PI / 2 && Math.acos(Math.min(1, cosToFace)) > FACE_CORNER_ANGLE + ang)
        continue;

      // Index window around the brush centre on this face (whole face if unsure).
      let s0 = 0;
      let s1 = 1;
      let t0 = 0;
      let t1 = 1;
      if (ang < Math.PI / 4 && dirToFaceST(f, dx, dy, dz, this.st)) {
        const span = (ang / FACE_ANGLE) * 1.5 + 2 / n;
        s0 = Math.max(0, this.st.s - span);
        s1 = Math.min(1, this.st.s + span);
        t0 = Math.max(0, this.st.t - span);
        t1 = Math.min(1, this.st.t + span);
        if (s0 >= s1 || t0 >= t1) continue;
      }
      const i0 = Math.floor(s0 * n);
      const i1 = Math.ceil(s1 * n);
      const j0 = Math.floor(t0 * n);
      const j1 = Math.ceil(t1 * n);
      let minI = Infinity;
      let maxI = -Infinity;
      let minJ = Infinity;
      let maxJ = -Infinity;

      for (let j = j0; j <= j1; j++) {
        const t = j / n;
        for (let i = i0; i <= i1; i++) {
          const s = i / n;
          faceToDir(f, s, t, dir);
          // Radial line r·dir meets the sphere where r² − 2r·b + c2 = 0.
          const b = dir[0] * cx + dir[1] * cy + dir[2] * cz;
          if (b <= 0) continue;
          const disc = b * b - c2;
          if (disc <= 0) continue;
          const cut = b - Math.sqrt(disc);
          const low = Math.max(minR, cut);
          const baseR = this.baseRadius(this.baseH(f, s, t), dir[0], dir[1], dir[2]);
          const cur = baseR - this.editGet(f, i, j);
          if (cut < minR && cur <= minR + 0.05) result.hitFloor = true;
          // Skip sub-0.1 mm changes: float32 rounding noise, not digging.
          if (cur - low < 1e-4) continue;

          this.editAdd(f, i, j, cur - low);
          const omega = cellSolidAngle(s, t, n);
          const vol = (omega * (cur * cur * cur - low * low * low)) / 3;
          result.volume += vol;
          this.accumulate(result, dir, low, cur, baseR, vol);
          if (i < minI) minI = i;
          if (i > maxI) maxI = i;
          if (j < minJ) minJ = j;
          if (j > maxJ) maxJ = j;
        }
      }
      if (minI <= maxI) {
        result.dirty.push({ face: f, s0: minI / n, s1: maxI / n, t0: minJ / n, t1: maxJ / n });
      }
    }
    this.removedVolume += result.volume;
    return result;
  }

  /** Split a removed column into materials (sampled every ~2 m of depth). */
  private accumulate(
    result: CarveResult,
    dir: Vec3,
    low: number,
    high: number,
    baseR: number,
    vol: number,
  ): void {
    const steps = Math.min(8, Math.max(1, Math.ceil((high - low) / 2)));
    const share = vol / steps;
    for (let k = 0; k < steps; k++) {
      const r = low + ((k + 0.5) / steps) * (high - low);
      const id = materialAt(
        dir[0] * r,
        dir[1] * r,
        dir[2] * r,
        r,
        this.radius,
        baseR - r,
        this.veinOffset,
      );
      result.mined[id] = (result.mined[id] ?? 0) + share;
    }
  }

  // ---------- raycast ----------

  /**
   * First point where a ray from `o` along unit `d` hits the ground, within
   * `max` metres. Marches in 8 cm steps then bisects.
   */
  raycast(o: Vec3, d: Vec3, max: number): Vec3 | null {
    const STEP = 0.08;
    let prev = 0;
    for (let t = STEP; t <= max; t += STEP) {
      const x = o[0] + d[0] * t;
      const y = o[1] + d[1] * t;
      const z = o[2] + d[2] * t;
      const r = Math.sqrt(x * x + y * y + z * z);
      if (r <= this.radiusAt(x, y, z)) {
        let lo = prev;
        let hi = t;
        for (let k = 0; k < 6; k++) {
          const mid = (lo + hi) / 2;
          const mx = o[0] + d[0] * mid;
          const my = o[1] + d[1] * mid;
          const mz = o[2] + d[2] * mid;
          if (Math.sqrt(mx * mx + my * my + mz * mz) <= this.radiusAt(mx, my, mz)) hi = mid;
          else lo = mid;
        }
        return [o[0] + d[0] * hi, o[1] + d[1] * hi, o[2] + d[2] * hi];
      }
      prev = t;
    }
    return null;
  }

  // ---------- persistence ----------

  exportEdits(): { keys: number[]; data: Float32Array } {
    const keys = [...this.tiles.keys()];
    const data = new Float32Array(keys.length * TILE * TILE);
    keys.forEach((k, idx) => {
      data.set(this.tiles.get(k)!, idx * TILE * TILE);
    });
    return { keys, data };
  }

  importEdits(keys: readonly number[], data: Float32Array, removedVolume: number): void {
    this.tiles.clear();
    keys.forEach((k, idx) => {
      this.tiles.set(k, data.slice(idx * TILE * TILE, (idx + 1) * TILE * TILE));
    });
    this.removedVolume = removedVolume;
  }

  get tileCount(): number {
    return this.tiles.size;
  }
}
