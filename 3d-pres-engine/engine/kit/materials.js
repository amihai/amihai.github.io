import * as THREE from 'three';
import { GLSL_NOISE, addShaderHook } from '../core/util.js';

// Materials with believable numbers, and the irregularities that keep them from looking computer-made.
// Base colours are linear and measured where possible (Epic Games, "Physically Based Materials"): charcoal 0.02, worn asphalt
// 0.08, bare soil 0.13, grass 0.21, dry sand 0.36, concrete 0.51, fresh snow 0.81. Nothing real is 0 or 1.
export const METAL = {
  iron: [0.56, 0.57, 0.58], silver: [0.972, 0.96, 0.915], aluminium: [0.913, 0.921, 0.925], gold: [1.0, 0.766, 0.336], copper: [0.955, 0.637, 0.538],
  chrome: [0.55, 0.556, 0.554], nickel: [0.66, 0.609, 0.526], titanium: [0.542, 0.497, 0.449], brass: [0.887, 0.789, 0.434], bronze: [0.714, 0.428, 0.181],
};
const rgb = (c) => (Array.isArray(c) ? new THREE.Color(...c) : new THREE.Color(c));

// metal('brass', 0.25) · roughness: 0.05 mirror polish, 0.15 polished by hand, 0.3 brushed, 0.5 cast or worn
export const metal = (name, roughness = 0.25, o = {}) => new THREE.MeshPhysicalMaterial({ color: rgb(METAL[name] || name), metalness: 1, roughness, ...o });
// stone, plaster, paper, unglazed clay, raw wood · roughness 0.7-0.95
export const matte = (color, roughness = 0.85, o = {}) => new THREE.MeshStandardMaterial({ color: rgb(color), roughness, metalness: 0, ...o });
// glazed ceramic, lacquer, car paint, coated plastic: a coloured body under a clear coat
export const glazed = (color, { roughness = 0.35, coat = 1, coatRoughness = 0.06, ...o } = {}) => new THREE.MeshPhysicalMaterial({ color: rgb(color), roughness, metalness: 0, clearcoat: coat, clearcoatRoughness: coatRoughness, ...o });
export const fabric = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color: rgb(color), roughness: 0.95, metalness: 0, sheen: 0.7, sheenRoughness: 0.55, sheenColor: rgb(color).lerp(new THREE.Color(1, 1, 1), 0.35), ...o });
// a small object of clear glass or crystal (bottle, lens). Costs an extra pass: a few per scene, not a facade
export const crystal = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, ior: 1.5, thickness: 0.01, ...o });
// a textured material from a set of maps (diff, nor, rough, arm), tiled every `size` metres when the uvs are in metres
export function textured(t, { roughness = 1, normal = 1, color = 0xffffff, physical = false, ...o } = {}) {
  const M = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  return new M({ map: t.diff, normalMap: t.nor || null, normalScale: new THREE.Vector2(normal, normal), roughnessMap: t.rough || t.arm || null, roughness, color: rgb(color), metalness: 0, ...o });
}

// Surfaces that lie on another one (posters, screens, labels): pulled forward in depth so that the two never flicker.
export const DECAL = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };

