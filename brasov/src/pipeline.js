import * as THREE from 'three';
import { FSQuad, fsMaterial } from './util.js';

// scene (HDR, MSAA) -> ambient occlusion and wet-street reflections from the depth buffer -> resolve (and, at the end
// of the story, the glass of the globe) -> bloom -> depth of field, sun rays, AgX, grade, grain.
const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uInvP; uniform vec2 uNF, uTexel;
float lin(float d) { return (2.0 * uNF.x * uNF.y) / (uNF.y + uNF.x - (d * 2.0 - 1.0) * (uNF.y - uNF.x)); }
vec3 vpos(vec2 uv, float d) { vec4 p = uInvP * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;
const AO_FRAG = /* glsl */ `
varying vec2 vUv; uniform float uRad, uAspect, uTanH, uFrame; ${DEPTH}
void main() {
  float d = texture2D(tDepth, vUv).x; if (d >= .99999) { gl_FragColor = vec4(1.0, 1e4, 0.0, 1.0); return; }
  vec3 p = vpos(vUv, d); vec2 t = uTexel;
  vec3 r = vpos(vUv + vec2(t.x, 0), texture2D(tDepth, vUv + vec2(t.x, 0)).x) - p, l = p - vpos(vUv - vec2(t.x, 0), texture2D(tDepth, vUv - vec2(t.x, 0)).x);
  vec3 u = vpos(vUv + vec2(0, t.y), texture2D(tDepth, vUv + vec2(0, t.y)).x) - p, b = p - vpos(vUv - vec2(0, t.y), texture2D(tDepth, vUv - vec2(0, t.y)).x);
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
  float z = -p.z, R = uRad * (1.0 + z * .012), pr = min(R / (z * uTanH) * .5, .22), a = ign(gl_FragCoord.xy) * 6.2831853, occ = 0.0; const int N = 14;
  for (int i = 0; i < N; i++) {
    float f = (float(i) + .5) / float(N), q = a + float(i) * 2.3999632; vec2 s = vUv + vec2(cos(q) / uAspect, sin(q)) * pr * sqrt(f);
    vec3 v = vpos(s, texture2D(tDepth, s).x) - p; float vv = dot(v, v), vn = dot(v, n) - .02 - z * .0009; occ += max(vn, 0.0) / (vv + R * R * .035) * R * smoothstep(R * R * 1.6, R * R * .3, vv);
  }
  gl_FragColor = vec4(clamp(1.0 - occ * 1.05 / float(N), 0.0, 1.0), z, 0.0, 1.0);
}`;
const BLUR_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main() { vec2 c = texture2D(tSrc, vUv).rg; float s = c.r * .2, w = .2; for (int i = 1; i <= 4; i++) for (float k = -1.0; k <= 1.0; k += 2.0) { vec2 q = texture2D(tSrc, vUv + uDir * float(i) * k).rg; float g = exp(-float(i * i) * .09) * .2 * exp(-abs(q.g - c.g) / (c.g * .02 + .05)); s += q.r * g; w += g; } gl_FragColor = vec4(s / w, c.g, 0.0, 1.0); }`;
const SSR_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tColor; uniform mat4 uP, uV; uniform float uTime; ${DEPTH}
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  gl_FragColor = vec4(0.0); float wet = 1.0 - texture2D(tColor, vUv).a, d = texture2D(tDepth, vUv).x; if (wet < .04 || d >= .99999) return;
  vec3 p = vpos(vUv, d), V = normalize(p); float j = ign(gl_FragCoord.xy), k = h1(gl_FragCoord.xy * 1.7);
  vec3 nw = normalize(vec3((j - .5) * .11, 1.0, (k - .5) * .11)), n = normalize((uV * vec4(nw, 0.0)).xyz), R = reflect(V, n); if (R.z > .2) return;
  float F = .025 + .40 * pow(1.0 - clamp(dot(-V, n), 0.0, 1.0), 4.6), t = .12 + j * .3, dt = .22; vec3 hit = vec3(0.0); float ok = 0.0;
  for (int i = 0; i < 46; i++) {
    vec3 q = p + R * t; vec4 c = uP * vec4(q, 1.0); vec2 s = c.xy / c.w * .5 + .5; if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || q.z > -.05) break;
    float z = lin(texture2D(tDepth, s).x), dz = -q.z - z; if (dz > 0.0 && dz < .35 + dt * 1.6) { vec4 cc = texture2D(tColor, s); if (cc.a > .9) { hit = min(cc.rgb, vec3(24.0)); vec2 e = smoothstep(vec2(0.0), vec2(.08), s) * smoothstep(vec2(1.0), vec2(.92), s); ok = e.x * e.y; break; } }
    t += dt; dt *= 1.105;
  }
  gl_FragColor = vec4(hit * ok * F * wet, 1.0);
}`;
const RESOLVE_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tColor, tAO, tSSR; uniform float uAO; uniform vec2 uHalf; ${DEPTH}
void main() {
  vec4 c = texture2D(tColor, vUv); float d = texture2D(tDepth, vUv).x, z = lin(d); float ao = 1.0;
  if (d < .99999) { float s = 0.0, w = 1e-4; for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1) - .5, float(i >> 1) - .5) * uHalf; vec2 q = texture2D(tAO, vUv + o).rg; float g = exp(-abs(q.g - z) / (z * .02 + .05)) + 1e-4; s += q.r * g; w += g; } ao = mix(1.0, s / w, uAO * smoothstep(900.0, 250.0, z)); }
  vec3 ssr = vec3(0.0); if (c.a < .97) for (int i = -2; i <= 2; i++) ssr += texture2D(tSSR, vUv + vec2(0.0, float(i) * uHalf.y * 1.6)).rgb * .2;
  gl_FragColor = vec4(c.rgb * ao + ssr, d >= .99999 ? 6e4 : z);
}`;
const DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uKaris; varying vec2 vUv;
vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; } float w(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(.2126, .7152, .0722))); }
void main() {
  vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0)), g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), k = s(vec2(1, 1)), l = s(vec2(-1, -1)), m = s(vec2(1, -1)), r;
  if (uKaris > .5) { vec3 g0 = (a + b + d + e) * .25, g1 = (b + c + e + f) * .25, g2 = (d + e + g + h) * .25, g3 = (e + f + h + i) * .25, g4 = (j + k + l + m) * .25; float w0 = w(g0), w1 = w(g1), w2 = w(g2), w3 = w(g3), w4 = w(g4) * 4.0; r = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4); }
  else r = e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + k + l + m) * .125;
  gl_FragColor = vec4(min(r, vec3(300.0)), 1.0);
}`;
const UP_FRAG = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv; vec3 s(float x, float y) { return texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb; }
void main() { gl_FragColor = vec4((s(0., 0.) * 4.0 + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2.0 + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) / 16.0, 1.0); }`;
const FINAL_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tColor, tBloom; uniform vec2 uRes; uniform float uTime, uExp, uBloom, uFade, uGrain, uSat, uCon, uTemp, uVig, uRays, uFocus, uAper, uMaxC, uWhite; uniform vec3 uSun, uSunCol;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 agx(vec3 v) {
  v = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * v;
  v = clamp((log2(max(v, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0); vec3 a = v * v, b = a * a; v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232;
  float l = dot(v, vec3(.2126, .7152, .0722)); v = pow(max(v, 0.0), vec3(uCon)); l = dot(v, vec3(.2126, .7152, .0722)); v = l + (v - l) * uSat;
  v = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * v; return clamp(v, 0.0, 1.0);
}
float coc(float z) { return clamp(abs(z - uFocus) / max(z, .05) * uAper, 0.0, uMaxC); }
void main() {
  vec2 uv = vUv; float rnd = hash(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0); vec4 c0 = texture2D(tColor, uv); vec3 c = c0.rgb; float z = c0.a;
  if (uAper > .001) {
    float cc = coc(z), big = cc; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; vec4 q = texture2D(tColor, uv + vec2(cos(a), sin(a)) * uMaxC * .55 / uRes); if (q.a < z) big = max(big, coc(q.a)); }
    if (big > .7) { vec3 acc = c * 1.0; float w = 1.0; int N = big > 9.0 ? 76 : 44; for (int i = 0; i < N; i++) { float f = (float(i) + rnd) / float(N), r = sqrt(f) * big, a = float(i) * 2.3999632 + rnd * .4; vec2 s = uv + vec2(cos(a), sin(a)) * r / uRes; vec4 q = texture2D(tColor, s); float k = q.a < z ? smoothstep(r - 1.2, r + 1.2, coc(q.a) + .4) : smoothstep(r - 1.2, r + 1.2, max(cc, .0) + .4) ; k *= 1.0 + .5 * smoothstep(.6, 1.0, r / big); acc += min(q.rgb, vec3(60.0)) * k; w += k; } c = acc / w; }
  }
  vec2 cd = uv - .5; float ca = dot(cd, cd) * .0020; c.r = mix(c.r, texture2D(tColor, uv - cd * ca * 2.0).r, .5 * step(uAper, .001)); c.b = mix(c.b, texture2D(tColor, uv + cd * ca * 2.0).b, .5 * step(uAper, .001));
  c = mix(c, texture2D(tBloom, uv).rgb / 6.0, uBloom);
  if (uSun.z > .5 && uRays > 0.0) {
    vec2 as = vec2(uRes.x / uRes.y, 1.0), dl = (uSun.xy - uv) / 36.0, p = uv + dl * rnd; float acc = 0.0, dec = 1.0;
    for (int i = 0; i < 36; i++) { p += dl; if (p.x > 0.0 && p.y > 0.0 && p.x < 1.0 && p.y < 1.0) acc += step(5e4, texture2D(tColor, p).a) * exp(-length((p - uSun.xy) * as) * 5.5) * dec; dec *= .972; }
    c += uSunCol * acc / 36.0 * uRays * exp(-length((uv - uSun.xy) * as) * 1.2);
  }
  c *= uExp; c *= vec3(1.0 + .10 * uTemp, 1.0, 1.0 - .12 * uTemp); c = agx(c);
  c *= mix(1.0 - uVig, 1.0, smoothstep(1.15, .30, length(cd * vec2(1.0, .88)) * 1.42)); c = clamp(c, 0.0, 1.0);
  c += (hash(gl_FragCoord.xy * .71 + fract(uTime) * 357.0) - .5) * uGrain + (rnd - .5) / 255.0; c = mix(c, vec3(1.0), uWhite); gl_FragColor = vec4(c * uFade, 1.0);
}`;

