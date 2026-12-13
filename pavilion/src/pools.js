import * as THREE from 'three';
import { GLSL_NOISE } from './util.js';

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
uniform vec4 uScreen;      // 1/w, 1/h, near, far
uniform float uTime;
uniform vec3 uSkyAmb;
uniform vec4 uRect;        // x0, x1, z0, z1 of this pool
uniform vec3 uAbsorb;
uniform vec3 uScatter;
uniform vec4 uRoof;        // roof footprint (shadow of the sun glint)
#define N_DROPS 12
uniform vec4 uDrops[N_DROPS]; // x, z, start time, strength (rings spreading from footsteps)
uniform float uRoofY;
${apPars}
${GLSL_NOISE}
varying vec3 vW;
varying float vViewZ;

float linDepth(float d) {
  float n = uScreen.z, f = uScreen.w;
  float z = d * 2.0 - 1.0;
  return 2.0 * n * f / (f + n - z * (f - n));
}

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
  s *= 0.45 + 0.9 * gust;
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
  float path0 = max(linDepth(sc0.a) - vViewZ, 0.0) * ratio;
  vec2 off = Nv.xy * 0.12 * clamp(path0, 0.0, 1.0) / (1.0 + dist * 0.05);
  vec4 sc = texture2D(uRefrTex, suv + off);
  float sceneZ = linDepth(sc.a);
  if (sceneZ < vViewZ) { sc = sc0; sceneZ = linDepth(sc0.a); }
  float path = max(sceneZ - vViewZ, 0.0) * ratio;
  vec3 Tr = exp(-uAbsorb * path);
  vec3 inscatter = uScatter * (uSkyAmb + apSunColor * max(apSunDir.y, 0.0) * 0.2);
  vec3 under = sc.rgb * Tr + inscatter * (1.0 - Tr);

  // ---- reflection (planar, rendered from the mirrored camera) ----
  float NdotV = max(dot(N, V), 0.001);
  float F = 0.02 + 0.98 * pow(1.0 - NdotV, 5.0);
  vec4 rc = uReflMatrix * vec4(P.x, 0.0, P.z, 1.0);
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

export class Pools {
  constructor(AP, pools, roof, roofY) {
    this.scene = new THREE.Scene();
    this.uniforms = {
      uRefrTex: { value: null }, uReflTex: { value: null }, uReflMatrix: { value: new THREE.Matrix4() },
      uScreen: { value: new THREE.Vector4(1, 1, 0.1, 20000) }, uTime: { value: 0 },
      uSkyAmb: { value: new THREE.Color(0.3, 0.35, 0.45) },
      uRoof: { value: new THREE.Vector4(roof.x0, roof.x1, roof.z0, roof.z1) }, uRoofY: { value: roofY },
      uDrops: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, -100, 0)) },
    };
    this.dropIndex = 0;
    this.boxes = [];
    for (const p of pools) {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          ...this.uniforms, ...AP.uniforms,
          uRect: { value: new THREE.Vector4(p.x0, p.x1, p.z0, p.z1) },
          uAbsorb: { value: new THREE.Vector3(...p.absorb) },
          uScatter: { value: new THREE.Color(...p.scatter) },
        },
        vertexShader: VERT,
        fragmentShader: fragment(AP.parsGLSL),
      });
      const geo = new THREE.PlaneGeometry(p.x1 - p.x0, p.z1 - p.z0, 1, 1);
      geo.rotateX(-Math.PI / 2);
      geo.translate((p.x0 + p.x1) / 2, 0, (p.z0 + p.z1) / 2);
      const mesh = new THREE.Mesh(geo, mat);
      this.scene.add(mesh);
      this.boxes.push(new THREE.Box3(new THREE.Vector3(p.x0, -0.1, p.z0), new THREE.Vector3(p.x1, 0.1, p.z1)));
    }
    this.frustum = new THREE.Frustum();
    this.m = new THREE.Matrix4();
  }

  inView(camera) {
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    return this.boxes.some((b) => this.frustum.intersectsBox(b));
  }

  setLighting(AP) { this.uniforms.uSkyAmb.value.copy(AP.skyAmbient); }

  // a disturbance at (x, z): footsteps, someone standing in the water, a jump
  addDrop(x, z, strength, time) {
    this.uniforms.uDrops.value[this.dropIndex].set(x, z, time, strength);
    this.dropIndex = (this.dropIndex + 1) % this.uniforms.uDrops.value.length;
  }

  update(time, camera, width, height) {
    this.uniforms.uTime.value = time;
    this.uniforms.uScreen.value.set(1 / width, 1 / height, camera.near, camera.far);
  }
}
