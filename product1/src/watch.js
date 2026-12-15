import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  dialTexture, dialAnisotropy, rehautTexture, perlage, genevaStripes, rotorTexture, casebackTexture, leatherTexture, leatherBump,
} from './textures.js';

// AEVUM Meridian A1 — a fictional 39 mm automatic watch, built procedurally. Units: centimetres.
// Watch frame: dial faces +z, 12 o'clock is +y, the crown is at +x.

const TAU = Math.PI * 2;
const lathe = (pts, seg = 160) => { const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), seg); g.rotateX(Math.PI / 2); return g; };
const mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };

export const EDITIONS = {
  glacier: { name: 'Glacier', metal: 'titanium', dial: '#2a5c88', print: '#eef3f6', accent: '#ff6a2b', strap: '#3d4147', strapStitch: true, applied: 'steel' },
  obsidian: { name: 'Obsidian', metal: 'steel', dial: '#15181b', print: '#e9ecee', accent: '#d8b45c', strap: '#151515', applied: 'steel' },
  forest: { name: 'Forest', metal: 'bronze', dial: '#23452f', print: '#efe6cf', accent: '#e8c07a', strap: '#7a4a26', applied: 'gold' },
};
const METALS = {
  titanium: { color: [0.56, 0.56, 0.54] },
  steel: { color: [0.8, 0.8, 0.8] },
  bronze: { color: [0.74, 0.47, 0.27] },
  gold: { color: [0.95, 0.74, 0.4] },
};

