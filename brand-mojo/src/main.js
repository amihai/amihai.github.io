import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Pipeline } from './pipeline.js';
import { GlideDirector, renderSlide } from './presentation.js';
import { LivePalette, PALETTES } from './palette.js';
import { Sky, Particles, Shapes, Constellations, Ribbons, Orbit, ColorDrops } from './world.js';
import { Mojo, MojoCard } from './mojo.js';
import { Gallery, City, Apps } from './scenes.js';
import { plan, makePlan, MOJO_STAGE_SCALE, ACT_AFTER } from './acts.js';
import { buildEnvironment } from './materials.js';
import { MojoAudio } from './audio.js';
import { SLIDES } from './slides.js';
import { STAGE, DIMENSIONS } from './layout.js';
import { clamp, lerp, damp } from './util.js';

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const slideEl = $('slide');
const hud = $('hud');
const hintEl = $('hint');
const autoBtn = $('btn-auto');
const autoBadge = $('auto-badge');
const autoState = autoBadge.querySelector('.state');
const exploreHud = $('explore-hud');
const dimsEl = $('dims');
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
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 4000);
scene.fog = new THREE.FogExp2(0xb7bcc4, 0.016);
const palette = new LivePalette();
const audio = new MojoAudio();

const QUALITY = [
  { name: 'High quality', short: 'HQ', dpr: Math.min(devicePixelRatio, 2), samples: 4 },
  { name: 'Balanced', short: 'MQ', dpr: Math.min(devicePixelRatio, 1.35), samples: 4 },
  { name: 'Fast', short: 'LQ', dpr: Math.min(devicePixelRatio, 0.9), samples: 2 },
];
let qi = params.has('q') ? clamp(+params.get('q'), 0, 2) : devicePixelRatio > 1.4 ? 1 : 0;

let sky, particles, shapes, consts, ribbons, orbit, drops, mojo, card, gallery, city, apps, pipeline, director, controls;
let key, hemi, envNeutral, envWarm;
let mode = 'loading';
let current = 0;
let time = 0, intro = 0;
let actT = 0, actD = 3, prevActT = 0, mojoReturn = false;
const P = makePlan();
// the world's slow values, eased toward the plan
const S = { warm: 0, bounce: 0, color: 0, gloss: 0, air: 0, letters: 0, orbit: 0, core: 0, lit: [0, 0, 0, 0, 0, 0], asmF: [0, 0, 0, 0, 0, 0], asmP: [0, 0, 0, 0, 0, 0] };
const mojoS = { pos: STAGE.clone(), scale: MOJO_STAGE_SCALE, rotY: 0, walk: 0 };

// ---------------- colours of the world ----------------
const COOL = { top: new THREE.Color('#7d8899'), mid: new THREE.Color('#b5bac3'), bot: new THREE.Color('#5a5f68') };
const PEACH = { top: new THREE.Color('#c39a8e'), mid: new THREE.Color('#f2c4a4'), bot: new THREE.Color('#8a6862') };
const tmpA = new THREE.Color(), tmpB = new THREE.Color(), tmpC = new THREE.Color();