// Small irregularities in world space: patches slightly lighter and darker, rougher and smoother, and dust on what faces up.
// Use it on almost everything: a perfectly even surface is the first thing that gives a render away.
//   imperfect(M.plaster, { tone: 0.05, rough: 0.12, scale: 1.4, dust: 0.1 })     scale = patches per metre
export function imperfect(mat, { tone = 0.06, rough = 0.12, scale = 1, dust = 0 } = {}) {
  const f = (v) => v.toFixed(4);
  addShaderHook(mat, `imperfect-${tone}-${rough}-${scale}-${dust}`, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vImP;\nvarying vec3 vImN;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
{ mat4 imM = modelMatrix;
#ifdef USE_INSTANCING
  imM = modelMatrix * instanceMatrix;
#endif
  vImP = (imM * vec4(transformed, 1.0)).xyz; vImN = normalize(mat3(imM) * objectNormal); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vImP;
varying vec3 vImN;
float imH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float imN(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(imH(i), imH(i + vec3(1, 0, 0)), f.x), mix(imH(i + vec3(0, 1, 0)), imH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(imH(i + vec3(0, 0, 1)), imH(i + vec3(1, 0, 1)), f.x), mix(imH(i + vec3(0, 1, 1)), imH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float imA = imN(vImP * ${f(scale * 1.3)}) * 0.55 + imN(vImP * ${f(scale * 5.7)} + 3.1) * 0.3 + imN(vImP * ${f(scale * 23)} + 9.7) * 0.15;
float imD = ${f(dust)} * smoothstep(0.55, 0.95, normalize(vImN).y) * (0.5 + imA);
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + ${f(tone * 2)} * (imA - 0.5)), vec3(0.42, 0.38, 0.32), imD);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = clamp(mix(roughnessFactor + ${f(rough * 2)} * (imN(vImP * ${f(scale * 3.1)} + 5.3) - 0.5), 0.9, imD), 0.03, 1.0);`);
  });
  return mat;
}

// Wood for Instances.build(..., { offsets: true }): one unit box scaled to any plank or beam. The grain always follows the
// longest side, in metres, and every piece starts somewhere else in the texture.
export function woodMaterial(t, { size = 0.7, color = 0xffffff, normal = 1.1, roughness = 1 } = {}) {
  const m = textured(t, { color, normal, roughness });
  addShaderHook(m, `wood-${size}`, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aOff;').replace('#include <uv_vertex>', `#include <uv_vertex>
{
  vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)), lp = position * sc, an = abs(normal);
  int la = sc.x > sc.y ? (sc.x > sc.z ? 0 : 2) : (sc.y > sc.z ? 1 : 2);
  vec2 q = an.x > 0.5 ? (la == 1 ? lp.zy : lp.yz) : an.y > 0.5 ? (la == 0 ? lp.zx : lp.xz) : (la == 0 ? lp.yx : lp.xy);
  q = q / SIZE + aOff;
#ifdef USE_MAP
  vMapUv = q;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = q;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = q;
#endif
}`.replace('SIZE', size.toFixed(4)));
  });
  return m;
}

// Thin slab joints for polished stone mapped with whole-slab uvs (book-matched panels)
export function joints(mat, strength = 0.32, rows = 1) {
  addShaderHook(mat, `joints-${strength}-${rows}`, (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
{
  vec2 ju = vMapUv * vec2(1.0, ${rows.toFixed(1)});
  vec2 fw = max(fwidth(ju), vec2(1e-5));
  vec2 g = abs(fract(ju + 0.5) - 0.5) / fw;
  float line = 1.0 - smoothstep(0.35, 1.1, min(g.x, g.y));
  line *= 1.0 - smoothstep(0.004, 0.03, max(fw.x, fw.y));
  diffuseColor.rgb *= 1.0 - ${strength.toFixed(2)} * line;
}`);
  });
  return mat;
}

