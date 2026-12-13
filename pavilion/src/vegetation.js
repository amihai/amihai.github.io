import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm2, noise2, addShaderHook, clamp, smoothstep, canvasTexture } from './util.js';
import { terrainHeight, PLAZA } from './terrain.js';

// Mediterranean planting around the pavilion: umbrella pines, Italian cypresses, low shrubs and dry grass.
// Foliage is built from alpha-tested cards (needle tufts, cypress sprays, grass blades — all drawn procedurally
// into canvases) around a dark inner core, so silhouettes are fine-grained and light filters through.
// Everything moves in a wind field: gust fronts travel across the site, trees bend with them, cards flutter.

export const WIND_DIR = new THREE.Vector2(0.86, 0.5).normalize(); // blowing toward +x (east), a little south

// cheap 3-D value noise for vertex displacement (deterministic)
function n3(x, y, z) { return noise2(x + z * 1.7, y - z * 0.9) * 0.6 + noise2(y * 1.3 - x * 0.4, z * 1.1 + x * 0.7) * 0.4; }

// ------------------------------------------------------------------------------------------------
// Procedural textures
// ------------------------------------------------------------------------------------------------
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

// Stone pine: tufts of long paired needles at the ends of twigs
function needleTexture() {
  const r = mulberry32(7);
  return canvasTexture(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round';
    const tuft = (x, y, ang, len, n, shade) => {
      // twig
      const tx = x - Math.cos(ang) * len * 0.5, ty = y - Math.sin(ang) * len * 0.5;
      g.strokeStyle = rgb(70 * shade, 52 * shade, 36 * shade);
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke();
      // needles fan out forward from the twig end and along its last third
      for (let i = 0; i < n; i++) {
        const k = r();
        const bx = x - Math.cos(ang) * len * 0.35 * k, by = y - Math.sin(ang) * len * 0.35 * k;
        const a = ang + (r() - 0.5) * 2.3;
        const L = len * (0.55 + r() * 0.5);
        const ex = bx + Math.cos(a) * L, ey = by + Math.sin(a) * L;
        const mx = (bx + ex) / 2 + Math.cos(a + Math.PI / 2) * L * 0.08 * (r() - 0.5);
        const my = (by + ey) / 2 + Math.sin(a + Math.PI / 2) * L * 0.08 * (r() - 0.5);
        const v = 0.75 + r() * 0.5;
        g.strokeStyle = rgb(58 * v * shade, 86 * v * shade, 40 * v * shade);
        g.lineWidth = 1.4 + r() * 0.9;
        g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
      }
    };
    for (let i = 0; i < 26; i++) {
      const x = 80 + r() * 352, y = 80 + r() * 352;
      const ang = Math.atan2(y - 256, x - 256) + (r() - 0.5) * 0.9;
      tuft(x, y, ang, 70 + r() * 50, 70, 0.75 + r() * 0.35);
    }
  }, { aniso: 4 });
}

// Cypress: flat, finely divided sprays of scale leaves
function sprayTexture() {
  const r = mulberry32(11);
  return canvasTexture(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.lineCap = 'round';
    const branch = (x, y, ang, len, depth, shade) => {
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      const v = 0.8 + r() * 0.4;
      g.strokeStyle = rgb(36 * v * shade, 58 * v * shade, 30 * v * shade);
      g.lineWidth = Math.max(1.2, depth * 1.6);
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke();
      // scale leaves along the segment
      const nL = Math.ceil(len / 3.2);
      for (let i = 0; i < nL; i++) {
        const t = i / nL;
        const px = x + (ex - x) * t, py = y + (ey - y) * t;
        const u = 0.8 + r() * 0.45;
        g.fillStyle = rgb(44 * u * shade, 72 * u * shade, 36 * u * shade);
        g.beginPath(); g.ellipse(px, py, 2.4 + depth * 0.6, 1.6 + depth * 0.4, ang, 0, Math.PI * 2); g.fill();
      }
      if (depth <= 0) return;
      const n = 2 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const t = 0.3 + 0.7 * r();
        branch(x + (ex - x) * t, y + (ey - y) * t, ang + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), len * (0.45 + r() * 0.25), depth - 1, shade);
      }
      branch(ex, ey, ang + (r() - 0.5) * 0.4, len * 0.6, depth - 1, shade);
    };
    for (let i = 0; i < 9; i++) {
      const x = 90 + r() * 330, y = 470 - r() * 60;
      branch(x, y, -Math.PI / 2 + (r() - 0.5) * 0.9, 120 + r() * 80, 3, 0.8 + r() * 0.35);
    }
  }, { aniso: 4 });
}

