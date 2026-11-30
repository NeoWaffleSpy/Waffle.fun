/**
 * Equiangular cube-sphere: the sphere is split into 6 faces, each addressed by
 * (s, t) ∈ [0, 1]². Unlike a plain cube map, (s, t) are linear in ANGLE, so
 * grid cells have nearly uniform size on the sphere (≤ ~1.3× variation).
 *
 * Grids built on it are VERTEX-centred (samples at s = i / N, edges included),
 * so the samples on a shared face edge describe the same directions on both
 * faces → no seams between faces.
 *
 * Pure math, no three.js (not determinism-critical: uses Math.tan/atan). The
 * GLSL bake (shared/three/worlds/bakeHeights.ts)
 * uses the same face table.
 */

export type Vec3 = [number, number, number];

/** Face table: point on face = n + tan(α)·u + tan(β)·v, α, β ∈ [-π/4, π/4]. */
export const FACES: readonly { n: Vec3; u: Vec3; v: Vec3 }[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

const QUARTER = Math.PI / 4;
const HALF = Math.PI / 2;

/** Unit direction for face f at (s, t). Writes into `out`. */
export function faceToDir(f: number, s: number, t: number, out: Vec3): Vec3 {
  const F = FACES[f]!;
  const a = Math.tan((s - 0.5) * HALF);
  const b = Math.tan((t - 0.5) * HALF);
  const x = F.n[0] + a * F.u[0] + b * F.v[0];
  const y = F.n[1] + a * F.u[1] + b * F.v[1];
  const z = F.n[2] + a * F.u[2] + b * F.v[2];
  const inv = 1 / Math.sqrt(x * x + y * y + z * z);
  out[0] = x * inv;
  out[1] = y * inv;
  out[2] = z * inv;
  return out;
}

/** Which face a direction falls on. */
export function dirToFaceIndex(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const az = Math.abs(z);
  if (ax >= ay && ax >= az) return x > 0 ? 0 : 1;
  if (ay >= az) return y > 0 ? 2 : 3;
  return z > 0 ? 4 : 5;
}

/**
 * (s, t) of a direction projected onto face f. Valid (and possibly outside
 * [0, 1]) for any direction in f's hemisphere: used to find grid cells near a
 * face edge from a neighbouring face.
 */
export function dirToFaceST(
  f: number,
  x: number,
  y: number,
  z: number,
  out: { s: number; t: number },
): boolean {
  const F = FACES[f]!;
  const dn = x * F.n[0] + y * F.n[1] + z * F.n[2];
  if (dn <= 1e-6) return false;
  const a = (x * F.u[0] + y * F.u[1] + z * F.u[2]) / dn;
  const b = (x * F.v[0] + y * F.v[1] + z * F.v[2]) / dn;
  out.s = Math.atan(a) / HALF + 0.5;
  out.t = Math.atan(b) / HALF + 0.5;
  return true;
}

/**
 * Solid angle (steradians) of one grid cell around (s, t) for a grid with
 * `n` intervals per face side. Gnomonic projection: dΩ = dx·dy / (1+x²+y²)^1.5
 * with x = tan α, dx = (1+x²)·dα.
 */
export function cellSolidAngle(s: number, t: number, n: number): number {
  const d = HALF / n;
  const x = Math.tan((s - 0.5) * HALF);
  const y = Math.tan((t - 0.5) * HALF);
  const k = 1 + x * x + y * y;
  return (d * d * (1 + x * x) * (1 + y * y)) / (k * Math.sqrt(k));
}

/** Angular span of one face side (π/2): arc length of a face side = R·π/2. */
export const FACE_ANGLE = HALF;
export { QUARTER as FACE_HALF_ANGLE };
