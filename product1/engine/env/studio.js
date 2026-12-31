import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';
import { imperfect, matte } from '../kit/materials.js';
import { PolishedFloor } from './gloss.js';

// A bright photo studio for one object: a seamless paper backdrop, a large soft key light, a fill, an overhead light, and dark
// cards that draw the edges of metal and glass. Everything is real light: soft shadows that sharpen toward the contact point,
// reflections of the lights in the object, a faint mirror image on the table.
//
//   const studio = new Studio(ctx, { size: 0.3, backdrop: '#ebe5da' });      // size: the largest side of the object, in metres
//   return { daylight: studio, mirrors: studio.mirrors, ... };
// Slides move the key light with sun: [elevation, azimuth] (degrees; 180 = from behind the camera when it looks toward -z).
// When something moves (an exploded view, a turning part), set studio.dirty = true so that the shadows follow.
const ENV = /* glsl */ `
varying vec3 vD;
uniform vec3 uKey, uRoom, uFloor;
uniform float uPower, uCards;
float softbox(vec3 d, vec3 l, vec2 size, float edge) {
  float k = dot(d, l);
  if (k <= 0.0) return 0.0;
  vec3 u = normalize(cross(vec3(0.0, 1.0, 0.001), l)), v = cross(l, u);
  vec2 q = abs(vec2(dot(d, u), dot(d, v)) / k) - size;
  return smoothstep(edge, -edge, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
}
void main() {
  vec3 d = normalize(vD), side = normalize(vec3(uKey.z, 0.0, -uKey.x)), away = normalize(vec3(-uKey.x, 0.55, -uKey.z));
  vec3 c = mix(uFloor, uRoom, smoothstep(-0.22, 0.12, d.y)) * mix(1.0, 1.25, smoothstep(0.1, 1.0, d.y));
  float cards = softbox(d, normalize(side + vec3(0.0, 0.12, 0.0)), vec2(0.16, 0.9), 0.04) + softbox(d, normalize(-side + vec3(0.0, 0.12, 0.0)), vec2(0.13, 0.9), 0.04) + softbox(d, normalize(vec3(uKey.x, 0.02, uKey.z)), vec2(0.9, 0.05), 0.03) * 0.6;
  c *= 1.0 - uCards * min(cards, 1.0);
  c += softbox(d, normalize(vec3(0.02, 1.0, 0.04)), vec2(0.75, 0.5), 0.12) * vec3(1.0, 0.985, 0.96) * 2.6;
  c += softbox(d, away, vec2(0.34, 0.75), 0.05) * vec3(0.94, 0.97, 1.0) * 1.7;
  c += softbox(d, uKey, vec2(0.42, 0.42), 0.05) * vec3(1.0, 0.965, 0.91) * 5.5;
  gl_FragColor = vec4(c * uPower, 1.0);
}`;

