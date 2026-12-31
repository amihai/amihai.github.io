import * as THREE from 'three';
import { LIT_GLSL } from './light.js';
import { AT, R, RAIN, heightAt, offset, random, rainAt } from './planet.js';

// The rain under the cloud that never leaves. From outside: grey curtains that hang from the cloud, lit from behind. From
// inside: threads of water around the eye and small crowns where they land. It falls toward the centre of the planet, leaning with the wind.
const N = 5200, RADIUS = 11, HEIGHT = 11, SPEED = 8.6;

export class Rain {
  constructor(light) {
    this.group = new THREE.Group(); this.group.name = 'rain'; const r = random(5), u = this.u = { ...light.u, uIn: { value: 0 }, uE: { value: new THREE.Vector3() }, uN: { value: new THREE.Vector3() }, uO: { value: new THREE.Vector3() }, uFloor: { value: R }, uShift: { value: new THREE.Vector2() }, uVeil: { value: 1 } };
    const soft = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

    // threads: each lives in a box that is carried along with the walker, and wraps around when he moves
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iR', new THREE.InstancedBufferAttribute(Float32Array.from({ length: N * 4 }, () => r()), 4)); g.instanceCount = N;
    this.threads = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, ...soft, vertexShader: /* glsl */ `
${LIT_GLSL}
attribute vec4 iR; uniform vec3 uE, uN, uO; uniform vec2 uShift; uniform float uFloor; varying float vA; varying vec2 vQ; varying vec3 vC;
void main() {
  vec2 h = (fract(iR.xy - uShift / ${(RADIUS * 2).toFixed(1)}) - 0.5) * ${(RADIUS * 2).toFixed(1)}; float sp = ${SPEED.toFixed(1)} * (0.85 + 0.3 * iR.w), y = fract(iR.z - ppTime * sp / ${HEIGHT.toFixed(1)}) * ${HEIGHT.toFixed(1)}, d = length(h);
  vec3 down = normalize(-ppUp + uE * (0.16 + 0.05 * sin(ppTime * 0.7 + iR.x * 6.0))), p = uO + uE * h.x + uN * h.y + ppUp * (uFloor - ${R.toFixed(1)} + y - d * d / ${(2 * R).toFixed(1)}) - down * 0.0;
  float len = 0.20 + 0.14 * iR.w; vec3 view = normalize(cameraPosition - p), s = normalize(cross(view, down)); float dist = distance(cameraPosition, p), w = max(0.0016, dist * 0.00055);
  vQ = position.xy; vA = smoothstep(0.35, 1.3, dist) * (1.0 - smoothstep(${(RADIUS * 0.6).toFixed(1)}, ${RADIUS.toFixed(1)}, d)) * 0.0021 / w;
  p += s * position.x * w - down * position.y * len; vPp = p; { vec3 u = normalize(p), d = normalize(p - cameraPosition); vC = ppSkyLight(u, u, 0.35) * 0.95 + ppSunAt(u) * 0.05 * pow(max(dot(d, ppSun), 0.0), 4.0) + ppEarthAt(u) * 0.12; } gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`, fragmentShader: /* glsl */ `
varying float vA; varying vec2 vQ; varying vec3 vC; uniform float uIn;
void main() { float a = max(0.0, 1.0 - vQ.x * vQ.x) * sin(clamp(vQ.y, 0.0, 1.0) * 3.1416) * vA * uIn * 1.05; gl_FragColor = vec4(vC * a, a * 0.55); }` }));
    this.threads.frustumCulled = false; this.threads.renderOrder = 20;

    // crowns: two crossed sheets where a drop has just landed
    const m = 900, k = new THREE.InstancedBufferGeometry(), P = new Float32Array(m * 4); let q = 0;
    while (q < m) { const a = r() * 6.2832, d = Math.sqrt(r()) * (RAIN.r + 1), n = offset(AT.rain, Math.cos(a) * d, Math.sin(a) * d); if (rainAt(n) < 0.5) continue; const h = R + Math.max(0, heightAt(n)) + 0.004; P.set([n.x * h, n.y * h, n.z * h, r()], q * 4); q++; }
    k.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); k.setIndex([0, 1, 2, 0, 2, 3]); k.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 4)); k.instanceCount = m;
    this.crowns = new THREE.Mesh(k, new THREE.ShaderMaterial({ uniforms: u, ...soft, vertexShader: /* glsl */ `
attribute vec4 iP; uniform float ppTime; varying vec2 vQ; varying float vT, vH; varying vec3 vPp;
float h(float x) { return fract(sin(x * 91.17) * 43758.5); }
void main() {
  float t = ppTime * (2.2 + iP.w) + iP.w * 31.0, n = floor(t); vT = fract(t); vec3 u = normalize(iP.xyz), e = normalize(cross(vec3(0.1, 0.99, 0.1), u)), b = cross(u, e); vH = h(n + iP.w * 7.0);
  vec3 p = iP.xyz + e * (h(n + iP.w) - 0.5) * 1.1 + b * (h(n * 1.7 + iP.w) - 0.5) * 1.1, v = normalize(cameraPosition - p), s = normalize(cross(u, v)); float z = 0.035 + 0.045 * vH;
  p += s * position.x * z * (0.5 + vT) + u * position.y * z * 1.35 * (1.0 - 0.35 * vT); vQ = position.xy; vPp = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (distance(cameraPosition, p) > 15.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`, fragmentShader: /* glsl */ `
${LIT_GLSL}
varying vec2 vQ; varying float vT, vH; uniform float uIn;
void main() { float y = vQ.y, x = vQ.x, a = 0.0; for (int i = 0; i < 8; i++) { float f = float(i) / 3.5 - 1.0, k = fract(sin(float(i) * 12.7 + vH * 91.0) * 437.5), px = f * (0.30 + 0.62 * vT) * (0.75 + 0.4 * k), py = (1.0 - f * f * 0.45) * 2.9 * vT * (1.0 - vT) * (0.55 + 0.6 * k), q = 13.0 + 8.0 * k; a += (0.35 + 0.65 * k) * exp(-(pow((x - px) * q, 2.0) + pow((y - py) * q * 0.62, 2.0))); } a += 0.5 * exp(-pow((y - 0.03) * 22.0, 2.0)) * smoothstep(0.55, 0.1, abs(x)) * (1.0 - vT); a *= (1.0 - vT) * uIn; if (a < 0.01) discard; vec3 u = normalize(vPp); gl_FragColor = vec4((ppSkyLight(u, u, 0.4) * 1.0 + ppEarthAt(u) * 0.1) * a * 0.75, a * 0.35); }` }));
    this.crowns.frustumCulled = false; this.crowns.renderOrder = 19;

    // curtains: sheets that hang from the cloud, one inside the other
    const seg = 72, rows = 7, pos = [], uv = [], idx = [], c = new THREE.Vector3(AT.rain.x, AT.rain.y, AT.rain.z), e = new THREE.Vector3(0, 1, 0).cross(c).normalize(), n = new THREE.Vector3().crossVectors(c, e), v = new THREE.Vector3();
    [0.35, 0.62, 0.86, 1.02].forEach((f, s) => { const base = pos.length / 3; for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = (i / seg) * 6.2832 + s, w = (RAIN.r * f * (1 + 0.10 * Math.sin(a * 3 + s * 2) + 0.05 * Math.sin(a * 7))) / R, y = j / rows, h = R - 0.6 + y * 20.5; v.copy(c).multiplyScalar(Math.cos(w)).addScaledVector(e, Math.sin(w) * Math.cos(a)).addScaledVector(n, Math.sin(w) * Math.sin(a)).multiplyScalar(h).addScaledVector(e, y * -2.6); pos.push(v.x, v.y, v.z); uv.push((i / seg) * f * 5 + s * 0.37, y); } for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const q0 = base + j * (seg + 1) + i; idx.push(q0, q0 + 1, q0 + seg + 1, q0 + 1, q0 + seg + 2, q0 + seg + 1); } });
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); cg.setIndex(idx);
    this.curtains = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: u, ...soft, side: THREE.DoubleSide, vertexShader: /* glsl */ `
${LIT_GLSL}
varying vec2 vUv; varying vec3 vC;
void main() { vUv = uv; vPp = position; vec3 u = normalize(vPp), d = normalize(vPp - cameraPosition); vC = ppSkyLight(u, u, 0.55) * 0.62 + ppSunAt(u) * (0.030 + 0.16 * pow(max(dot(d, ppSun), 0.0), 5.0)) + ppEarthAt(u) * 0.09; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`, fragmentShader: /* glsl */ `
uniform highp sampler3D ppNoise; uniform float ppTime, uVeil; varying vec2 vUv; varying vec3 vPp, vC;
void main() {
  float l = distance(vPp, cameraPosition), x = vUv.x, y = vUv.y, edge = smoothstep(0.0, 0.14, y) * smoothstep(0.86, 0.30, y) * smoothstep(2.0, 9.0, l) * 0.46 * uVeil; if (edge < 0.004) discard;
  float n = texture(ppNoise, vec3(x * 1.15, y * 0.16 + ppTime * 0.115, 0.3)).g, m = texture(ppNoise, vec3(x * 7.9 + 0.2, y * 0.34 + ppTime * 0.23, 0.7)).b, b = texture(ppNoise, vec3(x * 0.55, y * 0.05 + ppTime * 0.03, ppTime * 0.012)).r;
  float a = (0.30 + 0.70 * smoothstep(0.30, 0.86, n * 0.62 + m * 0.38)) * smoothstep(0.26, 0.70, b) * edge; gl_FragColor = vec4(vC * a, a);
}` }));
    this.curtains.renderOrder = 15; this.group.add(this.curtains, this.crowns, this.threads); this.at = new THREE.Vector3(9, 9, 9);
  }

  update(dt, time, camera, up) {
    const w = rainAt(up), high = camera.position.length() - R, near = up.x * AT.rain.x + up.y * AT.rain.y + up.z * AT.rain.z, u = this.u;
    this.amount = w * (high < 14 ? 1 : 0); u.uIn.value = this.amount; this.threads.visible = this.crowns.visible = this.amount > 0.02; u.uVeil.value = 1 - Math.min(1, Math.max(0, (high - 12) / 30)); this.curtains.visible = u.uVeil.value > 0.01 && near > Math.cos(92 / R); if (!this.threads.visible) return;
    // the frame of the box is carried without turning; walking shifts it, so that drops do not walk along
    const o = u.uO.value, E = u.uE.value, n = u.uN.value; if (this.at.distanceTo(up) > 0.4) { E.set(0.1, 0.99, 0.1).cross(up).normalize(); n.crossVectors(up, E); u.uShift.value.set(0, 0); } else { const d = up.clone().sub(this.at).multiplyScalar(R); u.uShift.value.x += d.dot(E); u.uShift.value.y += d.dot(n); E.addScaledVector(up, -E.dot(up)).normalize(); n.crossVectors(up, E); }
    this.at.copy(up); o.copy(up).multiplyScalar(R); u.uFloor.value = R + Math.max(0, heightAt(up)) - 1.2;
  }
}
