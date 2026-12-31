import { R, BROOK, ground, faceDir } from './planet.js';

// Builds one square piece of the ground (and of the water that lies on it) away from the main thread.
// A job is { id, f, i, j, n, C }: face, piece (i, j) of C x C, n x n cells.
const o = {}, d = {};
onmessage = ({ data: job }) => {
  const { id, f, i, j, n, C } = job, N = n + 3, W = n + 1, count = W * W + 4 * W;
  const P = new Float32Array(N * N * 3), H = new Float32Array(N * N), pos = new Float32Array(count * 3), nor = new Int16Array(count * 4), a = new Uint8Array(count * 4), b = new Uint8Array(count * 4);
  let lo = 1e9, hi = -1e9;
  const flow = new Int8Array(W * W * 4), depth = new Float32Array(W * W), wpos = new Float32Array(W * W * 3), info = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    faceDir(f, (i + (x - 1) / n) / C, (j + (y - 1) / n) / C, d);
    ground(d, o);
    const k = y * N + x, r = R + o.h; H[k] = o.h; P[k * 3] = d.x * r; P[k * 3 + 1] = d.y * r; P[k * 3 + 2] = d.z * r;
    if (x < 1 || y < 1 || x > W || y > W) continue;
    const v = (y - 1) * W + x - 1, B = (t) => Math.max(0, Math.min(255, Math.round(t * 255)));
    lo = Math.min(lo, o.h); hi = Math.max(hi, o.h);
    pos.set([d.x * r, d.y * r, d.z * r], v * 3);
    a.set([B(o.path), B(o.rock), B(o.pebble), B(o.dry)], v * 4); b.set([B(o.wet), B(o.grass), B(o.hollow), B((o.h + 4) / 16)], v * 4);
    wpos.set([d.x * R, d.y * R, d.z * R], v * 3); depth[v] = -o.h;
    if (o.h < 0.6) {
      const m = BROOK.near(d.x, d.y, d.z);
      if (m < 4) { const t = BROOK.tangent(BROOK.at), s = Math.max(0, 1 - m / 2.6) * 127 * Math.min(1, Math.max(0, (o.toWater > -2 ? 1 : 0.15))); flow.set([t.x * s, t.y * s, t.z * s, o.wet * 127], v * 4); } else flow[v * 4 + 3] = o.wet * 127;
    }
  }
  for (let y = 1; y <= W; y++) for (let x = 1; x <= W; x++) {
    const l = (y * N + x - 1) * 3, r = (y * N + x + 1) * 3, t = ((y - 1) * N + x) * 3, q = ((y + 1) * N + x) * 3, v = (y - 1) * W + x - 1, c = (y * N + x) * 3;
    const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[q] - P[t], by = P[q + 1] - P[t + 1], bz = P[q + 2] - P[t + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const s = (nx * P[c] + ny * P[c + 1] + nz * P[c + 2] < 0 ? -1 : 1) / Math.hypot(nx, ny, nz);
    nor.set([nx * s * 32767, ny * s * 32767, nz * s * 32767, 0], v * 4);
  }
  // a short skirt hangs from every edge and hides the seams between fine and coarse pieces
  let k = W * W;
  const drop = (v) => { const s = 1 - 0.5 / R; pos.set([pos[v * 3] * s, pos[v * 3 + 1] * s, pos[v * 3 + 2] * s], k * 3); nor.set(nor.subarray(v * 4, v * 4 + 4), k * 4); a.set(a.subarray(v * 4, v * 4 + 4), k * 4); b.set(b.subarray(v * 4, v * 4 + 4), k * 4); k++; };
  for (let x = 0; x < W; x++) drop(x); for (let x = 0; x < W; x++) drop((W - 1) * W + x); for (let y = 0; y < W; y++) drop(y * W); for (let y = 0; y < W; y++) drop(y * W + W - 1);
  const water = lo < 0.02 ? { pos: wpos, depth, flow } : null;
  postMessage({ id, pos, nor, a, b, lo, hi, water }, [pos.buffer, nor.buffer, a.buffer, b.buffer, ...(water ? [wpos.buffer, depth.buffer, flow.buffer] : [])]);
};
