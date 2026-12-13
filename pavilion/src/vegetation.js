import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm2, noise2, addShaderHook, clamp, smoothstep } from './util.js';
import { terrainHeight, PLAZA } from './terrain.js';

// cheap 3-D value noise for vertex displacement (deterministic)
function n3(x, y, z) { return noise2(x + z * 1.7, y - z * 0.9) * 0.6 + noise2(y * 1.3 - x * 0.4, z * 1.1 + x * 0.7) * 0.4; }

// Italian cypress: a dense column with a pointed top. Unit height; radius ~0.11.
function cypressGeometry(seed) {
  const r = mulberry32(seed);
  const pts = [];
  const N = 44;
  const R = 0.062 + r() * 0.014;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const w = Math.pow(Math.sin(Math.PI * 0.5 * Math.min(1, t * 4.0)), 0.5) * Math.pow(1 - t, 0.55);
    pts.push(new THREE.Vector2(Math.max(0.002, R * w * 1.45), 0.02 + t * 0.98));
  }
  const geo = new THREE.LatheGeometry(pts, 24);
  const p = geo.attributes.position;
  const ao = new Float32Array(p.count);
  const o = r() * 100;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rad = Math.hypot(x, z);
    if (rad < 1e-4) { ao[i] = 0.5; continue; }
    const a = Math.atan2(z, x);
    // tufts: lumpy, more at the sides than the top
    const lump = n3(Math.cos(a) * 4 + o, y * 18, Math.sin(a) * 4) * 0.5 + n3(Math.cos(a) * 9, y * 44 + o, Math.sin(a) * 9) * 0.32
      + n3(Math.cos(a) * 17 + o, y * 90, Math.sin(a) * 17) * 0.14;
    const k = 1 + 0.42 * lump;
    p.setX(i, x * k); p.setZ(i, z * k);
    ao[i] = clamp(0.5 + 0.9 * lump, 0.2, 1) * (0.55 + 0.45 * smoothstep(0, 0.35, y));
  }
  geo.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  geo.computeVertexNormals();
  return geo;
}

// Stone (umbrella) pine: a leaning trunk forking under a flat, cloud-like crown. Unit ~ metres for a 10 m tree.
function pineGeometry(seed) {
  const r = mulberry32(seed);
  const parts = [], crown = [];
  const lean = new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(0.8 + r() * 1.4);
  const H = 7.2 + r() * 1.6;
  const trunkPts = [new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(lean.x * 0.25, H * 0.35, lean.z * 0.25),
    new THREE.Vector3(lean.x * 0.7, H * 0.7, lean.z * 0.7), new THREE.Vector3(lean.x, H, lean.z)];
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 12, 0.2, 7, false);
  taper(trunk, 0.24, 0.12);
  parts.push(trunk);
  const top = new THREE.Vector3(lean.x, H, lean.z);
  const nb = 3 + Math.floor(r() * 2);
  const ends = [];
  for (let b = 0; b < nb; b++) {
    const a = (b / nb) * Math.PI * 2 + r() * 0.8;
    const len = 1.6 + r() * 1.4;
    const e = top.clone().add(new THREE.Vector3(Math.cos(a) * len, 0.9 + r() * 1.1, Math.sin(a) * len));
    const mid = top.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.35, 0));
    const br = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top.clone().add(new THREE.Vector3(0, -0.6, 0)), mid, e]), 6, 0.1, 5, false);
    taper(br, 0.12, 0.05);
    parts.push(br);
    ends.push(e);
  }
  // crown: flattened clumps around the branch ends and over the top
  const cy = H + 1.3;
  const R = 3.4 + r() * 1.4;
  const nC = 18 + Math.floor(r() * 6);
  for (let c = 0; c < nC; c++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R;
    const cx = lean.x + Math.cos(a) * d, cz = lean.z + Math.sin(a) * d;
    const rad = 1.0 + r() * 0.8;
    const g = smoothSphere(2);
    g.scale(rad, rad * (0.34 + r() * 0.1), rad);
    g.translate(cx, cy + (1 - d / R) * 0.7 + r() * 0.45, cz);
    crown.push(g);
  }
  const trunkGeo = mergeGeometries(parts);
  const crownGeo = mergeGeometries(crown);
  // lumps + baked occlusion: undersides and the inside of the crown are darker
  const p = crownGeo.attributes.position;
  const ao = new Float32Array(p.count);
  const center = new THREE.Vector3(lean.x, cy, lean.z);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const lump = n3(x * 0.9, y * 0.9, z * 0.9) * 0.6 + n3(x * 2.4, y * 2.4, z * 2.4) * 0.3;
    const dx = x - center.x, dy = y - center.y, dz = z - center.z;
    const l = Math.hypot(dx, dy * 2, dz) || 1;
    const k = 0.42 * lump;
    p.setXYZ(i, x + (dx / l) * k, y + (dy / l) * k * 0.6, z + (dz / l) * k);
    ao[i] = clamp(0.35 + 0.65 * smoothstep(cy - 1.2, cy + 1.4, y) + 0.4 * lump, 0.15, 1);
  }
  crownGeo.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
  crownGeo.computeVertexNormals();
  return { trunkGeo, crownGeo, height: H + 3 };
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
    const s = (r0 + (r1 - r0) * (i / segs)) / tube.parameters.radius;
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * s, c.y + (p.getY(k) - c.y) * s, c.z + (p.getZ(k) - c.z) * s);
    }
  }
  tube.computeVertexNormals();
}