function skyColors(C) {
  const u = sky.uniforms;
  const palTop = tmpA.copy(C.pink).lerp(C.cream, 0.5).multiplyScalar(0.95);
  const palMid = tmpB.copy(C.cream).lerp(new THREE.Color(1, 1, 1), 0.12);
  const palBot = tmpC.copy(C.pink).lerp(C.dark, 0.5);
  u.uTop.value.copy(COOL.top).lerp(PEACH.top, S.warm).lerp(palTop, S.color);
  u.uMid.value.copy(COOL.mid).lerp(PEACH.mid, S.warm).lerp(palMid, S.color);
  u.uBot.value.copy(COOL.bot).lerp(PEACH.bot, S.warm).lerp(palBot, S.color);
  u.uGlow.value.setRGB(0.12, 0.12, 0.13).lerp(tmpA.copy(C.pink).multiplyScalar(0.55), S.color);
  u.uGlow2.value.copy(PEACH.mid).multiplyScalar(0.25 * S.warm).lerp(tmpA.copy(C.cream).multiplyScalar(0.45), S.color);
  scene.fog.color.copy(u.uMid.value).multiplyScalar(0.96);
  scene.fog.density = lerp(0.016, 0.0072, S.color);
  key.color.setRGB(0.86, 0.9, 1.0).lerp(tmpA.setRGB(1.0, 0.86, 0.74), S.warm).lerp(tmpB.copy(C.cream).lerp(new THREE.Color(1, 1, 1), 0.5), S.color * 0.4);
  key.intensity = 2.1 + 0.7 * S.gloss;
  hemi.color.copy(u.uTop.value); hemi.groundColor.copy(u.uBot.value);
  scene.environment = S.gloss < 0.02 ? envNeutral.texture : envWarm.texture;
  scene.environmentIntensity = lerp(0.5, 1.05, S.gloss);
}

function rebuildWarmEnv() {
  const [c, p, d] = palette.targetHexes().map((h) => new THREE.Color(h));
  const old = envWarm;
  envWarm = buildEnvironment(renderer, {
    top: c.clone().multiplyScalar(1.05), mid: c.clone().lerp(p, 0.25).multiplyScalar(0.8), bottom: p.clone().lerp(d, 0.6).multiplyScalar(0.35),
    key: new THREE.Color(5.5, 5.0, 4.4), rim: p.clone().multiplyScalar(4.0),
  });
  if (old) old.dispose();
}

// all styled canvases are drawn with the target palette
function restyle() {
  const [c, p, d] = palette.targetHexes();
  const Pal = { c, p, d };
  const cur = PALETTES[palette.index];
  DIMENSIONS[1].value = cur.colors.map((x, k) => (k ? x.name.toLowerCase() : x.name)).join(' · ');
  mojo.restyle(Pal); card.restyle(Pal);
  gallery.restyle(Pal); city.restyle(Pal); apps.restyle(Pal);
  drops.restyle(cur);
  consts.restyleValues(DIMENSIONS);
  rebuildWarmEnv();
  buildDims();
}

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
function setFov(f) {
  const fov = camera.aspect < 1 ? Math.min(80, f * 1.35) : f;
  if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
const pxScale = () => pipeline.h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));

