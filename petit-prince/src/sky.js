import * as THREE from 'three';
import { SKY_GLSL, Air } from './air.js';
import { MIRROR_GLSL } from './light.js';
import { R, clamp, dirOf, lerp, smooth } from './planet.js';
import { file, pull } from './pull.js';

// Everything overhead. Sun, Earth, Moon and stars are fixed to one celestial frame, and the planet turns under it: that is
// all there is to day and night. `turn` is the longitude where the sun stands overhead; it wanders west. The Earth follows
// the sun at 125 degrees, so it rises in the middle of the night, large and more than half full, and is still there, pale, in
// the blue of the morning.
const RAD = Math.PI / 180, DIP = 0.2025, Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
export const EARTH_SIZE = 19, MOON_SIZE = 3.9;                    // degrees across; the Moon from the Earth is 0.5
const EARTH_AT = 125, MOON_AT = 111;                              // degrees ahead of the sun on their way west
const DAY = 600;                                                  // seconds for one turn of the planet at an average pace

const BACK_VERT = /* glsl */ `
uniform mat4 uInv, uCam;
varying vec3 vDir;
void main() { vec4 p = uInv * vec4(position.xy, 1.0, 1.0); vDir = mat3(uCam) * (p.xyz / p.w); gl_Position = vec4(position.xy, 1.0, 1.0); }`;

const BALL_VERT = /* glsl */ `
varying vec3 vN, vW;
varying vec2 vUv;
${MIRROR_GLSL}
void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; if (ppMirror > 0.5) w.xyz = ppReflect(w.xyz); gl_Position = (projectionMatrix * viewMatrix * w).xyww; }`;

const ELEV = (mu, dip) => ((Math.asin(clamp(mu, -1, 1)) + dip) * Math.PI / 2) / (Math.PI / 2 + dip);
// how far the eye opens: stops of light between noon and midnight, by the height of the sun above the seen horizon (degrees)
const EYE = [[-90, 34], [-17, 35], [-13, 36], [-9, 31], [-6, 18], [-3, 7.8], [0, 3.6], [4, 2.0], [10, 1.3], [20, 1.06], [90, 0.94]];

export class Heavens {
  constructor(ctx, light, air) {
    Object.assign(this, { light, air, renderer: ctx.renderer });
    this.turn = 0; this.pace = 1; this.starAt = 18;
    this.group = new THREE.Group(); this.group.name = 'sky';
    this.sun = new THREE.Vector3(); this.earthDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3();
    this.exposure = 1; this.night = 0; this.space = 0; this.eye = ctx.camera.position;
    const l = this.lamp = new THREE.DirectionalLight(0xffffff, 1);
    l.castShadow = true; l.shadow.mapSize.setScalar(ctx.shadowSize || 4096); l.shadow.bias = -0.0005; l.shadow.normalBias = 0.035; l.shadow.radius = 1.6;
    ctx.scene.add(l, l.target, this.group);
    this.focus = new THREE.Vector3(1e9, 0, 0);
  }

