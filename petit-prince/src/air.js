import * as THREE from 'three';
import { FSQuad, FS_VERT } from '@engine/core/util.js';

// The air of the planet, computed from physics: light scattered by molecules, haze and ozone, several times over
// (after S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", 2020). It gives the blue of
// noon, the gold and red of a low sun and the long blue hour after it, all from one number: how high the light stands.
//
//   trans  colour and strength of sunlight that has crossed the air       multi  light scattered more than once
//   sun, earth  the whole sky as seen from the ground, for each light     amb    what that sky gives to surfaces facing each way
// Lengths in here are kilometres on a planet as large as the Earth: our little planet borrows a grown-up sky.

const COMMON = /* glsl */ `
#define AIR_PI 3.14159265359
const float RG = 6360.0, RT = 6460.0;
const vec3 B_RAY = vec3(5.802, 13.558, 33.1) * 1e-3, B_OZO = vec3(0.650, 1.881, 0.085) * 1e-3 * 1.25;
const float B_MIE = 3.996e-3 * 0.85, A_MIE = 4.40e-3 * 0.4;
float airHit(vec3 o, vec3 d, float r) {            // distance to a sphere from inside or outside, -1 when missed
  float b = dot(o, d), c = dot(o, o) - r * r, q = b * b - c;
  if (q < 0.0) return -1.0;
  q = sqrt(q);
  return -b - q > 0.0 ? -b - q : (-b + q > 0.0 ? -b + q : -1.0);
}
void airAt(float h, out vec3 ray, out float mie, out vec3 ext) {
  float a = exp(-h / 8.0), b = exp(-h / 1.2), o = max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  ray = B_RAY * a; mie = B_MIE * b;
  ext = ray + (B_MIE + A_MIE) * b + B_OZO * o;
}
vec2 transUV(float r, float mu) {
  float H = sqrt(RT * RT - RG * RG), rho = sqrt(max(r * r - RG * RG, 0.0));
  float d = max(0.0, -r * mu + sqrt(max(r * r * (mu * mu - 1.0) + RT * RT, 0.0)));
  return vec2((d - (RT - r)) / (rho + H - (RT - r)), rho / H);
}
float phaseR(float c) { return 0.0596831 * (1.0 + c * c); }
float phaseM(float c) { const float g = 0.8; float k = 0.1193662 * (1.0 - g * g) / (2.0 + g * g); return k * (1.0 + c * c) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5); }
`;

const TRANS = /* glsl */ `
varying vec2 vUv;
${COMMON}
void main() {
  float H = sqrt(RT * RT - RG * RG), rho = H * vUv.y, r = sqrt(rho * rho + RG * RG), lo = RT - r, hi = rho + H, d = lo + vUv.x * (hi - lo);
  float mu = d < 1e-4 ? 1.0 : clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
  vec3 o = vec3(0.0, r, 0.0), v = vec3(sqrt(1.0 - mu * mu), mu, 0.0), od = vec3(0.0), ray, ext; float mie;
  for (int i = 0; i < 64; i++) { float t = (float(i) + 0.5) / 64.0 * d; airAt(length(o + v * t) - RG, ray, mie, ext); od += ext * d / 64.0; }
  gl_FragColor = vec4(exp(-od), 1.0);
}`;

const SUN_AT = /* glsl */ `
uniform sampler2D tTrans, tMulti;
vec3 sunAt(vec3 p, vec3 s) {                        // sunlight that arrives at p; the edge of the ground is a little soft
  float r = length(p), mu = dot(p, s) / r, dip = -sqrt(max(1.0 - RG * RG / (r * r), 0.0));
  return texture2D(tTrans, transUV(r, max(mu, dip + 0.002))).rgb * smoothstep(dip - 0.004, dip + 0.004, mu);
}
`;

const MULTI = /* glsl */ `
varying vec2 vUv;
${COMMON}
${SUN_AT}
void main() {
  float mu = clamp((vUv.x * 32.0 - 0.5) / 31.0 * 2.0 - 1.0, -1.0, 1.0), r = RG + 0.005 + clamp((vUv.y * 32.0 - 0.5) / 31.0, 0.0, 1.0) * (RT - RG - 0.01);
  vec3 o = vec3(0.0, r, 0.0), s = vec3(sqrt(1.0 - mu * mu), mu, 0.0), L = vec3(0.0), F = vec3(0.0), ray, ext; float mie;
  for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) {
    float c = 1.0 - 2.0 * (float(i) + 0.5) / 8.0, a = 2.0 * AIR_PI * (float(j) + 0.5) / 8.0, q = sqrt(1.0 - c * c);
    vec3 v = vec3(q * cos(a), c, q * sin(a)), T = vec3(1.0);
    float tg = airHit(o, v, RG), tm = tg > 0.0 ? tg : airHit(o, v, RT), dt = tm / 20.0;
    for (int k = 0; k < 20; k++) {
      vec3 p = o + v * (float(k) + 0.5) * dt; airAt(length(p) - RG, ray, mie, ext);
      vec3 S = ray + mie, tr = exp(-ext * dt), w = (1.0 - tr) / max(ext, 1e-7);
      L += T * S * sunAt(p, s) * w * 0.0795775; F += T * S * w; T *= tr;
    }
    if (tg > 0.0) { vec3 p = normalize(o + v * tg) * (RG + 0.01); L += T * sunAt(p, s) * max(dot(normalize(p), s), 0.0) * vec3(0.10, 0.12, 0.07) / AIR_PI; }
  }
  L /= 64.0; F /= 64.0;
  gl_FragColor = vec4(L / (1.0 - F), 1.0);
}`;

