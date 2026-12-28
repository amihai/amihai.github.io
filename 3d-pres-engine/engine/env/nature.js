import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, noise2, addShaderHook, clamp, lerp, smoothstep, canvasTexture } from '../core/util.js';

// Trees, shrubs and grass, all grown in code: alpha-tested cards (needles, leaves, fronds, blades, drawn into canvases)
// around a dark inner core, so silhouettes are fine and light filters through. One wind moves everything: gusts travel
// across the site, trunks lean, leaves flutter.
//
//   const nature = new Nature(day.atmosphere, { density: ctx.density });
//   nature.trees('broadleaf', [[-12, 4, 1], [9, -7, 1.2]], land.height);       // [x, z, scale]; also 'pine', 'cypress', 'palm'
//   nature.shrubs(list, land.height);
//   nature.grass({ area: { x0: -60, x1: 60, z0: -60, z1: 40 }, count: 40000, ground: land.height, where: (x, z) => (Math.abs(x) < 3 ? 0 : 1) });
//   scene.add(nature.group);  walk.colliders.push(...nature.colliders);  // and nature.update(time) every frame
// Plant in groups with gaps, vary the scale (0.8-1.25), and keep trees that frame a view 8-20 m from the camera.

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


function palmTrunkTexture() {
  return canvasTexture(256, 1024, (g, w, h) => {
    const rnd = mulberry32(5);
    g.fillStyle = '#8a7d6b'; g.fillRect(0, 0, w, h);
    // fibrous vertical streaks
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * w, y = rnd() * h;
      const c = 70 + rnd() * 80;
      g.fillStyle = `rgba(${c},${c * 0.9},${c * 0.75},${0.12 + rnd() * 0.25})`;
      g.fillRect(x, y, 1 + rnd() * 2.5, 8 + rnd() * 40);
    }
    // irregular, wavy leaf-scar rings
    let y = 0;
    while (y < h) {
      const gap = 18 + rnd() * 22;
      const amp = 2 + rnd() * 4, ph = rnd() * 6.28, thick = 2 + rnd() * 3;
      g.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const yy = y + Math.sin((x / w) * Math.PI * 2 * (1 + Math.floor(rnd() * 0.0 + 1)) + ph) * amp;
        x === 0 ? g.moveTo(x, yy) : g.lineTo(x, yy);
      }
      g.strokeStyle = `rgba(40,32,24,${0.45 + rnd() * 0.3})`; g.lineWidth = thick; g.stroke();
      g.strokeStyle = 'rgba(175,165,148,0.28)'; g.lineWidth = 1.5;
      g.save(); g.translate(0, thick + 1.5); g.stroke(); g.restore();
      // short cracks between rings
      for (let k = 0; k < 6; k++) {
        const cx = rnd() * w, cy = y + rnd() * gap;
        g.fillStyle = 'rgba(45,36,28,0.35)'; g.fillRect(cx, cy, 1.5, 3 + rnd() * 8);
      }
      y += gap;
    }
  });
}

function frondTexture(dry = false) {
  return canvasTexture(256, 1024, (g, w, h) => {
    const rnd = mulberry32(dry ? 77 : 11);
    g.clearRect(0, 0, w, h);
    const cx = w / 2;
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 135; k++) {
        const v = 0.04 + (k / 135) * 0.94 + (rnd() - 0.5) * 0.006;
        const y0 = (1 - v) * h;
        const len = (0.55 + 0.42 * Math.pow(Math.sin(Math.PI * Math.min(v * 1.08, 1)), 0.55)) * (0.82 + 0.3 * rnd()) * (w / 2 - 4);
        const ang = 0.5 + 0.35 * v + (rnd() - 0.5) * 0.15;
        const x1 = cx + side * Math.cos(ang) * len;
        const y1 = y0 - Math.sin(ang) * len * 1.2;
        const midx = cx + side * Math.cos(ang) * len * 0.5, midy = y0 - Math.sin(ang) * len * 0.5 - 10;
        const lw = 4.2 + rnd() * 2.2;
        let r, gg, b;
        if (dry) { r = 120 + rnd() * 50; gg = 95 + rnd() * 30; b = 50 + rnd() * 20; }
        else { r = 52 + rnd() * 40; gg = 88 + rnd() * 45; b = 30 + rnd() * 20; }
        const grad = g.createLinearGradient(cx, y0, x1, y1);
        grad.addColorStop(0, `rgb(${r * 0.8},${gg * 0.85},${b})`);
        grad.addColorStop(0.7, `rgb(${r},${gg},${b})`);
        grad.addColorStop(1, rnd() < 0.3 && !dry ? `rgb(${150},${140},${70})` : `rgb(${r * 1.1},${gg * 1.05},${b})`);
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(cx, y0 + lw);
        g.quadraticCurveTo(midx, midy + lw, x1, y1);
        g.quadraticCurveTo(midx, midy - lw, cx, y0 - lw);
        g.closePath();
        g.fill();
      }
    }
    g.strokeStyle = dry ? '#8a6c45' : '#8c8a4a';
    for (let y = 0; y < h; y += 4) {
      const v = 1 - y / h;
      g.lineWidth = 2 + 7 * (1 - v);
      g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y + 5); g.stroke();
    }
  });
}

