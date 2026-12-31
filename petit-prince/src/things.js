import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LIT_GLSL } from './light.js';
import { solidWood } from './plants.js';
import { pull } from './pull.js';
import { AT, R, clamp, fbm3, heightAt, lerp, noise3, normalAt, offset, random, smooth } from './planet.js';

// The few things somebody left on this planet: a rose under glass with a watering can beside it, a chair turned to the
// evening, a street lamp that lights itself, three volcanoes that could be swept, and a baobab that is much too big.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

// a group that stands upright at a place, its -z looking to the north and turned from there by yaw (radians, toward the west)
export function stand(place, [e, n], yaw = 0, { lift = 0, tilt = 0 } = {}) {
  const d = offset(AT[place], e, n), g = new THREE.Group(), up = V(d.x, d.y, d.z), s = tilt ? normalAt(d, 0.25) : d, top = up.clone().lerp(V(s.x, s.y, s.z), tilt).normalize(), side = V(0, 1, 0).cross(top).normalize(), north = V().crossVectors(top, side);
  g.matrix.makeBasis(side, top, north.clone().negate()); g.quaternion.setFromRotationMatrix(g.matrix).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw)); g.position.copy(up).multiplyScalar(R + heightAt(d) + lift); g.updateMatrixWorld(true);
  g.userData.n = d; return g;
}
const geo = (pos, idx, uv) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
const sheet = (nu, nv, f) => { const p = [], uv = [], idx = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...f(i / nu, j / nv)); uv.push(i / nu, j / nv); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } return geo(p, idx, uv); };

