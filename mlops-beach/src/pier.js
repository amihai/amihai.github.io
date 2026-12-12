import * as THREE from 'three';
import { mulberry32, addShaderHook, canvasTexture, clamp, lerp } from './util.js';
import { terrainHeight } from './terrain.js';
import { makeBench } from './props.js';

export const PIER = {
  x: 0, halfWidth: 1.6, deckY: 2.6, zStart: 30, zRampEnd: 40, zEnd: -50,
  head: { x0: -9, x1: 9, z0: -62, z1: -50 },
  stairs: { x0: -5.2, x1: -1.6, z0: 14.4, z1: 16.0 },
  dock: { x0: 3.4, x1: 9.0, z0: -75, z1: -66.4, y: 0.45 },
  gangway: { x: 6.2, zTop: -62, zBottom: -66.4, halfWidth: 0.55 },
};

// Instanced wood: texture coordinates from the real (scaled) local position, grain along the longest axis.
// aUvT.zw = per-instance texture offset (planks pick one of the 5 board strips of the texture).
function woodMaterial(tex, color, AP, { cyl = false } = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: tex.diff, normalMap: tex.nor, roughnessMap: tex.arm, color, roughness: 1, metalness: 0,
    normalScale: new THREE.Vector2(1.2, 1.2),
  });
  addShaderHook(m, cyl ? 'woodCyl' : 'woodBox', (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aUvT;\nattribute float aSwap;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
{
  vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec3 lp = position * sc;
  vec2 tuv;
${cyl ? `  tuv = vec2(atan(position.z, position.x) / 6.2831853 + 0.5, lp.y / 0.7);` : `
  vec3 an = abs(normal);
  int la = sc.x > sc.y ? (sc.x > sc.z ? 0 : 2) : (sc.y > sc.z ? 1 : 2);
  if (an.x > 0.5) tuv = la == 1 ? vec2(lp.z, lp.y) : vec2(lp.y, lp.z);
  else if (an.y > 0.5) tuv = la == 0 ? vec2(lp.z, lp.x) : vec2(lp.x, lp.z);
  else tuv = la == 0 ? vec2(lp.y, lp.x) : vec2(lp.x, lp.y);
  tuv /= 0.7;`}
  tuv += aUvT.zw;
#ifdef USE_MAP
  vMapUv = tuv;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = tuv;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = tuv;
#endif
}`);
  });
  AP.patch(m);
  return m;
}

class InstBuilder {
  constructor() { this.items = []; }
  add(pos, quat, scale, uvT = [1, 1, 0, 0], swap = 0) { this.items.push({ pos, quat, scale, uvT, swap }); }
  build(geo, mat, { cast = true, receive = true } = {}) {
    const n = this.items.length;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const uvT = new Float32Array(n * 4), sw = new Float32Array(n);
    const m = new THREE.Matrix4();
    this.items.forEach((it, i) => {
      m.compose(it.pos, it.quat, it.scale);
      mesh.setMatrixAt(i, m);
      uvT.set(it.uvT, i * 4);
      sw[i] = it.swap;
    });
    geo = geo.clone();
    geo.setAttribute('aUvT', new THREE.InstancedBufferAttribute(uvT, 4));
    geo.setAttribute('aSwap', new THREE.InstancedBufferAttribute(sw, 1));
    mesh.geometry = geo;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.computeBoundingSphere();
    return mesh;
  }
}

const Q0 = new THREE.Quaternion();
const qFromEuler = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildPier({ planks, models, AP, ocean }) {
  const group = new THREE.Group();
  group.name = 'pier';
  const rnd = mulberry32(42);
  const P = PIER;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 14, 1);
  cyl.translate(0, 0.5, 0);

  const deckMat = woodMaterial(planks, new THREE.Color(1.75, 1.68, 1.58), AP);
  const beamMat = woodMaterial(planks, new THREE.Color(1.15, 1.05, 0.95), AP);
  const pileMat = woodMaterial(planks, new THREE.Color(1.05, 0.98, 0.9), AP, { cyl: true });
  const railMat = woodMaterial(planks, new THREE.Color(1.9, 1.85, 1.75), AP);

  // ---------------- deck planks ----------------
  const pk = new InstBuilder();
  const plankW = 0.14, gap = 0.014, thick = 0.045;
  const plankAt = (cx, cz, len, y, tiltX = 0) => {
    const strip = Math.floor(rnd() * 5);
    const q = qFromEuler(tiltX + (rnd() - 0.5) * 0.004, 0, (rnd() - 0.5) * 0.006);
    pk.add(V(cx, y - thick / 2 + (rnd() - 0.5) * 0.006, cz), q, V(len, thick, plankW),
      [1, 1, strip / 5 + 0.1, rnd()], 0);
  };
  // walkway (incl. ramp)
  for (let z = P.zRampEnd; z > P.zEnd + plankW / 2; z -= plankW + gap) {
    let y = P.deckY, tilt = 0;
    if (z > P.zStart) {
      const yEnd = terrainHeight(0, P.zRampEnd) + 0.12;
      const t = (z - P.zStart) / (P.zRampEnd - P.zStart);
      y = lerp(P.deckY, yEnd, t);
      tilt = Math.atan2(P.deckY - yEnd, P.zRampEnd - P.zStart);
    }
    plankAt(P.x, z, P.halfWidth * 2, y, tilt);
  }
  // head (3 staggered plank segments per row)
  for (let z = P.head.z1 - plankW / 2; z > P.head.z0; z -= plankW + gap) {
    const split = (rnd() - 0.5) * 3;
    const a = P.head.x0, b = -3 + split, c = 3 + split, d = P.head.x1;
    for (const [x0, x1] of [[a, b], [b, c], [c, d]]) plankAt((x0 + x1) / 2, z, x1 - x0 - 0.01, P.deckY);
  }
  // stairs treads (west side, going down to the beach)
  const st = P.stairs;
  const beachY = terrainHeight(st.x0 - 0.3, (st.z0 + st.z1) / 2);
  const nSteps = Math.max(4, Math.round((P.deckY - beachY) / 0.17));
  for (let i = 1; i < nSteps; i++) {
    const t = i / nSteps;
    const x = lerp(st.x0, st.x1, t);
    const y = lerp(beachY, P.deckY, t);
    for (let k = 0; k < 2; k++) {
      const strip = Math.floor(rnd() * 5);
      pk.add(V(x - 0.08 + k * 0.155, y - 0.02, (st.z0 + st.z1) / 2), Q0, V(0.145, 0.04, st.z1 - st.z0),
        [1, 1, strip / 5 + 0.1, rnd()], 0);
    }
  }
  group.add(pk.build(box, deckMat));

  // ---------------- substructure ----------------
  const bm = new InstBuilder();
  const piles = new InstBuilder();
  const colliders = [];
  const beamY = P.deckY - thick;
  const pileAt = (x, z, topY) => {
    const ground = terrainHeight(x, z);
    const bottom = ground - 1.2;
    const len = topY - bottom;
    const r = 0.16 + rnd() * 0.03;
    const q = qFromEuler((rnd() - 0.5) * 0.02, rnd() * 6.28, (rnd() - 0.5) * 0.02);
    piles.add(V(x, bottom, z), q, V(r * 2, len, r * 2), [1.0, len / 0.7, rnd(), rnd()], 0);
    colliders.push({ x, z, r: r + 0.05, yTop: topY });
  };
  // stringers along the walkway
  for (const sx of [-1.45, -0.5, 0.5, 1.45]) {
    for (let z0 = P.zStart; z0 > P.zEnd; z0 -= 10) {
      const z1 = Math.max(z0 - 10, P.zEnd);
      const len = z0 - z1;
      bm.add(V(P.x + sx, beamY - 0.11, (z0 + z1) / 2), Q0, V(0.08, 0.22, len), [0.12, len / 0.7, rnd(), rnd()], 0);
    }
  }
  // bents: cap beam + 2 piles + X-brace
  for (let z = P.zStart - 1; z > P.zEnd - 0.5; z -= 3.2) {
    const capY = beamY - 0.22 - 0.13;
    bm.add(V(P.x, capY, z), Q0, V(4.0, 0.26, 0.26), [0.37, 4.0 / 0.7, rnd(), rnd()], 1);
    pileAt(P.x - 1.75, z, capY + 0.13);
    pileAt(P.x + 1.75, z, capY + 0.13);
    const ground = terrainHeight(P.x, z);
    const braceBottom = Math.max(ground + 0.3, 0.7);
    const h = capY - 0.2 - braceBottom;
    if (h > 0.6 && ground < -0.4) {
      const len = Math.hypot(3.5, h);
      const ang = Math.atan2(h, 3.5);
      const cy = braceBottom + h / 2;
      bm.add(V(P.x, cy, z + 0.22), qFromEuler(0, 0, ang), V(len, 0.2, 0.05), [0.28, len / 0.7, rnd(), rnd()], 1);
      bm.add(V(P.x, cy, z - 0.22), qFromEuler(0, 0, -ang), V(len, 0.2, 0.05), [0.28, len / 0.7, rnd(), rnd()], 1);
    }
  }
  // head substructure: grid of piles + caps
  for (let x = P.head.x0 + 0.6; x <= P.head.x1 - 0.5; x += 3.0) {
    for (let z = P.head.z1 - 0.8; z >= P.head.z0 + 0.4; z -= 3.0) {
      if (Math.abs(x) < 2.2 && z > P.head.z1 - 2) continue;
      pileAt(x, z, beamY - 0.22);
    }
  }
  for (let z = P.head.z1 - 0.8; z >= P.head.z0 + 0.4; z -= 3.0) {
    bm.add(V(0, beamY - 0.35, z), Q0, V(18.4, 0.26, 0.26), [0.37, 18.4 / 0.7, rnd(), rnd()], 1);
  }
  for (let x = P.head.x0 + 0.3; x <= P.head.x1 - 0.2; x += 1.2) {
    bm.add(V(x, beamY - 0.11, (P.head.z0 + P.head.z1) / 2), Q0, V(0.08, 0.22, 12), [0.12, 12 / 0.7, rnd(), rnd()], 0);
  }
  // fascia boards around the deck edges
  for (const sx of [-1, 1]) {
    bm.add(V(P.x + sx * (P.halfWidth + 0.03), P.deckY - 0.16, (P.zStart + P.zEnd) / 2), Q0, V(0.05, 0.3, P.zStart - P.zEnd),
      [0.4, (P.zStart - P.zEnd) / 0.7, rnd(), 0], 0);
  }
  // ramp substructure (shore end): inclined stringers resting on posts
  {
    const yEnd = terrainHeight(0, P.zRampEnd) + 0.12;
    const rampY = (z) => lerp(P.deckY, yEnd, (z - P.zStart) / (P.zRampEnd - P.zStart));
    const len = Math.hypot(P.zRampEnd - P.zStart, P.deckY - yEnd);
    const ang = Math.atan2(P.deckY - yEnd, P.zRampEnd - P.zStart);
    for (const sx of [-1.45, -0.5, 0.5, 1.45]) {
      const zm = (P.zStart + P.zRampEnd) / 2;
      bm.add(V(P.x + sx, rampY(zm) - thick - 0.13, zm), qFromEuler(ang, 0, 0), V(0.08, 0.22, len), [1, 1, rnd(), rnd()], 0);
    }
    for (const zp of [P.zStart + 3.2, P.zStart + 6.6]) {
      const top = rampY(zp) - thick - 0.24;
      bm.add(V(P.x, top - 0.12, zp), Q0, V(3.6, 0.22, 0.22), [1, 1, rnd(), rnd()], 0);
      for (const sx of [-1.6, 1.6]) {
        const g0 = terrainHeight(P.x + sx, zp) - 0.6;
        const h = top - 0.22 - g0;
        if (h > 0.05) bm.add(V(P.x + sx, g0 + h / 2, zp), Q0, V(0.2, h, 0.2), [1, 1, rnd(), rnd()], 0);
      }
    }
  }
  group.add(bm.build(box, beamMat));
  group.add(piles.build(cyl, pileMat));

  // ---------------- railings ----------------
  const rl = new InstBuilder();
  const walls = [];
  const railH = 1.05;
  const railLine = (x0, z0, x1, z1, y = P.deckY) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const q = qFromEuler(0, ang, 0);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    rl.add(V(mx, y + railH, mz), q, V(0.13, 0.065, len), [0.18, len / 0.7, Math.floor(rnd() * 5) / 5, rnd()], 0);
    rl.add(V(mx, y + 0.55, mz), q, V(0.05, 0.1, len), [0.15, len / 0.7, Math.floor(rnd() * 5) / 5, rnd()], 0);
    const n = Math.max(1, Math.round(len / 2.0));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      rl.add(V(lerp(x0, x1, t), y + railH / 2, lerp(z0, z1, t)), q, V(0.1, railH, 0.1), [0.15, railH / 0.7, rnd(), rnd()], 0);
    }
    walls.push({ x0, z0, x1, z1, yMin: y - 0.3, yMax: y + 1.2 });
  };
  const hw = P.halfWidth;
  railLine(-hw, P.zStart, -hw, P.stairs.z1);
  railLine(-hw, P.stairs.z0, -hw, P.zEnd);
  railLine(hw, P.zStart, hw, P.zEnd);
  railLine(-hw, P.zEnd, P.head.x0, P.zEnd);
  railLine(hw, P.zEnd, P.head.x1, P.zEnd);
  // west side of the head: opening at the swim ladder
  const ladderZ = P.head.z0 + 4.5;
  railLine(P.head.x0, P.head.z1, P.head.x0, ladderZ + 0.6);
  railLine(P.head.x0, ladderZ - 0.6, P.head.x0, P.head.z0);
  railLine(P.head.x1, P.head.z1, P.head.x1, P.head.z0);
  railLine(P.head.x0, P.head.z0, P.gangway.x - 0.7, P.head.z0);
  railLine(P.gangway.x + 0.7, P.head.z0, P.head.x1, P.head.z0);
  // stair side rails
  {
    const s = P.stairs;
    for (const z of [s.z0 - 0.05, s.z1 + 0.05]) {
      const len = Math.hypot(s.x1 - s.x0, P.deckY - beachY);
      const ang = Math.atan2(P.deckY - beachY, s.x1 - s.x0);
      rl.add(V((s.x0 + s.x1) / 2, (beachY + P.deckY) / 2 + railH, z), qFromEuler(0, 0, ang), V(len, 0.065, 0.12),
        [0.18, len / 0.7, rnd(), 0], 1);
      rl.add(V(s.x0 + 0.05, beachY + railH / 2, z), Q0, V(0.1, railH, 0.1), [0.15, 1, rnd(), 0], 0);
      walls.push({ x0: s.x0, z0: z, x1: s.x1, z1: z, yMin: -5, yMax: 10 });
    }
    // stringers under the stairs
    for (const z of [s.z0 + 0.1, s.z1 - 0.1]) {
      const len = Math.hypot(s.x1 - s.x0, P.deckY - beachY);
      const ang = Math.atan2(P.deckY - beachY, s.x1 - s.x0);
      rl.add(V((s.x0 + s.x1) / 2, (beachY + P.deckY) / 2 - 0.15, z), qFromEuler(0, 0, ang), V(len, 0.24, 0.06), [0.3, len / 0.7, rnd(), 0], 1);
    }
  }
  group.add(rl.build(box, railMat));

  // ---------------- props on the pier ----------------
  const lamps = [];
  if (models.lamp) {
    let side = 1;
    for (let z = P.zStart - 6; z > P.zEnd + 4; z -= 20) {
      const l = models.lamp.clone(true);
      l.position.set(P.x + side * (hw - 0.3), P.deckY, z);
      l.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      group.add(l);
      lamps.push(l);
      colliders.push({ x: l.position.x, z, r: 0.2, yTop: P.deckY + 4 });
      side = -side;
    }
    for (const [x, z] of [[P.head.x0 + 0.55, P.head.z1 - 0.55], [P.head.x1 - 0.55, P.head.z0 + 0.55]]) {
      const l = models.lamp.clone(true);
      l.position.set(x, P.deckY, z);
      l.rotation.y = Math.PI;
      group.add(l);
      lamps.push(l);
      colliders.push({ x, z, r: 0.2, yTop: P.deckY + 4 });
    }
  }
  {
    for (const [x, z, ry] of [[-4.5, P.head.z0 + 0.9, Math.PI], [-1.2, P.head.z0 + 0.9, Math.PI], [P.head.x1 - 0.9, -58.3, Math.PI / 2]]) {
      const b = makeBench();
      b.position.set(x, P.deckY, z);
      b.rotation.y = ry;
      group.add(b);
      colliders.push({ x, z, r: 0.75, yTop: P.deckY + 1 });
    }
  }
  if (models.lifebuoy) {
    const lb = models.lifebuoy.clone(true);
    lb.rotation.set(0, 0, Math.PI / 2);
    lb.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(lb);
    const c = bb.getCenter(new THREE.Vector3());
    // hang it on the outer face of the east railing (clear of the 0.13 m top rail)
    lb.position.set(P.head.x1 + 0.1 + (c.x - bb.min.x) - c.x, P.deckY + 0.68 - c.y, P.head.z1 - 5.0 - c.z);
    group.add(lb);
  }

  // hut (bait & tackle shed) on the head, north-east corner
  {
    const hut = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: 0xd9d4c7, roughness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x2e5d7a, roughness: 0.7 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.55, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0d1418, roughness: 0.08, metalness: 0.0 });
    const W = 4.2, Dp = 3.0, H = 2.5;
    const walls3 = new THREE.Mesh(new THREE.BoxGeometry(W, H, Dp), paint);
    walls3.position.y = H / 2;
    hut.add(walls3);
    const sidingTex = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y + 3, w, 6); }
    }, { srgb: false });
    sidingTex.repeat.set(2, 3);
    paint.bumpMap = sidingTex; paint.bumpScale = 1.5;
    const roofG = new THREE.BoxGeometry(W + 0.5, 0.1, Dp / 2 / Math.cos(0.32) + 0.35);
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(roofG, roof);
      r.position.set(0, H + 0.42, s * Dp / 4);
      r.rotation.x = s * 0.32;
      r.castShadow = r.receiveShadow = true;
      hut.add(r);
    }
    const gable = new THREE.Shape([new THREE.Vector2(-Dp / 2, 0), new THREE.Vector2(Dp / 2, 0), new THREE.Vector2(0, 0.5)]);
    for (const s of [-1, 1]) {
      const gm = new THREE.Mesh(new THREE.ShapeGeometry(gable), paint);
      gm.rotation.y = Math.PI / 2 * s;
      gm.position.set(s * W / 2, H, 0);
      hut.add(gm);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.0, 0.06), trim);
    door.position.set(-0.8, 1.0, -Dp / 2 - 0.02);
    hut.add(door);
    for (const x of [0.9]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.05), glass);
      win.position.set(x, 1.55, -Dp / 2 - 0.02);
      hut.add(win);
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.96, 0.04), trim);
      fr.position.set(x, 1.55, -Dp / 2 - 0.005);
      hut.add(fr);
    }
    const signTex = canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = '#1f4a63'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f3efe4'; g.font = 'bold 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('BAIT & TACKLE', w / 2, h / 2 + 4);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.62), new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 }));
    sign.position.set(0, H + 0.05, -Dp / 2 - 0.06);
    sign.rotation.y = Math.PI;
    hut.add(sign);
    hut.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const hz = P.head.z1 - 2.0;
    hut.position.set(5.9, P.deckY, hz);
    hut.rotation.y = Math.PI;
    group.add(hut);
    colliders.push({ box: { x0: 5.9 - 2.2, x1: 5.9 + 2.2, z0: hz - 1.6, z1: hz + 1.6 }, yTop: P.deckY + 3 });
  }

  // flagpole with a waving "blue flag"
  const flagTime = { value: 0 };
  {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 7, 10), new THREE.MeshStandardMaterial({ color: 0xdedede, metalness: 0.8, roughness: 0.3 }));
    pole.position.set(-8.3, P.deckY + 3.5, P.head.z0 + 0.7);
    pole.castShadow = true;
    group.add(pole);
    const flagTex = canvasTexture(512, 340, (g, w, h) => {
      g.fillStyle = '#0a4f9c'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff'; g.lineWidth = 18;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        for (let x = 60; x <= 450; x += 6) { const y = 150 + i * 46 + Math.sin(x * 0.035) * 14; x === 60 ? g.moveTo(x, y) : g.lineTo(x, y); }
        g.stroke();
      }
      g.fillStyle = '#fff'; g.font = 'bold 54px Helvetica, Arial'; g.textAlign = 'center'; g.fillText('MLOps', w / 2, 92);
    });
    const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 });
    addShaderHook(flagMat, 'flag', (shader) => {
      shader.uniforms.uFlagTime = flagTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uFlagTime;')
        .replace('#include <beginnormal_vertex>', `
float fx = position.x + 0.9;
float fw = fx * 0.55;
float phs = fx * 3.2 - uFlagTime * 7.0;
vec3 objectNormal = normalize(vec3(-cos(phs) * 3.2 * 0.16 * fw, 0.0, 1.0));
#ifdef USE_TANGENT
vec3 objectTangent = vec3(tangent.xyz);
#endif`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
transformed.z += sin(phs) * 0.16 * fw + sin(fx * 1.3 - uFlagTime * 2.3) * 0.08 * fw;
transformed.y -= fx * fx * 0.04;`);
    });
    const flagGeo = new THREE.PlaneGeometry(1.8, 1.2, 30, 12);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.rotation.y = 0.9;
    flag.castShadow = true;
    group.add(flag);
    flag.position.set(-8.3 + Math.cos(0.9) * 0.94, P.deckY + 6.35, P.head.z0 + 0.7 - Math.sin(0.9) * 0.94);
  }

  // ladder down to the water (west side of the head)
  {
    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, metalness: 0.9, roughness: 0.35 });
    const lx = P.head.x0 - 0.12, lz = ladderZ;
    for (const dz of [-0.28, 0.28]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4.4, 8), steel);
      rail.position.set(lx, P.deckY - 1.0, lz + dz);
      group.add(rail);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 6, 12, Math.PI), steel);
      hook.position.set(lx + 0.3, P.deckY + 1.2, lz + dz);
      hook.rotation.y = Math.PI / 2;
      hook.rotation.x = Math.PI / 2;
      group.add(hook);
    }
    for (let y = P.deckY - 0.3; y > -1.5; y -= 0.3) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), steel);
      rung.rotation.x = Math.PI / 2;
      rung.position.set(lx, y, lz);
      group.add(rung);
    }
  }

  // ---------------- floating dock + gangway ----------------
  const dock = new THREE.Group();
  const D = P.dock;
  const dW = D.x1 - D.x0, dL = D.z1 - D.z0;
  {
    const dk = new InstBuilder();
    for (let z = -dL / 2 + 0.08; z < dL / 2; z += plankW + gap) {
      dk.add(V(0, 0, z), Q0, V(dW, 0.045, plankW), [1, 1, Math.floor(rnd() * 5) / 5 + 0.1, rnd()], 0);
    }
    dock.add(dk.build(box, deckMat));
    const fr = new InstBuilder();
    for (const sx of [-1, 1]) fr.add(V(sx * dW / 2, -0.12, 0), Q0, V(0.12, 0.25, dL), [0.2, dL / 0.7, 0, rnd()], 0);
    for (const sz of [-1, 1]) fr.add(V(0, -0.12, sz * dL / 2), Q0, V(dW, 0.25, 0.12), [0.2, dW / 0.7, 0, rnd()], 1);
    dock.add(fr.build(box, beamMat));
    const floatMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.45 });
    const fg = new THREE.CylinderGeometry(0.32, 0.32, dW - 0.6, 18);
    fg.rotateZ(Math.PI / 2);
    for (let z = -dL / 2 + 0.9; z < dL / 2; z += 1.9) {
      const f = new THREE.Mesh(fg, floatMat);
      f.position.set(0, -0.42, z);
      dock.add(f);
    }
    const cleatMat = new THREE.MeshStandardMaterial({ color: 0x8c9296, metalness: 0.85, roughness: 0.35 });
    for (const z of [-dL / 2 + 1, 0, dL / 2 - 1]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.32), cleatMat);
      c.position.set(dW / 2 - 0.12, 0.06, z);
      dock.add(c);
    }
  }
  dock.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.add(dock);

  const gangway = new THREE.Group();
  {
    const gk = new InstBuilder();
    const len = 4.8;
    for (let z = 0.1; z < len; z += 0.3) gk.add(V(0, 0, -z), Q0, V(1.1, 0.04, 0.26), [1, 1, Math.floor(rnd() * 5) / 5 + 0.1, rnd()], 0);
    gangway.add(gk.build(box, deckMat));
    const alu = new THREE.MeshStandardMaterial({ color: 0xb9c0c4, metalness: 0.9, roughness: 0.3 });
    for (const sx of [-0.58, 0.58]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, len), alu);
      side.position.set(sx, -0.04, -len / 2);
      gangway.add(side);
      const hr = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), alu);
      hr.rotation.x = Math.PI / 2;
      hr.position.set(sx, 0.95, -len / 2);
      gangway.add(hr);
      for (let k = 0; k <= 3; k++) {
        const pst = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.95, 6), alu);
        pst.position.set(sx, 0.47, -0.2 - k * (len - 0.4) / 3);
        gangway.add(pst);
      }
    }
    gangway.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }
  group.add(gangway);

  const state = { dockY: D.y, dockPitch: 0, dockRoll: 0 };
  // swimmers bump into the floating dock (its top follows the waves)
  // (only below the deck: people standing on the dock are not pushed off)
  colliders.push({ box: { x0: D.x0, x1: D.x1, z0: D.z0, z1: D.z1 }, get yTop() { return state.dockY - 0.25; } });
  const cx = (D.x0 + D.x1) / 2, cz = (D.z0 + D.z1) / 2;
  const top = new THREE.Vector3(P.gangway.x, P.deckY, P.gangway.zTop + 0.1);

  function update(time) {
    flagTime.value = time;
    // float the dock on the waves
    const h = (x, z) => ocean.heightAt(x, z, time);
    const hN = h(cx, D.z1), hS = h(cx, D.z0), hE = h(D.x1, cz), hW = h(D.x0, cz);
    const target = (hN + hS + hE + hW) / 4 + D.y;
    state.dockY = lerp(state.dockY, target, 0.08);
    state.dockPitch = lerp(state.dockPitch, Math.atan2(hN - hS, dL) * 0.6, 0.08);
    state.dockRoll = lerp(state.dockRoll, Math.atan2(hE - hW, dW) * 0.6, 0.08);
    dock.position.set(cx, state.dockY, cz);
    dock.rotation.set(-state.dockPitch, 0, state.dockRoll);
    // gangway hinge at the top, resting on the dock
    const bottom = new THREE.Vector3(P.gangway.x, state.dockY + 0.07 + (P.gangway.zBottom - cz) * Math.sin(state.dockPitch), P.gangway.zBottom);
    gangway.position.copy(top);
    const dz = top.z - bottom.z, dy = top.y - bottom.y;
    gangway.rotation.set(-Math.atan2(dy, dz), 0, 0);
    gangway.scale.z = Math.hypot(dz, dy) / 4.8;
  }

  function dockSurface(x, z) {
    // local height of the dock deck at (x, z)
    return state.dockY + 0.025 + (z - cz) * Math.sin(state.dockPitch) + (x - cx) * Math.sin(state.dockRoll);
  }

  // walkable surfaces for explore mode / camera paths
  const surfaces = [
    (x, z) => {
      if (Math.abs(x - P.x) <= hw + 0.05 && z <= P.zRampEnd && z >= P.zEnd) {
        if (z > P.zStart) {
          const yEnd = terrainHeight(0, P.zRampEnd) + 0.12;
          return lerp(P.deckY, yEnd, (z - P.zStart) / (P.zRampEnd - P.zStart));
        }
        return P.deckY;
      }
      return null;
    },
    (x, z) => (x >= P.head.x0 && x <= P.head.x1 && z >= P.head.z0 && z <= P.head.z1 ? P.deckY : null),
    (x, z) => {
      const s = P.stairs;
      if (x >= s.x0 - 0.3 && x <= s.x1 + 0.2 && z >= s.z0 && z <= s.z1) return lerp(beachY, P.deckY, clamp((x - s.x0) / (s.x1 - s.x0), 0, 1));
      return null;
    },
    (x, z) => {
      const g = P.gangway;
      if (Math.abs(x - g.x) <= g.halfWidth && z <= g.zTop && z >= g.zBottom) {
        const t = (g.zTop - z) / (g.zTop - g.zBottom);
        return lerp(P.deckY, state.dockY + 0.07, t);
      }
      return null;
    },
    (x, z) => (x >= D.x0 && x <= D.x1 && z >= D.z0 && z <= D.z1 ? dockSurface(x, z) : null),
  ];
  // gangway side walls & dock edges
  walls.push({ x0: P.gangway.x - 0.6, z0: P.gangway.zTop, x1: P.gangway.x - 0.6, z1: P.gangway.zBottom, yMin: -1, yMax: 4 });
  walls.push({ x0: P.gangway.x + 0.6, z0: P.gangway.zTop, x1: P.gangway.x + 0.6, z1: P.gangway.zBottom, yMin: -1, yMax: 4 });

  const ladder = { x: P.head.x0 - 0.12, z: ladderZ, top: P.deckY, deckX: P.head.x0 + 0.7 };
  // underside of the deck (stringers + cap beams) – keeps the explorer's head out of the beams
  const ceilings = [
    (x, z) => {
      if (Math.abs(x - P.x) > hw + 0.6 || z > P.zRampEnd || z < P.zEnd) return null;
      if (z > P.zStart) {
        const yEnd = terrainHeight(0, P.zRampEnd) + 0.12;
        return lerp(P.deckY, yEnd, (z - P.zStart) / (P.zRampEnd - P.zStart)) - 0.45;
      }
      return P.deckY - 0.55;
    },
    (x, z) => (x >= P.head.x0 - 0.3 && x <= P.head.x1 + 0.3 && z >= P.head.z0 - 0.3 && z <= P.head.z1 ? P.deckY - 0.65 : null),
  ];
  return { group, update, surfaces, walls, colliders, state, dock, ladder, ceilings };
}
