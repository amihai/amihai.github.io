import * as THREE from 'three';
import { GLSL_NOISE, FSQuad, fsMaterial, clamp, lerp, smoothstep, DEG, get } from './util.js';
import { SKY_GLSL, U } from './materials.js';
import { sun as sunAt, moon as moonAt, dirOf, equatorialMatrix } from './ephemeris.js';

// The winter sky over Brașov: single scattering through Rayleigh, haze and ozone (the ozone is what makes the blue
// hour blue), drawn into a small table by direction that the dome, the fog and the light on the city all share.
const RE = 6360e3, RA = 6420e3, H0 = 600, BR = [5.802e-6, 13.558e-6, 33.1e-6], BM = 3.996e-6 * 2.1, BME = 4.44e-6 * 2.1, BO = [.65e-6, 1.881e-6, .085e-6], HR = 8000, HM = 1200, G = .78;
export const SUN_E = 12;
const LIFT = 17e3, MS = .030, depthV = [0, 0, 0];     // where the second scattering takes its light from, and how much of it

// ---- the same model on the CPU: sun colour, light of the sky on snow
function hitR(y, dy, R) { const b = y * dy, c = y * y - R * R, d = b * b - c; return d < 0 ? -1 : -b + Math.sqrt(d); }
function depth(h, mu, n = 24) {
  const y = RE + h, L = hitR(y, mu, RA), ds = L / n; let r = 0, m = 0, o = 0;
  for (let i = 0; i < n; i++) { const s = (i + .5) * ds, hh = Math.sqrt(y * y + s * s + 2 * y * s * mu) - RE; r += Math.exp(-hh / HR) * ds; m += Math.exp(-hh / HM) * ds; o += Math.max(0, 1 - Math.abs(hh - 25e3) / 15e3) * ds; }
  return [r, m, o];
}
export function sunColor(elev, h = H0) {
  const mu = Math.sin(Math.max(elev, -1.2) * DEG), [r, m, o] = depth(h, Math.max(mu, -.012));
  return BR.map((b, i) => Math.exp(-(b * r + BME * m + BO[i] * o)));
}
function radiance(d, s) {
  const y0 = RE + H0; let L = hitR(y0, d.y, RA); const n = 20, ds = L / n, c = d.x * s.x + d.y * s.y + d.z * s.z;
  const pR = .0596831 * (1 + c * c), g2 = G * G, pM = .1193662 * ((1 - g2) * (1 + c * c)) / ((2 + g2) * Math.pow(1 + g2 - 2 * G * c, 1.5));
  let or = 0, om = 0, oo = 0; const out = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = (i + .5) * ds, px = d.x * t, py = y0 + d.y * t, pz = d.z * t, r = Math.hypot(px, py, pz), h = r - RE; if (h < 0) break;
    const er = Math.exp(-h / HR), em = Math.exp(-h / HM), eo = Math.max(0, 1 - Math.abs(h - 25e3) / 15e3); or += er * ds; om += em * ds; oo += eo * ds;
    const sy = px * s.x + py * s.y + pz * s.z, mu = sy / r, lim = -Math.sqrt(1 - (RE / r) ** 2);
    for (let k = 0; k < 3; k++) depthV[k] = Math.exp(-(BR[k] * or + BME * om + BO[k] * oo));
    if (mu >= lim) { const [lr, lm, lo] = depth(h, mu, 6); for (let k = 0; k < 3; k++) out[k] += depthV[k] * Math.exp(-(BR[k] * lr + BME * lm + BO[k] * lo)) * ds * (BR[k] * er * pR + BM * em * pM); }
    const r2 = r + LIFT, l2 = -Math.sqrt(1 - (RE / r2) ** 2), m2 = Math.max(mu, l2 + .004), v2 = smoothstep(l2 - .055, l2 + .02, mu), [ar, am, ao] = depth(h + LIFT, m2, 6);
    for (let k = 0; k < 3; k++) out[k] += depthV[k] * Math.exp(-(BR[k] * ar + BME * am + BO[k] * ao)) * v2 * ds * (BR[k] * er + BM * em) * MS;
  }
  return out.map((v) => v * SUN_E);
}
// Below the horizon single scattering is no longer enough (what is left of the light has been scattered many times and
// filtered by ozone): there the sky follows measured-looking keys, joined to the model above while the sun sets.
// Each key: zenith, horizon under the sun, horizon opposite, and the pink band above the shadow of the Earth.
const KEYS = [
  [2, [.036, .058, .128], [1.35, .66, .27], [.36, .31, .31], [.40, .30, .30]],
  [-1, [.028, .054, .128], [.78, .335, .135], [.125, .130, .185], [.205, .135, .165]],
  [-4, [.0135, .034, .100], [.265, .118, .072], [.038, .056, .115], [.060, .056, .108]],
  [-7, [.0050, .0145, .050], [.062, .038, .046], [.0125, .0235, .060], [.0150, .0245, .061]],
  [-10, [.0016, .0050, .019], [.0135, .0125, .025], [.0042, .0085, .0245], [.0043, .0085, .0245]],
  [-14, [.0004, .0014, .0060], [.0024, .0036, .0095], [.0014, .0032, .0092], [.0014, .0032, .0092]],
];
export function twilight(e) {
  let i = 0; while (i < KEYS.length - 2 && e < KEYS[i + 1][0]) i++; const a = KEYS[i], b = KEYS[i + 1], t = clamp((e - a[0]) / (b[0] - a[0]), 0, 1);
  return [1, 2, 3, 4].map((k) => a[k].map((v, c) => Math.exp(lerp(Math.log(v), Math.log(b[k][c]), t))));
}
const mixTw = (e) => smoothstep(1.6, -1.4, e);
function skyJS(d, s, e, K) {
  const m = mixTw(e), out = m < 1 ? radiance(d, s) : [0, 0, 0], h = Math.hypot(d.x, d.z) || 1, hs = Math.hypot(s.x, s.z) || 1, c = (d.x * s.x + d.z * s.z) / h / hs, el = Math.asin(clamp(d.y, 0, 1));
  const w = Math.pow(.5 + .5 * c, 2.4), k = Math.exp(-el * lerp(4.2, 5.4, w)), v = Math.exp(-(((el - .16) / .10) ** 2)) * (1 - w);
  const bl = smoothstep(2, 9, e) * (.5 - .5 * c) * Math.exp(-el * 5); out[2] += (Math.max(out[1] * 1.08, out[2]) - out[2]) * bl;
  return out.map((q, i) => q * (1 - m) + m * lerp(lerp(K[0][i], lerp(K[2][i], K[1][i], w), k), K[3][i], v * .75));
}

