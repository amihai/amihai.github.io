import * as THREE from 'three';
import { Batch, L } from './geo.js';
import { CELL } from './materials.js';
import { mulberry32, clamp, lerp } from './util.js';
import { GLOBE } from './terrain.js';

// The houses. Every volume is a real footprint (or a wing of one) from OpenStreetMap; roofs are lower envelopes of
// planes rising from the eaves. Along the route the facades are modelled (reveals, frames, sills, cornices, shop
// fronts); farther away the same bays come from the facade atlas.
const PAL_OLD = ['#d9b777', '#e2c48c', '#c9956a', '#d8c9a8', '#b9c0a0', '#cfa7a0', '#e0d6bd', '#c7b08a', '#a9b7ad', '#d6a56e', '#c4715a', '#dcc7b4', '#b7a58c', '#93a7ad', '#e6d3a1', '#cdb7a6', '#c58f7c', '#bfc7b6'];
const PAL_SCHEI = ['#e6dcc6', '#d8cdb4', '#cfd6cf', '#e2cf9e', '#c9b48e', '#d9b8a4', '#b8c4b0', '#ddd6cb', '#c8a878', '#d2c0b0'];
const PAL_OUT = ['#d8cfbd', '#cbbfa8', '#e0d2ac', '#c2bdb2', '#d9c0a2', '#b9b8ae', '#cdb29a', '#e3dccf', '#b3b9b0', '#c9a886'];
const ROOF_T = ['#ffffff', '#ffe9dc', '#e9d3c8', '#fff3ea', '#d8c6bd', '#f7dccb', '#c9b8b2'];
const TRIM = ['#ece6d8', '#e4ddcc', '#f1ece2', '#d9d0bd'];
const FRAME = ['#efeae0', '#e8e2d4', '#5b3b28', '#6a4630', '#3f4a40', '#efeae0', '#f4f0e8'];

