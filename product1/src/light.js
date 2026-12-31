import * as THREE from 'three';
import { Studio, clamp, lerp } from '@engine';
import { SEA_GLSL, causticMap, wetPicture } from './sea.js';

// The light of the set. Metal shows nothing but its surroundings, so the surroundings are a real product studio: paper lit from
// behind and below, a dark room on the side of the camera, a large softbox as key, a narrow strip on each side that draws the edges,
// and black flags beside them. The room turns with the key light, so that reflections glide when the light moves.
const ENV = /* glsl */ `
varying vec3 vD;
uniform float uElev, uPower;
float box(vec3 d, vec3 l, vec2 size, float edge) {
  float k = dot(d, l); if (k <= 0.0) return 0.0;
  vec3 u = normalize(cross(vec3(0.0, 1.0, 0.001), l)), v = cross(l, u);
  vec2 q = abs(vec2(dot(d, u), dot(d, v)) / k) - size;
  return smoothstep(edge, -edge, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
}
vec3 to(float e, float a) { return vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e)); }        // a = 0: where the key light stands
void main() {
  vec3 d = normalize(vD); float back = smoothstep(0.55, -0.6, d.z), up = d.y;
  vec3 paper = vec3(0.86, 0.855, 0.84), dark = vec3(0.085, 0.09, 0.1), c = mix(dark, paper, back);
  c = mix(c, vec3(0.62, 0.615, 0.6) * mix(0.55, 1.0, back), smoothstep(0.05, -0.3, up));                // the table
  c = mix(c, vec3(0.2, 0.205, 0.22), smoothstep(0.3, 0.9, up) * 0.85);                                  // the ceiling, unlit
  float flags = box(d, to(0.1, 1.95), vec2(0.13, 1.3), 0.05) + box(d, to(0.1, -1.95), vec2(0.13, 1.3), 0.05) + box(d, to(0.95, 3.14), vec2(1.4, 0.1), 0.06);
  c *= 1.0 - 0.93 * min(flags, 1.0);
  vec3 key = to(uElev, 0.0); float k = box(d, key, vec2(0.5, 0.4), 0.06), fall = 0.62 + 0.38 * smoothstep(-0.5, 0.5, dot(d, normalize(cross(key, vec3(1.0, 0.0, 0.0)))));
  c += k * fall * vec3(1.0, 0.975, 0.93) * 6.2;
  c += box(d, to(0.25, 1.35), vec2(0.075, 1.1), 0.035) * vec3(0.96, 0.98, 1.0) * 4.2;                    // edge strips
  c += box(d, to(0.25, -1.3), vec2(0.075, 1.1), 0.035) * vec3(0.96, 0.98, 1.0) * 3.4;
  c += box(d, normalize(vec3(0.1, 1.0, -0.42)), vec2(0.62, 0.3), 0.2) * vec3(1.0, 0.99, 0.97) * 2.1;     // a cloth above and behind, with a soft edge
  gl_FragColor = vec4(c * uPower, 1.0);
}`;
const SEA = `varying vec3 vD; ${SEA_GLSL}
void main() { gl_FragColor = vec4(seaAt(normalize(vD)) * 1.5, 1.0); }`;
const VERT = 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export class Light extends Studio {
  constructor(ctx, o) {
    super(ctx, o);
    this.envMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: VERT, fragmentShader: ENV, uniforms: { uElev: { value: 0.8 }, uPower: { value: 1 } } });
    this.env.children[0].material = this.envMat; this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const sea = new THREE.Scene(), ball = new THREE.Mesh(this.env.children[0].geometry, new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: VERT, fragmentShader: SEA })); sea.add(ball);
    this.sea = this.pmrem.fromScene(sea, 0, 0.1, 50, { size: 256 }).texture;
    this.elev = -999; this.at = new THREE.Vector3(0, 0.15, 0); this.last = ''; this.warm = new THREE.Color(0xfff4e6); this.blue = new THREE.Color(0x8fd4ff); this.tone = this.paper.color.clone();
  }
  attach(deck) { super.attach(deck); const p = deck.pipeline; p.aoRadius = 0.03; p.ao = 0.7; p.bloom = 0.028; p.vignette = 0.08; p.temp = 0.01; p.lens = 0.2; wetPicture(p, causticMap()); p.uwSigma.set(0.5, 0.16, 0.12); }
  place() { this.elev = -999; this.last = ''; this.dirty = true; }
  // night 0..1 turns the lamps down · wet: the sea · aim: what the shadows are drawn for
  update(dt, time, deck) {
    const { night = 0, wet = 0, aim } = (this.now = this.read(deck)), [e, a0] = deck.sunNow || this.sun, a = a0 + (deck.calm ? 0 : (this.now.sway || 0) * 24 * Math.sin(time * 0.5)), p = deck.pipeline, A = (a * Math.PI) / 180, dusk = 0.036 ** clamp(night, 0, 1), on = (dusk - 0.036) / 0.964;      // even steps for the eye: it sees ratios
    if (aim) this.at.copy(aim);
    const key = [e.toFixed(2), a.toFixed(2), night.toFixed(3), wet, ...this.at.toArray().map((v) => v.toFixed(4))].join();
    if (key !== this.last) {
      this.last = key; this.dirty = true;
      for (const l of this.lamps) { const [x, y] = l.userData.off, spread = wet ? 0.35 : 1; l.target.position.copy(this.at); l.position.copy(this.at).addScaledVector(Studio.dir(e + y * spread, a + (x * spread) / Math.cos((e * Math.PI) / 180)), this.size * 7); l.intensity = ((wet ? 2.6 : 2.55) * on) / this.lamps.length; l.color.copy(wet ? this.blue : this.warm); l.updateMatrixWorld(); l.target.updateMatrixWorld(); }
    }
    if (Math.abs(e - this.elev) > 0.6) { this.elev = e; this.envMat.uniforms.uElev.value = (e * Math.PI) / 180; const old = this.envRT; this.envRT = this.pmrem.fromScene(this.env, 0, 0.1, 50, { size: 256 }); old?.dispose(); }
    this.scene.environment = wet ? this.sea : this.envRT.texture; this.scene.environmentRotation.set(0, wet ? 0 : A + Math.PI, 0); this.scene.environmentIntensity = wet ? 1 : dusk; p.bloom = lerp(0.028, 0.075, clamp(night, 0, 1));
    p.sunDir.copy(Studio.dir(e, a)); p.under.set(wet ? 30 : 0, 0, 0, wet ? 1 : 0);
    if (this.dirty) { this.renderer.shadowMap.needsUpdate = true; this.dirty = false; }
  }
}
