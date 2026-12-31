import * as THREE from 'three';
import { Bag, DEG, TAU, area, bar, box, circle, common, cut, disc, grow, half, join, moved, planar, ringBar, ringLoop, slab, trace, turned } from './form.js';
import { AT, AXIS, PA, PIN, R, SPAN, SPRING, WHEEL, beat, escapeTeeth, pallet, spring, train } from './calibre.js';
import { engraving, movementMaterials } from './finish.js';

// Calibre A1, built from calibre.js. It lies with its back up: x right, y away, z toward the eye; z = 0 is the top of the main
// plate. Every wheel is a part of its own, so that the train really turns: the balance lets the lever go, the lever the escape
// wheel, and the escape wheel all the others.
const { cos, sin, hypot, PI } = Math, polar = (r, a, [x, y] = [0, 0]) => [x + r * cos(a), y + r * sin(a)], at = (p, z = 0, a = 0) => (o) => { o.position.set(p[0], p[1], z); o.rotation.z = a; return o; };

// without loose slivers that a cutter would have carried away
const whole = (L) => { const small = L.filter((l) => area(l) > 0 && area(l) < 12); return L.filter((l) => !small.includes(l)); };

// ---------- wheels
function toothed(n, m, { add = 1.12, ded = 1.35, thick = 0.95 } = {}) {               // a tooth at angle 0, pointed tips: watch wheels
  const r = (n * m) / 2, p = TAU / n, h = p * 0.25 * thick, L = [];
  for (let k = 0; k < n; k++) for (const [q, a] of [[-ded, -0.5 * p], [-ded, -1.35 * h], [-0.7, -1.12 * h], [0, -h], [0.55, -0.66 * h], [add * 0.92, -0.24 * h], [add, 0], [add * 0.92, 0.24 * h], [0.55, 0.66 * h], [0, h], [-0.7, 1.12 * h], [-ded, 1.35 * h]]) L.push(polar(r + q * m, k * p + a));
  return L;
}
const leaves = (n, m) => toothed(n, m, { add: 0.85, ded: 1.2, thick: 0.72 });
function wheel(loop, rim, { hub = 0.95, arm = 0.42, spokes = 5, z = [0, 0.15], bevel = 0.03, turn = 0 }) {
  const solid = join(0.7, circle(0, 0, hub), ...Array.from({ length: spokes }, (_, k) => bar([0, 0], polar(rim + 0.5, turn + (k / spokes) * TAU), arm * 0.62, arm * 0.45)), (x, y) => rim - hypot(x, y));
  return slab([loop, ...trace(solid, rim + 0.25, 0.09).filter((L) => area(L) < 0)], z[0], z[1], { bevel, foot: bevel });
}
const axle = (z0, z1, r = 0.15) => turned([[0, z0], [0.07, z0], [0.07, z0 + 0.22], [r, z0 + 0.26], [r, z1 - 0.26], [0.07, z1 - 0.22], [0.07, z1], [0, z1]], { seg: 20 });

