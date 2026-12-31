import * as THREE from 'three';
import { FSQuad, FS_VERT } from '@engine/core/util.js';
import { LIT_GLSL } from './light.js';
import { FOG, R, RAIN } from './planet.js';

// Weather on a ball of eighty metres. Fair-weather clouds are born in the morning and dissolve in the evening, so that the
// night is clear; one heavy cloud never leaves its place, and it rains under it; in the hollow of the firs the mist stays.
// All of it is a real volume: light is followed through it step by step.
//
//   weather  a small map of the planet: r fair clouds, g the rain cloud, b how high that one stands  (a few times a second)
//   shade    for every place: sunlight that comes through, sky that is open                         (the same)
//   view     the clouds as seen from the eye, at reduced size, gathered over several frames
//   pano     the clouds over the whole sky, small, for the water to mirror
const BASE = 28, TOP = 46, RBASE = 17.5, RTOP = 44;                      // metres above the water: fair clouds, rain cloud

const MAP = /* glsl */ `
vec2 ppPlate(vec3 u) { return vec2(atan(u.x, u.z) / 6.2831853 + 0.5, asin(clamp(u.y, -1.0, 1.0)) / 3.14159265 + 0.5); }
vec3 ppFromPlate(vec2 v) { float a = (v.x - 0.5) * 6.2831853, b = (v.y - 0.5) * 3.14159265; return vec3(cos(b) * sin(a), sin(b), cos(b) * cos(a)); }
`;
const DENSITY = /* glsl */ `
uniform sampler2D tWeather; uniform highp sampler3D tCloud; uniform vec3 uDrift; uniform vec4 uRain; uniform float uFar;
// how thick the cloud is at p (metres from the centre); fine: how much of the small curls
float density(vec3 p, float fine) {
  float r = length(p), h = r - PP_R; if (h < ${RBASE.toFixed(1)} || h > ${TOP.toFixed(1)}) return 0.0;
  vec3 w = textureLod(tWeather, ppPlate(p / r), 0.0).rgb; float fair = w.r, heavy = w.g; if (fair + heavy < 0.01) return 0.0;
  float a = (h - ${BASE.toFixed(1)}) / ${(TOP - BASE).toFixed(1)}, b = (h - ${RBASE.toFixed(1)}) / ${(RTOP - RBASE).toFixed(1)};
  vec3 q = (p + uDrift) * 0.034; vec4 n = texture(tCloud, q); float shape = n.r * 0.72 + 0.28 * (n.g * 0.6 + n.b * 0.4);
  // flat below, heaped above: a cloud is as tall as it is wide
  float heap = smoothstep(0.32, 0.70, texture(tCloud, q * 0.55 + 0.31).r * 0.45 + n.r * 0.55), tall = 0.10 + 0.86 * fair * fair * (0.26 + 0.74 * heap), dome = 0.30 + w.b * (0.40 + 0.30 * heap); float cover = max(sqrt(fair) * 0.98 * smoothstep(0.0, 0.05, a) * (1.0 - smoothstep(tall * 0.42, tall, a)), heavy * smoothstep(0.0, 0.10, b) * (1.0 - smoothstep(dome * 0.62, dome, b)) * 1.15);
  float d = clamp((shape - (1.0 - cover)) / max(cover, 0.05), 0.0, 1.0);
  if (fine > 0.0 && d > 0.0) { vec4 m = texture(tCloud, q * 3.3 + 0.17), k = texture(tCloud, q * 9.1 + 0.4); float e = m.g * 0.5 + m.b * 0.28 + k.g * 0.22; d = clamp(d - (1.0 - e) * 0.40 * fine * (1.0 - smoothstep(0.1, 0.75, d)), 0.0, 1.0); }
  d = smoothstep(0.0, mix(0.42, 0.95, uFar), d);
  return d * mix(1.0, 1.7, heavy);
}
`;

