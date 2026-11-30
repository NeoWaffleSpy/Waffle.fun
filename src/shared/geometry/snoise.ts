/**
 * Line-by-line TypeScript port of the GLSL `snoise` in shared/three/noise.glsl.ts
 * (Ashima Arts / Stefan Gustavson, MIT). Same algorithm, same constants, so the
 * CPU and the GPU agree on noise-driven features (e.g. ore veins you can SEE on
 * a pit wall are the ones you EARN from), up to float32-vs-float64 rounding.
 */

const mod289 = (x: number) => x - Math.floor(x * (1 / 289)) * 289;
const permute = (x: number) => mod289((x * 34 + 10) * x);
const taylorInvSqrt = (r: number) => 1.79284291400159 - 0.85373472095314 * r;
const step = (edge: number, x: number) => (x < edge ? 0 : 1);

// Scratch buffers reused across calls (this runs per mesh vertex: no garbage).
const P = new Float64Array(4);
const GX = new Float64Array(4);
const GY = new Float64Array(4);
const GZ = new Float64Array(4);
const XS = new Float64Array(4);
const YS = new Float64Array(4);
const ZS = new Float64Array(4);

export function snoise3(vx: number, vy: number, vz: number): number {
  const C1 = 1 / 6;
  const C2 = 1 / 3;

  // First corner
  const sk = (vx + vy + vz) * C2;
  let ix = Math.floor(vx + sk);
  let iy = Math.floor(vy + sk);
  let iz = Math.floor(vz + sk);
  const ik = (ix + iy + iz) * C1;
  const x0x = vx - ix + ik;
  const x0y = vy - iy + ik;
  const x0z = vz - iz + ik;

  // Other corners: g = step(x0.yzx, x0.xyz)
  const gx = step(x0y, x0x);
  const gy = step(x0z, x0y);
  const gz = step(x0x, x0z);
  const lx = 1 - gx;
  const ly = 1 - gy;
  const lz = 1 - gz;
  // i1 = min(g.xyz, l.zxy); i2 = max(g.xyz, l.zxy)
  const i1x = Math.min(gx, lz);
  const i1y = Math.min(gy, lx);
  const i1z = Math.min(gz, ly);
  const i2x = Math.max(gx, lz);
  const i2y = Math.max(gy, lx);
  const i2z = Math.max(gz, ly);

  const x1x = x0x - i1x + C1;
  const x1y = x0y - i1y + C1;
  const x1z = x0z - i1z + C1;
  const x2x = x0x - i2x + C2;
  const x2y = x0y - i2y + C2;
  const x2z = x0z - i2z + C2;
  const x3x = x0x - 0.5;
  const x3y = x0y - 0.5;
  const x3z = x0z - 0.5;

  // Permutations
  ix = mod289(ix);
  iy = mod289(iy);
  iz = mod289(iz);
  P[0] = permute(permute(permute(iz) + iy) + ix);
  P[1] = permute(permute(permute(iz + i1z) + iy + i1y) + ix + i1x);
  P[2] = permute(permute(permute(iz + i2z) + iy + i2y) + ix + i2x);
  P[3] = permute(permute(permute(iz + 1) + iy + 1) + ix + 1);

  // Gradients: 7x7 points over a square, mapped onto an octahedron.
  // ≈1/7, rounded to float32 like the GPU does: in float64 it sits just BELOW
  // 1/7, so floor() at exact multiples of 7 and 49 lands one lower and picks a
  // bogus gradient (values up to ±3). float32 rounds it just above 1/7.
  const n_ = Math.fround(0.142857142857);
  const nsx = n_ * 2;
  const nsy = n_ * 0.5 - 1;
  const nsz = n_;

  for (let k = 0; k < 4; k++) {
    const pk = P[k]!;
    const j = pk - 49 * Math.floor(pk * nsz * nsz);
    const x_ = Math.floor(j * nsz);
    const y_ = Math.floor(j - 7 * x_);
    const x = x_ * nsx + nsy;
    const y = y_ * nsx + nsy;
    const h = 1 - Math.abs(x) - Math.abs(y);
    const s = Math.floor(x) * 2 + 1;
    const t = Math.floor(y) * 2 + 1;
    const sh = -step(h, 0);
    GX[k] = x + s * sh;
    GY[k] = y + t * sh;
    GZ[k] = h;
  }

  // Normalise gradients
  for (let k = 0; k < 4; k++) {
    const norm = taylorInvSqrt(GX[k]! * GX[k]! + GY[k]! * GY[k]! + GZ[k]! * GZ[k]!);
    GX[k]! *= norm;
    GY[k]! *= norm;
    GZ[k]! *= norm;
  }

  // Mix final noise value
  XS[0] = x0x;
  XS[1] = x1x;
  XS[2] = x2x;
  XS[3] = x3x;
  YS[0] = x0y;
  YS[1] = x1y;
  YS[2] = x2y;
  YS[3] = x3y;
  ZS[0] = x0z;
  ZS[1] = x1z;
  ZS[2] = x2z;
  ZS[3] = x3z;
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const d = XS[k]! * XS[k]! + YS[k]! * YS[k]! + ZS[k]! * ZS[k]!;
    let m = Math.max(0.5 - d, 0);
    m *= m;
    sum += m * m * (GX[k]! * XS[k]! + GY[k]! * YS[k]! + GZ[k]! * ZS[k]!);
  }
  return 105 * sum;
}
