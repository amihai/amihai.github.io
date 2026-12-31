import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The solids of a watch, in millimetres. An outline is a distance field, negative inside: fields are joined and cut with soft
// corners, as a milling cutter leaves them. trace() turns one into smooth loops, slab() gives loops thickness and a polished bevel.
export const TAU = Math.PI * 2, DEG = Math.PI / 180;
const { min, max, hypot, sqrt, cos, sin, abs, ceil, floor } = Math;

// ---------- fields ----------
export const circle = (x, y, r) => (p, q) => hypot(p - x, q - y) - r;
export const bar = ([ax, ay], [bx, by], ra, rb = ra) => { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1; return (p, q) => { const h = min(1, max(0, ((p - ax) * dx + (q - ay) * dy) / l)); return hypot(p - ax - dx * h, q - ay - dy * h) - ra - (rb - ra) * h; }; };
export const half = (nx, ny, d) => { const l = hypot(nx, ny); return (p, q) => (p * nx + q * ny) / l - d; };          // the side the arrow (nx, ny) points away from
export const box = (x, y, w, h, r = 0) => (p, q) => { const a = abs(p - x) - w / 2 + r, b = abs(q - y) - h / 2 + r; return hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0) - r; };
const soft = (a, b, k) => { const h = k > 0 ? max(k - abs(a - b), 0) / k : 0; return min(a, b) - h * h * k * 0.25; };
export const join = (k, ...f) => (p, q) => f.reduce((v, g) => soft(v, g(p, q), k), 1e6);
export const common = (k, ...f) => (p, q) => -f.reduce((v, g) => soft(v, -g(p, q), k), 1e6);
export const cut = (k, f, ...g) => (p, q) => -g.reduce((v, h) => soft(v, h(p, q), k), -f(p, q));
export const grow = (f, d) => (p, q) => f(p, q) - d;
export const ringBar = (r, w, a0, a1) => (p, q) => {                                     // part of a ring, round at both ends (angles in degrees)
  const m = ((a0 + a1) / 2) * DEG, h = ((a1 - a0) / 2) * DEG, x = p * cos(m) + q * sin(m), y = abs(q * cos(m) - p * sin(m));
  return (Math.atan2(y, x) < h ? abs(hypot(p, q) - r) : hypot(x - r * cos(h), y - r * sin(h))) - w / 2;
};

