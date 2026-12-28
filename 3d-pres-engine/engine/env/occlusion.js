import * as THREE from 'three';
import { addShaderHook } from '../core/util.js';

// Light under a roof. Image-based light has no idea that a roof or a wall hides part of the sky, so covered places look
// flat and too bright. Here the roof slab and up to 16 nearby walls are rectangles, and the share of the sky they hide from
// a surface point is computed exactly (form factor with horizon clipping, Hill & Heitz 2016). The hidden sky is replaced
// by warm light bounced off the stone, and ceilings receive the light of the sunlit floor outside.
//
//   const occ = new SkyOcclusion();
//   occ.setRoof({ x0: -6, x1: 6, z0: -4, z1: 4 }, 3.1, 0);
//   occ.addWall(-6, -4, 6, -4, 0, 3.1);            // x0, z0, x1, z1, y0, y1
//   occ.addBlob(0, 0, 0.5, 0.5, 0);                // soft contact shade under furniture
//   occ.applyObject(scene);                        // after everything is built
//   occ.setSun(day.atmosphere);                    // every frame, or when the sun moves
const PV_NW = 16; // occluding walls (vertical rectangles)
const PV_NB = 6;  // soft contact blobs (furniture)

const PV_GLSL = /* glsl */ `
#define PV_NW ${PV_NW}
#define PV_NB ${PV_NB}
uniform vec4 pvRoof;          // x0, x1, z0, z1
uniform float pvRoofY;        // underside of the roof slab
uniform vec4 pvWalls[PV_NW];  // centre line x0, z0, x1, z1
uniform vec2 pvWallsY[PV_NW]; // y0, y1 (y1 <= y0: unused)
uniform vec4 pvBlobs[PV_NB];  // cx, cz, rx, rz
uniform vec2 pvBlobsY[PV_NB]; // floor y, strength
uniform vec3 pvBounce;        // radiance of the occluders (stone, plaster) that hide the sky
uniform vec3 pvFloorSun;      // radiance of the sunlit floor beyond the roof
uniform vec3 pvFloorShade;    // radiance of the shaded floor under the roof
uniform float pvFloorY;
uniform float pvSpecOcc;      // how much occluded sky still shows up in reflections
varying vec3 vPvW;

vec3 pvEdge(vec3 v1, vec3 v2) {
  float x = dot(v1, v2);
  float y = abs(x);
  float a = 0.8543985 + (0.4965155 + 0.0145206 * y) * y;
  float b = 3.4175940 + (4.1616724 + y) * y;
  float v = a / b;
  float ts = (x > 0.0) ? v : 0.5 * inversesqrt(max(1.0 - x * x, 1e-7)) - v;
  return cross(v1, v2) * ts;
}
float pvQuad(vec3 P, vec3 N, vec3 a, vec3 b, vec3 c, vec3 d) {
  vec3 va = normalize(a - P), vb = normalize(b - P), vc = normalize(c - P), vd = normalize(d - P);
  vec3 f = pvEdge(va, vb) + pvEdge(vb, vc) + pvEdge(vc, vd) + pvEdge(vd, va);
  f *= sign(dot(f, (a + b + c + d) * 0.25 - P) + 1e-6);
  float l = length(f);
  return max((l * l + dot(f, N)) / (l + 1.0), 0.0);
}
// light reaching a down-facing surface from the floor below: the sunlit stone beyond each roof edge is a
// half-plane at horizontal distance d, height h below -> form factor 0.5 * (1 - d / sqrt(d^2 + h^2))
vec3 pvFloorLight(vec3 P) {
  float h = max(P.y - pvFloorY, 0.05);
  vec4 d = max(vec4(P.x - pvRoof.x, pvRoof.y - P.x, P.z - pvRoof.z, pvRoof.w - P.z), 0.0);
  vec4 f = 0.5 * (1.0 - d * inversesqrt(d * d + h * h));
  float out_ = clamp(f.x + f.y + f.z + f.w, 0.0, 1.0);
  return mix(pvFloorShade, pvFloorSun, out_);
}
float pvOcclusion(vec3 P, vec3 N) {
  float occ = 0.0;
  if (P.y < pvRoofY - 0.005) {
    vec2 q = clamp(P.xz, pvRoof.xz, pvRoof.yw);
    if (length(P.xz - q) < 30.0) {
      occ += pvQuad(P, N, vec3(pvRoof.x, pvRoofY, pvRoof.z), vec3(pvRoof.y, pvRoofY, pvRoof.z),
                    vec3(pvRoof.y, pvRoofY, pvRoof.w), vec3(pvRoof.x, pvRoofY, pvRoof.w));
    }
  }
  for (int i = 0; i < PV_NW; i++) {
    vec4 w = pvWalls[i];
    vec2 wy = pvWallsY[i];
    if (wy.y <= wy.x) continue;
    vec2 ab = w.zw - w.xy;
    float t = clamp(dot(P.xz - w.xy, ab) / dot(ab, ab), 0.0, 1.0);
    float dist = length(P.xz - (w.xy + ab * t));
    if (dist > 10.0) continue;
    occ += pvQuad(P, N, vec3(w.x, wy.x, w.y), vec3(w.z, wy.x, w.w), vec3(w.z, wy.y, w.w), vec3(w.x, wy.y, w.y))
         * (1.0 - smoothstep(7.0, 10.0, dist));
  }
  for (int i = 0; i < PV_NB; i++) {
    vec4 bl = pvBlobs[i];
    if (bl.z <= 0.0) continue;
    float d = length((P.xz - bl.xy) / bl.zw);
    float h = P.y - pvBlobsY[i].x;
    occ += pvBlobsY[i].y * (1.0 - smoothstep(0.55, 1.3, d)) * (1.0 - smoothstep(0.0, 0.4, h)) * max(N.y, 0.0);
  }
  return clamp(occ, 0.0, 0.96);
}
`;

