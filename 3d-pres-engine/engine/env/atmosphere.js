import * as THREE from 'three';
import { clamp, lerp, addShaderHook } from '../core/util.js';

// Daylight as physics: the Preetham sky, the colour the sun keeps after crossing the air, and aerial perspective (distance
// haze toward the colour of the horizon). One class feeds the sky dome, the sun lamp, the fog and every material.
// Azimuth is measured from -z toward -x: 0 = behind the scene (north), 90 = west, 180 = behind a camera looking north.
export const SKY = { turbidity: 2.6, rayleigh: 1.8, mieCoefficient: 0.0038, mieDirectionalG: 0.8 };

const totalRayleigh = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MieConst = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];

function sunIntensity(zc) {
  zc = clamp(zc, -1, 1);
  return 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(zc)) / 1.5)));
}

// CPU port of the Preetham sky (matches sky.js) — returns linear HDR rgb
export function skyRadiance(dir, sun, p = SKY) {
  const sunE = sunIntensity(sun.y);
  const sunfade = 1 - clamp(1 - Math.exp(sun.y / 450000), 0, 1);
  const rc = p.rayleigh - (1 - sunfade);
  const c = 0.2 * p.turbidity * 10e-18;
  const betaR = totalRayleigh.map((v) => v * rc);
  const betaM = MieConst.map((m) => 0.434 * c * m * p.mieCoefficient);
  const za = Math.acos(Math.max(0, dir.y));
  const inv = 1 / (Math.cos(za) + 0.15 * Math.pow(93.885 - (za * 180) / Math.PI, -1.253));
  const sR = 8.4e3 * inv, sM = 1.25e3 * inv;
  const cosT = dir.x * sun.x + dir.y * sun.y + dir.z * sun.z;
  const rPhase = 0.05968310365946075 * (1 + Math.pow(cosT * 0.5 + 0.5, 2));
  const g = p.mieDirectionalG, g2 = g * g;
  const mPhase = 0.07957747154594767 * ((1 - g2) / Math.pow(1 - 2 * g * cosT + g2, 1.5));
  const t5 = clamp(Math.pow(1 - sun.y, 5), 0, 1);
  const add = [0, 0.0003, 0.00075];
  const out = [];
  for (let i = 0; i < 3; i++) {
    const Fex = Math.exp(-(betaR[i] * sR + betaM[i] * sM));
    const ratio = (betaR[i] * rPhase + betaM[i] * mPhase) / (betaR[i] + betaM[i]);
    let Lin = Math.pow(sunE * ratio * (1 - Fex), 1.5);
    Lin *= lerp(1, Math.pow(sunE * ratio * Fex, 0.5), t5);
    const tex = (Lin + 0.1 * Fex) * 0.04 + add[i];
    out.push(Math.pow(tex, 1 / (1.2 + 1.2 * sunfade)));
  }
  return out;
}

// Physically based direct sun transmittance (Rayleigh + aerosols, Kasten–Young air mass)
export function sunTransmittance(elevDeg) {
  const e = Math.max(elevDeg, 0.2);
  const m = 1 / (Math.sin((e * Math.PI) / 180) + 0.50572 * Math.pow(e + 6.07995, -1.6364));
  const tauR = [0.042, 0.098, 0.2];
  const tauA = [0.06, 0.08, 0.105];
  return tauR.map((r, i) => Math.exp(-m * (r + tauA[i])));
}

