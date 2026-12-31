import * as THREE from 'three';
import { addShaderHook } from '@engine/core/util.js';
import { SKY_GLSL } from './air.js';
import { R } from './planet.js';

// Light on a ball. On a planet this small noon, sunset and night exist at the same time, a short walk apart, so every point
// asks for itself: where is up for me, how high does the sun stand here, is there a cloud in between. One contract for all
// materials: `light.patch(material)`. It also moves everything in the wind, and knows how to show it upside down in a lake.

const LIT = /* glsl */ `
${SKY_GLSL}
uniform highp sampler3D ppNoise;
uniform float ppKey, ppTime, ppHaze, ppNight, ppAdapt, ppFill;
uniform vec4 ppLamp;               // the one lamp on the planet: where, and how strong
varying vec3 vPp;
#define PP_R ${R.toFixed(1)}
#define PP_DIP 0.2025
// clouds: r = how much sunlight passes, g = how open the sky is
vec2 ppShadeAt(vec3 u) { return textureLod(ppShade, vec2(atan(u.x, u.z) / 6.2831853 + 0.5, asin(clamp(u.y, -1.0, 1.0)) / 3.14159265 + 0.5), 0.0).rg; }
// From the night one can see places where the sun still shines, twenty steps away. An eye takes both in, a camera would burn:
// ppAdapt says how wide the eye is open here (in powers of e), and a place that needs less light than that gets less.
float ppSuits(float mu) { return exp(-0.84 * max(0.0, ppAdapt - 3.56 * (1.0 - smoothstep(-12.5, 10.0, degrees(ppElev(mu, PP_DIP)))))); }
vec3 ppSunAt(vec3 u) { float mu = dot(u, ppSun); return ppSunE * ppSuits(mu) * ppThrough(max(ppElev(mu, PP_DIP), 0.012)) * smoothstep(-0.37, -0.1, mu); }
vec3 ppEarthAt(vec3 u) { float mu = dot(u, ppEarth); return ppEarthE * 6.2 * ppThrough(max(ppElev(mu, PP_DIP), 0.03)) * smoothstep(-0.2, 0.06, mu); }
vec3 ppFrom(vec3 u, vec3 n, vec3 L) {
  float mu = dot(u, L), v = (degrees(ppElev(mu, PP_DIP)) + 20.5) / 111.0, a = dot(n, u); vec3 s = L - u * mu; s /= max(length(s), 1e-3);
  float b = dot(n, s), c = max(0.0, 1.0 - a * a - b * b);
  return texture2D(ppAmb, vec2((a > 0.0 ? 0.5 : 1.5) / 6.0, v)).rgb * a * a + texture2D(ppAmb, vec2((b > 0.0 ? 2.5 : 3.5) / 6.0, v)).rgb * b * b + texture2D(ppAmb, vec2(4.5 / 6.0, v)).rgb * c;
}
// light from the whole sky and from the ground around, for a surface at u that faces n
vec3 ppSkyLight(vec3 u, vec3 n, float open) {
  vec3 s = ppFrom(u, n, ppSun) * ppSunE * ppSuits(dot(u, ppSun)); float g = dot(s, vec3(0.25, 0.6, 0.15));
  // in the dark the eye finds its way by what little there is, in the colour of the sky above it
  vec3 fill = mix(vec3(0.72, 1.0, 1.62), s / max(g, 1e-5), 0.75 * smoothstep(2e-5, 1.5e-3, g)) * 0.0021 * ppFill * (0.75 + 0.25 * dot(n, u));
  s = mix(vec3(0.92, 1.0, 1.09) * g * (0.62 + 0.3 * dot(n, u)), s, open);
  float low = dot(u, ppSun); s *= 1.38 + 2.0 * (1.0 - smoothstep(-0.16, 0.20, low));                                 // the eye lifts the ground of the blue hour
  return s + ppFrom(u, n, ppEarth) * ppEarthE * 5.0 + fill;
}
// the air between here and there
vec3 ppAir(vec3 col, vec3 P) {
  vec3 d = P - cameraPosition; float l = length(d); d /= l;
  float f = 1.0 - exp(-l * ppHaze); vec3 h = normalize(d - ppUp * (dot(d, ppUp) + ppDip * 0.86));
  return mix(col, skyLook(h), f);
}
`;

const WIND = /* glsl */ `
// a breeze that goes around the planet from west to east, in gusts that can be seen travelling
vec3 ppWindDir(vec3 u) { return normalize(cross(vec3(0.12, 0.985, 0.12), u) + 1e-4); }
float ppGust(vec3 P) { vec3 w = ppWindDir(normalize(P)); float g = texture(ppNoise, P * 0.021 - w * ppTime * 0.045).r; return smoothstep(0.3, 0.78, g + 0.12 * (texture(ppNoise, P * 0.07 - w * ppTime * 0.11).g - 0.5)); }
`;

