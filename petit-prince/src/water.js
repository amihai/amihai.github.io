import * as THREE from 'three';
import { LIT_GLSL } from './light.js';
import { R } from './planet.js';

// The lake, the brook that goes once around the planet, and the puddles under the cloud: all one surface, level zero, and
// level on a ball means round. One sees the bed through it, darker and bluer with depth; it mirrors trees, sky, stars and
// the Earth; a breeze roughens it in patches, the brook runs along its bed, and rain draws rings.
export const RINGS_GLSL = /* glsl */ `
float ppHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
// slope of the surface where drops have fallen: a few rings per hand's breadth, each living half a second
vec2 ppRings(vec2 p, float t) {
  vec2 s = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    float z = float(k), sc = 3.1 + z * 1.7; vec2 q = p * sc + z * 7.7, c = floor(q);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = c + vec2(i, j); float h = ppHash(vec3(g, z)), T = t * (1.5 + h) + h * 17.0, n = floor(T), a = fract(T); vec2 o = vec2(ppHash(vec3(g, n + 3.0)), ppHash(vec3(g, n + 9.0))), d = q - g - o; float r = length(d) + 1e-3, w = r - a * 0.95;
      s += d / r * cos(w * 26.0) * exp(-w * w * 90.0) * (1.0 - a) * (1.0 - a) * step(0.25, h);
    }
  }
  return s;
}
`;

const VERT = /* glsl */ `
attribute float depth; attribute vec4 flow;
varying vec3 vPp; varying float vDeep, vZ; varying vec4 vFlow;
void main() { vPp = position; vDeep = depth; vFlow = flow; vec4 mv = viewMatrix * vec4(position, 1.0); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`;

const FRAG = /* glsl */ `
${LIT_GLSL}
${RINGS_GLSL}
varying float vDeep, vZ; varying vec4 vFlow;
uniform sampler2D tBelow, tMirror, tMilky, tPano; uniform vec2 uPx; uniform float uNight, uPanoOn; uniform mat3 uTurn, uPano;
vec2 slopeOf(vec3 p, vec3 e, vec3 b, float k) { const float h = 0.055; vec3 a = vec3(h / k); float c = texture(ppNoise, p).g; return vec2(texture(ppNoise, p + e * h).g - c, texture(ppNoise, p + b * h).g - c) / h; }
float web(vec3 p) { float a = abs(texture(ppNoise, p).r - 0.5), b = abs(texture(ppNoise, p * 1.37 + 0.41).g - 0.5); return pow(clamp(1.0 - (a + b) * 3.6, 0.0, 1.0), 4.0); }
void main() {
  if (vDeep < -0.09) discard;
  vec3 u = normalize(vPp), V = cameraPosition - vPp; float dist = length(V); V /= dist;
  vec3 e = normalize(cross(vec3(0.12, 0.985, 0.12), u)), b = cross(u, e); vec2 shade = ppShadeAt(u);
  float run = length(vFlow.xyz), gust = smoothstep(0.35, 0.75, texture(ppNoise, vPp * 0.026 - e * ppTime * 0.03).r), calm = 0.35 + 0.65 * smoothstep(0.03, 0.6, vDeep);
  // wind: two trains of small waves; the lake is quiet, patches of it are brushed
  vec2 s = (slopeOf(vPp * 0.21 - e * ppTime * 0.035, e, b, 1.0) + 0.6 * slopeOf(vPp * 0.55 + (b * 0.6 - e) * ppTime * 0.06, e, b, 1.0)) * (0.006 + 0.022 * gust) * calm;
  // running water: the pattern travels with the stream, and is renewed before it is torn
  if (run > 0.02) {
    vec3 f = vFlow.xyz; float t = ppTime * 0.55, p0 = fract(t), p1 = fract(t + 0.5);
    vec2 r = mix(slopeOf(vPp * 0.62 - f * p0 * 0.75, e, b, 1.0), slopeOf(vPp * 0.62 + 0.37 - f * p1 * 0.75, e, b, 1.0), abs(1.0 - 2.0 * p0)); s += r * 0.036 * run;
  }
  float rain = clamp(vFlow.w * 1.4, 0.0, 1.0); if (rain > 0.02 && dist < 26.0) s += ppRings(vec2(dot(vPp, e), dot(vPp, b)), ppTime) * 0.30 * rain * (1.0 - smoothstep(12.0, 26.0, dist));
  float soft = 1.0 / (1.0 + dist * 0.035); vec3 N = normalize(u - e * s.x - b * s.y); vec3 bend = (viewMatrix * vec4(N - u, 0.0)).xyz;

  // what lies below
  vec2 uv = gl_FragCoord.xy * uPx; float ratio = dist / max(vZ, 1e-3); vec4 q0 = texture2D(tBelow, uv), q = texture2D(tBelow, uv + bend.xy * 0.22 * min(vDeep + 0.05, 1.2) * soft); if (q.a < vZ) q = q0;
  float way = max(q.a - vZ, 0.0) * ratio, deep = way * max(dot(V, u), 0.12); vec3 bed = vPp - V * way, T = exp(-vec3(0.52, 0.150, 0.165) * way * 1.15);
  vec3 sun = ppSunAt(u) * shade.r; float down = max(dot(ppSun, u), 0.0);
  vec3 below = q.rgb * mix(vec3(1.0), vec3(0.80, 0.86, 0.84), smoothstep(0.0, 0.05, deep));
  below *= 1.0 + web(bed * 0.17 + vec3(ppTime * 0.021)) * 2.0 * smoothstep(0.02, 0.35, deep) * exp(-deep * 0.7) * shade.r * smoothstep(0.02, 0.3, down) * (0.4 + 0.6 * calm);
  vec3 glow = vec3(0.011, 0.040, 0.046) * (ppSkyLight(u, u, shade.g) + sun * down * 0.32) + vec3(0.0, 0.008, 0.014) * ppEarthAt(u) * max(dot(ppEarth, u), 0.0);
  below = below * T + glow * (1.0 - T) * 1.35;

  // what lies above, upside down
  vec3 L = reflect(-V, N); L = normalize(L + u * max(0.0, 0.012 - dot(L, u))); vec3 sky = skyLook(L) * 1.42;
  if (uPanoOn > 0.5) { vec3 o = uPano * L; vec4 c = texture2D(tPano, vec2(atan(o.x, o.z) / 6.2831853 + 0.5, sqrt(clamp(asin(clamp(o.y, 0.0, 1.0)) / 1.5707963, 0.0, 1.0)))); sky = sky * c.a + c.rgb; }
  if (uNight > 0.01) { vec3 d = transpose(uTurn) * L; vec3 c = pow(textureLod(tMilky, vec2(0.5 - atan(-d.z, d.x) / 6.2831853, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5), 1.0).rgb, vec3(2.75)); sky += max(c - 0.013, 0.0) * vec3(0.94, 0.98, 1.08) * 0.0175 * uNight * shade.g; }
  vec4 m = texture2D(tMirror, uv + vec2(bend.x, bend.y) * vec2(0.55, 0.8) * soft); vec3 up = sky * (1.0 - m.a) + m.rgb;
  float nv = max(dot(N, V), 0.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec3 H = normalize(ppSun + V); float nh = max(dot(N, H), 0.0), a2 = 0.0004 + 0.0009 * gust, D = a2 / (3.14159 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  vec3 glint = min(sun * D * (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * 0.25 / max(nv, 0.12) * smoothstep(0.0, 0.05, dot(ppSun, N)), vec3(7.0));
  vec3 col = mix(below, up, F) + glint;
  // no hard line where the water ends
  col = mix(q0.rgb * vec3(0.72), col, smoothstep(0.0, 0.045, way * 0.5 + vDeep * 0.5));
  gl_FragColor = vec4(ppAir(col, vPp), 1.0);
}`;

