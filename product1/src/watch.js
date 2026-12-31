import * as THREE from 'three';
import { Bag, TAU, DEG, area, bar, circle, common, cut, disc, half, join, moved, place, planar, ringLoop, slab, trace, turned } from './form.js';
import { DIAL, EDITIONS, dateSheet, sapphire, watchMaterials } from './finish.js';

// The outside of the Meridian A1, in millimetres: 39 across, 11.2 thick, 48 from lug to lug, 20 between the lugs.
// The dial looks toward +z, 12 o'clock is +y, the crown +x. Geometry is made once and shared by the three editions.
const { sin, cos, hypot, sqrt, abs, max, min, PI } = Math, smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const CASE = 19.5, LUG = 24, BAR = [22.1, -3.9];
const M4 = (x, y, z, a = 0) => new THREE.Matrix4().makeRotationZ(a).setPosition(x, y, z), flipUV = (g) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getY(i), u.getX(i)); return g; };

let G = null;
function geometry() {
  if (G) return G; G = {};
  // the case: a drum whose side runs on into four horns that bend down toward the wrist
  const horn = common(1.7, half(-1, 0, -10.15), half(11.9, 2.35, 17.32), half(0, 1, LUG)), plan = join(1.7, circle(0, 0, CASE), (x, y) => horn(abs(x), abs(y)));
  const q = (x, y) => max(0, (hypot(x, y) - 18.5) / 6.6), ring = cut(0, plan, circle(0, 0, 17.3)), body = slab(trace(ring, 26, 0.16), -3.2, 2.4, { bevel: 0.38, foot: 0.3, field: ring, step: 0.3, up: (x, y) => -4.1 * q(x, y) ** 2, low: (x, y) => -2.1 * q(x, y) ** 2 });
  flipUV(body.face); G.body = body;
  G.bezel = turned([[19.12, 2.3], [19.12, 2.95], [18.2, 3.86]], { seg: 200 });
  G.bezelTop = planar(turned([[18.2, 3.86], [16.95, 4.3]], { seg: 200 }));
  G.bezelIn = turned([[16.95, 4.3], [16.5, 4.62], [16.28, 4.5], [16.28, 3.4]], { seg: 200 });
  G.crystal = turned([[16.28, 4.5], [16.05, 4.94], ...Array.from({ length: 13 }, (_, i) => { const r = 15.8 * (1 - i / 12); return [r, 5.6 - 0.56 * (r / 15.8) ** 2]; })], { seg: 160 });
  G.glassEdge = turned([[16.3, 3.5], [16.26, 4.52], [16.05, 4.95]], { seg: 160 });
  // the numbered slope around the dial; u runs clockwise from 12, v outward
  G.ring = turned([[16.3, 4.15], [14.95, 1.72]], { seg: 180 }); { const u = G.ring.attributes.uv, R = 16.3, L = hypot(1.35, 2.43); for (let i = 0; i < u.count; i++) u.setXY(i, 0.25 - u.getX(i) / (TAU * R) + 1, 1 - u.getY(i) / L); }
  G.dial = slab([ringLoop(0, 0, DIAL, 160), box2(10.7, 0, 2.7, 2.1, 0.12)], 1.1, 1.6, { bevel: 0.04, under: false });
  G.frame = slab([box2(10.7, 0, 3.5, 2.9, 0.3, false), box2(10.7, 0, 2.7, 2.1, 0.12)], 1.58, 1.84, { bevel: 0.16, under: false });
  G.date = new THREE.PlaneGeometry(2.72, 2.12).translate(10.7, 0, 1.22);
  // applied markers, cut like stones: broad facets left and right, lume inlaid between them
  const marker = slab([box2(0, 0, 0.98, 3.1, 0.06, false)], 0, 0.52, { bevel: 0.24, under: false }), glow = moved(new THREE.PlaneGeometry(0.36, 2.44), 0, 0, 0.523), at = (k, off = 0) => { const a = (-k / 12) * TAU; return M4(-sin(a) * 12.15 + cos(a) * off, cos(a) * 12.15 + sin(a) * off, 1.6, a); };
  const spot = moved(new THREE.PlaneGeometry(7.4, 10.4), 0, 0, 0.012); G.spots = [];
  G.marks = []; G.marksGlow = []; for (let k = 0; k < 12; k++) { if (k === 3) continue; for (const o of k ? [0] : [-0.68, 0.68]) { G.marks.push(place(marker, at(k, o))); G.marksGlow.push(glow.clone().applyMatrix4(at(k, o))); G.spots.push(spot.clone().applyMatrix4(at(k, o))); } }
  G.logo = letters('AEVUM', 1.62, 0.27).map((l) => place(l, M4(0, 6.35, 1.6)));
  // hands: two facets that meet the lume in the middle
  const hand = (len, w, tail) => slab([[[-w * 0.36, -tail], [w * 0.36, -tail], [w * 0.5, 0.4], [w * 0.5, len - 1.15], [0, len], [-w * 0.5, len - 1.15], [-w * 0.5, 0.4]]], 0, 0.3, { bevel: 0.27, crease: 0.2 }), strip = (a, b, w) => slab([[[-w, a], [w, a], [w, b - 0.5], [0, b], [-w, b - 0.5]]], 0.29, 0.312, { bevel: 0, under: false }).face;
  G.hour = hand(9.1, 1.24, 2.4); G.hourGlow = strip(1.9, 7.7, 0.24); G.minute = hand(13.7, 1.06, 2.8); G.minuteGlow = strip(2.2, 12.2, 0.2);
  G.second = slab(trace(join(0.3, bar([0, -4.9], [0, 14.25], 0.1, 0.055), bar([0, -4.9], [0, -2.2], 0.24, 0.13), circle(0, 0, 0.62), circle(0, 10.6, 0.44)), [-1, -5.6, 1, 14.6], 0.07), 0, 0.14, { bevel: 0.03 });
  G.secondGlow = disc(0.31, 0.144, { seg: 32 }).translate(0, 10.6, 0); G.cap = turned([[0.62, 0], [0.62, 0.3], [0.45, 0.44], [0, 0.5]], { seg: 48 });
  // crown: a fluted grip close to the case
  const prof = [[1.9, 0], [3.05, 0], [3.4, 0.36], [3.4, 2.75], [3.05, 3.15], [2.55, 3.32], [2.3, 3.24], [0, 3.36]], X = new THREE.Matrix4().makeRotationY(PI / 2).setPosition(CASE + 0.2, 0, -0.4);
  G.crown = turned(prof, { seg: 260, crease: 0.4, flute: (a, e) => (prof[e][0] > 3.3 ? -0.2 * max(0, cos(a * 26)) ** 2 : 0) }).applyMatrix4(X); G.tube = turned([[1.95, -0.8], [1.95, 0.1]], { seg: 48 }).applyMatrix4(X);
  G.crownLogo = letters('A', 2.0, 0.34).map((l) => place(l, new THREE.Matrix4().makeRotationZ(PI / 2).premultiply(new THREE.Matrix4().makeRotationY(PI / 2)).setPosition(CASE + 3.5, 0, -0.4)));
  // underside: a screwed back with six slots around a sapphire window
  G.back = turned([[12.9, -5.2], [13.15, -5.6], [15.3, -5.6], [16.7, -4.85], [17.35, -4.0], [17.35, -3.0]], { seg: 160 }); G.backGlass = disc(13.0, -5.36, { dir: -1 });
  return G;
}
// a rectangle as a loop: a hole unless told otherwise
function box2(x, y, w, h, r = 0, hole = true) { const L = []; for (const [sx, sy, a] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let k = 0; k <= 5; k++) { const t = (a + k * 18) * DEG; L.push([x + sx * (w / 2 - r) + cos(t) * r, y + sy * (h / 2 - r) + sin(t) * r]); } return hole === area(L) < 0 ? L : L.reverse(); }
// the name in polished letters, drawn with strokes of one width
function letters(word, h, w) {
  const t = w / 2, F = { A: [0.98, (W) => join(0, bar([t, t], [W / 2, h - t], t), bar([W / 2, h - t], [W - t, t], t), bar([W * 0.25, h * 0.32], [W * 0.75, h * 0.32], t * 0.85))], E: [0.74, (W) => join(0, bar([t, t], [t, h - t], t), ...[t, h / 2, h - t].map((y, i) => bar([t, y], [W - t * (i === 1 ? 1.7 : 1), y], t * (i === 1 ? 0.85 : 1))))], V: [0.98, (W) => join(0, bar([t, h - t], [W / 2, t], t), bar([W / 2, t], [W - t, h - t], t))], U: [0.86, (W) => { const r = W / 2 - t; return join(0, bar([t, r + t], [t, h - t], t), bar([W - t, r + t], [W - t, h - t], t), (x, y) => (y > r + t ? 1 : abs(hypot(x - W / 2, y - r - t) - r) - t)); }], M: [1.1, (W) => join(0, bar([t, t], [t, h - t], t), bar([W - t, t], [W - t, h - t], t), bar([t, h - t], [W / 2, h * 0.3], t * 0.9), bar([W / 2, h * 0.3], [W - t, h - t], t * 0.9))] };
  const gap = h * 0.34, W = [...word].map((c) => F[c][0] * h), all = W.reduce((a, b) => a + b, 0) + gap * (word.length - 1); let x = -all / 2;
  return [...word].map((c, i) => { const s = slab(trace(F[c][1](W[i]), [-0.2, -0.2, W[i] + 0.2, h + 0.2], 0.06), 0, 0.15, { bevel: 0.05, under: false }), m = place(s, M4(x, -h / 2, 0)); x += W[i] + gap; return m; });
}

