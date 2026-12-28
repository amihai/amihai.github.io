import * as THREE from 'three';
import { Assets, Birds, Builder, Daylight, Instances, Nature, Ocean, Terrain, Walkable, fbm2, fitModel, mulberry32, noise2, smoothstep, woodMaterial } from '@engine';

const JETTY = { x0: -8.1, x1: -5.9, z0: -33, z1: 8.5, y: 1.25 }, HEAD = { x0: -10, x1: -4, z0: -38, z1: -33, y: 1.25 };
const line = (x) => 4 * noise2(x * 0.013, 3.1) + 1.6 * noise2(x * 0.05, 9.4);        // the waterline wanders
const rocky = (x) => smoothstep(62, 96, x);                                           // a headland to the east

function height(x, z) {
  const d = z - line(x), out = Math.max(0, -d), up = Math.max(0, d), R = rocky(x);
  let h = d > 0 ? 0.088 * up + 1.2 * smoothstep(17, 40, up) + 1.5 * smoothstep(22, 60, up) * (0.5 + fbm2(x * 0.035, z * 0.035)) + 9 * smoothstep(90, 420, up) * (0.6 + fbm2(x * 0.008, z * 0.008))
    : -0.086 * out - 9 * smoothstep(40, 240, out) + 0.25 * smoothstep(8, 18, out) * (1 - smoothstep(22, 36, out));
  h += 0.05 * fbm2(x * 0.2, z * 0.2) * smoothstep(0.4, 6, Math.abs(d));
  return h + R * (13 * (0.55 + 0.8 * fbm2(x * 0.03 + 5, z * 0.03)) + 1.6 * fbm2(x * 0.16, z * 0.16)) * smoothstep(-64, -20, z);
}

