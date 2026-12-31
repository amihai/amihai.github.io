import * as THREE from 'three';
import { AT, R, clamp, heightAt, lerp, offset, smooth } from './planet.js';

// The camera operator on a ball. It keeps the promises of the engine's Director (goTo, placeAt, moving, progress...), but
// travels along the curve: from stop to stop in a low arc over the meadows, looking ahead, with a level horizon all the way.
//
// A stop says where it is in the language of a walker:
//   place  a name from the map        pos   [east, up, north] metres from there; up = null is eye height
//   look   the same, for the subject; or a function (heavens) => world point      fov   degrees
//   sun    height of the sun above the seen horizon there, in degrees; evening: true = it is going down
const EYE = 1.68, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
export const spot = (place, [e, u, n]) => { const d = offset(AT[place], e, n), v = V(d.x, d.y, d.z); return v.multiplyScalar(R + (u ?? EYE) + Math.max(0, heightAt(d))); };

export class PlanetDirector {
  constructor(camera, slides, { heavens, calm = false } = {}) {
    Object.assign(this, { camera, slides, heavens, calm });
    this.index = 0; this.move = null; this.fov = 50; this.shift = [0, 0]; this.sun = null; this.dim = 1; this.tall = false; this.idle = { dist: 8, w: 1 };
    this.base = { pos: V(), yaw: 0, pitch: 0 }; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.gone = 0;
    this.onArrive = null; this.onStep = null;
  }
  get moving() { return !!this.move; }
  progress() { return this.move ? clamp(this.move.t / this.move.d, 0, 1) : 1; }
  stop() { this.move = null; this.dim = 1; }
  point(p) { return typeof p === 'function' ? p(this.heavens) : Array.isArray(p) ? V(...p) : p.clone(); }
  slide(i) { return this.slides[i]; }