// ---------- strap: two bands that leave the lugs, go round a wrist and meet in a buckle. Their ends follow the round of the case
const HALF = [[16.6, -1.1], [19.8, -1.5], [22.8, -3.3], [25.7, -7.6], [27.7, -14.5], [27.2, -23.5], [23, -32.4], [14.4, -39.6], [5.5, -42.6]];
const paths = { short: new THREE.SplineCurve(HALF.map((p) => new THREE.Vector2(...p))), long: new THREE.SplineCurve([...HALF.map(([y, z]) => new THREE.Vector2(-y, z)), ...[[1.5, -44.4], [9, -44.2], [16.1, -41.7], [21.6, -37.2], [25.4, -31.4]].map((p) => new THREE.Vector2(...p))]) };
function band(path, side, rubber) {
  const L = path.getLength(), n = Math.round(L / 0.8), top = { p: [], n: [], u: [], i: [] }, rim = { p: [], n: [], u: [], i: [] }, low = { p: [], n: [], u: [], i: [] }, tail = side < 0 ? 9 : 0, frame = [];
  const at = (s) => { const t = min(1, max(0, s / L)), c = path.getPointAt(t), d = path.getTangentAt(t); return { y: c.x, z: c.y, ny: side > 0 ? -d.y : d.y, nz: side > 0 ? d.x : -d.x, ty: d.x, tz: d.y }; };
  const width = (s) => { let w = 19.8 - 3.9 * smooth(5, L * (side > 0 ? 1 : 0.62), s); if (tail) { const e = (L - s) / (w / 2); if (e < 1) w *= sqrt(max(0.0009, e * (2 - e))); } return w; }, thick = (s) => 3.9 - 1.6 * smooth(4, 34, s);
  const put = (S, x, s, h, nx, nn, u, v) => { const f = at(s); S.p.push(x, f.y + f.ny * h, f.z + f.nz * h); const l = hypot(nx, nn) || 1; S.n.push(nx / l, (f.ny * nn) / l, (f.nz * nn) / l); S.u.push(u, v); }, grid = (S, cols) => { const k0 = S.k; for (let i = 0; i < n; i++) for (let j = 0; j < cols - 1; j++) { const a = k0 + i * cols + j, b = a + cols; S.i.push(a, a + 1, b + 1, a, b + 1, b); } };
  const start = (x) => sqrt((CASE + 0.12) ** 2 - x * x) - 16.6, slide = (s, x) => s + start(x) * (1 - smooth(0, 13, s)), C = 25;
  for (const S of [top, rim, low]) S.k = 0;
  for (let i = 0; i <= n; i++) {
    const s0 = (i / n) * L, w = width(s0), t = thick(s0), soft = rubber ? 0.55 : 0.75;
    for (let j = 0; j < C; j++) { const q = (j / (C - 1)) * 2 - 1, x = (q * (w - soft)) / 2, s = slide(s0, x), pad = rubber ? 0.12 * (1 - q ** 4) : 0.75 * (1 - q ** 2) ** 0.8 * smooth(2, 9, s0) * (1 - smooth(L * 0.4, L * 0.75, s0)), groove = rubber ? 0 : -0.16 * Math.exp(-(((abs(x) - w / 2 + 1.75) / 0.42) ** 2)); put(top, x, s, t / 2 + pad + groove, q * (rubber ? 0.06 : 0.32), 1, x, s0); }
    for (const e of [-1, 1]) for (let j = 0; j <= 4; j++) { const a = ((j / 4) * 2 - 1) * (PI / 2), x = e * (w / 2 - soft / 2 + (soft / 2) * cos(a)), s = slide(s0, x); put(rim, x, s, (t / 2) * sin(a), e * cos(a), sin(a), e * j, s0); }
    for (const q of [-1, 0, 1]) { const x = (q * (w - soft)) / 2; put(low, x, slide(s0, x), -t / 2, 0, -1, x, s0); }
  }
  grid(top, C); { for (let i = 0; i < n; i++) for (const o of [0, 5]) for (let j = 0; j < 4; j++) { const a = i * 10 + o + j, b = a + 10; rim.i.push(a, a + 1, b + 1, a, b + 1, b); } } grid(low, 3);
  const make = (S) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(S.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(S.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(S.u, 2)); g.setIndex(S.i); outward(g); return g; };
  return { L, at, width, thick, slide, top: make(top), rim: make(rim), low: make(low) };
}
function outward(g) { const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, [a, b, c, m] = [0, 1, 2, 3].map(() => new THREE.Vector3()); for (let i = 0; i < ix.length; i += 3) { a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]); m.fromBufferAttribute(n, ix[i]).add(new THREE.Vector3().fromBufferAttribute(n, ix[i + 1])).add(new THREE.Vector3().fromBufferAttribute(n, ix[i + 2])); if (b.sub(a).cross(c.sub(a)).dot(m) < 0) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]]; } }
const frameAt = (B, s, h = 0) => { const f = B.at(s), x = new THREE.Vector3(1, 0, 0), n = new THREE.Vector3(0, f.ny, f.nz), t = new THREE.Vector3().crossVectors(n, x); return new THREE.Matrix4().makeBasis(x, t, n).setPosition(0, f.y + f.ny * h, f.z + f.nz * h); };

