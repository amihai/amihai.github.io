import * as THREE from 'three';
import { mulberry32, canvasTexture, lerp, addShaderHook, fbm2 } from './util.js';
import { terrainHeight, shoreZ } from './terrain.js';

const WIND_DIR = new THREE.Vector3(0.25, 0, 1).normalize();

function trunkTexture() {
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

function buildPalmGeometry(spots, rnd) {
  const tPos = [], tUv = [], tPalm = [], tIdx = [];
  const fPos = [], fUv = [], fPalm = [], fIdx = [], fDry = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const s of spots) {
    const base = new THREE.Vector3(s.x, terrainHeight(s.x, s.z) - 0.2, s.z);
    const H = s.h;
    const leanDir = new THREE.Vector3(Math.sin(s.leanA), 0, Math.cos(s.leanA));
    const curveAt = (t) => base.clone().addScaledVector(up, H * t)
      .addScaledVector(leanDir, s.lean * H * Math.pow(t, 1.7))
      .addScaledVector(new THREE.Vector3(-leanDir.z, 0, leanDir.x), Math.sin(t * Math.PI) * 0.25 * s.wiggle);
    // trunk
    const NS = 26, NR = 10;
    const start = tPos.length / 3;
    for (let i = 0; i <= NS; i++) {
      const t = i / NS;
      const c = curveAt(t);
      const tan = curveAt(Math.min(t + 0.01, 1)).sub(curveAt(Math.max(t - 0.01, 0))).normalize();
      const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(1, 0, 0)).normalize();
      const side2 = new THREE.Vector3().crossVectors(tan, side).normalize();
      const r = 0.22 * (1 - 0.3 * t) + 0.17 * Math.exp(-t * 14) + 0.012 * Math.sin(t * 90);
      for (let j = 0; j <= NR; j++) {
        const a = (j / NR) * Math.PI * 2;
        const p = c.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(side2, Math.sin(a) * r);
        tPos.push(p.x, p.y, p.z);
        tUv.push((j / NR) * 2, (t * H) / 2.6);
        tPalm.push(s.x, s.z, t, 0);
      }
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) {
      const a = start + i * (NR + 1) + j, b = a + 1, c = a + NR + 1, d = c + 1;
      tIdx.push(a, b, c, b, d, c);
    }
    // coconuts
    const top = curveAt(1);
    for (let k = 0; k < 5; k++) {
      const a = rnd() * Math.PI * 2;
      const cpos = top.clone().add(new THREE.Vector3(Math.cos(a) * 0.22, -0.25 - rnd() * 0.15, Math.sin(a) * 0.22));
      const sg = new THREE.SphereGeometry(0.12, 8, 6);
      const st = tPos.length / 3;
      const p = sg.attributes.position;
      for (let i = 0; i < p.count; i++) {
        tPos.push(p.getX(i) + cpos.x, p.getY(i) * 1.1 + cpos.y, p.getZ(i) + cpos.z);
        tUv.push(0.02, 0.02);
        tPalm.push(s.x, s.z, 1, 0);
      }
      const ix = sg.index.array;
      for (let i = 0; i < ix.length; i++) tIdx.push(ix[i] + st);
    }
    // fronds
    const nF = 21 + Math.floor(rnd() * 6);
    for (let f = 0; f < nF; f++) {
      const dry = f < 4;
      const a = f * 2.39996 + rnd() * 0.3;
      const el = dry ? -1.0 - rnd() * 0.3 : lerp(0.75, -0.45, f / nF) + (rnd() - 0.5) * 0.2;
      const L = (dry ? 3.2 : 4.3) + rnd() * 1.4;
      const d0 = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el));
      const droop = dry ? 0.25 : 0.35 + rnd() * 0.25;
      const NSF = 14;
      const fs = fPos.length / 3;
      const pts = [];
      for (let i = 0; i <= NSF; i++) {
        const sN = i / NSF;
        pts.push(top.clone().addScaledVector(d0, L * sN).add(new THREE.Vector3(0, -droop * L * sN * sN, 0)));
      }
      for (let i = 0; i <= NSF; i++) {
        const sN = i / NSF;
        const p = pts[i];
        const tan = pts[Math.min(i + 1, NSF)].clone().sub(pts[Math.max(i - 1, 0)]).normalize();
        const side = new THREE.Vector3().crossVectors(tan, up).normalize();
        const wv = 0.88 * Math.pow(Math.sin(Math.PI * Math.min(sN * 1.02 + 0.04, 1)), 0.6) * (dry ? 0.65 : 1);
        const twist = Math.sin(sN * 2.0 + f) * 0.15;
        const down = new THREE.Vector3().crossVectors(side, tan).normalize();
        for (let k = -1; k <= 1; k++) {
          const q = p.clone().addScaledVector(side, k * wv * 0.85).addScaledVector(down, -Math.abs(k) * wv * (0.62 + twist));
          fPos.push(q.x, q.y, q.z);
          fUv.push((k + 1) / 2, sN);
          fPalm.push(s.x, s.z, 1, sN);
          fDry.push(dry ? 1 : 0);
        }
      }
      for (let i = 0; i < NSF; i++) for (let k = 0; k < 2; k++) {
        const a0 = fs + i * 3 + k, b0 = a0 + 1, c0 = a0 + 3, d0i = c0 + 1;
        fIdx.push(a0, c0, b0, b0, c0, d0i);
      }
    }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3));
  tg.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2));
  tg.setAttribute('aPalm', new THREE.Float32BufferAttribute(tPalm, 4));
  tg.setIndex(tIdx);
  tg.computeVertexNormals();
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  fg.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  fg.setAttribute('aPalm', new THREE.Float32BufferAttribute(fPalm, 4));
  fg.setAttribute('aDry', new THREE.Float32BufferAttribute(fDry, 1));
  fg.setIndex(fIdx);
  fg.computeVertexNormals();
  return { trunk: tg, fronds: fg };
}