// Where a point is seen in water that follows the curve of the planet: the spot S on the water from which light goes from
// V to the eye with equal angles (Newton's method on a circle), then the same distance further along that line of sight.
const MIRROR = /* glsl */ `
uniform float ppMirror;
vec3 ppReflect(vec3 V) {
  vec3 C = cameraPosition; float c = length(C), v = max(length(V), PP_R + 0.002); vec3 cu = C / c, vu = normalize(V);
  float th = acos(clamp(dot(cu, vu), -1.0, 1.0)), lo = 0.0, hi = acos(PP_R / c), a = min(th * (c - PP_R) / (c - PP_R + v - PP_R), hi);
  // kept between the foot of the eye and the horizon, where there is only one answer
  for (int i = 0; i < 7; i++) {
    float f = c * v * sin(2.0 * a - th) - PP_R * c * sin(a) + PP_R * v * sin(th - a); if (f < 0.0) lo = a; else hi = a;
    float n = a - f / (2.0 * c * v * cos(2.0 * a - th) - PP_R * c * cos(a) - PP_R * v * cos(th - a)); a = n > lo && n < hi ? n : 0.5 * (lo + hi);
  }
  vec3 t = vu - cu * dot(vu, cu); t /= max(length(t), 1e-5);
  vec3 S = PP_R * (cu * cos(a) + t * sin(a)), d = S - C; float l = length(d);
  return C + d / l * (l + distance(V, S));
}
`;

