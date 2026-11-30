import { Group, Mesh, type ShaderMaterial, type Vector3 } from 'three';
import { FACE_ANGLE, faceToDir, type Vec3 } from '../../../shared/geometry/cubeSphere';
import { CHUNK_SPAN, RELIEF } from '../game/config';
import type { DirtyRect, PlanetTerrain } from '../game/terrain';
import { buildPatch } from './patch';

interface Chunk {
  f: number;
  cx: number;
  cy: number;
  center: Vec3;
  mesh: Mesh | null;
  lod: number;
  want: number;
  dist: number;
  dirty: boolean;
}

/**
 * How far the ground can be seen from radius `r`: horizon distance plus how far
 * the tallest possible mountain pokes above it. Used for chunk culling and fog.
 */
export function viewDistance(R: number, r: number): number {
  const alt = Math.max(2, r - R);
  return Math.min(
    Math.PI * R,
    Math.sqrt(2 * R * alt + alt * alt) + Math.sqrt(2 * R * R * RELIEF) + 40,
  );
}

/** Quads per chunk side by distance (chunks span ~24 m). */
function lodFor(d: number): number {
  if (d < 35) return 64;
  if (d < 90) return 32;
  if (d < 220) return 16;
  return 8;
}

/**
 * Surface level-of-detail: each cube face is split into C×C chunks of ~24 m.
 * Chunks near the camera get dense meshes (≈37 cm quads), far ones coarse,
 * beyond the horizon none. Digging marks chunks dirty and rebuilds them
 * immediately so the hole appears the same frame.
 */
export class ChunkManager {
  readonly group = new Group();
  private readonly chunks: Chunk[] = [];
  private readonly queue: Chunk[] = [];
  private readonly C: number;
  private readonly chunkAngle: number;
  private frame = 0;
  private readonly terrain: PlanetTerrain;
  private readonly material: ShaderMaterial;

  constructor(terrain: PlanetTerrain, material: ShaderMaterial) {
    this.terrain = terrain;
    this.material = material;
    this.C = Math.max(8, Math.round((terrain.radius * FACE_ANGLE) / CHUNK_SPAN));
    this.chunkAngle = (FACE_ANGLE / this.C) * 0.75;
    for (let f = 0; f < 6; f++) {
      for (let cy = 0; cy < this.C; cy++) {
        for (let cx = 0; cx < this.C; cx++) {
          const center: Vec3 = [0, 0, 0];
          faceToDir(f, (cx + 0.5) / this.C, (cy + 0.5) / this.C, center);
          this.chunks.push({
            f,
            cx,
            cy,
            center,
            mesh: null,
            lod: 0,
            want: 0,
            dist: 0,
            dirty: false,
          });
        }
      }
    }
  }

  /** Call every frame with the camera (or the point to preload around). */
  update(cam: Vector3, budgetMs = 5): void {
    if (this.frame++ % 6 === 0) this.reselect(cam);
    const start = performance.now();
    while (this.queue.length > 0 && performance.now() - start < budgetMs) {
      const c = this.queue.shift()!;
      if (c.want > 0 && (c.want !== c.lod || c.dirty)) this.build(c, c.want);
    }
  }

  /** Synchronously build everything needed around `cam` (e.g. behind a beam flash). */
  preload(cam: Vector3): void {
    this.reselect(cam);
    for (const c of this.queue) if (c.want > 0) this.build(c, c.want);
    this.queue.length = 0;
  }

  private reselect(cam: Vector3): void {
    const R = this.terrain.radius;
    const r = cam.length();
    const cd: Vec3 = [cam.x / r, cam.y / r, cam.z / r];
    const alt = Math.max(2, r - R);
    const view = viewDistance(R, r);
    this.queue.length = 0;
    for (const c of this.chunks) {
      const dot = c.center[0] * cd[0] + c.center[1] * cd[1] + c.center[2] * cd[2];
      const ground = Math.max(0, (Math.acos(Math.min(1, dot)) - this.chunkAngle) * R);
      if (ground > view) {
        c.want = 0;
        if (c.mesh) this.drop(c);
        continue;
      }
      c.dist = Math.sqrt(ground * ground + alt * alt);
      c.want = lodFor(c.dist);
      if (c.want !== c.lod || c.dirty || !c.mesh) this.queue.push(c);
    }
    this.queue.sort((a, b) => a.dist - b.dist);
  }

  private build(c: Chunk, lod: number): void {
    const span = 1 / this.C;
    const quad = (this.terrain.radius * FACE_ANGLE * span) / lod;
    const geo = buildPatch(this.terrain, c.f, c.cx * span, c.cy * span, span, lod, quad * 3 + 0.4);
    if (c.mesh) {
      c.mesh.geometry.dispose();
      c.mesh.geometry = geo;
    } else {
      c.mesh = new Mesh(geo, this.material);
      c.mesh.matrixAutoUpdate = false;
      this.group.add(c.mesh);
    }
    c.lod = lod;
    c.dirty = false;
  }

  private drop(c: Chunk): void {
    if (!c.mesh) return;
    this.group.remove(c.mesh);
    c.mesh.geometry.dispose();
    c.mesh = null;
    c.lod = 0;
  }

  /** Rebuild chunks touched by an edit (now, so the hole shows this frame). */
  markDirty(rects: readonly DirtyRect[]): void {
    const C = this.C;
    const margin = 2 / this.terrain.editN; // normals read one sample further
    for (const r of rects) {
      const x0 = Math.max(0, Math.floor((r.s0 - margin) * C));
      const x1 = Math.min(C - 1, Math.floor((r.s1 + margin) * C));
      const y0 = Math.max(0, Math.floor((r.t0 - margin) * C));
      const y1 = Math.min(C - 1, Math.floor((r.t1 + margin) * C));
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          const c = this.chunks[(r.face * C + cy) * C + cx]!;
          if (c.mesh) this.build(c, c.lod);
          else c.dirty = true;
        }
      }
    }
  }

  dispose(): void {
    for (const c of this.chunks) this.drop(c);
  }
}
