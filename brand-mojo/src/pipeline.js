import * as THREE from 'three';
import { FSQuad, FS_VERT } from './util.js';

// The D3GENERATE pipeline, trimmed for a world without a sun or water:
// HDR scene (MSAA) -> bloom (13-tap down / tent up) -> composite (motion blur, CA, ACES, grade, vignette, grain).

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
uniform mat4 uInvViewProj;
uniform mat4 uPrevViewProj;
uniform float uMotion;
uniform float uFade;
uniform float uGrain;
uniform float uSat;
uniform vec3 uFlash;
varying vec2 vUv;

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 RRTAndODTFit(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 ACES(vec3 c) {
  const mat3 IN = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 OUT = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  return clamp(OUT * RRTAndODTFit(IN * c), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

void main() {
  vec2 uv = vUv;
  float rnd = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0);
  float depth = texture2D(tDepth, uv).x;

  // camera motion blur (reprojection)
  vec3 col;
  vec4 ndc = vec4(uv * 2.0 - 1.0, min(depth, 0.999995) * 2.0 - 1.0, 1.0);
  vec4 wp = uInvViewProj * ndc; wp /= wp.w;
  vec4 pp = uPrevViewProj * wp;
  vec2 puv = pp.xy / pp.w * 0.5 + 0.5;
  vec2 vel = (uv - puv) * uMotion;
  float vlen = length(vel * uRes);
  if (vlen > 30.0) vel *= 30.0 / vlen;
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

  // a hint of chromatic aberration toward the edges
  vec2 cd = (uv - 0.5);
  float ca = dot(cd, cd) * 0.0022;
  col.r = mix(col.r, texture2D(tColor, uv - cd * ca * 2.0).r, 0.6);
  col.b = mix(col.b, texture2D(tColor, uv + cd * ca * 2.0).b, 0.6);

  vec3 bloom = texture2D(tBloom, uv).rgb / 6.0;
  col = mix(col, bloom, uBloom);
  col += uFlash;

  col *= uExposure;
  col = ACES(col);

  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat);
  col *= mix(vec3(0.99, 1.0, 1.015), vec3(1.02, 1.0, 0.975), smoothstep(0.1, 0.8, l));
  col = clamp(col, 0.0, 1.0);

  float vig = smoothstep(1.25, 0.35, length(cd * vec2(1.0, 0.85)) * 1.45);
  col *= mix(0.84, 1.0, vig);

  col = toSRGB(col);
  float g = hash(gl_FragCoord.xy * 0.71 + fract(uTime) * 357.0) - 0.5;
  col += g * uGrain + (rnd - 0.5) / 255.0;
  col *= uFade;
  gl_FragColor = vec4(col, 1.0);
}
`;

export class Pipeline {
  constructor(renderer, { scene, camera }) {
    this.r = renderer;
    this.scene = scene;
    this.camera = camera;
    this.prevViewProj = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4();
    this.invViewProj = new THREE.Matrix4();
    this.exposure = 1.0;
    this.bloomStrength = 0.05;
    this.fade = 0;
    this.motion = 0.35;
    this.grain = 0.012;
    this.sat = 1.04;
    this.flash = new THREE.Color(0, 0, 0);
    this.samples = 4;

    const fsm = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({
      uniforms, vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false, ...extra,
    });
    this.downQuad = new FSQuad(fsm(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } }));
    this.upQuad = new FSQuad(fsm(UP_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1 } }, {
      blending: THREE.AdditiveBlending, transparent: true,
    }));
    this.compQuad = new FSQuad(fsm(COMPOSITE_FRAG, {
      tColor: { value: null }, tDepth: { value: null }, tBloom: { value: null },
      uRes: { value: new THREE.Vector2() }, uTime: { value: 0 }, uExposure: { value: 1 }, uBloom: { value: 0.05 },
      uInvViewProj: { value: new THREE.Matrix4() }, uPrevViewProj: { value: new THREE.Matrix4() }, uMotion: { value: 0.35 },
      uFade: { value: 0 }, uGrain: { value: 0.012 }, uSat: { value: 1 }, uFlash: { value: new THREE.Color() },
    }));
    this.rt = null;
  }

  setSize(w, h, dpr) {
    this.w = Math.max(2, Math.floor(w * dpr));
    this.h = Math.max(2, Math.floor(h * dpr));
    const W = this.w, H = this.h;
    const dispose = (t) => t && t.dispose();
    dispose(this.rt);
    (this.bloomRTs || []).forEach(dispose);
    this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true, stencilBuffer: false });
    this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType);
    this.bloomRTs = [];
    let bw = W, bh = H;
    for (let i = 0; i < 6; i++) {
      bw = Math.max(2, Math.floor(bw / 2)); bh = Math.max(2, Math.floor(bh / 2));
      this.bloomRTs.push(new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter }));
    }
  }

  render(time) {
    const r = this.r, cam = this.camera;
    cam.updateMatrixWorld();
    this.viewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.invViewProj.copy(this.viewProj).invert();

    r.autoClear = true;
    r.setRenderTarget(this.rt);
    r.setClearColor(0x000000, 1);
    r.render(this.scene, cam);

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

    const cu = this.compQuad.material.uniforms;
    cu.tColor.value = this.rt.texture;
    cu.tDepth.value = this.rt.depthTexture;
    cu.tBloom.value = this.bloomRTs[0].texture;
    cu.uRes.value.set(this.w, this.h);
    cu.uTime.value = time;
    cu.uExposure.value = this.exposure;
    cu.uBloom.value = this.bloomStrength;
    cu.uMotion.value = this.motion;
    cu.uFade.value = this.fade;
    cu.uGrain.value = this.grain;
    cu.uSat.value = this.sat;
    cu.uFlash.value.copy(this.flash);
    cu.uInvViewProj.value.copy(this.invViewProj);
    cu.uPrevViewProj.value.copy(this.prevViewProj);
    this.compQuad.render(r, null);
    this.prevViewProj.copy(this.viewProj);
  }
}
