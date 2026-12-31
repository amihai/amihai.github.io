import * as THREE from 'three';
import { LIT_GLSL, WIND_GLSL } from './light.js';
import { AT, PATH, R, ground, metres, noise3, normalAt, offset, random, smooth } from './planet.js';

// Three fields that no scan could give in such numbers: poppies on the hill of the chair, dandelions gone to seed on the
// plain before the last hill, and the petals that lie under the violet trees. Light, wind and shade are the same as everywhere.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

// a place beside the path: `at` in hundredths of the way around, `side` metres to the right (or left, when negative)
export function beside(at, side) {
  const i = (at / 100) * PATH.n, q = PATH.point(i), t = PATH.tangent(i), k = side / R, x = q.x + (q.y * t.z - q.z * t.y) * k, y = q.y + (q.z * t.x - q.x * t.z) * k, z = q.z + (q.x * t.y - q.y * t.x) * k, l = 1 / Math.hypot(x, y, z);
  return { x: x * l, y: y * l, z: z * l };
}

const SWAY = /* glsl */ `
uniform vec3 ppEye;
// a flower grows out of the grass where one begins to see it
float ppSeen(vec3 ip, float reach) { return 1.0 - smoothstep(reach * 0.78, reach, distance(ppEye, ip)); }
// how far something light leans at the height h above its root ip
vec3 ppLean(vec3 ip, float h) { vec3 u = normalize(ip), w = ppWindDir(u); float g = ppGust(ip), a = dot(ip, vec3(3.1, 2.3, 1.7)); return (w * (0.25 + 1.25 * g) + (cross(w, u) * sin(ppTime * 1.7 + a) + w * sin(ppTime * 2.3 + a * 1.3)) * (0.10 + 0.22 * g)) * h * h * 0.85; }
`;

// pieces of geometry with a colour of their own, joined into one
function join(parts) {
  const P = [], N = [], C = [], I = []; let k = 0;
  for (const [g, colour] of parts) { g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(...colour(p.getX(i), p.getY(i), p.getZ(i), i)); } for (const i of g.index.array) I.push(i + k); k += p.count; }
  const g = new THREE.BufferGeometry(); for (const [name, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(I); return g;
}
const sheet = (nu, nv, f) => { const p = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) p.push(...f((i / nu) * 2 - 1, j / nv)); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); return g; };
const stalk = (h, w, bow) => [0, 1].map((k) => sheet(1, 5, (s, t) => { const x = bow * t * t, d = s * w * (1 - 0.35 * t); return k ? [x + d, h * t, 0] : [x, h * t, d]; }));

// a poppy: four petals like crumpled silk, two outside and two inside, around a dark heart
function poppy(seed) {
  const r = random(seed), H = 0.36 + r() * 0.12, bow = 0.03 * (r() - 0.3), nod = 0.25 + r() * 0.5, open = 0.75 + r() * 0.45, parts = stalk(H, 0.0016, bow).map((g) => [g, (x, y) => [0.055, 0.095 + y * 0.03, 0.032]]);
  const m = new THREE.Matrix4().makeRotationZ(-nod).setPosition(bow, H, 0), turn = r() * 6;
  for (let k = 0; k < 4; k++) {
    const a0 = turn + k * 1.5708 + (k > 1 ? 0.7854 : 0) - (k > 1 ? 3.1416 : 0) + (k % 2) * 1.5708, big = k < 2 ? 1 : 0.88, ph = r() * 6;
    const g = sheet(8, 7, (s, t) => { const w = Math.sin(Math.PI * Math.min(1, 0.10 + t * 0.62)) ** 0.8, a = a0 + s * 1.05 * w, q = (0.003 + 0.036 * big * t * (1 - 0.13 * s * s * t)) * (0.55 + 0.45 * open), y = (k < 2 ? 0 : 0.002) + 0.031 * big * t ** (1.0 + 1.1 * open) * (1.5 - 0.62 * open) + 0.0026 * t * Math.sin(s * 8 + ph) + 0.0012 * Math.sin(s * 19 + t * 5 + ph); return [Math.cos(a) * q, y, Math.sin(a) * q]; });
    g.userData = { nu: 8 }; g.applyMatrix4(m); parts.push([g, (x, y, z, i) => { const t = Math.floor(i / 9) / 7, d = smooth(0.12, 0.34, t), v = 0.8 + 0.25 * Math.sin(i * 2.3); return [0.035 + 0.585 * d * v, 0.004 + 0.022 * d * v, 0.008 + 0.006 * d]; }]);
  }
  const c = new THREE.IcosahedronGeometry(0.0062, 1); c.setIndex([...Array(c.attributes.position.count).keys()]); c.scale(1, 1.25, 1).translate(0, 0.006, 0).applyMatrix4(m); parts.push([c, () => [0.05, 0.065, 0.028]]);
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.28, q = 0.0085 + 0.002 * r(), s = sheet(1, 1, (u, t) => [Math.cos(a + u * 0.07) * q * t, 0.004 + 0.0075 * t, Math.sin(a + u * 0.07) * q * t]); s.applyMatrix4(m); parts.push([s, () => [0.012, 0.008, 0.016]]); }
  return join(parts);
}