const SWAY_GLSL = /* glsl */ `
uniform float uWindTime;
uniform vec3 uWindDir;
attribute vec4 aPalm;
vec3 palmSway(vec3 p) {
  float ph = uWindTime * 1.05 + aPalm.x * 0.13 + aPalm.y * 0.07;
  float gust = 0.65 + 0.35 * sin(uWindTime * 0.31 + aPalm.x * 0.021);
  float bend = pow(aPalm.z, 2.0) * (0.14 + 0.07 * sin(ph * 0.8)) * gust;
  p.xz += uWindDir.xz * bend;
  float fl = aPalm.w;
  p += uWindDir * fl * fl * (0.22 + 0.2 * sin(ph * 2.2 + fl * 4.0 + p.x)) * gust;
  p.y += sin(ph * 3.1 + fl * 6.0 + p.z) * 0.07 * fl * gust;
  return p;
}
`;

function swayHook(windU, key) {
  return [key, (shader) => {
    shader.uniforms.uWindTime = windU.time;
    shader.uniforms.uWindDir = windU.dir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + SWAY_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = palmSway(transformed);');
  }];
}

const GRASS_GLSL = /* glsl */ `
uniform float uWindTime;
uniform vec3 uWindDir;
`;

export function buildVegetation({ AP }) {
  const group = new THREE.Group();
  const rnd = mulberry32(2024);
  const windU = { time: { value: 0 }, dir: { value: WIND_DIR.clone() } };

  // ---------------- palms ----------------
  const spots = [];
  const avoid = (x, z) =>
    (x > -36 && x < -16 && z > 28 && z < 70) || // dune path
    (Math.abs(x) < 5 && z < 48) || // pier ramp
    Math.hypot(x - 34, z - 37) < 8 || // volleyball
    Math.hypot(x + 42, z - 17) < 6 || // lifeguard tower
    Math.hypot(x - 24, z - 40) < 4.5 || Math.hypot(x + 50, z - 4.2) < 4.5 || Math.hypot(x + 96, z - 6) < 4.5; // driftwood
  let tries = 0;
  while (spots.length < 30 && tries < 2000) {
    tries++;
    const cluster = spots.length > 0 && rnd() < 0.35;
    let x, z;
    if (cluster) {
      const p = spots[Math.floor(rnd() * spots.length)];
      x = p.x + (rnd() - 0.5) * 7; z = p.z + (rnd() - 0.5) * 5;
    } else {
      x = lerp(-150, 125, rnd()); z = lerp(33, 58, rnd());
    }
    const d = z - shoreZ(x);
    if (d < 30 || d > 60 || avoid(x, z)) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 3.2)) continue;
    spots.push({ x, z, h: 7 + rnd() * 6, lean: 0.06 + rnd() * 0.22, leanA: Math.PI + (rnd() - 0.5) * 1.4, wiggle: rnd() - 0.5 });
  }
  // a couple of hero palms near the slide-2 viewpoint
  spots.push({ x: -37.5, z: 40, h: 10.5, lean: 0.22, leanA: Math.PI - 0.5, wiggle: 0.3 });
  spots.push({ x: -20.5, z: 47.5, h: 8.5, lean: 0.12, leanA: Math.PI + 0.6, wiggle: -0.4 });
  spots.push({ x: 9, z: 44, h: 9.5, lean: 0.18, leanA: Math.PI + 0.3, wiggle: 0.2 });
  spots.push({ x: -36.5, z: 30.5, h: 9.0, lean: 0.25, leanA: Math.PI - 0.2, wiggle: 0.5 });
  // inland groves behind the dunes
  let t2 = 0;
  while (spots.length < 95 && t2 < 4000) {
    t2++;
    const x = lerp(-260, 135, rnd()), z = lerp(60, 170, rnd());
    const d = z - shoreZ(x);
    if (d < 62 || d > 150) continue;
    if (x > -36 && x < -14 && z < 75) continue;
    if (fbm2(x * 0.02, z * 0.02, 3) < -0.05) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 4.5)) continue;
    spots.push({ x, z, h: 8 + rnd() * 7, lean: 0.03 + rnd() * 0.15, leanA: rnd() * Math.PI * 2, wiggle: rnd() - 0.5 });
  }

  const { trunk, fronds } = buildPalmGeometry(spots, rnd);
  const trunkMat = new THREE.MeshStandardMaterial({ map: trunkTexture(), roughness: 0.95, bumpScale: 2.0 });
  trunkMat.bumpMap = trunkMat.map;
  const [k1, h1] = swayHook(windU, 'palmTrunk');
  addShaderHook(trunkMat, k1, h1);
  AP.patch(trunkMat);
  const trunkMesh = new THREE.Mesh(trunk, trunkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh);

  const frondTex = frondTexture(false);
  const frondMat = new THREE.MeshStandardMaterial({
    map: frondTex, side: THREE.DoubleSide, alphaTest: 0.38, alphaToCoverage: true, roughness: 0.62,
  });
  const dryTex = frondTexture(true);
  const [k2, h2] = swayHook(windU, 'palmFrond');
  addShaderHook(frondMat, k2, h2);
  addShaderHook(frondMat, 'frondFrag', (shader) => {
    shader.uniforms.uDryMap = { value: dryTex };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aDry;\nvarying float vDry;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDry = aDry;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDryMap;\nvarying float vDry;')
      .replace('#include <map_fragment>', `
vec4 fTex = mix(texture2D(map, vMapUv), texture2D(uDryMap, vMapUv), vDry);
vec2 tdx = dFdx(vMapUv * vec2(256.0, 1024.0)), tdy = dFdy(vMapUv * vec2(256.0, 1024.0));
float mipL = max(0.0, 0.5 * log2(max(dot(tdx, tdx), dot(tdy, tdy))));
fTex.a *= 1.0 + mipL * 0.32;
diffuseColor *= fTex;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 Vw = normalize(cameraPosition - vApWorld);
  float tr = pow(max(dot(-Vw, apSunDir), 0.0), 3.0) * 0.55 + 0.12;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * apSunColor * tr * vec3(0.9, 1.05, 0.45) * 0.35;
}`);
  });
  AP.patch(frondMat);
  const frondMesh = new THREE.Mesh(fronds, frondMat);
  frondMesh.castShadow = true;
  frondMesh.receiveShadow = true;
  const depthMat = new THREE.MeshDepthMaterial({ map: frondTex, alphaTest: 0.38, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  const [k3, h3] = swayHook(windU, 'palmDepth');
  addShaderHook(depthMat, k3, h3);
  frondMesh.customDepthMaterial = depthMat;
  group.add(frondMesh);

  const palmColliders = spots.map((s) => ({ x: s.x, z: s.z, r: 0.38, yTop: terrainHeight(s.x, s.z) + s.h }));

  // ---------------- dune grass ----------------
  const bladeGeo = (() => {
    const segs = 4;
    const pos = [], uv = [], nrm = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = 0.016 * (1 - t * 0.92);
      const bend = t * t * 0.28;
      for (const s of [-1, 1]) {
        pos.push(s * w, t, bend);
        uv.push((s + 1) / 2, t);
        nrm.push(s * 0.25, 0.9, -0.35);
      }
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setIndex(idx);
    return g;
  })();
  const blades = [];
  const pathSegs = [[-22, 66, -24.5, 56], [-24.5, 56, -27.5, 46], [-27.5, 46, -31, 36]];
  const nearPath = (x, z) => pathSegs.some(([ax, az, bx, bz]) => {
    const abx = bx - ax, abz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz)));
    return Math.hypot(x - (ax + abx * t), z - (az + abz * t)) < 2.4;
  });
  let tuftTries = 0, tufts = 0;
  while (tufts < 2300 && tuftTries < 30000) {
    tuftTries++;
    const near = rnd() < 0.6;
    const x = near ? lerp(-110, 70, rnd()) : lerp(-300, 260, rnd());
    const z = lerp(36, 125, rnd());
    const d = z - shoreZ(x);
    if (d < 41 || d > 110) continue;
    const dens = 0.5 + 0.5 * fbm2(x * 0.03, z * 0.03, 3);
    if (rnd() > dens + 0.25) continue;
    if (nearPath(x, z) || Math.abs(x) < 3 || Math.hypot(x - 34, z - 37) < 6) continue;
    tufts++;
    const n = 10 + Math.floor(rnd() * 14);
    const hScale = 0.45 + rnd() * 0.5;
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.32;
      const bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
      blades.push({ x: bx, z: bz, y: terrainHeight(bx, bz) - 0.03, h: hScale * (0.55 + rnd() * 0.6), rot: a + (rnd() - 0.5) * 1.2, lean: 0.1 + rnd() * 0.35, c: rnd() });
    }
  }
  const grass = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }), blades.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const cA = new THREE.Color(0x7f8a3c), cB = new THREE.Color(0xb3a05c), cC = new THREE.Color(0x5d6b2c), tmpC = new THREE.Color();
  blades.forEach((b, i) => {
    e.set(b.lean * 0.6, b.rot, b.lean * 0.4);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(1, b.h, 1));
    grass.setMatrixAt(i, m4);
    tmpC.copy(b.c < 0.45 ? cA : b.c < 0.8 ? cB : cC).multiplyScalar(0.85 + 0.3 * rnd());
    grass.setColorAt(i, tmpC);
  });
  addShaderHook(grass.material, 'grass', (shader) => {
    shader.uniforms.uWindTime = windU.time;
    shader.uniforms.uWindDir = windU.dir;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + GRASS_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
  float wave = sin(uWindTime * 1.6 - dot(ip.xz, vec2(0.11, 0.17))) * 0.5 + 0.5;
  float gust = sin(uWindTime * 0.5 - ip.z * 0.04 + ip.x * 0.015) * 0.5 + 0.5;
  float k = uv.y * uv.y * (0.16 + 0.42 * wave * gust);
  vec3 wd = uWindDir * k * 0.85 - vec3(0.0, k * k * 0.25, 0.0);
  transformed += inverse(mat3(instanceMatrix)) * wd;
}`);
  });
  AP.patch(grass.material);
  grass.receiveShadow = true;
  grass.castShadow = false;
  grass.layers.set(3);
  grass.computeBoundingSphere();
  group.add(grass);

  // ---------------- shrubs (sea-grape like bushes) ----------------
  const bushGeo = new THREE.IcosahedronGeometry(1, 3);
  {
    const p = bushGeo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = 0.75 + 0.35 * (Math.sin(v.x * 5.1 + v.y * 3.3) * Math.sin(v.z * 4.7 - v.y * 2.1) * 0.5 + 0.5) + 0.1 * Math.sin(v.x * 13 + v.z * 11);
      v.multiplyScalar(n);
      v.y = Math.max(v.y, -0.25) * 0.75;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    bushGeo.computeVertexNormals();
  }
  const bushes = [];
  let bt = 0;
  while (bushes.length < 700 && bt < 20000) {
    bt++;
    const x = lerp(-320, 140, rnd()), z = lerp(42, 220, rnd());
    const d = z - shoreZ(x);
    if (d < 47 || d > 210) continue;
    if (nearPath(x, z) || (x > -36 && x < -14 && z < 75) || Math.abs(x) < 4) continue;
    if (Math.abs(x - 34) < 8 && Math.abs(z - 37) < 5) continue;
    if (fbm2(x * 0.03 + 5, z * 0.03, 3) < (d < 80 ? 0.1 : -0.15)) continue;
    const s = (d < 80 ? 0.6 : 1.0) * (0.7 + rnd() * 1.3);
    bushes.push({ x, z, s, r: rnd() * 6.28, c: rnd() });
  }
  const bushMat = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: false });
  addShaderHook(bushMat, 'bush', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 bp = vApWorld * 3.1;
  float leaf = fract(sin(dot(floor(bp.xz + bp.y), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= 0.72 + 0.5 * leaf;
}`);
  });
  AP.patch(bushMat);
  const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length);
  const bm4 = new THREE.Matrix4(), bq = new THREE.Quaternion(), bc = new THREE.Color();
  bushes.forEach((b, i) => {
    bq.setFromEuler(new THREE.Euler(0, b.r, 0));
    bm4.compose(new THREE.Vector3(b.x, terrainHeight(b.x, b.z) - 0.1 * b.s, b.z), bq, new THREE.Vector3(b.s * 1.3, b.s, b.s * 1.2));
    bushMesh.setMatrixAt(i, bm4);
    bc.setRGB(0.16 + 0.08 * b.c, 0.22 + 0.08 * b.c, 0.08 + 0.03 * b.c);
    bushMesh.setColorAt(i, bc);
  });
  bushMesh.castShadow = true;
  bushMesh.receiveShadow = true;
  bushMesh.computeBoundingSphere();
  group.add(bushMesh);

  function update(time) {
    windU.time.value = time;
  }
  return { group, update, colliders: palmColliders };
}
