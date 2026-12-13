import * as THREE from 'three';
import { EYE } from './world.js';
import { clamp, lerp, Gait } from './util.js';

const GRAVITY = 13.5;

// First-person free roaming: walk, run, jump.
export class ExploreControls {
  constructor(camera, dom, world, { onStep, bounds } = {}) {
    this.camera = camera;
    this.dom = dom;
    this.world = world;
    this.onStep = onStep;
    this.bounds = bounds || { x0: -110, x1: 110, z0: -130, z1: 68 };
    this.enabled = false;
    this.keys = new Set();
    this.jumpQueued = false;
    this.yaw = 0; this.pitch = 0;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.vy = 0;
    this.feetY = 0;
    this.eyeY = 0;
    this.state = 'ground';
    this.gait = new Gait();
    this.dragging = false;
    this.touchWalk = false;

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.dom || this.dragging) {
        const k = document.pointerLockElement ? 0.0021 : 0.0035;
        this.yaw -= e.movementX * k;
        this.pitch = clamp(this.pitch - e.movementY * k, -1.45, 1.45);
      }
    });
    this.dom.addEventListener('mousedown', () => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== this.dom) {
        this.dragging = true;
        this.dom.requestPointerLock?.()?.catch?.(() => {});
      }
    });
    document.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'Space' && !e.repeat) this.jumpQueued = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  enable() {
    this.enabled = true;
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = e.y; this.pitch = e.x;
    const c = this.camera.position;
    this.pos.copy(c);
    this.vel.set(0, 0, 0);
    this.vy = 0;
    this.eyeY = c.y;
    this.keys.clear();
    this.jumpQueued = false;
    const feet = c.y - EYE;
    const g = this.world.groundAt(c.x, c.z, feet + 0.3);
    if (feet - g.y > 0.35) { this.state = 'air'; this.feetY = feet; }
    else { this.state = 'ground'; this.feetY = g.y; }
  }

  disable() {
    this.enabled = false;
    this.keys.clear();
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }

  input() {
    const k = this.keys;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') || this.touchWalk ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    return { fwd, side, jump, run: k.has('ShiftLeft') || k.has('ShiftRight') };
  }

  outOfBounds(p) { const b = this.bounds; return p.x < b.x0 || p.x > b.x1 || p.z < b.z0 || p.z > b.z1; }

  update(dt) {
    if (!this.enabled) return;
    const inp = this.input();
    const fwdFlat = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = fwdFlat.clone().multiplyScalar(inp.fwd).addScaledVector(right, inp.side);
    if (wish.lengthSq() > 0) wish.normalize();
    const p = this.pos;

    const speed = inp.run ? 5.2 : 2.1;
    const onGround = this.state === 'ground';
    const a = 1 - Math.exp(-dt * (onGround ? 7 : 1.2));
    if (onGround || wish.lengthSq() > 0) {
      this.vel.x = lerp(this.vel.x, wish.x * speed, a);
      this.vel.z = lerp(this.vel.z, wish.z * speed, a);
    }
    const prev = p.clone();
    p.x += this.vel.x * dt;
    p.z += this.vel.z * dt;
    this.world.resolve(p, this.feetY, 0.3);
    if (this.outOfBounds(p)) { p.copy(prev); this.vel.multiplyScalar(0.2); }

    if (this.state === 'ground') {
      const g = this.world.groundAt(p.x, p.z, this.feetY);
      if (inp.jump) {
        this.vy = 4.2;
        this.state = 'air';
      } else if (g.y < this.feetY - 0.4) {
        this.state = 'air';
        this.vy = 0;
      } else {
        this.feetY = g.y;
      }
    }
    if (this.state === 'air') {
      this.vy -= GRAVITY * dt;
      this.feetY += this.vy * dt;
      // head bump under the roof
      const headLimit = this.world.ceilingAt(p.x, p.z, this.feetY) - EYE - 0.17;
      if (this.vy > 0 && this.feetY > headLimit) { this.feetY = headLimit; this.vy = 0; }
      const g = this.world.groundAt(p.x, p.z, this.feetY + 0.05, 0.05);
      if (this.feetY <= g.y) {
        if (this.vy < -3) this.onStep?.(Math.min(1, -this.vy / 7));
        this.feetY = g.y;
        this.vy = 0;
        this.state = 'ground';
      }
    }

    // the eye follows the feet, smoothed on the steps
    const target = this.feetY + EYE;
    this.eyeY = this.state === 'ground' ? lerp(this.eyeY, target, 1 - Math.exp(-dt * 12)) : target;

    const hs = Math.hypot(this.vel.x, this.vel.z);
    const g = this.gait.update(dt, this.state === 'ground' ? hs : 0);
    if (g.step && this.state === 'ground' && hs > 0.6) this.onStep?.(clamp(hs / 5, 0.25, 0.9));

    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    this.camera.position.set(p.x, this.eyeY + g.y, p.z).addScaledVector(rightV, g.x);
    this.camera.quaternion.copy(q);
  }
}
