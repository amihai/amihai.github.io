import * as THREE from 'three';
import { GLSL_NOISE, addShaderHook, mulberry32, get } from './util.js';
import { LAYER_FILES } from './geo.js';

// One material dresses the whole city: 14 photographed or drawn surfaces in a texture array, a facade atlas for the
// houses far from the route, glass with rooms behind it, snow, street-lamp light from a baked map, floodlights and
// aerial perspective that fades into the very sky that is being drawn.
export const U = {
  uTime: { value: 0 }, uSnow: { value: 1 }, uSnowFall: { value: 0 },
  uLamps: { value: 0 }, uLit: { value: 0 }, uWinGain: { value: .55 }, uFlood: { value: new THREE.Color(0, 0, 0) }, uLampCol: { value: new THREE.Color(1.0, .60, .27) },
  tAlb: { value: null }, tNrm: { value: null }, tFac: { value: null }, tLamp: { value: null }, uLampP: { value: new THREE.Vector4(0, 0, 1, 0) },
  tTerr: { value: null }, uTerrP: { value: new THREE.Vector4(0, 0, 1, 1) },
  tSky: { value: null }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSkyGain: { value: 1 }, uSkyAdd: { value: new THREE.Color(0, 0, 0) },
  uFogP: { value: new THREE.Vector4(.00022, 1 / 260, 1, 0) }, uFogGlow: { value: new THREE.Color(0, 0, 0) },
  uLane: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, -999, 0, 0)) }, uLaneK: { value: 0 },
  uGlobe: { value: 0 }, uGlobeC: { value: new THREE.Vector4(20, 70, 1120, 0) },
};

// sky radiance by direction: x = angle from the sun's azimuth, y = elevation (finer near the horizon)
export const SKY_GLSL = /* glsl */ `
uniform sampler2D tSky; uniform vec3 uSunDir; uniform float uSkyGain; uniform vec3 uSkyAdd;
vec3 skyAt(vec3 d) {
  float e = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963;
  vec2 a = normalize(d.xz + 1e-6), s = normalize(uSunDir.xz + 1e-6);
  float x = acos(clamp(dot(a, s), -1.0, 1.0)) / 3.1415927;
  float y = .5 + .5 * sign(e) * sqrt(abs(e));
  return texture2D(tSky, vec2(x * .9922 + .0039, y * .9922 + .0039)).rgb * uSkyGain + uSkyAdd * (1.0 - .65 * clamp(d.y, 0.0, 1.0));
}`;
export const FOG_GLSL = /* glsl */ `
uniform vec4 uFogP; uniform vec3 uFogGlow; uniform float uGlobe; uniform vec4 uGlobeC;
vec3 aerial(vec3 c, vec3 wp) {
  vec3 v = wp - cameraPosition; float dist = length(v); vec3 d = v / max(dist, 1e-3);
  float b = uFogP.y, bd = b * v.y, k = abs(bd) > 1e-4 ? (1.0 - exp(-bd)) / bd : 1.0;
  float od = uFogP.x * exp(-b * max(cameraPosition.y, 0.0)) * dist * k;
  float f = (1.0 - exp(-od)) * uFogP.z;
  vec3 s = skyAt(normalize(vec3(d.x, max(d.y, 0.0) * .5 + .035, d.z))); float sunny = max(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0); s *= 1.0 - .52 * pow(sunny, 6.0) * smoothstep(-.04, .10, uSunDir.y);
  return mix(c, s + uFogGlow * exp(-max(wp.y, 0.0) * .012), f);
}`;
// light of the street lamps, baked once: R irradiance on the ground, GB mean direction, A coloured festive light
export const LAMP_GLSL = /* glsl */ `
uniform sampler2D tLamp; uniform vec4 uLampP; uniform vec3 uLampCol; uniform float uLamps, uLaneK; uniform vec4 uLane[10];
vec3 laneIrr(vec3 wp, vec3 n) { float e = 0.0; for (int i = 0; i < 10; i++) { vec3 d = uLane[i].xyz - wp; float r2 = dot(d, d); e += uLane[i].w * max(dot(n, d) * inversesqrt(r2) * .8 + .2, 0.0) / (r2 + .25); } return uLampCol * e * uLaneK * uLamps; }
vec3 lampIrr(vec3 wp, vec3 n, float h) {
  if (uLamps <= 0.0) return vec3(0.0); vec3 lane = uLaneK > 0.0 ? laneIrr(wp, n) : vec3(0.0);
  vec4 l = texture2D(tLamp, (wp.xz + n.xz * .85 - uLampP.xy) * uLampP.z);
  float dl = length(l.gb); vec3 L = normalize(vec3(l.g, dl * clamp((4.4 - h) * .30, -1.4, 1.2) + l.r * .12 + 1e-4, l.b));
  float nl = dot(n, L), w = max(nl * .82 + .18, 0.0), up = max(h - 4.4, 0.0) / 3.4;
  float fall = 1.0 / (1.0 + up * up);
  vec3 fest = vec3(1.0, .72, .42);
  return lane + (uLampCol * l.r + fest * l.a * (.35 + .65 * max(n.y, .3))) * w * fall * uLampP.w * uLamps;
}`;