const WEATHER = /* glsl */ `
varying vec2 vUv; uniform highp sampler3D ppNoise; uniform vec3 ppSun, uMove; uniform vec4 uRain, uClear; uniform float uCover;
#define PP_R 80.0
${MAP}
void main() {
  vec3 u = ppFromPlate(vUv); float mu = dot(u, ppSun), day = smoothstep(-0.30, 0.10, mu);
  vec3 p = u * 0.62 + uMove; float a = texture(ppNoise, p).r, b = texture(ppNoise, p * 2.3 + 0.3).g, c = texture(ppNoise, p * 0.5 + 0.6).b;
  float n = a * 0.78 + b * 0.22 + (c - 0.5) * 0.20, fair = smoothstep(uCover, uCover + 0.26, n) * day;
  float d = acos(clamp(dot(u, uRain.xyz), -1.0, 1.0)) * PP_R, r = uRain.w, ragged = d + (b - 0.5) * 15.0 + (texture(ppNoise, u * 1.15 + 0.21).r - 0.5) * 26.0, heavy = 1.0 - smoothstep(r - 9.0, r + 2.5, ragged);
  // a clear ring around the heavy one: it stands alone; and some blue above the place where one begins
  fair *= smoothstep(r + 3.0, r + 17.0, d) * (1.0 - uClear.w * (1.0 - smoothstep(9.0, 22.0, acos(clamp(dot(u, uClear.xyz), -1.0, 1.0)) * PP_R)));
  float x = clamp(ragged / (r + 1.0), 0.0, 1.0); gl_FragColor = vec4(fair, heavy, sqrt(1.0 - x * x), 1.0);
}`;

const SHADE = /* glsl */ `
varying vec2 vUv; uniform vec3 ppSun, ppEarth; uniform float ppKey;
#define PP_R 80.0
${MAP}
${DENSITY}
void main() {
  vec3 u = ppFromPlate(vUv), L = ppKey > 0.5 ? ppSun : ppEarth; float mu = dot(u, L), od = 0.0, os = 0.0;
  vec3 d = normalize(L + u * max(0.0, 0.22 - mu)); vec3 o = u * PP_R; float b = dot(o, d), t0 = -b + sqrt(b * b + ${(((80 + RBASE) ** 2) - 6400).toFixed(1)}), t1 = -b + sqrt(b * b + ${(((80 + TOP) ** 2) - 6400).toFixed(1)}), dt = (t1 - t0) / 9.0;
  for (int i = 0; i < 9; i++) od += density(o + d * (t0 + (float(i) + 0.5) * dt), 0.0) * dt;
  for (int i = 0; i < 7; i++) os += density(u * (PP_R + ${RBASE.toFixed(1)} + (float(i) + 0.5) * ${((TOP - RBASE) / 7).toFixed(2)}), 0.0) * ${((TOP - RBASE) / 7).toFixed(2)};
  float heavy = textureLod(tWeather, vUv, 0.0).g;
  gl_FragColor = vec4(mix(exp(-od * 0.20), 1.0, 0.16) * (1.0 - 0.80 * heavy), exp(-os * 0.05) * (1.0 - 0.66 * heavy), heavy, 1.0);
}`;

