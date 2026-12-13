import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A flat steel bar (w across, t thick) swept along a curve drawn in the y-z plane at x = xc.
function flatBar(points, xc, w = 0.045, t = 0.013, samples = 48) {
  const curve = new THREE.CatmullRomCurve3(points.map(([z, y]) => new THREE.Vector3(xc, y, z)), false, 'centripetal');
  const pos = [], nor = [], idx = [];
  const X = new THREE.Vector3(1, 0, 0);
  const frames = [];
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const c = curve.getPointAt(u), T = curve.getTangentAt(u);
    const N = new THREE.Vector3(0, -T.z, T.y).normalize(); // in-plane normal
    frames.push({ c, N });
  }
  // four long faces: +N, -N, +X, -X (each its own vertices for crisp edges)
  const faces = [
    [(f) => f.N, (f, s) => f.c.clone().addScaledVector(f.N, t / 2).addScaledVector(X, s * w / 2)],
    [(f) => f.N.clone().negate(), (f, s) => f.c.clone().addScaledVector(f.N, -t / 2).addScaledVector(X, -s * w / 2)],
    [() => X, (f, s) => f.c.clone().addScaledVector(X, w / 2).addScaledVector(f.N, -s * t / 2)],
    [() => X.clone().negate(), (f, s) => f.c.clone().addScaledVector(X, -w / 2).addScaledVector(f.N, s * t / 2)],
  ];
  for (const [nf, pf] of faces) {
    const base = pos.length / 3;
    for (const f of frames) {
      for (const s of [-1, 1]) {
        const p = pf(f, s), n = nf(f);
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z);
      }
    }
    for (let i = 0; i < samples; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  // make every triangle face outward (the strips above are not all wound the same way)
  fixWinding(geo);
  return { geo, curve };
}

function fixWinding(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, idx = geo.index.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3(), vn = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    a.fromBufferAttribute(p, idx[i]); b.fromBufferAttribute(p, idx[i + 1]); c.fromBufferAttribute(p, idx[i + 2]);
    fn.subVectors(b, a).cross(c.sub(a));
    vn.fromBufferAttribute(n, idx[i]);
    if (fn.dot(vn) < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
}

// Barcelona chair (1929): two X-shaped side frames, buttoned leather cushions on leather straps.
// Local space: seat front toward +z, floor at y = 0.
function chair(M) {
  const g = new THREE.Group();
  const A = [[0.36, 0.0], [0.33, 0.09], [0.22, 0.24], [0.04, 0.37], [-0.13, 0.49], [-0.235, 0.63], [-0.30, 0.78]];
  const Bp = [[0.375, 0.395], [0.25, 0.383], [0.1, 0.355], [-0.06, 0.3], [-0.2, 0.2], [-0.31, 0.09], [-0.365, 0.0]];
  const bars = [];
  let curveA = null;
  for (const xc of [-0.36, 0.36]) {
    const a = flatBar(A, xc), b = flatBar(Bp, xc);
    bars.push(a.geo, b.geo);
    curveA = a.curve;
  }
  const frame = new THREE.Mesh(mergeGeometries(bars), M.chrome);
  frame.castShadow = frame.receiveShadow = true;
  g.add(frame);

  // seat cushion, slightly raised at the front; tufted on top (box face order: +x -x +y -y +z -z)
  const P = M.leatherPlain, T = M.leather;
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.1, 0.7, 4, 0.04), [P, P, T, P, P, P]);
  seat.position.set(0, 0.405, 0.035);
  seat.rotation.x = -0.075;
  // back cushion, parallel to the upper part of the frame
  const pTop = curveA.getPointAt(0.86), pLow = curveA.getPointAt(0.52);
  const dir = new THREE.Vector3().subVectors(pTop, pLow).setX(0).normalize();
  const fwd = new THREE.Vector3(0, -dir.z, dir.y); // in front of the frame
  if (fwd.z < 0) fwd.negate();
  const back = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.52, 0.1, 4, 0.04), [P, P, P, P, T, P]);
  const mid = pLow.clone().lerp(pTop, 0.5).setX(0).addScaledVector(fwd, 0.064);
  back.position.copy(mid);
  const tilt = Math.atan2(dir.z, dir.y); // rotates the cushion's up axis onto the frame direction
  back.rotation.x = tilt;
  for (const c of [seat, back]) { c.castShadow = c.receiveShadow = true; g.add(c); }

  // leather straps between the frames (seen from behind and below)
  const strapGeo = new THREE.BoxGeometry(0.74, 0.006, 0.045);
  for (let i = 0; i < 4; i++) {
    const p = curveA.getPointAt(0.5 + i * 0.12);
    const s = new THREE.Mesh(strapGeo, M.strap);
    s.position.set(0, p.y, p.z).addScaledVector(fwd, -0.004);
    s.rotation.x = tilt + Math.PI / 2;
    s.castShadow = true;
    g.add(s);
  }
  for (let i = 0; i < 4; i++) {
    const z = 0.3 - i * 0.17;
    const s = new THREE.Mesh(strapGeo, M.strap);
    s.position.set(0, 0.395 - 0.08 * (0.3 - z) - 0.05, z);
    s.rotation.x = -0.075;
    g.add(s);
  }
  return g;
}

