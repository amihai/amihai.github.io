import * as THREE from 'three';
import { Pipeline } from './pipeline.js';
import { Director } from './director.js';
import { WalkControls, OrbitExplore, FlyControls } from './explore.js';
import { Soundscape } from './audio.js';
import { drawChart, renderSlide, wordCount } from './panel.js';
import { clamp, damp } from './util.js';

// The presentation itself: one call, createDeck({ title, slides, build, ... }), gives every deck the same behaviour.
//   → ↓ Space Enter PageDown N   next            A          auto: the slides play by themselves
//   ← ↑ Backspace PageUp         previous        Esc        leave the slides and explore the 3D world
//   1-9 0 Home End               jump            P          back to the slides
//   R replay · F full screen · M sound · Q quality · H hide the text · [ ] move the sun while exploring
// URL: ?slide=N  ?auto  ?q=0|1|2  ?noui  ?keys (shows which keys a remote sends)
// Auto, Explore and Back are built in on purpose: a deck cannot forget them.

export const ENGINE_VERSION = '1.0.0';

// Budgets are in pixels per frame, not pixel ratios: a 4K monitor and a laptop then do the same amount of work.
// density scales whatever a world scatters (grass, trees, particles); it is read once, while the world is built.
const DESKTOP = [
  { id: 'high', label: 'HQ', name: 'High quality', px: 5.2e6, dpr: 2, samples: 4, ao: true, aoSamples: 14, refl: 0.5, shadow: 4096, shadowEvery: 1, density: 1 },
  { id: 'medium', label: 'MQ', name: 'Balanced', px: 2.6e6, dpr: 1.5, samples: 4, ao: true, aoSamples: 10, refl: 0.4, shadow: 3072, shadowEvery: 2, density: 0.65 },
  { id: 'low', label: 'LQ', name: 'Fast', px: 1.3e6, dpr: 1, samples: 2, ao: false, aoSamples: 8, refl: 0.35, shadow: 2048, shadowEvery: 3, density: 0.4 },
];
const PHONE = [
  { id: 'phone-high', label: 'HQ', name: 'High quality', px: 1.5e6, dpr: 2, samples: 4, ao: true, aoSamples: 8, refl: 0.4, shadow: 2048, shadowEvery: 2, density: 0.4 },
  { id: 'phone', label: 'MQ', name: 'Balanced', px: 9e5, dpr: 1.5, samples: 2, ao: false, aoSamples: 8, refl: 0.35, shadow: 2048, shadowEvery: 3, density: 0.3 },
  { id: 'phone-low', label: 'LQ', name: 'Fast', px: 5.5e5, dpr: 1, samples: 0, ao: false, aoSamples: 8, refl: 0.25, shadow: 1024, shadowEvery: 4, density: 0.3 },
];

const LABELS = {
  loading: 'Loading…', compiling: 'Preparing the light…', ready: 'Ready',
  auto: 'Auto', explore: 'Explore', back: 'Back to the slides', prev: 'Previous', next: 'Next', sound: 'Sound', quality: 'Quality', fullscreen: 'Full screen',
  hint: '<kbd>→</kbd> or <kbd>Space</kbd> to go on · <kbd>A</kbd> auto · <kbd>Esc</kbd> explore', hintTouch: 'Swipe to go on',
  exploring: 'Exploring', slide: 'slide',
  helpWalk: 'Click to look around · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · <kbd>Shift</kbd> faster · <kbd>Space</kbd> jump',
  helpSwim: ' · <kbd>C</kbd> dive', helpSun: ' · <kbd>[</kbd><kbd>]</kbd> sun',
  helpFly: 'Click to look around · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>E</kbd><kbd>Q</kbd> up, down · <kbd>Shift</kbd> faster',
  helpOrbit: 'Drag to turn · scroll to come closer · right-drag to move',
  helpTouch: 'Left thumb walks · right thumb looks', helpTouchOrbit: 'Drag to turn · pinch to come closer',
  soundOn: 'Sound on', soundOff: 'Sound off', holdEsc: 'Hold Esc to leave full screen', sun: (d) => `Sun at ${d}°`, replay: 'Replay',
  autoPlaying: 'playing', autoNext: (s) => `next slide in ${s} s`, autoRestart: (s) => `back to the start in ${s} s`, autoOff: 'off',
  smallScreen: 'This presentation was made for a larger screen.', lost: 'The graphics card was reset. Reload the page to continue.',
  noWebGL: 'This presentation needs WebGL2. Open it in a current browser with hardware acceleration switched on.',
};

const ICON = {
  prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  auto: '<svg class="auto" viewBox="0 0 24 24"><circle class="track" cx="12" cy="12" r="10"/><circle class="ring" cx="12" cy="12" r="10" pathLength="100" transform="rotate(-90 12 12)"/><path class="play" d="M10 7.8v8.4l6.6-4.2z"/><path class="pause" d="M9 8h2.2v8H9zM12.8 8H15v8h-2.2z"/></svg>',
  explore: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.3 4.9-4.9 2.3 2.3-4.9z"/></svg>',
  sound: '<svg viewBox="0 0 24 24"><path class="fill" d="M4 9.5h3.6L12 5.5v13l-4.400-4H4z"/><path class="wave" d="M15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/></svg>',
  fs: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
};

const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'MediaTrackNext']);
const PREV = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'MediaTrackPrevious']);
const safe = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Another way of drawing (WebGPU, a path tracer, another engine) only needs setSize(w, h, dpr) and render(time). The deck also
// sets exposure, focus, aperture, fade... on it every frame: wishes it may follow. Slides, Auto, Explore and P stay as they are.
const plug = (p) => { for (const [k, v] of Object.entries({ features: {}, applyFeatures() {}, mirrors: [], dip: new THREE.Color(), exposure: 1, sunDir: new THREE.Vector3(0, 1, 0), sunColor: new THREE.Color() })) p[k] ??= v; p.custom = true; return p; };
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export async function createDeck(options) {
  const deck = new Deck(options);
  window.__deck = deck;
  try { await deck.init(); } catch (e) { console.error(e); deck.fail(e.message); throw e; }
  return deck;
}

export class Deck {
  // options: { title, slides, build(ctx) -> world, mobile, explore, theme, labels, audio, state, rates, features, tonemap, auto, fonts, loader, near, far, fov }
  // to draw with something else: renderer: async (canvas, deck) => renderer · picture: async ({ renderer, scene, camera, deck }) => { setSize, render }
  constructor(options) {
    this.o = { mobile: false, explore: 'orbit', theme: {}, state: {}, rates: {}, features: {}, near: 0.1, far: 20000, ...options };
    this.o.auto = { loop: true, start: false, min: 6, max: 30, ...options.auto };
    this.slides = options.slides;
    this.L = { ...LABELS, ...options.labels };
    this.params = new URLSearchParams(location.search);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.phone = this.touch && Math.min(screen.width, screen.height) < 820;
    this.mode = 'loading';
    this.index = 0;
    this.time = 0;
    this.t = Infinity;                      // seconds since arriving on the slide; negative on the way; Infinity = its act is over
    this.state = {};                        // slide.state, eased: numbers, [x, y, z] and '#colours'
    this.sunNow = null;
    this.pending = 0; this.since = 0;
    this.auto = { on: false, from: 0, text: '' };
    this.intro = 0; this.veil = { v: 1, fn: null };
    this.ev = 0; this.aperture = 0; this.focusPoint = null;
    this.dom();
  }

