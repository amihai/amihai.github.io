import * as THREE from 'three';
import { STOPS, FLIGHTS } from './stops.js';
import { clamp } from './util.js';

// A flight is a list of keys (position, direction, field of view) joined by Hermite curves that start and end at rest.
const N = 6; // x y z yaw pitch fov
const CALM = 27 * Math.PI / 180; // mean turning speed of the camera, radians per second
function track(keys, dur) {
  const n = keys.length; for (let i = 1; i < n; i++) { let d = keys[i][3] - keys[i - 1][3]; while (d > Math.PI) { keys[i][3] -= 2 * Math.PI; d -= 2 * Math.PI; } while (d < -Math.PI) { keys[i][3] += 2 * Math.PI; d += 2 * Math.PI; } }
  // seconds for each stretch: by its length, or by how far the camera has to turn, whichever asks for more
  const len = [], k = [0]; let sum = 0; for (let i = 1; i < n; i++) { const a = keys[i], b = keys[i - 1], l = Math.pow(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) + 1.5, .72); len.push(l); sum += l; }
  for (let i = 1; i < n; i++) { const a = dur * len[i - 1] / sum, w = Math.hypot(keys[i][3] - keys[i - 1][3], keys[i][4] - keys[i - 1][4]) / CALM; k.push(k[i - 1] + Math.cbrt(a ** 3 + w ** 3)); } const total = k[n - 1]; for (let i = 0; i < n; i++) k[i] /= total;
  const m = keys.map((q, i) => { const o = new Array(N).fill(0); if (i === 0 || i === n - 1) return o; const h0 = k[i] - k[i - 1], h1 = k[i + 1] - k[i]; for (let c = 0; c < N; c++) { const a = (q[c] - keys[i - 1][c]) / h0, b = (keys[i + 1][c] - q[c]) / h1; o[c] = a * b <= 0 && c === 1 ? 0 : (a * h1 + b * h0) / (h0 + h1); } return o; });
  const at = (t, out) => { t = clamp(t, 0, 1); let i = 0; while (i < n - 2 && t > k[i + 1]) i++; const h = k[i + 1] - k[i], s = (t - k[i]) / h, s2 = s * s, s3 = s2 * s, a = 2 * s3 - 3 * s2 + 1, b = s3 - 2 * s2 + s, c = -2 * s3 + 3 * s2, d = s3 - s2; for (let j = 0; j < N; j++) out[j] = a * keys[i][j] + b * h * m[i][j] + c * keys[i + 1][j] + d * h * m[i + 1][j]; return out; };
  return { at, total };
}
export function aim(p, t) { const dx = t[0] - p[0], dy = t[1] - p[1], dz = t[2] - p[2]; return [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))]; }

export class Route {
  constructor(T, rope) {
    this.T = T; const key = (x, y, z, a, b, c, f) => { const p = [x, T.ground(x, z) + y, z], t = [a, T.ground(a, c) + b, c], [yaw, pitch] = aim(p, t); return [...p, yaw, pitch, f]; };
    for (const s of STOPS) if (s.lane) { const a = rope.at(s.lane), b = rope.at(s.lane + 13); s.p = [a.x, 1.6, a.z]; s.t = [b.x, 3.3, b.z]; }
    this.stops = STOPS.map((s) => ({ ...s, key: key(...s.p, ...s.t, s.fov) }));
    this.legs = FLIGHTS.map((f, i) => { const K = [this.stops[i].key.slice()]; let fv = STOPS[i].fov; const lane = (s0, s1, d) => { for (let s = s0; s <= s1; s += d) { const a = rope.at(Math.min(s, rope.len - .5)), b = rope.at(Math.min(s + 7, rope.len - .1)), over = Math.max(0, s - rope.len + .5); K.push(key(a.x + a.dx * over, 1.62, a.z + a.dz * over, b.x + b.dx * (over + 2), 2.3, b.z + b.dz * (over + 2), 62)); } }; if (f.rope === 'out') lane(STOPS[i].lane + 7, 89, 8.5); for (const v of f.via) { fv = v[6] ?? fv; K.push(key(...v.slice(0, 6), fv)); } if (f.rope === 'in') lane(.6, STOPS[i + 1].lane - 4, 7.5); K.push(this.stops[i + 1].key.slice()); const tr = track(K, f.dur); return { dur: tr.total, eval: tr.at, keys: K }; });
  }
}
// put a key on the camera
const E = new THREE.Euler(0, 0, 0, 'YXZ');
export function place(camera, k, { yaw = 0, pitch = 0 } = {}) { camera.position.set(k[0], k[1], k[2]); E.set(clamp(k[4] + pitch, -1.5, 1.5), k[3] + yaw, 0); camera.quaternion.setFromEuler(E); camera.fov = k[5]; }