// the march: from the eye through the shell where clouds are
const MARCH = /* glsl */ `
uniform vec3 ppEyeAt;
#define cameraPosition ppEyeAt      // full-screen passes have a camera of their own; this is where the eye really is
${LIT_GLSL}
#ifndef PP_MAPS
#define PP_MAPS
${MAP}
#endif
${DENSITY}
uniform float uFrame;
vec2 shell(vec3 o, vec3 d, float r) { float b = dot(o, d), q = b * b - dot(o, o) + r * r; if (q < 0.0) return vec2(1.0, -1.0); q = sqrt(q); return vec2(-b - q, -b + q); }
float hg(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.0795775; }
// colour of the clouds along a ray (premultiplied) and what still comes through; far: where the world ends the ray
vec4 clouds(vec3 o, vec3 d, float far, int steps, float jit, out float depth) {
  depth = 400.0; vec2 a = shell(o, d, PP_R + ${TOP.toFixed(1)}), i = shell(o, d, PP_R + ${RBASE.toFixed(1)}); if (a.y < 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float r = length(o), t0 = max(a.x, 0.0), t1 = min(a.y, far); if (r < PP_R + ${RBASE.toFixed(1)}) t0 = i.y; else if (i.x > 0.0) t1 = min(t1, max(i.x, t0)); if (t1 <= t0) return vec4(0.0, 0.0, 0.0, 1.0);
  float dt = (t1 - t0) / float(steps), T = 1.0, w = 0.0, sum = 0.0; vec3 L = vec3(0.0); float cs = dot(d, ppSun), ce = dot(d, ppEarth);
  // from far away the small curls would look like the skin of a stone; and in the evening the light that comes to us is golden
  float up_ = length(o) - PP_R, curls = mix(1.0, 0.35, uFar); vec3 gold = ppThrough(max(ppElev(dot(ppUp, ppSun), ppDip), 0.010)); gold = mix(vec3(1.0), gold / max(gold.r, 1e-3), 0.62 * smoothstep(70.0, 25.0, up_));
  float p1 = mix(hg(cs, 0.72), hg(cs, -0.18), 0.32), p2 = mix(hg(cs, 0.40), 0.0795775, 0.4);
  vec3 behind = up_ > 60.0 ? vec3(0.0) : skyLook(d) * vec3(0.30, 0.31, 0.34);                     // even an unlit cloud is not black: it stands in this same air
  for (int k = 0; k < steps; k++) {
    float t = t0 + (float(k) + jit) * dt; vec3 p = o + d * t; float n = density(p, curls); if (n < 0.004) continue;
    vec3 u = normalize(p); float od = 0.0, st = 1.1 * (0.55 + 0.9 * fract(jit * 7.31 + float(k) * 0.61803)), h = clamp((length(p) - PP_R - ${RBASE.toFixed(1)}) / ${(TOP - RBASE).toFixed(1)}, 0.0, 1.0), heavy = textureLod(tWeather, ppPlate(u), 0.0).g; vec3 q = p;
    for (int j = 0; j < 5; j++) { q += ppSun * st; od += density(q, j < 2 ? curls : 0.0) * st; st *= 1.55; }
    float s = n * 1.15, tr = exp(-s * dt);
    // sunlight that has been scattered once, a few times, very often: this is what makes clouds white inside
    vec3 sun = ppSunAt(u) * gold * vec3(1.0, 1.03, 1.10) * (exp(-od * 0.85) * p1 * 2.6 + exp(-od * 0.26) * p2 * 1.75 + exp(-od * 0.07) * 0.026);
    sun /= 1.0 + 1.5 * smoothstep(0.1, 1.0, cs);                                     // toward the sun the eye closes a little
    vec3 amb = mix(ppFrom(u, -u, ppSun) * 1.1 + ppFrom(u, u, ppSun) * 0.35, ppFrom(u, u, ppSun) * 1.6, smoothstep(0.0, 0.8, h)) * ppSunE * ppSuits(dot(u, ppSun)) * vec3(0.86, 0.95, 1.08) * 0.66 * mix(1.0, 0.24 + 0.5 * h, heavy);
    amb += (ppEarthAt(u) * (hg(ce, 0.5) + 0.05) * 0.5 + vec3(0.0004, 0.0006, 0.0010)) * mix(1.0, 0.6, heavy); amb = max(amb, behind);
    L += T * (sun * mix(1.0, 0.62, heavy) + amb) * (1.0 - tr); sum += T * (1.0 - tr) * t; w += T * (1.0 - tr); T *= tr; if (T < 0.015) { T = 0.0; break; }
  }
  if (w > 0.0) depth = sum / w;
  return vec4(L, T);
}
`;