  // orientation from a place, with the horizon level there
  facing(pos, look, out = new THREE.Quaternion()) {
    const up = pos.clone().normalize(), f = look.clone().sub(pos).normalize(), s = V().crossVectors(f, up); if (s.lengthSq() < 1e-6) s.set(1, 0, 0); s.normalize();
    return out.setFromRotationMatrix(this.m.makeBasis(s, V().crossVectors(s, f), f.negate()));
  }
  // the view from space hangs on the stars: the little planet turns in it, the Earth stays where it was put.
  // planet, earth: where they are to be seen, [across, down] as fractions of the screen; far: metres from the centre
  space(s) {
    const h = this.heavens, t = Math.tan((s.fov * Math.PI) / 360), a = Math.max(1.2, this.camera.aspect), ray = ([x, y]) => V((2 * x - 1) * t * a, (1 - 2 * y) * t, -1).normalize(), p = ray(s.space.planet), e = ray(s.space.earth), E = h.earthDir, S = h.sun;
    const th = p.angleTo(e), side = V().crossVectors(E, S).normalize().applyAxisAngle(E, s.space.roll || 0), P = E.clone().applyAxisAngle(side, th), basis = (u, v) => { const x = u.clone(), z = V().crossVectors(u, v).normalize(); return new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z); };
    const q = new THREE.Quaternion().setFromRotationMatrix(basis(P, E).multiply(basis(p, e).transpose())), pos = P.clone().multiplyScalar(-s.space.far); return { pos, q, look: V(), fov: s.fov, dist: s.space.far };
  }
  viewOf(i) { if (this.slide(i).space) return this.space(this.slide(i)); const s = this.slide(i), pos = this.point(s.pos), look = this.point(s.look); return { pos, look, q: this.facing(pos, look), fov: s.fov || 50, dist: pos.distanceTo(look) }; }

  placeAt(i) {
    this.index = i; this.move = null; this.dim = 1; const s = this.slide(i), h = this.heavens;
    if (s.sun !== undefined) { h.run = null; h.turn = this.turnOf(i); h.sunFor(h.turn); }
    let v = this.viewOf(i); this.apply(v.pos, v.q); if (typeof s.look === 'function') { v = this.viewOf(i); this.apply(v.pos, v.q); } this.set(v); this.camera.updateMatrixWorld(); h.update(0, h.light.u.ppTime.value, this.camera, v.pos.clone().normalize());
  }
  turnOf(i) { const s = this.slide(i); return this.heavens.turnFor(V(...s.at), s.sun, !!s.evening); }
  set(v) { this.base.pos.copy(v.pos); this.base.q = v.q.clone(); this.fov = v.fov; this.idle.dist = v.dist; this.gone = 0; }
  apply(pos, q) { this.camera.position.copy(pos); this.camera.quaternion.copy(q); }
  syncFromCamera() { this.base.pos.copy(this.camera.position); this.base.q = this.camera.quaternion.clone(); }

  goTo(j) {
    this.index = j; const s = this.slide(j);
    if (this.calm) { this.placeAt(j); this.move = { t: 0, d: 0.4, still: true, to: this.viewOf(j) }; return 0.4; }
    if (s.sun !== undefined) this.heavens.goTo(this.turnOf(j), 1);          // where the sky will stand on arrival
    const run = this.heavens.run, turn = this.heavens.turn; if (run) { this.heavens.turn = run.from - run.d; this.heavens.sunFor(this.heavens.turn); }
    const to = this.viewOf(j); if (run) { this.heavens.turn = turn; this.heavens.sunFor(turn); }
    const d = this.fly(to); if (run) run.seconds = d;
    return d;
  }
  // a flight to a view { pos, q, fov }; returns its seconds
  fly(to, seconds) {
    const a = this.camera.position.clone(), b = to.pos, na = a.clone().normalize(), nb = b.clone().normalize(), arc = na.angleTo(nb) * R, high = Math.max(a.length(), b.length()) - R > 40;
    const d = seconds ?? clamp(high ? 6.5 : 2.4 + arc / 13, 2.2, 9.5), axis = V().crossVectors(na, nb); if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0).cross(na); axis.normalize();
    const way = (n) => V().crossVectors(axis, n).normalize(), look = (q, n) => { const f = V(0, 0, -1).applyQuaternion(q), w = way(n), side = V().crossVectors(w, n); return { yaw: Math.atan2(f.dot(side), f.dot(w)), pitch: Math.asin(clamp(f.dot(n), -1, 1)) }; };
    this.move = { t: 0, d, a, b, na, axis, angle: na.angleTo(nb), ra: a.length(), rb: b.length(), arc, high, qa: this.camera.quaternion.clone(), qb: to.q.clone(), la: look(this.camera.quaternion, na), lb: look(to.q, nb), fova: this.fov, to, lift: arc < 4 ? 0 : clamp(2.2 + arc * 0.13, 0, 13) };
    return d;
  }

  update(dt, time) {
    const m = this.move;
    if (!m) return this.rest(dt, time);
    m.t += dt; const t = clamp(m.t / m.d, 0, 1);
    if (m.high) this.fall(m, t); else if (!m.still) {
      const e = ease(t), n = m.na.clone().applyAxisAngle(m.axis, m.angle * e), r = lerp(m.ra, m.rb, e) + m.lift * Math.sin(Math.PI * e) ** 2, pos = n.clone().multiplyScalar(Math.max(r, R + Math.max(0, heightAt(n)) + 1.2));
      if (m.arc < 4) this.q.slerpQuaternions(m.qa, m.qb, e); else {
        // look ahead on the way, and turn to the subject before arriving
        const out = 1 - smooth(0, 0.34, t), into = smooth(0.52, 0.97, t), wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x)), yaw = wrap(m.la.yaw) * out + wrap(m.lb.yaw) * into, pitch = m.la.pitch * out + m.lb.pitch * into - 0.2 * (1 - out) * (1 - into);
        const w = V().crossVectors(m.axis, n).normalize(), side = V().crossVectors(w, n), h = w.multiplyScalar(Math.cos(yaw)).addScaledVector(side, Math.sin(yaw)), f = h.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(n, Math.sin(pitch)), s = V().crossVectors(h, n);
        this.q.setFromRotationMatrix(this.m.makeBasis(s, V().crossVectors(s, f), f.negate()));
      }
      this.apply(pos, this.q); this.fov = lerp(m.fova, m.to.fov, e);
    }
    if (t >= 1) { this.move = null; this.set(m.to); this.idle.w = 0; if (m.then) m.then(); else this.onArrive?.(this.index); }
  }
  // down from the stars, or back up to them (the same way, backwards): the height changes by factors, so that it never seems
  // to rush, and the eye rests on the meadow ahead until one nearly stands in it
  fall(m, t) {
    const down = m.rb < m.ra, k = down ? t : 1 - t, e = ease(k), [sky, land] = down ? [m.ra, m.rb] : [m.rb, m.ra], [qs, ql] = down ? [m.qa, m.qb] : [m.qb, m.qa], n = m.na.clone().applyAxisAngle(m.axis, m.angle * (down ? e : 1 - e));
    const foot = down ? m.b : m.a, u = foot.clone().normalize(), f = V(0, 0, -1).applyQuaternion(ql); f.addScaledVector(u, -f.dot(u)).normalize();
    const pos = n.clone().multiplyScalar(Math.max(R + Math.exp(lerp(Math.log(sky - R), Math.log(land - R), e)), R + Math.max(0, heightAt(n)) + 1.2)), ahead = u.clone().multiplyScalar(Math.cos(0.2)).addScaledVector(f, Math.sin(0.2)).multiplyScalar(R + 1.5);
    this.facing(pos, ahead, this.q); const q = qs.clone().slerp(this.q, smooth(0.02, 0.40, k)).slerp(ql, smooth(0.50, 1, k)); this.apply(pos, q); this.fov = lerp(m.fova, m.to.fov, ease(t));
  }
  // someone who stands still and breathes; when the subject moves (the Earth, the sun), the eye follows it
  rest(dt, time) {
    if (this.slide(this.index).space) { const v = this.space(this.slide(this.index)); this.base.pos.copy(v.pos); this.base.q = v.q; return this.apply(v.pos, v.q); }
    const b = this.base, s = this.slide(this.index); this.idle.w = Math.min(1, this.idle.w + dt * 0.4); if (!b.q) return;
    this.gone += dt; const w = this.calm ? 0 : this.idle.w * this.idle.w, k = w * clamp(this.idle.dist / 8, 0.05, 2), up = b.pos.clone().normalize();
    if (s.drift && !this.calm) { const c = this.point(s.look), ax = s.drift === 'around' ? c.clone().normalize() : V(0, 1, 0); b.pos.applyAxisAngle(ax, dt * (s.speed || 0.006) * w); }
    const q = s.drift || typeof s.look === 'function' ? this.facing(b.pos, this.point(s.look), this.q) : this.q.copy(b.q);
    if (typeof s.look === 'function') q.slerp(b.q, 1 - w);
    const p = b.pos.clone().addScaledVector(up, Math.sin(time * 0.42) * 0.006 * k); p.x += Math.sin(time * 0.21 + 1.3) * 0.007 * k; p.z += Math.sin(time * 0.17 + 0.4) * 0.007 * k;
    this.apply(p, q);
  }
  checkPaths() { return []; }
}
