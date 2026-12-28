import * as THREE from 'three';

// Architecture from boxes, merged into one mesh per material, with textures laid in metres and bevelled edges.
// No real edge is perfectly sharp: the bevel catches a thin line of light, and that line is what makes a box look built.
//
//   const B = new Builder();
//   B.box(M.stone, { size: 4.4 }, [0, 0, 0], [6, 3, 0.24]);           // two opposite corners
//   B.box(M.oak, { size: 1.2, turn: true }, [1, 0.4, 1], [3, 0.46, 1.4], { bevel: 0.004 });
//   B.build(group);
// map: { size (metres per tile; or [u, v]), at: [x, y, z] origin of the tile, turn: true turns the grain by 90 degrees }
export class Builder {
  constructor() { this.groups = new Map(); }
  group(mat) { if (!this.groups.has(mat)) this.groups.set(mat, { pos: [], nor: [], uv: [], idx: [] }); return this.groups.get(mat); }

  // texture coordinates of p on a face looking along axis `ax` (0 x, 1 y, 2 z)
  static uv(p, ax, map) {
    const [su, sv] = Array.isArray(map.size) ? map.size : [map.size || 1, map.size || 1], o = map.at || [0, 0, 0];
    let u, v;
    if (ax === 1) { u = p[0] - o[0]; v = -(p[2] - o[2]); } else if (ax === 0) { u = p[2] - o[2]; v = p[1] - o[1]; } else { u = p[0] - o[0]; v = p[1] - o[1]; }
    return map.turn ? [v / su, u / sv] : [u / su, v / sv];
  }
  // a flat polygon (counter-clockwise seen from outside): corners p, a normal for each corner n, the axis its texture follows
  face(mat, map, p, n, ax) {
    const g = this.group(mat), base = g.pos.length / 3;
    p.forEach((q, i) => { g.pos.push(...q); g.nor.push(...n[i]); g.uv.push(...Builder.uv(q, ax, map)); });
    for (let i = 1; i + 1 < p.length; i++) g.idx.push(base, base + i, base + i + 1);
  }
  quad(mat, map, a, b, c, d) {
    const A = new THREE.Vector3(...a), n = new THREE.Vector3(...b).sub(A).cross(new THREE.Vector3(...c).sub(A)).normalize().toArray(), m = n.map(Math.abs);
    this.face(mat, map, [a, b, c, d], [n, n, n, n], m[1] > 0.5 ? 1 : m[0] > m[2] ? 0 : 2);
  }
  // corners a and b in any order · bevel in metres · skip: faces that are never seen, e.g. '-y' (bottom), '+x-x'
  // top: { mat, map } gives the upper face another material
  box(mat, map, a, b, { bevel = 0.006, skip = '', top = null } = {}) {
    const lo = a.map((v, i) => Math.min(v, b[i])), hi = a.map((v, i) => Math.max(v, b[i]));
    const r = Math.min(bevel, ...hi.map((v, i) => (v - lo[i]) * 0.4)), E = (ax, s) => { const n = [0, 0, 0]; n[ax] = s; return n; };
    // the point of face (ax, s) nearest the corner with signs c, pulled in by the bevel on the two other axes
    const at = (ax, c) => [0, 1, 2].map((i) => { const v = c[i] > 0 ? hi[i] : lo[i]; return i === ax ? v : v - c[i] * r; });
    const flip = (list, n) => { const [p, q, s] = list.map((v) => new THREE.Vector3(...v)); return q.sub(p).cross(s.sub(p)).dot(new THREE.Vector3(...n)) < 0; };
    const put = (m, mp, p, n, ax, out) => { if (flip(p, out)) { p.reverse(); n.reverse(); } this.face(m, mp, p, n, ax); };
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      if (skip.includes((s > 0 ? '+' : '-') + 'xyz'[ax])) continue;
      const u = (ax + 1) % 3, v = (ax + 2) % 3, C = (x, y) => { const c = [0, 0, 0]; c[ax] = s; c[u] = x; c[v] = y; return at(ax, c); }, n = E(ax, s), t = ax === 1 && s > 0 && top;
      put(t ? top.mat : mat, t ? top.map || map : map, [C(-1, -1), C(1, -1), C(1, 1), C(-1, 1)], [n, n, n, n], ax, n);
    }
    if (r <= 0) return;
    // twelve edges, shaded as if they were round, and eight corners
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, C = (f, e) => { const c = [0, 0, 0]; c[ax] = e; c[u] = s; c[v] = t; return at(f, c); }, nu = E(u, s), nv = E(v, t);
      if (skip.includes((s > 0 ? '+' : '-') + 'xyz'[u]) && skip.includes((t > 0 ? '+' : '-') + 'xyz'[v])) continue;
      put(mat, map, [C(u, -1), C(u, 1), C(v, 1), C(v, -1)], [nu, nu, nv, nv], v === 1 ? u : v, [nu[0] + nv[0], nu[1] + nv[1], nu[2] + nv[2]]);
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) put(mat, map, [at(0, [x, y, z]), at(1, [x, y, z]), at(2, [x, y, z])], [E(0, x), E(1, y), E(2, z)], 2, [x, y, z]);
  }
  build(group, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [mat, g] of this.groups) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
      geo.setIndex(g.idx);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast; m.receiveShadow = receive;
      group.add(m); out.push(m);
    }
    this.groups.clear();
    return out;
  }
}

// Many copies of one thing in a single draw call: planks, posts, stones, books, chairs.
//   const I = new Instances(); I.add([x, y, z], { yaw: 0.3, scale: 1.1, color: '#c9b08a' }); group.add(I.build(geometry, material));
export class Instances {
  constructor() { this.items = []; }
  get count() { return this.items.length; }
  add(pos, { yaw = 0, rot = null, scale = 1, color = null, offset = null } = {}) { this.items.push({ pos, yaw, rot, scale, color, offset }); return this; }
  // with `offsets`, every instance gets its own shift into the texture (attribute aOff, read by woodMaterial)
  build(geo, mat, { cast = true, receive = true, offsets = false } = {}) {
    const n = this.items.length, m = new THREE.InstancedMesh(offsets ? geo.clone() : geo, mat, Math.max(1, n)), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    const off = offsets && new Float32Array(n * 2);
    this.items.forEach((it, i) => {
      q.setFromEuler(it.rot ? e.set(...it.rot) : e.set(0, it.yaw, 0));
      m.setMatrixAt(i, M.compose(new THREE.Vector3(...it.pos), q, Array.isArray(it.scale) ? new THREE.Vector3(...it.scale) : new THREE.Vector3().setScalar(it.scale)));
      if (it.color) m.setColorAt(i, it.color.isColor ? it.color : c.set(it.color));
      if (off) off.set(it.offset || [((i * 0.618) % 1), ((i * 0.381) % 1)], i * 2);
    });
    if (off) m.geometry.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2));
    m.count = n; m.castShadow = cast; m.receiveShadow = receive;
    m.computeBoundingSphere();
    return m;
  }
}