// Coconut palm, in metres: a leaning ringed trunk, a crown of drooping fronds, the oldest ones dry.
// One tree per variant (instanced), instead of one big mesh.
function palmGeometry(seed) {
  const r = mulberry32(seed), H = 8 + r() * 2.5, lean = 0.1 + r() * 0.16, la = r() * Math.PI * 2, L = new THREE.Vector3(Math.sin(la), 0, Math.cos(la)), up = new THREE.Vector3(0, 1, 0), wig = r() - 0.5;
  const at = (t) => new THREE.Vector3(0, H * t - 0.2, 0).addScaledVector(L, lean * H * Math.pow(t, 1.7)).addScaledVector(new THREE.Vector3(-L.z, 0, L.x), Math.sin(t * Math.PI) * 0.25 * wig);
  const tp = [], tu = [], ti = [], NS = 26, NR = 10;
  for (let i = 0; i <= NS; i++) {
    const t = i / NS, c = at(t), T = at(Math.min(t + 0.01, 1)).sub(at(Math.max(t - 0.01, 0))).normalize(), a = new THREE.Vector3().crossVectors(T, new THREE.Vector3(1, 0, 0)).normalize(), b = new THREE.Vector3().crossVectors(T, a).normalize();
    const rad = 0.2 * (1 - 0.3 * t) + 0.16 * Math.exp(-t * 14) + 0.01 * Math.sin(t * 90);
    for (let j = 0; j <= NR; j++) { const q = (j / NR) * Math.PI * 2, p = c.clone().addScaledVector(a, Math.cos(q) * rad).addScaledVector(b, Math.sin(q) * rad); tp.push(p.x, p.y, p.z); tu.push((j / NR) * 2, (t * H) / 2.6); }
  }
  for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j; ti.push(a, a + NR + 1, a + 1, a + 1, a + NR + 1, a + NR + 2); }
  const mk = (p, u, ix, extra) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); for (const k in extra) g.setAttribute(k, new THREE.Float32BufferAttribute(extra[k], 1)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const top = at(1), sets = [0, 1].map(() => ({ p: [], u: [], ao: [], fl: [], ix: [] })), n = 22 + Math.floor(r() * 5);
  for (let f = 0; f < n; f++) {
    const dry = f < 4, S = sets[dry ? 1 : 0], a = f * 2.39996 + r() * 0.3, el = dry ? -1.0 - r() * 0.3 : lerp(0.75, -0.45, f / n) + (r() - 0.5) * 0.2, len = (dry ? 3.2 : 4.3) + r() * 1.4;
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), droop = dry ? 0.25 : 0.35 + r() * 0.25, N = 14, base = S.p.length / 3;
    const pts = Array.from({ length: N + 1 }, (_, i) => top.clone().addScaledVector(dir, (len * i) / N).add(new THREE.Vector3(0, -droop * len * (i / N) ** 2, 0)));
    for (let i = 0; i <= N; i++) {
      const s = i / N, T = pts[Math.min(i + 1, N)].clone().sub(pts[Math.max(i - 1, 0)]).normalize(), side = new THREE.Vector3().crossVectors(T, up).normalize(), down = new THREE.Vector3().crossVectors(side, T).normalize();
      const w = 0.88 * Math.pow(Math.sin(Math.PI * Math.min(s * 1.02 + 0.04, 1)), 0.6) * (dry ? 0.65 : 1), tw = Math.sin(s * 2 + f) * 0.15;
      for (let k = -1; k <= 1; k++) { const q = pts[i].clone().addScaledVector(side, k * w * 0.85).addScaledVector(down, -Math.abs(k) * w * (0.62 + tw)); S.p.push(q.x, q.y, q.z); S.u.push((k + 1) / 2, s); S.ao.push(0.55 + 0.45 * s); S.fl.push(s * s); }
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < 2; k++) { const q = base + i * 3 + k; S.ix.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
  }
  return { woodGeo: mk(tp, tu, ti, {}), cardGeo: mk(sets[0].p, sets[0].u, sets[0].ix, { ao: sets[0].ao, flut: sets[0].fl }), dryGeo: mk(sets[1].p, sets[1].u, sets[1].ix, { ao: sets[1].ao, flut: sets[1].fl }), height: H };
}