// ---------- field -> loops (marching squares, then every point is moved onto the exact edge). Solid on the left: holes run clockwise
const CASES = [[], [[0, 3]], [[1, 0]], [[1, 3]], [[2, 1]], 0, [[2, 0]], [[2, 3]], [[3, 2]], [[0, 2]], 0, [[1, 2]], [[3, 1]], [[0, 1]], [[3, 0]], []];
export function trace(f, R, step = 0.14) {
  const [x0, y0, x1, y1] = Array.isArray(R) ? R : [-R, -R, R, R], nx = ceil((x1 - x0) / step), ny = ceil((y1 - y0) / step), w = nx + 1, v = new Float64Array(w * (ny + 1)), next = new Map();
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v[j * w + i] = f(x0 + i * step, y0 + j * step) || 1e-9;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * w + i, c = (v[k] < 0) | ((v[k + 1] < 0) << 1) | ((v[k + w + 1] < 0) << 2) | ((v[k + w] < 0) << 3), key = [2 * k, 2 * (k + 1) + 1, 2 * (k + w), 2 * k + 1];
    let s = CASES[c];
    if (!s) { const mid = f(x0 + (i + 0.5) * step, y0 + (j + 0.5) * step) < 0; s = c === 5 ? (mid ? [[2, 3], [0, 1]] : [[0, 3], [2, 1]]) : mid ? [[3, 0], [1, 2]] : [[1, 0], [3, 2]]; }
    for (const [a, b] of s) next.set(key[a], key[b]);
  }
  const at = (key) => { const k = key >> 1, i = k % w, j = floor(k / w), o = key & 1 ? k + w : k + 1, t = v[k] / (v[k] - v[o]); return [x0 + (i + (key & 1 ? 0 : t)) * step, y0 + (j + (key & 1 ? t : 0)) * step]; };
  const snap = (p, n = 3) => { for (let k = 0; k < n; k++) { const e = 1e-3, d = f(p[0], p[1]), gx = (f(p[0] + e, p[1]) - f(p[0] - e, p[1])) / (2 * e), gy = (f(p[0], p[1] + e) - f(p[0], p[1] - e)) / (2 * e), g = gx * gx + gy * gy; if (g > 0.05) { const m = min(1, step / (abs(d) / sqrt(g) + 1e-9)); p[0] -= (d * gx * m) / g; p[1] -= (d * gy * m) / g; } } return p; };
  const loops = [];
  while (next.size) {
    const start = next.keys().next().value, raw = []; let k = start;
    while (next.has(k)) { raw.push(snap(at(k))); const n = next.get(k); next.delete(k); k = n; }
    const L = even(raw, step); if (L.length > 5) loops.push(L.map((p) => snap(p, 2)));
  }
  return loops;
}
// the inside of a field as triangles, with points everywhere: for faces that are not flat
export function fill(f, R, step) {
  const [x0, y0, x1, y1] = Array.isArray(R) ? R : [-R, -R, R, R], nx = ceil((x1 - x0) / step), ny = ceil((y1 - y0) / step), w = nx + 1, v = new Float64Array(w * (ny + 1)), id = new Map(), pts = [], tri = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v[j * w + i] = f(x0 + i * step, y0 + j * step) || 1e-9;
  const node = (k) => { if (!id.has(k * 3)) { id.set(k * 3, pts.length); pts.push([x0 + (k % w) * step, y0 + floor(k / w) * step]); } return id.get(k * 3); };
  const edge = (a, b) => { const [k, o] = a < b ? [a, b] : [b, a], key = k * 3 + (o === k + 1 ? 1 : 2); if (!id.has(key)) { let lo = [x0 + (k % w) * step, y0 + floor(k / w) * step], hi = [x0 + (o % w) * step, y0 + floor(o / w) * step], s = v[k] < 0; for (let n = 0; n < 12; n++) { const m = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]; if (f(...m) < 0 === s) lo = m; else hi = m; } id.set(key, pts.length); pts.push(lo); } return id.get(key); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * w + i, c = [k, k + 1, k + w + 1, k + w], P = []; if (c.every((q) => v[q] >= 0)) continue; c.forEach((q, n) => { const o = c[(n + 1) % 4]; if (v[q] < 0) P.push(node(q)); if (v[q] < 0 !== v[o] < 0) P.push(edge(q, o)); }); for (let n = 1; n + 1 < P.length; n++) tri.push(P[0], P[n], P[n + 1]); }
  return { pts, tri };
}
// the same loop with points at even distances
export function even(p, step) {
  const s = [0], n = p.length; for (let i = 0; i < n; i++) s.push(s[i] + hypot(p[(i + 1) % n][0] - p[i][0], p[(i + 1) % n][1] - p[i][1]));
  const m = max(3, Math.round(s[n] / step)), out = []; let i = 0;
  for (let k = 0; k < m; k++) { const d = (s[n] * k) / m; while (s[i + 1] < d) i++; const t = (d - s[i]) / (s[i + 1] - s[i] || 1), a = p[i], b = p[(i + 1) % n]; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  return out;
}
export const area = (L) => L.reduce((s, [x, y], i) => { const [p, q] = L[(i + 1) % L.length]; return s + x * q - p * y; }, 0) / 2;
export const ringLoop = (x, y, r, n = 48, hole = false) => Array.from({ length: n }, (_, i) => { const a = ((hole ? -i : i) / n) * TAU; return [x + cos(a) * r, y + sin(a) * r]; });
export const turn = (L, a, [x, y] = [0, 0]) => L.map(([p, q]) => [x + p * cos(a) - q * sin(a), y + p * sin(a) + q * cos(a)]);

// around: brushed all the way round. The direction of the brush then follows the surface smoothly instead of facet by facet
const geo = (pos, nor, uv, idx, around = false) => {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (around) { const t = []; for (let i = 0; i < nor.length; i += 3) { const l = hypot(nor[i], nor[i + 1]), x = l > 1e-4 ? nor[i] / l : pos[i] / (hypot(pos[i], pos[i + 1]) || 1), y = l > 1e-4 ? nor[i + 1] / l : pos[i + 1] / (hypot(pos[i], pos[i + 1]) || 1), s = l > 1e-4 && nor[i] * pos[i] + nor[i + 1] * pos[i + 1] < 0 && around === 'turn' ? -1 : 1; t.push(-y * s, x * s, 0, 1); } g.setAttribute('tangent', new THREE.Float32BufferAttribute(t, 4)); }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; };

// normals of a loop: [at the start, at the end] of every segment; corners sharper than `crease` stay sharp
function loopNormals(L, crease) {
  const n = L.length, N = L.map(([x, y], i) => { const [p, q] = L[(i + 1) % n], l = hypot(p - x, q - y) || 1; return [(q - y) / l, (x - p) / l]; }), c = cos(crease);
  const mix = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = hypot(x, y) || 1; return [x / l, y / l]; };
  return N.map((m, i) => { const a = N[(i + n - 1) % n], b = N[(i + 1) % n]; return [a[0] * m[0] + a[1] * m[1] > c ? mix(a, m) : m, m[0] * b[0] + m[1] * b[1] > c ? mix(m, b) : m]; });
}
export function inset(L, d) {
  const n = L.length, N = L.map(([x, y], i) => { const [p, q] = L[(i + 1) % n], l = hypot(p - x, q - y) || 1; return [(q - y) / l, (x - p) / l]; });
  return L.map(([x, y], i) => { const a = N[(i + n - 1) % n], b = N[i]; let mx = a[0] + b[0], my = a[1] + b[1]; const l = hypot(mx, my) || 1; mx /= l; my /= l; const k = d / max(0.35, mx * b[0] + my * b[1]); return [x - mx * k, y - my * k]; });
}

