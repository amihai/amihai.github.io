import { AT, R, clamp, faceDir, ground, metres, noise3, random, smooth } from './planet.js';

// Where every tuft of grass stands, one cell of the planet at a time. Pure numbers, so that it can be done in workers.
export const G = 24, KINDS = 92;                                   // cells along the edge of a face; tufts on a square metre
const lush = (d) => noise3(d.x * 8.5 + 2, d.y * 8.5, d.z * 8.5 + 6);

export function sow(id, density = 1) {
  const f = Math.floor(id / (G * G)), j = Math.floor(id / G) % G, i = id % G, r = random(id * 7919 + 13), d = {}, o = {}, edge = (1 / G) * 0.5;
  // true size of this cell: faces are not quite even
  const a = faceDir(f, (i + 0.5) / G - edge, (j + 0.5) / G), b = faceDir(f, (i + 0.5) / G + edge, (j + 0.5) / G), c = faceDir(f, (i + 0.5) / G, (j + 0.5) / G - edge), e = faceDir(f, (i + 0.5) / G, (j + 0.5) / G + edge);
  const area = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z) * R * R, n = Math.round(area * KINDS * density), P = new Float32Array(n * 4), Q = new Uint8Array(n * 4);
  let k = 0, hi = -9, lo = 99;
  for (let q = 0; q < n; q++) {
    faceDir(f, (i + r()) / G, (j + r()) / G, d); ground(d, o); const x = r(), y = r();
    if (o.grass < 0.05 + 0.9 * x || (o.h < 0.02)) continue;
    // lush in places, short by the path, high by the water, and low where somebody comes to look at a flower
    const h = R + o.h, tall = clamp(o.grass * (0.18 + 0.62 * smooth(-0.35, 0.4, lush(d)) + 0.2 * y) * (0.45 + 0.55 * smooth(0.5, 2.6, o.toPath)) + 0.25 * smooth(2.2, 0.3, Math.abs(o.toWater - 0.8)), 0, 1) * (0.16 + 0.84 * smooth(0.5, 3.4, metres(d, AT.rose)));
    P.set([d.x * h, d.y * h, d.z * h, r() * 6.2832], k * 4); Q.set([tall * 255, y * 255, o.dry * 255, 0], k * 4); k++; hi = Math.max(hi, o.h); lo = Math.min(lo, o.h);
  }
  // in random order they came; the last number says how early each one disappears with distance
  for (let q = 0; q < k; q++) Q[q * 4 + 3] = ((q + 0.5) / k) * 255;
  return { id, k, lo, hi, P: P.slice(0, k * 4), Q: Q.slice(0, k * 4) };
}