// Bronze with a patina: greenish, matte, in streaks running down and in the recesses
export function patina(mat, color = [0.12, 0.2, 0.16]) {
  addShaderHook(mat, `patina-${color}`, (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPatP;\nvarying vec3 vPatN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvPatP = (modelMatrix * vec4(transformed, 1.0)).xyz; vPatN = normalize(mat3(modelMatrix) * objectNormal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vPatP;
varying vec3 vPatN;
float patH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float patNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(patH(i), patH(i + vec3(1, 0, 0)), f.x), mix(patH(i + vec3(0, 1, 0)), patH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(patH(i + vec3(0, 0, 1)), patH(i + vec3(1, 0, 1)), f.x), mix(patH(i + vec3(0, 1, 1)), patH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float patN = patNoise(vPatP * 7.0) * 0.6 + patNoise(vPatP * 23.0) * 0.4;
float streak = patNoise(vec3(vPatP.x * 30.0, vPatP.y * 2.5, vPatP.z * 30.0));
float pat = clamp(smoothstep(0.5, 0.85, patN) * 0.7 + smoothstep(0.62, 0.9, streak) * 0.45 + smoothstep(0.1, 0.8, -vPatN.y) * 0.35, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${color.map((c) => c.toFixed(3)).join(', ')}), pat * 0.85);
roughnessFactor = mix(roughnessFactor, 0.78, pat);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.15, pat);');
    // pat is computed in roughnessmap_fragment, which three.js includes before metalnessmap_fragment
  });
  return mat;
}

// Glass as two passes: the scene behind is multiplied by the tinted transmittance, then the reflection is added.
function glassTint(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uTint: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
varying vec3 vN;
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uTint;
varying vec3 vN;
varying vec3 vW;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float c = abs(dot(normalize(vN), V));
  float F = 0.04 + 0.96 * pow(1.0 - c, 5.0);
  vec3 T = pow(uTint, vec3(1.0 / max(c, 0.2)));
  gl_FragColor = vec4(T * (1.0 - F), 1.0);
}`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
  });
}

// Window glass for facades and partitions, as a pair of materials for the same plane: what is behind is multiplied by the
// tint, then the reflection is added. Cheap, correct in any number, unlike transmission.
//   const [tint, refl] = windowGlass('#dfe9e2'); add two meshes with the same geometry, renderOrder 1 and 2
// Give `refl` an envMap from a RoomProbe when it stands in a building.
export function windowGlass(color = '#e3ebe6') {
  const refl = new THREE.MeshStandardMaterial({ color: 0x000000, metalness: 0, roughness: 0.02, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  Object.assign(refl.userData, { noAP: true, noOcclusion: true });
  const tint = glassTint(new THREE.Color(color));
  tint.userData.noAP = true;
  return [tint, refl];
}

// A picture that turns into another one: the second texture spreads from a point like ink (uniform uReveal 0..1),
// with a bright line on the front. Unlit (screens, prints, signs). It always sits just in front of a backing
// (a frame, a wall, a body), so it is pulled forward in depth too: seen from far away the two would z-fight.
export function revealMaterial({ from, to, origin = [0.5, 0.5], aspect = 1, gain = 1, edge = new THREE.Color(1, 0.72, 0.4), side = THREE.FrontSide }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tGray: { value: from }, tStyle: { value: to }, uReveal: { value: 0 }, uOrigin: { value: new THREE.Vector2(...origin) },
      uAspect: { value: aspect }, uGain: { value: gain }, uEdge: { value: edge }, uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${GLSL_NOISE}
      uniform sampler2D tGray, tStyle; uniform float uReveal, uAspect, uGain, uOpacity; uniform vec2 uOrigin; uniform vec3 uEdge;
      varying vec2 vUv;
      void main() {
        vec4 a = texture2D(tGray, vUv);
        vec4 b = texture2D(tStyle, vUv);
        vec2 d = (vUv - uOrigin) * vec2(uAspect, 1.0);
        float maxd = length(vec2(uAspect, 1.0));
        float r = length(d) / maxd + (vnoise(vUv * vec2(uAspect, 1.0) * 7.0) - 0.5) * 0.09;
        float front = uReveal * 1.2 - 0.04;
        float m = smoothstep(front + 0.015, front - 0.03, r);
        float e = smoothstep(0.035, 0.0, abs(r - front)) * step(0.001, uReveal) * (1.0 - smoothstep(0.85, 1.0, uReveal));
        vec4 c = mix(a, b, m);
        c.rgb = c.rgb * uGain + uEdge * e * 2.5;
        gl_FragColor = vec4(c.rgb, max(c.a, e) * uOpacity);
      }`,
    transparent: true, side, ...DECAL,
  });
}

// Walls that take colour from left to right (world x < uPaintX), with an organic edge.
// uniforms: { uPaintX: { value }, uPaintOn: { value: 0..1 }, uPaintA: { value: Color (low) }, uPaintB: { value: Color (high) } }
export function paintable(material, uniforms) {
  addShaderHook(material, 'paint', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPW;\nuniform float uPaintX, uPaintOn;\nuniform vec3 uPaintA, uPaintB;\n${GLSL_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float pn = fbm3(vec2(vPW.z * 0.35 + vPW.x * 0.12, vPW.y * 0.45));
        float pm = smoothstep(0.0, 1.6, uPaintX - vPW.x + (pn - 0.5) * 3.0);
        vec3 pc = mix(uPaintA, uPaintB, smoothstep(-0.5, 7.5, vPW.y + (pn - 0.5) * 2.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, pc, pm * uPaintOn);`);
  });
  return material;
}