const VERT_PARS = /* glsl */ `
attribute vec4 tint; attribute vec4 aux;
uniform sampler2D tTerr; uniform vec4 uTerrP; uniform float uGlobe; uniform vec4 uGlobeC;
flat varying vec4 vAux; varying vec4 vTint; varying vec2 vUvD; varying vec3 vWP; varying vec3 vWN; varying float vHg;`;
// inside the globe the rim of the land rolls down to the wooden base: whatever stands there goes with it
const RIM_GLSL = /* glsl */ `
if (uGlobe > .001) { vec4 rq = vec4(transformed, 1.0); float rs = 1.0;
  #ifdef USE_INSTANCING
    rq = instanceMatrix * rq; rs = length(instanceMatrix[1].xyz);
  #endif
  float rr = length(rq.xz - uGlobeC.xy), rt = smoothstep(1030.0, 1114.0, rr);
  if (rt > 0.0) transformed.y += (-14.0 - texture2D(tTerr, (rq.xz - uTerrP.xy) * uTerrP.z + uTerrP.w).r) * pow(rt, .8) * uGlobe / rs; }`;
const VERT_MAIN = /* glsl */ `
#include <begin_vertex>
vAux = aux; vTint = vec4(pow(tint.rgb, vec3(2.2)), tint.a); vUvD = uv;
#ifdef USE_INSTANCING
  if (distance(cameraPosition, instanceMatrix[3].xyz) > 280.0) transformed = vec3(0.0);   // too small to draw: cards and halos take over
#endif
${RIM_GLSL}`;
const VERT_POST = /* glsl */ `
#include <project_vertex>
{ vec4 wq = vec4(transformed, 1.0); vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
    wq = instanceMatrix * wq; wn = mat3(instanceMatrix) * wn;
  #endif
  wq = modelMatrix * wq; vWP = wq.xyz; vWN = normalize(mat3(modelMatrix) * wn);
  vHg = wq.y - texture2D(tTerr, (wq.xz - uTerrP.xy) * uTerrP.z + uTerrP.w).r; }`;

