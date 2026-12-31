import { Soundscape } from '@engine';

// The sound of the watch. Every beat of the escapement is three small knocks, 7 thousandths of a second apart: the pin meets the
// fork, a tooth pushes a pallet, the lever comes to rest. At full speed they melt into one tick; at 1/8 speed they can be told apart.
export class WatchSound extends Soundscape {
  constructor(o) { super(o); this.last = null; this.nextBlip = 0; }
  start() {
    const first = !this.ctx; super.start(); if (!first || !this.ctx) return;
    this.watch = this.gain(0); this.watch.connect(this.master); const room = this.gain(0.35); this.watch.connect(room).connect(this.verb);
  }
  knock(t, level, pitch, soft = 1) {
    const c = this.ctx, s = c.createBufferSource(), out = this.gain(0), f = this.filter('bandpass', 5200 * pitch, 1.1), body = c.createOscillator(), bg = this.gain(0);
    s.buffer = this.noise; s.connect(f).connect(out); out.gain.setValueAtTime(level, t); out.gain.exponentialRampToValueAtTime(0.0004, t + 0.011 * soft); out.connect(this.watch); s.start(t, Math.random() * 3, 0.05);
    body.type = 'sine'; body.frequency.setValueAtTime(3150 * pitch, t); body.frequency.exponentialRampToValueAtTime(2300 * pitch, t + 0.03); bg.gain.setValueAtTime(level * 0.16, t); bg.gain.exponentialRampToValueAtTime(0.0003, t + 0.034 * soft); body.connect(bg).connect(this.watch); body.start(t); body.stop(t + 0.06);
  }
  // clock: time of the movement (8 beats in each of its seconds) · pace: how fast it runs · near 0..1 · wet: under water
  update({ clock = 0, pace = 1, near = 0.2, wet = false, still = false, ...rest } = {}) {
    if (!this.ready) { this.last = null; return; }
    super.update(rest); this.setUnderwater(wet);
    const now = this.ctx.currentTime; this.watch.gain.setTargetAtTime(still ? 0 : near, now, 0.25);
    const ahead = clock + 0.16 * pace; if (this.last === null || Math.abs(this.last / 8 - ahead) > 0.6) this.last = Math.floor(clock * 8);
    while ((this.last + 1) / 8 < ahead) {
      const k = ++this.last, at = now + (k / 8 - clock) / pace, d = 0.0037 / pace, p = k % 2 ? 1 : 0.93, slow = pace < 0.5 ? 1.7 : 1; if (at < now) continue;
      this.knock(Math.max(now, at - d), 0.5, p * 0.92, slow); this.knock(at, 0.42, p * 1.12, slow); this.knock(at + d, 1.0, p, slow);
    }
    if (wet && now > this.nextBlip) { this.nextBlip = now + 0.12 + Math.random() * 0.7; const f = 190 + Math.random() * 260; this.tone(f, f * (1.5 + Math.random() * 0.5), 0.05 + Math.random() * 0.07, 0.05 + Math.random() * 0.06, { attack: 0.012 }); }
  }
  crown() { if (this.ready) this.hiss('bandpass', 3600, 3000, 3, 0.03, 0.002, 0.02, false); }
  pick() { if (this.ready) { this.tone(740, 620, 0.09, 0.07); this.hiss('bandpass', 1800, 900, 1.4, 0.09, 0.003, 0.06); } }
}
