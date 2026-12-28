import * as THREE from 'three';
import { GLSL_NOISE } from '../core/util.js';

// Sky dome: Preetham daylight model (adapted from the three.js example Sky.js, MIT) with a procedural cloud layer that is
// lit by the sun. The same sky, without the sun disc, is prefiltered into the light every material receives.
const vertexShader = /* glsl */ `
uniform vec3 sunDir;
uniform float rayleigh;
uniform float turbidity;
uniform float mieCoefficient;
varying vec3 vDir;
varying float vSunfade;
varying vec3 vBetaR;
varying vec3 vBetaM;
varying float vSunE;
const float e = 2.71828182845904523536;
const vec3 totalRayleigh = vec3(5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5);
const vec3 MieConst = vec3(1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14);
const float cutoffAngle = 1.6110731556870734;
const float steepness = 1.5;
const float EE = 1000.0;
float sunIntensity(float zenithAngleCos) {
  zenithAngleCos = clamp(zenithAngleCos, -1.0, 1.0);
  return EE * max(0.0, 1.0 - pow(e, -((cutoffAngle - acos(zenithAngleCos)) / steepness)));
}
vec3 totalMie(float T) {
  float c = (0.2 * T) * 10E-18;
  return 0.434 * c * MieConst;
}
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
  vSunE = sunIntensity(sunDir.y);
  vSunfade = 1.0 - clamp(1.0 - exp(sunDir.y / 450000.0), 0.0, 1.0);
  float rayleighCoefficient = rayleigh - (1.0 * (1.0 - vSunfade));
  vBetaR = totalRayleigh * rayleighCoefficient;
  vBetaM = totalMie(turbidity) * mieCoefficient;
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 sunDir;
uniform float mieDirectionalG;
uniform float uTime;
uniform float uSunDisk;
uniform float uCloudCover;
uniform vec3 uCloudSun;
uniform vec3 uCloudAmb;
uniform vec3 uGround;
uniform float uSkySat, uSkyGain;
varying vec3 vDir;
varying float vSunfade;
varying vec3 vBetaR;
varying vec3 vBetaM;
varying float vSunE;
const float pi = 3.141592653589793;
const float rayleighZenithLength = 8.4E3;
const float mieZenithLength = 1.25E3;
const float sunAngularDiameterCos = 0.99995;
const float THREE_OVER_SIXTEENPI = 0.05968310365946075;
const float ONE_OVER_FOURPI = 0.07957747154594767;
${GLSL_NOISE}
float rayleighPhase(float cosTheta) { return THREE_OVER_SIXTEENPI * (1.0 + pow(cosTheta, 2.0)); }
float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  float inv = 1.0 / pow(1.0 - 2.0 * g * cosTheta + g2, 1.5);
  return ONE_OVER_FOURPI * ((1.0 - g2) * inv);
}
vec3 preetham(vec3 direction, float disk) {
  float zenithAngle = acos(max(0.0, direction.y));
  float inverse = 1.0 / (cos(zenithAngle) + 0.15 * pow(93.885 - ((zenithAngle * 180.0) / pi), -1.253));
  float sR = rayleighZenithLength * inverse;
  float sM = mieZenithLength * inverse;
  vec3 Fex = exp(-(vBetaR * sR + vBetaM * sM));
  float cosTheta = dot(direction, sunDir);
  float rPhase = rayleighPhase(cosTheta * 0.5 + 0.5);
  vec3 betaRTheta = vBetaR * rPhase;
  float mPhase = hgPhase(cosTheta, mieDirectionalG);
  vec3 betaMTheta = vBetaM * mPhase;
  vec3 Lin = pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * (1.0 - Fex), vec3(1.5));
  Lin *= mix(vec3(1.0), pow(vSunE * ((betaRTheta + betaMTheta) / (vBetaR + vBetaM)) * Fex, vec3(1.0 / 2.0)), clamp(pow(1.0 - sunDir.y, 5.0), 0.0, 1.0));
  vec3 L0 = vec3(0.1) * Fex;
  float sundisk = smoothstep(sunAngularDiameterCos, sunAngularDiameterCos + 0.000012, cosTheta);
  L0 += (vSunE * 19000.0 * Fex) * sundisk * disk;
  vec3 texColor = (Lin + L0) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  return pow(texColor, vec3(1.0 / (1.2 + (1.2 * vSunfade))));
}

float cloudDensity(vec2 p) {
  vec2 q = p * 0.42 + vec2(uTime * 0.0045, uTime * 0.0018);
  vec2 w = vec2(fbm3(q * 1.1 + 4.0), fbm3(q * 1.1 + 9.3));
  float n = fbm5(q * 1.2 + (w - 0.5) * 1.4);
  float base = smoothstep(uCloudCover, uCloudCover + 0.24, n);
  float det = fbm3(q * 7.0 + w * 3.0);
  return clamp(base - det * 0.35 * (1.0 - base) - (1.0 - det) * 0.08, 0.0, 1.0);
}

vec4 clouds(vec3 dir) {
  if (dir.y < 0.004) return vec4(0.0);
  float H = 1.7;
  float t = H / dir.y;
  vec2 p = dir.xz * t;
  float dens = cloudDensity(p);
  if (dens < 0.002) return vec4(0.0);
  vec2 sd = normalize(sunDir.xz + 1e-5);
  float dSun = cloudDensity(p + sd * 0.25) * 0.6 + cloudDensity(p + sd * 0.6) * 0.4;
  float light = exp(-dSun * 2.4) * 0.85 + 0.15;
  float cosT = dot(dir, sunDir);
  float phase = 0.85 + 2.2 * pow(max(cosT, 0.0), 8.0) + 0.6 * hgPhase(cosT, 0.7) * 12.566;
  vec3 lit = uCloudSun * light * phase * (1.0 - 0.4 * dens);
  vec3 amb = uCloudAmb * (1.0 - 0.45 * dens);
  vec3 col = lit + amb;
  float fade = exp(-t * 0.016);
  float alpha = dens * smoothstep(0.004, 0.06, dir.y);
  return vec4(col, alpha * mix(0.35, 1.0, fade));
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 d = normalize(vec3(dir.x, max(dir.y, 0.0), dir.z));
  vec3 sky = preetham(d, uSunDisk);
  float sl = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  sky = max(mix(vec3(sl), sky, uSkySat), 0.0);
  vec4 cl = clouds(dir);
  vec3 col = mix(sky, cl.rgb, cl.a);
  // haze toward the horizon blends clouds back into the sky
  col = mix(col, sky, (1.0 - smoothstep(0.0, 0.08, dir.y)) * cl.a * 0.6);
  if (dir.y < 0.0) {
    float k = smoothstep(0.0, -0.08, dir.y);
    col = mix(sky, uGround, k);
  }
  gl_FragColor = vec4(col * uSkyGain, 1.0);
}
`;