export class Water {
  constructor(light, pieces, heavens) {
    this.light = light; this.scene = new THREE.Scene(); this.pieces = [];
    this.u = { ...light.u, tBelow: { value: null }, tMirror: { value: null }, tPano: { value: null }, uPanoOn: { value: 0 }, uPano: { value: new THREE.Matrix3() }, tMilky: heavens.skyU.tMilky, uTurn: heavens.skyU.uTurn, uNight: heavens.skyU.uNight, uPx: { value: new THREE.Vector2(1, 1) } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG });
    for (const p of pieces) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('depth', new THREE.BufferAttribute(p.depth, 1)); g.setAttribute('flow', new THREE.BufferAttribute(p.flow, 4, true));
      // only the cells that hold water
      const W = p.n + 1, idx = []; for (let y = 0; y < p.n; y++) for (let x = 0; x < p.n; x++) { const a = y * W + x; if (Math.max(p.depth[a], p.depth[a + 1], p.depth[a + W], p.depth[a + W + 1]) > -0.06) idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
      if (!idx.length) continue; g.setIndex(idx); g.boundingSphere = p.sphere;
      const x = new THREE.Mesh(g, m); x.matrixAutoUpdate = false; this.scene.add(x); this.pieces.push({ x, dir: p.dir, reach: p.reach, sphere: p.sphere });
    }
    this.f = new THREE.Frustum(); this.m = new THREE.Matrix4();
  }
  update() {}                                     // the engine asks for it; everything here follows the clock of the light
  // is any water in sight? (and hide what is behind the curve of the planet)
  inView(camera, up) {
    this.f.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const see = Math.acos(Math.min(1, R / Math.max(R + 0.01, camera.position.length()))); let any = false;
    for (const p of this.pieces) { p.x.visible = up.angleTo(p.dir) < see + p.reach && this.f.intersectsSphere(p.sphere); any ||= p.x.visible; }
    return any;
  }
}