  // ------------------------------------------------------------------ the page
  dom() {
    const L = this.L, th = this.o.theme, root = this.root = document.createElement('div');
    root.id = 'deck';
    root.dataset.skin = th.skin || 'paper';
    root.dataset.tone = th.heroTone || 'light';
    for (const [k, v] of Object.entries(th)) if (!['skin', 'heroTone'].includes(k)) root.style.setProperty(`--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, v);
    const btn = (act, label, key, inner) => `<button type="button" class="dk-btn" data-act="${act}" title="${label}${key ? ` (${key})` : ''}" aria-label="${label}">${inner}</button>`;
    const wordy = (act, label, key, icon) => btn(act, label, key, `${icon}<span class="label">${label}</span>`);
    root.innerHTML = `
      <canvas class="dk-gl" tabindex="0" aria-label="${safe(this.o.title || '3D scene')}"></canvas>
      <div class="dk-callouts" aria-hidden="true"><svg></svg></div>
      <section class="dk-panel" aria-live="polite"></section>
      <nav class="dk-hud" aria-label="Presentation">
        <div class="dk-left"><span class="dk-pill dk-brand">${this.o.brand ?? safe(this.o.title)}</span>
          <span class="dk-pill dk-badge" role="status"><i class="dot"></i><b>${L.auto}</b><span class="state"></span><span class="meter"><i></i></span></span></div>
        <div class="dk-pill dk-mid">${btn('prev', L.prev, '←', ICON.prev)}<div class="dk-progress"></div><span class="dk-count"></span>${btn('next', L.next, '→', ICON.next)}</div>
        <div class="dk-right"><div class="dk-pill">${wordy('auto', L.auto, 'A', ICON.auto)}${wordy('explore', L.explore, 'Esc', ICON.explore)}</div>
          <div class="dk-pill dk-tools">${btn('sound', L.sound, 'M', ICON.sound)}${btn('quality', L.quality, 'Q', '<span class="q">HQ</span>')}${btn('fs', L.fullscreen, 'F', ICON.fs)}</div></div>
      </nav>
      <div class="dk-hint dk-pill">${this.touch ? L.hintTouch : L.hint}</div>
      <div class="dk-explore"><div class="dk-pill dk-help"><b>${L.exploring}</b><span></span></div><i class="dk-cross"></i>
        <div class="dk-pill dk-ctx"></div>
        <button type="button" class="dk-btn dk-back" data-act="back">${ICON.prev}<span>${L.back} · ${L.slide} <b></b></span><kbd>P</kbd></button></div>
      <div class="dk-toast dk-pill" role="status"></div>
      <div class="dk-loader"><div><p class="kicker">${this.o.loader?.kicker || ''}</p><h1>${this.o.loader?.title || safe(this.o.title)}</h1><div class="bar"><i></i></div><p class="status">${L.loading}</p></div></div>`;
    document.body.appendChild(root);
    const $ = (s) => root.querySelector(s);
    this.$ = $;
    this.canvas = $('.dk-gl'); this.panel = $('.dk-panel'); this.badge = $('.dk-badge');
    this.ghost = document.createElement('section');       // measures every slide's panel before it is shown
    this.ghost.setAttribute('aria-hidden', 'true');
    root.appendChild(this.ghost);
    const mode = this.exploreConfig().mode;
    this.help = this.touch ? (mode === 'orbit' ? L.helpTouchOrbit : L.helpTouch) : { walk: L.helpWalk, fly: L.helpFly, orbit: L.helpOrbit }[mode];
    if (this.o.audio === false) $('[data-act="sound"]').remove();
    if (!document.documentElement.requestFullscreen) $('[data-act="fs"]').remove();
    root.classList.toggle('touch', this.touch);
    root.classList.toggle('noui', this.params.has('noui'));
  }
  exploreConfig() { const e = this.o.explore; return typeof e === 'string' ? { mode: e } : { mode: 'orbit', ...e }; }

  progress(p, msg) { this.$('.dk-loader .bar i').style.transform = `scaleX(${clamp(p, 0, 1)})`; if (msg) this.$('.dk-loader .status').textContent = msg; }
  fail(msg) { const l = this.$('.dk-loader'); l.classList.remove('done'); l.classList.add('failed'); this.$('.dk-loader .status').textContent = msg; }
  toast(msg, ms = 1700) { const t = this.$('.dk-toast'); t.innerHTML = msg; t.classList.add('show'); clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('show'), ms); }
  // a line of context while exploring ("Space: climb the ladder"); '' hides it
  context(msg = '') { if (msg !== this.ctxMsg) { this.ctxMsg = msg; const c = this.$('.dk-ctx'); if (msg) c.innerHTML = msg; c.classList.toggle('show', !!msg); } }

  // ------------------------------------------------------------------ start
  async init() {
    await this.restPace();
    await this.makeRenderer();
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.o.fov || 45, innerWidth / innerHeight, this.o.near, this.o.far);
    this.audio = this.o.audio === false ? null : this.o.audio instanceof Soundscape ? this.o.audio : new Soundscape(this.o.audio || {});
    this.progress(0.03, this.L.loading);
    await this.loadFonts();
    await nextFrame();
    const tier = this.tier;
    this.world = (await this.o.build({
      THREE, deck: this, renderer: this.renderer, scene: this.scene, camera: this.camera, audio: this.audio, phone: this.phone,
      tier, density: tier.density, shadowSize: tier.shadow, nextFrame,
      progress: (p, msg) => { this.progress(0.05 + 0.77 * p, msg); return nextFrame(); },
    })) || {};
    const w = this.world;
    this.pipeline = this.o.picture ? plug(await this.o.picture({ renderer: this.renderer, scene: this.scene, camera: this.camera, deck: this, world: w })) : new Pipeline(this.renderer, { scene: this.scene, camera: this.camera, tonemap: this.o.tonemap || 'agx', features: { ...this.o.features, ao: this.o.features.ao !== false && tier.ao } });
    const paper = getComputedStyle(this.root).getPropertyValue('--dip').trim();
    if (paper) this.pipeline.dip.setStyle(paper).convertLinearToSRGB();
    if (w.water) this.pipeline.water = w.water;
    if (w.overlay) this.pipeline.overlay = w.overlay;
    if (w.mirrors) this.pipeline.mirrors.push(...w.mirrors);
    w.daylight?.attach?.(this);
    w.water?.attach?.(this);

    const walk = w.walk;
    this.director = this.o.director ? this.o.director(this, w) : new Director(this.camera, this.slides, {
      calm: this.calm, eye: this.o.eye ?? 1.68, obstacles: w.obstacles || walk?.solids || [],
      ground: walk ? (x, z, feet = Infinity) => walk.groundAt(x, z, feet).y : null,
    });
    this.director.shiftOf = (i) => this.frames?.[i]?.shift || [0, 0];
    this.director.fitOf = (i, s, v) => this.fitView(i, s, v);
    this.director.onArrive = (i) => this.arrived(i);
    this.director.onStep = (s) => this.audio?.step(s, w.floor || 'stone');
    this.makeExplore();
    this.resize();
    this.buildProgress();

    const start = this.params.has('slide') ? clamp((+this.params.get('slide') || 1) - 1, 0, this.slides.length - 1) : 0;
    await this.warmUp(start);
    this.bind();
    this.place(start, { panel: false });
    this.t = start === 0 ? 0 : Infinity;
    this.mode = 'present';
    this.last = performance.now();
    requestAnimationFrame((n) => this.loop(n));
    this.progress(1, this.L.ready);
    await wait(250);
    this.$('.dk-loader').classList.add('done');
    await wait(this.calm ? 200 : 900);
    if (this.mode === 'present' && !this.director.moving) this.showPanel(this.index);
    setTimeout(() => this.hideHint(), 11000);
    if (this.phone && !this.o.mobile) this.notice(this.L.smallScreen);
    if (this.params.has('auto') || this.o.auto.start) this.setAuto(true);
    this.ready = true;
  }

  // the pace this browser allows with nothing to draw: 60, 120, or 30 when a phone or a laptop saves its battery
  async restPace() {
    const t = [];
    for (let i = 0; i < 9; i++) { await nextFrame(); t.push(performance.now()); }
    this.rest = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b)[4] / 1000;
  }

  async makeRenderer() {
    this.tiers = this.phone ? PHONE : DESKTOP;
    this.q = this.params.has('q') ? clamp(+this.params.get('q') || 0, 0, 2) : 0;
    this.gpu = '';
    if (this.o.renderer) { this.renderer = await this.o.renderer(this.canvas, this); return; }
    let r;
    try { r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false, preserveDrawingBuffer: this.params.has('capture') }); } catch { throw new Error(this.L.noWebGL); }
    this.renderer = r;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.toneMapping = THREE.NoToneMapping;              // the pipeline does it
    r.info.autoReset = true;
    const info = r.getContext().getExtension('WEBGL_debug_renderer_info');
    this.gpu = info ? r.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    if (!this.params.has('q')) this.q = /swiftshader|llvmpipe|software/i.test(this.gpu) ? 2 : /intel|uhd|iris|mali-[tg][5-7]\d\b/i.test(this.gpu) ? 1 : 0;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.mode = 'lost'; this.fail(this.L.lost); });
  }
  get tier() { return this.tiers[this.q]; }

  async loadFonts() {
    if (!document.fonts) return;
    const want = (this.o.fonts || []).map((f) => document.fonts.load(f).catch(() => {}));
    await Promise.race([Promise.all([...want, document.fonts.ready]), wait(3500)]);
  }

  // Draw every slide once behind the curtain (nothing is compiled or uploaded in flight), then see if the machine keeps up.
  async warmUp(start) {
    this.progress(0.84, this.L.compiling);
    await nextFrame();
    const hidden = [];
    this.scene.traverse((o) => { if (!o.visible && !o.isLight) { hidden.push(o); o.visible = true; } });
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
      if (this.world.water) await this.renderer.compileAsync(this.world.water.scene, this.camera);
      if (this.world.overlay) await this.renderer.compileAsync(this.world.overlay, this.camera);
    } catch (e) { console.warn('compile', e); }
    for (const o of hidden) o.visible = false;
    if (this.renderer.initTexture) this.scene.traverse((o) => { for (const m of [o.material].flat().filter(Boolean)) for (const k in m) if (m[k]?.isTexture) this.renderer.initTexture(m[k]); });
    const n = this.slides.length;
    for (let i = 0; i < n; i++) {
      this.place(i, { panel: false });
      this.frame(0.016);
      this.progress(0.86 + 0.12 * (i / n));
      if (i % 2) await nextFrame();
    }
    this.place(start, { panel: false });
    if (!this.params.has('q') && !this.o.renderer) this.calibrate();
  }
  // the best quality this machine can draw in time; the first frames after a change do not count (shaders, shadows, new buffers)
  calibrate() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4), draw = () => { const t = performance.now(); this.frame(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    for (; ; this.q++) {
      this.applyTier();
      for (let k = 0; k < 4; k++) draw();
      const ms = [draw(), draw(), draw(), draw(), draw()].sort((a, b) => a - b)[2];
      if (ms < (this.phone ? 26 : 16) || this.q === this.tiers.length - 1) break;
    }
  }

  // ------------------------------------------------------------------ size and quality
  resize() {
    const W = (this.W = this.root.clientWidth || innerWidth), H = (this.H = this.root.clientHeight || innerHeight), a = W / H;
    this.form = a < 0.9 ? 'tall' : H < 520 ? 'short' : 'wide';
    this.root.dataset.form = this.form;
    if (this.director) this.director.tall = this.form === 'tall';
    this.applyTier();
    this.measurePanels();
    if (this.director && this.mode === 'present' && !this.director.moving) this.director.placeAt(this.index);
  }
  applyTier() {
    const q = this.tier, dpr = Math.min(devicePixelRatio || 1, q.dpr, Math.sqrt(q.px / (this.W * this.H)));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.W, this.H, false);
    const p = this.pipeline;
    p.samples = q.samples; p.reflScale = q.refl; p.aoSamples = q.aoSamples;
    p.features.ao = this.o.features.ao !== false && q.ao;
    p.applyFeatures();
    p.setSize(this.W, this.H, dpr);
    this.dpr = dpr;
    this.$('.q').textContent = q.label;
    this.world?.onQuality?.(q, this);
    this.renderer.shadowMap.needsUpdate = true;
  }
  setQuality(i, say = true) { this.q = (i + this.tiers.length) % this.tiers.length; this.applyTier(); if (say) this.toast(`${this.L.quality}: ${this.tier.name}`); }

  // Where the subject should sit so that the panel does not cover it: the middle of the largest free area next to the panel.
  // slide.framing = false switches this off, [x, y] sets the shift by hand (fractions of the screen).
  measurePanels() {
    const { W, H, ghost } = this, hud = this.$('.dk-hud').offsetHeight || 60, n = this.slides.length;
    this.frames = this.slides.map((_, i) => {
      const s = this.content(i), all = { shift: [0, 0], free: [0, 0, 1, (H - hud) / H] };
      if (s.framing === false || this.root.classList.contains('noui')) return all;
      if (Array.isArray(s.framing)) return { ...all, shift: s.framing };
      renderSlide(ghost, s, i, n, { visible: true });
      ghost.classList.add('ghost');
      const r = ghost.getBoundingClientRect(), bottom = H - hud;
      const area = ([x0, y0, x1, y1]) => Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
      const [x0, y0, x1, y1] = [[r.right, 0, W, bottom], [0, 0, r.left, bottom], [0, 0, W, r.top], [0, r.bottom, W, bottom]].reduce((a, b) => (area(b) > area(a) ? b : a));
      return { shift: [clamp((x0 + x1) / 2 / W - 0.5, -0.26, 0.26), clamp((y0 + y1) / 2 / H - 0.5, -0.24, 0.24)], free: [x0 / W, y0 / H, x1 / W, y1 / H] };
    });
    ghost.innerHTML = '';
  }
  // slide.fit: how far away the camera has to stand, in the direction it was given, for all these points to be in the free area
  fitView(i, s, v) {
    const f = this.frames?.[i];
    if (!f) return;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(v.pitch, v.yaw, 0, 'YXZ')), [R, U, B] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => new THREE.Vector3(...a).applyQuaternion(q));
    const T = Math.tan((this.lens(v.fov) * Math.PI) / 360), A = (T * this.W) / this.H, m = s.fitMargin ?? 0.05, look = this.director.point(s.look), [x0, y0, x1, y1] = f.free;
    const cx = 2 * v.shift[0], cy = -2 * v.shift[1], room = [2 * (x1 - m) - 1 - cx, cx - 2 * (x0 + m) + 1, 1 - 2 * (y0 + m) - cy, cy - 1 + 2 * (y1 - m)].map((r) => Math.max(0.08, r));
    let d = 0;
    for (const p of s.fit.flatMap((a) => this.corners(a))) {
      const r = p.sub(look), x = r.dot(R), y = r.dot(U), z = r.dot(B);
      d = Math.max(d, z + Math.abs(x) / (A * room[x > 0 ? 0 : 1]), z + Math.abs(y) / (T * room[y > 0 ? 2 : 3]));
    }
    if (d > 0) { v.pos.copy(look).addScaledVector(B, d); v.dist = d; }
  }
  corners(a) {
    const o = Array.isArray(a) ? null : this.world.anchors?.[a];
    if (!o?.isObject3D) { const p = this.anchor(a); return p ? [p.clone()] : []; }
    const b = new THREE.Box3().setFromObject(o);
    return Array.from({ length: 8 }, (_, k) => new THREE.Vector3(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z));
  }
  // slide.mobile replaces fields on upright screens, slide.touch wherever there are fingers instead of keys
  content(i) { const s = this.slides[i], m = this.form === 'tall' && s.mobile, t = this.touch && s.touch; return m || t ? { ...s, ...m, ...t } : s; }

  // narrower pictures need a wider lens to keep the same things in view
  lens(f) { const a = this.W / this.H; return a > 1.35 ? f : clamp((2 * Math.atan(Math.tan((f * Math.PI) / 360) * clamp(1.35 / a, 1, 1.75)) * 180) / Math.PI, 5, 92); }
  applyLens(fov, [sx, sy]) {
    const c = this.camera, { W, H } = this, f = this.lens(fov);
    c.fov = f; c.aspect = W / H;
    if (Math.abs(sx) + Math.abs(sy) > 5e-4) c.setViewOffset(W, H, -sx * W, -sy * H, W, H); else if (c.view?.enabled) c.clearViewOffset(); else c.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ slides
  buildProgress() {
    const p = this.$('.dk-progress');
    p.innerHTML = '';
    this.slides.forEach((s, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.title = `${i + 1}. ${(s.title || '').replace(/<[^>]+>/g, '')}`; b.setAttribute('aria-label', b.title);
      b.addEventListener('click', () => { b.blur(); this.audio?.start(); if (this.mode === 'present' && i !== this.index) { this.stopAuto(); this.go(i); } });
      p.appendChild(b);
    });
    p.classList.toggle('many', this.slides.length > 14);
    this.updateProgress();
  }
  updateProgress() {
    const bs = this.$('.dk-progress').children, p = this.director?.progress() ?? 1;
    for (let i = 0; i < bs.length; i++) { bs[i].classList.toggle('done', i < this.index); bs[i].classList.toggle('active', i === this.index); if (i === this.index) bs[i].style.setProperty('--p', p.toFixed(3)); }
    this.$('.dk-count').textContent = `${this.index + 1} / ${this.slides.length}`;
  }
  showPanel(i) {
    const s = this.content(i);
    renderSlide(this.panel, s, i, this.slides.length);
    void this.panel.offsetWidth;
    this.panel.classList.add('visible');
    this.buildCallouts(s);
    this.world.onPanel?.(this.panel, i, this);
  }
  hidePanel() { this.panel.classList.remove('visible'); this.root.classList.remove('arrived'); }
  hideHint() { this.$('.dk-hint').classList.add('hidden'); }

  // straight to a slide, everything in its final state (start, tests, window.__deck.place(i))
  place(i, { panel = true } = {}) {
    this.index = i;
    this.director.placeAt(i);
    this.t = Infinity; this.since = 0; this.auto.from = 0; this.pending = 0;
    this.snapState(i);
    this.world.onSlide?.(i, false, this);
    this.pipeline.first = true;
    this.world.daylight?.place?.();
    this.updateProgress();
    if (panel) { this.hidePanel(); this.showPanel(i); this.root.classList.add('arrived'); }
  }

  go(j) {
    j = clamp(j, 0, this.slides.length - 1);
    if (this.mode !== 'present' || (j === this.index && !this.director.moving)) return;
    const forward = j === this.index + 1;
    this.pending = 0;
    this.hidePanel();
    const D = this.director.goTo(j, { direct: Math.abs(j - this.index) !== 1 });
    this.index = j;
    // going forward the slide's act plays from the start; going back it is already over
    this.t = forward ? -D : Infinity;
    this.since = 0; this.auto.from = 0;
    this.hideHint();
    this.updateProgress();
    this.world.onSlide?.(j, forward, this);
    if (D > 1.5) this.audio?.whoosh(0.04);
  }
  arrived(i) {
    if (this.mode !== 'present') return;
    const j = i + this.pending;
    this.pending = 0;
    if (j !== i && j >= 0 && j < this.slides.length) { this.go(j); return; }
    this.showPanel(i);
    this.root.classList.add('arrived');
    this.world.onArrive?.(i, this);
    const u = new URL(location.href);
    u.searchParams.set('slide', i + 1);
    history.replaceState(null, '', u.search.replace(/=(&|$)/g, '$1') + u.hash);
  }
  // a press during a glide is not lost: it is kept as one step and played on arrival
  next() { if (this.director.moving) this.pending = clamp(this.pending + 1, -1, 1); else if (this.index < this.slides.length - 1) this.go(this.index + 1); }
  prev() { if (this.director.moving) this.pending = clamp(this.pending - 1, -1, 1); else if (this.index > 0) this.go(this.index - 1); }
  replay() { if (this.mode === 'present' && !this.director.moving) { this.t = 0; this.since = 0; this.auto.from = 0; this.world.onSlide?.(this.index, true, this); this.toast(this.L.replay); } }

  // ------------------------------------------------------------------ auto: the slides play by themselves
  // A slide stays long enough to be read, and until its act is over plus a beat to take it in. slide.dwell overrides.
  dwell(i) {
    const s = this.content(i);
    if (s.dwell) return s.dwell;
    return Math.max(clamp(3 + wordCount(s) * 0.3, this.o.auto.min, this.o.auto.max), (s.act || 0) + 2.5);
  }
  setAuto(on) {
    if (on && this.mode === 'explore') this.exitExplore();
    const a = this.auto, b = this.$('[data-act="auto"]');
    a.on = on; a.from = this.since; this.pending = 0;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    this.badge.classList.toggle('off', !on); this.badge.classList.add('show');
    clearTimeout(this.badgeT);
    this.showAuto(0, on ? this.L.autoPlaying : this.L.autoOff);
    if (on) this.hideHint(); else this.badgeT = setTimeout(() => this.badge.classList.remove('show'), 1800);
  }
  stopAuto() { if (!this.auto.on) return false; this.setAuto(false); return true; }
  // a press by hand ends auto; in the middle of a glide that is all it does (the glide goes on), otherwise it also acts
  takeOver(fn) { if (this.stopAuto() && this.director.moving) return; fn.call(this); }
  showAuto(p, text) {
    this.root.style.setProperty('--auto', p.toFixed(3));
    if (text !== this.auto.text) { this.auto.text = text; this.badge.querySelector('.state').textContent = text; }
  }
  autoStep(dt) {
    if (this.director.moving) { if (this.auto.on) this.showAuto(0, this.L.autoPlaying); return; }
    this.since += dt;
    if (!this.auto.on) return;
    const last = this.index === this.slides.length - 1, full = this.dwell(this.index), late = this.auto.from + 2.5 > full;
    const from = late ? this.auto.from : 0, due = late ? from + 2.5 : full, left = Math.max(1, Math.ceil(due - this.since));
    this.showAuto(clamp((this.since - from) / (due - from), 0, 1), last ? this.L.autoRestart(left) : this.L.autoNext(left));
    if (this.since < due) return;
    if (!last) this.go(this.index + 1); else if (this.o.auto.loop) this.go(0); else this.setAuto(false);
  }

  // ------------------------------------------------------------------ explore
  makeExplore() {
    const c = this.exploreConfig(), w = this.world;
    if (c.mode === 'walk' && !w.walk) { console.warn("explore: 'walk' needs world.walk (a Walkable); using 'orbit'"); c.mode = 'orbit'; }
    const floor = w.walk ? (x, z) => w.walk.groundAt(x, z).y : w.ground || (() => 0);
    if (c.mode === 'walk') this.explore = new WalkControls(this.camera, this.canvas, this.root, w.walk, {
      eye: this.o.eye ?? 1.68, speed: c.speed, run: c.run, waterAt: w.water?.levelAt ? (x, z) => w.water.levelAt(x, z) : null,
      onStep: (s, o = {}) => { if (!o.water) return this.audio?.step(s, w.floorAt?.(this.camera.position) || w.floor || 'stone'); w.water?.disturb?.(o.x, o.z, o.landing ? 1.6 : o.quiet ? 0.35 : 0.6 + s); if (!o.quiet) this.audio?.wade(o.landing ? 1 : 0.35 + 0.5 * s); },
      onSplash: (x, y, z, s, o) => { w.water?.splash?.(x, y, z, s, o); this.audio?.splash(o.small ? s * 0.5 : s); },
    });
    else if (c.mode === 'fly') this.explore = new FlyControls(this.camera, this.canvas, this.root, { ground: floor, bounds: c.bounds || w.walk?.bounds, speed: c.speed, minHeight: c.minHeight, ceiling: c.ceiling });
    else this.explore = new OrbitExplore(this.camera, this.canvas, { min: c.min, max: c.max, floor: c.floor });
    this.exploreMode = c.mode;
    this.$('.dk-help span').innerHTML = this.help + (this.touch ? '' : (c.mode === 'walk' && w.water?.deep ? this.L.helpSwim : '') + (w.daylight && c.mode !== 'orbit' ? this.L.helpSun : ''));
  }
  enterExplore() {
    if (this.mode !== 'present') return;
    this.stopAuto();
    this.director.stop();
    this.pending = 0;
    this.mode = 'explore';
    this.hidePanel(); this.hideHint();
    this.root.classList.add('exploring');
    this.$('.dk-back b').textContent = this.index + 1;
    document.activeElement?.blur?.();
    const s = this.content(this.index), c = this.exploreConfig(), cam = this.camera, begin = () => this.explore.enable(this.director.point(s.look));
    if (this.exploreMode === 'walk') {
      const g = this.world.walk.groundAt(cam.position.x, cam.position.z).y, high = cam.position.y - g > 4 || this.world.walk.outside(cam.position);
      const spawn = s.spawn || (high && (c.spawn || [cam.position.x, null, cam.position.z]));
      if (spawn) return this.blink(() => { cam.position.copy(this.director.point(spawn)); cam.lookAt(this.director.point(s.look).setY(cam.position.y)); begin(); });
    }
    begin();
  }
  exitExplore() {
    if (this.mode !== 'explore') return;
    this.explore.disable();
    this.context('');
    this.mode = 'present';
    this.root.classList.remove('exploring');
    const d = this.director;
    d.index = this.index; d.sun = this.sunNow && [...this.sunNow]; d.shift = [0, 0];
    d.syncFromCamera();
    d.goTo(this.index, { direct: true });
  }
  blink(fn) { this.veil.fn = fn; }

  // ------------------------------------------------------------------ labels pinned to things in the scene
  // slide.callouts: [{ at: 'anchor' | [x, y, z], text, side: 'left' | 'right', dx, dy (pixels from the point) }] · world.anchors: { name: Vector3 | Object3D | () => Vector3 }
  buildCallouts(s) {
    const box = this.$('.dk-callouts'), svg = box.querySelector('svg');
    box.querySelectorAll('div').forEach((e) => e.remove());
    svg.innerHTML = '';
    this.callouts = (s.callouts || []).map((c, k) => {
      const el = document.createElement('div'), line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('r', 3.6);
      el.className = `callout ${c.side === 'left' ? 'left' : 'right'}`; el.innerHTML = c.text; for (const e of [el, line, dot]) e.style.setProperty('--i', k);
      box.appendChild(el); svg.append(line, dot);
      return { ...c, el, line, dot, k };
    });
  }
  anchor(at, out = new THREE.Vector3()) {
    if (Array.isArray(at)) return out.set(...at);
    let a = this.world.anchors?.[at];
    if (typeof a === 'function') a = a();
    if (!a) { if (!this.warned?.[at]) { (this.warned ||= {})[at] = 1; console.warn(`callout: no anchor "${at}"`); } return null; }
    return a.isObject3D ? a.getWorldPosition(out) : out.copy(a);
  }
  toScreen(v, cam = this.camera) { const p = v.clone().project(cam); return { x: (p.x * 0.5 + 0.5) * this.W, y: (-p.y * 0.5 + 0.5) * this.H, front: p.z < 1 }; }
  // the camera of the slide without its idle sway: a label must not move while it is being read, only its line does
  stillCamera() {
    const d = this.director;
    if (this.mode !== 'present' || d.move || d.orbit) return null;
    const c = (this.still ||= this.camera.clone());
    c.position.copy(d.base.pos); c.quaternion.setFromEuler(new THREE.Euler(d.base.pitch, d.base.yaw, 0, 'YXZ')); c.updateMatrixWorld();
    c.projectionMatrix.copy(this.camera.projectionMatrix);
    return c;
  }
  // Labels start where the slide wants them (dx, dy: pixels on a 1440 x 810 screen), then stay inside the free area and off each other
  updateCallouts() {
    if (!this.callouts?.length) return;
    const still = this.stillCamera(), whole = still ? Math.round : (v) => v, { W, H } = this, k = clamp(Math.min(W / 1440, H / 810), 0.55, 1.4), f = this.frames?.[this.index]?.free || [0, 0, 1, 1];
    const on = this.root.classList.contains('arrived') && this.mode === 'present' && this.t > (this.content(this.index).calloutsAt || 0), [x0, y0, x1, y1] = [f[0] * W + 8, f[1] * H + 8, f[2] * W - 8, f[3] * H - 8], placed = [];
    for (const c of this.callouts) {
      const at = this.anchor(c.at), p = at && this.toScreen(at), b = still && at ? this.toScreen(at, still) : p, left = c.side === 'left', [w, h] = (c.size = c.size?.[0] ? c.size : [c.el.offsetWidth, c.el.offsetHeight]);
      for (const e of [c.el, c.line, c.dot]) e.classList.toggle('on', on && !!p?.front);
      if (!p) continue;
      let x = b.x + (left ? -1 : 1) * (c.dx ?? 74 + (c.k % 2) * 30) * k - (left ? w : 0), y = b.y + (c.dy ?? -36 - (c.k % 3) * 8) * k - h / 2;
      x = whole(clamp(x, x0, Math.max(x0, x1 - w))); y = whole(clamp(y, y0, Math.max(y0, y1 - h)));
      for (const r of placed) if (x < r.x + r.w + 6 && r.x < x + w + 6 && y < r.y + r.h + 6 && r.y < y + h + 6) { const up = r.y - h - 7, down = r.y + r.h + 7; y = (y < r.y && up >= y0) || down + h > y1 ? up : down; }
      placed.push({ x, y, w, h });
      c.el.style.transform = `translate(${x}px, ${y}px)`;
      c.dot.setAttribute('cx', p.x); c.dot.setAttribute('cy', p.y);
      const mid = y + h / 2, over = p.x > x - 4 && p.x < x + w + 4, right = p.x > x + w / 2, ex = right ? x + w : x;
      c.line.setAttribute('d', over ? `M${p.x} ${p.y}L${clamp(p.x, x + 12, x + w - 12)} ${p.y > mid ? y + h : y}` : `M${p.x} ${p.y}L${ex + (right ? 1 : -1) * Math.min(16, Math.abs(p.x - ex))} ${mid}L${ex} ${mid}`);
    }
  }

  // the chart of the slide is drawn while its act plays
  updateChart() {
    const s = this.content(this.index), el = s.chart && this.panel.querySelector('.chart');
    if (el) drawChart(el, s.chart, clamp(this.t / (s.chart.seconds ?? s.act ?? 1.8), 0, 1));
  }

  // ------------------------------------------------------------------ slide.state: numbers the world reads, eased
  targetState(i) { return { ...this.o.state, ...this.content(i).state }; }
  snapState(i) {
    const T = this.targetState(i), s = this.content(i);
    for (const k in T) this.state[k] = typeof T[k] === 'string' ? new THREE.Color(T[k]) : Array.isArray(T[k]) ? [...T[k]] : T[k];
    this.ev = s.ev || 0; this.aperture = s.aperture || 0;
    this.focusPoint = this.director.point(s.focus || s.look);
  }
  easeState(dt) {
    const T = this.targetState(this.index), S = this.state, s = this.content(this.index), here = this.mode === 'present';
    for (const k in T) {
      const v = T[k], r = this.o.rates[k] ?? 2.6;
      if (S[k] === undefined) S[k] = typeof v === 'string' ? new THREE.Color(v) : Array.isArray(v) ? [...v] : v;
      else if (typeof v === 'string') S[k].lerp((this.tmpC ||= new THREE.Color()).set(v), 1 - Math.exp(-dt * r));
      else if (Array.isArray(v)) v.forEach((x, n) => { S[k][n] = damp(S[k][n], x, r, dt); });
      else S[k] = damp(S[k], v, r, dt);
    }
    this.ev = damp(this.ev, s.ev || 0, 2, dt);
    this.aperture = damp(this.aperture, here ? s.aperture || 0 : 0, 2.4, dt);
    this.focusPoint.lerp(this.director.point(s.focus || s.look), 1 - Math.exp(-dt * 3));
  }

  // ------------------------------------------------------------------ input
  bind() {
    const { root, canvas } = this, acts = {
      prev: () => this.takeOver(this.prev), next: () => this.takeOver(this.next), auto: () => this.setAuto(!this.auto.on), explore: () => this.enterExplore(), back: () => this.exitExplore(),
      sound: () => this.toggleSound(), quality: () => { this.autoQ = false; this.setQuality(this.q + 1); }, fs: () => this.toggleFullscreen(),
    };
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (e.detail) b.blur();                         // a mouse click leaves the keyboard to the slides
      this.audio?.start();
      acts[b.dataset.act]?.();
    });
    canvas.addEventListener('pointerdown', (e) => { this.lastPointer = e.pointerType; });
    canvas.addEventListener('click', () => { if (this.mode === 'present' && this.lastPointer !== 'touch') { this.audio?.start(); this.takeOver(this.next); } });
    window.addEventListener('keydown', (e) => this.onKey(e));
    // a wheel, a trackpad or a presenter in scroll mode: one slide per gesture
    let sum = 0, done = false, timer = 0;
    window.addEventListener('wheel', (e) => {
      if (this.params.has('keys')) this.toast(`wheel ${Math.round(e.deltaY)}`);
      if (this.mode !== 'present' || e.ctrlKey) return;
      const p = this.panel;
      if (p.contains(e.target) && p.scrollHeight > p.clientHeight + 2) return;
      e.preventDefault();
      clearTimeout(timer);
      timer = setTimeout(() => { sum = 0; done = false; }, 130);
      if (done) return;
      sum += (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
      if (Math.abs(sum) >= 30) { done = true; this.takeOver(sum > 0 ? this.next : this.prev); }
    }, { passive: false });
    let t0 = null;
    root.addEventListener('touchstart', (e) => { t0 = e.touches.length === 1 && !e.target.closest('button, a, input') ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() } : null; }, { passive: true });
    root.addEventListener('touchend', (e) => {
      if (!t0 || this.mode !== 'present') return;
      const c = e.changedTouches[0], dx = c.clientX - t0.x, dy = c.clientY - t0.y;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4 && performance.now() - t0.t < 700) { this.audio?.start(); this.takeOver(dx < 0 ? this.next : this.prev); }
      t0 = null;
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => { const on = document.pointerLockElement === canvas; root.classList.toggle('locked', on); if (!on) this.unlockedAt = performance.now(); });
    // in full screen the browser takes Esc for itself; Keyboard Lock (Chromium) hands a short press back to the page
    document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) navigator.keyboard?.lock?.(['Escape']).then(() => this.toast(this.L.holdEsc)).catch(() => {}); else navigator.keyboard?.unlock?.(); });
    window.addEventListener('resize', () => this.resize());
    let idle = 0;
    window.addEventListener('pointermove', () => { root.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => root.classList.add('idle'), 3500); });
  }
  onKey(e) {
    if (this.params.has('keys')) this.toast(`${e.key} · ${e.code}`);
    if (this.mode === 'loading' || this.mode === 'lost') return;
    if (e.key === 'F5' && document.fullscreenElement) { e.preventDefault(); return; }      // "start the show" on some presenters: never reload on stage
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest?.('button, a') && (e.key === 'Enter' || e.key === ' ')) return;    // let a focused button do its job
    if (e.code !== 'Escape') this.audio?.start();
    const c = e.code;
    if (c === 'KeyM') return this.toggleSound();
    if (c === 'KeyF') return this.toggleFullscreen();
    if (c === 'KeyA' && this.mode === 'present') { if (!e.repeat) this.setAuto(!this.auto.on); return; }
    if (this.mode === 'explore') return this.onExploreKey(e);
    const nav = NEXT.has(e.key) || c === 'KeyN' ? this.next : PREV.has(e.key) ? this.prev : null;
    if (nav) { e.preventDefault(); if (!e.repeat) this.takeOver(nav); return; }
    if (e.repeat) return;
    if (/^Digit\d$/.test(c)) { const n = (+c[5] || 10) - 1; if (n < this.slides.length) { this.stopAuto(); this.go(n); } return; }
    switch (c) {
      case 'Home': this.stopAuto(); this.go(0); break;
      case 'End': this.stopAuto(); this.go(this.slides.length - 1); break;
      case 'Escape': e.preventDefault(); this.enterExplore(); break;
      case 'KeyR': this.replay(); break;
      case 'KeyQ': this.autoQ = false; this.setQuality(this.q + 1); break;
      case 'KeyH': this.root.classList.toggle('noui'); this.measurePanels(); this.director.placeAt(this.index); break;
      default: break;
    }
  }
  onExploreKey(e) {
    const c = e.code;
    if (c === 'Escape') {
      // the first Esc only lets go of the mouse; with a free mouse it goes back, like P
      if (document.pointerLockElement) document.exitPointerLock();
      else if (performance.now() - (this.unlockedAt || -1e4) > 400) this.exitExplore();
      return;
    }
    if (['KeyP', 'Enter', 'NumpadEnter', 'PageDown', 'PageUp'].includes(c)) { e.preventDefault(); this.exitExplore(); return; }
    if ((c === 'BracketLeft' || c === 'BracketRight') && this.sunNow) {
      this.sunNow = [clamp(this.sunNow[0] + (c === 'BracketRight' ? 1 : -1), 2, 75), this.sunNow[1]];
      this.toast(this.L.sun(this.sunNow[0].toFixed(0)));
    }
  }
  toggleSound() {
    if (!this.audio) return;
    this.audio.start(); this.audio.setEnabled(!this.audio.enabled);
    const b = this.$('[data-act="sound"]');
    b.classList.toggle('off', !this.audio.enabled); b.setAttribute('aria-pressed', String(this.audio.enabled));
    this.toast(this.audio.enabled ? this.L.soundOn : this.L.soundOff);
  }
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.(); }
  notice(msg) {
    const n = document.createElement('div');
    n.className = 'dk-notice dk-pill'; n.innerHTML = `<span>${msg}</span><button type="button" aria-label="OK">OK</button>`;
    n.querySelector('button').addEventListener('click', () => n.remove());
    this.root.appendChild(n);
  }

  // ------------------------------------------------------------------ every frame
  frame(dt) {
    const w = this.world, p = this.pipeline, d = this.director;
    this.time += dt;
    if (Number.isFinite(this.t)) this.t += dt;
    if (this.mode === 'explore' && !this.veil.fn) { this.explore.update(dt, this.time); this.applyLens(this.exploreMode === 'orbit' ? d.fov : 55, [0, 0]); } else {
      if (this.mode !== 'explore') d.update(this.mode === 'loading' ? 0 : dt, this.time);
      this.applyLens(d.fov, d.shift);
      if (d.sun) this.sunNow = [...d.sun];
      if (d.moving) this.updateProgress();
    }
    // a blink: close, change something, open again
    const v = this.veil;
    v.v = clamp(v.v + (v.fn ? -dt / 0.22 : dt / 0.5), 0, 1);
    if (v.fn && v.v <= 0) { const f = v.fn; v.fn = null; f(); p.first = true; }
    this.easeState(dt);
    this.camera.updateMatrixWorld();
    p.exposure = 1;
    if (w.daylight) w.daylight.update(dt, this.time, this);
    w.update?.(dt, this.time, this);
    w.water?.update(dt, this.time, this);
    p.exposure *= 2 ** this.ev;
    p.focus = this.camera.position.distanceTo(this.focusPoint);
    p.aperture = this.aperture;
    if (this.aperture > 0.01 && !p.features.dof) { p.features.dof = true; p.applyFeatures(); }
    p.fade = this.mode === 'loading' ? 1 : this.intro * (this.mode === 'present' ? d.dim : 1) * v.v;
    if (p.custom) this.canvas.style.opacity = p.fade;      // the page behind has the colour of the dips
    this.updateCallouts();
    this.updateChart();
    const s = this.content(this.index), after = this.panel.querySelector('.after');
    if (after && s.after) after.classList.toggle('on', this.t > s.after.at);
    p.render(this.time);
  }
  loop(now) {
    requestAnimationFrame((n) => this.loop(n));
    if (this.mode === 'lost' || document.hidden) { this.last = now; return; }
    const raw = (now - this.last) / 1000, dt = clamp(raw, 0, 0.05);
    this.last = now;
    this.intro = Math.min(1, this.intro + dt * (this.calm ? 4 : 0.8));
    if (this.mode === 'present') this.autoStep(dt);
    this.frame(dt);
    this.audio?.update(w0(this.world, this));
    this.governor(raw);
  }
  // Step down when the machine cannot keep up, but only if it is slower than the browser itself allows, and undo it when it
  // did not help twice: then something else is slow, and a poorer picture gains nothing.
  governor(raw) {
    this.fps = this.fps ? this.fps * 0.95 + 0.05 / Math.max(raw, 1e-3) : 60;
    if (this.autoQ === false || this.params.has('q') || raw > 0.25) return;
    const g = (this.gov ||= { n: 0, sum: 0, before: 0, misses: 0, from: this.q });
    g.sum += raw;
    if (++g.n < 110) return;
    const pace = g.sum / g.n;
    g.n = g.sum = 0;
    if (g.before && pace > g.before * 0.9 && ++g.misses > 1) { this.autoQ = false; this.setQuality(g.from, false); return; }
    g.before = 0;
    if (pace < Math.max(1 / 42, this.rest * 1.3) || this.q === this.tiers.length - 1) return;
    g.before = pace;
    this.setQuality(this.q + 1, false);
  }

  // ------------------------------------------------------------------ for tools/verify.mjs and the console
  stats() {
    const { memory: m = {}, render: r = {} } = this.renderer.info || {};
    return { fps: Math.round(this.fps || 0), calls: this.pipeline.calls ?? r.drawCalls ?? r.calls ?? 0, triangles: this.pipeline.triangles ?? r.triangles ?? 0, geometries: m.geometries, textures: m.textures, tier: this.tier.id, pixels: `${this.canvas.width}x${this.canvas.height}`, gpu: this.gpu || (this.renderer.backend?.isWebGPUBackend ? 'WebGPU' : 'another renderer') };
  }
  // what the picture looks like in numbers: too dark, burnt out or empty frames show up here
  probe() {
    const w = 96, h = 54, c = (this.probeC ||= Object.assign(document.createElement('canvas'), { width: w, height: h })), g = c.getContext('2d', { willReadFrequently: true });
    this.frame(0);
    g.drawImage(this.canvas, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, l = [];
    let sat = 0;
    for (let i = 0; i < d.length; i += 4) { l.push((0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255); const a = Math.max(d[i], d[i + 1], d[i + 2]), b = Math.min(d[i], d[i + 1], d[i + 2]); sat += a ? (a - b) / a : 0; }
    const mean = l.reduce((a, b) => a + b, 0) / l.length, sd = Math.sqrt(l.reduce((a, b) => a + (b - mean) ** 2, 0) / l.length), share = (f) => l.filter(f).length / l.length;
    return { mean: +mean.toFixed(3), contrast: +sd.toFixed(3), words: this.wordContrast(d, w, h), dark: +share((v) => v < 0.06).toFixed(3), burnt: +share((v) => v > 0.985).toFixed(3), saturation: +(sat / l.length).toFixed(3) };
  }
  // words laid straight on the picture: their contrast ratio with the least favourable quarter behind them (WCAG asks for 3)
  wordContrast(d, w, h) {
    if (this.content(this.index).layout !== 'hero' && this.root.dataset.skin !== 'bare') return null;
    const lin = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4), lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const L = lum(...getComputedStyle(this.panel.querySelector('h2')).color.match(/[\d.]+/g).slice(0, 3).map(Number)), light = L > 0.4, out = [];
    for (const e of this.panel.querySelectorAll('h2, .subtitle, .body, .bullets, .note')) {
      const r = e.getBoundingClientRect(), v = [];
      for (let y = Math.max(0, Math.floor((r.top / this.H) * h)); y < Math.min(h, (r.bottom / this.H) * h); y++) for (let x = Math.max(0, Math.floor((r.left / this.W) * w)); x < Math.min(w, (r.right / this.W) * w); x++) { const k = (y * w + x) * 4, b = lum(d[k], d[k + 1], d[k + 2]); v.push(light ? b * 0.7 : b); }      // the gradient behind light words
      v.sort((a, b) => (light ? b - a : a - b));
      const q = v.slice(0, Math.max(1, v.length >> 2)), B = q.reduce((a, b) => a + b, 0) / q.length;
      if (v.length) out.push((Math.max(L, B) + 0.05) / (Math.min(L, B) + 0.05));
    }
    return out.length ? +Math.min(...out).toFixed(2) : null;
  }
  // labels that leave the screen, or lie on the panel or on each other
  calloutFit() {
    const R = (this.callouts || []).map((c) => ({ text: c.text.replace(/<[^>]+>/g, ''), r: c.el.getBoundingClientRect() })), p = this.panel.getBoundingClientRect(), out = [];
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    R.forEach((c, i) => {
      if (c.r.left < 0 || c.r.top < 0 || c.r.right > this.W || c.r.bottom > this.H) out.push(`"${c.text}" leaves the screen`);
      if (hit(c.r, p)) out.push(`"${c.text}" lies under the panel`);
      for (const o of R.slice(i + 1)) if (hit(c.r, o.r)) out.push(`"${c.text}" and "${o.text}" overlap`);
    });
    return out;
  }
  // where the subject is on the screen, and whether text covers it
  subject() {
    const s = this.content(this.index), p = this.toScreen(this.director.point(s.look)), r = this.panel.getBoundingClientRect(), hero = s.layout === 'hero';
    return { x: Math.round(p.x), y: Math.round(p.y), onScreen: p.front && p.x > 0 && p.y > 0 && p.x < this.W && p.y < this.H, covered: !hero && p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom };
  }
  panelFit() {
    const p = this.panel, r = p.getBoundingClientRect(), hud = this.$('.dk-mid').getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= -1 && r.top >= -1 && r.right <= this.W + 1 && r.bottom <= this.H + 1, overflow: p.classList.contains('layout-hero') ? 0 : Math.max(0, p.scrollHeight - p.clientHeight), hitsHud: r.bottom > hud.top + 2 && r.right > hud.left && r.left < hud.right, area: +((r.width * r.height) / (this.W * this.H)).toFixed(2) };
  }
  checkPaths() { return this.director.checkPaths(); }
}

// what the soundscape needs to know about where the listener is
function w0(world, deck) { return world.listen?.(deck.camera.position, deck.time) || {}; }
