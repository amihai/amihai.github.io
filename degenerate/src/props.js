import * as THREE from 'three';
import { mulberry32, canvasTexture, lerp, clamp, fbm2, smoothstep, addShaderHook } from './util.js';
import { terrainHeight, terrainNormal, HEADLAND, shoreZ } from './terrain.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const shadowAll = (o, cast = true, receive = true) => o.traverse((m) => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = receive; } });

// ---------------------------------------------------------------------------
// Procedural boat hull
// ---------------------------------------------------------------------------
function makeHull({ length = 10, beam = 3.4, depth = 1.1, freeboard = 1.0, sheer = 0.35, bowFine = 0.75 } = {}) {
  const NS = 40, NC = 14;
  const pos = [], col = [], idx = [];
  const white = new THREE.Color(0xf4f4f1), stripe = new THREE.Color(0x13315a), bottom = new THREE.Color(0x5a1c17);
  const sections = [];
  for (let i = 0; i <= NS; i++) {
    const t = i / NS;
    const b = (beam / 2) * (t < 0.55 ? 0.8 + 0.2 * Math.sin((Math.PI * t) / 1.1) : Math.pow(Math.cos(((t - 0.55) / 0.45) * Math.PI / 2), bowFine));
    const kd = depth * (0.3 + 0.7 * Math.pow(Math.sin(Math.PI * Math.min(t * 1.08, 1)), 0.6));
    const fh = freeboard + sheer * Math.pow(t - 0.35, 2) * 2.2;
    const z = (t - 0.5) * length;
    const sec = [];
    for (let j = 0; j <= NC; j++) {
      const phi = (j / NC) * Math.PI / 2;
      const x = Math.max(b, 0.02) * Math.pow(Math.sin(phi), 0.55);
      const y = -kd * Math.pow(Math.cos(phi), 1.3) + fh * Math.pow(1 - Math.cos(phi), 1.5);
      sec.push([x, y, z]);
    }
    sections.push(sec);
  }
  const colorFor = (y) => (y > 0.22 ? white : y > 0.08 ? stripe : bottom);
  const vid = (side, i, j) => (side * (NS + 1) + i) * (NC + 1) + j;
  for (const side of [0, 1]) {
    for (let i = 0; i <= NS; i++) for (let j = 0; j <= NC; j++) {
      const [x, y, z] = sections[i][j];
      pos.push(side ? -x : x, y, z);
      const c = colorFor(y);
      col.push(c.r, c.g, c.b);
    }
  }
  for (const side of [0, 1]) for (let i = 0; i < NS; i++) for (let j = 0; j < NC; j++) {
    const a = vid(side, i, j), b = vid(side, i + 1, j), c = vid(side, i, j + 1), d = vid(side, i + 1, j + 1);
    if (side === 0) idx.push(a, b, c, c, b, d); else idx.push(a, c, b, c, d, b);
  }
  // deck (teak) & transom
  const deckStart = pos.length / 3;
  const teak = new THREE.Color(0x9c7a52);
  for (let i = 0; i <= NS; i++) {
    const [x, y, z] = sections[i][NC];
    pos.push(x, y, z, -x, y, z);
    col.push(teak.r, teak.g, teak.b, teak.r, teak.g, teak.b);
  }
  for (let i = 0; i < NS; i++) {
    const a = deckStart + i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const tr = pos.length / 3;
  for (let j = 0; j <= NC; j++) {
    const [x, y, z] = sections[0][j];
    pos.push(x, y, z, -x, y, z);
    const c = colorFor(y);
    col.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  for (let j = 0; j < NC; j++) {
    const a = tr + j * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g, sections, length, beam };
}

function hullMaterial() {
  return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.15, side: THREE.DoubleSide });
}

function makeSail(points, segU = 10, segV = 10, camber = 0.08) {
  // points: [tack, clew, head] – triangular sail with camber
  const [A, B, C] = points;
  const pos = [], uv = [], idx = [];
  const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize();
  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * (1 - v);
      const p = A.clone().multiplyScalar(1 - u - v).addScaledVector(B, u).addScaledVector(C, v);
      const bulge = Math.sin(Math.PI * (u / Math.max(1 - v, 1e-3))) * (1 - v) * camber * A.distanceTo(B);
      p.addScaledVector(n, bulge);
      pos.push(p.x, p.y, p.z);
      uv.push(u, v);
    }
  }
  for (let j = 0; j < segV; j++) for (let i = 0; i < segU; i++) {
    const a = j * (segU + 1) + i, b = a + 1, c = a + segU + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function rod(a, b, r, mat, seg = 6) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}