// Pine bark: thick reddish-grey plates split by dark fissures (u = along the trunk)
function barkTexture() {
  const r = mulberry32(13);
  const t = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = rgb(38, 30, 25);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = r() * w, y = r() * h, pw = 30 + r() * 70, ph = 12 + r() * 22;
      const v = 0.75 + r() * 0.5;
      const red = r() < 0.25;
      g.fillStyle = red ? rgb(150 * v, 92 * v, 60 * v) : rgb(104 * v, 86 * v, 72 * v);
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        g.beginPath();
        g.ellipse(x + ox, y + oy, pw / 2, ph / 2, (r() - 0.5) * 0.25, 0, Math.PI * 2);
        g.fill();
      }
    }
    // fine vertical streaks
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rgb(30, 24, 20, 0.25);
      g.fillRect(r() * w, r() * h, 8 + r() * 20, 1);
    }
  }, { aniso: 4 });
  t.repeat.set(4, 1.5);
  return t;
}

// Dry Mediterranean grass: olive blades, straw-coloured stems, a few seed heads
function grassTexture() {
  const r = mulberry32(17);
  return canvasTexture(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cols = [[112, 122, 62], [96, 108, 52], [150, 140, 86], [176, 158, 104], [128, 124, 70], [84, 96, 48]];
    for (let i = 0; i < 140; i++) {
      const x0 = 40 + r() * 432;
      const H = h * (0.45 + r() * 0.52);
      const lean = (r() - 0.5) * 120 + (x0 - 256) * 0.35;
      const c = cols[Math.floor(r() * cols.length)], v = 0.8 + r() * 0.35;
      const wB = 3 + r() * 3.5;
      g.fillStyle = rgb(c[0] * v, c[1] * v, c[2] * v);
      g.beginPath();
      g.moveTo(x0 - wB, h);
      g.quadraticCurveTo(x0 + lean * 0.3, h - H * 0.6, x0 + lean, h - H);
      g.quadraticCurveTo(x0 + lean * 0.3 + wB * 0.4, h - H * 0.6, x0 + wB, h);
      g.closePath();
      g.fill();
      if (r() < 0.12) {
        // a seed head on a straw stem
        g.fillStyle = rgb(190 * v, 172 * v, 120 * v);
        const sx = x0 + lean, sy = h - H;
        for (let k = 0; k < 7; k++) {
          g.beginPath(); g.ellipse(sx - lean * 0.02 * k, sy + k * 5, 2.6, 4.2, 0.3, 0, Math.PI * 2); g.fill();
        }
      }
    }
  }, { aniso: 4, repeat: false });
}

// ------------------------------------------------------------------------------------------------
// Card geometry builder
// ------------------------------------------------------------------------------------------------
class Cards {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.ao = []; this.fl = []; this.idx = []; }
  // centre c, card normal n, shading normal sn, size w x h, upright: keep the texture's up toward world up
  add(c, n, sn, w, h, ao, rnd, upright = false, cup = 0.12) {
    let t2;
    if (upright) {
      t2 = new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y);
      if (t2.lengthSq() < 1e-4) t2.set(1, 0, 0);
      t2.normalize();
    } else {
      const a = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
      t2 = new THREE.Vector3().crossVectors(n, a).normalize();
    }
    const t1 = new THREE.Vector3().crossVectors(t2, n).normalize();
    const base = this.pos.length / 3;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]];
    for (const [i, j] of corners) {
      const p = c.clone().addScaledVector(t1, (i * w) / 2).addScaledVector(t2, (j * h) / 2);
      // the card is cupped: its centre sits a little deeper than the rim -> it reads as a tuft, not a sheet
      if (i === 0 && j === 0) p.addScaledVector(n, -cup * w);
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(sn.x, sn.y, sn.z);
      this.uv.push((i + 1) / 2, (j + 1) / 2);
      this.ao.push(i === 0 ? ao * 0.85 : ao);
      this.fl.push(i === 0 ? 0.2 : 1);
    }
    this.idx.push(base, base + 1, base + 4, base + 1, base + 2, base + 4, base + 2, base + 3, base + 4, base + 3, base, base + 4);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('ao', new THREE.Float32BufferAttribute(this.ao, 1));
    g.setAttribute('flut', new THREE.Float32BufferAttribute(this.fl, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// indexed icosphere (shared vertices -> smooth normals after displacement)
function smoothSphere(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return mergeVertices(g);
}

function taper(tube, r0, r1) {
  const p = tube.attributes.position, path = tube.parameters.path, segs = tube.parameters.tubularSegments;
  const radial = tube.parameters.radialSegments;
  const c = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    path.getPointAt(i / segs, c);
    const s = (r0 + (r1 - r0) * Math.pow(i / segs, 0.8)) / tube.parameters.radius;
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * s, c.y + (p.getY(k) - c.y) * s, c.z + (p.getZ(k) - c.z) * s);
    }
  }
  tube.computeVertexNormals();
}

