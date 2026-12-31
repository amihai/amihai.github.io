// The planet itself, as pure mathematics: where things are, how high the ground is, where the path and the brook run.
// No three.js in here, so that the same functions serve the mesh builders (in workers), walking, planting and the checks.
//
// The planet is a ball. A place is a unit vector n from its centre; `up` there is n itself. Heights are metres above the
// water level R. Latitude and longitude are in degrees, longitude 0 looks along +z, east is toward +x, the poles are ±y.

export const R = 80;                       // metres from the centre to the water: once around is 503 m
const RAD = Math.PI / 180;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const dirOf = (lat, lon) => ({ x: Math.cos(lat * RAD) * Math.sin(lon * RAD), y: Math.sin(lat * RAD), z: Math.cos(lat * RAD) * Math.cos(lon * RAD) });
export const latLon = (n) => [Math.asin(clamp(n.y, -1, 1)) / RAD, Math.atan2(n.x, n.z) / RAD];
export const metres = (a, b) => R * Math.acos(clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1));
// a place `east` and `north` metres away from n (short distances)
export function offset(n, east, north) {
  const l = Math.hypot(n.x, n.z) || 1e-6, ex = n.z / l, ez = -n.x / l;                       // east = y × n
  const nx = n.y * ez, ny = n.z * ex - n.x * ez, nz = -n.y * ex;                              // north = n × east
  const x = n.x + (ex * east + nx * north) / R, y = n.y + (ny * north) / R, z = n.z + (ez * east + nz * north) / R, k = 1 / Math.hypot(x, y, z);
  return { x: x * k, y: y * k, z: z * k };
}

export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- gradient noise in space, about -1..1 ----------
const PERM = new Uint8Array(512);
{ const r = random(1943), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
const g3 = (h, x, y, z) => { const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : k === 12 || k === 14 ? x : z; return (k & 1 ? -u : u) + (k & 2 ? -v : v); };
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), X = xi & 255, Y = yi & 255, Z = zi & 255;
  x -= xi; y -= yi; z -= zi;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = PERM[X] + Y, AA = PERM[A] + Z, AB = PERM[A + 1] + Z, B = PERM[X + 1] + Y, BA = PERM[B] + Z, BB = PERM[B + 1] + Z;
  const a = g3(PERM[AA], x, y, z), b = g3(PERM[BA], x - 1, y, z), c = g3(PERM[AB], x, y - 1, z), d = g3(PERM[BB], x - 1, y - 1, z);
  const e = g3(PERM[AA + 1], x, y, z - 1), f = g3(PERM[BA + 1], x - 1, y, z - 1), g = g3(PERM[AB + 1], x, y - 1, z - 1), h = g3(PERM[BB + 1], x - 1, y - 1, z - 1);
  const p = a + (b - a) * u, q = c + (d - c) * u, s = e + (f - e) * u, t = g + (h - g) * u, i = p + (q - p) * v, j = s + (t - s) * v;
  return i + (j - i) * w;
}
export function fbm3(x, y, z, oct = 4) { let a = 0.5, s = 0; for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); x = x * 2.03 + 17.1; y = y * 2.03 - 9.3; z = z * 2.03 + 4.7; a *= 0.5; } return s; }

// ---------- the map ----------
export const PLACES = {
  meadow: [24, 0], lake: [4, 44], isle: [6.5, 47.5], rose: [17, 97], chair: [40, 146], baobab: [-2, 169], lamp: [-39, -161],
  volcano: [-30, -104], hill: [22, -118], firs: [54, -62], rain: [-34, 84],
};
export const AT = Object.fromEntries(Object.entries(PLACES).map(([k, [a, b]]) => [k, dirOf(a, b)]));
export const RAIN = { at: AT.rain, r: 21, soft: 7 };         // metres: under the cloud that never leaves
export const FOG = { at: AT.firs, r: 19, soft: 9 };          // metres: the hollow where the mist stays
export const rainAt = (n) => 1 - smooth(RAIN.r - RAIN.soft, RAIN.r + RAIN.soft * 0.4, metres(n, RAIN.at));