// Loops with thickness. Returns { face, wall, edge }: the flat sides carry a finish (uv = place in mm), walls and bevels are polished.
// up(x, y), low(x, y): heights added to z1 and z0, for surfaces that are not flat (lugs)
export function slab(loops, z0, z1, { bevel = 0.06, foot = 0, crease = 0.7, under = true, up = null, low = null, field = null, area: box = 26, step = 0.35 } = {}) {
  const top = up || (() => 0), bot = low || (() => 0), W = [[], [], [], []], C = [[], [], [], []], F = { p: [], n: [], u: [], i: [] };
  const quad = ([P, N, U, I], a, b, c, d, na, nb, nc, nd, u0, u1, v0, v1) => { const k = P.length / 3; P.push(...a, ...b, ...c, ...d); N.push(...na, ...nb, ...nc, ...nd); U.push(u0, v0, u1, v0, u1, v1, u0, v1); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const tilt = ([x, y], s) => [x * Math.SQRT1_2, y * Math.SQRT1_2, s * Math.SQRT1_2], flat = ([x, y]) => [x, y, 0];
  const outer = loops.filter((L) => area(L) > 0), holes = loops.filter((L) => area(L) <= 0), inA = loops.map((L) => (bevel ? inset(L, bevel) : L)), inB = loops.map((L) => (foot ? inset(L, foot) : L));
  loops.forEach((L, k) => {
    const n = L.length, M = loopNormals(L, crease), A = inA[k], B = inB[k]; let s = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, [x, y] = L[i], [p, q] = L[j], [m0, m1] = M[i], l = hypot(p - x, q - y), a0 = z0 + bot(x, y), a1 = z0 + bot(p, q), b0 = z1 + top(x, y), b1 = z1 + top(p, q);
      quad(W, [x, y, a0 + foot], [p, q, a1 + foot], [p, q, b1 - bevel], [x, y, b0 - bevel], flat(m0), flat(m1), flat(m1), flat(m0), s, s + l, 0, b0 - a0);
      if (bevel) quad(C, [x, y, b0 - bevel], [p, q, b1 - bevel], [...A[j], z1 + top(...A[j])], [...A[i], z1 + top(...A[i])], tilt(m0, 1), tilt(m1, 1), tilt(m1, 1), tilt(m0, 1), s, s + l, 0, bevel);
      if (foot) quad(C, [...B[i], z0 + bot(...B[i])], [...B[j], z0 + bot(...B[j])], [p, q, a1 + foot], [x, y, a0 + foot], tilt(m0, -1), tilt(m1, -1), tilt(m1, -1), tilt(m0, -1), s, s + l, 0, foot);
      s += l;
    }
  });
  const lift = (x, y, z, h, dir) => { const e = 0.02, gx = (h(x + e, y) - h(x - e, y)) / (2 * e), gy = (h(x, y + e) - h(x, y - e)) / (2 * e), l = hypot(gx, gy, 1) * dir; F.p.push(x, y, z + h(x, y)); F.n.push(-gx / l, -gy / l, 1 / l); F.u.push(x, y); };
  const curved = (d, z, h, dir) => { const { pts, tri } = fill(grow(field, 0.012 - d), box, step), k = F.p.length / 3; for (const [x, y] of pts) lift(x, y, z, h, dir); for (let i = 0; i < tri.length; i += 3) F.i.push(k + tri[i], k + tri[i + (dir > 0 ? 1 : 2)], k + tri[i + (dir > 0 ? 2 : 1)]); };
  const lid = (S, z, h, dir) => outer.forEach((O) => {
    const inside = holes.filter((H) => within(H[0], O)), rings = [O, ...inside].map((L) => S[loops.indexOf(L)]), V = rings.map((L) => L.map(([x, y]) => new THREE.Vector2(x, y))), k = F.p.length / 3;
    for (const [x, y] of rings.flat()) lift(x, y, z, h, dir);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(V[0], V.slice(1))) F.i.push(k + a, k + (dir > 0 ? b : c), k + (dir > 0 ? c : b));
  });
  if (field) { curved(bevel, z1, top, 1); if (under) curved(foot, z0, bot, -1); } else { lid(inA, z1, top, 1); if (under) lid(inB, z0, bot, -1); }
  return { face: geo(F.p, F.n, F.u, F.i), wall: geo(...W, true), edge: C[0].length ? geo(...C) : null };
}
const within = ([x, y], L) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) if (L[i][1] > y !== L[j][1] > y && x < ((L[j][0] - L[i][0]) * (y - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0]) c = !c; return c; };

