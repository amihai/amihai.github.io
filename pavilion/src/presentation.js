import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';

// Smooth trapezoidal velocity profile (sinusoidal ramps) -> distance fraction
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

// Slides: { pos: [x, y, z], look: [x, y, z], fov, sun: [elevation, azimuth],
//           via: [[x, y, z], ...] waypoints from the previous slide, duration (s), follow (0..1) }
export class GlideDirector {
  constructor(camera, slides, obstacles = []) {
    this.camera = camera;
    this.slides = slides;
    this.obstacles = obstacles;
    this.index = 0;
    this.move = null;
    this.dim = 1;          // 1 = picture fully visible (cuts dip to black)
    this.sun = [...slides[0].sun];
    this.fov = slides[0].fov || 50;
    this.onArrive = null;
    this.rest = { t: 0, w: 0 };
    this.base = { pos: new THREE.Vector3(), yaw: 0, pitch: 0 };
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
    this.sun = [...this.slides[i].sun];
    this.rest.w = 1;
    this.apply(v.pos, v.yaw, v.pitch);
  }

  // continue from wherever the camera is now (after free exploration)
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
    // a dense arc-length table: constant speed along the path, no tiny surges between table entries
    c.arcLengthDivisions = Math.max(200, Math.ceil(c.getLength() * 40));
    c.updateArcLengths();
    return c;
  }

  // does the path stay clear of walls, glass, columns, the roof slab and the plinth? (0.25 m of clearance)
  clear(curve) {
    const n = Math.max(8, Math.ceil(curve.getLength() / 0.2));
    const p = new THREE.Vector3(), m = 0.25;
    for (let k = 1; k < n; k++) {
      curve.getPointAt(k / n, p);
      for (const b of this.obstacles) {
        if (p.x > b.x0 - m && p.x < b.x1 + m && p.y > b.y0 - m && p.y < b.y1 + m && p.z > b.z0 - m && p.z < b.z1 + m) return false;
      }
    }
    return true;
  }

  goTo(j, { direct = false, duration } = {}) {
    j = clamp(j, 0, this.slides.length - 1);
    const i = this.index;
    const from = this.camera.position.clone();
    const to = this.viewOf(j);
    let follow = 0.3;
    let dur = duration;
    let curve = null;
    this.dim = 1;
    if (!direct && (j === i + 1 || j === i - 1)) {
      // the authored walk between neighbouring slides (played backwards when going back)
      const s = this.slides[Math.max(i, j)];
      const via = (s.via || []).map((p) => new THREE.Vector3(...p));
      curve = GlideDirector.curve([from, ...(j > i ? via : via.reverse()), to.pos.clone()]);
      follow = s.follow ?? follow;
      dur = dur ?? s.duration;
    } else {
      // a jump: a short glide if the way is clear (lifted over the floor plan when far), otherwise a cut
      const d = from.distanceTo(to.pos);
      const cands = [];
      if (d > 10) {
        const lift = Math.min(9, 2 + d * 0.12);
        const m1 = from.clone().lerp(to.pos, 0.33); m1.y = Math.max(from.y, to.pos.y) + lift;
        const m2 = from.clone().lerp(to.pos, 0.67); m2.y = Math.max(from.y, to.pos.y) + lift;
        cands.push(GlideDirector.curve([from, m1, m2, to.pos.clone()]));
      }
      if (d < 40) cands.push(GlideDirector.curve([from, to.pos.clone()]));
      curve = cands.find((c) => this.clear(c)) || null;
      follow = 0.15;
      if (curve) dur = dur ?? clamp(1.8 + d / 14, 2.2, 5);
    }
    if (!curve) {
      this.move = { kind: 'cut', to: j, elapsed: 0, duration: 1.5, view: to, sun1: [...this.slides[j].sun], switched: false };
      this.index = j;
      return;
    }
    this.move = {
      kind: 'glide', to: j, elapsed: 0, duration: dur ?? 2.6, curve, length: curve.getLength(),
      a0: { yaw: this.base.yaw, pitch: this.base.pitch }, a1: { yaw: to.yaw, pitch: to.pitch },
      fov0: this.fov, fov1: to.fov, sun0: [...this.sun], sun1: [...this.slides[j].sun], follow,
    };
    this.index = j;
  }

  get moving() { return !!this.move; }
  progress() { return this.move ? clamp(this.move.elapsed / this.move.duration, 0, 1) : 1; }
  stop() { this.move = null; this.dim = 1; }

  // dip to black, change places while the screen is dark, fade back in
  updateCut(m, dt) {
    m.elapsed += dt;
    const t = clamp(m.elapsed / m.duration, 0, 1);
    if (t >= 0.4 && !m.switched) {
      m.switched = true;
      const v = m.view;
      this.base.pos.copy(v.pos); this.base.yaw = v.yaw; this.base.pitch = v.pitch;
      this.fov = v.fov;
      this.sun = [...m.sun1];
      this.apply(v.pos, v.yaw, v.pitch);
    }
    this.dim = t < 0.4 ? 1 - smoothstep(0, 0.36, t) : smoothstep(0.46, 1, t);
    if (t >= 1) {
      this.move = null;
      this.dim = 1;
      this.rest.w = 0;
      if (this.onArrive) this.onArrive(this.index);
    }
  }

  update(dt, time) {
    const m = this.move;
    if (m && m.kind === 'cut') { this.updateCut(m, dt); if (this.move) return; }
    else if (m) {
      m.elapsed += dt;
      const t = clamp(m.elapsed / m.duration, 0, 1);
      const s = travel(t);
      const u = m.length > 1e-4 ? s : 1;
      const p = m.curve.getPointAt(clamp(u, 0, 1));
      const e = ease(t);
      let yaw = m.a0.yaw + angDiff(m.a0.yaw, m.a1.yaw) * e;
      let pitch = lerp(m.a0.pitch, m.a1.pitch, e);
      // in the middle of a walk the view turns partly toward where we are going
      if (m.follow > 0 && m.length > 1.5) {
        // heading over the next/last 1.5 m (not the instantaneous tangent): no sudden swings at the bends
        const du = Math.min(0.5, 1.5 / m.length);
        const tan = m.curve.getPointAt(Math.min(1, u + du)).sub(m.curve.getPointAt(Math.max(0, u - du))).normalize();
        const h = Math.hypot(tan.x, tan.z);
        if (h > 0.2) {
          const pathYaw = Math.atan2(-tan.x, -tan.z);
          const d = angDiff(yaw, pathYaw);
          // lean into the path only when moving forward or sideways; backing up, the pull fades out, or the view would
          // snap round where `d` passes 180 degrees
          const w = m.follow * Math.pow(Math.sin(Math.PI * t), 2) * smoothstep(-1, 0, Math.cos(d)) * smoothstep(0.2, 0.35, h);
          yaw += d * w;
          pitch = lerp(pitch, Math.asin(clamp(tan.y, -1, 1)) * 0.5 - 0.03, w * 0.6);
        }
      }
      this.fov = lerp(m.fov0, m.fov1, e);
      this.sun = [lerp(m.sun0[0], m.sun1[0], e), m.sun0[1] + angDiff(m.sun0[1] * Math.PI / 180, m.sun1[1] * Math.PI / 180) * 180 / Math.PI * e];
      this.base.pos.copy(p); this.base.yaw = yaw; this.base.pitch = pitch;
      this.rest.w = 0;
      this.apply(p, yaw, pitch);
      if (t >= 1) {
        this.move = null;
        this.sun = [...m.sun1];
        if (this.onArrive) this.onArrive(this.index);
      }
      return;
    }
    // at rest: the slow breathing of someone standing still
    this.rest.w = Math.min(1, this.rest.w + dt * 0.5);
    const w = smoothstep(0, 1, this.rest.w);
    const t = time;
    const p = this.base.pos.clone();
    p.y += Math.sin(t * 0.42) * 0.006 * w;
    p.x += Math.sin(t * 0.21 + 1.3) * 0.008 * w;
    p.z += Math.sin(t * 0.17 + 0.4) * 0.008 * w;
    const yaw = this.base.yaw + (Math.sin(t * 0.19) * 0.0016 + Math.sin(t * 0.07 + 2.0) * 0.0012) * w;
    const pitch = this.base.pitch + Math.sin(t * 0.23 + 0.7) * 0.0011 * w;
    this.apply(p, yaw, pitch);
  }
}

// ---------------- slide panel rendering ----------------
export function renderSlide(el, slide, index, total) {
  el.className = 'panel layout-' + (slide.layout === 'hero' ? 'center hero' : slide.layout) + (slide.panelClass ? ' ' + slide.panelClass : '');
  const n = String(index + 1).padStart(2, '0');
  el.querySelector('#slide-kicker').innerHTML = slide.kicker || '';
  el.querySelector('#slide-title').innerHTML = slide.title || '';
  const body = el.querySelector('#slide-body');
  let html = '';
  // noteFirst: the credit line sits right under the title (keeps the bottom of a hero slide clear of the scene)
  if (slide.note && slide.noteFirst) html += `<p class="note first">${slide.note}</p>`;
  for (const [i, p] of (slide.body || []).entries()) html += `<p class="body" style="transition-delay:${0.25 + i * 0.12}s">${p}</p>`;
  if (slide.lesson) html += `<p class="lesson">${slide.lesson}</p>`;
  if (slide.note && !slide.noteFirst) html += `<p class="note">${slide.note}</p>`;
  body.innerHTML = html;
  el.querySelector('#slide-folio').textContent = slide.layout === 'hero' ? '' : `${n} / ${String(total).padStart(2, '0')}`;
}
