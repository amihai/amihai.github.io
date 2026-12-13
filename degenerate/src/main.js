import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Atmosphere } from './atmosphere.js';
import { Sky } from './sky.js';
import { createTerrain, buildHeightData } from './terrain.js';
import { Ocean } from './water.js';
import { buildPier, PIER } from './pier.js';
import { buildProps } from './props.js';
import { buildVegetation } from './vegetation.js';
import { Birds } from './birds.js';
import { Pipeline } from './pipeline.js';
import { World, EYE } from './world.js';
import { ExploreControls } from './controls.js';
import { Director, renderSlide } from './presentation.js';
import { OceanAudio } from './audio.js';
import { Splashes } from './splash.js';
import { SLIDES } from './slides.js';
import { clamp, smoothstep } from './util.js';

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const slideEl = $('slide');
const hud = $('hud');
const hintEl = $('hint');
const exploreHud = $('explore-hud');
const setProgress = (p, msg) => {
  $('loader-fill').style.width = `${Math.round(p * 100)}%`;
  if (msg) $('loader-status').textContent = msg;
};
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
}

const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false, preserveDrawingBuffer: params.has('capture') });
if (!renderer.capabilities.isWebGL2) {
  $('loader-status').textContent = 'This demo needs WebGL2.';
  throw new Error('WebGL2 required');
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.15, 20000);
camera.layers.enable(3);
const AP = new Atmosphere();
const world = new World();
const audio = new OceanAudio();

const QUALITY = [
  { name: 'High quality', short: 'HQ', dpr: Math.min(devicePixelRatio, 2), samples: 4 },
  { name: 'Balanced', short: 'MQ', dpr: Math.min(devicePixelRatio, 1.35), samples: 4 },
  { name: 'Fast', short: 'LQ', dpr: Math.min(devicePixelRatio, 0.9), samples: 2 },
];
let qi = params.has('q') ? clamp(+params.get('q'), 0, 2) : devicePixelRatio > 1.4 ? 1 : 0;

let ocean, sky, pier, props, veg, birds, pipeline, sun, director, explore, splashes;
let lampMats = [];
let mode = 'loading';
let current = 0;
let sunElev = SLIDES[0].sun;
let appliedSun = -999, envSun = -999;
let time = 0;

function applySun(elev) {
  AP.setSun(elev);
  sky.setSun(AP);
  sun.color.copy(AP.sunColor);
  sun.intensity = AP.sunIntensity;
  ocean.setLighting(AP);
  const low = 1 - smoothstep(2, 28, elev);
  pipeline.exposure = 0.44 * (1 + 1.3 * low);
  pipeline.godRays = 0.25 + 1.1 * low;
  const dusk = 1 - smoothstep(3, 11, elev);
  for (const m of lampMats) m.emissiveIntensity = 0.2 + dusk * 9;
  const sc = ocean.uniforms.uScatter.value, amb = AP.skyAmbient, sl = AP.uniforms.apSunColor.value, sy = Math.max(AP.sunDir.y, 0) * 0.3;
  pipeline.uwFog.setRGB(sc.r * (amb.r + sl.r * sy), sc.g * (amb.g + sl.g * sy), sc.b * (amb.b + sl.b * sy)).multiplyScalar(3.2);
  const ab = AP.uniforms.apAbsorb.value;
  // seen from under water the sea is very clear (red is still absorbed quickly)
  pipeline.uwSigma.set(ab.x * 0.95, ab.y * 0.72, ab.z * 0.66);
  appliedSun = elev;
}

function updateShadowCamera() {
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const focus = camera.position.clone().addScaledVector(fwd, 45);
  focus.y = 1;
  const ld = AP.sunDir;
  const right = new THREE.Vector3().crossVectors(ld, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, ld).normalize();
  const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
  const r = Math.round(focus.dot(right) / texel) * texel;
  const u = Math.round(focus.dot(up) / texel) * texel;
  const f = focus.dot(ld);
  const snapped = right.multiplyScalar(r).addScaledVector(up, u).addScaledVector(ld, f);
  sun.target.position.copy(snapped);
  sun.position.copy(snapped).addScaledVector(ld, 400);
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
}