// A turned part around the z axis from its section [[radius, z], ...]. Going up on the outside and inwards on top gives outward
// normals; corners sharper than `crease` stay sharp, so chamfers draw clean lines. flute(angle, k): change of the radius, for grips
export function turned(prof, { seg = 128, crease = 0.45, flute = null, u = 0 } = {}) {
  const n = prof.length - 1, N = [], s = [0]; for (let i = 0; i < n; i++) { const dr = prof[i + 1][0] - prof[i][0], dz = prof[i + 1][1] - prof[i][1], l = hypot(dr, dz) || 1; N.push([dz / l, -dr / l]); s.push(s[i] + l); }
  const R = u || max(...prof.map((p) => p[0])), c = cos(crease), P = [], M = [], U = [], I = [], mix = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = hypot(x, y) || 1; return [x / l, y / l]; }, smooth = (a, b) => a && b && a[0] * b[0] + a[1] * b[1] > c;
  for (let i = 0; i < n; i++) {
    const na = smooth(N[i - 1], N[i]) ? mix(N[i - 1], N[i]) : N[i], nb = smooth(N[i], N[i + 1]) ? mix(N[i], N[i + 1]) : N[i], k = P.length / 3;
    for (let j = 0; j <= seg; j++) for (const [e, m] of [[i, na], [i + 1, nb]]) {
      const a = (j / seg) * TAU, ca = cos(a), sa = sin(a), d = flute ? flute(a, e) : 0, r = prof[e][0] + d; let nx = m[0] * ca, ny = m[0] * sa;
      if (flute && abs(m[0]) > 0.5) { const h = 1e-3, g = (flute(a + h, e) - flute(a - h, e)) / (2 * h * r), l = hypot(1, g); nx = (m[0] * (ca + g * sa)) / l; ny = (m[0] * (sa - g * ca)) / l; }
      P.push(r * ca, r * sa, prof[e][1]); M.push(nx, ny, m[1]); U.push((a * R), s[e]);
    }
    for (let j = 0; j < seg; j++) { const a = k + j * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  return geo(P, M, U, I, 'turn');
}
// for finishes drawn from above: uv = place in mm
export const planar = (g) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), p.getY(i)); g.deleteAttribute('tangent'); return g; };
// a flat ring or disc with uv = place in mm (for textures drawn from above)
export function disc(r, z, { inner = 0, seg = 128, dir = 1 } = {}) {
  const P = [], N = [], U = [], I = []; for (let j = 0; j <= seg; j++) for (const q of [inner, r]) { const a = (j / seg) * TAU; P.push(cos(a) * q, sin(a) * q, z); N.push(0, 0, dir); U.push(cos(a) * q, sin(a) * q); }
  for (let j = 0; j < seg; j++) { const a = j * 2; if (dir > 0) I.push(a, a + 1, a + 3, a, a + 3, a + 2); else I.push(a, a + 3, a + 1, a, a + 2, a + 3); }
  return geo(P, N, U, I);
}
export const place = (s, m) => Object.fromEntries(Object.entries(s).map(([k, g]) => [k, g && g.clone().applyMatrix4(m)]));       // a slab somewhere else
export const moved = (g, x = 0, y = 0, z = 0, a = 0) => { const c = g.clone(); if (a) c.rotateZ(a); return c.translate(x, y, z); };
export const scaleUV = (g, k) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * k, u.getY(i) * k); return g; };