function skyMaterial(SKY, clouds, saturation, gain = 1) {
  return new THREE.ShaderMaterial({
    name: 'Sky',
    uniforms: {
      sunDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() },
      rayleigh: { value: SKY.rayleigh },
      turbidity: { value: SKY.turbidity },
      mieCoefficient: { value: SKY.mieCoefficient },
      mieDirectionalG: { value: SKY.mieDirectionalG },
      uTime: { value: 0 },
      uSunDisk: { value: 1 },
      uCloudCover: { value: clouds },
      uCloudSun: { value: new THREE.Color(1, 1, 1) },
      uCloudAmb: { value: new THREE.Color(0.3, 0.35, 0.45) },
      uGround: { value: new THREE.Color(0.1, 0.1, 0.1) },
      uSkySat: { value: saturation },
      uSkyGain: { value: gain },
    },
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });
}

export class Sky {
  // clouds: 0.45 = many, 0.6 = some, 0.75 = almost none · polarizer: what this filter does on a camera, a deeper blue (0..0.4)
  constructor(atmosphere, { clouds = 0.6, saturation = 1.3, polarizer = 0.22 } = {}) {
    this.material = skyMaterial(atmosphere.sky, clouds, saturation + polarizer * 0.5, 1 - polarizer);
    // as a light source the sky is less saturated than the one we see
    this.envMaterial = skyMaterial(atmosphere.sky, clouds, 1.08);
    this.envMaterial.uniforms.uSunDisk.value = 0;
    const geo = new THREE.SphereGeometry(1, 64, 32);
    this.mesh = this.makeMesh(geo, this.material);
    this.envMesh = this.makeMesh(geo, this.envMaterial);
    this.envScene = new THREE.Scene();
    this.envScene.add(this.envMesh);
    this.pmrem = null;
    this.envRT = null;
  }

  makeMesh(geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.scale.setScalar(10000);
    m.name = 'sky';
    m.frustumCulled = false;
    m.renderOrder = -1000;
    m.onBeforeRender = (r, s, cam) => {
      m.position.copy(cam.position);
      m.updateMatrixWorld();
    };
    return m;
  }

  setSun(AP) {
    for (const mat of [this.material, this.envMaterial]) {
      const u = mat.uniforms;
      u.sunDir.value.copy(AP.sunDir);
      u.uCloudSun.value.copy(AP.sunColor).multiplyScalar(AP.sunIntensity * 0.26);
      u.uCloudAmb.value.copy(AP.zenith).lerp(AP.horizon, 0.35).multiplyScalar(1.15);
      u.uGround.value.copy(AP.horizon).multiplyScalar(0.32);
    }
  }

  update(time) {
    this.material.uniforms.uTime.value = time;
    this.envMaterial.uniforms.uTime.value = time;
  }

  updateEnvironment(renderer) {
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(renderer);
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: 128 });
    if (old) old.dispose();
    return this.envRT.texture;
  }
}