function resize() {
  const q = QUALITY[qi];
  renderer.setPixelRatio(q.dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth / innerHeight < 1 ? 70 : 55;
  camera.updateProjectionMatrix();
  pipeline.samples = q.samples;
  pipeline.setSize(innerWidth, innerHeight, q.dpr);
  $('btn-quality').textContent = q.short;
}

async function init() {
  setProgress(0.03, 'Loading textures…');
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => setProgress(0.04 + 0.56 * (loaded / total), `Loading ${url.split('/').pop()}…`);
  const tl = new THREE.TextureLoader(manager);
  const gl = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const T = (f) => tl.loadAsync('assets/tex/' + f);
  const M = (f) => gl.loadAsync('assets/models/' + f + '.glb').then((g) => g.scene).catch((e) => { console.warn('Model failed', f, e); return null; });
  const [sandDiff, sandNor, sandRough, plDiff, plNor, plArm, rockMap, rockNor, boulder, lifebuoy, buoy, lamp, driftwood, ship] = await Promise.all([
    T('sand_diff.jpg'), T('sand_nor.jpg'), T('sand_rough.jpg'), T('planks_diff.jpg'), T('planks_nor.jpg'), T('planks_arm.jpg'),
    T('rock_diff.jpg'), T('rock_nor.jpg'),
    M('boulder_01'), M('lifebuoy'), M('ocean_buoy'), M('street_lamp_01'), M('dead_tree_trunk'), M('ship_pinnace'),
  ]);
  for (const t of [plDiff, plNor, plArm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  plDiff.colorSpace = THREE.SRGBColorSpace;
  const planks = { diff: plDiff, nor: plNor, arm: plArm };

  if (lamp) {
    lamp.scale.setScalar(0.92);
    lamp.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (/glass/i.test(m.name || '')) {
        m.emissive = new THREE.Color(0xffc98a);
        if (!lampMats.includes(m)) lampMats.push(m);
      }
    });
  }
  if (lifebuoy) lifebuoy.scale.setScalar(1.0);

  setProgress(0.62, 'Shaping the beach…');
  await nextFrame();
  const { data: hdata, tex: htex } = buildHeightData();
  rockMap.colorSpace = THREE.SRGBColorSpace;
  for (const t of [rockMap, rockNor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  scene.add(createTerrain({ sandDiff, sandNor, sandRough, rockMap, rockNor }, AP));
  sky = new Sky();
  scene.add(sky.mesh);

  setProgress(0.7, 'Filling the ocean…');
  await nextFrame();
  ocean = new Ocean(renderer, AP, htex, hdata, { x: PIER.x, halfWidth: PIER.halfWidth, zStart: PIER.zStart, zEnd: PIER.zEnd, head: PIER.head, deckY: PIER.deckY });
  AP.uniforms.apPier.value.set(PIER.x, PIER.zRampEnd, PIER.zEnd);

  setProgress(0.76, 'Building the pier…');
  await nextFrame();
  pier = buildPier({ planks, models: { lamp, lifebuoy }, AP, ocean });
  scene.add(pier.group);
  props = buildProps({ models: { boulder, driftwood, ship, buoy, lifebuoy }, AP, ocean, planks });
  scene.add(props.group);

  setProgress(0.82, 'Planting palm trees…');
  await nextFrame();
  veg = buildVegetation({ AP });
  scene.add(veg.group);
  birds = new Birds(9);
  scene.add(birds.group);

  sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 900 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);

  AP.patchObject(scene);
  world.surfaces.push(...pier.surfaces, ...props.surfaces);
  world.colliders.push(...pier.colliders, ...props.colliders, ...veg.colliders);
  world.walls.push(...pier.walls, ...props.walls);
  world.ceilings.push(...pier.ceilings, ...props.ceilings);

  pipeline = new Pipeline(renderer, { scene, camera, ocean, sky, sun, sunDirRef: AP.sunDir });
  splashes = new Splashes();
  pipeline.fxScene = splashes.scene;
  resize();
  director = new Director(camera, world, SLIDES);
  // opts.noParticles: rings + sound only (splashes right at the lens would be huge blobs)
  const onSplash = (x, y, z, strength, small, opts = {}) => {
    ocean.addSplash(x, z, strength, time);
    if (!opts.noParticles) splashes.emit(x, y, z, small ? strength * 0.35 : strength);
    audio.splash(small ? strength * 0.45 : strength);
  };
  director.ocean = ocean;
  director.onSplash = onSplash;
  explore = new ExploreControls(camera, canvas, world, { ocean, ladders: pier.ladders, onSplash });
  const startSlide = params.has('slide') ? clamp(+params.get('slide') - 1, 0, SLIDES.length - 1) : 0;
  current = startSlide;
  sunElev = SLIDES[startSlide].sun;
  director.placeAt(startSlide);
  if (params.has('noui')) document.body.classList.add('noui');
  applySun(sunElev);
  scene.environment = sky.updateEnvironment(renderer);
  envSun = sunElev;

  setProgress(0.9, 'Compiling shaders…');
  await nextFrame();
  try {
    await renderer.compileAsync(scene, camera);
    await renderer.compileAsync(ocean.scene, camera);
  } catch (e) { console.warn(e); }
  // warm-up: upload every texture & geometry and compile all variants by rendering each viewpoint once
  setProgress(0.95, 'Warming up…');
  scene.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) for (const k in m) if (m[k] && m[k].isTexture) renderer.initTexture(m[k]);
  });
  for (let i = 0; i < SLIDES.length; i++) {
    director.placeAt(i);
    updateShadowCamera();
    ocean.update(0, camera, pipeline.w, pipeline.h);
    pipeline.render(0);
    if (i % 3 === 2) await nextFrame();
  }
  director.placeAt(startSlide);
  pipeline.fade = 0;
  setProgress(1, 'Ready');
  buildProgress();
  director.onArrive = (i) => { if (mode === 'present') showPanel(i); };
  mode = 'present';
  requestAnimationFrame(loop);
  setTimeout(() => $('loader').classList.add('done'), 300);
  setTimeout(() => showPanel(current), 1400);
  setTimeout(() => hintEl.classList.add('hidden'), 12000);
}