// Barcelona stool: X frames on both sides, one cushion
function stool(M) {
  const g = new THREE.Group();
  // X frames just inside the cushion's side edges; the top ends of the bars carry the cushion
  const X1 = [[0.27, 0.0], [0.17, 0.085], [0.0, 0.2], [-0.16, 0.29], [-0.255, 0.335]];
  const X2 = X1.map(([z, y]) => [-z, y]);
  const FX = 0.255, T = 0.012;
  const bars = [];
  for (const xc of [-FX, FX]) bars.push(flatBar(X1, xc, 0.04, T, 32).geo, flatBar(X2, xc, 0.04, T, 32).geo);
  // two flat rails joining the frames under the front and back edges of the cushion
  for (const z of [-0.236, 0.236]) {
    const r = new THREE.BoxGeometry(2 * FX + 0.04, 0.012, 0.035);
    r.translate(0, 0.335, z);
    r.deleteAttribute('uv');
    bars.push(r);
  }
  const frame = new THREE.Mesh(mergeGeometries(bars.map((b) => b.toNonIndexed())), M.chrome);
  frame.castShadow = frame.receiveShadow = true;
  // leather straps stretched between the rails
  const strapGeo = new THREE.BoxGeometry(0.045, 0.005, 0.47);
  for (let i = 0; i < 4; i++) {
    const st = new THREE.Mesh(strapGeo, M.strap);
    st.position.set(-0.15 + i * 0.1, 0.338, 0);
    g.add(st);
  }
  // the cushion rests on top of the bar ends and rails (bottom at 0.341)
  const P = M.leatherPlain, L = M.leather;
  const cush = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.09, 0.56, 4, 0.035), [P, P, L, P, P, P]);
  cush.position.set(0, 0.341 + 0.045 - 0.002, 0);
  cush.castShadow = cush.receiveShadow = true;
  g.add(frame, cush);
  return g;
}

export const CHAIRS = [{ x: -9.6, z: 0.55 }, { x: -8.0, z: 0.55 }];
export const STOOLS = [{ x: -9.6, z: 1.68 }, { x: -8.0, z: 1.68 }];
export const CARPET = { x0: -10.9, x1: -6.7, z0: -0.45, z1: 2.55, t: 0.012 };

export function buildFurniture({ M, top }) {
  const group = new THREE.Group();
  group.name = 'furniture';
  const y = top + CARPET.t;
  const carpet = new THREE.Mesh(new RoundedBoxGeometry(CARPET.x1 - CARPET.x0, CARPET.t, CARPET.z1 - CARPET.z0, 2, 0.004), M.carpet);
  carpet.position.set((CARPET.x0 + CARPET.x1) / 2, top + CARPET.t / 2, (CARPET.z0 + CARPET.z1) / 2);
  carpet.receiveShadow = true;
  group.add(carpet);
  const blobs = [], colliders = [];
  for (const c of CHAIRS) {
    const ch = chair(M);
    ch.position.set(c.x, y, c.z);
    group.add(ch);
    blobs.push([c.x, c.z - 0.02, 0.42, 0.44, y, 0.55]);
    colliders.push({ box: { x0: c.x - 0.39, x1: c.x + 0.39, z0: c.z - 0.38, z1: c.z + 0.4 }, yTop: y + 0.78, yMin: top - 0.5 });
  }
  for (const s of STOOLS) {
    const st = stool(M);
    st.position.set(s.x, y, s.z);
    group.add(st);
    blobs.push([s.x, s.z, 0.33, 0.34, y, 0.45]);
    colliders.push({ box: { x0: s.x - 0.3, x1: s.x + 0.3, z0: s.z - 0.29, z1: s.z + 0.29 }, yTop: y + 0.43, yMin: top - 0.5 });
  }
  return { group, blobs, colliders };
}
