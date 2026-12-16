import * as THREE from 'three';
import { GLSL_NOISE, addShaderHook } from './util.js';

export const glossy = (o = {}) => new THREE.MeshPhysicalMaterial({
  roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.07, ...o,
});
export const matte = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o });
// depth bias for surfaces laid on top of another one (screens, posters, mats)
export const DECAL = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 };

// A surface that turns from grey into the style: the styled texture spreads from a point like ink,
// with a bright line on the front. Unlit (screens, prints, signs). It always sits just in front of a backing
// (a frame, a wall, a body), so it is pulled forward in depth too: seen from far away the two would z-fight.
export function revealMaterial({ gray, style, origin = [0.5, 0.5], aspect = 1, gain = 1, edge = new THREE.Color(1, 0.35, 0.55), side = THREE.FrontSide }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tGray: { value: gray }, tStyle: { value: style }, uReveal: { value: 0 }, uOrigin: { value: new THREE.Vector2(...origin) },
      uAspect: { value: aspect }, uGain: { value: gain }, uEdge: { value: edge }, uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${GLSL_NOISE}
      uniform sampler2D tGray, tStyle; uniform float uReveal, uAspect, uGain, uOpacity; uniform vec2 uOrigin; uniform vec3 uEdge;
      varying vec2 vUv;
      void main() {
        vec4 a = texture2D(tGray, vUv);
        vec4 b = texture2D(tStyle, vUv);
        vec2 d = (vUv - uOrigin) * vec2(uAspect, 1.0);
        float maxd = length(vec2(uAspect, 1.0));
        float r = length(d) / maxd + (vnoise(vUv * vec2(uAspect, 1.0) * 7.0) - 0.5) * 0.09;
        float front = uReveal * 1.2 - 0.04;
        float m = smoothstep(front + 0.015, front - 0.03, r);
        float e = smoothstep(0.035, 0.0, abs(r - front)) * step(0.001, uReveal) * (1.0 - smoothstep(0.85, 1.0, uReveal));
        vec4 c = mix(a, b, m);
        c.rgb = c.rgb * uGain + uEdge * e * 2.5;
        gl_FragColor = vec4(c.rgb, max(c.a, e) * uOpacity);
      }`,
    transparent: true, side, ...DECAL,
  });
}

// Two-zone reveal for the gallery screen: the left half, then the right half.
export function screenMaterial({ base, full }) {
  return new THREE.ShaderMaterial({
    uniforms: { tBase: { value: base }, tFull: { value: full }, uA: { value: 0 }, uB: { value: 0 }, uOn: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tBase, tFull; uniform float uA, uB, uOn; varying vec2 vUv;
      void main() {
        vec3 a = texture2D(tBase, vUv).rgb, b = texture2D(tFull, vUv).rgb;
        float m = vUv.x < 0.5 ? smoothstep(1.0 - uA, 1.0 - uA + 0.05, 1.0 - vUv.y) : smoothstep(1.0 - uB, 1.0 - uB + 0.05, 1.0 - vUv.y);
        m = vUv.y > 0.8 ? 0.0 : m;
        vec3 c = mix(a, b, m);
        gl_FragColor = vec4(c * uOn * 1.15 + vec3(0.004), 1.0);
      }`,
    ...DECAL,
  });
}

// Lit walls that take colour where Mojo has passed (world x < uPaintX), with an organic edge.
export function paintable(material, uniforms) {
  addShaderHook(material, 'paint', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPW;\nuniform float uPaintX, uPaintOn;\nuniform vec3 uPaintA, uPaintB;\n${GLSL_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float pn = fbm3(vec2(vPW.z * 0.35 + vPW.x * 0.12, vPW.y * 0.45));
        float pm = smoothstep(0.0, 1.6, uPaintX - vPW.x + (pn - 0.5) * 3.0);
        vec3 pc = mix(uPaintA, uPaintB, smoothstep(-0.5, 7.5, vPW.y + (pn - 0.5) * 2.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, pc, pm * uPaintOn);`);
  });
  return material;
}

// A warm studio HDR (or a neutral grey one), built from a few glowing panels and prefiltered with PMREM.
export function buildEnvironment(renderer, { top, mid, bottom, key, rim }) {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uTop: { value: top }, uMid: { value: mid }, uBot: { value: bottom } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 uTop, uMid, uBot; varying vec3 vP;
      void main(){ float y = normalize(vP).y; vec3 c = mix(uMid, uTop, smoothstep(0.0, 0.8, y)); c = mix(c, uBot, smoothstep(0.0, -0.6, y)); gl_FragColor = vec4(c, 1.0); }`,
  }));
  scene.add(sky);
  const panel = (w, h, color, pos) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); scene.add(m);
  };
  panel(30, 14, key, [12, 28, 18]);       // the big soft key
  panel(8, 30, rim, [-34, 6, -10]);       // a coloured rim strip
  panel(20, 6, key.clone().multiplyScalar(0.45), [-10, 10, 32]);
  panel(6, 6, rim.clone().multiplyScalar(0.6), [30, -2, -20]);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.03);
  pm.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt;
}