export class Movement {
  constructor(maps) {
    const M = (this.M = movementMaterials(maps)), W = WHEEL; this.root = new THREE.Group(); this.root.name = 'calibre A1';
    const layer = (name) => { const g = new THREE.Group(); g.name = name; this.root.add(g); return g; }, put = (parent, bag, place) => { const g = bag.build(); place?.(g); parent.add(g); return g; };
    const L = (this.L = { plate: layer('plate'), train: layer('train'), balance: layer('balance'), bridges: layer('bridges'), cock: layer('cock'), rotor: layer('rotor'), back: layer('back') });

    // ---------- small parts that come again and again
    const jewel = (B, [x, y], z, r = 0.72, sink = 0.3) => B.add(M.polished, moved(turned([[r + sink, z], [r, z - 0.24], [r, z - 0.4]], { seg: 40 }), x, y)).add(M.ruby, moved(turned([[r, z - 0.26], [r * 0.62, z - 0.16], [r * 0.24, z - 0.2], [r * 0.2, z - 0.34]], { seg: 36, crease: 1.2 }), x, y)).add(M.steel, moved(turned([[r * 0.2, z - 0.4], [r * 0.2, z - 0.22], [0, z - 0.17]], { seg: 16 }), x, y));
    const head = (r) => slab(trace(cut(0, circle(0, 0, r), box(0, 0, 3 * r, r * 0.27)), r + 0.2, 0.05), -0.12, 0.16, { bevel: 0.055 });
    const screw = (B, [x, y], z, r = 0.88, turn = 0.6, mat = M.blued) => { const h = head(r), k = h.face.clone(); B.add(M.polished, moved(turned([[r + 0.3, z], [r + 0.1, z - 0.16], [r + 0.1, z - 0.3], [0, z - 0.3]], { seg: 40 }), x, y)); for (const g of [h.face, h.wall, h.edge]) B.add(mat, moved(g, x, y, z - 0.16, turn)); B.add(M.slot, moved(disc(r * 0.96, z - 0.27, { seg: 24 }), x, y)); k.dispose(); };
    const holes = (...list) => (f) => cut(0, f, ...list.map(([p, r]) => circle(p[0], p[1], r)));

    // ---------- main plate, pearled, with the bridge that holds the lever
    const plate = new Bag(), low = [AT.great, AT.third, AT.fourth, AT.escape, AT.lever, AT.balance], posts = { a: [[-11, -0.4], [0.6, 11.5]], b: [[10.6, 3.6], [6.9, 8.9], [9.6, -4.6], [-9.2, -5.2]], c: [[-6.7, -9.7], [6.7, -9.7]] };
    const P0 = holes(...low.map((p) => [p, 1.02]), [AT.barrel, 1.5], [[-11.9, 6.6], 0.9], [[12.7, -3], 0.8])(circle(0, 0, R));
    plate.solid(slab(trace(P0, R + 0.4, 0.16), -1, 0, { bevel: 0.16, foot: 0.16 }), M.perlage, M.polished, M.satin); for (const p of low) jewel(plate, p, 0); plate.add(M.brassEdge, moved(turned([[1.5, 0], [1.2, -0.3], [0.6, -0.3], [0.6, -0.6], [0, -0.6]], { seg: 40 }), ...AT.barrel));
    const fork = [[4.95, -7.75], [-1.95, -4.35]], lb = cut(0, join(0.7, bar(fork[0], AT.lever, 0.98, 0.72), bar(AT.lever, fork[1], 0.72, 0.98), circle(...AT.lever, 0.95)), circle(...AT.lever, 0.78), ...fork.map((p) => circle(...p, 0.82)));
    plate.solid(slab(trace(lb, [-4, -10, 7, -2], 0.1), 0.92, 1.36, { bevel: 0.1, foot: 0.05 }), M.satin, M.polished); jewel(plate, AT.lever, 1.36, 0.52, 0.26); for (const p of fork) { screw(plate, p, 1.36, 0.52, p[0]); plate.add(M.steel, moved(turned([[0.8, 0], [0.8, 0.92]], { seg: 32 }), ...p)); }
    put(L.plate, plate);
    // the steel ring that carries the movement in the case
    this.ring = put(L.plate, new Bag().add(M.satin, disc(17.2, 0.35, { inner: 14.9, seg: 160 })).add(M.polished, turned([[14.9, 0.35], [14.7, 0.15], [14.7, -1]], { seg: 160 }), turned([[17.2, -1], [17.2, 0.35]], { seg: 160 })));

    // ---------- going train
    const w = (name, bag) => put(L.train, bag, at(AT[name])), T = (this.T = {});
    const B1 = new Bag().solid(slab([toothed(78, 0.14), ringLoop(0, 0, 4.6, 90, true)], 0.2, 0.62, { bevel: 0.05, foot: 0.05 }), M.brass, M.brassEdge).add(M.sunrayGold, disc(4.72, 1.25, { inner: 1.2 })).add(M.brassEdge, turned([[5.02, 0.62], [5.02, 1.12], [4.72, 1.25]], { seg: 120 }), turned([[1.2, 1.25], [1.1, 1.1], [0.8, 1.1], [0.8, 1.6]], { seg: 40 })).add(M.steel, turned([[0.8, 1.1], [0.8, 1.9], [0, 1.9]], { seg: 32 })).add(M.dark, moved(box2d(1.5, 0.42, 1.262), 3.1, 0), moved(box2d(1.5, 0.42, 1.262), -3.1, 0)); T.barrel = w('barrel', B1);
    const wheelOf = (name, z, rim, leaf, zp, top, o = {}) => { const q = W[name], b = new Bag().solid(wheel(toothed(q.n, q.m), rim, { z, ...o }), M.brass, M.brassEdge).solid(slab([leaves(q.leaf, q.lm)], zp[0], zp[1], { bevel: 0.03, foot: 0.03 }), M.steel, M.steel).add(M.steel, axle(-0.3, top)); T[name] = w(name, b); };
    wheelOf('great', [1.72, 1.9], 3.3, 13, [0.3, 0.76], 2.95, { arm: 0.6, hub: 1.15 }); wheelOf('third', [0.95, 1.1], 3.18, 10, [1.6, 2.02], 2.95, { turn: 0.3 }); wheelOf('fourth', [1.4, 1.55], 3.24, 10, [0.84, 1.24], 2.95, { arm: 0.38, turn: 0.1 });
    T.escape = w('escape', new Bag().solid(slab([escapeTeeth(), ...trace(join(0.45, circle(0, 0, 0.62), ...[0, 1, 2, 3].map((k) => bar([0, 0], polar(2.1, k * PI / 2 + 0.4), 0.2, 0.17)), (x, y) => 1.6 - hypot(x, y)), 1.8, 0.07).filter((l) => area(l) < 0)], 0.52, 0.68, { bevel: 0.025, foot: 0.025 }), M.steel, M.polished).solid(slab([leaves(W.escape.leaf, W.escape.lm)], 1.26, 1.68, { bevel: 0.03, foot: 0.03 }), M.steel, M.steel).add(M.steel, axle(-0.3, 2.95, 0.13)));
    // lever: two ruby pallets, a stem, a fork whose horns leave room for the pin
    const jaw = (s) => { const p = pallet(s), m = (a, b, k = 0.5) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], a = m(p[0], p[1]), b = m(p[3], p[2]); return [bar(m(a, b, 0.5), m(a, b, 0.98), 0.27), bar([0, 0], m(a, b, 0.74), 0.27, 0.22)]; };
    const hornOut = (s) => common(0, circle(PA * cos(5 * DEG), -s * PA * sin(5 * DEG), PIN + 0.185), half(0, -s, 0)), body = cut(0.03, join(0.22, circle(0, 0, 0.33), bar([0, 0], [2.7, 0], 0.17, 0.15), circle(2.95, 0, 0.36), bar([2.95, 0.18], [3.42, 0.5], 0.17, 0.1), bar([2.95, -0.18], [3.42, -0.5], 0.17, 0.1), ...jaw(1), ...jaw(-1)), hornOut(1), hornOut(-1), box(3.4, 0, 0.8, 0.4, 0.04));
    const lever = new Bag().solid(slab(trace(body, [-1.6, -2.4, 4, 2.4], 0.05), 0.5, 0.71, { bevel: 0.03, foot: 0.03 }), M.satin, M.polished).add(M.steel, axle(-0.3, 1.2, 0.12)); for (const s of [1, -1]) { const p = pallet(s); lever.solid(slab([area(p) > 0 ? p : [...p].reverse()], 0.42, 0.79, { bevel: 0.02, foot: 0.02 }), M.pallet, M.pallet); }
    this.lever = put(L.train, lever, at(AT.lever, 0, AXIS));

