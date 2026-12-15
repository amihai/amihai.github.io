import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Pipeline } from './pipeline.js';
import { GlideDirector } from './presentation.js';
import { Studio } from './studio.js';
import { Watch, EDITIONS } from './watch.js';
import { SLIDES } from './slides.js';
import { clamp, lerp, damp, smoothstep, easeOutBack } from './util.js';

const $ = (id) => document.getElementById(id);
const canvas = $('gl');
const setProgress = (p, msg) => { $('loader-fill').style.width = `${Math.round(p * 100)}%`; if (msg) $('loader-status').textContent = msg; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
let toastTimer = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1600); }

const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false, preserveDrawingBuffer: params.has('capture') });
if (!renderer.capabilities.isWebGL2) { $('loader-status').textContent = 'This presentation needs WebGL2.'; throw new Error('WebGL2 required'); }
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 1200);
const QUALITY = [
  { name: 'High quality', short: 'HQ', dpr: Math.min(devicePixelRatio, 2), samples: 4 },
  { name: 'Balanced', short: 'MQ', dpr: Math.min(devicePixelRatio, 1.4), samples: 4 },
  { name: 'Fast', short: 'LQ', dpr: Math.min(devicePixelRatio, 1.0), samples: 2 },
];
let qi = params.has('q') ? clamp(+params.get('q'), 0, 2) : devicePixelRatio > 1.4 ? 1 : 0;

let studio, watch, others, pipeline, director, controls;
let mode = 'loading', current = 0, time = 0, intro = 0, actA = 0, envMix = 1;

// ---------------- the slow state of the set ----------------
const NUM = ['envI', 'envSpin', 'key', 'rim', 'caustic', 'rays', 'floor', 'bubbles', 'dust', 'exposure', 'lume', 'explode', 'aperture', 'editions', 'balance', 'aside'];
const S = { aside: 0, envI: 1, envSpin: 0.05, key: 3, rim: 5, caustic: 0, rays: 0, floor: 0, bubbles: 0, dust: 0.6, exposure: 1, lume: 0, explode: 0, aperture: 3, editions: 0, balance: 1,
  top: new THREE.Color('#16181c'), bot: new THREE.Color('#040405'), glow: new THREE.Color('#2b2f36'), focus: new THREE.Vector3(), rot: new THREE.Vector3(), env: 'studio', envRot: 0 };
const T = { ...S, top: new THREE.Color(), bot: new THREE.Color(), glow: new THREE.Color(), focus: new THREE.Vector3(), rot: new THREE.Vector3() };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function targetsFor(i, a) {
  const st = SLIDES[i].state;
  for (const k of NUM) T[k] = st[k] ?? (k === 'balance' ? 1 : k === 'editions' || k === 'aside' ? 0 : S[k]);
  T.top.set(st.top); T.bot.set(st.bot); T.glow.set(st.glow);
  T.focus.set(...st.focus);
  T.env = st.env;
  const sway = st.sway || 0;
  T.rot.set(st.rot[0] + Math.sin(time * 0.21) * sway * 0.25, st.rot[1] + Math.sin(time * 0.3) * sway + (st.spin ? time * st.spin : 0), st.rot[2]);
  // the dial: the lights go out, the lume wakes up
  if (SLIDES[i].id === 'dial') {
    const l = Number.isFinite(a) ? smoothstep(4.5, 7.0, a) : 1;
    T.lume = l; T.key *= 1 - l; T.rim *= 1 - l * 0.9; T.envI = lerp(T.envI, 0.035, l); T.dust = 0;
    T.top.lerp(new THREE.Color('#040506'), l); T.glow.lerp(new THREE.Color('#06221c'), l); T.exposure = lerp(T.exposure, 1.25, l);
  }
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
function setFov(f) { const fov = camera.aspect < 1 ? Math.min(70, f * 1.45) : f; if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); } }

