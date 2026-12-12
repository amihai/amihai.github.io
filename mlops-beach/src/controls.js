import * as THREE from 'three';
import { EYE } from './world.js';
import { clamp, lerp } from './util.js';

// First-person free walking: pointer-lock mouse look (or drag), WASD/arrows, Shift run, Space jump.
export class ExploreControls {
  constructor(camera, dom, world) {
    this.camera = camera;
    this.dom = dom;
    this.world = world;
    this.enabled = false;
    this.keys = new Set();
    this.yaw = 0; this.pitch = 0;
    this.vel = new THREE.Vector3();
    this.vy = 0;
    this.feetY = 0;
    this.onGround = true;
    this.bob = 0;
    this.dragging = false;
    this.pos = new THREE.Vector3();

    document.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement === this.dom || this.dragging) {
        const k = document.pointerLockElement ? 0.0021 : 0.0035;
        this.yaw -= e.movementX * k;
        this.pitch = clamp(this.pitch - e.movementY * k, -1.45, 1.45);
      }
    });
    this.dom.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== this.dom) {
        this.dragging = true;
        this.dom.requestPointerLock?.()?.catch?.(() => {});
      }
    });
    document.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('keydown', (e) => { if (this.enabled) this.keys.add(e.code); });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  enable() {
    this.enabled = true;
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = e.y; this.pitch = e.x;
    this.pos.copy(this.camera.position);
    this.feetY = this.world.groundAt(this.pos.x, this.pos.z, this.pos.y - EYE + 0.3).y;
    this.vel.set(0, 0, 0);
    this.vy = 0;
    this.eyeY = this.feetY;
    this.onGround = true;
    this.keys.clear();
  }

  disable() {
    this.enabled = false;
    this.keys.clear();
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }

  update(dt) {
    if (!this.enabled) return;
    const k = this.keys;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') || this.touchWalk ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    const speed = run ? 7.5 : 3.0;
    const dir = new THREE.Vector3(side, 0, -fwd);
    if (dir.lengthSq() > 0) dir.normalize();
    dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).multiplyScalar(speed);
    const a = 1 - Math.exp(-dt * (this.onGround ? 10 : 2));
    this.vel.x = lerp(this.vel.x, dir.x, a);
    this.vel.z = lerp(this.vel.z, dir.z, a);

    const prev = this.pos.clone();
    const p = this.pos;
    p.x += this.vel.x * dt;
    p.z += this.vel.z * dt;
    this.world.resolve(p, this.feetY);

    // ground & gravity
    const g = this.world.groundAt(p.x, p.z, this.feetY);
    // don't walk into deep water or off the world
    if ((g.terrain && g.y < -1.05) || Math.abs(p.x) > 650 || p.z > 330 || p.z < -400) {
      p.x = prev.x; p.z = prev.z;
      this.vel.multiplyScalar(0.3);
    }
    const g2 = this.world.groundAt(p.x, p.z, this.feetY);
    if (k.has('Space') && this.onGround) { this.vy = 4.6; this.onGround = false; }
    this.vy -= 13.5 * dt;
    this.feetY += this.vy * dt;
    if (this.feetY <= g2.y) {
      this.feetY = g2.y; this.vy = 0; this.onGround = true;
    } else if (this.onGround && this.vy <= 0 && this.feetY - g2.y < 0.35) {
      this.feetY = g2.y; this.vy = 0;
    } else {
      this.onGround = false;
    }
    this.eyeY = this.eyeY === undefined ? this.feetY : this.eyeY;
    this.eyeY = this.onGround ? lerp(this.eyeY, this.feetY, 1 - Math.exp(-dt * 16)) : this.feetY;

    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.bob += hs * dt * 1.85;
    const amp = this.onGround ? clamp(hs / 3, 0, 1) * 0.04 : 0;
    const bobY = Math.sin(this.bob * Math.PI * 2) * amp;
    const bobX = Math.sin(this.bob * Math.PI) * amp * 0.5;

    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    this.camera.position.set(p.x, this.eyeY + EYE + bobY, p.z).addScaledVector(right, bobX);
    this.camera.quaternion.copy(q);
  }
}
