import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

// The D3GENERATE glide director: authored camera glides between slides, short lifted glides for jumps,
// a gentle "breathing" camera at rest.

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
    this.lastDuration = 0;
  }

  viewOf(i) {
    const s = this.slides[i];
    const pos = new THREE.Vector3(...s.pos);
    return { pos, ...anglesTo(pos, new THREE.Vector3(...s.look)), fov: s.fov || 50 };
  }

  apply(pos, yaw, pitch) {
    this.camera.position.copy(pos);
    EUL.set(pitch, yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(EUL);
  }

  placeAt(i) {
    this.index = i;
    this.move = null;
    const v = this.viewOf(i);
    this.base.pos.copy(v.pos); this.base.yaw = v.yaw; this.base.pitch = v.pitch;
    this.fov = v.fov;
    this.rest.w = 1;
    this.apply(v.pos, v.yaw, v.pitch);
  }

  syncFromCamera() {
    EUL.setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.base.pos.copy(this.camera.position);
    this.base.yaw = EUL.y; this.base.pitch = EUL.x;
    this.rest.w = 0;
  }

  static curve(pts) {
    const clean = pts.filter((p, k) => k === 0 || p.distanceTo(pts[k - 1]) > 0.05);
    if (clean.length < 2) clean.push(clean[0].clone().add(new THREE.Vector3(0, 0.001, 0)));
    const c = new THREE.CatmullRomCurve3(clean, false, 'centripetal', 0.5);
    c.arcLengthDivisions = Math.max(200, Math.ceil(c.getLength() * 20));
    c.updateArcLengths();
    return c;
  }

  // the glide duration a move to slide j would take (used by the acts to time their animation)
  durationTo(j, direct) {
    const s = this.slides[j];
    if (!direct) return s.duration ?? 3;
    const d = this.camera.position.distanceTo(new THREE.Vector3(...s.pos));
    return clamp(1.8 + d / 18, 2.2, 5);
  }

  goTo(j, { direct = false } = {}) {
    j = clamp(j, 0, this.slides.length - 1);
    const i = this.index;
    const from = this.camera.position.clone();
    const to = this.viewOf(j);
    let follow = 0.15, dur, curve, hold = null;
    if (!direct && (j === i + 1 || j === i - 1)) {
      const s = this.slides[Math.max(i, j)];
      const via = (s.via || []).map((p) => new THREE.Vector3(...p));
      curve = GlideDirector.curve([from, ...(j > i ? via : via.reverse()), to.pos.clone()]);
      follow = s.follow ?? 0.15;
      dur = s.duration ?? 3;
      // going forward, the camera can first stay and turn to watch something (`hold` s, toward `holdLook`)
      if (j > i && s.hold) hold = { t: s.hold, ...anglesTo(from, new THREE.Vector3(...s.holdLook)) };
    } else {
      const d = from.distanceTo(to.pos);
      const lift = Math.min(14, 2 + d * 0.12);
      const m1 = from.clone().lerp(to.pos, 0.33); m1.y = Math.max(from.y, to.pos.y) + lift;
      const m2 = from.clone().lerp(to.pos, 0.67); m2.y = Math.max(from.y, to.pos.y) + lift;
      curve = d > 10 ? GlideDirector.curve([from, m1, m2, to.pos.clone()]) : GlideDirector.curve([from, to.pos.clone()]);
      dur = clamp(1.8 + d / 18, 2.2, 5);
    }
    this.lastDuration = dur + (hold ? hold.t : 0);
    this.move = {
      elapsed: 0, duration: dur, hold, from, curve, length: curve.getLength(),
      a0: { yaw: this.base.yaw, pitch: this.base.pitch }, a1: { yaw: to.yaw, pitch: to.pitch },
      fov0: this.fov, fov1: to.fov, follow,
    };
    this.index = j;
  }

  get moving() { return !!this.move; }
  progress() { return this.move ? clamp(this.move.elapsed / (this.move.duration + (this.move.hold ? this.move.hold.t : 0)), 0, 1) : 1; }
  stop() { this.move = null; }

  update(dt, time) {
    const m = this.move;
    if (m) {
      m.elapsed += dt;
      const h = m.hold;
      if (h && m.elapsed < h.t) {
        const e = ease(clamp(m.elapsed / (h.t * 0.6), 0, 1));
        this.base.pos.copy(m.from);
        this.base.yaw = m.a0.yaw + angDiff(m.a0.yaw, h.yaw) * e;
        this.base.pitch = lerp(m.a0.pitch, h.pitch, e);
        this.rest.w = 0;
        this.apply(this.base.pos, this.base.yaw, this.base.pitch);
        return;
      }
      const a0 = h || m.a0;
      const t = clamp((m.elapsed - (h ? h.t : 0)) / m.duration, 0, 1);
      const u = m.length > 1e-4 ? travel(t) : 1;
      const p = m.curve.getPointAt(clamp(u, 0, 1));
      const e = ease(t);
      let yaw = a0.yaw + angDiff(a0.yaw, m.a1.yaw) * e;
      let pitch = lerp(a0.pitch, m.a1.pitch, e);
      if (m.follow > 0 && m.length > 1.5) {
        const du = Math.min(0.5, 1.5 / m.length);
        const tan = m.curve.getPointAt(Math.min(1, u + du)).sub(m.curve.getPointAt(Math.max(0, u - du))).normalize();
        const flat = Math.hypot(tan.x, tan.z);
        if (flat > 0.15) {
          const pathYaw = Math.atan2(-tan.x, -tan.z);
          const d = angDiff(yaw, pathYaw);
          // lean into the path only when flying forward or sideways; backing up, the camera must not try to
          // turn around (and the ±180° wrap of `d` would snap it), so the pull fades out smoothly
          const w = m.follow * Math.pow(Math.sin(Math.PI * t), 2) * smoothstep(-1, 0, Math.cos(d)) * smoothstep(0.15, 0.3, flat);
          yaw += d * w;
          pitch = lerp(pitch, Math.asin(clamp(tan.y, -1, 1)) * 0.5 - 0.03, w * 0.6);
        }
      }
      this.fov = lerp(m.fov0, m.fov1, e);
      this.base.pos.copy(p); this.base.yaw = yaw; this.base.pitch = pitch;
      this.rest.w = 0;
      this.apply(p, yaw, pitch);
      if (t >= 1) {
        this.move = null;
        if (this.onArrive) this.onArrive(this.index);
      }
      return;
    }
    this.rest.w = Math.min(1, this.rest.w + dt * 0.5);
    const w = smoothstep(0, 1, this.rest.w);
    const p = this.base.pos.clone();
    p.y += Math.sin(time * 0.42) * 0.012 * w;
    p.x += Math.sin(time * 0.21 + 1.3) * 0.016 * w;
    p.z += Math.sin(time * 0.17 + 0.4) * 0.016 * w;
    const yaw = this.base.yaw + (Math.sin(time * 0.19) * 0.002 + Math.sin(time * 0.07 + 2.0) * 0.0015) * w;
    const pitch = this.base.pitch + Math.sin(time * 0.23 + 0.7) * 0.0014 * w;
    this.apply(p, yaw, pitch);
  }
}

// ---------------- slide panel ----------------
export function renderSlide(el, slide, index, total) {
  el.className = 'panel layout-' + (slide.layout === 'hero' ? 'center hero' : slide.layout) + (slide.panelClass ? ' ' + slide.panelClass : '');
  const n = String(index + 1).padStart(2, '0');
  el.querySelector('#slide-kicker').innerHTML = slide.kicker || '';
  el.querySelector('#slide-title').innerHTML = slide.title || '';
  const body = el.querySelector('#slide-body');
  let html = '';
  for (const [i, p] of (slide.body || []).entries()) html += `<p class="body" style="transition-delay:${0.25 + i * 0.12}s">${p}</p>`;
  if (slide.extra) html += `<div class="extra">${slide.extra}</div>`;
  if (slide.lesson) html += `<p class="lesson">${slide.lesson}</p>`;
  if (slide.note) html += `<p class="note">${slide.note}</p>`;
  body.innerHTML = html;
  el.querySelector('#slide-folio').textContent = slide.layout === 'hero' ? '' : `${n} / ${String(total).padStart(2, '0')}`;
}