// Broad leaves on twigs (lime, oak, olive: change the tint): small, many, with gaps between them and a few yellowing ones
function leafTexture() {
  const r = mulberry32(23);
  return canvasTexture(1024, 1024, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const leaf = (x, y, a, L, shade) => {
      const v = (0.7 + r() * 0.55) * shade, old = r() < 0.04;
      g.save(); g.translate(x, y); g.rotate(a); g.scale(1, 0.55 + r() * 0.45);           // seen from every side
      g.fillStyle = old ? rgb(158 * v, 142 * v, 70 * v) : rgb((74 + r() * 18) * v, 104 * v, 44 * v);
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.28, -L * 0.36, L * 0.76, -L * 0.28, L, 0); g.bezierCurveTo(L * 0.76, L * 0.28, L * 0.28, L * 0.36, 0, 0); g.fill();
      g.strokeStyle = rgb(120 * v, 142 * v, 80 * v, 0.6); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * 0.9, 0); g.stroke();
      g.restore();
    };
    for (let i = 0; i < 30; i++) {
      const x0 = 512 + (r() - 0.5) * 420, y0 = 512 + (r() - 0.5) * 420, a = Math.atan2(y0 - 512, x0 - 512) + (r() - 0.5) * 1.4, len = 150 + r() * 210, shade = 0.72 + r() * 0.42, bend = (r() - 0.5) * 0.9;
      const at = (t) => [x0 + Math.cos(a + bend * t) * len * t, y0 + Math.sin(a + bend * t) * len * t];
      g.strokeStyle = rgb(84 * shade, 66 * shade, 46 * shade); g.lineWidth = 3.2; g.beginPath(); g.moveTo(x0, y0); for (let k = 1; k <= 6; k++) g.lineTo(...at(k / 6)); g.stroke();
      for (let k = 0, n = Math.round(len / 13); k < n; k++) { const t = 0.05 + (k / n) * 0.97, [x, y] = at(t); leaf(x, y, a + bend * t + (k % 2 ? 1 : -1) * (0.5 + r() * 0.9) * (1.1 - t * 0.6), 34 + r() * 26, shade); }
    }
  }, { aniso: 4 });
}