    // ---------- balance: free-sprung, its rate is set with four small weights; the hairspring breathes with it
    const arms = join(0.8, circle(0, 0, 0.95), ...[0, 1, 2, 3].map((k) => bar([0, 0], polar(4.6, k * PI / 2), 0.3, 0.24))), bal = new Bag().add(M.bronze, turned([[4.52, 1.68], [4.6, 1.6], [4.87, 1.6], [4.95, 1.68], [4.95, 2.04], [4.87, 2.12], [4.6, 2.12], [4.52, 2.04], [4.52, 1.68]], { seg: 180 })).solid(slab(trace(arms, 5, 0.09), 1.76, 1.94, { bevel: 0.04, foot: 0.04 }), M.bronze, M.bronze);
    for (let k = 0; k < 4; k++) { const [x, y] = polar(4.22, k * PI / 2 + PI / 4), h = head(0.3); bal.add(M.bronze, moved(turned([[0, 1.55], [0.33, 1.55], [0.36, 1.6], [0.36, 2.12], [0.3, 2.18], [0, 2.18]], { seg: 28 }), x, y), moved(slab([box2(0, 0, 0.62, 0.3)], 1.76, 1.94, { bevel: 0.03 }).face, x + 0.36 * cos(k * PI / 2 + PI / 4), y + 0.36 * sin(k * PI / 2 + PI / 4), 0, k * PI / 2 + PI / 4)); for (const g of [h.face, h.edge]) bal.add(M.brassEdge, moved(g, x, y, 2.09, k)); }
    bal.add(M.steel, axle(-0.3, 3.0, 0.24), turned([[0.8, 0.8], [0.8, 0.94], [0.74, 0.98], [0, 0.98]], { seg: 48 }), turned([[0, 0.8], [0.8, 0.8]], { seg: 48 }), turned([[0.42, 0.98], [0.42, 1.8]], { seg: 32 })).add(M.brassEdge, turned([[0, 2.2], [0.5, 2.2], [0.54, 2.24], [0.54, 2.46], [0.5, 2.5], [0, 2.5]], { seg: 36 })).add(M.pallet, moved(turned([[0, 0.44], [0.165, 0.44], [0.165, 0.8]], { seg: 20 }), ...polar(PIN, 0)));
    this.balance = put(L.balance, bal, at(AT.balance)); this.makeSpring(L.balance);