async function loadFonts() {
  if (!document.fonts) return;
  const want = ['400 64px "Pacifico"', '600 32px "Golos Text"', '500 32px "Golos Text"', '700 32px "Golos Text"'];
  await Promise.race([Promise.all(want.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
}

async function init() {
  setProgress(0.05, 'Opening the void…');
  await loadFonts();
  await nextFrame();
  sky = new Sky(); scene.add(sky.mesh);
  particles = new Particles(params.has('lite') ? 3000 : 7000); scene.add(particles.points);
  setProgress(0.2, 'Scattering shapes…');
  await nextFrame();
  shapes = new Shapes(SLIDES.flatMap((x) => [x.pos, ...(x.via || [])]).filter((p) => Math.hypot(p[0], p[2]) < 30).map((p) => new THREE.Vector3(...p))); scene.add(shapes.group);
  consts = new Constellations(); scene.add(consts.group);
  ribbons = new Ribbons(); scene.add(ribbons.group);
  orbit = new Orbit(); scene.add(orbit.group);
  drops = new ColorDrops(); scene.add(drops.group);
  setProgress(0.4, 'Waking up Mojo…');
  await nextFrame();
  mojo = new Mojo(); scene.add(mojo.group);
  card = new MojoCard(DIMENSIONS); scene.add(card.group);
  setProgress(0.55, 'Hanging the posters…');
  await nextFrame();
  gallery = new Gallery(); scene.add(gallery.group);
  city = new City(); scene.add(city.group);
  apps = new Apps(); scene.add(apps.group);

  hemi = new THREE.HemisphereLight(0xb5bac3, 0x5a5f68, 0.9);
  key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 160 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 3;
  const fill = new THREE.DirectionalLight(0xffffff, 0.35); fill.position.set(-30, 10, -20);
  scene.add(hemi, key, key.target, fill);

  envNeutral = buildEnvironment(renderer, {
    top: new THREE.Color(0.55, 0.57, 0.6), mid: new THREE.Color(0.42, 0.43, 0.45), bottom: new THREE.Color(0.12, 0.12, 0.13),
    key: new THREE.Color(1.6, 1.65, 1.75), rim: new THREE.Color(0.8, 0.82, 0.86),
  });
  setProgress(0.7, 'Mixing the colors…');
  await nextFrame();
  restyle();

  pipeline = new Pipeline(renderer, { scene, camera });
  resize();
  director = new GlideDirector(camera, SLIDES);
  controls = new OrbitControls(camera, canvas);
  controls.enabled = false; controls.enableDamping = true; controls.dampingFactor = 0.08;

  const startSlide = params.has('slide') ? clamp(+params.get('slide') - 1, 0, SLIDES.length - 1) : 0;
  current = startSlide;
  director.placeAt(startSlide);
  actT = startSlide === 0 ? 0 : Infinity; actD = 3;
  if (params.has('noui')) document.body.classList.add('noui');
  // settle the slow values for the start slide
  plan(current, actT, actD, P);
  copyPlan(1);

  setProgress(0.85, 'Compiling shaders…');
  await nextFrame();
  const hidden = [];
  scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn(e); }
  hidden.forEach((o) => { o.visible = false; });
  setProgress(0.95, 'Warming up…');
  for (let k = 0; k < 3; k++) { frame(0.016); await nextFrame(); }
  pipeline.fade = 0;
  setProgress(1, 'Ready');
  buildProgress();
  director.onArrive = (i) => {
    if (mode !== 'present') return;
    // a press made during the glide is played now
    const j = current + pendingNav;
    pendingNav = 0;
    if (j !== current && j >= 0 && j < SLIDES.length) { go(j); return; }
    showPanel(i);
  };
  mode = 'present';
  last = performance.now();
  requestAnimationFrame(loop);
  setTimeout(() => $('loader').classList.add('done'), 300);
  setTimeout(() => { if (mode === 'present' && !director.moving) showPanel(current); }, 1400);
  setTimeout(() => hintEl.classList.add('hidden'), 12000);
  if (params.has('auto')) setAuto(true);
}

// ---------------- presentation UI ----------------
function buildProgress() {
  const p = $('progress');
  p.innerHTML = '';
  SLIDES.forEach((s, i) => {
    const b = document.createElement('button');
    b.title = `${i + 1}. ${s.title.replace(/<[^>]+>/g, '')}`;
    b.addEventListener('click', (e) => { e.stopPropagation(); audio.start(); if (mode === 'present' && !director.moving && i !== current) { stopAuto(); go(i); } });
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
function buildDims() {
  dimsEl.innerHTML = '<div class="dims-title">Your style · 6 dimensions</div>' + DIMENSIONS.map((d, k) => `
    <div class="dim" style="--d:${0.25 + k * 0.12}s">
      <span class="dim-name">${d.name}</span>
      <span class="dim-val">${d.value}</span>
      <span class="status ${d.status}">${d.status === 'confirmed' ? '✓ Confirmed' : '☆ Suggested'}</span>
    </div>`).join('');
}
let typeTimer = 0;
function showPanel(i) {
  renderSlide(slideEl, SLIDES[i], i, SLIDES.length);
  void slideEl.offsetWidth;
  slideEl.classList.add('visible');
  dimsEl.classList.toggle('visible', SLIDES[i].act === 'type');
  const tl = slideEl.querySelector('.type-line');
  clearInterval(typeTimer);
  if (tl) {
    const text = tl.dataset.text; let n = 0;
    tl.textContent = '';
    setTimeout(() => {
      clearInterval(typeTimer);
      typeTimer = setInterval(() => { n++; tl.textContent = text.slice(0, n); if (n >= text.length) clearInterval(typeTimer); }, 55);
    }, 700);
  }
  const qr = slideEl.querySelector('#qr');
  if (qr) drawQR(qr, 'https://adobe.brightidea.com/D66614');
}
function hidePanel() { slideEl.classList.remove('visible'); dimsEl.classList.remove('visible'); }

function drawQR(cv, url) {
  const g = cv.getContext('2d');
  const W = cv.width;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, W);
  if (typeof window.qrcode !== 'function') {
    g.fillStyle = '#333'; g.font = '600 14px sans-serif'; g.textAlign = 'center';
    g.fillText('adobe.brightidea.com', W / 2, W / 2 - 8); g.fillText('/D66614', W / 2, W / 2 + 12);
    return;
  }
  const qr = window.qrcode(0, 'M');
  qr.addData(url); qr.make();
  const n = qr.getModuleCount(), quiet = 2, cell = W / (n + quiet * 2);
  g.fillStyle = palette.hex(2);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (qr.isDark(r, c)) g.fillRect(Math.floor((c + quiet) * cell), Math.floor((r + quiet) * cell), Math.ceil(cell), Math.ceil(cell));
  }
}

function go(j) {
  j = clamp(j, 0, SLIDES.length - 1);
  if (j === current && !director.moving) return;
  pendingNav = 0;
  hidePanel();
  const forward = j === current + 1;
  director.goTo(j, { direct: Math.abs(j - current) !== 1 });
  actD = director.lastDuration;
  actT = forward ? 0 : Infinity;
  prevActT = actT;
  mojoReturn = !forward;
  current = j;
  sinceArrival = 0; autoFrom = 0;
  hintEl.classList.add('hidden');
  updateProgress();
  audio.whoosh();
}
// A press during a glide is not lost (a presenter's click would seem dead for the 3-7 s of a glide): it is kept as
// one step (next then back cancel out) and played when the camera arrives.
let pendingNav = 0;
const next = () => {
  if (director.moving) { pendingNav = clamp(pendingNav + 1, -1, 1); return; }
  if (current < SLIDES.length - 1) go(current + 1);
};
const prev = () => {
  if (director.moving) { pendingNav = clamp(pendingNav - 1, -1, 1); return; }
  if (current > 0) go(current - 1);
};
// "back" twice in a row (keyboard, presenter, wheel or swipe) returns to the first slide
let lastBack = -1e9;
function back() {
  const now = performance.now();
  if (now - lastBack < 450) { lastBack = -1e9; pendingNav = 0; if (current !== 0) go(0); return; }
  lastBack = now;
  prev();
}
function replay() { if (mode !== 'present' || director.moving) return; actT = 0; prevActT = 0; sinceArrival = -actD; autoFrom = 0; toast('Replay'); }

// ---------------- auto mode: the slides play by themselves ----------------
// A slide stays until its act is over plus a beat to take it in (at least long enough to read it). On the last one
// "Restart in another style" is pressed five times, 3 s apart, then it all starts over in the original style.
// Any navigation key, Esc, the wheel, a click or a swipe stops it. While it runs, a badge in the HUD says so (a live
// dot, what comes next, a bar filling up until then) and the button is lit.
const AUTO_MIN = 6, AUTO_BEAT = 2.5, AUTO_GRACE = 2.5, AUTO_RESTYLES = 5, AUTO_RESTYLE_GAP = 3;
let autoOn = false, autoFrom = 0, sinceArrival = 0, autoText = '', autoOffTimer = 0;
const lastSlide = () => current === SLIDES.length - 1;
// [from, due] in "time since arriving": when the countdown started and when to move on
function autoWindow() {
  if (lastSlide()) return [autoFrom, autoFrom + (AUTO_RESTYLES + 1) * AUTO_RESTYLE_GAP];
  const dwell = Math.max(AUTO_MIN, (Number.isFinite(actT) ? ACT_AFTER[current] : 0) + AUTO_BEAT);
  return autoFrom + AUTO_GRACE > dwell ? [autoFrom, autoFrom + AUTO_GRACE] : [0, dwell];   // switched on late: a short beat
}
function showAuto(p, text) {
  const v = p.toFixed(3);
  autoBtn.style.setProperty('--auto', v);
  autoBadge.style.setProperty('--auto', v);
  if (text !== autoText) { autoText = text; autoState.textContent = text; }
}
function setAuto(on) {
  if (on && mode === 'explore') exitExplore();
  autoOn = on;
  autoFrom = sinceArrival;
  pendingNav = 0;
  autoBtn.classList.toggle('on', on);
  autoBtn.setAttribute('aria-pressed', String(on));
  clearTimeout(autoOffTimer);
  autoBadge.classList.toggle('off', !on);
  autoBadge.classList.add('show');
  showAuto(0, on ? 'on' : 'off');
  if (on) hintEl.classList.add('hidden');
  else autoOffTimer = setTimeout(() => autoBadge.classList.remove('show'), 1800);
}
function toggleAuto() { setAuto(!autoOn); }
function stopAuto() { if (!autoOn) return false; setAuto(false); return true; }
// a press by hand ends the auto mode; if Auto was in the middle of a glide, that is all it does (the glide goes on to
// the slide it was heading to, and there the presenter has the slides), otherwise it also does what it says
function takeOver(fn) { if (stopAuto() && director.moving) return; fn(); }
function pressRestyle() {
  const b = slideEl.querySelector('#btn-restyle');
  if (b) { b.classList.add('pressed'); setTimeout(() => b.classList.remove('pressed'), 200); }
  restartStyle(false);
}
function autoStep(dt) {
  if (mode !== 'present') return;
  if (director.moving) { if (autoOn) showAuto(0, 'playing'); return; }
  const before = sinceArrival;
  sinceArrival += dt;
  if (!autoOn) return;
  const last = lastSlide();
  if (last) for (let k = 1; k <= AUTO_RESTYLES; k++) {
    const at = autoFrom + k * AUTO_RESTYLE_GAP;
    if (before < at && sinceArrival >= at) pressRestyle();
  }
  const [from, due] = autoWindow();
  let text = `next slide · ${Math.max(1, Math.ceil(due - sinceArrival))} s`;
  if (last) {
    const k = Math.max(1, Math.floor((sinceArrival - autoFrom) / AUTO_RESTYLE_GAP) + 1);
    const at = autoFrom + k * AUTO_RESTYLE_GAP;
    text = k <= AUTO_RESTYLES ? `new style ${k}/${AUTO_RESTYLES} · ${Math.max(1, Math.ceil(at - sinceArrival))} s`
      : `back to the start · ${Math.max(1, Math.ceil(due - sinceArrival))} s`;
  }
  showAuto(clamp((sinceArrival - from) / (due - from), 0, 1), text);
  if (sinceArrival < due) return;
  if (!last) { go(current + 1); return; }
  if (palette.index !== 0) { palette.setIndex(0); restyle(); }   // the story's own style again (the world is grey there)
  go(0);
}

function enterExplore() {
  if (mode !== 'present') return;
  if (director.moving) director.stop();
  pendingNav = 0;
  mode = 'explore';
  hidePanel();
  hud.classList.add('hidden');
  hintEl.classList.add('hidden');
  exploreHud.classList.add('visible');
  $('back-slide').textContent = current + 1;
  controls.target.set(...SLIDES[current].look);
  controls.enabled = true;
  controls.update();
}
function exitExplore() {
  if (mode !== 'explore') return;
  controls.enabled = false;
  mode = 'present';
  exploreHud.classList.remove('visible');
  hud.classList.remove('hidden');
  director.index = current;
  director.syncFromCamera();
  director.goTo(current, { direct: true });
}

// fromUser: a click or a key (it may start the audio); the auto mode presses it on the last slide too
function restartStyle(fromUser = true) {
  if (fromUser) audio.start();
  palette.setIndex((palette.index + 1) % PALETTES.length);
  restyle();
  audio.pop(1);
  flash = 1;
  const qr = slideEl.querySelector('#qr');
  if (qr) setTimeout(() => drawQR(qr, 'https://adobe.brightidea.com/D66614'), 50);
  toast(PALETTES[palette.index].colors.map((c) => c.name).join(' · '));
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
function cycleQuality() {
  qi = (qi + 1) % QUALITY.length;
  resize();
  toast(`Quality: ${QUALITY[qi].name}`);
}

// Presenter remotes (Norwii and the like) send ←/→ by default, PageUp/PageDown or ↑/↓ in their other modes, or
// mouse-wheel steps (below). `key` rather than `code`, so keypad arrows count too. ?keys shows what arrives.
const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'MediaTrackNext']);
const PREV_KEYS = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'MediaTrackPrevious']);
function navOf(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  if (NEXT_KEYS.has(e.key) || e.code === 'KeyN') return next;
  if (PREV_KEYS.has(e.key) || e.code === 'KeyP') return back;
  return null;
}
window.addEventListener('keydown', (e) => {
  if (params.has('keys')) toast(`${e.key} · ${e.code}`);
  if (mode === 'loading') return;
  // F5 / Shift+F5 is a presenter's "start the slide show" (a long press): never reload the page
  if (e.key === 'F5') { e.preventDefault(); exitExplore(); return; }
  if (e.code !== 'Escape') audio.start();
  if (e.code === 'KeyM') return toggleSound();
  if (e.code === 'KeyF') return toggleFullscreen();
  if (e.code === 'KeyQ') return cycleQuality();
  if (e.code === 'KeyS') return restartStyle();
  if (e.code === 'KeyA' && !e.metaKey && !e.ctrlKey) return toggleAuto();
  const nav = navOf(e);
  if (mode === 'present') {
    if (nav) { e.preventDefault(); if (!e.repeat) takeOver(nav); return; }
    // taking over by hand (Esc, Home/End, like any page key) ends the auto mode
    if (['Escape', 'Home', 'End'].includes(e.code)) stopAuto();
    switch (e.code) {
      case 'Home': go(0); break;
      case 'End': go(SLIDES.length - 1); break;
      case 'KeyR': replay(); break;
      case 'Escape': e.preventDefault(); enterExplore(); break;
      case 'KeyH': document.body.classList.toggle('noui'); break;
      default: break;
    }
  } else if (mode === 'explore') {
    // a presenter can't orbit (and its "end show" sends Esc): any of its keys brings the presentation back
    if (nav || e.code === 'Escape') { e.preventDefault(); exitExplore(); }
  }
});
// presenters in "scroll wheel" mode, a mouse wheel or a trackpad swipe: one slide per gesture
let wheelSum = 0, wheelDone = false, wheelTimer = 0;
window.addEventListener('wheel', (e) => {
  if (params.has('keys')) toast(`wheel ${Math.round(e.deltaY)} · mode ${e.deltaMode}`);
  if (mode !== 'present' || e.ctrlKey) return;
  e.preventDefault();
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(() => { wheelSum = 0; wheelDone = false; }, 120);
  if (wheelDone) return;
  const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  wheelSum += d * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
  if (Math.abs(wheelSum) >= 30) { wheelDone = true; takeOver(wheelSum > 0 ? next : back); }
}, { passive: false });
canvas.addEventListener('click', (e) => {
  if (mode === 'present' && e.pointerType !== 'touch') { audio.start(); takeOver(next); }
});
document.addEventListener('click', (e) => {
  if (e.target.closest && e.target.closest('#btn-restyle')) { e.stopPropagation(); restartStyle(); }
});
autoBtn.addEventListener('click', (e) => { e.stopPropagation(); audio.start(); toggleAuto(); });
$('btn-explore').addEventListener('click', (e) => { e.stopPropagation(); audio.start(); stopAuto(); enterExplore(); });
$('btn-back').addEventListener('click', (e) => { e.stopPropagation(); exitExplore(); });
$('btn-sound').addEventListener('click', (e) => { e.stopPropagation(); toggleSound(); });
$('btn-fs').addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
$('btn-quality').addEventListener('click', (e) => { e.stopPropagation(); cycleQuality(); });
let touch0 = null;
canvas.addEventListener('touchstart', (e) => { const t = e.touches[0]; touch0 = { x: t.clientX, time: performance.now() }; }, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touch0) return;
  if (mode === 'present' && e.changedTouches.length) {
    const dx = e.changedTouches[0].clientX - touch0.x;
    if (Math.abs(dx) > 50 && performance.now() - touch0.time < 600) { audio.start(); takeOver(dx < 0 ? next : back); }
  }
  touch0 = null;
}, { passive: true });
window.addEventListener('resize', () => { if (pipeline) { resize(); setFov(director.fov); } });

