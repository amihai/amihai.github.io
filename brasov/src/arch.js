import { L, archPts } from './geo.js';
import { TAU } from './util.js';

// Architectural vocabulary shared by the monuments. Facade frames: x to the right, y up, z towards the viewer.
export function side(b, p, q, y, fn) { const dx = q[0] - p[0], dz = q[1] - p[1]; b.push(p[0], y, p[1], Math.atan2(dz, dx)); fn(Math.hypot(dx, dz)); b.pop(); }
export const STONE = '#ffffff';

export function ringFlat(b, cx, cy, r, w, z, seg = 10, a0 = 0, a1 = TAU, edge = true) {
  for (let i = 0; i < seg; i++) {
    const a = a0 + (a1 - a0) * i / seg, c = a0 + (a1 - a0) * (i + 1) / seg, P = (t, q, d = z) => [cx + Math.cos(t) * q, cy + Math.sin(t) * q, d]; b.quad(P(a, r - w), P(a, r), P(c, r), P(c, r - w), { n: [0, 0, 1] });
    if (edge) { b.quad(P(a, r), P(a, r, z - w), P(c, r, z - w), P(c, r)); b.quad(P(c, r - w), P(c, r - w, z - w), P(a, r - w, z - w), P(a, r - w)); }
  }
}
// pointed or round window with recessed orders, mullions, tracery and leaded glass; returns the hole for panel()
export function traceryWindow(b, xc, y0, y1, w, { lights = 2, depth = .5, order = .28, stone = STONE, layer = L.ASHLAR, glow = 1, arch = 'pointed', flood } = {}) {
  const A = { x0: xc - w / 2 - order, x1: xc + w / 2 + order, y0: y0 - .1, y1: y1 + order * 1.1, arch, depth: depth * .5 }, B = { x0: xc - w / 2, x1: xc + w / 2, y0, y1, arch, depth: depth * .5 }, zb = -depth;
  b.mat(layer, stone, .2, flood); b.push(0, 0, -depth * .5); b.panel(A.x0, A.x1, A.y0, A.y1, [B], { depth: depth * .5 }); b.pop();
  b.set({ seed: (xc * .137 + y0 * .31) % 1 }); b.mat(L.LEAD, '#ffffff', 0, glow); b.fill(B, zb + .02, { u0: 0 }); b.mat(layer, stone, 0, flood ?? 0);
  const rise = arch === 'pointed' ? w * .92 : w / 2, ys = y1 - rise, bw = .10, z0 = zb + .03, z1 = zb + .20, lw = w / lights;
  for (let i = 1; i < lights; i++) b.box(xc - w / 2 + lw * i - bw / 2, y0, z0, xc - w / 2 + lw * i + bw / 2, ys + (i * 2 === lights ? rise * .30 : 0), z1, { skip: 'zyY' });
  for (let i = 0; i < lights; i++) ringFlat(b, xc - w / 2 + lw * (i + .5), ys, lw / 2 + bw / 2, bw, z1, 7, 0, Math.PI);
  ringFlat(b, xc, ys + rise * .46, Math.min(w * .27, rise * .34), bw, z1, 12); if (lights > 2) for (const s of [-1, 1]) ringFlat(b, xc + s * w * .26, ys + lw * .62, lw * .36, bw * .8, z1, 9);
  const pts = archPts(B, 10); for (let k = 1; k < pts.length - 2; k++) { const p = pts[k], q = pts[k + 1], c = [xc, ys], S = (v, f) => [c[0] + (v[0] - c[0]) * f, c[1] + (v[1] - c[1]) * f, z1]; b.quad(S(q, .93), S(p, .93), [p[0], p[1], z1], [q[0], q[1], z1], { n: [0, 0, 1] }); }
  for (let y = y0 + 1.3; y < ys; y += 1.5) b.box(xc - w / 2, y, z0, xc + w / 2, y + .035, z0 + .05, { skip: 'z' });
  b.set({ flood: flood ?? 0 }); return A;
}
// stepped buttress: profile [[depth, y], ...] from the foot upwards; slopes hold snow
export function buttress(b, x, w, prof, { layer = L.ASHLAR, stone = STONE } = {}) {
  const f = b.s.flood / 255;
  for (let k = 0; k < prof.length - 1; k++) { const [d0, y0] = prof[k], [d1, y1] = prof[k + 1]; b.mat(layer, stone, d0 > d1 + .02 ? 1 : 0, f); b.quad([x - w / 2, y0, d0], [x + w / 2, y0, d0], [x + w / 2, y1, d1], [x - w / 2, y1, d1], { u0: x, v0: y0 }); }
  b.mat(layer, stone, 0, f);
  const P = (sx) => { for (let k = 0; k < prof.length - 1; k++) { const [d0, y0] = prof[k], [d1, y1] = prof[k + 1]; if (y1 - y0 < 1e-3) continue; sx > 0 ? b.quad([x + w / 2, y0, d0], [x + w / 2, y0, -.05], [x + w / 2, y1, -.05], [x + w / 2, y1, d1], { u0: 0, v0: y0 }) : b.quad([x - w / 2, y0, -.05], [x - w / 2, y0, d0], [x - w / 2, y1, d1], [x - w / 2, y1, -.05], { u0: 0, v0: y0 }); } }; P(1); P(-1);
}
export function pinnacle(b, x, y, z, s, h, { layer = L.ASHLAR, stone = STONE, crockets = 4 } = {}) {
  const f = b.s.flood / 255; b.mat(layer, stone, .3, f); b.box(x - s / 2, y, z - s / 2, x + s / 2, y + h * .34, z + s / 2, { skip: 'yY' }); const t = s * .66;
  for (const [ax, az] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const g = y + h * .30; b.push(x, 0, z, Math.atan2(-ax, az)); b.poly([[-s / 2, g, s / 2 + .04], [s / 2, g, s / 2 + .04], [0, g + s * .8, s / 2 + .04]]); b.pop(); }
  b.push(x, 0, z); b.lathe(0, 0, [[t * .86, y + h * .34], [.05, y + h * .92]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + TAU, flat: true });
  for (let k = 0; k < crockets; k++) { const v = (k + .6) / (crockets + .4), r = t * .62 * (1 - v) + .05, yy = y + h * (.34 + .58 * v); for (let q = 0; q < 4; q++) { const a = Math.PI / 4 + q * Math.PI / 2; b.cbox(Math.cos(a) * r * 1.38, yy, Math.sin(a) * r * 1.38, .12, .13, .12, { skip: 'y' }); } }
  b.cbox(0, y + h * .90, 0, .20, .16, .20); b.lathe(0, 0, [[0, y + h * .97], [.09, y + h * .985], [0, y + h * 1.03]], 5); b.pop();
}
// a console and its gothic canopy; the figures are left out on purpose
export function niche(b, x, y, z, { h = 1.7 } = {}) {
  const f = b.s.flood / 255; b.mat(L.ASHLAR, STONE, .3, f); b.push(x, y, z); b.lathe(0, 0, [[.10, -.7], [.30, -.25], [.38, 0], [0, 0]], 6, { flat: true });
  b.mat(L.ASHLAR, STONE, .6, f); b.push(0, h + .28, 0); b.cbox(0, 0, 0, .78, .34, .62, { skip: 'y' }); for (const a of [-.24, 0, .24]) b.poly([[a - .13, .34, .31], [a + .13, .34, .31], [a, .72, .31]]); b.lathe(0, 0, [[.36, .34], [.03, 1.15]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + TAU, flat: true }); b.pop(); b.pop();
}
// parapet of pierced quatrefoils along local x, standing at height y
export function parapet(b, l, y, h, { layer = L.ASHLAR, stone = STONE, t = .22, pitch, z = 0 } = {}) {
  const f = b.s.flood / 255; b.mat(layer, stone, .2, f); b.box(0, y, z - t, l, y + h * .16, z + .06, { skip: 'z' }); b.box(0, y + h * .84, z - t - .04, l, y + h, z + .10, { top: 1 }); const p = pitch || h * .74, n = Math.max(1, Math.round(l / p)), q = l / n, r = Math.min(q, h * .68) / 2;
  for (let i = 0; i < n; i++) { const cx = q * (i + .5), cy = y + h * .5; ringFlat(b, cx, cy, r, r * .26, z, 8, 0, TAU, false); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) b.quad([cx + dx * r * .5 - .04, cy + dy * r * .5 - .04, z], [cx + dx * r * .5 + .04, cy + dy * r * .5 - .04, z], [cx + dx * r * .5 + .04, cy + dy * r * .5 + .04, z], [cx + dx * r * .5 - .04, cy + dy * r * .5 + .04, z]); b.quad([q * i, y + h * .16, z], [q * i + q * .10, y + h * .16, z], [q * i + q * .10, y + h * .84, z], [q * i, y + h * .84, z]); b.quad([q * (i + .9), y + h * .16, z], [q * (i + 1), y + h * .16, z], [q * (i + 1), y + h * .84, z], [q * (i + .9), y + h * .84, z]); }
  b.mat(L.METAL, '#1c1a18', 0, 0); b.quad([0, y + h * .16, z - t * .8], [l, y + h * .16, z - t * .8], [l, y + h * .84, z - t * .8], [0, y + h * .84, z - t * .8]);
}
export function crenels(b, l, y, { w = 1.0, gap = .7, h = .8, t = .6, layer = L.OLD, color = '#fff', cap = true } = {}) {
  const f = b.s.flood / 255, n = Math.max(1, Math.round((l + gap) / (w + gap))), q = (l - (n - 1) * gap) / n;
  for (let i = 0; i < n; i++) { const x = i * (q + gap); b.mat(layer, color, .2, f); b.box(x, y, -t, x + q, y + h, 0, { skip: 'y' }); if (cap) { b.mat(L.ROOF, '#fff', .9, f); b.quad([x - .06, y + h + .02, .12], [x + q + .06, y + h + .02, .12], [x + q + .06, y + h + .30, -t - .1], [x - .06, y + h + .30, -t - .1]); b.mat(L.PLASTER, '#a08f80', 0, f); b.quad([x - .06, y + h - .05, .12], [x + q + .06, y + h - .05, .12], [x + q + .06, y + h + .02, .12], [x - .06, y + h + .02, .12]); } }
}
export function cornice(b, path, y, { out = .35, h = .5, layer = L.PLASTER, color = '#ece6d8', closed = false, snow = .8 } = {}) {
  const f = b.s.flood / 255; b.mat(layer, color, snow, f); b.sweep(path, [[0, y], [out * .25, y + h * .10], [out * .25, y + h * .28], [out * .55, y + h * .48], [out * .55, y + h * .58], [out, y + h * .80], [out, y + h], [0, y + h * 1.06]], { closed });
}
// cross on a ball, weather vane
export function finial(b, x, y, z, { h = 2.2, gold = '#c9973c', cross = true, r = .22, vane = false } = {}) {
  const f = b.s.flood / 255; b.mat(L.METAL, '#2b2925', 0, f); b.cyl(x, z, .05, y, y + h, 5); b.mat(L.METAL, gold, 0, f); b.push(x, y + h * .30, z); b.lathe(0, 0, [[0, -r], [r * .7, -r * .7], [r, 0], [r * .7, r * .7], [0, r]], 9); b.pop();
  b.mat(L.METAL, cross ? gold : '#2b2925', 0, f); if (cross) { b.push(x, y + h * .62, z, .3); b.cbox(0, -.05, 0, h * .34, .09, .07); b.cbox(0, 0, 0, .09, h * .42, .07); b.cbox(0, h * .18, 0, h * .2, .07, .06); b.pop(); } if (vane) { b.push(x, y + h * .86, z, .8); b.cbox(.28, 0, 0, .5, .24, .03); b.pop(); }
}
// row of identical arches on piers (local x), open through: returns nothing, draws front, soffits and piers
export function arcade(b, x0, x1, y0, y1, n, { pier = .5, depth = .6, layer = L.PLASTER, color = '#fff', arch = 'round', trim } = {}) {
  const q = (x1 - x0) / n, holes = []; for (let i = 0; i < n; i++) holes.push({ x0: x0 + q * i + pier / 2, x1: x0 + q * (i + 1) - pier / 2, y0, y1: y0 + (y1 - y0) * .9, arch, depth, open: false }); b.mat(layer, color, 0, b.s.flood / 255); b.panel(x0, x1, y0, y1, holes, { depth, reveal: trim ? { color: trim } : undefined }); return holes;
}