async function loadFonts() {
  if (!document.fonts) return;
  await Promise.race([Promise.all(['600 64px "Inter"', '500 64px "Inter"', '400 64px "Inter"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
}

async function init() {
  setProgress(0.05, 'Setting up the studio…');
  await loadFonts();
  await nextFrame();
  studio = new Studio(renderer, scene);
  setProgress(0.3, 'Machining the case…');
  await nextFrame();
  watch = new Watch('glacier');
  scene.add(watch.group);
  setProgress(0.55, 'Assembling the movement…');
  await nextFrame();
  others = [new Watch('obsidian'), new Watch('forest')];
  others.forEach((w, k) => { w.group.position.x = k ? 9 : -9; w.group.scale.setScalar(1e-4); w.group.visible = false; scene.add(w.group); w.handsTime += 47 + k * 13; });
  pipeline = new Pipeline(renderer, { scene, camera });
  pipeline.motion = 0; pipeline.grain = 0.009; pipeline.bloomStrength = 0.055;
  resize();
  director = new GlideDirector(camera, SLIDES);
  controls = new OrbitControls(camera, canvas);
  controls.enabled = false; controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 3; controls.maxDistance = 60;

  const start = params.has('slide') ? clamp(+params.get('slide') - 1, 0, SLIDES.length - 1) : 0;
  current = start;
  director.placeAt(start);
  actA = 0;
  targetsFor(current, Infinity);
  for (const k of NUM) S[k] = T[k];
  S.top.copy(T.top); S.bot.copy(T.bot); S.glow.copy(T.glow); S.focus.copy(T.focus); S.rot.copy(T.rot); S.env = T.env;
  buildProgress();
  renderPanel(current);

  setProgress(0.85, 'Polishing…');
  await nextFrame();
  const hidden = [];
  scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  others.forEach((w) => w.group.scale.setScalar(1));
  try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn(e); }
  others.forEach((w) => w.group.scale.setScalar(1e-4));
  hidden.forEach((o) => { o.visible = false; });
  for (let k = 0; k < 2; k++) { frame(0.016); await nextFrame(); }
  setProgress(1, 'Ready');
  director.onArrive = () => { $('panel').classList.add('arrived'); };
  mode = 'present';
  last = performance.now();
  requestAnimationFrame(loop);
  setTimeout(() => $('loader').classList.add('done'), 250);
  setTimeout(() => { $('panel').classList.add('visible', 'arrived'); }, 900);
}

// ---------------- the panel and the callouts ----------------
function renderPanel(i) {
  const s = SLIDES[i];
  const p = $('panel');
  p.className = 'panel ' + s.layout;
  let html = `<div class="kicker">${s.kicker}</div><h1>${s.title}</h1>`;
  if (s.sub) html += `<p class="sub">${s.sub}</p>`;
  html += `<p class="body">${s.body}</p>`;
  if (s.after) html += `<p class="after" id="after">${s.after.text}</p>`;
  if (s.specs) html += `<dl class="specs">${s.specs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  if (s.note) html += `<p class="note">${s.note}</p>`;
  if (s.buttons) html += `<div class="buttons">${s.buttons.map(([t, c]) => `<a href="#" class="cta ${c}" onclick="return false">${t}</a>`).join('')}</div><p class="fine">AEVUM is a fictional brand, created for this presentation.</p>`;
  p.innerHTML = html;
  $('folio').innerHTML = `<b>${String(i + 1).padStart(2, '0')}</b> / ${String(SLIDES.length).padStart(2, '0')}`;
  // callouts
  const c = $('callouts');
  c.innerHTML = '';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'lines');
  c.appendChild(svg);
  const list = s.callouts || [];
  calloutEls = list.map(([anchor, text, side], k) => {
    const d = document.createElement('div');
    d.className = 'callout ' + side;
    d.style.setProperty('--d', `${0.4 + k * 0.18}s`);
    d.innerHTML = `<span class="dot"></span><span class="t">${text}</span>`;
    c.appendChild(d);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.style.setProperty('--d', `${0.4 + k * 0.18}s`);
    svg.appendChild(line);
    return { anchor, side, d, line, k };
  });
  // edition labels
  const e = $('editions');
  e.innerHTML = '';
  editionEls = s.id === 'editions' ? [['obsidian', -9], ['glacier', 0], ['forest', 9]].map(([key, x], k) => {
    const E = EDITIONS[key];
    const d = document.createElement('div');
    d.className = 'ed';
    d.style.setProperty('--d', `${0.6 + k * 0.2}s`);
    const metal = { titanium: 'Grade 5 titanium', steel: '316L steel', bronze: 'CuSn8 bronze' }[E.metal];
    d.innerHTML = `<b>${E.name}</b><span>${metal}</span><i style="--c:${E.dial}"></i>`;
    e.appendChild(d);
    return { d, x };
  }) : [];
}
let calloutEls = [], editionEls = [];
const V = new THREE.Vector3();
function toScreen(v) {
  V.copy(v).project(camera);
  return { x: (V.x * 0.5 + 0.5) * innerWidth, y: (-V.y * 0.5 + 0.5) * innerHeight, front: V.z < 1 };
}
function updateOverlays() {
  const vis = $('panel').classList.contains('arrived') && mode === 'present';
  calloutEls.forEach((c) => {
    const p = toScreen(watch.anchorWorld(c.anchor, new THREE.Vector3()));
    const dx = c.side === 'left' ? -1 : 1;
    const lx = p.x + dx * (110 + (c.k % 2) * 40), ly = p.y - 34 - (c.k % 3) * 6;
    c.d.style.transform = `translate(${lx}px, ${ly}px)`;
    c.line.setAttribute('x1', p.x); c.line.setAttribute('y1', p.y); c.line.setAttribute('x2', lx); c.line.setAttribute('y2', ly + 12);
    c.d.classList.toggle('on', vis && S.explode > 0.9);
    c.line.classList.toggle('on', vis && S.explode > 0.9);
  });
  editionEls.forEach((e) => {
    const p = toScreen(V.set(e.x, -4.9, 0));
    e.d.style.transform = `translate(${p.x}px, ${p.y}px) translateX(-50%)`;
    e.d.classList.toggle('on', vis);
  });
  const after = $('after');
  if (after && SLIDES[current].after) after.classList.toggle('on', !Number.isFinite(actA) || actA > SLIDES[current].after.at);
}

// ---------------- navigation ----------------
function buildProgress() {
  const p = $('progress');
  p.innerHTML = '';
  SLIDES.forEach((s, i) => {
    const b = document.createElement('button');
    b.title = s.kicker;
    b.addEventListener('click', (e) => { e.stopPropagation(); if (mode === 'present' && !director.moving && i !== current) go(i); });
    p.appendChild(b);
  });
  updateProgress();
}
function updateProgress() {
  const bs = $('progress').children;
  for (let i = 0; i < bs.length; i++) { bs[i].classList.toggle('done', i < current); bs[i].classList.toggle('active', i === current); }
}
function go(j) {
  j = clamp(j, 0, SLIDES.length - 1);
  if (j === current) return;
  const forward = j === current + 1;
  const p = $('panel');
  p.classList.remove('visible', 'arrived');
  director.goTo(j, { direct: Math.abs(j - current) !== 1 });
  const D = director.lastDuration;
  current = j;
  actA = forward ? -D : Infinity;
  updateProgress();
  setTimeout(() => { renderPanel(j); void p.offsetWidth; p.classList.add('visible'); }, Math.min(900, D * 400));
}
const next = () => { if (mode === 'present' && !director.moving && current < SLIDES.length - 1) go(current + 1); };
const prev = () => { if (mode === 'present' && !director.moving && current > 0) go(current - 1); };

function enterExplore() {
  if (mode !== 'present') return;
  director.stop();
  mode = 'explore';
  document.body.classList.add('exploring');
  controls.target.set(...SLIDES[current].look);
  controls.enabled = true; controls.update();
}
function exitExplore() {
  if (mode !== 'explore') return;
  controls.enabled = false;
  mode = 'present';
  document.body.classList.remove('exploring');
  director.index = current;
  director.syncFromCamera();
  director.glide(camera.position.clone(), [], director.viewOf(current), 1.8, 0, { arrive: false });
}
function toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.(); }
function cycleQuality() { qi = (qi + 1) % QUALITY.length; resize(); toast(`Quality: ${QUALITY[qi].name}`); }

window.addEventListener('keydown', (e) => {
  if (mode === 'loading') return;
  if (e.code === 'KeyF') return toggleFullscreen();
  if (e.code === 'KeyQ') return cycleQuality();
  if (mode === 'present') {
    switch (e.code) {
      case 'ArrowRight': case 'Space': case 'PageDown': case 'Enter': e.preventDefault(); next(); break;
      case 'ArrowLeft': case 'PageUp': case 'Backspace': e.preventDefault(); prev(); break;
      case 'Home': go(0); break;
      case 'End': go(SLIDES.length - 1); break;
      case 'Escape': e.preventDefault(); enterExplore(); break;
      case 'KeyH': document.body.classList.toggle('noui'); break;
      default: break;
    }
  } else if (mode === 'explore' && ['Escape', 'KeyP', 'Enter'].includes(e.code)) { e.preventDefault(); exitExplore(); }
});
canvas.addEventListener('click', () => { if (mode === 'present') next(); });
$('btn-explore').addEventListener('click', (e) => { e.stopPropagation(); mode === 'explore' ? exitExplore() : enterExplore(); });
$('btn-fs').addEventListener('click', (e) => { e.stopPropagation(); toggleFullscreen(); });
$('btn-quality').addEventListener('click', (e) => { e.stopPropagation(); cycleQuality(); });
$('btn-prev').addEventListener('click', (e) => { e.stopPropagation(); prev(); });
$('btn-next').addEventListener('click', (e) => { e.stopPropagation(); next(); });
let touch0 = null;
canvas.addEventListener('touchstart', (e) => { const t = e.touches[0]; touch0 = { x: t.clientX, time: performance.now() }; }, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touch0 || mode !== 'present') return;
  const dx = e.changedTouches[0].clientX - touch0.x;
  if (Math.abs(dx) > 50 && performance.now() - touch0.time < 600) (dx < 0 ? next : prev)();
  touch0 = null;
}, { passive: true });
window.addEventListener('resize', () => { if (pipeline) { resize(); setFov(director.fov); } });

// ---------------- the frame ----------------
function frame(dt) {
  if (Number.isFinite(actA)) actA += dt;
  targetsFor(current, actA);
  for (const k of NUM) {
    const rate = k === 'explode' ? 1.7 : k === 'aperture' ? 3 : k === 'lume' ? 1.2 : k === 'editions' ? 2.2 : 2.4;
    S[k] = damp(S[k], T[k], rate, dt);
  }
  const kc = 1 - Math.exp(-dt * 2.2);
  S.top.lerp(T.top, kc); S.bot.lerp(T.bot, kc); S.glow.lerp(T.glow, kc);
  S.focus.lerp(T.focus, 1 - Math.exp(-dt * 3));
  for (const ax of ['x', 'y', 'z']) S.rot[ax] += wrap(T.rot[ax] - S.rot[ax]) * (1 - Math.exp(-dt * 2.0));
  // swap the HDR when its light is low
  envMix = damp(envMix, T.env === S.env ? 1 : 0, 3.5, dt);
  if (T.env !== S.env && envMix < 0.06) S.env = T.env;
  const envI = S.envI * envMix;
  S.envRot += dt * S.envSpin;
  studio.update(time, { env: S.env, envI, envRot: S.envRot, key: S.key, rim: S.rim, caustic: S.caustic, top: S.top, bot: S.bot, glow: S.glow, rays: S.rays, floor: S.floor, bubbles: S.bubbles, dust: S.dust }, V.set(0, 0, 0));
  studio.backdrop.position.copy(camera.position);
  studio.pU.uPx.value = pipeline.h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  // the watches
  watch.group.rotation.set(S.rot.x, S.rot.y, S.rot.z);
  watch.explode = S.explode;
  watch.aside = S.aside;
  watch.lume = S.lume;
  watch.balanceSpeed = S.balance;
  watch.update(dt, time);
  others.forEach((w, k) => {
    const e = clamp((S.editions - k * 0.15) / 0.85, 0, 1);
    w.group.visible = e > 0.002;
    w.group.scale.setScalar(Math.max(1e-4, easeOutBack(e, 1.3)));
    w.group.rotation.set(S.rot.x, S.rot.y + (k ? -0.12 : 0.12), S.rot.z);
    w.group.position.y = Math.sin(time * 0.5 + k * 2) * 0.12;
    if (w.group.visible) w.update(dt, time);
  });
  watch.group.position.y = S.editions * Math.sin(time * 0.5 + 1) * 0.12;
  // photography
  pipeline.exposure = S.exposure;
  pipeline.focus = camera.position.distanceTo(S.focus);
  pipeline.aperture = S.aperture;
  pipeline.fade = intro;
  scene.updateMatrixWorld();
  updateOverlays();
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
  if (mode === 'present') { director.update(dt, time); setFov(director.fov); if (director.moving) updateProgress(); }
  else if (mode === 'explore') { controls.update(); setFov(34); }
  intro = Math.min(1, intro + dt * 0.7);
  frame(dt);
  frameAvg = frameAvg * 0.95 + dt * 1000 * 0.05;
  perfTimer += dt;
  if (perfChecks < 2 && perfTimer > 5 && !params.has('q')) {
    perfTimer = 0; perfChecks++;
    if (frameAvg > 30 && qi < QUALITY.length - 1) { qi++; resize(); toast(`Quality: ${QUALITY[qi].name}`); }
  }
}

init().catch((e) => { console.error(e); $('loader-status').textContent = 'Error: ' + e.message; });
window.__product = { get scene() { return scene; }, get camera() { return camera; }, get S() { return S; }, go: (i) => go(i), get current() { return current; } };