  async load(base) {
    const T = new THREE.TextureLoader(), get = async (f, srgb = true) => { const t = await pull(f, () => T.loadAsync(base + f)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
    const [milky, day, night, clouds, moon, moonN, stars] = await Promise.all([get('milkyway.webp', false), get('earth.webp'), get('earth_night.webp'), get('earth_clouds.webp', false), get('moon.webp'), get('moon_nor.webp', false), file(`${base}stars.bin`, 'arrayBuffer')]);
    this.makeStars(stars, milky); this.makeEarth(day, night, clouds); this.makeMoon(moon, moonN); this.makeDome();
  }

  back(fragmentShader, uniforms, order, blend) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() }, ...uniforms }, vertexShader: BACK_VERT, fragmentShader, depthWrite: false, transparent: true, ...blend }));
    m.frustumCulled = false; m.renderOrder = order;
    m.onBeforeRender = (r, s, cam) => { m.material.uniforms.uInv.value.copy(cam.projectionMatrixInverse); m.material.uniforms.uCam.value.copy(cam.matrixWorld); m.material.uniformsNeedUpdate = true; };
    this.group.add(m);
    return m;
  }

  makeStars(buf, milky) {
    const n = buf.byteLength / 8, d = new DataView(buf), pos = new Float32Array(n * 3), look = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 8, m = d.getUint8(o + 6) / 25 - 2, bv = d.getUint8(o + 7) / 90 - 0.5;
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = d.getInt16(o + k * 2, true) / 32767;
      // colour of a glowing body with this colour index (Ballesteros), softened: the eye sees faint stars nearly white
      const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) / 100, r = t <= 66 ? 1 : 1.292 * (t - 60) ** -0.1332, g = t <= 66 ? 0.39 * Math.log(t) - 0.632 : 1.13 * (t - 60) ** -0.0755, b = t >= 66 ? 1 : t <= 19 ? 0 : 0.543 * Math.log(t - 10) - 1.196, w = 0.35;
      look.set([lerp(r, 1, w), lerp(g, 1, w), lerp(b, 1, w), 10 ** (-0.4 * m)], i * 4);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('look', new THREE.BufferAttribute(look, 4));
    this.skyU = { uNight: { value: 0 }, uMilk: { value: 0 }, uPx: { value: 1 }, uTime: { value: 0 }, uTurn: { value: new THREE.Matrix3() }, uUp: this.light.u.ppUp, tMilky: { value: milky }, ppMirror: this.light.u.ppMirror };
    this.back(/* glsl */ `
varying vec3 vDir; uniform sampler2D tMilky; uniform mat3 uTurn; uniform float uNight, uMilk;
void main() {
  vec3 d = transpose(uTurn) * normalize(vDir);
  vec3 c = textureLod(tMilky, vec2(0.5 - atan(-d.z, d.x) / 6.2831853, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5), 0.0).rgb;
  c = max(pow(c, vec3(2.75)) - 0.013, 0.0); float l = dot(c, vec3(0.3, 0.6, 0.1)); c = mix(vec3(l), c, 0.8) * vec3(0.92, 0.97, 1.12);
  gl_FragColor = vec4(c * vec3(0.94, 0.98, 1.08) * 0.0175 * uMilk, 1.0);
}`, this.skyU, -60, { blending: THREE.NoBlending });
    const p = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.skyU, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: /* glsl */ `
${MIRROR_GLSL}
attribute vec4 look; uniform mat3 uTurn; uniform float uPx, uTime, uNight; uniform vec3 uUp; varying vec4 vC; varying float vS;
void main() {
  vec3 d = uTurn * position; float up = dot(d, uUp), f = look.w;
  float tw = 1.0 + 0.34 * sin(uTime * (5.0 + fract(position.x * 91.7) * 6.0) + position.y * 400.0) * (1.0 - smoothstep(0.0, 0.8, up)) * step(0.02, f);
  float s = 1.0 + 1.9 * pow(f, 0.3); vS = s; vC = vec4(look.rgb * pow(f, 0.70) * 0.105 * tw * uNight, f);
  gl_PointSize = (3.2 + 5.5 * s) * uPx;
  if (ppMirror > 0.5) { gl_PointSize *= 0.62; vC.rgb *= 1.5; gl_Position = up < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : (projectionMatrix * viewMatrix * vec4(ppReflect(cameraPosition + d * 1200.0), 1.0)).xyww; } else
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * d * 1000.0, 1.0)).xyww;
}`, fragmentShader: /* glsl */ `
varying vec4 vC; varying float vS; uniform float uPx;
void main() { float r = length(gl_PointCoord - 0.5) * (3.2 + 5.5 * vS); gl_FragColor = vec4(vC.rgb * (exp(-r * r * 0.98 / (1.0 + 1.3 * sqrt(vC.a))) + 0.020 * smoothstep(0.02, 1.0, vC.a) * exp(-r * 0.62)) * smoothstep(0.5, 0.42, length(gl_PointCoord - 0.5)), 0.0); }` }));
    p.frustumCulled = false; p.renderOrder = -55; this.group.add(p); this.stars = p;
  }

  ball(size, fragmentShader, uniforms, order) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({ uniforms: { uSun: this.light.u.ppSun, ppMirror: this.light.u.ppMirror, uGain: { value: 1 }, ...uniforms }, vertexShader: BALL_VERT, fragmentShader, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    m.userData.r = 1000 * Math.sin((size / 2) * RAD); m.frustumCulled = false; m.renderOrder = order; this.group.add(m);
    return m;
  }

  makeEarth(day, night, clouds) {
    this.earth = this.ball(EARTH_SIZE * 1.035, /* glsl */ `
varying vec3 vN, vW; varying vec2 vUv; uniform sampler2D tDay, tNight, tCloud; uniform vec3 uSun; uniform float uGain, uDrift, uEdge;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW); float nv = dot(N, V);
  // the ball is drawn a little larger than the ground of the Earth: the rest is its thin blue air
  float rim = sqrt(max(0.0, 1.0 - nv * nv)) * uEdge; float inside = smoothstep(1.0, 0.996, rim);
  float h = clamp((rim - 1.0) / (uEdge - 1.0), 0.0, 1.0), nl = dot(N, uSun), lit = smoothstep(-0.09, 0.26, nl);
  vec3 dayC = texture2D(tDay, vUv).rgb; float sea = smoothstep(0.02, 0.10, dayC.b - dayC.r) * (1.0 - smoothstep(0.25, 0.5, dayC.r));
  float cl = texture2D(tCloud, vUv + vec2(uDrift, 0.0)).r, sh = texture2D(tCloud, vUv + vec2(uDrift, 0.0) + vec2(0.0022, 0.0008)).r; cl = smoothstep(0.06, 0.95, cl);
  dayC = mix(dayC, vec3(dot(dayC, vec3(0.3, 0.55, 0.15))), 0.12); dayC = dayC * mix(vec3(1.25, 1.18, 1.1), vec3(0.95, 1.25, 1.45), sea) + sea * vec3(0.002, 0.012, 0.030);
  vec3 H = normalize(uSun + V); float gl = pow(max(dot(N, H), 0.0), 70.0) * 0.55 + pow(max(dot(N, H), 0.0), 9.0) * 0.045;
  vec3 low = mix(vec3(1.0, 0.42, 0.18), vec3(1.0), smoothstep(-0.02, 0.32, nl));      // the evening on the Earth
  vec3 c = dayC * (1.0 - 0.42 * smoothstep(0.1, 0.8, sh)) + sea * gl * vec3(1.0, 0.95, 0.85);
  c = mix(c, vec3(0.86, 0.88, 0.9), cl * 0.94) * max(nl, 0.0) * low * 1.15 + dayC * 0.007;
  c += pow(texture2D(tNight, vUv).rgb, vec3(1.5)) * vec3(1.5, 1.15, 0.7) * smoothstep(0.08, -0.12, nl) * (1.0 - cl * 0.85) * 1.1;
  float veil = pow(1.0 - clamp(sqrt(max(0.0, 1.0 - rim * rim)), 0.0, 1.0), 3.2) * 0.85 + 0.055;
  c = mix(c, vec3(0.30, 0.55, 1.0) * max(lit, 0.022) * 0.62, veil * inside) * inside;
  vec3 air = vec3(0.26, 0.52, 1.0) * max(lit, 0.035) * exp(-h * 5.2) * 0.75 * (1.0 - inside) * smoothstep(1.0, 0.75, h);
  gl_FragColor = vec4((c + air) * uGain, inside);
}`, { tDay: { value: day }, tNight: { value: night }, tCloud: { value: clouds }, uDrift: { value: 0 }, uEdge: { value: 1.035 } }, -50);
  }

  makeMoon(map, nor) {
    this.moon = this.ball(MOON_SIZE, /* glsl */ `
varying vec3 vN, vW; varying vec2 vUv; uniform sampler2D tMap, tNor; uniform vec3 uSun; uniform float uGain;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), E = normalize(cross(vec3(0.0, 1.0, 0.0), N)), B = cross(N, E), n = texture2D(tNor, vUv).rgb * 2.0 - 1.0;
  vec3 M = normalize(E * n.x + B * n.y + N * n.z); float nl = max(dot(M, uSun), 0.0) * smoothstep(-0.02, 0.06, dot(N, uSun)), nv = max(dot(N, V), 0.02);
  // dust scatters back: the disc of the Moon is as bright at its edge as in its middle
  float l = nl / (nl + nv) * 1.35; vec3 a = pow(texture2D(tMap, vUv).rgb, vec3(1.35));
  gl_FragColor = vec4(a * l * vec3(1.0, 0.975, 0.93) * uGain * 0.85 + a * 0.004, smoothstep(0.0, 0.16, nv));
}`, { tMap: { value: map }, tNor: { value: nor } }, -49);
  }

  makeDome() {
    this.domeU = { ...this.light.u, uSpace: { value: 0 }, uPlanet: { value: 0 } };
    this.dome = this.back(/* glsl */ `
varying vec3 vDir;
${SKY_GLSL}
uniform float uSpace;
void main() {
  vec3 d = normalize(vDir); float e = ppElev(dot(d, ppUp), ppDip); vec3 T = ppThrough(e), c = skyLook(d) * 1.42;
  // the sun: a disc a little darker toward its edge
  float a = acos(clamp(dot(d, ppSun), -1.0, 1.0)) / 0.0105;
  c += ppSunE * T * smoothstep(1.0, 0.9, a) * (0.55 + 0.45 * sqrt(max(0.0, 1.0 - a * a))) * 26.0 * smoothstep(-0.03, 0.004, ppElev(dot(ppSun, ppUp), ppDip) + 0.012);
  // and its glare, in the eye as much as in the air
  float se = ppElev(dot(ppSun, ppUp), ppDip); c += ppSunE * ppThrough(max(se, 0.02)) * vec3(1.0, 0.93, 0.80) * (2.6 / (1.0 + pow(a * 0.8, 1.7)) + 0.020 / (1.0 + a * a * 0.0012)) * smoothstep(-0.035, 0.03, se);
  gl_FragColor = vec4(c * (1.0 - uSpace) + ppSunE * uSpace * smoothstep(1.0, 0.9, a) * 26.0, mix(dot(T, vec3(0.3, 0.45, 0.25)), 1.0, uSpace));
}`, this.domeU, -40, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor });
  }

  reflect() { for (const m of [this.stars, this.earth, this.moon]) m.layers.enable(1); }
  // turn a ball so that its longitude faces us, its north leans toward us by `nod` and to the side by `lean`
  pose(m, d, turn, nod, lean) {
    const q = this.q ||= [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
    q[0].setFromAxisAngle(d, lean); q[1].setFromAxisAngle(Y, turn * RAD); q[2].setFromAxisAngle(Z, nod);
    m.quaternion.copy(q[0]).multiply(q[1]).multiply(q[2]);
  }

  // from outside, the air is a thin skin of light around the ball: brightest at the edge, blue by day, red where evening is
  makeShell() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(R + 34, 96, 64), new THREE.ShaderMaterial({ uniforms: { ...this.light.u, uSpace: this.domeU.uSpace }, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: /* glsl */ `
varying vec3 vP; uniform vec3 ppSun, ppEarth, ppSunE; uniform float uSpace;
void main() {
  vec3 o = cameraPosition, d = normalize(vP - o); float b = dot(o, d), t1 = -b + sqrt(max(b * b - dot(o, o) + ${((R + 34) ** 2).toFixed(1)}, 0.0)), t0 = max(0.0, -2.0 * b - t1), h2 = dot(o, o) - b * b; if (h2 < ${((R + 0.6) ** 2).toFixed(1)}) t1 = min(t1, -b - sqrt(${((R + 0.6) ** 2).toFixed(1)} - h2));
  vec3 L = vec3(0.0); float od = 0.0, dt = (t1 - t0) / 20.0;
  for (int i = 0; i < 20; i++) { vec3 p = o + d * (t0 + (float(i) + 0.5) * dt); float r = length(p), n = exp(-max(r - ${R.toFixed(1)}, 0.0) / 4.6) * dt * 0.0135, mu = dot(p / r, ppSun); od += n; float day = smoothstep(-0.34, 0.16, mu), low = 1.0 - smoothstep(-0.12, 0.42, mu); L += n * exp(-od * 0.6) * day * mix(vec3(0.21, 0.47, 1.0), vec3(1.0, 0.42, 0.16), low * 0.80) + n * vec3(0.006, 0.010, 0.020) * smoothstep(-0.2, 0.5, dot(p / r, ppEarth)); }
  float c = dot(d, ppSun); L *= 0.75 + 0.45 * c * c + 1.1 * pow(max(c, 0.0), 12.0); if (h2 < 6400.0 && b < 0.0) { float f = sqrt(1.0 - h2 / 6400.0); L *= mix(1.0, 0.30, smoothstep(0.0, 0.6, f)); od *= 0.5; } gl_FragColor = vec4(L * ppSunE * 0.22, clamp(od * 0.30, 0.0, 0.5)) * uSpace;
}` }));
    m.renderOrder = 5; m.frustumCulled = false; m.onBeforeRender = () => {}; this.shell = m; return m;
  }

  // height of the sun above the seen horizon at a place, in degrees; and the turn that gives a wanted height there (evening or morning)
  heightAt(n) { return ELEV(n.x * this.sun.x + n.y * this.sun.y + n.z * this.sun.z, DIP) / RAD; }
  turnFor(n, height, evening) {
    const e = (height * RAD * (Math.PI / 2 + DIP)) / (Math.PI / 2) - DIP, lat = Math.asin(n.y), c = clamp(Math.sin(e) / Math.cos(lat), -1, 1), a = Math.acos(c) / RAD, lon = Math.atan2(n.x, n.z) / RAD;
    return lon + (evening ? -a : a);
  }
  sunFor(turn) {
    const S = dirOf(0, turn), E = dirOf(15, turn - EARTH_AT), M = dirOf(27, turn - MOON_AT);
    this.sun.set(S.x, S.y, S.z); this.earthDir.set(E.x, E.y, E.z); this.moonDir.set(M.x, M.y, M.z);
  }
  // let the time run (quickly) to a wanted turn: forward, that is west; or the short way, when nobody can tell
  goTo(turn, seconds, short) { const from = this.turn; let d = (((from - turn) % 360) + 360) % 360; if (d > (short ? 180 : 335)) d -= 360; this.run = { from, d, t: 0, seconds }; }

  update(dt, time, camera, up) {
    const L = this.light.u, px = this.renderer.getPixelRatio();
    const here = this.heightAt(up);
    if (this.run) { const r = this.run; r.t = Math.min(1, r.t + dt / r.seconds); this.turn = r.from - r.d * r.t * r.t * (3 - 2 * r.t); if (r.t >= 1) this.run = null; } else {
      // evenings and mornings pass slowly, the middle of the day and of the night a little faster
      this.turn -= (360 / DAY) * dt * this.pace * lerp(1.12, 0.55, Math.exp(-(((here + 1) / 9) ** 2)));
    }
    this.turn = ((this.turn % 360) + 360) % 360;
    this.sunFor(this.turn);
    const cam = camera.position, high = Math.max(0, cam.length() - R), dip = Math.acos(R / (R + Math.max(0.6, Math.min(high, 60) * 0.62))), rise = ELEV(up.dot(this.sun), dip);
    this.elev = rise / RAD; this.dip = dip; this.space = smooth(45, 150, high);
    L.ppUp.value.copy(up); L.ppSun.value.copy(this.sun); L.ppEarth.value.copy(this.earthDir); L.ppDip.value = dip; L.ppTime.value = time; L.ppHaze.value = 0.0021 * (1 - this.space);
    this.air.update(rise, ELEV(up.dot(this.earthDir), dip));

    // the eye adapts
    let k = 0; const h = this.elev; while (k < EYE.length - 2 && EYE[k + 1][0] < h) k++;
    this.exposure = Math.exp(lerp(Math.log(EYE[k][1]), Math.log(EYE[k + 1][1]), clamp((h - EYE[k][0]) / (EYE[k + 1][0] - EYE[k][0]), 0, 1)));
    this.exposure = lerp(this.exposure, 1.42, this.space) * 3.9;
    L.ppFill.value = lerp(Math.max(1, (136 / this.exposure) * (1 - smooth(-3, 6, h)) * lerp(1, 1.5, smooth(-14, -7, h))), 1, this.space);
    this.night = 1 - smooth(-14, -3.5, h); this.dark = 1 - smooth(-12, 2, h); L.ppNight.value = this.dark * (1 - this.space); L.ppAdapt.value = 3.56 * (1 - smooth(-12.5, 10, h)) * (1 - this.space);
    if (this.skyU) {
      const q = new THREE.Matrix4().makeRotationY((this.turn + this.starAt) * RAD).multiply(new THREE.Matrix4().makeRotationX(0.42)); this.skyU.uTurn.value.setFromMatrix4(q);
      this.skyU.uNight.value = lerp(this.night, 21, this.space); this.skyU.uMilk.value = lerp(this.night, 4, this.space); this.skyU.uPx.value = px; this.skyU.uTime.value = time;
      this.domeU.uSpace.value = this.space; if (this.shell) this.shell.visible = this.space > 0.01;
      // Earth and Moon are bright things in a dark picture: the eye sees both well, a camera could not
      const g = lerp(1.0, 1 / this.exposure, 0.95), put = (m, d) => { m.position.copy(cam).addScaledVector(d, 1000); m.scale.setScalar(m.userData.r * lerp(1, 0.66, this.space)); m.updateMatrixWorld(); };       // out there one looks through a longer lens
      this.pose(this.earth, this.earthDir, this.turn - EARTH_AT + 90 - 16 + time * 0.35, -0.62, 0.38); put(this.earth, this.earthDir); this.earth.material.uniforms.uGain.value = lerp(lerp(1.25, 0.98 * g, this.night), 0.86, this.space); this.earth.material.uniforms.uDrift.value = time * 0.00004;
      this.pose(this.moon, this.moonDir, this.turn - MOON_AT + 90, -0.45, -0.3); put(this.moon, this.moonDir); this.moon.material.uniforms.uGain.value = lerp(lerp(0.95, 0.9 * g, this.night), 0.72, this.space);
    }
    this.lampFollow(camera, up);
  }

  // one lamp with shadows: the sun, and when it is gone, the Earth
  lampFollow(camera, up) {
    const sun = this.elev > -10.5, d = sun ? this.sun : this.earthDir, l = this.lamp, S = this.light.u;
    S.ppKey.value = sun ? 1 : 0;
    const high = camera.position.length() - R, r = high > 30 ? 104 : 46, f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    f.addScaledVector(up, -f.dot(up)); const focus = high > 30 ? new THREE.Vector3() : up.clone().multiplyScalar(R + 1).addScaledVector(f, 13);
    const right = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), top = new THREE.Vector3().crossVectors(right, d), t = (2 * r) / l.shadow.mapSize.x, snap = (v) => Math.round(focus.dot(v) / t) * t;
    const at = right.multiplyScalar(snap(right)).addScaledVector(top, snap(top)).addScaledVector(d, focus.dot(d));
    l.target.position.copy(at); l.position.copy(at).addScaledVector(d, 170); l.updateMatrixWorld(); l.target.updateMatrixWorld();
    const c = l.shadow.camera; if (c.right !== r) { Object.assign(c, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 340 }); c.updateProjectionMatrix(); }
    l.shadow.radius = sun ? 1.5 : 3.2; l.shadow.normalBias = r > 50 ? 0.07 : 0.03;
  }
  sunColor() { return Air.sunColor(Math.max(this.elev, 0.4) * RAD); }
}
