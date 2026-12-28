import * as THREE from 'three';
import { GLSL_NOISE, addShaderHook } from '../core/util.js';

// Ground from a height function: a fine grid where the camera goes, cells that grow toward the horizon, up to four texture
// layers blended by a few lines of GLSL, and enough variation that no tile is seen twice.
//
//   const land = new Terrain({
//     height: (x, z) => 0.6 * fbm2(x * 0.02, z * 0.02) + 14 * smoothstep(-40, -120, z),
//     core: { x0: -90, x1: 90, z0: -110, z1: 70 },
//     layers: [ { ...tex.ground, size: 4, tint: [0.9, 1, 0.75] }, { ...tex.gravel, size: 1.2 }, { ...tex.rock, size: 3, triplanar: true } ],
//     zones: `w.y = 1.0 - smoothstep(1.8, 2.6 + n, abs(p.x));      // a gravel path along z
//             w.z = smoothstep(0.35, 0.6, slope);`,                // rock where it is steep
//   });
//   scene.add(land.mesh);
// In `zones`: p = world xz (m), h = height, slope 0..1, n = soft noise 0..1; w = weights of the layers, starting as (1,0,0,0).
// Layers: { diff, nor, size (m per tile, use the real one), tint, rough, triplanar }.
function axis(a, b, far, step, growth) {
  const mid = [], left = [], right = [];
  for (let v = a; v <= b + 1e-6; v += step) mid.push(v);
  for (let s = step, v = a; v > -far;) { s *= growth; v -= s; left.push(Math.max(v, -far)); }
  for (let s = step, v = b; v < far;) { s *= growth; v += s; right.push(Math.min(v, far)); }
  return [...left.reverse(), ...mid, ...right];
}

export class Terrain {
  // shore: the sea is at y = 0; sand near it is wet and glossy, and below it light is absorbed and forms caustics
  constructor({ height, core = { x0: -100, x1: 100, z0: -100, z1: 100 }, step = 1, far = 1400, growth = 1.065, layers, zones = '', shore = false, macro = 0.16 }) {
    this.height = height;
    const xs = axis(core.x0, core.x1, far, step, growth), zs = axis(core.z0, core.z1, far, step, growth), nx = xs.length, nz = zs.length;
    const pos = new Float32Array(nx * nz * 3), uv = new Float32Array(nx * nz * 2), idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
      pos[k * 3] = xs[i]; pos[k * 3 + 1] = height(xs[i], zs[j]); pos[k * 3 + 2] = zs[j];
      uv[k * 2] = xs[i]; uv[k * 2 + 1] = -zs[j];
    }
    for (let j = 0, t = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.set([a, c, b, b, c, d], t); t += 6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    this.mesh = new THREE.Mesh(geo, this.material(layers, zones, shore, macro));
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terrain';
  }