// A broad-leaved tree, about 7-8 m: a trunk that forks early and a loose, lopsided crown with sky showing through.
function broadleafGeometry(seed) {
  const r = mulberry32(seed), H = 2.2 + r() * 0.8, wood = [], pads = [], R = 2.7 + r() * 0.8, V = 2.3 + r() * 0.7, lean = new THREE.Vector3((r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8), C = new THREE.Vector3(lean.x, H + V * 0.92, lean.z), off = r() * 50;
  const limb = (pts, r0, r1, seg, rad) => { const t = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r0, rad, false); taper(t, r0, r1); wood.push(t); };
  const fork = new THREE.Vector3(lean.x * 0.6, H, lean.z * 0.6);
  limb([new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((r() - 0.5) * 0.25, H * 0.5, (r() - 0.5) * 0.25), fork], 0.2, 0.13, 12, 9);
  // the outline of the crown: an ellipsoid pushed in and out, so that no two sides are alike
  const shell = (a, u) => 1 + 0.42 * n3(Math.cos(a) * 1.3 + off, u * 1.7, Math.sin(a) * 1.3) + 0.12 * Math.sin(a * 2 + off);
  for (let i = 0, n = 6 + Math.floor(r() * 3); i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.7, u = r() * 1.3 - 0.45, k = 0.7 * shell(a, u), e = C.clone().add(new THREE.Vector3(Math.cos(a) * R * k, u * V * 0.75, Math.sin(a) * R * k));
    limb([fork.clone().add(new THREE.Vector3(0, -0.4 * r(), 0)), fork.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.3, 0)), e], 0.09, 0.025, 8, 6);
  }
  for (let i = 0, n = 54 + Math.floor(r() * 10); i < n; i++) {
    const u = 1 - (2 * (i + 0.5)) / n, a = i * 2.39996 + r() * 0.6, s = Math.sqrt(1 - u * u), k = shell(a, u) * (i % 4 === 0 ? 0.45 + 0.2 * r() : 0.8 + 0.2 * r()), y = u < 0 ? u * 0.72 : u;
    pads.push({ c: C.clone().add(new THREE.Vector3(Math.cos(a) * s * R * k, y * V * k, Math.sin(a) * s * R * k)), rx: 0.46 + r() * 0.42 });
  }
  const core = pads.map((p) => { const g = smoothSphere(1); g.scale(p.rx * 0.62, p.rx * 0.42, p.rx * 0.62); return g.translate(p.c.x, p.c.y, p.c.z); });
  const coreGeo = addAO(mergeGeometries(core), (x, y) => clamp(0.2 + 0.3 * smoothstep(C.y - V, C.y + V, y), 0.1, 0.5));
  coreGeo.computeVertexNormals();
  const cards = new Cards(), J = () => new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5);
  for (const p of pads) for (let i = 0, n = Math.round(24 * p.rx * p.rx + 11); i < n; i++) {
    const u = J().normalize(), q = p.c.clone().addScaledVector(u, p.rx * (0.7 + r() * 0.5)).setY(p.c.y + u.y * p.rx * 0.7);
    const dome = q.clone().sub(C).divide(new THREE.Vector3(R, V, R)), out = dome.length();
    // each spray turns its own way in the light: this is what separates foliage from a green ball
    const sn = dome.normalize().multiplyScalar(0.6).addScaledVector(u, 0.45).addScaledVector(J(), 0.75).add(new THREE.Vector3(0, 0.18, 0)).normalize();
    const ao = clamp(0.3 + 0.5 * smoothstep(0.4, 1.05, out) + 0.16 * u.y + 0.22 * smoothstep(C.y - V, C.y + V, q.y), 0.18, 1), sz = 0.66 + r() * 0.36;
    cards.add(q, u.clone().lerp(sn, 0.3).normalize(), sn, sz, sz, ao, r);
  }
  return { woodGeo: mergeGeometries(wood), coreGeo, cardGeo: cards.geometry(), height: H + 2 * V };
}

// A loose shrub about 1 m high
function shrubGeometry(seed) {
  const r = mulberry32(seed), cards = new Cards(), core = [], J = () => new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5);
  for (let k = 0; k < 9; k++) {
    const a = k * 2.39996, d = k ? 0.24 + r() * 0.34 : 0, c = new THREE.Vector3(Math.cos(a) * d, 0.24 + r() * 0.36, Math.sin(a) * d), rx = 0.2 + r() * 0.14;
    const g = smoothSphere(1); g.scale(rx * 0.7, rx * 0.7, rx * 0.7); g.translate(c.x, c.y, c.z); core.push(g);
    for (let i = 0; i < 20; i++) { const u = J().normalize(); u.y = Math.abs(u.y) * 0.9 - 0.2; const q = c.clone().addScaledVector(u, rx * (0.9 + r() * 0.5)), sn = q.clone().sub(new THREE.Vector3(0, 0.1, 0)).normalize().addScaledVector(J(), 0.7).normalize(); cards.add(q, u.normalize(), sn, 0.3 + r() * 0.12, 0.3 + r() * 0.12, clamp(0.35 + 0.6 * q.y + 0.2 * u.y, 0.2, 1), r); }
  }
  const coreGeo = addAO(mergeGeometries(core), (x, y) => clamp(0.15 + 0.4 * y, 0.1, 0.5)); coreGeo.computeVertexNormals();
  return { coreGeo, cardGeo: cards.geometry(), height: 0.95 };
}

