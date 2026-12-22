import * as THREE from 'three';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

// Files are asked for a few at a time and again when a connection drops: small static servers refuse a crowd.
let busy = 0; const waiting = [];
export async function get(url, tries = 6) {
  if (busy >= 4) await new Promise((r) => waiting.push(r)); busy++;
  try {
    for (let k = 1; ; k++) {
      let r = null;
      try { r = await fetch(url); if (r.ok) return await r.blob(); } catch (e) { if (k >= tries) throw e; }
      if (r && !r.ok && (r.status < 500 || k >= tries)) throw new Error(`${url}: ${r.status}`);
      await new Promise((q) => setTimeout(q, 120 * 2 ** k));
    }
  } finally { busy--; waiting.shift()?.(); }
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, y) {
  let h = Math.imul((x | 0) ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul((y | 0) + 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const perm = new Uint8Array(512);
{
  const r = mulberry32(1337), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const G2 = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const grad = (h, x, y) => { const g = G2[h & 7]; return g[0] * x + g[1] * y; };
export function noise2(x, y) {
  const xf = Math.floor(x), yf = Math.floor(y), X = xf & 255, Y = yf & 255;
  x -= xf; y -= yf;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10);
  const A = perm[X] + Y, B = perm[X + 1] + Y;
  return lerp(lerp(grad(perm[A], x, y), grad(perm[B], x - 1, y), u), lerp(grad(perm[A + 1], x, y - 1), grad(perm[B + 1], x - 1, y - 1), u), v) * 0.9;
}
export function fbm2(x, y, oct = 4) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f + i * 17.1, y * f - i * 9.3); f *= 2.03; a *= 0.5; }
  return s;
}

export const GLSL_NOISE = /* glsl */ `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm3(vec2 p) { float s = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = m * p; a *= 0.5; } return s; }
float fbm5(vec2 p) { float s = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = m * p; a *= 0.5; } return s; }
`;

const fsGeom = new THREE.BufferGeometry();
fsGeom.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
fsGeom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class FSQuad {
  constructor(material) { this.mesh = new THREE.Mesh(fsGeom, material); this.mesh.frustumCulled = false; }
  get material() { return this.mesh.material; }
  render(renderer, target) { renderer.setRenderTarget(target); renderer.render(this.mesh, fsCam); }
}
export const FS_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export const fsMaterial = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false, ...extra });

export function canvasTexture(w, h, draw, { srgb = true, repeat = false, mips = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = aniso;
  return t;
}

// Chain onBeforeCompile hooks and keep the program cache keys distinct.
export function addShaderHook(material, key, fn) {
  const hooks = material.userData._hooks || (material.userData._hooks = []);
  hooks.push({ key, fn });
  material.onBeforeCompile = (shader, renderer) => { for (const h of hooks) h.fn(shader, renderer); };
  material.customProgramCacheKey = () => hooks.map((h) => h.key).join('|');
  material.needsUpdate = true;
}