// Foliage shading: clumps of needles (noise normals), baked occlusion, light through the leaves, wind.
// sway: amplitude (m) at the top of a tree whose local height is 1 / unit
function foliageMaterial(color, AP, wind, { unit = 1, amp = 0.08 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
  addShaderHook(m, `foliage-${unit}-${amp}`, (shader) => {
    shader.uniforms.uTime = wind.time;
    shader.uniforms.uSunDirF = AP.uniforms.apSunDir;
    shader.uniforms.uSunColF = AP.uniforms.apSunColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute float ao;
varying float vAO;
varying vec3 vFolW;
uniform float uTime;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vAO = ao;
{
  vec3 ip = vec3(0.0);
#ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
#endif
  float ph = dot(ip.xz, vec2(0.13, 0.07));
  float h01 = clamp(position.y * ${unit.toFixed(4)}, 0.0, 1.0);
  float sway = (sin(uTime * 0.7 + ph) * 0.6 + sin(uTime * 1.9 + ph * 3.0) * 0.25) * ${amp.toFixed(5)} * h01 * h01;
  transformed.x += sway;
  transformed.z += sway * 0.6;
}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
{
  vec4 fw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  fw = instanceMatrix * fw;
#endif
  vFolW = (modelMatrix * fw).xyz;
}`);
    shader.fragmentShader = shader.fragmentShader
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
float leafA = fN(vFolW * 3.1);
float leafB = fN(vFolW * 9.0 + 3.7);
float cav = clamp(vAO * (0.62 + 0.55 * leafA) * (0.8 + 0.3 * leafB), 0.0, 1.0);
diffuseColor.rgb *= mix(0.32, 1.12, cav);
diffuseColor.rgb *= mix(vec3(0.92, 1.0, 0.88), vec3(1.08, 1.0, 0.86), leafB);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 q = vFolW * 2.2;
  vec3 g = vec3(fN(q + vec3(0.11, 0, 0)) - fN(q - vec3(0.11, 0, 0)), fN(q + vec3(0, 0.11, 0)) - fN(q - vec3(0, 0.11, 0)), fN(q + vec3(0, 0, 0.11)) - fN(q - vec3(0, 0, 0.11)));
  normal = normalize(normal + (viewMatrix * vec4(g * 3.2, 0.0)).xyz);
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 Vw = normalize(cameraPosition - vFolW);
  float back = pow(max(dot(-Vw, uSunDirF), 0.0), 3.0);
  reflectedLight.indirectDiffuse += diffuseColor.rgb * uSunColF * back * 0.12 * cav;
  reflectedLight.indirectDiffuse *= mix(0.45, 1.0, cav);
}`);
  });
  return m;
}

