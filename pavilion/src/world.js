import { terrainHeight } from './terrain.js';
import { clamp } from './util.js';

export const EYE = 1.68;

// Registry of walkable surfaces, obstacles, walls and ceilings (used by explore mode).
export class World {
  constructor() {
    this.surfaces = [];
    this.colliders = [];
    this.walls = [];
    this.ceilings = [];
  }

  // lowest overhead structure above feetY at (x, z), or Infinity
  ceilingAt(x, z, feetY) {
    let c = Infinity;
    for (const f of this.ceilings) {
      const h = f(x, z);
      if (h !== null && h !== undefined && h > feetY + 0.2 && h < c) c = h;
    }
    return c;
  }

  // Highest walkable surface at or below feetY + stepUp
  groundAt(x, z, feetY = Infinity, stepUp = 0.55) {
    let best = terrainHeight(x, z);
    let terrain = true;
    for (const s of this.surfaces) {
      const h = s(x, z);
      if (h === null || h === undefined) continue;
      if (h <= feetY + stepUp && h > best) { best = h; terrain = false; }
    }
    return { y: best, terrain };
  }

  // Highest surface regardless of feet (for scripted camera paths)
  topAt(x, z) {
    let best = terrainHeight(x, z);
    for (const s of this.surfaces) {
      const h = s(x, z);
      if (h !== null && h !== undefined && h > best) best = h;
    }
    return best;
  }

  // Push p out of obstacles. Returns the normal of the railing/wall touched (pointing toward p) or null.
  resolve(p, feetY, r = 0.32, ignoreWalls = false) {
    let contact = null;
    for (const c of this.colliders) {
      if (feetY > c.yTop - 0.1) continue;
      if (c.yMin !== undefined && feetY < c.yMin) continue; // e.g. furniture up on a platform
      if (c.box) {
        const cx = clamp(p.x, c.box.x0, c.box.x1), cz = clamp(p.z, c.box.z0, c.box.z1);
        const dx = p.x - cx, dz = p.z - cz;
        const d = Math.hypot(dx, dz);
        if (d < r) {
          if (d > 1e-5) { p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r; }
          else {
            const opts = [[c.box.x0 - r - p.x, 0], [c.box.x1 + r - p.x, 0], [0, c.box.z0 - r - p.z], [0, c.box.z1 + r - p.z]];
            opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
            p.x += opts[0][0]; p.z += opts[0][1];
          }
        }
        continue;
      }
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz), R = c.r + r;
      if (d < R && d > 1e-5) { p.x = c.x + (dx / d) * R; p.z = c.z + (dz / d) * R; }
    }
    if (ignoreWalls) return null;
    for (const w of this.walls) {
      if (feetY < w.yMin || feetY > w.yMax) continue;
      const abx = w.x1 - w.x0, abz = w.z1 - w.z0;
      const t = clamp(((p.x - w.x0) * abx + (p.z - w.z0) * abz) / (abx * abx + abz * abz), 0, 1);
      const cx = w.x0 + abx * t, cz = w.z0 + abz * t;
      const dx = p.x - cx, dz = p.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < r && d > 1e-5) {
        p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r;
        contact = { nx: dx / d, nz: dz / d, ledge: !!w.ledge };
      }
    }
    return contact;
  }
}