// ------------------------------------------------------------------------------------------------
const KINDS = {
  pine: { make: pineGeometry, seeds: [5, 17, 29, 41], wind: { sway: 0.32, hScale: 1 / 11, flutter: 0.05, freq: 0.8 }, tex: needleTexture, tint: [1.15, 1.15, 1.0], core: [0.06, 0.09, 0.04], light: 0.2, bark: barkTexture, r: 0.35, height: 10 },
  cypress: { make: cypressGeometry, seeds: [11, 23, 37], unit: 12, wind: { sway: 0.28, hScale: 1, flutter: 0.035, freq: 0.9 }, tex: sprayTexture, tint: [1.0, 1.1, 0.92], core: [0.06, 0.1, 0.05], light: 0.14, r: 0.9, height: 12 },
  broadleaf: { make: broadleafGeometry, seeds: [3, 14, 27, 58], wind: { sway: 0.26, hScale: 1 / 7, flutter: 0.06, freq: 1.0 }, tex: leafTexture, tint: [1.0, 1.0, 0.95], core: [0.05, 0.075, 0.03], light: 0.3, bark: barkTexture, r: 0.3, height: 7 },
  palm: { make: palmGeometry, seeds: [2, 9, 31], wind: { sway: 0.4, hScale: 1 / 10, flutter: 0.22, freq: 0.9 }, tex: () => frondTexture(false), dry: () => frondTexture(true), tint: [1.1, 1.1, 1.0], light: 0.3, bark: palmTrunkTexture, r: 0.32, height: 9 },
  shrub: { make: shrubGeometry, seeds: [6, 19, 44], wind: { sway: 0.06, hScale: 1, flutter: 0.02, freq: 1.4 }, tex: leafTexture, tint: [0.95, 1.0, 0.9], core: [0.05, 0.075, 0.03], light: 0.22, r: 0.45, height: 1 },
};

export class Nature {
  constructor(atmosphere, { density = 1, seed = 2029, wind = [0.86, 0.5], shadows = true } = {}) {
    this.AP = atmosphere; this.density = density; this.shadows = shadows;
    this.rand = mulberry32(seed);
    this.wind = { time: { value: 0 }, dir: { value: new THREE.Vector2(...wind).normalize() } };
    this.group = new THREE.Group(); this.group.name = 'nature';
    this.colliders = [];                       // trunks, for Walkable.colliders
    this.cache = {};
  }
  update(time) { this.wind.time.value = time; }