function makeSailboat({ sailsUp = false } = {}) {
  const g = new THREE.Group();
  const hull = makeHull({ length: 10.5, beam: 3.4, depth: 0.7, freeboard: 1.05 });
  const hm = new THREE.Mesh(hull.geometry, hullMaterial());
  g.add(hm);
  const keel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 1.6), new THREE.MeshStandardMaterial({ color: 0x2a1512, roughness: 0.6 }));
  keel.position.set(0, -1.2, -0.3);
  g.add(keel);
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf2f2ee, roughness: 0.3, clearcoat: 0.7 });
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 3.6), white);
  cabin.position.set(0, 1.35, 0.6);
  g.add(cabin);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x05080a, roughness: 0.05 });
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 2.2), winMat);
    w.position.set(s * 1.005, 1.4, 0.7);
    g.add(w);
  }
  const alu = new THREE.MeshStandardMaterial({ color: 0xc9ccce, metalness: 0.85, roughness: 0.3 });
  const mastH = 14;
  const mastBase = V(0, 1.6, 1.2), mastTop = V(0, mastH, 1.2);
  g.add(rod(mastBase, mastTop, 0.08, alu, 10));
  const wire = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.9, roughness: 0.35 });
  g.add(rod(mastTop, V(0, 1.15, 5.15), 0.012, wire));
  g.add(rod(mastTop, V(0, 1.4, -5.2), 0.012, wire));
  for (const s of [-1, 1]) g.add(rod(V(0, mastH * 0.92, 1.2), V(s * 1.6, 1.1, 1.0), 0.01, wire));
  const boomEnd = V(0, 2.4, -3.6);
  g.add(rod(V(0, 2.4, 1.2), boomEnd, 0.06, alu, 8));
  if (sailsUp) {
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xf6f3ea, roughness: 0.85, side: THREE.DoubleSide });
    g.add(new THREE.Mesh(makeSail([V(0, 2.5, 1.1), boomEnd.clone().setY(2.5), V(0, mastH - 0.4, 1.15)], 10, 12, 0.07), sailMat));
    g.add(new THREE.Mesh(makeSail([V(0, 1.4, 4.9), V(0.6, 1.6, 0.8), V(0, mastH * 0.85, 1.6)], 10, 12, 0.09), sailMat));
  } else {
    const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 4.6, 10), new THREE.MeshStandardMaterial({ color: 0x1d3f6e, roughness: 0.8 }));
    cover.rotation.x = Math.PI / 2;
    cover.position.set(0, 2.65, -1.15);
    g.add(cover);
    const furl = rod(V(0, 1.5, 5.0), V(0, mastH * 0.85, 1.4), 0.07, new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.9 }), 8);
    g.add(furl);
  }
  // pulpit rails
  for (const s of [-1, 1]) {
    const pts = hull.sections.slice(6, 38).map((sec) => { const [x, y, z] = sec[sec.length - 1]; return V(s * x * 0.94, y + 0.6, z); });
    for (let i = 0; i < pts.length - 1; i += 1) g.add(rod(pts[i], pts[i + 1], 0.012, wire, 4));
    for (let i = 0; i < pts.length; i += 6) g.add(rod(pts[i].clone().setY(pts[i].y - 0.6), pts[i], 0.014, wire, 4));
  }
  shadowAll(g);
  return g;
}

function makeMotorboat() {
  const g = new THREE.Group();
  const hull = makeHull({ length: 5.8, beam: 2.2, depth: 0.45, freeboard: 0.75, sheer: 0.4, bowFine: 0.6 });
  g.add(new THREE.Mesh(hull.geometry, hullMaterial()));
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf0f0ec, roughness: 0.35, clearcoat: 0.6 });
  const console_ = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.6), white);
  console_.position.set(0, 1.0, 0.2);
  g.add(console_);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 0.04), new THREE.MeshStandardMaterial({ color: 0x223038, roughness: 0.05, transparent: true, opacity: 0.55 }));
  glass.position.set(0, 1.6, 0.48);
  glass.rotation.x = -0.4;
  g.add(glass);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.4, 0.6), new THREE.MeshStandardMaterial({ color: 0xe7dfcf, roughness: 0.7 }));
  seat.position.set(0, 0.85, -0.9);
  g.add(seat);
  const motor = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.35, metalness: 0.2 });
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.6, 0.55), black);
  cowl.position.y = 0.9;
  motor.add(cowl);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.22), black);
  leg.position.y = 0.3;
  motor.add(leg);
  motor.position.set(0, 0.1, -3.05);
  g.add(motor);
  shadowAll(g);
  return g;
}

// ---------------------------------------------------------------------------
function makeIsland({ rx, rz, height, seed }) {
  const rnd = mulberry32(seed);
  const R = 48, A = 96;
  const pos = [], col = [], idx = [];
  const off = rnd() * 100;
  const sand = new THREE.Color(0xb8a27a), green = new THREE.Color(0x2c3a1c), dark = new THREE.Color(0x1d2a14), rock = new THREE.Color(0x5b5650);
  pos.push(0, height, 0);
  col.push(green.r, green.g, green.b);
  for (let i = 1; i <= R; i++) {
    const rn = i / R;
    for (let j = 0; j < A; j++) {
      const a = (j / A) * Math.PI * 2;
      const wob = 1 + 0.22 * fbm2(Math.cos(a) * 2 + off, Math.sin(a) * 2 + off, 4);
      const r = rn * wob;
      const x = Math.cos(a) * r * rx, z = Math.sin(a) * r * rz;
      const n = fbm2(x * 0.004 + off, z * 0.004, 5);
      let y = height * Math.pow(Math.max(0, 1 - r * r), 1.4) * (0.75 + 0.6 * n);
      if (rn > 0.97) y = -20;
      pos.push(x, y, z);
      const c = y < 8 ? sand : (n > 0.2 && y > height * 0.55 ? rock : (n > 0 ? green : dark));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < A; j++) idx.push(0, 1 + ((j + 1) % A), 1 + j);
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < A; j++) {
    const a = 1 + i * A + j, b = 1 + i * A + ((j + 1) % A), c = a + A, d = b + A;
    idx.push(a, b, c, b, d, c);
  }
  let avg = 0;
  for (let j = 0; j < A; j++) avg += pos[(1 + j) * 3 + 1];
  pos[1] = avg / A;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
}

// ---------------------------------------------------------------------------
// place obj at (x, z) on the terrain, aligned with the local slope, then yawed
function alignToTerrain(obj, x, z, yaw, lift = 0) {
  const n = terrainNormal(x, z, 0.6);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw));
  obj.quaternion.copy(q);
  obj.position.set(x, terrainHeight(x, z) + lift, z);
}

export function makeBench() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8d6b4a, roughness: 0.7 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d2022, roughness: 0.45, metalness: 0.6 });
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.035, 0.09), wood);
    slat.position.set(0, 0.45, -0.17 + i * 0.11);
    g.add(slat);
  }
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.09, 0.03), wood);
    slat.position.set(0, 0.6 + i * 0.13, -0.27 - i * 0.03);
    slat.rotation.x = -0.18;
    g.add(slat);
  }
  for (const sx of [-0.8, 0.8]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.5), iron);
    leg.position.set(sx, 0.225, -0.05);
    g.add(leg);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.06), iron);
    back.position.set(sx, 0.7, -0.3);
    back.rotation.x = -0.18;
    g.add(back);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.5), iron);
    arm.position.set(sx * 1.08, 0.66, -0.05);
    g.add(arm);
  }
  shadowAll(g);
  return g;
}

