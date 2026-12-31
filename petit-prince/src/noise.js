import * as THREE from 'three';
import { FSQuad, FS_VERT } from '@engine/core/util.js';

// Two small blocks of three-dimensional noise, drawn once on the graphics card, that tile without a seam:
//   air    64³   r, g, b soft noise at three grains, a cells        wind, patches in the grass, mist, ripples
//   cloud  128³  r billows (soft noise shaped by cells), g, b, a cells at finer and finer grain
const NOISE = /* glsl */ `
varying vec2 vUv;
uniform float uZ;
uniform int uKind;
vec3 h3(vec3 p, float per) { p = mod(p, per); uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u); uint n = (q.x ^ q.y ^ q.z); uvec3 r = n * uvec3(1597334673u, 3812015801u, 2798796415u); return vec3(r ^ (r >> 15u)) * (1.0 / 4294967295.0) * 2.0 - 1.0; }
float grad(vec3 x, float per) {
  vec3 i = floor(x), f = fract(x), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(normalize(h3(i + o, per) + 1e-4), f - o)
  return mix(mix(mix(G(vec3(0, 0, 0)), G(vec3(1, 0, 0)), u.x), mix(G(vec3(0, 1, 0)), G(vec3(1, 1, 0)), u.x), u.y), mix(mix(G(vec3(0, 0, 1)), G(vec3(1, 0, 1)), u.x), mix(G(vec3(0, 1, 1)), G(vec3(1, 1, 1)), u.x), u.y), u.z);
}
float cells(vec3 x, float per) {
  vec3 i = floor(x), f = fract(x); float d = 9.0;
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) { vec3 o = vec3(a, b, c), r = o + h3(i + o, per) * 0.5 + 0.5 - f; d = min(d, dot(r, r)); }
  return 1.0 - clamp(sqrt(d), 0.0, 1.0);
}
float fb(vec3 p, float per, int n) { float s = 0.0, a = 0.5, t = 0.0; for (int k = 0; k < 6; k++) { if (k >= n) break; s += a * grad(p * per, per); t += a; per *= 2.0; a *= 0.55; } return s / t; }
float cf(vec3 p, float per) { return cells(p * per, per) * 0.625 + cells(p * per * 2.0, per * 2.0) * 0.25 + cells(p * per * 4.0, per * 4.0) * 0.125; }
float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }
void main() {
  vec3 p = vec3(vUv, uZ);
  if (uKind == 0) gl_FragColor = vec4(0.5 + 0.75 * fb(p, 4.0, 3), 0.5 + 0.75 * fb(p + 0.37, 8.0, 3), 0.5 + 0.7 * fb(p + 0.71, 16.0, 2), cells(p * 8.0, 8.0));
  else {
    float n = clamp(0.5 + 0.95 * fb(p, 4.0, 6), 0.0, 1.0), a = cf(p, 4.0);
    gl_FragColor = vec4(clamp(remap(n, 0.0, 1.0, a, 1.0), 0.0, 1.0), cf(p, 6.0), cf(p, 12.0), cf(p, 24.0));
  }
}`;

function block(renderer, size, kind) {
  const rt = new THREE.WebGL3DRenderTarget(size, size, size, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat });
  const t = rt.texture; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  const q = new FSQuad(new THREE.ShaderMaterial({ uniforms: { uZ: { value: 0 }, uKind: { value: kind } }, vertexShader: FS_VERT, fragmentShader: NOISE, depthTest: false, depthWrite: false }));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  for (let z = 0; z < size; z++) { q.material.uniforms.uZ.value = (z + 0.5) / size; renderer.setRenderTarget(rt, z); renderer.render(q.mesh, cam); }
  renderer.setRenderTarget(null); q.material.dispose();
  return t;
}

export const makeNoise = (renderer) => ({ air: block(renderer, 64, 0), cloud: block(renderer, 128, 1) });
