import * as THREE from 'three';
import { R, faceDir, heightAt, random } from './planet.js';
import { G } from './sow.js';
import { MEADOW_GLSL } from './terrain.js';

// Grass, blade by blade. The planet is so small that one never sees more than a few hundred square metres of it, so what is
// there can be dense. Cells of about five metres are sown (by workers, see sow.js) when somebody comes near and forgotten
// long after he left. In a cell the tufts are in random order: drawing only the first half of them is the same meadow, thinner.
//
// Nothing may change at once while one walks. A tuft always has the same blades; what a blade looks like depends only on how
// far it is from the eye, never on the mesh that happens to draw its cell. A simpler mesh takes over only where the finer one
// has already become the same picture:
//   within HALF     seven more blades stand between the first six, and all of them are slimmer
//   within BENT     a blade bends in four pieces, farther away in two, beyond STIFF it is one
const FAR = 46, KEEP = 820, BLADES = 13, FIRST = 6, BENT = 4.6, HALF = 8.2, STIFF = 14;
const thinning = (d) => (d < 8 ? 1 : d < 16 ? 1 - 0.043 * (d - 8) : d < 30 ? 0.656 - 0.0205 * (d - 16) : Math.max(0.03, 0.369 - 0.0185 * (d - 30)));

// one tuft: the first `blades` blades in `segs` pieces. a = (side, height along the blade, two random numbers),
// b = (distance from the middle, lean, 0 for the first six and then rising to 1: the order in which the others appear)
const BLADE = (() => { const r = random(12); return Array.from({ length: BLADES }, () => [r(), r(), Math.sqrt(r()) * 0.105, 0.25 + r()]); })();
function tuft(blades, segs) {
  const a = [], b = [], idx = [];
  for (let k = 0; k < blades; k++) {
    const [r1, r2, out, lean] = BLADE[k], more = k < FIRST ? 0 : (k - FIRST + 1) / (BLADES - FIRST), base = a.length / 4;
    for (let i = 0; i < segs; i++) for (const s of [-1, 1]) { a.push(s, i / segs, r1, r2); b.push(out, lean, more); }
    a.push(0, 1, r1, r2); b.push(out, lean, more);
    for (let i = 0; i < segs - 1; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    const q = base + (segs - 1) * 2; idx.push(q, q + 1, q + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((a.length / 4) * 3), 3));
  g.setAttribute('bA', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('bB', new THREE.Float32BufferAttribute(b, 3)); g.setIndex(idx);
  return g;
}

const VERTEX_HEAD = /* glsl */ `
attribute vec4 bA, iP, iQ; attribute vec3 bB; uniform vec4 uNear;      // uNear: BENT, HALF, STIFF in metres; how much of the meadow is drawn
varying vec3 vC; varying float vShade; varying vec3 vBladeN;
${MEADOW_GLSL}
float ppKeep(float d) { return d < 8.0 ? 1.0 : d < 16.0 ? 1.0 - 0.043 * (d - 8.0) : d < 30.0 ? 0.656 - 0.0205 * (d - 16.0) : max(0.0, 0.369 - 0.0185 * (d - 30.0)); }
// something that is known at the foot, the middle and the tip of a blade: v at t in four pieces, in two pieces, in one
#define PP_PIECES(v, foot, half_, tip) mix(mix(v, t < 0.5 ? mix(foot, half_, 2.0 * t) : mix(half_, tip, 2.0 * t - 1.0), two), mix(foot, tip, t), one)
`;
const VERTEX = /* glsl */ `
{
  vec3 P = iP.xyz, u = normalize(P), e = normalize(abs(u.y) > 0.995 ? cross(vec3(1.0, 0.0, 0.0), u) : cross(vec3(0.0, 1.0, 0.0), u)), q = cross(u, e);
  float dist = distance(cameraPosition, P), keep = ppKeep(dist) * uNear.w, t = bA.y, r1 = bA.z, r2 = bA.w, a = iP.w + r1 * 6.2832, a2 = iP.w * 1.7 + r2 * 6.2832;
  float two = smoothstep(0.5, 1.0, dist / uNear.x), one = smoothstep(0.5, 1.0, dist / uNear.z), close = 1.0 - smoothstep(0.4, 1.0, dist / uNear.y);
  // tufts and blades that there is no room for become thin and are gone; they do not sink into the ground
  float grow = smoothstep(keep, keep * 0.82, iQ.w) * smoothstep(${FAR.toFixed(1)}, 38.0, dist), here = bB.z > 0.0 ? smoothstep(bB.z * 0.6, bB.z * 0.6 + 0.4, close) * 0.56 : mix(1.0, 0.56, close);
  vec3 dir = e * cos(a) + q * sin(a), root = P + (e * cos(a2) + q * sin(a2)) * bB.x * (1.0 + 0.6 * iQ.x);
  float ear = step(0.972, fract(r1 * 7.31 + iQ.y * 3.7)) * step(0.3, iQ.x);            // now and then a stalk with seeds
  float H = mix(0.06, 0.29, iQ.x) * (0.55 + 0.8 * r2) * mix(0.75, 1.0, grow) * (1.0 + 0.85 * ear), W = mix(0.0021, 0.0036, r2) * (1.0 + 0.35 * iQ.x);
  W = max(W, dist * 0.00052) / sqrt(max(keep, 0.06)) * grow * here;
  // it bends under its own weight, and with the wind
  float gust = ppGust(root), flut = sin(ppTime * (2.2 + r1 * 1.6) + r2 * 40.0 + dot(P, vec3(1.3, 0.7, 1.1)));
  vec3 L = dir * bB.y * (0.75 + 0.5 * iQ.x) * (1.0 - 0.55 * ear) + ppWindDir(u) * (0.12 + 0.95 * gust * (0.8 + 0.2 * flut)) * (0.35 + iQ.x) + dir * flut * 0.06;
  float th = max(length(L), 1e-3), hs = sin(th * 0.5), hc = cos(th * 0.5), s1 = sin(th), c1 = cos(th); vec3 ld = L / th;
  vec3 bend = u * sin(th * t) + ld * (1.0 - cos(th * t)), at = root + H / th * PP_PIECES(bend, vec3(0.0), (u * hs + ld * (1.0 - hc)), (u * s1 + ld * (1.0 - c1)));
  // a blade seen from its edge turns a little toward the eye, as a curved one does
  vec3 view = normalize(cameraPosition - root - u * H * 0.5), mid = u * hc + ld * hs, sv = normalize(cross(u, ld)), across = cross(view, mid); sv = normalize(sv + across * 0.35 * sign(dot(across, sv)));
  float prof = mix(1.0 - pow(t, 1.8) * 0.96, t < 0.7 ? 0.36 : 0.85 * sin(clamp((t - 0.66) / 0.34, 0.0, 1.0) * 3.1416), ear), foot = mix(1.0, 0.36, ear), half_ = mix(0.7243, 0.36, ear);
  ppW = vec4(at + sv * bA.x * W * PP_PIECES(prof, foot, half_, 0.0) - u * 0.012, 1.0);
  vec3 nb = cross(sv, u * cos(th * t) + ld * sin(th * t)) * (dot(cross(sv, mid), view) < 0.0 ? -1.0 : 1.0);
  vBladeN = normalize(nb + sv * bA.x * 0.55 + u * mix(0.85, 2.6, smoothstep(6.0, 26.0, dist)));
  float straw = step(0.90 - 0.22 * iQ.z, fract(r2 * 13.7 + iQ.y));
  vec3 col = ppMeadow(P, iQ.z, 0.0) * mix(vec3(0.62, 0.72, 0.55), vec3(1.42, 1.34, 1.15), fract(r1 * 5.3 + iQ.y * 2.0));
  col = mix(col, vec3(0.30, 0.245, 0.115), max(straw * 0.75, ear * 0.85)); col = mix(col * vec3(0.72, 0.80, 0.62), col * vec3(1.32, 1.26, 1.05), t);
  vC = mix(col, ppMeadow(P, iQ.z, 0.0) * 1.05, 0.6 * smoothstep(16.0, 40.0, dist)); vShade = mix(mix(0.16, 0.62, smoothstep(10.0, 34.0, dist)), 1.0, PP_PIECES(pow(t, 0.75), 0.0, 0.5946, 1.0) * (0.7 + 0.3 * r2));
}`;

export class Grass {
  constructor(light, density = 1) {
    this.density = density; this.marks = { value: new THREE.Vector4(BENT, HALF, STIFF, 1) }; this.group = new THREE.Group(); this.group.name = 'grass'; this.cells = new Map(); this.asked = new Map(); this.tick = 0;
    this.workers = Array.from({ length: Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 3)) }, () => { const w = new Worker(new URL('./sow-worker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => this.grow(e.data); return w; });
    this.lods = [tuft(BLADES, 4), tuft(BLADES, 2), tuft(FIRST, 2), tuft(FIRST, 1)];
    const m = this.material = new THREE.MeshStandardMaterial({ roughness: 0.62, side: THREE.DoubleSide });
    light.patch(m, {
      key: 'grass', matt: 0.42, thin: [1.25, 1.4, 0.6], vertexHead: VERTEX_HEAD, vertex: VERTEX, head: 'varying vec3 vC; varying float vShade; varying vec3 vBladeN;',
      color: 'diffuseColor.rgb = vC;', surface: 'normal = normalize((viewMatrix * vec4(vBladeN, 0.0)).xyz); roughnessFactor = 0.62;', cover: 'float ppCover = vShade;',
    });
    const hook = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { hook(s, r); s.uniforms.uNear = this.marks; };
    // the centre of every cell, once
    this.at = new Float32Array(6 * G * G * 3); const o = {};
    for (let f = 0, k = 0; f < 6; f++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++, k += 3) { faceDir(f, (i + 0.5) / G, (j + 0.5) / G, o); this.at.set([o.x, o.y, o.z], k); }
    this.frustum = new THREE.Frustum(); this.mat4 = new THREE.Matrix4(); this.ball = new THREE.Sphere();
  }

  // near: how far one sees every blade (1 = as written above); thin: how much of the meadow is drawn
  spend(near, thin) { this.marks.value.set(BENT * near, HALF * near, STIFF * near, thin); }

  // a cell comes back from a worker
  grow({ id, k, lo, hi, P, Q }) {
    const done = this.asked.get(id); this.asked.delete(id); let meshes = [];
    if (k) {
      const ip = new THREE.InstancedBufferAttribute(P, 4), iq = new THREE.InstancedBufferAttribute(Q, 4, true);
      meshes = this.lods.map((l) => {
        const g = new THREE.InstancedBufferGeometry(); g.index = l.index; g.attributes = { ...l.attributes, iP: ip, iQ: iq }; g.instanceCount = k;
        const m = new THREE.Mesh(g, this.material); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.matrixAutoUpdate = false; this.group.add(m);
        return m;
      });
    }
    this.cells.set(id, { n: k, meshes, lo, hi, used: this.tick }); done?.forEach((f) => f());
  }
  ask(id, then) { const a = this.asked.get(id); if (a) { if (then) a.push(then); return; } this.asked.set(id, then ? [then] : []); this.workers[id % this.workers.length].postMessage([id, this.density]); }

  // which cells are near a place, nearest first
  around(up, reach = FAR) {
    const out = [], lim = Math.cos(reach / R), A = this.at;
    for (let k = 0, id = 0; k < A.length; k += 3, id++) { const c = A[k] * up.x + A[k + 1] * up.y + A[k + 2] * up.z; if (c > lim) out.push([Math.acos(Math.min(1, c)) * R, id]); }
    return out.sort((a, b) => a[0] - b[0]);
  }
  // everything around a place, before it is shown
  prepare(up, reach = 24) { return Promise.all(this.around(up, reach).filter(([, id]) => !this.cells.has(id)).map(([, id]) => new Promise((ok) => this.ask(id, ok)))); }

  // Behind the curve of the planet, or behind a hill: the line from the eye to the tips of that grass runs through the ground.
  // Asked again only after half a metre of walking, and never about all cells in the same picture
  hidden(c, k, cell) {
    if (cell.from && (cell.from.distanceToSquared(c) < 0.25 || (this.tick + k) % 5)) return cell.gone;
    (cell.from ||= new THREE.Vector3()).copy(c); const p = this.p ||= new THREE.Vector3(), q = this.q ||= new THREE.Vector3(); q.set(this.at[k], this.at[k + 1], this.at[k + 2]); p.copy(c).normalize(); q.lerp(p, 3.9 / (q.distanceTo(p) * R)).setLength(R + cell.hi + 0.5); cell.gone = false;      // its nearest edge
    for (const f of [0.75, 0.55, 0.38]) { const h = p.lerpVectors(c, q, f).length(); if (h - R < heightAt(p.divideScalar(h)) - 0.3) { cell.gone = true; break; } }
    return cell.gone;
  }

  update(camera, up, off = false) {
    this.group.visible = !off; if (off) return;
    this.tick++;
    const c = camera.position, near = this.around(up, FAR + 5), { x: bent, y: half, z: stiff, w: thin } = this.marks.value; let tris = 0;
    this.frustum.setFromProjectionMatrix(this.mat4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const m of this.shown || []) m.visible = false;
    this.shown = [];
    for (const [, id] of near) {
      let cell = this.cells.get(id);
      if (!cell) { if (this.asked.size < 14) this.ask(id); continue; }
      cell.used = this.tick; if (!cell.n) continue;
      const k = id * 3; this.ball.center.set(this.at[k], this.at[k + 1], this.at[k + 2]).multiplyScalar(R + (cell.lo + cell.hi) / 2); this.ball.radius = 3.8 + (cell.hi - cell.lo) / 2;
      const d = Math.max(0, this.ball.center.distanceTo(c) - this.ball.radius); if (d > FAR || !this.frustum.intersectsSphere(this.ball) || (d > 10 && this.hidden(c, k, cell))) continue;
      // d: the nearest blade of this cell cannot be nearer; what the shader does at d and beyond, the chosen mesh can do
      const m = cell.meshes[d < bent ? 0 : d < half ? 1 : d < stiff ? 2 : 3];
      m.geometry.instanceCount = Math.ceil(cell.n * Math.min(1, thinning(d) * thin + 0.02)); m.visible = true; this.shown.push(m); tris += m.geometry.instanceCount * (m.geometry.index.count / 3);
    }
    this.triangles = tris;
    if (this.cells.size > KEEP && this.tick % 30 === 0) for (const [id, cell] of this.cells) if (this.tick - cell.used > 1200) { for (const m of cell.meshes) { this.group.remove(m); m.geometry.dispose(); } this.cells.delete(id); }
  }
}
