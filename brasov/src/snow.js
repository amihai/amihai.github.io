import * as THREE from 'three';
import { U } from './materials.js';
import { mulberry32 } from './util.js';

// Snow in the air around the camera: flakes in a box that wraps as the camera moves, warm where they pass a lamp.
export class Snowfall {
  constructor(n = 9000) {
    const r = mulberry32(2212), a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = r();
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('s', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    this.u = { uTime: U.uTime, uAmount: { value: 0 }, uBox: { value: new THREE.Vector3(46, 28, 46) }, uCol: { value: new THREE.Color() }, tLamp: U.tLamp, uLampP: U.uLampP, uLampCol: U.uLampCol, uLamps: U.uLamps, tTerr: U.tTerr, uTerrP: U.uTerrP, uPx: { value: 1 } };
    const m = new THREE.ShaderMaterial({ name: 'Snowfall', uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: /* glsl */ `attribute vec4 s; uniform float uTime, uAmount, uPx, uLamps; uniform vec3 uBox, uCol, uLampCol; uniform sampler2D tLamp, tTerr; uniform vec4 uLampP, uTerrP; varying vec2 vQ; varying vec4 vC;
        void main() {
          vQ = position.xy; float sp = .75 + s.w * .7, t = uTime; vec3 p = s.xyz * uBox + vec3(t * .55 + sin(t * .7 + s.w * 40.0) * .35, -t * sp, t * -.22 + cos(t * .55 + s.x * 40.0) * .35);
          p = mod(p - cameraPosition, uBox) - uBox * .5; float edge = 1.0 - smoothstep(.36, .5, max(max(abs(p.x) / uBox.x, abs(p.z) / uBox.z), abs(p.y) / uBox.y)); p += cameraPosition;
          vec4 v = viewMatrix * vec4(p, 1.0); float d = max(-v.z, .02), r0 = .010 + .014 * s.y, r1 = max(r0, d * uPx * 1.1), blur = 1.0 + 5.0 * smoothstep(2.2, .3, d);
          v.xy += position.xy * r1 * blur; gl_Position = projectionMatrix * v;
          vec2 uv = (p.xz - uLampP.xy) * uLampP.z; float h = p.y - texture2D(tTerr, (p.xz - uTerrP.xy) * uTerrP.z + uTerrP.w).r; vec4 l = textureLod(tLamp, uv, 1.0);
          vec3 c = uCol + uLampCol * (l.r + l.a * .6) * uLamps * .34 / (1.0 + pow(max(h - 4.0, 0.0) / 3.0, 2.0));
          float a = edge * min(1.0, (r0 * r0) / (r1 * r1) * 1.6) / (blur * blur) * smoothstep(.12, .5, d); vC = vec4(c, a * .95); if (s.x * .999 > uAmount || h < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: 'varying vec2 vQ; varying vec4 vC; void main() { float r = dot(vQ, vQ); if (r > 1.0) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - r) * (1.0 - r * .3)); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 960;
  }
  update(camera, h, skyE, amount) { this.u.uAmount.value = amount; this.mesh.visible = amount > .002; this.u.uPx.value = 2 * Math.tan(camera.fov * Math.PI / 360) / h; this.u.uCol.value.setRGB(skyE[0], skyE[1], skyE[2]).multiplyScalar(.30); }
}