const strapGeo = {};
function strap(kind) {
  if (strapGeo[kind]) return strapGeo[kind]; const rubber = kind === 'rubber', A = band(paths.short, 1, rubber), B = band(paths.long, -1, rubber), S = (strapGeo[kind] = { A, B, thread: [], holes: [] });
  if (!rubber) for (const [b, to] of [[A, A.L - 3], [B, B.L - 11]]) { const st = new THREE.CapsuleGeometry(0.17, 1.75, 3, 8); for (let s = 5; s < to; s += 2.75) for (const e of [-1, 1]) { const x = e * (b.width(s) / 2 - 1.75); S.thread.push(st.clone().applyMatrix4(frameAt(b, b.slide(s, x), b.thick(s) / 2 + 0.06).multiply(new THREE.Matrix4().makeTranslation(x, 0, 0)))); } }
  for (let k = 0; k < 7; k++) S.holes.push(new THREE.CircleGeometry(0.85, 20).applyMatrix4(frameAt(B, B.L - 47 + k * 6.2, B.thick(60) / 2 + 0.03)));
  // buckle and keepers sit where the two bands meet
  const m = frameAt(A, A.L - 0.5, 1.6), loop = (w, h, d) => slab([box2(0, 0, w, h, 1.3, false), box2(0, 0, w - 1.7, h - 1.7, 0.7)], -d / 2, d / 2, { bevel: 0.25, foot: 0.25 }), up = new THREE.Matrix4().makeRotationX(PI / 2);
  S.buckle = [place(slab([box2(0, -5.2, 20.6, 12.4, 2.6, false), box2(0, -5.2, 16.9, 8.6, 1.2)], -0.95, 0.95, { bevel: 0.42, foot: 0.3 }), m), place(slab([box2(0, -4.6, 1.5, 11.8, 0.6, false)], 1.1, 1.9, { bevel: 0.25 }), m)];
  S.keepers = [7.5, 15].map((d) => place(loop(17.9, 7.0, 4.6), frameAt(A, A.L - d, 1.15).multiply(up)));
  return S;
}