// ---------- the path and the brook: closed curves on the ball ----------
class Loop {
  constructor(points, reach, step = 0.4) {
    const c = points.map(([a, b]) => dirOf(a, b)), n = c.length, raw = [];
    const cr = (a, b, d, e, t) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
    for (let i = 0; i < n; i++) for (let k = 0; k < 90; k++) {
      const [a, b, d, e] = [c[(i + n - 1) % n], c[i], c[(i + 1) % n], c[(i + 2) % n]], t = k / 90, x = cr(a.x, b.x, d.x, e.x, t), y = cr(a.y, b.y, d.y, e.y, t), z = cr(a.z, b.z, d.z, e.z, t), l = 1 / Math.hypot(x, y, z);
      raw.push([x * l, y * l, z * l]);
    }
    const len = [0]; for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; len.push(len[i - 1] + R * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])); }
    this.length = len[raw.length]; this.n = Math.round(this.length / step); this.reach = reach;
    this.p = new Float32Array(this.n * 3);
    for (let i = 0, j = 0; i < this.n; i++) {
      const s = (i / this.n) * this.length; while (len[j + 1] < s) j++;
      const f = (s - len[j]) / (len[j + 1] - len[j]), a = raw[j % raw.length], b = raw[(j + 1) % raw.length];
      for (let k = 0; k < 3; k++) this.p[i * 3 + k] = lerp(a[k], b[k], f);
    }
    // every cell of space remembers the pieces of the curve within reach
    this.cell = reach / R; this.map = new Map();
    for (let i = 0; i < this.n; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => Math.floor(this.p[i * 3 + k] / this.cell));
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let d = -1; d <= 1; d++) { const key = this.key(x + a, y + b, z + d); if (!this.map.has(key)) this.map.set(key, []); this.map.get(key).push(i); }
    }
    this.at = 0;
  }
  key(x, y, z) { return (x + 64) * 16384 + (y + 64) * 128 + z + 64; }
  // metres to the curve (Infinity beyond its reach); this.at is then the nearest piece
  near(x, y, z) {
    const l = this.map.get(this.key(Math.floor(x / this.cell), Math.floor(y / this.cell), Math.floor(z / this.cell)));
    if (!l) return Infinity;
    let best = 1e9, p = this.p;
    for (let k = 0; k < l.length; k++) { const i = l[k] * 3, a = p[i] - x, b = p[i + 1] - y, c = p[i + 2] - z, d = a * a + b * b + c * c; if (d < best) { best = d; this.at = l[k]; } }
    const m = R * Math.sqrt(best);
    return m < this.reach ? m : Infinity;
  }
  point(i) { i = ((Math.round(i) % this.n) + this.n) % this.n * 3; return { x: this.p[i], y: this.p[i + 1], z: this.p[i + 2] }; }
  tangent(i) { const a = this.point(i - 2), b = this.point(i + 2), l = 1 / (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1); return { x: (b.x - a.x) * l, y: (b.y - a.y) * l, z: (b.z - a.z) * l }; }
}
// a trodden way that passes everything worth seeing, and comes back to where it began
export const PATH = new Loop([
  [24, 0], [20, 12], [17, 24], [19, 38], [21, 52], [17, 68], [15, 84], [15.4, 95], [22, 108], [30, 121], [35, 134], [38, 143], [35, 153], [24, 160], [12, 164], [2, 164],
  [-9, 171], [-20, -178], [-30, -170], [-37.5, -163], [-41, -150], [-37, -136], [-33, -121], [-28, -109], [-19, -103], [-8, -106], [4, -112], [14, -118], [22, -116.5], [32, -108], [41, -96], [48, -80],
  [49, -64], [47, -48], [41, -32], [32, -16],
], 7);
// the brook leaves the lake in the south, goes once around the planet, and flows back into it from the west
export const BROOK = new Loop([
  [4, 44], [-5, 47], [-14, 52], [-22, 62], [-29, 74], [-35, 86], [-44, 98], [-50, 116], [-52, 138], [-49, 158], [-52, 178], [-57, -160], [-54, -138], [-46, -122], [-46, -104], [-52, -88], [-50, -66],
  [-41, -50], [-34, -34], [-27, -18], [-22, -2], [-14, 10], [-6, 18], [-3, 28], [1, 36],
], 9);

