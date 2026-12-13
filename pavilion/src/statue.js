import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

// A slender bronze figure, arms raised against the morning light (a nod to Georg Kolbe's "Morning",
// which stood in the original pavilion; this one is a generic figure). It is modelled as a smooth union of
// tapered capsules (a signed distance field) and meshed once with marching cubes.

const v = (x, y, z) => [x, y, z];
// [a, b, ra, rb, k(blend)]
const LIMBS = [
  // legs: left carries the weight, right relaxed, knee forward
  [v(0.075, 0.075, -0.01), v(0.07, 0.5, 0.02), 0.03, 0.046, 0.02],
  [v(0.07, 0.5, 0.02), v(0.085, 0.925, 0.0), 0.047, 0.074, 0.03],
  [v(-0.115, 0.09, -0.065), v(-0.085, 0.5, 0.065), 0.029, 0.045, 0.02],
  [v(-0.085, 0.5, 0.065), v(-0.085, 0.905, 0.0), 0.046, 0.072, 0.03],
  // feet
  [v(0.075, 0.075, -0.01), v(0.085, 0.022, 0.15), 0.03, 0.021, 0.02],
  [v(-0.115, 0.09, -0.065), v(-0.135, 0.022, 0.075), 0.029, 0.021, 0.02],
  // calves
  [v(0.07, 0.24, 0.0), v(0.07, 0.4, 0.0), 0.04, 0.046, 0.03],
  [v(-0.1, 0.26, -0.02), v(-0.09, 0.42, 0.035), 0.039, 0.045, 0.03],
  // pelvis, waist, chest
  [v(0.085, 0.93, -0.01), v(-0.085, 0.905, -0.01), 0.1, 0.1, 0.05],
  [v(0.0, 0.93, -0.01), v(0.0, 1.1, 0.0), 0.11, 0.085, 0.06],
  [v(0.0, 1.1, 0.0), v(0.0, 1.3, 0.012), 0.085, 0.105, 0.06],
  [v(0.0, 1.3, 0.012), v(0.0, 1.42, -0.01), 0.105, 0.09, 0.05],
  // shoulders (tilted against the hips)
  [v(0.16, 1.435, -0.01), v(-0.16, 1.452, -0.01), 0.05, 0.05, 0.05],
  // neck and head
  [v(0.0, 1.44, -0.005), v(0.006, 1.565, 0.018), 0.045, 0.037, 0.03],
  // arms: raised, the hands meeting above the head
  [v(0.16, 1.435, -0.01), v(0.25, 1.67, 0.04), 0.042, 0.032, 0.025],
  [v(0.25, 1.67, 0.04), v(0.105, 1.835, 0.07), 0.031, 0.023, 0.02],
  [v(0.105, 1.835, 0.07), v(0.035, 1.885, 0.066), 0.022, 0.014, 0.012],
  [v(-0.16, 1.452, -0.01), v(-0.265, 1.665, 0.025), 0.042, 0.032, 0.025],
  [v(-0.265, 1.665, 0.025), v(-0.12, 1.81, 0.075), 0.031, 0.023, 0.02],
  [v(-0.12, 1.81, 0.075), v(-0.045, 1.86, 0.07), 0.022, 0.014, 0.012],
];
// spheres: [centre, radius, k]
const BALLS = [
  [v(0.064, 1.285, 0.066), 0.048, 0.04],
  [v(-0.064, 1.285, 0.066), 0.048, 0.04],
  [v(0.062, 0.915, -0.058), 0.082, 0.05],
  [v(-0.062, 0.9, -0.058), 0.082, 0.05],
];
const HEAD = { c: v(0.012, 1.65, 0.03), r: v(0.074, 0.098, 0.086), tilt: 0.18 };

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdf(px, py, pz) {
  let d = 1e9;
  for (const [a, b, ra, rb, k] of LIMBS) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const qx = px - a[0], qy = py - a[1], qz = pz - a[2];
    const t = Math.min(1, Math.max(0, (qx * bx + qy * by + qz * bz) / (bx * bx + by * by + bz * bz)));
    const dx = qx - bx * t, dy = qy - by * t, dz = qz - bz * t;
    const di = Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * t);
    d = smin(d, di, k);
  }
  for (const [c, r, k] of BALLS) {
    const dx = px - c[0], dy = py - c[1], dz = pz - c[2];
    d = smin(d, Math.sqrt(dx * dx + dy * dy + dz * dz) - r, k);
  }
  // head: an ellipsoid, tipped back a little (face toward the raised hands)
  const hx = px - HEAD.c[0], hy0 = py - HEAD.c[1], hz0 = pz - HEAD.c[2];
  const ct = Math.cos(HEAD.tilt), st = Math.sin(HEAD.tilt);
  const hy = hy0 * ct - hz0 * st, hz = hy0 * st + hz0 * ct;
  const ex = hx / HEAD.r[0], ey = hy / HEAD.r[1], ez = hz / HEAD.r[2];
  const el = Math.sqrt(ex * ex + ey * ey + ez * ez);
  d = smin(d, (el - 1) * Math.min(HEAD.r[0], HEAD.r[1], HEAD.r[2]), 0.03);
  return d;
}

export function buildStatue({ M, x, z, y, facing = 0 }) {
  const group = new THREE.Group();
  group.name = 'statue';
  const res = 104;
  // grid box (figure space): half extents and centre
  const S = { x: 0.42, y: 1.0, z: 0.26 }, C = { x: 0, y: 0.97, z: 0.02 };
  const mc = new MarchingCubes(res, M.bronze, false, false, 220000);
  mc.isolation = 80;
  const f = mc.field, half = res / 2;
  for (let k = 0; k < res; k++) {
    const pz = C.z + ((k - half) / half) * S.z;
    for (let j = 0; j < res; j++) {
      const py = C.y + ((j - half) / half) * S.y;
      const row = j * res + k * res * res;
      for (let i = 0; i < res; i++) {
        const px = C.x + ((i - half) / half) * S.x;
        const d = Math.max(-0.05, Math.min(0.05, sdf(px, py, pz)));
        f[row + i] = 80 - d * 4000;
      }
    }
  }
  mc.update();
  const n = mc.count;
  const pos = mc.positionArray.slice(0, n * 3), nor = mc.normalArray.slice(0, n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = C.x + pos[i * 3] * S.x;
    pos[i * 3 + 1] = C.y + pos[i * 3 + 1] * S.y;
    pos[i * 3 + 2] = C.z + pos[i * 3 + 2] * S.z;
    // normals of a non-uniformly scaled field: divide by the scale, renormalize
    const nx = nor[i * 3] / S.x, ny = nor[i * 3 + 1] / S.y, nz = nor[i * 3 + 2] / S.z;
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.computeBoundingSphere();
  mc.geometry.dispose();
  const fig = new THREE.Mesh(geo, M.bronze);
  fig.castShadow = fig.receiveShadow = true;
  // small bronze base plate
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.34), M.bronze);
  plate.position.y = 0.0175;
  plate.castShadow = plate.receiveShadow = true;
  fig.position.y = 0.035;
  const body = new THREE.Group();
  body.add(plate, fig);
  body.rotation.y = facing;
  group.add(body);
  group.position.set(x, y, z);
  return { group, height: 1.9 };
}
