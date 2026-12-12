import * as THREE from 'three';
import { GLSL_NOISE, FSQuad, FS_VERT, mulberry32, smoothstep } from './util.js';
import { HMAP, sampleHeightData } from './terrain.js';

const NW = 16;
const NR = 56;

function makeWaves(seed = 7) {
  const rnd = mulberry32(seed);
  const waves = [];
  let lam = 46;
  for (let i = 0; i < NW; i++) {
    const a = 0.14 + (rnd() * 2 - 1) * (i < 3 ? 0.3 : 0.95);
    const k = (2 * Math.PI) / lam;
    const steep = (0.035 + (0.045 * i) / (NW - 1)) * 0.62;
    waves.push({
      dx: Math.sin(a), dz: Math.cos(a), k,
      A: (steep / k) * (0.75 + 0.5 * rnd()),
      omega: Math.sqrt(9.81 * k),
      phase: rnd() * Math.PI * 2,
      lambda: lam,
    });
    lam *= 0.79;
  }
  const Q = 0.62;
  for (const w of waves) w.q = Q / (w.k * w.A * NW);
  return waves;
}

function makeRipples(seed = 3, tile = 5.0) {
  const rnd = mulberry32(seed);
  const comps = [];
  const windA = 0.14;
  let tries = 0;
  while (comps.length < NR && tries < 50000) {
    tries++;
    const nx = Math.round((rnd() * 2 - 1) * 34), ny = Math.round((rnd() * 2 - 1) * 34);
    const n = Math.hypot(nx, ny);
    if (n < 2.5 || n > 34) continue;
    const ang = Math.atan2(nx, ny);
    let da = Math.abs(ang - windA);
    da = Math.min(da, 2 * Math.PI - da);
    const spread = Math.pow(Math.max(Math.cos(da * 0.62), 0), 2.0);
    if (rnd() > spread + 0.06) continue;
    if (comps.some((c) => c.nx === nx && c.ny === ny)) continue;
    const k = (2 * Math.PI * n) / tile;
    const slope = 0.03 * Math.pow(n / 3, -0.3) * (0.6 + 0.8 * rnd());
    comps.push(new THREE.Vector4(nx, ny, slope / k, rnd() * Math.PI * 2));
  }
  return comps;
}