// ---------------- presentation UI ----------------
function buildProgress() {
  const p = $('progress');
  p.innerHTML = '';
  SLIDES.forEach((s, i) => {
    const b = document.createElement('button');
    b.title = `${i + 1}. ${s.title.replace(/<[^>]+>/g, '')}`;
    b.addEventListener('click', (e) => { e.stopPropagation(); audio.start(); if (mode === 'present' && !director.moving && i !== current) go(i); });
    p.appendChild(b);
  });
  updateProgress();
}
function updateProgress() {
  const bs = $('progress').children;
  for (let i = 0; i < bs.length; i++) {
    bs[i].classList.toggle('done', i < current);
    bs[i].classList.toggle('active', i === current);
    if (i === current) bs[i].style.setProperty('--p', `${Math.round(director.progress() * 100)}%`);
  }
}
function showPanel(i) {
  renderSlide(slideEl, SLIDES[i], i, SLIDES.length);
  void slideEl.offsetWidth;
  slideEl.classList.add('visible');
}
function hidePanel() { slideEl.classList.remove('visible'); }

function go(j) {
  j = clamp(j, 0, SLIDES.length - 1);
  if (j === current && !director.moving) return;
  hidePanel();
  director.sun = sunElev;
  director.goTo(j, { fly: Math.abs(j - current) !== 1 });
  current = j;
  hintEl.classList.add('hidden');
  updateProgress();
}
const next = () => { if (!director.moving && current < SLIDES.length - 1) go(current + 1); };
const prev = () => { if (!director.moving && current > 0) go(current - 1); };

function enterExplore() {
  if (mode !== 'present') return;
  if (director.moving) director.stop();
  mode = 'explore';
  hidePanel();
  hud.classList.add('hidden');
  hintEl.classList.add('hidden');
  exploreHud.classList.add('visible');
  $('back-slide').textContent = current + 1;
  document.activeElement?.blur?.();
  explore.enable(time);
}
function exitExplore() {
  if (mode !== 'explore') return;
  explore.disable();
  mode = 'present';
  exploreHud.classList.remove('visible');
  hud.classList.remove('hidden');
  const d = camera.position.distanceTo(director.viewOf(current).pos);
  director.index = current;
  director.sun = sunElev;
  director.syncFromCamera();
  director.goTo(current, { fly: true, duration: clamp(1.6 + d / 30, 2, 5) });
}

function toggleSound() {
  audio.start();
  audio.setEnabled(!audio.enabled);
  $('btn-sound').textContent = audio.enabled ? '🔊' : '🔈';
  $('btn-sound').classList.toggle('off', !audio.enabled);
  toast(audio.enabled ? 'Sound on' : 'Sound off');
}
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.();
}
// In fullscreen the browser uses Esc to leave fullscreen; Keyboard Lock (Chromium) hands a short Esc press to the page.
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) {
    navigator.keyboard?.lock?.(['Escape']).then(() => toast('Hold Esc to exit fullscreen')).catch(() => {});
  } else {
    navigator.keyboard?.unlock?.();
  }
});
function cycleQuality() {
  qi = (qi + 1) % QUALITY.length;
  resize();
  toast(`Quality: ${QUALITY[qi].name}`);
}

