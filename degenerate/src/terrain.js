import * as THREE from 'three';
import { clamp, smoothstep, lerp, fbm2, GLSL_NOISE, addShaderHook } from './util.js';

// World units: meters. Y up. Sea toward -Z, beach runs along X. Mean sea level y = 0.

export function shoreZ(x) {
  let z = 2.2 * Math.sin(x * 0.013 + 0.7) + 1.4 * Math.sin(x * 0.031 + 2.1) + 0.6 * Math.sin(x * 0.071 + 0.3);
  if (x < -140) z -= 0.00032 * (x + 140) ** 2;
  if (x > 110) z -= 0.0009 * (x - 110) ** 2;
  return z;
}

function profile(d) {
  if (d < 0) {
    const u = -d;
    return -(1.6 * (1 - Math.exp(-u / 14)) + 0.028 * u + 0.000012 * u * u) + 0.32 * Math.exp(-(((u - 42) / 10) ** 2));
  }
  let h = 0.034 * d + 0.42 * (1 - Math.exp(-d / 5));
  h += 4.0 * smoothstep(44, 78, d);
  h += 9.0 * smoothstep(120, 300, d);
  return h;
}

function smoothMax(a, b, k) {
  const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
  return lerp(a, b, h) + k * h * (1 - h);
}

