import * as THREE from 'three';
import { EYE } from './world.js';
import { clamp, lerp, smoothstep } from './util.js';
import { sunDirection } from './atmosphere.js';
import { terrainHeight } from './terrain.js';

// Smooth trapezoidal velocity profile (sinusoidal ramps) -> distance fraction
function travel(t, a = 0.24) {
  const V = 1 / (1 - a);
  const ramp = (x) => V * (x / 2 - (a / (2 * Math.PI)) * Math.sin((Math.PI * x) / a));
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < a) return ramp(t);
  if (t > 1 - a) return 1 - ramp(1 - t);
  return ramp(a) + V * (t - a);
}

const tmpM = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
function lookQuat(from, to) {
  tmpM.lookAt(from, to, UP);
  return new THREE.Quaternion().setFromRotationMatrix(tmpM);
}

export class Director {
  constructor(camera, world, slides) {
    this.camera = camera;
    this.world = world;
    this.slides = slides;
    this.index = 0;
    this.move = null;
    this.duration = 5;
    this.sun = slides[0].sun;
    this.onArrive = null;
  }

  viewOf(i) {
    const s = this.slides[i];
    const [x, y, z] = s.pos;
    const gy = y === 'low' ? terrainHeight(x, z) + EYE : (y ?? this.world.topAt(x, z) + EYE);
    const pos = new THREE.Vector3(x, gy, z);
    let look;
    if (s.look) look = new THREE.Vector3(...s.look);
    else {
      const d = sunDirection(s.sun);
      look = pos.clone().add(new THREE.Vector3(d.x, 0, d.z).normalize().multiplyScalar(100)).add(new THREE.Vector3(0, 6, 0));
    }
    return { pos, quat: lookQuat(pos, look) };
  }

  placeAt(i) {
    this.index = i;
    if (this.rest) this.rest.idx = -1;
    const v = this.viewOf(i);
    this.camera.position.copy(v.pos);
    this.camera.quaternion.copy(v.quat);
    this.sun = this.slides[i].sun;
    this.move = null;
  }

  groundPoint(x, z, mode) {
    return new THREE.Vector3(x, (mode === 'low' ? terrainHeight(x, z) : this.world.topAt(x, z)) + EYE, z);
  }

  // Walk along the slide paths to slide j (adjacent) or fly (jumps / returning from explore)
  goTo(j, { duration = this.duration, fly = false } = {}) {
    j = clamp(j, 0, this.slides.length - 1);
    const from = this.camera.position.clone();
    const target = this.viewOf(j);
    const pts = [from];
    const i = this.index;
    let ground = !fly;
    if (!fly && j === i + 1) {
      for (const [x, z, mode] of this.slides[j].path) pts.push(this.groundPoint(x, z, mode));
    } else if (!fly && j === i - 1) {
      for (const [x, z, mode] of [...this.slides[i].path].reverse()) pts.push(this.groundPoint(x, z, mode));
    } else {
      ground = false;
      const dist = from.distanceTo(target.pos);
      const lift = Math.min(35, 4 + dist * 0.25);
      const m1 = from.clone().lerp(target.pos, 0.3); m1.y = Math.max(from.y, target.pos.y) + lift * 0.85;
      const m2 = from.clone().lerp(target.pos, 0.7); m2.y = Math.max(from.y, target.pos.y) + lift * 0.85;
      if (dist > 3) pts.push(m1, m2);
    }
    pts.push(target.pos.clone());
    // drop near-duplicate points
    const clean = pts.filter((p, k) => k === 0 || p.distanceTo(pts[k - 1]) > 0.3);
    if (clean.length < 2) clean.push(target.pos.clone().add(new THREE.Vector3(0, 0.001, 0)));
    const curve = new THREE.CatmullRomCurve3(clean, false, 'centripetal', 0.5);
    this.move = {
      from: j, to: j, start: performance.now(), duration: duration * 1000,
      curve, length: curve.getLength(), qStart: this.camera.quaternion.clone(), qEnd: target.quat,
      sunFrom: this.sun, sunTo: this.slides[j].sun, ground, bob: 0, lastS: 0,
    };
    this.index = j;
  }

  get moving() { return !!this.move; }

  progress() {
    if (!this.move) return 1;
    return clamp((performance.now() - this.move.start) / this.move.duration, 0, 1);
  }

  stop() { this.move = null; if (this.rest) this.rest.idx = -1; }

