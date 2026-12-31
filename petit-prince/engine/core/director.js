import * as THREE from 'three';
import { clamp, lerp, smoothstep, angDiff, anglesTo, Gait } from './util.js';

// The camera operator. Authored glides between neighbouring slides, a short glide or a cut for jumps, moves inside a
// slide, a slow orbit or the breathing of someone standing still at rest. The horizon always stays level.
//
// What it reads from a slide:
//   pos [x, y, z]      where the camera stands; y = null: eye height above the walkable ground at (x, z)
//   look [x, y, z]     the subject. Aim at it squarely: the picture is shifted so that it clears the text panel
//   fov                vertical field of view in degrees (default 45; 30-35 for products, 50-55 for places)
//   fit                [[x, y, z] or 'anchor', ...]: the camera keeps its direction, but steps back or comes closer until all
//                      of these are in the free part of the screen. The surest way to look right on every screen, phones too
//   via [[x, y, z]..]  waypoints of the glide from the previous slide (used backwards when going back)
//   duration           seconds of that glide (default: from its length)
//   follow             0..1, how much the view turns toward the direction of travel (0 = pure dolly)
//   walk               true: the glide keeps to the ground, with a light step
//   hold, holdLook     going forward, first stay `hold` seconds and turn toward holdLook, then leave
//   cut                { from: [pos, look], out, hold, dive }: dip to a plain colour and start from another place
//   orbit              { r, h, speed } (+ c, default `look`): at rest, circle slowly around the subject
//   sun [elev, azim]   carried along the glide (degrees), read by Daylight
//   breathe            0 switches the idle sway off
//   mobile             any of the fields above (and any text), used instead on tall screens

// trapezoidal speed profile with sinusoidal ramps: distance fraction after a time fraction
function travel(t, a = 0.3) {
  const V = 1 / (1 - a), ramp = (x) => V * (x / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * x) / a));
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < a) return ramp(t);
  if (t > 1 - a) return 1 - ramp(1 - t);
  return ramp(a) + V * (t - a);
}
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const EUL = new THREE.Euler(0, 0, 0, 'YXZ');
const DEG = Math.PI / 180;

export class Director {
  constructor(camera, slides, { ground = null, eye = 1.68, obstacles = [], calm = false } = {}) {
    this.camera = camera;
    this.slides = slides;
    this.ground = ground;            // (x, z, feetY) => height you can stand on
    this.eye = eye;
    this.obstacles = obstacles;      // [{ x0, x1, y0, y1, z0, z1 }]: solid things a jump must not cross
    this.calm = calm;                // prefers-reduced-motion: cuts instead of glides, no idle sway
    this.tall = false;               // portrait screens use slide.mobile
    this.shiftOf = null;             // (i) => [x, y]: picture shift for a slide, as a fraction of the screen
    this.fitOf = null;               // (i, slide, view): moves view.pos so that slide.fit is in the picture
    this.index = 0;
    this.move = null;
    this.base = { pos: new THREE.Vector3(), yaw: 0, pitch: 0 };
    this.fov = 45;
    this.shift = [0, 0];
    this.sun = null;
    this.dim = 1;                    // 1 = picture visible, 0 = plain dip colour
    this.lastDuration = 0;
    this.onArrive = null;
    this.onStep = null;              // footsteps of a `walk` glide
    this.gait = new Gait();
    this.idle = { w: 0, dist: 8 };
    this.orbit = null;
  }

  slide(i) { const s = this.slides[i]; return this.tall && s.mobile ? { ...s, ...s.mobile } : s; }
  point([x, y, z]) { return new THREE.Vector3(x, y ?? (this.ground ? this.ground(x, z, Infinity) : 0) + this.eye, z); }
  view(pos, look, fov) {
    const p = this.point(pos), l = this.point(look);
    return { pos: p, ...anglesTo(p, l), fov, dist: p.distanceTo(l) };
  }
  viewOf(i) {
    const s = this.slide(i);
    const v = { ...this.view(s.pos, s.look, s.fov || 45), sun: s.sun || null, shift: this.shiftOf ? this.shiftOf(i) : [0, 0] };
    if (s.fit && this.fitOf) this.fitOf(i, s, v);
    return v;
  }

  apply(pos, yaw, pitch) {
    this.camera.position.copy(pos);
    this.camera.quaternion.setFromEuler(EUL.set(pitch, yaw, 0, 'YXZ'));
  }
  setBase(v) {
    this.base.pos.copy(v.pos); this.base.yaw = v.yaw; this.base.pitch = v.pitch;
    this.fov = v.fov; this.idle.dist = v.dist;
    if (v.sun) this.sun = [...v.sun];
    if (v.shift) this.shift = [...v.shift];
  }

