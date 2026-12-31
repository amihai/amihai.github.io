import { Soundscape } from '@engine/core/audio.js';
import { AT, BROOK, R, ground, metres, rainAt, smooth } from './planet.js';

// What one hears on a planet where nobody lives: air, leaves, water, rain, one's own steps, and now and then a few notes of
// a soft piano. No birds and no crickets, because there are no animals here. No sound files: everything is made on the spot.
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
// slow chords: [what lies under them, notes to choose from]. By day in D, at night the raised fourth of the Lydian mode
const DAY = [[[38, 57, 64, 66], [66, 69, 74, 76, 78, 81]], [[43, 50, 59, 66], [67, 71, 74, 78, 79, 83]], [[35, 54, 62, 69], [66, 69, 71, 74, 78, 81]], [[45, 52, 62, 71], [64, 69, 71, 74, 76, 81]]];
const NIGHT = [[[40, 55, 62, 66], [71, 74, 78, 79, 83, 86]], [[36, 55, 64, 71], [71, 76, 78, 79, 83, 88]], [[43, 54, 62, 69], [74, 78, 79, 83, 86, 90]], [[35, 57, 62, 66], [69, 74, 78, 81, 83, 86]]];

export class PlanetSound extends Soundscape {
  constructor(o = {}) { super({ wind: 0.55, leaves: 0.5, water: 0.7, reverb: 0.10, volume: 1.7, ...o }); this.own = { rain: 1, brook: 1, music: 0.8, ...o.own }; this.base = { ...this.mix }; }