const VIEW = /* glsl */ `
varying vec2 vUv;
${MARCH}
uniform mat4 uInv, uCam, uPrev; uniform sampler2D tOld, tDepth; uniform vec2 uSize; uniform float uSolid, uFresh; uniform int uSteps;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 q = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 v = q.xyz / q.w, d = normalize(mat3(uCam) * v), o = cameraPosition; float far = 1e5;
  if (uSolid > 0.5) { float z = texture2D(tDepth, vUv).a; if (z < 2000.0) far = z * length(v) / max(-v.z, 1e-4); } else { vec2 g = shell(o, d, PP_R - 1.5); if (g.x > 0.0 && g.x < g.y) far = g.x; }
  float dep; vec4 c = clouds(o, d, far, uSteps, fract(ign(gl_FragCoord.xy) + uFrame * 0.61803), dep);
  // where was this piece of cloud in the last picture?
  vec4 p = uPrev * vec4(o + d * dep, 1.0); vec2 uv = p.xy / p.w * 0.5 + 0.5;
  if (uFresh < 0.5 && p.w > 0.0 && uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) c = mix(texture2D(tOld, uv), c, 0.075);
  gl_FragColor = c;
}`;

const PANO = /* glsl */ `
varying vec2 vUv; uniform mat3 uFrom;
${MARCH}
void main() { float a = (vUv.x - 0.5) * 6.2831853, e = vUv.y * vUv.y * 1.5707963, dep; vec3 d = normalize(uFrom * vec3(cos(e) * sin(a), sin(e), cos(e) * cos(a))); gl_FragColor = clouds(cameraPosition, d, 1e5, 18, 0.5, dep); }`;

// Mist: the hollow of the firs, the air under the rain, and over water in the first and last light. Marched at half size.
const MIST = /* glsl */ `
varying vec2 vUv;
uniform vec3 ppEyeAt;
#define cameraPosition ppEyeAt      // full-screen passes have a camera of their own; this is where the eye really is
${LIT_GLSL}
uniform mat4 uInv, uCam; uniform sampler2D tDepth; uniform vec4 uFog, uRain; uniform float uFrame, uDawn; uniform vec3 uLake;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 q = uInv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 v = q.xyz / q.w, d = normalize(mat3(uCam) * v), o = cameraPosition; float z = min(texture2D(tDepth, vUv).a, 2000.0), far = min(z * length(v) / max(-v.z, 1e-4), 62.0);
  vec3 L = vec3(0.0); float T = 1.0, dt = far / 14.0, j = fract(ign(gl_FragCoord.xy) + uFrame * 0.61803), cs = dot(d, ppSun);
  for (int i = 0; i < 14; i++) {
    vec3 p = o + d * (float(i) + j) * dt, u = normalize(p); float h = length(p) - PP_R, m = acos(clamp(dot(u, uFog.xyz), -1.0, 1.0)) * PP_R, w = acos(clamp(dot(u, uRain.xyz), -1.0, 1.0)) * PP_R, k = acos(clamp(dot(u, uLake), -1.0, 1.0)) * PP_R;
    float n = texture(ppNoise, p * 0.045 - vec3(ppTime * 0.006, 0.0, ppTime * 0.004)).r * 0.6 + texture(ppNoise, p * 0.13 + ppTime * 0.008).g * 0.4;
    float a = (1.0 - smoothstep(uFog.w * 0.55, uFog.w * 1.25, m)) * exp(-max(h - 0.6, 0.0) * 0.17) * 0.125 * smoothstep(0.22, 0.72, n);
    a += (1.0 - smoothstep(uRain.w * 0.8, uRain.w * 1.15, w)) * 0.052 * (1.0 - smoothstep(6.0, 15.0, h));
    a += uDawn * (1.0 - smoothstep(12.0, 24.0, k)) * exp(-max(h, 0.0) * 1.25) * 0.10 * smoothstep(0.36, 0.75, n);
    if (a < 1e-4) continue; vec2 s = ppShadeAt(u); float tr = exp(-a * dt);
    vec3 c = ppSkyLight(u, u, s.g) * 0.72 + ppSunAt(u) * s.r * (0.045 + 0.20 * pow(max(cs, 0.0), 5.0)) + ppEarthAt(u) * 0.10;
    L += T * c * (1.0 - tr); T *= tr;
  }
  gl_FragColor = vec4(L, T);
}`;

