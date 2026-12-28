import { clamp } from './util.js';

// Where one can stand and what one bumps into. Used by explore mode (walking) and by the camera director (eye height,
// jumps that must not cross a wall). A world describes itself once, with the helpers below:
//
//   const walk = new Walkable({ ground: (x, z) => terrain.height(x, z), bounds: { x0: -60, x1: 60, z0: -40, z1: 60 } });
//   walk.platform({ x0: -6, x1: 6, z0: -4, z1: 4 }, 0.45);      // a deck you can step onto
//   walk.box({ x0: 2, x1: 3, z0: 0, z1: 1 }, 0, 0.8);           // a crate: solid, and an obstacle for the camera
//   walk.post(4, 2, 0.15, 0, 3);                                // a column
export class Walkable {
  constructor({ ground = () => 0, bounds = null } = {}) {
    this.ground = ground;
    this.bounds = bounds;        // { x0, x1, z0, z1 }: the edge of the walkable world
    this.surfaces = [];          // (x, z) => height or null
    this.colliders = [];         // { box, yMin, yTop } or { x, z, r, yMin, yTop }
    this.walls = [];             // { x0, z0, x1, z1, yMin, yMax, ledge, vault }: railings and kerbs you cannot step over
    this.ceilings = [];          // (x, z) => height or null
    this.solids = [];            // volumes a camera must not cross: { x0, x1, y0, y1, z0, z1 }
    this.ladders = [];           // { x, z, top, outX, outZ }: ways out of deep water
  }

  static in(r, x, z) { return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1; }

  // ---------- describing the world ----------
  platform(rect, y, { depth = 0.3 } = {}) {
    this.surfaces.push((x, z) => (Walkable.in(rect, x, z) ? y : null));
    this.solids.push({ ...rect, y0: y - depth, y1: y - 0.02 });
    return this;
  }
  // a slope from height y0 at the low end of `axis` ('x' | 'z') to y1 at its high end; stairs feel right as a ramp too
  ramp(rect, axis, y0, y1) {
    const a = rect[`${axis}0`], b = rect[`${axis}1`];
    this.surfaces.push((x, z) => (Walkable.in(rect, x, z) ? y0 + (y1 - y0) * (((axis === 'x' ? x : z) - a) / (b - a)) : null));
    return this;
  }
  box(rect, y0, y1, { stand = true } = {}) {
    this.colliders.push({ box: rect, yMin: y0 - 0.5, yTop: y1 });
    if (stand) this.surfaces.push((x, z) => (Walkable.in(rect, x, z) ? y1 : null));
    this.solids.push({ ...rect, y0, y1 });
    return this;
  }
  post(x, z, r, y0, y1) {
    this.colliders.push({ x, z, r, yMin: y0 - 0.5, yTop: y1 });
    this.solids.push({ x0: x - r, x1: x + r, y0, y1, z0: z - r, z1: z + r });
    return this;
  }
  // ledge: a kerb you climb over by walking into it · vault: a railing you can jump over (walk into it + Space)
  fence(x0, z0, x1, z1, yMin, yMax, { ledge = false, vault = false } = {}) { this.walls.push({ x0, z0, x1, z1, yMin, yMax, ledge, vault }); return this; }
  ceiling(rect, y, thickness = 0.3) {
    this.ceilings.push((x, z) => (Walkable.in(rect, x, z) ? y : null));
    this.solids.push({ ...rect, y0: y, y1: y + thickness });
    return this;
  }
  // a basin sunk into a platform: you can step down into it and climb back over its edge
  basin(rect, floor, rim) {
    for (const [i, s] of this.surfaces.entries()) this.surfaces[i] = (x, z) => (Walkable.in(rect, x, z) ? null : s(x, z));
    this.surfaces.push((x, z) => (Walkable.in(rect, x, z) ? floor : null));
    const { x0, x1, z0, z1 } = rect;
    for (const [a, b, c, d] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [x0, z0, x0, z1], [x1, z0, x1, z1]]) this.fence(a, b, c, d, -50, rim - 0.2, { ledge: true });
    return this;
  }

  // ---------- asking it ----------
  // lowest thing overhead above feetY, or Infinity
  ceilingAt(x, z, feetY) {
    let c = Infinity;
    for (const f of this.ceilings) { const h = f(x, z); if (h != null && h > feetY + 0.2 && h < c) c = h; }
    return c;
  }
  // highest surface one can step on from feetY
  groundAt(x, z, feetY = Infinity, stepUp = 0.55) {
    let y = this.ground(x, z), terrain = true;
    for (const s of this.surfaces) { const h = s(x, z); if (h != null && h <= feetY + stepUp && h > y) { y = h; terrain = false; } }
    return { y, terrain };
  }
  outside(p) { const b = this.bounds; return !!b && (p.x < b.x0 || p.x > b.x1 || p.z < b.z0 || p.z > b.z1); }

  // push p out of solid things; returns the wall touched as { nx, nz, ledge, vault } (normal toward p), or null
  resolve(p, feetY, r = 0.3, ignoreWalls = false) {
    for (const c of this.colliders) {
      if (feetY > c.yTop - 0.1 || feetY < c.yMin) continue;
      if (c.box) {
        const b = c.box, cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (d > 1e-5) { p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; continue; }
        const out = [[b.x0 - r - p.x, 0], [b.x1 + r - p.x, 0], [0, b.z0 - r - p.z], [0, b.z1 + r - p.z]].sort((a, q) => Math.abs(a[0] + a[1]) - Math.abs(q[0] + q[1]))[0];
        p.x += out[0]; p.z += out[1];
        continue;
      }
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), R = c.r + r;
      if (d < R && d > 1e-5) { p.x = c.x + (dx / d) * R; p.z = c.z + (dz / d) * R; }
    }
    let contact = null;
    if (ignoreWalls) return contact;
    for (const w of this.walls) {
      if (feetY < w.yMin || feetY > w.yMax) continue;
      const ax = w.x1 - w.x0, az = w.z1 - w.z0, t = clamp(((p.x - w.x0) * ax + (p.z - w.z0) * az) / (ax * ax + az * az), 0, 1);
      const cx = w.x0 + ax * t, cz = w.z0 + az * t, dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d < r && d > 1e-5) { p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; contact = { nx: dx / d, nz: dz / d, ledge: w.ledge, vault: w.vault }; }
    }
    return contact;
  }
}
