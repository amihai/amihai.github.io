import * as THREE from 'three';
import { FSQuad, FS_VERT } from './util.js';

// The picture, from scene to screen:
//   HDR scene (MSAA) -> water (planar reflection + refraction, only when it is in view) -> overlay (spray, mist)
//   -> ambient occlusion from depth -> bloom -> composite (depth of field | camera motion blur, lens, sun shafts,
//   under-water fog, exposure, tone mapping, grade, vignette, grain).
// Parts that a deck does not use are compiled out (`features`), so they cost nothing.

const DEPTH_GLSL = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uNearFar;
float viewDepth(float d) { // metres in front of the camera
  return (2.0 * uNearFar.x * uNearFar.y) / (uNearFar.y + uNearFar.x - (d * 2.0 - 1.0) * (uNearFar.y - uNearFar.x));
}
`;

// colour + linear view depth, for whatever has to look through the water. Half float on purpose: phones cannot
// filter 32-bit float textures, and linear depth keeps enough precision in 16 bits.
const COPY_FRAG = /* glsl */ `
uniform sampler2D tColor;
varying vec2 vUv;
${DEPTH_GLSL}
void main() { gl_FragColor = vec4(texture2D(tColor, vUv).rgb, min(viewDepth(texture2D(tDepth, vUv).x), 6e4)); }
`;

// Ambient occlusion: what the hemisphere above a point sees of the depth buffer nearby. It gives objects their contact
// shade and corners their weight, which image-based light alone cannot do.
const AO_FRAG = /* glsl */ `
varying vec2 vUv;
uniform mat4 uInvProj;
uniform vec2 uTexel;
uniform float uRadius, uAspect, uTanHalf;
${DEPTH_GLSL}
vec3 viewPos(vec2 uv) {
  vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).x * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0, 6e4, 0.0, 1.0); return; }
  vec3 p = viewPos(vUv);
  // normal from depth: on each axis the smaller of the two one-sided differences (no halos along silhouettes)
  vec3 r = viewPos(vUv + vec2(uTexel.x, 0.0)) - p, l = p - viewPos(vUv - vec2(uTexel.x, 0.0));
  vec3 u = viewPos(vUv + vec2(0.0, uTexel.y)) - p, b = p - viewPos(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
  float z = -p.z;
  float R = uRadius * (1.0 + z * 0.012);                      // far away the radius grows, so distant buildings keep some weight
  float pr = min(R / (z * uTanHalf) * 0.5, 0.22);
  float a = ign(gl_FragCoord.xy) * 6.2831853, occ = 0.0;
  for (int i = 0; i < AO_SAMPLES; i++) {
    float f = (float(i) + 0.5) / float(AO_SAMPLES), q = a + float(i) * 2.3999632;
    vec3 v = viewPos(vUv + vec2(cos(q) / uAspect, sin(q)) * pr * sqrt(f)) - p;
    float vv = dot(v, v), vn = dot(v, n) - 0.0125 * uRadius - z * 0.0009;
    occ += max(vn, 0.0) / (vv + R * R * 0.035) * R * smoothstep(R * R * 1.6, R * R * 0.3, vv);
  }
  gl_FragColor = vec4(clamp(1.0 - occ * 1.05 / float(AO_SAMPLES), 0.0, 1.0), min(z, 6e4), 0.0, 1.0);
}
`;
const AO_BLUR_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uDir;
void main() {
  vec2 c = texture2D(tSrc, vUv).rg;
  float s = c.r * 0.2, w = 0.2;
  for (int i = 1; i <= 4; i++) for (float k = -1.0; k <= 1.0; k += 2.0) {
    vec2 q = texture2D(tSrc, vUv + uDir * float(i) * k).rg;
    float g = exp(-float(i * i) * 0.09) * 0.2 * exp(-abs(q.g - c.g) / (c.g * 0.02 + 0.02));
    s += q.r * g; w += g;
  }
  gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
}
`;