const LOOK_FN = /* glsl */ `
vec3 multiAt(float h, float mu) { return texture2D(tMulti, vec2((mu * 0.5 + 0.5) * 31.0 / 32.0 + 0.5 / 32.0, clamp(h / (RT - RG), 0.0, 1.0) * 31.0 / 32.0 + 0.5 / 32.0)).rgb; }
// radiance from direction v (y up) under a light from s, for light of strength 1 outside the air
vec3 airLook(vec3 v, vec3 s, int N) {
  vec3 o = vec3(0.0, RG + 0.25, 0.0), L = vec3(0.0), T = vec3(1.0), ray, ext; float mie, c = dot(v, s), pr = phaseR(c), pm = phaseM(c);
  float tm = airHit(o, v, RT), last = 0.0;
  for (int i = 0; i < N; i++) {
    float f = (float(i) + 1.0) / float(N), t = tm * f * f, dt = t - last; vec3 p = o + v * mix(last, t, 0.5); last = t;
    float r = length(p); airAt(r - RG, ray, mie, ext);
    vec3 S = sunAt(p, s) * (ray * pr + mie * pm) + (ray + mie) * multiAt(r - RG, dot(p, s) / r), tr = exp(-ext * dt);
    L += T * S * (1.0 - tr) / max(ext, vec3(1e-7)); T *= tr;
  }
  return L;
}
`;

// the map of the sky: across = angle from the light (finer near it), up = height above the horizon (finer near it)
const LOOK = /* glsl */ `
varying vec2 vUv;
uniform float uElev;
uniform vec2 uSize;
${COMMON}
${SUN_AT}
${LOOK_FN}
void main() {
  vec2 q = clamp((vUv * uSize - 0.5) / (uSize - 1.0), 0.0, 1.0);
  float a = AIR_PI * q.x * q.x, e = 0.5 * AIR_PI * q.y * q.y;
  vec3 v = vec3(cos(e) * cos(a), sin(e), cos(e) * sin(a)), s = vec3(cos(uElev), sin(uElev), 0.0);
  gl_FragColor = vec4(airLook(v, s, 40), 1.0);
}`;

// light that reaches a surface facing up, down, toward the light, away from it, sideways (columns), for every height of the
// light from -20 to 90 degrees (rows); divided by pi, so that times the colour of the surface it is what one sees
const AMB = /* glsl */ `
varying vec2 vUv;
${COMMON}
${SUN_AT}
${LOOK_FN}
void main() {
  float el = (vUv.y * 111.0 - 0.5 - 20.0) * AIR_PI / 180.0; int c = int(vUv.x * 6.0);
  vec3 s = vec3(cos(el), sin(el), 0.0), up = vec3(0.0), n = c == 0 ? vec3(0, 1, 0) : c == 1 ? vec3(0, -1, 0) : c == 2 ? vec3(1, 0, 0) : c == 3 ? vec3(-1, 0, 0) : vec3(0, 0, 1), E = vec3(0.0), zen = vec3(0.0);
  for (int i = 0; i < 12; i++) for (int j = 0; j < 24; j++) {
    float y = (float(i) + 0.5) / 12.0, a = 2.0 * AIR_PI * (float(j) + 0.5) / 24.0, q = sqrt(1.0 - y * y); vec3 v = vec3(q * cos(a), y, q * sin(a)), L = min(airLook(v, s, 14), vec3(0.6)) * (2.0 * AIR_PI / 288.0);
    E += L * max(dot(v, n), 0.0); up += L * y; zen += L;
  }
  vec3 direct = texture2D(tTrans, transUV(RG + 0.25, max(sin(el), 0.0))).rgb * max(sin(el), 0.0) * smoothstep(-0.01, 0.01, sin(el));
  // the other half of the world is lit meadow
  vec3 ground = (up + direct) * vec3(0.105, 0.115, 0.055);
  E += ground * (c == 1 ? 1.0 : c == 0 ? 0.0 : 0.5);
  gl_FragColor = vec4(c == 5 ? zen / (2.0 * AIR_PI) : E / AIR_PI, 1.0);
}`;

