import * as THREE from 'three';
import { FSQuad, FS_VERT } from './util.js';

const COPY_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tColor, vUv).rgb, texture2D(tDepth, vUv).x);
}
`;

// Bloom (Jimenez 2014 style): 13-tap downsample + tent upsample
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
uniform float uRadius;
varying vec2 vUv;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel * uRadius).rgb; }
void main() {
  vec3 c = s(vec2(0)) * 4.0 + (s(vec2(-1, 0)) + s(vec2(1, 0)) + s(vec2(0, -1)) + s(vec2(0, 1))) * 2.0
    + s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1));
  gl_FragColor = vec4(c / 16.0, 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tBloom;
uniform vec2 uRes;
uniform float uTime;
uniform float uExposure;
uniform float uBloom;
uniform vec3 uSun;          // sun uv.xy, z = in front (0/1)
uniform vec3 uSunColor;
uniform float uGodRays;
uniform float uFlare;
uniform mat4 uInvViewProj;
uniform mat4 uPrevViewProj;
uniform float uMotion;
uniform float uFade;
uniform vec4 uUnder;      // x: water height at camera, y/z: surface slope, w: active
uniform vec3 uCamPos;
uniform vec3 uUwFog;
uniform vec3 uUwSigma;
uniform vec3 uSunDir;
uniform float uWet;
varying vec2 vUv;


float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 ACES(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  return clamp(OUT * RRTAndODTFit(IN * c), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float caustic2(vec2 p, float t) {
  vec2 q = p + vec2(sin(p.y * 1.7 + t), cos(p.x * 1.3 - t * 0.8)) * 0.4;
  float a = sin(q.x * 3.1 + t * 1.1) * sin(q.y * 2.9 - t * 0.9);
  float b = sin((q.x + q.y) * 2.3 - t * 0.7) * sin((q.x - q.y) * 2.6 + t * 1.3);
  return pow(clamp(1.0 - abs(a + b) * 0.9, 0.0, 1.0), 6.0);
}
// drops on the lens after surfacing
vec2 lensDrops(vec2 uv, float t, out float rim) {
  vec2 asp = vec2(uRes.x / uRes.y, 1.0);
  vec2 p = uv * asp * 7.0;
  vec2 off = vec2(0.0);
  rim = 0.0;
  for (int l = 0; l < 2; l++) {
    vec2 q = p * (1.0 + float(l) * 0.7) + float(l) * 3.7;
    q.y += t * (0.15 + float(l) * 0.1);
    vec2 id = floor(q), f = fract(q) - 0.5;
    float h = hash(id + float(l) * 17.0);
    if (h > 0.55) {
      vec2 c = (vec2(hash(id + 1.3), hash(id + 7.1)) - 0.5) * 0.5;
      float r = 0.12 + 0.2 * hash(id + 3.3);
      vec2 d = f - c;
      float m = smoothstep(r, r * 0.7, length(d));
      off += d * m * 0.35 / (1.0 + float(l));
      rim += smoothstep(r * 0.75, r, length(d)) * m;
    }
  }
  return off / asp;
}

void main() {
  vec2 uv = vUv;
  float rnd = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0);

  // ---- which pixels look through water (camera under / at the surface) ----
  float under = 0.0, men = 0.0;
  if (uUnder.w > 0.5) {
    vec4 np = uInvViewProj * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
    np /= np.w;
    float surf = uUnder.x + dot(uUnder.yz, np.xz - uCamPos.xz);
    // the waterline on the lens wobbles with the small waves running over it; thin meniscus along it
    surf += (sin(uv.x * 9.0 + uTime * 1.3) * 0.6 + sin(uv.x * 23.0 - uTime * 2.1) * 0.3) * 0.0035;
    float dy = np.y - surf;
    under = smoothstep(0.006, -0.006, dy);
    men = exp(-dy * dy / 0.00002);
    uv += under * vec2(sin(uv.y * 23.0 + uTime * 1.7), cos(uv.x * 19.0 + uTime * 1.3)) * 0.0025;
    uv.y += men * 0.004;
  }
  float rim = 0.0;
  if (uWet > 0.0) uv += lensDrops(uv, uTime, rim) * uWet;
  float depth = texture2D(tDepth, uv).x;

  // ---- camera motion blur (reprojection) ----
  vec3 col;
  vec4 ndc = vec4(uv * 2.0 - 1.0, min(depth, 0.999995) * 2.0 - 1.0, 1.0);
  vec4 wp = uInvViewProj * ndc; wp /= wp.w;
  vec4 pp = uPrevViewProj * wp;
  vec2 puv = pp.xy / pp.w * 0.5 + 0.5;
  vec2 vel = (uv - puv) * uMotion;
  float vlen = length(vel * uRes);
  if (vlen > 40.0) vel *= 40.0 / vlen;
  if (vlen > 0.75) {
    col = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float t = (float(i) + rnd) / 8.0 - 0.5;
      col += texture2D(tColor, uv + vel * t).rgb;
    }
    col /= 8.0;
  } else {
    col = texture2D(tColor, uv).rgb;
  }

  // ---- subtle chromatic aberration toward the edges ----
  vec2 cd = (uv - 0.5);
  float ca = dot(cd, cd) * 0.0035;
  col.r = mix(col.r, texture2D(tColor, uv - cd * ca * 2.0).r, 0.6);
  col.b = mix(col.b, texture2D(tColor, uv + cd * ca * 2.0).b, 0.6);

  // ---- bloom ----
  vec3 bloom = texture2D(tBloom, uv).rgb / 6.0;
  col = mix(col, bloom, uBloom);

  // ---- under water: spectral absorption, in-scattering, light shafts ----
  if (under > 0.0) {
    vec4 wpu = uInvViewProj * vec4(uv * 2.0 - 1.0, min(depth, 0.999999) * 2.0 - 1.0, 1.0);
    wpu /= wpu.w;
    vec3 ray = wpu.xyz - uCamPos;
    float dist = depth >= 0.99999 ? 300.0 : length(ray);
    vec3 rd = normalize(ray);
    float shafts = 0.0;
    float span = min(dist, 16.0);
    for (int i = 0; i < 10; i++) {
      float st = (float(i) + rnd) / 10.0 * span;
      vec3 pp = uCamPos + rd * st;
      float below = max(uUnder.x - pp.y, 0.0);
      vec2 qq = pp.xz + uSunDir.xz / max(uSunDir.y, 0.25) * below;
      shafts += caustic2(qq * 0.8, uTime * 0.9) * exp(-below * 0.22) * exp(-st * 0.1);
    }
    shafts /= 10.0;
    vec3 T = exp(-uUwSigma * dist);
    float camDepth = max(uUnder.x - uCamPos.y, 0.0);
    vec3 fogc = uUwFog * (0.85 + 4.5 * shafts) * mix(1.25, 0.55, smoothstep(-0.7, 0.4, -rd.y)) * exp(-uUwSigma * camDepth * 0.5);
    vec3 uw = col * T + fogc * (1.0 - T);
    col = mix(col, uw, under);
  }
  col *= 1.0 - men * 0.3;

  // ---- sun: occlusion-aware god rays + lens flare ----
  vec2 aspect = vec2(uRes.x / uRes.y, 1.0);
  if (uSun.z > 0.5 && uGodRays > 0.0) {
    vec2 sunUv = uSun.xy;
    vec2 dlt = (sunUv - uv) / 48.0;
    vec2 p = uv + dlt * rnd;
    float acc = 0.0, decay = 1.0;
    for (int i = 0; i < 48; i++) {
      p += dlt;
      if (p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) { decay *= 0.97; continue; }
      float sky = step(0.99999, texture2D(tDepth, p).x);
      float near = exp(-length((p - sunUv) * aspect) * 9.0);
      acc += sky * near * decay;
      decay *= 0.97;
    }
    float distSun = length((uv - sunUv) * aspect);
    col += uSunColor * acc * (uGodRays / 48.0) * 6.0 * exp(-distSun * 1.6);
  }
  if (uSun.z > 0.5 && uFlare > 0.0) {
    vec2 sunUv = uSun.xy;
    float vis = 0.0;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5236;
      vec2 o = vec2(cos(a), sin(a)) * 0.006 * (1.0 + float(i - (i / 2) * 2));
      vec2 q = sunUv + o / aspect;
      if (q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0) vis += step(0.99999, texture2D(tDepth, q).x);
    }
    vis /= 12.0;
    vec2 axis = vec2(0.5) - sunUv;
    vec3 fl = vec3(0.0);
    for (int i = 0; i < 6; i++) {
      float fi = float(i);
      float k = 0.35 + fi * 0.33 + (fi > 3.0 ? 0.4 : 0.0);
      vec2 gp = sunUv + axis * k * 2.0;
      float r = 0.012 + 0.022 * fract(fi * 0.618 + 0.2) + (fi == 4.0 ? 0.05 : 0.0);
      float dd = length((uv - gp) * aspect);
      float ring = smoothstep(r, r * 0.55, dd) * (fi == 4.0 ? 0.25 : 1.0);
      vec3 tint = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + fi * 0.17));
      fl += tint * ring * 0.045;
    }
    float glare = exp(-length((uv - sunUv) * aspect) * 7.0) * 0.08;
    float streak = exp(-abs((uv.y - sunUv.y)) * 220.0) * exp(-abs(uv.x - sunUv.x) * 3.0) * 0.06;
    col += uSunColor * (fl + glare + streak) * vis * uFlare;
  }

  col += rim * uWet * 0.08 * (uSunColor + 0.3);

  // ---- exposure & tonemapping ----
  col *= uExposure;
  col = ACES(col);

  // ---- grading: gentle filmic contrast & warm highlights / cool shadows ----
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, 1.12);
  col *= mix(vec3(0.97, 1.0, 1.04), vec3(1.03, 1.0, 0.96), smoothstep(0.1, 0.8, l));
  col = clamp(col, 0.0, 1.0);

  // vignette
  float vig = smoothstep(1.25, 0.35, length(cd * vec2(1.0, 0.85)) * 1.45);
  col *= mix(0.72, 1.0, vig);

  col = toSRGB(col);
  // grain + dithering
  float g = hash(gl_FragCoord.xy * 0.71 + fract(uTime) * 357.0) - 0.5;
  col += g * 0.022 + (rnd - 0.5) / 255.0;
  col *= uFade;
  gl_FragColor = vec4(col, 1.0);
}
`;

