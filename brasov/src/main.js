import * as THREE from 'three';
import { Pipeline } from './pipeline.js';
import { World } from './world.js';
import { Snowfall } from './snow.js';
import { Finale } from './finale.js';
import { UI, MiniMap } from './ui.js';
import { Sound } from './audio.js';
import { SLIDES } from './slides.js';
import { STOPS } from './stops.js';
import { place } from './route.js';
import { clamp, lerp, smoothstep, damp } from './util.js';

try { sessionStorage.removeItem('brasov-retry'); } catch { /* storage blocked */ }
const $ = (id) => document.getElementById(id), body = document.body, params = new URLSearchParams(location.search), LAST = SLIDES.length - 1, END = 10;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; if (params.has('noui')) body.classList.add('noui');
const canvas = $('gl'), status = (p, m) => { $('l-fill').style.transform = `scaleX(${p})`; if (m) $('l-status').textContent = m; };
const fail = (m) => { $('l-status').textContent = m; $('loader').classList.remove('ready'); };

let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (e) { fail('Prezentarea are nevoie de WebGL2. Deschide-o într-un browser actual, cu accelerarea grafică pornită.'); throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping;
const camera = new THREE.PerspectiveCamera(50, 1, .1, 26000), world = new World(renderer), sound = new Sound();
try { await world.load((p, m) => status(p * .94, m)); } catch (e) { fail(location.protocol === 'file:' ? 'Deschide prezentarea printr-un server web, nu direct ca fișier (de exemplu: python3 -m http.server).' : 'Nu am putut încărca orașul. Verifică conexiunea și reîncarcă pagina.'); throw e; }
const pipe = new Pipeline(renderer, { scene: world.scene, camera }), snow = new Snowfall(); world.scene.add(snow.mesh); status(.97, 'Aprind luminile…'); await new Promise((r) => setTimeout(r, 0));
const finale = new Finale(renderer, world, pipe); await finale.build();

// ---------------------------------------------------------------- picture quality
const Q = [{ px: 1.3e6, samples: 2, ao: false, ssr: false, map: 1536 }, { px: 2.6e6, samples: 4, ao: true, ssr: true, map: 2048 }, { px: 5.4e6, samples: 4, ao: true, ssr: true, map: 3072 }];
let q = clamp(+(params.get('q') ?? 2), 0, 2), autoQ = !params.has('q'), W = 1, H = 1, dpr = 1;
function resize() { W = innerWidth; H = innerHeight; const s = Q[q]; dpr = Math.min(devicePixelRatio || 1, Math.sqrt(s.px / (W * H))); pipe.samples = s.samples; pipe.aoOn = s.ao; pipe.ssrOn = s.ssr; renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); pipe.setSize(W, H, dpr); const sh = world.sun.shadow; if (sh.mapSize.x !== s.map) { sh.mapSize.set(s.map, s.map); sh.map?.dispose(); sh.map = null; } world.lightDirty = true; finale.resize(pipe.w, pipe.h, q); }
resize(); addEventListener('resize', resize);
const setQ = (n, say) => { q = n; resize(); if (say) ui.toast(['Calitate redusă', 'Calitate medie', 'Calitate maximă'][q]); };

// ---------------------------------------------------------------- where we are
const route = world.route, key = new Array(6).fill(0), S = { mode: 'load', i: 0, leg: 0, t: 0, dir: 1, speed: 1, hour: STOPS[0].hour, exp: 1, snow: 0, dwell: 0, auto: false, veil: 0, veilTo: 0, then: null, shift: 0, prog: 0, k: 0 };
const look = { x: 0, y: 0, mx: 0, my: 0, dx: 0, dy: 0, drag: false }, free = { p: new THREE.Vector3(), yaw: 0, pitch: 0, v: new THREE.Vector3(), hour: 15, keys: new Set() };
const ui = new UI({ go: (i) => { stopAuto(); go(i); } }), map = new MiniMap(world.data, route);
const EXP = [[15, 1.6], [8, 1.68], [3, 1.9], [0, 2.5], [-2, 3.4], [-4, 4.4], [-7, 5.4], [-12, 7.4], [-20, 8.2]], expAt = (e) => { let i = 0; while (i < EXP.length - 2 && e < EXP[i + 1][0]) i++; const [a, b] = [EXP[i], EXP[i + 1]], t = clamp((a[0] - e) / (a[0] - b[0]), 0, 1); return Math.exp(lerp(Math.log(a[1]), Math.log(b[1]), t)); };
// in auto mode a stop lasts as long as it takes to read it
const DWELL = SLIDES.map((s) => clamp(5 + [s.title, s.lead, ...s.figs.flat(), ...s.facts.map((f) => f[1])].join(' ').replace(/<[^>]+>/g, '').split(/\s+/).length * .27, 12, 32));
const light = (i) => { const s = STOPS[Math.min(i, 9)]; S.hour = s.hour; S.exp = s.exp; S.snow = s.snow; };

