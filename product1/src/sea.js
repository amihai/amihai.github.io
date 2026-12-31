import * as THREE from 'three';
import { fitModel, mulberry32, noise2, clamp, smoothstep } from '@engine';

// Under water. The web of light is not painted: rays are sent through a wavy surface and counted where they land. The same light
// gives the bright net on sand and metal, and, followed through the water, the shafts. Bubbles bend and mirror the sea as air does.
const TAU = Math.PI * 2;
export function causticMap(N = 512, rays = 1000) {
  const r = mulberry32(7), W = [], sum = new Float32Array(N * N), at = (v) => ((v % 1) + 1) % 1 * N;
  while (W.length < 34) { const a = r() * TAU, k = 3 + r() * 7, kx = Math.round(Math.cos(a) * k), ky = Math.round(Math.sin(a) * k), l = Math.hypot(kx, ky); if (l >= 1) W.push({ kx, ky, p: r() * TAU, h: (0.037 / l ** 2) * TAU * 0.12 }); }
  // cos(x + y) from tables of x and y: a thousand times a thousand rays in a moment
  const T = W.map((w) => { const f = (k, p) => { const c = new Float32Array(rays), s = new Float32Array(rays); for (let i = 0; i < rays; i++) { const a = (TAU * k * (i + 0.5)) / rays + p; c[i] = Math.cos(a); s[i] = Math.sin(a); } return [c, s]; }; return [...f(w.kx, w.p), ...f(w.ky, 0)]; });
  for (let j = 0; j < rays; j++) for (let i = 0; i < rays; i++) {
    let gx = 0, gy = 0; for (let n = 0; n < W.length; n++) { const t = T[n], c = (t[0][i] * t[2][j] - t[1][i] * t[3][j]) * W[n].h; gx += W[n].kx * c; gy += W[n].ky * c; }
    const u = at((i + 0.5) / rays - gx), v = at((j + 0.5) / rays - gy), a = Math.floor(u) % N, b = Math.floor(v) % N, fu = u % 1, fv = v % 1, a1 = (a + 1) % N, b1 = (b + 1) % N;
    sum[b * N + a] += (1 - fu) * (1 - fv); sum[b * N + a1] += fu * (1 - fv); sum[b1 * N + a] += (1 - fu) * fv; sum[b1 * N + a1] += fu * fv;
  }
  const mean = (rays * rays) / (N * N), d = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { const v = clamp((sum[i] / mean) * 0.25, 0, 1) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// what the sea looks like in direction d
export const SEA_GLSL = /* glsl */ `
vec3 seaAt(vec3 d) {
  float u = d.y;
  vec3 c = mix(vec3(0.0018, 0.017, 0.046), vec3(0.006, 0.07, 0.165), smoothstep(-0.4, 0.06, u));
  c = mix(c, vec3(0.028, 0.29, 0.5), smoothstep(-0.02, 0.62, u));
  return c + vec3(0.42, 0.95, 1.15) * 2.4 * smoothstep(0.66, 0.99, u);
}`;
const BLOCK = /* glsl */ `#ifdef USE_UNDERWATER
  if (under > 0.0) {
    vec4 wpu = uInvViewProj * vec4(uv * 2.0 - 1.0, min(depth, 0.999999) * 2.0 - 1.0, 1.0);
    vec3 spot = wpu.xyz / wpu.w, ray = spot - uCamPos, rd = normalize(ray);
    float open = step(0.99999, depth), dist = mix(length(ray), 9.0, open), beams = 0.0, span = min(dist, 2.8);
    if (open < 0.5) {
      vec3 n = normalize(cross(dFdx(spot), dFdy(spot)));
      col *= mix(1.0, 0.42 + 0.72 * net(spot, 0.4), 0.9 * smoothstep(0.1, 0.8, n.y));
    }
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 22; i++) {
      float st = (float(i) + ign) / 22.0 * span;
      vec3 q = uCamPos + rd * st;
      beams += max(net(q, 3.0) - 0.82, 0.0) * exp(-st * 0.3) * smoothstep(-0.05, 0.8, q.y);
    }
    beams *= span / 22.0;
    vec3 T = exp(-uUwSigma * dist);
    col = mix(col, col * T + seaAt(rd) * (1.0 - T) + vec3(0.13, 0.52, 0.72) * beams * 0.5, under);
  }
#endif`;
// teaches the picture of the engine this kind of water (the copy of the engine that belongs to this deck)
export function wetPicture(p, map) {
  const m = p.compQ.material; let s = m.fragmentShader;
  const a = s.indexOf('#ifdef USE_UNDERWATER\n  if (under > 0.0) {'), b = s.indexOf('#endif', a) + 6;
  if (a < 0) throw new Error('the picture has changed: no place for the water');
  s = `${s.slice(0, a)}${BLOCK}${s.slice(b)}`.replace('void main() {', `uniform sampler2D tNet;
${SEA_GLSL}
// light that came down through the waves, at a place in the water
float net(vec3 p, float blur) {
  vec2 q = p.xz - uSunDir.xz / max(uSunDir.y, 0.2) * p.y;
  vec2 w = 0.02 * vec2(sin(q.y * 5.0 + uTime * 0.7), cos(q.x * 4.3 - uTime * 0.6)), a = q * 0.62 + w + uTime * vec2(0.010, 0.004), b = q.yx * 0.5 - w.yx * 1.3 - uTime * vec2(0.006, 0.011);
  return textureLod(tNet, a, blur).r * 2.5 + textureLod(tNet, b, blur).r * 1.5;
}
void main() {`).replace('* 0.0025;\n    uv.y += men * 0.004;', '* 0.0011;');
  m.uniforms.tNet = { value: map }; m.fragmentShader = s; m.needsUpdate = true;
  p.features.underwater = true; p.applyFeatures();
}

// ---------- sea floor, stone, bubbles
export const floorAt = (x, z) => { const w = x * 0.86 + z * 0.5, bend = noise2(x * 2.2, z * 2.2) * 0.5; return 0.014 * Math.sin((w + bend * 0.12) * 30) * (0.55 + 0.45 * noise2(x * 1.3 + 9, z * 1.3)) + 0.05 * noise2(x * 0.9 + 3, z * 0.9) + 0.05 * smoothstep(0.35, 1.6, Math.hypot(x, z)); };
function sand() {
  const N = 1024, r = mulberry32(21), c = Object.assign(document.createElement('canvas'), { width: N, height: N }), g = c.getContext('2d'), h = Object.assign(document.createElement('canvas'), { width: N, height: N }), k = h.getContext('2d'); g.fillStyle = '#b9a88a'; g.fillRect(0, 0, N, N); k.fillStyle = '#777'; k.fillRect(0, 0, N, N);
  const T = ['#cbbb9d', '#a8977a', '#d9cdb4', '#8f8069', '#c2ad88', '#e8e0cf', '#7b6f5e']; for (let i = 0; i < 90000; i++) { const x = r() * N, y = r() * N, q = 0.8 + r() * 1.7; g.fillStyle = T[Math.floor(r() ** 1.4 * T.length)]; g.globalAlpha = 0.75; g.beginPath(); g.ellipse(x, y, q, q * (0.6 + r() * 0.4), r() * 3, 0, 7); g.fill(); const v = 90 + r() * 150; k.fillStyle = `rgba(${v},${v},${v},0.7)`; k.beginPath(); k.arc(x, y, q, 0, 7); k.fill(); }
  const map = new THREE.CanvasTexture(c), bump = new THREE.CanvasTexture(h); map.colorSpace = THREE.SRGBColorSpace; for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 7); t.anisotropy = 8; }
  const G = new THREE.PlaneGeometry(5, 5, 260, 260).rotateX(-Math.PI / 2), p = G.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), f = 1 - smoothstep(1.7, 2.5, Math.hypot(x, z)); p.setY(i, floorAt(x, z) - (1 - f) * 0.4); } G.computeVertexNormals();
  const m = new THREE.Mesh(G, new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.5, roughness: 0.92, color: 0xd8d2c6 })); m.receiveShadow = true; return m;
}
function bubbles(n) {
  const r = mulberry32(5), B = Array.from({ length: n }, (_, i) => { const big = r() ** 3, col = i % 5 < 3 ? [0.3, -0.3] : i % 5 === 3 ? [-0.17, -0.42] : [-0.05 + r() * 1.1, -0.9 + r() * 0.6]; return { s: 0.002 + 0.0085 * big, x: col[0] + (r() - 0.5) * 0.05, z: col[1] + (r() - 0.5) * 0.05, t: r(), v: 0.12 + 0.1 * Math.sqrt(big) + r() * 0.03, w: r() * TAU, f: 2.2 + r() * 2 }; });
  const mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec3 vN; varying vec3 vI; void main() { vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vI = normalize(w.xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vN; varying vec3 vI; ${SEA_GLSL}
vec3 around(vec3 d) { return mix(seaAt(d) * 1.6, vec3(0.07, 0.24, 0.29), smoothstep(-0.12, -0.5, d.y)); }        // the pale sand below shines back
void main() {
  vec3 N = normalize(vN), I = normalize(vI); float c = clamp(-dot(N, I), 0.0, 1.0), s = sqrt(1.0 - c * c), lim = 0.75;
  vec3 mir = around(reflect(I, N)), side = normalize(N + I * c), thru = mir; float F = 1.0;
  if (s < lim) { float a = asin(s), b = asin(min(s * 1.333, 1.0)), d = 2.0 * (b - a); thru = around(normalize(I * cos(d) + side * sin(d))); float q = 1.0 - s / lim; F = 0.02 + 0.98 * pow(1.0 - q, 7.0); }
  vec3 col = mix(thru, mir, F); col += vec3(0.8, 1.0, 1.0) * 2.2 * smoothstep(0.985, 0.998, dot(N, normalize(vec3(-0.25, 0.8, 0.5))));
  gl_FragColor = vec4(col, 1.0);
}` });
  const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 4), mat, n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), H = 1.5; m.frustumCulled = false;
  return { mesh: m, update(t) { B.forEach((b, i) => { const k = (t * b.v / H + b.t) % 1, y = k * H, grow = smoothstep(0, 0.05, k) * (1 - smoothstep(0.93, 1, k)) * (0.85 + 0.25 * k), swing = Math.min(1, y * 4) * (0.006 + b.s * 1.6); P.set(b.x + Math.sin(t * b.f + b.w) * swing + 0.03 * Math.sin(y * 3 + b.w), y, b.z + Math.cos(t * b.f * 0.83 + b.w) * swing); const flat = 1 - 0.2 * smoothstep(0.004, 0.011, b.s) * (0.8 + 0.2 * Math.sin(t * 9 + b.w)); S.set(b.s * grow / Math.sqrt(flat), b.s * grow * flat, b.s * grow / Math.sqrt(flat)); m.setMatrixAt(i, M.compose(P, Q, S)); }); m.instanceMatrix.needsUpdate = true; } };
}
export async function buildSea(assets, phone) {
  const g = new THREE.Group(); g.name = 'sea'; g.add(sand());
  const stone = await assets.model('boulder_01'), B = bubbles(phone ? 26 : 44); g.add(B.mesh);
  if (stone) {
    const r = mulberry32(8), put = (size, x, z, turn, sink, tilt = 0) => { const s = fitModel(stone.clone(), { size }), h = new THREE.Group(); s.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.roughness = 0.9; } }); h.add(s); h.rotation.set(tilt, turn, 0); h.position.set(x, floorAt(x, z) - sink, z); g.add(h); return h; };
    put(0.7, 0.36, -0.72, 2.3, 0.07); put(1.05, 1.15, -1.35, 0.6, 0.14); put(0.4, -0.2, -1.15, 4.1, 0.06);
    for (let i = 0; i < 16; i++) { const a = -0.6 + r() * 3.4, d = 0.32 + r() * 0.8; put(0.018 + 0.055 * r() ** 2, Math.cos(a) * d, Math.sin(a) * d - 0.1, r() * TAU, 0.006, r() * 2); }
  }
  g.visible = false; return { group: g, update: B.update };
}
