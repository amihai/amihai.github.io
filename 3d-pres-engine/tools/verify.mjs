#!/usr/bin/env node
// Opens a deck in a real Chrome, visits every slide, uses it like a person would, and reports what is wrong.
// No packages needed: Node 22+ and an installed Chrome, Edge or Chromium (or CHROME_PATH=...).
//
//   node tools/verify.mjs ../my-deck                 desktop
//   node tools/verify.mjs ../my-deck --mobile        desktop + phone upright + phone on its side
//   node tools/verify.mjs ../my-deck --slides 3,5    only these slides, no interaction tests (quick, while composing)
//   options: --only desktop|phone|side · --out <folder> · --q 0|1|2 · --headed (show the browser) · --size 1440x810
//
// It writes one picture per slide and sheet-*.jpg (all of them together), and prints their paths. LOOK AT THEM: the checks
// below catch broken things, only eyes catch ugly ones. Exit code 1 = something must be fixed.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { serve } from './serve.mjs';

const argv = process.argv.slice(2), flag = (n) => argv.includes(`--${n}`), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const VALUED = ['slides', 'only', 'out', 'q', 'size'], target = argv.find((a, i) => !a.startsWith('--') && !VALUED.includes((argv[i - 1] || '').slice(2)));
if (!target) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(2); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- where the deck is served from: high enough for every ../ in its index.html ----------
let base = target, server = null;
if (!/^https?:/.test(target)) {
  const dir = resolve(target);
  if (!existsSync(join(dir, 'index.html'))) { console.error(`No index.html in ${dir}`); process.exit(2); }
  const ups = Math.max(0, ...(readFileSync(join(dir, 'index.html'), 'utf8').match(/(\.\.\/)+/g) || []).map((m) => m.length / 3));
  let root = dir; for (let i = 0; i < Math.max(1, ups); i++) root = dirname(root);
  server = await serve(root);
  base = `${server.url}${relative(root, dir).split(/[\\/]/).map(encodeURIComponent).join('/')}/`;
}
const out = resolve(opt('out', join(tmpdir(), '3d-pres-verify', basename(resolve(target.replace(/^https?:\/\//, ''))))));
mkdirSync(out, { recursive: true });

// ---------- Chrome over the DevTools protocol ----------
function findChrome() {
  const P = process.platform, pf = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
  const list = [process.env.CHROME_PATH, ...(P === 'darwin' ? ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Google Chrome Canary', 'Brave Browser'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`)
    : P === 'win32' ? pf.flatMap((d) => [join(d, 'Google/Chrome/Application/chrome.exe'), join(d, 'Microsoft/Edge/Application/msedge.exe')]) : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'].flatMap((n) => [`/usr/bin/${n}`, `/snap/bin/${n}`]))];
  return list.find((p) => p && existsSync(p));
}
const exe = findChrome();
if (!exe) { console.error('No Chrome, Edge or Chromium found. Install one or set CHROME_PATH. Until then check the deck by hand: docs/VERIFY.md'); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), '3d-pres-chrome-'));
const chrome = spawn(exe, [...(flag('headed') ? [] : ['--headless=new']), '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--hide-scrollbars', '--disable-extensions',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--enable-unsafe-swiftshader', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--ignore-gpu-blocklist']), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const quit = (code) => { chrome.once('exit', () => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* still in use */ } process.exit(code); }); chrome.kill(); server?.server.close(); setTimeout(() => process.exit(code), 3000).unref(); };
const wsUrl = await new Promise((ok, no) => { let s = ''; chrome.stderr.on('data', (d) => { s += d; const m = s.match(/DevTools listening on (ws:\S+)/); if (m) ok(m[1]); }); chrome.on('exit', () => no(new Error(`Chrome did not start:\n${s.slice(-600)}`))); setTimeout(() => no(new Error('Chrome did not answer')), 20000).unref(); });
const ws = new WebSocket(wsUrl), waiting = new Map(), listeners = [];
await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
let id = 0;
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); } else for (const f of listeners) f(m); };
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { waiting.set(++id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

async function openPage({ w, h, dpr, phone }) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId), log = { errors: [], warnings: [], hosts: new Set() };
  listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params, add = (k, t) => { const l = log[k], x = String(t).slice(0, 400); if (!l.includes(x)) l.push(x); };
    if (m.method === 'Runtime.exceptionThrown') add('errors', p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(p.type)) add(p.type === 'error' ? 'errors' : 'warnings', p.args.map((a) => a.value ?? a.description ?? '').join(' '));
    if (m.method === 'Network.requestWillBeSent') { const h = new URL(p.request.url); if (/^http/.test(h.protocol) && h.host !== new URL(base).host) log.hosts.add(h.host); }
    if (m.method === 'Log.entryAdded' && (p.entry.level === 'error' || /GL_INVALID|WebGL: |WebGPU/i.test(p.entry.text))) add('errors', `${p.entry.text} ${p.entry.url || ''}`);
  });
  await Promise.all(['Page.enable', 'Runtime.enable', 'Log.enable', 'Network.enable'].map((m) => S(m)));
  await S('Network.setCacheDisabled', { cacheDisabled: true });
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: !!phone, screenWidth: w, screenHeight: h });
  if (phone) { await S('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await S('Emulation.setEmitTouchEventsForMouse', { enabled: false }); }
  const run = async (js) => { const r = await S('Runtime.evaluate', { expression: `(async () => (${js}))()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const until = async (js, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await run(js).catch(() => false)) return true; return false; };
  const KEYS = { ArrowRight: ['ArrowRight', 39], Escape: ['Escape', 27], a: ['KeyA', 65], p: ['KeyP', 80], w: ['KeyW', 87] };
  const key = async (k, hold = 40) => { const [code, vk] = KEYS[k], e = { key: k, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }; await S('Input.dispatchKeyEvent', { type: 'keyDown', ...e, ...(k.length === 1 ? { text: k } : {}) }); await wait(hold); await S('Input.dispatchKeyEvent', { type: 'keyUp', ...e }); };
  const click = async (sel) => {
    const r = await run(`(() => { const b = document.querySelector('${sel}'); if (!b) return null; const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y); return { x, y, w: r.width, h: r.height, ok: !!hit && b.contains(hit) }; })()`);
    if (!r || !r.ok) return { ...r, ok: false };
    if (phone) { await S('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] }); await S('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else for (const type of ['mousePressed', 'mouseReleased']) await S('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
    return r;
  };
  const drag = async (x0, y0, x1, y1, ms = 700) => {
    const n = 12, ev = (t, x, y) => (phone ? S('Input.dispatchTouchEvent', { type: { down: 'touchStart', move: 'touchMove', up: 'touchEnd' }[t], touchPoints: t === 'up' ? [] : [{ x, y }] }) : S('Input.dispatchMouseEvent', { type: { down: 'mousePressed', move: 'mouseMoved', up: 'mouseReleased' }[t], x, y, button: 'left', buttons: t === 'up' ? 0 : 1, clickCount: 1 }));
    await ev('down', x0, y0); for (let i = 1; i <= n; i++) { await ev('move', x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n); await wait(ms / n); } await ev('up', x1, y1);
  };
  const shot = async (file) => { writeFileSync(file, Buffer.from((await S('Page.captureScreenshot', { format: 'jpeg', quality: 84 })).data, 'base64')); return file; };
  return { S, log, run, until, key, click, drag, shot, close: () => send('Target.closeTarget', { targetId }) };
}

// ---------- one pass over the deck on one kind of screen ----------
const problems = [], notes = [], report = {};
const list = (s) => s.split(',').flatMap((p) => { const [a, b = a] = p.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i - 1); });

async function pass(name, view) {
  const pg = await openPage(view), bad = (m) => problems.push(`${name}: ${m}`), note = (m) => notes.push(`${name}: ${m}`), q = opt('q');
  const u = new URL(base); if (q !== undefined) u.searchParams.set('q', q);
  const t0 = Date.now();
  await pg.S('Page.navigate', { url: u.href });
  const up = await pg.until(`(window.__deck && window.__deck.ready) || document.querySelector('.dk-loader.failed')`, 120000), ready = up && (await pg.run('!!(window.__deck && window.__deck.ready)'));
  if (!ready) {
    bad(`the deck did not start: ${await pg.run(`document.querySelector('.dk-loader .status')?.textContent || document.body.innerText.slice(0, 300) || 'blank page'`).catch(() => 'blank page')}`);
    for (const e of pg.log.errors) bad(`console: ${e}`);
    return pg.close();
  }
  const loaded = ((Date.now() - t0) / 1000).toFixed(1), n = await pg.run('__deck.slides.length'), slides = opt('slides') ? list(opt('slides')).filter((i) => i >= 0 && i < n) : [...Array(n).keys()], rows = [];
  await pg.run(`(__deck.stopAuto(), __deck.hideHint(), document.querySelector('.dk-notice')?.remove(), 1)`);
  for (const i of slides) {
    await pg.run(`(__deck.place(${i}), 1)`);
    await wait(1500);
    const s = await pg.run(`({ ...__deck.probe(), subject: __deck.subject(), panel: __deck.panelFit(), title: (__deck.content(${i}).title || '').replace(/<[^>]+>/g, ''), stats: __deck.stats(), dwell: __deck.dwell(${i}), labels: __deck.calloutFit(), allowDark: !!__deck.content(${i}).allowDark })`), k = i + 1;
    s.file = await pg.shot(join(out, `${name}-${String(k).padStart(2, '0')}.jpg`));
    rows.push(s);
    s.n = k;
    if (!s.allowDark && (s.mean < 0.2 || s.dark > 0.55)) bad(`slide ${k} is too dark (mean brightness ${s.mean}): decks are bright by rule, see docs/REALISM.md`);
    else if (!s.allowDark && s.mean < 0.3) note(`slide ${k} is rather dark (mean brightness ${s.mean})`);
    if (s.contrast < 0.045) bad(`slide ${k} shows almost nothing (contrast ${s.contrast}): is the camera inside something, or looking at empty space?`);
    if (s.burnt > 0.45) note(`slide ${k} is burnt out over ${Math.round(s.burnt * 100)}% of the picture`);
    if (s.words && s.words < 2) bad(`slide ${k}: the words are hard to read over the picture (contrast ${s.words}:1): move the camera, use tone: 'dark', or a panel`);
    else if (s.words && s.words < 3) note(`slide ${k}: the words are weak over the picture (contrast ${s.words}:1, 3 is the minimum)`);
    for (const l of s.labels) bad(`slide ${k}: the label ${l}: change its side, dx or dy`);
    if (!s.subject.onScreen) bad(`slide ${k}: the subject (look) is off screen`);
    if (s.subject.covered) bad(`slide ${k}: the panel covers the subject`);
    if (!s.panel.inside) bad(`slide ${k}: the text runs off the screen (${s.panel.w}x${s.panel.h})`);
    if (s.panel.hitsHud) bad(`slide ${k}: the text runs under the controls`);
    if (s.panel.overflow > 2) (view.phone ? note : bad)(`slide ${k}: ${s.panel.overflow}px of text have to be scrolled; shorten it${view.phone ? ' or give the slide a shorter mobile: { body }' : ''}`);
  }
  if (!opt('slides')) await use(pg, name, view, n, bad, note);
  for (const e of pg.log.errors) bad(`console error: ${e}`);
  for (const w of pg.log.warnings) note(`console warning: ${w}`);
  if (pg.log.hosts.size) note(`needs the internet for ${[...pg.log.hosts].join(', ')}: keep a copy in the deck if it will be shown on a stage`);
  const st = rows.at(-1)?.stats || {}, soft = /swiftshader|llvmpipe/i.test(st.gpu || '');
  if (soft) note('software rendering: frame rates from this machine mean nothing');
  else { const slow = Math.min(...rows.map((r) => r.stats.fps)); if (slow < 34) note(`only ${slow} frames per second on the slowest slide (${st.gpu})`); }
  const heavy = Math.max(...rows.map((r) => r.stats.calls)), tris = Math.max(...rows.map((r) => r.stats.triangles));
  if (heavy > (view.phone ? 400 : 1200)) note(`${heavy} draw calls: merge geometry or use Instances`);
  if (tris > (view.phone ? 1.5e6 : 5e6)) note(`${(tris / 1e6).toFixed(1)} million triangles${view.phone ? ' on a phone' : ''}`);
  // everything on one sheet
  const cols = view.w > view.h ? Math.min(3, rows.length) : Math.min(5, rows.length), cw = view.w > view.h ? 640 : 320;
  const cells = rows.map((r, i) => `<figure><img src="data:image/jpeg;base64,${readFileSync(r.file).toString('base64')}"><figcaption>${slides[i] + 1}. ${r.title} · light ${r.mean} · ${r.stats.fps} fps</figcaption></figure>`).join('');
  await pg.S('Emulation.setTouchEmulationEnabled', { enabled: false });
  await pg.S('Emulation.setDeviceMetricsOverride', { width: cols * (cw + 10) + 10, height: 400, deviceScaleFactor: 1, mobile: false });
  await pg.S('Page.navigate', { url: 'about:blank' });
  await pg.run(`(document.documentElement.innerHTML = ${JSON.stringify(`<body style="margin:10px 0 0 10px;background:#fff;font:13px system-ui"><style>figure{float:left;margin:0 10px 10px 0;width:${cw}px}img{width:100%;display:block}figcaption{padding:4px 2px;white-space:nowrap;overflow:hidden}</style>${cells}</body>`)}, Promise.all([...document.images].map((i) => i.decode())).then(() => 1))`);
  const { cssContentSize: c } = await pg.S('Page.getLayoutMetrics'), sheet = join(out, `sheet-${name}.jpg`);
  writeFileSync(sheet, Buffer.from((await pg.S('Page.captureScreenshot', { format: 'jpeg', quality: 80, captureBeyondViewport: true, clip: { x: 0, y: 0, width: c.width, height: c.height, scale: 1 } })).data, 'base64'));
  report[name] = { loaded, tier: st.tier, pixels: st.pixels, gpu: st.gpu, slides: rows.map(({ file, stats, ...r }) => ({ ...r, file, fps: stats.fps, calls: stats.calls, triangles: stats.triangles })), sheet };
  await pg.close();
}

// ---------- the promises every deck makes: next, auto, Esc to explore, P to come back ----------
async function use(pg, name, view, n, bad, note) {
  const idle = `__deck.mode === 'present' && !__deck.director.moving`, box = async (act) => pg.run(`(() => { const b = document.querySelector('[data-act="${act}"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, hit: b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }; })()`);
  await pg.run('(__deck.place(0), 1)');
  for (const act of ['prev', 'next', 'auto', 'explore']) { const b = await box(act); if (!b) bad(`the ${act} button is missing`); else if (!b.inside || !b.hit) bad(`the ${act} button cannot be reached`); else if (view.phone && Math.min(b.w, b.h) < 40) note(`the ${act} button is small for a finger (${Math.round(b.w)}x${Math.round(b.h)})`); }
  if (n > 1) {
    if (view.phone) await pg.drag(view.w * 0.8, view.h * 0.3, view.w * 0.2, view.h * 0.3, 160); else await pg.key('ArrowRight');
    if (!(await pg.until(`__deck.index === 1 && ${idle} && document.querySelector('.dk-panel.visible')`, 15000))) bad(`${view.phone ? 'a swipe' : '→'} does not lead to slide 2`);
    // auto, with short stops so that the test does not take minutes
    await pg.run(`(() => { __deck.place(0); __deck._dwell = __deck.dwell; __deck.dwell = () => 1; return 1; })()`);
    if (view.phone) await pg.click('[data-act="auto"]'); else await pg.key('a');
    if (!(await pg.until('__deck.auto.on', 1500))) bad('Auto does not switch on');
    else { if (!(await pg.until('__deck.index === 1', 12000))) bad('Auto is on, but does not go to the next slide'); if (!(await pg.run(`document.querySelector('.dk-badge').classList.contains('show')`))) bad('nothing shows that Auto is running'); }
    await pg.run('(__deck.stopAuto(), __deck.dwell = __deck._dwell, 1)');
    await pg.until(idle, 15000);
  }
  await pg.run(`(__deck.place(0), 1)`);
  const home = await pg.run('__deck.camera.position.toArray()'), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  if (view.phone) await pg.click('[data-act="explore"]'); else await pg.key('Escape');
  if (!(await pg.until(`__deck.mode === 'explore' && !__deck.veil.fn`, 3000))) return bad(`${view.phone ? 'Explore' : 'Esc'} does not open explore mode`);
  await wait(700);
  const from = await pg.run('__deck.camera.position.toArray()');
  if (view.phone) await pg.drag(view.w * 0.2, view.h * 0.6, view.w * 0.2, view.h * 0.6 - 60, 1100);
  else { const orbit = (await pg.run('__deck.exploreMode')) === 'orbit'; if (orbit) await pg.drag(view.w * 0.5, view.h * 0.45, view.w * 0.3, view.h * 0.5, 600); else await pg.key('w', 1100); }
  await wait(250);
  const moved = far(from, await pg.run('__deck.camera.position.toArray()'));
  if (moved < 0.02 * Math.max(1, await pg.run('__deck.director.idle.dist'))) bad('in explore mode the camera does not move');
  await pg.shot(join(out, `${name}-explore.jpg`));
  if (view.phone) await pg.click('[data-act="back"]'); else await pg.key('p');
  if (!(await pg.until(`${idle} && document.querySelector('.dk-panel.visible')`, 12000))) bad(`${view.phone ? 'Back' : 'P'} does not return to the slides`);
  else { const d = far(home, await pg.run('__deck.camera.position.toArray()')); if (d > 0.3 + 0.01 * (await pg.run('__deck.director.idle.dist'))) bad(`after exploring, the camera is ${d.toFixed(2)} m away from its place on the slide`); }
  if (!view.phone) for (const p of await pg.run('__deck.checkPaths()')) bad(`the way from slide ${p.from} to ${p.to} passes through something solid at ${p.at.join(', ')}: add a via point`);
}

try {
  const [w, h] = opt('size', '1440x810').split('x').map(Number), only = opt('only');
  const VIEWS = { desktop: { w, h, dpr: 1 }, phone: { w: 390, h: 844, dpr: 3, phone: true }, side: { w: 844, h: 390, dpr: 3, phone: true } };
  for (const k of only ? only.split(',') : flag('mobile') ? ['desktop', 'phone', 'side'] : ['desktop']) await pass(k, VIEWS[k]);
} catch (e) { problems.push(`the check itself failed: ${e.message}`); }

writeFileSync(join(out, 'report.json'), JSON.stringify({ problems, notes, ...report }, null, 2));
for (const [k, r] of Object.entries(report)) {
  console.log(`\n${k}: ready in ${r.loaded} s, ${r.pixels} px, quality ${r.tier}, ${r.gpu}`);
  for (const s of r.slides) console.log(`  ${String(s.n).padStart(2)} light ${s.mean.toFixed(2)}  contrast ${s.contrast.toFixed(2)}  ${String(s.fps).padStart(3)} fps  ${String(s.calls).padStart(4)} calls  ${(s.triangles / 1e6).toFixed(2)}M tris  text ${Math.round(s.panel.area * 100)}%  auto ${s.dwell.toFixed(0)} s  ${s.title}`);
}
if (notes.length) console.log(`\nWorth a look:\n${notes.map((t) => `  - ${t}`).join('\n')}`);
console.log(problems.length ? `\nTO FIX (${problems.length}):\n${problems.map((t) => `  x ${t}`).join('\n')}` : '\nNo problems found by the checks.');
console.log(`\nNow look at the pictures:\n${Object.values(report).map((r) => `  ${r.sheet}`).join('\n')}\n  single slides: ${out}`);
quit(problems.length ? 1 : 0);