const addAO = (geo, fn) => {
  const p = geo.attributes.position, ao = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) ao[i] = fn(p.getX(i), p.getY(i), p.getZ(i));
  geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  geo.setAttribute('flut', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  return geo;
};

// ------------------------------------------------------------------------------------------------
// Plants
// ------------------------------------------------------------------------------------------------

// Stone (umbrella) pine, in metres: a leaning, slightly sinuous trunk forking under a flat crown of needle tufts.
function pineGeometry(seed) {
  const r = mulberry32(seed);
  const wood = [];
  const lean = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(0.8 + r() * 1.4);
  const H = 7.2 + r() * 1.6;
  const wob = () => new THREE.Vector3((r() - 0.5) * 0.35, 0, (r() - 0.5) * 0.35);
  const trunkPts = [new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(lean.x * 0.2, H * 0.3, lean.z * 0.2).add(wob()),
    new THREE.Vector3(lean.x * 0.55, H * 0.6, lean.z * 0.55).add(wob()), new THREE.Vector3(lean.x * 0.85, H * 0.85, lean.z * 0.85).add(wob()),
    new THREE.Vector3(lean.x, H, lean.z)];
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 20, 0.2, 9, false);
  taper(trunk, 0.27, 0.12);
  wood.push(trunk);
  const top = new THREE.Vector3(lean.x, H, lean.z);
  const nb = 4 + Math.floor(r() * 2);
  const cy = H + 1.25;
  const R = 3.4 + r() * 1.4;
  const pads = [];
  for (let b = 0; b < nb; b++) {
    const a = (b / nb) * Math.PI * 2 + r() * 0.8;
    const len = 1.8 + r() * 1.6;
    const e = top.clone().add(new THREE.Vector3(Math.cos(a) * len, 0.8 + r() * 1.0, Math.sin(a) * len));
    const mid = top.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.4, 0));
    const br = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top.clone().add(new THREE.Vector3(0, -0.7, 0)), mid, e]), 8, 0.1, 6, false);
    taper(br, 0.13, 0.04);
    wood.push(br);
    // secondary branches toward the rim of the crown
    for (let k = 0; k < 2; k++) {
      const a2 = a + (r() - 0.5) * 1.4, l2 = 0.9 + r() * 1.1;
      const e2 = e.clone().add(new THREE.Vector3(Math.cos(a2) * l2, 0.3 + r() * 0.4, Math.sin(a2) * l2));
      const b2 = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([e.clone().lerp(mid, 0.3), e.clone().add(new THREE.Vector3(0, 0.15, 0)), e2]), 5, 0.05, 4, false);
      taper(b2, 0.05, 0.02);
      wood.push(b2);
      pads.push({ c: e2.clone().setY(cy + (1 - Math.hypot(e2.x - lean.x, e2.z - lean.z) / R) * 0.6 + r() * 0.3), rx: 0.9 + r() * 0.6 });
    }
  }
  const nC = 12 + Math.floor(r() * 5);
  for (let c = 0; c < nC; c++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R;
    pads.push({ c: new THREE.Vector3(lean.x + Math.cos(a) * d, cy + (1 - d / R) * 0.7 + r() * 0.4, lean.z + Math.sin(a) * d), rx: 0.9 + r() * 0.7 });
  }
  // inner core: flattened dark clumps that keep the crown from looking hollow
  const core = [];
  for (const pd of pads) {
    const g = smoothSphere(1);
    g.scale(pd.rx * 0.72, pd.rx * 0.26, pd.rx * 0.72);
    g.translate(pd.c.x, pd.c.y - 0.08, pd.c.z);
    core.push(g);
  }
  const coreGeo = addAO(mergeGeometries(core), (x, y) => clamp(0.18 + 0.4 * smoothstep(cy - 0.8, cy + 1.2, y), 0.1, 0.6));
  coreGeo.computeVertexNormals();
  // needle tufts over the pads: mostly on top and around the rim, sparse underneath
  const cards = new Cards();
  const center = new THREE.Vector3(lean.x, cy, lean.z);
  for (const pd of pads) {
    const ry = pd.rx * 0.38;
    const n = Math.round(22 * pd.rx * pd.rx);
    for (let i = 0; i < n; i++) {
      const u = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      if (u.lengthSq() > 1 || u.lengthSq() < 1e-3) { i--; continue; }
      u.normalize();
      if (u.y < -0.2 && r() < 0.6) u.y = -u.y;
      const p = pd.c.clone().add(new THREE.Vector3(u.x * pd.rx * 0.92, u.y * ry, u.z * pd.rx * 0.92));
      const nrm = new THREE.Vector3(u.x / pd.rx, u.y / ry, u.z / pd.rx).normalize();
      // shading normal: the whole crown as one soft, flattened dome
      const sn = new THREE.Vector3().subVectors(p, center).multiply(new THREE.Vector3(1 / R, 2.2, 1 / R)).normalize().lerp(new THREE.Vector3(0, 1, 0), 0.35).normalize();
      const up = smoothstep(cy - 0.9, cy + 1.3, p.y);
      const rim = smoothstep(0.4, 1.0, Math.hypot(p.x - center.x, p.z - center.z) / R);
      const ao = clamp(0.3 + 0.55 * up + 0.25 * rim + 0.1 * u.y, 0.15, 1);
      const sz = 0.85 + r() * 0.5;
      cards.add(p, nrm.lerp(new THREE.Vector3(0, 1, 0), 0.25).normalize(), sn, sz * 1.15, sz, ao, r);
    }
  }
  const woodGeo = mergeGeometries(wood);
  return { woodGeo, coreGeo, cardGeo: cards.geometry(), height: H + 3 };
}