// ---------- shared geometries (built once, reused by every edition) ----------
let GEO = null;
function gear(r, teeth, depth, { holes = 4, hub = 0.12, toothH = null } = {}) {
  const th = toothH ?? Math.min(0.06, r * 0.12);
  const sh = new THREE.Shape();
  const n = teeth * 4;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    const k = i % 4;
    const rr = k === 1 || k === 2 ? r : r - th;
    const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
  }
  if (holes && r > 0.2) {
    const ri = r * 0.78, ro = hub + 0.04;
    for (let k = 0; k < holes; k++) {
      const a0 = (k / holes) * TAU + 0.22, a1 = ((k + 1) / holes) * TAU - 0.22;
      const p = new THREE.Path();
      p.absarc(0, 0, ri - th, a0, a1, false);
      p.absarc(0, 0, ro, a1 - 0.05, a0 + 0.05, true);
      p.closePath();
      sh.holes.push(p);
    }
  }
  const c = new THREE.Path(); c.absarc(0, 0, 0.025, 0, TAU, true); sh.holes.push(c);
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  return g;
}
function pill(ax, ay, bx, by, ra, rb = ra) {
  // a rounded "bridge" shape joining two circles
  const sh = new THREE.Shape();
  const ang = Math.atan2(by - ay, bx - ax);
  sh.absarc(ax, ay, ra, ang + Math.PI / 2, ang + Math.PI * 1.5, false);
  sh.absarc(bx, by, rb, ang - Math.PI / 2, ang + Math.PI / 2, false);
  sh.closePath();
  return sh;
}
function buildGeometry() {
  const G = {};
  // case: brushed flank, polished chamfers, polished bezel, sapphire dome
  G.caseFlank = lathe([[1.935, -0.30], [1.951, -0.2], [1.956, 0.0], [1.951, 0.15], [1.933, 0.23]]);
  G.caseLow = lathe([[1.5, -0.47], [1.78, -0.47], [1.935, -0.30]]);
  G.caseTop = lathe([[1.933, 0.23], [1.87, 0.29], [1.68, 0.29], [1.68, -0.3]]);
  G.bezel = lathe([[1.865, 0.285], [1.87, 0.33], [1.81, 0.405], [1.71, 0.442], [1.625, 0.446], [1.605, 0.40], [1.62, 0.30], [1.865, 0.285]]);
  G.crystal = lathe([[0, 0.405], [1.615, 0.395], [1.615, 0.442], [1.35, 0.49], [0.8, 0.514], [0, 0.522]], 128);
  G.dial = new THREE.CircleGeometry(1.6, 160);
  G.rehaut = lathe([[1.61, 0.30], [1.43, 0.105]]);
  G.caseback = lathe([[1.2, -0.54], [1.6, -0.54], [1.66, -0.47], [1.2, -0.47], [1.2, -0.54]]);
  G.casebackFace = new THREE.RingGeometry(1.22, 1.6, 160, 1);
  G.backGlass = new THREE.CircleGeometry(1.22, 128);
  // lugs: a side profile extruded across, mapped so that shape (u, v, w) -> watch (w, u, v)
  const ls = new THREE.Shape();
  ls.moveTo(1.45, -0.40); ls.lineTo(2.22, -0.35);
  ls.quadraticCurveTo(2.44, -0.33, 2.455, -0.16);
  ls.quadraticCurveTo(2.46, 0.04, 2.32, 0.10);
  ls.quadraticCurveTo(1.95, 0.25, 1.45, 0.275);
  ls.lineTo(1.45, -0.40);
  const lg = new THREE.ExtrudeGeometry(ls, { depth: 0.38, bevelEnabled: true, bevelThickness: 0.028, bevelSize: 0.028, bevelSegments: 5, curveSegments: 28 });
  lg.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
  lg.translate(-0.19, 0, 0);
  lg.computeVertexNormals();
  G.lug = lg;
  G.springBar = new THREE.CylinderGeometry(0.035, 0.035, 2.0, 16).rotateZ(Math.PI / 2);
  // crown with knurled flutes
  const cr = new THREE.CylinderGeometry(0.27, 0.27, 0.22, 96, 1);
  const p = cr.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    const rr = Math.hypot(x, z);
    if (rr > 0.2 && Math.abs(y) < 0.105) {
      const a = Math.atan2(z, x);
      const k = 1 + 0.04 * (Math.cos(a * 24) > 0 ? 1 : -0.2);
      p.setX(i, x * k); p.setZ(i, z * k);
    }
  }
  cr.computeVertexNormals();
  cr.rotateZ(-Math.PI / 2);
  G.crown = cr;
  G.crownTube = new THREE.CylinderGeometry(0.13, 0.15, 0.16, 32).rotateZ(-Math.PI / 2);
  G.crownCap = new THREE.CircleGeometry(0.2, 48).rotateY(Math.PI / 2);
  // applied indices + lume inlays
  G.index = new RoundedBoxGeometry(0.075, 0.25, 0.045, 2, 0.014);
  G.indexLume = new THREE.PlaneGeometry(0.038, 0.19);
  // hands
  const handShape = (len, w, tail) => {
    const s = new THREE.Shape();
    s.moveTo(-w * 0.55, -tail); s.lineTo(w * 0.55, -tail); s.lineTo(w, 0.05); s.lineTo(w * 0.75, len - 0.09); s.lineTo(0, len); s.lineTo(-w * 0.75, len - 0.09); s.lineTo(-w, 0.05); s.lineTo(-w * 0.55, -tail);
    const hole = new THREE.Path(); hole.absarc(0, 0, 0.025, 0, TAU, true); s.holes.push(hole);
    return s;
  };
  const handGeo = (len, w, tail) => new THREE.ExtrudeGeometry(handShape(len, w, tail), { depth: 0.016, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 3, curveSegments: 12 });
  G.hour = handGeo(0.86, 0.058, 0.16);
  G.minute = handGeo(1.32, 0.046, 0.2);
  const lumeStrip = (y0, y1, w) => { const s = new THREE.Shape(); s.moveTo(-w, y0); s.lineTo(w, y0); s.lineTo(w * 0.7, y1); s.lineTo(0, y1 + 0.03); s.lineTo(-w * 0.7, y1); s.lineTo(-w, y0); return new THREE.ShapeGeometry(s); };
  G.hourLume = lumeStrip(0.14, 0.74, 0.03);
  G.minuteLume = lumeStrip(0.2, 1.2, 0.024);
  const sec = new THREE.Shape();
  sec.moveTo(-0.007, -0.4); sec.lineTo(0.007, -0.4); sec.lineTo(0.005, 1.44); sec.lineTo(-0.005, 1.44); sec.lineTo(-0.007, -0.4);
  G.seconds = new THREE.ExtrudeGeometry(sec, { depth: 0.008, bevelEnabled: false });
  G.secCounter = new THREE.CylinderGeometry(0.055, 0.055, 0.012, 32).rotateX(Math.PI / 2);
  G.secLume = new THREE.CircleGeometry(0.028, 24);
  G.hub = new THREE.CylinderGeometry(0.075, 0.08, 0.04, 32).rotateX(Math.PI / 2);
  // movement
  G.plate = new THREE.CylinderGeometry(1.52, 1.52, 0.08, 128).rotateX(Math.PI / 2);
  G.gears = {
    barrel: gear(0.58, 72, 0.12, { hub: 0.18 }),
    center: gear(0.42, 64, 0.04),
    third: gear(0.31, 50, 0.035),
    fourth: gear(0.28, 44, 0.035),
    escape: gear(0.16, 15, 0.03, { holes: 3, hub: 0.05, toothH: 0.05 }),
  };
  G.pinion = new THREE.CylinderGeometry(0.05, 0.05, 0.12, 12).rotateX(Math.PI / 2);
  const ext = (sh, d) => { const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 32 }); g.translate(0, 0, -d / 2); return g; };
  G.bridgeBarrel = ext(pill(-0.55, 0.45, -1.18, 0.62, 0.66, 0.3), 0.07);
  G.bridgeTrain = ext(pill(0.02, 0.02, 1.25, 0.32, 0.26, 0.22), 0.07);
  G.bridgeTrain2 = ext(pill(0.42, 0.5, 0.72, 0.05, 0.2, 0.2), 0.07);
  G.cock = ext(pill(0.55, -0.85, 1.32, -0.42, 0.2, 0.24), 0.07);
  G.jewel = new THREE.CylinderGeometry(0.045, 0.045, 0.02, 20).rotateX(Math.PI / 2);
  G.chaton = new THREE.TorusGeometry(0.06, 0.012, 8, 28);
  G.screw = new THREE.CylinderGeometry(0.055, 0.055, 0.025, 24).rotateX(Math.PI / 2);
  G.slot = new THREE.BoxGeometry(0.1, 0.014, 0.03);
  G.balanceRim = new THREE.TorusGeometry(0.42, 0.034, 16, 120);
  G.spoke = new THREE.BoxGeometry(0.03, 0.42, 0.02);
  G.timingScrew = new THREE.CylinderGeometry(0.014, 0.014, 0.04, 8);
  const spiral = [];
  for (let i = 0; i <= 600; i++) { const t = i / 600, a = t * 13 * TAU, r = 0.07 + t * 0.25; spiral.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); }
  G.hairspring = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spiral), 1200, 0.0045, 4, false);
  G.staff = new THREE.CylinderGeometry(0.02, 0.02, 0.2, 12).rotateX(Math.PI / 2);
  const rs = new THREE.Shape(); rs.moveTo(0.12, 0); rs.absarc(0, 0, 1.42, 0, Math.PI, false); rs.lineTo(-0.12, 0); rs.absarc(0, 0, 0.12, Math.PI, 0, true);
  G.rotor = ext(rs, 0.035);
  const rw = new THREE.Shape(); rw.absarc(0, 0, 1.44, 0.08, Math.PI - 0.08, false); rw.absarc(0, 0, 1.2, Math.PI - 0.1, 0.1, true); rw.closePath();
  G.rotorWeight = ext(rw, 0.09);
  G.bearing = new THREE.TorusGeometry(0.15, 0.03, 12, 40);
  return G;
}