// Bloom (Jimenez 2014): 13-tap downsample + tent upsample
const DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uKaris;
varying vec2 vUv;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
float w(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))); }
void main() {
  vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2));
  vec3 d = s(vec2(-2, 0)), e = s(vec2(0, 0)), f = s(vec2(2, 0));
  vec3 g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2));
  vec3 j = s(vec2(-1, 1)), k = s(vec2(1, 1)), l = s(vec2(-1, -1)), m = s(vec2(1, -1));
  vec3 col;
  if (uKaris > 0.5) {
    vec3 g0 = (a + b + d + e) * 0.25, g1 = (b + c + e + f) * 0.25, g2 = (d + e + g + h) * 0.25, g3 = (e + f + h + i) * 0.25, g4 = (j + k + l + m) * 0.25;
    float w0 = w(g0), w1 = w(g1), w2 = w(g2), w3 = w(g3), w4 = w(g4);
    col = (g0 * w0 * 0.125 + g1 * w1 * 0.125 + g2 * w2 * 0.125 + g3 * w3 * 0.125 + g4 * w4 * 0.5) / (w0 * 0.125 + w1 * 0.125 + w2 * 0.125 + w3 * 0.125 + w4 * 0.5);
  } else {
    col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  }
  gl_FragColor = vec4(min(col, vec3(400.0)), 1.0);
}
`;
const UP_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
void main() {
  vec3 c = s(vec2(0)) * 4.0 + (s(vec2(-1, 0)) + s(vec2(1, 0)) + s(vec2(0, -1)) + s(vec2(0, 1))) * 2.0
    + s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1));
  gl_FragColor = vec4(c / 16.0, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tColor, tBloom, tAO;
uniform vec2 uRes, uAOTexel;
uniform float uTime, uExposure, uBloom, uFade, uGrain, uSat, uContrast, uTemp, uVignette, uLens, uAO;
uniform vec3 uFlash, uDip;
uniform mat4 uInvViewProj, uPrevViewProj;
uniform float uMotion, uFocus, uAperture, uMaxCoc;
uniform vec3 uSun, uSunColor;            // uSun: uv.xy, z = 1 in front of the camera
uniform float uGodRays, uFlare;
uniform vec4 uUnder;                     // x: water height at the camera, yz: surface slope, w: active
uniform vec3 uCamPos, uUwFog, uUwSigma, uSunDir;
uniform float uWet;
varying vec2 vUv;
${DEPTH_GLSL}

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

#if TONEMAP == 1
// AgX (Troy Sobotka; polynomial fit by Benjamin Wrensch): photographic roll-off, bright colours fade to white like film
vec3 tone(vec3 v) {
  const mat3 IN = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 OUT = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  v = clamp((log2(max(IN * v, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 a = v * v, b = a * a;
  v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + 0.4298 * a + 0.1191 * v - 0.00232;
  v = pow(max(v, 0.0), vec3(uContrast));
  float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
  return clamp(OUT * (l + (v - l) * uSat), 0.0, 1.0);          // already display encoded
}
#elif TONEMAP == 2
// Khronos PBR Neutral: keeps the base colours of a product or a brand exactly as they were chosen
vec3 tone(vec3 c) {
  float x = min(c.r, min(c.g, c.b)), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= off;
  float peak = max(c.r, max(c.g, c.b));
  if (peak >= 0.76) {
    float np = 1.0 - 0.0576 / (peak - 0.52);
    c *= np / peak;
    c = mix(c, vec3(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
  }
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return toSRGB(clamp(mix(vec3(l), c, uSat), 0.0, 1.0));
}
#else
// ACES (Stephen Hill's fit): deeper contrast, cinema print
vec3 tone(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  c = IN * c;
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
  c = clamp(OUT * c, 0.0, 1.0);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return toSRGB(clamp(mix(vec3(l), c, uSat), 0.0, 1.0));
}
#endif

#ifdef USE_UNDERWATER
float caustic(vec2 p, float t) {
  vec2 q = p + vec2(sin(p.y * 1.7 + t), cos(p.x * 1.3 - t * 0.8)) * 0.4;
  float a = sin(q.x * 3.1 + t * 1.1) * sin(q.y * 2.9 - t * 0.9);
  float b = sin((q.x + q.y) * 2.3 - t * 0.7) * sin((q.x - q.y) * 2.6 + t * 1.3);
  return pow(clamp(1.0 - abs(a + b) * 0.9, 0.0, 1.0), 6.0);
}
// drops running down the lens after surfacing
vec2 lensDrops(vec2 uv, float t, out float rim) {
  vec2 asp = vec2(uRes.x / uRes.y, 1.0), p = uv * asp * 7.0, off = vec2(0.0);
  rim = 0.0;
  for (int l = 0; l < 2; l++) {
    vec2 q = p * (1.0 + float(l) * 0.7) + float(l) * 3.7;
    q.y += t * (0.15 + float(l) * 0.1);
    vec2 id = floor(q), f = fract(q) - 0.5;
    if (hash(id + float(l) * 17.0) > 0.55) {
      vec2 d = f - (vec2(hash(id + 1.3), hash(id + 7.1)) - 0.5) * 0.5;
      float r = 0.12 + 0.2 * hash(id + 3.3), m = smoothstep(r, r * 0.7, length(d));
      off += d * m * 0.35 / (1.0 + float(l));
      rim += smoothstep(r * 0.75, r, length(d)) * m;
    }
  }
  return off / asp;
}
#endif

void main() {
  vec2 uv = vUv;
  float rnd = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0);

#ifdef USE_UNDERWATER
  // which pixels look through water: the camera can be half in, half out
  float under = 0.0, men = 0.0, rim = 0.0;
  if (uUnder.w > 0.5) {
    vec4 np = uInvViewProj * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
    np /= np.w;
    float surf = uUnder.x + dot(uUnder.yz, np.xz - uCamPos.xz) + (sin(uv.x * 9.0 + uTime * 1.3) * 0.6 + sin(uv.x * 23.0 - uTime * 2.1) * 0.3) * 0.0035;
    float dy = np.y - surf;
    under = smoothstep(0.006, -0.006, dy);
    men = exp(-dy * dy / 0.00002);
    uv += under * vec2(sin(uv.y * 23.0 + uTime * 1.7), cos(uv.x * 19.0 + uTime * 1.3)) * 0.0025;
    uv.y += men * 0.004;
  }
  if (uWet > 0.0) uv += lensDrops(uv, uTime, rim) * uWet;
#endif

  float depth = texture2D(tDepth, uv).x;
  float z = viewDepth(depth);
  vec2 cd = uv - 0.5;
  vec3 col;
  bool soft = false;

#ifdef USE_DOF
  // depth of field: circle of confusion in pixels; sharp things in front do not bleed over what is behind them
  float coc = clamp(abs(z - uFocus) / max(z, 1e-3) * uAperture, 0.0, uMaxCoc);
  if (coc > 0.6) {
    soft = true;
    vec3 acc = vec3(0.0);
    float wsum = 0.0;
    for (int i = 0; i < 28; i++) {
      float fi = float(i) + rnd, r = sqrt(fi / 28.0) * coc, a = fi * 2.39996;
      vec2 suv = uv + vec2(cos(a), sin(a)) * r / uRes;
      float sz = viewDepth(texture2D(tDepth, suv).x);
      float sc = clamp(abs(sz - uFocus) / max(sz, 1e-3) * uAperture, 0.0, uMaxCoc);
      float w = sz < z ? smoothstep(r - 1.0, r + 1.0, sc + 0.5) : 1.0;
      acc += min(texture2D(tColor, suv).rgb, vec3(60.0)) * w; wsum += w;
    }
    col = acc / max(wsum, 1e-3);
  }
#endif

#ifdef USE_MOTION
  // motion blur from the camera's own movement (reprojection)
  if (!soft) {
    vec4 wp = uInvViewProj * vec4(uv * 2.0 - 1.0, min(depth, 0.999995) * 2.0 - 1.0, 1.0);
    vec4 pp = uPrevViewProj * (wp / wp.w);
    vec2 vel = (uv - (pp.xy / pp.w * 0.5 + 0.5)) * uMotion;
    float vlen = length(vel * uRes);
    if (vlen > 30.0) vel *= 30.0 / vlen;
    if (vlen > 0.75) {
      soft = true;
      col = vec3(0.0);
      for (int i = 0; i < 8; i++) col += texture2D(tColor, uv + vel * ((float(i) + rnd) / 8.0 - 0.5)).rgb;
      col /= 8.0;
    }
  }
#endif

  if (!soft) {
    // a hint of chromatic aberration toward the corners, only where the picture is sharp
    vec2 ca = cd * dot(cd, cd) * 0.0044 * uLens;
    col = texture2D(tColor, uv).rgb;
    col.r = mix(col.r, texture2D(tColor, uv - ca).r, 0.6);
    col.b = mix(col.b, texture2D(tColor, uv + ca).b, 0.6);
  }

#ifdef USE_AO
  if (depth < 0.99999) {
    // half resolution -> full: only neighbours at the same depth count
    float s = 0.0, w = 1e-4;
    for (int i = 0; i < 4; i++) {
      vec2 q = texture2D(tAO, uv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * uAOTexel).rg;
      float g = exp(-abs(q.g - z) / (z * 0.02 + 0.02)) + 1e-4;
      s += q.r * g; w += g;
    }
    // alpha 0 marks things whose shading is already in their picture (captured splats): no second helping
    float ao = mix(1.0, s / w, uAO * smoothstep(900.0, 250.0, z) * clamp(texture2D(tColor, uv).a, 0.0, 1.0));
    // light that bounces between nearby surfaces keeps some of their colour: occluded is not simply grey
    vec3 tint = col / max(max(col.r, max(col.g, col.b)), 1e-4);
    col *= mix(vec3(ao), pow(vec3(ao), 1.0 - 0.45 * tint), 0.6);
  }
#endif

  col = mix(col, texture2D(tBloom, uv).rgb / 6.0, uBloom);

#ifdef USE_UNDERWATER
  if (under > 0.0) {
    // spectral absorption, in-scattering and light shafts along the view ray
    vec4 wpu = uInvViewProj * vec4(uv * 2.0 - 1.0, min(depth, 0.999999) * 2.0 - 1.0, 1.0);
    vec3 ray = wpu.xyz / wpu.w - uCamPos, rd = normalize(ray);
    float dist = depth >= 0.99999 ? 300.0 : length(ray), shafts = 0.0, span = min(dist, 16.0);
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));      // an even pattern: far less visible than random noise
    for (int i = 0; i < 18; i++) {
      float st = (float(i) + ign) / 18.0 * span;
      vec3 q = uCamPos + rd * st;
      float below = max(uUnder.x - q.y, 0.0);
      shafts += caustic((q.xz + uSunDir.xz / max(uSunDir.y, 0.25) * below) * 0.8, uTime * 0.9) * exp(-below * 0.22) * exp(-st * 0.1);
    }
    vec3 T = exp(-uUwSigma * dist);
    vec3 fogc = uUwFog * (0.85 + 2.5 * shafts) * mix(1.25, 0.55, smoothstep(-0.7, 0.4, -rd.y)) * exp(-uUwSigma * max(uUnder.x - uCamPos.y, 0.0) * 0.5);
    col = mix(col, col * T + fogc * (1.0 - T), under);
  }
  col *= 1.0 - men * 0.3;
  col += rim * uWet * 0.08 * (uSunColor + 0.3);
#endif

#ifdef USE_SUN
  // sun shafts that respect what stands in front of the sun, and a restrained flare
  vec2 asp = vec2(uRes.x / uRes.y, 1.0);
  if (uSun.z > 0.5 && uGodRays > 0.0) {
    vec2 dlt = (uSun.xy - uv) / 40.0, p = uv + dlt * rnd;
    float acc = 0.0, decay = 1.0;
    for (int i = 0; i < 40; i++) {
      p += dlt;
      if (p.x > 0.0 && p.y > 0.0 && p.x < 1.0 && p.y < 1.0) acc += step(0.99999, texture2D(tDepth, p).x) * exp(-length((p - uSun.xy) * asp) * 9.0) * decay;
      decay *= 0.965;
    }
    col += uSunColor * acc * (uGodRays / 40.0) * 6.0 * exp(-length((uv - uSun.xy) * asp) * 1.6);
  }
  if (uSun.z > 0.5 && uFlare > 0.0) {
    float vis = 0.0;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      vec2 q = uSun.xy + vec2(cos(a), sin(a)) * 0.006 * (1.0 + float(i & 1)) / asp;
      if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) vis += step(0.99999, texture2D(tDepth, q).x) / 12.0;
    }
    vec2 axis = vec2(0.5) - uSun.xy;
    vec3 fl = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float fi = float(i), r = 0.012 + 0.022 * fract(fi * 0.618 + 0.2);
      float dd = length((uv - (uSun.xy + axis * (0.7 + fi * 0.66))) * asp);
      fl += (0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + fi * 0.17))) * smoothstep(r, r * 0.55, dd) * 0.022;
    }
    col += uSunColor * (fl + exp(-length((uv - uSun.xy) * asp) * 7.0) * 0.08) * vis * uFlare;
  }
#endif

  col += uFlash;
  col *= uExposure * vec3(1.0 + 0.10 * uTemp, 1.0, 1.0 - 0.12 * uTemp);
  col = tone(col);
  col *= mix(1.0 - uVignette, 1.0, smoothstep(1.25, 0.35, length(cd * vec2(1.0, 0.85)) * 1.45));
  col = mix(uDip, col, uFade);
  col += (hash(gl_FragCoord.xy * 0.71 + fract(uTime) * 357.0) - 0.5) * uGrain + (rnd - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}
`;