export class Pipeline {
  constructor(renderer, { scene, camera }) {
    this.r = renderer; this.scene = scene; this.camera = camera; const V2 = () => ({ value: new THREE.Vector2() }), F = (v) => ({ value: v }), T = () => ({ value: null }), M4 = () => ({ value: new THREE.Matrix4() });
    Object.assign(this, { exposure: 1, bloom: .06, rays: 0, fade: 0, grain: .016, sat: 1.18, con: 1.16, temp: 0, vig: .26, focus: 10, aperture: 0, maxCoc: 16, ao: .9, aoRadius: 1.6, white: 0, samples: 4, ssrOn: true, aoOn: true, sunDir: new THREE.Vector3(0, 1, 0), sunCol: new THREE.Color(0, 0, 0), globe: null });
    const D = () => ({ tDepth: T(), uInvP: M4(), uNF: V2(), uTexel: V2() });
    this.aoQ = new FSQuad(fsMaterial(AO_FRAG, { ...D(), uRad: F(1.6), uAspect: F(1), uTanH: F(1), uFrame: F(0) })); this.blurQ = new FSQuad(fsMaterial(BLUR_FRAG, { tSrc: T(), uDir: V2() }));
    this.ssrQ = new FSQuad(fsMaterial(SSR_FRAG, { ...D(), tColor: T(), uP: M4(), uV: M4(), uTime: F(0) })); this.resQ = new FSQuad(fsMaterial(RESOLVE_FRAG, { ...D(), tColor: T(), tAO: T(), tSSR: T(), uAO: F(1), uHalf: V2() }));
    this.downQ = new FSQuad(fsMaterial(DOWN_FRAG, { tSrc: T(), uTexel: V2(), uKaris: F(0) })); this.upQ = new FSQuad(fsMaterial(UP_FRAG, { tSrc: T(), uTexel: V2() }, { blending: THREE.AdditiveBlending, transparent: true }));
    this.finQ = new FSQuad(fsMaterial(FINAL_FRAG, { tColor: T(), tBloom: T(), uRes: V2(), uTime: F(0), uExp: F(1), uBloom: F(.06), uFade: F(0), uGrain: F(.015), uSat: F(1.2), uCon: F(1.15), uTemp: F(0), uVig: F(.25), uRays: F(0), uFocus: F(10), uAper: F(0), uMaxC: F(16), uWhite: F(0), uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() } }));
    const w = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); w.needsUpdate = true; this.white1 = w; const b = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1); b.needsUpdate = true; this.black1 = b;
  }
  setSize(w, h, dpr) {
    const W = (this.w = Math.max(2, Math.floor(w * dpr))), H = (this.h = Math.max(2, Math.floor(h * dpr))), hf = THREE.HalfFloatType; for (const t of this.all || []) t.dispose(); this.all = []; const mk = (a, b, o) => { const t = new THREE.WebGLRenderTarget(a, b, o); this.all.push(t); return t; };
    this.rt = mk(W, H, { type: hf, samples: this.samples, depthBuffer: true, stencilBuffer: false }); this.rt.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType);
    const w2 = W >> 1, h2 = H >> 1, o = { type: hf, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.aoA = mk(w2, h2, { ...o, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.aoB = mk(w2, h2, { ...o, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.ssr = mk(w2, h2, o); this.hdr = mk(W, H, o); this.hdr2 = mk(W, H, o);
    this.bl = []; let bw = W, bh = H; for (let i = 0; i < 6; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.bl.push(mk(bw, bh, o)); }
  }
  render(time) {
    const r = this.r, cam = this.camera, u = (q) => q.material.uniforms; cam.updateMatrixWorld(); r.autoClear = true;
    r.setRenderTarget(this.rt); r.setClearColor(0x000000, 1); r.render(this.scene, cam); r.shadowMap.needsUpdate = false;
    const dep = this.rt.depthTexture, setD = (q, tw, th) => { const v = u(q); v.tDepth.value = dep; v.uInvP.value.copy(cam.projectionMatrixInverse); v.uNF.value.set(cam.near, cam.far); v.uTexel.value.set(1 / tw, 1 / th); return v; };
    let ao = this.white1, ssr = this.black1; const w2 = this.aoA.width, h2 = this.aoA.height;
    if (this.aoOn && this.ao > 0) {
      const v = setD(this.aoQ, w2, h2); v.uRad.value = this.aoRadius; v.uAspect.value = cam.aspect; v.uTanH.value = Math.tan(cam.fov * Math.PI / 360); this.aoQ.render(r, this.aoA);
      const b = u(this.blurQ); b.tSrc.value = this.aoA.texture; b.uDir.value.set(1 / w2, 0); this.blurQ.render(r, this.aoB); b.tSrc.value = this.aoB.texture; b.uDir.value.set(0, 1 / h2); this.blurQ.render(r, this.aoA); ao = this.aoA.texture;
    }
    if (this.ssrOn) { const v = setD(this.ssrQ, w2, h2); v.tColor.value = this.rt.texture; v.uP.value.copy(cam.projectionMatrix); v.uV.value.copy(cam.matrixWorldInverse); v.uTime.value = time; this.ssrQ.render(r, this.ssr); ssr = this.ssr.texture; }
    { const v = setD(this.resQ, this.w, this.h); v.tColor.value = this.rt.texture; v.tAO.value = ao; v.tSSR.value = ssr; v.uAO.value = this.aoOn ? this.ao : 0; v.uHalf.value.set(1 / w2, 1 / h2); this.resQ.render(r, this.hdr); }
    let col = this.hdr; if (this.globe && this.globe.active) { this.globe.render(r, cam, this.hdr, this.hdr2, time); col = this.hdr2; }
    let src = col.texture, sw = this.w, sh = this.h; for (let i = 0; i < 6; i++) { const v = u(this.downQ); v.tSrc.value = src; v.uTexel.value.set(1 / sw, 1 / sh); v.uKaris.value = i ? 0 : 1; this.downQ.render(r, this.bl[i]); src = this.bl[i].texture; sw = this.bl[i].width; sh = this.bl[i].height; }
    r.autoClear = false; for (let i = 5; i > 0; i--) { const v = u(this.upQ); v.tSrc.value = this.bl[i].texture; v.uTexel.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.upQ.render(r, this.bl[i - 1]); } r.autoClear = true;
    const f = u(this.finQ), k = this.h / 1000; f.tColor.value = col.texture; f.tBloom.value = this.bl[0].texture; f.uRes.value.set(this.w, this.h); f.uTime.value = time % 1000; f.uExp.value = this.exposure; f.uBloom.value = this.bloom; f.uFade.value = this.fade; f.uGrain.value = this.grain; f.uSat.value = this.sat; f.uCon.value = this.con; f.uTemp.value = this.temp; f.uVig.value = this.vig; f.uFocus.value = this.focus; f.uAper.value = this.aperture * k; f.uMaxC.value = this.maxCoc * k; f.uRays.value = this.rays; f.uWhite.value = this.white;
    const sp = cam.position.clone().addScaledVector(this.sunDir, 5000).project(cam), front = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).dot(this.sunDir) > 0 && this.sunDir.y > -.02; f.uSun.value.set(sp.x * .5 + .5, sp.y * .5 + .5, front ? 1 : 0); f.uSunCol.value.copy(this.sunCol); this.finQ.render(r, null);
  }
}