window.addEventListener('keydown', (e) => {
  if (mode === 'loading') return;
  if (e.code !== 'Escape') audio.start();
  if (e.code === 'KeyM') return toggleSound();
  if (e.code === 'KeyF') return toggleFullscreen();
  if (e.code === 'KeyQ') return cycleQuality();
  if (mode === 'present') {
    switch (e.code) {
      case 'ArrowRight': case 'Space': case 'PageDown': case 'Enter': case 'NumpadEnter': case 'KeyN':
        e.preventDefault(); next(); break;
      case 'ArrowLeft': case 'PageUp': case 'Backspace':
        e.preventDefault(); prev(); break;
      case 'Home': go(0); break;
      case 'End': go(SLIDES.length - 1); break;
      case 'Escape': e.preventDefault(); enterExplore(); break;
      case 'KeyH': document.body.classList.toggle('noui'); break;
      default: break;
    }
  } else if (mode === 'explore') {
    if (e.code === 'Escape' && document.pointerLockElement) { document.exitPointerLock(); return; }
    if (e.code === 'KeyP' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); exitExplore(); }
    else if (e.code === 'BracketLeft') { sunElev = clamp(sunElev - 1, 1, 70); toast(`Sun elevation ${sunElev.toFixed(0)}°`); }
    else if (e.code === 'BracketRight') { sunElev = clamp(sunElev + 1, 1, 70); toast(`Sun elevation ${sunElev.toFixed(0)}°`); }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  }
});
canvas.addEventListener('click', (e) => {
  if (mode === 'present' && e.pointerType !== 'touch') { audio.start(); next(); }
});
$('btn-explore').addEventListener('click', (e) => { e.stopPropagation(); audio.start(); enterExplore(); });
$('btn-back').addEventListener('click', (e) => { e.stopPropagation(); exitExplore(); });
$('btn-sound').addEventListener('click', (e) => { e.stopPropagation(); toggleSound(); });
$('btn-fs').addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
$('btn-quality').addEventListener('click', (e) => { e.stopPropagation(); cycleQuality(); });
let touch0 = null;
canvas.addEventListener('touchstart', (e) => {
  const t = e.touches[0];
  touch0 = { x: t.clientX, y: t.clientY, lx: t.clientX, ly: t.clientY, time: performance.now() };
  if (mode === 'explore') explore.touchWalk = e.touches.length >= 2;
}, { passive: true });
canvas.addEventListener('touchmove', (e) => {
  if (!touch0 || mode !== 'explore') return;
  const t = e.touches[0];
  explore.yaw -= (t.clientX - touch0.lx) * 0.005;
  explore.pitch = clamp(explore.pitch - (t.clientY - touch0.ly) * 0.005, -1.4, 1.4);
  touch0.lx = t.clientX; touch0.ly = t.clientY;
  explore.touchWalk = e.touches.length >= 2;
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touch0) return;
  if (mode === 'present' && e.changedTouches.length) {
    const dx = e.changedTouches[0].clientX - touch0.x;
    if (Math.abs(dx) > 50 && performance.now() - touch0.time < 600) { audio.start(); dx < 0 ? next() : prev(); }
  }
  if (e.touches.length === 0) { touch0 = null; if (explore) explore.touchWalk = false; }
}, { passive: true });
document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('locked', document.pointerLockElement === canvas);
});
window.addEventListener('resize', () => { if (pipeline) resize(); });