const V2 = () => ({ value: new THREE.Vector2() }), V3 = () => ({ value: new THREE.Vector3() }), V4 = () => ({ value: new THREE.Vector4() });
const M4 = () => ({ value: new THREE.Matrix4() }), COL = () => ({ value: new THREE.Color() }), F = (v = 0) => ({ value: v }), T = () => ({ value: null });
const fsm = (fragmentShader, uniforms, extra = {}) => new FSQuad(new THREE.ShaderMaterial({
  uniforms, vertexShader: FS_VERT, fragmentShader, depthTest: false, depthWrite: false, ...extra,
}));

export const TONEMAPS = { aces: 0, agx: 1, neutral: 2 };

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
// The scene as seen from below the plane y = level: sets up camera m, and `matrix` from world to its picture (water, floors)
// slack: how far below the plane things still count (water: a little, so that no gap shows at its edge; floors: less than nothing)
export function mirrorCamera(cam, level, m, matrix, slack = 0.02) {
  m.near = cam.near; m.far = cam.far;
  m.position.set(cam.position.x, 2 * level - cam.position.y, cam.position.z);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
  m.up.set(up.x, -up.y, up.z);
  m.lookAt(m.position.x + fwd.x, m.position.y - fwd.y, m.position.z + fwd.z);
  m.updateMatrixWorld();
  // the same lens, including the picture shift that keeps the subject clear of the panel (mirrored left-right)
  m.projectionMatrix.copy(cam.projectionMatrix);
  m.projectionMatrix.elements[8] *= -1;
  matrix.copy(BIAS).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
  // oblique near plane at the mirror: nothing below it ends up in the reflection
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), slack - level).applyMatrix4(m.matrixWorldInverse);
  const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant), pm = m.projectionMatrix.elements;
  const q = new THREE.Vector4((Math.sign(clip.x) + pm[8]) / pm[0], (Math.sign(clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
  clip.multiplyScalar(2 / clip.dot(q));
  pm[2] = clip.x; pm[6] = clip.y; pm[10] = clip.z + 1; pm[14] = clip.w;
  m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
}

export class Pipeline {
  // features: { ao, dof, motion, sun, underwater } · tonemap: 'agx' | 'aces' | 'neutral'
  constructor(renderer, { scene, camera, features = {}, tonemap = 'agx' }) {
    this.r = renderer;
    this.scene = scene;
    this.camera = camera;
    this.features = { ao: true, dof: false, motion: true, sun: false, underwater: false, ...features };
    this.water = null;                       // { scene, uniforms: { uRefrTex, uReflTex, uReflMatrix }, level, inView(camera) }
    this.overlay = null;                     // a scene drawn after the water: spray, mist, soft particles
    this.beforeReflection = null;            // (true) before and (false) after the mirrored render, e.g. to hide the sun disc
    this.mirrors = [];                       // [{ render(renderer, scene, camera) }]: drawn before the picture (PolishedFloor)

    // photography: safe to change every frame
    this.exposure = 1; this.contrast = 1.34; this.sat = 1.26; this.temp = 0.04; this.vignette = 0.12; this.grain = 0.012; this.lens = 1;
    this.bloom = 0.045; this.motion = 0.35;
    this.focus = 10; this.aperture = 0; this.maxCoc = 14;
    this.ao = 0.85; this.aoRadius = 0.9;     // metres: about the size of the gaps that should darken
    this.godRays = 0; this.flare = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0); this.sunColor = new THREE.Color(0, 0, 0);
    this.fade = 1; this.dip = new THREE.Color(0.96, 0.95, 0.93); this.flash = new THREE.Color(0, 0, 0);
    this.under = new THREE.Vector4(); this.underwater = false; this.uwFog = new THREE.Color(); this.uwSigma = new THREE.Vector3(0.46, 0.12, 0.11); this.wet = 0;
    this.samples = 4; this.reflScale = 0.5; this.aoSamples = 14;

    this.mirrorCam = new THREE.PerspectiveCamera();
    this.reflMatrix = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4(); this.prevViewProj = new THREE.Matrix4(); this.invViewProj = new THREE.Matrix4();
    this.first = true;

    this.copyQ = fsm(COPY_FRAG, { tColor: T(), tDepth: T(), uNearFar: V2() });
    this.aoQ = fsm(AO_FRAG, { tDepth: T(), uNearFar: V2(), uInvProj: M4(), uTexel: V2(), uRadius: F(1), uAspect: F(1), uTanHalf: F(1) }, { defines: { AO_SAMPLES: this.aoSamples } });
    this.blurQ = fsm(AO_BLUR_FRAG, { tSrc: T(), uDir: V2() });
    this.downQ = fsm(DOWN_FRAG, { tSrc: T(), uTexel: V2(), uKaris: F(0) });
    this.upQ = fsm(UP_FRAG, { tSrc: T(), uTexel: V2() }, { blending: THREE.AdditiveBlending, transparent: true });
    this.compQ = fsm(COMPOSITE_FRAG, {
      tColor: T(), tDepth: T(), tBloom: T(), tAO: T(), uRes: V2(), uAOTexel: V2(), uNearFar: V2(), uTime: F(), uExposure: F(1), uBloom: F(), uFade: F(1),
      uGrain: F(), uSat: F(1), uContrast: F(1), uTemp: F(), uVignette: F(), uLens: F(1), uAO: F(), uFlash: COL(), uDip: COL(),
      uInvViewProj: M4(), uPrevViewProj: M4(), uMotion: F(), uFocus: F(10), uAperture: F(), uMaxCoc: F(14),
      uSun: V3(), uSunColor: COL(), uGodRays: F(), uFlare: F(), uUnder: V4(), uCamPos: V3(), uUwFog: COL(), uUwSigma: V3(), uSunDir: V3(), uWet: F(),
    }, { defines: { TONEMAP: TONEMAPS[tonemap] ?? 1 } });
    this.applyFeatures();
  }

  // call after changing this.features or this.aoSamples (shaders are recompiled)
  applyFeatures() {
    const d = this.compQ.material.defines, set = (k, on) => { if (on) d[k] = 1; else delete d[k]; };
    set('USE_AO', this.features.ao); set('USE_DOF', this.features.dof); set('USE_MOTION', this.features.motion);
    set('USE_SUN', this.features.sun); set('USE_UNDERWATER', this.features.underwater);
    this.aoQ.material.defines.AO_SAMPLES = this.aoSamples;
    this.compQ.material.needsUpdate = this.aoQ.material.needsUpdate = true;
  }

  setSize(w, h, dpr) {
    const W = (this.w = Math.max(2, Math.floor(w * dpr))), H = (this.h = Math.max(2, Math.floor(h * dpr)));
    for (const t of this.targets || []) { t.depthTexture?.dispose(); t.dispose(); }
    this.targets = [];
    const half = THREE.HalfFloatType;
    const mk = (a, b, o) => { const t = new THREE.WebGLRenderTarget(Math.max(2, Math.floor(a)), Math.max(2, Math.floor(b)), { type: half, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }); this.targets.push(t); return t; };
    this.rt = mk(W, H, { samples: this.samples, depthBuffer: true, stencilBuffer: false });
    this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.aoA = this.aoB = null;
    if (this.features.ao) {
      const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
      this.aoA = mk(W / 2, H / 2, near); this.aoB = mk(W / 2, H / 2, near);
    }
    this.bloomRTs = [];
    for (let i = 0, bw = W, bh = H; i < 6; i++) { bw /= 2; bh /= 2; this.bloomRTs.push(mk(bw, bh, {})); }
    this.copyRT = this.reflRT = null;
    if (this.water) this.makeWaterTargets(mk);
    this.first = true;
  }

  makeWaterTargets(mk) {
    this.copyRT = mk(this.w, this.h, { minFilter: THREE.NearestFilter });
    // mipmaps + anisotropy: distant reflections stay stable while the camera moves
    this.reflRT = mk(this.w * this.reflScale, this.h * this.reflScale, {
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true, samples: this.samples, anisotropy: this.r.capabilities.getMaxAnisotropy(),
    });
    this.water.uniforms.uRefrTex.value = this.copyRT.texture;
    this.water.uniforms.uReflTex.value = this.reflRT.texture;
  }

  render(time) {
    const r = this.r, cam = this.camera, u = (q) => q.material.uniforms, f = this.features;
    cam.updateMatrixWorld();
    this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.invViewProj.copy(this.viewProj).invert();
    if (this.first) { this.prevViewProj.copy(this.viewProj); this.first = false; }

    r.autoClear = true;
    for (const m of this.mirrors) m.render(r, this.scene, cam);
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 1);
    r.render(this.scene, cam);
    this.calls = r.info.render.calls; this.triangles = r.info.render.triangles;

    if (this.water && !this.copyRT) this.setSize(this.w, this.h, 1);
    if (this.water && this.water.inView(cam)) {
      const shadows = r.shadowMap.needsUpdate;
      if (!this.underwater) {
        mirrorCamera(cam, this.water.level || 0, this.mirrorCam, this.reflMatrix);
        this.beforeReflection?.(true);
        r.shadowMap.needsUpdate = false;
        r.setRenderTarget(this.reflRT);
        r.render(this.scene, this.mirrorCam);
        r.shadowMap.needsUpdate = shadows;
        this.beforeReflection?.(false);
        this.water.uniforms.uReflMatrix.value.copy(this.reflMatrix);
      }
      const c = u(this.copyQ);
      c.tColor.value = this.rt.texture; c.tDepth.value = this.rt.depthTexture; c.uNearFar.value.set(cam.near, cam.far);
      this.copyQ.render(r, this.copyRT);
      r.autoClear = false;
      r.setRenderTarget(this.rt);
      r.render(this.water.scene, cam);
      r.autoClear = true;
    }
    if (this.overlay) {
      r.autoClear = false;
      r.setRenderTarget(this.rt);
      r.render(this.overlay, cam);
      r.autoClear = true;
    }

    if (f.ao && this.aoA) {
      const a = u(this.aoQ), w = this.aoA.width, h = this.aoA.height;
      a.tDepth.value = this.rt.depthTexture; a.uNearFar.value.set(cam.near, cam.far); a.uInvProj.value.copy(cam.projectionMatrixInverse);
      a.uTexel.value.set(1 / w, 1 / h); a.uRadius.value = this.aoRadius; a.uAspect.value = this.w / this.h; a.uTanHalf.value = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
      this.aoQ.render(r, this.aoA);
      const b = u(this.blurQ);
      b.tSrc.value = this.aoA.texture; b.uDir.value.set(1 / w, 0); this.blurQ.render(r, this.aoB);
      b.tSrc.value = this.aoB.texture; b.uDir.value.set(0, 1 / h); this.blurQ.render(r, this.aoA);
    }

    let src = this.rt;
    for (const [i, t] of this.bloomRTs.entries()) {
      const d = u(this.downQ);
      d.tSrc.value = src.texture; d.uTexel.value.set(1 / src.width, 1 / src.height); d.uKaris.value = i ? 0 : 1;
      this.downQ.render(r, t);
      src = t;
    }
    r.autoClear = false;
    for (let i = this.bloomRTs.length - 1; i > 0; i--) {
      const s = u(this.upQ), t = this.bloomRTs[i];
      s.tSrc.value = t.texture; s.uTexel.value.set(1 / t.width, 1 / t.height);
      this.upQ.render(r, this.bloomRTs[i - 1]);
    }
    r.autoClear = true;

    const c = u(this.compQ), k = this.h / 1000;
    c.tColor.value = this.rt.texture; c.tDepth.value = this.rt.depthTexture; c.tBloom.value = this.bloomRTs[0].texture; c.tAO.value = this.aoA?.texture || null;
    c.uRes.value.set(this.w, this.h); c.uNearFar.value.set(cam.near, cam.far);
    if (this.aoA) c.uAOTexel.value.set(1 / this.aoA.width, 1 / this.aoA.height);
    c.uTime.value = time % 1000; c.uExposure.value = this.exposure; c.uBloom.value = this.bloom; c.uFade.value = this.fade; c.uGrain.value = this.grain;
    c.uSat.value = this.sat; c.uContrast.value = this.contrast; c.uTemp.value = this.temp; c.uVignette.value = this.vignette; c.uLens.value = this.lens; c.uAO.value = this.ao;
    c.uFlash.value.copy(this.flash); c.uDip.value.copy(this.dip);
    c.uInvViewProj.value.copy(this.invViewProj); c.uPrevViewProj.value.copy(this.prevViewProj); c.uMotion.value = this.motion;
    c.uFocus.value = this.focus; c.uAperture.value = this.aperture * k; c.uMaxCoc.value = this.maxCoc * k;
    if (f.sun) {
      const sp = cam.position.clone().addScaledVector(this.sunDir, 5000).project(cam);
      const front = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).dot(this.sunDir) > 0;
      c.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, front ? 1 : 0);
      c.uSunColor.value.copy(this.sunColor);
      c.uGodRays.value = this.underwater ? 0 : this.godRays; c.uFlare.value = this.underwater ? 0 : this.flare;
    }
    if (f.underwater) {
      c.uUnder.value.copy(this.under); c.uCamPos.value.copy(cam.position); c.uUwFog.value.copy(this.uwFog); c.uUwSigma.value.copy(this.uwSigma);
      c.uSunDir.value.copy(this.sunDir); c.uWet.value = this.wet; c.uSunColor.value.copy(this.sunColor);
    }
    this.compQ.render(r, null);
    this.prevViewProj.copy(this.viewProj);
  }
}
