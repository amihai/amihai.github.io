import * as THREE from 'three';
import { GROUND } from './terrain.js';
import { buildFurniture } from './furniture.js';
import { buildStatue } from './statue.js';

// Plan on a 1.1 m travertine grid (x east, z south; the front of the pavilion faces +z).
export const TOP = 0.16;                 // plinth floor; the pools' water is at y = 0
export const H = 3.1;                    // clear height: two onyx slabs of 1.55 m
export const CEIL = TOP + H;             // underside of the roof
export const ROOF_T = 0.36;
export const PLINTH = { x0: -27.5, x1: 27.5, z0: -8.8, z1: 8.8 };
export const POOL_BIG = { x0: 9.9, x1: 25.3, z0: -6.6, z1: 3.3, floor: -0.48 };
export const POOL_SMALL = { x0: -26.4, x1: -18.7, z0: -7.7, z1: -1.1, floor: -0.55 };
export const ROOF = { x0: -16.5, x1: 11.0, z0: -6.6, z1: 7.7 };
export const COLUMNS = [[-12.1, -3.3], [-5.5, -3.3], [1.1, -3.3], [7.7, -3.3], [-12.1, 3.3], [-5.5, 3.3], [1.1, 3.3], [7.7, 3.3]];
export const STEPS = { x0: 14.3, x1: 22.0, z0: 8.8, risers: 7, tread: 0.4 };
export const STATUE = { x: -25.1, z: -6.1, pedestal: 0.34 };
export const PROBE = new THREE.Vector3(-3.3, 1.6, 2.2);
const STEP_H = (TOP - GROUND) / STEPS.risers;
export const STEPS_Z1 = STEPS.z0 + (STEPS.risers - 1) * STEPS.tread;

// Free-standing walls (boxes from the floor to the roof). kind: material key.
const WALLS = [
  { id: 'T1', kind: 'travWall', x0: 4.4, x1: 27.5, z0: -8.8, z1: -8.56 },
  { id: 'T2', kind: 'travWall', x0: 27.26, x1: 27.5, z0: -8.56, z1: -3.3 },
  { id: 'G1', kind: 'marbleOut', x0: -27.5, x1: -13.2, z0: -8.8, z1: -8.56 },
  { id: 'G2', kind: 'marbleOut', x0: -27.5, x1: -27.26, z0: -8.56, z1: 4.4 },
  { id: 'G3', kind: 'marbleOut', x0: -27.5, x1: -19.8, z0: 4.4, z1: 4.64 },
  { id: 'G5', kind: 'marbleOut', x0: -6.6, x1: 3.3, z0: -8.8, z1: -8.56 },
  { id: 'G4', kind: 'marbleIn', x0: 0.0, x1: 6.6, z0: 1.0, z1: 1.24 },
  { id: 'ONYX', kind: 'onyx', x0: -11.8, x1: -5.8, z0: -1.22, z1: -0.98 },
];
const GLASS = [
  { kind: 'glassGreen', axis: 'x', at: -6.05, a: -16.3, b: -4.4 },
  { kind: 'glassGrey', axis: 'z', at: -16.3, a: -6.05, b: 2.2 },
];
const CURTAIN = { x0: -13.2, x1: -6.6, z: -5.86 };
const BENCH = { x0: 11.0, x1: 23.1, z0: -8.56, z1: -8.04, h: 0.42 };