    // ---------- bridges with Geneva stripes. A narrow gap runs between them; a finger holds the escape wheel
    const cockF = join(1.4, bar(posts.c[0], AT.balance, 1.8, 0.9), bar(AT.balance, posts.c[1], 0.9, 1.8), circle(...AT.balance, 1.95)), open = join(2.0, circle(...AT.balance, 5.6), circle(3.95, -4.0, 3.4)), z0 = 2.15, z1 = 3.05;
    const all = join(0.9, cut(0.5, circle(0, 0, 13.75), open, grow(cockF, 0.2)), common(0.3, join(0.8, bar([8.4, -0.6], AT.escape, 1.3, 0.72), circle(...AT.escape, 1.36)), circle(0, 0, 12.5))), side = join(2.5, common(3, half(4, -11, -1.25), half(8, -0.7, -2.19)), half(4.3, -6.4, -6.98));
    const jA = [[AT.barrel, 1.3]], jB = [AT.great, AT.third, AT.fourth].map((p) => [p, 1.02]).concat([[AT.escape, 0.84]]), sc = (l) => l.map((p) => [p, 1.18]);
    const A = holes(...jA, ...sc(posts.a))(common(0.5, all, side)), Bf = holes(...jB, ...sc(posts.b))(cut(0.5, all, grow(side, 0.15))), br = new Bag(), gold = engraving([{ text: 'AEVUM', straight: true, x: -4.9, y: -2.45, size: 1.25, turn: 20, track: 0.3 }, { text: 'CALIBRE A1', straight: true, x: 7.3, y: 6.3, size: 0.92, turn: 36, track: 0.24 }, { text: '28 JEWELS', r: 12.35, from: -3.5, size: 0.72, track: 0.26 }]);
    for (const f of [A, Bf]) { const s = slab(whole(trace(f, 14.2, 0.15)), z0, z1, { bevel: 0.2, foot: 0.05 }); br.solid(s, M.cotes, M.polished, M.satin); this.words = put(L.bridges, new Bag().add(gold, moved(s.face, 0, 0, 0.004)), null); this.words.traverse((o) => { o.castShadow = false; }); }
    for (const [p] of jB) jewel(br, p, z1, p === AT.escape ? 0.56 : 0.72); for (const l of [posts.a, posts.b]) for (const p of l) { screw(br, p, z1, 0.88, p[0] * 1.7 + p[1]); br.add(M.steel, moved(turned([[1.0, 0.02], [1.0, z0]], { seg: 32 }), ...p)); }
    // winding: ratchet on the barrel, crown wheel, click
    const rat = [toothed(58, 0.124, { add: 0.9, ded: 1.1 })], crown = polar(3.6 + 2.05, 50 * DEG, AT.barrel), clickAt = polar(5.35, 218 * DEG, AT.barrel);
    const ratchet = new Bag().solid(slab(rat, 3.1, 3.4, { bevel: 0.05 }), M.sunray, M.polished); screw(ratchet, [0, 0], 3.42, 1.15, 0.4, M.steel); put(L.bridges, ratchet, at(AT.barrel, 0, 0.02));
    const cw = new Bag().solid(slab([toothed(33, 0.124, { add: 0.9, ded: 1.1 })], 3.1, 3.36, { bevel: 0.05 }), M.sunray, M.polished); screw(cw, [0, 0], 3.38, 0.95, 1.9, M.steel); put(L.bridges, cw, at(crown, 0, 0.06));
    const ck = new Bag().solid(slab(trace(join(0.4, circle(0, 0, 0.8), bar([0, 0], [1.75, 0.35], 0.42, 0.12), bar([0, 0], [-0.4, 1.5], 0.3, 0.14)), 2.4, 0.07), 3.08, 3.32, { bevel: 0.06 }), M.satin, M.polished); screw(ck, [0, 0], 3.34, 0.5, 0.9); put(L.bridges, ck, at(clickAt, 0, 24 * DEG));
    put(L.bridges, br);