function arrive(i) {
  S.mode = 'stop'; S.i = i; S.k = i === END ? 1 : 0; S.dwell = 0; S.prog = i; if (i < END) { for (let j = 0; j < 6; j++) key[j] = route.stops[i].key[j]; } light(i); ui.slide(i); ui.mode('reading'); body.classList.toggle('epilog', i === END); finale.active = i === END; if (i === END) { bindEnd(); sound.music(true); } if (i === 6 && S.bell !== 6) { sound.bell(5); } S.bell = i;
  history.replaceState(null, '', i ? `?slide=${i + 1}${params.has('q') ? `&q=${q}` : ''}` : location.pathname);
}
function fly(dir) { const i = S.i + dir; if (i < 0 || i > LAST) return false; if (calm) { cut(i); return true; } S.mode = 'fly'; S.dir = dir; S.leg = dir > 0 ? S.i : S.i - 1; S.t = dir > 0 ? 0 : 1; S.speed = dir > 0 ? 1 : 1.5; ui.mode('flying'); if (S.i === END) { sound.music(false); body.classList.remove('epilog'); } return true; }
// far jumps go through a flurry of snow instead of across the whole town
function cut(i) { if (S.veilTo) return; ui.mode('flying'); S.veilTo = 1; S.then = () => { if (S.i === END && i !== END) { sound.music(false); } leaveFree(); arrive(i); }; }
function go(i) { i = clamp(i, 0, LAST); if (S.mode === 'load' || S.veilTo) return; if (S.mode === 'free') { cut(i); return; } if (S.mode === 'fly') { cut(i); return; } if (i === S.i) return; if (i === S.i + 1) fly(1); else if (i === S.i - 1) fly(-1); else cut(i); }
function step(dir) {
  if (S.mode === 'load') { $('l-go').click(); return; } if (S.mode === 'free') { toggleFree(); return; } if (S.veilTo) return;
  if (S.mode === 'fly') { if (dir === S.dir) S.speed = 4.5; else { S.dir = dir; S.speed = 1.6; } return; }
  if (!fly(dir) && dir > 0) ui.toast('Aici se termină plimbarea. Home te duce la început.');
}
function setAuto(v) { S.auto = v; $('b-auto').setAttribute('aria-pressed', v); if (v) { S.dwell = 0; if (S.i === END && S.mode === 'stop') go(0); } } const stopAuto = () => { if (S.auto) { setAuto(false); ui.toast('Mers automat oprit'); } };
function leaveFree() { if (S.mode !== 'free') return; $('freehelp').hidden = true; $('b-free').setAttribute('aria-pressed', false); body.classList.remove('free'); }
function toggleFree() {
  if (S.mode === 'free') { const i = S.i; cut(i); return; } if (S.mode === 'load' || S.veilTo) return; if (S.i === END || (S.mode === 'fly' && S.leg === 9)) { ui.toast('Din glob nu se poate ieși pe jos. Apasă ← întâi.'); return; }
  stopAuto(); if (S.mode === 'fly') S.i = S.dir > 0 ? S.leg : S.leg + 1; S.mode = 'free'; free.p.set(key[0], key[1], key[2]); free.yaw = key[3]; free.pitch = key[4]; free.v.set(0, 0, 0); free.hour = S.hour; look.x = look.y = look.dx = look.dy = 0; ui.mode('free'); $('freehelp').hidden = false; $('b-free').setAttribute('aria-pressed', true);
}
function bindEnd() { $('a-shake').onclick = shake; $('a-again').onclick = () => go(0); $('a-info').onclick = () => $('info').showModal(); }
function shake() { if (S.i !== END || S.mode !== 'stop') return; finale.shake(); sound.rustle(1); navigator.vibrate?.(40); }