// ------------------------------------------------------------------------------------------------
// Merged quads per material with world-space uvs
// uv mapping: { u, v: tile sizes (m), ox, oy, oz: origin }. Horizontal faces map (x, -z), vertical
// faces map (horizontal coordinate, y).
// ------------------------------------------------------------------------------------------------
class Builder {
  constructor() { this.groups = new Map(); }
  group(mat) {
    if (!this.groups.has(mat)) this.groups.set(mat, { pos: [], nor: [], uv: [], idx: [] });
    return this.groups.get(mat);
  }
  quad(mat, map, a, b, c, d) {
    const g = this.group(mat);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const base = g.pos.length / 3;
    for (const p of [a, b, c, d]) {
      g.pos.push(p.x, p.y, p.z);
      g.nor.push(n.x, n.y, n.z);
      let u, v;
      if (Math.abs(n.y) > 0.5) { u = (p.x - (map.ox || 0)) / map.u; v = -(p.z - (map.oz || 0)) / map.v; }
      else if (Math.abs(n.x) > 0.5) { u = (p.z - (map.oz || 0)) / map.u; v = (p.y - (map.oy || 0)) / map.v; }
      else { u = (p.x - (map.ox || 0)) / map.u; v = (p.y - (map.oy || 0)) / map.v; }
      g.uv.push(u, v);
    }
    g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // faces: string of t b +x -x +z -z (default: everything but the bottom)
  box(mat, map, x0, x1, y0, y1, z0, z1, faces = 't+x-x+z-z', topMat = null, topMap = null) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    if (faces.includes('t')) this.quad(topMat || mat, topMap || map, V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0));
    if (faces.includes('b')) this.quad(mat, map, V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1));
    if (faces.includes('+x')) this.quad(mat, map, V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1));
    if (faces.includes('-x')) this.quad(mat, map, V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0));
    if (faces.includes('+z')) this.quad(mat, map, V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1));
    if (faces.includes('-z')) this.quad(mat, map, V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0));
  }
  build(group) {
    for (const [mat, g] of this.groups) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geo.setIndex(g.idx);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  }
}