export class Watch {
  // parts: 'all', or 'head' for the watch without its strap and with an open back
  constructor(maps, edition, parts = 'all') {
    const g = geometry(), E = (this.edition = EDITIONS[edition]), M = (this.M = watchMaterials(maps, E)); this.key = edition; this.root = new THREE.Group(); this.root.name = `watch ${edition}`;
    const B = new Bag(); B.solid(g.body, M.brushed, M.polished, M.brushed).add(M.polished, g.bezel, g.bezelIn, g.tube).add(M.sunray, g.bezelTop);
    B.solid(g.dial, M.dial, M.hole).solid(g.frame, M.applied, M.applied).add(M.ring, g.ring); for (const k of g.marks) B.solid(k, M.applied, M.applied); for (const k of g.logo) B.solid(k, M.logo, M.applied); B.add(M.lume, ...g.marksGlow).add(M.sunray, disc(16.2, 1.06, { dir: -1 }));
    B.build(this.root); const lit = (w, h, y, z) => { const o = new THREE.Mesh(moved(new THREE.PlaneGeometry(w, h), 0, y, z), M.glow); o.renderOrder = 2; return o; }; const spots = new Bag().add(M.glow, ...g.spots).build(new THREE.Group(), { cast: false, receive: false }); spots.children[0].renderOrder = 2; this.root.add(spots); this.lights = [spots];
    this.sheet = dateSheet(); const date = new THREE.Mesh(g.date, new THREE.MeshStandardMaterial({ map: this.sheet.tex, roughness: 0.7 })); date.receiveShadow = true; this.root.add(date);
    this.crown = new Bag().add(M.brushed, g.crown).solid(g.crownLogo[0], M.polished, M.polished).build(); this.root.add(this.crown);
    const hand = (z, ...f) => { const b = new Bag(); f.forEach((x) => x(b)); const h = b.build(); h.position.z = z; this.root.add(h); return h; };
    this.hHour = hand(2.0, (b) => b.solid(g.hour, M.applied, M.applied).add(M.lume, g.hourGlow)); this.hMinute = hand(2.45, (b) => b.solid(g.minute, M.applied, M.applied).add(M.lume, g.minuteGlow));
    this.hSecond = hand(2.92, (b) => b.solid(g.second, M.accent, M.accent).add(M.lume, g.secondGlow).add(M.applied, g.cap));
    for (const [h, w, l, y] of [[this.hHour, 6.5, 13, 4.8], [this.hMinute, 6, 17.5, 7.2]]) { const p = lit(w, l, y, 1.615 - h.position.z); h.add(p); this.lights.push(p); }
    const glass = sapphire(), front = new THREE.Mesh(g.crystal, glass); front.renderOrder = 5; const rim = new THREE.Mesh(g.glassEdge, new THREE.MeshPhysicalMaterial({ color: 0xdfe8ee, roughness: 0.12, transparent: true, opacity: 0.28, depthWrite: false })); rim.renderOrder = 4; this.root.add(front, rim); this.glass = [front, rim];
    if (parts === 'all') {
      new Bag().add(M.polished, g.back).add(M.hole, disc(13, -5.3, { dir: -1 })).build(this.root);
      const S = strap(E.strap); this.straps = [new THREE.Group(), new THREE.Group()]; const [a, b] = [new Bag(), new Bag()];
      a.add(M.strap, S.A.top).add(M.side, S.A.rim).add(M.lining, S.A.low); for (const k of S.keepers) a.solid(k, M.side, M.side); for (const k of S.buckle) a.solid(k, M.brushed, M.polished, M.polished); b.add(M.strap, S.B.top).add(M.side, S.B.rim).add(M.lining, S.B.low).add(M.hole, ...S.holes);
      if (S.thread.length) { const n = S.thread.length, k = Math.round((n * (S.A.L - 8)) / (S.A.L + S.B.L - 24)); a.add(M.thread, ...S.thread.slice(0, k - (k % 2))); b.add(M.thread, ...S.thread.slice(k - (k % 2))); }
      a.build(this.straps[0]); b.build(this.straps[1]); this.root.add(...this.straps);
    }
    this.day = 0; this.setTime(10 * 3600 + 9 * 60 + 36); this.setDate(new Date().getDate());
  }
  // seconds since midnight; the seconds hand makes eight small steps a second, as the movement lets it
  setTime(t, seconds = t) { const s = Math.floor((seconds % 60) * 8) / 8; this.hSecond.rotation.z = (-s / 60) * TAU; this.hMinute.rotation.z = (-(t % 3600) / 3600) * TAU; this.hHour.rotation.z = (-(t % 43200) / 43200) * TAU; }
  setDate(d) { if (d !== this.day) { this.day = d; this.sheet.show(d); } }
  setLume(v) { this.M.lume.emissiveIntensity = v; this.M.glow.color.setRGB(0.01 * v, 0.05 * v, 0.036 * v); for (const o of this.lights) o.visible = v > 0.01; }
}
export const strapOf = strap;