  kit(kind) {
    if (this.cache[kind]) return this.cache[kind];
    const K = KINDS[kind], AP = this.AP, w = this.wind, col = (c) => new THREE.Color(...c), tex = K.tex();
    const M = { cards: cardMaterial(tex, AP, w, K.wind, { color: col(K.tint), translucency: K.light }) };
    if (K.core) M.core = coreMaterial(col(K.core), AP, w, K.wind);
    if (K.dry) M.dry = cardMaterial(K.dry(), AP, w, K.wind, { color: col([1, 1, 1]), translucency: 0.2 });
    if (K.bark) { M.bark = new THREE.MeshStandardMaterial({ map: K.bark(), roughness: 0.95 }); addShaderHook(M.bark, `wind-bark-${kind}`, windHook(w, { ...K.wind, flutter: 0 })); }
    for (const m of Object.values(M)) m.userData.noOcclusion = true;
    // shadows of the leaves, not of the cards they are drawn on
    M.depth = new THREE.MeshDepthMaterial({ map: tex, alphaTest: 0.42, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    addShaderHook(M.depth, `wind-depth-${kind}`, windHook(w, K.wind));
    return (this.cache[kind] = { K, M, variants: K.seeds.map((s) => K.make(s)) });
  }
  // places: [[x, z, scale], ...] · ground: height function
  trees(kind, places, ground = () => 0) {
    const { K, M, variants } = this.kit(kind), r = this.rand, mats = variants.map(() => []), hues = variants.map(() => []), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const [x, z, s = 1] of places) {
      const k = K.unit ? K.unit * s : s, y = ground(x, z) - 0.05 * s, v = Math.floor(r() * variants.length), warm = r() - 0.5, l = 0.86 + r() * 0.3;
      hues[v].push(new THREE.Color(l * (1 + 0.24 * warm), l, l * (1 - 0.2 * warm)));      // no two trees have quite the same green
      mats[v].push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(Y, r() * Math.PI * 2), new THREE.Vector3(k * (0.92 + r() * 0.16), k, k * (0.92 + r() * 0.16))));
      this.colliders.push({ x, z, r: K.r * s, yMin: y - 1, yTop: y + K.height * s });
    }
    variants.forEach((v, i) => {
      if (!mats[i].length) return;
      if (v.woodGeo) this.instanced(woodAttributes(v.woodGeo), M.bark, mats[i]);
      if (v.coreGeo) this.instanced(v.coreGeo, M.core, mats[i]);
      if (v.dryGeo) this.instanced(v.dryGeo, M.dry, mats[i]);
      const m = this.instanced(v.cardGeo, M.cards, mats[i], hues[i]);
      m.customDepthMaterial = M.depth;
    });
    return this;
  }
  shrubs(places, ground) { return this.trees('shrub', places, ground); }

  // tufts of meadow grass. where(x, z) 0..1 = how likely a tuft grows there; clearance around paths belongs in it too
  // tint: linear colour multiplier; dry: 0..1 how straw-coloured; height in metres
  grass({ area, count = 40000, ground = () => 0, where = () => 1, height = 0.5, dry = 0.4, tint = [1, 1, 1] }) {
    const r = this.rand, n = Math.round(count * this.density), list = [], colors = [], q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n * 14 && list.length < n; i++) {
      const x = lerp(area.x0, area.x1, r()), z = lerp(area.z0, area.z1, r());
      if (r() > where(x, z) * (0.55 + 0.9 * noise2(x * 0.09 + 11, z * 0.09 - 5) + 0.25)) continue;
      const s = (height / 0.5) * (0.65 + r() * 0.75), k = s * (0.8 + r() * 0.5), d = clamp(dry + noise2(x * 0.05 - 7, z * 0.05 + 2) * 0.9 + (r() - 0.5) * 0.3, 0, 1);
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, ground(x, z) - 0.03, z), q.setFromAxisAngle(Y, r() * Math.PI * 2), new THREE.Vector3(k, s, k)));
      colors.push(new THREE.Color(tint[0] * (0.92 + 0.3 * d), tint[1] * (1.05 + 0.05 * d), tint[2] * (0.92 - 0.2 * d)).multiplyScalar(0.85 + r() * 0.25));
    }
    if (!this.grassKit) {
      const mat = cardMaterial(grassTexture(), this.AP, this.wind, { sway: 0.16, hScale: 2, flutter: 0.025, freq: 1.8 }, { translucency: 0.26, alphaTest: 0.45 });
      mat.roughness = 0.95; mat.userData.noOcclusion = true;
      this.grassKit = { geo: tuftGeometry(), mat };
    }
    const m = this.instanced(this.grassKit.geo, this.grassKit.mat, list, colors);
    m.castShadow = false;
    return this;
  }
  instanced(geo, mat, list, colors = null) {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    list.forEach((x, i) => m.setMatrixAt(i, x));
    colors?.forEach((c, i) => m.setColorAt(i, c));
    m.count = list.length; m.castShadow = this.shadows; m.receiveShadow = true;
    m.computeBoundingSphere();
    this.group.add(m);
    return m;
  }
}

// bark has no cards: full light, no flutter, so that the shared wind code compiles
function woodAttributes(g) {
  const n = g.attributes.position.count;
  if (!g.attributes.ao) { g.setAttribute('ao', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); g.setAttribute('flut', new THREE.BufferAttribute(new Float32Array(n), 1)); }
  return g;
}
