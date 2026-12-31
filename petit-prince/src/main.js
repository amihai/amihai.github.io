import * as THREE from 'three';
import { Deck } from '@engine/core/deck.js';
import { PlanetDirector, spot } from './director.js';
import { PlanetWalk } from './walk.js';
import { Picture } from './picture.js';
import { STOPS } from './slides.js';
import { buildWorld } from './world.js';
import { PlanetSound } from './sound.js';
import { AT, R, heightAt } from './planet.js';

const LABELS = {
  loading: 'Loading…', compiling: 'Turning on the light…', ready: 'Ready',
  auto: 'Auto', explore: 'Walk', back: 'Back to the stops', prev: 'Previous', next: 'Next', sound: 'Sound', quality: 'Quality', fullscreen: 'Full screen',
  hint: '<kbd>M</kbd> sound · <kbd>→</kbd> next stop · <kbd>Esc</kbd> walk freely', hintTouch: 'Swipe to go on', exploring: '', slide: 'stop',
  helpWalk: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk · mouse: look around · <kbd>Shift</kbd> run · <kbd>Space</kbd> jump · <kbd>N</kbd> night or day · <kbd>Z</kbd> planet from above · <kbd>M</kbd> sound · <kbd>P</kbd> stops',
  helpSwim: '', helpSun: '', soundOn: 'Sound on', soundOff: 'Sound off', holdEsc: 'Hold Esc to leave full screen', replay: 'Replay',
  autoPlaying: 'playing', autoNext: (s) => `next stop in ${s} s`, autoRestart: (s) => `back to the start in ${s} s`, autoOff: 'off',
  smallScreen: 'The planet needs a large screen, a keyboard and a mouse.', lost: 'The graphics card was reset. Reload the page to continue.',
  noWebGL: 'The planet needs WebGL2. Open it in a current browser with hardware acceleration switched on.',
};

const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const SOURCES = `<h3>Sources</h3>
<p>The planet, its light, clouds, water, rain and grass, the rose and its glass bell, the volcanoes, the poppies, the dandelion seed heads, the shape of the baobab and every sound are made by code, for this walk. No drawing and no sentence from the book is used.</p>
<p><b>The sky.</b> Stars: ${link('http://tdc-www.harvard.edu/catalogs/bsc5.html', 'Yale Bright Star Catalogue')}. Milky Way: ${link('https://svs.gsfc.nasa.gov/4851', 'NASA/Goddard SVS, Deep Star Maps 2020')}, with Gaia DR2 data (ESA/Gaia/DPAC). Earth: ${link('https://visibleearth.nasa.gov/collection/1484/blue-marble', 'NASA Blue Marble')} and Black Marble. Clouds of the Earth: ${link('https://www.solarsystemscope.com/textures/', 'Solar System Scope')}, ${link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')}, resized. Moon: ${link('https://svs.gsfc.nasa.gov/4720', 'NASA/Goddard SVS, CGI Moon Kit')}.</p>
<p><b>Trees, flowers, stones, soils, the chair, the watering can and the lamp:</b> ${link('https://polyhaven.com', 'Poly Haven')} (Rob Tuytel, Rico Cilliers, Jenelle van Heerden, James Ray Cock, Amal Kumar, Kless Gyzen, Kirill Sannikov, Charles Nderitu, Josh Dean, Charlotte Baglioni) and ${link('https://ambientcg.com', 'ambientCG')}, CC0.</p>
<p><b>Code and letters:</b> ${link('https://threejs.org', 'three.js')} (MIT), Fraunces and Inter (OFL).</p>
<button type="button" class="shut">Close</button>`;

// what each step of quality spends (the rest is in world.onQuality)
const SPEND = [{ name: 'high', px: 4.2e6, aoSamples: 10, refl: 0.5 }, { name: 'balanced', px: 2.4e6, aoSamples: 8, refl: 0.42 }, { name: 'fast', px: 1.3e6, refl: 0.35 }];

