import * as THREE from 'three';
import {
  Assets, Builder, Daylight, Nature, RoomProbe, SkyOcclusion, StillWater, Terrain, Walkable,
  fbm2, imperfect, matte, mesh, metal, mulberry32, smoothstep, textured, windowGlass,
} from '@engine';

// The place: a travertine terrace with a pool, a roof on slender columns, a garden and hills behind.
const TOP = 0.42;                                             // terrace floor
const TERRACE = { x0: -9.9, x1: 9.9, z0: -5.5, z1: 5.5 };
const POOL = { x0: 1.1, x1: 8.8, z0: -4.4, z1: 2.2 };
const ROOF = { x0: -9.2, x1: -0.4, z0: -4.6, z1: 3.4 };
const CEIL = TOP + 2.9;
const COLUMNS = [[-8.3, -3.7], [-1.3, -3.7], [-8.3, 2.5], [-1.3, 2.5]];
const STEPS = { x0: -5.5, x1: 1.1, z0: 5.5, z1: 6.7 };

// flat around the terrace, hills to the north
function height(x, z) {
  const d = Math.hypot(Math.max(0, Math.abs(x) - 14), Math.max(0, Math.abs(z) - 12));
  return smoothstep(0, 26, d) * 1.1 * fbm2(x * 0.03 + 2, z * 0.03) + smoothstep(-24, -110, z) * 17 * (0.75 + 0.5 * fbm2(x * 0.012, z * 0.012 + 4))
    + smoothstep(150, 700, Math.hypot(x, z)) * (30 + 70 * (0.5 + 0.5 * fbm2(x * 0.0032 + 3, z * 0.0032 - 2)));
}
const onPath = (x, z) => Math.abs(x + 2.2) < 2.1 && z > 5 && z < 60;

