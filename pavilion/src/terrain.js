import * as THREE from 'three';
import { smoothstep, fbm2, addShaderHook } from './util.js';

export const GROUND = -1.05;           // the plaza around the plinth
// the paved plaza (pavers) and the gravel band around it
export const PLAZA = { x0: -46, x1: 46, z0: -13.5, z1: 36 };
const BAND = 2.4;

// Height of the ground (the plaza is perfectly flat; the hill of Montjuïc rises behind, to the north).
export function terrainHeight(x, z) {
  let h = GROUND;
  const n = smoothstep(-15.5, -62, z);
  h += n * n * 15 + smoothstep(-45, -150, z) * 12;
  h += n * 2.4 * fbm2(x * 0.017 + 1.7, z * 0.017 - 3.1);
  // shallow planted banks on the east and west beyond the plaza
  const side = smoothstep(PLAZA.x1 + BAND + 2, PLAZA.x1 + 40, Math.abs(x)) * (1 - smoothstep(30, 90, z));
  h += side * (2.2 + 1.2 * fbm2(x * 0.03, z * 0.03));
  // distant hills
  const r = Math.hypot(x, z * 1.15);
  h += smoothstep(170, 700, r) * (24 + 60 * (0.5 + 0.5 * fbm2(x * 0.0035 + 3.3, z * 0.0035 - 2.1)));
  return h;
}

// 1-D grid coordinates: 1 m steps over [a, b], then cells growing geometrically out to ±far
function axis(a, b, far) {
  const out = [];
  for (let v = a; v <= b + 1e-6; v += 1) out.push(v);
  let step = 1, v = a;
  const left = [];
  while (v > -far) { step *= 1.065; v -= step; left.push(Math.max(v, -far)); }
  step = 1; v = b;
  const right = [];
  while (v < far) { step *= 1.065; v += step; right.push(Math.min(v, far)); }
  return [...left.reverse(), ...out, ...right];
}

export function createTerrain({ pavers, gravel, ground }, AP) {
  const xs = axis(-110, 110, 1400), zs = axis(-140, 70, 1400);
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = (j * nx + i) * 3;
      pos[k] = xs[i]; pos[k + 1] = terrainHeight(xs[i], zs[j]); pos[k + 2] = zs[j];
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let t = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx[t++] = a; idx[t++] = c; idx[t++] = b;
      idx[t++] = b; idx[t++] = c; idx[t++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  // tangent frame is trivial for a height field: uv = world xz
  const uv = new Float32Array(nx * nz * 2);
  for (let k = 0; k < nx * nz; k++) { uv[k * 2] = pos[k * 3]; uv[k * 2 + 1] = -pos[k * 3 + 2]; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  const mat = new THREE.MeshStandardMaterial({
    map: pavers.diff, normalMap: pavers.nor, roughness: 0.82, normalScale: new THREE.Vector2(0.8, 0.8),
  });
  mat.userData.pvAO = true;
  addShaderHook(mat, 'terrain', (shader) => {
    shader.uniforms.tGravel = { value: gravel.diff };
    shader.uniforms.tGravelN = { value: gravel.nor };
    shader.uniforms.tGround = { value: ground.diff };
    shader.uniforms.tGroundN = { value: ground.nor };
    shader.uniforms.uPlaza = { value: new THREE.Vector4(PLAZA.x0, PLAZA.x1, PLAZA.z0, PLAZA.z1) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTerW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTerW;
uniform sampler2D tGravel, tGravelN, tGround, tGroundN;
uniform vec4 uPlaza;
float terHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float terNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(terHash(i), terHash(i + vec2(1, 0)), u.x), mix(terHash(i + vec2(0, 1)), terHash(i + vec2(1, 1)), u.x), u.y);
}
// 0 = pavers, 1 = gravel, 2 = ground (planted)
vec2 terZones(vec2 p) {
  float dx = max(uPlaza.x - p.x, p.x - uPlaza.y);
  float dz = max(uPlaza.z - p.y, p.y - uPlaza.w);
  float inPlaza = step(max(dx, dz), 0.0);
  float outside = length(max(vec2(dx, dz), 0.0));
  float n = terNoise(p * 0.35) * 0.9 + terNoise(p * 1.7) * 0.25;
  float grav = (1.0 - inPlaza) * (1.0 - smoothstep(${BAND.toFixed(1)} - 0.4, ${BAND.toFixed(1)} + 1.6 + n, outside));
  float grnd = (1.0 - inPlaza) * (1.0 - grav);
  return vec2(grav, grnd);
}`)
      .replace('#include <map_fragment>', `
vec2 tz = terZones(vTerW.xz);
vec2 tuv = vec2(vTerW.x, -vTerW.z); // same orientation as the uv attribute (tangent frame)
vec4 cPav = texture2D(map, vMapUv / 2.4);
vec4 cGra = texture2D(tGravel, tuv / 1.2);
// ground: two scales blended so the 4 m tile doesn't repeat visibly
vec4 cGr1 = texture2D(tGround, tuv / 4.0);
vec4 cGr2 = texture2D(tGround, mat2(0.8, 0.6, -0.6, 0.8) * tuv / 11.0 + 0.37);
float gm = terNoise(tuv * 0.06);
vec4 cGro = mix(cGr1, cGr2, 0.35 + 0.3 * gm);
cGro.rgb *= mix(0.86, 1.08, terNoise(tuv * 0.11 + 7.0));
// a meadow rather than bare soil: olive-green, with drier straw-coloured patches
float meadow = smoothstep(0.25, 0.75, terNoise(tuv * 0.045 + 3.0));
cGro.rgb *= mix(vec3(0.78, 0.98, 0.55), vec3(1.0, 0.96, 0.78), meadow * 0.6);
vec4 sampledDiffuseColor = mix(mix(cPav, cGra * vec4(0.94, 0.93, 0.92, 1.0), tz.x), cGro, tz.y);
diffuseColor *= sampledDiffuseColor;
`)
      .replace('#include <normal_fragment_maps>', `
vec3 tnP = texture2D(normalMap, vNormalMapUv / 2.4).xyz * 2.0 - 1.0;
vec3 tnG = texture2D(tGravelN, tuv / 1.2).xyz * 2.0 - 1.0;
vec3 tnR = texture2D(tGroundN, tuv / 4.0).xyz * 2.0 - 1.0;
vec3 mapN = normalize(mix(mix(tnP, tnG, tz.x), tnR, tz.y));
mapN.xy *= normalScale;
normal = normalize(tbn * mapN);
`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(mix(0.8, 0.9, tz.x), 0.95, tz.y);`);
  });
  pavers.diff.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
