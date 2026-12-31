import * as THREE from 'three';

// Small helpers shared by the whole engine: maths, deterministic noise, GLSL snippets, shader hooks.

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------- angles ----------
const TAU = Math.PI * 2;
// the short way round from a to b (radians)
export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
}
// heading of someone standing at `from` and looking at `to` (yaw 0 looks toward -z)
export function anglesTo(from, to) {
  const d = new THREE.Vector3().subVectors(to, from).normalize();
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(clamp(d.y, -1, 1)) };
}

// Footstep head bob. The cadence rises only a little with speed (walk ≈ 1.75 steps/s, run ≈ 2.6)
// and the amplitude stays small and eases in/out, so fast movement glides instead of shaking.
export class Gait {
  constructor() { this.phase = 0; this.amp = 0; this.y = 0; this.x = 0; this.step = false; }
  update(dt, speed) {
    const target = lerp(0.011, 0.015, smoothstep(2, 7, speed)) * smoothstep(0.25, 1.3, speed);
    this.amp += (target - this.amp) * (1 - Math.exp(-dt * 4));
    const prev = this.phase;
    if (this.amp > 4e-4) this.phase += dt * lerp(1.75, 2.6, smoothstep(1.4, 7.5, speed));
    this.step = Math.floor(prev) !== Math.floor(this.phase);
    this.y = Math.sin(this.phase * 2 * Math.PI) * this.amp;
    this.x = Math.sin(this.phase * Math.PI) * this.amp * 0.55;
    return this;
  }
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 2D gradient noise (deterministic) ----------
const perm = new Uint8Array(512);
{
  const r = mulberry32(1337);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const G2 = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
function grad(h, x, y) {
  const g = G2[h & 7];
  return g[0] * x + g[1] * y;
}
export function noise2(x, y) {
  const xf = Math.floor(x), yf = Math.floor(y);
  const X = xf & 255, Y = yf & 255;
  x -= xf; y -= yf;
  const u = x * x * x * (x * (x * 6 - 15) + 10);
  const v = y * y * y * (y * (y * 6 - 15) + 10);
  const A = perm[X] + Y, B = perm[X + 1] + Y;
  const n00 = grad(perm[A], x, y), n10 = grad(perm[B], x - 1, y);
  const n01 = grad(perm[A + 1], x, y - 1), n11 = grad(perm[B + 1], x - 1, y - 1);
  return lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 0.9;
}
export function fbm2(x, y, oct = 5, lac = 2.03, gain = 0.5) {
  let a = 0.5, f = 1, s = 0;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x * f + i * 17.1, y * f - i * 9.3);
    f *= lac; a *= gain;
  }
  return s;
}

// ---------- GLSL helpers ----------
export const GLSL_NOISE = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm3(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = m * p; a *= 0.5; }
  return s;
}
float fbm5(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = m * p; a *= 0.5; }
  return s;
}
`;

// Fullscreen triangle helper
const fsGeom = new THREE.BufferGeometry();
fsGeom.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
fsGeom.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class FSQuad {
  constructor(material) {
    this.mesh = new THREE.Mesh(fsGeom, material);
    this.mesh.frustumCulled = false;
  }
  get material() { return this.mesh.material; }
  render(renderer, target) {
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, fsCam);
  }
}

export const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// Canvas texture helper
export function canvasTexture(w, h, draw, { srgb = true, repeat = true, mips = true, aniso = 8 } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.anisotropy = aniso;
  return t;
}

// Chain onBeforeCompile hooks (keeps program cache keys distinct)
export function addShaderHook(material, key, fn) {
  const prev = material.userData._hooks || [];
  prev.push({ key, fn });
  material.userData._hooks = prev;
  material.onBeforeCompile = (shader, renderer) => {
    for (const h of material.userData._hooks) h.fn(shader, renderer);
  };
  material.customProgramCacheKey = () => material.userData._hooks.map((h) => h.key).join('|');
  material.needsUpdate = true;
}

// ---------- easings and timelines ----------
export const easeOutBack = (t, s = 1.6) => { t = clamp(t, 0, 1); const u = t - 1; return 1 + u * u * ((s + 1) * u + s); };
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeInOut = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
// frame-rate independent approach to a target; `rate` ~ 3 is calm, ~ 8 is quick
export const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
// Runs callbacks once when a clock passes their time: cues.at(1.5, () => sound.pop()); then cues.run(t) every frame.
export class Cues {
  constructor() { this.list = []; this.last = -Infinity; }
  at(t, fn) { this.list.push({ t, fn }); return this; }
  run(t) {
    if (Number.isFinite(t)) for (const c of this.list) if (c.t > this.last && c.t <= t) c.fn();
    this.last = t;
  }
}