// ---------- the rose ----------
// A petal is a leaf-shaped piece of a cup: the heart is wound tight, each ring outside it opens further and rolls its edge back.
function petal(k, n, r) {
  const o = k / (n - 1), a0 = k * 2.39996 + (r() - 0.5) * 0.3, open = smooth(0.24, 1.0, o), L = lerp(0.0235, 0.0365, smooth(0, 0.62, o)) * (0.95 + r() * 0.1), W = lerp(0.0130, 0.0268, smooth(0, 0.7, o)) * (0.95 + r() * 0.1), r0 = lerp(0.0008, 0.0062, o), f0 = lerp(0.03, 0.86, open), f1 = lerp(-0.20, 0.70, open ** 1.2) + (r() - 0.5) * 0.16, roll = lerp(0.0002, 0.0088, smooth(0.42, 1, o)), y0 = lerp(0.0065, -0.0015, o), ph = r() * 6, tip = 0.05 + r() * 0.13;
  return sheet(20, 22, (u, t) => {
    const s = u * 2 - 1, w = W * Math.sin(Math.PI * Math.min(1, 0.13 + 0.62 * t ** 0.85)) ** 0.7 * Math.sqrt(Math.max(0, 1 - smooth(0.80, 1.0, t) * s * s * 0.9)), T = t * (1 - tip * s * s * t - 0.10 * smooth(0.5, 1, Math.abs(s)) * t); let rho = r0, y = y0; const N = 12;
    // from the heart outward and up: first it leans out, then it stands, and the lip falls back
    for (let i = 0; i < N; i++) { const q = ((i + 0.5) / N) * T, f = lerp(f0, f1, smooth(0, 0.7, q)) + smooth(0.70, 1.0, q) * lerp(0.0, 1.9, open ** 1.4); rho += Math.max(-0.0006, Math.sin(f) * (L * T) / N); y += Math.cos(f) * (L * T) / N; }
    rho = Math.max(rho, 0.0006); const ang = clamp((s * w) / Math.max(rho * 0.95 + 0.0022, 0.0040), -3.0, 3.0), edge = Math.abs(s) ** 3.5 * T * roll; rho += edge + 0.0006 * Math.sin(s * 6 + ph) * T * T * (0.4 + open); y -= edge * 0.55 - 0.0007 * Math.sin(s * 8 + ph * 2) * T * open;
    const a = a0 + ang * lerp(1, 0.88, open); return [Math.cos(a) * rho, y, Math.sin(a) * rho];
  });
}
function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = random(3); g.translate(256, 500);
  const half = (y) => 205 * Math.sin(Math.PI * Math.min(1, (y / 480) ** 0.8 * 0.97 + 0.015)) ** 0.85, edge = []; for (let i = 0; i <= 44; i++) { const y = (i / 44) * 480; edge.push([half(y) * (i % 2 ? 1 : 0.915), y + (i % 2 ? 6 : 0)]); }
  g.beginPath(); g.moveTo(0, 0); for (const [x, y] of edge) g.lineTo(x, -y); for (const [x, y] of edge.reverse()) g.lineTo(-x, -y); g.closePath(); const b = g.createLinearGradient(-200, 0, 200, 0); b.addColorStop(0, '#2c4a1e'); b.addColorStop(0.49, '#3d6328'); b.addColorStop(0.51, '#30511f'); b.addColorStop(1, '#41682b'); g.fillStyle = b; g.fill(); g.save(); g.clip();
  for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(20,40,10,0.10)' : 'rgba(120,150,70,0.07)'; g.beginPath(); g.ellipse((r() - 0.5) * 420, -r() * 490, 4 + r() * 16, 3 + r() * 10, r() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(150,170,95,0.75)'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -475); g.stroke(); for (let i = 1; i < 11; i++) for (const s of [-1, 1]) { const y = i * 42 - 12; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, -y); g.quadraticCurveTo(s * 80, -y - 26, s * 200, -y - 92); g.stroke(); g.lineWidth = 0.8; for (let k = 1; k < 7; k++) { const x = s * k * 27, z = -y - 12 - k * 11; g.beginPath(); g.moveTo(x, z); g.lineTo(x + s * 14, z - 24); g.stroke(); } } g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function rose(light) {
  const g = new THREE.Group(), r = random(41), add = (geo_, m, shadow = true) => { const x = new THREE.Mesh(geo_, m); x.castShadow = shadow; x.receiveShadow = true; g.add(x); return x; };
  const red = light.patch(new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0.235, 0.0022, 0.0062), roughness: 0.60, side: THREE.DoubleSide, sheen: 0.8, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.32, 0.008, 0.022) }), { key: 'petal', thin: [1.35, 0.6, 0.6], matt: 0.5, head: 'varying vec2 vPet;', vertexHead: 'varying vec2 vPet;', vertex: 'vPet = uv;', color: 'diffuseColor.rgb *= mix(vec3(0.42, 0.34, 0.38), vec3(1.16, 1.1, 1.05), smoothstep(0.02, 0.85, vPet.y)) * (0.94 + 0.10 * sin(vPet.x * 70.0 + sin(vPet.y * 9.0)) * vPet.y);' });
  const green = light.patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.058, 0.108, 0.030), roughness: 0.55, side: THREE.DoubleSide }), { key: 'stem', thin: [1.1, 1.3, 0.6] }), leaf = light.patch(new THREE.MeshStandardMaterial({ map: leafTexture(), roughness: 0.44, side: THREE.DoubleSide, alphaTest: 0.5 }), { key: 'roseleaf', thin: [1.3, 1.6, 0.6] });
  const curve = new THREE.CatmullRomCurve3([V(0, -0.02, 0), V(0.004, 0.09, 0.003), V(-0.005, 0.19, -0.002), V(0.006, 0.292, 0.002)]), head = new THREE.Group(); add(new THREE.TubeGeometry(curve, 40, 0.0031, 10), green);
  for (let i = 0; i < 9; i++) { const t = 0.12 + i * 0.088, p = curve.getPointAt(t), a = i * 2.2, c = new THREE.ConeGeometry(0.0019, 0.0075, 7); c.translate(0, 0.0052, 0); const m = add(c, green); m.position.copy(p); m.quaternion.setFromUnitVectors(UP, V(Math.cos(a), -0.35, Math.sin(a)).normalize()); }
  const n = 38; for (let k = 0; k < n; k++) { const x = new THREE.Mesh(petal(k, n, r), red); x.castShadow = x.receiveShadow = true; head.add(x); }
  const cup = new THREE.Mesh(new THREE.SphereGeometry(0.0082, 18, 12).scale(1, 1.15, 1).translate(0, -0.0035, 0), green); head.add(cup);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + 0.3; head.add(new THREE.Mesh(sheet(6, 14, (u, t) => { const s = u * 2 - 1, w = 0.0052 * (1 - t) ** 0.7, f = 1.0 + t * 1.25, q = 0.006 + 0.029 * t, x = 0.004 + q * Math.sin(Math.min(f, 2.1)) * 0.92, y = -0.002 - 0.021 * t * t; return [Math.cos(a) * x - Math.sin(a) * s * w, y, Math.sin(a) * x + Math.cos(a) * s * w]; }), green)); }
  head.position.set(0.0062, 0.297, 0.002); head.rotation.set(0.24, 0.4, -0.16); g.add(head);
  for (const [t, a, l] of [[0.34, 0.5, 1.05], [0.52, 2.9, 0.95], [0.70, 5.0, 0.74]]) {
    const p = curve.getPointAt(t), arm = new THREE.Group(), ax = new THREE.CatmullRomCurve3([V(), V(0.03 * l, 0.017 * l, 0), V(0.066 * l, 0.018 * l, 0.004), V(0.10 * l, 0.006 * l, 0.004)]); arm.add(new THREE.Mesh(new THREE.TubeGeometry(ax, 16, 0.0011, 6), green));
    for (const [s, side, z] of [[1, 0, 0.056], [0.66, 1, 0.048], [0.66, -1, 0.048], [0.36, 1, 0.040], [0.36, -1, 0.040]]) { const q = ax.getPointAt(s), m = new THREE.Mesh(sheet(8, 10, (u, v) => { const x = (u - 0.5) * z * 0.80, y = v * z; return [y, 0.10 * Math.abs(x) - 0.9 * y * y + 0.0015 * Math.sin(v * 9 + u * 5), x]; }), leaf); m.position.copy(q); m.rotation.y = side * -1.12; m.rotation.x = side * 0.22; arm.add(m); }
    arm.position.copy(p); arm.rotation.y = a; g.add(arm);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); g.userData.head = head;
  return g;
}