export function sunDirection(elevDeg, azDeg = 150, target = new THREE.Vector3()) {
  const e = (elevDeg * Math.PI) / 180, a = (azDeg * Math.PI) / 180;
  return target.set(-Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize();
}

export class Atmosphere {
  // haze: 1 = a clear day, 3 = misty distance · sea: materials get a wet band at the waterline and caustics near it
  constructor({ haze = 1, sea = false, saturation = 1.3, turbidity = SKY.turbidity, rayleigh = SKY.rayleigh, mieCoefficient = SKY.mieCoefficient, mieDirectionalG = SKY.mieDirectionalG } = {}) {
    this.sky = { turbidity, rayleigh, mieCoefficient, mieDirectionalG };
    this.saturation = saturation;
    this.sea = sea;
    this.uniforms = {
      apSunDir: { value: new THREE.Vector3(0, 1, 0) },
      apSunColor: { value: new THREE.Color(1, 1, 1) },
      apFogColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
      apFogSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
      apFog: { value: new THREE.Vector4(1.4e-4 * haze, 1 / 600, 6.0, 0.94) },
      apAbsorb: { value: new THREE.Vector3(0.44, 0.092, 0.08) },
      apTime: { value: 0 },
    };
    this.parsGLSL = /* glsl */ `
uniform vec3 apSunDir;
uniform vec3 apSunColor;
uniform vec3 apFogColor;
uniform vec3 apFogSunColor;
uniform vec4 apFog;
uniform vec3 apAbsorb;
uniform float apTime;
float apCaustic(vec2 p, float t) {
  vec2 q = p + vec2(sin(p.y * 1.7 + t), cos(p.x * 1.3 - t * 0.8)) * 0.4;
  float a = sin(q.x * 3.1 + t * 1.1) * sin(q.y * 2.9 - t * 0.9);
  float b = sin((q.x + q.y) * 2.3 - t * 0.7) * sin((q.x - q.y) * 2.6 + t * 1.3);
  return pow(clamp(1.0 - abs(a + b) * 0.9, 0.0, 1.0), 6.0);
}
vec3 apApply(vec3 col, vec3 wp) {
  vec3 d = wp - cameraPosition;
  float dist = length(d);
  vec3 dir = d / max(dist, 1e-3);
  float b = apFog.y;
  float bdy = b * d.y;
  float k = abs(bdy) > 1e-4 ? (1.0 - exp(-bdy)) / bdy : 1.0;
  float od = apFog.x * exp(-b * max(cameraPosition.y, 0.0)) * dist * k;
  float f = min(1.0 - exp(-od), apFog.w);
  float s = pow(max(dot(dir, apSunDir), 0.0), apFog.z);
  vec3 fc = mix(apFogColor, apFogSunColor, s);
  return mix(col, fc, f);
}
`;
    this.sunDir = new THREE.Vector3();
    this.sunColor = new THREE.Color();
    this.sunIntensity = 1;
    this.skyAmbient = new THREE.Color();
    this.zenith = new THREE.Color();
    this.horizon = new THREE.Color();
    this.elevation = 25;
    this.azimuth = 150;
  }

  setSun(elevDeg, azDeg = this.azimuth) {
    this.elevation = elevDeg;
    this.azimuth = azDeg;
    const sd = sunDirection(elevDeg, azDeg, this.sunDir);
    this.uniforms.apSunDir.value.copy(sd);

    const T = sunTransmittance(elevDeg);
    const tmax = Math.max(...T);
    this.sunColor.setRGB(T[0] / tmax, T[1] / tmax, T[2] / tmax);
    this.sunIntensity = 7.5 * Math.pow(tmax, 0.6) * clamp((elevDeg + 1.5) / 6, 0, 1);
    this.uniforms.apSunColor.value.copy(this.sunColor).multiplyScalar(this.sunIntensity);

    const v = new THREE.Vector3();
    const az = Math.atan2(-sd.x, -sd.z);
    const sat = (c, k = this.saturation) => {
      const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
      return c.map((x) => Math.max(0, l + (x - l) * k));
    };
    const horizonAt = (dAz, el = 0.03) => {
      const a = az + dAz;
      v.set(-Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el));
      return sat(skyRadiance(v, sd, this.sky));
    };
    const side1 = horizonAt(Math.PI * 0.55), side2 = horizonAt(-Math.PI * 0.55), back = horizonAt(Math.PI);
    const fog = [0, 1, 2].map((i) => (side1[i] + side2[i] + back[i]) / 3);
    const toward = horizonAt(0.35, 0.04);
    this.uniforms.apFogColor.value.setRGB(fog[0], fog[1], fog[2]);
    this.uniforms.apFogSunColor.value.setRGB(toward[0], toward[1], toward[2]);
    this.horizon.setRGB(fog[0], fog[1], fog[2]);
    const zen = sat(skyRadiance(v.set(0, 1, 0), sd, this.sky));
    this.zenith.setRGB(zen[0], zen[1], zen[2]);
    this.skyAmbient.setRGB(
      zen[0] * 0.55 + fog[0] * 0.45,
      zen[1] * 0.55 + fog[1] * 0.45,
      zen[2] * 0.55 + fog[2] * 0.45,
    );
  }

  // Patch any built-in material: distance haze, and by the sea also the wet, algae-tinted band and light from the water.
  patch(mat, { wet = this.sea } = {}) {
    if (!mat || mat.userData.apPatched || mat.isShaderMaterial || mat.userData.noAP) return;
    mat.userData.apPatched = true;
    const AP = this, useWet = wet && mat.isMeshStandardMaterial;
    addShaderHook(mat, useWet ? 'ap-wet' : 'ap', (shader) => {
      Object.assign(shader.uniforms, AP.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vApWorld;')
        .replace('#include <fog_vertex>', `#include <fog_vertex>
{
  vec4 apWP = vec4(transformed, 1.0);
#ifdef USE_BATCHING
  apWP = batchingMatrix * apWP;
#endif
#ifdef USE_INSTANCING
  apWP = instanceMatrix * apWP;
#endif
  vApWorld = (modelMatrix * apWP).xyz;
}`);
      let fs = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vApWorld;\n' + AP.parsGLSL)
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = apApply(gl_FragColor.rgb, vApWorld);');
      if (useWet) {
        // light bounced off the sunlit water: soft fill + dancing caustics on down-facing surfaces near the sea
        fs = fs.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  vec3 wN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  float down = smoothstep(0.1, 0.8, -wN.y) * (1.0 - smoothstep(1.5, 4.5, vApWorld.y)) * step(-0.3, vApWorld.y);
  if (down > 0.001) {
    float c = apCaustic(vApWorld.xz * 1.3, apTime * 1.4);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * apSunColor * down * (0.03 + 0.16 * c) * max(apSunDir.y, 0.1);
  }
}`);
        fs = fs.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
{
  float wy = vApWorld.y;
  float wet = 1.0 - smoothstep(0.2, 0.8, wy);
  float alg = smoothstep(-1.6, -0.25, wy) * (1.0 - smoothstep(0.0, 0.45, wy));
  float n = fract(sin(dot(floor(vApWorld.xz * 11.0 + wy * 17.0), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= mix(1.0, 0.58, wet);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.72, 0.38) * (0.75 + 0.5 * n), alg * 0.8);
  roughnessFactor = mix(roughnessFactor, 0.45, wet * (1.0 - alg * 0.6));
  float wd = max(0.0, -wy);
  diffuseColor.rgb *= exp(-apAbsorb * wd * 1.2);
}`);
      }
      shader.fragmentShader = fs;
    });
  }

  patchObject(root, opts) {
    root.traverse((o) => {
      if (!o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) this.patch(m, opts);
    });
  }
}
