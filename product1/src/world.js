import * as THREE from 'three';
import { Assets, clamp, damp, easeInOut, lerp, matte, smoothstep } from '@engine';
import { Bag, turned } from './form.js';
import { EDITIONS, makeMaps } from './finish.js';
import { Watch, strapOf } from './watch.js';
import { Movement } from './movement.js';
import { block, stand, stoneMaterial } from './set.js';
import { Light } from './light.js';
import { buildSea, floorAt } from './sea.js';

// One table, two places on it, and the sea. At the origin stands the watch that was chosen, on a block of stone; to its right lies
// another one, open, with the movement in it. All sizes are true, five times enlarged: 1 mm = 0.005.
export const MM = 0.005, ORDER = ['obsidian', 'glacier', 'forest'];
const BENCH = [1.5, 0, 0], TILT = -0.24, POSE = 10 * 3600 + 9 * 60 + 36, HALF = 43200, V = (x, y, z) => new THREE.Vector3(x, y, z);
const day = () => { const d = new Date(); return { t: d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000, date: d.getDate() }; };

export async function buildWorld(ctx, shop) {
  const { scene, deck, phone } = ctx;
  await ctx.progress(0.06, 'Brushing the metal…'); const maps = makeMaps();
  await ctx.progress(0.2, 'Setting the light…');
  const light = new Light(ctx, { size: 0.27, backdrop: '#eeedea', key: [48, 215], gloss: 0.3, rough: 0.55 }), stone = stoneMaterial(), shell = matte('#e6e4de', 0.5), table = new THREE.Group(); scene.add(table); table.add(light.sweep);

  // ---------- three editions, each on its own block
  const shape = stand(strapOf('rubber')); let slabOf = null; const show = {};
  for (const [i, key] of ORDER.entries()) {
    await ctx.progress(0.28 + i * 0.1, 'Fitting the case…');
    const g = new THREE.Group(), watch = new Watch(maps, key), cuff = new Bag().solid(shape.cuff, shell, shell).build(); g.scale.setScalar(MM); scene.add(g); g.add(watch.root); watch.root.add(cuff); watch.root.rotation.x = TILT; g.updateMatrixWorld(true);
    slabOf ||= block(shape.line, TILT, new THREE.Box3().setFromObject(watch.straps[1]).min.y / MM);
    const base = new Bag().solid(slabOf, stone, stone).build(); g.add(base); g.updateMatrixWorld(true); const y = -new THREE.Box3().setFromObject(base).min.y; watch.root.position.y = y / MM; base.position.y = y / MM;
    show[key] = { g, watch, cuff, base, y: y / MM, out: 0, box: new THREE.Box3() };
  }
  // ---------- the open watch
  await ctx.progress(0.6, 'Assembling the movement…');
  const bench = new THREE.Group(), move = new Movement(maps), head = new Watch(maps, 'glacier', 'head'), top = 9, lift = top + 5.55; bench.position.set(...BENCH); bench.scale.setScalar(MM); bench.rotation.x = -Math.PI / 2; scene.add(bench);
  head.root.rotation.y = Math.PI; head.root.position.z = lift - 0.1; move.root.position.z = lift; move.table = -lift;
  bench.add(head.root, move.root, new Bag().add(stone, turned([[0, 0], [28.4, 0], [29, 0.6], [29, top - 0.9], [28.1, top], [17.8, top], [17.2, top - 0.7], [17.2, top - 4], [0, top - 4]], { seg: 160 })).build());
  await ctx.progress(0.86, 'Filling the sea…');
  const sea = await buildSea(new Assets('assets/', {}), phone); scene.add(sea.group); scene.updateMatrixWorld(true);

  // ---------- which of the places is in the picture. It changes only while nothing can be seen (see cut in slides.js)
  const gap = () => (deck.form === 'tall' ? 0.285 : 0.42);
  let place = '', shown = 0, clock = 0, off = 0, setting = 1, wound = 0, minute = -1, tick = 0, frame = 0;
  const sink = (s) => { s.g.position.set(0, floorAt(0, -0.06), 0); s.g.rotation.set(0, 0.36, 0); s.watch.root.position.y = 33.6; s.watch.root.rotation.set(-0.4, 0, 0.06); };
  const main = () => show[shop.key], placeOf = (i) => deck.slides[i].place || 'table';
  function arrange(p) {
    const wet = p === 'sea', row = p === 'row'; place = p; table.visible = !wet; sea.group.visible = wet;
    for (const [i, key] of ORDER.entries()) {
      const s = show[key], r = s.watch.root; s.g.visible = wet ? key === 'glacier' : row || key === shop.key; s.cuff.visible = s.base.visible = !wet;
      if (wet) sink(s); else { s.g.position.set(row ? (i - 1) * gap() : 0, 0, 0); s.g.rotation.set(0, 0, 0); r.position.y = s.y; r.rotation.set(TILT, 0, 0); }
      s.out = row && key === shop.key ? 1 : 0;
    }
    light.dirty = true;
  }
  light.read = () => {
    const m = deck.director?.move; if (!m || m.kind !== 'cut') shown = deck.index;
    const p = placeOf(shown); if (p !== place) { arrange(p); if (deck.focusPoint) deck.snapState(shown); }
    const S = deck.state; return { night: S.night || 0, sway: S.sway || 0, wet: place === 'sea' ? 1 : 0, aim: V(...(S.aim || [0, 0.15, 0])) };
  };
  shop.on(() => { if (place !== 'row') arrange(place); });

  // ---------- points for the camera and for the labels
  // The watch is framed where it is going to stand, not where it happens to be while the camera asks
  const stands = (f) => { const s = show.glacier; f?.(s); s.g.updateMatrixWorld(true); const m = { matrixWorld: s.watch.root.matrixWorld.clone() }; return () => m; };
  const local = (o, x, y, z) => () => V(x, y, z).applyMatrix4(o().matrixWorld), W = stands(), S = stands(sink), R = () => move.root, L = (n) => () => move.L[n], A = {};
  for (const [k, x, y, z] of [['top', 0, 31, -14], ['foot', 0, -33, -14], ['west', -22, 0, 0], ['crown', 24, 0, 0], ['north', 0, 25, 0], ['south', 0, -25, 0], ['dial', 0, 0, 3], ['back', 0, 6, -47]]) { A[k] = local(W, x, y, z); A[`s-${k}`] = local(S, x, y, z); }
  for (const [k, x, y, z] of [['bL', -25, 0, -4], ['bR', 25, 0, -4], ['bN', 0, -20, -5], ['bF', 0, 18, 0], ['bT', 0, 0, 77], ['m1', -5.4, -9, 3], ['m2', 7.2, -6, 3], ['m3', 2, 0.8, 3], ['m4', 0, -14.4, 3]]) A[k] = local(R, x, y, z);
  Object.assign(A, { rotor: local(L('rotor'), 9.6, 9.2, 4.3), bridges: local(L('bridges'), 11.6, 0.3, 3), balance: local(L('balance'), -4.7, -9, 2), train: local(L('train'), 3.68 + 2.6, 2.12 + 2.4, 1), plate: local(L('plate'), -11, -7.5, 0), glass: local(L('back'), -14.2, -4, 5.4), lever: local(L('train'), 1.2, -4.2, 0.7) });
  A.base = V(0, 0, 0.06);
  for (const [i, k] of ORDER.entries()) for (const [n, x, y] of [['l', -0.13, 0], ['r', 0.13, 0], ['t', 0, 0.385]]) A[`${k}-${n}`] = () => V((i - 1) * gap() + x, y, 0);

  // ---------- the hands: at first as in every advertisement, then set to the time of whoever is watching
  const pose = () => { if (deck.calm) return; off = (((POSE - day().t) % HALF) + HALF * 1.5) % HALF - HALF / 2; setting = 0; deck.slides[0].after.at = 3.2 + 2.4 + (3 * Math.abs(off)) / 21600; };
  function hands(dt) {
    const d = day(); if (setting < 1 && deck.mode !== 'loading' && (deck.index !== 0 || deck.t > 3.2)) { const turn = 2.4 + (3 * Math.abs(off)) / 21600, was = setting; setting = Math.min(1, setting + dt / turn); if (Math.floor(was * 26) !== Math.floor(setting * 26)) deck.audio?.crown(); }
    const k = setting < 1 ? 1 - easeInOut(setting) : 0, t = d.t + off * k, sec = ((36 - (d.t % 60) + 90) % 60) - 30, pull = smoothstep(0, 0.08, setting) * (1 - smoothstep(0.92, 1, setting));
    wound = off * k * 0.0016; for (const s of Object.values(show)) if (s.g.visible) { s.watch.setTime(t, d.t + sec * k); s.watch.setDate(d.date); s.watch.crown.position.x = pull * 1.2; s.watch.crown.rotation.x = wound; s.watch.setLume(night() * 2.6); }
    const m = Math.floor(d.t / 60); if (m !== minute) { minute = m; for (const e of deck.root.querySelectorAll('.now')) e.textContent = clockText(); }
    const n = Math.floor(d.t * 8); if (n !== tick) { tick = n; if (place !== 'sea' || n % 2) light.dirty = true; }
  }
  const night = () => clamp(deck.state.night || 0, 0, 1), clockText = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const PAPER = new THREE.Color('#e9e8e5').convertLinearToSRGB(), DEEP = new THREE.Color(0.012, 0.075, 0.13).convertLinearToSRGB();     // what a cut fades through
  const world = {
    daylight: light, mirrors: light.mirrors, anchors: A, show, move, light, clockText, sea,
    pick(x, y) {                                                              // which watch is under the pointer?
      if (place !== 'row') return null; const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((x / deck.W) * 2 - 1, 1 - (y / deck.H) * 2), deck.camera);
      return ORDER.find((k) => { const p = show[k].g.position; return ray.ray.intersectsBox(show[k].box.set(V(p.x - 0.12, 0, p.z - 0.16), V(p.x + 0.12, 0.38, p.z + 0.13))); }) || null;
    },
    listen: (at) => ({ clock, pace: deck.state.pace || 1, wet: place === 'sea', near: place === 'table' ? clamp(0.13 / at.distanceTo(placeOf(shown) === 'table' && shown >= 4 && shown <= 5 ? V(BENCH[0], 0.1, 0.04) : V(0, 0.2, 0)), 0.06, 0.42) : 0.08 }),
    onSlide(i, forward) { const sunk = [i, shown].some((k) => placeOf(k) === 'sea'); deck.pipeline.dip.copy(sunk ? DEEP : PAPER); if (i === 0 && forward) pose(); },
    onPanel(el) { for (const e of el.querySelectorAll('.now')) e.textContent = clockText(); },
    onQuality(q) { light.every = q.shadowEvery; },
    update(dt, time) {
      // the open watch is there for its own two slides, for the way to them and back, and nowhere else
      const here = place === 'table' && (deck.index === 4 || deck.index === 5 || (deck.index === 3 && deck.director?.moving)); if (here !== bench.visible && deck.mode !== 'loading') { bench.visible = here; light.dirty = true; }
      const S = deck.state; clock += dt * (S.pace || 1); hands(dt);
      if (place === 'row') for (const k of ORDER) { const s = show[k], to = k === shop.key ? 1 : 0; if (Math.abs(s.out - to) > 1e-3) { s.out = damp(s.out, to, 4.2, dt); light.dirty = true; } s.g.position.z = lerp(-0.02, 0.085, s.out); s.g.position.x = (ORDER.indexOf(k) - 1) * gap(); }
      if (place === 'sea') sea.update(time);
      if (bench.visible && (S.bench > 0.002 || deck.mode === 'explore' || deck.mode === 'loading')) { move.step(clock); move.explode(S.apart, S.open); move.turnRotor(-0.14 + 0.05 * Math.sin(time * 0.5) * (1 - S.open)); if (frame++ % (light.every || 1) === 0) light.dirty = true; }
    },
  };
  world.names = EDITIONS; if (!deck.params.has('slide')) pose(); arrange('table'); return world;
}