const target = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
const pass = (fragmentShader, uniforms = {}) => new FSQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: FS_VERT, fragmentShader, depthTest: false, depthWrite: false }));

export class Air {
  constructor(renderer) {
    this.r = renderer;
    this.trans = target(256, 64); this.multi = target(32, 32); this.amb = target(6, 111);
    this.sun = target(192, 128); this.earth = target(96, 64);
    const t = { tTrans: { value: this.trans.texture }, tMulti: { value: this.multi.texture } };
    this.lookQ = pass(LOOK, { ...t, uElev: { value: 0 }, uSize: { value: new THREE.Vector2() } });
    pass(TRANS).render(renderer, this.trans);
    pass(MULTI, t).render(renderer, this.multi);
    pass(AMB, t).render(renderer, this.amb);
    renderer.setRenderTarget(null);
    this.last = [99, 99];
  }
  // sunlight that is left at the ground when the sun stands at the height e (radians): the same integral as TRANS, on the CPU
  static sunColor(e) {
    const RG = 6360, RT = 6460, o = RG + 0.25, mu = Math.sin(Math.max(e, 0.001)), d = -o * mu + Math.sqrt(o * o * (mu * mu - 1) + RT * RT), od = [0, 0, 0];
    const K = [[5.802e-3, 0.8125e-3], [13.558e-3, 2.351e-3], [33.1e-3, 0.106e-3]];
    for (let i = 0; i < 48; i++) {
      const t = ((i + 0.5) / 48) * d, h = Math.sqrt(o * o + t * t + 2 * o * mu * t) - RG, a = Math.exp(-h / 8), b = Math.exp(-h / 1.2), z = Math.max(0, 1 - Math.abs(h - 25) / 15);
      K.forEach(([r, q], c) => { od[c] += ((r * a + 5.1566e-3 * b + q * z) * d) / 48; });
    }
    return od.map((v) => Math.exp(-v));
  }
  // heights of the two lights above the horizon, in radians
  update(sun, earth) {
    const u = this.lookQ.material.uniforms, draw = (e, t) => { u.uElev.value = e; u.uSize.value.set(t.width, t.height); this.lookQ.render(this.r, t); };
    if (Math.abs(sun - this.last[0]) > 2e-4) { draw(sun, this.sun); this.last[0] = sun; }
    if (Math.abs(earth - this.last[1]) > 1e-3) { draw(earth, this.earth); this.last[1] = earth; }
  }
}

// ---------- for every shader that wants to know about the air ----------
// skyLook(direction) is the colour of the clear sky as seen from the camera. Uniforms: see Light in light.js.
// Our horizon lies lower than on a big planet (the ground falls away), so heights are stretched: the haze of the horizon
// sits on the edge of the little planet, and the sun sets there too.
export const SKY_GLSL = /* glsl */ `
uniform sampler2D ppSunSky, ppEarthSky, ppTrans, ppAmb, ppShade;
uniform vec3 ppUp, ppSun, ppEarth, ppSunE, ppEarthE;
uniform float ppDip;
float ppRise(float e, float dip) { return (e + dip) * 1.5707963 / (1.5707963 + dip); }
float ppElev(float mu, float dip) { return ppRise(asin(clamp(mu, -1.0, 1.0)), dip); }
vec3 ppMap(sampler2D m, vec3 d, vec3 L, float e) {
  vec3 a = d - ppUp * dot(d, ppUp), b = L - ppUp * dot(L, ppUp);
  float c = dot(a, b) / max(sqrt(dot(a, a) * dot(b, b)), 1e-6);
  vec2 s = vec2(textureSize(m, 0)), uv = vec2(sqrt(acos(clamp(c, -1.0, 1.0)) / 3.14159265), sqrt(clamp(e, 0.0, 1.5707) / 1.5707963));
  return texture2D(m, (uv * (s - 1.0) + 0.5) / s).rgb;
}
const vec3 PP_STARLIGHT = vec3(0.00004, 0.00007, 0.00017);
vec3 skyLook(vec3 d) {
  float e = ppElev(dot(d, ppUp), ppDip);
  return ppMap(ppSunSky, d, ppSun, e) * ppSunE + ppMap(ppEarthSky, d, ppEarth, e) * ppEarthE * 0.19 + PP_STARLIGHT;
}
vec2 ppTransUV(float mu) {
  const float RG = 6360.0, RT = 6460.0, r = 6360.25;
  float H = sqrt(RT * RT - RG * RG), rho = sqrt(r * r - RG * RG), d = max(0.0, -r * mu + sqrt(max(r * r * (mu * mu - 1.0) + RT * RT, 0.0)));
  return vec2((d - (RT - r)) / (rho + H - (RT - r)), rho / H);
}
// what is left of light from space that comes in at the height e
vec3 ppThrough(float e) { return texture2D(ppTrans, ppTransUV(sin(max(e, 0.0)))).rgb; }
`;