  normal(x, z, e = 0.5) { const h = this.height; return new THREE.Vector3(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)).normalize(); }
  // stand an object on the slope at (x, z), turned by yaw
  settle(obj, x, z, yaw = 0, lift = 0, tilt = 1) {
    const n = this.normal(x, z).lerp(new THREE.Vector3(0, 1, 0), 1 - tilt).normalize();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    obj.position.set(x, this.height(x, z) + lift, z);
    return obj;
  }

  material(layers, zones, shore, macro) {
    const N = Math.min(4, layers.length), L = layers.slice(0, N), ch = ['x', 'y', 'z', 'w'];
    const mat = new THREE.MeshStandardMaterial({ map: L[0].diff, normalMap: L[0].nor, roughness: 1 });
    for (const l of L) for (const t of [l.diff, l.nor]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    const f = (v) => (+v).toFixed(4), has = (k) => !!L[k].nor;
    const uni = L.map((_, k) => `uniform sampler2D tD${k};${has(k) ? ` uniform sampler2D tN${k};` : ''}`).join('\n');
    // two scales of the same tile, turned against each other: the repetition disappears
    const flat = (t, k) => `mix(texture2D(${t}${k}, tuv / ${f(L[k].size)}), texture2D(${t}${k}, tRot * tuv / ${f(L[k].size * 2.71)} + 0.37), 0.42)`;
    const tri = (t, k) => `(texture2D(${t}${k}, vTerW.zy / ${f(L[k].size)}) * tB.x + texture2D(${t}${k}, vTerW.xz / ${f(L[k].size)}) * tB.y + texture2D(${t}${k}, vTerW.xy / ${f(L[k].size)}) * tB.z)`;
    const pick = (t, k) => (L[k].triplanar ? tri(t, k) : flat(t, k));
    addShaderHook(mat, `terrain-${N}-${shore}-${zones}-${L.map((l) => [l.size, l.triplanar, l.tint, l.rough, !!l.nor].join()).join('|')}`, (s) => {
      L.forEach((l, k) => { s.uniforms[`tD${k}`] = { value: l.diff }; if (l.nor) s.uniforms[`tN${k}`] = { value: l.nor }; });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTerW;\nvarying vec3 vTerN;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvTerW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTerN = normalize(mat3(modelMatrix) * objectNormal);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vTerW;
varying vec3 vTerN;
${uni}
${GLSL_NOISE}
const mat2 tRot = mat2(0.8, 0.6, -0.6, 0.8);
vec4 tZones(vec2 p, float h, float slope) {
  vec4 w = vec4(1.0, 0.0, 0.0, 0.0);
  float n = fbm3(p * 0.45);
  ${zones}
  w = clamp(w, 0.0, 1.0);
  // later layers lie on top of earlier ones
  w.x *= (1.0 - w.y) * (1.0 - w.z) * (1.0 - w.w); w.y *= (1.0 - w.z) * (1.0 - w.w); w.z *= 1.0 - w.w;
  return w / max(w.x + w.y + w.z + w.w, 1e-3);
}
${shore ? `float tCell(vec2 p, float t) {
  vec2 ip = floor(p), fp = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), o = 0.5 + 0.42 * sin(t + 6.2831 * hash22(ip + g)), r = g + o - fp;
    float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return sqrt(d2) - sqrt(d1);
}
float tCaustics(vec2 p, float t) {
  p += 0.32 * vec2(sin(p.y * 1.3 + t * 0.7), cos(p.x * 1.1 - t * 0.6));
  float a = pow(1.0 - smoothstep(0.0, 0.11, tCell(p, t * 0.9)), 3.0), b = pow(1.0 - smoothstep(0.0, 0.1, tCell(p * 1.37 + 3.1, t * 1.05 + 1.7)), 3.0);
  return a * 0.8 + b * 0.6 + a * b * 1.5;
}` : ''}`)
        .replace('#include <map_fragment>', `
vec2 tuv = vec2(vTerW.x, -vTerW.z);
vec3 tB = pow(abs(vTerN), vec3(4.0)); tB /= tB.x + tB.y + tB.z;
vec4 tW = tZones(vTerW.xz, vTerW.y, 1.0 - vTerN.y);
float tFar = distance(vTerW, cameraPosition);
{
  vec3 c = vec3(0.0);
  ${L.map((l, k) => `c += tW.${ch[k]} * ${pick('tD', k)}.rgb * vec3(${(l.tint || [1, 1, 1]).map(f).join(', ')});`).join('\n  ')}
  // large soft patches, lighter and darker, as any real ground has
  c *= 1.0 + ${f(macro)} * (2.0 * fbm3(vTerW.xz * 0.031 + 7.0) - 1.0) + ${f(macro * 0.6)} * (2.0 * vnoise(vTerW.xz * 0.23) - 1.0);
  diffuseColor.rgb *= c;
}
float tRough = dot(tW, vec4(${[0, 1, 2, 3].map((k) => f(L[k]?.rough ?? 0.92)).join(', ')}));
${shore ? `float tLine = 0.34 + 0.12 * vnoise(vTerW.xz * vec2(0.09, 0.35));
float tWet = 1.0 - smoothstep(tLine - 0.04, tLine + 0.22, vTerW.y), tUnder = smoothstep(0.0, -0.15, vTerW.y);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.68, 0.6), tWet) * mix(vec3(1.0), vec3(0.92, 0.89, 0.85), 1.0 - smoothstep(tLine, tLine + 0.6, vTerW.y));
diffuseColor.rgb *= mix(vec3(1.0), exp(-vec3(0.53, 0.11, 0.096) * max(0.0, -vTerW.y)), tUnder);
tRough = mix(mix(tRough, mix(0.34, 0.07, 1.0 - smoothstep(0.12, 0.36, vTerW.y)), tWet), 1.0, tUnder);` : ''}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRough;')
        .replace('#include <normal_fragment_maps>', `{
  vec3 mapN = vec3(0.0, 0.0, 1e-3);
  ${L.map((l, k) => (l.nor && !l.triplanar ? `mapN += tW.${ch[k]} * (${flat('tN', k)}.xyz * 2.0 - 1.0);` : `mapN += tW.${ch[k]} * vec3(0.0, 0.0, 1.0);`)).join('\n  ')}
  // relief dissolves with distance instead of sparkling
  mapN.xy *= normalScale * (1.0 - smoothstep(30.0, 160.0, tFar))${shore ? ' * (1.0 - 0.82 * tWet)' : ''};
  normal = normalize(tbn * normalize(mapN));
}`);
      if (shore) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{ float wd = max(0.0, -vTerW.y); if (wd > 0.0) reflectedLight.directDiffuse *= 1.0 + tCaustics(vTerW.xz * 1.35, apTime * 1.6) * smoothstep(0.0, 0.5, wd) * exp(-wd * 0.22) * 2.6; }`);
    });
    return mat;
  }
}