// ---------- glass ----------
function bell(light, weather) {
  const pts = [], add = (x, y) => pts.push(new THREE.Vector2(x, y)); add(0.151, 0); add(0.1545, 0.004); add(0.1535, 0.010); for (let i = 0; i <= 12; i++) add(0.150 - 0.002 * (i / 12), 0.014 + 0.246 * (i / 12)); for (let i = 1; i <= 22; i++) { const a = (i / 22) * Math.PI / 2; add(0.148 * Math.cos(a) + 0.0001, 0.26 + 0.150 * Math.sin(a)); }
  const u = { ...light.u, tPano: { value: weather.pano.texture }, uPano: { value: new THREE.Matrix3() }, uSide: { value: 1 } }, frag = /* glsl */ `
${LIT_GLSL}
varying vec3 vNn; uniform sampler2D tPano; uniform mat3 uPano; uniform float uSide;
vec3 around(vec3 d) { float up = dot(d, ppUp); vec3 s = skyLook(normalize(d + ppUp * max(0.0, 0.02 - up))) * 1.42, o = uPano * d; vec4 c = texture2D(tPano, vec2(atan(o.x, o.z) / 6.2831853 + 0.5, sqrt(clamp(asin(clamp(o.y, 0.0, 1.0)) / 1.5707963, 0.0, 1.0)))); s = s * c.a + c.rgb; vec3 g = (ppSkyLight(ppUp, ppUp, 1.0) + ppSunAt(ppUp) * max(dot(ppSun, ppUp), 0.0) * 0.32) * vec3(0.075, 0.105, 0.030); return mix(g, s, smoothstep(-0.16, 0.0, up)); }
void main() {
  vec3 N = normalize(vNn) * uSide, V = normalize(cameraPosition - vPp); float nv = abs(dot(N, V)); if (dot(N, V) < 0.0) N = -N; vec3 u = normalize(vPp); vec2 sh = ppShadeAt(u);
  float F = 0.04 + 0.96 * pow(1.0 - nv, 5.0), wall = 1.0 - exp(-0.10 / max(nv, 0.06)); vec3 L = around(reflect(-V, N)) * F * 1.05, H = normalize(ppSun + V); float nh = max(dot(N, H), 0.0);
  L += ppSunAt(u) * sh.r * (pow(nh, 2600.0) * 34.0 + pow(nh, 160.0) * 0.12) * (0.04 + 0.96 * pow(1.0 - max(dot(V, H), 0.0), 5.0)); vec3 E = normalize(ppEarth + V); L += ppEarthAt(u) * pow(max(dot(N, E), 0.0), 160.0) * 0.5;
  L += (ppSkyLight(u, N, 1.0)) * vec3(0.55, 0.80, 0.72) * wall * 0.16; gl_FragColor = vec4(L, clamp(F * 0.9 + wall * 0.18, 0.0, 1.0));
}`, vert = 'varying vec3 vNn, vPp; void main() { vNn = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vPp = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
  const g = new THREE.Group(), body = new THREE.LatheGeometry(pts, 96), knob = new THREE.LatheGeometry([[0.0001, 0.404], [0.010, 0.408], [0.0085, 0.418], [0.014, 0.428], [0.0195, 0.440], [0.0205, 0.450], [0.0170, 0.462], [0.0085, 0.470], [0.0001, 0.4725]].map((p) => new THREE.Vector2(...p)), 40);
  for (const [s, o] of [[-1, 30], [1, 31]]) for (const x of [body, knob]) { const m = new THREE.Mesh(x, new THREE.ShaderMaterial({ uniforms: { ...u, uSide: { value: s } }, vertexShader: vert, fragmentShader: frag, side: s < 0 ? THREE.BackSide : THREE.FrontSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); m.renderOrder = o; g.add(m); }
  g.userData.u = u; return g;
}

// ---------- rock and bark laid on from three sides ----------
const TRI = (size) => /* glsl */ `
vec3 tP = vObj / ${size.toFixed(3)}, tB = pow(abs(normalize(vObjN)), vec3(5.0)); tB /= tB.x + tB.y + tB.z;
`;
export const triplanar = (light, { map, nor, size, tint = [1, 1, 1], rough = 0.9, bump = 1, key, extra = '', emit = '', head = '', uniforms = null }) => {
  for (const t of [map, nor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  const m = new THREE.MeshStandardMaterial({ roughness: rough, color: new THREE.Color(...tint) });
  light.patch(m, { key, uniforms, vertexHead: 'varying vec3 vObj, vObjN, vObjW;', vertex: 'vObj = position; vObjN = normal; vObjW = normalize(mat3(modelMatrix) * normal);', head: 'varying vec3 vObj, vObjN, vObjW; uniform sampler2D tMap, tNor; uniform mat3 uObj;' + head, color: `${TRI(size)}
diffuseColor.rgb *= texture2D(tMap, tP.zy).rgb * tB.x + texture2D(tMap, tP.xz).rgb * tB.y + texture2D(tMap, tP.xy).rgb * tB.z;\n${extra}`, surface: `{ vec3 a = texture2D(tNor, tP.zy).xyz * 2.0 - 1.0, b = texture2D(tNor, tP.xz).xyz * 2.0 - 1.0, c = texture2D(tNor, tP.xy).xyz * 2.0 - 1.0; vec3 t = vec3(0.0, a.y, a.x) * tB.x + vec3(b.x, 0.0, b.y) * tB.y + vec3(c.x, c.y, 0.0) * tB.z; normal = normalize((viewMatrix * vec4(normalize(normalize(vObjW) + uObj * t * ${bump.toFixed(2)}), 0.0)).xyz); }`, emit });
  const hook = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { hook(s, r); s.uniforms.tMap = { value: map }; s.uniforms.tNor = { value: nor }; s.uniforms.uObj = m.userData.obj ||= { value: new THREE.Matrix3() }; };
  m.userData.obj = { value: new THREE.Matrix3() }; return m;
};

// ---------- volcanoes ----------
function cone(h, rad, crater, seed, dead) {
  const nu = 110, nv = 46, s = seed * 3.7; return sheet(nu, nv, (u, v) => {
    const a = u * 6.28318, ca = Math.cos(a), sa = Math.sin(a), t = v; let q, y;
    if (t < 0.68) { const k = t / 0.68; q = lerp(rad, crater, k ** 0.82); y = h * (k ** 1.55); } else { const k = (t - 0.68) / 0.32; q = crater * (1 - k) + 0.0001; y = h - (dead ? 0.24 : 0.42) * h * Math.sin(Math.min(1, k * 1.5) * Math.PI / 2) ** 0.8; }
    const rim = Math.exp(-(((t - 0.68) / 0.09) ** 2)), n1 = fbm3(ca * 1.15 + s, y * 1.1, sa * 1.15, 4), n2 = noise3(ca * q * 5 + s, y * 5, sa * q * 5), ribs = Math.abs(noise3(ca * 3.1 + s, y * 0.35, sa * 3.1)); q *= 1 + 0.22 * n1 * (t < 0.7 ? 1 : 0.6) - 0.10 * ribs * (1 - t) + 0.035 * n2; y += 0.12 * h * n1 * rim * 1.6 + 0.045 * h * n2 * (t < 0.7 ? 1 : 0.6) - (1 - smooth(0, 0.12, t)) * 0.10 - (q * q) / (2 * R) * (1 - t);
    return [ca * q, y, -sa * q];
  });
}

export async function makeThings({ light, weather, soils, base, scene, overlay, flora, solids, renderer }) {
  const G = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), baobab = pull('baobab', () => G.loadAsync(`${base}models/baobab.glb`)), T = new THREE.TextureLoader(), [chairF, canF, lampF, rockMap, rockNor] = await Promise.all([...['chair', 'can', 'lamp'].map((n) => pull(n, () => G.loadAsync(`${base}models/${n}.glb`))), ...['basalt.webp', 'basalt_nh.jpg'].map((n) => pull(n, () => T.loadAsync(`${base}tex/${n}`)))]); rockMap.colorSpace = THREE.SRGBColorSpace;
  const root = new THREE.Group(), out = { root, update: [] }; root.name = 'things'; scene.add(root);
  const dress = (o, opt = {}) => { o.traverse((m) => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; m.layers.enable(1); if (m.geometry.attributes._data) m.geometry.deleteAttribute('_data'); light.patch(m.material, { key: 'thing', ...opt }); }); return o; };
  const solid = (g, r, top) => solids.push({ n: V(g.userData.n.x, g.userData.n.y, g.userData.n.z), r, top: g.position.length() - R + top });

  // the rose, its glass, and the can that says somebody comes by
  const rg = stand('rose', [0, 0], 0.4), flower = rose(light), glass = bell(light, weather); rg.add(flower); root.add(rg); const gg = stand('rose', [0, 0], 0.4); gg.add(glass); overlay.add(gg); solid(rg, 0.2, 0.48);
  const soil = new THREE.Mesh(sheet(72, 14, (u, v) => { const a = u * 6.28318, q = 0.235 * (1 - v), c = Math.cos(a) * q, d = Math.sin(a) * q; return [c, 0.016 * Math.max(0, 1 - (q / 0.2) ** 2) - 0.022 * smooth(0.13, 0.235, q) + 0.006 * noise3(c * 34, 3, d * 34) + 0.004 * noise3(c * 90, 7, d * 90), -d]; }), light.patch(new THREE.MeshStandardMaterial({ color: new THREE.Color(1, 1, 1), roughness: 1 }), { key: 'soil', head: 'uniform highp sampler2DArray ppLay;', color: 'vec3 sP = vPp * 1.6; vec3 sT = texture(ppLay, vec3(sP.xy + sP.z * 0.3, 4.0)).rgb; sT *= sT; float sN = texture(ppNoise, vPp * 1.9).g; diffuseColor.rgb = mix(vec3(0.040, 0.031, 0.021), sT * vec3(0.34, 0.42, 0.30), 0.6) * (0.7 + 0.7 * sN);' })); { const m = soil.material, k = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { k(s, r); s.uniforms.ppLay = { value: soils.D }; }; } soil.receiveShadow = true; rg.add(soil);
  const can = stand('rose', [-0.60, 0.20], 2.5, { tilt: 0.8, lift: 0.004 }); can.add(dress(canF.scene)); root.add(can); solid(can, 0.12, 0.35);
  out.update.push((t) => { flower.userData.head.rotation.z = -0.16 + 0.006 * Math.sin(t * 0.7); glass.userData.u.uPano.value.copy(weather.panoU.uFrom.value).transpose(); });

  // the chair looks west
  const chair = stand('chair', [0, 0], Math.PI / 2, { tilt: 0.85, lift: 0.004 }); chair.add(dress(chairF.scene)); root.add(chair); solid(chair, 0.26, 0.95);

  // the lamp
  const lg = stand('lamp', [0.7, 0.6], 0.6); lg.add(dress(lampF.scene)); root.add(lg); solid(lg, 0.16, 3.6); const bulbs = []; let glow = 0;
  lampF.scene.traverse((m) => { if (m.isMesh && /glass|bulb/.test(m.material.name)) { m.castShadow = false; m.material.emissive = new THREE.Color(1, 0.56, 0.22); m.material.emissiveMap = null; m.material.metalness = 0; m.material.metalnessMap = m.material.roughnessMap = null; if (/glass/.test(m.material.name)) Object.assign(m.material, { transparent: true, opacity: 0.32, roughness: 0.1, depthWrite: false, map: null, side: THREE.FrontSide }); m.material.needsUpdate = true; bulbs.push(m); } });
  const eye = lg.localToWorld(V(0, 3.42, 0)); light.u.ppLamp.value.set(eye.x, eye.y, eye.z, 0);
  out.lamp = { at: eye, n: lg.userData.n, get on() { return glow; } };
  out.update.push((t, dt, h) => { const want = h.heightAt(lg.userData.n) < -1.2 ? 1 : 0, f = want && glow < 0.96 ? 0.75 + 0.25 * Math.sin(t * 31) * Math.sin(t * 17.3) : 1; glow = clamp(glow + (want ? dt / 2.6 : -dt / 1.2), 0, 1); const k = glow * f * (1 + 0.025 * Math.sin(t * 8.1) * Math.sin(t * 5.3)); const dim = (136 / Math.max(20, h.exposure)) ** 1.15; light.u.ppLamp.value.w = 0.80 * k * dim; for (const b of bulbs) b.material.emissiveIntensity = (/bulb/.test(b.material.name) ? 1.4 : 0.055) * k * dim; });

  // three volcanoes, the tallest up to a man's chest; one is asleep for good and something grows in it
  const fires = [], EM = { value: 1 };
  for (const [e, n, h, rad, cr, seed, dead] of [[0, 0, 1.42, 1.9, 0.42, 1, false], [4.3, 2.6, 1.05, 1.5, 0.34, 2, false], [-3.4, 3.9, 0.82, 1.35, 0.40, 3, true]]) {
    const g = stand('volcano', [e, n], seed, { lift: -0.03 }), m = triplanar(light, { map: rockMap, nor: rockNor, size: 0.9, tint: dead ? [0.62, 0.60, 0.58] : [0.44, 0.43, 0.46], rough: 0.92, bump: 1.4, key: 'lava', head: '\nuniform vec3 uLava;', uniforms: { uLava: { value: V(h, cr, dead ? 0 : 1) } }, extra: `{ float n = texture(ppNoise, vObj * 0.9).r, w = smoothstep(uLava.x * 0.80, uLava.x * 1.02, vObj.y); diffuseColor.rgb *= 0.72 + 0.6 * n; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.5, 0.82, 0.62), w * n * (0.4 + 0.6 * uLava.z)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.085, 0.025), smoothstep(0.35, 0.0, vObj.y) * smoothstep(0.45, 0.62, n) * 0.8); }`,
      emit: `if (uLava.z > 0.5) { float d = length(vObj.xz), low = smoothstep(uLava.x * 0.86, uLava.x * 0.60, vObj.y) * smoothstep(uLava.y, uLava.y * 0.35, d), c = texture(ppNoise, vObj * 1.7 + vec3(0.0, ppTime * 0.012, 0.0)).a, e = low * smoothstep(0.35, 0.8, c) * (0.8 + 0.2 * sin(ppTime * 1.3 + vObj.x * 9.0)); outgoingLight += vec3(1.0, 0.20, 0.025) * e * 0.055; }` });
    m.userData.obj.value.setFromMatrix4(g.matrixWorld); const x = new THREE.Mesh(cone(h, rad, cr, seed, dead), m); x.castShadow = x.receiveShadow = true; x.layers.enable(1); g.add(x); root.add(g); solid(g, rad * 0.62, h * 0.8); if (!dead) fires.push(g.localToWorld(V(0, h * 0.80, 0)).clone()); else { const P = flora.plants.dandelion[0]; const n0 = g.userData.n, a = flora.plant(P, n0, { yaw: 1, size: 1.5, tilt: 0 }); a.p.setLength(R + heightAt(n0) + h * 0.70); a.m.setPosition(a.p); }
  }
  out.smoke = smoke(light, fires); overlay.add(out.smoke); out.update.push((t, dt, h, cam) => { out.smoke.visible = cam.position.distanceTo(fires[0]) < 150; });

  // the baobab
  const B = await baobab, parts = {}; B.scene.updateMatrixWorld(true); B.scene.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position, P = new Float32Array(p.count * 3), v = V(); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', o.geometry.attributes.normal); g.setAttribute('uv', o.geometry.attributes.uv); g.setAttribute('ppData', o.geometry.attributes._data); g.setIndex(o.geometry.index); parts[o.name] = { g, m: o.material }; });
  const bg = stand('baobab', [0, 0], 0.7, { lift: -0.05 }), bm = triplanar(light, { map: parts.trunk.m.map, nor: parts.trunk.m.normalMap, size: 1.25, tint: [1.16, 0.90, 0.78], rough: 0.8, bump: 1.7, key: 'bark', extra: `{ float n = texture(ppNoise, vObj * vec3(0.21, 0.33, 0.21)).r, r = texture(ppNoise, vObj * vec3(0.10, 1.9, 0.10)).g; float q = texture(ppNoise, vObj * vec3(0.62, 0.16, 0.62) + 0.4).g; diffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.18)) * 1.35; diffuseColor.rgb *= 0.58 + 0.82 * n; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.70, 0.78), smoothstep(0.48, 0.66, q)); diffuseColor.rgb *= mix(1.0, 0.60, smoothstep(0.58, 0.70, r)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.10, 0.045), smoothstep(0.55, 0.0, vObj.y) * smoothstep(0.42, 0.66, n) * 0.6); }` });
  bm.userData.obj.value.setFromMatrix4(bg.matrixWorld); const trunk = new THREE.Mesh(parts.trunk.g, bm); trunk.castShadow = trunk.receiveShadow = true; trunk.layers.enable(1); bg.add(trunk); root.add(bg);
  const lm = flora.leaf(parts.leaves.m.map, { bend: 0.10, flut: 0.022, thin: [1.5, 1.65, 0.7], tint: [0.94, 1.0, 0.84], rough: 0.6 }), crown = new THREE.InstancedMesh(parts.leaves.g, lm.m, 1); crown.setMatrixAt(0, new THREE.Matrix4()); crown.customDepthMaterial = lm.d; crown.castShadow = crown.receiveShadow = true; crown.frustumCulled = false; crown.layers.enable(1); bg.add(crown); bg.updateMatrixWorld(true); solids.push({ n: V(bg.userData.n.x, bg.userData.n.y, bg.userData.n.z), r: 1.75, top: 99, ...solidWood(flora.balls.baobab, bg.matrixWorld) });
  out.tick = (t, dt, heavens, camera) => { for (const f of out.update) f(t, dt, heavens, camera); };
  return out;
}

// thin smoke: soft round pieces that rise, lean with the wind and fade
function smoke(light, fires) {
  const n = 26 * fires.length, g = new THREE.InstancedBufferGeometry(), r = random(9), A = new Float32Array(n * 4), B = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const f = fires[i % fires.length]; A.set([f.x, f.y, f.z, (Math.floor(i / fires.length) + r() * 0.6) / 26], i * 4); B.set([r(), r()], i * 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iP', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iR', new THREE.InstancedBufferAttribute(B, 2)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: light.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: /* glsl */ `
attribute vec4 iP; attribute vec2 iR; uniform float ppTime; varying vec2 vQ, vR; varying float vL; varying vec3 vPp;
void main() { float l = fract(iP.w + ppTime * 0.055); vec3 u = normalize(iP.xyz), w = normalize(cross(vec3(0.12, 0.985, 0.12), u)), b = cross(u, w); vec3 p = iP.xyz + u * (l * 4.6 - l * l * 0.9) + w * (l * l * 3.0 + 0.12 * sin(ppTime * 0.6 + iR.x * 6.0 + l * 5.0)) + b * (iR.y - 0.5) * l * 0.9; float s = 0.13 + l * 1.15; vec3 v = normalize(cameraPosition - p), x = normalize(cross(u, v)), y = cross(v, x); vQ = position.xy; vR = iR; vL = l; vPp = p; gl_Position = projectionMatrix * viewMatrix * vec4(p + (x * position.x + y * position.y) * s, 1.0); }`, fragmentShader: /* glsl */ `
${LIT_GLSL}
varying vec2 vQ, vR; varying float vL;
void main() { float d = length(vQ), n = texture(ppNoise, vec3(vQ * 0.16 + vR, vL * 0.7 + vR.x)).r * 0.62 + texture(ppNoise, vec3(vQ * 0.45 + vR.yx, vL * 1.3)).g * 0.38, a = smoothstep(1.0, 0.1, d + (0.5 - n) * 1.3) * smoothstep(0.0, 0.07, vL) * pow(1.0 - vL, 1.5) * 0.30; if (a < 0.003) discard; vec3 u = normalize(vPp), V = normalize(vPp - cameraPosition);
  vec3 c = ppSkyLight(u, u, 1.0) * 0.80 + ppSunAt(u) * ppShadeAt(u).r * (0.13 + 0.30 * pow(max(dot(V, ppSun), 0.0), 4.0)) + ppEarthAt(u) * 0.10 + vec3(1.0, 0.22, 0.03) * 0.006 * smoothstep(0.12, 0.0, vL); gl_FragColor = vec4(c * a, a); }` }));
  m.frustumCulled = false; m.renderOrder = 12; return m;
}
