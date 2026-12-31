// Calibre A1 on paper: where every axis is, how many teeth each wheel has, and how the Swiss lever escapement lets the power
// through. Everything on screen follows from the swing of the balance. Seen from the back of the watch; millimetres and radians.
//
// 28,800 beats an hour: 4 Hz x 2 beats, an escape wheel of 20 teeth moves half a tooth per beat. 84/7 makes the fourth wheel turn
// once a minute (the seconds hand sits on it), 75/10 x 80/10 = 60 makes the great wheel turn once an hour, 78/13 = 6 the barrel.
const { sin, cos, atan2, hypot, PI, min, max, floor, sqrt } = Math, DEG = PI / 180;

const meet = (a, ra, b, rb, side) => { const dx = b[0] - a[0], dy = b[1] - a[1], d = hypot(dx, dy), k = (ra * ra - rb * rb + d * d) / (2 * d), h = side * sqrt(ra * ra - k * k); return [a[0] + (dx * k - dy * h) / d, a[1] + (dy * k + dx * h) / d]; };
export const R = 14.6, WHEEL = {
  barrel: { n: 78, m: 0.14 }, great: { n: 80, m: 0.1, leaf: 13, lm: 0.14 }, third: { n: 75, m: 0.1, leaf: 10, lm: 0.1 },
  fourth: { n: 84, m: 0.09, leaf: 10, lm: 0.1 }, escape: { n: 20, leaf: 7, lm: 0.09 },
};
const near = (w, v) => (w.n * w.m + v.leaf * v.lm) / 2;                      // distance of two axes whose wheel and pinion mesh
export const TIP = 2.6, SPAN = 31.5 * DEG, LOCK = 5 * DEG, LIFT = 26 * DEG;    // escape wheel radius, half the angle the pallets span, lever and balance angles
export const EP = TIP / cos(SPAN), FORK = 3.3, PIN = (FORK * sin(LOCK)) / sin(LIFT), PA = FORK * cos(LOCK) + PIN * cos(LIFT);

export const AT = (() => {
  const W = WHEEL, balance = [0, -9], fourth = [0, 0], escape = meet(fourth, near(W.fourth, W.escape), balance, EP + PA, 1), k = EP / (EP + PA);
  const lever = [escape[0] + (balance[0] - escape[0]) * k, escape[1] + (balance[1] - escape[1]) * k], barrel = [-6.3, 5.9], d = near(W.third, W.fourth), third = [d * cos(30 * DEG), d * sin(30 * DEG)];
  return { balance, fourth, escape, lever, barrel, third, great: meet(barrel, near(W.barrel, W.great), third, near(W.great, W.third), 1) };
})();
export const AXIS = atan2(AT.balance[1] - AT.lever[1], AT.balance[0] - AT.lever[0]);   // the line escape wheel - lever - balance

// ---------- pallets. Polar around the escape wheel, angle 0 toward the lever; the wheel turns clockwise (angles fall)
export const PQ = TIP * Math.tan(SPAN), FACE = 4.5 * DEG, CLUB = 3.5 * DEG, HIGH = 0.055, OUT = PQ * LOCK - 0.06, RISE = PQ * 0.1012;
// how far the wheel has gone (0..9 degrees) when the lever has moved from locked (-5) to free (+5): draw, impulse, drop
export function escapeAt(psi) {
  const p = psi / DEG, a = -2.84, b = 2.96, c = 4.93;
  if (p < a) return -0.28 * ((p + 5) / (a + 5));
  if (p < b) return -0.28 + 4.78 * ((p - a) / (b - a));
  if (p < c) return 4.5 + 3.5 * ((p - b) / (c - b));
  return min(9, 8 + (p - c) / 0.07);
}
export const swing = 280 * DEG;
// everything at time t of the balance (t = 1/4 s is one full swing there and back)
export function beat(t, amp = swing) {
  const f = 4, theta = amp * sin(2 * PI * f * t), k = floor(2 * f * t + 0.5), up = k % 2 === 0 ? 1 : -1;
  const psi = -atan2(PIN * sin(max(-LIFT, min(LIFT, theta))), PA - PIN * cos(max(-LIFT, min(LIFT, theta))));      // the fork follows the pin
  const go = escapeAt(-psi * up);
  return { theta, psi, beat: k, escape: -(9 * k + go) * DEG };
}
// The angles of all wheels for an angle of the escape wheel: pinion and wheel stay in mesh, tooth between teeth
const face = (a, b) => atan2(b[1] - a[1], b[0] - a[0]), mesh = (phi, n1, n2, beta) => beta + PI + PI / n2 - (n1 / n2) * (phi - beta);
export function train(escape) {
  const W = WHEEL, fourth = mesh(escape, W.escape.leaf, W.fourth.n, face(AT.escape, AT.fourth)), third = mesh(fourth, W.fourth.leaf, W.third.n, face(AT.fourth, AT.third));
  const great = mesh(third, W.third.leaf, W.great.n, face(AT.third, AT.great)), barrel = mesh(great, W.great.leaf, W.barrel.n, face(AT.great, AT.barrel));
  return { escape, fourth, third, great, barrel };
}
// The hairspring: held by the balance inside and by its cock outside. It keeps its length: wound up it gets narrower, let go it
// opens. s = 0 (inside) .. 1 (outside), by length; returns [angle, radius]
export const SPRING = { r0: 0.56, r1: 3.05, turns: 12.5, end: -0.62 };
export function spring(s, theta) {
  const { r0, r1, turns, end } = SPRING, all = turns * 2 * PI, length = (all * (r0 + r1)) / 2, r = sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * s), k = max(0, (s - 0.5) / 0.5), hold = 1 - k * k * (3 - 2 * k);
  return [end - all + (all * (r - r0)) / (r1 - r0) + theta * (1 - s), r * (1 + (1 / (1 - (theta * r) / length) - 1) * hold)];
}

// ---------- outlines that have to fit each other: the club teeth of the escape wheel, the two ruby pallets
const polar = (r, a) => [r * cos(a), r * sin(a)];
export function escapeTeeth(rim = 1.94) {
  const T = [[rim, 6.7], [2.06, 5.0], [2.22, 3.1], [2.42, 1.35], [TIP, 0], [TIP + HIGH, 3.5], [2.5, 4.5], [2.32, 6.4], [2.12, 9.3], [2.0, 12], [rim, 13.6]], L = [];
  for (let k = 0; k < 20; k++) { for (const [r, a] of T) L.push(polar(r, (a + 18 * k) * DEG)); for (const a of [16.5, 19, 21.7]) L.push(polar(rim, (a + 18 * k) * DEG)); }
  return L;
}
// in the frame of the lever: its axis at 0, x toward the balance. side 1 = entry, -1 = exit
export function pallet(side, length = 1.25) {
  const a = side * SPAN, draw = 12 * DEG, lock = polar(TIP + OUT, a), off = polar(TIP + OUT - RISE, a - FACE), ax = [cos(draw) * cos(a) + sin(draw) * sin(a), cos(draw) * sin(a) - sin(draw) * cos(a)];
  return [lock, off, [off[0] + ax[0] * length, off[1] + ax[1] * length], [lock[0] + ax[0] * length, lock[1] + ax[1] * length]].map(([x, y]) => [x - EP, y]);
}
