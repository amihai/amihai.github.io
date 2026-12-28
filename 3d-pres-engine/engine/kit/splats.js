import * as THREE from 'three';

// Real things and real places, captured instead of modelled: 3D Gaussian splats (.spz .ply .sog .splat .rad), from a phone scan
// (Scaniverse, Polycam, Luma), from photos or a video, or generated from a text or an image (World Labs Marble). Nothing built in
// code looks as real. They are drawn by Spark (sparkjs.dev, MIT), which is loaded only when a deck uses it. Add to the import map:
//   "@sparkjsdev/spark": "https://cdn.jsdelivr.net/npm/@sparkjsdev/spark@2.5.0/dist/spark.module.js"      (or a local copy)
//
//   const dish = await splat(ctx, 'assets/splats/dish.spz', { size: 0.3, at: [0, 0.75, 0] });     // a thing on a table
//   const town = await splat(ctx, 'assets/splats/town.spz', { scale: 1, proxy: false });          // a whole place
//
// What to know: their light is baked in, so match the sun of the scene to the one in the capture; clean them first in SuperSplat
// (superspl.at/editor: cut the floaters, the ground around the object); up to 1-2 million on phones, 1-5 million on computers.
// A splat leaves neither shadow nor depth. `proxy` adds both: invisible blocks where the splats are dense.
// writes depth, keeps the colour, and sets alpha to 0: the pipeline then adds no ambient occlusion of its own there
const proxyMaterial = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor });

export async function splat(ctx, url, { size = null, height = null, scale = 1, at = [0, 0, 0], yaw = 0, flip = true, proxy = true, cells = 42, ...options } = {}) {
  const { SparkRenderer, SplatMesh } = await import('@sparkjsdev/spark');
  if (!ctx.scene.userData.spark) { const s = new SparkRenderer({ renderer: ctx.renderer, encodeLinear: true }); ctx.scene.add(s); ctx.scene.userData.spark = s; }
  const mesh = new SplatMesh({ url, ...options }), group = new THREE.Group();
  await mesh.initialized;
  if (flip) mesh.quaternion.set(1, 0, 0, 0);                    // most captures have y pointing down
  mesh.updateMatrix();
  // the solid part: opaque splats only, without the last percent of strays on every side
  const P = [];
  mesh.forEachSplat((i, c, s, q, opacity) => { if (opacity > 0.5) P.push(c.clone().applyMatrix4(mesh.matrix)); });
  const cut = (k) => { const v = P.map((p) => p[k]).sort((a, b) => a - b), n = v.length; return [v[Math.floor(n * 0.01)], v[Math.floor(n * 0.99)]]; };
  const [X, Y, Z] = ['x', 'y', 'z'].map(cut), k = height ? height / (Y[1] - Y[0]) : size ? size / Math.max(X[1] - X[0], Z[1] - Z[0]) : scale;
  const centre = size || height ? new THREE.Vector3((X[0] + X[1]) / 2, Y[0], (Z[0] + Z[1]) / 2) : new THREE.Vector3();
  mesh.position.sub(centre);
  group.add(mesh);
  if (proxy) {
    const step = Math.max(X[1] - X[0], Y[1] - Y[0], Z[1] - Z[0]) / cells, count = new Map();
    for (const p of P) { if (p.x < X[0] || p.x > X[1] || p.y < Y[0] || p.y > Y[1] || p.z < Z[0] || p.z > Z[1]) continue; const id = `${Math.floor(p.x / step)},${Math.floor(p.y / step)},${Math.floor(p.z / step)}`; count.set(id, (count.get(id) || 0) + 1); }
    const busy = [...count].filter(([, n]) => n > 2), blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(step, step, step), proxyMaterial(), Math.max(1, busy.length)), M = new THREE.Matrix4();
    busy.forEach(([id], i) => { const [a, b, c] = id.split(',').map(Number); blocks.setMatrixAt(i, M.makeTranslation((a + 0.5) * step - centre.x, (b + 0.5) * step - centre.y, (c + 0.5) * step - centre.z)); });
    blocks.count = busy.length; blocks.castShadow = true; blocks.renderOrder = 1000; blocks.material.userData.noAP = true;      // drawn last: it only adds depth
    blocks.computeBoundingSphere();
    group.add(blocks);
  }
  group.scale.setScalar(k); group.position.set(...at); group.rotation.y = yaw;
  ctx.scene.add(group);
  return group;
}

// Heights to walk on, from the collider mesh that comes with a generated or scanned place: read once from above on a grid.
//   const ground = groundFromMesh(await A.model('town_collider'), { x0: -20, x1: 20, z0: -20, z1: 20 });   new Walkable({ ground })
export function groundFromMesh(root, { x0, x1, z0, z1 }, { step = 0.25, from = 2.2, fallback = 0 } = {}) {
  root.updateMatrixWorld(true);
  const nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1, h = new Float32Array(nx * nz).fill(fallback), ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  // start just above head height, so that roofs and tree tops are not taken for ground
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { ray.set(new THREE.Vector3(x0 + i * step, from, z0 + j * step), down); const hit = ray.intersectObject(root, true)[0]; if (hit) h[j * nx + i] = hit.point.y; }
  const at = (i, j) => h[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  return (x, z) => { const u = (x - x0) / step, v = (z - z0) / step, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
}