export async function buildWorld(ctx) {
  const { scene, renderer, progress, density } = ctx;
  const A = new Assets('../../assets/', ctx);
  const tex = await A.sets({ travertine: 'diff nor', gravel: 'diff nor', ground: 'diff nor', planks: 'diff nor arm', onyx: 'diff' });
  await progress(0.5, 'Setting the stone…');

  const day = new Daylight(ctx, { site: new THREE.Box3(new THREE.Vector3(-30, -1, -26), new THREE.Vector3(30, 11, 26)), clouds: 0.6, polarizer: 0.3 });
  const land = new Terrain({
    height, core: { x0: -60, x1: 60, z0: -70, z1: 60 },
    layers: [{ ...tex.ground, size: 4, tint: [0.72, 0.92, 0.5] }, { ...tex.gravel, size: 1.2, tint: [0.95, 0.92, 0.87], rough: 0.9 }],
    // a gravel path to the steps and a gravel margin around the terrace
    zones: `vec2 q = abs(p) - vec2(11.4, 7.0);
      w.y = max(1.0 - smoothstep(-0.2, 0.35, max(q.x, q.y) + (n - 0.5) * 0.7), (1.0 - smoothstep(1.7, 2.2, abs(p.x + 2.2) + (n - 0.5) * 0.7)) * step(5.0, p.y));`,
  });
  scene.add(land.mesh);

  const M = {
    floor: imperfect(textured(tex.travertine, { roughness: 0.52, normal: 0.7 }), { tone: 0.04, rough: 0.1 }),
    wall: imperfect(textured(tex.travertine, { roughness: 0.62, normal: 0.6 }), { tone: 0.05, rough: 0.1 }),
    onyx: textured(tex.onyx, { roughness: 0.2, physical: true, clearcoat: 1, clearcoatRoughness: 0.06 }),
    plaster: imperfect(matte([0.8, 0.78, 0.74], 0.9), { tone: 0.04, scale: 0.6 }),
    gravel: textured(tex.gravel, { color: '#d8d4cc' }),
    basin: textured(tex.gravel, { color: '#6f7a78', roughness: 0.8 }),
    steel: metal('chrome', 0.14), oak: imperfect(textured(tex.planks, { color: '#fff0dc', normal: 0.8 }), { tone: 0.06 }),
  };

  // ---------- the building ----------
  const house = new THREE.Group(), B = new Builder(), stone = { size: 4.4, at: [0, TOP, 0] };
  const { x0, x1, z0, z1 } = TERRACE, P = POOL;
  for (const [a, b, c, d] of [[x0, P.x0, z0, z1], [P.x1, x1, z0, z1], [P.x0, P.x1, z0, P.z0], [P.x0, P.x1, P.z1, z1]]) B.box(M.floor, stone, [a, -0.3, c], [b, TOP, d], { bevel: 0.004, skip: '-y' });
  for (let k = 0; k < 2; k++) B.box(M.floor, stone, [STEPS.x0, -0.2, STEPS.z0], [STEPS.x1, TOP - 0.14 * (k + 1), STEPS.z0 + 0.6 * (k + 1)], { bevel: 0.008, skip: '-y-z' });
  B.quad(M.basin, { size: 1.2 }, [P.x0, -0.1, P.z1], [P.x1, -0.1, P.z1], [P.x1, -0.1, P.z0], [P.x0, -0.1, P.z0]);
  B.box(M.plaster, { size: 4 }, [ROOF.x0, CEIL, ROOF.z0], [ROOF.x1, CEIL + 0.32, ROOF.z1], { bevel: 0.01, top: { mat: M.gravel, map: { size: 1.2 } } });
  const WALLS = [
    { mat: M.onyx, a: [-8.8, TOP, -2.96], b: [-3.3, CEIL, -2.72], map: { size: [5.5, 2.9], at: [-8.8, TOP, 0] } },
    { mat: M.wall, a: [-0.9, TOP, -5.5], b: [9.9, TOP + 2.2, -5.26], map: stone },
    { mat: M.wall, a: [9.66, TOP, -5.26], b: [9.9, TOP + 2.2, 0.2], map: stone },
  ];
  for (const w of WALLS) B.box(w.mat, w.map, w.a, w.b, { bevel: 0.005, skip: '-y' });
  B.box(M.oak, { size: 1.4 }, [-6.6, TOP + 0.4, 0.5], [-4.2, TOP + 0.46, 1.0], { bevel: 0.006 });
  for (const x of [-6.3, -4.6]) B.box(M.wall, stone, [x, TOP, 0.56], [x + 0.1, TOP + 0.4, 0.94], { bevel: 0.006, skip: '-y' });
  for (const [x, z] of COLUMNS) { B.box(M.steel, {}, [x - 0.06, TOP, z - 0.012], [x + 0.06, CEIL, z + 0.012], { bevel: 0.004 }); B.box(M.steel, {}, [x - 0.012, TOP, z - 0.06], [x + 0.012, CEIL, z + 0.06], { bevel: 0.004 }); }
  B.build(house);
  // a glass wall on the west side
  const [tint, refl] = windowGlass('#dfe9e2'), pane = new THREE.PlaneGeometry(6.0, 2.86).rotateY(Math.PI / 2).translate(-8.6, TOP + 1.45, -0.4);
  [tint, refl].forEach((m, i) => { const g = mesh(pane, m, { cast: false, receive: false }); g.renderOrder = i + 1; house.add(g); });
  scene.add(house);
  await progress(0.7, 'Planting the garden…');

  // ---------- the garden ----------
  const nature = new Nature(day.atmosphere, { density }), r = mulberry32(7), away = (x, z, m) => Math.abs(x) > 13 + m || z < -9 - m || z > 10 + m;
  nature.trees('cypress', [[-14, -10, 0.9], [-11.6, -10.8, 1.05], [-9, -10.4, 0.85], [13.5, -11, 1], [16, -9.5, 0.8], [18.2, -11.5, 1.1]], height);
  const groves = [];
  for (let i = 0; i < 900 && groves.length < 46; i++) { const x = -70 + r() * 140, z = -14 - r() * 70; if (away(x, z, 3) && fbm2(x * 0.03, z * 0.03) > -0.12 && !groves.some((g) => Math.hypot(g[0] - x, g[1] - z) < 6)) groves.push([x, z, 0.85 + r() * 0.5]); }
  nature.trees('broadleaf', [...groves.filter((_, i) => i % 3), [-17.5, 3, 1.05], [-21, 9, 1.2], [20, 5, 1.1], [24, -3, 1.25], [15.5, 14, 0.95]], height);
  nature.trees('pine', groves.filter((_, i) => i % 3 === 0), height);
  nature.shrubs(Array.from({ length: 46 }, () => { const s = r() < 0.5 ? -1 : 1; return [s * (12.6 + r() * 3.2), -8 + r() * 15, 0.7 + r() * 0.8]; }), height);
  nature.grass({ area: { x0: -60, x1: 60, z0: -60, z1: 55 }, count: 52000, ground: height, height: 0.42, where: (x, z) => (!away(x, z, -1) || onPath(x, z) ? 0 : 0.15 + 0.85 * Math.exp(-Math.hypot(x, z - 5) / 34)) });
  scene.add(nature.group);

  // ---------- water, light, and what one can walk on ----------
  const water = new StillWater(day.atmosphere, [{ ...POOL, absorb: [0.5, 0.16, 0.14] }], { level: TOP - 0.1, ripple: 0.8 });
  const occ = new SkyOcclusion();
  occ.setRoof(ROOF, CEIL, TOP);
  for (const w of WALLS) occ.addWall(...(w.b[0] - w.a[0] > 1 ? [w.a[0], w.a[2], w.b[0], w.a[2]] : [w.a[0], w.a[2], w.a[0], w.b[2]]), TOP, w.b[1]);
  occ.addBlob(-5.4, 0.75, 1.3, 0.35, TOP, 0.4);
  occ.applyObject(house);
  day.finish();

  const walk = new Walkable({ ground: height, bounds: { x0: -48, x1: 48, z0: -48, z1: 48 } });
  walk.platform(TERRACE, TOP).ramp(STEPS, 'z', TOP, 0.05).basin(POOL, -0.1, TOP).ceiling(ROOF, CEIL, 0.32);
  for (const w of WALLS) walk.box({ x0: w.a[0], x1: w.b[0], z0: w.a[2], z1: w.b[2] }, TOP, w.b[1], { stand: false });
  walk.box({ x0: -8.64, x1: -8.56, z0: -3.4, z1: 2.6 }, TOP, CEIL, { stand: false }).box({ x0: -6.6, x1: -4.2, z0: 0.5, z1: 1.0 }, TOP, TOP + 0.46);
  for (const [x, z] of COLUMNS) walk.post(x, z, 0.1, TOP, CEIL);
  walk.colliders.push(...nature.colliders);

  // polished things under the roof mirror the room, not the open sky
  const probe = new RoomProbe(renderer, new THREE.Vector3(-4.5, TOP + 1.5, 0)), shiny = [M.onyx, M.steel, refl];
  let probed = -99;
  return {
    daylight: day, water, walk,
    listen: (p) => ({ indoor: p.x > ROOF.x0 && p.x < ROOF.x1 && p.z > ROOF.z0 && p.z < ROOF.z1 && p.y < CEIL ? 1 : 0 }),
    floorAt: (p) => (walk.groundAt(p.x, p.z, p.y - 1.6).terrain ? 'grass' : 'stone'),
    update(dt, time, deck) {
      nature.update(time);
      occ.setSun(day.atmosphere);
      if (Math.abs(day.applied[0] - probed) > 2 && scene.environment) {
        probed = day.applied[0];
        for (let i = 0; i < 2; i++) { const env = probe.update(scene); for (const m of shiny) if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; } }
        renderer.shadowMap.needsUpdate = true;
      }
    },
  };
}
