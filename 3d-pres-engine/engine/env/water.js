import * as THREE from 'three';
import { GLSL_NOISE } from '../core/util.js';

// Still water: ponds, reflecting pools, puddles, a calm lake. Mirrors the real scene (planar reflection), shows what lies
// under it, absorbs light with depth, carries small wind ripples and the rings of footsteps. All pools share one level.
//
//   const water = new StillWater(day.atmosphere, [{ x0: 2, x1: 14, z0: -6, z1: 3 }], { level: 0 });
//   return { water, ... };     // the engine renders it; the basin below it is ordinary geometry
// Give the basin a real floor 0.3-0.6 m below the level: depth is what makes water look like water.

const VERT = /* glsl */ `
varying vec3 vW;
varying float vViewZ;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vViewZ = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const fragment = (apPars) => /* glsl */ `
uniform sampler2D uRefrTex;
uniform sampler2D uReflTex;
uniform mat4 uReflMatrix;
uniform vec4 uScreen;      // 1/w, 1/h
uniform float uTime;
uniform vec3 uSkyAmb;
uniform vec4 uRect;        // x0, x1, z0, z1 of this pool
uniform vec3 uAbsorb;
uniform vec3 uScatter;
uniform vec4 uRoof;        // roof footprint (shadow of the sun glint)
#define N_DROPS 12
uniform vec4 uDrops[N_DROPS]; // x, z, start time, strength (rings spreading from footsteps)
uniform float uRoofY;
uniform float uLevel, uRipple;
${apPars}
${GLSL_NOISE}
varying vec3 vW;
varying float vViewZ;


// Still water stirred by a breeze: a few gravity-capillary wavelets + drifting cat's-paws.
vec2 ripple(vec2 p, float t) {
  float gust = 0.5 + 0.5 * vnoise(p * 0.09 + vec2(t * 0.05, -t * 0.03));
  vec2 s = vec2(0.0);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float ang = 0.55 + fi * 1.27;
    vec2 d = vec2(cos(ang), sin(ang));
    float k = 2.4 + fi * 2.1;
    float w = sqrt(9.81 * k + 0.0728 / 1000.0 * k * k * k);
    float amp = 0.0032 / (1.0 + fi * 0.8);
    s += d * k * amp * cos(dot(d, p) * k - w * t + fi * 1.7);
  }
  vec2 q = p * 5.0 + vec2(t * 0.22, -t * 0.17);
  const float e = 0.06;
  vec2 g = vec2(fbm3(q + vec2(e, 0.0)) - fbm3(q - vec2(e, 0.0)), fbm3(q + vec2(0.0, e)) - fbm3(q - vec2(0.0, e))) / (2.0 * e);
  s += g * 0.006 * gust;
  s *= (0.45 + 0.9 * gust) * uRipple;
  // rings: a short packet of capillary-gravity waves running outward, fading as it spreads
  for (int i = 0; i < N_DROPS; i++) {
    vec4 d = uDrops[i];
    float age = t - d.z;
    if (d.w <= 0.0 || age < 0.0 || age > 4.0) continue;
    vec2 dp = p - d.xy;
    float r = length(dp) + 1e-4;
    float front = 0.08 + 0.5 * age;
    float x = r - front;
    float env = exp(-x * x / (0.02 + 0.05 * age)) * exp(-age * 0.75) / (1.0 + 1.6 * r);
    float k = 22.0 / (1.0 + age * 0.5);
    // derivative of A sin(k x) with respect to r -> slope along the radius
    s += (dp / r) * d.w * env * (k * cos(k * x) * 0.028);
  }
  return s;
}

