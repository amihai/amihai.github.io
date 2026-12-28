import { Track, clamp, smoothstep } from '@engine';

// The story, simulated once when the page loads: parcels arrive, wait on a belt, and are taken by stations. Nobody animates
// them by hand: the queue really grows when more parcels come than the stations can take. Slides and scene read the same run.
export const LENGTH = 62;
export const CHAPTER = { calm: [0, 9], grow: [9, 23], balance: [23, 31], flood: [31, 47], quiet: [47, 62] };
const GATE = 37;                                                     // from here on the gate lets in only what can be handled
const RAMP = 0.3, BELT = 0.72, GAP = 0.063, SPEED = 0.26, SLIDE = 0.34; // metres and metres per second
const UP = [3, 5, 7, 9], DOWN = [1, 2, 4, 6];                        // waiting parcels that bring one more station, or send it away
export const FLIGHT = 0.44, WORK = 1.5, RISE = 1.1;

const rate = (t) => 0.45 + 2.15 * smoothstep(9, 13, t) - 0.7 * (smoothstep(21, 23, t) - smoothstep(30, 31, t)) + 3.2 * smoothstep(30.5, 32, t) - 3.4 * smoothstep(41, 46, t) - 1.95 * smoothstep(47, 52, t);

function simulate() {
  const dt = 1 / 120, all = [], ramps = [[], [], []], belt = [], stations = Array.from({ length: 5 }, (_, i) => ({ on: i === 0, ready: 0, free: 0, lives: i ? [] : [[-9, 1e9]] }));
  let owed = 0.6, turn = 0, scaled = -9, tokens = 0;
  for (let i = 0; i < LENGTH * 120; i++) {
    const t = i * dt, waiting = belt.length;
    owed = Math.min(owed + rate(t) * dt, 1.5);
    tokens = Math.min(1.4, tokens + 2.6 * dt);
    if (owed >= 1) {
      const k = [0, 1, 2].map((n) => (turn + n) % 3).find((n) => !ramps[n].length || ramps[n].at(-1).r > GAP);
      if (k !== undefined) { owed -= 1; turn = k + 1; const p = { id: all.length, ramp: k, r: 0, born: t, pos: new Track(60, t) }; all.push(p); ramps[k].push(p); }
    }
    // down the ramps, one behind the other
    for (const q of ramps) q.forEach((p, n) => { p.r = Math.min(p.r + SLIDE * dt, n ? q[n - 1].r - GAP : RAMP); });
    for (const q of ramps) {
      const p = q[0];
      if (!p || p.r < RAMP - 1e-6) continue;
      const room = !belt.length || belt.at(-1).s > GAP;
      if (t > GATE && (tokens < 1 || waiting >= 9)) { p.refused = t; q.shift(); } else if (room) { q.shift(); p.enter = t; p.s = 0; belt.push(p); if (t > GATE) tokens -= 1; }
    }
    belt.forEach((p, n) => { p.s = Math.min(p.s + SPEED * dt, n ? belt[n - 1].s - GAP : BELT); });
    if (i % 2 === 0) { for (const q of ramps) for (const p of q) p.pos.push(p.r); for (const p of belt) (p.track ||= new Track(60, t)).push(p.s); }
    // a station takes the first parcel; the one that has rested longest goes first
    const head = belt[0];
    if (head && head.s >= BELT - 1e-6) {
      const s = stations.filter((x) => x.on && t >= x.ready && t >= x.free).sort((a, b) => a.free - b.free)[0];
      if (s) { belt.shift(); head.taken = t; head.station = stations.indexOf(s); s.free = t + FLIGHT + WORK; }
    }
    // more waiting, one more station; few waiting for a while, one less
    const n = stations.filter((s) => s.on).length;
    if (n < 5 && waiting >= UP[n - 1] && t - scaled > 1.7) { const s = stations[n]; s.on = true; s.ready = s.free = t + RISE; s.lives.push([t, 1e9]); scaled = t; }
    if (n > 1 && t > 44 && waiting <= DOWN[n - 2] && t - scaled > 2.1) { const s = stations[n - 1]; s.on = false; s.lives.at(-1)[1] = Math.max(t, s.free); scaled = t; }
  }
  return { parcels: all, stations };
}
export const STORY = simulate();

export const waitingAt = (t) => STORY.parcels.filter((p) => p.enter !== undefined && p.enter <= t && !(p.taken <= t)).length;
export const stationsAt = (t) => STORY.stations.filter((s) => s.lives.some(([a, b]) => t >= a && t < b)).length;
export const refusedAt = (t) => STORY.parcels.filter((p) => p.refused <= t).length;
export const gateAt = (t) => smoothstep(GATE - 0.9, GATE, t);
// for the chart: the whole story in 125 points
const over = (f) => Array.from({ length: LENGTH * 2 + 1 }, (_, i) => f(clamp(i / 2, 0, LENGTH - 0.02)));
export const SERIES = { waiting: over(waitingAt), stations: over(stationsAt) };
