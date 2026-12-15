import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

// The D3GENERATE glide director, extended for a film: authored glides between slides, cuts that dip to a colour
// (black, or the colour of paper), "shots" inside a slide (the camera moves again at set times) and a slow orbit at rest.

function travel(t, a = 0.3) {
  const V = 1 / (1 - a);
  const ramp = (x) => V * (x / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * x) / a));
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < a) return ramp(t);
  if (t > 1 - a) return 1 - ramp(1 - t);
  return ramp(a) + V * (t - a);
}
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const TAU = Math.PI * 2;
function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
}
function anglesTo(from, to) {
  const d = new THREE.Vector3().subVectors(to, from).normalize();
  return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(clamp(d.y, -1, 1)) };
}
const EUL = new THREE.Euler(0, 0, 0, 'YXZ');
const V3 = (a) => new THREE.Vector3(...a);

export class GlideDirector {
  constructor(camera, slides) {
    this.camera = camera;
    this.slides = slides;
    this.index = 0;
    this.move = null;
    this.fov = slides[0].fov || 50;
    this.onArrive = null;
    this.rest = { w: 0 };
    this.base = { pos: new THREE.Vector3(), yaw: 0, pitch: 0 };
    this.dim = 1;                       // 1 = picture visible; cuts dip to `dipColor`
    this.dipColor = [0, 0, 0];
    this.lastDuration = 3;
    this.orbit = null;                  // { c, r, h, speed, a, w }
  }

  view(pos, look, fov = 50) { const p = V3(pos); return { pos: p, ...anglesTo(p, V3(look)), fov }; }
  viewOf(i) { const s = this.slides[i]; return this.view(s.pos, s.look, s.fov || 50); }