void main() {
  vec3 P = vW;
  vec3 toCam = cameraPosition - P;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 slope = ripple(P.xz, uTime);
  // calmer right at the coping
  vec2 e = min(P.xz - uRect.xz, uRect.yw - P.xz);
  slope *= 0.35 + 0.65 * smoothstep(0.0, 0.6, min(e.x, e.y));
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  vec3 Nv = (viewMatrix * vec4(N - vec3(0.0, 1.0, 0.0), 0.0)).xyz;

  // ---- refraction: what lies under the water, absorbed along the path ----
  vec2 suv = gl_FragCoord.xy * uScreen.xy;
  float ratio = dist / max(vViewZ, 1e-3);
  vec4 sc0 = texture2D(uRefrTex, suv);
  float path0 = max(sc0.a - vViewZ, 0.0) * ratio;
  vec2 off = Nv.xy * 0.12 * clamp(path0, 0.0, 1.0) / (1.0 + dist * 0.05);
  vec4 sc = texture2D(uRefrTex, suv + off);
  float sceneZ = sc.a;
  if (sceneZ < vViewZ) { sc = sc0; sceneZ = sc0.a; }
  float path = max(sceneZ - vViewZ, 0.0) * ratio;
  vec3 Tr = exp(-uAbsorb * path);
  vec3 inscatter = uScatter * (uSkyAmb + apSunColor * max(apSunDir.y, 0.0) * 0.2);
  vec3 under = sc.rgb * Tr + inscatter * (1.0 - Tr);

  // ---- reflection (planar, rendered from the mirrored camera) ----
  float NdotV = max(dot(N, V), 0.001);
  float F = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
  vec4 rc = uReflMatrix * vec4(P.x, uLevel, P.z, 1.0);
  vec2 ruv = rc.xy / rc.w + Nv.xy * 0.09 / (1.0 + dist * 0.02);
  vec3 refl = texture2D(uReflTex, ruv).rgb;

  // ---- sun glint, hidden where the roof shades the water ----
  vec3 L = apSunDir;
  float shade = 1.0;
  if (L.y > 0.01) {
    vec2 hit = P.xz + L.xz * ((uRoofY - P.y) / L.y);
    shade = 1.0 - step(uRoof.x, hit.x) * step(hit.x, uRoof.y) * step(uRoof.z, hit.y) * step(hit.y, uRoof.w);
  }
  vec3 H = normalize(L + V);
  float NdotL = max(dot(N, L), 0.0), NdotH = max(dot(N, H), 0.0), VdotH = max(dot(V, H), 0.0);
  float a = 0.018, a2 = a * a;
  float dd = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * dd * dd);
  float k = a * 0.5;
  float G = (NdotL / (NdotL * (1.0 - k) + k)) * (NdotV / (NdotV * (1.0 - k) + k));
  float Fs = 0.02 + 0.98 * pow(1.0 - VdotH, 5.0);
  vec3 spec = min(apSunColor * (D * G * Fs / (4.0 * NdotV)), vec3(30.0)) * shade;

  vec3 col = mix(under, refl, F) + spec;
  col = apApply(col, P);
  gl_FragColor = vec4(col, 1.0);
}
`;

export class StillWater {
  // pools: [{ x0, x1, z0, z1, absorb, scatter }] · shadeRoof: { rect, y } hides the sun's glint where a roof shades the water
  // ripple: 0 = a mirror, 1 = a light breeze, 2 = windy
  constructor(atmosphere, pools, { level = 0, shadeRoof = null, ripple = 1 } = {}) {
    this.level = level;
    this.pools = pools;
    this.scene = new THREE.Scene();
    this.atmosphere = atmosphere;
    const r = shadeRoof?.rect;
    this.uniforms = {
      uRefrTex: { value: null }, uReflTex: { value: null }, uReflMatrix: { value: new THREE.Matrix4() }, uScreen: { value: new THREE.Vector4(1, 1, 0, 0) },
      uTime: { value: 0 }, uSkyAmb: { value: new THREE.Color(0.3, 0.35, 0.45) }, uLevel: { value: level }, uRipple: { value: ripple },
      uRoof: { value: r ? new THREE.Vector4(r.x0, r.x1, r.z0, r.z1) : new THREE.Vector4(1, -1, 1, -1) }, uRoofY: { value: shadeRoof ? shadeRoof.y : level + 1 },
      uDrops: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },
    };
    this.drop = 0;
    this.boxes = pools.map((p) => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...this.uniforms, ...atmosphere.uniforms, uRect: { value: new THREE.Vector4(p.x0, p.x1, p.z0, p.z1) }, uAbsorb: { value: new THREE.Vector3(...(p.absorb || [0.34, 0.12, 0.1])) }, uScatter: { value: new THREE.Color(...(p.scatter || [0.006, 0.02, 0.022])) } },
        vertexShader: VERT, fragmentShader: fragment(atmosphere.parsGLSL),
      });
      const geo = new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0).rotateX(-Math.PI / 2).translate((p.x0 + p.x1) / 2, level, (p.z0 + p.z1) / 2);
      this.scene.add(new THREE.Mesh(geo, mat));
      return new THREE.Box3(new THREE.Vector3(p.x0, level - 0.1, p.z0), new THREE.Vector3(p.x1, level + 0.1, p.z1));
    });
    this.frustum = new THREE.Frustum(); this.m = new THREE.Matrix4();
  }
  inView(camera) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return camera.position.y > this.level && this.boxes.some((b) => this.frustum.intersectsBox(b));
  }
  // the height of the surface at (x, z), or null on dry land
  levelAt(x, z) { return this.pools.some((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) ? this.level : null; }
  // a foot, a falling leaf: rings spread from (x, z)
  disturb(x, z, strength = 0.6) { this.uniforms.uDrops.value[this.drop].set(x, z, this.time || 0, strength); this.drop = (this.drop + 1) % 12; }
  splash(x, y, z, strength) { this.disturb(x, z, 1 + strength); }
  update(dt, time, deck) {
    this.time = time;
    this.uniforms.uTime.value = time;
    this.uniforms.uSkyAmb.value.copy(this.atmosphere.skyAmbient);
    this.uniforms.uScreen.value.set(1 / deck.pipeline.w, 1 / deck.pipeline.h, 0, 0);
  }
}