const FRAG_PARS = /* glsl */ `
#define V_AUX vAux
uniform highp sampler2DArray tAlb, tNrm, tFac;
uniform float uTime, uSnow, uLit, uWinGain; uniform vec3 uFlood;
flat varying vec4 vAux; varying vec4 vTint; varying vec2 vUvD; varying vec3 vWP; varying vec3 vWN; varying float vHg;
${GLSL_NOISE}
${SKY_GLSL}
${FOG_GLSL}
${LAMP_GLSL}
const float SC[14] = float[14](.40, .17, .3472, .335, .30, .45, .55, .50, .42, .25, .22, .14, .50, .37037);
const float RO[14] = float[14](.92, .93, .74, .90, .92, .92, .80, .42, .55, .80, .88, .92, .88, .92);
const float NA[14] = float[14](.55, .9, 1.0, .6, 1.0, 1.0, .8, .5, 1.0, .5, .5, 1.1, .7, .9);
vec2 sNxy; float sRo, sAO, sMetal; vec3 sEmi; float sSnow;
mat3 frameOf(vec3 p, vec3 n, vec2 uv) {
  vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s = dFdx(uv), t = dFdy(uv);
  vec3 a = cross(q1, n), b = cross(n, q0), T = a * s.x + b * t.x, B = a * s.y + b * t.y;
  float d = max(dot(T, T), dot(B, B)), k = d == 0.0 ? 0.0 : inversesqrt(d);
  return mat3(T * k, B * k, n);
}
// a room behind the pane: walls, ceiling, a lamp, half-drawn curtains
vec3 room(vec2 q, float seed, out float cur) {
  vec3 N = normalize(vWN), T = normalize(cross(vec3(0, 1, 0), N)), V = normalize(vWP - cameraPosition);
  vec3 d = vec3(dot(V, T), V.y, max(-dot(V, N), .08));
  float r1 = fract(seed * 7.13), r2 = fract(seed * 17.7), r3 = fract(seed * 31.3);
  vec3 o = vec3(q.x - .6 + (r1 - .5) * .8, q.y + .9, 0.0), hs = vec3(2.1, 2.9, 3.2 + r2);
  vec3 inv = 1.0 / (abs(d) + 1e-4);
  float tx = (hs.x - o.x * sign(d.x)) * inv.x, ty = ((d.y > 0.0 ? hs.y - o.y : o.y)) * inv.y, tz = hs.z * inv.z, t = min(tx, min(ty, tz));
  vec3 p = o + d * t;
  vec3 wall = mix(vec3(1.0, .58, .27), vec3(.92, .66, .40), r3);
  vec3 c = wall * (t == ty ? (d.y > 0.0 ? 1.1 : .28) : t == tz ? .85 : .62);
  vec3 lp = vec3((r1 - .5) * 1.2, 2.25, 1.7); float dl = length(p - lp); c *= .25 + 1.6 / (1.0 + dl * dl * .9);
  float tl = clamp(dot(lp - o, d), 0.0, 6.0), dd = length(o + d * tl - lp); c += vec3(1.0, .66, .34) * (.02 / (dd * dd + .012)) * step(tl, t);
  float open = mix(.18, .62, r2), x = abs(q.x - .6) * 1.55, folds = .78 + .22 * sin(q.x * 46.0 + sin(q.y * 2.0) * .8);
  cur = smoothstep(open - .02, open + .03, x) * step(.22, r3); c = mix(c, vec3(1.0, .63, .32) * .52 * folds, cur * .88);
  return c;
}
void surface(inout vec3 dif) {
  if (uGlobe > .001 && length(vWP.xz - uGlobeC.xy) > 1118.0 && hash12(gl_FragCoord.xy) < uGlobe * 1.02) discard;
  int lay = int(vAux.x + .5); float seed = vAux.w / 255.0, snowK = vAux.y / 255.0 * uSnow, floodK = vAux.z / 255.0;
  vec2 q = vUvD, dx = dFdx(q), dy = dFdy(q); vec3 tint = vTint.rgb; float hgt = .5;
  sNxy = vec2(0.0); sRo = .9; sAO = vTint.a; sMetal = 0.0; sEmi = vec3(0.0); sSnow = 0.0;
  if (lay < 14) {
    float s = SC[lay]; vec3 tc = vec3(q * s, float(lay));
    vec4 a = textureGrad(tAlb, tc, dx * s, dy * s); vec2 n = textureGrad(tNrm, tc, dx * s, dy * s).rg * 2.0 - 1.0;
    dif = a.rgb * tint; hgt = a.a; sNxy = n * NA[lay]; sRo = RO[lay];
    if (lay == 0 || lay == 13) {                                  // weather on plaster: streaks and a damp foot
      float st = fbm3(vec2(q.x * .9 + seed * 60.0, q.y * .16)), bl = fbm3(q * .35 + seed * 31.0);
      dif *= .80 + .22 * st + .12 * bl; dif = mix(dif, dif * vec3(.62, .60, .58), smoothstep(1.1, .0, vHg - bl * .8) * .55);
    } else if (lay == 7) { sMetal = .25; sRo = .38 + .3 * (1.0 - hgt); }
    else if (lay == 3) {                                          // sandstone: courses close in tone, rain streaks, soot under the ledges
      vec3 mean = textureLod(tAlb, vec3(.5, .5, 3.0), 9.0).rgb * tint; dif = mix(dif, mean, .46);
      float st = fbm3(vec2(q.x * .8 + seed * 40.0, q.y * .11)), bl = fbm3(q * .19 + seed * 23.0), pa = smoothstep(.30, .66, st * .55 + bl * .55);
      dif *= mix(vec3(.60, .585, .565), vec3(1.05, 1.02, .97), pa); sAO *= .74 + .26 * hgt;
    }
    else if (lay == 4 || lay == 5) sAO *= .72 + .28 * hgt;
    else if (lay == 2) sAO *= .70 + .30 * hgt;
  } else if (lay == 14) {
    float cur, on = step(hash12(vec2(seed * 91.7, 3.1)), uLit); vec3 c = room(q, seed, cur);
    dif = mix(vec3(.018, .022, .026), vec3(.42, .40, .37), cur * .45); sRo = .07;
    float w = mix(.55, 1.35, hash12(vec2(seed * 37.0, 9.2)));
    sEmi = c * on * uWinGain * w * tint; snowK = 0.0;
  } else if (lay == 15) {
    dif = tint * .5; sEmi = tint * floodK * 14.0 * uLamps; floodK = 0.0; snowK = 0.0;
  } else if (lay == 32) {                                       // leaded church glass: diamonds, and candlelight at night
    vec2 g = mat2(.7071, .7071, -.7071, .7071) * q * 4.2, e = abs(fract(g) - .5), id = floor(g); float ld = smoothstep(.43, .48, max(e.x, e.y)), h = hash12(id + seed * 40.0);
    dif = mix(vec3(.030, .038, .045) + .03 * h, vec3(.05), ld); sRo = mix(.12 + .2 * h, .7, ld); sNxy = (vec2(h, fract(h * 7.0)) - .5) * .16 * (1.0 - ld);
    sEmi = mix(vec3(1.0, .56, .22), vec3(1.0, .74, .42), h) * (.25 + .75 * smoothstep(9.0, 0.0, q.y)) * (1.0 - ld) * floodK * uLamps * uWinGain * .9; snowK = 0.0; floodK = 0.0;
  } else {
    float st = float(lay - 16); vec2 cell = floor(q), f = q - cell;
    vec4 a = textureGrad(tFac, vec3(f, st), dx, dy); float s = SC[0]; vec2 pm = q * vec2(2.6, 3.6);
    vec4 pl = textureGrad(tAlb, vec3(pm * s, 0.0), dx * 2.6 * s, dy * 3.6 * s);
    float r = hash12(cell + seed * 113.0), r2 = hash12(cell * 1.7 + seed * 57.0);
    float stn = fbm3(vec2(pm.x * .9 + seed * 60.0, pm.y * .16));
    vec3 wall = pl.rgb * tint * (.84 + .26 * stn), trim = mix(vec3(.74, .71, .64), vec3(.62, .58, .50), step(.7, fract(seed * 5.3)));
    vec3 wood = fract(seed * 9.1) < .45 ? vec3(.12, .062, .035) : fract(seed * 9.1) < .75 ? vec3(.52, .50, .45) : vec3(.05, .085, .06);
    dif = mix(mix(wall, trim, a.g), wood, a.a) * a.r; dif = mix(dif, vec3(.02, .025, .03) + vec3(.16, .15, .14) * step(.5, r2) * .5, a.b);
    sRo = mix(.92, .12, a.b);
    float w = fwidth(q.x), lit = mix(step(r, uLit), uLit, smoothstep(.45, 1.3, w));
    vec3 wc = mix(vec3(1.0, .50, .18), vec3(1.0, .68, .36), r2);
    if (st == 7.0 || st == 14.0) { lit = mix(1.0, .55, smoothstep(.5, 1.0, w)) * step(.12, r) * step(.02, uLit); wc = mix(vec3(1.0, .62, .30), vec3(1.0, .78, .54), r2) * 1.3; }
    sEmi = wc * a.b * lit * uWinGain * (.45 + .75 * r2) * (.75 + .35 * f.y);
    dif = mix(dif, dif * vec3(.62, .60, .58), smoothstep(1.0, .0, vHg) * .45);
  }
  if (snowK > 0.0) {
    bool rf = lay == 2 || lay == 7; vec2 sq = rf ? q : vWP.xz; float n1 = fbm3(sq * .36 + seed * 19.0), n2 = vnoise(sq * 4.6 + seed * 7.0), up = vWN.y;
    float melt = rf ? .30 * max(dot(vWN, vec3(.10, .25, .96)), 0.0) * (1.0 - smoothstep(.72, .97, up)) + .16 * smoothstep(.62, .40, up) : 0.0;
    float c = snowK * 1.28 - melt + (n1 - .44) * 1.05 + (n2 - .5) * .12 - (hgt - .5) * (rf ? .62 : .42);
    sSnow = smoothstep(.40, .60, c) * smoothstep(.18, .42, up);
    float thin = 1.0 - smoothstep(.55, 1.15, c);
    vec3 sc = vec3(.80, .825, .86) * (1.0 - .16 * thin) * (.95 + .08 * n2);
    dif = mix(dif, sc, sSnow); sRo = mix(sRo, .86, sSnow); sMetal *= 1.0 - sSnow; sNxy *= 1.0 - .72 * sSnow * (1.0 - .5 * thin); sEmi *= 1.0 - sSnow;
    sAO = mix(sAO, max(sAO, .9), sSnow);
  }
  if (floodK > 0.0) sEmi += dif * uFlood * floodK * (.45 + .55 * exp(-max(vHg - 6.0, 0.0) * .035)) * (1.0 - .75 * max(vWN.y, 0.0));
}`;