// the head of a dandelion that has gone to seed: a ball of small parachutes, drawn once
function puff() {
  const n = 256, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d'), r = random(17); g.translate(n / 2, n / 2); g.lineCap = 'round';
  const haze = g.createRadialGradient(0, 0, 10, 0, 0, 104); haze.addColorStop(0, 'rgba(255,255,255,0.20)'); haze.addColorStop(0.75, 'rgba(255,255,255,0.13)'); haze.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = haze; g.beginPath(); g.arc(0, 0, 104, 0, 7); g.fill();
  for (let i = 0; i < 130; i++) {
    const a = r() * 6.2832, z = r() * 2 - 1, q = Math.sqrt(1 - z * z), len = 88 + r() * 10, x = Math.cos(a) * q * len, y = Math.sin(a) * q * len, far = z < 0 ? 0.55 : 1;
    g.strokeStyle = `rgba(255,255,255,${0.30 * far})`; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x * 0.16, y * 0.16); g.lineTo(x, y); g.stroke();
    // each parachute: fine hairs that open away from the middle, seen more or less from the side
    const flat = Math.max(0.28, Math.abs(z)), dir = Math.atan2(y, x), hair = 15 + r() * 5; g.lineWidth = 0.75; g.strokeStyle = `rgba(255,255,255,${0.42 * far})`;
    for (let k = 0; k < 15; k++) { const b = (k / 15) * 6.2832 + r() * 0.3, u = Math.cos(b) * hair * flat + 4, v = Math.sin(b) * hair; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(dir) * u - Math.sin(dir) * v, y + Math.sin(dir) * u + Math.cos(dir) * v); g.stroke(); }
  }
  g.fillStyle = 'rgba(150,120,80,0.75)'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Fields {
  constructor(light, density = 1) { this.light = light; this.density = Math.max(0.5, density); this.group = new THREE.Group(); this.group.name = 'fields'; this.near = []; }

  // things that stand at places: [{ n, yaw, size, tilt }] of one geometry
  many(g, m, at, middle, reach, shadow = false) {
    const x = new THREE.InstancedMesh(g, m, at.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), o = {}; let far = 0;
    at.forEach((a, i) => { ground(a.n, o); const s = normalAt(a.n, 0.4), up = V(a.n.x, a.n.y, a.n.z).lerp(V(s.x, s.y, s.z), a.tilt ?? 0.3).normalize(); q.setFromUnitVectors(UP, up).multiply(new THREE.Quaternion().setFromAxisAngle(UP, a.yaw)); if (a.roll) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(a.roll[0], 0, a.roll[1]))); x.setMatrixAt(i, M.compose(V(a.n.x, a.n.y, a.n.z).multiplyScalar(R + (a.h ?? o.h) + (a.lift || 0)), q, V(a.size, a.size, a.size))); if (a.tint) x.setColorAt(i, new THREE.Color(...a.tint)); far = Math.max(far, metres(a.n, middle)); });
    x.frustumCulled = false; x.receiveShadow = true; x.castShadow = shadow; x.matrixAutoUpdate = false; this.group.add(x); this.near.push({ x, middle, reach: far + reach }); return x;
  }

  sow(noise, violet = []) {
    const r = random(2026), o = {}, L = this.light, k = this.density, some = (n, from, to, inner, outer, like) => { const out = []; for (let t = 0; out.length < n * k && t < n * 40; t++) { const s = from + (to - from) * r(), p = beside(s, (r() < 0.5 ? -1 : 1) * (inner + (outer - inner) * r() ** 1.35)); ground(p, o); if (o.grass < 0.35 || o.h < 0.05 || o.toPath < inner * 0.8 || like(p, s, o) < r()) continue; out.push({ n: p, yaw: r() * 6.2832, size: 0.8 + r() * 0.45, tint: [0.86 + r() * 0.28, 0.9 + r() * 0.2, 0.9 + r() * 0.2] }); } return out; };
    const drift = (f, s, a, b) => (p) => smooth(a, b, noise3(p.x * f + s, p.y * f, p.z * f - s));

    // poppies: from the top of the chair's hill down its western side
    const silk = L.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { key: 'poppy', thin: [1.35, 0.55, 0.5], matt: 0.35, vertexHead: SWAY, vertex: '{ vec3 ip = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float s = ppSeen(ip, 32.0); ppW.xyz = ip + (ppW.xyz - ip) * s + ppLean(ip, position.y) * s; }' });
    const red = drift(15, 3.3, -0.25, 0.25), poppies = some(1500, 26.5, 36.5, 1.15, 8.5, (p, s) => red(p) * smooth(26.5, 28.5, s) * smooth(36.5, 34, s) * smooth(1.1, 2.0, metres(p, AT.chair)));
    for (let v = 0; v < 4; v++) this.many(poppy(90 + v), silk, poppies.filter((_, i) => i % 4 === v), AT.chair, 32);

    // dandelions: a white plain
    const plain = drift(11, 8.8, -0.35, 0.2), seeds = some(1900, 67.6, 75.6, 0.95, 11, (p, s) => plain(p) * smooth(67.6, 69.4, s) * smooth(75.6, 74, s)), mid = beside(71.6, 0), H = 0.34;
    const stem = join(stalk(H, 0.0017, 0.012).map((g) => [g, (x, y) => [0.085 + y * 0.16, 0.105 + y * 0.03, 0.045 + y * 0.05]]));
    this.many(stem, silk, seeds, mid, 32); this.balls(seeds, H, mid, puff());
    this.drift(noise, mid);

    // petals under the trees that shed them, on the grass, on the path and on the water by the island
    const petal = join([[sheet(2, 2, (s, t) => [s * 0.011 * Math.sin(Math.PI * (0.16 + 0.72 * t)), 0.004 * s * s + 0.003 * Math.sin(t * 3.1), (t - 0.5) * 0.031]), () => [1, 1, 1]]]), lilac = L.patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.34, 0.20, 0.62), roughness: 0.75, side: THREE.DoubleSide }), { key: 'petals', thin: [0.8, 0.6, 1.1], matt: 0.5, vertexHead: SWAY, vertex: '{ vec3 ip = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; ppW.xyz = ip + (ppW.xyz - ip) * ppSeen(ip, 19.0); }' });
    for (const group of violet) { const at = [], many = Math.round((group.length > 1 ? 330 : 700) * k); for (const t of group) for (let i = 0; i < many; i++) { const a = r() * 6.2832, d = Math.sqrt(r()) * 4.3 * (0.75 + 0.5 * r()), p = offset(t, Math.cos(a) * d, Math.sin(a) * d); ground(p, o); if (o.rock > 0.6) continue; const wet = o.h < 0; at.push({ n: p, yaw: r() * 6.2832, size: 0.75 + r() * 0.6, tilt: wet ? 0 : 0.9, h: wet ? 0 : undefined, lift: wet ? 0.006 : 0.005 + r() * (o.path > 0.5 ? 0.003 : 0.035 * o.grass), roll: wet ? null : [(r() - 0.5) * 0.7, (r() - 0.5) * 0.7], tint: [0.8 + r() * 0.5, 0.85 + r() * 0.4, 0.85 + r() * 0.3] }); } this.many(petal, lilac, at, group[Math.floor(group.length / 2)], 17); }
    return this;
  }

  // the white balls on the stems: always turned to the eye, bright when the sun stands behind them
  balls(at, H, middle, map) {
    const g = new THREE.InstancedBufferGeometry(), A = new Float32Array(at.length * 4), B = new Float32Array(at.length * 2), o = {}; at.forEach((a, i) => { ground(a.n, o); const h = R + o.h; A.set([a.n.x * h, a.n.y * h, a.n.z * h, H * a.size], i * 4); B.set([a.size, a.yaw], i * 2); });
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iP', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iR', new THREE.InstancedBufferAttribute(B, 2)); g.instanceCount = at.length;
    const m = new THREE.Mesh(g, this.fluff({ map, vertex: /* glsl */ `
attribute vec4 iP; attribute vec2 iR;
void main() { vec3 u = normalize(iP.xyz), p = iP.xyz + (u * iP.w + ppLean(iP.xyz, iP.w)) * ppSeen(iP.xyz, 32.0), v = normalize(cameraPosition - p), x = normalize(cross(u, v)), y = cross(v, x); float s = 0.034 * iR.x * ppSeen(iP.xyz, 32.0), c = cos(iR.y), q = sin(iR.y); vQ = position.xy; vS = 1.0; vPp = p + (x * position.x + y * position.y) * s; vN = normalize(x * position.x + y * position.y + v * 0.6); vT = mat2(c, q, -q, c) * position.xy * 0.5 + 0.5; gl_Position = projectionMatrix * viewMatrix * vec4(vPp + v * s, 1.0); }` })); m.frustumCulled = false; m.renderOrder = 3; this.group.add(m); this.near.push({ x: m, middle, reach: 46 });
  }
  // a few seeds that have let go
  drift(noise, middle) {
    const n = 46, g = new THREE.InstancedBufferGeometry(), r = random(7), A = new Float32Array(n * 4), e = V(0, 1, 0).cross(V(middle.x, middle.y, middle.z)).normalize(), b = V().crossVectors(V(middle.x, middle.y, middle.z), e); for (let i = 0; i < n; i++) { const p = V(middle.x, middle.y, middle.z).addScaledVector(e, ((r() - 0.5) * 46) / R).addScaledVector(b, ((r() - 0.5) * 30) / R).normalize().multiplyScalar(R + 2.4); A.set([p.x, p.y, p.z, r()], i * 4); }
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iP', new THREE.InstancedBufferAttribute(A, 4)); g.instanceCount = n;
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 128 }), k = c.getContext('2d'); k.strokeStyle = 'rgba(255,255,255,0.8)'; k.lineWidth = 1.3; k.lineCap = 'round'; for (let i = 0; i < 19; i++) { const a = -Math.PI * (0.06 + (0.88 * i) / 18); k.beginPath(); k.moveTo(32, 44); k.lineTo(32 + Math.cos(a) * 28, 44 + Math.sin(a) * 34); k.stroke(); } k.beginPath(); k.moveTo(32, 44); k.lineTo(33, 104); k.stroke(); k.strokeStyle = 'rgba(120,90,60,1)'; k.lineWidth = 4; k.beginPath(); k.moveTo(33, 104); k.lineTo(33, 118); k.stroke(); const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(g, this.fluff({ map, vertex: /* glsl */ `
attribute vec4 iP;
void main() { float l = fract(iP.w + ppTime * 0.021 * (0.7 + 0.6 * iP.w)), a = iP.w * 40.0; vec3 u = normalize(iP.xyz), w = ppWindDir(u), b = cross(u, w), p = iP.xyz + w * (l * 15.0 - 7.5) + b * (sin(l * 9.0 + a) * 0.9) + u * (sin(l * 6.0 + a * 1.7) * 0.7 - 0.6 + l * 1.4), v = normalize(cameraPosition - p), x = normalize(cross(u, v)), y = cross(v, x); float t = 0.35 * sin(ppTime * 0.7 + a), s = 0.016; vec2 q = vec2(position.x * 0.5, position.y), z = mat2(cos(t), sin(t), -sin(t), cos(t)) * q; vQ = vec2(0.0); vS = smoothstep(0.0, 0.12, l) * smoothstep(1.0, 0.86, l) * smoothstep(0.5, 1.4, distance(cameraPosition, p)) * smoothstep(26.0, 20.0, distance(cameraPosition, p)); vPp = p + (x * z.x + y * z.y) * s * 2.0; vN = u; vT = position.xy * 0.5 + 0.5; gl_Position = projectionMatrix * viewMatrix * vec4(vPp, 1.0); }` })); m.frustumCulled = false; m.renderOrder = 4; this.group.add(m); this.near.push({ x: m, middle, reach: 48 });
  }
  fluff({ map, vertex }) {
    return new THREE.ShaderMaterial({ uniforms: { ...this.light.u, tMap: { value: map } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: `uniform highp sampler3D ppNoise; uniform float ppTime; varying vec2 vQ, vT; varying vec3 vPp, vN; varying float vS;\n${WIND_GLSL}\n${SWAY}\n${vertex}`, fragmentShader: /* glsl */ `
${LIT_GLSL}
varying vec2 vQ, vT; varying vec3 vN; varying float vS; uniform sampler2D tMap;
void main() {
  vec4 t = texture2D(tMap, vT); float a = t.a * vS; if (a < 0.01) discard; vec3 u = normalize(vPp), N = normalize(vN), d = normalize(vPp - cameraPosition); vec2 sh = ppShadeAt(u); float s = max(dot(d, ppSun), 0.0), e = max(dot(d, ppEarth), 0.0);
  vec3 L = ppSkyLight(u, N, sh.g) + ppSunAt(u) * sh.r * (0.13 + 0.16 * max(dot(N, ppSun), 0.0) + 0.55 * pow(s, 9.0)) + ppEarthAt(u) * (0.16 + 0.10 * max(dot(N, ppEarth), 0.0) + 0.6 * pow(e, 9.0));
  if (ppLamp.w > 0.001) { vec3 l = ppLamp.xyz - vPp; float q = dot(l, l); L += vec3(1.0, 0.62, 0.30) * ppLamp.w / (q + 0.4) * smoothstep(420.0, 60.0, q) * 0.25; }
  vec3 c = ppAir(L * t.rgb * vec3(0.92, 0.91, 0.88), vPp); c = mix(c, dot(c, vec3(0.22, 0.6, 0.18)) * vec3(0.78, 0.95, 1.25), ppNight * 0.5); gl_FragColor = vec4(c * a, a);
}` });
  }

  update(camera, up) { for (const { x, middle, reach } of this.near) x.visible = up.x * middle.x + up.y * middle.y + up.z * middle.z > Math.cos(Math.min(3, reach / R)); }
}
