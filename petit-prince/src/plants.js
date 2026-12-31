import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { addShaderHook } from '@engine/core/util.js';
import { beside } from './fields.js';
import { file, pull } from './pull.js';
import { AT, FOG, PATH, R, clamp, dirOf, fbm3, ground, metres, noise3, normalAt, offset, random, smooth } from './planet.js';

// Everything that grows or lies about, from scans and photographs (assets/CREDITS.md), planted the way things spread: in
// groups, by the water, away from the path. Each kind is drawn many times from one model; near trees have every leaf,
// farther ones a third of them, larger, and from space a tenth. The way from one to the other is walked leaf by leaf, in the
// shader: a simpler mesh takes over only where the finer one already looks the same, so that no tree ever jumps.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

// uSway: how far the whole plant bends, how much its leaves tremble, whether the light on it follows the crown (1) or the leaf (0),
//        and from how far away it is seen
// uCrown: two distances at which leaves have given way to fewer and larger ones, and the share of them that is left then; uBig: how large
// ppLeaf: a corner of a leaf as seen from the middle of that leaf, and the rank of the leaf in its crown (0..1)
const HEAD = 'attribute vec4 ppData, ppLeaf;\nuniform vec4 uSway, uCrown; uniform vec2 uBig; uniform vec3 ppEye;';
const GROW = /* glsl */ `
float ppFar;
{
  mat4 ppI = modelMatrix * instanceMatrix; vec3 ip = ppI[3].xyz, u = normalize(ip), w = ppWindDir(u); ppFar = distance(ppEye, ip);
  // leaf by leaf a crown turns into one of fewer, larger leaves; a leaf that would touch the eye shrinks away from it
  float fa = smoothstep(uCrown.x * 0.7, uCrown.x - 0.8, ppFar), fb = smoothstep(uCrown.y * 0.7, uCrown.y - 0.8, ppFar);
  vec3 off = mat3(ppI) * ppLeaf.xyz, mid = ppW.xyz - off;
  ppW.xyz = mid + off * mix(ppLeaf.w < uCrown.z ? mix(1.0, uBig.x, fa) : 1.0 - fa, ppLeaf.w < uCrown.w ? uBig.y : 0.0, fb) * smoothstep(0.2, 0.8, distance(ppEye, mid));
  // a small plant grows out of the grass where one begins to see it
  ppW.xyz = ip + (ppW.xyz - ip) * (1.0 - smoothstep(uSway.w * 0.8, uSway.w, ppFar));
  float g = ppGust(ip), ph = dot(ip, vec3(0.7, 1.1, 0.9)), h = ppData.z;
  ppW.xyz += (w * (0.22 + g) * (0.8 + 0.2 * sin(ppTime * 1.35 + ph)) + cross(w, u) * 0.22 * sin(ppTime * 0.93 + ph * 1.7)) * uSway.x * h * h;
  ppW.xyz += vec3(sin(ppTime * 3.1 + ppW.x * 3.3 + ppData.w * 20.0), sin(ppTime * 3.7 + ppW.z * 3.1), sin(ppTime * 2.9 + ppW.y * 3.7 + ppData.w * 9.0)) * uSway.y * ppData.y * (0.25 + g);
}
`;
// wood changes from a fine mesh (uLod 1) to a plain one (-1) dot by dot, over two metres of way
const TURN = 'if (uLod != 0.0 && (uLod > 0.0) == (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < vTurn)) discard;';

// baked meshes of a file: { name: BufferGeometry } with plain metres, and the materials by name
async function open(url) {
  open.loader ||= new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene } = await pull(url, () => open.loader.loadAsync(url)), out = {}; scene.updateMatrixWorld(true);
  const kids = []; scene.traverse((o) => { if (o.isMesh) kids.push(o); });
  for (const o of kids) {
    const g = new THREE.BufferGeometry(), p = o.geometry.attributes, n = p.position.count, P = new Float32Array(n * 3), v = V(); for (let i = 0; i < n; i++) v.fromBufferAttribute(p.position, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', p.normal); g.setAttribute('uv', p.uv); if (p._data) g.setAttribute('ppData', p._data); g.setIndex(o.geometry.index);
    let k = o.name; const pr = o.parent && o.parent !== scene && o.parent.children.length > 1 ? o.parent.name : ''; if (pr) k = `${pr}/${o.name}`; out[k] = { g, m: o.material };
  }
  return out;
}