export function patchCity(mat, { wet = false } = {}) {
  mat.fog = false;
  addShaderHook(mat, 'city' + (wet ? 'w' : ''), (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_PARS).replace('#include <begin_vertex>', VERT_MAIN).replace('#include <project_vertex>', VERT_POST);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <map_fragment>', 'surface(diffuseColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRo;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', 'if (sNxy != vec2(0.0)) { mat3 tf = frameOf(-vViewPosition, normal, vUvD); normal = normalize(tf * vec3(sNxy, sqrt(max(1.0 - dot(sNxy, sNxy), .05)))); }')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sEmi;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); reflectedLight.indirectDiffuse += lampIrr(vWP, wn, vHg) * RECIPROCAL_PI * material.diffuseContribution;
          reflectedLight.indirectDiffuse *= sAO; reflectedLight.indirectSpecular *= sAO * sAO; reflectedLight.directDiffuse *= .55 + .45 * sAO; reflectedLight.directSpecular *= 1.0 - .75 * sSnow; }`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = aerial(gl_FragColor.rgb, vWP);');
  });
  return mat;
}
export function cityMaterial(o = {}) { return patchCity(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, ...o })); }

// Fog, lamps and ground light for ordinary materials (trees, props with their own textures).
export function patchWorld(mat, { lamps = true, key = '' } = {}) {
  mat.fog = false;
  addShaderHook(mat, 'world' + (lamps ? 'l' : '') + key, (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPw; varying float vHgw; uniform sampler2D tTerr; uniform vec4 uTerrP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wq = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wq = instanceMatrix * wq;
          #endif
          wq = modelMatrix * wq; vWPw = wq.xyz; vHgw = wq.y - texture2D(tTerr, (wq.xz - uTerrP.xy) * uTerrP.z + uTerrP.w).r; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPw; varying float vHgw;\n${SKY_GLSL}\n${FOG_GLSL}\n${LAMP_GLSL}`)
      .replace('#include <lights_fragment_end>', lamps ? `#include <lights_fragment_end>
        { vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz); reflectedLight.indirectDiffuse += lampIrr(vWPw, wn, vHgw) * RECIPROCAL_PI * diffuseColor.rgb; }` : '#include <lights_fragment_end>')
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = aerial(gl_FragColor.rgb, vWPw);');
  });
  return mat;
}