export class Pipeline {
  constructor(renderer, { scene, camera, ocean, sky, sun, sunDirRef }) {
    this.r = renderer;
    this.scene = scene;
    this.camera = camera;
    this.ocean = ocean;
    this.sky = sky;
    this.sun = sun;
    this.sunDir = sunDirRef;
    this.mirrorCam = new THREE.PerspectiveCamera();
    this.mirrorCam.layers.set(0);
    this.reflMatrix = new THREE.Matrix4();
    this.prevViewProj = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4();
    this.invViewProj = new THREE.Matrix4();
    this.exposure = 0.5;
    this.godRays = 0.6;
    this.flare = 1.0;
    this.bloomStrength = 0.05;
    this.fade = 0;
    this.motion = 0.6;
    this.reflScale = 0.5;
    this.samples = 4;

    const fsm = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({
      uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false, ...extra,
    });
    this.copyQuad = new FSQuad(fsm(COPY_FRAG, { tColor: { value: null }, tDepth: { value: null } }));
    this.downQuad = new FSQuad(fsm(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } }));
    this.upQuad = new FSQuad(fsm(UP_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1 } }, {
      blending: THREE.AdditiveBlending, transparent: true,
    }));
    this.compQuad = new FSQuad(fsm(COMPOSITE_FRAG, {
      tColor: { value: null }, tDepth: { value: null }, tBloom: { value: null },
      uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uExposure: { value: 1 }, uBloom: { value: 0.05 },
      uSun: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() }, uGodRays: { value: 0.6 }, uFlare: { value: 1 },
      uInvViewProj: { value: new THREE.Matrix4() }, uPrevViewProj: { value: new THREE.Matrix4() }, uMotion: { value: 0.6 },
      uFade: { value: 0 },
      uUnder: { value: new THREE.Vector4() }, uCamPos: { value: new THREE.Vector3() },
      uUwFog: { value: new THREE.Color() }, uUwSigma: { value: new THREE.Vector3(0.46, 0.12, 0.11) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uWet: { value: 0 },
    }));
    this.fxScene = null;
    this.underwater = false;
    this.under = new THREE.Vector4();
    this.uwFog = new THREE.Color();
    this.uwSigma = new THREE.Vector3(0.46, 0.12, 0.11);
    this.wet = 0;
    this.exposureMul = 1;
    this.rt = null;
  }

  setSize(w, h, dpr) {
    this.w = Math.max(2, Math.floor(w * dpr));
    this.h = Math.max(2, Math.floor(h * dpr));
    const W = this.w, H = this.h;
    const dispose = (t) => t && t.dispose();
    dispose(this.rt); dispose(this.copyRT); dispose(this.reflRT);
    (this.bloomRTs || []).forEach(dispose);

    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true, stencilBuffer: false });
    this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType);
    this.copyRT = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.LinearFilter });
    const rw = Math.max(2, Math.floor(W * this.reflScale)), rh = Math.max(2, Math.floor(H * this.reflScale));
    // anti-aliased + anisotropically filtered: distant reflections stay stable while the camera moves
    this.reflRT = new THREE.WebGLRenderTarget(rw, rh, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: true,
      samples: this.samples, anisotropy: this.r.capabilities.getMaxAnisotropy(),
    });
    this.bloomRTs = [];
    let bw = W, bh = H;
    for (let i = 0; i < 6; i++) {
      bw = Math.max(2, Math.floor(bw / 2)); bh = Math.max(2, Math.floor(bh / 2));
      this.bloomRTs.push(new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter }));
    }
    this.ocean.uniforms.uRefrTex.value = this.copyRT.texture;
    this.ocean.uniforms.uReflTex.value = this.reflRT.texture;
  }

  updateMirror() {
    const cam = this.camera, m = this.mirrorCam;
    m.fov = cam.fov; m.aspect = cam.aspect; m.near = cam.near; m.far = cam.far;
    m.position.copy(cam.position); m.position.y = -cam.position.y;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const target = cam.position.clone().add(fwd); target.y = -target.y;
    m.up.set(up.x, -up.y, up.z);
    m.lookAt(target);
    m.updateMatrixWorld();
    m.updateProjectionMatrix();
    this.reflMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.reflMatrix.multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // oblique near plane at y = 0 (clip everything below the water)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05);
    plane.applyMatrix4(m.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = m.projectionMatrix.elements;
    const q = new THREE.Vector4(
      (Math.sign(clip.x) + pm[8]) / pm[0],
      (Math.sign(clip.y) + pm[9]) / pm[5],
      -1.0,
      (1.0 + pm[10]) / pm[14],
    );
    clip.multiplyScalar(2.0 / clip.dot(q));
    pm[2] = clip.x; pm[6] = clip.y; pm[10] = clip.z + 1.0; pm[14] = clip.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
  }

  render(time) {
    const r = this.r, cam = this.camera;
    cam.updateMatrixWorld();
    this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.invViewProj.copy(this.viewProj).invert();

    r.autoClear = true;
    // 1. opaque scene (+ shadow map refresh)
    r.shadowMap.needsUpdate = true;
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 1);
    r.render(this.scene, cam);

    // 2. planar reflection (no sun disk – analytic glints in water shader); not needed under water
    if (!this.underwater) {
      this.updateMirror();
      this.sky.material.uniforms.uSunDisk.value = 0;
      r.setRenderTarget(this.reflRT);
      r.render(this.scene, this.mirrorCam);
      this.sky.material.uniforms.uSunDisk.value = 1;
      this.ocean.uniforms.uReflMatrix.value.copy(this.reflMatrix);
    }

    // 3. copy colour + depth for refraction
    this.copyQuad.material.uniforms.tColor.value = this.rt.texture;
    this.copyQuad.material.uniforms.tDepth.value = this.rt.depthTexture;
    this.copyQuad.render(r, this.copyRT);

    // 4. water on top of the opaque buffer
    r.autoClear = false;
    r.setRenderTarget(this.rt);
    r.render(this.ocean.scene, cam);
    if (this.fxScene) r.render(this.fxScene, cam);
    r.autoClear = true;

    // 5. bloom
    let src = this.rt.texture, sw = this.w, sh = this.h;
    for (let i = 0; i < this.bloomRTs.length; i++) {
      const u = this.downQuad.material.uniforms;
      u.tSrc.value = src; u.uTexel.value.set(1 / sw, 1 / sh); u.uKaris.value = i === 0 ? 1 : 0;
      this.downQuad.render(r, this.bloomRTs[i]);
      src = this.bloomRTs[i].texture; sw = this.bloomRTs[i].width; sh = this.bloomRTs[i].height;
    }
    r.autoClear = false;
    for (let i = this.bloomRTs.length - 1; i > 0; i--) {
      const u = this.upQuad.material.uniforms;
      u.tSrc.value = this.bloomRTs[i].texture;
      u.uTexel.value.set(1 / this.bloomRTs[i].width, 1 / this.bloomRTs[i].height);
      this.upQuad.render(r, this.bloomRTs[i - 1]);
    }
    r.autoClear = true;

    // 6. composite to screen
    const cu = this.compQuad.material.uniforms;
    cu.tColor.value = this.rt.texture;
    cu.tDepth.value = this.rt.depthTexture;
    cu.tBloom.value = this.bloomRTs[0].texture;
    cu.uRes.value.set(this.w, this.h);
    cu.uTime.value = time;
    cu.uExposure.value = this.exposure * this.exposureMul;
    cu.uBloom.value = this.bloomStrength;
    cu.uGodRays.value = this.godRays;
    cu.uFlare.value = this.flare;
    cu.uMotion.value = this.motion;
    cu.uFade.value = this.fade;
    cu.uInvViewProj.value.copy(this.invViewProj);
    cu.uPrevViewProj.value.copy(this.prevViewProj);
    cu.uUnder.value.copy(this.under);
    cu.uCamPos.value.copy(cam.position);
    cu.uUwFog.value.copy(this.uwFog);
    cu.uUwSigma.value.copy(this.uwSigma);
    cu.uSunDir.value.copy(this.sunDir);
    cu.uWet.value = this.wet;
    if (this.underwater) { cu.uGodRays.value = 0; cu.uFlare.value = 0; }
    const sp = cam.position.clone().addScaledVector(this.sunDir, 5000).project(cam);
    const inFront = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).dot(this.sunDir) > 0;
    cu.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, inFront ? 1 : 0);
    cu.uSunColor.value.copy(this.sun.color).multiplyScalar(0.06 * this.sun.intensity);
    this.compQuad.render(r, null);
    this.prevViewProj.copy(this.viewProj);
  }
}
