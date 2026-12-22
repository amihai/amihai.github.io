import * as THREE from 'three';
import { L } from './geo.js';
import { addRoof } from './city.js';
import { side, traceryWindow, buttress, pinnacle, niche, parapet, cornice, finial, ringFlat, STONE } from './arch.js';
import { TAU } from './util.js';

const T3 = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
export const BLACK_CHURCH = { x: -84.76, z: 143.47, a: Math.atan2(-.312, .950), pad: [[-92, 129], [-82, 160], [-28, 143], [-3, 126], [-4, 112], [-16, 107], [-42, 111], [-80, 125]] };
export const COUNCIL = { x: -5.1, z: -28.3, a: Math.atan2(-.406, .914), pad: [[-10, -21], [2, -3], [8, 3], [33, -9], [18, -42], [-8, -31]] };

// ---------------------------------------------------------------- Biserica Neagră
// Local frame: x along the nave from the west front towards the choir, z towards the south; eaves 21.5 m, ridge 42 m,
// tower 65.6 m. The outline follows the footprint in OpenStreetMap.
export function blackChurch(b, y0, clocks) {
  const F = .92, E = 21.4, H = 12.85, X = 51.3, zc = .43, R = 8.65; b.push(BLACK_CHURCH.x, y0, BLACK_CHURCH.z, BLACK_CHURCH.a); b.set({ flood: F, seed: .37, ao: 1 });
  const S = () => b.mat(L.ASHLAR, STONE, 0, F), ledge = (l, y, d = .26) => { b.mat(L.ASHLAR, STONE, 1, F); b.quad([0, y, d], [l, y, d], [l, y + .34, 0], [0, y + .34, 0]); b.mat(L.ASHLAR, STONE, 0, F); b.quad([0, y - .16, 0], [l, y - .16, 0], [l, y, d], [0, y, d], { ao0: 90, ao1: 200 }); };
  const foot = (l) => { S(); b.quad([0, -1.5, .34], [l, -1.5, .34], [l, 1.1, .34], [0, 1.1, .34]); b.mat(L.ASHLAR, STONE, 1, F); b.quad([0, 1.1, .34], [l, 1.1, .34], [l, 1.5, 0], [0, 1.5, 0]); };
  const eaves = (l, up = 1.35) => { S(); b.box(0, E - .55, 0, l, E - .25, .22, { skip: 'z' }); b.box(0, E - .25, 0, l, E, .42, { skip: 'z' }); b.push(0, 0, .30); parapet(b, l, E, up); b.pop(); };
  const NB = [[2.5, -1], [2.5, 1.0], [2.2, 1.6], [2.2, 8.2], [1.55, 9.3], [1.55, 14.6], [.9, 15.8], [.9, 19.2], [.05, 20.6]], CB = [[2.35, -1], [2.35, 1.1], [2.05, 1.7], [2.05, 7.2], [1.5, 8.2], [1.5, 13.6], [1.0, 14.6], [1.0, 19.6], [.55, 20.6], [.55, 21.6]];
  // nave, one side: bays of 6.85 m between buttresses; `porch` marks the bay with the portal
  const nave = (l, from, to, porch, flip) => {
    const n = 6, q = (to - from) / n, holes = [], tw = flip ? l - 5.1 : 5.1; b.set({ flood: F });
    for (const [y, t, w] of [[3.4, 6.6, 1.25], [9.4, 13.7, 1.35], [14.7, 19.0, 1.35]]) holes.push(traceryWindow(b, tw, y, t, w, { lights: 2, depth: .75, order: .32, flood: F * .6 }));
    for (let i = 0; i < n; i++) { const c = from + q * (i + .5), p = i === porch; holes.push(traceryWindow(b, c, p ? 11.4 : 8.7, 19.3, 2.5, { lights: 3, depth: .75, order: .38, flood: F * .6 })); if (!p && i % 2 === (flip ? 0 : 1)) holes.push(traceryWindow(b, c, 3.1, 6.2, 1.15, { lights: 1, depth: .6, order: .2, flood: F * .6 })); }
    // panel() wants columns: split wall at 7.5 m
    S(); b.panel(0, l, -1.5, 7.5, holes.filter((h) => h.y1 < 7.5)); b.panel(0, l, 7.5, E, holes.filter((h) => h.y1 > 7.5)); ledge(l, 7.35); foot(l); eaves(l);
    for (let i = 0; i <= n; i++) { b.set({ flood: F }); buttress(b, from + q * i, 1.45, NB); if (i % n) { b.mat(L.ASHLAR, STONE, .6, F); b.lathe(from + q * i, .9, [[.55, 20.2], [.55, 21.5], [.1, 23.6]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + TAU, flat: true }); } }
    const c = from + q * (porch + .5); gothicPorch(b, c, F);
  };
  side(b, [0, H], [X, H], 0, (l) => nave(l, 10.2, 51.3, 2, false));
  side(b, [X, -H], [0, -H], 0, (l) => nave(l, 0, 41.1, 3, true));
  // choir and its five-sided apse
  const choir = (l, sac) => { const n = 3, q = l / n, holes = []; for (let i = 0; i < n; i++) if (!(sac && i === n - 1)) holes.push(traceryWindow(b, q * (i + .5), 6.9, 19.5, 2.2, { lights: 2, depth: .7, order: .36, flood: F * .6 })); S(); b.panel(0, l, -1.5, E, holes); ledge(l, 5.7); foot(l); eaves(l, 1.4); for (let i = 1; i < n; i++) corner(q * i); };
  const corner = (x, st = true) => { b.set({ flood: F }); buttress(b, x, 1.25, CB); pinnacle(b, x, 21.4, .95, .82, 5.4); if (st) niche(b, x, 9.2, 1.86); };
  side(b, [X, zc + R], [X + 22, zc + R], 0, (l) => choir(l, false)); side(b, [X + 22, zc - R], [X, zc - R], 0, (l) => choir(l, true));
  const A = [-90, -54, -18, 18, 54, 90].map((d) => [X + 22 + R * Math.cos(d * TAU / 360), zc - R * Math.sin(d * TAU / 360)]);
  for (let k = 0; k < 5; k++) side(b, A[k], A[k + 1], 0, (l) => { const w = traceryWindow(b, l / 2, 6.9, 19.5, 2.15, { lights: 2, depth: .7, order: .36, flood: F * .6 }); S(); b.panel(0, l, -1.5, E, [w]); ledge(l, 5.7); foot(l); eaves(l, 1.4); });
  A.forEach((p, k) => { const d = [-90, -54, -18, 18, 54, 90][k] * TAU / 360; const a = Math.atan2(-Math.sin(d), Math.cos(d)); b.push(p[0], 0, p[1], a - Math.PI / 2); corner(0); b.pop(); });
  // steps where the nave is wider than the choir
  for (const [p, q] of [[[X, H], [X, zc + R]], [[X, zc - R], [X, -H]]]) side(b, p, q, 0, (l) => { S(); b.quad([0, -1.5, 0], [l, -1.5, 0], [l, E, 0], [0, E, 0]); eaves(l); });
  // west front: north tower base, portal, south tower
  side(b, [0, -H], [0, H], 0, (l) => {
    const holes = []; for (const c of [4.6, 20.9]) { holes.push(traceryWindow(b, c, 3.4, 6.6, 1.25, { lights: 2, depth: .7, order: .3, flood: F * .6 })); holes.push(traceryWindow(b, c, 9.4, 13.7, 1.35, { lights: 2, depth: .8, order: .34, flood: F * .6 }), traceryWindow(b, c, 14.7, 19.0, 1.35, { lights: 2, depth: .8, order: .34, flood: F * .6 })); }
    const big = traceryWindow(b, 12.8, 12.2, 19.6, 2.5, { lights: 3, depth: .8, order: .4, flood: F * .6 }), arch = { x0: 10.35, x1: 15.25, y0: .2, y1: 11.2, arch: 1.5, depth: 1.5 };
    S(); b.panel(0, l, -1.5, 7.5, [holes[0], { x0: 10.35, x1: 15.25, y0: .2, y1: 7.5, depth: 1.5 }, holes[3]]);
    b.panel(0, 10.35, 7.5, E, [holes[1], holes[2]]); b.panel(15.25, l, 7.5, E, [holes[4], holes[5]]); b.panel(10.35, 15.25, 7.5, 11.25, [{ ...arch, y0: 7.5, open: true }]); b.panel(10.35, 15.25, 11.25, E, [big]);
    for (const [x0, x1] of [[0, 10.0], [15.6, l]]) { b.push(x0, 0, 0); ledge(x1 - x0, 7.35); b.pop(); } foot(9.6); b.push(16, 0, 0); foot(l - 16); b.pop(); b.push(0, 0, 0); eaves(15.6); b.pop();
    westPortal(b, 12.8, F); for (const x of [.95, 9.35, 16.25, 24.75]) { b.set({ flood: F }); buttress(b, x, 1.7, [[2.7, -1], [2.7, 1.1], [2.35, 1.7], [2.35, 8.4], [1.7, 9.6], [1.7, 15.2], [.95, 16.6], [.95, 20.2], [.1, 21.6]]); b.mat(L.ASHLAR, STONE, .6, F); b.lathe(x, .5, [[.62, 20.4], [.62, 22.6], [.08, 24.6]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + TAU, flat: true }); }
  });
  // the south-west tower above the eaves
  const tz0 = 2.65, tz1 = H, tx1 = 10.2, TT = 44, ring = [[0, tz1], [tx1, tz1], [tx1, tz0], [0, tz0]];
  ring.forEach((p, k) => side(b, p, ring[(k + 1) % 4], 0, (l) => {
    const f = F * .95; b.set({ flood: f }); const w = traceryWindow(b, l / 2, 31.8, 41.6, 1.15, { lights: 2, depth: .8, order: .3, glow: 0, flood: f * .7 }); b.mat(L.ASHLAR, STONE, 0, f); b.panel(0, l, 7.5 + (k === 1 || k === 2 ? 14 : 13.8), TT, [w]);
    b.box(-.12, 30.2, 0, l + .12, 30.5, .24, { skip: 'z', top: 1 }); b.box(-.1, 22.9, 0, l + .1, 23.2, .2, { skip: 'z', top: 1 }); for (let i = 0; i < 13; i++) b.box(l * (i + .5) / 13 - .16, 42.9, 0, l * (i + .5) / 13 + .16, 43.6, .28, { skip: 'z' }); b.box(-.35, 43.6, 0, l + .35, TT + .05, .38, { skip: 'z', top: 1 });
    if (k === 0 || k === 3) { b.mat(L.ASHLAR, '#fff', .3, f); b.box(l / 2 - 2.55, 23.9, 0, l / 2 + 2.55, 29.4, .16, { skip: 'z' }); clocks.push({ kind: 'neagra', m: b.M.clone().multiply(T3(l / 2, 26.65, .19)), size: 5.0 }); }
  }));
  // tower roof: tiled skirt, wooden watchmen's gallery, tiled spire, copper needle
  b.push(tx1 / 2, 0, (tz0 + tz1) / 2); const q4 = { a0: Math.PI / 4, a1: Math.PI / 4 + TAU, flat: true }, q8 = { a0: Math.PI / 8, a1: Math.PI / 8 + TAU, flat: true }, r2 = Math.SQRT2;
  b.mat(L.ROOF, '#d9b0a0', .55, .35); b.lathe(0, 0, [[5.85 * r2, TT - .1], [5.0 * r2, 46.2], [3.55 * r2, 50.2]], 4, q4); b.mat(L.WOOD, '#5a4a40', 0, .3); b.lathe(0, 0, [[5.75 * r2, TT - .3], [5.85 * r2, TT - .1]], 4, q4);
  for (let k = 0; k < 4; k++) { b.push(0, 0, 0, k * Math.PI / 2); for (const x of [-1.7, 1.7]) { b.mat(L.WOOD, '#6b5244', .8, .2); b.box(x - .5, 47.0, 3.2, x + .5, 47.9, 4.95, { top: 1 }); b.mat(L.METAL, '#1a1714', 0, 0); b.quad([x - .34, 47.15, 4.96], [x + .34, 47.15, 4.96], [x + .34, 47.75, 4.96], [x - .34, 47.75, 4.96]); } b.pop(); }
  b.mat(L.WOOD, '#54453b', .3, .3); b.lathe(0, 0, [[4.05, 50.0], [4.3, 50.5], [4.3, 51.5], [4.1, 51.5]], 8, q8); b.mat(L.METAL, '#120f0d', 0, 0); b.lathe(0, 0, [[3.0, 50.5], [3.0, 53.8]], 8, q8);
  for (let k = 0; k < 16; k++) { const a = Math.PI / 8 + k * TAU / 16, r = k % 2 ? 4.0 * Math.cos(Math.PI / 8) : 4.1; b.mat(L.WOOD, '#54453b', 0, .3); b.push(Math.cos(a) * r, 0, -Math.sin(a) * r, -a); b.cbox(0, 51.5, 0, .22, 2.0, .24); b.pop(); } b.lathe(0, 0, [[4.15, 53.0], [4.45, 53.5]], 8, q8);
  b.mat(L.ROOF, '#e2b39f', .5, .35); b.lathe(0, 0, [[4.85, 53.4], [3.6, 54.7], [2.5, 56.8], [1.35, 59.7]], 8, q8); b.mat(L.METAL, '#5d6f66', .3, .3); b.lathe(0, 0, [[1.55, 59.5], [1.25, 60.3], [.5, 62.0], [.08, 64.2]], 8, q8); finial(b, 0, 63.9, 0, { h: 1.9, r: .2 }); b.pop();
  // roofs: nave 42 m, its western lean-to, choir 38.6 m
  const roof = { layer: L.ROOF, color: '#dcb8a8', snow: .60, trim: '#6b5a4c', lip: false, thick: .3 }, gable = () => b.mat(L.ROOF, '#d8a896', .25, .30); b.set({ flood: .30 });
  addRoof(b, [[9.6, 12.0], [X, 12.0], [X, -12.0], [9.6, -12.0]], [1.70, 4.6, 1.70, 0], [0, 0, 0, 0], [0, 0, 0, 0], E + .3, { ...roof, wall: gable });
  addRoof(b, [[.6, 2.6], [9.8, 2.6], [9.8, -12.0], [.6, -12.0]], [0, 0, 1.70, 1.02], [0, 0, 0, 0], [0, 0, 0, 0], E + .3, { ...roof, wall: () => S() });
  addRoof(b, [[44, zc + 7.9], [X + 22, zc + 7.9], ...A.slice(1, 5).map(([x, z]) => [X + 22 + (x - X - 22) * .915, zc + (z - zc) * .915]), [X + 22, zc - 7.9], [44, zc - 7.9]], [2.12, 2.12, 2.12, 2.12, 2.12, 2.12, 2.12, 0], Array(8).fill(0), Array(8).fill(0), E + .3, { ...roof });
  for (const [x, y] of [[9.9, 41.8], [X - 1.5, 41.6], [X + 21.5, 38.3]]) finial(b, x, y, x > X ? zc : 0, { h: 3.4, r: .24 });
  // sacristy on the north side of the choir
  b.push(X + 1, 0, zc - R); b.set({ flood: F * .8 }); S(); b.prism([[0, 0], [11, 0], [11, -6.2], [0, -6.2]], -1.5, 7.6, { cap: false }); addRoof(b, [[0, 0], [11, 0], [11, -6.2], [0, -6.2]], [0, 1.4, 1.05, 1.4], [0, 0, 0, 0], [0, .3, .4, .3], 7.6, { ...roof, snow: .85, wall: S }); b.pop();
  b.pop();
}
function gothicPorch(b, x, F) {
  b.push(x, 0, 0); b.set({ flood: F }); const w = 2.7, d = 3.4, h = 5.4; b.mat(L.ASHLAR, STONE, 0, F); const o = { x0: -1.5, x1: 1.5, y0: .1, y1: 4.9, arch: 'pointed', depth: .9 };
  b.push(0, 0, d); b.panel(-w, w, -1, h, [o]); ringFlat(b, 0, 5.2, .32, .1, .06, 10); b.poly([[-w, h, 0], [w, h, 0], [0, h + 2.5, 0]]); b.pop(); for (const s of [-1, 1]) s < 0 ? b.quad([-w, -1, 0], [-w, -1, d], [-w, h, d], [-w, h, 0]) : b.quad([w, -1, d], [w, -1, 0], [w, h, 0], [w, h, d]);
  b.mat(L.ROOF, '#d9b0a0', .85, .3); b.quad([-w - .35, h - .3, d + .3], [0, h + 2.65, d + .3], [0, h + 2.65, -.1], [-w - .35, h - .3, -.1]); b.quad([0, h + 2.65, d + .3], [w + .35, h - .3, d + .3], [w + .35, h - .3, -.1], [0, h + 2.65, -.1]);
  b.mat(L.WOOD, '#6a4a34', 0, F * .5); b.quad([-1.5, .1, d - .85], [1.5, .1, d - .85], [1.5, 4.9, d - .85], [-1.5, 4.9, d - .85]); b.mat(L.ASHLAR, STONE, 1, F); b.box(-w, -.6, d, w, .1, d + 1.2, { top: 1 }); b.pop();
}
function westPortal(b, x, F) {
  b.push(x, 0, -1.5); b.set({ flood: F * .75 }); const o = { x0: -1.35, x1: 1.35, y0: .2, y1: 4.7, arch: 'pointed', depth: .8 }; b.mat(L.ASHLAR, '#e6ddd0', 0, F * .7); b.panel(-2.5, 2.5, -.5, 11.3, [o]);
  for (let k = 0; k < 4; k++) { const r = 1.55 + k * .24; ringFlat(b, 0, 2.2, r + .75, .11, .10 + k * .16, 12, 0, Math.PI); for (const s of [-1, 1]) { b.push(0, 0, 0); b.cyl(s * (r + .02), .16 + k * .22, .085, 0, 2.9, 6, { cap: false }); b.pop(); } }
  // ogee gable with crockets and a finial, blind tracery behind it
  const og = []; for (let i = 0; i <= 8; i++) { const t = i / 8; og.push([2.1 * (1 - t) * (1 - .35 * Math.sin(t * Math.PI)), 4.2 + 3.7 * Math.pow(t, 1.5)]); } for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { const p = og[i], q = og[i + 1]; b.bar([s * p[0], p[1], .62], [s * q[0], q[1], .62], .17, .24); b.cbox(s * (p[0] + .16), p[1] + .05, .66, .2, .22, .18, {}); } b.cbox(0, 7.8, .62, .3, .9, .3); b.cbox(0, 8.3, .62, .7, .22, .3);
  for (let i = 0; i < 9; i++) { const px = -2.1 + i * .525; b.box(px - .05, 6.2, 0, px + .05, 10.3, .14, { skip: 'z' }); if (i < 8) ringFlat(b, px + .262, 10.3, .27, .08, .13, 6, 0, Math.PI, false); }
  b.mat(L.WOOD, '#54392a', 0, F * .4); b.quad([-1.35, .2, -.7], [1.35, .2, -.7], [1.35, 4.7, -.7], [-1.35, 4.7, -.7]); b.mat(L.METAL, '#2a2622', 0, .1); for (const y of [1.1, 2.4, 3.4]) b.box(-1.3, y, -.7, 1.3, y + .09, -.65, { skip: 'z' }); b.box(-.03, .2, -.7, .03, 4.6, -.64, { skip: 'z' }); b.mat(L.ASHLAR, STONE, 1, F); b.box(-3, -.6, 1.4, 3, .2, 3.0); b.pop();
}