// ---------- the strap: a padded leather band swept around an invisible wrist ----------
const WRIST = new THREE.Vector3(0, 0, -2.9);
function strapGeometry({ a0, a1, dir, rho, w0, w1, t0, t1, roundEnd, lift = null }) {
  const N = 140, M = 14;
  const pos = [], uv = [], idx = [];
  let s = 0, prev = null;
  const total = Math.abs(a1 - a0) * rho;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const a = a0 + (a1 - a0) * u;
    const r = rho + (lift ? lift(a) : 0);
    const n = new THREE.Vector3(0, Math.sin(a), Math.cos(a));
    const c = WRIST.clone().addScaledVector(n, r);
    if (prev) s += c.distanceTo(prev);
    prev = c;
    let w = w0 + (w1 - w0) * u;
    const t = t0 + (t1 - t0) * u;
    if (roundEnd) { const d = (total - s) / (w * 0.5); if (d < 1) w *= Math.sqrt(Math.max(0.02, d * (2 - d))); }
    for (let j = 0; j < M; j++) {
      const q = (j / M) * TAU;
      // rounded-rectangle section, padded on top
      const cx = Math.cos(q), cy = Math.sin(q);
      const sx = Math.sign(cx) * Math.pow(Math.abs(cx), 0.35) * w / 2;
      const pad = cy > 0 ? 1 + 0.35 * (1 - Math.pow(Math.abs(sx) / (w / 2), 2)) : 1;
      const sy = Math.sign(cy) * Math.pow(Math.abs(cy), 0.5) * t / 2 * pad;
      const p = c.clone().add(new THREE.Vector3(sx, 0, 0)).addScaledVector(n, sy);
      pos.push(p.x, p.y, p.z);
      uv.push(s / 2.2, sx / w + 0.5);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const a = i * M + j, b = i * M + ((j + 1) % M), c = (i + 1) * M + j, d = (i + 1) * M + ((j + 1) % M);
    if (dir > 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const P0 = new THREE.Vector3(0, 2.28, -0.16);
const RHO = P0.distanceTo(WRIST);
const A0 = Math.atan2(P0.y - WRIST.y, P0.z - WRIST.z);

export class Watch {
  constructor(edition = 'glacier') {
    if (!GEO) GEO = buildGeometry();
    const E = this.edition = EDITIONS[edition];
    this.group = new THREE.Group();     // placement in the world
    this.body = new THREE.Group();      // the watch itself
    this.group.add(this.body);
    const mc = METALS[E.metal].color, ac = METALS[E.applied].color;
    const metal = (rough, aniso = 0) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...mc), metalness: 1, roughness: rough, anisotropy: aniso, side: THREE.DoubleSide });
    this.mBrushed = metal(0.3, 0.85);
    this.mPolished = metal(0.07);
    this.mApplied = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(...ac), metalness: 1, roughness: 0.06 });
    this.mLume = new THREE.MeshStandardMaterial({ color: 0xe4e9d2, roughness: 0.55, emissive: 0x8affd2, emissiveIntensity: 0 });
    this.mAccent = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(E.accent), roughness: 0.25, clearcoat: 1, metalness: 0.2 });
    this.mCrystal = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, thickness: 0.12, ior: 1.77, iridescence: 0.35, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 420], specularIntensity: 1, envMapIntensity: 1.2, transparent: false });
    this.mDial = new THREE.MeshPhysicalMaterial({ map: dialTexture({ color: E.dial, print: E.print, accent: E.accent }), metalness: 0.55, roughness: 0.32, anisotropy: 0.95, anisotropyMap: dialAnisotropy(), clearcoat: 0.35, clearcoatRoughness: 0.15 });
    const rt = rehautTexture(E.print, E.dial); rt.wrapS = THREE.RepeatWrapping; rt.repeat.set(-1, 1); rt.offset.set(0.5, 0);
    this.mRehaut = new THREE.MeshPhysicalMaterial({ map: rt, metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide });

    const B = this.body;
    for (const g of [GEO.caseFlank]) B.add(mesh(g, this.mBrushed));
    for (const g of [GEO.caseLow, GEO.caseTop, GEO.bezel]) B.add(mesh(g, this.mPolished));
    this.crystal = mesh(GEO.crystal, this.mCrystal, false);
    B.add(this.crystal);
    const dial = mesh(GEO.dial, this.mDial, false); dial.position.z = 0.1; B.add(dial);
    B.add(mesh(GEO.rehaut, this.mRehaut, false));
    // lugs and the crown
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const l = mesh(GEO.lug, this.mBrushed); l.position.x = sx * 1.21; l.scale.y = sy; B.add(l);
    }
    for (const sy of [-1, 1]) { const sb = mesh(GEO.springBar, this.mPolished); sb.position.set(0, sy * 2.28, -0.16); B.add(sb); }
    const crown = new THREE.Group(); crown.position.set(1.95, 0, -0.04);
    const tube = mesh(GEO.crownTube, this.mPolished); tube.position.x = 0.07;
    const cr = mesh(GEO.crown, this.mBrushed); cr.position.x = 0.25;
    const cap = mesh(GEO.crownCap, this.mPolished); cap.position.x = 0.365;
    crown.add(tube, cr, cap); B.add(crown);
    this.crown = crown;
    // applied indices
    for (let k = 0; k < 12; k++) {
      if (k === 3) continue;
      const th = (k / 12) * TAU;
      const offs = k === 0 ? [-0.055, 0.055] : [0];
      for (const o of offs) {
        const g = new THREE.Group();
        g.position.set(Math.sin(th) * 1.22 + Math.cos(th) * o, Math.cos(th) * 1.22 - Math.sin(th) * o, 0.1 + 0.0225);
        g.rotation.z = -th;
        const ix = mesh(GEO.index, this.mApplied); const lu = mesh(GEO.indexLume, this.mLume, false); lu.position.z = 0.0235;
        if (k % 3 === 0 && k !== 0) { ix.scale.set(1.25, 1.0, 1); }
        g.add(ix, lu); B.add(g);
      }
    }
    // hands
    const hand = (geo, lume, z) => { const g = new THREE.Group(); g.position.z = z; const h = mesh(geo, this.mApplied); h.position.z = -0.008; g.add(h); if (lume) { const l = mesh(lume, this.mLume, false); l.position.z = 0.0145; g.add(l); } B.add(g); return g; };
    this.hHour = hand(GEO.hour, GEO.hourLume, 0.165);
    this.hMinute = hand(GEO.minute, GEO.minuteLume, 0.195);
    this.hSec = new THREE.Group(); this.hSec.position.z = 0.225;
    const sh = mesh(GEO.seconds, this.mAccent); sh.position.z = -0.004;
    const cw = mesh(GEO.secCounter, this.mAccent); cw.position.set(0, -0.28, 0);
    const sl = mesh(GEO.secLume, this.mLume, false); sl.position.set(0, 1.15, 0.006);
    this.hSec.add(sh, cw, sl); B.add(this.hSec);
    const hub = mesh(GEO.hub, this.mApplied); hub.position.z = 0.235; B.add(hub);

    // the caseback (opens in the exploded view) and the movement
    this.back = new THREE.Group();
    this.back.add(mesh(GEO.caseback, this.mPolished));
    const face = mesh(GEO.casebackFace, new THREE.MeshPhysicalMaterial({ map: casebackTexture(), color: new THREE.Color(...mc).multiplyScalar(1.3), metalness: 1, roughness: 0.3 }), false);
    face.position.z = -0.541; face.rotation.y = Math.PI; this.back.add(face);
    const bg = mesh(GEO.backGlass, new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: 0, thickness: 0.1, ior: 1.77, iridescence: 0.3 }), false);
    bg.position.z = -0.535; bg.rotation.y = Math.PI; this.back.add(bg);
    B.add(this.back);
    this.buildMovement();
    this.buildStrap();
    this.explode = 0;
    this.aside = 0;
    this.lume = 0;
    this.balanceSpeed = 1;
    this.handsTime = 10 * 3600 + 9 * 60 + 30;   // 10:09:30, the classic pose
    this.rotorAngle = 0.4;
  }

  buildMovement() {
    const rhodium = new THREE.MeshPhysicalMaterial({ color: 0xd0d3d6, metalness: 1, roughness: 0.28, map: perlage() });
    const plateSide = new THREE.MeshPhysicalMaterial({ color: 0xc4c7ca, metalness: 1, roughness: 0.3 });
    const gs = genevaStripes(); gs.repeat.set(0.55, 0.55);
    const bridgeM = new THREE.MeshPhysicalMaterial({ color: 0xe1e3e5, metalness: 1, roughness: 0.22, map: gs });
    const goldM = new THREE.MeshPhysicalMaterial({ color: 0xe8be6a, metalness: 1, roughness: 0.16 });
    const ruby = new THREE.MeshPhysicalMaterial({ color: 0xb0102c, roughness: 0.05, metalness: 0, clearcoat: 1, sheen: 0, emissive: 0x2a0208 });
    const blue = new THREE.MeshPhysicalMaterial({ color: 0x1d3f9a, metalness: 1, roughness: 0.22 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 });
    const steelM = new THREE.MeshPhysicalMaterial({ color: 0xbfc3c8, metalness: 1, roughness: 0.15 });
    const rt = rotorTexture(); rt.repeat.set(1 / 2.9, 1 / 2.9); rt.offset.set(0.5, 0.5);
    const rotorM = new THREE.MeshPhysicalMaterial({ color: 0xd8dadc, metalness: 1, roughness: 0.25, map: rt, anisotropy: 0.6 });
    const tungsten = new THREE.MeshPhysicalMaterial({ color: 0x8a8c8f, metalness: 1, roughness: 0.12 });

    const L = this.layers = {};
    const layer = (name, z) => { const g = new THREE.Group(); g.position.z = z; g.userData.z0 = z; this.body.add(g); L[name] = g; return g; };
    // main plate
    const plate = layer('plate', 0.0);
    plate.add(mesh(GEO.plate, [plateSide, rhodium, rhodium]));
    // the going train (gears sit behind the plate)
    const train = layer('train', -0.12);
    this.gears = [];
    const g = (geo, x, y, speed, mat = goldM) => { const m = mesh(geo, mat); m.position.set(x, y, 0); train.add(m); const p = mesh(GEO.pinion, steelM); p.position.set(x, y, 0.02); train.add(p); this.gears.push({ m, speed }); return m; };
    g(GEO.gears.barrel, -0.55, 0.45, -0.02);
    g(GEO.gears.center, 0.0, 0.0, 0.1);
    g(GEO.gears.third, 0.42, 0.5, -0.5);
    g(GEO.gears.fourth, 0.72, 0.05, 1.0);
    this.escape = g(GEO.gears.escape, 0.62, -0.38, 0, steelM);
    // bridges with Geneva stripes, jewels, blued screws
    const bridges = layer('bridges', -0.24);
    for (const geo of [GEO.bridgeBarrel, GEO.bridgeTrain, GEO.bridgeTrain2]) bridges.add(mesh(geo, bridgeM));
    const jewel = (layerG, x, y, z = -0.04) => { const j = mesh(GEO.jewel, ruby, false); j.position.set(x, y, z); const c = mesh(GEO.chaton, goldM, false); c.position.set(x, y, z - 0.002); layerG.add(j, c); };
    for (const [x, y] of [[-0.55, 0.45], [0, 0], [0.42, 0.5], [0.72, 0.05], [0.62, -0.38]]) jewel(bridges, x, y);
    const screw = (layerG, x, y, z = -0.045, a = 0) => { const s = mesh(GEO.screw, blue, false); s.position.set(x, y, z); const sl = mesh(GEO.slot, dark, false); sl.position.set(x, y, z - 0.012); sl.rotation.z = a; layerG.add(s, sl); };
    screw(bridges, -1.12, 0.62, -0.045, 0.4); screw(bridges, -0.2, 0.9, -0.045, 1.2); screw(bridges, 1.18, 0.3, -0.045, 2.1); screw(bridges, -0.95, 0.05, -0.045, 0.2);
    // balance cock + balance wheel (the beating heart)
    const cock = layer('cock', -0.34);
    cock.add(mesh(GEO.cock, bridgeM));
    jewel(cock, 0.55, -0.85); screw(cock, 1.28, -0.42, -0.045, 0.9);
    const bal = layer('balance', -0.28);
    this.balance = new THREE.Group(); this.balance.position.set(0.55, -0.85, 0);
    this.balance.add(mesh(GEO.balanceRim, goldM));
    for (let k = 0; k < 3; k++) { const sp = mesh(GEO.spoke, goldM); sp.rotation.z = (k / 3) * TAU; sp.position.set(Math.sin(-(k / 3) * TAU) * 0.2, Math.cos((k / 3) * TAU) * 0.2, 0); this.balance.add(sp); }
    for (let k = 0; k < 12; k++) { const ts = mesh(GEO.timingScrew, goldM); const a = (k / 12) * TAU; ts.position.set(Math.cos(a) * 0.455, Math.sin(a) * 0.455, 0); ts.rotation.z = a - Math.PI / 2; this.balance.add(ts); }
    this.balance.add(mesh(GEO.staff, steelM));
    bal.add(this.balance);
    this.hairspring = mesh(GEO.hairspring, blue, false);
    this.hairspring.position.set(0.55, -0.85, -0.03);
    bal.add(this.hairspring);
    // rotor
    const rot = layer('rotor', -0.42);
    this.rotor = new THREE.Group();
    this.rotor.add(mesh(GEO.rotor, rotorM), mesh(GEO.rotorWeight, tungsten));
    const brg = mesh(GEO.bearing, steelM); brg.position.z = -0.03; rot.add(brg);
    rot.add(this.rotor);
    // anchors for the callouts (in watch space)
    this.anchors = {
      rotor: new THREE.Vector3(-0.6, 0.9, 0), balance: new THREE.Vector3(0.55, -0.85, 0), bridges: new THREE.Vector3(-0.9, 0.55, 0),
      train: new THREE.Vector3(0.42, 0.5, 0), plate: new THREE.Vector3(-1.1, -0.9, 0), back: new THREE.Vector3(-0.8, -1.25, -0.54),
    };
  }

  buildStrap() {
    const E = this.edition;
    const map = leatherTexture(E.strap); map.repeat.set(1, 1);
    const bump = leatherBump();
    const mat = new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 0.6, roughness: 0.62, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new THREE.Color(E.strap).multiplyScalar(1.6), side: THREE.DoubleSide });
    this.strap = new THREE.Group();
    const top = mesh(strapGeometry({ a0: A0, a1: A0 + 3.08, dir: 1, rho: RHO, w0: 2.0, w1: 1.62, t0: 0.32, t1: 0.22, roundEnd: true, lift: (a) => 0.34 * THREE.MathUtils.smoothstep(a, A0 + 2.55, A0 + 2.85) }), mat);
    const bottom = mesh(strapGeometry({ a0: -A0, a1: -A0 - 1.92, dir: -1, rho: RHO, w0: 2.0, w1: 1.66, t0: 0.32, t1: 0.24, roundEnd: false }), mat);
    this.strap.add(top, bottom);
    // holes in the long strap
    const holeM = new THREE.MeshStandardMaterial({ color: 0x0c0806, roughness: 1 });
    for (let k = 0; k < 6; k++) {
      const a = A0 + 1.15 + k * 0.17;
      const n = new THREE.Vector3(0, Math.sin(a), Math.cos(a));
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.06, 20), holeM);
      h.position.copy(WRIST).addScaledVector(n, RHO + 0.185);
      h.lookAt(h.position.clone().add(n));
      this.strap.add(h);
    }
    // the buckle at the end of the short strap
    const ab = -A0 - 1.92;
    const nb = new THREE.Vector3(0, Math.sin(ab), Math.cos(ab));
    const tb = new THREE.Vector3(0, -Math.cos(ab), Math.sin(ab));
    const frame = new THREE.Shape();
    const bw = 1.05, bh = 0.5, br = 0.22;
    frame.moveTo(-bw + br, -bh); frame.lineTo(bw - br, -bh); frame.quadraticCurveTo(bw, -bh, bw, -bh + br); frame.lineTo(bw, bh - br); frame.quadraticCurveTo(bw, bh, bw - br, bh);
    frame.lineTo(-bw + br, bh); frame.quadraticCurveTo(-bw, bh, -bw, bh - br); frame.lineTo(-bw, -bh + br); frame.quadraticCurveTo(-bw, -bh, -bw + br, -bh);
    const pts = frame.getSpacedPoints(120).map((p) => new THREE.Vector3(p.x, p.y, 0));
    const tubeG = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 200, 0.055, 12, true);
    const buckle = new THREE.Group();
    buckle.add(mesh(tubeG, this.mPolished));
    const tongue = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 12), this.mPolished); tongue.position.y = 0.0; buckle.add(tongue);
    buckle.position.copy(WRIST).addScaledVector(nb, RHO + 0.18);
    const m4 = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), tb, nb);
    buckle.quaternion.setFromRotationMatrix(m4);
    buckle.position.addScaledVector(tb, 0.25);
    this.strap.add(buckle);
    this.body.add(this.strap);
  }

  setLayersExploded(e) {
    const ease = e * e * (3 - 2 * e);
    const off = { plate: -0.25, train: -0.95, bridges: -1.65, cock: -2.05, balance: -2.5, rotor: -3.2 };
    for (const k in this.layers) this.layers[k].position.z = this.layers[k].userData.z0 + off[k] * ease;
    this.back.position.z = -4.1 * ease;
    // for the macro of the balance, the rotor and the caseback step aside
    const s = this.aside * this.aside * (3 - 2 * this.aside);
    this.layers.rotor.position.x = -4.2 * s; this.back.position.x = -4.6 * s; this.layers.rotor.position.y = 1.2 * s;
    this.strap.visible = e < 0.02;
  }

  // world position of an anchor (for callouts)
  anchorWorld(name, out = new THREE.Vector3()) {
    const a = this.anchors[name];
    const layerName = { rotor: 'rotor', balance: 'balance', bridges: 'bridges', train: 'train', plate: 'plate' }[name];
    out.copy(a);
    if (layerName) out.z += this.layers[layerName].position.z; else if (name === 'back') out.z += this.back.position.z;
    return this.body.localToWorld(out);
  }

  update(dt, time) {
    // hands: 8 beats per second
    this.handsTime += dt;
    const t = this.handsTime;
    const secs = Math.floor((t % 60) * 8) / 8;
    this.hSec.rotation.z = -(secs / 60) * TAU;
    this.hMinute.rotation.z = -((t % 3600) / 3600) * TAU;
    this.hHour.rotation.z = -((t % 43200) / 43200) * TAU;
    // the balance swings at 4 Hz (slowed down for the macro), the escape wheel steps, the train turns
    const bt = time * this.balanceSpeed;
    const ph = bt * 4 * TAU;
    this.balance.rotation.z = Math.sin(ph) * 4.6;
    this.hairspring.rotation.z = Math.sin(ph) * 4.6 * 0.5;
    this.hairspring.scale.setScalar(1 + Math.sin(ph) * 0.04);
    this.escape.rotation.z = -Math.floor(bt * 8) * (TAU / 15) * 0.5;
    for (const g of this.gears) if (g.speed) g.m.rotation.z += dt * g.speed * this.balanceSpeed;
    this.rotorAngle += dt * (0.35 + 1.5 * this.explode);
    this.rotor.rotation.z = this.rotorAngle;
    this.mLume.emissiveIntensity = this.lume * 3.2;
    this.setLayersExploded(this.explode);
  }
}
