import { BufferAttribute, BufferGeometry } from 'three';
import { faceToDir, type Vec3 } from '../../../shared/geometry/cubeSphere';
import type { PlanetTerrain, SurfaceSample } from '../game/terrain';

/**
 * Builds one square patch of the planet surface: face f, (s, t) from
 * (s0, t0) spanning `span`, with `res` quads per side.
 *
 * - Samples one extra ring outside the patch so normals are central
 *   differences everywhere → no lighting seams between neighbouring patches.
 * - Adds a skirt (edge vertices pushed toward the centre) that hides the small
 *   cracks between patches of different resolution.
 */
export function buildPatch(
  terrain: PlanetTerrain,
  f: number,
  s0: number,
  t0: number,
  span: number,
  res: number,
  skirt: number,
): BufferGeometry {
  const W = res + 3; // with 1-sample border on each side
  const px = new Float32Array(W * W * 3);
  const hh = new Float32Array(W * W);
  const dd = new Float32Array(W * W);
  const dir: Vec3 = [0, 0, 0];
  const sample: SurfaceSample = { radius: 0, h: 0, dug: 0 };
  for (let j = 0; j < W; j++) {
    const t = t0 + ((j - 1) / res) * span;
    for (let i = 0; i < W; i++) {
      const s = s0 + ((i - 1) / res) * span;
      faceToDir(f, s, t, dir);
      // Border samples past a face edge belong to the neighbouring face.
      if (s < 0 || s > 1 || t < 0 || t > 1) terrain.sampleDir(dir, sample);
      else terrain.sampleFace(f, s, t, sample, dir);
      const k = j * W + i;
      px[k * 3] = dir[0] * sample.radius;
      px[k * 3 + 1] = dir[1] * sample.radius;
      px[k * 3 + 2] = dir[2] * sample.radius;
      hh[k] = sample.h;
      dd[k] = sample.dug;
    }
  }

  const n = res + 1;
  const edge = 4 * res; // skirt vertices (one per boundary vertex)
  const count = n * n + edge;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const aH = new Float32Array(count);
  const aDug = new Float32Array(count);

  const at = (i: number, j: number, c: number) => px[((j + 1) * W + (i + 1)) * 3 + c]!;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = j * n + i;
      const k = (j + 1) * W + (i + 1);
      pos[v * 3] = px[k * 3]!;
      pos[v * 3 + 1] = px[k * 3 + 1]!;
      pos[v * 3 + 2] = px[k * 3 + 2]!;
      // Central differences (border samples make edges exact).
      const ux = at(i + 1, j, 0) - at(i - 1, j, 0);
      const uy = at(i + 1, j, 1) - at(i - 1, j, 1);
      const uz = at(i + 1, j, 2) - at(i - 1, j, 2);
      const vx = at(i, j + 1, 0) - at(i, j - 1, 0);
      const vy = at(i, j + 1, 1) - at(i, j - 1, 1);
      const vz = at(i, j + 1, 2) - at(i, j - 1, 2);
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      // Every face's (u, v) is right-handed with its outward normal: u × v points out.
      nx /= l;
      ny /= l;
      nz /= l;
      nor[v * 3] = nx;
      nor[v * 3 + 1] = ny;
      nor[v * 3 + 2] = nz;
      aH[v] = hh[k]!;
      aDug[v] = dd[k]!;
    }
  }

  // Boundary loop (counter-clockwise) for the skirt.
  const boundary: number[] = [];
  for (let i = 0; i < res; i++) boundary.push(i); // bottom row →
  for (let j = 0; j < res; j++) boundary.push(j * n + res); // right column ↑
  for (let i = res; i > 0; i--) boundary.push(res * n + i); // top row ←
  for (let j = res; j > 0; j--) boundary.push(j * n); // left column ↓
  boundary.forEach((src, idx) => {
    const v = n * n + idx;
    const x = pos[src * 3]!;
    const y = pos[src * 3 + 1]!;
    const z = pos[src * 3 + 2]!;
    const r = Math.sqrt(x * x + y * y + z * z) || 1;
    const k = Math.max(0, (r - skirt) / r);
    pos[v * 3] = x * k;
    pos[v * 3 + 1] = y * k;
    pos[v * 3 + 2] = z * k;
    nor[v * 3] = nor[src * 3]!;
    nor[v * 3 + 1] = nor[src * 3 + 1]!;
    nor[v * 3 + 2] = nor[src * 3 + 2]!;
    aH[v] = aH[src]!;
    aDug[v] = Math.max(aDug[src]!, 0.3); // skirt walls read as rock
  });

  const index = new Uint32Array(res * res * 6 + edge * 6);
  let o = 0;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      index[o++] = a;
      index[o++] = b;
      index[o++] = c;
      index[o++] = b;
      index[o++] = d;
      index[o++] = c;
    }
  }
  for (let e = 0; e < edge; e++) {
    const a = boundary[e]!;
    const b = boundary[(e + 1) % edge]!;
    const sa = n * n + e;
    const sb = n * n + ((e + 1) % edge);
    index[o++] = a;
    index[o++] = sa;
    index[o++] = b;
    index[o++] = b;
    index[o++] = sa;
    index[o++] = sb;
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('aH', new BufferAttribute(aH, 1));
  g.setAttribute('aDug', new BufferAttribute(aDug, 1));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}