  // idle: ride moving surfaces (floating dock) + subtle breathing so the view feels alive
  idle(dt) {
    const s = this.slides[this.index];
    if (!this.rest) this.rest = { t: 0, base: this.camera.position.clone(), q: this.camera.quaternion.clone(), idx: -1 };
    const r = this.rest;
    if (r.idx !== this.index) { r.idx = this.index; r.base.copy(this.camera.position); r.q.copy(this.camera.quaternion); r.t = 0; r.ground = undefined; }
    r.t += dt;
    const k = Math.min(1, r.t / 2);
    const ground = s.pos[1] == null ? this.world.groundAt(r.base.x, r.base.z, r.base.y - EYE + 0.45).y + EYE : r.base.y;
    const y = r.ground === undefined ? ground : lerp(r.ground, ground, 1 - Math.exp(-dt * 6));
    r.ground = y;
    const breathe = Math.sin(r.t * 1.6) * 0.008 * k;
    this.camera.position.set(r.base.x, y + breathe, r.base.z);
    const yaw = Math.sin(r.t * 0.23) * 0.004 * k, pitch = Math.sin(r.t * 0.31 + 1.0) * 0.0025 * k;
    this.camera.quaternion.copy(r.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')));
  }

  update(dt = 1 / 60) {
    const m = this.move;
    if (!m) { this.idle(dt); return; }
    if (this.rest) this.rest.idx = -1;
    const t = this.progress();
    const s = travel(t);
    const p = m.curve.getPointAt(s);
    if (m.ground) {
      const gy = this.world.groundAt(p.x, p.z, p.y - EYE + 0.45).y + EYE;
      p.y = Math.max(p.y, gy - 0.05);
      p.y = lerp(p.y, gy, 0.85);
    }
    // footsteps
    const ds = (s - m.lastS) * m.length;
    m.lastS = s;
    m.bob += ds;
    const speed = ds / Math.max(dt, 1e-3);
    const amp = m.ground ? 0.032 * smoothstep(0.3, 1.6, speed) * (1 - smoothstep(5, 11, speed) * 0.7) : 0;
    const ahead = m.curve.getPointAt(Math.min(s + 0.06, 1));
    const dir = ahead.clone().sub(p);
    let qPath = m.qEnd;
    if (dir.lengthSq() > 1e-4) {
      dir.y = Math.min(dir.y, 0) - 0.08 * dir.length();
      qPath = lookQuat(p, p.clone().add(dir));
    }
    const w = Math.pow(Math.sin(Math.PI * t), 0.9) * 0.82;
    const base = m.qStart.clone().slerp(m.qEnd, smoothstep(0.42, 1.0, t));
    const q = base.slerp(qPath, w);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    p.y += Math.sin((m.bob / 1.55) * Math.PI * 2) * amp;
    p.addScaledVector(right, Math.sin((m.bob / 1.55) * Math.PI) * amp * 0.45);
    this.camera.position.copy(p);
    this.camera.quaternion.copy(q);
    this.sun = lerp(m.sunFrom, m.sunTo, smoothstep(0, 1, t));
    if (t >= 1) {
      this.move = null;
      this.sun = m.sunTo;
      if (this.onArrive) this.onArrive(this.index);
    }
  }
}

// ---------------- slide panel rendering ----------------
export function renderSlide(el, slide, index, total) {
  el.className = 'panel layout-' + (slide.layout === 'hero' ? 'center hero' : slide.layout);
  el.querySelector('#slide-kicker').innerHTML = slide.kicker || '';
  el.querySelector('#slide-title').innerHTML = slide.title || '';
  el.querySelector('#slide-subtitle').innerHTML = slide.subtitle || '';
  el.querySelector('#slide-subtitle').style.display = slide.subtitle ? '' : 'none';
  const body = el.querySelector('#slide-body');
  let html = '';
  if (slide.bullets) html += '<ul>' + slide.bullets.map((b, i) => `<li style="transition-delay:${0.25 + i * 0.12}s">${b}</li>`).join('') + '</ul>';
  if (slide.cycle) {
    html += '<div class="cycle">' + slide.cycle.map((c, i) =>
      `<span class="step" style="transition-delay:${0.2 + i * 0.12}s">${c}</span>` +
      `<span class="arrow" style="transition-delay:${0.26 + i * 0.12}s">${i < slide.cycle.length - 1 ? '→' : '↺'}</span>`).join('') + '</div>';
  }
  if (slide.levels) {
    html += '<div class="levels">' + slide.levels.map(([n, t, d], i) =>
      `<div class="level" style="transition-delay:${0.2 + i * 0.15}s"><div class="n">${n}</div><div class="t">${t}</div><div class="d">${d}</div></div>`).join('') + '</div>';
  }
  if (slide.note) html += `<p class="cycle-note">${slide.note}</p>`;
  if (slide.chips && slide.chips.length) html += '<div class="chips">' + slide.chips.map((c) => `<span class="chip">${c}</span>`).join('') + '</div>';
  body.innerHTML = html;
}
