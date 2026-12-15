import * as THREE from 'three';
import { causticTexture, radialFade } from './textures.js';

// The photo studio: an HDR made of softboxes (prefiltered with PMREM), a dark seamless backdrop,
// a glossy floor that fades into it, key / rim spotlights with soft shadows, and water caustics for the depth scene.

function softboxScene({ tint = new THREE.Color(1, 1, 1), base = 0.02, panels }) {
  const s = new THREE.Scene();
  const bg = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(base, base, base * 1.1).multiply(tint), side: THREE.BackSide }));
  s.add(bg);
  for (const p of panels) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshBasicMaterial({ color: new THREE.Color(...p.c).multiply(tint), side: THREE.DoubleSide }));
    m.position.set(...p.pos); m.lookAt(0, 0, 0); s.add(m);
  }
  return s;
}
function pmrem(renderer, scene) {
  const g = new THREE.PMREMGenerator(renderer);
  const rt = g.fromScene(scene, 0.015);
  g.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt.texture;
}

export class Studio {
  constructor(renderer, scene) {
    this.scene = scene;
    const studioPanels = [
      { pos: [0, 40, 8], w: 40, h: 26, c: [3.4, 3.4, 3.3] },          // big overhead softbox
      { pos: [-34, 6, 10], w: 5, h: 40, c: [7, 7, 7] },               // left strip
      { pos: [32, 4, -8], w: 5, h: 40, c: [6, 6.2, 6.6] },            // right strip
      { pos: [0, 10, -40], w: 30, h: 4, c: [4, 4, 4.4] },             // rim bar behind
      { pos: [18, -12, 26], w: 10, h: 10, c: [1.6, 1.35, 1.1] },      // warm bounce card
      { pos: [-14, 20, 30], w: 8, h: 8, c: [2.2, 2.2, 2.2] },         // a small catch-light
    ];
    this.envStudio = pmrem(renderer, softboxScene({ panels: studioPanels }));
    this.envOcean = pmrem(renderer, softboxScene({ base: 0.03, tint: new THREE.Color(0.35, 0.7, 1.0), panels: [
      { pos: [0, 40, 0], w: 50, h: 50, c: [2.2, 2.6, 3.0] }, { pos: [-30, 0, 10], w: 6, h: 40, c: [1.5, 2.5, 3.2] }, { pos: [25, -20, 10], w: 20, h: 6, c: [0.4, 0.8, 1.2] },
    ] }));

    // the seamless backdrop
    this.bgU = { uTop: { value: new THREE.Color() }, uBot: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uGlowDir: { value: new THREE.Vector3(0, 0.1, -1).normalize() }, uTime: { value: 0 }, uRays: { value: 0 } };
    this.backdrop = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.bgU,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = vec4(p.xy, p.w * 0.99999, p.w); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uBot, uGlow, uGlowDir; uniform float uTime, uRays; varying vec3 vD;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vD);
          vec3 c = mix(uBot, uTop, smoothstep(-0.6, 0.8, d.y));
          float g = pow(max(dot(d, uGlowDir), 0.0), 5.0);
          c += uGlow * g;
          // god-rays from the surface (depth scene)
          float a = atan(d.x, d.z);
          float rays = pow(0.5 + 0.5 * sin(a * 23.0 + uTime * 0.3) * sin(a * 11.0 - uTime * 0.21), 3.0) * smoothstep(0.0, 0.9, d.y);
          c += uGlow * rays * uRays * 0.6;
          c += (h(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(c, 1.0);
        }`,
    }));
    this.backdrop.frustumCulled = false;
    this.backdrop.renderOrder = -10;
    scene.add(this.backdrop);

    // a glossy floor that fades into the dark
    this.floorMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0a0b, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, transparent: true, alphaMap: radialFade(), depthWrite: false });
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(40, 96), this.floorMat);
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = -4.4;
    this.floor.receiveShadow = true;
    scene.add(this.floor);

    // lights
    this.key = new THREE.SpotLight(0xffffff, 3.2, 0, 0.42, 0.85, 0);
    this.key.position.set(9, 16, 15);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 5; this.key.shadow.camera.far = 70;
    this.key.shadow.bias = -0.0002; this.key.shadow.normalBias = 0.01; this.key.shadow.radius = 6;
    scene.add(this.key, this.key.target);
    this.rim = new THREE.SpotLight(0xdfe8ff, 5, 0, 0.35, 0.9, 0);
    this.rim.position.set(-12, 7, -11);
    scene.add(this.rim, this.rim.target);
    this.caustic = new THREE.SpotLight(0x9fd8ff, 0, 0, 0.62, 0.5, 0);
    this.caustic.map = causticTexture();
    this.caustic.position.set(0, 26, 6);
    this.caustic.castShadow = true;
    this.caustic.shadow.mapSize.set(1024, 1024);
    this.caustic.shadow.camera.near = 8; this.caustic.shadow.camera.far = 60;
    scene.add(this.caustic, this.caustic.target);

    // bubbles rising in the depth scene, dust in the key light otherwise
    const n = 600;
    const seeds = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seeds.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    this.pU = { uTime: { value: 0 }, uBubbles: { value: 0 }, uDust: { value: 0 }, uPx: { value: 800 } };
    this.particles = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.pU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime, uBubbles, uDust, uPx; varying float vA; varying float vB;
        void main(){
          vec3 box = vec3(26.0, 18.0, 22.0);
          float rise = uTime * (0.6 + aSeed.w * 1.6);
          vec3 p = (aSeed.xyz - 0.5) * box;
          p.y = mod(p.y + 9.0 + rise * uBubbles + uTime * 0.05 * (1.0 - uBubbles), 18.0) - 9.0;
          p.x += sin(uTime * 1.3 + aSeed.w * 30.0) * 0.12 * uBubbles + sin(uTime * 0.2 + aSeed.y * 9.0) * 0.4 * (1.0 - uBubbles);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float sz = mix(0.025, 0.05 + aSeed.w * 0.11, uBubbles);
          gl_PointSize = clamp(sz * uPx / -mv.z, 0.0, 64.0);
          vA = mix(uDust * step(aSeed.w, 0.45), uBubbles, uBubbles); vB = uBubbles; }`,
      fragmentShader: /* glsl */ `varying float vA; varying float vB;
        void main(){ float r = length(gl_PointCoord - 0.5) * 2.0;
          float dust = smoothstep(1.0, 0.0, r) * 0.25;
          float ring = smoothstep(1.0, 0.85, r) * smoothstep(0.6, 0.85, r) + smoothstep(0.35, 0.0, length(gl_PointCoord - vec2(0.36, 0.36)) * 2.0) * 0.8;
          float a = mix(dust, ring, vB);
          gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.85), vec3(0.7, 0.9, 1.0), vB) * a * vA, 1.0); }`,
    }));
    this.particles.frustumCulled = false;
    scene.add(this.particles);
  }

  // s = { env: 'studio'|'ocean', envI, envRot, key, rim, caustic, top, bot, glow, rays, floor, bubbles, dust }
  update(time, s, target) {
    this.scene.environment = s.env === 'ocean' ? this.envOcean : this.envStudio;
    this.scene.environmentIntensity = s.envI;
    this.scene.environmentRotation.set(0, s.envRot, 0);
    this.key.intensity = s.key; this.rim.intensity = s.rim; this.caustic.intensity = s.caustic;
    this.key.target.position.copy(target); this.rim.target.position.copy(target);
    this.caustic.target.position.set(target.x + Math.sin(time * 0.23) * 3, target.y - 4, target.z + Math.cos(time * 0.17) * 3);
    this.caustic.position.set(Math.sin(time * 0.11) * 2, 26, 6 + Math.cos(time * 0.13) * 2);
    this.bgU.uTop.value.copy(s.top); this.bgU.uBot.value.copy(s.bot); this.bgU.uGlow.value.copy(s.glow);
    this.bgU.uTime.value = time; this.bgU.uRays.value = s.rays;
    this.floorMat.opacity = s.floor;
    this.floor.visible = s.floor > 0.01;
    this.pU.uTime.value = time; this.pU.uBubbles.value = s.bubbles; this.pU.uDust.value = s.dust;
  }
}