// ---------- the ground ----------
const lakeEdge = (n) => 14.5 + 5.2 * noise3(n.x * 5.2 + 7, n.y * 5.2, n.z * 5.2) + 1.6 * noise3(n.x * 13, n.y * 13 + 3, n.z * 13);
const bump = (n, at, r) => { const d = metres(n, at) / r; return d > 2.6 ? 0 : Math.exp(-d * d); };
// Everything about one spot. h: metres above the water · path, rock, pebble, dry, wet, bare: 0..1 · grass: how much grows there
export function ground(n, o = {}) {
  const { x, y, z } = n;
  let h = 2.5 + 4.6 * fbm3(x * 1.55 + 11.3, y * 1.55, z * 1.55, 3) + 1.1 * fbm3(x * 5.1, y * 5.1 + 8, z * 5.1, 3);
  h = h < 1.1 ? 1.1 - 0.9 * (1 - Math.exp((h - 1.1) / 1.6)) : h;                              // plains, but no water where none was meant
  const hill = bump(n, AT.hill, 13), chair = bump(n, AT.chair, 10), stone = bump(n, AT.volcano, 15), hollow = bump(n, AT.firs, 17), mound = bump(n, AT.baobab, 9), low = bump(n, AT.meadow, 14);
  h = lerp(h, 7.6, hill * 0.92); h = lerp(h, 5.4, chair * 0.9); h = lerp(h, 2.2, stone * 0.7); h = lerp(h, 0.85, hollow * 0.86); h = lerp(h, 2.6, mound * 0.8); h = lerp(h, 2.3, low * 0.55);
  h = lerp(h, 1.7, bump(n, AT.rose, 7) * 0.85); h = lerp(h, 2.1, bump(n, AT.lamp, 6) * 0.8);
  let rock = stone * 0.95 * smooth(-0.45, 0.35, noise3(x * 9, y * 9, z * 9) + stone - 0.55), rough = 1;
  h += stone * 0.5 * Math.abs(noise3(x * 11, y * 11, z * 11 + 5));

  // the bog under the cloud: nearly level, half of it puddles
  const wet = rainAt(n);
  if (wet > 0) h = lerp(h, 0.12 + 0.95 * fbm3(x * 17, y * 17, z * 17 + 9, 2) + 0.8 * smooth(9, RAIN.r + 2, metres(n, RAIN.at)), smooth(0, 0.85, wet) * 0.95);

  // the path levels the ground a little
  const dp = PATH.near(x, y, z), path = dp < 7 ? 1 - smooth(0.34, 0.92 + 0.3 * noise3(x * 40, y * 40, z * 40), dp) : 0;
  if (dp < 7) rough = smooth(0.5, 3, dp);

  // the lake: a shelf, then deep; one small island
  const dl = metres(n, AT.lake), edge = lakeEdge(n);
  let pebble = 0;
  if (dl < edge + 16) {
    const q = edge - dl, bed = q > 0 ? -0.075 * q - 2.3 * smooth(0.8, 10.5, q) : Math.min(2.2, -0.075 * q + 0.006 * q * q);           // one slope through the water line
    h = lerp(h, bed, 1 - smooth(edge + 1, edge + 15, dl));
    const di = metres(n, AT.isle) + 0.7 * noise3(x * 30, y * 30, z * 30);
    h = Math.max(h, 0.95 - 0.24 * di - 0.035 * di * di);
    pebble = smooth(-4, -0.2, edge - dl) * smooth(3.5, 0.6, edge - dl) * smooth(-0.35, 0.3, noise3(x * 6 + 3, y * 6, z * 6));
  }
  // the brook: a shallow bed of stones between low banks
  const db = BROOK.near(x, y, z);
  if (db < 9) {
    const w = 1.12 + 0.42 * noise3(x * 12, y * 12, z * 12 + 7), k = db / w;
    const bed = k < 1 ? -0.46 * (1 - k * k) - 0.03 : Math.min(0.14, (db - w) * 0.34 - 0.03) + 0.05 * Math.max(0, db - w - 0.5);
    const inLake = smooth(edge + 2, edge - 3, dl);
    h = lerp(h, Math.min(h, bed), (1 - smooth(w + 0.7, 8.5, db)) * (1 - inLake));
    pebble = Math.max(pebble, (1 - smooth(w * 0.95, w + 0.55, db)) * (1 - inLake));
  }
  h += rough * (0.075 * noise3(x * 52, y * 52, z * 52) + 0.03 * noise3(x * 120, y * 120, z * 120)) - 0.045 * path;

  const dry = clamp(smooth(-0.12, 0.42, noise3(x * 2.6 + 5, y * 2.6, z * 2.6)) * 0.75 + mound * 0.8 - wet - hollow * 0.7, 0, 1);
  rock = clamp(rock, 0, 1) * (1 - path);
  o.h = h; o.path = path; o.rock = rock; o.pebble = pebble; o.dry = dry; o.wet = wet; o.hollow = hollow; o.toWater = Math.min(db - 1.2, dl - edge); o.toPath = dp;
  // short and thin where it is wet, and trodden down where somebody comes to look
  const bare = Math.min(smooth(0.24, 0.42, metres(n, AT.rose)), smooth(0.25, 0.8, metres(n, AT.chair)), smooth(1.9, 3.0, metres(n, AT.baobab)));
  o.grass = clamp((1 - smooth(0.05, 0.6, path)) * (1 - smooth(0.15, 0.75, rock)) * (1 - smooth(0.2, 0.75, pebble)) * smooth(0.015, 0.14, h) * bare * (1 - 0.45 * wet), 0, 1);
  return o;
}
const G = {};
export const heightAt = (n) => ground(n, G).h;
// the slope as a unit normal, from heights `e` metres around n
export function normalAt(n, e = 0.3) {
  const k = e, a = heightAt(offset(n, k, 0)), b = heightAt(offset(n, -k, 0)), c = heightAt(offset(n, 0, k)), d = heightAt(offset(n, 0, -k)), l = Math.hypot(n.x, n.z) || 1e-6, ex = n.z / l, ez = -n.x / l;
  const nx = n.y * ez, ny = n.z * ex - n.x * ez, nz = -n.y * ex, se = (a - b) / (2 * k), sn = (c - d) / (2 * k), x = n.x - ex * se - nx * sn, y = n.y - ny * sn, z = n.z - ez * se - nz * sn, m = 1 / Math.hypot(x, y, z);
  return { x: x * m, y: y * m, z: z * m };
}

// ---------- the ball as six square faces ----------
// (face, u, v) with u, v in 0..1 -> unit vector; the tangent keeps the cells nearly equal in size
const FACES = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]];
export function faceDir(f, u, v, o = {}) {
  const [U, V, W] = FACES[f], a = Math.tan((u * 2 - 1) * Math.PI / 4), b = Math.tan((v * 2 - 1) * Math.PI / 4), k = 1 / Math.hypot(a, b, 1);
  o.x = (U[0] * a + V[0] * b + W[0]) * k; o.y = (U[1] * a + V[1] * b + W[1]) * k; o.z = (U[2] * a + V[2] * b + W[2]) * k;
  return o;
}
