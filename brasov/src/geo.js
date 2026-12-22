import * as THREE from 'three';
import { TAU } from './util.js';

// Everything built in the city goes through a Batch: one growing vertex buffer with metre-scaled uvs, a tint and
// four small numbers per vertex that the shared material reads (surface, snow it can hold, floodlight, random seed).
export const L = { PLASTER: 0, OLD: 1, ROOF: 2, ASHLAR: 3, RUBBLE: 4, BRICK: 5, WOOD: 6, METAL: 7, COBBLE: 8, ASPHALT: 9, SNOW: 10, ROCK: 11, SHINGLE: 12, BANDED: 13, GLASS: 14, GLOW: 15, FACADE: 16, LEAD: 32 };
export const LAYER_FILES = ['plaster', 'oldplaster', 'roof', 'ashlar', 'rubble', 'brick', 'wood', 'metal', 'cobble', 'asphalt', 'snow', 'rock', 'shingle', 'banded'];

const tmpC = new THREE.Color();
export function rgb(hex) { tmpC.set(hex).convertLinearToSRGB(); return [Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255)]; }
const cache = new Map();
const col = (c) => { if (Array.isArray(c)) return c; let v = cache.get(c); if (!v) { v = rgb(c); cache.set(c, v); } return v; };

export class Batch {
  constructor(cap = 8192) {
    this.n = 0; this.m = 0;
    this.pos = new Float32Array(cap * 3); this.nor = new Float32Array(cap * 3); this.uv = new Float32Array(cap * 2);
    this.col = new Uint8Array(cap * 4); this.aux = new Uint8Array(cap * 4); this.idx = new Uint32Array(cap * 2);
    this.stack = []; this.M = null;
    this.s = { layer: 0, c: [255, 255, 255], snow: 0, flood: 0, seed: 0, ao: 255 };
  }
  // ---- state
  set(o) {
    const s = this.s;
    if (o.layer !== undefined) s.layer = o.layer;
    if (o.color !== undefined) s.c = col(o.color);
    if (o.snow !== undefined) s.snow = Math.round(o.snow * 255);
    if (o.flood !== undefined) s.flood = Math.round(o.flood * 255);
    if (o.seed !== undefined) s.seed = Math.round(o.seed * 255) & 255;
    if (o.ao !== undefined) s.ao = Math.round(o.ao * 255);
    return this;
  }
  mat(layer, color, snow = 0, flood) { const s = this.s; s.layer = layer; s.c = col(color); s.snow = Math.round(snow * 255); if (flood !== undefined) s.flood = Math.round(flood * 255); return this; }
  // local frame: origin and rotation about y (a: angle of the local x axis, from east toward south)
  push(x, y, z, a = 0, sc = 1) {
    this.stack.push(this.M);
    const m = new THREE.Matrix4().makeRotationY(-a).setPosition(x, y, z);
    if (sc !== 1) m.scale(new THREE.Vector3(sc, sc, sc));
    this.M = this.M ? this.M.clone().multiply(m) : m;
    return this;
  }
  pushM(m) { this.stack.push(this.M); this.M = this.M ? this.M.clone().multiply(m) : m.clone(); return this; }
  pop() { this.M = this.stack.pop(); return this; }
  grow() {
    const g = (a, C) => { const b = new C(a.length * 2); b.set(a); return b; };
    this.pos = g(this.pos, Float32Array); this.nor = g(this.nor, Float32Array); this.uv = g(this.uv, Float32Array); this.col = g(this.col, Uint8Array); this.aux = g(this.aux, Uint8Array);
  }
  v(x, y, z, nx, ny, nz, u, v, ao) {
    if ((this.n + 1) * 3 > this.pos.length) this.grow();
    const M = this.M;
    if (M) {
      const e = M.elements;
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const NX = e[0] * nx + e[4] * ny + e[8] * nz, NY = e[1] * nx + e[5] * ny + e[9] * nz, NZ = e[2] * nx + e[6] * ny + e[10] * nz;
      x = X; y = Y; z = Z; const l = Math.hypot(NX, NY, NZ) || 1; nx = NX / l; ny = NY / l; nz = NZ / l;
    }
    const i = this.n, s = this.s, i3 = i * 3, i2 = i * 2, i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z; this.nor[i3] = nx; this.nor[i3 + 1] = ny; this.nor[i3 + 2] = nz;
    this.uv[i2] = u; this.uv[i2 + 1] = v;
    this.col[i4] = s.c[0]; this.col[i4 + 1] = s.c[1]; this.col[i4 + 2] = s.c[2]; this.col[i4 + 3] = ao === undefined ? s.ao : ao;
    this.aux[i4] = s.layer; this.aux[i4 + 1] = s.snow; this.aux[i4 + 2] = s.flood; this.aux[i4 + 3] = s.seed;
    return this.n++;
  }
  t(a, b, c) {
    if (this.m + 3 > this.idx.length) { const b2 = new Uint32Array(this.idx.length * 2); b2.set(this.idx); this.idx = b2; }
    this.idx[this.m++] = a; this.idx[this.m++] = b; this.idx[this.m++] = c;
  }
  // ---- faces. Corners counter-clockwise seen from outside; u runs along ab, v along ad (metres, or given)
  quad(a, b, c, d, { u0 = 0, v0 = 0, uv, n, ao0, ao1 } = {}) {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2];
    if (!n) {
      const gx = c[0] - a[0], gy = c[1] - a[1], gz = c[2] - a[2];
      let nx = ey * gz - ez * gy, ny = ez * gx - ex * gz, nz = ex * gy - ey * gx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) { nx = gy * fz - gz * fy; ny = gz * fx - gx * fz; nz = gx * fy - gy * fx; l = Math.hypot(nx, ny, nz) || 1; }
      n = [nx / l, ny / l, nz / l];
    }
    let U;
    if (uv) U = uv;
    else {
      const w = Math.hypot(ex, ey, ez) || 1e-6, tx = ex / w, ty = ey / w, tz = ez / w;
      const bx = n[1] * tz - n[2] * ty, by = n[2] * tx - n[0] * tz, bz = n[0] * ty - n[1] * tx;
      const P = (p) => { const X = p[0] - a[0], Y = p[1] - a[1], Z = p[2] - a[2]; return [u0 + X * tx + Y * ty + Z * tz, v0 + X * bx + Y * by + Z * bz]; };
      U = [P(a), P(b), P(c), P(d)];
    }
    const i = this.v(a[0], a[1], a[2], n[0], n[1], n[2], U[0][0], U[0][1], ao0);
    this.v(b[0], b[1], b[2], n[0], n[1], n[2], U[1][0], U[1][1], ao0);
    this.v(c[0], c[1], c[2], n[0], n[1], n[2], U[2][0], U[2][1], ao1);
    this.v(d[0], d[1], d[2], n[0], n[1], n[2], U[3][0], U[3][1], ao1);
    this.t(i, i + 1, i + 2); this.t(i, i + 2, i + 3);
    return this;
  }
  tri(a, b, c, { u0 = 0, v0 = 0 } = {}) { return this.poly([a, b, c], { u0, v0 }); }
  // convex or simple planar polygon, ccw from outside; uvs measured along `ax` (default: first edge)
  poly(p, { u0 = 0, v0 = 0, n, ax, org, convex = true, ao } = {}) {
    if (p.length < 3) return this;
    if (!n) {
      let nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < p.length; k++) { const a = p[k], b = p[(k + 1) % p.length]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
      const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return this; n = [nx / l, ny / l, nz / l];
    }
    let t = ax || [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    let l = Math.hypot(...t);
    if (l < 1e-6) { t = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]]; l = Math.hypot(...t) || 1; }
    t = [t[0] / l, t[1] / l, t[2] / l];
    const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]], o = org || p[0];
    const uvs = p.map((q) => { const X = q[0] - o[0], Y = q[1] - o[1], Z = q[2] - o[2]; return [u0 + X * t[0] + Y * t[1] + Z * t[2], v0 + X * b[0] + Y * b[1] + Z * b[2]]; });
    const i = this.n;
    p.forEach((q, k) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], uvs[k][0], uvs[k][1], ao));
    if (convex) for (let k = 1; k < p.length - 1; k++) this.t(i, i + k, i + k + 1);
    else for (const f of THREE.ShapeUtils.triangulateShape(uvs.map((q) => new THREE.Vector2(q[0], q[1])), [])) this.t(i + f[0], i + f[1], i + f[2]);
    return this;
  }
  // axis-aligned box in the local frame, y0 is the bottom; `skip` a string of faces to leave out: x X y Y z Z
  box(x0, y0, z0, x1, y1, z1, { skip = '', top } = {}) {
    if (!skip.includes('Z')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], { u0: x0, v0: y0 });
    if (!skip.includes('z')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], { u0: -x1, v0: y0 });
    if (!skip.includes('X')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], { u0: -z1, v0: y0 });
    if (!skip.includes('x')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], { u0: z0, v0: y0 });
    if (!skip.includes('y')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], { u0: x0, v0: z0 });
    if (!skip.includes('Y')) {
      const s = this.s, keep = s.snow; if (top !== undefined) s.snow = Math.round(top * 255);
      this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], { u0: x0, v0: -z1 }); s.snow = keep;
    }
    return this;
  }
  cbox(cx, y0, cz, w, h, d, o) { return this.box(cx - w / 2, y0, cz - d / 2, cx + w / 2, y0 + h, cz + d / 2, o); }
  // extruded footprint: ring of [x, z], clockwise seen from above in x-z (= ccw with north up)
  prism(r, y0, y1, { cap = true, bottom = false, u0 = 0, top } = {}) {
    let u = u0;
    for (let k = 0; k < r.length; k++) {
      const a = r[k], b = r[(k + 1) % r.length], w = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], { u0: u, v0: y0 }); u += w;
    }
    if (cap) { const s = this.s, keep = s.snow; if (top !== undefined) s.snow = Math.round(top * 255); this.poly(r.map((p) => [p[0], y1, p[1]]), { ax: [1, 0, 0], org: [0, y1, 0], convex: false }); s.snow = keep; }
    if (bottom) this.poly([...r].reverse().map((p) => [p[0], y0, p[1]]), { ax: [1, 0, 0], convex: false });
    return this;
  }
  // surface of revolution around (cx, cz): profile [[r, y], ...] from bottom to top; smooth unless flat
  lathe(cx, cz, prof, seg = 16, { a0 = 0, a1 = TAU, flat = false, vscale } = {}) {
    const N = seg; let vv = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1]; const dl = Math.hypot(r1 - r0, y1 - y0); if (dl < 1e-6) continue;
      const nr = (y1 - y0) / dl, ny = -(r1 - r0) / dl, rm = Math.max(r0, r1);
      if (flat) {
        for (let i = 0; i < N; i++) {
          const a = a0 + (a1 - a0) * i / N, b = a0 + (a1 - a0) * (i + 1) / N, m = (a + b) / 2;
          const P = (r, y, t) => [cx + Math.cos(t) * r, y, cz - Math.sin(t) * r];
          const nn = Math.cos((b - a) / 2), n = [Math.cos(m) * nr, ny * nn, -Math.sin(m) * nr], nl = Math.hypot(...n);
          this.quad(P(r0, y0, a), P(r0, y0, b), P(r1, y1, b), P(r1, y1, a), { n: n.map((q) => q / nl), uv: [[a * rm, vv], [b * rm, vv], [b * rm - (b - a) * (rm - r1) / 2, vv + dl], [a * rm + (b - a) * (rm - r1) / 2, vv + dl]] });
        }
      } else {
        const base = this.n;
        for (let i = 0; i <= N; i++) {
          const a = a0 + (a1 - a0) * i / N, c = Math.cos(a), s = -Math.sin(a);
          this.v(cx + c * r0, y0, cz + s * r0, c * nr, ny, s * nr, a * rm, vv); this.v(cx + c * r1, y1, cz + s * r1, c * nr, ny, s * nr, a * rm, vv + dl);
        }
        for (let i = 0; i < N; i++) { const q = base + i * 2; this.t(q, q + 2, q + 3); this.t(q, q + 3, q + 1); }
      }
      vv += dl;
    }
    return this;
  }
  cyl(cx, cz, r, y0, y1, seg = 10, { cap = true, r1 = r } = {}) { return this.lathe(cx, cz, cap ? [[r, y0], [r1, y1], [0, y1]] : [[r, y0], [r1, y1]], seg); }
  // a bar between two points (square section)
  bar(a, b, w, h = w) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d); if (l < 1e-6) return this;
    const t = d.map((q) => q / l), up = Math.abs(t[1]) > .95 ? [1, 0, 0] : [0, 1, 0];
    let s = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]]; const sl = Math.hypot(...s); s = s.map((q) => q / sl);
    const n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]];
    const P = (o, i, j) => [o[0] + s[0] * i * w / 2 + n[0] * j * h / 2, o[1] + s[1] * i * w / 2 + n[1] * j * h / 2, o[2] + s[2] * i * w / 2 + n[2] * j * h / 2];
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const [i, j] = c[k], [p, q] = c[(k + 1) % 4]; this.quad(P(b, i, j), P(b, p, q), P(a, p, q), P(a, i, j)); }
    this.quad(P(b, -1, 1), P(b, 1, 1), P(b, 1, -1), P(b, -1, -1)); this.quad(P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1));
    return this;
  }
  // moulding: profile [[out, y], ...] (bottom to top) carried along a path of [x, z]; outside = right of travel reversed
  sweep(path, prof, { closed = false, ends = true } = {}) {
    const n = path.length, off = [];
    const nrm = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    for (let k = 0; k < n; k++) {
      const p = path[k], a = k > 0 ? path[k - 1] : closed ? path[n - 1] : null, b = k < n - 1 ? path[k + 1] : closed ? path[0] : null;
      const n0 = a ? nrm(a, p) : nrm(p, b), n1 = b ? nrm(p, b) : n0; let m = [n0[0] + n1[0], n0[1] + n1[1]]; const l = Math.hypot(...m) || 1; m = [m[0] / l, m[1] / l];
      const c = Math.max(.35, m[0] * n0[0] + m[1] * n0[1]); off.push([m[0] / c, m[1] / c]);
    }
    let u = 0;
    for (let k = 0; k < (closed ? n : n - 1); k++) {
      const j = (k + 1) % n, p = path[k], q = path[j], w = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let i = 0; i < prof.length - 1; i++) {
        const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
        this.quad([p[0] + off[k][0] * o0, y0, p[1] + off[k][1] * o0], [q[0] + off[j][0] * o0, y0, q[1] + off[j][1] * o0], [q[0] + off[j][0] * o1, y1, q[1] + off[j][1] * o1], [p[0] + off[k][0] * o1, y1, p[1] + off[k][1] * o1], { u0: u });
      }
      u += w;
    }
    if (!closed && ends) for (const [k, rev] of [[0, false], [n - 1, true]]) {
      const P = prof.map(([o, y]) => [path[k][0] + off[k][0] * o, y, path[k][1] + off[k][1] * o]); P.push([path[k][0], prof[prof.length - 1][1], path[k][1]], [path[k][0], prof[0][1], path[k][1]]);
      this.poly(rev ? P.reverse() : P, { convex: false });
    }
    return this;
  }
  // wall panel in the local x-y plane at z = 0 facing +z, with openings: [{ x0, x1, y0, y1, arch }] cut out and lined to `depth`
  panel(x0, x1, y0, y1, holes = [], { depth = .25, reveal, z = 0, seg = 10 } = {}) {
    const hs = [...holes].sort((a, b) => a.x0 - b.x0); let x = x0;
    const Q = (a, b, c, d) => { if (b - a > 1e-4 && d - c > 1e-4) this.quad([a, c, z], [b, c, z], [b, d, z], [a, d, z], { u0: a, v0: c }); };
    // holes that share the same x range are stacked
    const cols = []; for (const h of hs) { const g = cols.find((q) => Math.abs(q.x0 - h.x0) < .02 && Math.abs(q.x1 - h.x1) < .02); if (g) g.list.push(h); else cols.push({ x0: h.x0, x1: h.x1, list: [h] }); }
    for (const c of cols) {
      Q(x, c.x0, y0, y1); let y = y0;
      for (const h of c.list.sort((a, b) => a.y0 - b.y0)) {
        Q(c.x0, c.x1, y, h.y0); const pts = archPts(h, seg);
        if (h.arch) { // spandrels above the springing line
          const ys = h.y1 - archRise(h), top = h.y1 + .02, L2 = pts.filter((p) => p[1] >= ys - 1e-6);
          for (let k = 0; k < L2.length - 1; k++) { const p = L2[k], q = L2[k + 1]; this.quad([p[0], p[1], z], [q[0], q[1], z], [q[0], top, z], [p[0], top, z], { n: [0, 0, 1], uv: [[p[0], p[1]], [q[0], q[1]], [q[0], top], [p[0], top]] }); }
          y = top;
        } else y = h.y1;
        const s = { ...this.s }; if (reveal) this.set(reveal);
        for (let k = 0; k < pts.length - 1; k++) { const p = pts[k], q = pts[k + 1]; this.quad([q[0], q[1], z], [p[0], p[1], z], [p[0], p[1], z - (h.depth ?? depth)], [q[0], q[1], z - (h.depth ?? depth)], { ao0: 235, ao1: 150 }); }
        if (!h.open) this.quad([h.x0, h.y0, z], [h.x1, h.y0, z], [h.x1, h.y0, z - (h.depth ?? depth)], [h.x0, h.y0, z - (h.depth ?? depth)]);
        Object.assign(this.s, s);
      }
      Q(c.x0, c.x1, y, y1); x = c.x1;
    }
    Q(x, x1, y0, y1);
    return this;
  }
  // flat fill of an opening (glass, door leaf) at depth dz
  fill(h, dz, { u0 = 0, seg = 10, uv } = {}) {
    const p = archPts(h, seg).map((q) => [q[0], q[1], dz]).reverse();        // ccw from +z
    const q = p.filter((a, k) => k === 0 || Math.hypot(a[0] - p[k - 1][0], a[1] - p[k - 1][1]) > 1e-4);
    const i = this.n, w = h.x1 - h.x0, hh = h.y1 - h.y0;
    q.forEach((a) => this.v(a[0], a[1], a[2], 0, 0, 1, uv ? (a[0] - h.x0) / w : a[0] + u0, uv ? (a[1] - h.y0) / hh : a[1]));
    for (let k = 1; k < q.length - 1; k++) this.t(i, i + k, i + k + 1);
    return this;
  }
  get tris() { return this.m / 3; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, this.n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, this.n * 2), 2));
    g.setAttribute('tint', new THREE.BufferAttribute(this.col.slice(0, this.n * 4), 4, true));
    g.setAttribute('aux', new THREE.BufferAttribute(this.aux.slice(0, this.n * 4), 4, false));
    g.setIndex(new THREE.BufferAttribute(this.n < 65536 ? new Uint16Array(this.idx.subarray(0, this.m)) : this.idx.slice(0, this.m), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// rise of an arch over its opening: 'round' (half circle), 'pointed' (gothic) or a number of metres (segmental)
export function archRise(h) {
  const w = h.x1 - h.x0;
  return h.arch === 'round' ? w / 2 : h.arch === 'pointed' ? w * .92 : typeof h.arch === 'number' ? h.arch : 0;
}
// outline of an opening from its lower left corner over the top to the lower right corner
export function archPts(h, seg = 10) {
  const { x0, x1, y0, y1 } = h, w = x1 - x0, cx = (x0 + x1) / 2, r = archRise(h), ys = y1 - r, out = [[x0, y0], [x0, ys]];
  if (h.arch === 'pointed') {
    const R = (w * w / 4 + r * r) / w, k = seg >> 1, a1 = Math.asin(r / R);                    // two circles centred on the springing line
    for (let i = 1; i <= k; i++) { const a = a1 * i / k; out.push([x0 + R - Math.cos(a) * R, ys + Math.sin(a) * R]); }
    for (let i = k - 1; i >= 0; i--) { const a = a1 * i / k; out.push([x1 - R + Math.cos(a) * R, ys + Math.sin(a) * R]); }
  } else if (r > 0) {
    const R = (w * w / 4 + r * r) / (2 * r), a1 = Math.asin(Math.min(1, w / 2 / R)), big = r > w / 2 - 1e-6;
    const A = big ? Math.PI / 2 : a1;
    for (let i = 1; i < seg; i++) { const a = -A + 2 * A * i / seg; out.push([cx + Math.sin(a) * R, y1 - R + Math.cos(a) * R]); }
    out.push([x1, ys]);
  } else out.push([x1, ys]);
  out.push([x1, y0]);
  return out;
}
