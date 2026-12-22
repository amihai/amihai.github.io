import * as THREE from 'three';
import { buildRoom, TABLE_Y } from './room.js';
import { GLOBE } from './terrain.js';
import { STOPS } from './stops.js';
import { U } from './materials.js';
import { aim } from './route.js';
import { FSQuad, fsMaterial, clamp, lerp, smoothstep, damp, mulberry32, DEG } from './util.js';

// The last flight: up from Tâmpa, around the town, out through the glass, back to a desk by the window. The town is
// drawn as before; its picture and depth are then looked up along rays that bend where they meet the water.
const C = new THREE.Vector3(GLOBE.cx, GLOBE.hc, GLOBE.cz), R = GLOBE.R, AZ = Math.atan2(-.918, -.396) + 2 * Math.PI, EL = 13 * DEG, DIST = 7000, FOV = 29;
//            k    azimuth  elevation  distance  look-at point        fov
const PATH = [[0, null], [.15, 80 * DEG, 13 * DEG, 905, [30, 40, 110], 52], [.32, 130 * DEG, 27 * DEG, 935, [20, 20, 110], 55], [.48, 188 * DEG, 32 * DEG, 960, [20, 30, 110], 55], [.60, 226 * DEG, 29 * DEG, 1085, [20, 60, 100], 53], [.68, 238 * DEG, 25 * DEG, 1640, [20, 160, 90], 48], [.84, 245 * DEG, 16.5 * DEG, 4300, [20, 330, 74], 36], [1, AZ, EL, DIST, [20, 395, 70], FOV]];

const FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tCity, tRoom, tRoomD; uniform samplerCube tCube; uniform mat4 uVP, uInvVP; uniform mat3 uG; uniform vec3 uO, uF, uC; uniform vec4 uR; uniform vec2 uNF, uRes; uniform float uIor, uRoomK, uOut, uFocusZ, uGain, uBase, uTable, uLod, uCity; uniform int uN;
float lin(float d) { return (2.0 * uNF.x * uNF.y) / (uNF.y + uNF.x - (d * 2.0 - 1.0) * (uNF.y - uNF.x)); }
// the room from a point p in direction d: the desk is near, so where the ray meets it matters
vec3 room(vec3 p, vec3 d, float lod) { d = uG * d; if (d.y < -.001) { float t = (uTable - p.y) / d.y; vec3 q = p + d * t - uC; float k = smoothstep(26000.0, 9000.0, t); d = normalize(mix(d, normalize(q), k)); } return min(textureLod(tCube, d, lod).rgb, vec3(30.0)) * uGain; }
vec4 city(vec2 uv) { return texelFetch(tCity, ivec2(clamp(uv, 0.0, .99999) * uRes), 0); }
vec3 proj(vec3 p) { vec4 c = uVP * vec4(p, 1.0); return vec3(c.xy / c.w * .5 + .5, dot(p - uO, uF)); }
float fres(float c) { return .04 + .96 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
void main() {
  vec4 far = uInvVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 D = normalize(far.xyz / far.w - uO), oc = uO - uC; float b = dot(oc, D), c = dot(oc, oc) - uR.x * uR.x, h = b * b - c;
  if (c < 0.0) { // still inside: the sky gives way to the room behind the glass
    vec4 s = texture2D(tCity, vUv); float t = -b + sqrt(h); vec3 p = uO + D * t, n = (p - uC) / uR.x; float sky = step(5e4, s.a), f = fres(dot(D, n)); vec3 r = room(p, D, uLod + 1.3) * (1.0 - f) + room(p, reflect(D, -n), 6.0) * f * .4;
    gl_FragColor = vec4(s.rgb + r * sky * uRoomK, s.a); return; }
  vec4 rm = texture2D(tRoom, vUv); float rz = lin(texture2D(tRoomD, vUv).x); vec4 bg = vec4(rm.rgb * uGain, rz);
  float aa = clamp(h / max(fwidth(h), 1e-3) * .9, 0.0, 1.0); if (h <= 0.0 || b > 0.0) { gl_FragColor = bg; return; }
  float t1 = -b - sqrt(h); vec3 P = uO + D * t1, N = (P - uC) / uR.x; float z1 = dot(P - uO, uF); if (P.y < uBase - 6.0 || z1 > rz + 6.0) { gl_FragColor = bg; return; }
  float cs = -dot(D, N), F = fres(cs); vec3 d = refract(D, N, 1.0 / uIor); float L = -2.0 * dot(N, d) * uR.x, st = L / float(uN), hit = 0.0, s = 0.0, ps = 0.0; float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec3 q = proj(P);
  for (int i = 0; i < uN; i++) { s = st * (float(i) + .35 + .65 * jit); q = proj(P + d * s); float dz = q.z - city(q.xy).a; if (dz > 0.0 && dz < st * 1.7 + 14.0) { hit = 1.0; break; } ps = s; }
  vec3 col; float zz = uFocusZ;
  if (hit > .5) { float a = ps, e = s; for (int i = 0; i < 6; i++) { float m = (a + e) * .5; q = proj(P + d * m); if (q.z > city(q.xy).a) e = m; else a = m; } q = proj(P + d * e); if (abs(q.z - city(q.xy).a) > 60.0) q = proj(P + d * min(e + st * .8, L)); // behind something thin: take what is further on
    vec2 gx = dFdx(q.xy) * uRes, gy = dFdy(q.xy) * uRes, dir = q.xy - vUv; dir *= min(.05, .0011 / max(length(dir), 1e-4)) * (1.0 - cs) * smoothstep(.12, .42, cs); gx *= min(1.0, 14.0 / max(length(gx), 1e-3)); gy *= min(1.0, 14.0 / max(length(gy), 1e-3));
    vec3 g = vec3(0.0); if (max(length(gx), length(gy)) > 1.6) { for (int i = 0; i < 9; i++) { vec2 e = (vec2(float(i % 3), float(i / 3)) - 1.0 + (jit - .5) * .6) / 3.0, w = q.xy + (gx * e.x + gy * e.y) / uRes; g += vec3(texture2D(tCity, w + dir).r, texture2D(tCity, w).g, texture2D(tCity, w - dir).b); } g /= 9.0; } else g = vec3(texture2D(tCity, q.xy + dir).r, texture2D(tCity, q.xy).g, texture2D(tCity, q.xy - dir).b); col = g * uCity; zz = mix(uFocusZ, q.z, .13); }
  else { vec3 E = P + d * L, n2 = (E - uC) / uR.x, o = refract(d, -n2, uIor); if (dot(o, o) < .1) o = reflect(d, -n2); q = proj(P + d * L * .5); vec4 g = texture2D(tCity, clamp(q.xy, 0.0, 1.0)); col = room(E, o, uLod) * .93 + g.rgb * step(5e4, g.a) * uCity * smoothstep(.05, .5, cs); vec3 r2 = reflect(d, -n2); col += room(E, r2, 1.0) * .030; }
  col *= mix(vec3(.90, .955, .985), vec3(1.0), smoothstep(0.0, .45, cs)); vec3 rf = room(P, reflect(D, N), 1.2); col = col * (1.0 - F) + rf * F; col += vec3(.55, .66, .9) * uGain * .010 * smoothstep(.30, .0, cs);
  gl_FragColor = mix(bg, vec4(col, zz), aa);
}`;

export class Finale {
  constructor(renderer, world, pipe) { this.r = renderer; this.w = world; this.pipe = pipe; this.dur = 22; this.active = false; this.o = { az: 0, el: 0, d: 1, taz: 0, tel: 0, td: 1 }; this.wob = { t: 9, ax: 1, az: 0, s: 1 }; this.idle = 0; this.omega = 0; this.turb = 0; this.shaken = false; this.frozen = 0; this.quality = 2; }
  async build() {
    const r = this.r; this.room = await buildRoom(this.w.data, this.w.route, Math.min(8, r.capabilities.getMaxAnisotropy())); this.roomCam = new THREE.PerspectiveCamera();
    // what the glass reflects and bends: the room seen from the middle of the globe
    this.cube = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cubeCam = new THREE.CubeCamera(200, 60000, this.cube); this.cubeCam.position.copy(C); this.bakeCube(); const pm = new THREE.PMREMGenerator(r); this.room.scene.environment = pm.fromCubemap(this.cube.texture).texture; this.room.scene.environmentIntensity = .62; this.bakeCube(); pm.dispose();
    const V = (v) => ({ value: v }); this.quad = new FSQuad(fsMaterial(FRAG, { tCity: V(null), tRoom: V(null), tRoomD: V(null), tCube: V(this.cube.texture), uVP: V(new THREE.Matrix4()), uInvVP: V(new THREE.Matrix4()), uG: V(new THREE.Matrix3()), uO: V(new THREE.Vector3()), uF: V(new THREE.Vector3()), uC: V(C), uR: V(new THREE.Vector4(R, 0, 0, 0)), uNF: V(new THREE.Vector2()), uRes: V(new THREE.Vector2()), uIor: V(1), uRoomK: V(0), uOut: V(0), uFocusZ: V(7000), uGain: V(1), uBase: V(GLOBE.edgeY), uTable: V(TABLE_Y), uLod: V(2.6), uCity: V(1), uN: V(48) })); this.flakes(); this.G = new THREE.Matrix4(); this.Gi = new THREE.Matrix4(); this.gq = new THREE.Quaternion();
    this.dw = this.room.desk.matrixWorld.clone(); this.dwi = this.dw.clone().invert(); this.room.globe.matrixAutoUpdate = false;
  }
  bakeCube() { const { globe, behind, scene, outU } = this.room; globe.visible = false; behind.visible = true; outU.uT.value = 3; this.r.shadowMap.needsUpdate = true; const t = this.r.getRenderTarget(); this.cubeCam.update(this.r, scene); this.r.setRenderTarget(t); this.r.shadowMap.needsUpdate = false; globe.visible = true; behind.visible = false; this.first = true; }
  resize(w, h, q) { this.quality = q; if (this.rt) { this.rt.dispose(); this.rt.depthTexture.dispose(); this.rt = null; } this.size = [w, h]; }
  target() { if (!this.rt) { const [w, h] = this.size; this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.quality ? 4 : 2, depthBuffer: true }); this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); } return this.rt; }

  // ---------------------------------------------------------------- the flight
  camera(key, k, dt, time, aspect) {
    const s = this.w.route.stops[9].key, o = this.o; if (!this.path) { const v = new THREE.Vector3(s[0], s[1], s[2]).sub(C), d = v.length(); this.path = PATH.map((p) => p.slice()); this.path[0] = [0, Math.atan2(v.z, v.x), Math.asin(v.y / d), d, null, s[5]]; const K = this.path; this.f = [1, 2, 3, 5].map((c) => K.map((p) => (c === 3 ? Math.log(p[3]) : p[c]))); this.f.push(...[0, 1, 2].map((c) => K.map((p) => (p[4] || [30, 40, 110])[c]))); }
    const K = this.path, n = K.length; let i = 0; while (i < n - 2 && k > K[i + 1][0]) i++; const h = K[i + 1][0] - K[i][0], u = clamp((k - K[i][0]) / h, 0, 1), sl = (F, j) => { if (j <= 0 || j >= n - 1) return 0; const a = (F[j] - F[j - 1]) / (K[j][0] - K[j - 1][0]), b = (F[j + 1] - F[j]) / (K[j + 1][0] - K[j][0]), h0 = K[j][0] - K[j - 1][0], h1 = K[j + 1][0] - K[j][0]; return (a * h1 + b * h0) / (h0 + h1); }, ev = (F) => { const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * F[i] + (u3 - 2 * u2 + u) * h * sl(F, i) + (-2 * u3 + 3 * u2) * F[i + 1] + (u3 - u2) * h * sl(F, i + 1); };
    const w = smoothstep(.6, 1, k); this.idle = k >= 1 ? this.idle + dt : 0; o.az = damp(o.az, o.taz, 5, dt); o.el = damp(o.el, o.tel, 5, dt); o.d = damp(o.d, o.td, 5, dt); if (k < .6) { o.az = o.el = o.taz = o.tel = 0; o.d = o.td = 1; } const br = smoothstep(0, 6, this.idle);
    const az = ev(this.f[0]) + (o.az + Math.sin(this.idle * .09) * .085 * br) * w, el = clamp(ev(this.f[1]) + (o.el + Math.sin(this.idle * .07) * .02 * br) * w, -.05, 1.2), d = Math.exp(ev(this.f[2])) * lerp(1, o.d, w), fov = ev(this.f[3]), p = [C.x + Math.cos(az) * Math.cos(el) * d, C.y + Math.sin(el) * d, C.z + Math.sin(az) * Math.cos(el) * d], T = [ev(this.f[4]), ev(this.f[5]) - 250 * w * smoothstep(.25, 1, el), ev(this.f[6])], [yaw, pitch] = aim(p, T), m = smoothstep(0, .2, k); let dy = yaw - s[3]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    key[0] = p[0]; key[1] = p[1]; key[2] = p[2]; key[3] = s[3] + dy * m; key[4] = lerp(s[4], pitch, m); key[5] = fov;
  }
  orbit(dx, dy) { const o = this.o; o.taz = clamp(o.taz + dx * 2.4, -1.05, 1.05); o.tel = clamp(o.tel + dy * 1.9, -.27, .85); }
  zoom(f) { const o = this.o; o.td = clamp(o.td * f, .62, 1.45); }
  exposure(k) { return Math.exp(lerp(Math.log(STOPS[9].exp), Math.log(5.2), smoothstep(.3, .9, k))); }
  near(cam) { const d = cam.position.distanceTo(C); return d > R + 200 ? Math.max(6, d - R - 160) : 3; }

  // ---------------------------------------------------------------- snow in the water
  flakes() {
    const N = (this.N = 2000), r = mulberry32(1235), P = (this.P = new Float32Array(N * 4)); this.V = new Float32Array(N * 3); this.rest = new Float32Array(N); this.ph = new Float32Array(N); this.rnd = r; for (let i = 0; i < N; i++) { this.spawn(i, true); P[i * 4 + 3] = 3.3 + r() * 3.6; this.rest[i] = r() < .6 ? r() * 30 : 0; this.ph[i] = r() * 40; }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.att = new THREE.InstancedBufferAttribute(P, 4); this.att.setUsage(THREE.DynamicDrawUsage); g.setAttribute('p', this.att); g.instanceCount = N;
    this.fu = { uCol: { value: new THREE.Color(.080, .088, .104) }, uA: { value: 0 }, uPx: { value: .001 } }; const m = new THREE.ShaderMaterial({ name: 'Flakes', uniforms: this.fu, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'attribute vec4 p; uniform float uA, uPx; varying vec2 q; varying float a; void main() { q = position.xy; vec4 v = viewMatrix * vec4(p.xyz, 1.0); float d = max(-v.z, 1.0), s = max(p.w, d * uPx * 1.2); a = uA * smoothstep(150.0, 620.0, d) * min(1.0, p.w * p.w / (s * s) * 1.3); v.xy += position.xy * s; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec2 q; varying float a; uniform vec3 uCol; void main() { float r = dot(q, q); if (r > 1.0) discard; gl_FragColor = vec4(uCol * (1.0 - .35 * r), a * smoothstep(1.0, .35, r)); }' });
    this.snow = new THREE.Mesh(g, m); this.snow.frustumCulled = false; this.snow.renderOrder = 970; this.snow.visible = false; this.w.scene.add(this.snow);
  }
  spawn(i, any) { const r = this.rnd, P = this.P; for (let k = 0; k < 20; k++) { const x = (r() * 2 - 1) * 1080, z = (r() * 2 - 1) * 1080, y = any ? r() * 1120 : 760 + r() * 640; if (x * x + z * z + y * y < 1090 * 1090) { P[i * 4] = C.x + x; P[i * 4 + 1] = C.y + y; P[i * 4 + 2] = C.z + z; break; } } this.rest[i] = 0; this.V[i * 3] = this.V[i * 3 + 1] = this.V[i * 3 + 2] = 0; }
  swirl(dt, time) {
    const { P, V, rest, ph, N } = this, T = this.w.T, w = this.omega, A = this.turb, n = [800, 1400, N][this.quality], dr = 1 - Math.exp(-dt * 2.6); this.snow.geometry.instanceCount = n; this.omega *= Math.exp(-dt / 5.2); this.turb *= Math.exp(-dt / 4.2);
    for (let i = 0; i < n; i++) {
      const a = i * 4, b = i * 3; if (rest[i] > 0) { rest[i] -= dt; if (A > 40 && this.rnd() < dt * A * .012) { rest[i] = 0; V[b + 1] = A * (.4 + this.rnd()); } else { if (rest[i] <= 0) this.spawn(i, false); continue; } }
      const x = P[a] - C.x, y = P[a + 1] - C.y, z = P[a + 2] - C.z, q = ph[i], s1 = Math.sin(y * .0061 + time * 1.1 + q), s2 = Math.sin(z * .0053 - time * .8 + q * 1.7), s3 = Math.sin(x * .0057 + time * .9 + q * 2.3), t = A + 16; const ux = -w * z + t * (s1 + .5 * s2), uy = -(62 + (q % 7) * 7) + A * (.75 * s3 + .35 * s1), uz = w * x + t * (s3 - .5 * s1);
      V[b] += (ux - V[b]) * dr; V[b + 1] += (uy - V[b + 1]) * dr; V[b + 2] += (uz - V[b + 2]) * dr; P[a] += V[b] * dt; P[a + 1] += V[b + 1] * dt; P[a + 2] += V[b + 2] * dt; const X = P[a] - C.x, Y = P[a + 1] - C.y, Z = P[a + 2] - C.z, l = Math.sqrt(X * X + Y * Y + Z * Z); if (l > 1138) { const k = 1138 / l; P[a] = C.x + X * k; P[a + 1] = C.y + Y * k; P[a + 2] = C.z + Z * k; const vn = (V[b] * X + V[b + 1] * Y + V[b + 2] * Z) / l; if (vn > 0) { V[b] -= vn * X / l; V[b + 1] -= vn * Y / l; V[b + 2] -= vn * Z / l; } }
      if (P[a + 1] < 420) { const rr = Math.hypot(P[a] - C.x, P[a + 2] - C.z), g = T.rim(P[a], P[a + 2], T.at(P[a], P[a + 2])) + 4; if (P[a + 1] < g) { P[a + 1] = rr > 1112 ? -60 : g; rest[i] = 3 + this.rnd() * 17; } } } this.att.needsUpdate = true;
  }
  shake() { const a = Math.random() * 6.28; this.wob = { t: 0, ax: Math.cos(a), az: Math.sin(a), s: 1 }; this.omega += (Math.random() < .5 ? -1 : 1) * (.85 + Math.random() * .5); this.omega = clamp(this.omega, -1.6, 1.6); this.turb = 520; this.shaken = true; }

  // ---------------------------------------------------------------- every frame
  update(dt, time, cam, k) {
    const on = k > 0, W = this.w; if (!on) { if (this.was) this.leave(); return; } this.was = true; const g = smoothstep(.09, .36, k), rk = smoothstep(.20, .50, k), d = cam.position.distanceTo(C); U.uGlobe.value = g; W.T.farMesh.visible = g < .999; if (W.outer) W.outer.visible = g < .999; W.nearRange = 1e5; W.sky.material.uniforms.uOpacity.value = 1 - rk; W.starK = 1 - smoothstep(.16, .40, k); U.uFogP.value.z = 1 - .93 * smoothstep(.15, .55, k); W.lightDirty = false;
    // a shake of the hand: the globe rocks, everything in it moves as one
    const b = this.wob; b.t += dt; const am = .075 * b.s * Math.exp(-b.t / .42), th = am * Math.sin(b.t * 17), sh = am * 900 * Math.sin(b.t * 21 + 1); this.gq.setFromAxisAngle(new THREE.Vector3(b.ax, 0, b.az), th); const piv = new THREE.Vector3(GLOBE.cx, TABLE_Y, GLOBE.cz); this.G.compose(piv.clone().add(new THREE.Vector3(b.az * sh, Math.abs(th) * 1250, -b.ax * sh)), this.gq, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z)); this.Gi.copy(this.G).invert(); this.room.globe.matrix.copy(this.dwi).multiply(this.G).multiply(this.dw); this.room.globe.matrixWorldNeedsUpdate = true;
    const rc = this.roomCam; rc.copy(cam, false); rc.near = 40; rc.far = 60000; rc.updateProjectionMatrix(); rc.updateMatrixWorld(); if (b.t < 4) { cam.position.applyMatrix4(this.Gi); cam.quaternion.premultiply(this.gq.clone().invert()); cam.updateMatrixWorld(); }
    if (k > .7 && k < .8 && !this.shaken) { this.omega = .8; this.turb = 330; this.shaken = true; } if (k < .5) this.shaken = false; this.snow.visible = k > .1; this.fu.uA.value = smoothstep(.12, .4, k) * .95; this.fu.uPx.value = 2 * Math.tan(cam.fov * DEG / 2) / this.size[1]; if (this.snow.visible) this.swirl(dt, time);
    const R0 = this.room, fl = .88 + .08 * Math.sin(time * 9.1) * Math.sin(time * 5.3) + .06 * Math.sin(time * 2.1); R0.candle.intensity = R0.candle.userData.k * fl; R0.flame.material.uniforms.uT.value = time; R0.flame.material.uniforms.uG.value = fl; R0.outU.uT.value = time; R0.key.rotation.x = time * .8;
    // the town keeps its moon, a little brighter, blue against the warm room
    { const s = W.sky; W.sun.intensity = lerp(s.keyE, .10, smoothstep(.5, .85, k)); const sp = W.sun.shadow.splits; if (d > R) { sp[0] = 12; sp[1] = Math.max(24, d - 1350); sp[2] = d + 1500; // seen from outside the shadows no longer change: draw them once
        if (this.frozen > 1) { this.r.shadowMap.needsUpdate = false; const cd = W.sun.shadow._cascadeData; cd[0].set(-1e10, sp[0], sp[0] - 1, 0); cd[1].set(sp[0], sp[1], sp[1] - 1, 0); cd[2].set(sp[1], sp[2], sp[2] - 200, 0); } else this.frozen++; } else this.frozen = 0; }
    const p = this.pipe; p.ssrOn = false; p.aoOn = k < .3 && this.quality > 0; const fz = C.clone().sub(cam.position).dot(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)); const near = fz - 1180 * smoothstep(.62, .9, k); p.focus = Math.max(50, near); p.aperture = 46 * smoothstep(.66, .92, k); p.maxCoc = 34; const q = this.quad.material.uniforms; q.uRoomK.value = rk; q.uFocusZ.value = p.focus; q.uCity.value = lerp(1, 1.55, smoothstep(.55, .95, k)); q.uIor.value = 1 + .30 * smoothstep(20, 1500, d - R); q.uOut.value = smoothstep(0, 300, d - R); q.uN.value = [24, 36, 46][this.quality]; q.uG.value.setFromMatrix4(this.G); this.out = d > R; p.globe = this.glass ||= { active: true, render: (r, c, a, o, t) => this.glassPass(r, c, a, o, t) }; p.globe.active = rk > .002;
  }
  glassPass(r, cam, src, dst) {
    const q = this.quad.material.uniforms, rt = this.target(); if (this.out) { const ac = r.autoClear; r.autoClear = true; r.shadowMap.needsUpdate = this.first; r.setRenderTarget(rt); r.setClearColor(0x050304, 1); r.render(this.room.scene, this.roomCam); r.shadowMap.needsUpdate = false; this.first = false; r.autoClear = ac; }
    q.tCity.value = src.texture; q.tRoom.value = rt.texture; q.tRoomD.value = rt.depthTexture; q.uNF.value.set(this.roomCam.near, this.roomCam.far); q.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); q.uInvVP.value.copy(q.uVP.value).invert(); q.uO.value.setFromMatrixPosition(cam.matrixWorld); q.uF.value.set(0, 0, -1).applyQuaternion(cam.quaternion); q.uRes.value.set(src.width, src.height); this.quad.render(r, dst);
  }
  leave() { this.was = false; const W = this.w; U.uGlobe.value = 0; W.T.farMesh.visible = true; if (W.outer) W.outer.visible = true; W.nearRange = undefined; W.sky.material.uniforms.uOpacity.value = 1; W.starK = 1; U.uFogP.value.z = 1; this.snow.visible = false; const p = this.pipe; if (p.globe) p.globe.active = false; p.aoOn = this.quality > 0; p.ssrOn = this.quality > 0; p.aperture = 0; W.applied = null; W.lightDirty = true; }
}