// The deck of the engine (stops, auto, Esc, P, sound, quality) on a round world: another camera operator, another way to walk
class Planet extends Deck {
  // where things come from, one click away on every stop
  dom() {
    super.dom(); const d = this.sources = document.createElement('dialog'); d.className = 'sources'; d.innerHTML = SOURCES; this.root.appendChild(d);
    this.root.addEventListener('click', (e) => { if (e.target.closest('.src')) d.showModal(); else if (e.target === d || e.target.closest('.shut')) d.close(); });
    for (const k of ['keydown', 'wheel']) d.addEventListener(k, (e) => e.stopPropagation());
  }
  makeExplore() {
    this.exploreMode = 'walk';
    this.explore = new PlanetWalk(this.camera, this.canvas, {
      solids: this.world.solids,
      onStep: (s, o = {}) => { if (o.water) this.audio?.wade(0.25 + 0.5 * s); else this.audio?.step(s, this.world.floorAt?.(this.explore.n) || 'grass'); },
      onSplash: (n, s, small) => this.audio?.splash(small ? s * 0.6 : s),
    });
    this.$('.dk-help span').innerHTML = this.L.helpWalk;
  }
  async makeRenderer() { await super.makeRenderer(); this.tiers = this.tiers.map((t, i) => ({ ...t, ...SPEND[i] })); }
  applyTier() { this.world?.onQuality?.(this.tier); super.applyTier(); }
  // Every program is made ready behind the curtain, all at once: for the picture (not for the screen), for shadows, for the
  // passes that cover the whole picture. What is left for the first frames is only to upload and to look.
  async warmUp(start) {
    this.progress(0.84, this.L.compiling); await new Promise((ok) => requestAnimationFrame(ok));
    const r = this.renderer, p = this.pipeline, W = this.world, hidden = [], shades = new THREE.Group(), passes = new THREE.Group(), seen = new Set(), put = (q) => q?.mesh && passes.children.push(q.mesh);
    for (const s of [this.scene, W.overlay, W.water.scene]) s.traverse((o) => {
      if (!o.visible && !o.isLight) { hidden.push(o); o.visible = true; }
      const d = o.isMesh && o.castShadow && (o.customDepthMaterial || 0); if (d && !seen.has(d)) { seen.add(d); const m = o.clone(false); m.material = d; m.visible = true; shades.add(m); }
    });
    for (const o of [p, W.weather, W.heavens.air]) for (const k in o) if (k !== 'compQ') put(o[k]);
    try {
      r.setRenderTarget(p.rt); const all = [r.compileAsync(this.scene, this.camera), r.compileAsync(shades, this.camera, this.scene), r.compileAsync(W.overlay, this.camera), r.compileAsync(W.water.scene, this.camera), r.compileAsync(passes, this.camera)];
      r.setRenderTarget(null); if (p.compQ?.mesh) all.push(r.compileAsync(p.compQ.mesh, this.camera)); await Promise.all(all);
    } catch (e) { console.warn('compile', e); }
    for (const o of hidden) o.visible = false;
    for (let i = 0; i < this.slides.length; i++) { this.place(i, { panel: false }); this.frame(0.016); this.progress(0.9 + 0.09 * (i / this.slides.length)); await new Promise((ok) => requestAnimationFrame(ok)); }
    if (!this.params.has('q')) this.calibrate();
    this.place(start, { panel: false });
  }
  // the best quality this machine draws in time at the three hardest places: from space, by the lake, in the rain
  calibrate() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4), draw = () => { const t = performance.now(); this.frame(0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    for (; ; this.q++) {
      this.applyTier(); let worst = 0;
      for (const i of [0, 2, 3]) { this.place(i, { panel: false }); for (let k = 0; k < 5; k++) draw(); worst = Math.max(worst, Array.from({ length: 7 }, draw).sort((a, b) => a - b)[1]); }
      if (worst < 20 || this.q === this.tiers.length - 1) break;
    }
  }
  // it plays from the start, so nobody has asked for anything yet: the keys stay on the first page until it moves on
  async init() { await super.init(); if (this.auto.on) this.$('.dk-hint').classList.remove('hidden'); }
  // browsers keep silent until somebody touches something: the first press on "sound" brings it, the next one takes it away
  toggleSound() { const a = this.audio; a.start(); if (performance.now() - a.born < 300) this.toast(this.L.soundOn); else super.toggleSound(); }
  // the first page is a door: a click anywhere on it, or Enter, opens it
  bind() {
    this.canvas.addEventListener('click', (e) => { if (this.mode === 'present' && !this.index && !this.director.moving && this.lastPointer !== 'touch') { e.stopImmediatePropagation(); this.enterExplore(); } });
    super.bind();
  }
  // Esc or the first button: from space one flies down to the meadow, from anywhere else one simply steps out
  enterExplore() {
    if (this.mode !== 'present') return;
    this.stopAuto(); this.pending = 0; this.audio?.start(); this.mode = 'explore';
    this.hidePanel(); this.hideHint();
    this.root.classList.add('exploring'); this.$('.dk-back b').textContent = this.index + 1;
    document.activeElement?.blur?.(); this.canvas.requestPointerLock?.()?.catch?.(() => {});
    const cam = this.camera, begin = () => { this.landing = this.hurry = false; this.explore.enable(); this.say(); }, d = this.director;
    if (cam.position.length() - R < 25) {
      const n = cam.position.clone().normalize(), pos = n.clone().multiplyScalar(R + Math.max(0, heightAt(n)) + 1.68);
      return this.land(pos, cam.quaternion.clone(), 0.9, begin);
    }
    // it is morning where one lands, whatever the hour was up here
    const h = this.world.heavens, s = this.slides[1], pos = d.point(s.pos); h.goTo(h.turnFor(AT.meadow, 44, false), 8, true);
    this.world.grass.prepare(AT.meadow, 16); this.land(pos, d.facing(pos, d.point(s.look)), 9, begin);
  }
  land(pos, q, seconds, begin) {
    if (this.calm) { this.camera.position.copy(pos); this.camera.quaternion.copy(q); this.director.stop(); return begin(); }
    this.landing = true; this.director.fly({ pos, q, fov: 55, look: pos, dist: 8 }, seconds); this.director.move.then = begin;
  }
  exitExplore() {
    if (this.mode !== 'explore') return;
    if (this.landing) { this.landing = this.hurry = false; this.director.move = null; if (document.pointerLockElement) document.exitPointerLock(); } else this.explore.disable();
    this.context(''); this.mode = 'present'; this.root.classList.remove('exploring');
    this.director.syncFromCamera(); this.director.goTo(this.index);
  }
  // the keys, said once and then out of the way
  say() { const h = this.$('.dk-help'); h.classList.add('show'); clearTimeout(this.sayT); this.sayT = setTimeout(() => h.classList.remove('show'), 14000); }
  onKey(e) { if (this.mode === 'present' && !this.index && e.key === 'Enter' && !e.repeat && !e.target.closest?.('button, a')) { e.preventDefault(); return this.enterExplore(); } super.onKey(e); }
  onExploreKey(e) {
    if (this.landing) { if (e.code === 'KeyP' || e.code === 'Escape') this.exitExplore(); else if (/^(Key[WASD]|Space|Enter|Arrow)/.test(e.code)) this.hurry = true; return; }
    const h = this.world.heavens, up = this.camera.position.clone().normalize();
    if (e.code === 'KeyN' && !e.repeat) { const day = h.elev > -4; h.goTo(h.turnFor(up, day ? -42 : 34, day), 5); this.toast(day ? 'Night is falling' : 'Day is breaking'); return; }
    if (e.code === 'KeyZ' && !e.repeat) { this.explore.toggleLift(); return; }
    if (e.code === 'KeyH') { this.say(); return; }
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') { h.run = null; h.turn += e.code === 'BracketRight' ? -1.5 : 1.5; return; }
    super.onExploreKey(e);
  }
  frame(dt) {
    // on the way down the director still holds the camera
    const down = this.landing; if (down) { this.mode = 'landing'; this.explore.input.take(); if (this.hurry && this.director.move) this.director.move.t += dt * 1.8; }
    super.frame(dt);
    if (down) this.mode = 'explore';
    const on = !!this.audio?.ready; if (on !== this.heard) { this.heard = on; const b = this.$('[data-act="sound"]'); b.classList.toggle('off', !on); b.setAttribute('aria-pressed', String(on)); }
  }
}