export class SkyOcclusion {
  constructor() {
    const walls = [], wy = [], blobs = [], by = [];
    for (let i = 0; i < PV_NW; i++) { walls.push(new THREE.Vector4()); wy.push(new THREE.Vector2(0, 0)); }
    for (let i = 0; i < PV_NB; i++) { blobs.push(new THREE.Vector4()); by.push(new THREE.Vector2()); }
    this.uniforms = {
      pvRoof: { value: new THREE.Vector4(0, 0, 0, 0) },
      pvRoofY: { value: -100 },
      pvWalls: { value: walls },
      pvWallsY: { value: wy },
      pvBlobs: { value: blobs },
      pvBlobsY: { value: by },
      pvBounce: { value: new THREE.Color(0.3, 0.28, 0.25) },
      pvFloorSun: { value: new THREE.Color(0.5, 0.45, 0.4) },
      pvFloorShade: { value: new THREE.Color(0.1, 0.09, 0.08) },
      pvFloorY: { value: 0 },
      pvSpecOcc: { value: 0.3 },
    };
    this.nWalls = 0;
    this.nBlobs = 0;
  }

  // one roof: rectangle { x0, x1, z0, z1 }, height of its underside, height of the floor below it
  setRoof(r, y, floorY) {
    this.uniforms.pvRoof.value.set(r.x0, r.x1, r.z0, r.z1);
    this.uniforms.pvRoofY.value = y;
    this.uniforms.pvFloorY.value = floorY;
  }
  addWall(x0, z0, x1, z1, y0, y1) {
    if (this.nWalls >= PV_NW) { console.warn('SkyOcclusion: at most 16 walls'); return; }
    this.uniforms.pvWalls.value[this.nWalls].set(x0, z0, x1, z1);
    this.uniforms.pvWallsY.value[this.nWalls].set(y0, y1);
    this.nWalls++;
  }
  addBlob(cx, cz, rx, rz, y, strength = 0.45) {
    if (this.nBlobs >= PV_NB) return;
    this.uniforms.pvBlobs.value[this.nBlobs].set(cx, cz, rx, rz);
    this.uniforms.pvBlobsY.value[this.nBlobs].set(y, strength);
    this.nBlobs++;
  }