const LIGHTS = THREE.ShaderChunk.lights_fragment_begin
  .replace('IncidentLight directLight;', `IncidentLight directLight;
vec3 ppU = normalize(vPp), ppN = normalize((vec4(normal, 0.0) * viewMatrix).xyz); vec2 ppS = ppShadeAt(ppU);
vec3 ppSunHere = ppSunAt(ppU) * ppS.r, ppEarthHere = ppEarthAt(ppU) * (0.25 + 0.75 * ppS.g);`)
  .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= ppKey > 0.5 ? ppSunHere : ppEarthHere;')
  .replace(/(vDirectionalShadowCoord\[ i \] \) : 1\.0;\s*#endif\s*)RE_Direct\( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight \);/, `$1RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#ifdef PP_THIN
		{ // light that comes through a leaf or a blade: strongest when one looks toward the sun
			float through = 0.5 * saturate( - dot( geometryNormal, directLight.direction ) * 0.7 + 0.3 ) + 1.3 * pow( saturate( - dot( geometryViewDir, directLight.direction ) ), 6.0 );
			reflectedLight.directDiffuse += directLight.color * ppThin * diffuseColor.rgb * through * RECIPROCAL_PI * ppThinK;
		}
#endif`);

const END = `#include <lights_fragment_end>
{
  float ppO = 1.0;
  ppWarm = 0.0;
#ifdef PP_AO
  ppO = ppCover;
#endif
  if (ppLamp.w > 0.001) {
    vec3 l = ppLamp.xyz - vPp; float d2 = dot(l, l); l *= inversesqrt(d2);
    float e = ppLamp.w / (d2 + 0.4) * smoothstep(420.0, 60.0, d2); ppWarm = e / (e + 0.012);
    reflectedLight.directDiffuse += vec3(1.0, 0.62, 0.30) * e * (0.22 + 0.78 * saturate(dot(ppN, l))) * material.diffuseContribution * ppO;
  }
  vec3 ppL = ppKey > 0.5 ? ppEarth : ppSun, ppC = ppKey > 0.5 ? ppEarthHere : ppSunHere;   // the light that casts no shadow just now
  reflectedLight.indirectDiffuse += material.diffuseContribution * (ppSkyLight(ppU, ppN, ppS.g) + ppC * saturate(dot(ppN, ppL)) * RECIPROCAL_PI) * ppO;
#ifdef PP_MATT
  reflectedLight.directSpecular *= PP_MATT;
#endif
  vec3 ppV = normalize(cameraPosition - vPp), ppRf = normalize(mix(reflect(-ppV, ppN), ppN, material.roughness * material.roughness));
  float ppG = 1.0;
#ifdef PP_MATT
  ppG = PP_MATT;
#endif
  reflectedLight.indirectSpecular += ppG * ppSkyLight(ppU, ppRf, ppS.g) * (material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y) * ppO * ppO;
}`;

export class Light {
  constructor(air, noise) {
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 0, 255]), 1, 1); white.needsUpdate = true;
    this.u = {
      ppSunSky: { value: air.sun.texture }, ppEarthSky: { value: air.earth.texture }, ppTrans: { value: air.trans.texture }, ppAmb: { value: air.amb.texture }, ppShade: { value: white },
      ppUp: { value: new THREE.Vector3(0, 1, 0) }, ppSun: { value: new THREE.Vector3(1, 0, 0) }, ppEarth: { value: new THREE.Vector3(-1, 0, 0) },
      ppSunE: { value: new THREE.Color(Math.PI, Math.PI, Math.PI) }, ppEarthE: { value: new THREE.Color(0.0021, 0.0026, 0.0034) },
      ppDip: { value: 0.2 }, ppKey: { value: 1 }, ppNight: { value: 0 }, ppAdapt: { value: 0 }, ppFill: { value: 1 }, ppTime: { value: 0 }, ppEye: { value: new THREE.Vector3() }, ppHaze: { value: 0.0021 }, ppNoise: { value: noise.air }, ppMirror: { value: 0 }, ppRain: { value: new THREE.Vector4(0, 1, 0, 2) }, ppLamp: { value: new THREE.Vector4(0, 0, 0, 0) },
    };
  }

  // thin: colour of the light that shines through (leaves, petals) · cover: GLSL that sets `float ppCover` (0..1, own shade)
  // vertex: GLSL run on the world position `vec4 ppW` (sway) · head, tail: GLSL for the fragment shader before and after the colour is known
  patch(m, { key = '', thin = null, cover = '', vertexHead = '', vertex = '', head = '', color = '', surface = '', emit = '', haze = true, matt = 0, uniforms = null } = {}) {
    if (m.userData.pp) return m;
    m.userData.pp = true;
    const u = this.u, id = [key, !!thin, cover.length, vertex.length + vertexHead.length, color.length + head.length + surface.length + emit.length, haze, matt].join();
    if (thin) m.userData.thin = { value: new THREE.Color(...thin) };
    addShaderHook(m, `pp-${id}`, (s) => {
      Object.assign(s.uniforms, u, uniforms);
      if (thin) s.uniforms.ppThin = m.userData.thin;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n#define PP_R ${R.toFixed(1)}\nvarying vec3 vPp;\nuniform highp sampler3D ppNoise;\nuniform float ppTime;\n${WIND}\n${MIRROR}\n${vertexHead}`)
        .replace('#include <project_vertex>', `
vec4 ppW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
ppW = instanceMatrix * ppW;
#endif
ppW = modelMatrix * ppW;
${vertex}
vPp = ppW.xyz;
vec4 mvPosition = viewMatrix * (ppMirror > 0.5 ? vec4(ppReflect(ppW.xyz), 1.0) : ppW);
gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', '#if defined( USE_ENVMAP ) || defined( USE_SHADOWMAP )\nvec4 worldPosition = vec4(vPp, 1.0);\n#endif');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${thin ? '#define PP_THIN\nuniform vec3 ppThin;\nfloat ppThinK = 1.0;' : ''}\n${cover ? '#define PP_AO' : ''}\n${matt ? `#define PP_MATT ${matt.toFixed(3)}` : ''}\nuniform float ppMirror;\nfloat ppWarm = 0.0;\n${LIT}\n${head}`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (ppMirror > 0.5 && dot(vPp, vPp) < (PP_R - 0.04) * (PP_R - 0.04)) discard;')
        .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${surface}\n${cover}`)
        .replace('#include <lights_fragment_begin>', LIGHTS)
        .replace('#include <lights_fragment_end>', END)
        .replace('#include <opaque_fragment>', `// in the dark the eye loses colour, and what is left is blue
outgoingLight = mix(outgoingLight, dot(outgoingLight, vec3(0.22, 0.60, 0.18)) * vec3(0.70, 0.93, 1.34), ppNight * 0.66 * (1.0 - ppWarm));
${emit}\n#include <opaque_fragment>`)
        .replace('#include <fog_fragment>', haze ? 'gl_FragColor.rgb = ppAir(gl_FragColor.rgb, vPp);' : '');
    });
    return m;
  }

  // the shadow of something that sways must sway too
  depth({ map = null, alphaTest = 0, vertexHead = '', vertex = '', head = '', cut = '', key = '', uniforms = null }) {
    const m = new THREE.MeshDepthMaterial({ map, alphaTest, side: THREE.DoubleSide }), u = this.u;
    addShaderHook(m, `pp-depth-${key}`, (s) => {
      Object.assign(s.uniforms, { ppNoise: u.ppNoise, ppTime: u.ppTime, ppEye: u.ppEye }, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n#define PP_R ${R.toFixed(1)}\nuniform highp sampler3D ppNoise;\nuniform float ppTime;\n${WIND}\n${vertexHead}`)
        .replace('#include <project_vertex>', `
vec4 ppW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
ppW = instanceMatrix * ppW;
#endif
ppW = modelMatrix * ppW;
${vertex}
vec4 mvPosition = viewMatrix * ppW;
gl_Position = projectionMatrix * mvPosition;`);
      if (cut) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${head}`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${cut}`);
    });
    return m;
  }
}
export const LIT_GLSL = LIT;
export const MIRROR_GLSL = `#define PP_R ${R.toFixed(1)}\n${MIRROR}`;
export const WIND_GLSL = WIND;