// ---------------- water: under-water state, lens drops, context hints ----------------
let camWater = 0, wasUnder = false, wetT = 0;
// Bigger near plane right at the surface: the lower part of the "lens" dips into the water (over-under view)
function updateNearPlane() {
  const cp = camera.position;
  const h = cp.y < 4.5 ? Math.abs(cp.y - ocean.heightAt(cp.x, cp.z, time)) : 99;
  const near = 0.15 + 0.13 * (1 - smoothstep(0.12, 0.5, h));
  if (Math.abs(near - camera.near) > 1e-4) {
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}
function updateWaterState(dt) {
  const cp = camera.position;
  let under = false;
  if (cp.y < 4.5) {
    camWater = ocean.heightAt(cp.x, cp.z, time);
    const e = 0.5;
    const sx = (ocean.heightAt(cp.x + e, cp.z, time) - camWater) / e;
    const sz = (ocean.heightAt(cp.x, cp.z + e, time) - camWater) / e;
    under = cp.y < camWater + (wasUnder ? 0.01 : -0.01);
    pipeline.under.set(camWater, sx, sz, cp.y < camWater + 0.35 ? 1 : 0);
  } else {
    camWater = 0;
    pipeline.under.set(0, 0, 0, 0);
  }
  if (wasUnder && !under) wetT = 1;
  wetT = Math.max(0, wetT - dt * 0.45);
  pipeline.wet = wetT * wetT;
  pipeline.underwater = under;
  // eye adaptation: open up under water
  pipeline.exposureMul += ((under ? 1.9 : 1) - pipeline.exposureMul) * (1 - Math.exp(-dt * (under ? 2.5 : 1.5)));
  wasUnder = under;
  audio.setUnderwater(under);
}

const ctxHint = $('ctx-hint');
let ctxText = '';
function updateContextHint() {
  let t = '';
  const p = explore.pos;
  if (explore.state === 'swim') {
    if (pier.ladders.some((L) => Math.hypot(p.x - L.x, p.z - L.z) < 1.6)) t = '<kbd>Space</kbd> climb the ladder';
    else if (Math.abs(p.x - 6.2) < 4.2 && p.z < -65 && p.z > -76.5) t = 'Face the dock · <kbd>Space</kbd> climb out';
    else t = '<kbd>C</kbd> dive · <kbd>Space</kbd> swim up · swim to a ladder on the pier';
  } else if (explore.state === 'ground' && explore.feetY > 2.2 && Math.abs(p.x) < 10 && p.z < -10) {
    t = 'Walk into the railing + <kbd>Space</kbd> to jump into the sea';
  }
  if (t !== ctxText) {
    ctxText = t;
    ctxHint.innerHTML = t;
    ctxHint.classList.toggle('show', !!t);
  }
}

// ---------------- main loop ----------------
let last = performance.now();
let frameAvg = 16, perfTimer = 0, perfChecks = 0, envFrame = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  dt = Math.min(Math.max(dt, 0), 0.05);
  time += dt;
  AP.uniforms.apTime.value = time;

  if (mode === 'present') {
    director.time = time;
    director.update(dt);
    sunElev = director.sun;
    if (director.moving) updateProgress();
  } else if (mode === 'explore') {
    explore.update(dt, time);
    updateContextHint();
  }
  updateNearPlane();

  if (Math.abs(sunElev - appliedSun) > 0.01) applySun(sunElev);
  envFrame++;
  if (Math.abs(sunElev - envSun) > 0.35 && envFrame % 6 === 0) {
    scene.environment = sky.updateEnvironment(renderer);
    envSun = sunElev;
  }

  sky.update(time);
  ocean.update(time, camera, pipeline.w, pipeline.h);
  pier.update(time);
  props.update(time, dt, AP);
  veg.update(time);
  birds.update(time);
  updateShadowCamera();
  updateWaterState(dt);
  splashes.update(dt, () => camWater - 0.05, camera, pipeline.h, AP.uniforms.apSunColor.value, AP.skyAmbient);
  pipeline.fade = Math.min(1, pipeline.fade + dt * 0.6);
  pipeline.render(time);

  if (audio.ctx) {
    const s = ocean.surfInfo(camera.position.x, camera.position.z, time);
    const onDeck = world.topAt(camera.position.x, camera.position.z) > 1.8 && camera.position.z < -5;
    audio.update({ phase: s.phase, distToSurf: Math.hypot(s.dist, camera.position.y - 1.5), height: camera.position.y, overWater: onDeck, time });
  }

  // adaptive quality during the first seconds
  frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
  perfTimer += dt;
  if (perfChecks < 2 && perfTimer > 5 && !params.has('q')) {
    perfTimer = 0;
    perfChecks++;
    if (frameAvg > 30 && qi < QUALITY.length - 1) { qi++; resize(); toast(`Quality: ${QUALITY[qi].name}`); }
  }
}

init().catch((e) => {
  console.error(e);
  $('loader-status').textContent = 'Error: ' + e.message;
});

// debug helpers
window.__beach = { get scene() { return scene; }, get camera() { return camera; }, get explore() { return explore; }, get world() { return world; }, get director() { return director; }, get ocean() { return ocean; }, get time() { return time; }, get pier() { return pier; }, go: (i) => go(i), enterExplore, exitExplore, setSun: (e) => { sunElev = e; }, get pipeline() { return pipeline; },
  place: (i) => { director.placeAt(i); current = i; sunElev = SLIDES[i].sun; hidePanel(); showPanel(i); updateProgress(); },
  view: (x, y, z, tx, ty, tz) => { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); } };