// ---- roof geometry -------------------------------------------------------------------------------------------
const lineOf = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-6; return { nx: dz / l, nz: -dx / l, l, dx: dx / l, dz: dz / l }; }; // inward normal, ring ccw with north up (z south)
function clipBy(poly, f) {
  const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b); if (fa >= -1e-6) out.push(a); if ((fa > 1e-6 && fb < -1e-6) || (fa < -1e-6 && fb > 1e-6)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
  return out;
}
export function roofPlanes(ring, slopes, offs) {
  return ring.map((a, k) => { const b = ring[(k + 1) % ring.length], q = lineOf(a, b), s = slopes[k], o = offs[k]; return { ...q, a, b, s, o, h: (p) => o + s * ((p[0] - a[0]) * q.nx + (p[1] - a[1]) * q.nz) }; });
}
// Some footprints are split into odd slivers whose single sloping plane would climb like a spike: scale those down.
function tameRoof(ring, slopes, offs) {
  const act = roofPlanes(ring, slopes, offs).filter((p) => p.s > 0); if (!act.length) return 1; let max = 0, A = 0, L = 0;
  for (const p of act) { let poly = ring; for (const q of act) if (q !== p) { poly = clipBy(poly, (v) => q.h(v) - p.h(v)); if (poly.length < 3) break; } if (poly.length > 2) for (const v of poly) max = Math.max(max, p.h(v)); }
  if (max < 3) return 1; ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length]; A += a[0] * c[1] - c[0] * a[1]; L += Math.hypot(c[0] - a[0], c[1] - a[1]); }); const w = 2 * Math.abs(A) / L;
  return Math.min(1, Math.min(7.6, Math.max(3, w * (act.length === 1 ? .35 : 1.1))) / max);
}
function offsetRing(ring, d) {
  const n = ring.length, E = ring.map((a, k) => lineOf(a, ring[(k + 1) % n]));
  return ring.map((p, k) => {
    const e0 = E[(k + n - 1) % n], e1 = E[k], d0 = d[(k + n - 1) % n], d1 = d[k], cr = e0.dx * e1.dz - e0.dz * e1.dx;
    const p0 = [p[0] - e0.nx * d0, p[1] - e0.nz * d0], p1 = [p[0] - e1.nx * d1, p[1] - e1.nz * d1];
    if (Math.abs(cr) < .08) return [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    const t = ((p1[0] - p0[0]) * e1.dz - (p1[1] - p0[1]) * e1.dx) / cr, lim = clamp(t, -3, 3); return [p0[0] + e0.dx * lim, p0[1] + e0.dz * lim];
  });
}

export function addRoof(b, ring, slopes, offs, over, eave, { layer = L.ROOF, color = '#fff', snow = .8, wall, cls, trim = '#4a3a30', thick = .16, lip = true } = {}) {
  const P = roofPlanes(ring, slopes, offs), act = P.filter((p) => p.s > 0); if (!act.length) return { act, h: () => 0, max: 0 };
  const H = (p) => { let m = 1e9; for (const q of act) m = Math.min(m, q.h(p)); return m; };
  const out = offsetRing(ring, over); let max = 0;
  for (const p of act) {
    let poly = out; for (const q of act) if (q !== p) { poly = clipBy(poly, (v) => q.h(v) - p.h(v)); if (poly.length < 3) break; }
    if (poly.length < 3) continue;
    const pts = poly.map((v) => { const h = p.h(v); if (h > max) max = h; return [v[0], eave + h, v[1]]; });
    b.mat(layer, color, snow); b.poly(pts, { ax: [p.dx, 0, p.dz], org: [p.a[0], eave, p.a[1]] });
  }
  // gables, half gables and the strip of wall under raised edges
  if (wall) P.forEach((e, k) => {
    if (cls && cls[k] === 3) return;
    let g = [[0, 0], [e.l, 0], [e.l, 40], [0, 40]]; for (const q of act) { const h0 = q.h(e.a), h1 = q.h(e.b); g = clipBy(g, (v) => h0 + (h1 - h0) * v[0] / e.l - v[1]); if (g.length < 3) break; }
    if (g.length < 3) return; let ar = 0; for (let i = 0; i < g.length; i++) { const a = g[i], c = g[(i + 1) % g.length]; ar += a[0] * c[1] - c[0] * a[1]; } if (Math.abs(ar) < .15) return;
    wall(k); b.poly(g.map((v) => [e.a[0] + e.dx * v[0], eave + v[1], e.a[1] + e.dz * v[0]]), { ax: [e.dx, 0, e.dz], org: [e.a[0], eave, e.a[1]] });
  });
  // eaves: soffit, gutter board and the thickness of the snow lying on the edge
  const n = ring.length;
  for (let k = 0; k < n; k++) {
    if (over[k] < .08 || (cls && cls[k] >= 2)) continue; const a = out[k], c = out[(k + 1) % n], ra = ring[k], rc = ring[(k + 1) % n], ya = eave + H(a), yc = eave + H(c), i = P[k];
    if (i.s > 0) {
      b.mat(L.WOOD, trim, 0); b.quad([a[0], ya - thick, a[1]], [c[0], yc - thick, c[1]], [c[0], yc, c[1]], [a[0], ya, a[1]]);
      b.quad([ra[0], ya - thick, ra[1]], [rc[0], yc - thick, rc[1]], [c[0], yc - thick, c[1]], [a[0], ya - thick, a[1]], { ao0: 120, ao1: 170 });
      if (lip && snow > .3) { const w = .05, o = .13; b.mat(L.SNOW, '#fff', 1); b.quad([a[0] - i.nx * w, ya - .02, a[1] - i.nz * w], [c[0] - i.nx * w, yc - .02, c[1] - i.nz * w], [c[0], yc + o, c[1]], [a[0], ya + o, a[1]]); b.quad([a[0], ya + o, a[1]], [c[0], yc + o, c[1]], [c[0] + i.nx * .5, yc + o * .4 + i.s * .5, c[1] + i.nz * .5], [a[0] + i.nx * .5, ya + o * .4 + i.s * .5, a[1] + i.nz * .5]); }
    } else { // verge along a gable
      const m = [], T = 12; for (let t = 0; t <= T; t++) { const p = [lerp(a[0], c[0], t / T), lerp(a[1], c[1], t / T)]; m.push([p[0], eave + H(p), p[1]]); }
      b.mat(L.WOOD, trim, 0); for (let t = 0; t < T; t++) { const p = m[t], q = m[t + 1]; b.quad([p[0], p[1] - thick, p[2]], [q[0], q[1] - thick, q[2]], q, p); }
    }
  }
  return { act, h: H, max, out };
}

// ---- modelled facade pieces (local frame: x along the wall, y up, z towards the street) --------------------------
export function windowUnit(b, x0, x1, y0, y1, st, r) {
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, arch = st.arch ? st.arch * w : 0, d = st.depth ?? .2, hole = { x0, x1, y0, y1, arch: arch || undefined };
  b.mat(L.GLASS, '#ffffff', 0); b.set({ seed: r() }); b.fill(hole, -d + .07, { u0: -x0 });
  // the uv of the room behind starts at the sill
  for (let i = b.n - 1, k = 0; k < 14 && i >= 0 && b.aux[i * 4] === L.GLASS; i--, k++) b.uv[i * 2 + 1] -= y0;
  const f = st.frame, t = .055, z0 = -d + .06, z1 = -d + .12; b.mat(L.PLASTER, f, 0); const bx = (a, c, e, g) => b.box(a, c, z0, e, g, z1, { skip: 'z' });
  const top = y1 - arch * .55; bx(x0, y0, x0 + t, top); bx(x1 - t, y0, x1, top); bx(x0 + t, y0, x1 - t, y0 + t); if (!arch) bx(x0 + t, y1 - t, x1 - t, y1);
  const tr = y0 + h * (st.transom ?? .68); bx(x0 + t, tr - t / 2, x1 - t, tr + t / 2); if (w > .8) bx(cx - t / 2, y0 + t, cx + t / 2, y1 - (arch ? .02 : t));
  if (st.bars) for (const q of [.25, .75]) bx(x0 + w * q - .012, y0 + t, x0 + w * q + .012, tr);
  const s = st.sur ?? .15, e = st.relief ?? .05; b.mat(L.PLASTER, st.trim, .25);
  if (s > 0) {
    b.box(x0 - s, y0 - .02, 0, x0, y1 - arch, e, { skip: 'z' }); b.box(x1, y0 - .02, 0, x1 + s, y1 - arch, e, { skip: 'z' });
    if (!arch) b.box(x0 - s, y1, 0, x1 + s, y1 + s, e, { skip: 'z' });
    else { const T = 8, R = (w * w / 4 + arch * arch) / (2 * arch), A = Math.asin(Math.min(1, w / 2 / R)), cy = y1 - R; for (let k = 0; k < T; k++) { const p = -A + 2 * A * k / T, q = -A + 2 * A * (k + 1) / T, P = (a, rr, z) => [cx + Math.sin(a) * rr, cy + Math.cos(a) * rr, z]; b.quad(P(p, R, e), P(q, R, e), P(q, R + s, e), P(p, R + s, e)); b.quad(P(p, R + s, e), P(q, R + s, e), P(q, R + s, 0), P(p, R + s, 0)); } }
  }
  b.box(x0 - s - .05, y0 - .10, 0, x1 + s + .05, y0, .14, { skip: 'z', top: 1 });
  b.mat(L.SNOW, '#fff', 1); b.box(x0 - s - .03, y0, .0, x1 + s + .03, y0 + .045, .125, { skip: 'zy' });
  b.mat(L.PLASTER, st.trim, .3); const hy = y1 + s;
  if (st.head === 1) { b.box(x0 - s - .02, hy + .06, 0, x1 + s + .02, hy + .20, .07, { skip: 'z' }); b.box(x0 - s - .12, hy + .20, 0, x1 + s + .12, hy + .29, .20, { skip: 'z', top: 1 }); }
  if (st.head === 2) { const a = x0 - s - .14, c = x1 + s + .14, y = hy + .12, q = .34; b.box(a, y - .06, 0, c, y, .16, { skip: 'z' }); b.poly([[a, y, .08], [c, y, .08], [cx, y + q, .08]]); b.quad([a, y + .08, .19], [cx, y + q + .08, .19], [cx, y + q + .08, 0], [a, y + .08, 0]); b.quad([cx, y + q + .08, .19], [c, y + .08, .19], [c, y + .08, 0], [cx, y + q + .08, 0]); b.quad([a, y, .19], [cx, y + q, .19], [cx, y + q + .08, .19], [a, y + .08, .19]); b.quad([cx, y + q, .19], [c, y, .19], [c, y + .08, .19], [cx, y + q + .08, .19]); }
  if (st.shutter) { b.mat(L.WOOD, st.shutter, 0); for (const [a, c] of [[x0 - w / 2 - .04, x0 - .03], [x1 + .03, x1 + w / 2 + .04]]) { b.box(a, y0, .03, c, y1, .08, { skip: 'z' }); for (let k = 0; k < 9; k++) b.box(a + .06, y0 + .1 + k * (h - .2) / 9, .08, c - .06, y0 + .1 + (k + .6) * (h - .2) / 9, .10, { skip: 'z' }); } }
  return hole;
}
export function shopFront(b, x0, x1, y1, st, r) {
  const d = .28, w = x1 - x0, y0 = .45, n = w > 1.9 ? 2 : 1; const hole = { x0, x1, y0: .02, y1, depth: d };
  b.mat(L.GLASS, '#fff1d8', 0); b.set({ seed: .02 + r() * .3 }); b.fill({ x0, x1, y0, y1: y1 - .35 }, -d + .06, { u0: -x0 });
  b.mat(L.WOOD, st.shop, 0); const z0 = -d, z1 = -d + .12; b.box(x0, .02, z0, x1, y0, z1, { skip: 'z' }); b.box(x0, y1 - .35, z0, x1, y1, z1, { skip: 'z' });
  for (let k = 0; k <= n; k++) b.box(x0 + (w - .08) * k / n, y0, z0, x0 + (w - .08) * k / n + .08, y1 - .35, z1, { skip: 'z' });
  return hole;
}
export function doorUnit(b, x0, x1, y1, st, r, { arch } = {}) {
  const d = .32, hole = { x0, x1, y0: .02, y1, arch, depth: d }, w = x1 - x0, leaf = arch ? y1 - (arch === 'round' ? w / 2 : arch) : y1 - .45, c = (x0 + x1) / 2;
  b.mat(L.WOOD, st.door, 0); b.quad([x0, .02, -d + .03], [x1, .02, -d + .03], [x1, leaf, -d + .03], [x0, leaf, -d + .03], { u0: x0 }); b.box(x0, leaf, -d, x1, leaf + .09, -d + .1, { skip: 'z' });
  for (const [a, e] of [[x0 + .08, c - .05], [c + .05, x1 - .08]]) for (const [p, q] of [[.14, .44], [.50, .94]]) b.box(a + .06, leaf * p, -d + .03, e - .06, leaf * q, -d + .07, { skip: 'z' });
  b.box(c - .03, .02, -d + .03, c + .03, leaf, -d + .09, { skip: 'z' });
  b.mat(L.GLASS, '#ffe2b0', 0); b.set({ seed: .4 + r() * .4 }); if (arch) { const h2 = { x0, x1, y0: leaf + .09, y1, arch: arch === 'round' ? w / 2 - .02 : arch }; b.fill(h2, -d + .05, { u0: -x0 }); } else b.quad([x0, leaf + .09, -d + .05], [x1, leaf + .09, -d + .05], [x1, y1, -d + .05], [x0, y1, -d + .05], { u0: 0 });
  return hole;
}

export const PASSAGE = { id: 3065, x0: 6.52, x1: 7.94, h: 3.42 };
export class City {
  constructor(data, terrain, { isNear = () => false, commerce = () => false } = {}) {
    this.d = data; this.T = terrain; this.isNear = isNear; this.commerce = commerce; this.chunks = new Map(); this.outer = new Batch(1 << 16); this.lights = []; this.smoke = []; this.stats = {};
  }
  chunk(x, z) {
    const k = `${Math.floor(x / 160)},${Math.floor(z / 160)}`; let c = this.chunks.get(k); if (!c) this.chunks.set(k, (c = { base: new Batch(1 << 14), near: new Batch(1 << 12), x: (Math.floor(x / 160) + .5) * 160, z: (Math.floor(z / 160) + .5) * 160 })); return c;
  }
  build() {
    let last = -1, B = null;
    for (const v of this.d.volumes) {
      const [id, fl, floors, zb, ze, zg, pts] = v, kind = fl & 3, zone = (fl >> 2) & 3, outer = !!(fl & 16), shed = !!(fl & 32);
      if (id !== last) { last = id; B = this.building(id, zone, kind); }
      const ring = pts.map((p) => [p[0] / 20, -p[1] / 20]), cls = pts.map((p) => p[2]), tame = tameRoof(ring, pts.map((p) => p[3] / 100), pts.map((p) => p[4] / 20)), sl = pts.map((p) => p[3] / 100 * tame), of = pts.map((p) => p[4] / 20 * tame);
      let cx = 0, cz = 0; for (const p of ring) { cx += p[0]; cz += p[1]; } cx /= ring.length; cz /= ring.length;
      let base = zb / 20, eave = ze / 20, g = zg / 20; const g2 = this.T.ground(cx, cz); if (outer) { eave += g2 - g; base = g2 - 2; g = g2; } else { let lo = 1e9; for (const p of ring) lo = Math.min(lo, this.T.at(p[0], p[1])); base = Math.min(base, lo - .6); }
      const C = outer ? { base: this.outer, near: this.outer } : this.chunk(cx, cz);
      this.volume(C, { ring, cls, sl, of, base, eave, g, floors, kind, zone, outer, shed, cx, cz, B, id });
    }
    return this;
  }
  building(id, zone, kind) {
    const r = mulberry32(id * 7919 + 13), pick = (a) => a[Math.floor(r() * a.length)]; const pal = zone === 0 ? PAL_OLD : zone === 1 ? PAL_SCHEI : PAL_OUT;
    const head = r(), s = { r, wall: pick(pal), roof: pick(ROOF_T), trim: pick(TRIM), frame: pick(FRAME), seed: r(), door: pick(['#8a5a3c', '#6b4329', '#5a4a3a', '#75664a', '#4c5a4e']), shop: pick(['#5b4334', '#3b3f3a', '#4a3026', '#6e2f28', '#2f3a44', '#8a7a5e']), rust: zone === 0 && r() < .42, dentil: r() < .5, plinth: pick(['#8b857a', '#9a8f7e', '#7d7a74']) };
    s.win = { frame: s.frame, trim: s.trim, sur: .11 + r() * .07, relief: .035 + r() * .035, head: zone === 0 ? (head < .34 ? 1 : head < .5 ? 2 : 0) : 0, arch: zone === 0 && r() < .16 ? .14 : 0, bars: r() < .3, transom: .64 + r() * .08, shutter: zone === 1 && r() < .35 ? pick(['#5a3d2b', '#4a5a48', '#6b2f28']) : null };
    s.cell = zone === 0 ? (s.win.arch ? CELL.ARCHED : s.win.head === 1 ? CELL.HOOD : s.win.head === 2 ? CELL.PEDIMENT : r() < .16 ? CELL.TWIN : CELL.PLAIN) : zone === 1 ? (s.win.shutter ? CELL.SHUTTER : r() < .5 ? CELL.PLAIN : CELL.COURT) : CELL.PLAIN;
    s.bay = 2.35 + r() * .55; if (kind === 3) s.cell = r() < .5 ? CELL.BALCONY : CELL.MODERN; return s;
  }
  volume(C, V) {
    const { ring, cls, sl, of, base, eave, g, floors, kind, zone, outer, cx, cz, B } = V, b = C.base, n = ring.length, r = B.r, H = eave - g, fh = H / floors; b.set({ seed: B.seed, flood: 0, ao: 1 });
    const plain = (k) => b.mat(L.PLASTER, cls[k] === 2 ? '#a89a86' : B.wall, 0);
    for (let k = 0; k < n; k++) {
      if (cls[k] === 3) continue; const a = ring[k], c = ring[(k + 1) % n], q = lineOf(a, c), mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      if (q.l < .15) continue;
      const near = !outer && cls[k] !== 2 && q.l > 1.8 && this.isNear(mx - q.nx * 2, mz - q.nz * 2, cls[k]);
      if (near) { this.facade(C, V, a, c, q, k); continue; }
      b.set({ seed: B.seed });
      if (cls[k] === 2 || q.l < 1.7 || kind === 3 && q.l < 3) { plain(k); b.quad([a[0], base, a[1]], [c[0], base, c[1]], [c[0], eave, c[1]], [a[0], eave, a[1]], { v0: base - g, ao0: 170, ao1: 255 }); continue; }
      // facade from the atlas: plinth, floors, a strip under the eaves
      const bays = Math.max(1, Math.round((q.l - .5) / B.bay)), street = cls[k] === 1, Q = (y0, y1, layer, u1, v1, col, a0 = 255, a1 = 255) => { b.mat(layer, col, 0); b.quad([a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]], { uv: [[0, 0], [u1, 0], [u1, v1], [0, v1]], ao0: a0, ao1: a1 }); };
      b.mat(L.PLASTER, B.plinth, 0); b.quad([a[0], base, a[1]], [c[0], base, c[1]], [c[0], g + .02, c[1]], [a[0], g + .02, a[1]], { ao0: 120, ao1: 190 });
      const top = Math.min(.55, fh * .12), f2 = (H - top) / floors, off = bays; let y = g + .02;
      for (let f = 0; f < floors; f++) {
        let cell = street || kind === 3 ? B.cell : CELL.COURT; if (f === 0) cell = kind === 3 ? CELL.MODERN : street ? (this.commerce(mx, mz) ? (r() < .7 ? CELL.SHOP : CELL.AWNING) : zone === 0 ? (r() < .45 ? CELL.GRILLE : B.cell) : B.cell) : r() < .5 ? CELL.COURT : CELL.DOOR;
        Q(y, y + f2, L.FACADE + cell, off, 1, B.wall, f ? 235 : 190, 250); y += f2;
      }
      b.mat(L.PLASTER, street ? B.trim : B.wall, 0); b.quad([a[0], y, a[1]], [c[0], y, c[1]], [c[0], eave, c[1]], [a[0], eave, a[1]], { ao0: 220, ao1: 150 });
      if (street && !outer) { const o = .16; b.mat(L.PLASTER, B.trim, .4); b.quad([a[0] - q.nx * o, y - .12, a[1] - q.nz * o], [c[0] - q.nx * o, y - .12, c[1] - q.nz * o], [c[0] - q.nx * o, y + .14, c[1] - q.nz * o], [a[0] - q.nx * o, y + .14, a[1] - q.nz * o]); b.quad([a[0] - q.nx * o, y + .14, a[1] - q.nz * o], [c[0] - q.nx * o, y + .14, c[1] - q.nz * o], [c[0], y + .14, c[1]], [a[0], y + .14, a[1]]); }
    }
    b.set({ seed: B.seed });
    if (kind === 3) { // flat roof with a parapet
      b.mat(L.PLASTER, '#b9b2a6', .6); b.poly(ring.map((p) => [p[0], eave, p[1]]), { ax: [1, 0, 0], org: [0, eave, 0], convex: false }); b.mat(L.SNOW, '#fff', 1); b.poly(ring.map((p) => [p[0], eave + .16, p[1]]), { ax: [1, 0, 0], org: [0, eave, 0], convex: false });
      const cxs = b; cxs.mat(L.PLASTER, '#a59d90', .8); cxs.push(cx, eave, cz, r() * 3); cxs.cbox(0, 0, 0, 3.4, 2.4, 2.6, { top: 1 }); cxs.pop(); return;
    }
    const over = cls.map((c, k) => (c >= 2 ? (c === 3 ? (sl[k] > 0 ? 0 : 0) : .02) : sl[k] > 0 && of[k] === 0 ? (kind === 1 ? .32 : .46) : .2));
    // wings run on into the roof of the front house
    if (kind === 1 || kind === 2) for (let k = 0; k < n; k++) if (cls[k] === 3 && sl[k] === 0) over[k] = kind === 1 ? 4.2 : 3;
    const snow = .36 + r() * .42, R = addRoof(b, ring, sl, of, over, eave, { color: B.roof, snow, cls, wall: plain, lip: !outer });
    if (outer || !R.act.length) return;
    this.roofBits(C, V, R, snow);
  }
  roofBits(C, V, R, snow) {
    const { ring, cls, sl, of, eave, kind, zone, cx, cz, B } = V, b = C.base, r = B.r; let area = 0; for (let k = 0; k < ring.length; k++) { const a = ring[k], c = ring[(k + 1) % ring.length]; area += a[0] * c[1] - c[0] * a[1]; } area = Math.abs(area) / 2; if (area < 22) return;
    // chimneys near the ridge
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of ring) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const want = Math.min(4, 1 + Math.floor(area / 85 + r() * .8)); let made = 0, ax = R.act[0];
    for (let t = 0; t < 40 && made < want; t++) {
      const x = lerp(x0, x1, r()), z = lerp(z0, z1, r()), h = R.h([x, z]); if (h < R.max * .55 || h > R.max * .96) continue; let ins = true; for (let k = 0; k < ring.length && ins; k++) { const a = ring[k], c = ring[(k + 1) % ring.length], q = lineOf(a, c); if ((x - a[0]) * q.nx + (z - a[1]) * q.nz < .6) ins = false; } if (!ins) continue;
      const w = .55 + r() * .5, d = .5 + r() * .22, top = eave + R.max + .5 + r() * .8, bot = eave + h - .8, brick = r() < .3; b.push(x, 0, z, Math.atan2(ax.dz, ax.dx)); b.mat(brick ? L.BRICK : L.PLASTER, brick ? '#ffffff' : ['#cfc4b2', '#b9ab98', '#d8cfc0', '#a99a88'][Math.floor(r() * 4)], .1);
      b.box(-w / 2, bot, -d / 2, w / 2, top, d / 2, { skip: 'yY' }); b.box(-w / 2 - .07, top, -d / 2 - .07, w / 2 + .07, top + .12, d / 2 + .07, { skip: '' }); b.mat(L.SNOW, '#fff', 1); b.box(-w / 2 - .06, top + .12, -d / 2 - .06, w / 2 + .06, top + .22, d / 2 + .06, { skip: 'y' });
      if (r() < .45) { b.mat(L.METAL, '#4a4642', .3); b.cyl(0, 0, .09, top + .2, top + .75, 7); } b.pop(); made++;
      if (r() < .16) this.smoke.push([x, top + .9, z, r()]);
    }
    // dormers on the slope towards the street
    if (kind !== 0 && kind !== 2) return; const st = R.act.find((p) => { const k = ring.indexOf(p.a); return cls[k] === 1 && sl[k] > .7 && of[k] === 0 && p.l > 5; }); if (!st || r() > (zone === 0 ? .62 : .3) || R.max < 3.2) return;
    const nD = clamp(Math.floor((st.l - 2) / (2.6 + r() * 1.6)), 1, 6), w = .95 + r() * .35, dh = 1.15 + r() * .25, set = Math.min(1.1, R.max * .22), type = r();
    for (let i = 0; i < nD; i++) {
      const t = (i + .5) / nD * (st.l - 1.6) + .8, px = st.a[0] + st.dx * t + st.nx * set / st.s, pz = st.a[1] + st.dz * t + st.nz * set / st.s, y = eave + set, depth = dh / st.s; if (R.h([px + st.nx * depth, pz + st.nz * depth]) < set + dh - .05) continue;
      b.push(px, y, pz, Math.atan2(st.dz, st.dx)); b.mat(L.PLASTER, B.wall, 0); const g = type < .7 ? w * .42 : 0; b.set({ seed: r() });
      b.poly(g ? [[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, dh, 0], [0, dh + g, 0], [-w / 2, dh, 0]] : [[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, dh, 0], [-w / 2, dh, 0]]);
      b.poly([[-w / 2, 0, 0], [-w / 2, dh, 0], [-w / 2, dh, -depth]]); b.poly([[w / 2, 0, 0], [w / 2, dh, -depth], [w / 2, dh, 0]]); const D2 = depth + (g ? g / st.s : .3), o = .14;
      b.mat(L.ROOF, B.roof, snow); if (g) { b.quad([-w / 2 - o, dh - o * .8, o], [0, dh + g + .04, o], [0, dh + g + .04, -D2], [-w / 2 - o, dh - o * .8, -depth]); b.quad([0, dh + g + .04, o], [w / 2 + o, dh - o * .8, o], [w / 2 + o, dh - o * .8, -depth], [0, dh + g + .04, -D2]); } else b.quad([-w / 2 - o, dh, o * 1.5], [w / 2 + o, dh, o * 1.5], [w / 2 + o, dh + .34, -depth - .35], [-w / 2 - o, dh + .34, -depth - .35]);
      b.mat(L.PLASTER, B.trim, 0); b.box(-w * .36, .16, 0, w * .36, dh - .08, .04, { skip: 'z' }); b.mat(L.GLASS, '#fff', 0); b.quad([-w * .29, .24, .045], [w * .29, .24, .045], [w * .29, dh - .16, .045], [-w * .29, dh - .16, .045]); b.mat(L.PLASTER, B.frame, 0); b.box(-.02, .24, .045, .02, dh - .16, .07, { skip: 'z' }); b.pop();
    }
    void cx; void cz;
  }
  // a street front built bay by bay
  facade(C, V, a, c, q, k) {
    const { base, eave, g, floors, zone, cls, B, sl, of } = V, b = C.near, r = mulberry32(V.id * 131 + k * 17 + Math.round(q.l * 10)), Lw = q.l, street = cls[k] === 1; b.set({ seed: B.seed, flood: 0, ao: 1 });
    const top = zone === 0 && street ? .75 : .4, H = eave - g, fh = (H - top) / floors, com = street && this.commerce((a[0] + c[0]) / 2, (a[1] + c[1]) / 2), bays = Math.max(1, Math.round((Lw - .9) / B.bay)), m = clamp((Lw - bays * B.bay) / 2, .25, 1.6), bw = (Lw - 2 * m) / bays, ww = clamp(bw * .46, .78, 1.2);
    b.push(a[0], g, a[1], Math.atan2(c[1] - a[1], c[0] - a[0]));
    b.mat(L.PLASTER, B.plinth, .1); b.quad([0, base - g, 0], [Lw, base - g, 0], [Lw, .02, 0], [0, .02, 0], { ao0: 120, ao1: 200 });
    const st = street ? B.win : { ...B.win, head: 0, sur: .06, arch: 0 }; let y = .02;
    for (let f = 0; f < floors; f++) {
      // the vaulted passage of Strada Sforii under house 3065
      const way = f === 0 && street && V.id === PASSAGE.id && Lw > 8 ? PASSAGE : null;
      const holes = []; const hh = f === 0 && zone === 0 ? fh * .95 : fh;
      if (f === 0 && street) {
        const gate = Lw > 9 && r() < .75 ? Math.floor(r() * bays) : -1, door = gate < 0 ? Math.floor(r() * bays) : -1;
        for (let i = 0; i < bays; i++) {
          const x = m + bw * (i + .5); if (way && x + bw * .44 > way.x0 - .3 && x - bw * .44 < way.x1 + .3) continue;
          if (i === gate) holes.push(doorUnit(b, x - Math.min(1.25, bw * .44), x + Math.min(1.25, bw * .44), Math.min(3.05, fh - .35), B, r, { arch: r() < .7 ? 'round' : .35 }));
          else if (i === door) holes.push(doorUnit(b, x - .58, x + .58, Math.min(2.75, fh - .4), B, r));
          else if (com) holes.push(shopFront(b, x - bw * .42, x + bw * .42, Math.min(2.95, fh - .45), B, r));
          else holes.push(windowUnit(b, x - ww / 2, x + ww / 2, 1.0, Math.min(2.55, fh - .6), { ...st, head: 0 }, r));
        }
      } else for (let i = 0; i < bays; i++) { const x = m + bw * (i + .5), h0 = y + Math.min(.92, fh * .26), h1 = y + Math.min(2.72, fh - (st.head ? .78 : .5)); if (!street && r() < .25) continue; if (h1 - h0 > .5) holes.push(windowUnit(b, x - ww / 2, x + ww / 2, h0, h1, st, r)); }
      const y1 = y + fh, lay = f === 0 && B.rust && street ? L.BANDED : L.PLASTER; b.set({ seed: B.seed }); b.mat(lay, B.wall, 0); b.panel(0, Lw, y, y1, way ? [...holes, { x0: way.x0, x1: way.x1, y0: y + .01, y1: way.h, arch: 'round', open: true }] : holes, { depth: .2, reveal: { layer: L.PLASTER, color: B.trim } }); void hh;
      if (street && f === 0 && floors > 1) { b.mat(L.PLASTER, B.trim, .5); b.box(-.02, y1 - .14, 0, Lw + .02, y1 + .06, .10, { skip: 'z', top: 1 }); if (com) this.sign(b, r, m, bw, bays, y1 - .52, holes); }
      y = y1;
    }
    // frieze and cornice
    b.mat(L.PLASTER, B.wall, 0); b.quad([0, y, 0], [Lw, y, 0], [Lw, H, 0], [0, H, 0], { u0: 0, v0: y, ao0: 230, ao1: 150 });
    if (street) {
      b.mat(L.PLASTER, B.trim, .3); const P = [[0, y + .04], [.07, y + .08], [.07, y + .18], [.16, y + .30], [.16, y + .36], [.30, y + .50], [.30, y + .60], [0, y + .62]]; b.sweep([[0, 0], [Lw, 0]], P);
      if (B.dentil && zone === 0) for (let x = .1; x < Lw - .15; x += .34) b.box(x, y + .19, .10, x + .16, y + .31, .20, { skip: 'z' });
      if (Lw > 4.5) { // rain pipe
        b.mat(L.METAL, '#6f6a62', .1); const x = r() < .5 ? .16 : Lw - .16; b.push(x, 0, .12); b.cyl(0, 0, .05, .25, y + .3, 7, { cap: false }); b.pop();
      }
      if (r() < .5 && Lw > 6) this.lights.push({ x: a[0] + q.dx * Lw * .5 - q.nx * .75, z: a[1] + q.dz * Lw * .5 - q.nz * .75, y: g + 3.7, wall: [q.nx, q.nz], k: .8 });
    }
    b.pop(); void sl; void of;
  }
  sign(b, r, m, bw, bays, y, holes) {
    for (const h of holes) {
      if (h.y1 < 2 || h.arch) continue; const t = r();
      if (t < .5) { b.mat(L.WOOD, ['#3a2b22', '#22302c', '#5a1f1c', '#2a2f3a', '#6b5a36'][Math.floor(r() * 5)], 0); b.box(h.x0 - .05, y, .02, h.x1 + .05, y + .42, .10, { skip: 'z' }); b.mat(L.GLOW, ['#ffd9a0', '#ffe9c8', '#ffc98a'][Math.floor(r() * 3)], 0, .045); const w = h.x1 - h.x0, n = 5 + Math.floor(r() * 5), s = w * .78 / n; for (let i = 0; i < n; i++) if (r() > .12) b.box(h.x0 + w * .11 + i * s, y + .13, .10, h.x0 + w * .11 + i * s + s * (.45 + r() * .25), y + .29, .12, { skip: 'z' }); b.set({ flood: 0 }); }
      else if (t < .75) { b.mat(L.WOOD, ['#7a2a22', '#33473d', '#8a7a55', '#4a3a55'][Math.floor(r() * 4)], .75); b.quad([h.x0 - .1, y - .45, .95], [h.x1 + .1, y - .45, .95], [h.x1 + .1, y + .2, .02], [h.x0 - .1, y + .2, .02]); b.quad([h.x0 - .1, y - .68, .95], [h.x1 + .1, y - .68, .95], [h.x1 + .1, y - .45, .95], [h.x0 - .1, y - .45, .95]); b.quad([h.x1 + .1, y - .45, .93], [h.x0 - .1, y - .45, .93], [h.x0 - .1, y + .18, .02], [h.x1 + .1, y + .18, .02], { ao0: 120, ao1: 120 }); }
    }
    void m; void bw; void bays;
  }
  meshes(mat) {
    const g = new THREE.Group(); g.name = 'city'; let tri = 0; this.near = [];
    for (const c of this.chunks.values()) {
      if (c.base.m) { const m = new THREE.Mesh(c.base.geometry(), mat); m.castShadow = m.receiveShadow = true; g.add(m); tri += c.base.tris; }
      if (c.near.m) { const m = new THREE.Mesh(c.near.geometry(), mat); m.castShadow = m.receiveShadow = true; g.add(m); tri += c.near.tris; this.near.push(m); }
      c.base = c.near = null;
    }
    if (this.outer.m) { this.outerMesh = new THREE.Mesh(this.outer.geometry(), mat); this.outerMesh.receiveShadow = true; g.add(this.outerMesh); tri += this.outer.tris; this.outer = null; }
    this.stats.tris = tri; return g;
  }
}
export { GLOBE };