// A crown is a list of leaves with four corners each. Every corner is told where the middle of its leaf is; what comes back draws
// the first leaves only, from the same numbers.
function crown(g) {
  const p = g.attributes.position.array, q = Math.floor(p.length / 12), L = new Int16Array(q * 16), I = new Uint32Array(q * 6);
  for (let i = 0; i < q; i++) {
    for (let k = 0; k < 3; k++) { const o = i * 12 + k, c = (p[o] + p[o + 3] + p[o + 6] + p[o + 9]) / 4; for (let j = 0; j < 4; j++) L[i * 16 + j * 4 + k] = Math.round(clamp(p[o + j * 3] - c, -1, 1) * 32767); }
    for (let j = 0; j < 4; j++) L[i * 16 + j * 4 + 3] = ((i + 0.5) / q) * 32767;
    I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  g.setAttribute('ppLeaf', new THREE.BufferAttribute(L, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1));
  return (share) => { const h = new THREE.BufferGeometry(); h.attributes = g.attributes; h.setIndex(g.index); h.setDrawRange(0, Math.ceil(q * share) * 6); return h; };
}

// The wood of a tree as balls that fill it (assets/models/wood.json: x, y, z, radius in centimetres), standing where the tree stands.
// For each one: its direction from the centre of the planet, its height above the water, its radius. reach: how far they go from the root
export function solidWood(list, m) {
  const v = V(), root = V().setFromMatrixPosition(m).normalize(), size = V().setFromMatrixScale(m).x * 0.01, balls = new Float32Array((list.length / 4) * 5); let reach = 0;
  for (let i = 0, j = 0; i < list.length; i += 4, j += 5) { v.set(list[i], list[i + 1], list[i + 2]).multiplyScalar(0.01).applyMatrix4(m); const l = v.length(); balls.set([v.x / l, v.y / l, v.z / l, l - R, list[i + 3] * size], j); reach = Math.max(reach, v.angleTo(root) * R + balls[j + 4]); }
  return { balls, reach };
}

export class Flora {
  constructor(light, density = 1) { this.light = light; this.density = density; this.group = new THREE.Group(); this.group.name = 'plants'; this.kinds = []; this.solids = []; this.last = V(9, 9, 9); this.near = 1; this.marks = []; }
  // how far one sees every leaf: 1 = as written in here, less on a slow machine
  spend(near) { this.near = near; for (const [v, was, keys] of this.marks) for (const k of keys) v[k] = was[k] * near; this.last.set(9, 9, 9); }
  measures(bend, flut, own, reach = 1e9, far = [1e9, 1e9], left = [1, 1], big = [1, 1]) {
    const u = { uSway: { value: new THREE.Vector4(bend, flut, own ? 1 : 0, reach) }, uCrown: { value: new THREE.Vector4(...far, ...left) }, uBig: { value: new THREE.Vector2(...big) } };
    this.marks.push([u.uSway.value, u.uSway.value.clone(), ['w']], [u.uCrown.value, u.uCrown.value.clone(), ['x', 'y']]); return u;
  }

  leaf(map, { bend, flut, thin, tint = [1, 1, 1], test = 0.42, rough = 0.62, own = true, reach, far, left, big }) {
    map.anisotropy = 6; const uniforms = this.measures(bend, flut, own, reach, far, left, big), m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, alphaTest: test, alphaToCoverage: true, roughness: rough, color: new THREE.Color(...tint) });
    this.light.patch(m, { key: 'leaf', thin, matt: 0.6, uniforms, vertexHead: `${HEAD}\nvarying float vCover;`, vertex: `${GROW}\nvCover = ppData.x;`, head: 'varying float vCover; uniform vec4 uSway;', cover: 'float ppCover = vCover;', color: 'diffuseColor.rgb *= mix(0.62, 1.06, vCover);' });
    addShaderHook(m, 'leaf', (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (uSway.z > 0.5) normal = normalize(vNormal);');
      // thin leaves must not dissolve in the distance
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ vec2 ts = vec2(textureSize(map, 0)), dx = dFdx(vMapUv * ts), dy = dFdy(vMapUv * ts); diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))) * 0.27; }');
    });
    return { m, d: this.light.depth({ map, alphaTest: test, uniforms, vertexHead: HEAD, vertex: GROW, key: 'leaf' }) };
  }
  // lod: 1 for the fine mesh, -1 for the plain one that takes its place at `far` metres, 0 when there is only one
  wood(src, { bend = 0, tint = [1, 1, 1], rough = 0.9, lod = 0, far = 1e9 }) {
    const uniforms = { ...this.measures(bend, 0, false, 1e9, [far, 1e9]), uLod: { value: lod } }, turn = { vertexHead: `${HEAD}\nvarying float vTurn;`, vertex: `${GROW}\nvTurn = smoothstep(uCrown.x - 3.0, uCrown.x - 0.8, ppFar);`, head: 'varying float vTurn; uniform float uLod;' }, m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughness: rough, color: new THREE.Color(...tint), side: src.alphaTest || src.transparent ? THREE.DoubleSide : THREE.FrontSide });
    if (src.map) src.map.anisotropy = 6;
    this.light.patch(m, { key: 'wood', uniforms, ...turn, color: TURN });
    return { m, d: this.light.depth({ uniforms, ...turn, cut: TURN, key: 'wood' }) };
  }

  // A kind: layers (leaves, wood) of levels = [{ to: metres, parts: [[geometry, { m, d }]] }]. lap: metres before `to` at which the
  // next level is drawn as well. wide, high: the size of one plant
  kind(name, layers, { reach, shadow = true, mirror = true, high = 1, max = 400, lap = 0 }) {
    const box = new THREE.Box3(), size = V(); for (const [g] of layers.flatMap((l) => l[0].parts)) { g.computeBoundingBox(); box.union(g.boundingBox); } box.getSize(size);
    const k = { name, at: [], layers: layers.map((levels, y) => levels.map((l) => ({ to: l.to, lap: y ? lap : 0, meshes: l.parts.map(([g, { m, d }]) => { const x = new THREE.InstancedMesh(g, m, max); x.count = 0; x.frustumCulled = false; x.castShadow = shadow; x.receiveShadow = true; x.customDepthMaterial = d; x.matrixAutoUpdate = false; x.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); if (mirror) x.layers.enable(1); this.group.add(x); return x; }) }))), reach, high, max, mid: size.y / 2, wide: Math.hypot(size.x, size.y, size.z) / 2 };
    this.kinds.push(k); return k;
  }

  // stand something at n: turned by yaw, tilted a little with the slope, sunk by `sink` metres
  plant(kind, n, { yaw = 0, size = 1, tilt = 0.25, sink = 0, tint = [1, 1, 1], squash = 1 } = {}) {
    const o = {}; ground(n, o); const s = tilt ? normalAt(n, 0.5) : n, up = V(n.x, n.y, n.z).lerp(V(s.x, s.y, s.z), tilt).normalize(), q = new THREE.Quaternion().setFromUnitVectors(UP, up).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
    const p = V(n.x, n.y, n.z).multiplyScalar(R + o.h - sink), m = new THREE.Matrix4().compose(p, q, V(size, size * squash, size));
    kind.at.push({ n: V(n.x, n.y, n.z), p, m, tint, size, top: o.h }); return kind.at[kind.at.length - 1];
  }

  async load(base, progress = () => {}) {
    const trees = ['olive', 'olive2', 'small', 'jacaranda', 'fir', 'fir2', 'bush', 'bush2'], small = ['dandelion', 'celandine', 'heliophila', 'empodium', 'sorrel', 'ursinia', 'gazania', 'periwinkle', 'fern', 'grassclump', 'shoots', 'stones', 'stones2', 'stump']; let done = 0;
    const balls = file(`${base}models/wood.json`, 'json'), files = Object.fromEntries(await Promise.all([...trees, ...small].map(async (n) => { const f = await open(`${base}models/${n}.glb`); progress(++done / (trees.length + small.length)); return [n, f]; })));
    const T = this.trees = {}, look = { olive: [[1.55, 1.7, 0.75], [1.0, 1.06, 0.92]], olive2: [[1.55, 1.7, 0.75], [1.04, 1.05, 0.9]], small: [[1.5, 1.7, 0.6], [0.92, 1.0, 0.82]], jacaranda: [[1.5, 1.7, 0.7], [1.0, 1.0, 0.9]], fir: [[0.7, 0.8, 0.4], [0.86, 0.95, 0.9]], fir2: [[0.7, 0.8, 0.4], [0.9, 0.98, 0.9]], bush: [[1.5, 1.6, 0.8], [1, 1, 0.95]], bush2: [[1.5, 1.6, 0.8], [1, 1.02, 0.92]] };
    for (const n of trees) {
      const f = files[n], bush = n.startsWith('bush'), jac = n === 'jacaranda', bend = n.startsWith('fir') ? 0.12 : bush ? 0.06 : 0.16, far = bush ? [11, 30] : [15, 44], left = [jac ? 0.55 : 0.36, 0.1], big = [jac ? 1.24 : 1.58, 2.7], few = crown(f.leaves.g), change = far[0] + 2;
      const leaves = (o) => this.leaf(f.leaves.m.map, { bend, far, left, big, ...o }), wood = (lod) => [f.trunk, f.twigs].map((w) => w && this.wood(w.m, { bend, lod, far: change })), [fine, fineT] = wood(1), [plain, plainT] = wood(-1), sticks = (A) => (f.sticks ? [[f.sticks.g, A]] : []);
      const mk = (A) => [[{ to: far[0], parts: [[f.leaves.g, A]] }, { to: far[1], parts: [[few(left[0]), A]] }, { to: 1e9, parts: [[few(left[1]), A]] }],
        [{ to: change, parts: [[f.trunk.g, fine], ...(fineT ? [[f.twigs.g, fineT]] : [])] }, { to: 1e9, parts: [[f.trunk1.g, plain]] }], ...(plainT ? [[{ to: change, parts: [] }, { to: far[1], parts: [[f.twigs1.g, plainT]] }]] : []), ...(f.sticks ? [[{ to: far[1], parts: sticks(A) }]] : [])];
      T[n] = this.kind(n, mk(leaves({ flut: n.startsWith('fir') ? 0.012 : 0.026, thin: look[n][0], tint: look[n][1], rough: n.startsWith('fir') ? 0.7 : 0.58 })), { reach: 1e9, high: bush ? 2 : 7.5, max: 90, lap: 3.7 });
      if (jac) T.violet = this.kind('violet', mk(leaves({ flut: 0.026, thin: [0.95, 0.76, 1.55], tint: [1.52, 0.76, 4.1], rough: 0.7 })), { reach: 1e9, high: 7, max: 30, lap: 3.7 });
    }
    this.balls = await balls;
    const P = this.plants = {}, how = { dandelion: [0.03, 0.004, 24], celandine: [0.012, 0.004, 22], heliophila: [0.05, 0.006, 26], empodium: [0.035, 0.005, 22], sorrel: [0.02, 0.004, 20], ursinia: [0.02, 0.005, 26], gazania: [0.02, 0.004, 26], periwinkle: [0.05, 0.008, 26], fern: [0.05, 0.014, 36], grassclump: [0.07, 0.012, 24], shoots: [0.06, 0.012, 30] };
    for (const [n, [bend, flut, reach]] of Object.entries(how)) {
      const f = files[n], e = Object.values(f), A = this.leaf(e[0].m.map, { bend, flut, reach, thin: [1.1, 1.25, 0.6], test: 0.4, rough: 0.66, own: false, tint: n === 'heliophila' ? [0.95, 1.02, 1.25] : n === 'fern' || n === 'grassclump' ? [1.15, 1.2, 0.85] : [1.12, 1.12, 1.0] });
      P[n] = e.map(({ g }, i) => this.kind(`${n}${i}`, [[{ to: 1e9, parts: [[g, A]] }]], { reach, shadow: n === 'fern' || n === 'shoots', mirror: n === 'fern' || n === 'grassclump', max: 420 }));
    }
    const S = this.stones = [];
    for (const n of ['stones', 'stones2', 'stump']) for (const [i, { g, m }] of Object.values(files[n]).entries()) { const W = this.wood(m, { tint: n === 'stump' ? [1, 1, 1] : [0.9, 0.93, 0.92], rough: 0.92 }); const k = this.kind(`${n}${i}`, [[{ to: 1e9, parts: [[g, W]] }]], { reach: 1e9, max: 60 }); if (n === 'stump') this.stump = k; else S.push(k); }
    return this;
  }

  // who stands where
  settle() {
    const T = this.trees, P = this.plants, S = this.stones, r = random(77), o = {}, taken = [], pick = (a) => a[Math.floor(r() * a.length)], solids = this.solids;
    const free = (n, d) => taken.every((t) => metres(t.n, n) > d + t.d), tree = (kind, n, size, extra = {}) => { const a = this.plant(kind, n, { yaw: r() * 6.28, size, tilt: 0.12, sink: 0.06, tint: [0.92 + r() * 0.2, 0.94 + r() * 0.14, 0.86 + r() * 0.2], ...extra }); const w = kind.name.startsWith('bush') ? 0.35 : kind.name.startsWith('fir') ? 0.22 : 0.42; const b = this.balls[kind.name === 'violet' ? 'jacaranda' : kind.name]; solids.push({ n: a.n, r: w * size, top: a.top + 2.5, ...(b?.length ? solidWood(b, a.m) : {}) }); taken.push({ n: a.n, d: 0.8 * size }); return a; };
    const ok = (n, slope = 0.62) => { ground(n, o); return o.h > 0.22 && o.toPath > 1.5 && o.rock < 0.3 && normalDot(n) > slope; }, normalDot = (n) => { const s = normalAt(n, 0.6); return s.x * n.x + s.y * n.y + s.z * n.z; };
    const at = (place, e, n) => offset(AT[place], e, n);
    // nobody stands on the path: who would, moves aside
    const aside = (p, m) => { for (let i = 0; i < 24; i++) { ground(p, o); if (o.toPath >= m) break; const q = PATH.point(PATH.at), x = p.x - q.x, y = p.y - q.y, z = p.z - q.z, l = 0.25 / R / (Math.hypot(x, y, z) || 1), u = 1 / Math.hypot(p.x + x * l, p.y + y * l, p.z + z * l); p = { x: (p.x + x * l) * u, y: (p.y + y * l) * u, z: (p.z + z * l) * u }; } return p; };
    // the ones that make a picture
    this.violet = [[tree(T.violet, at('isle', 0.1, 0.2), 0.86, { yaw: 2.2 }).n], []];
    // an avenue between the lamp and the volcanoes: the crowns meet above the path
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) this.violet[1].push(tree(T.violet, beside(56.3 + i * 0.86 + (s > 0 ? 0.36 : 0) + r() * 0.12, s * (3.3 + r() * 0.5)), 0.60 + r() * 0.12).n);
    for (const [k, s, d, z] of [['olive', 25.4, 5, 0.95], ['small', 28.2, -5.5, 0.9], ['olive2', 37.6, 6, 1.0], ['small', 44.6, -6, 1.0], ['olive', 46.6, 7, 1.05], ['small', 48.4, -4.5, 1.1], ['olive2', 51.2, 6, 0.95], ['small', 66.4, 7, 0.9], ['olive', 78.6, 8, 1.0], ['small', 80.6, 5.5, 1.05], ['olive2', 82.0, -5, 0.95]]) tree(T[k], beside(s, d), z);
    for (const [k, p, e, n, s, y] of [['olive', 'meadow', 13, 12, 1.05, 0.4], ['olive2', 'meadow', -15, 8, 1.1, 2.0], ['small', 'meadow', -9, 21, 1.1, 1.0], ['olive', 'meadow', 5, -17, 1.0, 3.3], ['small', 'meadow', 21, 2, 0.95, 5.0], ['olive', 'lake', -21, 7, 1.12, 1.0], ['small', 'lake', -17, -14, 1.05, 2.2], ['olive2', 'lake', 21, 12, 1.1, 4.4], ['small', 'lake', 23, 2, 0.9, 0.7], ['olive', 'lake', 8, 23, 1.0, 5.0], ['jacaranda', 'lake', 17, -17, 0.95, 1.4],
      ['olive2', 'chair', 6.2, 3.6, 1.0, 3.9], ['olive', 'rose', 8, 9, 1.0, 0.3], ['small', 'rose', -9, 6, 0.95, 2.6], ['olive2', 'rose', 5, -10, 1.0, 5.2], ['olive', 'lamp', 9, 8, 1.05, 2.9], ['small', 'lamp', -8, 9, 1.0, 4.0], ['olive2', 'rain', -16, 15, 1.0, 1.2], ['small', 'rain', 17, 8, 0.9, 3.0], ['olive', 'hill', -15, -9, 0.95, 0.5], ['jacaranda', 'baobab', -21, -14, 0.9, 0.2]]) tree(T[k], aside(at(p, e, n), 2.3), s, { yaw: y });
    // groves: middle, size, how many, who
    const grove = (c, rad, n, who, gap = 2.6, size = [0.75, 1.2]) => { for (let i = 0, t = 0; i < n && t < n * 30; t++) { const a = r() * 6.28, d = Math.sqrt(r()) * rad, p = offset(c, Math.cos(a) * d, Math.sin(a) * d); if (!ok(p) || o.toPath < 2.6 + (who[0] === 'fir' ? 0.8 : 0) || !free(p, gap)) continue; tree(T[pick(who)], p, size[0] + r() * (size[1] - size[0])); i++; } };
    grove(AT.firs, 20, 34, ['fir', 'fir2', 'fir'], 1.7, [0.7, 1.35]);
    for (const [a, b, rad, n, who] of [[-66, 20, 17, 12, ['small', 'olive2', 'small']], [-12, -24, 15, 8, ['olive', 'olive2']], [74, 70, 18, 13, ['fir', 'small', 'fir2']], [-68, 150, 18, 13, ['small', 'olive', 'fir2']], [54, 60, 14, 7, ['olive2', 'small']], [-6, 118, 15, 8, ['olive', 'small']], [54, 176, 15, 9, ['fir2', 'small']], [-60, -100, 14, 8, ['olive2', 'small']], [2, -62, 15, 8, ['small', 'olive']], [-24, 126, 12, 5, ['olive', 'jacaranda']], [40, -150, 14, 7, ['olive', 'fir2']], [-12, -146, 11, 4, ['olive2']], [-36, 20, 12, 5, ['small', 'olive']]]) grove(dirOf(a, b), rad, n, who);
    // bushes along the way
    for (let i = 0; i < 46; i++) { const s = (i * 61.8) % 100, p = beside(s, (r() < 0.5 ? -1 : 1) * (2.2 + r() * 6)); if (ok(p) && free(p, 1) && metres(p, AT.rose) > 6 && metres(p, AT.chair) > 5) tree(T[r() < 0.5 ? 'bush' : 'bush2'], p, 0.6 + r() * 0.7); }
    // bushes and stones at the foot of trees, by the water, on the slopes
    for (let i = 0, t = 0; i < 95 && t < 9000; t++) { const p = dirOf(Math.asin(2 * r() - 1) * 57.3, r() * 360), m = noise3(p.x * 6 + 4, p.y * 6, p.z * 6); if (m < 0.12 || !ok(p) || !free(p, 1.1)) continue; tree(T[r() < 0.55 ? 'bush' : 'bush2'], p, 0.6 + r() * 0.65); i++; }
    const stone = (n, s, k = pick(S)) => { const a = this.plant(k, n, { yaw: r() * 6.28, size: s, tilt: 0.7, sink: 0.14 * s + 0.03, tint: [0.88 + r() * 0.2, 0.9 + r() * 0.16, 0.9 + r() * 0.16] }); if (s > 0.35) solids.push({ n: a.n, r: s * 0.72, top: a.top + s * 0.55 }); taken.push({ n: a.n, d: s * 0.7 }); };
    for (let i = 0, t = 0; i < 46 && t < 5000; t++) { const a = r() * 6.28, d = 14 + r() * 8, p = offset(AT.lake, Math.cos(a) * d, Math.sin(a) * d); ground(p, o); if (o.h < -0.5 || o.h > 0.55 || !free(p, 0.3)) continue; stone(p, 0.18 + r() ** 2.4 * 0.75); i++; }
    for (let i = 0, t = 0; i < 90 && t < 9000; t++) { const p = dirOf(Math.asin(2 * r() - 1) * 57.3, r() * 360), m = noise3(p.x * 5 + 9, p.y * 5, p.z * 5); ground(p, o); if (m < 0.1 || o.h < -0.3 || o.toPath < 1.3 || !free(p, 0.6) || metres(p, AT.chair) < 13) continue; stone(p, 0.15 + r() ** 2.6 * 0.9); i++; }
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = 3 + r() * 13, p = offset(AT.volcano, Math.cos(a) * d, Math.sin(a) * d); ground(p, o); if (o.toPath > 1.2 && free(p, 0.4)) stone(p, 0.15 + r() ** 2 * 0.5); }
    this.plant(this.stump, at('rain', 7, 12), { yaw: 1, size: 1.15, tilt: 0.6, sink: 0.05 }); solids.push({ n: V(...Object.values(at('rain', 7, 12))), r: 0.75, top: 1.4 });
    this.plant(this.stump, at('firs', -6, -9), { yaw: 3, size: 0.95, tilt: 0.6, sink: 0.05 });

    // herbs: each kind has its own map of where it likes to be
    const herb = (list, count, like, size, opt = {}) => { count = Math.round(count * Math.max(0.55, this.density)); for (let i = 0, t = 0; i < count && t < count * 60; t++) { const p = opt.near ? (() => { const a = r() * 6.28, d = Math.sqrt(r()) * opt.r; return offset(opt.near, Math.cos(a) * d, Math.sin(a) * d); })() : dirOf(Math.asin(2 * r() - 1) * 57.2958, r() * 360); ground(p, o); if (o.h < 0.05 || (!opt.rocks && o.grass < 0.4) || like(p, o) < r() || behind(p)) continue; this.plant(list[Math.floor(r() ** (opt.skew || 1) * list.length)], p, { yaw: r() * 6.28, size: size[0] + r() * (size[1] - size[0]), tilt: 0.35, sink: 0.01, tint: [0.92 + r() * 0.18, 0.92 + r() * 0.16, 0.9 + r() * 0.16] }); i++; } };
    const n = (p, f, s) => noise3(p.x * f + s, p.y * f - s, p.z * f + 2 * s), patch = (f, s, a = 0.05, b = 0.35) => (p) => smooth(a, b, n(p, f, s)), not = (o) => (1 - o.wet) * (1 - o.hollow * 0.8);
    // nothing blooms close to the rose, nor in the line in which one looks at it
    const rose = AT.rose, far = offset(rose, -7.4, 9), behind = (p) => { const a = metres(p, rose); if (a > 13) return false; if (a < 2.4) return true; const t = clamp(((p.x - rose.x) * (far.x - rose.x) + (p.y - rose.y) * (far.y - rose.y) + (p.z - rose.z) * (far.z - rose.z)) * R * R / 135.8, 0, 1.2), q = { x: rose.x + (far.x - rose.x) * t, y: rose.y + (far.y - rose.y) * t, z: rose.z + (far.z - rose.z) * t }; return R * Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 0.5 + a * 0.16; };
    const M = { near: AT.meadow, r: 26 };
    herb(P.dandelion, 620, (p, q) => patch(7, 1.3)(p) * not(q) * (1 - q.dry * 0.6), [1.1, 1.9]); herb(P.dandelion, 240, (p, q) => patch(16, 5.1, -0.1, 0.3)(p), [1.1, 1.9], M);
    herb(P.celandine, 900, (p, q) => patch(8, 3.7, 0.0, 0.3)(p) * not(q) * (1 - q.dry), [1.1, 1.9]); herb(P.celandine, 420, (p) => patch(14, 2.2, -0.05, 0.25)(p), [1.2, 2.0], M);
    herb(P.empodium, 700, (p, q) => patch(6, 6.1)(p) * not(q), [1.1, 1.8]); herb(P.empodium, 420, (p) => patch(12, 8.4, -0.1, 0.25)(p), [1.1, 1.9], M);
    herb(P.heliophila, 340, (p, q) => patch(5.5, 9.4)(p) * not(q), [1.0, 1.5]); herb(P.heliophila, 150, (p) => patch(11, 4.4, -0.05, 0.3)(p), [1.0, 1.5], M);
    herb(P.sorrel, 900, (p, q) => patch(7.5, 12.2, 0.0, 0.3)(p) * (1 - q.dry), [1.1, 2.1]); herb(P.sorrel, 260, (p) => patch(13, 7.7, -0.05, 0.3)(p), [1.2, 2.1], M); herb(P.periwinkle, 420, (p, q) => patch(6.5, 15.5, 0.1, 0.4)(p) * not(q), [0.8, 1.2]); herb(P.periwinkle, 46, (p, q) => (metres(p, AT.rose) > 3 ? 0.8 : 0), [0.75, 1.1], { near: AT.rose, r: 9 });
    herb(P.ursinia, 520, (p, q) => q.dry * patch(6, 18.8, -0.1, 0.3)(p), [1.1, 1.8]); herb(P.gazania, 420, (p, q) => q.dry * patch(6.5, 21.1, -0.1, 0.3)(p), [1.1, 1.8]);
    // drifts beside the path: blue before the poppies, orange around the baobab, yellow by the lake, pink in the shade of the avenue
    const row = (list, count, from, to, out, size, f, s0) => { count = Math.round(count * Math.max(0.55, this.density)); const like = patch(f, s0, -0.25, 0.25); for (let i = 0, t = 0; i < count && t < count * 40; t++) { const s = from + (to - from) * r(), p = beside(s, (r() < 0.5 ? -1 : 1) * (0.95 + (out - 0.95) * r() ** 1.5)); ground(p, o); if (o.h < 0.05 || o.grass < 0.4 || like(p) < r() || behind(p)) continue; this.plant(pick(list), p, { yaw: r() * 6.28, size: size[0] + r() * (size[1] - size[0]), tilt: 0.35, sink: 0.01, tint: [0.92 + r() * 0.18, 0.92 + r() * 0.16, 0.9 + r() * 0.16] }); i++; } };
    row(P.celandine.slice(2, 4), 190, 7, 15, 8, [1.2, 2.0], 13, 1.7); row(P.heliophila, 210, 21.5, 28.5, 8, [1.1, 1.6], 12, 3.1); row(P.empodium, 170, 23, 30, 9, [1.1, 1.8], 14, 5.7); row(P.ursinia, 200, 36.5, 46.5, 10, [1.2, 2.0], 11, 7.9); row(P.gazania.slice(1), 170, 38, 48, 9, [1.2, 2.1], 13, 9.3); row(P.empodium, 150, 47, 55, 8, [1.1, 1.8], 12, 2.9); row(P.periwinkle, 230, 55.5, 62.5, 6, [0.8, 1.2], 14, 4.1); row(P.dandelion.slice(0, 2), 160, 75.5, 84, 9, [1.2, 2.0], 12, 6.3); row(P.heliophila, 130, 78, 86, 8, [1.0, 1.5], 13, 8.7); row(P.celandine.slice(2, 4), 170, 90, 98, 9, [1.2, 2.0], 12, 1.1); row(P.empodium, 150, 91, 99, 9, [1.1, 1.9], 14, 3.9);
    herb(P.fern, 300, (p, q) => Math.max(q.hollow * 0.9, q.wet * 0.55, smooth(5, 0.5, q.toWater) * 0.35), [0.65, 1.25]); herb(P.fern, 120, () => 0.8, [0.6, 1.3], { near: AT.firs, r: 18 });
    herb(P.grassclump, 1500, (p, q) => 0.25 + 0.6 * patch(9, 25.2)(p) + smooth(4, 0.3, q.toWater), [0.8, 1.6]); herb(P.shoots, 420, (p, q) => patch(7, 28.8, 0.05, 0.4)(p), [0.7, 1.3]);
    return this;
  }

  // choose what to draw; only after a few steps, or a good turn of the head
  update(camera, up, force = false) {
    const c = camera.position, high = c.length() - R, f = V(0, 0, -1).applyQuaternion(camera.quaternion);
    if (!force && this.last.distanceTo(c) < 0.7 && this.lastF && this.lastF.dot(f) > 0.985) return;
    this.last.copy(c); this.lastF = f; let drawn = 0; const below = Math.acos(clamp(R / Math.max(R, c.length()), 0, 1)), d = V();
    // half the picture from corner to corner, and what the head may turn before one chooses again
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * Math.hypot(1, camera.aspect)) + 0.19;
    for (const k of this.kinds) {
      const reach = k.reach > 1e8 ? k.reach : k.reach * this.near + 0.8, see = below + Math.acos(R / (R + 5 + k.high)), count = k.layers.map((l) => l.map(() => 0));
      for (const a of k.at) {
        const arc = Math.acos(clamp(a.n.dot(up), -1, 1)); if (arc > see) continue; const s = d.copy(a.p).sub(c).length(); if (s > reach) continue;
        // behind the back only what may throw its shadow forward
        if (s > (k.high > 1 ? 16 : 3)) { d.addScaledVector(a.n, k.mid * a.size); const l = d.length(); if (Math.acos(clamp(d.dot(f) / l, -1, 1)) - Math.asin(Math.min(1, (k.wide * a.size) / l)) > half) continue; }
        for (let y = 0; y < k.layers.length; y++) {
          const levels = k.layers[y]; let from = 0;
          for (let l = 0; l < levels.length && s >= from - levels[l].lap; l++) {
            const L = levels[l], to = L.to * this.near; if (s < to) { const i = count[y][l]++; if (i < k.max) for (const m of L.meshes) { a.m.toArray(m.instanceMatrix.array, i * 16); m.instanceColor.array.set(a.tint, i * 3); } } from = to;
          }
        }
      }
      k.layers.forEach((levels, y) => levels.forEach((l, j) => { for (const m of l.meshes) { m.count = Math.min(count[y][j], k.max); m.visible = m.count > 0; if (m.count) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; drawn += m.count; } } }));
    }
    this.drawn = drawn;
  }
}