  placeAt(i) {
    this.index = i;
    this.move = null;
    this.dim = 1;
    const v = this.viewOf(i);
    this.setBase(v);
    this.idle.w = 1;
    this.setOrbit(i);
    this.apply(v.pos, v.yaw, v.pitch);
  }

  // continue from wherever the camera is now (after free exploration)
  syncFromCamera() {
    EUL.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.base.pos.copy(this.camera.position);
    this.base.yaw = EUL.y; this.base.pitch = EUL.x;
    this.fov = this.camera.fov;
    this.idle.w = 0;
  }

  setOrbit(i) {
    const s = this.slide(i), o = s.orbit;
    this.orbit = null;
    if (!o || this.calm) return;
    const c = this.point(o.c || s.look), p = this.base.pos;
    this.orbit = { c, r: o.r ?? Math.hypot(p.x - c.x, p.z - c.z), h: o.h ?? p.y, speed: o.speed ?? 0.08, a: Math.atan2(p.x - c.x, p.z - c.z), w: 0 };
  }

  static curve(pts) {
    const clean = pts.filter((p, k) => k === 0 || p.distanceTo(pts[k - 1]) > 0.02);
    if (clean.length < 2) clean.push(clean[0].clone().add(new THREE.Vector3(0, 0.001, 0)));
    const c = new THREE.CatmullRomCurve3(clean, false, 'centripetal', 0.5);
    // a dense arc-length table: constant speed along the path, no tiny surges between its entries
    c.arcLengthDivisions = clamp(Math.ceil(c.getLength() * 30), 200, 4000);
    c.updateArcLengths();
    return c;
  }

  // the first solid thing the path runs into (within `m` metres), or null
  hit(curve, m = 0.22) {
    const n = clamp(Math.ceil(curve.getLength() / 0.2), 8, 2000), p = new THREE.Vector3();
    for (let k = 0; k <= n; k++) {
      curve.getPointAt(k / n, p);
      for (const b of this.obstacles) {
        if (p.x > b.x0 - m && p.x < b.x1 + m && p.y > b.y0 - m && p.y < b.y1 + m && p.z > b.z0 - m && p.z < b.z1 + m) return { t: k / n, at: p.toArray().map((v) => +v.toFixed(2)), box: b };
      }
    }
    return null;
  }

  authored(i) { // the glide from slide i to slide i + 1
    const s = this.slide(i + 1);
    return Director.curve([this.viewOf(i).pos, ...(s.via || []).map((p) => this.point(p)), this.viewOf(i + 1).pos]);
  }

  // every authored glide that runs through something solid (used by tools/verify.mjs)
  checkPaths() {
    const out = [];
    for (let i = 0; i + 1 < this.slides.length; i++) {
      if (this.slide(i + 1).cut) continue;
      const h = this.hit(this.authored(i), 0.05);
      if (h) out.push({ from: i + 1, to: i + 2, ...h });
    }
    return out;
  }

  glide(from, via, to, { dur, follow = 0.2, hold = null, walk = false, arrive = true } = {}) {
    const curve = Director.curve([from, ...via, to.pos.clone()]), length = curve.getLength();
    dur = dur ?? clamp(1.7 + length / 8, 2.2, 6.5);
    this.move = {
      kind: 'glide', elapsed: 0, duration: dur, curve, length, from, to, follow, hold, walk, arrive,
      a0: { yaw: this.base.yaw, pitch: this.base.pitch }, a1: { yaw: to.yaw, pitch: to.pitch },
      fov0: this.fov, dist0: this.idle.dist, sun0: this.sun && [...this.sun], shift0: [...this.shift],
    };
    return dur + (hold ? hold.t : 0);
  }

  cut(to, { out = 0.55, hold = 0.15, start = to, via = [], dur = 1.2, follow = 0, dive = 0 } = {}) {
    this.syncBase();
    this.move = { kind: 'cut', elapsed: 0, duration: out + hold, out, hold, start, to, via, dur, follow, dive, arrive: true };
    return out + hold + (start === to ? 0.5 : dur);
  }
  syncBase() { this.base.pos.copy(this.camera.position); }