// Italian cypress, unit height: a narrow column of upright sprays around a dark core.
function cypressGeometry(seed) {
  const r = mulberry32(seed);
  const R = 0.062 + r() * 0.014;
  const prof = (t) => R * 1.45 * (0.55 + 0.45 * Math.sin(Math.PI * 0.5 * Math.min(1, t * 5.0))) * Math.pow(1 - t, 0.6) * smoothstep(0.0, 0.035, t);
  const pts = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push(new THREE.Vector2(Math.max(0.002, prof(t) * 0.86), 0.02 + t * 0.98)); }
  const core = new THREE.LatheGeometry(pts, 18);
  core.deleteAttribute('uv');
  const o = r() * 100;
  const lumpAt = (a, y) => n3(Math.cos(a) * 4 + o, y * 18, Math.sin(a) * 4) * 0.5 + n3(Math.cos(a) * 9, y * 44 + o, Math.sin(a) * 9) * 0.32;
  const cp = core.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
    const k = 1 + 0.42 * lumpAt(Math.atan2(z, x), y);
    cp.setX(i, x * k); cp.setZ(i, z * k);
  }
  addAO(core, (x, y) => 0.3 + 0.3 * smoothstep(0, 0.4, y));
  core.computeVertexNormals();
  const cards = new Cards();
  const n = 1100;
  for (let i = 0; i < n; i++) {
    // area-weighted height: the wide lower half gets more sprays
    let t;
    do { t = 0.02 + r() * 0.96; } while (r() > prof(t) / (R * 1.45) + 0.05);
    const a = r() * Math.PI * 2;
    const lump = lumpAt(a, t);
    const rad = prof(t) * (1 + 0.3 * lump) * (0.8 + r() * 0.22);
    const p = new THREE.Vector3(Math.cos(a) * rad, 0.02 + t * 0.98, Math.sin(a) * rad);
    const out = new THREE.Vector3(Math.cos(a), 0.3, Math.sin(a)).normalize();
    // sprays point upward along the trunk, slightly fanned; the card faces outward
    const nrm = new THREE.Vector3(Math.cos(a + (r() - 0.5) * 0.9), (r() - 0.3) * 0.8, Math.sin(a + (r() - 0.5) * 0.9)).normalize();
    const ao = clamp(0.45 + 0.6 * lump + 0.3 * smoothstep(0, 0.5, t), 0.25, 1);
    const sz = (0.032 + r() * 0.018) * (0.55 + 0.45 * Math.min(1, prof(t) / R));
    cards.add(p, nrm, out, sz, sz * 1.25, ao, r, true, 0.08);
  }
  return { coreGeo: core, cardGeo: cards.geometry() };
}

// Low evergreen shrub (lentisk / rosemary): a rounded mound of sprays, unit radius
function shrubGeometry(seed) {
  const r = mulberry32(seed);
  const core = smoothSphere(1);
  core.scale(0.78, 0.5, 0.78);
  addAO(core, (x, y) => 0.25 + 0.25 * smoothstep(-0.3, 0.4, y));
  core.computeVertexNormals();
  const cards = new Cards();
  for (let i = 0; i < 150; i++) {
    const u = new THREE.Vector3(r() * 2 - 1, r() * 1.2 - 0.15, r() * 2 - 1);
    if (u.lengthSq() > 1 || u.lengthSq() < 1e-3) { i--; continue; }
    u.normalize();
    const p = new THREE.Vector3(u.x * 0.92, Math.max(0.05, u.y * 0.62 + 0.05), u.z * 0.92);
    const sn = u.clone().lerp(new THREE.Vector3(0, 1, 0), 0.3).normalize();
    cards.add(p, u, sn, 0.5 + r() * 0.25, 0.5 + r() * 0.25, clamp(0.45 + 0.6 * Math.max(u.y, 0) + 0.2 * r(), 0.25, 1), r, true, 0.1);
  }
  return { coreGeo: core, cardGeo: cards.geometry() };
}

