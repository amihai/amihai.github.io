import * as THREE from 'three';
import { Atmosphere } from './atmosphere.js';
import { Sky } from './sky.js';
import { createTerrain } from './terrain.js';
import { loadTextures, makeMaterials, Lighting, HallProbe } from './materials.js';
import { buildPavilion, POOL_BIG, POOL_SMALL, ROOF, CEIL, PROBE, PLINTH } from './pavilion.js';
import { buildVegetation } from './vegetation.js';
import { Pools } from './pools.js';
import { Pipeline } from './pipeline.js';
import { World } from './world.js';
import { ExploreControls } from './controls.js';
import { GlideDirector, renderSlide } from './presentation.js';
import { PavilionAudio } from './audio.js';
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
  $('loader-status').textContent = 'This presentation needs WebGL2.';
  throw new Error('WebGL2 required');
}
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 20000);
camera.layers.enable(1); // grass: main view only (not the pool reflections or the hall probe)
const AP = new Atmosphere();
const world = new World();
const lighting = new Lighting();
const audio = new PavilionAudio();

const QUALITY = [
  { name: 'High quality', short: 'HQ', dpr: Math.min(devicePixelRatio, 2), samples: 4 },
  { name: 'Balanced', short: 'MQ', dpr: Math.min(devicePixelRatio, 1.35), samples: 4 },
  { name: 'Fast', short: 'LQ', dpr: Math.min(devicePixelRatio, 0.9), samples: 2 },
];
let qi = params.has('q') ? clamp(+params.get('q'), 0, 2) : devicePixelRatio > 1.4 ? 1 : 0;

let sky, M, pavilion, veg, pools, pipeline, sun, director, explore, probe;
let mode = 'loading';
let current = 0;
let sunNow = [...SLIDES[0].sun];
let applied = [-999, -999], envSun = [-999, -999], probeSun = [-999, -999];
let time = 0;
let intro = 0; // fade-in after loading

// ---------------- sun, sky and the light it brings ----------------
// the shadow camera is fitted (in light space) around the site, so the 4096² map stays sharp at low sun too
const SITE = new THREE.Box3(new THREE.Vector3(-62, -2, -48), new THREE.Vector3(62, 18, 40));
function fitShadowCamera() {
  const ld = AP.sunDir;
  const center = new THREE.Vector3(0, 0, -4);
  sun.position.copy(center).addScaledVector(ld, 300);
  sun.target.position.copy(center);
  sun.updateMatrixWorld();
  sun.target.updateMatrixWorld();
  const cam = sun.shadow.camera;
  cam.position.copy(sun.position);
  cam.lookAt(center);
  cam.updateMatrixWorld();
  const inv = cam.matrixWorldInverse;
  const p = new THREE.Vector3();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? SITE.max.x : SITE.min.x, i & 2 ? SITE.max.y : SITE.min.y, i & 4 ? SITE.max.z : SITE.min.z).applyMatrix4(inv);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
  }
  Object.assign(cam, { left: x0, right: x1, bottom: y0, top: y1, near: Math.max(1, -z1 - 20), far: -z0 + 20 });
  cam.updateProjectionMatrix();
}

// the lower half of the environment is the sunlit plaza and stone, not a dark void: vertical surfaces get its bounce
const GROUND_ALBEDO = [0.44, 0.41, 0.35];
function applySun([elev, az]) {
  AP.setSun(elev, az);
  sky.setSun(AP);
  const e = AP.sunIntensity * Math.max(AP.sunDir.y, 0) / Math.PI, amb = AP.skyAmbient;
  sky.envMaterial.uniforms.uGround.value.setRGB(
    GROUND_ALBEDO[0] * (AP.sunColor.r * e + amb.r), GROUND_ALBEDO[1] * (AP.sunColor.g * e + amb.g), GROUND_ALBEDO[2] * (AP.sunColor.b * e + amb.b));
  sun.color.copy(AP.sunColor);
  sun.intensity = AP.sunIntensity;
  pools.setLighting(AP);
  lighting.setSun(AP);
  const low = 1 - smoothstep(4, 32, elev);
  pipeline.exposure = 0.5 * (1 + 0.85 * low);
  pipeline.godRays = 0.1 + 0.45 * low;
  pipeline.flare = 0.35 + 0.4 * low;
  // a little light through the stone (onyx is translucent)
  M.onyx.emissiveIntensity = 0.035 * AP.sunIntensity / 7.5;
  fitShadowCamera();
  renderer.shadowMap.needsUpdate = true;
  applied = [elev, az];
}
const sunMoved = (a, b, d) => Math.abs(a[0] - b[0]) > d || Math.abs(a[1] - b[1]) > d * 2;