function radialGrid(seg = 256, rings = 300, r0 = 0.7, rMax = 9000) {
  const growth = Math.pow(rMax / r0, 1 / (rings - 1));
  const pos = [0, 0, 0];
  for (let i = 0; i < rings; i++) {
    const r = r0 * Math.pow(growth, i);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    }
  }
  const idx = [];
  for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
  for (let i = 0; i < rings - 1; i++) {
    const a0 = 1 + i * seg, b0 = 1 + (i + 1) * seg;
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      idx.push(a0 + j, a0 + j1, b0 + j);
      idx.push(a0 + j1, b0 + j1, b0 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// ---------- GLSL ----------
const SHARED = /* glsl */ `
#define NW ${NW}
#define PI 3.14159265
uniform float uTime;
uniform vec4 uWaveA[NW];
uniform vec4 uWaveB[NW];
uniform sampler2D uHeightTex;
uniform vec4 uHeightRect;
uniform vec4 uShore;
${GLSL_NOISE}
vec4 terrainAt(vec2 xz) {
  vec2 uv = (xz - uHeightRect.xy) * uHeightRect.zw;
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec4(-30.0, -400.0, 200.0, 0.0);
  return textureLod(uHeightTex, uv, 0.0);
}
float shapeFn(float th, float sharp, float front) {
  float u = th < 1.0 - front ? 0.5 * th / (1.0 - front) : 0.5 + 0.5 * (th - (1.0 - front)) / front;
  float c = 0.5 + 0.5 * cos(2.0 * PI * u);
  return pow(max(c, 0.0), sharp);
}
// ---- shore waves: two swell trains arriving at slightly different angles ----
// uShore: x = period A (s), y = base amplitude (m), z = period B (s), w = amplitude ratio of B
struct Train { float th; float ph; float A; float sharp; float front; float mean; float brk; float R; float amp; };
Train shoreTrain(vec2 xz, vec4 terr, float T, float kx, float ampK, float idx) {
  Train w;
  float D = -terr.x;
  float wig = 0.17 * (vnoise(vec2(xz.x * 0.027 + idx * 13.1, 2.3 + idx)) - 0.5) + 0.05 * sin(xz.x * 0.083 + idx * 2.0);
  w.ph = (uTime + terr.z) / T + xz.x * kx + wig;
  w.th = fract(w.ph);
  // every crest gets its own along-shore height profile (continuous in phase -> no popping)
  float prof = 0.35 + 1.3 * vnoise(vec2(xz.x * 0.032 + idx * 31.7, w.ph * 0.8 + idx * 5.0));
  float group = 0.72 + 0.28 * sin(w.ph * 2.0 * PI / 4.7 + idx * 1.7);
  w.amp = group * prof;
  float H0 = uShore.y * ampK * w.amp * terr.w;
  float shoal = pow(clamp(6.0 / max(D, 0.25), 1.0, 2.0), 0.3);
  float A = H0 * shoal * (1.0 - smoothstep(6.0, 16.0, D));
  float Db = 0.5 + 2.6 * H0 * shoal;            // higher sections break further out
  w.brk = 1.0 - smoothstep(Db * 0.75, Db * 1.25, D);
  w.A = mix(A, min(A, 0.36 * max(D, 0.0) + 0.04), w.brk);
  w.sharp = mix(1.3, 3.2, smoothstep(5.0, 1.2, D));
  w.front = mix(0.42, 0.13, smoothstep(5.0, 1.0, D));
  w.mean = inversesqrt(PI * (w.sharp + 0.25));
  w.R = (0.08 + 0.22 * w.amp * ampK) * terr.w;
  return w;
}
float swashLevel(float th, float R, float beach) {
  float Smin = -0.07 * beach;
  float rise = 0.07;
  if (th < rise) return mix(Smin, R, smoothstep(0.0, rise, th));
  return Smin + (R - Smin) * exp(-(th - rise) * 3.0) * (1.0 - smoothstep(0.8, 1.0, th));
}
struct Shore { Train a; Train b; float w; float eta; float h; };
Shore shoreAt(vec2 xz, vec4 terr) {
  Shore s;
  float D = -terr.x;
  s.a = shoreTrain(xz, terr, uShore.x, 0.0042, 1.0, 0.0);
  s.b = shoreTrain(xz, terr, uShore.z, -0.0031, uShore.w, 1.0);
  s.w = smoothstep(0.7, -0.05, D);
  s.eta = s.a.A * (shapeFn(s.a.th, s.a.sharp, s.a.front) - s.a.mean) + s.b.A * (shapeFn(s.b.th, s.b.sharp, s.b.front) - s.b.mean);
  float sw = max(swashLevel(s.a.th, s.a.R, terr.w), swashLevel(s.b.th, s.b.R, terr.w));
  s.h = mix(s.eta, sw, s.w);
  return s;
}
bool hasShore(vec4 terr) { return terr.w > 0.001 && terr.x > -16.0; }
float shoreHeight(vec2 xz) {
  vec4 terr = terrainAt(xz);
  return hasShore(terr) ? shoreAt(xz, terr).h : 0.0;
}

// ---- splash rings (jumps, swimming strokes) ----
#define NSPL 8
uniform vec4 uSplash[NSPL];
float splashField(vec2 xz, out vec2 grad, out float foamS) {
  float h = 0.0;
  grad = vec2(0.0);
  foamS = 0.0;
  for (int i = 0; i < NSPL; i++) {
    vec4 s = uSplash[i];
    float age = uTime - s.z;
    if (s.w <= 0.0 || age < 0.0 || age > 7.0) continue;
    vec2 d = xz - s.xy;
    float r = length(d) + 1e-4;
    float front = age * (0.9 + 0.5 * s.w);
    float wd = 0.3 + age * 0.3;
    float env = exp(-pow((r - front) / wd, 2.0)) * s.w * exp(-age * 0.5) / (1.0 + r * 0.5);
    float k = 8.0;
    float ph = k * (r - age * 1.7);
    h += env * 0.05 * sin(ph);
    grad += (d / r) * env * 0.05 * k * cos(ph);
    foamS += s.w * (1.0 - smoothstep(0.0, 0.35 + age * 0.45 * s.w, r)) * exp(-age * 0.7) * 1.4 + env * 0.35;
  }
  return h;
}
`;

const VERT = /* glsl */ `
${SHARED}
uniform vec3 uGridCenter;
varying vec3 vWorld;
varying vec2 vXZ;
varying float vViewZ;
varying float vCrest;
void main() {
  vec2 xz = position.xz + uGridCenter.xz;
  float dist = length(position.xz);
  vec4 terr = terrainAt(xz);
  float D = -terr.x;
  vec3 disp = vec3(0.0);
  for (int i = 0; i < NW; i++) {
    vec4 A = uWaveA[i];
    vec4 B = uWaveB[i];
    float lam = B.w;
    float a = A.w * (1.0 - smoothstep(lam * 8.0, lam * 20.0, dist)) * smoothstep(0.04 * lam, 0.4 * lam, D);
    float th = A.z * dot(A.xy, xz) - B.x * uTime + B.y;
    disp.y += a * sin(th);
    disp.xz += B.z * a * A.xy * cos(th);
  }
  float sh = 0.0, eta = 0.0, sw = 0.0;
  if (hasShore(terr)) {
    Shore s = shoreAt(xz, terr);
    sh = s.h; eta = s.eta; sw = s.w;
  }
  vec2 sg; float sf;
  sh += splashField(xz, sg, sf);
  disp.xz *= smoothstep(0.0, 2.0, D);
  vec3 wp = vec3(xz.x + disp.x, disp.y + sh, xz.y + disp.z);
  vCrest = clamp((disp.y + eta * (1.0 - sw)) / 0.35, -1.0, 1.0);
  vWorld = wp;
  vXZ = xz;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  vViewZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
${SHARED}
uniform sampler2D uRefrTex;
uniform sampler2D uReflTex;
uniform sampler2D uRipple;
uniform sampler2D uFoamTex;
uniform mat4 uReflMatrix;
uniform vec4 uScreen;
uniform float uRipTile;
uniform float uPixelAngle;
uniform vec3 uScatter;
uniform vec3 uSkyAmb;
uniform vec4 uPierWalk;
uniform vec4 uPierHead;
uniform float uDeckY;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
varying vec3 vWorld;
varying vec2 vXZ;
varying float vViewZ;
varying float vCrest;
APPARS

float linDepth(float d) {
  float n = uScreen.z, f = uScreen.w;
  float z = d * 2.0 - 1.0;
  return 2.0 * n * f / (f + n - z * (f - n));
}
float pierShadow(vec3 P, vec3 L) {
  if (L.y < 0.01) return 1.0;
  float t = (uDeckY - P.y) / L.y;
  if (t < 0.0) return 1.0;
  vec2 q = P.xz + L.xz * t;
  float inWalk = step(abs(q.x - uPierWalk.x), uPierWalk.y) * step(uPierWalk.z, q.y) * step(q.y, uPierWalk.w);
  float inHead = step(uPierHead.x, q.x) * step(q.x, uPierHead.y) * step(uPierHead.z, q.y) * step(q.y, uPierHead.w);
  return 1.0 - max(inWalk, inHead) * 0.88;
}

void main() {
  vec3 P = vWorld;
  vec3 toCam = cameraPosition - P;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 xz = vXZ;
  vec4 terr = terrainAt(xz);
  float D = -terr.x;
  float footprint = dist * uPixelAngle / max(V.y, 0.06);

  // ---- analytic Gerstner slopes ----
  float sx = 0.0, sz = 0.0, jxx = 0.0, jzz = 0.0, jxz = 0.0, lostVar = 0.0;
  for (int i = 0; i < NW; i++) {
    vec4 A = uWaveA[i];
    vec4 B = uWaveB[i];
    float lam = B.w;
    float dep = smoothstep(0.04 * lam, 0.4 * lam, D);
    float fade = smoothstep(1.5, 5.0, lam / footprint);
    float a = A.w * dep;
    float th = A.z * dot(A.xy, xz) - B.x * uTime + B.y;
    float s = sin(th), c = cos(th);
    float ka = A.z * a;
    sx += A.x * ka * c * fade;
    sz += A.y * ka * c * fade;
    float qk = B.z * ka * s * fade;
    jxx += qk * A.x * A.x;
    jzz += qk * A.y * A.y;
    jxz += qk * A.x * A.y;
    lostVar += ka * ka * 0.5 * (1.0 - fade);
  }

  // ---- shore waves ----
  vec2 gShore = vec2(0.0);
  float brkF = 0.0, swF = 0.0, swW = 0.0;
  if (hasShore(terr)) {
    Shore sp = shoreAt(xz, terr);
    const float e = 0.12;
    gShore = vec2(shoreHeight(xz + vec2(e, 0.0)) - sp.h, shoreHeight(xz + vec2(0.0, e)) - sp.h) / e;
    float tA = sp.a.th, tB = sp.b.th;
    brkF = sp.a.brk * (exp(-tA * 6.0) * 0.95 + exp(-tA * 2.6) * 0.38 + smoothstep(0.93, 1.0, tA) * 0.6) * min(sp.a.amp, 1.3)
         + sp.b.brk * (exp(-tB * 6.0) * 0.95 + exp(-tB * 2.6) * 0.38 + smoothstep(0.93, 1.0, tB) * 0.6) * min(sp.b.amp, 1.3) * 0.8;
    swF = sp.w * max(exp(-tA * 3.2), exp(-tB * 3.2) * 0.8) * 0.85;
    brkF *= terr.w; swF *= terr.w;
    swW = sp.w;
  }
  vec2 gSpl; float foamSpl;
  splashField(xz, gSpl, foamSpl);
  gShore += gSpl;

  // ---- small ripples (GPU-animated dispersive texture) ----
  vec4 r1 = texture2D(uRipple, xz / uRipTile);
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  vec4 r2 = texture2D(uRipple, rot * xz / (uRipTile * 2.7) + vec2(0.31, 0.77));
  float ripAmt = mix(1.0, 0.45, swW);
  vec2 sRip = (r1.xy + r2.xy * 0.55) * ripAmt;
  float varRip = (max(r1.z - dot(r1.xy, r1.xy), 0.0) + 0.3 * max(r2.z - dot(r2.xy, r2.xy), 0.0)) * ripAmt;

  vec2 macro = vec2(sx, sz) / max(1.0 - jxx - jzz, 0.25) + gShore;
  vec2 slope = macro + sRip;
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 Nm = normalize(vec3(-macro.x, 1.0, -macro.y));
  float alpha = clamp(sqrt(0.0012 + varRip + lostVar), 0.035, 0.55);

  // ---- refraction & thickness ----
  vec2 suv = gl_FragCoord.xy * uScreen.xy;
  vec3 Nv = (viewMatrix * vec4(N - vec3(0.0, 1.0, 0.0), 0.0)).xyz;
  float ratio = dist / max(vViewZ, 1e-3);
  vec4 sc0 = texture2D(uRefrTex, suv);
  float sceneZ0 = linDepth(sc0.a);
  float path0 = max(sceneZ0 - vViewZ, 0.0) * ratio;
  vec2 off = Nv.xy * 0.045 * clamp(path0, 0.0, 1.5) / (1.0 + dist * 0.03);
  vec4 sc = texture2D(uRefrTex, suv + off);
  float sceneZ = linDepth(sc.a);
  if (sceneZ < vViewZ) { sc = sc0; sceneZ = sceneZ0; }
  float path = max(sceneZ - vViewZ, 0.0) * ratio;
  // contact foam: seen from right above the water (swimming) a grazing view would stretch it into bands
  float vthick = path0 * max(V.y, mix(0.3, 0.02, smoothstep(0.3, 1.2, cameraPosition.y - P.y)));

  vec3 L = apSunDir;
  float shadow = pierShadow(P, L);
  vec3 sunL = apSunColor;
  vec3 sigma = apAbsorb + vec3(0.02, 0.026, 0.032);
  vec3 Tr = exp(-sigma * path);
  vec3 inscatter = uScatter * (uSkyAmb + sunL * max(L.y, 0.0) * 0.3 * shadow);
  vec3 under = sc.rgb * Tr + inscatter * (1.0 - Tr);

  // ---- reflection ----
  float NdotV = max(dot(N, V), 0.001);
  float Fmax = max(1.0 - alpha * 1.6, 0.35);
  float F = 0.02 + (Fmax - 0.02) * pow(1.0 - NdotV, 5.0);
  vec4 rc = uReflMatrix * vec4(P.x, 0.0, P.z, 1.0);
  vec2 ruv = rc.xy / rc.w + Nv.xy * vec2(0.022, 0.04) / (1.0 + dist * 0.015);
  // glossy blur as an anisotropic footprint: sharp across, stretched vertically at grazing angles (how rough water
  // smears reflections). Isotropic coarse mips here made distant reflections into detached blobs that popped
  // whenever the camera moved a little.
  vec2 rts = vec2(textureSize(uReflTex, 0));
  float rblur = exp2(clamp(log2(1.0 + alpha * 30.0) + 0.5, 0.0, 5.0));
  float rgraze = 1.0 - smoothstep(0.02, 0.3, V.y);
  vec2 rdx = vec2(rblur * mix(1.0, 0.25, rgraze) / rts.x, 0.0);
  vec2 rdy = vec2(0.0, rblur * (1.0 + 3.0 * rgraze) / rts.y);
  vec3 refl = textureGrad(uReflTex, ruv, rdx, rdy).rgb;
  // statistically, tilted facets reflect sky higher above the horizon (bluer) -> distinct sea horizon
  vec3 Rr = reflect(-V, N);
  float el = clamp(Rr.y + 0.9 * alpha + 0.03, 0.0, 1.0);
  vec3 skyR = mix(uSkyHorizon, uSkyZenith, pow(el, 0.5));
  refl = mix(refl, skyR, smoothstep(50.0, 700.0, dist) * 0.6);

  // ---- sun glitter (GGX) ----
  vec3 H = normalize(L + V);
  float NdotL = max(dot(N, L), 0.0);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);
  float a2 = alpha * alpha;
  float dd = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float Dg = a2 / (PI * dd * dd);
  float kk = alpha * 0.5;
  float G = (NdotL / (NdotL * (1.0 - kk) + kk)) * (NdotV / (NdotV * (1.0 - kk) + kk));
  float Fs = 0.02 + 0.98 * pow(1.0 - VdotH, 5.0);
  vec3 spec = min(sunL * (Dg * G * Fs / (4.0 * NdotV)), vec3(90.0)) * shadow;

  // ---- light through wave crests ----
  vec3 Lh = normalize(vec3(L.x, 0.0, L.z) + 1e-5);
  float back = pow(clamp(dot(-V, Lh) * 0.5 + 0.5, 0.0, 1.0), 4.0);
  float crest = clamp(vCrest * 0.9 + 0.3, 0.0, 1.0);
  vec3 sss = uScatter * sunL * back * crest * 0.55 * shadow * (1.0 - F) * smoothstep(0.3, 2.0, D);

  vec3 col = mix(under, refl, F) + spec + sss;

  // ---- foam ----
  vec2 flow = vec2(0.0, uTime * 0.025);
  float fA = texture2D(uFoamTex, xz * 0.19 + flow + Nm.xz * 0.04).r;
  float fB = texture2D(uFoamTex, mat2(0.6, 0.8, -0.8, 0.6) * xz * 0.057 + vec2(uTime * 0.004, -uTime * 0.009)).g;
  float pattern = clamp(fA * 0.62 + fB * 0.55 - 0.05, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.0, 0.32 + 0.25 * fB, vthick);
  edge *= mix(1.0, 0.3 + 0.4 * fA, smoothstep(1.2, 3.5, D));
  float J = (1.0 - jxx) * (1.0 - jzz) - jxz * jxz;
  float caps = smoothstep(0.66, 0.3, J) * smoothstep(3.0, 9.0, D) * 0.8;
  float shoreF = brkF + swF;
  float cover = clamp(edge * 0.85 + caps + shoreF + foamSpl, 0.0, 1.0);
  float foam = clamp((pattern - (1.0 - cover)) / 0.22, 0.0, 1.0);
  float fshade = 0.78 + 0.22 * clamp(fA * 0.8 + fB * 0.6, 0.0, 1.0);
  if (!gl_FrontFacing) {
    // ---- seen from under water: Snell's window, total internal reflection, refracted sun ----
    float cosI = clamp(dot(V, -N), 0.0, 1.0);
    float sinT = 1.333 * sqrt(max(1.0 - cosI * cosI, 0.0));
    float window = 1.0 - smoothstep(0.82, 1.0, sinT);
    float Ft = 1.0 - (0.02 + 0.98 * pow(1.0 - cosI, 5.0));
    vec3 above = texture2D(uRefrTex, suv - Nv.xy * 0.08).rgb;
    vec3 Ld = refract(-L, vec3(0.0, 1.0, 0.0), 0.75);
    float sg = max(dot(V, Ld), 0.0);
    vec3 sunGlow = sunL * (pow(sg, 900.0) * 40.0 + pow(sg, 24.0) * 0.5) * shadow;
    vec3 tir = uScatter * (uSkyAmb + sunL * max(L.y, 0.0) * 0.3) * 2.6;
    vec3 colB = mix(tir, above * Ft + sunGlow, window);
    vec3 foamB = (uSkyAmb * 0.9 + sunL * 0.15 * shadow) * 0.85;
    // no contact foam from below (the depth-difference trick is meaningless from this side)
    float foamU = clamp((pattern - (1.0 - clamp(caps + shoreF + foamSpl, 0.0, 1.0))) / 0.22, 0.0, 1.0);
    colB = mix(colB, foamB, foamU * 0.8);
    gl_FragColor = vec4(colB, 1.0);
    return;
  }
  vec3 foamCol = vec3(0.9, 0.93, 0.95) * fshade * (sunL * max(dot(Nm, L), 0.0) * shadow / PI + uSkyAmb);
  // thin foam lets the water colour through
  col = mix(col, foamCol, foam * mix(0.55, 0.95, cover));

  col = apApply(col, P);
  gl_FragColor = vec4(col, 1.0);
}
`;

const RIPPLE_FRAG = /* glsl */ `
#define NR ${NR}
uniform float uTime;
uniform float uTile;
uniform vec4 uRip[NR];
varying vec2 vUv;
void main() {
  vec2 s = vec2(0.0);
  float h = 0.0;
  for (int i = 0; i < NR; i++) {
    vec4 w = uRip[i];
    vec2 kv = w.xy * 6.2831853 / uTile;
    float k = length(kv);
    float omega = sqrt(9.81 * k + 0.0000728 * k * k * k);
    float th = 6.2831853 * dot(w.xy, vUv) - omega * uTime + w.w;
    h += w.z * sin(th);
    s += w.z * kv * cos(th);
  }
  gl_FragColor = vec4(s, dot(s, s), h);
}
`;

const FOAM_FRAG = /* glsl */ `
${GLSL_NOISE}
varying vec2 vUv;
float tnoise(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(mod(i, period)), b = hash12(mod(i + vec2(1.0, 0.0), period));
  float c = hash12(mod(i + vec2(0.0, 1.0), period)), d = hash12(mod(i + vec2(1.0, 1.0), period));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float tfbm(vec2 uv, float period) {
  float s = 0.0, a = 0.5;
  vec2 p = uv * period;
  for (int i = 0; i < 5; i++) { s += a * tnoise(p, period); p *= 2.0; period *= 2.0; a *= 0.5; }
  return s;
}
float edgeTiled(vec2 p, float period) {
  vec2 ip = floor(p), fp = fract(p);
  float d1 = 9.0, d2 = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(mod(ip + g, period) + 0.37);
    vec2 r = g + o - fp;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return sqrt(d2) - sqrt(d1);
}
// round bubble holes of random size: returns 1 where there is foam between the holes
float bubbles(vec2 p, float period, float rmin, float rmax) {
  vec2 ip = floor(p), fp = fract(p);
  float foam = 1.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 c = mod(ip + g, period);
    vec2 o = hash22(c + 0.71);
    float r = mix(rmin, rmax, hash12(c * 1.37 + 4.1));
    float d = length(g + o - fp);
    foam = min(foam, smoothstep(r * 0.82, r, d));
  }
  return foam;
}
float lace(vec2 uv, float seed) {
  vec2 w1 = vec2(tfbm(uv + seed, 4.0), tfbm(uv + seed + 0.37, 4.0)) - 0.5;
  vec2 w2 = vec2(tfbm(uv + seed + 0.71, 8.0), tfbm(uv + seed + 0.13, 8.0)) - 0.5;
  vec2 q = uv + w1 * 0.16 + w2 * 0.05;
  float th = tfbm(uv + seed + 0.5, 6.0);
  float e2 = edgeTiled((q + w2 * 0.03) * 17.0, 17.0);
  float e3 = edgeTiled((q - w1 * 0.05) * 41.0, 41.0);
  float b1 = bubbles(q * 9.0, 9.0, 0.18, 0.62);
  float b2 = bubbles((q + w2 * 0.02) * 23.0, 23.0, 0.15, 0.55);
  float l2 = 1.0 - smoothstep(0.0, 0.04 + 0.2 * th, e2);
  float l3 = 1.0 - smoothstep(0.0, 0.06 + 0.15 * th, e3);
  float blobs = smoothstep(0.5, 0.8, tfbm(uv + seed + 0.21, 5.0));
  float speck = smoothstep(0.62, 0.9, tnoise(uv * 160.0, 160.0)) * 0.5;
  float v = b1 * b2 * 0.75 + l2 * 0.3 + l3 * 0.18 + blobs * 0.45 + speck * l3;
  v *= 0.55 + 0.45 * b1;
  return clamp(v * (0.7 + 0.55 * th), 0.0, 1.0);
}
void main() {
  gl_FragColor = vec4(lace(vUv, 0.0), lace(vUv, 0.53), 0.0, 1.0);
}
`;

// ---------------- CPU helpers matching the GLSL ----------------
const fract = (x) => x - Math.floor(x);
function hash12(px, py) {
  let x = fract(px * 0.1031), y = fract(py * 0.1031), z = fract(px * 0.1031);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  x += d; y += d; z += d;
  return fract((x + y) * z);
}
function vnoise(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py);
  const fx = px - ix, fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy), b = hash12(ix + 1, iy), c = hash12(ix, iy + 1), d = hash12(ix + 1, iy + 1);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
function shapeFn(th, sharp, front) {
  const u = th < 1 - front ? (0.5 * th) / (1 - front) : 0.5 + (0.5 * (th - (1 - front))) / front;
  return Math.pow(Math.max(0.5 + 0.5 * Math.cos(2 * Math.PI * u), 0), sharp);
}
const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (v, a, b) => Math.min(b, Math.max(a, v));

function shoreTrainCPU(x, terr, t, T, kx, ampK, idx, base) {
  const D = -terr[0];
  const wig = 0.17 * (vnoise(x * 0.027 + idx * 13.1, 2.3 + idx) - 0.5) + 0.05 * Math.sin(x * 0.083 + idx * 2.0);
  const ph = (t + terr[2]) / T + x * kx + wig;
  const th = fract(ph);
  const prof = 0.35 + 1.3 * vnoise(x * 0.032 + idx * 31.7, ph * 0.8 + idx * 5.0);
  const group = 0.72 + 0.28 * Math.sin((ph * 2 * Math.PI) / 4.7 + idx * 1.7);
  const amp = group * prof;
  const H0 = base * ampK * amp * terr[3];
  const shoal = Math.pow(clamp01(6 / Math.max(D, 0.25), 1, 2), 0.3);
  let A = H0 * shoal * (1 - smoothstep(6, 16, D));
  const Db = 0.5 + 2.6 * H0 * shoal;
  const brk = 1 - smoothstep(Db * 0.75, Db * 1.25, D);
  A = mix(A, Math.min(A, 0.36 * Math.max(D, 0) + 0.04), brk);
  const sharp = mix(1.3, 3.2, smoothstep(5, 1.2, D));
  const front = mix(0.42, 0.13, smoothstep(5, 1, D));
  const mean = 1 / Math.sqrt(Math.PI * (sharp + 0.25));
  const R = (0.08 + 0.22 * amp * ampK) * terr[3];
  return { th, ph, eta: A * (shapeFn(th, sharp, front) - mean), R };
}
function swashCPU(th, R, beach) {
  const Smin = -0.07 * beach, rise = 0.07;
  if (th < rise) return mix(Smin, R, smoothstep(0, rise, th));
  return Smin + (R - Smin) * Math.exp(-(th - rise) * 3) * (1 - smoothstep(0.8, 1, th));
}

export class Ocean {
  constructor(renderer, AP, heightTex, heightData, pier) {
    this.renderer = renderer;
    this.AP = AP;
    this.hdata = heightData;
    this.waves = makeWaves();
    this.ripples = makeRipples();
    this.shore = new THREE.Vector4(8.5, 0.3, 11.3, 0.6);
    this.splashes = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0));
    this.splashIdx = 0;
    this.ripTile = 5.0;

    // animated ripple slope texture
    this.rippleRT = new THREE.WebGLRenderTarget(512, 512, {
      type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.rippleRT.texture.anisotropy = 8;
    this.rippleQuad = new FSQuad(new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uTile: { value: this.ripTile }, uRip: { value: this.ripples } },
      vertexShader: FS_VERT, fragmentShader: RIPPLE_FRAG, depthTest: false, depthWrite: false,
    }));

    // static foam lace texture
    this.foamRT = new THREE.WebGLRenderTarget(1024, 1024, {
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false,
    });
    this.foamRT.texture.anisotropy = 8;
    const foamQuad = new FSQuad(new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: FOAM_FRAG, depthTest: false, depthWrite: false }));
    foamQuad.render(renderer, this.foamRT);
    renderer.setRenderTarget(null);

    const waveA = this.waves.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.A));
    const waveB = this.waves.map((w) => new THREE.Vector4(w.omega, w.phase, w.q, w.lambda));

    this.uniforms = {
      ...AP.uniforms,
      uTime: { value: 0 },
      uWaveA: { value: waveA },
      uWaveB: { value: waveB },
      uHeightTex: { value: heightTex },
      uHeightRect: { value: new THREE.Vector4(HMAP.x0, HMAP.z0, 1 / (HMAP.w * HMAP.cell), 1 / (HMAP.h * HMAP.cell)) },
      uShore: { value: this.shore },
      uGridCenter: { value: new THREE.Vector3() },
      uRefrTex: { value: null },
      uReflTex: { value: null },
      uRipple: { value: this.rippleRT.texture },
      uFoamTex: { value: this.foamRT.texture },
      uReflMatrix: { value: new THREE.Matrix4() },
      uScreen: { value: new THREE.Vector4(1, 1, 0.1, 20000) },
      uRipTile: { value: this.ripTile },
      uPixelAngle: { value: 0.001 },
      uScatter: { value: new THREE.Color(0.012, 0.07, 0.08) },
      uSkyAmb: { value: new THREE.Color(0.4, 0.5, 0.6) },
      uPierWalk: { value: new THREE.Vector4(pier.x, pier.halfWidth + 0.15, pier.zEnd, pier.zStart) },
      uPierHead: { value: new THREE.Vector4(pier.head.x0, pier.head.x1, pier.head.z0, pier.head.z1) },
      uDeckY: { value: pier.deckY - 0.15 },
      uSkyZenith: { value: new THREE.Color() },
      uSkyHorizon: { value: new THREE.Color() },
      uSplash: { value: this.splashes },
    };
    this.material = new THREE.ShaderMaterial({
      name: 'Ocean',
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG.replace('APPARS', AP.parsGLSL),
      side: THREE.DoubleSide,
    });
    // surf line per heightmap column (for audio): z of the breaking zone and wave travel time there
    this.surf = new Float32Array(HMAP.w * 2);
    for (let i = 0; i < HMAP.w; i++) {
      let zb = HMAP.z0, tb = 0;
      for (let j = 0; j < HMAP.h; j++) {
        const k = (j * HMAP.w + i) * 4;
        if (-heightData[k] < 1.3) { zb = HMAP.z0 + (j + 0.5) * HMAP.cell; tb = heightData[k + 2]; break; }
      }
      this.surf[i * 2] = zb; this.surf[i * 2 + 1] = tb;
    }
    this.mesh = new THREE.Mesh(radialGrid(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'ocean';
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }

  setLighting(AP) {
    this.uniforms.uSkyAmb.value.copy(AP.skyAmbient);
    this.uniforms.uSkyZenith.value.copy(AP.zenith);
    this.uniforms.uSkyHorizon.value.copy(AP.horizon);
    const e = Math.max(AP.elevation, 1);
    const k = 0.75 + 0.25 * Math.min(e / 30, 1);
    this.uniforms.uScatter.value.setRGB(0.010 * k, 0.062 * k, 0.074 * k);
  }

  update(time, camera, width, height) {
    this.uniforms.uTime.value = time;
    this.uniforms.uGridCenter.value.set(camera.position.x, 0, camera.position.z);
    this.uniforms.uScreen.value.set(1 / width, 1 / height, camera.near, camera.far);
    this.uniforms.uPixelAngle.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height;
    this.rippleQuad.material.uniforms.uTime.value = time;
    this.rippleQuad.render(this.renderer, this.rippleRT);
  }

  addSplash(x, z, strength, time) {
    this.splashes[this.splashIdx].set(x, z, time, strength);
    this.splashIdx = (this.splashIdx + 1) % this.splashes.length;
  }

  surfInfo(x, z, t) {
    const i = Math.max(0, Math.min(HMAP.w - 1, Math.floor((x - HMAP.x0) / HMAP.cell)));
    const zb = this.surf[i * 2], tb = this.surf[i * 2 + 1];
    const wig = 0.17 * (vnoise(x * 0.027, 2.3) - 0.5) + 0.05 * Math.sin(x * 0.083);
    const ph = (t + tb) / this.shore.x + x * 0.0042 + wig;
    return { phase: fract(ph), dist: Math.abs(z - zb) };
  }

  // CPU water height (floating objects, swimming camera) – mirrors the vertex shader (without splash rings)
  heightAt(x, z, t) {
    const terr = sampleHeightData(this.hdata, x, z);
    const D = -terr[0];
    let y = 0;
    for (const w of this.waves) {
      const dep = smoothstep(0.04 * w.lambda, 0.4 * w.lambda, D);
      y += w.A * dep * Math.sin(w.k * (w.dx * x + w.dz * z) - w.omega * t + w.phase);
    }
    if (terr[3] > 0.001 && terr[0] > -16) {
      const a = shoreTrainCPU(x, terr, t, this.shore.x, 0.0042, 1, 0, this.shore.y);
      const b = shoreTrainCPU(x, terr, t, this.shore.z, -0.0031, this.shore.w, 1, this.shore.y);
      const w = smoothstep(0.7, -0.05, D);
      const sw = Math.max(swashCPU(a.th, a.R, terr[3]), swashCPU(b.th, b.R, terr[3]));
      y += mix(a.eta + b.eta, sw, w);
    }
    return y;
  }
}