// cruciform column section: two crossed plates with rounded ends (chrome-clad, as in 1929)
function columnGeometry() {
  const a = 0.13, t = 0.024, s = new THREE.Shape();
  const arc = (cx, cy, start) => s.absarc(cx, cy, t, start, start + Math.PI, false);
  s.moveTo(t, t);
  s.lineTo(a - t, t); arc(a - t, 0, Math.PI / 2); s.lineTo(t, -t);
  s.lineTo(t, -(a - t)); arc(0, -(a - t), 0); s.lineTo(-t, -t);
  s.lineTo(-(a - t), -t); arc(-(a - t), 0, -Math.PI / 2); s.lineTo(-t, t);
  s.lineTo(-t, a - t); arc(0, a - t, Math.PI); s.lineTo(t, t);
  const geo = new THREE.ExtrudeGeometry(s, { depth: H, bevelEnabled: false, curveSegments: 8 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, TOP, 0);
  return geo;
}

// heavy velvet hanging in soft, slightly irregular folds
function curtainGeometry(x0, x1, y0, y1, z) {
  const W = x1 - x0, nx = Math.ceil(W / 0.02), ny = 12;
  const pos = [], uv = [], idx = [];
  const fold = (x) => {
    const p = x / 0.19;
    return 0.055 * Math.sin(p * Math.PI * 2) + 0.018 * Math.sin(p * Math.PI * 4.3 + 1.1) + 0.012 * Math.sin(x * 2.3);
  };
  for (let j = 0; j <= ny; j++) {
    const v = j / ny, y = y0 + (y1 - y0) * v;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx, x = x0 + W * u;
      // folds open slightly toward the floor
      const zz = z + fold(x - x0) * (0.75 + 0.35 * (1 - v));
      pos.push(x, y, zz);
      uv.push(u * W, v);
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildPavilion({ M, lighting }) {
  const group = new THREE.Group();
  group.name = 'pavilion';
  const B = new Builder();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const mapTrav = { u: 4.4, v: 4.4, oy: TOP };
  const mapFloor = { u: 4.4, v: 4.4 };
  const mapPlinth = { u: 4.4, v: 4.84, oy: GROUND };

  // ---- plinth: floor around the two pools ----
  const P = PLINTH, PB = POOL_BIG, PS = POOL_SMALL;
  const rects = [
    [P.x0, PS.x0, P.z0, P.z1],
    [PS.x0, PS.x1, P.z0, PS.z0], [PS.x0, PS.x1, PS.z1, P.z1],
    [PS.x1, PB.x0, P.z0, P.z1],
    [PB.x0, PB.x1, P.z0, PB.z0], [PB.x0, PB.x1, PB.z1, P.z1],
    [PB.x1, P.x1, P.z0, P.z1],
  ];
  for (const [x0, x1, z0, z1] of rects) B.quad(M.travFloor, mapFloor, V(x0, TOP, z1), V(x1, TOP, z1), V(x1, TOP, z0), V(x0, TOP, z0));
  // plinth sides (the south side opens for the steps)
  B.quad(M.travPlinth, mapPlinth, V(P.x0, GROUND, P.z1), V(STEPS.x0, GROUND, P.z1), V(STEPS.x0, TOP, P.z1), V(P.x0, TOP, P.z1));
  B.quad(M.travPlinth, mapPlinth, V(STEPS.x1, GROUND, P.z1), V(P.x1, GROUND, P.z1), V(P.x1, TOP, P.z1), V(STEPS.x1, TOP, P.z1));
  B.quad(M.travPlinth, mapPlinth, V(P.x1, GROUND, P.z0), V(P.x0, GROUND, P.z0), V(P.x0, TOP, P.z0), V(P.x1, TOP, P.z0));
  B.quad(M.travPlinth, mapPlinth, V(P.x1, GROUND, P.z1), V(P.x1, GROUND, P.z0), V(P.x1, TOP, P.z0), V(P.x1, TOP, P.z1));
  B.quad(M.travPlinth, mapPlinth, V(P.x0, GROUND, P.z0), V(P.x0, GROUND, P.z1), V(P.x0, TOP, P.z1), V(P.x0, TOP, P.z0));

  // ---- steps (seven risers down to the plaza) ----
  for (let k = 0; k < STEPS.risers - 1; k++) {
    B.box(M.travFloor, mapFloor, STEPS.x0, STEPS.x1, GROUND, TOP - (k + 1) * STEP_H, STEPS.z0, STEPS.z0 + (k + 1) * STEPS.tread, 't+x-x+z');
  }

  // ---- pool basins ----
  const basin = (p, wallMat, floorMat) => {
    const { x0, x1, z0, z1, floor: f } = p;
    const map = { u: 4.4, v: 4.4, oy: TOP };
    B.quad(floorMat, { u: 1.2, v: 1.2 }, V(x0, f, z1), V(x1, f, z1), V(x1, f, z0), V(x0, f, z0));
    // inner walls, wound to face into the basin
    B.quad(wallMat, map, V(x0, f, z1), V(x0, f, z0), V(x0, TOP, z0), V(x0, TOP, z1));
    B.quad(wallMat, map, V(x1, f, z0), V(x1, f, z1), V(x1, TOP, z1), V(x1, TOP, z0));
    B.quad(wallMat, map, V(x0, f, z0), V(x1, f, z0), V(x1, TOP, z0), V(x0, TOP, z0));
    B.quad(wallMat, map, V(x1, f, z1), V(x0, f, z1), V(x0, TOP, z1), V(x1, TOP, z1));
  };
  basin(PB, M.poolWall, M.poolFloor);
  basin(PS, M.blackGlass, M.blackGlass);

  // ---- walls ----
  const maps = {
    travWall: (w) => mapTrav,
    marbleOut: (w) => ({ u: 2.2, v: H, ox: w.x0, oz: w.z0, oy: TOP }),
    marbleIn: (w) => ({ u: 2.2, v: H, ox: w.x0, oz: w.z0, oy: TOP }),
    onyx: (w) => ({ u: 3.0, v: 1.55, ox: w.x0, oz: w.z0, oy: TOP }),
  };
  for (const w of WALLS) {
    const map = maps[w.kind](w);
    // the onyx and marble tops are thin; keep them in the same stone
    B.box(M[w.kind], map, w.x0, w.x1, TOP, CEIL, w.z0, w.z1, 't+x-x+z-z');
  }
  // travertine bench along the back wall of the big pool
  B.box(M.travWall, mapTrav, BENCH.x0, BENCH.x1, TOP, TOP + BENCH.h, BENCH.z0, BENCH.z1, 't+x-x+z');
  // pedestal of the statue, rising out of the small pool
  B.box(M.blackGlass, mapTrav, STATUE.x - 0.3, STATUE.x + 0.3, PS.floor, STATUE.pedestal, STATUE.z - 0.3, STATUE.z + 0.3, 't+x-x+z-z');

  // ---- roof slab: white plaster beneath, gravel ballast on top ----
  B.box(M.plaster, { u: 4.4, v: 4.4, oy: CEIL }, ROOF.x0, ROOF.x1, CEIL, CEIL + ROOF_T, ROOF.z0, ROOF.z1, 'tb+x-x+z-z', M.roofTop, { u: 1.2, v: 1.2 });
  B.build(group);

  // ---- columns ----
  const colGeo = columnGeometry();
  const cols = new THREE.InstancedMesh(colGeo, M.chrome, COLUMNS.length);
  const mtx = new THREE.Matrix4();
  COLUMNS.forEach(([x, z], i) => { mtx.makeTranslation(x, 0, z); cols.setMatrixAt(i, mtx); });
  cols.castShadow = true;
  cols.receiveShadow = true;
  group.add(cols);

  // ---- glass walls with chrome glazing bars ----
  const mull = new THREE.BoxGeometry(1, 1, 1);
  for (const gl of GLASS) {
    const len = gl.b - gl.a;
    const geo = new THREE.PlaneGeometry(len, H - 0.06);
    if (gl.axis === 'z') geo.rotateY(Math.PI / 2);
    const cx = gl.axis === 'x' ? (gl.a + gl.b) / 2 : gl.at, cz = gl.axis === 'x' ? gl.at : (gl.a + gl.b) / 2;
    geo.translate(cx, TOP + H / 2, cz);
    const tint = new THREE.Mesh(geo, M[gl.kind]);
    tint.renderOrder = 1;
    const refl = new THREE.Mesh(geo, M.glassRefl);
    refl.renderOrder = 2;
    group.add(tint, refl);
    const n = Math.max(1, Math.round(len / 2.2));
    const bars = [];
    for (let i = 0; i <= n; i++) bars.push([gl.a + (len * i) / n, 0.028, 0.07, TOP, CEIL]);
    for (const [s, w, d, y0, y1] of bars) {
      const m = new THREE.Mesh(mull, M.chrome);
      if (gl.axis === 'x') { m.position.set(s, (y0 + y1) / 2, gl.at); m.scale.set(w, y1 - y0, d); }
      else { m.position.set(gl.at, (y0 + y1) / 2, s); m.scale.set(d, y1 - y0, w); }
      m.castShadow = true;
      group.add(m);
    }
    // head and sill channels
    for (const y of [TOP + 0.03, CEIL - 0.03]) {
      const m = new THREE.Mesh(mull, M.chrome);
      if (gl.axis === 'x') { m.position.set(cx, y, cz); m.scale.set(len, 0.06, 0.06); }
      else { m.position.set(cx, y, cz); m.scale.set(0.06, 0.06, len); }
      group.add(m);
    }
  }

  // ---- red velvet curtain behind the onyx ----
  const curtain = new THREE.Mesh(curtainGeometry(CURTAIN.x0, CURTAIN.x1, TOP + 0.015, CEIL - 0.02, CURTAIN.z), M.velvet);
  curtain.castShadow = true;
  curtain.receiveShadow = true;
  group.add(curtain);
  const rail = new THREE.Mesh(mull, M.chrome);
  rail.position.set((CURTAIN.x0 + CURTAIN.x1) / 2, CEIL - 0.015, CURTAIN.z);
  rail.scale.set(CURTAIN.x1 - CURTAIN.x0 + 0.1, 0.03, 0.05);
  group.add(rail);

  // ---- furniture and the statue ----
  const furniture = buildFurniture({ M, top: TOP });
  group.add(furniture.group);
  const statue = buildStatue({ M, x: STATUE.x, z: STATUE.z, y: STATUE.pedestal, facing: Math.atan2(4.0, 5.2) });
  group.add(statue.group);

  // ---- indirect-light occluders ----
  lighting.setRoof(ROOF, CEIL, TOP);
  for (const w of WALLS) {
    const alongX = w.x1 - w.x0 > w.z1 - w.z0;
    if (alongX) lighting.addWall(w.x0, (w.z0 + w.z1) / 2, w.x1, (w.z0 + w.z1) / 2, TOP, CEIL);
    else lighting.addWall((w.x0 + w.x1) / 2, w.z0, (w.x0 + w.x1) / 2, w.z1, TOP, CEIL);
  }
  lighting.addWall(CURTAIN.x0, CURTAIN.z, CURTAIN.x1, CURTAIN.z, TOP, CEIL);
  lighting.addWall(P.x0, P.z1, STEPS.x0, P.z1, GROUND, TOP);
  lighting.addWall(STEPS.x1, P.z1, P.x1, P.z1, GROUND, TOP);
  lighting.addWall(P.x0, P.z0, P.x1, P.z0, GROUND, TOP);
  lighting.addWall(P.x0, P.z0, P.x0, P.z1, GROUND, TOP);
  lighting.addWall(P.x1, P.z0, P.x1, P.z1, GROUND, TOP);
  for (const b of furniture.blobs) lighting.addBlob(...b);
  lighting.addBlob((BENCH.x0 + BENCH.x1) / 2, (BENCH.z0 + BENCH.z1) / 2 + 0.25, (BENCH.x1 - BENCH.x0) / 2 + 0.2, 0.55, TOP, 0.35);

  // ---- explore mode: where you can stand, what you bump into ----
  const inRect = (x, z, r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
  const surfaces = [
    (x, z) => {
      if (!inRect(x, z, P)) return null;
      if (inRect(x, z, PB)) return PB.floor;
      if (inRect(x, z, PS)) return PS.floor;
      return TOP;
    },
    // steps as a ramp (the eye glides up and down them)
    (x, z) => (x >= STEPS.x0 && x <= STEPS.x1 && z > P.z1 && z <= STEPS_Z1 + STEPS.tread * 0.5
      ? TOP - (TOP - GROUND) * Math.min(1, (z - P.z1) / (STEPS_Z1 + STEPS.tread * 0.5 - P.z1)) : null),
    (x, z) => (inRect(x, z, BENCH) ? TOP + BENCH.h : null),
  ];
  const colliders = [];
  for (const w of WALLS) colliders.push({ box: { x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1 }, yTop: CEIL, yMin: TOP - 0.5 });
  for (const gl of GLASS) {
    const box = gl.axis === 'x' ? { x0: gl.a, x1: gl.b, z0: gl.at - 0.04, z1: gl.at + 0.04 } : { x0: gl.at - 0.04, x1: gl.at + 0.04, z0: gl.a, z1: gl.b };
    colliders.push({ box, yTop: CEIL, yMin: TOP - 0.5 });
  }
  colliders.push({ box: { x0: CURTAIN.x0, x1: CURTAIN.x1, z0: CURTAIN.z - 0.1, z1: CURTAIN.z + 0.1 }, yTop: CEIL, yMin: TOP - 0.5 });
  for (const [x, z] of COLUMNS) colliders.push({ x, z, r: 0.14, yTop: CEIL, yMin: TOP - 0.5 });
  colliders.push(...furniture.colliders);
  const walls = [];
  const wall = (x0, z0, x1, z1, yMin, yMax) => walls.push({ x0, z0, x1, z1, yMin, yMax });
  // the plinth edge stops you down on the plaza (you can step off it, not climb it)
  const below = TOP - 0.3;
  wall(P.x0, P.z1, STEPS.x0, P.z1, -50, below);
  wall(STEPS.x1, P.z1, P.x1, P.z1, -50, below);
  wall(P.x0, P.z0, P.x1, P.z0, -50, below);
  wall(P.x0, P.z0, P.x0, P.z1, -50, below);
  wall(P.x1, P.z0, P.x1, P.z1, -50, below);
  wall(STEPS.x0, P.z1, STEPS.x0, STEPS_Z1 + STEPS.tread, -50, TOP - 0.9);
  wall(STEPS.x1, P.z1, STEPS.x1, STEPS_Z1 + STEPS.tread, -50, TOP - 0.9);
  // pools: you can step down into the water; the coping is a ledge you climb back over (controls.js)
  for (const p of [PB, PS]) {
    const ledge = (x0, z0, x1, z1) => walls.push({ x0, z0, x1, z1, yMin: -50, yMax: TOP - 0.2, ledge: true });
    ledge(p.x0, p.z0, p.x1, p.z0);
    ledge(p.x0, p.z1, p.x1, p.z1);
    ledge(p.x0, p.z0, p.x0, p.z1);
    ledge(p.x1, p.z0, p.x1, p.z1);
  }
  // the statue's pedestal rises out of the small pool
  colliders.push({ box: { x0: STATUE.x - 0.3, x1: STATUE.x + 0.3, z0: STATUE.z - 0.3, z1: STATUE.z + 0.3 }, yTop: STATUE.pedestal + 2, yMin: PS.floor - 0.5 });
  const ceilings = [(x, z) => (inRect(x, z, ROOF) ? CEIL : null)];

  // solid volumes a camera path must not cross (checked by the director for jumps)
  const obstacles = [
    { x0: P.x0, x1: P.x1, y0: GROUND - 2, y1: TOP - 0.25, z0: P.z0, z1: P.z1 },
    { x0: ROOF.x0, x1: ROOF.x1, y0: CEIL - 0.05, y1: CEIL + ROOF_T + 0.05, z0: ROOF.z0, z1: ROOF.z1 },
    { x0: BENCH.x0, x1: BENCH.x1, y0: TOP, y1: TOP + BENCH.h, z0: BENCH.z0, z1: BENCH.z1 },
    { x0: CURTAIN.x0, x1: CURTAIN.x1, y0: TOP, y1: CEIL, z0: CURTAIN.z - 0.1, z1: CURTAIN.z + 0.1 },
    { x0: STATUE.x - 0.35, x1: STATUE.x + 0.35, y0: PS.floor, y1: STATUE.pedestal + 2.0, z0: STATUE.z - 0.35, z1: STATUE.z + 0.35 },
  ];
  for (const w of WALLS) obstacles.push({ x0: w.x0, x1: w.x1, y0: TOP - 0.3, y1: CEIL + 0.05, z0: w.z0, z1: w.z1 });
  for (const c of colliders) if (c.box) obstacles.push({ ...c.box, y0: TOP - 0.3, y1: Math.min(c.yTop, CEIL) });
  for (const [x, z] of COLUMNS) obstacles.push({ x0: x - 0.14, x1: x + 0.14, y0: TOP, y1: CEIL, z0: z - 0.14, z1: z + 0.14 });

  // which pool (if any) is at x, z
  const poolAt = (x, z) => (inRect(x, z, PB) ? PB : inRect(x, z, PS) ? PS : null);

  return { group, surfaces, colliders, walls, ceilings, obstacles, furniture, statue, poolAt };
}