const deck = new Planet({
  title: 'Astéroïde B 612', brand: '<button type="button" class="src">Sources</button>', loader: { kicker: '', title: 'Astéroïde B\u00a0612' },
  slides: STOPS(), build: buildWorld, labels: LABELS,
  mobile: false,                                               // the user's answer
  audio: new PlanetSound(),                                    // the user's answer: with sound
  director: (d, w) => new PlanetDirector(d.camera, d.slides, { heavens: w.heavens, calm: d.calm }),
  picture: ({ renderer, scene, camera, deck, world }) => new Picture(renderer, { scene, camera, world, tonemap: 'agx', features: { ao: deck.tier.ao, motion: true, sun: true, dof: false } }),
  near: 0.05, far: 2500, fov: 58, auto: { start: true, min: 9, max: 14 },                       // the user's wish: it plays by itself
  theme: { skin: 'bare', heroTone: 'light', accent: '#e9c98a', dip: '#0d1420', fontTitle: '"Fraunces", Georgia, serif', titleWeight: 400, titleTracking: '-0.02em' },
  fonts: ['400 40px "Fraunces"', '400 16px "Inter"', '500 16px "Inter"'],
});
window.__deck = deck; window.THREE = THREE; window.__pp = { AT, R, spot, heightAt };
deck.init().catch((e) => { console.error(e); deck.fail(e.message); });
