import * as THREE from 'three';
import { box, common, cut, grow, half, slab, trace } from './form.js';
import { stone } from './finish.js';

// What the watches stand on. Everything rests on something: the strap goes round a cuff and lies in the hollow of a block of stone
const { hypot, max, min } = Math;
const inLoop = (L) => (x, y) => { let d = 1e9, c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const [ax, ay] = L[i], [bx, by] = L[j], ex = bx - ax, ey = by - ay, h = min(1, max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey))); d = min(d, hypot(x - ax - ex * h, y - ay - ey * h)); if (ay > y !== by > y && x < (ex * (y - ay)) / ey + ax) c = !c; } return c ? -d : d; };
// (z, y) seen from the side -> a slab of width w across x
const across = (g, w) => { const m = new THREE.Matrix4().set(0, 0, 1, -w / 2, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1); for (const k in g) g[k]?.applyMatrix4(m); for (const k in g) if (g[k]) { const ix = g[k].index.array; for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]]; } return g; };

let shared = null;
export function stand(straps) {                                             // straps: { A, B } of the watch, to follow their inside
  if (!shared) {
    const line = [...Array.from({ length: 60 }, (_, i) => straps.B.at((i / 59) * (straps.B.L - 26))), ...Array.from({ length: 50 }, (_, i) => straps.A.at(((49 - i) / 49) * straps.A.L))].map((f) => [f.z, f.y]), inside = inLoop(line);
    const core = common(5, grow(inside, -2.7), half(1, 0, -7.1)), cuff = across(slab(trace(cut(0, core, grow(core, -1.5)), [-48, -32, 0, 32], 0.4), 0, 14, { bevel: 0.35, foot: 0.35 }), 14);
    shared = { cuff, line };
  }
  return shared;
}
export function block(line, tilt, low) {                                    // the stone under a watch that leans back by `tilt`; its top edge stays level
  const c = Math.cos(tilt), s = Math.sin(tilt), L = line.map(([z, y]) => [z * c - y * s, z * s + y * c]), f = cut(0.5, box(-17, low - 0.6, 50, 10.4, 1.6), grow(inLoop(L), 2.45));
  return across(slab(trace(f, [-46, low - 8, 12, low + 12], 0.35), 0, 33, { bevel: 0.6, foot: 0.6, crease: 0.5 }), 33);
}
export const stoneMaterial = () => stone();
