import * as THREE from 'three';
import { FSQuad, FS_VERT } from '@engine/core/util.js';
import { R, ground, faceDir } from './planet.js';
import { RINGS_GLSL } from './water.js';
import { pull } from './pull.js';

// The ground: 384 pieces of a ball. Six soils from photographs lie on it and give way to each other the way they do
// outside, the higher grains first. Under tall grass the soil is in shade; beyond the last blades it takes their colour.
export const SOILS = ['grass', 'path', 'pebbles', 'rock', 'mud', 'basalt'];
const C = 8;

async function soils(renderer, base, size = 1024) {
  const layers = SOILS.length, mk = (srgb) => {
    const t = new THREE.WebGLArrayRenderTarget(size, size, layers, { depthBuffer: false, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace });
    Object.assign(t.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(12, renderer.capabilities.getMaxAnisotropy()) });
    return t;
  };
  const load = new THREE.TextureLoader(), D = mk(false), N = mk(false), q = new FSQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: FS_VERT, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, vUv); }', depthTest: false, depthWrite: false })), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const put = async (rt, url, k) => {
    const t = await pull(url, () => load.loadAsync(url)); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; q.material.uniforms.t.value = t;
    // mipmaps of the whole stack are made after the last layer
    rt.texture.generateMipmaps = k === layers - 1; renderer.setRenderTarget(rt, k); renderer.render(q.mesh, cam); renderer.setRenderTarget(null); t.dispose();
  };
  for (let k = 0; k < layers; k++) { await put(D, `${base}${SOILS[k]}.webp`, k); await put(N, `${base}${SOILS[k]}_nh.jpg`, k); }
  return { D: D.texture, N: N.texture };
}

const HEAD = /* glsl */ `
uniform highp sampler2DArray ppLay, ppLayN;
varying vec4 vMixA, vMixB;
varying vec3 vTerN;
vec3 ppLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
// one soil, laid on from three sides and blended where they meet; c colour, n tilt of the surface, h height of the grains
void soil(float k, float size, vec3 P, vec3 dx, vec3 dy, vec3 B, out vec3 c, out vec3 n, out float h) {
  c = n = vec3(0.0); h = 0.0; P /= size; dx /= size; dy /= size; vec3 q;
  if (B.x > 0.015) { c += textureGrad(ppLay, vec3(P.zy, k), dx.zy, dy.zy).rgb * B.x; q = textureGrad(ppLayN, vec3(P.zy, k), dx.zy, dy.zy).rgb; h += q.z * B.x; n += vec3(0.0, q.y * 2.0 - 1.0, q.x * 2.0 - 1.0) * B.x; }
  if (B.y > 0.015) { c += textureGrad(ppLay, vec3(P.xz, k), dx.xz, dy.xz).rgb * B.y; q = textureGrad(ppLayN, vec3(P.xz, k), dx.xz, dy.xz).rgb; h += q.z * B.y; n += vec3(q.x * 2.0 - 1.0, 0.0, q.y * 2.0 - 1.0) * B.y; }
  if (B.z > 0.015) { c += textureGrad(ppLay, vec3(P.xy, k), dx.xy, dy.xy).rgb * B.z; q = textureGrad(ppLayN, vec3(P.xy, k), dx.xy, dy.xy).rgb; h += q.z * B.z; n += vec3(q.x * 2.0 - 1.0, q.y * 2.0 - 1.0, 0.0) * B.z; }
  c = ppLin(c);
}
`;
// colour of the meadow as a whole, the same for the ground and for the blades that grow on it
export const MEADOW_GLSL = /* glsl */ `
vec3 ppMeadow(vec3 P, float dry, float wet) {
  float a = texture(ppNoise, P * 0.0135).r, b = texture(ppNoise, P * 0.047 + 0.3).g;
  vec3 c = mix(vec3(0.062, 0.098, 0.020), vec3(0.118, 0.142, 0.030), smoothstep(0.3, 0.72, a * 0.65 + b * 0.35));
  c = mix(c, vec3(0.215, 0.172, 0.062), clamp(dry * 0.82 + 0.25 * smoothstep(0.62, 0.8, b), 0.0, 1.0));
  return mix(c, vec3(0.045, 0.066, 0.020), wet * 0.72);
}
`;

