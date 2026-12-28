import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clamp, lerp, smoothstep, Gait } from './util.js';

// Leaving the slides (Esc) to look around. Three ways to do it, one interface: enable(), disable(), update(dt, time).
//   'walk'   first person on foot: walk, run, jump, climb kerbs, wade, swim and dive (places, landscapes, interiors)
//   'orbit'  turn around a subject (products, models)
//   'fly'    a free camera that never goes under ground (cities, maps, abstract spaces)
// On touch screens: the left thumb walks (a stick appears under it), the right one looks around.

const GRAVITY = 13.5;
const SWIM_EYE = 0.13;       // eye above the water while swimming
const STAND_DEPTH = 1.3;     // deeper than this one has to swim
const MOVE_KEYS = /^(Key[WASDEQC]|Arrow|Space|Shift)/;

// yaw / pitch from the mouse (pointer lock, or dragging when that is refused) or a finger; keys and the touch stick
class Input {
  constructor(dom, root, invert = false) {
    this.dom = dom;
    this.on = false;
    this.yaw = 0; this.pitch = 0;
    this.keys = new Set();
    this.jump = false;
    this.stick = { id: null, x: 0, y: 0, x0: 0, y0: 0 };
    this.look = { id: null, x: 0, y: 0 };
    this.dir = invert ? -1 : 1;
    this.pad = document.createElement('div');
    this.pad.className = 'dk-stick';
    this.pad.innerHTML = '<i></i>';
    root.appendChild(this.pad);

    const turn = (dx, dy, k) => { this.yaw -= dx * k * this.dir; this.pitch = clamp(this.pitch - dy * k * this.dir, -1.45, 1.45); };
    document.addEventListener('mousemove', (e) => {
      if (this.on && (document.pointerLockElement === dom || this.drag)) turn(e.movementX, e.movementY, document.pointerLockElement ? 0.0021 : 0.0035);
    });
    dom.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      if (e.pointerType === 'mouse') {
        if (document.pointerLockElement === dom) return;
        this.drag = true;
        dom.requestPointerLock?.()?.catch?.(() => {});
      } else if (this.stick.id === null && e.clientX < innerWidth * 0.45) {
        Object.assign(this.stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
        this.pad.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
        this.pad.classList.add('on');
      } else if (this.look.id === null) Object.assign(this.look, { id: e.pointerId, x: e.clientX, y: e.clientY });
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.on) return;
      const s = this.stick, l = this.look;
      if (e.pointerId === s.id) {
        const dx = (e.clientX - s.x0) / 52, dy = (e.clientY - s.y0) / 52, m = Math.max(1, Math.hypot(dx, dy));
        s.x = dx / m; s.y = dy / m;
        this.pad.firstChild.style.transform = `translate(${s.x * 34}px, ${s.y * 34}px)`;
      } else if (e.pointerId === l.id) { turn(e.clientX - l.x, e.clientY - l.y, 0.0052); l.x = e.clientX; l.y = e.clientY; }
    });
    const up = (e) => { this.drag = false; if (e.pointerId === this.stick.id) this.release(); if (e.pointerId === this.look.id) this.look.id = null; };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => {
      if (!this.on || e.metaKey || e.ctrlKey || e.altKey) return;
      if (MOVE_KEYS.test(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.jump = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }
  release() { Object.assign(this.stick, { id: null, x: 0, y: 0 }); this.pad.classList.remove('on'); this.pad.firstChild.style.transform = ''; }
  enable(camera) {
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.yaw = e.y; this.pitch = e.x;
    this.keys.clear(); this.jump = false; this.on = true;
  }
  disable() {
    this.on = false; this.drag = false; this.keys.clear(); this.release(); this.look.id = null;
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }
  read() {
    const k = this.keys, h = (...c) => c.some((x) => k.has(x)), jump = this.jump;
    this.jump = false;
    return {
      fwd: clamp((h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0) - this.stick.y, -1, 1),
      side: clamp((h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0) + this.stick.x, -1, 1),
      run: h('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.96,
      up: h('Space', 'KeyE'), down: h('KeyC', 'KeyQ'), jump,
    };
  }
}

export class WalkControls {
  // waterAt(x, z) => height of the water surface there, or null
  constructor(camera, dom, root, walk, { eye = 1.68, speed = 2.1, run = 5.2, waterAt = null, onStep = null, onSplash = null } = {}) {
    Object.assign(this, { camera, walk, eye, speed, run, onStep, onSplash, waterAt: waterAt || (() => null) });
    this.input = new Input(dom, root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.vy = 0; this.feetY = 0; this.eyeY = 0; this.vault = 0; this.stroke = 0; this.ripple = 0;
    this.state = 'ground';
    this.climb = null;
    this.gait = new Gait();
    this.q = new THREE.Quaternion(); this.fwd = new THREE.Vector3(); this.right = new THREE.Vector3(); this.wish = new THREE.Vector3();
  }
  get swimming() { return this.state === 'swim'; }

  enable() {
    this.input.enable(this.camera);
    const c = this.camera.position, feet = c.y - this.eye, g = this.walk.groundAt(c.x, c.z, feet + 0.3), water = this.waterAt(c.x, c.z);
    this.pos.copy(c); this.vel.set(0, 0, 0); this.vy = 0; this.eyeY = c.y; this.climb = null;
    if (water != null && g.terrain && water - g.y > STAND_DEPTH && c.y < water + 0.5) this.state = 'swim';
    else if (feet - g.y > 0.35) { this.state = 'air'; this.feetY = feet; } else { this.state = 'ground'; this.feetY = g.y; }
  }
  disable() { this.input.disable(); }

  update(dt) {
    const i = this.input.read(), yaw = this.input.yaw;
    this.vault = Math.max(0, this.vault - dt);
    this.fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); this.right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this.wish.copy(this.fwd).multiplyScalar(i.fwd).addScaledVector(this.right, i.side);
    if (this.wish.lengthSq() > 1) this.wish.normalize();
    let bob = [0, 0];
    if (this.state === 'climb') this.updateClimb(dt);
    else if (this.state === 'swim') bob = this.updateSwim(dt, i);
    else bob = this.updateLand(dt, i);
    this.q.setFromEuler(new THREE.Euler(this.input.pitch, yaw, 0, 'YXZ'));
    this.camera.position.set(this.pos.x, this.eyeY + bob[0], this.pos.z).addScaledVector(this.right, bob[1]);
    this.camera.quaternion.copy(this.q);
  }

  move(dt, speed, rate, r, feet) {
    const p = this.pos, prev = p.clone(), a = 1 - Math.exp(-dt * rate);
    this.vel.x = lerp(this.vel.x, this.wish.x * speed, a); this.vel.z = lerp(this.vel.z, this.wish.z * speed, a);
    p.x += this.vel.x * dt; p.z += this.vel.z * dt;
    const contact = this.walk.resolve(p, feet, r, this.vault > 0);
    if (this.walk.outside(p)) { p.copy(prev); this.vel.multiplyScalar(0.2); }
    return { contact, prev };
  }

  updateLand(dt, i) {
    const p = this.pos, W = this.walk, water = this.waterAt(p.x, p.z);
    const depth = water == null ? 0 : Math.max(0, water - this.feetY), wade = clamp(depth / 0.9, 0, 1), ground = this.state === 'ground';
    const { contact, prev } = this.move(dt, (i.run ? this.run : this.speed) * (1 - 0.55 * wade), ground ? 7 : 1.2, 0.3, this.feetY);
    // you can duck under a low beam, but not into something lower than that
    const g1 = W.groundAt(p.x, p.z, this.feetY);
    if (W.ceilingAt(p.x, p.z, this.feetY) < Math.max(g1.y, this.feetY) + 1.32) { p.x = prev.x; p.z = prev.z; this.vel.multiplyScalar(0.2); }
    const pushing = contact && this.wish.x * -contact.nx + this.wish.z * -contact.nz > 0.4;
    if (ground && pushing && contact.ledge) {
      const x1 = p.x - contact.nx * 0.55, z1 = p.z - contact.nz * 0.55, rise = W.groundAt(x1, z1, this.feetY + 1, 0).y - this.feetY;
      if (rise > 0.25 && rise < 1) { this.startClimb({ x1, z1, y1: this.feetY + rise }); if (depth > 0.05) this.onStep?.(0.5, { water: true, x: p.x, z: p.z }); return [0, 0]; }
    }
    if (ground) {
      const g = W.groundAt(p.x, p.z, this.feetY);
      if (i.jump) {
        if (pushing && contact.vault) { this.vy = 5.6; this.vault = 0.9; this.vel.set(-contact.nx * 3.4, 0, -contact.nz * 3.4); } else this.vy = 4.4 * (1 - 0.5 * wade);
        this.state = 'air';
      } else if (g.y < this.feetY - 0.4) { this.state = 'air'; this.vy = 0; } else {
        this.feetY = g.y;
        if (water != null && g.terrain && water - g.y > STAND_DEPTH) { this.state = 'swim'; this.vy = 0; return [0, 0]; }
      }
    }
    if (this.state === 'air') {
      this.vy -= GRAVITY * dt;
      const last = this.feetY;
      this.feetY += this.vy * dt;
      const head = W.ceilingAt(p.x, p.z, last) - this.eye - 0.17;
      if (this.vy > 0 && this.feetY > head) { this.feetY = Math.max(last, head); this.vy = 0; }
      const g = W.groundAt(p.x, p.z, this.feetY + 0.05, 0.05);
      if (water != null && this.vy < 0 && this.feetY < water && water - g.y > 1) {
        this.onSplash?.(p.x, water, p.z, clamp(-this.vy / 8, 0.3, 1.25), {});
        this.eyeY = this.feetY + this.eye; this.state = 'swim'; this.vy *= 0.85;
        return [0, 0];
      }
      if (this.feetY <= g.y) {
        if (this.vy < -2.5) this.onStep?.(Math.min(1, -this.vy / 6), { water: water != null && water > g.y + 0.05, x: p.x, z: p.z, landing: true });
        this.feetY = g.y; this.vy = 0; this.state = 'ground';
      }
    }
    // the eye follows the feet, smoothed over steps, and ducks under beams
    const target = Math.min(this.feetY + this.eye, W.ceilingAt(p.x, p.z, this.feetY) - 0.17);
    this.eyeY = this.state === 'ground' ? lerp(this.eyeY, target, 1 - Math.exp(-dt * 12)) : target;
    const v = Math.hypot(this.vel.x, this.vel.z), b = this.gait.update(dt, this.state === 'ground' ? v : 0), wet = depth > 0.05;
    if (b.step && this.state === 'ground' && v > (wet ? 0.3 : 0.6)) this.onStep?.(clamp(v / 5, 0.25, 0.9), { water: wet, x: p.x + this.fwd.x * 0.3, z: p.z + this.fwd.z * 0.3 });
    // standing in water still stirs it now and then
    this.ripple -= dt;
    if (wet && v < 0.3 && this.ripple < 0) { this.ripple = 1.4 + Math.random() * 1.6; this.onStep?.(0.12, { water: true, x: p.x, z: p.z, quiet: true }); }
    return [b.y, b.x];
  }

  updateSwim(dt, i) {
    const p = this.pos, speed = i.run ? 2.7 : 1.6;
    this.move(dt, speed, 2.2, 0.36, this.eyeY - 1.2);
    const water = this.waterAt(p.x, p.z) ?? -1e3, top = water + SWIM_EYE, under = this.eyeY < water - 0.08, ground = this.walk.ground(p.x, p.z);
    // buoyancy, diving, and under water swimming where one looks
    if (i.down) this.vy -= 5 * dt;
    if (under && i.up) this.vy += 6 * dt;
    if (under && i.fwd) this.vy += Math.sin(this.input.pitch) * i.fwd * speed * 2.2 * dt;
    if (!i.down) { const d = top - this.eyeY; this.vy += d * (d > 0 ? (under ? lerp(6, 1.4, clamp((d - 0.2) / 1.5, 0, 1)) : 9) : 14) * dt; }
    this.vy = clamp(this.vy * Math.exp(-dt * (under ? 1.7 : 4.5)), -9, 2.2);
    this.eyeY += this.vy * dt;
    if (!i.down && !under && Math.abs(this.vy) < 1) this.eyeY = lerp(this.eyeY, top, 1 - Math.exp(-dt * 7));
    if (this.eyeY > top + 0.08 && this.vy > 0) { this.eyeY = top + 0.08; this.vy = 0; }
    if (this.eyeY < ground + 0.3) { this.eyeY = ground + 0.3; this.vy = Math.max(this.vy, 0); }
    const v = Math.hypot(this.vel.x, this.vel.z), last = this.stroke;
    this.stroke += dt * (v > 0.25 ? (i.run ? 1.25 : 0.85) : 0);
    if (!under && Math.floor(last) !== Math.floor(this.stroke)) this.onSplash?.(p.x + this.fwd.x * 0.5, water, p.z + this.fwd.z * 0.5, i.run ? 0.2 : 0.12, { small: true });
    // stand up in the shallows; Space at a ladder or a low edge climbs out
    if (water - ground < STAND_DEPTH - 0.1 && this.eyeY > water - 0.4) { this.state = 'ground'; this.feetY = ground; this.vy = 0; return [0, 0]; }
    if ((i.jump || (i.up && this.wish.lengthSq() > 0.2)) && this.eyeY > water - 0.7) {
      const L = this.walk.ladders.find((l) => Math.hypot(p.x - l.x, p.z - l.z) < 1.4);
      if (L) this.startClimb({ x1: L.outX, z1: L.outZ, y1: L.top, via: [L.x, L.z], dur: 0.6 + (L.top + this.eye - this.eyeY) / 1.1 });
      else for (const reach of [0.7, 1.1]) {
        const x = p.x + this.fwd.x * reach, z = p.z + this.fwd.z * reach, g = this.walk.groundAt(x, z, water + 1, 0);
        if (!g.terrain && g.y > water - 0.3) { this.startClimb({ x1: x + this.fwd.x * 0.4, z1: z + this.fwd.z * 0.4, y1: g.y, dur: 0.95 }); break; }
      }
    }
    return [under ? 0 : Math.sin(this.stroke * Math.PI * 2) * 0.03 * clamp(v / 1.6, 0, 1), 0];
  }

  startClimb({ x1, z1, y1, via = null, dur = 0.7 }) {
    this.climb = { t: 0, x0: this.pos.x, z0: this.pos.z, e0: this.eyeY, x1, z1, y1, via, dur };
    this.state = 'climb'; this.vel.set(0, 0, 0);
  }
  // hands on the edge: the body rises first, then moves forward and straightens up
  updateClimb(dt) {
    const c = this.climb, p = this.pos;
    c.t = Math.min(1, c.t + dt / c.dur);
    const up = smoothstep(0, 0.75, c.t), fwd = smoothstep(c.via ? 0.72 : 0.3, 1, c.t), on = c.via ? smoothstep(0, 0.12, c.t) : 0;
    const x0 = c.via ? lerp(c.x0, c.via[0], on) : c.x0, z0 = c.via ? lerp(c.z0, c.via[1], on) : c.z0;
    p.x = lerp(x0, c.x1, fwd); p.z = lerp(z0, c.z1, fwd);
    this.eyeY = lerp(c.e0, c.y1 + this.eye, up) - (c.via ? 0 : Math.sin(Math.PI * c.t) * 0.3);
    this.input.jump = false;
    if (c.t >= 1) { this.climb = null; this.state = 'ground'; this.vy = 0; this.feetY = c.y1; this.eyeY = c.y1 + this.eye; }
  }
}

export class FlyControls {
  // ground(x, z) keeps the camera above the world; it flies faster the higher it is
  constructor(camera, dom, root, { ground = () => 0, bounds = null, speed = 4, minHeight = 1.6, ceiling = 400 } = {}) {
    Object.assign(this, { camera, ground, bounds, speed, minHeight, ceiling });
    this.input = new Input(dom, root);
    this.v = new THREE.Vector3(); this.wish = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.right = new THREE.Vector3();
  }
  enable() { this.input.enable(this.camera); this.v.set(0, 0, 0); }
  disable() { this.input.disable(); }
  update(dt) {
    const i = this.input.read(), c = this.camera, { yaw, pitch } = this.input, floor = this.ground(c.position.x, c.position.z);
    const speed = (this.speed + Math.max(0, c.position.y - floor) * 0.5) * (i.run ? 3.5 : 1);
    this.dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); this.right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this.wish.copy(this.dir).multiplyScalar(i.fwd).addScaledVector(this.right, i.side);
    this.wish.y += (i.up ? 1 : 0) - (i.down ? 1 : 0);
    if (this.wish.lengthSq() > 1) this.wish.normalize();
    this.v.lerp(this.wish.multiplyScalar(speed), 1 - Math.exp(-dt * 5));
    c.position.addScaledVector(this.v, dt);
    const b = this.bounds;
    if (b) { c.position.x = clamp(c.position.x, b.x0, b.x1); c.position.z = clamp(c.position.z, b.z0, b.z1); }
    c.position.y = clamp(c.position.y, this.ground(c.position.x, c.position.z) + this.minHeight, this.ceiling);
    c.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  }
}

export class OrbitExplore {
  // the camera turns around the slide's subject; `floor` keeps it from going under the table
  constructor(camera, dom, { min = 0.5, max = 60, floor = null } = {}) {
    this.camera = camera; this.floor = floor;
    const c = this.controls = new OrbitControls(camera, dom);
    Object.assign(c, { enabled: false, enableDamping: true, dampingFactor: 0.08, minDistance: min, maxDistance: max, rotateSpeed: 0.7, zoomSpeed: 0.8 });
  }
  enable(target) { this.controls.target.copy(target); this.controls.enabled = true; this.controls.update(); }
  disable() { this.controls.enabled = false; }
  update() {
    this.controls.update();
    if (this.floor !== null && this.camera.position.y < this.floor) { this.camera.position.y = this.floor; this.camera.lookAt(this.controls.target); }
  }
}
