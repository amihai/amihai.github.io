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
  walkLadderZ: -14.2,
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

// Weathered galvanized steel (swim ladders), procedural in world space (uses the atmosphere patch's vApWorld):
// rust patches + streaks running down from every tread joint, marine growth below the waterline,
// barnacles in the splash zone, handrail tops polished by hands; pitting / growth as a derivative bump.
const RUST_GLSL = /* glsl */ `
float rsHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float rsNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rsHash(i), rsHash(i + vec2(1.0, 0.0)), u.x), mix(rsHash(i + vec2(0.0, 1.0)), rsHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float rsFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * rsNoise(p); p = p * 2.07 + 17.3; a *= 0.5; } return s; }
`;
const rustMain = (deckY, streaks, extra = 0) => /* glsl */ `
vec3 rsW = vApWorld;
vec2 rsQ = vec2(rsW.x * 0.7 + rsW.z, rsW.y);
float rsBig = rsFbm(rsQ * vec2(5.0, 3.0));
float rsFine = rsFbm(rsQ * vec2(38.0, 30.0) + 5.1);
// salt spray rusts the lower part most; water pools where the rails enter the deck; hands polish the top
float rsSpray = 1.0 - smoothstep(0.6, ${(deckY + 0.4).toFixed(3)}, rsW.y);
float rsPool = (1.0 - smoothstep(${deckY.toFixed(3)}, ${(deckY + 0.2).toFixed(3)}, rsW.y)) * step(${(deckY - 0.05).toFixed(3)}, rsW.y);
float rsHand = smoothstep(${(deckY + 0.55).toFixed(3)}, ${(deckY + 0.9).toFixed(3)}, rsW.y);
// thin streaks running down from every tread / bracket joint (only on the ladder below the deck)
float rsBelow = 1.0 - smoothstep(${(deckY - 0.3).toFixed(3)}, ${(deckY - 0.1).toFixed(3)}, rsW.y);
float rsJoint = mod(${(deckY - 0.3).toFixed(3)} - rsW.y, 0.3);
float rsStreak = ${streaks ? 'smoothstep(0.5, 0.85, rsNoise(vec2(rsQ.x * 90.0, rsW.y * 0.9))) * exp(-rsJoint * 4.5) * rsBelow' : '0.0'};
float rsSpots = smoothstep(0.68, 0.84, rsNoise(rsQ * vec2(60.0, 45.0) + 3.3));
float rsCover = rsBig * 0.75 + rsFine * 0.3 + rsStreak * 0.7 + rsSpray * 0.18 + rsPool * 0.3 + rsSpots * 0.22 + ${extra.toFixed(2)};
float rsRust = smoothstep(0.65, 0.88, rsCover) * (1.0 - 0.6 * rsHand);
// marine growth below the waterline, barnacles in the splash zone
float rsWl = -0.1 + (rsBig - 0.5) * 0.4;
float rsAlg = 1.0 - smoothstep(rsWl - 0.1, rsWl + 0.05, rsW.y);
float rsBarn = step(0.8, rsNoise(rsQ * 85.0)) * smoothstep(-0.55, -0.2, rsW.y) * (1.0 - smoothstep(0.15, 0.55, rsW.y));
vec3 rsSteel = vec3(0.22, 0.23, 0.24) * (0.82 + 0.36 * rsFine) * (1.0 - 0.3 * rsPool) * (1.0 + 0.1 * rsHand);
vec3 rsRustC = mix(vec3(0.09, 0.03, 0.01), vec3(0.28, 0.1, 0.03), rsFine);
vec3 rsAlgC = mix(vec3(0.025, 0.04, 0.015), vec3(0.07, 0.075, 0.03), rsBig);
diffuseColor.rgb = mix(rsSteel, rsRustC, rsRust);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.52, 0.45), rsBarn * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, rsAlgC, rsAlg);
roughnessFactor = mix(mix(0.56, 0.9, rsRust), 0.3, rsHand * (1.0 - rsRust));
roughnessFactor = mix(roughnessFactor, 0.9, max(max(rsAlg, rsBarn), rsPool * 0.6));
metalnessFactor = mix(0.6, 0.05, max(max(rsRust, rsAlg), rsBarn));
float rsH = rsRust * (rsFine - 0.5) * 0.003 + rsAlg * (rsBig - 0.5) * 0.006 + rsBarn * 0.002;
${streaks ? '' : '// anti-slip ribs across the treads\nrsH += 0.0012 * smoothstep(0.3, 0.45, abs(fract(rsW.x * 58.0) - 0.5));'}
`;
const RUST_BUMP = /* glsl */ `
{
  vec3 rsSX = dFdx(-vViewPosition), rsSY = dFdy(-vViewPosition);
  vec3 rsR1 = cross(rsSY, normal), rsR2 = cross(normal, rsSX);
  float rsDet = dot(rsSX, rsR1);
  vec3 rsGrad = sign(rsDet) * (dFdx(rsH) * rsR1 + dFdy(rsH) * rsR2);
  normal = normalize(abs(rsDet) * normal - rsGrad);
}
`;