const SURFACE = /* glsl */ `
vec3 ppUpT = normalize(vPp); float slope = 1.0 - dot(normalize(vTerN), ppUpT), far = distance(vPp, cameraPosition), wetHere = vMixB.x, height = vMixB.w * 16.0 - 4.0;
float roughT = 0.95; vec3 nT = vec3(0.0);
if (ppMirror > 0.5 || far > 130.0) {                                    // in the mirror of the lake, or from space: the colours are enough
  vec3 P = vPp, c = ppMeadow(P, vMixA.w, wetHere); float n = texture(ppNoise, P * 0.11).g; c = mix(c, vec3(0.111, 0.086, 0.028), wetHere * 0.55); c = mix(c, vec3(0.184, 0.139, 0.069), vMixA.x);
  c = mix(c, vec3(0.089, 0.064, 0.046) * (0.75 + 0.6 * n), vMixA.y); c = mix(c, vec3(0.209, 0.173, 0.134), vMixA.z); c = mix(c, vec3(0.112, 0.096, 0.035), (1.0 - smoothstep(-0.22, -0.02, height)) * (1.0 - vMixA.z));
  diffuseColor.rgb = c * mix(1.0, 0.56, (1.0 - smoothstep(0.015, 0.10, height)) * (1.0 - wetHere) + wetHere * 0.75) * (0.86 + 0.32 * n); ppThinK = vMixB.y * 0.85;
} else {
  vec3 P = vPp, dx = dFdx(P), dy = dFdy(P), B = pow(abs(normalize(vTerN)), vec3(6.0)); B /= B.x + B.y + B.z;
  float n1 = texture(ppNoise, P * 0.11).g, n2 = texture(ppNoise, P * 0.42).r, h = 0.0, hk, w; vec3 c, n, ck, nk;
  soil(0.0, 1.45, P, dx, dy, B, c, n, h);
  // the same meadow at another scale, turned: no tile is ever recognised
  vec3 Q = vec3(P.y * 0.8 - P.x * 0.6, P.x * 0.8 + P.y * 0.6, P.z) + 3.7; soil(0.0, 4.3, Q, vec3(dx.y * 0.8 - dx.x * 0.6, dx.x * 0.8 + dx.y * 0.6, dx.z), vec3(dy.y * 0.8 - dy.x * 0.6, dy.x * 0.8 + dy.y * 0.6, dy.z), pow(abs(normalize(Q)), vec3(6.0)) / dot(pow(abs(normalize(Q)), vec3(6.0)), vec3(1.0)), ck, nk, hk);
  c = mix(c, ck, 0.42);
  vec3 mean = vec3(0.128, 0.163, 0.035), want = ppMeadow(P, vMixA.w, wetHere);
  c = c / mean * want; 
  float blades = vMixB.y * (1.0 - smoothstep(16.0, 34.0, far)); c *= mix(1.12, 0.5, blades);
  #define LAY(k, size, amount, sharp) w = amount; if (w > 0.01) { soil(k, size, P, dx, dy, B, ck, nk, hk); w = clamp((w + (hk - h) * 0.42 * min(1.0, w * 4.0 * (1.0 - w) + 0.15) - 0.5) * sharp + 0.5, 0.0, 1.0); c = mix(c, ck * tint, w); n = mix(n, nk * bump, w); h = mix(h, hk, w); roughT = mix(roughT, rgh, w); }
  vec3 tint = vec3(0.86, 0.84, 0.8); float bump = 1.0, rgh = 0.9;
  tint = vec3(0.8, 0.86, 0.72); LAY(4.0, 1.5, clamp(wetHere * 0.75 + (n2 - 0.5) * 0.7 - 0.12, 0.0, 1.0), 2.5)
  tint = vec3(0.92, 0.95, 0.9); bump = 1.3; LAY(3.0, 2.6, smoothstep(0.26, 0.42, slope + (n2 - 0.5) * 0.12), 3.0)
  tint = vec3(1.02, 0.95, 0.86); bump = 1.1; LAY(1.0, 1.25, clamp(vMixA.x + (n2 - 0.5) * 0.45 * step(0.02, vMixA.x), 0.0, 1.0), 3.0)
  tint = vec3(0.50, 0.50, 0.55) * (0.75 + 0.6 * n1); bump = 1.5; rgh = 0.86; LAY(5.0, 1.7, clamp(vMixA.y * 1.15 + (n2 - 0.5) * 0.5 * step(0.02, vMixA.y), 0.0, 1.0), 4.0)
  tint = vec3(0.9, 0.88, 0.86); bump = 1.4; rgh = 0.72; LAY(2.0, 1.5, clamp(vMixA.z + (n1 - 0.5) * 0.5 * step(0.02, vMixA.z), 0.0, 1.0), 5.0)
  // the bed of the lake: silt, with some green in it
  tint = vec3(0.62, 0.66, 0.44); bump = 0.6; rgh = 0.95; LAY(1.0, 1.9, (1.0 - smoothstep(-0.22, -0.02, height)) * (1.0 - 0.7 * wetHere) * (1.0 - vMixA.z), 2.0)
  // damp by the water
  float damp = (1.0 - smoothstep(0.015, 0.10, height)) * (1.0 - wetHere) + wetHere * 0.75; c *= mix(1.0, 0.56, damp); roughT = mix(roughT, max(0.5, roughT * 0.72), damp * smoothstep(-0.12, 0.0, height));
  float pud = wetHere > 0.05 ? smoothstep(0.50, 0.60, texture(ppNoise, P * 0.19 + 0.13).r * 0.7 + n2 * 0.18 + (1.0 - h) * 0.22 - slope * 6.0) * smoothstep(0.15, 0.7, wetHere) : 0.0;
  if (pud > 0.0) { vec3 e = normalize(cross(vec3(0.12, 0.985, 0.12), ppUpT)), b = cross(ppUpT, e); vec2 s = far < 14.0 ? ppRings(vec2(dot(P, e), dot(P, b)), ppTime) * 0.22 * (1.0 - far / 14.0) : vec2(0.0); c = mix(c, c * vec3(0.34, 0.33, 0.30), pud); n = mix(n, (ppUpT - normalize(vTerN)) - e * s.x - b * s.y, pud); roughT = mix(roughT, 0.045, pud); }
  c *= 0.86 + 0.32 * n1;
  diffuseColor.rgb = c; nT = n; ppThinK = vMixB.y * smoothstep(8.0, 30.0, far) * 0.85;
}
`;
const NORMAL = /* glsl */ `
roughnessFactor = roughT;
{ float fade = 1.0 - smoothstep(18.0, 70.0, far); normal = normalize((viewMatrix * vec4(normalize(normalize(vTerN) + nT * 0.85 * fade), 0.0)).xyz); }
`;