// ---------------- the world, every frame ----------------
const SLOW = ['warm', 'bounce', 'color', 'gloss', 'air', 'letters', 'orbit', 'core'];
function copyPlan(k) {
  for (const f of SLOW) S[f] = lerp(S[f], P[f], k);
  for (const a of ['lit', 'asmF', 'asmP']) for (let i = 0; i < 6; i++) S[a][i] = lerp(S[a][i], P[a][i], k);
}
function easeState(dt) {
  for (const f of SLOW) S[f] = damp(S[f], P[f], f === 'color' ? 3.5 : 2.6, dt);
  for (let i = 0; i < 6; i++) {
    S.lit[i] = damp(S.lit[i], P.lit[i], 3, dt);
    S.asmF[i] = damp(S.asmF[i], P.asmF[i], 7, dt);
    S.asmP[i] = damp(S.asmP[i], P.asmP[i], 9, dt);
  }
}

let flash = 0, cssFrame = 0;
const partTargets = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3());
const keyDir = new THREE.Vector3(0.45, 0.85, 0.55).normalize();
const focusS = STAGE.clone();

function fire(ev) {
  const [, name, arg] = ev;
  if (name === 'pop') audio.pop(0.9);
  else if (name === 'note') audio.marimba(arg);
  else if (name === 'whoosh') audio.whoosh();
  else if (name === 'bonk') audio.bonk();
  else if (name === 'warm') audio.note(659.25, 0, 0.1);
}