// Collects geometry by material and makes one mesh of each: a watch has hundreds of parts but only a few dozen things to draw
export class Bag {
  constructor() { this.m = new Map(); }
  add(mat, ...geos) { if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(...geos); return this; }
  solid({ face, wall, edge }, faceMat, edgeMat, wallMat = edgeMat) { this.add(faceMat, face).add(wallMat, wall); if (edge) this.add(edgeMat, edge); return this; }
  build(group = new THREE.Group(), { cast = true, receive = true } = {}) {
    for (const [mat, list] of this.m) {
      if (list.some((x) => x.attributes.tangent)) for (const x of list) if (!x.attributes.tangent) { if (!x.index) x.setIndex([...Array(x.attributes.position.count).keys()]); x.computeTangents(); }
      const g = list.length > 1 ? mergeGeometries(list.map((x) => { const y = x.index ? x : x.clone().setIndex([...Array(x.attributes.position.count).keys()]); for (const k of Object.keys(y.attributes)) if (!['position', 'normal', 'uv', 'tangent'].includes(k)) y.deleteAttribute(k); y.morphAttributes = {}; return y; })) : list[0];
      const o = new THREE.Mesh(g, mat); o.castShadow = cast && !mat.userData.noShadow; o.receiveShadow = receive; group.add(o);
    }
    return group;
  }
}