  goTo(j, { direct = false } = {}) {
    j = clamp(j, 0, this.slides.length - 1);
    const i = this.index, s = this.slide(j), to = this.viewOf(j), from = this.camera.position.clone();
    this.index = j;
    this.orbit = null;
    this.dim = 1;
    const next = !direct && j === i + 1, prev = !direct && j === i - 1;
    if (this.calm) return (this.lastDuration = this.cut(to));
    if (next && s.cut) {
      const c = s.cut, start = c.from ? { ...this.view(c.from[0], c.from[1], s.fov || 45), sun: to.sun, shift: to.shift } : to;
      return (this.lastDuration = this.cut(to, { out: c.out ?? 0.8, hold: c.hold ?? 0.25, start, via: (s.via || []).map((p) => this.point(p)), dur: s.duration ?? 3, follow: s.follow ?? 0, dive: c.dive || 0 }));
    }
    const k = this.slide(Math.max(i, j));
    if ((next || prev) && !k.cut) {
      const via = (k.via || []).map((p) => this.point(p));
      const hold = next && k.hold ? { t: k.hold, ...anglesTo(from, this.point(k.holdLook || k.look)) } : null;
      return (this.lastDuration = this.glide(from, prev ? via.reverse() : via, to, { dur: k.duration, follow: k.follow, hold, walk: k.walk }));
    }
    return (this.lastDuration = this.jump(from, to));
  }

  // a far jump: over the top if the way is clear, straight if that is clear, otherwise a cut
  jump(from, to) {
    const d = from.distanceTo(to.pos), ways = [];
    if (d > 10) {
      const top = Math.max(from.y, to.pos.y) + Math.min(12, 2 + d * 0.12);
      ways.push([from.clone().lerp(to.pos, 0.33).setY(top), from.clone().lerp(to.pos, 0.67).setY(top)]);
    }
    if (d < 40) ways.push([]);
    const via = ways.find((w) => !this.hit(Director.curve([from, ...w, to.pos])));
    return via ? this.glide(from, via, to, { dur: clamp(1.8 + d / 16, 2.2, 5), follow: 0.12 }) : this.cut(to);
  }

  // a camera move inside a slide, e.g. from an act: onArrive is not called
  shot(pos, look, fov = this.fov, dur = 2.5, { via = [], follow = 0 } = {}) {
    this.orbit = null;
    this.glide(this.camera.position.clone(), via.map((p) => this.point(p)), { ...this.view(pos, look, fov), sun: this.sun, shift: [...this.shift] }, { dur, follow, arrive: false });
  }

  get moving() { return !!this.move && this.move.arrive; }
  progress() { const m = this.move; return m && m.arrive ? clamp(m.elapsed / (m.duration + (m.hold && m.kind === 'glide' ? m.hold.t : 0)), 0, 1) : 1; }
  stop() { this.move = null; this.dim = 1; }

  finish(m) {
    this.move = null;
    this.dim = 1;
    if (m.to.sun) this.sun = [...m.to.sun];
    this.shift = [...m.to.shift];
    this.idle.w = 0;
    if (m.arrive) { this.setOrbit(this.index); this.onArrive?.(this.index); }
  }

  update(dt, time) {
    const m = this.move;
    if (m) return m.kind === 'cut' ? this.updateCut(m, dt) : this.updateGlide(m, dt);
    this.updateRest(dt, time);
  }

  updateCut(m, dt) {
    m.elapsed += dt;
    if (m.elapsed < m.out) {
      this.dim = 1 - smoothstep(0, m.out, m.elapsed);
      if (m.dive) {
        const k = smoothstep(0, m.out, m.elapsed), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
        this.camera.position.copy(this.base.pos).addScaledVector(fwd, m.dive * k * k);
      }
      return;
    }
    if (m.elapsed < m.out + m.hold) { this.dim = 0; return; }
    // change places while nothing can be seen, then let the picture back in
    this.setBase(m.start);
    this.apply(m.start.pos, m.start.yaw, m.start.pitch);
    this.glide(m.start.pos.clone(), m.via, m.to, { dur: m.start === m.to ? 0.5 : m.dur, follow: m.follow });
    this.move.fadeIn = 0;
    this.dim = 0;
  }