// ---------------------------------------------------------------- input
const NEXT = new Set(['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'MediaTrackNext']), PREV = new Set(['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'MediaTrackPrevious']);
const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
const mute = () => { sound.start(); sound.setOn(!sound.on); $('b-sound').setAttribute('aria-pressed', sound.on); ui.toast(sound.on ? 'Sunet pornit' : 'Sunet oprit'); };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; if ($('info').open) return; if (S.mode !== 'load') sound.start(); const k = e.key, c = e.code;
  if (S.mode === 'free') { if (k === 'Escape' || k === 'PageDown' || k === 'PageUp') { e.preventDefault(); toggleFree(); return; } if (/^(Key[WASDEQC]|Arrow|Space|Shift|Bracket)/.test(c)) { e.preventDefault(); free.keys.add(c); return; } }
  if (e.target instanceof HTMLButtonElement && (k === 'Enter' || k === ' ')) return;
  if (NEXT.has(k)) { e.preventDefault(); if (!e.repeat) { if (S.auto) stopAuto(); step(1); } return; } if (PREV.has(k)) { e.preventDefault(); if (!e.repeat) { if (S.auto) stopAuto(); step(-1); } return; }
  if (e.repeat) return; if (/^[0-9]$/.test(k)) { stopAuto(); go(k === '0' ? 9 : +k - 1); return; }
  switch (c) { case 'Home': stopAuto(); go(0); break; case 'End': stopAuto(); go(LAST); break; case 'KeyA': setAuto(!S.auto); ui.toast(S.auto ? 'Mers automat' : 'Mers automat oprit'); break; case 'Escape': e.preventDefault(); toggleFree(); break; case 'KeyR': if (S.mode === 'stop' && S.i > 0) { const i = S.i; S.i = i - 1; fly(1); } break; case 'KeyS': shake(); break; case 'KeyM': mute(); break; case 'KeyF': full(); break; case 'KeyH': body.classList.toggle('noui'); break; case 'KeyI': $('info').showModal(); break; case 'KeyQ': autoQ = false; setQ((q + 2) % 3, true); break; default: }
});
addEventListener('keyup', (e) => free.keys.delete(e.code)); addEventListener('blur', () => free.keys.clear());
$('b-next').onclick = (e) => { e.currentTarget.blur(); stopAuto(); step(1); }; $('b-prev').onclick = (e) => { e.currentTarget.blur(); stopAuto(); step(-1); }; $('b-auto').onclick = (e) => { e.currentTarget.blur(); setAuto(!S.auto); ui.toast(S.auto ? 'Mers automat' : 'Mers automat oprit'); }; $('b-free').onclick = (e) => { e.currentTarget.blur(); toggleFree(); }; $('b-sound').onclick = (e) => { e.currentTarget.blur(); mute(); }; $('b-info').onclick = () => $('info').showModal(); $('info').addEventListener('click', (e) => { if (e.target === $('info')) $('info').close(); });
let ptr = null, wheel = 0, wheelT = 0, idleT = 0; const ptrs = new Map(); let pinch = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); ptr = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, touch: e.pointerType !== 'mouse' }; look.drag = true; canvas.classList.add('drag'); pinch = 0; });
canvas.addEventListener('pointermove', (e) => {
  look.mx = e.clientX / W * 2 - 1; look.my = e.clientY / H * 2 - 1; body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => S.mode !== 'load' && body.classList.add('idle'), 3500); if (!ptr || !ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch && S.i === END) finale.zoom(pinch / d); pinch = d; return; } const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y; ptr.x = e.clientX; ptr.y = e.clientY; ptr.moved += Math.abs(dx) + Math.abs(dy); const s = camera.fov * Math.PI / 180 / H;
  if (S.i === END && S.mode === 'stop') finale.orbit(dx / H, dy / H); else if (S.mode === 'free') { free.yaw += dx * s; free.pitch = clamp(free.pitch + dy * s, -1.45, 1.45); } else if (!ptr.touch) { look.dx = clamp(look.dx + dx * s, -1.1, 1.1); look.dy = clamp(look.dy + dy * s, -.5, .5); }
});
const up = (e) => { ptrs.delete(e.pointerId); if (!ptr) return; const p = ptr; ptr = null; look.drag = false; canvas.classList.remove('drag'); if (S.mode === 'free') return; const dx = e.clientX - p.sx, dy = e.clientY - p.sy, quick = performance.now() - p.t < 500; if (S.mode !== 'load') sound.start();
  if (S.i === END && S.mode === 'stop') { if (p.moved < 6 && quick) shake(); return; } if (p.touch && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) { stopAuto(); step(dx < 0 ? 1 : -1); } else if (p.moved < 6 && quick) { stopAuto(); step(1); } };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); ptr = null; look.drag = false; canvas.classList.remove('drag'); });