// ---------------- textures
async function bitmap(url) {
  return createImageBitmap(await get(url), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
export async function loadLayers(onStep, aniso = 8) {
  const S = 1024, n = LAYER_FILES.length, A = new Uint8Array(S * S * 4 * n), N = new Uint8Array(S * S * 2 * n);
  const cv = new OffscreenCanvas(S, S), g = cv.getContext('2d', { willReadFrequently: true }); let done = 0;
  const px = (b) => { g.drawImage(b, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; };
  await Promise.all(LAYER_FILES.map(async (f, i) => {
    const [d, m] = await Promise.all([bitmap(`assets/tex/${f}_d.webp`), bitmap(`assets/tex/${f}_n.webp`)]);
    const D = px(d), M = px(m), o = i * S * S;
    for (let k = 0; k < S * S; k++) { const a = (o + k) * 4, b = (o + k) * 2, s = k * 4; A[a] = D[s]; A[a + 1] = D[s + 1]; A[a + 2] = D[s + 2]; A[a + 3] = M[s + 2]; N[b] = M[s]; N[b + 1] = M[s + 1]; }
    onStep?.(++done / n);
  }));
  const mk = (data, fmt, srgb) => {
    const t = new THREE.DataArrayTexture(data, S, S, n); t.format = fmt; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  };
  U.tAlb.value = mk(A, THREE.RGBAFormat, true); U.tNrm.value = mk(N, THREE.RGFormat, false);
}

// The facade atlas: one cell = one bay of one floor (2.6 x 3.6 m). R shading, G trim, B glass, A wood.
export const CELL = { BLANK: 0, PLAIN: 1, HOOD: 2, PEDIMENT: 3, ARCHED: 4, TWIN: 5, SHUTTER: 6, SHOP: 7, GATE: 8, DOOR: 9, GRILLE: 10, BALCONY: 11, MODERN: 12, COURT: 13, AWNING: 14, FRENCH: 15 };
export function facadeAtlas(aniso = 8) {
  const W = 192, H = 256, n = 16, data = new Uint8Array(W * H * 4 * n);
  const ch = [0, 1, 2, 3].map(() => { const c = new OffscreenCanvas(W, H); return c.getContext('2d', { willReadFrequently: true }); });
  const X = W / 2.6, Y = H / 3.6; let g;
  const each = (fn) => ch.forEach((c, i) => { g = c; fn(c, i); });
  const val = (v) => `rgb(${v},${v},${v})`;
  // paint a shape in metres (origin lower left) with a value per channel; null leaves the channel alone
  const shape = (path, vals) => each((c, i) => { if (vals[i] === null || vals[i] === undefined) return; c.fillStyle = val(vals[i]); c.beginPath(); path(c); c.fill(); });
  const R = (x, y, w, h) => (c) => c.rect(x * X, H - (y + h) * Y, w * X, h * Y);
  const arch = (x, y, w, h, r) => (c) => { const yb = H - y * Y, ys = H - (y + h - r) * Y; c.moveTo(x * X, yb); c.lineTo(x * X, ys); c.ellipse((x + w / 2) * X, ys, w / 2 * X, r * Y, 0, Math.PI, 0); c.lineTo((x + w) * X, yb); c.closePath(); };
  const shadow = (x, y, w, h, a) => { const c = ch[0]; const y0 = H - (y + h) * Y, gr = c.createLinearGradient(0, y0, 0, y0 + h * Y); gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(x * X, y0, w * X, h * Y); };
  const win = (x, y, w, h, { sur = .14, r = 0, mull = true, tr = .32 } = {}) => {
    const P = r ? (o) => arch(x - o, y - (o ? .06 : 0), w + 2 * o, h + o + (o ? .06 : 0), r + o * .6) : (o) => R(x - o, y - o, w + 2 * o, h + 2 * o);
    shape(P(sur), [236, 255, 0, 0]); shape(P(.035), [150, 255, 0, 0]);
    shape(R(x - sur - .05, y - .16, w + 2 * sur + .1, .10), [250, 255, 0, 0]); shadow(x - sur - .05, y - .36, w + 2 * sur + .1, .20, .38);
    shape(P(0), [205, 0, 0, 255]); const f = .055;
    const pane = (a, b, c, d, rr) => shape(rr ? arch(a, b, c, d, rr) : R(a, b, c, d), [255, 0, 255, 0]);
    const th = h * (1 - tr), hw = mull ? (w - 3 * f) / 2 : w - 2 * f;
    for (let k = 0; k < (mull ? 2 : 1); k++) { const a = x + f + k * (hw + f); pane(a, y + f, hw, th - 1.5 * f); if (tr > 0) pane(a, y + th + f * .5, hw, h * tr - 1.5 * f, 0); }
    if (r) shape((c) => { P(0)(c); }, [null, null, null, null]);
    shadow(x, y + h - .32, w, .32, .55);
  };
  const styles = [
    () => {},
    () => win(.73, .95, 1.14, 1.72),
    () => { win(.73, .9, 1.14, 1.78); shape(R(.50, 2.94, 1.60, .10), [255, 255, 0, 0]); shape(R(.44, 3.02, 1.72, .07), [255, 255, 0, 0]); shadow(.5, 2.68, 1.6, .26, .42); },
    () => { win(.73, .9, 1.14, 1.72); shape(R(.48, 2.84, 1.64, .09), [255, 255, 0, 0]); shape((c) => { c.moveTo(.44 * X, H - 2.92 * Y); c.lineTo(1.3 * X, H - 3.34 * Y); c.lineTo(2.16 * X, H - 2.92 * Y); }, [250, 255, 0, 0]); shape((c) => { c.moveTo(.70 * X, H - 2.97 * Y); c.lineTo(1.3 * X, H - 3.24 * Y); c.lineTo(1.9 * X, H - 2.97 * Y); }, [205, 0, 0, 0]); shadow(.5, 2.6, 1.6, .24, .4); },
    () => win(.71, .9, 1.18, 1.95, { r: .28, tr: .34 }),
    () => { win(.36, .95, .80, 1.7, { sur: .10, mull: false }); win(1.44, .95, .80, 1.7, { sur: .10, mull: false }); },
    () => { win(.80, .95, 1.0, 1.35, { sur: .07 }); for (const x of [.28, 1.86]) { shape(R(x, .92, .46, 1.41), [215, 0, 0, 255]); for (let k = 0; k < 9; k++) shape(R(x + .06, 1.0 + k * .145, .34, .05), [150, 0, 0, 255]); } },
    () => { shape(R(.12, .0, 2.36, 2.95), [170, 0, 0, 255]); shape(R(.20, .42, 2.20, 2.05), [255, 0, 255, 0]); shape(R(1.27, .42, .06, 2.05), [190, 0, 0, 255]); shape(R(.12, 2.55, 2.36, .42), [110, 0, 0, 255]); shadow(.2, 2.0, 2.2, .46, .4); },
    () => { shape(arch(.18, 0, 2.24, 3.12, 1.12), [240, 255, 0, 0]); shape(arch(.38, 0, 1.84, 2.92, .92), [120, 0, 0, 255]); for (const x of [.46, 1.34]) for (const y of [.12, 1.02]) shape(R(x, y, .80, .80), [175, 0, 0, 255]); shape(R(1.28, 0, .04, 2.7), [60, 0, 0, 255]); shadow(.38, 2.2, 1.84, .7, .5); },
    () => { shape(R(.66, 0, 1.28, 2.95), [240, 255, 0, 0]); shape(R(.80, 0, 1.0, 2.2), [150, 0, 0, 255]); shape(R(.80, 2.28, 1.0, .5), [255, 0, 255, 0]); for (const y of [.15, 1.15]) shape(R(.90, y, .80, .82), [200, 0, 0, 255]); shadow(.8, 2.4, 1, .4, .5); },
    () => { win(.75, .85, 1.1, 1.5, { sur: .12 }); for (let k = 0; k < 6; k++) shape(R(.80 + k * .19, .85, .025, 1.5), [70, 0, 0, 255]); for (const y of [1.2, 1.95]) shape(R(.75, y, 1.1, .03), [70, 0, 0, 255]); },
    () => { shape(R(.10, .85, 2.4, 1.75), [205, 0, 0, 0]); shape(R(.32, .95, 1.25, 1.5), [235, 255, 0, 0]); shape(R(.38, 1.0, .54, 1.4), [255, 0, 255, 0]); shape(R(.97, 1.0, .54, 1.4), [255, 0, 255, 0]); shape(R(1.68, .2, .66, 2.25), [235, 255, 0, 0]); shape(R(1.74, .3, .54, 2.05), [255, 0, 255, 0]); shape(R(.05, .12, 2.5, .95), [195, 120, 0, 0]); shape(R(.05, 1.03, 2.5, .06), [250, 255, 0, 0]); shadow(.1, 2.2, 2.4, .5, .5); },
    () => { shape(R(.50, .92, 1.6, 1.5), [235, 255, 0, 0]); for (const x of [.56, 1.09, 1.60]) shape(R(x, .98, .46, 1.38), [255, 0, 255, 0]); shadow(.5, 2.1, 1.6, .3, .4); },
    () => win(.85, 1.0, .9, 1.25, { sur: .05 }),
    () => { shape(R(.12, .0, 2.36, 2.75), [170, 0, 0, 255]); shape(R(.20, .42, 2.20, 1.75), [255, 0, 255, 0]); shape(R(1.27, .42, .06, 1.75), [190, 0, 0, 255]); shape((c) => { c.moveTo(.05 * X, H - 2.95 * Y); c.lineTo(2.55 * X, H - 2.95 * Y); c.lineTo(2.6 * X, H - 2.25 * Y); c.lineTo(0, H - 2.25 * Y); }, [150, 0, 0, 255]); shadow(.2, 1.8, 2.2, .45, .6); },
    () => { win(.70, .25, 1.2, 2.5, { sur: .13, tr: .24 }); shape(R(.45, .16, 1.7, .10), [225, 255, 0, 0]); for (let k = 0; k < 15; k++) shape(R(.48 + k * .115, .26, .022, .85), [60, 0, 0, 255]); shape(R(.45, 1.08, 1.7, .05), [60, 0, 0, 255]); },
  ];
  styles.forEach((fn, s) => {
    each((c, i) => { c.fillStyle = val(i === 0 ? 246 : 0); c.fillRect(0, 0, W, H); }); fn();
    const D = ch.map((c) => c.getImageData(0, 0, W, H).data), o = s * W * H * 4;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = o + ((H - 1 - y) * W + x) * 4, b = (y * W + x) * 4; for (let i = 0; i < 4; i++) data[a + i] = D[i][b]; }
  });
  const t = new THREE.DataArrayTexture(data, W, H, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  U.tFac.value = t; void mulberry32;
  return t;
}
