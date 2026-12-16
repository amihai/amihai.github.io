import * as THREE from 'three';
import { glossy } from './materials.js';
import { canvasTex, drawCardFront, drawCardBack, drawBadge } from './draw.js';
import { easeOutBack, clamp } from './util.js';

// Mojo, the chameleon from the AestheticID mark (public/mojo.svg): four circle sectors and an eye.
// SVG units -> metres: x' = (x + 63) / 150, y' = -(y - 40.5) / 150. The figure spans about 1.9 × 1.6.
const S = 1 / 150;
const P = (x, y) => [(x + 63) * S, -(y - 40.5) * S];
export const MOJO_HALF_HEIGHT = 0.81 + 0.06;

function sector([cx, cy], r, a0, a1, depth) {
  const sh = new THREE.Shape();
  sh.moveTo(cx, cy);
  sh.lineTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
  sh.absarc(cx, cy, r, a0, a1, false);
  sh.lineTo(cx, cy);
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.04, bevelSegments: 6, curveSegments: 56 });
  g.translate(0, 0, -depth / 2);
  g.computeBoundingBox();
  const c = new THREE.Vector3(); g.boundingBox.getCenter(c);
  g.translate(-c.x, -c.y, 0);
  return { geometry: g, center: c };
}

export class Mojo {
  constructor() {
    this.group = new THREE.Group();       // world placement
    this.body = new THREE.Group();        // hop / squash
    this.group.add(this.body);
    this.mats = {
      pink: glossy({ color: 0xe2336b }), cream: glossy({ color: 0xf3e5cc, sheen: 0.4 }),
      dark: glossy({ color: 0x3d2219 }), rose: glossy({ color: 0xeaa0a8 }),
      eye: glossy({ color: 0x24140f, roughness: 0.08 }), pupil: glossy({ color: 0xfff4e4, roughness: 0.1 }),
    };
    const D = 0.2;
    const defs = [
      { c: P(-63, 63), r: 144 * S, a: [0, Math.PI / 2], mat: 'pink', z: 0.06 },          // head
      { c: P(-99, 63), r: 108 * S, a: [0, Math.PI], mat: 'cream', z: -0.04 },            // body
      { c: P(-108, 63), r: 99 * S, a: [Math.PI, Math.PI * 1.5], mat: 'dark', z: 0 },     // tail
      { c: P(-108, 81), r: 81 * S, a: [Math.PI * 1.5, Math.PI * 2], mat: 'rose', z: 0.03 }, // leg
    ];
    this.parts = [];
    for (const d of defs) {
      const { geometry, center } = sector(d.c, d.r, d.a[0], d.a[1], D);
      const m = new THREE.Mesh(geometry, this.mats[d.mat]);
      m.castShadow = true;
      const pivot = new THREE.Group();
      pivot.position.set(center.x, center.y, d.z);
      pivot.add(m);
      pivot.userData.home = pivot.position.clone();
      this.body.add(pivot);
      this.parts.push(pivot);
    }
    // the eye (front and back, so Mojo can turn around), then the little dot
    const eye = new THREE.Group();
    const [ex, ey] = P(0, 0);
    eye.position.set(ex, ey, 0.06);
    const front = 0.06 + D / 2 + 0.06;
    for (const sgn of [1, -1]) {
      const ring = new THREE.Mesh(new THREE.SphereGeometry(27 * S, 40, 20), this.mats.eye);
      ring.scale.set(1, 1, 0.32); ring.position.z = sgn * (front - 0.06 + 0.02);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(13.5 * S, 32, 16), this.mats.pupil);
      pupil.scale.set(1, 1, 0.55); pupil.position.set(0.012, 0.01, sgn * (front - 0.06 + 0.07));
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3) }));
      spark.position.set(0.035, 0.04, sgn * (front - 0.06 + 0.1));
      eye.add(ring, pupil, spark);
    }
    eye.userData.home = eye.position.clone();
    this.eye = eye;
    this.body.add(eye);
    this.parts.push(eye);
    const dot = new THREE.Group();
    const [dx, dy] = P(-108, 72);
    dot.position.set(dx, dy, 0.02);
    for (const sgn of [1, -1]) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(9 * S, 20, 12), this.mats.eye);
      s.scale.set(1, 1, 0.5); s.position.z = sgn * 0.17; dot.add(s);
    }
    dot.userData.home = dot.position.clone();
    this.body.add(dot);
    this.parts.push(dot);

    // the brand core: locked, it does not move with the style
    this.badgeTex = canvasTex(640, 300);
    this.badge = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.4), new THREE.MeshBasicMaterial({ map: this.badgeTex.tex, transparent: true, toneMapped: false }));
    this.badge.position.set(-0.34, -0.5, 0.42);
    this.group.add(this.badge);
    this.core = 0;
    this.pop = new Array(6).fill(1);
    this.walk = 0;
    this.squash = new THREE.Vector2(1, 1);   // extra squash (x along the face, y up) and tilt set by the acts
    this.tilt = 0;
    this.phase = 0;
    this.blink = 0;
    this.nextBlink = 2;
  }

  restyle(P) { this.badgeTex.redraw((g, w, h) => drawBadge(g, w, h, P)); }

  setColors(C) {
    this.mats.pink.color.copy(C.pink); this.mats.cream.color.copy(C.cream);
    this.mats.dark.color.copy(C.dark); this.mats.rose.color.copy(C.rose);
    this.mats.eye.color.copy(C.dark).multiplyScalar(0.55); this.mats.pupil.color.copy(C.light);
  }

  // pop[k] in 0..1: each part grows out of its constellation
  update(dt, time) {
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k];
      const s = this.pop[k] <= 0 ? 0 : easeOutBack(this.pop[k], 2.2);
      p.scale.setScalar(Math.max(1e-4, s));
      p.visible = this.pop[k] > 0.001;
      // a little life in each piece
      const h = p.userData.home;
      p.position.set(h.x, h.y + Math.sin(time * 1.7 + k * 1.3) * 0.012, h.z);
      p.rotation.z = Math.sin(time * 1.1 + k) * 0.015 + (k === 2 ? Math.sin(time * 2.2) * 0.05 * (0.4 + this.walk) : 0);
    }
    // blink
    if (time > this.nextBlink) { this.blink = 1; this.nextBlink = time + 2.5 + Math.random() * 3.5; }
    this.blink = Math.max(0, this.blink - dt * 7);
    this.eye.scale.y = 1 - 0.85 * Math.sin(Math.PI * this.blink) * (this.pop[4] > 0.99 ? 1 : 0) + 1e-4;
    if (this.pop[4] < 0.999) this.eye.scale.y = Math.max(1e-4, easeOutBack(this.pop[4], 2.2));
    // walking: little hops with squash and stretch
    this.phase += dt * (2.4 * this.walk + 0.8);
    const hop = Math.abs(Math.sin(this.phase * Math.PI));
    const breathe = Math.sin(time * 2.0) * 0.012;
    // the act's squash keeps the feet where they are (the figure is 0.81 tall below its centre)
    this.body.position.y = this.walk * hop * 0.22 + (this.squash.y - 1) * 0.81;
    const sq = this.walk * (hop < 0.25 ? (0.25 - hop) * 0.5 : -hop * 0.04);
    this.body.scale.set((1 + sq + breathe) * this.squash.x, (1 - sq - breathe * 0.5) * this.squash.y, 1);
    this.body.rotation.z = this.tilt;
    this.badge.visible = this.core > 0.01;
    this.badge.material.opacity = clamp(this.core, 0, 1);
    this.badge.position.y = -0.5 + Math.sin(time * 1.3) * 0.015;
  }
}