addEventListener('wheel', (e) => { if ($('info').open || e.ctrlKey) return; e.preventDefault(); if (S.i === END && S.mode === 'stop') { finale.zoom(Math.exp(clamp(e.deltaY, -60, 60) * .0022)); return; } if (S.mode === 'free') { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); free.v.addScaledVector(f, -e.deltaY * .02 * Math.max(1, world.height * .06)); return; } const n = performance.now(); if (n - wheelT > 260) wheel = 0; wheelT = n; if (wheel === null) return; wheel += e.deltaY; if (Math.abs(wheel) > 60) { stopAuto(); step(wheel > 0 ? 1 : -1); wheel = null; } }, { passive: false });
$('l-go').onclick = () => begin(true); $('l-mute').onclick = () => begin(false);
function begin(withSound) { if (S.mode !== 'load') return; sound.on = withSound; $('b-sound').setAttribute('aria-pressed', withSound); if (withSound) sound.start(); $('loader').classList.add('done'); body.classList.remove('loading'); canvas.focus({ preventScroll: true }); arrive(clamp((+params.get('slide') || 1) - 1, 0, LAST)); if (params.has('auto')) setAuto(true); S.fade = 0; }

// ---------------------------------------------------------------- every frame
let last = performance.now(), time = 30, slow = 0, seen = 0, speed = 0, lx = 0, ly = 0, lz = 0, lastMap = -1; const fwd = new THREE.Vector3(), right = new THREE.Vector3(), tmp = new THREE.Vector3(); S.fade = 0;
function freeMove(dt) {
  const K = free.keys, run = K.has('ShiftLeft') || K.has('ShiftRight') ? 4 : 1, h = Math.max(1.6, free.p.y - world.T.ground(free.p.x, free.p.z)), sp = (4 + h * .55) * run; fwd.set(-Math.sin(free.yaw) * Math.cos(free.pitch), Math.sin(free.pitch), -Math.cos(free.yaw) * Math.cos(free.pitch)); right.set(Math.cos(free.yaw), 0, -Math.sin(free.yaw)); tmp.set(0, 0, 0);
  if (K.has('KeyW') || K.has('ArrowUp')) tmp.add(fwd); if (K.has('KeyS') || K.has('ArrowDown')) tmp.sub(fwd); if (K.has('KeyD') || K.has('ArrowRight')) tmp.add(right); if (K.has('KeyA') || K.has('ArrowLeft')) tmp.sub(right); if (K.has('KeyE') || K.has('Space')) tmp.y += 1; if (K.has('KeyQ') || K.has('KeyC')) tmp.y -= 1; if (tmp.lengthSq() > 0) tmp.normalize().multiplyScalar(sp); free.v.lerp(tmp, 1 - Math.exp(-dt * 6)); free.p.addScaledVector(free.v, dt);
  const r = Math.hypot(free.p.x - 20, free.p.z - 70); if (r > 1080) { free.p.x = 20 + (free.p.x - 20) * 1080 / r; free.p.z = 70 + (free.p.z - 70) * 1080 / r; } free.p.y = clamp(free.p.y, world.T.ground(free.p.x, free.p.z) + 1.6, 900); if (K.has('BracketRight')) free.hour = Math.min(20, free.hour + dt * .6); if (K.has('BracketLeft')) free.hour = Math.max(7, free.hour - dt * .6);
  S.hour = free.hour; S.exp = damp(S.exp, expAt(world.sky.elev), 4, dt); S.snow = damp(S.snow, .4 * smoothstep(1, -3, world.sky.elev), 1, dt); key[0] = free.p.x; key[1] = free.p.y; key[2] = free.p.z; key[3] = free.yaw; key[4] = free.pitch; key[5] = 58;
}
function frame(now) {
  requestAnimationFrame(frame); let dt = Math.min(.05, (now - last) / 1000); last = now; time += dt; if (document.hidden) return;
  if (S.mode !== 'load') S.fade = Math.min(1, S.fade + dt / 1.6);
  if (S.veilTo || S.veil > 0) { S.veil = clamp(S.veil + (S.veilTo ? dt / .55 : -dt / 1.1), 0, 1); if (S.veil >= 1 && S.veilTo) { S.veilTo = 0; const f = S.then; S.then = null; f?.(); } }
  if (S.mode === 'fly') {
    const L = S.leg < 9 ? route.legs[S.leg].dur : finale.dur; S.t += S.dir * S.speed * dt / L; const t = clamp(S.t, 0, 1), A = STOPS[S.leg], B = STOPS[Math.min(S.leg + 1, 9)], m = smoothstep(.02, .98, t);
    if (S.leg < 9) { route.legs[S.leg].eval(t, key); S.hour = lerp(A.hour, B.hour, m); S.exp = Math.exp(lerp(Math.log(A.exp), Math.log(B.exp), m)); S.snow = lerp(A.snow, B.snow, m); S.k = 0; } else { S.k = t; } S.prog = S.leg + t; if (S.dir > 0 ? S.t >= 1 : S.t <= 0) arrive(S.dir > 0 ? S.leg + 1 : S.leg);
  } else if (S.mode === 'free') freeMove(dt);
  else if (S.mode === 'stop') { S.dwell += dt; if (S.auto && !S.veilTo && S.dwell > (S.i === END ? 45 : DWELL[S.i])) { if (S.i === END) go(0); else fly(1); } }
  // the hand of the mouse, the breath of the drone
  const st = S.mode === 'stop', still = st || S.mode === 'fly' ? 1 : 0; if (!look.drag) { look.dx = damp(look.dx, 0, 2.2, dt); look.dy = damp(look.dy, 0, 2.2, dt); } look.x = damp(look.x, st ? -look.mx * .045 : 0, 3, dt); look.y = damp(look.y, st ? -look.my * .022 : 0, 3, dt);
  const wide = W / H > 4 / 3 || W / H > 1 && W > 860, reading = st && !S.veilTo, sh = reading ? 1 : 0; S.shift = damp(S.shift, body.classList.contains('noui') ? 0 : sh, 1.7, dt);
  if (S.k > 0 || (S.i === END && st)) { finale.camera(key, S.k, dt, time, W / H); } place(camera, key, { yaw: (look.x + look.dx) * still, pitch: (look.y + look.dy) * still }); if (st && S.i < END && !calm) { const h = Math.min(60, Math.max(1, key[1] - world.T.ground(key[0], key[2]))), a = S.i === 5 ? .035 : .06 + h * .012, w = Math.min(1, S.dwell / 4); right.set(1, 0, 0).applyQuaternion(camera.quaternion); camera.position.addScaledVector(right, Math.sin(S.dwell * .16) * a * w); camera.position.y += Math.sin(S.dwell * .21) * a * .35 * w; }
  const asp = W / H; camera.aspect = asp; if (asp < 1.35) camera.fov = clamp(2 * Math.atan(Math.tan(camera.fov * Math.PI / 360) * clamp(1.35 / asp, 1, 1.75)) * 180 / Math.PI, 10, 96); const ox = wide ? -.135 * S.shift : 0, oy = wide ? 0 : .19 * S.shift; if (Math.abs(ox) + Math.abs(oy) > .0005) camera.setViewOffset(W, H, ox * W, oy * H, W, H); else if (camera.view?.enabled) camera.clearViewOffset();
  if (S.k > 0) S.exp = finale.exposure(S.k); world.setHour(S.hour); const gy = world.T.ground(camera.position.x, camera.position.z), h = Math.max(1, camera.position.y - gy); camera.near = S.k > 0 ? finale.near(camera) : clamp(h * .05, .08, 20); camera.far = 30000; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  world.update(dt, time, camera); snow.update(camera, pipe.h, world.sky.skyE, S.k > 0 ? S.snow * (1 - smoothstep(0, .14, S.k)) : S.snow); finale.update(dt, time, camera, S.k);
  const e = world.sky.elev, dist = Math.hypot(camera.position.x - lx, camera.position.y - ly, camera.position.z - lz); speed = damp(speed, dt > 0 && dist < 200 ? dist / dt : 0, 5, dt); lx = camera.position.x; ly = camera.position.y; lz = camera.position.z;
  pipe.exposure = S.exp; pipe.sunDir.copy(world.sky.sunDir); pipe.sunCol.copy(world.sky.sunCol).multiplyScalar(.5); pipe.rays = .42 * smoothstep(-.6, 2.5, e) * (S.k > 0 ? 0 : 1); pipe.bloom = lerp(.045, .085, smoothstep(1, -5, e)); pipe.temp = lerp(.22, -.05, smoothstep(6, -6, e)); pipe.sat = 1.2; pipe.con = lerp(1.22, 1.15, smoothstep(2, -6, e)); pipe.fade = S.fade; pipe.white = smoothstep(0, 1, S.veil) * .94; pipe.vig = .26;
  if (!(S.k > 0)) { const tight = st && S.i === 5; pipe.aperture = damp(pipe.aperture, tight ? 5 : 0, 2, dt); if (pipe.aperture < .02) pipe.aperture = 0; pipe.focus = 7; pipe.maxCoc = 12; }
  pipe.render(time);
  sound.update(h, S.mode === 'free' ? free.v.length() : speed, smoothstep(170, 40, Math.hypot(camera.position.x - 20, camera.position.z) + h * 1.2), smoothstep(.5, .9, S.k), time); sound.pump();
  if (!body.classList.contains('noui') && S.mode !== 'load') { ui.tick(S.hour, e, 587 + camera.position.y, S.k); if (S.k < .3 && Math.abs(time - lastMap) > .033) { lastMap = time; map.draw(camera.position.x, camera.position.z, key[3] + look.x + look.dx, camera.fov * Math.PI / 360 * asp, S.mode === 'free' ? S.i : S.prog); } }
  // step down when the machine cannot keep up
  if (autoQ && q > 0 && S.mode !== 'load') { seen++; if (dt > 1 / 34) slow++; if (seen >= 90) { if (slow > 58) setQ(q - 1, false); seen = slow = 0; } }
}
// draw every place once behind the curtain, so that nothing has to be compiled or uploaded in flight
{ pipe.setSize(320, 180, 1); finale.resize(320, 180, q); const E0 = new Array(6).fill(0); for (let i = 0; i < 12; i++) { status(.97 + .03 * i / 12, 'Dau zăpada la o parte…'); if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0)); const s = STOPS[Math.min(i, 9)], k = i < 10 ? 0 : i === 10 ? .4 : .9; if (i < 10) for (let j = 0; j < 6; j++) E0[j] = route.stops[i].key[j]; else finale.camera(E0, k, .016, 1, 1.78); world.setHour(s.hour, true); place(camera, E0); camera.aspect = 16 / 9; camera.near = 1; camera.far = 30000; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if (i === 9) world.nearRange = 1e5; world.update(.016, 1 + i, camera); snow.update(camera, 180, world.sky.skyE, .5); finale.update(.016, 1 + i, camera, k); pipe.render(1 + i); } finale.leave(); finale.o.az = 0; finale.shaken = false; world.nearRange = undefined; resize(); }
status(1, ''); await new Promise((r) => setTimeout(r, 60)); requestAnimationFrame(frame); $('loader').classList.add('ready'); $('l-acts').hidden = false; if (params.has('auto') || params.has('go')) begin(false); else $('l-go').focus({ preventScroll: true });