// A grass tuft: three crossed cards, 0.5 m tall (unit = metres)
function tuftGeometry() {
  const cards = new Cards();
  const r = mulberry32(3);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + r() * 0.3;
    const n = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    cards.add(new THREE.Vector3(0, 0.25, 0), n, new THREE.Vector3(0, 1, 0), 0.6, 0.5, 1, r, true, 0);
  }
  const g = cards.geometry();
  // flutter weight = height on the card (the roots stay put)
  const p = g.attributes.position, f = g.attributes.flut;
  for (let i = 0; i < p.count; i++) f.setX(i, clamp(p.getY(i) / 0.5, 0, 1));
  return g;
}

// ------------------------------------------------------------------------------------------------
// Materials
// ------------------------------------------------------------------------------------------------
const WIND_GLSL = /* glsl */ `
uniform float uWindT;
uniform vec2 uWindDir;
attribute float ao;
attribute float flut;
varying float vAO;
varying vec3 vFolW;
// gust fronts travel downwind across the site; between them the air is almost still
float windGust(vec2 p, float t) {
  float ph = dot(p, uWindDir) * 0.045 - t * 0.55;
  float g = 0.5 + 0.5 * sin(ph + 0.8 * sin(dot(p, vec2(-uWindDir.y, uWindDir.x)) * 0.03 + t * 0.11));
  return 0.18 + 0.82 * g * g;
}
`;

