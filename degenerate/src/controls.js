import * as THREE from 'three';
import { EYE } from './world.js';
import { clamp, lerp, Gait } from './util.js';
import { terrainHeight } from './terrain.js';

const SWIM_EYE = 0.13;     // eye above the water surface while swimming
const STAND_DEPTH = 1.3;   // deeper than this you have to swim
const GRAVITY = 13.5;

// First-person free roaming: walk, run, jump, wade, swim, dive, climb.
export class ExploreControls {
  constructor(camera, dom, world, { ocean, ladders = [], onSplash } = {}) {
    this.camera = camera;
    this.dom = dom;
    this.world = world;
    this.ocean = ocean;
    this.ladders = ladders;
    this.onSplash = onSplash;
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
    this.vault = 0;
    this.gait = new Gait();
    this.stroke = 0;
    this.stepSplash = 0;
    this.climb = null;
    this.time = 0;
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

  waterAt(x, z) { return this.ocean ? this.ocean.heightAt(x, z, this.time) : 0; }

  enable(time = this.time) {
    this.time = time;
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
    this.climb = null;
    const water = this.waterAt(c.x, c.z);
    const feet = c.y - EYE;
    const g = this.world.groundAt(c.x, c.z, feet + 0.3);
    if (g.terrain && water - g.y > STAND_DEPTH && c.y < water + 0.5) {
      this.state = 'swim';
    } else if (feet - g.y > 0.5) {
      this.state = 'air'; this.feetY = feet;
    } else {
      this.state = 'ground'; this.feetY = g.y;
    }
  }

  disable() {
    this.enabled = false;
    this.keys.clear();
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }

  get swimming() { return this.state === 'swim'; }

  nearestLadder(p, maxDist) {
    let best = null, bd = maxDist;
    for (const L of this.ladders) {
      const d = Math.hypot(p.x - L.x, p.z - L.z);
      if (d < bd) { bd = d; best = L; }
    }
    return best;
  }

  input() {
    const k = this.keys;
    const fwd = (k.has('KeyW') || k.has('ArrowUp') || this.touchWalk ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    return {
      fwd, side, jump,
      run: k.has('ShiftLeft') || k.has('ShiftRight'),
      up: k.has('Space'),
      dive: k.has('KeyC'),
    };
  }

  startSwim(vy) {
    this.state = 'swim';
    this.vy = vy;
  }

  update(dt, time) {
    if (!this.enabled) return;
    this.time = time;
    this.vault = Math.max(0, this.vault - dt);
    const inp = this.input();
    const fwdFlat = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = fwdFlat.clone().multiplyScalar(inp.fwd).addScaledVector(right, inp.side);
    if (wish.lengthSq() > 0) wish.normalize();
    const p = this.pos;
    let bobY = 0, bobX = 0;

    if (this.state === 'climb') {
      this.updateClimb(dt);
    } else if (this.state === 'swim') {
      const r = this.updateSwim(dt, inp, wish, fwdFlat);
      bobY = r.bobY;
    } else {
      const r = this.updateLand(dt, inp, wish, fwdFlat);
      bobY = r.bobY; bobX = r.bobX;
    }

    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    this.camera.position.set(p.x, this.eyeY + bobY, p.z).addScaledVector(rightV, bobX);
    this.camera.quaternion.copy(q);
  }

  outOfBounds(p) { return Math.abs(p.x) > 650 || p.z > 330 || p.z < -400; }

  updateLand(dt, inp, wish, fwdFlat) {
    const p = this.pos;
    const water = this.waterAt(p.x, p.z);
    const wade = clamp((water - this.feetY) / 1.1, 0, 1);
    const speed = (inp.run ? 7.5 : 3.0) * (1 - 0.62 * wade);
    const onGround = this.state === 'ground';
    const a = 1 - Math.exp(-dt * (onGround ? 7 : 1.2));
    if (onGround || wish.lengthSq() > 0) {
      this.vel.x = lerp(this.vel.x, wish.x * speed, a);
      this.vel.z = lerp(this.vel.z, wish.z * speed, a);
    }
    const prev = p.clone();
    p.x += this.vel.x * dt;
    p.z += this.vel.z * dt;
    const contact = this.world.resolve(p, this.feetY, 0.32, this.vault > 0);
    if (this.outOfBounds(p)) { p.copy(prev); this.vel.multiplyScalar(0.2); }
    // under the pier you have to duck; where even ducking is impossible you can't go
    const gNext = this.world.groundAt(p.x, p.z, this.feetY);
    if (this.world.ceilingAt(p.x, p.z, this.feetY) < Math.max(gNext.y, this.feetY) + 1.15 + 0.17) {
      p.x = prev.x; p.z = prev.z;
      this.vel.multiplyScalar(0.2);
    }

    if (this.state === 'ground') {
      const g = this.world.groundAt(p.x, p.z, this.feetY);
      if (inp.jump) {
        const pushing = contact && wish.lengthSq() > 0 && (wish.x * -contact.nx + wish.z * -contact.nz) > 0.3;
        if (pushing) {
          // vault over the railing
          this.vy = 5.6;
          this.vault = 0.9;
          this.vel.set(-contact.nx * 3.4, 0, -contact.nz * 3.4);
        } else {
          this.vy = 4.6 * (1 - 0.5 * wade);
        }
        this.state = 'air';
      } else if (g.y < this.feetY - 0.4) {
        this.state = 'air';
        this.vy = 0;
      } else {
        this.feetY = g.y;
        if (g.terrain && water - g.y > STAND_DEPTH) {
          this.startSwim(0);
          return { bobY: 0, bobX: 0 };
        }
      }
    }
    if (this.state === 'air') {
      this.vy -= GRAVITY * dt;
      const lastFeet = this.feetY;
      this.feetY += this.vy * dt;
      // head bump: rising stops where the head would reach an overhead structure (canopy, deck beams)
      const headLimit = this.world.ceilingAt(p.x, p.z, lastFeet) - EYE - 0.17;
      if (this.vy > 0 && this.feetY > headLimit) {
        this.feetY = Math.max(lastFeet, headLimit);
        this.vy = 0;
      }
      const g = this.world.groundAt(p.x, p.z, this.feetY + 0.05, 0.05);
      if (this.vy < 0 && this.feetY < water && water - g.y > 1.0) {
        this.onSplash?.(p.x, water, p.z, clamp(-this.vy / 8, 0.3, 1.25));
        this.eyeY = this.feetY + EYE;
        this.startSwim(this.vy * 0.85);
        return { bobY: 0, bobX: 0 };
      }
      if (this.feetY <= g.y) {
        if (this.vy < -4 && water > g.y + 0.05) this.onSplash?.(p.x, water, p.z, 0.35);
        this.feetY = g.y;
        this.vy = 0;
        this.state = 'ground';
      }
    }

    // eye follows the feet (smoothed on stairs / steps), ducking under low beams
    const target = Math.min(this.feetY + EYE, this.world.ceilingAt(p.x, p.z, this.feetY) - 0.17);
    this.eyeY = this.state === 'ground' ? lerp(this.eyeY, target, 1 - Math.exp(-dt * 14)) : target;

    const hs = Math.hypot(this.vel.x, this.vel.z);
    const g = this.gait.update(dt, this.state === 'ground' ? hs : 0);
    // splashing footsteps in shallow water
    if (this.state === 'ground' && wade > 0.08 && g.step && hs > 0.5) {
      this.onSplash?.(p.x + fwdFlat.x * 0.4, water, p.z + fwdFlat.z * 0.4, 0.08 + 0.22 * wade, true);
    }
    return { bobY: g.y, bobX: g.x };
  }

  updateSwim(dt, inp, wish, fwdFlat) {
    const p = this.pos;
    const water = this.waterAt(p.x, p.z);
    const surfaceEye = water + SWIM_EYE;
    const submerged = this.eyeY < water - 0.08;
    const speed = inp.run ? 2.7 : 1.6;
    const a = 1 - Math.exp(-dt * 2.2);
    this.vel.x = lerp(this.vel.x, wish.x * speed, a);
    this.vel.z = lerp(this.vel.z, wish.z * speed, a);
    const prev = p.clone();
    p.x += this.vel.x * dt;
    p.z += this.vel.z * dt;
    this.world.resolve(p, this.eyeY - 1.2, 0.36);
    if (this.outOfBounds(p)) { p.copy(prev); this.vel.multiplyScalar(0.2); }

    // vertical: buoyancy, diving, swimming along the look direction under water
    if (inp.dive) this.vy -= 5.0 * dt;
    if (submerged && inp.up) this.vy += 6.0 * dt;
    if (submerged && inp.fwd !== 0) this.vy += Math.sin(this.pitch) * inp.fwd * speed * 2.2 * dt;
    if (!inp.dive) {
      const diff = surfaceEye - this.eyeY;
      const kUp = submerged ? lerp(6, 1.4, clamp((diff - 0.2) / 1.5, 0, 1)) : 9;
      this.vy += diff * (diff > 0 ? kUp : 14) * dt;
    }
    this.vy *= Math.exp(-dt * (submerged ? 1.7 : 4.5));
    this.vy = clamp(this.vy, -9, 2.2);
    this.eyeY += this.vy * dt;
    if (!inp.dive && !submerged && Math.abs(this.vy) < 1.0) this.eyeY = lerp(this.eyeY, surfaceEye, 1 - Math.exp(-dt * 7));
    if (this.eyeY > surfaceEye + 0.08 && this.vy > 0) { this.eyeY = surfaceEye + 0.08; this.vy = 0; }
    const floor = terrainHeight(p.x, p.z) + 0.3;
    if (this.eyeY < floor) { this.eyeY = floor; this.vy = Math.max(this.vy, 0); }

    // strokes: little bob + ripples
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const prevStroke = this.stroke;
    this.stroke += dt * (hs > 0.25 ? (inp.run ? 1.25 : 0.85) : 0);
    if (!submerged && Math.floor(prevStroke) !== Math.floor(this.stroke)) {
      this.onSplash?.(p.x + fwdFlat.x * 0.5, water, p.z + fwdFlat.z * 0.5, inp.run ? 0.2 : 0.12, true);
    }
    const bobY = submerged ? 0 : Math.sin(this.stroke * Math.PI * 2) * 0.03 * clamp(hs / 1.6, 0, 1);

    // get out: stand up in shallow water, climb the ladder or onto the floating dock
    const ground = terrainHeight(p.x, p.z);
    if (water - ground < STAND_DEPTH - 0.1 && this.eyeY > water - 0.4) {
      this.state = 'ground';
      this.feetY = ground;
      this.vy = 0;
      return { bobY };
    }
    if (inp.jump && this.eyeY > water - 0.7) {
      const L = this.nearestLadder(p, 1.3);
      if (L) {
        this.climb = { kind: 'ladder', L, t: 0, x0: p.x, z0: p.z, y0: this.eyeY };
        this.state = 'climb';
        return { bobY: 0 };
      }
      for (const reach of [0.7, 1.1]) {
        const ax = p.x + fwdFlat.x * reach, az = p.z + fwdFlat.z * reach;
        const g = this.world.groundAt(ax, az, water + 1.0, 0);
        if (!g.terrain && g.y > water - 0.3) {
          this.climb = { kind: 'ledge', t: 0, x0: p.x, z0: p.z, y0: this.eyeY, x1: ax + fwdFlat.x * 0.4, z1: az + fwdFlat.z * 0.4 };
          this.state = 'climb';
          return { bobY: 0 };
        }
      }
    }
    return { bobY };
  }

  updateClimb(dt) {
    const c = this.climb, p = this.pos;
    if (c.kind === 'ladder') {
      const L = c.L;
      c.t += dt;
      const toLadder = clamp(c.t / 0.5, 0, 1);
      const bx = L.x - 0.38;
      if (c.t < 0.5) {
        p.x = lerp(c.x0, bx, toLadder); p.z = lerp(c.z0, L.z, toLadder);
        return;
      }
      const topEye = L.top + EYE;
      if (this.eyeY < topEye + 0.1 && !c.over) {
        this.eyeY += dt * 1.1;
        p.x = bx; p.z = L.z;
        this.vel.set(0, 0, 0);
        return;
      }
      c.over = (c.over || 0) + dt;
      const k = clamp(c.over / 0.7, 0, 1);
      p.x = lerp(bx, L.deckX, k * k * (3 - 2 * k));
      this.eyeY = lerp(topEye + 0.1, topEye, k);
      if (k >= 1) { this.state = 'ground'; this.feetY = L.top; this.vy = 0; this.climb = null; }
      return;
    }
    // ledge (floating dock)
    c.t += dt / 0.9;
    const k = clamp(c.t, 0, 1);
    const e = k * k * (3 - 2 * k);
    p.x = lerp(c.x0, c.x1, e); p.z = lerp(c.z0, c.z1, e);
    const g = this.world.groundAt(c.x1, c.z1, 5, 0);
    const top = g.y + EYE;
    this.eyeY = lerp(c.y0, top, Math.sin(e * Math.PI / 2)) + Math.sin(e * Math.PI) * 0.25;
    if (k >= 1) { this.state = 'ground'; this.feetY = g.y; this.vy = 0; this.climb = null; }
  }
}