// Event sign (walkway side of the hut): white lettering on the blue of the pier flag, sun-faded paint.
function drawEventSign(g, w, h) {
  const rnd = mulberry32(11);
  g.fillStyle = '#0a4f9c'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2200; i++) {
    g.fillStyle = rnd() < 0.6 ? `rgba(255,255,255,${0.008 + rnd() * 0.022})` : `rgba(0,16,40,${0.012 + rnd() * 0.03})`;
    g.beginPath(); g.arc(rnd() * w, rnd() * h, 2 + rnd() * 18, 0, Math.PI * 2); g.fill();
  }
  const weather = g.createLinearGradient(0, 0, 0, h);
  weather.addColorStop(0, 'rgba(255,255,255,0.05)'); weather.addColorStop(0.5, 'rgba(255,255,255,0)'); weather.addColorStop(1, 'rgba(30,22,10,0.16)');
  g.fillStyle = weather; g.fillRect(0, 0, w, h);
  const font = (px) => `bold ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  g.fillStyle = '#fbfaf6'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.letterSpacing = '8px'; // the spacing also trails the last letter: shift by half of it to stay centred
  let px = 178;
  g.font = font(px);
  const m = g.measureText('GARAGE WEEK').width;
  if (m > w * 0.8) { px = Math.floor((px * w * 0.8) / m); g.font = font(px); }
  g.fillText('GARAGE WEEK', w / 2 + 4, h * 0.32 + 6);
  g.fillText('WINTER 2026', w / 2 + 4, h * 0.71 + 6);
}

// Welcome board (sea side of the hut): sun-bleached white, Aegean-blue lettering (Greek on top, English below),
// Greek key (meander) borders and two small flags.
function drawHutSign(g, w, h) {
  const blue = '#0d5eaf', white = '#f5f2ea';
  const rnd = mulberry32(7);
  g.fillStyle = white; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(120,108,88,${0.012 + rnd() * 0.03})`;
    g.beginPath(); g.arc(rnd() * w, rnd() * h, 2 + rnd() * 18, 0, Math.PI * 2); g.fill();
  }
  const grime = g.createLinearGradient(0, 0, 0, h);
  grime.addColorStop(0, 'rgba(0,0,0,0)'); grime.addColorStop(1, 'rgba(70,58,40,0.14)');
  g.fillStyle = grime; g.fillRect(0, 0, w, h);
  g.strokeStyle = blue; g.lineWidth = 10; g.strokeRect(22, 22, w - 44, h - 44);
  // running meander: up, across, down, back in, down to the baseline, along to the next period
  const meander = (top, bh) => {
    const u = bh / 4, n = Math.floor((w - 140) / (4 * u)), x0 = (w - n * 4 * u) / 2;
    const unit = [[0, 0], [3, 0], [3, 3], [1, 3], [1, 4], [4, 4]];
    g.lineWidth = u * 0.55; g.lineJoin = 'miter'; g.lineCap = 'square';
    g.beginPath();
    g.moveTo(x0, top + 4 * u);
    for (let i = 0; i < n; i++) for (const [px, py] of unit) g.lineTo(x0 + (i * 4 + px) * u, top + py * u);
    g.stroke();
  };
  meander(46, 40);
  meander(h - 86, 40);
  const font = (weight, px) => `${weight} ${px}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  const fit = (txt, weight, px, maxW) => {
    g.font = font(weight, px);
    const m = g.measureText(txt).width;
    if (m > maxW) g.font = font(weight, Math.floor((px * maxW) / m));
    return Math.min(m, maxW);
  };
  g.fillStyle = blue; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fontStretch = 'condensed'; // where the font has a condensed face the long Greek line stays big
  g.letterSpacing = '4px';
  fit('ΕΒΔΟΜΑΔΑ ΓΚΑΡΑΖ · ΧΕΙΜΩΝΑΣ 2026', 'bold', 132, w - 230);
  g.fillText('ΕΒΔΟΜΑΔΑ ΓΚΑΡΑΖ · ΧΕΙΜΩΝΑΣ 2026', w / 2, h * 0.405);
  g.fontStretch = 'normal';
  g.letterSpacing = '12px';
  const tw = fit('GARAGE WEEK WINTER 2026', '600', 60, w * 0.6);
  g.fillText('GARAGE WEEK WINTER 2026', w / 2 + 6, h * 0.648);
  const flag = (x, y, fh) => {
    const fw = fh * 1.5, sh = fh / 9, c = sh * 5;
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#ffffff' : blue; g.fillRect(x, y + i * sh, fw, sh + 0.6); }
    g.fillStyle = blue; g.fillRect(x, y, c, c);
    g.fillStyle = '#ffffff'; g.fillRect(x, y + 2 * sh, c, sh); g.fillRect(x + 2 * sh, y, sh, c);
  };
  const fy = h * 0.648 - 27;
  flag(w / 2 - tw / 2 - 150, fy, 54);
  flag(w / 2 + tw / 2 + 69, fy, 54);
}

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
  railLine(-hw, P.stairs.z0, -hw, P.walkLadderZ + 0.6);
  railLine(-hw, P.walkLadderZ - 0.6, -hw, P.zEnd);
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

  // hut on the head (north-east corner): event sign on brackets in front of the eave, Greek board on the back wall
  let hutSignCeiling = null;
  {
    const hut = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: 0xd9d4c7, roughness: 0.85 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x2e5d7a, roughness: 0.7 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.55, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0d1418, roughness: 0.08, metalness: 0.0 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2e32, roughness: 0.5, metalness: 0.7 });
    const W = 4.2, Dp = 3.0, H = 2.5, rise = 0.5;
    const pitch = Math.atan2(rise, Dp / 2);
    const ov = 0.3, gov = 0.2, tr = 0.08; // eave overhang, gable overhang, roof sheet thickness
    const walls3 = new THREE.Mesh(new THREE.BoxGeometry(W, H, Dp), paint);
    walls3.position.y = H / 2;
    hut.add(walls3);
    const sidingTex = canvasTexture(256, 256, (g, w, h) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y + 3, w, 6); }
    }, { srgb: false });
    sidingTex.repeat.set(2, 3);
    paint.bumpMap = sidingTex; paint.bumpScale = 1.5;
    // roof sheets: the underside lies exactly on the gable slope, from the ridge out over the eaves
    const run = Dp / 2 + ov;
    const roofG = new THREE.BoxGeometry(W + 2 * gov, tr, run / Math.cos(pitch));
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(roofG, roof);
      r.position.set(0, H + rise - (run / 2) * Math.tan(pitch) + (Math.cos(pitch) * tr) / 2, s * (run / 2 + (Math.sin(pitch) * tr) / 2));
      r.rotation.x = s * pitch;
      hut.add(r);
    }
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, W + 2 * gov + 0.04, 12), roof);
    ridge.rotation.z = Math.PI / 2;
    ridge.position.y = H + rise + tr / Math.cos(pitch) - 0.02;
    hut.add(ridge);
    const gable = new THREE.Shape([new THREE.Vector2(-Dp / 2, 0), new THREE.Vector2(Dp / 2, 0), new THREE.Vector2(0, rise)]);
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
    // event sign (front = local -z, the walkway side): stands clear of the eave so nothing hides the lettering
    const signW = 3.9, signH = 0.8;
    const sz = -(Dp / 2 + ov + 0.1), sy = H - 0.3 + signH / 2;
    const board = new THREE.Mesh(new THREE.BoxGeometry(signW + 0.12, signH + 0.12, 0.06), trim);
    board.position.set(0, sy, sz);
    hut.add(board);
    const signTex = canvasTexture(2048, 420, drawEventSign, { repeat: false, aniso: 16 });
    // lettered panels are thin boxes standing 2 cm proud of their backing: a coplanar overlay z-fights at a distance
    const panel = (w, h, map, frontFace) => {
      const mats = Array(6).fill(trim);
      mats[frontFace] = new THREE.MeshStandardMaterial({ map, roughness: 0.5 });
      return new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.02), mats);
    };
    const face = panel(signW, signH, signTex, 5); // box face 5 looks toward -z
    face.position.set(0, sy, sz - 0.04);
    hut.add(face);
    const rodBetween = (a, b, r) => {
      const d = b.clone().sub(a);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), iron);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      return m;
    };
    const back = sz + 0.03;
    for (const x of [-1.4, 1.4]) {
      // arm from the wall (under the eave) to the back of the board + a strut resting on the roof
      const armLen = -back - Dp / 2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, armLen), iron);
      arm.position.set(x, H - 0.24, -Dp / 2 - armLen / 2);
      hut.add(arm);
      const zr = -1.1;
      hut.add(rodBetween(V(x, sy + 0.25, back), V(x, H + rise - Math.abs(zr) * Math.tan(pitch) + tr / Math.cos(pitch) + 0.015, zr), 0.018));
    }
    // Greek welcome board (back = local +z, the sea side): fixed flat on the wall at eye level, under the eave,
    // so from the sea the hut keeps its roof line
    {
      const bw = 3.3, bh = (bw * 420) / 2048, by = 1.72;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.1, bh + 0.1, 0.03), trim);
      plate.position.set(0, by, Dp / 2 + 0.015);
      hut.add(plate);
      const welcome = panel(bw, bh, canvasTexture(2048, 420, drawHutSign, { repeat: false, aniso: 16 }), 4); // face 4 looks toward +z
      welcome.position.set(0, by, Dp / 2 + 0.04);
      hut.add(welcome);
    }
    hut.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const hz = P.head.z1 - 2.4;
    hut.position.set(5.9, P.deckY, hz);
    hut.rotation.y = Math.PI;
    group.add(hut);
    colliders.push({ box: { x0: 5.9 - 2.2, x1: 5.9 + 2.2, z0: hz - 1.6, z1: hz + 1.6 }, yTop: P.deckY + 3 });
    // jumping beside the hut: the head stops under the event sign (walkway side) and under the eave (sea side);
    // the hut is turned around, so its front faces world +z
    const signBottom = P.deckY + sy - signH / 2 - 0.06;
    const eaveTip = P.deckY + H - ov * Math.tan(pitch) - 0.06;
    hutSignCeiling = (x, z) => {
      const d = Math.abs(z - hz);
      if (Math.abs(x - 5.9) > W / 2 + gov + 0.15 || d < Dp / 2) return null;
      if (z > hz) return d <= Dp / 2 + ov + 0.1 + 0.3 ? signBottom : null;
      return d <= Dp / 2 + ov + 0.2 ? eaveTip : null;
    };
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
      g.fillStyle = '#fff'; g.font = 'bold 50px Helvetica, Arial'; g.textAlign = 'center'; g.fillText('D3GENERATE', w / 2, 92);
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

  // swim ladders (west side of the head and of the walkway): weathered galvanized steel
  {
    const makeSteel = (streaks, extra = 0) => {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.5 });
      AP.patch(m); // wet / under-water look registered first, so the rust below runs before it (and stacks)
      addShaderHook(m, `rust${streaks ? 'S' : ''}${extra}`, (shader) => {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n' + RUST_GLSL)
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + rustMain(P.deckY, streaks, extra))
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + RUST_BUMP);
      });
      return m;
    };
    const steel = makeSteel(true);   // rails: rust streaks run down from the joints
    const treadMat = makeSteel(false);
    const bracketMat = makeSteel(true, 0.22); // under the deck the damp never dries out
    const D = P.deckY;
    const stepG = new THREE.BoxGeometry(0.085, 0.026, 0.56);
    const boltG = new THREE.CylinderGeometry(0.011, 0.011, 0.014, 6);
    const flangeG = new THREE.CylinderGeometry(0.045, 0.05, 0.014, 14);
    // lx, lz: ladder (in the water, deck toward +x); mountX / mountY: face of the timber the brackets are bolted to
    const addLadder = (lx, lz, mountX, mountY) => {
      for (const dz of [-0.28, 0.28]) {
        const z = lz + dz;
        // straight legs + a true semicircular arch over the deck edge
        const pts = [V(lx, -1.7, z), V(lx, D - 0.2, z), V(lx, D + 0.45, z)];
        const r = 0.27, cy = D + 0.85;
        for (let i = 0; i <= 12; i++) {
          const a = Math.PI * (1 - i / 12);
          pts.push(V(lx + r + Math.cos(a) * r, cy + Math.sin(a) * r, z));
        }
        pts.push(V(lx + 2 * r, D + 0.45, z), V(lx + 2 * r, D - 0.01, z));
        const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
        const rail = new THREE.Mesh(new THREE.TubeGeometry(path, 160, 0.024, 12, false), steel);
        rail.castShadow = true;
        group.add(rail);
        const flange = new THREE.Mesh(flangeG, steel);
        flange.position.set(lx + 0.54, D + 0.007, z);
        group.add(flange);
        colliders.push({ x: lx + 0.54, z, r: 0.05, yTop: D + 1.2 });
        // stand-off bracket: arm from the rail to the pier, plate with two bolts on the timber
        const len = mountX - lx;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(len, 0.035, 0.03), bracketMat);
        arm.position.set(lx + len / 2, mountY, z);
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.11, 0.09), bracketMat);
        plate.position.set(mountX - 0.006, mountY, z);
        group.add(arm, plate);
        for (const by of [-0.032, 0.032]) {
          const bolt = new THREE.Mesh(boltG, bracketMat);
          bolt.rotation.z = Math.PI / 2;
          bolt.position.set(mountX - 0.019, mountY + by, z);
          group.add(bolt);
        }
      }
      // flat treads (easier on bare feet than round rungs)
      for (let y = D - 0.3; y > -1.5; y -= 0.3) {
        const step = new THREE.Mesh(stepG, treadMat);
        step.position.set(lx, y, lz);
        step.castShadow = true;
        group.add(step);
      }
    };
    addLadder(P.head.x0 - 0.12, ladderZ, P.head.x0 + 0.26, P.deckY - 0.155); // bolted to the first stringer
    addLadder(-hw - 0.12, P.walkLadderZ, -(hw + 0.055), P.deckY - 0.16);      // bolted to the fascia board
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
        // straight ramp with short rounded ends (C1), flush with the (tilting) dock deck: no kink, no hidden step
        const L = g.zTop - g.zBottom, a = 0.45, d = g.zTop - z;
        const y0 = P.deckY, y1 = dockSurface(g.x, g.zBottom) + 0.02;
        const s = (y0 - y1) / (L - a);
        if (d < a) return y0 - (s * d * d) / (2 * a);
        if (d > L - a) { const e = L - d; return y1 + (s * e * e) / (2 * a); }
        return y0 - s * (d - a / 2);
      }
      return null;
    },
    (x, z) => (x >= D.x0 && x <= D.x1 && z >= D.z0 && z <= D.z1 ? dockSurface(x, z) : null),
  ];
  // gangway side walls & dock edges
  walls.push({ x0: P.gangway.x - 0.6, z0: P.gangway.zTop, x1: P.gangway.x - 0.6, z1: P.gangway.zBottom, yMin: -1, yMax: 4 });
  walls.push({ x0: P.gangway.x + 0.6, z0: P.gangway.zTop, x1: P.gangway.x + 0.6, z1: P.gangway.zBottom, yMin: -1, yMax: 4 });

  const ladders = [
    { x: P.head.x0 - 0.12, z: ladderZ, top: P.deckY, deckX: P.head.x0 + 0.7 },
    { x: -hw - 0.12, z: P.walkLadderZ, top: P.deckY, deckX: -hw + 0.75 },
  ];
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
    hutSignCeiling,
  ];
  return { group, update, surfaces, walls, colliders, state, dock, ladders, ceilings };
}