// sway: bend (m) at the top of the plant per unit gust; hScale: 1 / plant height in local units;
// flutter: amplitude (m) of the cards' own motion
function windHook(wind, { sway, hScale, flutter, freq = 1.0 }) {
  return (shader) => {
    shader.uniforms.uWindT = wind.time;
    shader.uniforms.uWindDir = wind.dir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + WIND_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vAO = ao;
{
  mat4 im = mat4(1.0);
#ifdef USE_INSTANCING
  im = instanceMatrix;
#endif
  vec3 ip = (modelMatrix * im[3]).xyz;
  float t = uWindT;
  float g = windGust(ip.xz, t);
  float ph = dot(ip.xz, vec2(0.37, 0.21));
  float h01 = clamp(position.y * ${hScale.toFixed(5)}, 0.0, 1.0);
  // the whole plant leans downwind with the gust and rocks a little around that lean
  float rock = sin(t * ${(1.3 * freq).toFixed(3)} + ph) * 0.35 + sin(t * ${(2.9 * freq).toFixed(3)} + ph * 1.7) * 0.15;
  vec2 bend = uWindDir * (g * (0.75 + rock)) * ${sway.toFixed(4)} * h01 * h01;
  bend += vec2(-uWindDir.y, uWindDir.x) * sin(t * ${(0.9 * freq).toFixed(3)} + ph * 2.3) * ${(sway * 0.2).toFixed(4)} * h01 * h01 * g;
  // the cards flutter on their own (needles, sprays, blades)
  vec3 fl = vec3(sin(t * 4.3 + dot(position, vec3(11.0, 7.0, 13.0)) + ph),
                 sin(t * 5.1 + dot(position, vec3(5.0, 13.0, 3.0))) * 0.6,
                 sin(t * 3.7 + dot(position, vec3(9.0, 3.0, 7.0)) + ph)) * flut * ${flutter.toFixed(4)} * (0.3 + g);
  vec3 dw = vec3(bend.x, -0.25 * dot(bend, bend) * ${(1 / Math.max(sway, 1e-3)).toFixed(3)}, bend.y) + fl;
  transformed += inverse(mat3(modelMatrix * im)) * dw;
}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
{
  vec4 fw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  fw = instanceMatrix * fw;
#endif
  vFolW = (modelMatrix * fw).xyz;
}`);
  };
}

function foliageFrag(AP, { translucency = 0.12, cards = true } = {}) {
  return (shader) => {
    shader.uniforms.uSunDirF = AP.uniforms.apSunDir;
    shader.uniforms.uSunColF = AP.uniforms.apSunColor;
    let fs = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vAO;
varying vec3 vFolW;
uniform vec3 uSunDirF;
uniform vec3 uSunColF;
float fH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float fN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fH(i), fH(i + vec3(1, 0, 0)), f.x), mix(fH(i + vec3(0, 1, 0)), fH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(fH(i + vec3(0, 0, 1)), fH(i + vec3(1, 0, 1)), f.x), mix(fH(i + vec3(0, 1, 1)), fH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float cav = clamp(vAO * (0.75 + 0.45 * fN(vFolW * 1.7)), 0.0, 1.0);
diffuseColor.rgb *= mix(0.3, 1.1, cav);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 Vw = normalize(cameraPosition - vFolW);
  float back = pow(max(dot(-Vw, uSunDirF), 0.0), 3.0) + 0.15;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uSunColF * back * ${translucency.toFixed(3)} * cav;
  reflectedLight.indirectDiffuse *= mix(0.4, 1.0, cav);
}`);
    if (cards) {
      // keep the authored (outward) shading normal on both sides of a card
      fs = fs.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        // thin needles must not vanish into the mipmaps: sharpen alpha with distance
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec2 ts = vec2(textureSize(map, 0));
  vec2 dx = dFdx(vMapUv * ts), dy = dFdy(vMapUv * ts);
  float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  diffuseColor.a *= 1.0 + mip * 0.28;
}`);
    }
    shader.fragmentShader = fs;
  };
}

function cardMaterial(tex, AP, wind, windOpts, { color = new THREE.Color(1, 1, 1), translucency = 0.14, alphaTest = 0.42 } = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: tex, color, side: THREE.DoubleSide, alphaTest, alphaToCoverage: true, roughness: 0.85, metalness: 0,
  });
  addShaderHook(m, `wind-${JSON.stringify(windOpts)}`, windHook(wind, windOpts));
  addShaderHook(m, `fol-card-${translucency}`, foliageFrag(AP, { translucency }));
  return m;
}
function coreMaterial(color, AP, wind, windOpts) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 });
  addShaderHook(m, `wind-${JSON.stringify(windOpts)}`, windHook(wind, windOpts));
  addShaderHook(m, 'fol-core', foliageFrag(AP, { translucency: 0.04, cards: false }));
  return m;
}

// ------------------------------------------------------------------------------------------------
export function buildVegetation({ AP }) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  const wind = { time: { value: 0 }, dir: { value: WIND_DIR.clone() } };
  const rand = mulberry32(2029);
  const colliders = [];
  const tex = { needle: needleTexture(), spray: sprayTexture(), bark: barkTexture(), grass: grassTexture() };
  const W = {
    pine: { sway: 0.32, hScale: 1 / 11, flutter: 0.05, freq: 0.8 },
    cyp: { sway: 0.28, hScale: 1, flutter: 0.035, freq: 0.9 },
    shrub: { sway: 0.06, hScale: 1, flutter: 0.03, freq: 1.4 },
    grass: { sway: 0.16, hScale: 2, flutter: 0.025, freq: 1.8 },
  };
  const M = {
    bark: new THREE.MeshStandardMaterial({ map: tex.bark, roughness: 0.95 }),
    pineCore: coreMaterial(new THREE.Color(0.05, 0.075, 0.035), AP, wind, W.pine),
    pineCards: cardMaterial(tex.needle, AP, wind, W.pine, { color: new THREE.Color(1.05, 1.05, 0.95), translucency: 0.16 }),
    cypCore: coreMaterial(new THREE.Color(0.05, 0.085, 0.04), AP, wind, W.cyp),
    cypCards: cardMaterial(tex.spray, AP, wind, W.cyp, { color: new THREE.Color(0.82, 0.92, 0.78), translucency: 0.1 }),
    shrubCore: coreMaterial(new THREE.Color(0.12, 0.14, 0.08), AP, wind, W.shrub),
    shrubCards: cardMaterial(tex.spray, AP, wind, W.shrub, { color: new THREE.Color(1.4, 1.35, 1.05), translucency: 0.12 }),
    grass: cardMaterial(tex.grass, AP, wind, W.grass, { translucency: 0.22, alphaTest: 0.45 }),
  };
  addShaderHook(M.bark, 'wind-bark', windHook(wind, { sway: W.pine.sway, hScale: W.pine.hScale, flutter: 0 }));
  M.grass.roughness = 0.95;

  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const instanced = (geo, mat, list, { shadow = true, colors = null, layer = 0 } = {}) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    list.forEach((mm, i) => m.setMatrixAt(i, mm));
    if (colors) colors.forEach((c, i) => m.setColorAt(i, c));
    m.count = list.length;
    m.castShadow = shadow;
    m.receiveShadow = true;
    if (layer) m.layers.set(layer);
    m.computeBoundingSphere();
    group.add(m);
    return m;
  };
  // the bark has no card attributes: give it zero ao/flutter so the shared wind code compiles
  const woodAttrs = (g) => {
    const n = g.attributes.position.count;
    g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    g.setAttribute('flut', new THREE.BufferAttribute(new Float32Array(n), 1));
    return g;
  };

  const free = (x, z, m = 0) => !(x > PLAZA.x0 - 3 - m && x < PLAZA.x1 + 3 + m && z > PLAZA.z0 - 2.5 - m && z < PLAZA.z1 + 3 + m);

  // ---- cypresses ----
  const cyp = [];
  // a loose row behind the pavilion, at the foot of the hill (gap behind the hall's north opening)
  for (let x = -44; x <= 44; x += 3.4 + rand() * 2.2) {
    if (x > -14 && x < -6) continue;
    cyp.push([x + rand() * 0.8, -19.0 - rand() * 2.6, 10 + rand() * 5.5]);
  }
  // pairs framing the plaza ends and a few on the banks
  for (const [x, z] of [[-51, -6], [-51.5, 2], [-52, 10], [51, -6], [51.5, 2], [52, 10], [-50.5, 24], [50.5, 24], [-56, 31], [57, 30]]) {
    cyp.push([x + rand() * 0.6, z + rand() * 0.6, 10 + rand() * 5]);
  }
  const cypVariants = [cypressGeometry(11), cypressGeometry(23), cypressGeometry(37)];
  const cypM = cypVariants.map(() => []);
  for (const [x, z, h] of cyp) {
    const v = Math.floor(rand() * cypVariants.length);
    const y = terrainHeight(x, z) - 0.1;
    q.setFromAxisAngle(Y, rand() * Math.PI * 2);
    s.set(h * (0.9 + rand() * 0.25), h, h * (0.9 + rand() * 0.25));
    cypM[v].push(mtx.compose(pos.set(x, y, z), q, s).clone());
    colliders.push({ x, z, r: 0.95, yTop: y + h });
  }
  cypVariants.forEach((v, i) => {
    instanced(v.coreGeo, M.cypCore, cypM[i]);
    instanced(v.cardGeo, M.cypCards, cypM[i]);
  });

  // ---- umbrella pines ----
  const pines = [];
  const tryPine = (x, z, scale) => {
    if (!free(x, z, 3)) return;
    if (pines.some(([px, pz]) => Math.hypot(px - x, pz - z) < 7.5)) return;
    pines.push([x, z, scale]);
  };
  for (let i = 0; i < 420 && pines.length < 58; i++) tryPine(-95 + rand() * 190, -22 - rand() * 80, 0.85 + rand() * 0.45);
  for (let i = 0; i < 200 && pines.length < 80; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    tryPine(side * (56 + rand() * 40), -12 + rand() * 60, 0.85 + rand() * 0.35);
  }
  for (const x of [-38, -22, -6, 9, 25, 41]) tryPine(x + rand() * 4, 46 + rand() * 5, 0.95 + rand() * 0.3);
  const pineVariants = [pineGeometry(5), pineGeometry(17), pineGeometry(29), pineGeometry(41)];
  const pineM = pineVariants.map(() => []);
  for (const [x, z, sc] of pines) {
    const v = Math.floor(rand() * pineVariants.length);
    const y = terrainHeight(x, z);
    q.setFromAxisAngle(Y, rand() * Math.PI * 2);
    pineM[v].push(mtx.compose(pos.set(x, y, z), q, s.set(sc, sc, sc)).clone());
    colliders.push({ x, z, r: 0.35 * sc, yTop: y + 8 });
  }
  pineVariants.forEach((v, i) => {
    instanced(woodAttrs(v.woodGeo), M.bark, pineM[i]);
    instanced(v.coreGeo, M.pineCore, pineM[i]);
    instanced(v.cardGeo, M.pineCards, pineM[i]);
  });

  // ---- shrubs: under the pines, along the cypress row and on the banks ----
  const shrubs = [];
  const tryShrub = (x, z, rad) => {
    if (!free(x, z, 1.5)) return;
    if (shrubs.some(([sx, sz, sr]) => Math.hypot(sx - x, sz - z) < (sr + rad) * 0.8)) return;
    if (pines.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.2) || cyp.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 1.3)) return;
    shrubs.push([x, z, rad]);
  };
  for (let i = 0; i < 2600 && shrubs.length < 340; i++) {
    const x = -100 + rand() * 200, z = -95 + rand() * 150;
    const d = Math.hypot(x, z + 10);
    if (d > 105) continue;
    if (fbm2(x * 0.05 + 3, z * 0.05) < 0.02) continue;
    tryShrub(x, z, 0.5 + rand() * 0.8);
  }
  const shrubVariants = [shrubGeometry(51), shrubGeometry(52)];
  const shrubM = shrubVariants.map(() => []), shrubC = shrubVariants.map(() => []);
  for (const [x, z, rad] of shrubs) {
    const v = Math.floor(rand() * shrubVariants.length);
    q.setFromAxisAngle(Y, rand() * Math.PI * 2);
    shrubM[v].push(mtx.compose(pos.set(x, terrainHeight(x, z) - 0.08, z), q, s.set(rad, rad * (0.75 + rand() * 0.4), rad)).clone());
    // lentisk (deep green) and rosemary (grey-green)
    const grey = rand() < 0.4;
    shrubC[v].push(grey ? new THREE.Color(0.82, 0.9, 0.82) : new THREE.Color(0.75 + rand() * 0.2, 0.85 + rand() * 0.2, 0.6));
    if (rad > 0.7) colliders.push({ x, z, r: rad * 0.6, yTop: terrainHeight(x, z) + rad });
  }
  shrubVariants.forEach((v, i) => {
    instanced(v.coreGeo, M.shrubCore, shrubM[i]);
    instanced(v.cardGeo, M.shrubCards, shrubM[i], { colors: shrubC[i] });
  });

  // ---- dry grass: tufts over the planted ground (not the plaza, its gravel margin or the paths) ----
  const tufts = [], tuftC = [];
  const BAND = 2.4 + 1.6;
  for (let i = 0; i < 400000 && tufts.length < 42000; i++) {
    const x = -110 + rand() * 220, z = -105 + rand() * 175;
    const dx = Math.max(PLAZA.x0 - x, x - PLAZA.x1), dz = Math.max(PLAZA.z0 - z, z - PLAZA.z1);
    const outside = Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
    if (Math.max(dx, dz) <= 0 || outside < BAND + rand() * 1.5) continue;
    // densest right around the plaza (where you see it), thinning out over the hills
    if (rand() > Math.exp(-outside / 28)) continue;
    // patchy: denser in some places, bare soil in others, thinner under the pines' shade
    const dens = 0.55 + 0.9 * fbm2(x * 0.07 + 11, z * 0.07 - 5);
    if (rand() > dens) continue;
    const sc = 0.7 + rand() * 0.9;
    q.setFromAxisAngle(Y, rand() * Math.PI * 2);
    tufts.push(mtx.compose(pos.set(x, terrainHeight(x, z) - 0.03, z), q, s.set(sc * (0.8 + rand() * 0.5), sc, sc * (0.8 + rand() * 0.5))).clone());
    const dry = clamp(0.5 + fbm2(x * 0.03 - 7, z * 0.03 + 2) * 1.2 + (rand() - 0.5) * 0.3, 0, 1);
    tuftC.push(new THREE.Color().setRGB(1.0 + 0.15 * dry, 1.0 + 0.05 * dry, 0.9 - 0.2 * dry).multiplyScalar(0.85 + rand() * 0.25));
  }
  // grass is only seen by the main camera (not the pool reflections or the hall probe): layer 1
  instanced(tuftGeometry(), M.grass, tufts, { shadow: false, colors: tuftC, layer: 1 });

  // ---- distant woods on the hills: lumpy clumps, tinted per instance (no shadows) ----
  const clumps = [];
  for (let c = 0; c < 6; c++) {
    const g = smoothSphere(1);
    const a = (c / 6) * Math.PI * 2 + rand() * 0.5;
    const rr = c === 0 ? 0.62 : 0.42 + rand() * 0.1;
    g.scale(rr, rr * 0.72, rr);
    if (c > 0) g.translate(Math.cos(a) * 0.45, -0.12 + rand() * 0.15, Math.sin(a) * 0.45);
    else g.translate(0, 0.15, 0);
    clumps.push(g);
  }
  const farGeo = mergeGeometries(clumps);
  const fp = farGeo.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i);
    const k = 1 + 0.28 * n3(x * 5, y * 5, z * 5);
    fp.setXYZ(i, x * k, y * k, z * k);
  }
  addAO(farGeo, (x, y) => 0.4 + 0.6 * smoothstep(-0.5, 0.6, y));
  farGeo.computeVertexNormals();
  const far = [], farC = [];
  for (let i = 0; i < 9000 && far.length < 2200; i++) {
    const a = rand() * Math.PI * 2, d = 110 + Math.pow(rand(), 0.8) * 560;
    const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.9 - 30;
    if (!free(x, z, 40)) continue;
    if (fbm2(x * 0.011, z * 0.011) < -0.02) continue;
    const r = 2.6 + rand() * 2.6;
    q.setFromAxisAngle(Y, rand() * Math.PI * 2);
    far.push(mtx.compose(pos.set(x, terrainHeight(x, z) + r * 0.55, z), q, s.set(r, r * (0.8 + rand() * 0.5), r)).clone());
    const k = 0.7 + rand() * 0.6;
    farC.push(new THREE.Color(k * (0.85 + rand() * 0.25), k, k * (0.8 + rand() * 0.3)));
  }
  // holm oaks and pines seen from afar: dark, matte, slightly blue-grey with distance
  const farMat = coreMaterial(new THREE.Color(0.055, 0.075, 0.04), AP, wind, { sway: 0, hScale: 0, flutter: 0 });
  instanced(farGeo, farMat, far, { shadow: false, colors: farC });

  return {
    group, colliders, wind,
    update(time) { wind.time.value = time; },
  };
}