  updateGlide(m, dt) {
    m.elapsed += dt;
    if (m.fadeIn !== undefined) { m.fadeIn += dt; this.dim = smoothstep(0, Math.min(1.2, m.duration), m.fadeIn); }
    const h = m.hold;
    if (h && m.elapsed < h.t) {
      const e = ease(clamp(m.elapsed / (h.t * 0.6), 0, 1));
      this.base.pos.copy(m.from);
      this.base.yaw = m.a0.yaw + angDiff(m.a0.yaw, h.yaw) * e;
      this.base.pitch = lerp(m.a0.pitch, h.pitch, e);
      this.apply(this.base.pos, this.base.yaw, this.base.pitch);
      return;
    }
    const a0 = h || m.a0, t = clamp((m.elapsed - (h ? h.t : 0)) / m.duration, 0, 1), e = ease(t);
    const s = m.length > 1e-3 ? travel(t) : 1, p = m.curve.getPointAt(s);
    let yaw = a0.yaw + angDiff(a0.yaw, m.a1.yaw) * e, pitch = lerp(a0.pitch, m.a1.pitch, e);
    if (m.follow > 0 && m.length > 1.5) {
      // the heading over the last and next 1.5 m, not the instantaneous tangent: no sudden swings in the bends
      const du = Math.min(0.5, 1.5 / m.length);
      const tan = m.curve.getPointAt(Math.min(1, s + du)).sub(m.curve.getPointAt(Math.max(0, s - du))).normalize();
      const flat = Math.hypot(tan.x, tan.z);
      if (flat > 0.15) {
        const d = angDiff(yaw, Math.atan2(-tan.x, -tan.z));
        // lean into the path only while moving forward or sideways: backing up, the camera must not try to turn round
        const w = m.follow * Math.sin(Math.PI * t) ** 2 * smoothstep(-1, 0, Math.cos(d)) * smoothstep(0.15, 0.3, flat);
        yaw += d * w;
        pitch = lerp(pitch, Math.asin(clamp(tan.y, -1, 1)) * 0.5 - 0.03, w * 0.6);
      }
    }
    if (m.walk && this.ground) this.keepToGround(m, s, p, dt, yaw);
    this.fov = lerp(m.fov0, m.to.fov, e);
    this.idle.dist = lerp(m.dist0, m.to.dist, e);
    for (const k of [0, 1]) this.shift[k] = lerp(m.shift0[k], m.to.shift[k], e);
    if (m.to.sun) this.sun = m.sun0 ? [lerp(m.sun0[0], m.to.sun[0], e), m.sun0[1] + (angDiff(m.sun0[1] * DEG, m.to.sun[1] * DEG) / DEG) * e] : [...m.to.sun];
    this.base.pos.copy(p); this.base.yaw = yaw; this.base.pitch = pitch;
    this.apply(p, yaw, pitch);
    if (t >= 1) this.finish(m);
  }

  // Height averaged over half a metre of path: kerbs and stair noses round off. The window closes at both ends, so the
  // start and the arrival match the authored heights exactly.
  keepToGround(m, s, p, dt, yaw) {
    const span = 0.55 * clamp((Math.min(s, 1 - s) * m.length) / 1.1, 0, 1), end = smoothstep(0, 0.12, Math.min(s, 1 - s));
    let y = 0, w = 0;
    for (let k = -2; k <= 2; k++) {
      const q = k ? m.curve.getPointAt(clamp(s + (k * span) / m.length, 0, 1)) : p, wk = 3 - Math.abs(k);
      y += wk * (this.ground(q.x, q.z, q.y - this.eye + 0.45) + this.eye); w += wk;
    }
    p.y = lerp(p.y, y / w, end);
    const speed = ((s - (m.lastS || 0)) * m.length) / Math.max(dt, 1e-3);
    m.lastS = s;
    const g = this.gait.update(dt, speed);
    if (g.step) this.onStep?.(clamp(speed / 5, 0.2, 0.7));
    p.y += g.y * end; p.x += Math.cos(yaw) * g.x * end; p.z -= Math.sin(yaw) * g.x * end;
  }

  updateRest(dt, time) {
    const o = this.orbit, s = this.slide(this.index), b = this.base;
    if (o) {
      o.w = Math.min(1, o.w + dt * 0.4);
      const w = smoothstep(0, 1, o.w);
      o.a += dt * o.speed * w;
      const p = new THREE.Vector3(o.c.x + Math.sin(o.a) * o.r, o.h, o.c.z + Math.cos(o.a) * o.r).lerp(b.pos, 1 - w), l = anglesTo(p, o.c);
      this.apply(p, b.yaw + angDiff(b.yaw, l.yaw) * w, lerp(b.pitch, l.pitch, w));
      return;
    }
    // the slow breathing of someone standing still; smaller up close, or a macro shot would swim
    this.idle.w = Math.min(1, this.idle.w + dt * 0.5);
    const w = this.calm ? 0 : smoothstep(0, 1, this.idle.w) * (s.breathe ?? 1), k = w * clamp(this.idle.dist / 8, 0.01, 3);
    const p = b.pos.clone();
    p.y += Math.sin(time * 0.42) * 0.006 * k;
    p.x += Math.sin(time * 0.21 + 1.3) * 0.008 * k;
    p.z += Math.sin(time * 0.17 + 0.4) * 0.008 * k;
    this.apply(p, b.yaw + (Math.sin(time * 0.19) * 0.0016 + Math.sin(time * 0.07 + 2) * 0.0012) * w, b.pitch + Math.sin(time * 0.23 + 0.7) * 0.0011 * w);
  }
}
