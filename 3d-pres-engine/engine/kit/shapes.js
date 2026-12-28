import * as THREE from 'three';

// Shapes real things are made of. Everything is in metres unless a deck decides on another unit for a small product.
const TAU = Math.PI * 2;

export const mesh = (geo, mat, { cast = true, receive = true } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; return m; };

// A turned object (cup, vase, lamp foot, watch case) from its half profile [[radius, height], ...], bottom to top.
// Corners are rounded by `round` metres, so that rims catch the light.
export function lathe(profile, { segments = 96, round = 0 } = {}) {
  let pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  if (round > 0) {
    const out = [pts[0]];
    for (let i = 1; i + 1 < pts.length; i++) {
      const p = pts[i], a = pts[i - 1].clone().sub(p), b = pts[i + 1].clone().sub(p), k = Math.min(round, a.length() * 0.45, b.length() * 0.45);
      const c = new THREE.QuadraticBezierCurve(p.clone().add(a.setLength(k)), p.clone(), p.clone().add(b.setLength(k)));
      out.push(...c.getPoints(6));
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return new THREE.LatheGeometry(pts, segments);
}

// a straight bar between two points
export function rod(a, b, r, mat, segments = 12) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), m = mesh(new THREE.CylinderGeometry(r, r, d.length(), segments), mat);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
// a tube, cable or handle through points
export const tube = (points, r, { segments = 64, radial = 12, closed = false } = {}) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed), segments, r, radial, closed);

// textures in metres for geometry whose uvs are in metres (plate, softBox, curtain): one tile every `size` metres
export function tile(geo, size, turn = false) { const u = geo.attributes.uv; for (let i = 0; i < u.count; i++) { const x = u.getX(i) / size, y = u.getY(i) / size; u.setXY(i, turn ? y : x, turn ? x : y); } return geo; }

// A box with round edges and corners: parcels, soap, keys, phones, cushions. Smooth normals, uvs in metres.
export function softBox(w, h, d, r = 0.01, steps = 4) {
  const cells = 2 * steps + 1, g = new THREE.BoxGeometry(1, 1, 1, cells, cells, cells), p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, v = new THREE.Vector3(), s = new THREE.Vector3();
  r = Math.min(r, w / 2, h / 2, d / 2);
  for (let i = 0; i < p.count; i++) {
    const ax = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))].indexOf(1);
    v.fromBufferAttribute(p, i); s.set(Math.sign(v.x), Math.sign(v.y), Math.sign(v.z));
    v.addScaledVector(s, -0.5 / cells).normalize();
    const q = [s.x * (w / 2 - r) + v.x * r, s.y * (h / 2 - r) + v.y * r, s.z * (d / 2 - r) + v.z * r];
    n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, ...q); t.setXY(i, ax === 0 ? q[2] : q[0], ax === 1 ? -q[2] : q[1]);
  }
  return g;
}

// an outline [[x, y], ...] with thickness and a soft bevel, centred in depth
export function plate(outline, depth, { bevel = 0.002, holes = [], curve = 24 } = {}) {
  const shape = outline instanceof THREE.Shape ? outline : new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(h instanceof THREE.Path ? h : new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-4, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: curve });
  g.translate(0, 0, -depth / 2 + bevel);
  return g;
}
export function roundedRect(w, h, r) {
  const s = new THREE.Shape(), x = w / 2, y = h / 2;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -TAU / 4, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, TAU / 4);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, TAU / 4, TAU / 2); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, TAU / 2, TAU * 0.75);
  return s;
}
// two circles joined by a band: levers, watch bridges, chain links
export function pill([ax, ay], [bx, by], ra, rb = ra) {
  const s = new THREE.Shape(), a = Math.atan2(by - ay, bx - ax);
  s.absarc(ax, ay, ra, a + TAU / 4, a + TAU * 0.75, false); s.absarc(bx, by, rb, a - TAU / 4, a + TAU / 4, false); s.closePath();
  return s;
}
export function gear(r, teeth, depth, { spokes = 4, hub = 0.25, tooth = 0.1, bevel = 0.02 } = {}) {
  const th = r * tooth, s = new THREE.Shape(), n = teeth * 4;
  for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, q = i % 4 === 1 || i % 4 === 2 ? r : r - th; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  for (let k = 0; k < spokes; k++) {
    const a0 = (k / spokes) * TAU + 0.22, a1 = ((k + 1) / spokes) * TAU - 0.22, p = new THREE.Path();
    p.absarc(0, 0, r * 0.78 - th, a0, a1, false); p.absarc(0, 0, r * hub, a1 - 0.05, a0 + 0.05, true); p.closePath(); s.holes.push(p);
  }
  const c = new THREE.Path(); c.absarc(0, 0, r * 0.06, 0, TAU, true); s.holes.push(c);
  return plate(s, depth, { bevel: Math.min(bevel * r, depth * 0.2) });
}

// a flat steel bar bent along points in space (furniture frames, handles): w wide along `across`, t thick
export function bentBar(points, { w = 0.045, t = 0.013, across = [1, 0, 0], samples = 64 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), X = new THREE.Vector3(...across).normalize(), pos = [], nor = [], idx = [];
  const F = Array.from({ length: samples + 1 }, (_, i) => { const c = curve.getPointAt(i / samples), T = curve.getTangentAt(i / samples); return { c, N: new THREE.Vector3().crossVectors(T, X).normalize() }; });
  for (const [sn, sx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const base = pos.length / 3;
    for (const f of F) for (const s of [-1, 1]) {
      const n = sn ? f.N.clone().multiplyScalar(sn) : X.clone().multiplyScalar(sx);
      const p = f.c.clone().addScaledVector(f.N, sn ? (sn * t) / 2 : (s * t) / 2).addScaledVector(X, sn ? (s * w) / 2 : (sx * w) / 2);
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z);
    }
    for (let i = 0; i < samples; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return outward(g);
}
// turn every triangle to the side its normals point to
export function outward(geo) {
  const p = geo.attributes.position, n = geo.attributes.normal, ix = geo.index.array, [a, b, c, m] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]); c.fromBufferAttribute(p, ix[i + 2]); m.fromBufferAttribute(n, ix[i]);
    if (b.sub(a).cross(c.sub(a)).dot(m) < 0) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  }
  return geo;
}

// heavy cloth hanging in soft, slightly irregular folds from (x0, z) to (x1, z)
export function curtain(x0, x1, y0, y1, z, { fold = 0.19, depth = 0.055 } = {}) {
  const W = x1 - x0, nx = Math.ceil(W / 0.02), ny = 12, pos = [], uv = [], idx = [];
  const at = (x) => depth * (Math.sin((x / fold) * TAU) + 0.33 * Math.sin((x / fold) * TAU * 2.15 + 1.1) + 0.22 * Math.sin(x * 2.3));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const v = j / ny, u = i / nx; pos.push(x0 + W * u, y0 + (y1 - y0) * v, z + at(W * u) * (0.75 + 0.35 * (1 - v))); uv.push(u * W, v * (y1 - y0)); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