export class Terrain {
  constructor(light) { this.light = light; this.group = new THREE.Group(); this.group.name = 'ground'; this.pieces = []; this.water = []; }

  // index of a piece of n x n cells with its skirts; s: only every s-th line of them, for a view from far away
  index(n, s = 1) {
    const W = n + 1, idx = [], q = (a, b, c, d) => idx.push(a, b, c, b, d, c);
    for (let y = 0; y < n; y += s) for (let x = 0; x < n; x += s) { const a = y * W + x; q(a, a + s, a + W * s, a + (W + 1) * s); }
    let k = W * W;
    for (let x = 0; x < n; x += s) q(k + x, k + x + s, x, x + s); k += W;
    for (let x = 0; x < n; x += s) q((W - 1) * W + x, (W - 1) * W + x + s, k + x, k + x + s); k += W;
    for (let y = 0; y < n; y += s) q(k + y, y * W, k + y + s, (y + s) * W); k += W;
    for (let y = 0; y < n; y += s) q(y * W + W - 1, k + y, (y + s) * W + W - 1, k + y + s);
    return new THREE.BufferAttribute(new Uint32Array(idx), 1);
  }

  async build(renderer, base, progress = () => {}) {
    const tex = soils(renderer, base), jobs = [], o = {}, idx = { 32: this.index(32), 64: this.index(64), far32: this.index(32, 2), far64: this.index(64, 4) };
    for (let f = 0; f < 6; f++) for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      const c = faceDir(f, (i + 0.5) / C, (j + 0.5) / C); ground(c, o);
      jobs.push({ id: jobs.length, f, i, j, C, n: o.toWater < 12 || o.toPath < 7 || o.wet > 0 ? 64 : 32 });
    }
    const n = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)); let next = 0, done = 0;
    await Promise.all(Array.from({ length: n }, () => new Promise((ok, no) => {
      const w = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' }), give = () => { if (next < jobs.length) w.postMessage(jobs[next++]); else { w.terminate(); ok(); } };
      w.onmessage = (e) => { this.add(e.data, jobs[e.data.id].n, idx); progress(++done / jobs.length); give(); };
      w.onerror = (e) => no(new Error(`terrain: ${e.message}`)); give();
    })));
    const { D, N } = await tex;
    this.material.userData.lay.value = D; this.material.userData.layN.value = N;
    this.soils = { D, N };
    return this;
  }

  get material() {
    if (this.mat) return this.mat;
    const m = this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    m.userData.lay = { value: null }; m.userData.layN = { value: null };
    this.light.patch(m, {
      key: 'ground', thin: [1.25, 1.4, 0.6], vertexHead: 'attribute vec4 mixA, mixB;\nvarying vec4 vMixA, vMixB;\nvarying vec3 vTerN;', vertex: 'vMixA = mixA; vMixB = mixB; vTerN = normal;',
      head: HEAD + MEADOW_GLSL + RINGS_GLSL, color: SURFACE, surface: NORMAL,
    });
    const hook = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { hook(s, r); s.uniforms.ppLay = m.userData.lay; s.uniforms.ppLayN = m.userData.layN; };
    return m;
  }

  add({ id, pos, nor, a, b, lo, hi, water }, n, idx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('mixA', new THREE.BufferAttribute(a, 4, true)); g.setAttribute('mixB', new THREE.BufferAttribute(b, 4, true));
    g.setIndex(idx[n]);
    const c = new THREE.Vector3(...pos.slice(((n + 1) * (n + 1) >> 1) * 3, ((n + 1) * (n + 1) >> 1) * 3 + 3)); let r = 0;
    for (const v of [0, n, n * (n + 1), (n + 1) ** 2 - 1]) r = Math.max(r, Math.hypot(pos[v * 3] - c.x, pos[v * 3 + 1] - c.y, pos[v * 3 + 2] - c.z));
    g.boundingSphere = new THREE.Sphere(c, r + (hi - lo) * 0.6 + 0.5);
    const far = new THREE.BufferGeometry(); far.attributes = g.attributes; far.setIndex(idx[`far${n}`]); far.boundingSphere = g.boundingSphere;
    const m = new THREE.Mesh(g, this.material); m.receiveShadow = m.castShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 2;
    m.userData = { dir: c.clone().normalize(), reach: r / R, hi, geometry: [g, far] };
    this.group.add(m); this.pieces.push(m);
    if (water) this.water.push({ ...water, n, sphere: new THREE.Sphere(c.clone().setLength(R), r + 0.5), dir: m.userData.dir, reach: r / R });
  }

  // what lies behind the curve of the planet is not drawn; from space a coarser net is enough
  update(camera, up) {
    const l = camera.position.length(), far = l - R > 60 ? 1 : 0, see = Math.acos(Math.min(1, R / Math.max(R + 0.5, l))) + 0.50;
    for (const m of this.pieces) { const d = m.userData; m.visible = up.angleTo(d.dir) < see + d.reach; if (m.geometry !== d.geometry[far]) m.geometry = d.geometry[far]; }
  }
}