export function buildVegetation({ AP }) {
  const group = new THREE.Group();
  group.name = 'vegetation';
  const wind = { time: { value: 0 } };
  const rand = mulberry32(2029);
  const colliders = [];
  const bark = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.2, 0.16, 0.13), roughness: 0.95 });
  // cypress geometry is unit-height (scaled ~13x per instance), pines are modelled in metres
  const cypMat = foliageMaterial(new THREE.Color(0.075, 0.12, 0.06), AP, wind, { unit: 1, amp: 0.0065 });
  const pineMat = foliageMaterial(new THREE.Color(0.11, 0.16, 0.075), AP, wind, { unit: 0.09, amp: 0.09 });
  const farMat = foliageMaterial(new THREE.Color(0.1, 0.14, 0.07), AP, wind, { unit: 1, amp: 0 });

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
  const cypGeos = [cypressGeometry(11), cypressGeometry(23), cypressGeometry(37)];
  const cypInst = cypGeos.map((g) => new THREE.InstancedMesh(g, cypMat, cyp.length));
  const cypCount = [0, 0, 0];
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
  for (const [x, z, h] of cyp) {
    const v = Math.floor(rand() * 3);
    const y = terrainHeight(x, z) - 0.1;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
    s.set(h * (0.9 + rand() * 0.25), h, h * (0.9 + rand() * 0.25));
    mtx.compose(pos.set(x, y, z), q, s);
    cypInst[v].setMatrixAt(cypCount[v]++, mtx);
    colliders.push({ x, z, r: 0.95, yTop: y + h });
  }
  cypInst.forEach((m, i) => { m.count = cypCount[i]; m.castShadow = true; m.receiveShadow = true; group.add(m); });

  // ---- umbrella pines ----
  const pines = [];
  const tryPine = (x, z, scale) => {
    if (!free(x, z, 3)) return;
    if (pines.some(([px, pz]) => Math.hypot(px - x, pz - z) < 7.5)) return;
    pines.push([x, z, scale]);
  };
  for (let i = 0; i < 420 && pines.length < 58; i++) {
    const x = -95 + rand() * 190, z = -22 - rand() * 80;
    tryPine(x, z, 0.85 + rand() * 0.45);
  }
  for (let i = 0; i < 200 && pines.length < 80; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    tryPine(side * (56 + rand() * 40), -12 + rand() * 60, 0.85 + rand() * 0.35);
  }
  for (const x of [-38, -22, -6, 9, 25, 41]) tryPine(x + rand() * 4, 46 + rand() * 5, 0.95 + rand() * 0.3);
  const pineVariants = [pineGeometry(5), pineGeometry(17), pineGeometry(29), pineGeometry(41)];
  const trunkInst = pineVariants.map((v) => new THREE.InstancedMesh(v.trunkGeo, bark, pines.length));
  const crownInst = pineVariants.map((v) => new THREE.InstancedMesh(v.crownGeo, pineMat, pines.length));
  const pc = [0, 0, 0, 0];
  for (const [x, z, sc] of pines) {
    const v = Math.floor(rand() * pineVariants.length);
    const y = terrainHeight(x, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
    mtx.compose(pos.set(x, y, z), q, s.set(sc, sc, sc));
    trunkInst[v].setMatrixAt(pc[v], mtx);
    crownInst[v].setMatrixAt(pc[v], mtx);
    pc[v]++;
    colliders.push({ x, z, r: 0.35 * sc, yTop: y + 8 });
  }
  for (let v = 0; v < pineVariants.length; v++) {
    for (const m of [trunkInst[v], crownInst[v]]) { m.count = pc[v]; m.castShadow = true; m.receiveShadow = true; group.add(m); }
  }

  // ---- distant woods on the hills (no shadows): each tree a few lumpy clumps, tinted per instance ----
  const clumps = [];
  for (let c = 0; c < 4; c++) {
    const g = smoothSphere(1);
    const a = (c / 4) * Math.PI * 2;
    const r = c === 0 ? 0.62 : 0.42 + rand() * 0.1;
    g.scale(r, r * 0.72, r);
    if (c > 0) g.translate(Math.cos(a) * 0.45, -0.12 + rand() * 0.15, Math.sin(a) * 0.45);
    else g.translate(0, 0.15, 0);
    clumps.push(g);
  }
  const farGeo = mergeGeometries(clumps);
  const fp = farGeo.attributes.position;
  const fao = new Float32Array(fp.count);
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i);
    const k = 1 + 0.18 * n3(x * 4, y * 4, z * 4);
    fp.setXYZ(i, x * k, y * k, z * k);
    fao[i] = 0.4 + 0.6 * smoothstep(-0.5, 0.6, y);
  }
  farGeo.setAttribute('ao', new THREE.BufferAttribute(fao, 1));
  farGeo.computeVertexNormals();
  const far = [];
  for (let i = 0; i < 9000 && far.length < 2200; i++) {
    const a = rand() * Math.PI * 2, d = 110 + Math.pow(rand(), 0.8) * 560;
    const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.9 - 30;
    if (!free(x, z, 40)) continue;
    // clumped into woods and groves
    if (fbm2(x * 0.011, z * 0.011) < -0.02) continue;
    far.push([x, z, 2.6 + rand() * 2.6]);
  }
  const farInst = new THREE.InstancedMesh(farGeo, farMat, far.length);
  const tint = new THREE.Color();
  far.forEach(([x, z, r], i) => {
    const y = terrainHeight(x, z) + r * 0.55;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
    mtx.compose(pos.set(x, y, z), q, s.set(r, r * (0.8 + rand() * 0.5), r));
    farInst.setMatrixAt(i, mtx);
    const k = 0.75 + rand() * 0.5;
    farInst.setColorAt(i, tint.setRGB(k * (0.9 + rand() * 0.2), k, k * (0.85 + rand() * 0.25)));
  });
  group.add(farInst);

  return {
    group, colliders,
    update(time) { wind.time.value = time; },
  };
}