const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
const quad = (fragmentShader, uniforms, o = {}) => new FSQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader, depthTest: false, depthWrite: false, ...o }));
const LAY = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor };

export class Weather {
  constructor(light, noise, heavens, clear) {
    Object.assign(this, { light, heavens }); const plate = { wrapS: THREE.RepeatWrapping };
    this.map = rt(1536, 768, { ...plate }); this.shadow = rt(256, 128, { ...plate }); this.pano = rt(256, 96, { ...plate });
    const v = (p, w) => new THREE.Vector4(p.x, p.y, p.z, w), u = this.u = { ...light.u, tWeather: { value: this.map.texture }, tCloud: { value: noise.cloud }, uDrift: { value: new THREE.Vector3() }, uMove: { value: new THREE.Vector3() }, uRain: { value: v(RAIN.at, RAIN.r) }, uClear: { value: v(clear, 0.75) }, uCover: { value: 0.50 }, uFar: { value: 0 }, uFrame: { value: 0 }, ppEyeAt: { value: new THREE.Vector3() } };
    this.mapQ = quad(WEATHER, u); this.shadeQ = quad(SHADE, u); light.u.ppShade.value = this.shadow.texture;
    this.viewU = { ...u, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, tOld: { value: null }, tDepth: { value: null }, uSize: { value: new THREE.Vector2() }, uSolid: { value: 0 }, uFresh: { value: 1 }, uSteps: { value: 34 } };
    this.viewQ = quad(VIEW, this.viewU); this.panoU = { ...u, uFrom: { value: new THREE.Matrix3() } }; this.panoQ = quad(PANO, this.panoU);
    this.mistU = { ...light.u, uInv: this.viewU.uInv, uCam: this.viewU.uCam, tDepth: this.viewU.tDepth, uFog: { value: v(FOG.at, FOG.r) }, uRain: u.uRain, uFrame: u.uFrame, ppEyeAt: u.ppEyeAt, uDawn: { value: 0 }, uLake: { value: new THREE.Vector3(0, 0, 1) } };
    this.mistQ = quad(MIST, this.mistU);
    // the march leaves a fine grain; sixteen dots that lie at the same distance are one
    this.softQ = quad(/* glsl */ `varying vec2 vUv; uniform sampler2D tSmall, tDepth; uniform vec2 uSmall;
void main() { float z = min(texture2D(tDepth, vUv).a, 60.0), w = 0.0; vec4 a = vec4(0.0); for (int i = 0; i < 16; i++) { vec2 q = vUv + (vec2(i % 4, i / 4) - 1.5) * uSmall; q = (floor(q / uSmall) + 0.5) * uSmall; float k = exp(-abs(min(texture2D(tDepth, q).a, 60.0) - z) / (0.5 + z * 0.08)) + 1e-5; a += texture2D(tSmall, q) * k; w += k; } gl_FragColor = a / w; }`, { tSmall: { value: null }, tDepth: { value: null }, uSmall: { value: new THREE.Vector2() } });
    // laid over the picture: a soft copy of something small, minding the edges of what is near
    this.putQ = quad(/* glsl */ `varying vec2 vUv; uniform sampler2D tSmall, tDepth; uniform vec2 uSmall, uPixel; uniform float uEdges;
void main() {
  if (uEdges < 0.5) { gl_FragColor = texture2D(tSmall, vUv); return; }
  vec4 here = texture2D(tDepth, vUv); float z = min(here.a, 60.0), l = dot(here.rgb, vec3(0.3, 0.6, 0.1));
  // the rim of a blade is mostly the sky behind it: then it belongs to the sky
  if (z < 59.0) for (int i = 0; i < 4; i++) { vec4 n = texture2D(tDepth, vUv + (i < 2 ? vec2(float(i) * 2.0 - 1.0, 0.0) : vec2(0.0, float(i) * 2.0 - 5.0)) * uPixel); float m = dot(n.rgb, vec3(0.3, 0.6, 0.1)); if (n.a > z * 1.4 + 2.0 && abs(m - l) < 0.28 * m) z = min(n.a, 60.0); }
  float soft = 0.6 + z * 0.06, w = 0.0; vec4 a = vec4(0.0); vec2 g = vUv / uSmall - 0.5, b = floor(g), f = g - b;
  // whole dots of the small picture only, each with the distance it was made for
  #define TAP(at, m) { vec2 q = (at + 0.5) * uSmall; float k = exp(-abs(min(texture2D(tDepth, q).a, 60.0) - z) / soft) * (m) + 1e-6; a += texture2D(tSmall, q) * k; w += k; }
  TAP(b, (1.0 - f.x) * (1.0 - f.y)) TAP(b + vec2(1.0, 0.0), f.x * (1.0 - f.y)) TAP(b + vec2(0.0, 1.0), (1.0 - f.x) * f.y) TAP(b + 1.0, f.x * f.y)
  // sky between blades of grass: its own mist may be some way off
  if (w < 0.25) { vec2 c = floor(g + 0.5); for (int i = 0; i < 8; i++) { float t = float(i) * 0.7854; TAP(c + floor(vec2(cos(t), sin(t)) * 2.4 + 0.5), 0.12) } }
  if (w < 0.05) { vec2 c = floor(g + 0.5); for (int i = 0; i < 12; i++) { float t = float(i) * 0.5236; TAP(c + floor(vec2(cos(t), sin(t)) * 6.0 + 0.5), 0.05) } }
  gl_FragColor = a / w;
}`, { tSmall: { value: null }, tDepth: { value: null }, uSmall: { value: new THREE.Vector2() }, uPixel: { value: new THREE.Vector2() }, uEdges: { value: 0 } }, LAY);
    // the same, as part of the sky: trees and hills are drawn over it with clean edges
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.backU = { tSmall: { value: null }, uSmall: { value: new THREE.Vector2() } };
    this.back = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.backU, depthWrite: false, ...LAY, vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D tSmall; uniform vec2 uSmall; void main() { vec4 a = texture2D(tSmall, vUv) * 0.2; for (int i = 0; i < 4; i++) a += 0.2 * texture2D(tSmall, vUv + (vec2(i % 2, i / 2) * 2.0 - 1.0) * uSmall * vec2(1.15, 1.05)); gl_FragColor = a; }' }));
    this.back.frustumCulled = false; this.back.renderOrder = -39; heavens.group.add(this.back);
    this.tick = 0; this.from = new THREE.Vector3(); this.steps = 30; this.scale = 0.42; this.prev = new THREE.Matrix4(); this.fresh = true;
  }
  resize(w, h, mk) { const s = this.scale; this.a = mk(w * s, h * s); this.b = mk(w * s, h * s); this.c = mk(w * s, h * s); this.mist = mk(w * s * 0.8, h * s * 0.8); this.mist2 = mk(w * s * 0.8, h * s * 0.8); this.fresh = true; }
  // the camera jumped: what was gathered is worth nothing
  jump() { this.fresh = true; this.now = true; }