function resize() {
  const q = QUALITY[qi];
  renderer.setPixelRatio(q.dpr);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  pipeline.samples = q.samples;
  pipeline.setSize(innerWidth, innerHeight, q.dpr);
  $('btn-quality').textContent = q.short;
}
// portrait screens get a wider lens
function setFov(f) {
  const fov = camera.aspect < 1 ? Math.min(80, f * 1.35) : f;
  if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

async function init() {
  setProgress(0.03, 'Cutting the stone…');
  const manager = new THREE.LoadingManager();
  manager.onProgress = (url, loaded, total) => setProgress(0.04 + 0.5 * (loaded / total), 'Cutting the stone…');
  const tex = await loadTextures(manager, Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  setProgress(0.58, 'Laying the plaza…');
  await nextFrame();
  scene.add(createTerrain(tex, AP));
  sky = new Sky();
  sky.material.uniforms.uCloudCover.value = 0.63;
  sky.envMaterial.uniforms.uCloudCover.value = 0.63;
  // the sky as a light source: less saturated than the sky you see, and about a fifth of the sunlight on the ground
  sky.envMaterial.uniforms.uSkySat.value = 1.08;
  scene.environmentIntensity = 0.5;
  scene.add(sky.mesh);

  setProgress(0.64, 'Raising the walls…');
  await nextFrame();
  M = makeMaterials(tex);
  pavilion = buildPavilion({ M, lighting });
  scene.add(pavilion.group);

  setProgress(0.76, 'Planting the cypresses…');
  await nextFrame();
  veg = buildVegetation({ AP });
  scene.add(veg.group);

  pools = new Pools(AP, [
    { ...POOL_BIG, absorb: [0.34, 0.12, 0.1], scatter: [0.004, 0.016, 0.018] },
    { ...POOL_SMALL, absorb: [0.42, 0.2, 0.16], scatter: [0.002, 0.005, 0.006] },
  ], ROOF, CEIL);

  sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 2.0;
  scene.add(sun, sun.target);

  AP.patchObject(scene);
  lighting.applyObject(scene);
  world.surfaces.push(...pavilion.surfaces);
  world.colliders.push(...pavilion.colliders, ...veg.colliders);
  world.walls.push(...pavilion.walls);
  world.ceilings.push(...pavilion.ceilings);

  pipeline = new Pipeline(renderer, { scene, camera, pools, sky, sun, sunDirRef: AP.sunDir });
  resize();
  director = new GlideDirector(camera, SLIDES, pavilion.obstacles);
  explore = new ExploreControls(camera, canvas, world, {
    poolAt: pavilion.poolAt,
    onStep: (s, o = {}) => {
      if (!o.water) return audio.step(s);
      pools.addDrop(o.x, o.z, o.splash ? 1.6 : o.quiet ? 0.35 : 0.6 + s, time);
      if (!o.quiet) audio.wade(o.splash ? 1 : 0.35 + 0.5 * s);
    },
  });
  const startSlide = params.has('slide') ? clamp(+params.get('slide') - 1, 0, SLIDES.length - 1) : 0;
  current = startSlide;
  director.placeAt(startSlide);
  sunNow = [...SLIDES[startSlide].sun];
  if (params.has('noui')) document.body.classList.add('noui');
  applySun(sunNow);
  scene.environment = sky.updateEnvironment(renderer);
  envSun = [...sunNow];

  setProgress(0.86, 'Polishing the chrome…');
  await nextFrame();
  // the hall's own reflections: capture twice (the second time the chrome already reflects the room)
  probe = new HallProbe(renderer, PROBE);
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  const hallEnv = probe.update(scene);
  for (const m of [M.marbleIn, M.onyx, M.chrome, M.glassRefl]) { m.envMap = hallEnv; m.needsUpdate = true; }
  probe.update(scene);
  probeSun = [...sunNow];

  setProgress(0.9, 'Compiling shaders…');
  await nextFrame();
  try {
    await renderer.compileAsync(scene, camera);
    await renderer.compileAsync(pools.scene, camera);
  } catch (e) { console.warn(e); }
  setProgress(0.95, 'Warming up…');
  scene.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) for (const k in m) if (m[k] && m[k].isTexture) renderer.initTexture(m[k]);
  });
  for (let i = 0; i < SLIDES.length; i++) {
    director.placeAt(i);
    setFov(director.fov);
    pools.update(0, camera, pipeline.w, pipeline.h);
    pipeline.render(0);
    if (i % 3 === 2) await nextFrame();
  }
  director.placeAt(startSlide);
  setFov(director.fov);
  pipeline.fade = 0;
  setProgress(1, 'Ready');
  buildProgress();
  director.onArrive = (i) => { if (mode === 'present') showPanel(i); };
  mode = 'present';
  requestAnimationFrame(loop);
  setTimeout(() => $('loader').classList.add('done'), 300);
  setTimeout(() => { if (mode === 'present' && !director.moving) showPanel(current); }, 1400);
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
  director.sun = [...sunNow];
  director.goTo(j, { direct: Math.abs(j - current) !== 1 });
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
  // from the high closing view, come down onto the plaza first
  if (camera.position.y > 4) {
    camera.position.set(-19.5, 0.63, 15.5);
    camera.lookAt(0, 1.6, 0);
  }
  explore.enable();
}
function exitExplore() {
  if (mode !== 'explore') return;
  explore.disable();
  mode = 'present';
  exploreHud.classList.remove('visible');
  hud.classList.remove('hidden');
  director.index = current;
  director.sun = [...sunNow];
  director.syncFromCamera();
  director.goTo(current, { direct: true });
}