  apply(pos, yaw, pitch) {
    this.camera.position.copy(pos);
    EUL.set(pitch, yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(EUL);
  }
  setBase(v) { this.base.pos.copy(v.pos); this.base.yaw = v.yaw; this.base.pitch = v.pitch; this.fov = v.fov; }

  placeAt(i) {
    this.index = i;
    this.move = null;
    this.dim = 1;
    const v = this.viewOf(i);
    this.setBase(v);
    this.rest.w = 1;
    this.setOrbit(i);
    this.apply(v.pos, v.yaw, v.pitch);
  }

  syncFromCamera() {
    EUL.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.base.pos.copy(this.camera.position);
    this.base.yaw = EUL.y; this.base.pitch = EUL.x;
    this.rest.w = 0;
  }

  setOrbit(i) {
    const o = this.slides[i].orbit;
    if (!o) { this.orbit = null; return; }
    const c = V3(o.c);
    const a = Math.atan2(this.base.pos.x - c.x, this.base.pos.z - c.z);
    this.orbit = { c, r: o.r, h: o.h, speed: o.speed, a, w: 0, a0: a };
  }

  static curve(pts) {
    const clean = pts.filter((p, k) => k === 0 || p.distanceTo(pts[k - 1]) > 0.02);
    if (clean.length < 2) clean.push(clean[0].clone().add(new THREE.Vector3(0, 0.001, 0)));
    const c = new THREE.CatmullRomCurve3(clean, false, 'centripetal', 0.5);
    c.arcLengthDivisions = Math.max(200, Math.ceil(c.getLength() * 30));
    c.updateArcLengths();
    return c;
  }

  glide(from, via, to, dur, follow, { arrive = true, dipFrom = null } = {}) {
    const curve = GlideDirector.curve([from, ...via, to.pos.clone()]);
    this.move = {
      elapsed: 0, duration: dur, curve, length: curve.getLength(), arrive, dipFrom,
      a0: { yaw: this.base.yaw, pitch: this.base.pitch }, a1: { yaw: to.yaw, pitch: to.pitch },
      fov0: this.fov, fov1: to.fov, follow,
    };
  }

  goTo(j, { direct = false } = {}) {
    j = clamp(j, 0, this.slides.length - 1);
    const i = this.index;
    const s = this.slides[j];
    const to = this.viewOf(j);
    this.index = j;
    this.orbit = null;
    const adjacentForward = !direct && j === i + 1;
    if (s.cut && adjacentForward) {
      // dip to a colour, jump to the slide's own starting point, glide in while the picture returns
      this.dipColor = s.cut.color || [0, 0, 0];
      const start = s.cut.from ? this.view(s.cut.from[0], s.cut.from[1], s.fov || 50) : to;
      const dur = s.duration ?? 3;
      this.move = { kind: 'cut', elapsed: 0, out: s.cut.out ?? 1.0, hold: s.cut.hold ?? 0.3, start, to, via: (s.via || []).map(V3), dur, follow: s.follow ?? 0, dive: s.cut.dive || 0 };
      this.syncFromCamera();
      this.lastDuration = this.move.out + this.move.hold + dur;
      return;
    }
    const from = this.camera.position.clone();
    if (!direct && (j === i + 1 || j === i - 1) && !s.cut && !(this.slides[i].cut && j < i)) {
      const k = this.slides[Math.max(i, j)];
      const via = (k.via || []).map(V3);
      this.lastDuration = k.duration ?? 3;
      this.glide(from, j > i ? via : via.reverse(), to, this.lastDuration, k.follow ?? 0.15);
    } else {
      // a jump (or going back across a cut): a short dip to black
      this.dipColor = [0, 0, 0];
      this.move = { kind: 'cut', elapsed: 0, out: 0.6, hold: 0.15, start: to, to, via: [], dur: 1.2, follow: 0 };
      this.lastDuration = 0.6 + 0.15 + 1.2;
    }
  }

  // a camera move inside a slide (does not fire onArrive)
  shot(pos, look, fov, dur, via = [], follow = 0) {
    this.orbit = null;
    this.glide(this.camera.position.clone(), via.map(V3), this.view(pos, look, fov), dur, follow, { arrive: false });
  }

  get moving() { return !!this.move && this.move.arrive !== false; }
  get busy() { return !!this.move; }
  progress() {
    const m = this.move;
    if (!m) return 1;
    if (m.kind === 'cut') return clamp(m.elapsed / (m.out + m.hold + m.dur), 0, 1);
    return clamp(m.elapsed / m.duration, 0, 1);
  }
  stop() { this.move = null; this.dim = 1; }

  update(dt, time) {
    const m = this.move;
    if (m && m.kind === 'cut') {
      m.elapsed += dt;
      if (m.elapsed < m.out) {
        this.dim = 1 - smoothstep(0, m.out, m.elapsed);
        if (m.dive) {
          // dive forward (into the paper) while the picture dips
          const k = smoothstep(0, m.out, m.elapsed);
          const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
          this.camera.position.copy(this.base.pos).addScaledVector(fwd, m.dive * k * k);
        }
        return;
      }
      if (m.elapsed < m.out + m.hold) { this.dim = 0; return; }
      // switch to the start pose and continue as a glide
      this.setBase(m.start);
      this.apply(m.start.pos, m.start.yaw, m.start.pitch);
      this.glide(m.start.pos.clone(), m.via, m.to, m.dur, m.follow, { dipFrom: m.out + m.hold });
      this.move.fadeIn = 0;
      return;
    }
    if (m) {
      m.elapsed += dt;
      if (m.fadeIn !== undefined) { m.fadeIn += dt; this.dim = smoothstep(0, 1.4, m.fadeIn); }
      const t = clamp(m.elapsed / m.duration, 0, 1);
      const u = m.length > 1e-4 ? travel(t) : 1;
      const p = m.curve.getPointAt(clamp(u, 0, 1));
      const e = ease(t);
      let yaw = m.a0.yaw + angDiff(m.a0.yaw, m.a1.yaw) * e;
      let pitch = lerp(m.a0.pitch, m.a1.pitch, e);
      if (m.follow > 0 && m.length > 1.0) {
        const du = Math.min(0.5, 1.0 / m.length);
        const tan = m.curve.getPointAt(Math.min(1, u + du)).sub(m.curve.getPointAt(Math.max(0, u - du))).normalize();
        if (Math.hypot(tan.x, tan.z) > 0.2) {
          const pathYaw = Math.atan2(-tan.x, -tan.z);
          const w = m.follow * Math.pow(Math.sin(Math.PI * t), 2);
          yaw += angDiff(yaw, pathYaw) * w;
          pitch = lerp(pitch, Math.asin(clamp(tan.y, -1, 1)) * 0.5, w * 0.6);
        }
      }
      this.fov = lerp(m.fov0, m.fov1, e);
      this.base.pos.copy(p); this.base.yaw = yaw; this.base.pitch = pitch;
      this.rest.w = 0;
      this.apply(p, yaw, pitch);
      if (t >= 1) {
        this.move = null;
        this.dim = 1;
        if (m.arrive !== false) { this.setOrbit(this.index); if (this.onArrive) this.onArrive(this.index); }
      }
      return;
    }
    // at rest: a slow orbit (if the slide has one) or the breathing of someone standing still
    const o = this.orbit;
    if (o) {
      o.w = Math.min(1, o.w + dt * 0.4);
      const w = smoothstep(0, 1, o.w);
      o.a += dt * o.speed * w;
      const p = new THREE.Vector3(o.c.x + Math.sin(o.a) * o.r, lerp(this.base.pos.y, o.h, w), o.c.z + Math.cos(o.a) * o.r);
      const look = anglesTo(p, o.c);
      const dyaw = angDiff(this.base.yaw, look.yaw);
      this.apply(p, this.base.yaw + dyaw * w, lerp(this.base.pitch, look.pitch, w));
      return;
    }
    this.rest.w = Math.min(1, this.rest.w + dt * 0.5);
    const w = smoothstep(0, 1, this.rest.w);
    const p = this.base.pos.clone();
    p.y += Math.sin(time * 0.42) * 0.006 * w;
    p.x += Math.sin(time * 0.21 + 1.3) * 0.008 * w;
    p.z += Math.sin(time * 0.17 + 0.4) * 0.008 * w;
    const yaw = this.base.yaw + (Math.sin(time * 0.19) * 0.0016 + Math.sin(time * 0.07 + 2.0) * 0.0012) * w;
    const pitch = this.base.pitch + Math.sin(time * 0.23 + 0.7) * 0.0011 * w;
    this.apply(p, yaw, pitch);
  }
}
