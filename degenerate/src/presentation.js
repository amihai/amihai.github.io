import * as THREE from 'three';
import { EYE } from './world.js';
import { clamp, lerp, smoothstep, Gait } from './util.js';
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

const TAU = Math.PI * 2;
const tmpM = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const EUL = new THREE.Euler(0, 0, 0, 'YXZ');
function lookQuat(from, to) {
  tmpM.lookAt(from, to, UP);
  return new THREE.Quaternion().setFromRotationMatrix(tmpM);
}
function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return d;
}
function anglesOf(q) {
  EUL.setFromQuaternion(q, 'YXZ');
  return { yaw: EUL.y, pitch: EUL.x, roll: EUL.z };
}
// smooth max / min (C1 instead of a kink where the arguments cross)
const SK = 0.06;
const smax = (a, b) => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + SK * SK));
const smin = (a, b) => 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + SK * SK));

// Camera choreography: walks / flies between slides, scripted transitions (wading, swimming, diving,
// climbing), idle motion (breathing on land, floating on the swell in the water).
//
// Script keys: { t (s), p: [x, z], y: 'low' | 'top' | ['water', off] | ['abs', y],
//                look: [x, y, z] | { path: true, pitch } | { yaw, pitch }, fx: effect of the segment that starts here }
// fx: 'walk' | 'wade' (step splashes) | 'swim' (strokes) | 'dunk' | 'climb' (rung rhythm)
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
    this.ocean = null;    // water heights (set by main)
    this.time = 0;        // world time, kept in sync by main
    this.onSplash = null; // (x, y, z, strength, small, opts)
    this.spring = { y: 0, v: 0, inst: 0, ok: false };
    this.tilt = { p: 0, r: 0 };
    this.gait = new Gait();
    this.base = { yaw: 0, pitch: 0, roll: 0 }; // orientation before the wave tilt
  }

  waterAt(x, z) { return this.ocean ? this.ocean.heightAt(x, z, this.time) : 0; }

  // the body floats on the swell: a damped spring follows the water level under the camera (filters the chop);
  // it reacts faster when the water rises above it (buoyancy) than when it drops away
  updateWater(dt) {
    const c = this.camera.position, s = this.spring;
    const h = this.waterAt(c.x, c.z);
    if (!s.ok) { s.y = h; s.v = 0; s.ok = true; }
    const n = Math.max(1, Math.ceil(dt * 240)), st = dt / n;
    for (let i = 0; i < n; i++) {
      const up = h > s.y;
      s.v += ((up ? 55 : 32) * (h - s.y) - (up ? 9 : 6.5) * s.v) * st;
      s.y += s.v * st;
    }
    s.inst = h;
  }

  // eye height for a water-relative offset; never skims the surface from the wrong side (smooth clamp: no jolts)
  floatY(off) {
    const s = this.spring;
    return off >= 0 ? smax(s.y + off, s.inst + 0.03) : smin(s.y + off, s.inst - 0.25);
  }

  ySpec(s) {
    const y = s.pos[1];
    if (y === 'low') return 'low';
    if (y === 'float') return ['water', s.floatOff ?? 0.06];
    if (typeof y === 'number') return ['abs', y];
    return 'top';
  }

  yOf(spec, x, z) {
    if (spec === 'low') return terrainHeight(x, z) + EYE;
    if (Array.isArray(spec)) return spec[0] === 'water' ? this.floatY(spec[1]) : spec[1];
    return this.world.topAt(x, z) + EYE;
  }

  lookTarget(s, pos) {
    if (s.look) return new THREE.Vector3(...s.look);
    const d = sunDirection(s.sun);
    return pos.clone().add(new THREE.Vector3(d.x, 0, d.z).normalize().multiplyScalar(100)).add(new THREE.Vector3(0, 6, 0));
  }

  viewOf(i) {
    const s = this.slides[i];
    const [x, , z] = s.pos;
    const spec = this.ySpec(s);
    const y = Array.isArray(spec) && spec[0] === 'water' ? this.waterAt(x, z) + spec[1] : this.yOf(spec, x, z);
    const pos = new THREE.Vector3(x, y, z);
    return { pos, quat: lookQuat(pos, this.lookTarget(s, pos)) };
  }

  setBase(q) { Object.assign(this.base, anglesOf(q)); }

  // take over from free exploration: continue from wherever the camera is now
  syncFromCamera() {
    this.setBase(this.camera.quaternion);
    this.base.roll = 0;
    this.tilt.p = this.tilt.r = 0;
    this.spring.ok = false;
  }

  placeAt(i) {
    this.index = i;
    if (this.rest) this.rest.idx = -1;
    this.move = null;
    this.spring.ok = false;
    this.tilt.p = this.tilt.r = 0;
    this.gait = new Gait();
    const v = this.viewOf(i);
    this.camera.position.copy(v.pos);
    this.camera.quaternion.copy(v.quat);
    this.setBase(v.quat);
    this.sun = this.slides[i].sun;
  }

  groundPoint(x, z, mode) {
    return new THREE.Vector3(x, (mode === 'low' ? terrainHeight(x, z) : this.world.topAt(x, z)) + EYE, z);
  }

  // Walk along the slide paths to slide j (adjacent), play its scripted transition, or fly (jumps / back from explore)
  goTo(j, { duration = this.duration, fly = false } = {}) {
    j = clamp(j, 0, this.slides.length - 1);
    const i = this.index;
    if (this.rest) this.rest.idx = -1;
    if (!fly && j === i + 1 && this.slides[j].enter) return this.startScript(i, j, this.slides[j].enter, false);
    if (!fly && j === i - 1 && this.slides[i].enter) return this.startScript(j, i, this.slides[i].enter, true);
    const seg = !fly && (j === i + 1 ? this.slides[j] : j === i - 1 ? this.slides[i] : null);
    if (seg && seg.duration) duration = seg.duration;
    if (fly) this.spring.ok = false;
    const from = this.camera.position.clone();
    const target = this.viewOf(j);
    const pts = [from];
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
      kind: 'path', to: j, elapsed: 0, duration,
      curve, length: curve.getLength(), a0: { yaw: this.base.yaw, pitch: this.base.pitch }, a1: anglesOf(target.quat),
      sunFrom: this.sun, sunTo: this.slides[j].sun, ground, lastS: 0,
    };
    this.index = j;
  }

  // keyed transition between slide a and slide b (= a + 1); played backwards when going from b to a
  startScript(a, b, sc, reverse) {
    const D = sc.duration;
    const va = this.viewOf(a), vb = this.viewOf(b);
    const keys = [
      { t: 0, p: [va.pos.x, va.pos.z], y: this.ySpec(this.slides[a]), look: { ang: anglesOf(va.quat) }, fx: sc.fx || 'walk' },
      ...sc.keys.map((k) => ({ ...k })),
      { t: D, p: [vb.pos.x, vb.pos.z], y: this.ySpec(this.slides[b]), look: { ang: anglesOf(vb.quat) }, fx: null },
    ];
    const n = keys.length;
    const K = reverse ? keys.map((_, k) => ({ ...keys[n - 1 - k], t: D - keys[n - 1 - k].t, fx: k < n - 1 ? keys[n - 2 - k].fx : null })) : keys;
    // start exactly where the camera is now
    const c = this.camera.position;
    K[0] = { ...K[0], p: [c.x, c.z], look: { ang: { yaw: this.base.yaw, pitch: this.base.pitch } } };
    // Catmull-Rom tangents in time (m/s), zero at both ends: start and stop at rest
    for (let k = 0; k < n; k++) {
      if (k === 0 || k === n - 1) { K[k].m = [0, 0]; continue; }
      const dt = K[k + 1].t - K[k - 1].t;
      K[k].m = [(K[k + 1].p[0] - K[k - 1].p[0]) / dt, (K[k + 1].p[1] - K[k - 1].p[1]) / dt];
    }
    const to = reverse ? a : b;
    this.move = {
      kind: 'script', to, elapsed: 0, duration: D, keys: K,
      sunFrom: this.sun, sunTo: this.slides[to].sun,
      pathYaw: this.base.yaw, yaw: this.base.yaw, pitch: this.base.pitch, stroke: 0, swimAmp: 0, under: null,
    };
    this.index = to;
  }

  get moving() { return !!this.move; }

  progress() {
    if (!this.move) return 1;
    return clamp(this.move.elapsed / this.move.duration, 0, 1);
  }

  stop() { this.move = null; if (this.rest) this.rest.idx = -1; }

  finishMove() {
    const m = this.move;
    this.move = null;
    this.sun = m.sunTo;
    if (this.onArrive) this.onArrive(this.index);
  }

  keyLook(L, x, y, z, m) {
    if (!L) return { yaw: m.pathYaw, pitch: 0 };
    if (L.ang) return L.ang;
    if (Array.isArray(L)) {
      const dx = L[0] - x, dy = L[1] - y, dz = L[2] - z;
      return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
    }
    if (L.path) return { yaw: m.pathYaw, pitch: L.pitch ?? 0 };
    return { yaw: L.yaw, pitch: L.pitch ?? 0 };
  }

  updateScript(dt) {
    const m = this.move, K = m.keys;
    m.elapsed += dt;
    const t = Math.min(m.elapsed, m.duration);
    let k = 0;
    while (k < K.length - 2 && t >= K[k + 1].t) k++;
    const A = K[k], B = K[k + 1];
    const d = Math.max(B.t - A.t, 1e-3);
    const u = clamp((t - A.t) / d, 0, 1);
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = 3 * u2 - 2 * u3, h11 = u3 - u2;
    const g00 = 6 * u2 - 6 * u, g10 = 3 * u2 - 4 * u + 1, g01 = 6 * u - 6 * u2, g11 = 3 * u2 - 2 * u;
    const x = h00 * A.p[0] + h10 * d * A.m[0] + h01 * B.p[0] + h11 * d * B.m[0];
    const z = h00 * A.p[1] + h10 * d * A.m[1] + h01 * B.p[1] + h11 * d * B.m[1];
    const vx = (g00 * A.p[0] + g10 * d * A.m[0] + g01 * B.p[0] + g11 * d * B.m[0]) / d;
    const vz = (g00 * A.p[1] + g10 * d * A.m[1] + g01 * B.p[1] + g11 * d * B.m[1]) / d;
    const speed = Math.hypot(vx, vz);
    const fx = A.fx || 'walk';

    // height: blend the two keys' height rules (climbing goes up rung by rung)
    const ya = this.yOf(A.y, x, z), yb = this.yOf(B.y, x, z);
    let w = u;
    if (fx === 'climb') {
      // hand over hand: gentle surges, under 2 per second
      const pulses = Math.max(1, Math.round(d * 1.8));
      w = u - (Math.sin(TAU * pulses * u) / (TAU * pulses)) * 0.35;
    }
    let y = lerp(ya, yb, smoothstep(0, 1, w));

    // gaze: blend the keys' look rules, lightly low-passed (exact at the end)
    if (speed > 0.25) m.pathYaw += angDiff(m.pathYaw, Math.atan2(-vx, -vz)) * (1 - Math.exp(-dt * 6));
    const la = this.keyLook(A.look, x, y, z, m), lb = this.keyLook(B.look, x, y, z, m);
    const wl = smoothstep(0, 1, u);
    const yaw = la.yaw + angDiff(la.yaw, lb.yaw) * wl;
    const pitch = lerp(la.pitch, lb.pitch, wl);
    const kf = t >= m.duration ? 1 : 1 - Math.exp(-dt * lerp(7, 40, smoothstep(m.duration - 0.8, m.duration, t)));
    m.yaw += angDiff(m.yaw, yaw) * kf;
    m.pitch += (pitch - m.pitch) * kf;

    // body motion + water effects
    const water = this.spring.inst;
    const fwdX = -Math.sin(m.yaw), fwdZ = -Math.cos(m.yaw);
    const rightX = Math.cos(m.yaw), rightZ = -Math.sin(m.yaw);
    let roll = 0;
    const g = this.gait.update(dt, fx === 'walk' || fx === 'wade' ? speed : 0);
    let px = x + rightX * g.x, pz = z + rightZ * g.x;
    y += g.y;
    if (fx === 'wade' && g.step && speed > 0.4) {
      const depth = water - terrainHeight(x, z);
      // ankle/knee deep: water kicked up; deeper the legs only push ripples
      if (depth > 0.08) this.onSplash?.(x + fwdX * 0.45, water, z + fwdZ * 0.45, 0.1 + 0.3 * clamp(depth / 1.1, 0, 1), true, { noParticles: depth > 0.55 });
    }
    // swim strokes: amplitude is a smoothed state, so the bob never cuts off between segments (and is gone on arrival)
    const swimTarget = fx === 'swim' ? smoothstep(0.1, 0.6, speed) * (1 - smoothstep(m.duration - 1.2, m.duration - 0.25, t)) : 0;
    m.swimAmp += (swimTarget - m.swimAmp) * (1 - Math.exp(-dt * 4));
    if (m.swimAmp > 0.01) {
      const prev = m.stroke;
      m.stroke += dt * 0.95 * m.swimAmp;
      if (fx === 'swim' && Math.floor(prev) !== Math.floor(m.stroke)) this.onSplash?.(x + fwdX * 0.6, water, z + fwdZ * 0.6, 0.14, true, { noParticles: true });
    }
    y += Math.sin(m.stroke * TAU) * 0.022 * m.swimAmp; // floatY keeps ≥ 3 cm clearance, the bob stays above water
    roll = Math.sin(m.stroke * Math.PI) * 0.018 * m.swimAmp;
    if (fx === 'climb') roll += Math.sin(w * Math.PI * Math.max(1, Math.round(d * 1.8))) * 0.01;
    // splash + sound when the head goes under and when it comes back up
    const under = y < water;
    if (m.under !== null && under !== m.under) this.onSplash?.(px + fwdX * 0.3, water, pz + fwdZ * 0.3, 0.32, true, { noParticles: true });
    m.under = under;

    this.camera.position.set(px, y, pz);
    this.base.yaw = m.yaw; this.base.pitch = m.pitch; this.base.roll = roll;
    this.sun = lerp(m.sunFrom, m.sunTo, smoothstep(0, 1, t / m.duration));
    if (m.elapsed >= m.duration) this.finishMove();
  }

  updatePath(dt) {
    const m = this.move;
    m.elapsed += dt;
    const t = clamp(m.elapsed / m.duration, 0, 1);
    const s = travel(t);
    const p = m.curve.getPointAt(s);
    if (m.ground) {
      // ground height averaged along the path (centred window, no lag): rounds off ramp ends and steps;
      // the window shrinks to a point at both ends so start / arrival match the resting height exactly
      const span = 0.55 * clamp(Math.min(s, 1 - s) * m.length / 1.1, 0, 1);
      let gy = 0, ws = 0;
      for (let k = -2; k <= 2; k++) {
        const q = k === 0 ? p : m.curve.getPointAt(clamp(s + (k * span) / m.length, 0, 1));
        const wk = 3 - Math.abs(k);
        gy += wk * (this.world.groundAt(q.x, q.z, q.y - EYE + 0.45).y + EYE);
        ws += wk;
      }
      gy /= ws;
      p.y = Math.max(p.y, gy - 0.05);
      // fully on the live surface at the end (the floating dock moves while we walk)
      p.y = lerp(p.y, gy, lerp(0.85, 1, smoothstep(0.6, 1, t)));
    }
    const ds = (s - m.lastS) * m.length;
    m.lastS = s;
    const speed = ds / Math.max(dt, 1e-3);
    // gaze: turn from the start view toward the direction of travel, then (the short way round) to the slide view.
    // Both turns are tracked as continuous angles, anchored when each phase begins (no flips, no long detours).
    const ahead = m.curve.getPointAt(Math.min(s + 0.06, 1));
    const dir = ahead.clone().sub(p);
    const hd = Math.hypot(dir.x, dir.z);
    if (hd > 0.05) {
      const rel = angDiff(m.a0.yaw, Math.atan2(-dir.x, -dir.z));
      m.relA = m.relA === undefined ? rel : m.relA + angDiff(m.relA, rel);
      m.pathPitch = Math.atan2(Math.min(dir.y, 0) - 0.08 * dir.length(), hd);
    }
    const wa = smoothstep(0, 0.28, t) * 0.92, wb = smoothstep(0.58, 1, t);
    const y1 = m.a0.yaw + wa * (m.relA ?? 0);
    const p1 = lerp(m.a0.pitch, m.pathPitch ?? m.a0.pitch, wa);
    if (wb > 0) {
      const rel = angDiff(y1, m.a1.yaw);
      m.relB = m.relB === undefined ? rel : m.relB + angDiff(m.relB, rel);
    }
    const yaw = y1 + wb * (m.relB ?? 0);
    const pitch = lerp(p1, m.a1.pitch, wb);
    // footsteps (gentle, steady rhythm)
    const g = this.gait.update(dt, m.ground ? speed : 0);
    p.y += g.y;
    p.x += Math.cos(yaw) * g.x;
    p.z -= Math.sin(yaw) * g.x;
    // arriving at a floating slide: settle onto the live water level
    const dest = this.slides[m.to];
    if (dest.pos[1] === 'float') p.y = lerp(p.y, this.floatY(dest.floatOff ?? 0.06), smoothstep(0.55, 1, t));
    this.camera.position.copy(p);
    this.base.yaw = yaw; this.base.pitch = pitch; this.base.roll = 0;
    this.sun = lerp(m.sunFrom, m.sunTo, smoothstep(0, 1, t));
    if (t >= 1) this.finishMove();
  }

  // idle: breathing on land / riding moving surfaces; in the water: floating on the swell
  idle(dt) {
    const s = this.slides[this.index];
    if (!this.rest) this.rest = { t: 0, base: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, idx: -1 };
    const r = this.rest;
    if (r.idx !== this.index) {
      Object.assign(r, { idx: this.index, t: 0, ground: undefined, mean: undefined, surge: 0, yaw: this.base.yaw, pitch: this.base.pitch, roll: this.base.roll });
      // rest position without the footstep bob (which fades out below instead of being cut off)
      const gy = this.gait.y, gx = this.gait.x;
      r.base.copy(this.camera.position);
      r.base.x -= Math.cos(r.yaw) * gx; r.base.y -= gy; r.base.z += Math.sin(r.yaw) * gx;
    }
    r.t += dt;
    const k = Math.min(1, r.t / 2);
    const g = this.gait.update(dt, 0);
    const bx = Math.cos(r.yaw) * g.x, bz = -Math.sin(r.yaw) * g.x;
    this.base.roll = r.roll * (1 - k);
    if (s.pos[1] === 'float') {
      const sp = this.spring;
      r.mean = r.mean === undefined ? sp.y : lerp(r.mean, sp.y, 1 - Math.exp(-dt * 0.08));
      // wave orbital motion: carried toward the beach under a crest, drawn back in the trough
      const D = Math.max(0.6, r.mean - terrainHeight(r.base.x, r.base.z));
      const u = (sp.y - r.mean) * Math.sqrt(9.81 / D) * 0.45;
      r.surge = clamp(r.surge + (u - r.surge * 0.35) * dt, -0.7, 0.7);
      this.camera.position.set(r.base.x + bx, this.floatY(s.floatOff ?? 0.06) + g.y, r.base.z + bz + r.surge * k);
      this.base.yaw = r.yaw + Math.sin(r.t * 0.21) * 0.035 * k;
      this.base.pitch = r.pitch + Math.sin(r.t * 0.37 + 1.0) * 0.006 * k;
      return;
    }
    const ground = s.pos[1] == null ? this.world.groundAt(r.base.x, r.base.z, r.base.y - EYE + 0.45).y + EYE : r.base.y;
    const y = r.ground === undefined ? ground : lerp(r.ground, ground, 1 - Math.exp(-dt * 6));
    r.ground = y;
    const breathe = Math.sin(r.t * 1.6) * 0.008 * k;
    this.camera.position.set(r.base.x + bx, y + breathe + g.y, r.base.z + bz);
    this.base.yaw = r.yaw + Math.sin(r.t * 0.23) * 0.004 * k;
    this.base.pitch = r.pitch + Math.sin(r.t * 0.31 + 1.0) * 0.0025 * k;
  }

  // the head rides the water: pitch / roll follow the local surface slope (smoothed)
  updateTilt(dt, weight) {
    let tp = 0, tr = 0;
    if (weight > 0) {
      const c = this.camera.position, e = 0.7;
      const hx = (this.waterAt(c.x + e, c.z) - this.waterAt(c.x - e, c.z)) / (2 * e);
      const hz = (this.waterAt(c.x, c.z + e) - this.waterAt(c.x, c.z - e)) / (2 * e);
      const yaw = this.base.yaw;
      tp = Math.atan(-hx * Math.sin(yaw) - hz * Math.cos(yaw)) * 0.7;
      tr = Math.atan(hx * Math.cos(yaw) - hz * Math.sin(yaw)) * 0.7;
    }
    const k = 1 - Math.exp(-dt * 2.5);
    this.tilt.p += (tp - this.tilt.p) * k;
    this.tilt.r += (tr - this.tilt.r) * k;
  }

  update(dt = 1 / 60) {
    this.updateWater(dt);
    const m = this.move;
    if (!m) this.idle(dt);
    else if (m.kind === 'script') this.updateScript(dt);
    else this.updatePath(dt);
    const fw = 1 - smoothstep(0.2, 0.9, Math.abs(this.camera.position.y - this.spring.y));
    this.updateTilt(dt, fw);
    EUL.set(this.base.pitch + this.tilt.p * fw, this.base.yaw, this.base.roll + this.tilt.r * fw, 'YXZ');
    this.camera.quaternion.setFromEuler(EUL);
  }
}

// ---------------- slide panel rendering ----------------
export function renderSlide(el, slide, index, total) {
  el.className = 'panel layout-' + (slide.layout === 'hero' ? 'center hero' : slide.layout) + (slide.panelClass ? ' ' + slide.panelClass : '');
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
  if (slide.chips && slide.chips.length) {
    const sep = slide.chipsJoin ? `<span class="chip-sep">${slide.chipsJoin}</span>` : '';
    html += '<div class="chips">' + slide.chips.map((c) => `<span class="chip">${c}</span>`).join(sep) + '</div>';
  }
  body.innerHTML = html;
}