function toggleSound() {
  audio.start();
  audio.setEnabled(!audio.enabled);
  $('btn-sound').classList.toggle('off', !audio.enabled);
  $('btn-sound').setAttribute('aria-pressed', String(audio.enabled));
  toast(audio.enabled ? 'Sound on' : 'Sound off');
}
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.();
}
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
    else if (e.code === 'BracketLeft') { sunNow = [clamp(sunNow[0] - 1, 1, 70), sunNow[1]]; toast(`Sun elevation ${sunNow[0].toFixed(0)}°`); }
    else if (e.code === 'BracketRight') { sunNow = [clamp(sunNow[0] + 1, 1, 70), sunNow[1]]; toast(`Sun elevation ${sunNow[0].toFixed(0)}°`); }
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
window.addEventListener('resize', () => { if (pipeline) { resize(); setFov(director.fov); } });

// ---------------- main loop ----------------
let last = performance.now();
let frameAvg = 16, perfTimer = 0, perfChecks = 0, frame = 0, probeFrame = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  dt = Math.min(Math.max(dt, 0), 0.05);
  time += dt;
  frame++;
  AP.uniforms.apTime.value = time;

  if (mode === 'present') {
    director.update(dt, time);
    sunNow = [...director.sun];
    setFov(director.fov);
    if (director.moving) updateProgress();
  } else if (mode === 'explore') {
    explore.update(dt);
    setFov(50);
  }

  if (sunMoved(sunNow, applied, 0.02)) applySun(sunNow);
  if (sunMoved(sunNow, envSun, 0.4) && frame % 6 === 0) {
    scene.environment = sky.updateEnvironment(renderer);
    envSun = [...sunNow];
  }
  // the hall probe follows the sun (cheaply: only when it has moved a little and not while gliding fast)
  if (sunMoved(sunNow, probeSun, 1.2) && frame - probeFrame > 30) {
    probe.update(scene);
    probeSun = [...sunNow];
    probeFrame = frame;
  }

  sky.update(time);
  pools.update(time, camera, pipeline.w, pipeline.h);
  veg.update(time);
  intro = Math.min(1, intro + dt * 0.6);
  pipeline.fade = intro * (mode === 'present' ? director.dim : 1);
  pipeline.render(time);

  if (audio.ctx) {
    const c = camera.position;
    const indoor = c.x > ROOF.x0 && c.x < ROOF.x1 && c.z > ROOF.z0 && c.z < ROOF.z1 && c.y < CEIL ? 1 : 0;
    audio.update({ indoor });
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
window.__pav = {
  get scene() { return scene; }, get camera() { return camera; }, get explore() { return explore; }, get world() { return world; },
  get director() { return director; }, get pipeline() { return pipeline; }, get M() { return M; }, get lighting() { return lighting; },
  get time() { return time; }, PLINTH,
  go: (i) => go(i), enterExplore, exitExplore,
  setSun: (e, a = sunNow[1]) => { sunNow = [e, a]; director.sun = [e, a]; },
  place: (i) => { director.placeAt(i); current = i; sunNow = [...SLIDES[i].sun]; hidePanel(); showPanel(i); updateProgress(); },
  view: (x, y, z, tx, ty, tz) => { camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); director.syncFromCamera(); },
};