// Rocky headland with the lighthouse (east side)
export const HEADLAND = { ax: 150, az: 45, bx: 196, bz: -78 };
export function headlandHeight(x, z) {
  const { ax, az, bx, bz } = HEADLAND;
  const abx = bx - ax, abz = bz - az;
  const t = clamp(((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz), 0, 1);
  const px = ax + t * abx, pz = az + t * abz;
  const dist = Math.hypot(x - px, z - pz);
  const width = 30 - 12 * t;
  const top = 9.0 - 2.5 * t + 1.2 * Math.sin(t * 7.0);
  const n = fbm2(x * 0.045, z * 0.045, 4);
  const prof = 1 - smoothstep(width * 0.22, width * (1.0 + 0.3 * n), dist);
  return -14 + (top + 14 + 2.2 * n) * prof;
}

export function terrainHeight(x, z) {
  const d = z - shoreZ(x);
  let h = profile(d);
  h += 0.07 * fbm2(x * 0.05, z * 0.05, 3) * smoothstep(-6, 4, d);
  h += 1.7 * fbm2(x * 0.022, z * 0.03, 4) * smoothstep(40, 62, d);
  h += 14 * fbm2(x * 0.004 + 3, z * 0.005, 4) * smoothstep(110, 260, d);
  h += 0.35 * fbm2(x * 0.012, z * 0.012, 3) * smoothstep(-8, -35, d);
  if (x > 60) h = smoothMax(h, headlandHeight(x, z), 2.5);
  return h;
}

export function terrainNormal(x, z, e = 0.5) {
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return new THREE.Vector3(-hx, 2 * e, -hz).normalize();
}

// ---------------------------------------------------------------------------
// Height/shore texture used by the ocean shader.
// R: terrain height, G: distance from waterline along +z (inland +), B: wave travel time to shore (s), A: beach mask
// ---------------------------------------------------------------------------
export const HMAP = { x0: -1024, z0: -400, w: 2048, h: 512, cell: 1.0 };

export function buildHeightData() {
  const { x0, z0, w, h, cell } = HMAP;
  const data = new Float32Array(w * h * 4);
  const col = new Float32Array(h);
  const g = 9.81, cRun = 2.6;
  for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * cell;
    for (let j = 0; j < h; j++) col[j] = terrainHeight(x, z0 + (j + 0.5) * cell);
    // waterline: first dry cell coming from the sea
    let jw = h - 1;
    for (let j = 0; j < h; j++) { if (col[j] >= 0) { jw = j; break; } }
    const zw = z0 + jw * cell;
    const beach = 1 - smoothstep(118, 150, x);
    let tau = 0;
    for (let j = h - 1; j >= 0; j--) {
      const z = z0 + (j + 0.5) * cell;
      const k = (j * w + i) * 4;
      let t;
      if (j >= jw) t = -(z - zw) / cRun;
      else {
        const D = Math.max(-col[j], 0.12);
        tau += cell / Math.sqrt(g * D);
        t = tau;
      }
      data[k] = col[j];
      data[k + 1] = z - zw;
      data[k + 2] = t;
      data[k + 3] = beach;
    }
  }
  const half = new Uint16Array(data.length);
  for (let n = 0; n < data.length; n++) half[n] = THREE.DataUtils.toHalfFloat(data[n]);
  const tex = new THREE.DataTexture(half, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return { data, tex };
}

export function sampleHeightData(hd, x, z) {
  const { x0, z0, w, h, cell } = HMAP;
  const fx = (x - x0) / cell - 0.5, fz = (z - z0) / cell - 0.5;
  if (fx < 0 || fz < 0 || fx >= w - 1 || fz >= h - 1) return [-30, -400, 200, 0];
  const i = Math.floor(fx), j = Math.floor(fz);
  const tx = fx - i, tz = fz - j;
  const out = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const a = hd[(j * w + i) * 4 + c], b = hd[(j * w + i + 1) * 4 + c];
    const cc = hd[((j + 1) * w + i) * 4 + c], dd = hd[((j + 1) * w + i + 1) * 4 + c];
    out[c] = lerp(lerp(a, b, tx), lerp(cc, dd, tx), tz);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Terrain mesh
// ---------------------------------------------------------------------------
function axis(min, max, d0, d1, step, growth) {
  const pts = [];
  for (let v = d0; v <= d1 + 1e-6; v += step) pts.push(v);
  let s = step, v = d0;
  while (v > min) { s *= growth; v -= s; pts.unshift(Math.max(v, min)); }
  s = step; v = pts[pts.length - 1];
  while (v < max) { s *= growth; v += s; pts.push(Math.min(v, max)); }
  return pts;
}

export function createTerrain({ sandDiff, sandNor, sandRough, rockMap, rockNor }, AP) {
  const xs = axis(-1400, 1400, -170, 245, 1.0, 1.05);
  const zs = axis(-900, 700, -105, 105, 1.0, 1.05);
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const x = xs[i], z = zs[j];
      pos[k * 3] = x; pos[k * 3 + 1] = terrainHeight(x, z); pos[k * 3 + 2] = z;
      uv[k * 2] = x * 0.42; uv[k * 2 + 1] = -z * 0.42;
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let p = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx[p++] = a; idx[p++] = c; idx[p++] = b;
      idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  for (const t of [sandDiff, sandNor, sandRough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  sandDiff.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshStandardMaterial({
    map: sandDiff,
    normalMap: sandNor,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: sandRough,
    roughness: 1.0,
    metalness: 0.0,
  });

  const hasRock = !!(rockMap && rockNor);
  addShaderHook(mat, hasRock ? 'terrainRock' : 'terrain', (shader) => {
    Object.assign(shader.uniforms, AP.uniforms);
    shader.uniforms.uRockMap = { value: rockMap || null };
    shader.uniforms.uRockNor = { value: rockNor || null };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTWorld;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvTWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTWorld;
${AP.parsGLSL}
${GLSL_NOISE}
float causticCell(vec2 p, float t) {
  vec2 ip = floor(p), fp = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(ip + g);
    o = 0.5 + 0.42 * sin(t + 6.2831 * o);
    vec2 r = g + o - fp;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(d2) - sqrt(d1);
}
float caustics(vec2 p, float t) {
  p += 0.32 * vec2(sin(p.y * 1.3 + t * 0.7) + 0.5 * sin(p.y * 2.9 - t), cos(p.x * 1.1 - t * 0.6) + 0.5 * cos(p.x * 3.1 + t * 0.8));
  float a = causticCell(p, t * 0.9);
  float b = causticCell(p * 1.37 + 3.1, t * 1.05 + 1.7);
  float ca = pow(1.0 - smoothstep(0.0, 0.11, a), 3.0);
  float cb = pow(1.0 - smoothstep(0.0, 0.10, b), 3.0);
  return ca * 0.8 + cb * 0.6 + ca * cb * 1.5;
}
float tWet;
float tUnder;
float tRock;
uniform sampler2D uRockMap;
uniform sampler2D uRockNor;
vec3 triBlend(vec3 n) { vec3 b = pow(abs(n), vec3(4.0)); return b / dot(b, vec3(1.0)); }
vec3 triColor(vec3 p, vec3 n, float sc) {
  vec3 b = triBlend(n);
  return texture2D(uRockMap, p.zy * sc).rgb * b.x + texture2D(uRockMap, p.xz * sc).rgb * b.y + texture2D(uRockMap, p.xy * sc).rgb * b.z;
}
vec3 triNormal(vec3 p, vec3 n, float sc) {
  vec3 b = triBlend(n);
  vec3 tx = texture2D(uRockNor, p.zy * sc).xyz * 2.0 - 1.0;
  vec3 ty = texture2D(uRockNor, p.xz * sc).xyz * 2.0 - 1.0;
  vec3 tz = texture2D(uRockNor, p.xy * sc).xyz * 2.0 - 1.0;
  tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x);
  ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y);
  tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
  return normalize(tx.zyx * b.x + ty.xzy * b.y + tz.xyz * b.z);
}
`)
      .replace('#include <map_fragment>', `
{
  vec3 wp = vTWorld;
  float camD = distance(wp, cameraPosition);
  vec3 sA = texture2D(map, vMapUv).rgb;
  vec3 sB = texture2D(map, wp.xz * 0.061 + vec2(0.31, 0.17)).rgb;
  vec3 sC = texture2D(map, wp.xz * 0.013 + vec2(0.7, 0.2)).rgb;
  float farT = smoothstep(10.0, 80.0, camD);
  vec3 sand = mix(sA, mix(sB, sC, 0.5), farT * 0.65);
  float mv = fbm3(wp.xz * 0.03);
  float mv2 = vnoise(wp.xz * 0.21);
  sand *= (0.84 + 0.32 * mv) * (0.94 + 0.12 * mv2);
  sand = sand * vec3(1.1, 0.98, 0.78);

  // dune vegetation / inland scrub tint
  float vn = fbm3(wp.xz * 0.05 + 7.0);
  float veg = smoothstep(4.6, 7.0, wp.y) * smoothstep(0.35, 0.65, vn);
  veg = max(veg, smoothstep(8.0, 14.0, wp.y) * (0.75 + 0.25 * vn));
  float tone = fbm3(wp.xz * 0.012 + 3.0);
  vec3 scrub = mix(vec3(0.12, 0.15, 0.06), vec3(0.30, 0.29, 0.15), vnoise(wp.xz * 0.15) * 0.6 + tone * 0.6);
  scrub = mix(scrub, vec3(0.09, 0.12, 0.05), smoothstep(0.55, 0.8, fbm3(wp.xz * 0.03 + 1.7)) * smoothstep(10.0, 18.0, wp.y));
  sand = mix(sand, scrub, veg * 0.9);

  // rock on steep slopes / headland
  vec3 wn = normalize(cross(dFdx(wp), dFdy(wp)));
  float rocky = smoothstep(0.25, 0.55, 1.0 - abs(wn.y));
  float head = smoothstep(122.0, 142.0, wp.x) * smoothstep(0.6, 2.2, wp.y);
  head = max(head, smoothstep(138.0, 150.0, wp.x) * smoothstep(-3.0, 0.2, wp.y));
  rocky = max(rocky, head * (1.0 - smoothstep(5.2, 7.5, wp.y) * smoothstep(0.4, 0.6, vn)));
  vec3 rockCol = mix(vec3(0.17, 0.16, 0.15), vec3(0.38, 0.35, 0.31), fbm3(wp.xz * 0.4 + wp.y));
  rockCol *= 0.8 + 0.4 * vnoise(wp.xz * 2.1 + wp.y * 3.0);
  tRock = rocky;
  if (rocky > 0.01) {
    vec3 wnS = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);
    vec3 rc = triColor(wp, wnS, 0.4) * 0.6 + triColor(wp, wnS, 0.11) * 0.4;
    float rl = dot(rc, vec3(0.3, 0.59, 0.11));
    rc = mix(vec3(rl), rc, 0.55) * vec3(1.05, 1.02, 0.98) * 1.15;
    rockCol = mix(rockCol, rc, 0.85);
  }
  sand = mix(sand, rockCol, rocky);
  sand = mix(sand, scrub, head * smoothstep(5.2, 7.5, wp.y) * smoothstep(0.4, 0.6, vn) * 0.9);

  // wet sand near the swash zone
  float wn1 = vnoise(wp.xz * vec2(0.09, 0.35));
  float wetLine = 0.34 + 0.12 * wn1;
  tWet = 1.0 - smoothstep(wetLine - 0.04, wetLine + 0.22, wp.y);
  float damp = 1.0 - smoothstep(wetLine, wetLine + 0.8, wp.y);
  sand = mix(sand, sand * vec3(0.6, 0.5, 0.37), tWet * (1.0 - rocky * 0.5));
  sand *= mix(vec3(1.0), vec3(0.9, 0.86, 0.8), damp);

  // underwater: light absorbed on its way down
  tUnder = smoothstep(0.0, -0.15, wp.y);
  float wd = max(0.0, -wp.y);
  sand *= mix(vec3(1.0), exp(-apAbsorb * wd * 1.2), tUnder);

  // ambient occlusion under the pier deck
  float pierAO = 1.0 - 0.55 * (1.0 - smoothstep(1.2, 3.4, abs(wp.x - apPier.x)))
    * smoothstep(apPier.z - 1.5, apPier.z + 1.0, wp.z) * (1.0 - smoothstep(apPier.y - 9.0, apPier.y, wp.z));
  sand *= pierAO;

  diffuseColor.rgb *= sand;
}
`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float glassy = 1.0 - smoothstep(0.12, 0.3, vTWorld.y);
roughnessFactor = mix(roughnessFactor, mix(0.42, 0.12, glassy), tWet * (1.0 - tUnder));
roughnessFactor = mix(roughnessFactor, 1.0, tUnder);
roughnessFactor = mix(roughnessFactor, 0.85, tRock * (1.0 - tWet));
`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float camD2 = distance(vTWorld, cameraPosition);
  float flatK = max(smoothstep(25.0, 140.0, camD2), tWet * 0.55);
  normal = normalize(mix(normal, nonPerturbedNormal, flatK));
  if (tRock > 0.01) {
    vec3 wnS = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);
    vec3 rn = triNormal(vTWorld, wnS, 0.4);
    vec3 rnV = normalize((viewMatrix * vec4(rn, 0.0)).xyz);
    normal = normalize(mix(normal, rnV, tRock));
  }
}
`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  float wd = max(0.0, -vTWorld.y);
  if (wd > 0.0) {
    float c = caustics(vTWorld.xz * 1.35, apTime * 1.6);
    float strength = smoothstep(0.0, 0.5, wd) * exp(-wd * 0.22) * 2.6;
    reflectedLight.directDiffuse *= 1.0 + c * strength;
  }
}
`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = apApply(gl_FragColor.rgb, vTWorld);');
  });

  const mesh = new THREE.Mesh(geo, mat);
  mat.userData.apPatched = true;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