function frame(dt) {
  if (Number.isFinite(actT)) actT += dt;
  plan(current, actT, actD, P, director.moving);
  if (Number.isFinite(actT)) for (const ev of P.events) if (ev[0] > prevActT && ev[0] <= actT) fire(ev);
  prevActT = actT;
  easeState(dt);
  palette.update(dt, S.color);
  const C = palette;
  skyColors(C);
  sky.mesh.position.copy(camera.position);
  sky.uniforms.uTime.value = time;

  // shadows follow the place we are looking at
  focusS.lerp(P.focus, 1 - Math.exp(-dt * 3));
  if (focusS.distanceTo(P.focus) > 40) focusS.copy(P.focus);
  key.position.copy(focusS).addScaledVector(keyDir, 70);
  key.target.position.copy(focusS);
  key.target.updateMatrixWorld();

  const px = pxScale();
  const pu = particles.uniforms;
  pu.uTime.value = time; pu.uBounce.value = S.bounce; pu.uPx.value = px; pu.uFog.value = scene.fog.density * 0.8;
  pu.uC0.value.copy(C.cream); pu.uC1.value.copy(C.pink); pu.uC2.value.copy(C.light); pu.uC3.value.copy(C.rose);
  pu.uGain.value = 0.55 + 0.35 * S.color;

  shapes.update(time, S, C);
  for (let k = 0; k < 6; k++) partTargets[k].copy(mojo.parts[k].userData.home).multiplyScalar(MOJO_STAGE_SCALE).add(STAGE);
  consts.update(time, S, C, px, scene.fog.density, partTargets, camera);
  ribbons.update(time, S, C, P.orbitScale);
  orbit.update(time, S, C, P.orbitScale);
  drops.update(time, P.drops, palette.pal, px, camera);

  // Mojo
  const m = P.mojo;
  const rate = mojoReturn ? 2.4 : 40;
  mojoS.pos.x = damp(mojoS.pos.x, m.pos.x, rate, dt); mojoS.pos.y = damp(mojoS.pos.y, m.pos.y, rate, dt); mojoS.pos.z = damp(mojoS.pos.z, m.pos.z, rate, dt);
  if (mojoReturn && mojoS.pos.distanceTo(m.pos) < 0.05) mojoReturn = false;
  const sTarget = m.scale * m.vis;
  mojoS.scale = damp(mojoS.scale, sTarget, mojoReturn ? 3 : 40, dt);
  let dr = (m.rotY - mojoS.rotY) % (Math.PI * 2); if (dr > Math.PI) dr -= Math.PI * 2; if (dr < -Math.PI) dr += Math.PI * 2;
  mojoS.rotY += dr * (1 - Math.exp(-dt * 7));
  mojoS.walk = damp(mojoS.walk, m.walk, 6, dt);
  mojo.group.position.copy(mojoS.pos);
  mojo.group.scale.setScalar(Math.max(1e-4, mojoS.scale));
  mojo.group.rotation.y = mojoS.rotY + Math.sin(time * 0.6) * 0.06;
  mojo.group.visible = mojoS.scale > 0.002 && S.asmP.some((v) => v > 0.001);
  mojo.pop = S.asmP;
  mojo.walk = mojoS.walk;
  mojo.squash.copy(m.squash);
  mojo.tilt = m.tilt;
  mojo.core = S.core;
  mojo.setColors(C);
  mojo.update(dt, time);

  // the Mojo card
  const c = P.card;
  card.group.visible = c.visible && c.scale > 0.01;
  if (card.group.visible) {
    card.group.position.copy(c.pos);
    card.group.position.y += Math.sin(time * 2) * 0.05;
    card.group.scale.setScalar(Math.max(1e-4, c.scale));
    if (c.faceCam) card.group.lookAt(camera.position);
    else if (c.look.distanceToSquared(c.pos) > 1e-6) card.group.lookAt(c.look);
    card.setColors(C);
  }

  gallery.update(P.gallery, C);
  city.update(P.city, C);
  apps.update(P.apps, time, C);

  // a flash for the bursts
  flash = Math.max(0, flash - dt * 2.5);
  const f = Math.max(drops.light.intensity / 220, flash);
  pipeline.flash.copy(C.pink).multiplyScalar(0.18 * f);
  pipeline.exposure = 1.08;

  // the page itself takes the style
  if (++cssFrame % 4 === 0) {
    const st = document.documentElement.style;
    st.setProperty('--cream', '#' + C.cream.getHexString());
    st.setProperty('--pink', '#' + C.pink.getHexString());
    st.setProperty('--dark', '#' + C.dark.getHexString());
  }
  if (audio.ctx) audio.update(S.warm, S.color);
  pipeline.render(time);
}

let last = performance.now();
let frameAvg = 16, perfTimer = 0, perfChecks = 0;
function loop(now) {
  requestAnimationFrame(loop);
  let dt = (now - last) / 1000;
  last = now;
  dt = Math.min(Math.max(dt, 0), 0.05);
  time += dt;
  if (mode === 'present') {
    director.update(dt, time);
    setFov(director.fov);
    if (director.moving) updateProgress();
    autoStep(dt);
  } else if (mode === 'explore') {
    controls.update();
    setFov(50);
  }
  intro = Math.min(1, intro + dt * 0.6);
  pipeline.fade = intro;
  frame(dt);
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

window.__mojo = {
  get scene() { return scene; }, get camera() { return camera; }, get S() { return S; }, get P() { return P; },
  go: (i) => go(i), restartStyle, replay,
};
