import { clamp, lerp } from '../core/util.js';

// Things that happen. The rule that keeps a presentation safe: what is on screen is a pure function of time. Work a process out
// once (a simulation, a fall, a queue), keep the result, and look it up. Then a slide can start, go back, be repeated or jumped
// to, and it is always right; and the numbers on the slide come from the same simulation, not from the imagination.
//   update(dt, time, deck) { const t = chapter(deck.t, 8, 20); draw(t); }

// The time inside a story for a slide that tells its part from..to: it starts on arrival and comes to a gentle stop at the end.
export function chapter(t, from, to, brake = 1.6) {
  const n = to - from, x = clamp(t, 0, n + brake / 2), late = x - (n - brake / 2);
  return from + (late <= 0 ? x : n - brake / 2 + late - (late * late) / (2 * brake));
}

// A value recorded while simulating and read back at any time: const y = new Track(60); y.push(v) every 1/60 s; y.at(t)
export class Track {
  constructor(hz = 60, start = 0) { this.hz = hz; this.start = start; this.v = []; }
  push(v) { this.v.push(v); return this; }
  at(t) { const f = clamp((t - this.start) * this.hz, 0, this.v.length - 1), i = Math.floor(f); return lerp(this.v[i], this.v[Math.min(this.v.length - 1, i + 1)], f - i); }
}

// height above its resting place of something dropped from h metres, t seconds ago (real gravity, a few bounces)
export function drop(t, h, bounce = 0.28, g = 9.81) {
  if (t <= 0) return h;
  let T = Math.sqrt((2 * h) / g), v = g * T;
  if (t < T) return h - 0.5 * g * t * t;
  for (let i = 0; i < 5; i++) { t -= T; v *= bounce; T = (2 * v) / g; if (t < T) return v * t - 0.5 * g * t * t; }
  return 0;
}
// on the way from a to b in `seconds`, thrown so that it lands there: k = 0..1 (a, b: Vector3)
export function toss(out, a, b, k, seconds = 0.45, g = 9.81) { out.lerpVectors(a, b, k); out.y += 0.5 * g * seconds * seconds * k * (1 - k); return out; }
// a smooth path that leaves p0 with velocity v0 and reaches p1 with velocity v1 (Vector3; velocities per unit of k)
export function hermite(out, p0, v0, p1, v1, k) {
  const q = k * k, c = q * k, a = 2 * c - 3 * q + 1, b = c - 2 * q + k, d = 3 * q - 2 * c, e = c - q;
  for (const i of ['x', 'y', 'z']) out[i] = a * p0[i] + b * v0[i] + d * p1[i] + e * v1[i];
  return out;
}
// something hung or hit that swings out: 1 at t = 0, then dying away (a sign, a lamp, a needle)
export const settle = (t, hz = 1.6, damping = 2.4) => (t < 0 ? 0 : Math.exp(-damping * t) * Math.cos(t * hz * Math.PI * 2));

// Slow motion for the moment that matters. parts: [{ from, to, pace: 0.2 }] in story time; the show then takes `total` seconds.
export function slowMotion(seconds, parts) {
  const hz = 100, n = Math.round(seconds * hz), clock = new Float64Array(n + 1), s = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  for (let i = 1; i <= n; i++) { const t = (i - 0.5) / hz; let pace = 1; for (const p of parts) pace = lerp(pace, p.pace, s(p.from - 0.08, p.from + 0.04, t) * (1 - s(p.to - 0.3, p.to + 0.05, t))); clock[i] = clock[i - 1] + 1 / hz / pace; }
  return {
    total: clock[n],
    clockAt(t) { const f = clamp(t * hz, 0, n), i = Math.min(n - 1, Math.floor(f)); return lerp(clock[i], clock[i + 1], f - i); },
    storyAt(c) { let a = 0, b = n; while (b - a > 1) { const m = (a + b) >> 1; if (clock[m] > c) b = m; else a = m; } return (a + clamp((c - clock[a]) / (clock[b] - clock[a]), 0, 1)) / hz; },
  };
}