// ---------------------------------------------------------------- Casa Sfatului
// Local frame: x from the loggia (west) to the tower (east), z towards the south. Body 23.7 x 30.1 m, tower 58 m.
const OCHRE = '#ecc79a', OCHRE2 = '#f0d2aa', WHITE = '#efe7d6';
export function councilHouse(b, y0, clocks) {
  const F = .85, W = 23.7, D = 30.07, E = 9.2; b.push(COUNCIL.x, y0, COUNCIL.z, COUNCIL.a); b.set({ flood: F, seed: .21, ao: 1 }); const P = (c = OCHRE) => b.mat(L.PLASTER, c, 0, F);
  const win = (x, y, w, h, o = {}) => councilWindow(b, x, y, w, h, F, o), foot = (l) => { b.mat(L.PLASTER, '#b3a48c', 0, F); b.box(0, -1.2, 0, l, .7, .10, { skip: 'zy', top: .6 }); }, band = (l, y) => { b.mat(L.PLASTER, WHITE, .5, F); b.box(0, y, 0, l, y + .22, .10, { skip: 'z', top: 1 }); };
  const facade = (l, xs, { arched = [] } = {}) => { const h = []; xs.forEach((x, i) => { h.push(win(x, 1.55, 1.15, 1.75, { arch: .28 }), win(x, 5.35, 1.15, 1.95, { arch: arched.includes(i) ? .5 : 0 })); }); P(); b.panel(0, l, -1.2, E, h, { depth: .32, reveal: { color: WHITE } }); foot(l); b.push(0, 0, 0); cornice(b, [[0, 0], [l, 0]], E - .55, { out: .42, h: .55, color: WHITE }); b.pop(); };
  side(b, [0, D], [W, D], 0, (l) => facade(l, [2.2, 5.4, 8.6, 11.85, 15.1, 18.3, 21.5], { arched: [3] }));                                // south
  side(b, [W, 0], [0, 0], 0, (l) => facade(l, [2.2, 5.4, 8.6, 11.85, 15.1, 18.3, 21.5]));                                          // north
  side(b, [W, D], [W, 0], 0, (l) => { b.push(0, 0, 0); facadePart(b, 0, 7.4, [2.0, 5.2], win, P, foot, E, F); facadePart(b, 17.4, l, [20.4, 23.6, 27.0], win, P, foot, E, F); b.pop(); });
  side(b, [0, 0], [0, D], 0, (l) => { facadePart(b, 0, 7.9, [2.0, 5.4], win, P, foot, E, F); facadePart(b, 22.5, l, [25.2, 28.2], win, P, foot, E, F); band(0, 0); b.mat(L.METAL, '#2a2622', 0, .4); void l; });
  // "1420" in iron numerals to the right of the loggia
  side(b, [0, 0], [0, D], 0, () => { b.mat(L.METAL, '#29241f', 0, .5); const y = 7.85, dg = { 1: [[.18, 0, .08, .55]], 4: [[0, .22, .08, .33], [.28, 0, .08, .55], [0, .18, .36, .07]], 2: [[0, .48, .32, .07], [.26, .26, .08, .28], [0, .24, .32, .07], [0, 0, .08, .28], [0, 0, .34, .07]], 0: [[0, 0, .08, .55], [.26, 0, .08, .55], [0, 0, .32, .07], [0, .48, .32, .07]] }; [1, 4, 2, 0].forEach((d, i) => dg[d].forEach(([px, py, w, h]) => b.box(26 + i * .5 + px, y + py, 0, 26 + i * .5 + px + w, y + py + h, .06, { skip: 'z' }))); });
  // mansard: steep tiled slope with dormers, then a flatter one
  const ring = [[0, D], [W, D], [W, 0], [0, 0]], ins = 3.4, up = [[ins, D - ins], [W - ins, D - ins], [W - ins, ins], [ins, ins]], y1 = 14.0; b.mat(L.ROOF, '#f3cdbb', .52, .35); const ov = .55, ro = [[-ov, D + ov], [W + ov, D + ov], [W + ov, -ov], [-ov, -ov]];
  for (let k = 0; k < 4; k++) { const j = (k + 1) % 4, a = ro[k], c = ro[j], mA = [(a[0] * .55 + up[k][0] * .45), (a[1] * .55 + up[k][1] * .45)], mC = [(c[0] * .55 + up[j][0] * .45), (c[1] * .55 + up[j][1] * .45)]; b.quad([a[0], E - .1, a[1]], [c[0], E - .1, c[1]], [mC[0], 11.0, mC[1]], [mA[0], 11.0, mA[1]]); b.quad([mA[0], 11.0, mA[1]], [mC[0], 11.0, mC[1]], [up[j][0], y1, up[j][1]], [up[k][0], y1, up[k][1]]); b.mat(L.WOOD, '#6a5040', 0, .4); b.quad([a[0], E - .35, a[1]], [c[0], E - .35, c[1]], [c[0], E - .1, c[1]], [a[0], E - .1, a[1]]); b.mat(L.ROOF, '#f3cdbb', .52, .35); }
  b.mat(L.PLASTER, WHITE, .6, .5); b.sweep([[up[0][0], up[0][1]], [up[1][0], up[1][1]], [up[2][0], up[2][1]], [up[3][0], up[3][1]]], [[.1, y1 - .1], [.25, y1 + .1], [.0, y1 + .15]], { closed: true }); addRoof(b, up, [.55, .55, .55, .55], [0, 0, 0, 0], [.1, .1, .1, .1], y1 + .1, { color: '#f3cdbb', snow: .82, lip: false }); void ring;
  const dorm = (x, z, a) => { b.push(x, 0, z, a); b.set({ seed: Math.abs(x * .13 + z * .29) % 1 }); b.mat(L.PLASTER, OCHRE2, 0, F * .6); b.poly([[-.55, 10.1, 0], [.55, 10.1, 0], [.55, 11.75, 0], [0, 12.25, 0], [-.55, 11.75, 0]]); b.quad([-.55, 10.1, -2.4], [-.55, 10.1, 0], [-.55, 11.75, 0], [-.55, 11.75, -2.4]); b.quad([.55, 10.1, 0], [.55, 10.1, -2.4], [.55, 11.75, -2.4], [.55, 11.75, 0]); b.mat(L.ROOF, '#f3cdbb', .85, .3); b.quad([-.72, 11.6, .15], [0, 12.35, .15], [0, 12.35, -2.6], [-.72, 11.6, -2.6]); b.quad([0, 12.35, .15], [.72, 11.6, .15], [.72, 11.6, -2.6], [0, 12.35, -2.6]); b.mat(L.PLASTER, WHITE, 0, F * .6); b.box(-.42, 10.25, 0, .42, 11.6, .06, { skip: 'z' }); b.mat(L.GLASS, '#fff', 0, 0); b.quad([-.32, 10.35, .07], [.32, 10.35, .07], [.32, 11.5, .07], [-.32, 11.5, .07]); b.mat(L.PLASTER, WHITE, 0, F * .6); b.box(-.03, 10.35, .07, .03, 11.5, .1, { skip: 'z' }); b.box(-.32, 11.0, .07, .32, 11.05, .1, { skip: 'z' }); b.pop(); };
  for (const x of [4.2, 5.8, 8.6, 10.2, 13.2, 14.8, 17.8, 19.4]) { dorm(x, D - 1.0, 0); dorm(W - x, 1.0, Math.PI); } for (const z of [25.0, 26.6]) dorm(1.0, z, Math.PI / 2);
  for (const [x, z, h] of [[6, 8, 3.4], [6.5, 22.5, 4.2], [12, 6, 3], [12.5, 24.8, 3.6], [18, 26, 2.6]]) { b.mat(L.PLASTER, OCHRE2, .1, .35); b.cbox(x, 14, z, 1.0, 1.4 + h, .7, { skip: 'y' }); b.cbox(x, 15.4 + h, z, 1.2, .2, .9); b.mat(L.SNOW, '#fff', 1, 0); b.cbox(x, 15.6 + h, z, 1.15, .14, .85); }
  loggia(b, F); tower(b, F, clocks, win); b.pop();
}
function facadePart(b, x0, x1, xs, win, P, foot, E, F) { const h = []; for (const x of xs) h.push(win(x, 1.55, 1.15, 1.75, { arch: .28 }), win(x, 5.35, 1.15, 1.95, {})); P(); b.panel(x0, x1, -1.2, E, h, { depth: .32, reveal: { color: WHITE } }); b.push(x0, 0, 0); foot(x1 - x0); cornice(b, [[0, 0], [x1 - x0, 0]], E - .55, { out: .42, h: .55, color: WHITE }); b.pop(); void F; }
// dark sashes with an iron lattice, thin stone frame
function councilWindow(b, x, y, w, h, F, { arch = 0 } = {}) {
  const o = { x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, arch: arch || undefined, depth: .32 }; b.set({ seed: (x * .377 + y * .213) % 1 }); b.mat(L.GLASS, '#fff', 0, 0); const i0 = b.n; b.fill(o, -.24, { u0: -o.x0 }); for (let i = i0; i < b.n; i++) b.uv[i * 2 + 1] -= y;
  b.mat(L.WOOD, '#5d4a3e', 0, F * .6); const z0 = -.24, z1 = -.17, t = .06; b.box(o.x0, y, z0, o.x0 + t, o.y1 - arch * .6, z1, { skip: 'z' }); b.box(o.x1 - t, y, z0, o.x1, o.y1 - arch * .6, z1, { skip: 'z' }); b.box(o.x0, y, z0, o.x1, y + t, z1, { skip: 'z' }); if (!arch) b.box(o.x0, o.y1 - t, z0, o.x1, o.y1, z1, { skip: 'z' }); b.box(x - .03, y, z0, x + .03, o.y1, z1, { skip: 'z' }); b.box(o.x0, y + h * .62, z0, o.x1, y + h * .62 + .06, z1, { skip: 'z' });
  b.mat(L.METAL, '#26231f', 0, F * .4); for (let k = 1; k < 6; k++) b.box(o.x0 + w * k / 6 - .012, y, -.08, o.x0 + w * k / 6 + .012, o.y1 - arch * .4, -.055, { skip: 'z' }); for (let k = 1; k < 7; k++) b.box(o.x0, y + (h - arch * .5) * k / 7 - .012, -.07, o.x1, y + (h - arch * .5) * k / 7 + .012, -.05, { skip: 'z' });
  b.mat(L.PLASTER, '#bfb39c', .3, F); const s = .12; b.box(o.x0 - s, y, 0, o.x0, o.y1 - arch, .05, { skip: 'z' }); b.box(o.x1, y, 0, o.x1 + s, o.y1 - arch, .05, { skip: 'z' }); if (!arch) b.box(o.x0 - s, o.y1, 0, o.x1 + s, o.y1 + s, .05, { skip: 'z' }); b.box(o.x0 - s - .06, y - .13, 0, o.x1 + s + .06, y, .13, { skip: 'z', top: 1 }); return o;
}
function loggia(b, F) {
  const z0 = 7.9, z1 = 22.5, d = 2.85; side(b, [-d, z0], [-d, z1], 0, (l) => {
    const n = 4, q = (l - 1.0) / n; b.mat(L.PLASTER, OCHRE2, 0, F); const doors = []; for (let i = 0; i < n; i++) doors.push({ x0: .5 + q * i + q / 2 - 1.05, x1: .5 + q * i + q / 2 + 1.05, y0: .35, y1: i === 0 || i === 3 ? 3.0 : 3.55, arch: i === 0 || i === 3 ? undefined : .55, depth: .5 }); b.panel(0, l, -1.2, 4.7, doors, { depth: .5, reveal: { color: WHITE } });
    for (const h of doors) { b.mat(L.WOOD, '#5a4032', 0, F * .4); b.quad([h.x0, h.y0, -.45], [h.x1, h.y0, -.45], [h.x1, 2.75, -.45], [h.x0, 2.75, -.45]); b.box((h.x0 + h.x1) / 2 - .05, h.y0, -.45, (h.x0 + h.x1) / 2 + .05, 2.75, -.38, { skip: 'z' }); b.mat(L.GLASS, '#ffe3b4', 0, 0); b.set({ seed: .3 }); b.quad([h.x0, 2.8, -.44], [h.x1, 2.8, -.44], [h.x1, h.y1, -.44], [h.x0, h.y1, -.44], { u0: 0 }); }
    b.mat(L.PLASTER, OCHRE, 0, F); for (let i = 0; i <= n; i++) { const x = .5 + q * i; b.box(x - .42, -1.2, 0, x + .42, 4.35, .28, { skip: 'z' }); b.box(x - .52, 4.1, 0, x + .52, 4.45, .36, { skip: 'z' }); }
    b.mat(L.PLASTER, WHITE, .5, F); cornice(b, [[0, .0], [l, .0]], 4.45, { out: .5, h: .5, color: WHITE });
    // parapet with interlaced bands, then the four arches
    b.mat(L.PLASTER, OCHRE2, .2, F); b.box(0, 4.9, -.35, l, 5.95, 0); b.mat(L.PLASTER, WHITE, .3, F); for (let i = 0; i < n; i++) { const a = .5 + q * i + .5, c = .5 + q * (i + 1) - .5, m = Math.round((c - a) / .52), s = (c - a) / m; for (let k = 0; k < m; k++) ringFlat(b, a + s * (k + .5), 5.42, .27, .07, .05, 9, 0, TAU, false); b.box(a, 5.08, 0, c, 5.13, .05, { skip: 'z' }); b.box(a, 5.71, 0, c, 5.76, .05, { skip: 'z' }); } b.box(-.05, 5.95, -.42, l + .05, 6.12, .12, { top: 1 });
    b.mat(L.PLASTER, OCHRE2, 0, F); const ar = []; for (let i = 0; i < n; i++) ar.push({ x0: .5 + q * i + .36, x1: .5 + q * (i + 1) - .36, y0: 6.12, y1: 9.15, arch: 'round', depth: .5, open: true }); b.panel(0, l, 6.12, 9.7, ar, { depth: .5, reveal: { color: WHITE } }); b.mat(L.PLASTER, WHITE, 0, F); for (const h of ar) ringFlat(b, (h.x0 + h.x1) / 2, h.y1 - (h.x1 - h.x0) / 2, (h.x1 - h.x0) / 2 + .16, .15, .05, 14, 0, Math.PI, true);
    for (let i = 0; i <= n; i++) { const x = .5 + q * i; b.mat(L.PLASTER, OCHRE, 0, F); b.box(x - .26, 6.12, 0, x + .26, 9.3, .22, { skip: 'z' }); b.mat(L.PLASTER, WHITE, 0, F); b.box(x - .36, 7.35, 0, x + .36, 7.6, .28, { skip: 'z' }); }
    cornice(b, [[0, 0], [l, 0]], 9.5, { out: .6, h: .55, color: WHITE, snow: 1 });
    // baroque gable with volutes, pediment, vases and the arms of the city: a crown on a tree trunk with its roots
    const g = [[.4, 10.05], [l - .4, 10.05], [l - .4, 11.6]]; const vol = (s) => { const o = []; for (let k = 0; k <= 8; k++) { const t = k / 8; o.push([t * 2.6, 2.5 * Math.pow(t, 2.1)]); } return o.map(([x, y]) => (s > 0 ? [l - .4 - x, 11.6 + y] : [.4 + x, 11.6 + y])); }; const R = vol(1), Lf = vol(-1).reverse(); const px0 = 3.4, px1 = l - 3.4;
    const out = [...g, ...R, [px1, 14.1], [px1, 15.2], [l / 2, 16.7], [px0, 15.2], [px0, 14.1], ...Lf, [.4, 11.6]]; b.mat(L.PLASTER, OCHRE, 0, F); b.poly(out.map((p) => [p[0], p[1], .05]), { convex: false }); b.mat(L.PLASTER, OCHRE, .2, .3); b.poly([...out].reverse().map((p) => [p[0], p[1], -.45]), { convex: false }); b.mat(L.PLASTER, WHITE, .9, F); for (let k = 2; k < out.length - 1; k++) { const p = out[k], q2 = out[k + 1]; b.quad([p[0], p[1], .16], [p[0], p[1], -.55], [q2[0], q2[1], -.55], [q2[0], q2[1], .16]); b.quad([p[0], p[1] - .16, .16], [p[0], p[1], .16], [q2[0], q2[1], .16], [q2[0], q2[1] - .16, .16]); }
    b.mat(L.PLASTER, WHITE, .3, F); b.box(px0 - .1, 14.95, .05, px1 + .1, 15.2, .25, { skip: 'z' }); for (const x of [px0 + .1, px1 - .1]) b.box(x - .3, 10.05, .05, x + .3, 14.95, .2, { skip: 'z' });
    for (const [x, y] of [[.5, 11.7], [l - .5, 11.7], [px0, 15.3], [px1, 15.3], [l / 2, 16.8]]) { b.mat(L.PLASTER, WHITE, .6, F); b.lathe(x, -.2, [[.28, y], [.28, y + .25], [.12, y + .35], [.34, y + .75], [.30, y + .95], [.12, y + 1.1], [.16, y + 1.25], [0, y + 1.55]], 9); }
    b.mat(L.PLASTER, '#a4652f', 0, F); b.box(l / 2 - 1.55, 10.7, .05, l / 2 + 1.55, 14.2, .16, { skip: 'z' }); b.mat(L.PLASTER, '#5f8291', 0, F); b.poly([[l / 2 - 1.2, 11.6, .18], [l / 2, 10.85, .18], [l / 2 + 1.2, 11.6, .18], [l / 2 + 1.3, 13.9, .18], [l / 2 - 1.3, 13.9, .18]]); b.mat(L.PLASTER, '#d9a441', 0, F); b.push(l / 2, 13.0, .2); b.box(-.62, 0, 0, .62, .22, .10, { skip: 'z' }); for (const s of [-.52, -.26, 0, .26, .52]) b.poly([[s - .13, .22, .06], [s + .13, .22, .06], [s, .66 - Math.abs(s) * .2, .06]]); b.pop(); b.mat(L.PLASTER, '#d8cdb8', 0, F); b.box(l / 2 - .12, 11.75, .18, l / 2 + .12, 13.0, .30, { skip: 'z' }); for (const [x, y] of [[-.75, 11.35], [-.48, 11.12], [-.2, 11.0], [.2, 11.0], [.48, 11.12], [.75, 11.35]]) b.bar([l / 2, 11.9, .24], [l / 2 + x, y, .24], .07);
  });
  // cheeks, back wall and vault of the loggia
  b.mat(L.PLASTER, OCHRE2, 0, F); for (const [z, s] of [[z0, -1], [z1, 1]]) s < 0 ? b.quad([0, -1.2, z], [-d, -1.2, z], [-d, 5.95, z], [0, 5.95, z]) : b.quad([-d, -1.2, z], [0, -1.2, z], [0, 5.95, z], [-d, 5.95, z]);
  for (const [z, s] of [[z0, -1], [z1, 1]]) { b.push(s < 0 ? 0 : -d, 0, z, s < 0 ? Math.PI : 0); b.panel(0, d, 5.95, 9.7, [{ x0: .5, x1: d - .5, y0: 6.0, y1: 8.6, arch: 'round', depth: .4, open: true }], { depth: .4 }); b.pop(); }
  b.mat(L.PLASTER, '#e8dcc4', 0, .55); side(b, [-.02, z0], [-.02, z1], 0, (l) => { const h = [2.4, 7.3, 12.2].map((x) => councilWindow(b, x, 6.3, 1.2, 2.1, F * .5, {})); b.mat(L.PLASTER, '#e8dcc4', 0, .55); b.panel(0, l, 4.9, 9.8, h, { depth: .32 }); }); b.quad([-d, 4.95, z1], [0, 4.95, z1], [0, 4.95, z0], [-d, 4.95, z0]); b.mat(L.PLASTER, '#efe6d2', 0, .9); b.quad([-d, 9.5, z0], [0, 9.5, z0], [0, 9.5, z1], [-d, 9.5, z1]); b.mat(L.ROOF, '#f3cdbb', .85, .3); b.quad([-d - .3, 9.95, z1 + .3], [.8, 11.2, z1 + .3], [.8, 11.2, z0 - .3], [-d - .3, 9.95, z0 - .3], { n: [-.33, .94, 0] });
  b.mat(L.ASHLAR, '#e8e0d4', .8, F * .6); for (let k = 0; k < 3; k++) b.box(-d - 1.5 + k * .4, -1.2, z0 + 1.2 + k * .2, -d, .05 + k * .1, z1 - 1.2 - k * .2, { skip: 'yX' });
}
function tower(b, F, clocks, win) {
  const x0 = 14.6, x1 = 24.05, z0 = 12.75, z1 = 22.55, ring = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], G = 22.6, TOP = 38.6;
  ring.forEach((p, k) => side(b, p, ring[(k + 1) % 4], 0, (l) => {
    const m = l / 2; b.set({ flood: F, seed: .21 }); const low = k === 1 ? -1.2 : 9.2;
    const hs = [win(m, 10.6, .95, 1.1, {}), win(m, 17.2, 1.15, 1.75, {})]; if (k === 1) hs.unshift(win(m, 1.4, .9, 1.0, {}), win(m, 5.6, .95, 1.15, {}));
    if (k === 1) { b.mat(L.ASHLAR, '#fff8ea', 0, F); b.panel(0, l, low, 8.6, hs.filter((h) => h.y1 < 8.6), { depth: .32 }); b.mat(L.BANDED, '#f4ead6', 0, F); b.push(0, 0, .06); b.panel(0, l, low, 8.5, hs.filter((h) => h.y1 < 8.6), { depth: .1 }); b.pop(); b.mat(L.PLASTER, WHITE, .5, F); b.box(-.1, 8.5, 0, l + .1, 8.85, .2, { skip: 'z', top: 1 }); }
    b.mat(L.PLASTER, OCHRE2, 0, F); b.panel(0, l, 8.6, G, hs.filter((h) => h.y1 > 8.6), { depth: .32, reveal: { color: WHITE } });
    b.mat(L.PLASTER, '#ddd0b6', 0, F); for (let y = 8.9, i = 0; y < G - 1; y += .62, i++) for (const s of [0, 1]) { const w = i % 2 ? .95 : .62; s ? b.box(l - w, y, 0, l + .06, y + .56, .07, { skip: 'z' }) : b.box(-.06, y, 0, w, y + .56, .07, { skip: 'z' }); }
    // trumpeters' balcony with an iron railing
    cornice(b, [[0, 0], [l, 0]], G - .9, { out: .75, h: .9, color: WHITE, snow: 1 }); b.mat(L.METAL, '#2c2823', 0, F * .4); b.box(-.7, G + .95, .62, l + .7, G + 1.0, .67); b.box(-.7, G + .5, .63, l + .7, G + .53, .66); for (let i = 0; i <= 26; i++) b.box(-.7 + (l + 1.4) * i / 26 - .013, G, .63, -.7 + (l + 1.4) * i / 26 + .013, G + 1.0, .66);
    const w2 = [win(m, 24.0, .8, 1.2, { arch: .35 }), win(m, 28.4, .8, 1.3, { arch: .35 })]; b.mat(L.PLASTER, OCHRE2, 0, F); b.panel(.25, l - .25, G, 30.4, w2, { depth: .32, reveal: { color: WHITE } }); cornice(b, [[.25, 0], [l - .25, 0]], 30.2, { out: .28, h: .4, color: '#d9b48c', snow: 1 });
    b.mat(L.PLASTER, OCHRE2, 0, F); b.panel(.25, l - .25, 30.4, TOP, []); b.mat(L.PLASTER, '#f3ead8', 0, F); for (const x of [.25, 1.25, l - 1.85, l - .85]) b.box(x, 30.75, 0, x + .6, TOP - .7, .10, { skip: 'z' }); cornice(b, [[.1, 0], [l - .1, 0]], TOP - .85, { out: .8, h: .85, color: WHITE, snow: 1 });
    clocks.push({ kind: 'sfatului', m: b.M.clone().multiply(T3(m, 34.6, .05)), size: 3.3 });
  }));
  // roof of glazed tiles in zigzag bands, four dormers, lantern, onion and vane
  b.push((x0 + x1) / 2, 0, (z0 + z1) / 2); b.set({ flood: .5, seed: .5 }); const q4 = { a0: Math.PI / 4, a1: Math.PI / 4 + TAU, flat: true }, r2 = Math.SQRT2; b.mat(L.WOOD, '#3b332c', 0, .4); b.lathe(0, 0, [[5.9 * r2, TOP - .05], [6.0 * r2, TOP + .15]], 4, q4); b.mat(L.ROOF, '#e8e0d8', .3, .5);
  const prof = [[6.0, TOP + .1], [4.75, 40.2], [3.95, 42.2], [3.25, 44.4], [2.55, 47.0]], C = ['#c9c27a', '#8f9b6a', '#b8a24e', '#6f7f5a', '#c9b96a', '#7d8a5e'];
  for (let k = 0; k < 4; k++) { b.push(0, 0, 0, k * Math.PI / 2); const N = 18; for (let i = 0; i < prof.length - 1; i++) { const [r0, yA] = prof[i], [r1, yB] = prof[i + 1], M = Math.max(2, Math.round((yB - yA) / .42)); for (let j = 0; j < M; j++) { const f0 = j / M, f1 = (j + 1) / M, a0 = r0 + (r1 - r0) * f0, a1 = r0 + (r1 - r0) * f1, h0 = yA + (yB - yA) * f0, h1 = yA + (yB - yA) * f1; for (let q = 0; q < N; q++) { const zig = Math.abs((q % 6) - 3), c = C[(j + i * 3 + zig + 600) % C.length]; b.mat(L.ROOF, c, .34, .5); const u0 = -1 + 2 * q / N, u1 = -1 + 2 * (q + 1) / N; b.quad([u0 * a0, h0, a0], [u1 * a0, h0, a0], [u1 * a1, h1, a1], [u0 * a1, h1, a1]); } } }
    b.mat(L.PLASTER, OCHRE, 0, .6); b.poly([[-.5, 40.4, 5.05], [.5, 40.4, 5.05], [.5, 41.9, 5.05], [0, 42.6, 5.05], [-.5, 41.9, 5.05]]); b.quad([-.5, 40.4, 3.4], [-.5, 40.4, 5.05], [-.5, 41.9, 5.05], [-.5, 41.9, 3.4]); b.quad([.5, 40.4, 5.05], [.5, 40.4, 3.4], [.5, 41.9, 3.4], [.5, 41.9, 5.05]); b.mat(L.METAL, '#2b2824', .7, .3); b.quad([-.68, 41.8, 5.2], [0, 42.8, 5.2], [0, 42.8, 3.2], [-.68, 41.8, 3.2]); b.quad([0, 42.8, 5.2], [.68, 41.8, 5.2], [.68, 41.8, 3.2], [0, 42.8, 3.2]); b.mat(L.METAL, '#171411', 0, 0); b.quad([-.25, 40.6, 5.07], [.25, 40.6, 5.07], [.25, 41.6, 5.07], [-.25, 41.6, 5.07]); b.pop(); }
  const DK = '#37322c'; b.mat(L.METAL, DK, .4, .4); b.lathe(0, 0, [[2.75 * r2, 46.9], [2.75 * r2, 47.3], [2.4 * r2, 47.3]], 4, q4); b.cbox(0, 47.3, 0, 4.6, .9, 4.6, { skip: 'y' }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cbox(sx * 1.95, 48.2, sz * 1.95, .45, 2.6, .45); for (const [x, z] of [[0, 1.95], [0, -1.95], [1.95, 0], [-1.95, 0]]) b.cbox(x, 48.2, z, .28, 2.6, .28); b.mat(L.METAL, '#12100e', 0, 0); b.cbox(0, 48.2, 0, 1.6, 2.6, 1.6); b.mat(L.METAL, DK, .5, .4); b.lathe(0, 0, [[2.35 * r2, 50.7], [2.75 * r2, 51.1], [2.3 * r2, 51.5]], 4, q4);
  b.mat(L.METAL, '#4a4a40', .4, .45); b.lathe(0, 0, [[2.5, 51.4], [1.55, 52.1], [1.45, 52.6], [2.0, 53.4], [1.95, 54.1], [1.2, 54.9], [.5, 55.5], [.18, 56.2]], 14); finial(b, 0, 55.9, 0, { h: 2.1, r: .32, cross: false, vane: true }); b.pop();
}