export class Studio {
  constructor(ctx, { size = 0.3, backdrop = '#ebe5da', level = 0, key = [46, 222], power = 1, cards = 0.8, gloss = 0.42, rough = 0.42, soft = 7, sun = null } = {}) {
    Object.assign(this, { renderer: ctx.renderer, scene: ctx.scene, size, level, sun: sun || key, power, dirty: true, applied: [-999, 0], envKey: [-999, 0], mirrors: [] });
    const s = this.scene, paper = new THREE.Color(backdrop);
    // the sweep: paper that lies on the table and curves up behind it, all the way round so that the camera can go anywhere
    const R = size * 9, bend = size * 5, H = size * 16, prof = [[0.0001, 0], [R * 0.4, 0], [R * 0.75, 0], [R, 0]];
    for (let i = 1; i <= 24; i++) { const a = (i / 24) * (Math.PI / 2); prof.push([R + Math.sin(a) * bend, bend * (1 - Math.cos(a))]); }
    prof.push([R + bend, H]);
    const mat = this.paper = imperfect(matte(paper, rough), { tone: 0.012, rough: 0.05, scale: 0.6 / size });
    mat.side = THREE.DoubleSide;
    this.sweep = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 96), mat);
    this.sweep.position.y = level; this.sweep.receiveShadow = true; this.sweep.name = 'sweep';
    s.add(this.sweep);
    s.background = paper.clone();
    if (gloss > 0) this.mirrors.push(new PolishedFloor(mat, { level, blur: 0.62, strength: gloss, slack: -size * 0.002 }));
    // the soft key: several lamps spread over the face of a softbox. Together they make a true penumbra
    const n = ctx.phone ? 4 : 9, r = mulberry32(5);
    this.lamps = Array.from({ length: n }, (_, i) => {
      const l = new THREE.DirectionalLight(0xfff4e6, 1), a = i * 2.39996 + r(), q = Math.sqrt((i + 0.5) / n), c = l.shadow.camera, e = size * 2.1;
      l.userData.off = [Math.cos(a) * q * soft, Math.sin(a) * q * soft]; l.castShadow = true;
      l.shadow.mapSize.setScalar(ctx.phone ? 1024 : 1536); l.shadow.radius = 2.2; l.shadow.bias = -0.0004; l.shadow.normalBias = size * 0.006;
      Object.assign(c, { left: -e, right: e, top: e, bottom: -e, near: size, far: size * 14 }); c.updateProjectionMatrix();
      l.target.position.set(0, level + size * 0.3, 0);
      s.add(l, l.target);
      return l;
    });
    this.env = new THREE.Scene();
    this.envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fragmentShader: ENV, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      uniforms: { uKey: { value: new THREE.Vector3(0, 1, 0) }, uRoom: { value: paper.clone().multiplyScalar(0.62) }, uFloor: { value: paper.clone().multiplyScalar(0.8) }, uPower: { value: 1 }, uCards: { value: cards } } });
    this.env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), this.envMat));
  }
  // everything that should stay in the light: call it when the object is not at the origin
  aim(p) { for (const l of this.lamps) l.target.position.copy(p); this.applied[0] = -999; }
  attach(deck) {
    const p = deck.pipeline, w = deck.world;
    p.aoRadius = this.size * 0.3; p.ao = 0.75; p.bloom = 0.03; p.vignette = 0.1; p.temp = 0.02;
    if (!w.mirrors) p.mirrors.push(...this.mirrors);
  }
  place() { this.envKey[0] = -999; this.dirty = true; }
  static dir(e, a) { const E = (e * Math.PI) / 180, A = (a * Math.PI) / 180; return new THREE.Vector3(-Math.sin(A) * Math.cos(E), Math.sin(E), -Math.cos(A) * Math.cos(E)); }
  update(dt, time, deck) {
    const s = deck.sunNow || this.sun, off = (a, d) => Math.abs(s[0] - a[0]) > d || Math.abs(s[1] - a[1]) > d;
    if (off(this.applied, 0.05)) {
      this.applied = [...s]; this.dirty = true;
      for (const l of this.lamps) { const [x, y] = l.userData.off; l.position.copy(l.target.position).addScaledVector(Studio.dir(s[0] + y, s[1] + x / Math.cos((s[0] * Math.PI) / 180)), this.size * 7); l.intensity = (2.7 * this.power) / this.lamps.length; l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
    }
    if (off(this.envKey, 1.5)) {
      this.envKey = [...s];
      this.envMat.uniforms.uKey.value.copy(Studio.dir(...s)); this.envMat.uniforms.uPower.value = this.power;
      this.pmrem ||= new THREE.PMREMGenerator(this.renderer);
      const old = this.envRT;
      this.envRT = this.pmrem.fromScene(this.env, 0, 0.1, 50, { size: 256 });
      this.scene.environment = this.envRT.texture;
      old?.dispose();
    }
    if (this.dirty) { this.renderer.shadowMap.needsUpdate = true; this.dirty = false; }
  }
}
