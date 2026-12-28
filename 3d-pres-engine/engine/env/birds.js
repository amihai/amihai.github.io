import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';

// Seagulls, gliding and flapping in wide circles high above: seen small, they give a coast its scale and its life.
//   const gulls = new Birds({ count: 7, x: 0, z: -20 }); scene.add(gulls.group);   gulls.update(time) every frame
function wingGeometry(span, chord, tipBlack) {
  const g = new THREE.BufferGeometry();
  const pos = [0, 0, chord * 0.5, span, 0, chord * 0.15, span * 0.92, 0, -chord * 0.35, 0, 0, -chord * 0.5];
  const c1 = new THREE.Color(0xaab2b8), c2 = tipBlack ? new THREE.Color(0x1d1d1f) : new THREE.Color(0xa3abb1);
  const col = [c1.r, c1.g, c1.b, c2.r, c2.g, c2.b, c2.r, c2.g, c2.b, c1.r, c1.g, c1.b];
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

export class Birds {
  constructor({ count = 8, x = 0, z = 0, height = 21 } = {}) {
    this.group = new THREE.Group();
    this.birds = [];
    const rnd = mulberry32(8);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.7 });
    const wingMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    const bodyGeo = new THREE.SphereGeometry(0.1, 10, 8);
    bodyGeo.scale(0.9, 0.85, 3.2);
    const headGeo = new THREE.SphereGeometry(0.065, 8, 6);
    const beakGeo = new THREE.ConeGeometry(0.018, 0.08, 5);
    beakGeo.rotateX(Math.PI / 2);
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xe5b52a, roughness: 0.5 });
    const tailGeo = new THREE.BufferGeometry();
    tailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.25, 0.09, 0, -0.42, -0.09, 0, -0.42], 3));
    tailGeo.computeVertexNormals();
    for (let i = 0; i < count; i++) {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(bodyGeo, bodyMat));
      const head = new THREE.Mesh(headGeo, bodyMat);
      head.position.set(0, 0.04, 0.3);
      b.add(head);
      const beak = new THREE.Mesh(beakGeo, beakMat);
      beak.position.set(0, 0.03, 0.39);
      b.add(beak);
      b.add(new THREE.Mesh(tailGeo, new THREE.MeshStandardMaterial({ color: 0xf0f0ee, side: THREE.DoubleSide })));
      const wings = [];
      for (const s of [-1, 1]) {
        const inner = new THREE.Group();
        const innerMesh = new THREE.Mesh(wingGeometry(0.34, 0.2, false), wingMat);
        innerMesh.scale.x = s;
        inner.add(innerMesh);
        const outer = new THREE.Group();
        outer.position.x = s * 0.33;
        const outerMesh = new THREE.Mesh(wingGeometry(0.36, 0.17, true), wingMat);
        outerMesh.scale.x = s;
        outer.add(outerMesh);
        inner.add(outer);
        inner.position.set(s * 0.05, 0.02, 0.05);
        b.add(inner);
        wings.push({ inner, outer, s });
      }
      b.scale.setScalar(1.15);
      this.group.add(b);
      this.birds.push({
        obj: b, wings,
        cx: x - 60 + rnd() * 120, cz: z - 30 + rnd() * 60, r: 18 + rnd() * 30, h: height + rnd() * 18,
        speed: (0.18 + rnd() * 0.12) * (rnd() < 0.5 ? 1 : -1), phase: rnd() * 6.28, flapT: rnd() * 10,
      });
    }
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  }

  update(time) {
    for (const b of this.birds) {
      const a = b.phase + time * b.speed;
      const x = b.cx + Math.cos(a) * b.r + Math.sin(a * 2.3) * 4;
      const z = b.cz + Math.sin(a) * b.r * 0.7;
      const y = b.h + Math.sin(a * 1.7 + b.phase) * 2.5;
      const nx = b.cx + Math.cos(a + 0.01 * Math.sign(b.speed)) * b.r + Math.sin((a + 0.01) * 2.3) * 4;
      const nz = b.cz + Math.sin(a + 0.01 * Math.sign(b.speed)) * b.r * 0.7;
      b.obj.position.set(x, y, z);
      b.obj.lookAt(nx, y + Math.cos(a * 1.7 + b.phase) * 0.02, nz);
      b.obj.rotateZ(-0.35 * Math.sign(b.speed));
      const cycle = (time + b.flapT) % 9;
      const flapping = cycle < 2.6;
      const f = flapping ? Math.sin(time * 9 + b.phase) : 0;
      for (const w of b.wings) {
        const glide = 0.12;
        w.inner.rotation.z = w.s * (flapping ? f * 0.65 + 0.1 : glide);
        w.outer.rotation.z = w.s * (flapping ? f * 0.45 - 0.1 : -0.18);
      }
    }
  }
}