export async function buildWorld(ctx) {
  const { scene, density, progress } = ctx, A = new Assets('../../assets/', ctx), r = mulberry32(21);
  const [tex, boulder, trunk, ship, buoy] = await Promise.all([A.sets({ sand: 'diff nor rough', rock: 'diff nor', ground: 'diff nor', planks: 'diff nor arm' }), ...['boulder_01', 'dead_tree_trunk', 'ship_pinnace', 'ocean_buoy'].map((n) => A.model(n))]);
  await progress(0.5, 'Letting the tide in…');
  const day = new Daylight(ctx, { follow: { radius: 62, ahead: 0.5 }, clouds: 0.58, polarizer: 0.34, sea: true, moving: true, groundAlbedo: [0.4, 0.36, 0.28] });
  const land = new Terrain({
    height, core: { x0: -70, x1: 90, z0: -75, z1: 70 }, step: 0.8, far: 1500, shore: true, macro: 0.12,
    layers: [{ ...tex.sand, size: 2.4, tint: [1.42, 1.34, 1.22], rough: 0.92 }, { ...tex.ground, size: 3.4, tint: [0.78, 0.92, 0.52] }, { ...tex.rock, size: 4, triplanar: true, tint: [1.05, 0.98, 0.88] }],
    zones: `w.y = smoothstep(2.3, 3.6, h + (n - 0.5) * 2.2) * 0.9; w.z = max(smoothstep(0.24, 0.42, slope), smoothstep(66.0, 88.0, p.x + (n - 0.5) * 16.0) * smoothstep(-0.8, 0.8, h));`,
  });
  scene.add(land.mesh);

  // ---------- the jetty: piles, beams, planks that are never quite the same ----------
  const wood = woodMaterial(tex.planks, { size: 1.5, color: '#fff3e2' }), dark = woodMaterial(tex.planks, { size: 1.6, color: '#c9b49c' }), unit = new THREE.BoxGeometry(1, 1, 1), I = new Instances(), P = new Instances(), jetty = new THREE.Group();
  const plank = (x0, x1, z) => { const k = 0.9 + r() * 0.16; I.add([(x0 + x1) / 2 + (r() - 0.5) * 0.03, JETTY.y - 0.022 + (r() - 0.5) * 0.004, z], { yaw: (r() - 0.5) * 0.008, scale: [x1 - x0, 0.044, 0.138], color: new THREE.Color(k, k * (0.98 + r() * 0.03), k * 0.98), offset: [r(), r()] }); };
  for (let z = JETTY.z1; z > JETTY.z0; z -= 0.149) plank(JETTY.x0, JETTY.x1, z);
  for (let z = HEAD.z1; z > HEAD.z0; z -= 0.149) plank(HEAD.x0, HEAD.x1, z);
  const posts = [], beam = (a, b, w, h) => { const d = [b[0] - a[0], b[2] - a[2]], L = Math.hypot(...d); P.add([(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2], { yaw: Math.atan2(-d[1], d[0]), scale: [L, h, w], offset: [r(), r()] }); };
  for (const x of [JETTY.x0 + 0.16, JETTY.x1 - 0.16]) beam([x, JETTY.y - 0.13, JETTY.z1], [x, JETTY.y - 0.13, JETTY.z0], 0.1, 0.17);
  for (const x of [HEAD.x0 + 0.16, -7, HEAD.x1 - 0.16]) beam([x, HEAD.y - 0.13, HEAD.z1], [x, HEAD.y - 0.13, HEAD.z0], 0.1, 0.17);
  for (let z = JETTY.z1 - 1; z > JETTY.z0; z -= 3.1) posts.push([JETTY.x0 + 0.02, z], [JETTY.x1 - 0.02, z]);
  posts.push([HEAD.x0 + 0.06, HEAD.z0 + 0.1], [HEAD.x1 - 0.06, HEAD.z0 + 0.1], [HEAD.x0 + 0.06, HEAD.z1 - 0.1], [HEAD.x1 - 0.06, HEAD.z1 - 0.1], [-7, HEAD.z0 + 0.1]);
  const tall = new Instances();
  for (const [x, z] of posts) { const top = JETTY.y + (z < -6 && r() < 0.5 ? 0.72 : 0.04), y = Math.min(height(x, z), 0) - 1; tall.add([x, (top + y) / 2, z], { yaw: r() * 6, scale: [0.2 + r() * 0.04, top - y, 0.2 + r() * 0.04], offset: [r(), r()] }); }
  jetty.add(I.build(unit, wood, { offsets: true }), P.build(unit, dark, { offsets: true }), tall.build(new THREE.CylinderGeometry(0.5, 0.54, 1, 14), dark, { offsets: true }));
  // a ladder at the end
  const L = new Instances(), lx = -4 + 0.09, lz = -35.5;
  for (const s of [-1, 1]) L.add([lx, 0.55, lz + s * 0.24], { scale: [0.05, 3.2, 0.05], offset: [r(), 0] });
  for (let y = -0.9; y < 1.3; y += 0.29) L.add([lx, y, lz], { scale: [0.045, 0.045, 0.46], offset: [0, r()] });
  jetty.add(L.build(unit, wood, { offsets: true })); scene.add(jetty);

  // ---------- stones, driftwood, palms, grass on the dunes ----------
  const stand = (o, x, z, s, yaw, sink) => { if (!o) return; const g = fitModel(o.clone(), { size: s }); land.settle(g, x, z, yaw, -sink * s, 0.7); scene.add(g); };
  for (let i = 0; i < 26; i++) { const x = 52 + r() * 34, z = line(x) - 9 + r() * 19; stand(boulder, x, z, 1 + r() * r() * 4.4, r() * 6.3, 0.16); }
  for (const [x, z, s, y] of [[17, 1.5, 1.5, 1], [19.2, 3.2, 0.8, 4], [21, -3.5, 2.3, 2], [-25, 3, 1.7, 3], [-28, -3, 2.6, 5]]) stand(boulder, x, z, s, y, 0.2);
  stand(trunk, -17, 9.5, 3.2, 0.9, 0.07);
  const nature = new Nature(day.atmosphere, { density }), palms = [[17, 25, 1.05], [21, 29, 0.9], [14.5, 31, 1.15], [27, 24, 1], [-19, 23, 1.1], [-24, 27, 0.95], [-15.5, 29, 0.88], [-31, 22, 1.2], [34, 31, 1.05], [-41, 29, 1], [41, 26, 0.9], [-52, 25, 1.1], [48, 33, 1.1]];
  nature.trees('palm', palms, height);
  nature.shrubs(Array.from({ length: 60 }, () => [-70 + r() * 130, 29 + r() * 26, 0.7 + r()]), height);
  nature.grass({ area: { x0: -75, x1: 70, z0: 14, z1: 70 }, count: 30000, ground: height, height: 0.55, dry: 0.65, where: (x, z) => smoothstep(1.7, 3.2, height(x, z)) * (0.25 + 0.75 * smoothstep(-0.15, 0.2, fbm2(x * 0.09, z * 0.09))) });
  scene.add(nature.group);
  const gulls = new Birds({ count: 7, x: -10, z: -25 }); scene.add(gulls.group);

  // ---------- the sea and what floats on it ----------
  const sea = new Ocean(ctx, day.atmosphere, { height, swell: 0.26, area: { x0: -420, x1: 420, z0: -380, z1: 60 }, beach: (x) => 1 - rocky(x), shade: [JETTY, HEAD] });
  const boat = ship && fitModel(ship, { size: 15 }), mark = buoy && fitModel(buoy, { height: 2.6 });
  for (const o of [boat, mark]) if (o) scene.add(o);
  day.finish();

  const walk = new Walkable({ ground: height, bounds: { x0: -62, x1: 60, z0: -72, z1: 46 } });
  walk.platform(JETTY, JETTY.y, { depth: 0.2 }).platform(HEAD, HEAD.y, { depth: 0.2 });
  walk.ramp({ x0: JETTY.x0, x1: JETTY.x1, z0: JETTY.z1, z1: JETTY.z1 + 2.5 }, 'z', JETTY.y, height(-7, JETTY.z1 + 2.5));
  for (const [x, z] of posts) walk.post(x, z, 0.12, -6, JETTY.y - 0.06);
  walk.ladders.push({ x: lx + 0.35, z: lz, top: HEAD.y, outX: -4.9, outZ: lz });
  walk.colliders.push(...nature.colliders);

  return {
    daylight: day, water: sea, walk, anchors: { boat },
    listen: (p, t) => ({ surf: sea.surfInfo(p.x, p.z, t) }),
    floorAt: (p) => (walk.groundAt(p.x, p.z, p.y - 1.6).terrain ? 'sand' : 'wood'),
    update(dt, time, deck) {
      nature.update(time); gulls.update(time);
      if (boat) sea.float(boat, -62, -96, { draught: 0.9, yaw: 0.9, length: 12 });
      if (mark) sea.float(mark, 9, -46, { draught: 0.55, length: 2 });
      const e = deck.mode === 'explore' && deck.explore;
      deck.context(e && e.state === 'swim' ? (Math.hypot(e.pos.x - lx, e.pos.z - lz) < 2 ? '<kbd>Space</kbd> climb the ladder' : '<kbd>C</kbd> dive · there is a ladder at the end of the jetty') : '');
    },
  };
}