  update(dt, time) {
    const u = this.u; this.time = time; const t = time * 0.36;                       // the wind up there: a third of a metre in a second
    u.uDrift.value.set(-t * 0.6, t * 0.12, t * 0.5); u.uMove.value.set(-time * 0.00125, time * 0.0002, time * 0.0009);
    u.uFrame.value = (u.uFrame.value + 1) % 64;
  }
  // before the picture: maps, and in the usual case the clouds themselves
  before(r, cam, up, pic) {
    const clear = r.autoClear; r.autoClear = false; this.u.ppEyeAt.value.copy(cam.position);
    if (this.tick++ % 6 === 0 || this.now) { this.mapQ.render(r, this.map); this.shadeQ.render(r, this.shadow); }
    if (this.tick % 24 === 1 || this.now || (this.tick % 2 && this.from.distanceToSquared(cam.position) > 1e-4)) {
      this.from.copy(cam.position);
      const e = new THREE.Vector3(0, 1, 0).cross(up).normalize(), n = new THREE.Vector3().crossVectors(up, e); this.panoU.uFrom.value.set(e.x, up.x, n.x, e.y, up.y, n.y, e.z, up.z, n.z); this.panoQ.render(r, this.pano);
    }
    this.now = false; const up_ = cam.position.length() - R, high = up_ > RBASE - 2.5; this.u.uFar.value = Math.min(1, Math.max(0, (up_ - 40) / 160)); this.high = high; this.back.visible = !high;
    if (!high) { this.look(r, cam, pic, false); this.backU.tSmall.value = this.a.texture; this.backU.uSmall.value.set(1 / this.a.width, 1 / this.a.height); }
    r.autoClear = clear;
  }
  look(r, cam, pic, solid) {
    const v = this.viewU; v.uInv.value.copy(cam.projectionMatrixInverse); v.uCam.value.copy(cam.matrixWorld); v.uPrev.value.copy(this.prev); v.tOld.value = this.a.texture; v.tDepth.value = pic.copyRT.texture; v.uSolid.value = solid ? 1 : 0; v.uFresh.value = this.fresh ? 1 : 0; v.uSteps.value = this.fresh ? this.steps * 2 : this.steps;
    this.viewQ.render(r, this.b); [this.a, this.b] = [this.b, this.a]; this.prev.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fresh = false;
  }
  soft(r, from, to, pic) { const q = this.softQ.material.uniforms; q.tSmall.value = from.texture; q.tDepth.value = pic.copyRT.texture; q.uSmall.value.set(1 / from.width, 1 / from.height); this.softQ.render(r, to); }
  // after the picture: mist between things, and from above the clouds in front of the planet
  after(r, cam, up, pic) {
    const p = this.putQ.material.uniforms, v = this.viewU; p.tDepth.value = pic.copyRT.texture; p.uPixel.value.set(1 / pic.w, 1 / pic.h);
    if (this.high) { this.look(r, cam, pic, true); this.soft(r, this.a, this.c, pic); p.tSmall.value = this.c.texture; p.uSmall.value.set(1 / this.a.width, 1 / this.a.height); p.uEdges.value = 1; this.putQ.render(r, pic.rt); } else {
      v.uInv.value.copy(cam.projectionMatrixInverse); v.uCam.value.copy(cam.matrixWorld); v.tDepth.value = pic.copyRT.texture; const near = (a, m) => up.x * a.x + up.y * a.y + up.z * a.z > Math.cos(m / R);
      if (near(FOG.at, 62) || near(RAIN.at, 62) || this.mistU.uDawn.value > 0.01) { if (pic.wet) pic.copy();                 // mist lies on the water, not on its bed
        this.mistQ.render(r, this.mist); this.soft(r, this.mist, this.mist2, pic); p.tSmall.value = this.mist2.texture; p.uSmall.value.set(1 / this.mist.width, 1 / this.mist.height); p.uEdges.value = 1; this.putQ.render(r, pic.rt); }
    }
  }
}
