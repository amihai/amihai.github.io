import * as THREE from 'three';
import { Gait } from '@engine/core/util.js';
import { R, clamp, heightAt, lerp, smooth } from './planet.js';

// Walking on a ball. "Up" is the direction from the centre of the planet, so it changes with every step; the direction one
// looks in is carried along the curve of the ground, which is why there are no poles and no place where the compass breaks.
// The pull is weak here: a jump is a small flight. Z (or the wheel) lifts the eye off the ground until the whole planet can be seen.
const PULL = 4.6, LEAP = 3.5, EYE = 1.68, SWIM = 0.2, FLOAT = 1.25, BODY = 0.3;
const V = () => new THREE.Vector3();

class Input {
  constructor(dom) {
    this.on = false; this.dx = this.dy = 0; this.keys = new Set(); this.jump = false; this.drag = false; this.wheel = 0;
    const turn = (e, k) => { this.dx += e.movementX * k; this.dy += e.movementY * k; };
    document.addEventListener('mousemove', (e) => { if (!this.on) return; if (document.pointerLockElement === dom) turn(e, 0.0021); else if (this.drag) turn(e, 0.0035); });
    dom.addEventListener('pointerdown', () => { if (!this.on || document.pointerLockElement === dom) return; this.drag = true; dom.requestPointerLock?.()?.catch?.(() => {}); });
    window.addEventListener('pointerup', () => { this.drag = false; });
    window.addEventListener('wheel', (e) => { if (this.on) this.wheel += e.deltaY; }, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (!this.on || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(Key[WASD]|Arrow|Space|Shift)/.test(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.jump = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    this.dom = dom;
  }
  enable() { this.keys.clear(); this.jump = false; this.dx = this.dy = this.wheel = 0; this.on = true; }
  disable() { this.on = this.drag = false; this.keys.clear(); if (document.pointerLockElement === this.dom) document.exitPointerLock(); }
  take() {
    const h = (...c) => c.some((k) => this.keys.has(k)), o = { fwd: (h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0), side: (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0), run: h('ShiftLeft', 'ShiftRight'), jump: this.jump, dx: this.dx, dy: this.dy, wheel: this.wheel };
    this.jump = false; this.dx = this.dy = this.wheel = 0;
    return o;
  }
}

export class PlanetWalk {
  // solids: [{ n, r, top }] stones, things, bushes: a direction, a radius and how high they reach above the water, in metres;
  // trees have { balls, reach } besides: their wood, as it really stands (see solidWood in plants.js)
  constructor(camera, dom, { solids = [], onStep, onSplash, speed = 2.3, run = 5.4 } = {}) {
    Object.assign(this, { camera, solids, onStep, onSplash, speed, run });
    this.input = new Input(dom); this.gait = new Gait();
    this.n = V(); this.f = V(); this.vel = V(); this.side = V(); this.wish = V(); this.axis = V(); this.was = V(); this.q = new THREE.Quaternion(); this.m = new THREE.Matrix4();
    this.pitch = 0; this.feet = 0; this.eye = 0; this.vy = 0; this.state = 'ground'; this.lift = this.liftTo = 0; this.stroke = 0; this.late = 0;
  }

  // begin where the camera is, looking where it looks
  enable({ at = null, look = null } = {}) {
    const c = this.camera, fwd = V().set(0, 0, -1).applyQuaternion(c.quaternion);
    this.n.copy(at || c.position).normalize();
    if (look) fwd.copy(look).sub(V().copy(this.n).multiplyScalar(R + 3)).normalize();
    this.pitch = Math.asin(clamp(fwd.dot(this.n), -1, 1)); this.f.copy(fwd).addScaledVector(this.n, -fwd.dot(this.n));
    if (this.f.lengthSq() < 1e-5) this.f.set(0, 1, 0).addScaledVector(this.n, -this.n.y);
    this.f.normalize(); this.vel.set(0, 0, 0); this.vy = this.late = 0; this.lift = this.liftTo = 0;
    const g = heightAt(this.n); this.state = g < -FLOAT ? 'swim' : 'ground'; this.feet = Math.max(g, -FLOAT); this.eye = this.state === 'swim' ? SWIM : g + EYE;
    this.input.enable();
  }
  disable() { this.input.disable(); this.lift = this.liftTo = 0; }
  toggleLift() { this.liftTo = this.liftTo > 0.5 ? 0 : 1; }

  carry(axis, angle) { this.q.setFromAxisAngle(axis, angle); this.n.applyQuaternion(this.q).normalize(); this.f.applyQuaternion(this.q); this.vel.applyQuaternion(this.q); }

  update(dt) {
    const i = this.input.take(), n = this.n, f = this.f;
    this.q.setFromAxisAngle(n, -i.dx); f.applyQuaternion(this.q); f.addScaledVector(n, -f.dot(n)).normalize();
    this.pitch = clamp(this.pitch - i.dy, -1.5, 1.5);
    if (i.wheel) this.liftTo = clamp(this.liftTo + i.wheel * 0.0011, 0, 1);
    if (this.liftTo < 0.03 && !i.wheel) this.liftTo = 0;
    const step = this.liftTo - this.lift; this.lift += clamp(step * (1 - Math.exp(-dt * 1.6)), -dt * 0.42, dt * 0.42); if (Math.abs(step) < 1e-3) this.lift = this.liftTo;
    const up = this.lift > 0.02;

    this.side.crossVectors(f, n);
    this.wish.copy(f).multiplyScalar(i.fwd).addScaledVector(this.side, i.side); if (this.wish.lengthSq() > 1) this.wish.normalize();
    const g0 = heightAt(n), deep = Math.max(0, -Math.max(this.feet, g0)), wade = clamp(deep / 0.95, 0, 1), ground = this.state === 'ground', swim = this.state === 'swim';
    const pace = (i.run ? this.run : this.speed) * (swim ? 0.62 : 1 - 0.5 * wade) * (1 + this.lift * 7);
    this.vel.lerp(this.wish.multiplyScalar(pace), 1 - Math.exp(-dt * (swim ? 2.2 : ground || up ? 6.5 : 0.9)));
    const v = this.vel.length();
    if (v > 1e-4) { this.axis.crossVectors(n, this.vel).normalize(); this.carry(this.axis, (v * dt) / (R + Math.max(0, this.feet))); }
    if (!up) this.keepOut(dt);

    const g = heightAt(n);
    if (this.state === 'ground') {
      if (i.jump && !up) { this.vy = LEAP * (1 - 0.45 * wade); this.state = 'air'; } else if (g < this.feet - 0.5 && !up) { this.state = 'air'; this.vy = 0; } else { this.feet = g; if (g < -FLOAT) { this.state = 'swim'; } }
    }
    if (this.state === 'air') {
      this.vy -= PULL * dt; this.feet += this.vy * dt;
      if (g < -0.8 && this.feet < -0.3) { this.onSplash?.(n, clamp(-this.vy / 5, 0.2, 1)); this.state = 'swim'; this.vy = 0; } else if (this.feet <= g) { this.feet = g; this.onStep?.(clamp(-this.vy / 4, 0.3, 1), { water: g < -0.03, land: true }); this.vy = 0; this.state = g < -FLOAT ? 'swim' : 'ground'; }
    }
    let target = this.feet + EYE, bx = 0, by = 0;
    if (this.state === 'swim') {
      this.stroke += dt * (0.35 + 0.35 * v); target = SWIM + 0.035 * Math.sin(this.stroke * 3.1); this.feet = -FLOAT;
      if (v > 0.4 && Math.floor(this.stroke * 1.1) !== Math.floor((this.stroke - dt * (0.35 + 0.35 * v)) * 1.1)) this.onSplash?.(n, 0.1, true);
      if (g > -FLOAT + 0.12) { this.state = 'ground'; this.feet = g; }
    } else if (!up) {
      const b = this.gait.update(dt, this.state === 'ground' ? v : 0); bx = b.x; by = b.y;
      if (b.step && this.state === 'ground' && v > 0.5) this.onStep?.(clamp(v / 5, 0.25, 0.85), { water: g < -0.04 });
    }
    // the head follows the feet a little late; what it was late by when they left the ground it makes up in the air
    const late = Math.exp(-dt * (this.state === 'swim' ? 5 : 11)); this.eye = target + (this.state === 'air' ? this.late : this.eye - target) * late; this.late = this.eye - target;
    this.pose(bx, by);
  }

  // push away from what is solid. A tree is as wide as its wood is between the hips and the crown of the head: one steps over roots
  keepOut(dt) {
    const n = this.n, was = this.was.copy(n), low = this.feet + 0.75, high = (this.state === 'swim' ? SWIM : this.feet + EYE) + 0.08;
    for (const s of this.solids) {
      const dx = n.x - s.n.x, dy = n.y - s.n.y, dz = n.z - s.n.z, d2 = (dx * dx + dy * dy + dz * dz) * R * R;
      if (s.balls) { if (d2 < (s.reach + BODY) ** 2) for (let k = 0; k < 3 && this.aside(s.balls, low, high); k++); continue; }
      const r = s.r + 0.32; if (d2 > r * r || this.feet > s.top) continue;
      const d = Math.sqrt(d2) || 1e-4; n.addScaledVector(this.axis.set(dx, dy, dz), ((r - d) / d)).normalize();
    }
    // nobody is thrown aside: what he walked is taken back, and the rest is done gently
    const far = n.angleTo(was) * R, most = (this.vel.length() * 1.05 + 1.3) * dt; if (far > most) n.lerpVectors(was, n, most / far).normalize();
    // straight into a trunk: he goes around it, not against it
    const v = this.vel.length(), p = this.axis.subVectors(n, was); if (v > 0.5 && far > 0.2 * v * dt && p.dot(this.vel) < -0.9 * p.length() * v) { const s = this.side.crossVectors(this.vel, n).normalize(); n.addScaledVector(s, ((p.dot(s) < 0 ? -1 : 1) * 0.35 * v * dt) / R).normalize(); }
    this.f.addScaledVector(n, -this.f.dot(n)).normalize(); this.vel.addScaledVector(n, -this.vel.dot(n));
  }
  aside(b, low, high) {
    const n = this.n; let hit = false;
    for (let i = 0; i < b.length; i += 5) {
      const h = b[i + 3], off = h < low ? low - h : h > high ? h - high : 0, lim = b[i + 4] + BODY; if (off >= lim) continue;
      const x = n.x - b[i], y = n.y - b[i + 1], z = n.z - b[i + 2], d = Math.hypot(x, y, z) * R, need = Math.sqrt(lim * lim - off * off); if (d >= need) continue;
      // a branch overhead ends a jump; it does not push
      if (off > 0.15 && h > high && this.state === 'air') { if (this.vy > 0) this.vy = 0; continue; }
      const k = (need - d) / Math.max(d, 1e-3); n.x += x * k; n.y += y * k; n.z += z * k; hit = true;
    }
    if (hit) n.normalize();
    return hit;
  }

  pose(bx = 0, by = 0) {
    const { n, f, camera: c } = this, k = this.lift, s = smooth(0, 1, k), side = this.side.crossVectors(f, n);
    // rising: straight up, faster and faster, while the eye turns down to the ball
    const rad = R + this.eye + by + (Math.exp(k * 5.2) - 1) * 0.98, pitch = lerp(this.pitch, -1.32, s * smooth(0.12, 0.8, k));
    c.position.copy(n).multiplyScalar(rad).addScaledVector(side, bx);
    const fwd = V().copy(f).multiplyScalar(Math.cos(pitch)).addScaledVector(n, Math.sin(pitch)), top = V().crossVectors(side, fwd);
    c.quaternion.setFromRotationMatrix(this.m.makeBasis(side, top, fwd.negate()));
  }
}