const LUT_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uElev, uMix, uDeg; uniform vec3 uK[4];
const float RE = 6360e3, RA = 6420e3, LIFT = ${LIFT.toFixed(1)}, MS = ${MS.toFixed(4)}, BM = ${BM.toExponential()}, BME = ${BME.toExponential()}; const vec3 BR = vec3(5.802e-6, 13.558e-6, 33.1e-6), BO = vec3(.65e-6, 1.881e-6, .085e-6);
float hit(float y, float mu, float R) { float b = y * mu, d = b * b - y * y + R * R; return d < 0.0 ? -1.0 : -b + sqrt(d); }
vec3 dens(float h) { return vec3(exp(-h / 8000.0), exp(-h / 1200.0), max(0.0, 1.0 - abs(h - 25e3) / 15e3)); }
vec3 od(float h, float mu) { float y = RE + h, L = hit(y, mu, RA), ds = L / 8.0; vec3 s = vec3(0.0); for (int i = 0; i < 8; i++) { float t = (float(i) + .5) * ds; s += dens(sqrt(y * y + t * t + 2.0 * y * t * mu) - RE) * ds; } return s; }
void main() {
  float x = (vUv.x - .0039) / .9922 * 3.1415927, v = (vUv.y - .0039) / .9922 * 2.0 - 1.0, e = sign(v) * v * v * 1.5707963;
  vec3 d = vec3(sin(x) * cos(e), sin(max(e, 0.0)), cos(x) * cos(e)); d = normalize(d); vec3 s = vec3(0.0, sin(uElev), cos(uElev));
  float y0 = RE + ${H0.toFixed(1)}, L = hit(y0, d.y, RA), c = dot(d, s); const int N = 40; float g = ${G}, g2 = g * g;
  float pR = .0596831 * (1.0 + c * c), pM = .1193662 * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * c, 1.5));
  vec3 o = vec3(0.0), sum = vec3(0.0); float prev = 0.0;
  for (int i = 0; i < N; i++) {
    float f = (float(i) + 1.0) / float(N), t1 = L * f * f, ds = t1 - prev, t = prev + ds * .5; prev = t1;
    vec3 p = vec3(0.0, y0, 0.0) + d * t; float r = length(p), h = max(r - RE, 0.0); vec3 q = dens(h); o += q * ds;
    float mu = dot(p, s) / r, lim = -sqrt(max(1.0 - (RE / r) * (RE / r), 0.0)), vis = smoothstep(lim - .004, lim + .004, mu);
    vec3 Tv = exp(-(BR * o.x + BME * o.y + BO * o.z));
    if (vis > 0.0) { vec3 l = od(h, max(mu, lim)); sum += Tv * exp(-(BR * l.x + BME * l.y + BO * l.z)) * ds * vis * (BR * q.x * pR + BM * q.y * pM); }
    float r2 = r + LIFT, l2 = -sqrt(1.0 - (RE / r2) * (RE / r2)), v2 = smoothstep(l2 - .055, l2 + .02, mu); vec3 m = od(h + LIFT, max(mu, l2 + .004));
    sum += Tv * exp(-(BR * m.x + BME * m.y + BO * m.z)) * v2 * ds * (BR * q.x + BM * q.y) * MS;
  }
  vec3 col = sum * ${SUN_E.toFixed(1)}; float ca = cos(x), w = pow(.5 + .5 * ca, 2.4), el = max(e, 0.0), k = exp(-el * mix(4.2, 5.4, w)), bv = exp(-pow((el - .16) / .10, 2.0)) * (1.0 - w);
  col.b += (max(col.g * 1.08, col.b) - col.b) * smoothstep(2.0, 9.0, uDeg) * (.5 - .5 * ca) * exp(-el * 5.0);
  vec3 tw = mix(mix(uK[0], mix(uK[2], uK[1], w), k), uK[3], bv * .75);
  gl_FragColor = vec4(mix(col, tw, uMix), 1.0);
}`;

const CLOUD_GLSL = /* glsl */ `
uniform float uTimeC, uCover; uniform vec3 uCloudSun, uCloudAmb;
float cden(vec2 p) {
  vec2 q = p * .30 + vec2(uTimeC * .0032, uTimeC * .0012); vec2 w = vec2(fbm3(q * 1.3 + 4.0), fbm3(q * 1.3 + 9.3));
  float n = fbm5(q * 1.25 + (w - .5) * 1.5); return smoothstep(uCover, uCover + .26, n) * (.82 + .30 * fbm3(q * 7.0 + w * 3.0));
}
float cirrus(vec2 p) { vec2 q = p * vec2(.16, .55) + vec2(uTimeC * .002, 7.0); float n = fbm5(q * 1.1 + fbm3(q * .7) * 1.6); return smoothstep(.46, .86, n) * .55; }
vec4 clouds(vec3 d) {
  if (d.y < .012) return vec4(0.0);
  vec2 p = d.xz * (1.55 / (d.y + .045)); float a = cden(p), hi = cirrus(p); vec2 sd = normalize(uSunDir.xz + 1e-5);
  float sh = cden(p + sd * .35) * .6 + cden(p + sd * .9) * .4, c = dot(d, uSunDir);
  float lit = exp(-sh * 1.9) * .9 + .1, ph = .55 + 1.9 * pow(max(c, 0.0), 6.0);
  vec3 low = uCloudSun * lit * ph * (1.0 - .35 * a) + uCloudAmb * (1.0 - .42 * a), high = uCloudSun * (.7 + 1.5 * pow(max(c, 0.0), 5.0)) + uCloudAmb * .9;
  float fade = smoothstep(.012, .11, d.y); float al = clamp(a, 0.0, 1.0) * fade, ah = hi * fade * (1.0 - al);
  return vec4((low * al + high * ah) / max(al + ah, 1e-4), clamp(al + ah, 0.0, 1.0));
}`;

const DOME_VERT = 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }';
const DOME_FRAG = /* glsl */ `
varying vec3 vD; uniform vec3 uMoonDir, uSunCol, uGroundRad; uniform vec3 uFogGlow; uniform float uMoonK, uDisk, uOpacity, uNightK;
${GLSL_NOISE}
${SKY_GLSL}
${CLOUD_GLSL}
void main() {
  vec3 d = normalize(vD); vec3 c = skyAt(vec3(d.x, max(d.y, 0.0), d.z)); vec4 cl = clouds(d);
  float cs = dot(d, uSunDir); c += uSunCol * uDisk * (smoothstep(.999955, .99998, cs) * 260.0 + pow(max(cs, 0.0), 900.0) * .9);
  if (uMoonK > 0.0) {
    float R = .0088, cm = dot(d, uMoonDir), ang = acos(clamp(cm, -1.0, 1.0));
    if (ang < R) {
      vec3 mx = normalize(cross(vec3(0, 1, 0), uMoonDir)), my = cross(uMoonDir, mx); vec2 uv = vec2(dot(d, mx), dot(d, my)) / R; float r2 = dot(uv, uv);
      vec3 n = normalize(mx * uv.x + my * uv.y - uMoonDir * sqrt(max(1.0 - r2, 0.0))); float lit = smoothstep(-.02, .12, dot(n, uSunDir));
      float mar = smoothstep(.40, .62, fbm5(uv * 2.0 + 7.0)); c = c * mix(1.0, 1.0 - .6 * uNightK, smoothstep(1.0, .93, r2)) + vec3(1.0, .96, .88) * (.02 + lit) * (1.0 - .42 * mar) * uMoonK * smoothstep(1.0, .93, r2);
    }
    c += vec3(.62, .70, .9) * uMoonK * (.030 * exp(-ang * 46.0) + .010 * exp(-ang * 9.0));
  }
  c = mix(c, cl.rgb, cl.a * smoothstep(0.0, .05, d.y)); c += uFogGlow * (exp(-max(d.y, 0.0) * 13.0) * .75 + .25 * exp(-max(d.y, 0.0) * 3.0));
  if (d.y < 0.0) c = mix(c, uGroundRad, smoothstep(0.0, -.06, d.y));
  gl_FragColor = vec4(c * uOpacity, 1.0);
}`;

export class Sky {
  constructor(renderer) {
    this.r = renderer;
    this.lut = new THREE.WebGLRenderTarget(128, 128, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.lutQuad = new FSQuad(fsMaterial(LUT_FRAG, { uElev: { value: .3 }, uMix: { value: 0 }, uDeg: { value: 20 }, uK: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) } }));
    U.tSky.value = this.lut.texture;
    this.uni = {
      tSky: U.tSky, uSunDir: U.uSunDir, uSkyGain: U.uSkyGain, uSkyAdd: U.uSkyAdd, uTimeC: { value: 0 }, uCover: { value: .52 }, uCloudSun: { value: new THREE.Color() }, uCloudAmb: { value: new THREE.Color() },
      uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uGroundRad: { value: new THREE.Color() }, uNightK: { value: 0 }, uFogGlow: U.uFogGlow,
    };
    const mk = (disk, moon) => new THREE.ShaderMaterial({ name: 'Sky', uniforms: { ...this.uni, uDisk: { value: disk }, uMoonK: { value: moon }, uOpacity: { value: 1 } }, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, side: THREE.BackSide, depthWrite: false });
    this.material = mk(1, 1); this.envMaterial = mk(0, 0);
    const geo = new THREE.SphereGeometry(1, 48, 32);
    this.mesh = new THREE.Mesh(geo, this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 900;
    this.envScene = new THREE.Scene(); const em = new THREE.Mesh(geo, this.envMaterial); em.frustumCulled = false; this.envScene.add(em);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envRT = null; this.envKey = null;
    this.sunDir = U.uSunDir.value; this.moonDir = this.uni.uMoonDir.value; this.sunCol = new THREE.Color(); this.keyDir = new THREE.Vector3(0, 1, 0); this.keyCol = new THREE.Color(); this.keyE = 0; this.night = 0; this.elev = 20;
    this.eq = new THREE.Matrix4();
  }
  // hour: local time (EET) on 22 December 2026
  set(hour, { cover = .52 } = {}) {
    const s = sunAt(hour), m = moonAt(hour), e = s.elev; this.elev = e; this.sun = s; this.moon = m;
    dirOf(s, this.sunDir); dirOf(m, this.moonDir); equatorialMatrix(hour, this.eq);
    const lu = this.lutQuad.material.uniforms; const K = twilight(e); lu.uElev.value = Math.max(e, -1.4) * DEG; lu.uDeg.value = e; lu.uMix.value = mixTw(e); K.forEach((v, i) => lu.uK.value[i].set(...v)); this.lutQuad.render(this.r, this.lut); this.r.setRenderTarget(null);
    const n = this.night = smoothstep(-3.5, -11, e);
    U.uSkyAdd.value.setRGB(.0016, .0027, .0062).multiplyScalar(smoothstep(-2, -10, e));
    const T = sunColor(e), vis = clamp((e + .55) / 1.1, 0, 1); this.sunCol.setRGB(T[0], T[1], T[2]); this.uni.uSunCol.value.copy(this.sunCol).multiplyScalar(vis * SUN_E * .5);
    // light of the sky on level ground, from a few directions of the same model
    const E = [0, 0, 0], add = U.uSkyAdd.value, dir = { x: 0, y: 0, z: 0 }, sd = this.sunDir; let w = 0;
    for (const el of [6, 22, 45, 75]) for (let a = 0; a < 6; a++) { const az = a / 6 * 6.283 + .4, ce = Math.cos(el * DEG); dir.x = Math.cos(az) * ce; dir.y = Math.sin(el * DEG); dir.z = Math.sin(az) * ce; const k = ce * dir.y, r = skyJS(dir, sd, e, K); w += k; for (let i = 0; i < 3; i++) E[i] += r[i] * k; }
    this.skyE = E.map((v, i) => v / w * Math.PI + [add.r, add.g, add.b][i] * Math.PI);
    const direct = SUN_E * Math.max(sd.y, 0) * vis, al = .62; this.uni.uGroundRad.value.setRGB(...[0, 1, 2].map((i) => al / Math.PI * (T[i] * direct * .55 + this.skyE[i])));
    // clouds: still in the sun when the streets no longer are
    const Tc = sunColor(e + 1.8, 3800), cv = smoothstep(-3.6, .8, e); this.uni.uCloudSun.value.setRGB(Tc[0] * .92 + .06, Tc[1] * .92 + .05, Tc[2] * .92 + .06).multiplyScalar(cv * SUN_E * lerp(.022, .085, smoothstep(0, 9, e)));
    this.uni.uCloudAmb.value.setRGB(...this.skyE).multiplyScalar(.27); this.uni.uCover.value = cover; this.uni.uNightK.value = n;
    this.material.uniforms.uMoonK.value = smoothstep(-1, 3, m.elev) * lerp(.35, 1.5, smoothstep(0, -8, e)) * smoothstep(6, -2, e + 0) + smoothstep(-1, 3, m.elev) * .12;
    // the key light: the sun, then the moon
    const moonE = .055 * m.phase * smoothstep(-5, -10, e) * smoothstep(0, 8, m.elev);
    if (e > -1.2 && moonE < .01) { this.keyDir.copy(sd); if (this.keyDir.y < .012) this.keyDir.setY(.012).normalize(); this.keyCol.copy(this.sunCol); this.keyE = SUN_E * vis; }
    else { this.keyDir.copy(this.moonDir); this.keyCol.setRGB(.62, .75, 1); this.keyE = moonE; }
    return this;
  }
  update(time) { this.uni.uTimeC.value = time; this.mesh.visible = this.material.uniforms.uOpacity.value > 0; }
  environment(key) {
    if (this.envKey === key && this.envRT) return this.envRT.texture;
    this.envKey = key; const old = this.envRT; this.envRT = this.pmrem.fromScene(this.envScene, 0, .1, 10); old?.dispose(); return this.envRT.texture;
  }
}

// The real stars (Yale Bright Star Catalogue), turned to the hour.
export class Stars {
  async load() {
    const a = JSON.parse(await (await get('assets/data/stars.json')).text()), n = a.length / 4, p = new Float32Array(n * 3), q = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const ra = a[i * 4] / 100 * DEG, de = a[i * 4 + 1] / 100 * DEG, v = a[i * 4 + 2] / 100, bv = a[i * 4 + 3] / 100;
      p[i * 3] = Math.cos(de) * Math.cos(ra); p[i * 3 + 1] = Math.cos(de) * Math.sin(ra); p[i * 3 + 2] = Math.sin(de);
      const warm = clamp((bv + .2) / 1.6, 0, 1); q[i * 4] = lerp(.72, 1.0, Math.min(1, warm * 2)); q[i * 4 + 1] = lerp(.84, .86, warm); q[i * 4 + 2] = lerp(1.1, .55, warm); q[i * 4 + 3] = v;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('star', new THREE.BufferAttribute(q, 4));
    this.uniforms = { uEq: { value: new THREE.Matrix4() }, uK: { value: 0 }, uPx: { value: 1 }, uTime: U.uTime, uTimeC: { value: 0 }, uCover: { value: .5 }, uCloudSun: { value: new THREE.Color() }, uCloudAmb: { value: new THREE.Color() }, tSky: U.tSky, uSunDir: U.uSunDir, uSkyGain: U.uSkyGain, uSkyAdd: U.uSkyAdd };
    this.mesh = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute vec4 star; uniform mat4 uEq; uniform float uK, uPx, uTime; varying vec3 vC; ${GLSL_NOISE} uniform vec3 uSunDir; ${CLOUD_GLSL}
        void main() { vec3 d = mat3(uEq) * position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0); gl_Position = p.xyww;
          float m = star.w, b = pow(2.0, (2.2 - m) * .92), tw = 1.0 + .35 * sin(uTime * (3.0 + fract(position.x * 91.0) * 5.0) + position.y * 80.0) * smoothstep(.7, .05, d.y);
          float ext = smoothstep(.0, .24, d.y) * (1.0 - clouds(d).a); vC = star.rgb * b * tw * ext * uK; gl_PointSize = uPx * clamp(1.5 + (2.6 - m) * .62, 1.3, 4.6); if (uK * ext < .003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
      fragmentShader: 'varying vec3 vC; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); gl_FragColor = vec4(vC * exp(-r * 3.2) * smoothstep(1.0, .6, r), 0.0); }',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 910; return this;
  }
  update(sky, time, k = 1) {
    const u = this.uniforms; u.uEq.value.copy(sky.eq); u.uK.value = k * smoothstep(-5, -11.5, sky.elev) * .085; u.uTimeC.value = time; u.uCover.value = sky.uni.uCover.value; this.mesh.visible = u.uK.value > 0;
  }
}