export const SPOTS = {
  lifeguard: { x: -42, z: 17 },
  lighthouse: { x: 190, z: -70 },
  keeperHouse: { x: 185.6, z: -51, rot: 0.8 },
  sailboat: { x: -70, z: -140 },
  tallShip: { x: -250, z: -560 },
  motorboat: { x: 11.0, z: -70.5 },
};

export function buildProps({ models, AP, ocean, planks }) {
  const group = new THREE.Group();
  const rnd = mulberry32(99);
  const colliders = [];
  const surfaces = [];
  const walls = [];
  const ceilings = [];
  const floaters = [];
  const animated = [];

  // ---------------- lifeguard tower (open platform under a shade canopy) ----------------
  {
    const t = new THREE.Group();
    const { x, z } = SPOTS.lifeguard;
    const gy = terrainHeight(x, z);
    const H = 2.5;
    const wood = new THREE.MeshStandardMaterial({ color: new THREE.Color(2.6, 2.55, 2.45), roughness: 0.8, map: planks.diff, normalMap: planks.nor });
    const red = new THREE.MeshStandardMaterial({ color: 0xc8372d, roughness: 0.7 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.7 });
    for (const [lx, lz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, H + 0.8, 0.16), wood);
      leg.position.set(lx, (H + 0.8) / 2 - 0.8, lz);
      t.add(leg);
      colliders.push({ x: x + lx, z: z + lz, r: 0.18, yTop: gy + H });
    }
    for (const lz of [-1.2, 1.2]) {
      for (const s of [-1, 1]) {
        const br = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.1, 0.05), wood);
        br.position.set(0, H / 2, lz);
        br.rotation.z = s * Math.atan2(H - 0.4, 2.4);
        t.add(br);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 4.2), wood);
    deck.position.set(0, H, -0.3);
    t.add(deck);
    const deckTop = H + 0.06;
    // shade canopy on four posts over the seating area; it slopes back so the view of the sea stays open
    const cx = 1.62, cz0 = -2.15, cz1 = 0.75, slope = 0.09;
    const capAt = (lz) => H + 2.35 - (lz - cz0) * Math.tan(slope);
    for (const px of [-cx, cx]) {
      for (const pz of [cz0, cz1]) {
        const len = capAt(pz) - deckTop;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, len, 0.1), white);
        post.position.set(px, deckTop + len / 2, pz);
        t.add(post);
        colliders.push({ x: x + px, z: z + pz, r: 0.09, yMin: gy + H - 0.3, yTop: gy + capAt(pz) });
      }
    }
    for (const pz of [cz0, cz1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2 * cx + 0.18, 0.12, 0.1), white);
      beam.position.set(0, capAt(pz) - 0.06, pz);
      t.add(beam);
    }
    for (const px of [-cx, cx]) {
      const run = cz1 - cz0;
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, run / Math.cos(slope)), white);
      rafter.position.set(px, capAt((cz0 + cz1) / 2) - 0.05, (cz0 + cz1) / 2);
      rafter.rotation.x = slope;
      t.add(rafter);
    }
    const zm = (cz0 + cz1) / 2, roofLen = cz1 - cz0 + 0.9, roofT = 0.07;
    // painted plank sheet: red on top, white underneath and on the edges
    const roofTex = (tex, rx, ry) => { const c = tex.clone(); c.repeat.set(rx, ry); c.needsUpdate = true; return c; };
    const roofTop = new THREE.MeshStandardMaterial({ color: 0xd0473a, roughness: 0.62, map: roofTex(planks.diff, 1.2, 1.6), normalMap: roofTex(planks.nor, 1.2, 1.6) });
    const roofUnder = new THREE.MeshStandardMaterial({ color: new THREE.Color(2.4, 2.36, 2.28), roughness: 0.75, map: roofTex(planks.diff, 1.2, 1.6), normalMap: roofTex(planks.nor, 1.2, 1.6) });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2 * cx + 0.6, roofT, roofLen / Math.cos(slope)), [white, white, roofTop, roofUnder, white, white]);
    roof.position.set(0, capAt(zm) + roofT / (2 * Math.cos(slope)), zm);
    roof.rotation.x = slope;
    t.add(roof);
    // the canopy's underside (beams included) stops a jump from putting the camera into the roof
    ceilings.push((px, pz) => {
      const lz = pz - z;
      return Math.abs(px - x) <= cx + 0.3 && Math.abs(lz - zm) <= roofLen / 2 ? gy + capAt(lz) - 0.12 : null;
    });
    // LIFEGUARD board standing on the canopy above its front beam: lettered on both faces (beach and sea side)
    // and up out of the line of sight from the platform
    const signTex = canvasTexture(512, 128, (g, w, h) => {
      g.fillStyle = '#f1eee6'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#c8372d'; g.fillRect(14, 30, 68, 68);
      g.fillStyle = '#fff'; g.fillRect(40, 38, 16, 52); g.fillRect(22, 56, 52, 16);
      g.fillStyle = '#c8372d'; g.font = 'bold 64px Helvetica, Arial'; g.textBaseline = 'middle'; g.fillText('LIFEGUARD', 100, 66);
    });
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6 });
    const roofTopY = capAt(cz0) + roofT / Math.cos(slope);
    const signY = roofTopY + 0.12 + 0.3;
    // one board lettered on both big faces (no overlay planes, which z-fight at a distance)
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.05), [white, white, white, white, signMat, signMat]);
    signBoard.position.set(0, signY, cz0);
    t.add(signBoard);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.04), white);
      leg.position.set(s * 0.95, roofTopY + 0.13, cz0);
      t.add(leg);
    }
    // railings on the sides and at the back (gap for the ramp); the front is open: jump down to the sand
    const railSeg = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 0.55));
      for (let i = 0; i <= n; i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), white);
        p.position.set(lerp(x0, x1, i / n), deckTop + 0.45, lerp(z0, z1, i / n));
        t.add(p);
      }
      const top = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0) + 0.08, 0.06, Math.abs(z1 - z0) + 0.08), white);
      top.position.set((x0 + x1) / 2, deckTop + 0.9, (z0 + z1) / 2);
      t.add(top);
      const mid = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0) + 0.04, 0.04, Math.abs(z1 - z0) + 0.04), white);
      mid.position.set((x0 + x1) / 2, deckTop + 0.45, (z0 + z1) / 2);
      t.add(mid);
      walls.push({ x0: x + x0, z0: z + z0, x1: x + x1, z1: z + z1, yMin: gy + H - 0.3, yMax: gy + H + 1.2 });
    };
    railSeg(-1.65, -2.35, -1.65, 1.75);
    railSeg(1.65, -2.35, 1.65, 1.75);
    railSeg(-1.65, 1.75, -0.62, 1.75);
    railSeg(0.62, 1.75, 1.65, 1.75);
    // bench on the right, facing the sea
    const bench = makeBench();
    bench.position.set(0.62, deckTop, -0.95);
    bench.rotation.y = Math.PI;
    t.add(bench);
    colliders.push({ box: { x0: x + 0.62 - 0.92, x1: x + 0.62 + 0.92, z0: z - 0.95 - 0.2, z1: z - 0.95 + 0.4 }, yMin: gy + H - 0.3, yTop: gy + deckTop + 1 });
    // life ring on a peg, outside the right back post (next to the bench)
    if (models.lifebuoy) {
      const peg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.035, 0.035), white);
      peg.position.set(cx + 0.1, deckTop + 1.83, cz1);
      t.add(peg);
      const lb = models.lifebuoy.clone(true);
      lb.rotation.set(0, 0, Math.PI / 2);
      lb.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(lb);
      const c = bb.getCenter(new THREE.Vector3());
      lb.position.set(cx + 0.075 - bb.min.x, deckTop + 1.84 - bb.max.y, cz1 - c.z);
      t.add(lb);
    }
    // ramp down to the sand (landward)
    const rampLen = 5.2;
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, rampLen), wood);
    const endY = terrainHeight(x, z + 1.5 + rampLen * 0.95) - gy;
    ramp.position.set(0, (H + endY) / 2, 1.5 + rampLen * 0.47);
    ramp.rotation.x = Math.atan2(H - endY, rampLen * 0.95);
    t.add(ramp);
    // flag on a pole standing on the platform, behind the canopy
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, H + 4.2 - deckTop, 8), white);
    pole.position.set(1.4, (deckTop + H + 4.2) / 2, 1.45);
    t.add(pole);
    colliders.push({ x: x + 1.4, z: z + 1.45, r: 0.05, yMin: gy + H - 0.3, yTop: gy + H + 4.2 });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6, 10, 6), new THREE.MeshStandardMaterial({ color: 0xd8b21c, side: THREE.DoubleSide, roughness: 0.8 }));
    flag.position.set(1.4 + 0.45, H + 3.9, 1.45);
    t.add(flag);
    animated.push((time) => {
      const p = flag.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const fx = p.getX(i) + 0.45;
        p.setZ(i, Math.sin(fx * 7 - time * 8) * 0.07 * fx);
      }
      p.needsUpdate = true;
      flag.geometry.computeVertexNormals();
    });
    // rescue board leaning on a leg
    const board = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 2.2, 6, 12), red);
    board.scale.z = 0.25;
    board.position.set(-1.62, 1.12, -1.72);
    board.rotation.set(0.1, 0.4, 0.25);
    t.add(board);
    t.position.set(x, gy, z);
    shadowAll(t);
    group.add(t);
    surfaces.push((px, pz) => {
      const lx = px - x, lz = pz - z;
      if (Math.abs(lx) <= 1.65 && lz >= -2.35 && lz <= 1.8) return gy + H + 0.06;
      if (Math.abs(lx) <= 0.55 && lz > 1.8 && lz <= 1.5 + rampLen * 0.95) return gy + lerp(H, endY, (lz - 1.5) / (rampLen * 0.95));
      return null;
    });
  }

  // ---------------- umbrellas, loungers, towels ----------------
  const fabric = [[0xf3efe6, 0x1f5f9e], [0xf3efe6, 0xd2452f], [0xf6e7b0, 0xe58a26], [0xf3efe6, 0x2d8a7a]];
  function umbrella(px, pz, scheme, tilt) {
    const g = new THREE.Group();
    const gy = terrainHeight(px, pz);
    const R = 1.25, Hc = 0.38, ribs = 8, rings = 10, sub = 5;
    const pos = [], col = [], idx = [];
    const c1 = new THREE.Color(scheme[0]), c2 = new THREE.Color(scheme[1]);
    pos.push(0, Hc, 0); col.push(1, 1, 1);
    for (let i = 1; i <= rings; i++) {
      const rn = i / rings;
      for (let j = 0; j < ribs * sub; j++) {
        const a = (j / (ribs * sub)) * Math.PI * 2;
        const f = (j % sub) / sub;
        const sag = Math.sin(Math.PI * f) * 0.09 * rn;
        const r = R * rn * (1 - Math.sin(Math.PI * f) * 0.04 * rn);
        pos.push(Math.cos(a) * r, Hc * (1 - Math.pow(rn, 1.25)) - sag, Math.sin(a) * r);
        const c = Math.floor(j / sub) % 2 ? c1 : c2;
        col.push(c.r, c.g, c.b);
      }
    }
    const N = ribs * sub;
    for (let j = 0; j < N; j++) idx.push(0, 1 + ((j + 1) % N), 1 + j);
    for (let i = 0; i < rings - 1; i++) for (let j = 0; j < N; j++) {
      const a = 1 + i * N + j, b = 1 + i * N + ((j + 1) % N), c = a + N, d = b + N;
      idx.push(a, b, c, b, d, c);
    }
    // valance
    const vStart = pos.length / 3;
    for (let j = 0; j <= N; j++) {
      const jj = j % N;
      const base = 1 + (rings - 1) * N + jj;
      const x = pos[base * 3], y = pos[base * 3 + 1], z = pos[base * 3 + 2];
      pos.push(x, y, z, x * 1.005, y - 0.13, z * 1.005);
      const c = Math.floor(jj / sub) % 2 ? c1 : c2;
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    for (let j = 0; j < N; j++) {
      const a = vStart + j * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    cg.setIndex(idx);
    cg.computeVertexNormals();
    const canopy = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    // canopy edge ~2 m above the sand (pole is planted 0.35 m deep)
    canopy.position.y = 2.6;
    g.add(canopy);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 3.35, 8), new THREE.MeshStandardMaterial({ color: 0xe9e6df, roughness: 0.4, metalness: 0.5 }));
    pole.position.y = 1.0 + 0.225;
    g.add(pole);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
    top.position.y = 2.6 + Hc + 0.02;
    g.add(top);
    g.position.set(px, gy - 0.35, pz);
    g.rotation.set(tilt[0], rnd() * 6.28, tilt[1]);
    shadowAll(g);
    colliders.push({ x: px, z: pz, r: 0.12, yTop: gy + 2 });
    return g;
  }
  const loungerMat = new THREE.MeshStandardMaterial({ color: 0xa47f57, roughness: 0.65, normalMap: planks.nor });
  const towelTex = fabric.map((f) => canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = '#' + new THREE.Color(f[0]).getHexString(); g.fillRect(0, 0, w, h);
    g.fillStyle = '#' + new THREE.Color(f[1]).getHexString();
    for (let y = 0; y < h; y += 40) g.fillRect(0, y, w, 18);
  }));
  function lounger(px, pz, rotY, towel) {
    const g = new THREE.Group();
    const gy = terrainHeight(px, pz);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 1.95), loungerMat);
      side.position.set(s * 0.31, 0.32, 0);
      g.add(side);
      for (const lz of [-0.85, 0.85]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.05), loungerMat);
        leg.position.set(s * 0.31, 0.16, lz);
        g.add(leg);
      }
    }
    for (let i = 0; i < 9; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.025, 0.11), loungerMat);
      slat.position.set(0, 0.37, -0.15 + i * 0.13);
      g.add(slat);
    }
    const back = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.025, 0.11), loungerMat);
      slat.position.set(0, 0, -i * 0.13);
      back.add(slat);
    }
    back.position.set(0, 0.38, -0.25);
    back.rotation.x = -0.75;
    g.add(back);
    if (towel) {
      const tw = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.012, 1.15), new THREE.MeshStandardMaterial({ map: towelTex[towel - 1], roughness: 0.95 }));
      tw.position.set(0, 0.39, 0.38);
      g.add(tw);
    }
    alignToTerrain(g, px, pz, rotY, -0.02);
    shadowAll(g);
    colliders.push({ x: px, z: pz, r: 0.7, yTop: gy + 0.6 });
    return g;
  }
  const sunAz = Math.atan2(0.545, 0.839);
  const placeSet = (x0, x1, z0, z1, n) => {
    let placed = 0, tries = 0;
    const pts = [];
    while (placed < n && tries < 500) {
      tries++;
      const px = lerp(x0, x1, rnd()), pz = lerp(z0, z1, rnd());
      if (pts.some(([a, b]) => Math.hypot(a - px, b - pz) < 5.5)) continue;
      pts.push([px, pz]);
      placed++;
      const scheme = fabric[Math.floor(rnd() * fabric.length)];
      group.add(umbrella(px, pz, scheme, [0.08 + rnd() * 0.08, -0.12 + rnd() * 0.08]));
      const rot = Math.PI + sunAz + (rnd() - 0.5) * 0.5;
      group.add(lounger(px + 0.85, pz + 0.3, rot, rnd() < 0.6 ? 1 + Math.floor(rnd() * 4) : 0));
      if (rnd() < 0.6) group.add(lounger(px - 0.85, pz + 0.4, rot + (rnd() - 0.5) * 0.2, rnd() < 0.5 ? 1 + Math.floor(rnd() * 4) : 0));
    }
  };
  placeSet(-92, -50, 13, 31, 9);
  placeSet(12, 58, 15, 31, 8);

  // beach towels directly on the sand
  for (const [px, pz, r] of [[-26.5, 20, 0.3], [-58, 9.5, -0.2], [20, 11.5, 0.6]]) {
    const tw = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.01, 1.8), new THREE.MeshStandardMaterial({ map: towelTex[Math.floor(rnd() * 4)], roughness: 0.95 }));
    alignToTerrain(tw, px, pz, r, 0.012);
    tw.receiveShadow = true;
    group.add(tw);
  }

  // ---------------- volleyball net ----------------
  {
    const x = 34, z = 37;
    const gy = terrainHeight(x, z);
    const post = new THREE.MeshStandardMaterial({ color: 0x3a6fa6, roughness: 0.5, metalness: 0.3 });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 10), post);
      p.position.set(x + s * 5.2, gy + 1.3, z);
      group.add(p);
      colliders.push({ x: x + s * 5.2, z, r: 0.12, yTop: gy + 2.6 });
    }
    const netTex = canvasTexture(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = '#111'; g.lineWidth = 2.2;
      for (let i = 0; i <= w; i += 10) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
      for (let j = 0; j <= h; j += 10) { g.beginPath(); g.moveTo(0, j); g.lineTo(w, j); g.stroke(); }
    }, { srgb: true });
    netTex.repeat.set(4, 1);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(10.2, 1.0), new THREE.MeshStandardMaterial({ map: netTex, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, roughness: 0.9 }));
    net.material.alphaToCoverage = true;
    net.position.set(x, gy + 2.15, z);
    group.add(net);
    const band = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.07, 0.01), new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8 }));
    band.position.set(x, gy + 2.66, z);
    group.add(band);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 14), new THREE.MeshStandardMaterial({ color: 0xf5d35a, roughness: 0.6 }));
    ball.position.set(x + 2.2, terrainHeight(x + 2.2, z + 3) + 0.11, z + 3);
    group.add(ball);
    shadowAll(group);
  }

  // ---------------- driftwood ----------------
  if (models.driftwood) {
    for (const [px, pz, ry, s] of [[-50, 4.2, 0.4, 1.0], [24, 40, 1.9, 0.8], [-96, 6, -0.8, 1.2]]) {
      const d = models.driftwood.clone(true);
      const gy = terrainHeight(px, pz);
      alignToTerrain(d, px, pz, ry, -0.06 * s);
      d.scale.setScalar(s);
      shadowAll(d);
      group.add(d);
      colliders.push({ x: px, z: pz, r: 1.0 * s, yTop: gy + 0.4 });
    }
  }

  // ---------------- headland boulders ----------------
  if (models.boulder) {
    let geo = null, mat = null, node = null;
    models.boulder.updateMatrixWorld(true);
    models.boulder.traverse((o) => { if (o.isMesh && !geo) { geo = o.geometry; mat = o.material; node = o; } });
    if (geo) {
      // quantized (int16-normalized) positions would clamp when translated: de-quantize to float first
      geo = geo.clone();
      const src = geo.attributes.position;
      const f = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) { f[i * 3] = src.getX(i); f[i * 3 + 1] = src.getY(i); f[i * 3 + 2] = src.getZ(i); }
      geo.setAttribute('position', new THREE.BufferAttribute(f, 3));
      geo.applyMatrix4(node.matrixWorld);
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
      const items = [];
      const { ax, az, bx, bz } = HEADLAND;
      const tries = 900;
      for (let i = 0; i < tries * 2 && items.length < 190; i++) {
        const t = rnd() * 1.08;
        const px0 = ax + (bx - ax) * Math.min(t, 1), pz0 = az + (bz - az) * Math.min(t, 1);
        const ang = rnd() * Math.PI * 2;
        const dist = (5 + rnd() * 30) * (1 - 0.3 * Math.min(t, 1));
        const px = px0 + Math.cos(ang) * dist, pz = pz0 + Math.sin(ang) * dist;
        const h = terrainHeight(px, pz);
        if (h < -2.2 || h > 9) continue;
        const s = (h < 1.8 ? 2.8 + rnd() * 3.6 : 1.6 + rnd() * 3.0);
        if (Math.hypot(px - SPOTS.lighthouse.x, pz - SPOTS.lighthouse.z) < 4.5 + s * 0.75) continue;
        if (Math.hypot(px - SPOTS.keeperHouse.x, pz - SPOTS.keeperHouse.z) < 6.5 + s * 0.75) continue;
        if (items.some((it) => Math.hypot(it.x - px, it.z - pz) < it.s * 0.75)) continue;
        items.push({ x: px, z: pz, y: h - s * 0.58, s });
      }
      // a few on the east beach and at the foot of the headland
      for (let i = 0; i < 18; i++) {
        const px = 112 + rnd() * 40, pz = -8 + rnd() * 40;
        items.push({ x: px, z: pz, y: terrainHeight(px, pz) - 0.4, s: 0.6 + rnd() * 1.6 });
      }
      mat = mat.clone();
      mat.color = new THREE.Color(0.95, 0.93, 0.92);
      addShaderHook(mat, 'boulderDesat', (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 0.35); }`);
      });
      const im = new THREE.InstancedMesh(geo, mat, items.length);
      const m4 = new THREE.Matrix4();
      items.forEach((it, i) => {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.3, rnd() * 6.28, (rnd() - 0.5) * 0.3));
        m4.compose(V(it.x, it.y, it.z), q, V(it.s * (0.8 + rnd() * 0.5), it.s * (0.6 + rnd() * 0.5), it.s * (0.8 + rnd() * 0.5)));
        im.setMatrixAt(i, m4);
        colliders.push({ x: it.x, z: it.z, r: it.s * 0.6, yTop: it.y + it.s * 1.1 });
      });
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
    }
  }

  // ---------------- lighthouse ----------------
  {
    const { x, z } = SPOTS.lighthouse;
    const gy = terrainHeight(x, z) - 0.3;
    const lh = new THREE.Group();
    const Ht = 17;
    const stripeTex = canvasTexture(16, 512, (g, w, h) => {
      const bands = 5;
      for (let i = 0; i < bands; i++) {
        g.fillStyle = i % 2 ? '#b22a22' : '#f2efe8';
        g.fillRect(0, (i / bands) * h, w, h / bands + 1);
      }
    });
    const prof = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      prof.push(new THREE.Vector2(lerp(2.3, 1.45, Math.pow(t, 0.9)), t * Ht));
    }
    const towerGeo = new THREE.LatheGeometry(prof, 48);
    const tower = new THREE.Mesh(towerGeo, new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.75 }));
    lh.add(tower);
    let minG = Infinity;
    for (let a = 0; a < 6.28; a += 0.2) minG = Math.min(minG, terrainHeight(x + Math.cos(a) * 3.1, z + Math.sin(a) * 3.1));
    const baseBottom = Math.min(minG - gy - 0.4, -0.3);
    const baseH = 0.9 - baseBottom;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 3.15, baseH, 40), new THREE.MeshStandardMaterial({ color: 0x8c8880, roughness: 0.9 }));
    base.position.y = baseBottom + baseH / 2;
    lh.add(base);
    const black = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.5, metalness: 0.5 });
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.1, 0.3, 40), black);
    gallery.position.y = Ht + 0.15;
    lh.add(gallery);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 5), black);
      p.position.set(Math.cos(a) * 2.2, Ht + 0.8, Math.sin(a) * 2.2);
      lh.add(p);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.035, 6, 56), black);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = Ht + 1.3;
    lh.add(ring);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1.9, 24, 1, true), new THREE.MeshPhysicalMaterial({
      color: 0xbcd4dc, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.35, side: THREE.DoubleSide,
    }));
    lantern.position.y = Ht + 1.25;
    lh.add(lantern);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const mul = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.9, 0.05), black);
      mul.position.set(Math.cos(a) * 1.15, Ht + 1.25, Math.sin(a) * 1.15);
      lh.add(mul);
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0 }));
    lamp.position.y = Ht + 1.2;
    lh.add(lamp);
    const roofL = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.2, 32), new THREE.MeshStandardMaterial({ color: 0x8e231c, roughness: 0.45, metalness: 0.3 }));
    roofL.position.y = Ht + 2.8;
    lh.add(roofL);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), black);
    ball.position.y = Ht + 3.5;
    lh.add(ball);
    // windows
    for (let k = 0; k < 4; k++) {
      const wy = 3.5 + k * 3.4;
      const r = lerp(2.3, 1.45, Math.pow(wy / Ht, 0.9));
      const a = k * 1.3 + 2.4;
      const w = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.75, 0.1), new THREE.MeshStandardMaterial({ color: 0x0e1316, roughness: 0.1 }));
      w.position.set(Math.cos(a) * r, wy, Math.sin(a) * r);
      w.lookAt(0, wy, 0);
      lh.add(w);
    }
    lh.position.set(x, gy, z);
    shadowAll(lh);
    lantern.castShadow = false;
    group.add(lh);
    colliders.push({ x, z, r: 3.2, yTop: gy + 20 });
    // keeper's house
    const { x: hx, z: hz, rot: hr } = SPOTS.keeperHouse;
    let hMin = Infinity, hMax = -Infinity;
    for (let dx = -4.3; dx <= 4.3; dx += 0.43) for (let dz = -3.0; dz <= 3.0; dz += 0.5) {
      const th = terrainHeight(hx + dx * Math.cos(hr) + dz * Math.sin(hr), hz - dx * Math.sin(hr) + dz * Math.cos(hr));
      hMin = Math.min(hMin, th); hMax = Math.max(hMax, th);
    }
    const hy = hMax + 0.12;
    const house = new THREE.Group();
    const plinthH = hy - hMin + 0.35;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(8.5, plinthH, 6.0), new THREE.MeshStandardMaterial({ color: 0x77726a, roughness: 0.95 }));
    plinth.position.y = -plinthH / 2 + 0.02;
    house.add(plinth);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(8, 3.2, 5.5), new THREE.MeshStandardMaterial({ color: 0xf0ece3, roughness: 0.85 }));
    walls.position.y = 1.6;
    house.add(walls);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x9b3324, roughness: 0.7 });
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.16, 3.4), roofMat);
      r.position.set(0, 4.05, s * 1.45);
      r.rotation.x = s * 0.55;
      house.add(r);
    }
    const gable = new THREE.Shape([new THREE.Vector2(-2.75, 0), new THREE.Vector2(2.75, 0), new THREE.Vector2(0, 1.6)]);
    for (const s of [-1, 1]) {
      const gm = new THREE.Mesh(new THREE.ShapeGeometry(gable), walls.material);
      gm.rotation.y = s * Math.PI / 2;
      gm.position.set(s * 4, 3.2, 0);
      house.add(gm);
    }
    const winMat = new THREE.MeshStandardMaterial({ color: 0x0f1518, roughness: 0.08 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b4c5e, roughness: 0.6 });
    const addWin = (x, y, z, ry, w = 0.9, h = 1.1) => {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, 0.06), frameMat);
      const gl = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), winMat);
      for (const m of [fr, gl]) { m.position.set(x, y, z); m.rotation.y = ry; house.add(m); }
    };
    for (const wx of [-2.4, 0, 2.4]) addWin(wx, 1.9, -2.77, 0);
    for (const wx of [-2.4, 2.4]) addWin(wx, 1.9, 2.77, 0);
    addWin(-4.02, 1.9, -1.2, Math.PI / 2);
    addWin(4.02, 1.9, 1.2, Math.PI / 2);
    addWin(4.02, 3.75, 0, Math.PI / 2, 0.55, 0.55);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.1, 0.08), frameMat);
    door.position.set(0, 1.05, 2.78);
    house.add(door);
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 0.6), new THREE.MeshStandardMaterial({ color: 0x77726a, roughness: 0.95 }));
    step.position.set(0, -0.05, 3.05);
    house.add(step);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.4, 0.6), new THREE.MeshStandardMaterial({ color: 0xd9d3c7, roughness: 0.9 }));
    chimney.position.set(2.6, 4.6, 1.0);
    house.add(chimney);
    house.position.set(hx, hy, hz);
    house.rotation.y = hr;
    shadowAll(house);
    group.add(house);
    for (const k of [-1, 1]) colliders.push({ x: hx + Math.cos(hr) * 2.2 * k, z: hz - Math.sin(hr) * 2.2 * k, r: 3.05, yTop: hy + 5 });
    animated.push((time, AP) => {
      const dusk = 1 - smoothstep(4, 14, AP.elevation);
      lamp.material.emissiveIntensity = 2 + dusk * 30 * (0.6 + 0.4 * Math.max(0, Math.sin(time * 1.3)));
    });
  }

  // ---------------- boats ----------------
  const sb = makeSailboat({ sailsUp: false });
  sb.position.set(SPOTS.sailboat.x, 0, SPOTS.sailboat.z);
  sb.rotation.y = 2.6;
  group.add(sb);
  floaters.push({ obj: sb, len: 10, beam: 3.2, draft: 0.05, yaw: 2.6, swing: 0.25 });
  for (const t of [-3.6, -1.2, 1.2, 3.6]) {
    colliders.push({ x: SPOTS.sailboat.x + Math.sin(2.6) * t, z: SPOTS.sailboat.z + Math.cos(2.6) * t, r: Math.abs(t) > 3 ? 1.0 : 1.6, yTop: 1.2 });
  }

  const yacht = makeSailboat({ sailsUp: true });
  yacht.position.set(700, 0, -1100);
  yacht.rotation.y = -1.35;
  group.add(yacht);
  floaters.push({ obj: yacht, len: 10, beam: 3.2, draft: 0.05, yaw: -1.35, heel: 0.16, velocity: V(-2.2, 0, 0.3) });

  const mb = makeMotorboat();
  mb.position.set(SPOTS.motorboat.x, 0, SPOTS.motorboat.z);
  mb.rotation.y = Math.PI;
  group.add(mb);
  floaters.push({ obj: mb, len: 5.8, beam: 2.2, draft: 0.12, yaw: Math.PI, swing: 0.03 });
  for (const dz of [-2.0, 0, 2.0]) colliders.push({ x: SPOTS.motorboat.x, z: SPOTS.motorboat.z + dz, r: dz === 0 ? 1.15 : 0.95, yTop: 1.0 });
  // mooring lines
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.9 });
  const ropes = [rod(V(0, 0, 0), V(0, 1, 0), 0.015, ropeMat, 5), rod(V(0, 0, 0), V(0, 1, 0), 0.015, ropeMat, 5)];
  ropes.forEach((r) => group.add(r));

  if (models.ship) {
    const ship = models.ship;
    const bb = new THREE.Box3().setFromObject(ship);
    const size = bb.getSize(new THREE.Vector3());
    const wrap = new THREE.Group();
    ship.position.y -= bb.min.y + size.y * 0.085;
    ship.position.x -= (bb.min.x + bb.max.x) / 2;
    ship.position.z -= (bb.min.z + bb.max.z) / 2;
    wrap.add(ship);
    wrap.position.set(SPOTS.tallShip.x, 0, SPOTS.tallShip.z);
    wrap.rotation.y = 0.9;
    shadowAll(wrap, true, true);
    group.add(wrap);
    floaters.push({ obj: wrap, len: Math.max(size.x, size.z), beam: Math.min(size.x, size.z), draft: 0, yaw: 0.9, swing: 0.05, slow: 0.4 });
  }

  // ---------------- buoys ----------------
  if (models.buoy) {
    for (const [bx, bz] of [[62, -190], [-160, -310]]) {
      const b = models.buoy.clone(true);
      const wrap = new THREE.Group();
      wrap.add(b);
      wrap.position.set(bx, 0, bz);
      group.add(wrap);
      shadowAll(wrap);
      colliders.push({ x: bx, z: bz, r: 0.9, yTop: 2.5 });
      floaters.push({ obj: wrap, len: 1.0, beam: 1.0, draft: 0.35, yaw: rnd() * 6, swing: 0.4, tilt: 1.6 });
    }
  }
  const buoyMat = new THREE.MeshStandardMaterial({ color: 0xf2b51b, roughness: 0.45 });
  for (let x = -112; x <= -30; x += 7) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), buoyMat);
    const wrap = new THREE.Group();
    wrap.add(b);
    wrap.position.set(x, 0, -52 + Math.sin(x * 0.05) * 3);
    group.add(wrap);
    colliders.push({ x, z: wrap.position.z, r: 0.3, yTop: 0.4 });
    floaters.push({ obj: wrap, len: 0.5, beam: 0.5, draft: 0.1, yaw: 0, swing: 0, tilt: 1 });
  }

  // ---------------- distant islands ----------------
  const islands = new THREE.Group();
  for (const cfg of [
    { x: -2300, z: -3700, rx: 1500, rz: 700, height: 330, seed: 1 },
    { x: 1400, z: -5200, rx: 900, rz: 450, height: 190, seed: 2 },
    { x: 3600, z: -2700, rx: 520, rz: 300, height: 120, seed: 3 },
    { x: -3300, z: -1100, rx: 1600, rz: 1300, height: 260, seed: 4 },
  ]) {
    const isl = makeIsland(cfg);
    isl.position.set(cfg.x, 0, cfg.z);
    islands.add(isl);
  }
  group.add(islands);

  // ---------------- update ----------------
  const tmpQ = new THREE.Quaternion();
  function update(time, dt, AP) {
    for (const f of floaters) {
      const o = f.obj;
      if (f.velocity) {
        o.position.addScaledVector(f.velocity, dt);
        if (o.position.x < -1600) o.position.x = 900;
      }
      const t = time * (f.slow || 1);
      const yaw = f.yaw + (f.swing ? Math.sin(time * 0.05 + f.len) * f.swing : 0);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const px = o.position.x, pz = o.position.z;
      const h = (dx, dz) => ocean.heightAt(px + dx, pz + dz, t);
      const hb = h(fx * f.len * 0.4, fz * f.len * 0.4), hs = h(-fx * f.len * 0.4, -fz * f.len * 0.4);
      const hp = h(fz * f.beam * 0.5, -fx * f.beam * 0.5), hst = h(-fz * f.beam * 0.5, fx * f.beam * 0.5);
      const y = (hb + hs + hp + hst) / 4 - f.draft;
      const pitch = Math.atan2(hb - hs, f.len * 0.8) * (f.tilt || 0.8);
      const roll = Math.atan2(hp - hst, f.beam) * (f.tilt || 0.8) + (f.heel || 0);
      o.position.y = lerp(o.position.y, y, 0.1);
      tmpQ.setFromEuler(new THREE.Euler(-pitch, yaw, roll, 'YXZ'));
      o.quaternion.slerp(tmpQ, 0.1);
    }
    // mooring lines from the motorboat to the dock cleats
    const dockX = 9.0;
    const mbo = mb.position;
    const a1 = V(mbo.x - 0.9, mbo.y + 0.8, mbo.z + 2.0), b1 = V(dockX - 0.1, 0.5 + (mbo.y), mbo.z + 3.2);
    const a2 = V(mbo.x - 0.9, mbo.y + 0.8, mbo.z - 2.2), b2 = V(dockX - 0.1, 0.5 + (mbo.y), mbo.z - 3.0);
    for (const [r, a, b] of [[ropes[0], a1, b1], [ropes[1], a2, b2]]) {
      const d = new THREE.Vector3().subVectors(b, a);
      r.position.copy(a).addScaledVector(d, 0.5);
      r.scale.set(1, d.length(), 1);
      r.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    }
    for (const fn of animated) fn(time, AP);
  }

  return { group, update, colliders, surfaces, walls, ceilings };
}