// The Mojo card: Mojo folded into a portable profile.
export class MojoCard {
  constructor(dims) {
    this.dims = dims;
    this.group = new THREE.Group();
    const w = 1.6, h = 1.0, r = 0.12;
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2 + r, -h / 2); sh.lineTo(w / 2 - r, -h / 2); sh.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    sh.lineTo(w / 2, h / 2 - r); sh.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); sh.lineTo(-w / 2 + r, h / 2);
    sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); sh.lineTo(-w / 2, -h / 2 + r); sh.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 3, curveSegments: 10 });
    g.translate(0, 0, -0.015);
    this.edgeMat = glossy({ color: 0xe2336b });
    const body = new THREE.Mesh(g, this.edgeMat);
    body.castShadow = true;
    this.front = canvasTex(800, 500);
    this.back = canvasTex(800, 500);
    const fm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.front.tex, transparent: true }));
    fm.position.z = 0.032;
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.back.tex, transparent: true }));
    bm.position.z = -0.032; bm.rotation.y = Math.PI;
    this.group.add(body, fm, bm);
    this.group.visible = false;
  }
  restyle(P) {
    this.front.redraw((g, w, h) => drawCardFront(g, w, h, P, this.dims));
    this.back.redraw((g, w, h) => drawCardBack(g, w, h, P));
  }
  setColors(C) { this.edgeMat.color.copy(C.pink); }
}