  start() {
    const first = !this.ctx; super.start(); if (!first || !this.ctx) return; this.born = performance.now();
    const ctx = this.ctx, layer = (rate, chain) => { const s = ctx.createBufferSource(), g = this.gain(0); s.buffer = this.noise; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 4); let n = s; for (const f of chain) n = n.connect(f); n.connect(g).connect(this.master); return { g, f: chain }; };
    this.more = {
      hush: layer(1.35, [this.filter('highpass', 900, 0.4), this.filter('lowpass', 7200, 0.4)]),        // rain on everything around
      drum: layer(0.7, [this.filter('bandpass', 380, 0.8)]),                                             // and on the ground
      brook: layer(1.0, [this.filter('bandpass', 720, 1.1)]), sparkle: layer(1.5, [this.filter('bandpass', 2300, 2.2)]),
    };
    // a hall for the piano
    const len = ctx.sampleRate * 5, ir = ctx.createBuffer(2, len, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len, k = 0.10 + 0.55 * (1 - t) ** 2; lp += ((Math.random() * 2 - 1) - lp) * k; d[i] = lp * (1 - t) ** 3.2 * Math.min(1, i / 900); } }
    this.hall = ctx.createConvolver(); this.hall.buffer = ir; this.music = this.gain(0); const wet = this.gain(0.75), soft = this.filter('lowpass', 2400, 0.3);
    this.music.connect(soft); soft.connect(this.master); this.music.connect(this.hall); this.hall.connect(wet).connect(this.master);
    this.music.gain.setTargetAtTime(0.55 * this.own.music, ctx.currentTime, 3); this.next = ctx.currentTime + 2.5; this.nextNote = ctx.currentTime + 5; this.k = 0; this.plop = 0;
  }

  // a hammer in felt: the higher parts of the tone die first
  key(note, vol, at, long = 4.5) {
    const ctx = this.ctx, f = midi(note), t = at, g = this.gain(0), pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-0.5, Math.min(0.5, (note - 68) / 40)); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.setTargetAtTime(vol * 0.42, t + 0.012, 0.16); g.gain.setTargetAtTime(0, t + 0.5, long / 3.4); g.connect(pan).connect(this.music);
    for (const [m, a, d] of [[1, 1, 1], [2.001, 0.30, 0.5], [3.004, 0.10, 0.3], [4.01, 0.045, 0.2]]) { const o = ctx.createOscillator(), e = this.gain(a); o.frequency.value = f * m; e.gain.setTargetAtTime(0, t + 0.02, (long * d) / 2.4); o.connect(e).connect(g); o.start(t); o.stop(t + long + 1.5); }
  }
  // breath under the notes: comes and goes in many seconds
  breath(notes, vol, at, long) { const ctx = this.ctx; for (const n of notes) for (const det of [-4, 5]) { const o = ctx.createOscillator(), g = this.gain(0), lp = this.filter('lowpass', 520, 0.2); o.type = 'triangle'; o.frequency.value = midi(n); o.detune.value = det + (Math.random() - 0.5) * 3; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + long * 0.42); g.gain.linearRampToValueAtTime(0, at + long); o.connect(lp).connect(g).connect(this.music); o.start(at); o.stop(at + long + 0.1); } }

  // rain, brook, lake, leaves: 0..1 · night 0..1 · high: metres above the ground
  update({ rain = 0, brook = 0, lake = 0, leaves = 0, calm = 0, night = 0, high = 0 } = {}) {
    if (!this.ready || !this.more) return;
    const t = this.ctx.currentTime, air = 1 - smooth(20, 130, high), m = this.mix, to = (p, v, k = 0.5) => p.setTargetAtTime(v, t, k), M = this.more, w = this.own;
    m.wind = this.base.wind * (0.55 + 0.45 * smooth(0, 12, high)) * (1 - 0.6 * calm) * air; m.leaves = this.base.leaves * (0.25 + 1.5 * leaves) * (1 - 0.6 * calm) * air; m.water = this.base.water; super.update({ nearWater: lake * air });
    to(M.hush.g.gain, 0.135 * rain * w.rain * air); to(M.drum.g.gain, 0.12 * rain * w.rain * air);
    to(M.brook.g.gain, 0.10 * brook * w.brook * air * (0.8 + 0.2 * Math.sin(t * 2.3) * Math.sin(t * 1.1)), 0.15); to(M.brook.f[0].frequency, 700 + 160 * Math.sin(t * 1.9) * Math.sin(t * 0.83), 0.15); to(M.sparkle.g.gain, 0.034 * brook * w.brook * air * (0.6 + 0.4 * Math.sin(t * 5.1) * Math.sin(t * 3.3)), 0.06);
    if (rain > 0.3 && t > this.plop) { this.plop = t + 0.05 + Math.random() * 0.35; const f = 900 + Math.random() * 1700; this.tone(f, f * (1.25 + Math.random() * 0.4), 0.010 * rain, 0.045, { room: true }); }
    if (brook > 0.25 && t > (this.blip || 0)) { this.blip = t + 0.12 + Math.random() * 0.7; const f = 320 + Math.random() * 520; this.tone(f, f * (1.4 + Math.random() * 0.5), 0.016 * brook, 0.07, { room: false }); }
    // the music does not follow the steps, only the hour
    const set = night > 0.5 ? NIGHT : DAY;
    if (t > this.next) { const long = 17 + Math.random() * 6; this.now = set[this.k++ % set.length]; this.breath(this.now[0], 0.021, t + 0.1, long + 6); this.next = t + long; if (Math.random() < 0.7) this.key(this.now[0][0] + 12, 0.05, t + 1.2, 6.5); }
    if (this.now && t > this.nextNote) {
      const N = this.now[1], n = 1 + (Math.random() < 0.55 ? 1 : 0) + (Math.random() < 0.3 ? 1 : 0); let i = Math.floor(Math.random() * N.length), at = t + 0.05;
      for (let k = 0; k < n; k++) { this.key(N[i], (0.060 + Math.random() * 0.03) * (night > 0.5 ? 0.8 : 1), at, 4 + 2.5 * night); at += 0.42 + Math.random() * 0.75; i = Math.max(0, Math.min(N.length - 1, i + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 2)))); }
      this.nextNote = at + 2.6 + Math.random() * (6.5 + 4 * night);
    }
  }

  step(s = 0.5, on = 'grass') {
    if (!this.ready) return; const r = 0.85 + Math.random() * 0.3, h = (f0, f1, q, v, a, d) => this.hiss('bandpass', f0 * r, f1, q, v * s, a, d, false);
    if (on === 'path') { h(1500, 520, 0.7, 0.13, 0.008, 0.11); this.tone(105 * r, 62, 0.05 * s, 0.07, { room: false }); } else if (on === 'gravel') { for (let k = 0; k < 3; k++) setTimeout(() => this.ready && h(2100 + 900 * Math.random(), 1300, 1.6, 0.11, 0.004, 0.05), k * (18 + Math.random() * 26)); h(900, 420, 0.8, 0.12, 0.01, 0.12); } else if (on === 'rock') super.step(s * 0.7, 'stone'); else if (on === 'mud') { h(620, 260, 1.2, 0.20, 0.03, 0.16); h(1900, 700, 0.8, 0.05, 0.05, 0.12); } else { h(3300, 1200, 0.5, 0.11, 0.03, 0.13); h(900, 420, 0.7, 0.05, 0.012, 0.09); }
  }
}

// what there is to hear at a place
export function ears(world) {
  const trees = world.flora.solids.filter((s) => s.r > 0.15), g = {}; let tick = 0, leaves = 0;
  return {
    listen(p) {
      const l = p.length(), n = { x: p.x / l, y: p.y / l, z: p.z / l }, high = l - R; if (tick++ % 12 === 0) { let s = 0; for (const t of trees) { const d = metres(n, t.n); if (d < 16) s += Math.exp(-(d * d) / 42); } leaves = Math.min(1, s * 0.5); }
      const d = BROOK.near(n.x, n.y, n.z), low = 1 - smooth(4, 22, high); return { rain: rainAt(n) * (1 - smooth(10, 34, high)), brook: (1 - smooth(1.2, 9, d)) * low, lake: (1 - smooth(-3, 11, metres(n, AT.lake) - 14.5)) * low, leaves: leaves * low, calm: Math.max(0, 1 - metres(n, AT.firs) / 24), night: world.heavens.night, high };
    },
    floorAt(n) { ground(n, g); return g.pebble > 0.4 ? 'gravel' : g.rock > 0.5 ? 'rock' : g.wet > 0.45 ? 'mud' : g.path > 0.5 ? 'path' : 'grass'; },
  };
}