  // Sun & sky drive the bounce light. Radiances, roughly: sunlit travertine (albedo ~0.62) seen past the roof edge,
  // the shaded stone under the roof lit by the sky, and the white plaster ceiling lit by both.
  setSun(AP) {
    const s = AP.uniforms.apSunColor.value, up = Math.max(AP.sunDir.y, 0);
    const sky = AP.skyAmbient;
    const skyL = sky.r * 0.2126 + sky.g * 0.7152 + sky.b * 0.0722;
    const sunFloor = (0.62 * up) / Math.PI; // per unit of sun colour
    const warm = [1.0, 0.94, 0.84];
    const mix = (kSun, kSky) => [0, 1, 2].map((i) => warm[i] * (kSun * sunFloor * [s.r, s.g, s.b][i] + kSky * skyL));
    const floorSun = mix(1.0, 0.62);   // travertine in the sun (+ the sky on it)
    const floorShade = mix(0.12, 0.42); // under the roof: the sky from the open sides, light from the ceiling
    const bounce = mix(0.3, 0.55);
    this.uniforms.pvFloorSun.value.setRGB(floorSun[0], floorSun[1], floorSun[2]);
    this.uniforms.pvFloorShade.value.setRGB(floorShade[0], floorShade[1], floorShade[2]);
    this.uniforms.pvBounce.value.setRGB(bounce[0], bounce[1], bounce[2]);
  }

  // material.userData.hallEnv: lit by a RoomProbe, which already sees the roof and the walls
  apply(mat) {
    if (!mat || mat.userData.pvPatched || mat.userData.hallEnv || mat.isShaderMaterial || !mat.isMeshStandardMaterial) return;
    mat.userData.pvPatched = true;
    const L = this;
    addShaderHook(mat, 'pv', (shader) => {
      Object.assign(shader.uniforms, L.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPvW;')
        .replace('#include <fog_vertex>', `#include <fog_vertex>
{
  vec4 pvP = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  pvP = batchingMatrix * pvP;
#endif
#ifdef USE_INSTANCING
  pvP = instanceMatrix * pvP;
#endif
  vPvW = (modelMatrix * pvP).xyz;
}`);
      // occlude the image-based light where it enters the BRDF (diffuse, specular, sheen and clearcoat alike)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PV_GLSL)
        .replace('#include <lights_fragment_end>', `
#if defined( RE_IndirectDiffuse )
{
  vec3 pvN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
  float occ = pvOcclusion(vPvW, pvN);
  iblIrradiance = mix(iblIrradiance, PI * pvBounce, occ);
  float pvDown = smoothstep(0.1, 0.9, -pvN.y) * step(pvRoof.x - 0.6, vPvW.x) * step(vPvW.x, pvRoof.y + 0.6) * step(pvRoof.z - 0.6, vPvW.z) * step(vPvW.z, pvRoof.w + 0.6) * step(vPvW.y, pvRoofY + 0.02);
  if (pvDown > 0.0) iblIrradiance = mix(iblIrradiance, PI * pvFloorLight(vPvW) * (1.0 - 0.5 * occ), pvDown);
#if defined( RE_IndirectSpecular )
  radiance *= mix(1.0, pvSpecOcc, occ);
#ifdef USE_CLEARCOAT
  clearcoatRadiance *= mix(1.0, pvSpecOcc, occ);
#endif
#endif
}
#endif
#include <lights_fragment_end>`);
    });
  }

  // every standard material under root, except those marked material.userData.noOcclusion (foliage, glass, far away things)
  applyObject(root) {
    root.traverse((o) => { for (const m of [o.material].flat()) if (m && !m.userData.noOcclusion) this.apply(m); });
  }
}