    // ---------- balance bridge, with the gold spring that protects the pivot from shocks
    const co = new Bag().solid(slab(trace(cut(0, cockF, circle(...AT.balance, 1.2), ...posts.c.map((p) => circle(...p, 1.18))), [-9.5, -13, 9.5, -5], 0.12), 2.62, 3.3, { bevel: 0.2, foot: 0.12 }), M.satin, M.polished, M.polished);
    for (const p of posts.c) { screw(co, p, 3.3, 0.88, p[0]); co.add(M.steel, moved(turned([[1.12, 0.02], [1.12, 2.62]], { seg: 36 }), ...p)); }
    co.add(M.polished, moved(turned([[1.62, 3.3], [1.62, 3.44], [1.5, 3.52], [1.16, 3.52], [1.02, 3.36], [0.62, 3.3], [0.56, 3.2], [0.56, 2.62]], { seg: 56 }), ...AT.balance)).add(M.ruby, moved(turned([[0.56, 3.22], [0.4, 3.31], [0, 3.34]], { seg: 36, crease: 1.2 }), ...AT.balance));
    const lyre = [-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -1.06], [0.4, -0.98], [0.52, -0.62], [0.3, -0.2], [0.34, 0.24], [0.66, 0.5], [0.86, 0.74]].map(([x, y]) => new THREE.Vector3(x * s, y, 3.41))), 50, 0.05, 6)); co.add(M.gilt, ...lyre.map((g) => moved(g, ...AT.balance)));
    const end = polar(SPRING.r1, SPRING.end, AT.balance); co.add(M.steel, moved(turned([[0, 2.18], [0.22, 2.18], [0.24, 2.22], [0.24, 2.66]], { seg: 20 }), ...end)).solid(slab(trace(join(0.3, bar(polar(1.7, SPRING.end, AT.balance), end, 0.42, 0.36), circle(...end, 0.44)), [-1, -13, 5, -8], 0.08), 2.64, 2.92, { bevel: 0.06 }), M.satin, M.polished); put(L.cock, co);

    // ---------- rotor: tungsten rim, open in the middle so that the bridges stay in view
    const web = cut(0.9, common(0.8, circle(0, 0, 12.75), join(2.4, (x, y) => -y - 0.2 + 1.5 * (1 - cos(Math.min(1, Math.abs(x) / 12) * PI)) * 0.5, circle(0, 0, 3.0))), common(1.3, (x, y) => 4.35 - hypot(x, y), circle(0, 0, 10.35), half(0.42, -1, -2.1), half(-0.42, -1, -2.1)));
    const rot = new Bag(), sw = slab(trace(cut(0, web, circle(0, 0, 1.9)), 13.2, 0.13), 3.52, 3.86, { bevel: 0.1, foot: 0.05 }); rot.solid(sw, M.cotesRotor, M.polished);
    rot.solid(slab(trace(common(0.5, ringBar(13.4, 2.1, -40, 220), half(0, -1, 1.55)), 14.8, 0.13), 3.46, 4.36, { bevel: 0.2, foot: 0.15 }), M.tungsten, M.polished, M.satin);
    const gw = engraving([{ text: 'AEVUM   CALIBRE A1   72 HOURS   28,800 VPH', r: 11.45, from: 90, size: 1.02, track: 0.3 }]), words = new THREE.Mesh(moved(sw.face, 0, 0, 0.004), gw);
    this.rotor = put(L.rotor, rot); this.rotor.add(words);
    const hubB = new Bag().add(M.steel, turned([[1.9, 3.4], [1.9, 3.96], [1.8, 4.04], [1.62, 4.04], [1.56, 3.98]], { seg: 64 })).add(M.sunray, disc(1.56, 3.97)).add(M.ruby, turned([[0.28, 3.97], [0.2, 4.02], [0, 4.03]], { seg: 24 })); for (let k = 0; k < 3; k++) screw(hubB, polar(0.95, (k / 3) * TAU + 0.5), 4.0, 0.36, k * 2 + 0.3, M.steel); put(L.rotor, hubB);

    // ---------- case back with its window
    const bk = new Bag().add(M.titanium, planar(turned([[13.15, 5.5], [15.3, 5.5]].reverse(), { seg: 160 })), planar(turned([[17.35, 3.9], [16.7, 4.75], [15.3, 5.5]], { seg: 160, crease: 0.1 }))).add(M.polished, turned([[13.15, 5.5], [13.0, 5.35], [13.0, 5.05]], { seg: 160 }), turned([[16.9, 2.9], [17.35, 2.9], [17.35, 3.9]], { seg: 160 }), turned([[13.0, 5.05], [16.9, 3.7], [16.9, 2.9]], { seg: 160 })); put(L.back, bk);
    const mark = engraving([{ text: 'AEVUM MERIDIAN A1  ·  WATER RESISTANT 200 M', r: 14.22, from: 90, size: 1.02, track: 0.24 }, { text: 'SAPPHIRE  ·  Nº 0417 / 1000', r: 14.22, from: 270, size: 1.02, track: 0.24, inside: true }], 31, { color: '#2a2b2e', metal: false }), ringText = new THREE.Mesh(disc(15.3, 5.505, { inner: 13.15, seg: 160 }), mark); L.back.add(ringText);
    this.window = new THREE.Mesh(disc(13.0, 5.3, { seg: 96 }), M.window); this.window.renderOrder = 6; L.back.add(this.window);
    this.table = -18.5; this.step(0); this.explode(0);
  }
  // a ribbon 0.045 x 0.2 mm, laid out again in every frame
  makeSpring(parent) {
    const n = (this.n = 760), g = new THREE.BufferGeometry(), I = []; this.sp = new Float32Array((n + 1) * 8 * 3); this.sn = new Float32Array(this.sp.length);
    for (let i = 0; i < n; i++) for (let f = 0; f < 4; f++) { const a = i * 8 + f * 2, b = a + 8; I.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(this.sp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.sn, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((n + 1) * 16), 2)); g.setIndex(I);
    this.springMesh = new THREE.Mesh(g, this.M.spring); this.springMesh.frustumCulled = false; this.springMesh.castShadow = true; this.springMesh.position.set(AT.balance[0], AT.balance[1], 0); parent.add(this.springMesh);
  }
  layOut(theta) {
    const { sp, sn, n } = this, z0 = 2.24, z1 = 2.45, h = 0.026; let k = 0;
    for (let i = 0; i <= n; i++) {
      const [a, r] = spring(i / n, theta), c = cos(a), s = sin(a), xi = c * (r - h), yi = s * (r - h), xo = c * (r + h), yo = s * (r + h);
      for (const [x, y, z, nx, ny, nz] of [[xo, yo, z0, c, s, 0], [xo, yo, z1, c, s, 0], [xo, yo, z1, 0, 0, 1], [xi, yi, z1, 0, 0, 1], [xi, yi, z1, -c, -s, 0], [xi, yi, z0, -c, -s, 0], [xi, yi, z0, 0, 0, -1], [xo, yo, z0, 0, 0, -1]]) { sp[k] = x; sn[k++] = nx; sp[k] = y; sn[k++] = ny; sp[k] = z; sn[k++] = nz; }
    }
    this.springMesh.geometry.attributes.position.needsUpdate = this.springMesh.geometry.attributes.normal.needsUpdate = true;
  }
  // t: time of the movement in seconds (it may run slower than ours)
  step(t) {
    const b = (this.now = beat(t)), turn = AXIS + SPAN + b.escape, a = train(turn); this.t = t;
    this.balance.rotation.z = b.theta + AXIS + PI; this.lever.rotation.z = AXIS + b.psi; this.layOut(b.theta);
    this.T.escape.rotation.z = turn; for (const k of ['fourth', 'third', 'great', 'barrel']) this.T[k].rotation.z = a[k];
  }
  turnRotor(a) { this.rotor.rotation.z = a; }
  // e: 0 = closed, 1 = apart
  // open: 1 = rotor and case back lie on the table behind it
  explode(e, open = 0) {
    const up = { plate: 9, train: 19.5, balance: 27.5, bridges: 38, cock: 44.5, rotor: 56, back: 70 }, k = open * open * (3 - 2 * open), hop = Math.sin(k * PI) * 22; for (const n in up) this.L[n].position.z = up[n] * e;
    for (const [n, x, y, z] of [['rotor', -21, 58, this.table - 3.4], ['back', 17, 66, this.table - 2.9]]) this.L[n].position.set(x * k, y * k, up[n] * e * (1 - k) + z * k + hop);
  }
}
function box2(x, y, w, h) { return [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]; }
function box2d(w, h, z) { return new THREE.PlaneGeometry(w, h).translate(0, 0, z); }
