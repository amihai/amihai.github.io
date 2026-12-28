#!/usr/bin/env node
// Starts a new presentation: a folder of its own with the slides, the scene, a copy of the engine and only the assets it uses.
// It works without internet and without this folder, and later changes to the engine cannot break it.
//
//   node tools/new-deck.mjs ../my-deck --from studio --title "My deck" --mobile --no-sound
//
//   --from       landscape | studio | process | gallery | shore    the example that is closest (see docs/COOKBOOK.md)
//   --mobile | --no-mobile    ASK THE USER: should it work on phones too?
//   --sound  | --no-sound     ASK THE USER: should it have sound?
//   --title "..."   --lang en
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = resolve(dirname(fileURLToPath(import.meta.url)), '..'), argv = process.argv.slice(2), has = (n) => argv.includes(`--${n}`), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const die = (m, code = 2) => { console.error(m); process.exit(code); };
const templates = readdirSync(join(HOME, 'templates')).filter((t) => existsSync(join(HOME, 'templates', t, 'index.html')));
const target = argv.find((a, i) => !a.startsWith('--') && !['from', 'title', 'lang'].includes((argv[i - 1] || '').slice(2)));
if (!target) die(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 11).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));

const ask = [];
if (has('mobile') === has('no-mobile')) ask.push('  Should it work on phones too?      then pass --mobile or --no-mobile');
if (has('sound') === has('no-sound')) ask.push('  Should it have sound?              then pass --sound or --no-sound');
if (ask.length) die(`Ask the user first (these answers are theirs, do not guess):\n${ask.join('\n')}`);
const from = opt('from');
if (!templates.includes(from)) die(`--from must be one of: ${templates.join(', ')}`);
const dir = resolve(target), title = opt('title', basename(dir)), mobile = has('mobile'), sound = has('sound');
if (existsSync(dir) && readdirSync(dir).length) die(`${dir} already exists and is not empty`);
if (!relative(HOME, dir).startsWith('..')) die('Create the deck outside the engine folder, for example ../my-deck');

// ---------- the example, with its paths turned to the deck's own copies ----------
const T = join(HOME, 'templates', from), files = [], walk = (d, f) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p, f); else f(p); } };
mkdirSync(dir, { recursive: true });
cpSync(T, dir, { recursive: true });
walk(dir, (p) => { if (/\.(js|html|css)$/.test(p)) files.push(p); });
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), js = (s) => JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'");
for (const p of files) {
  let s = readFileSync(p, 'utf8').replaceAll('../../engine/', 'engine/').replaceAll('../../assets/', 'assets/');
  if (p.endsWith('index.html')) s = s.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`).replace(/<html lang="[^"]*">/, `<html lang="${opt('lang', 'en')}">`).replaceAll('"engine/', '"./engine/');
  if (basename(p) === 'main.js') {
    s = s.replace(/^(  title: ).*$/m, (_, a) => `${a}'${js(title)}',`).replace(/^  mobile: .*$/m, `  mobile: ${mobile},${' '.repeat(mobile ? 22 : 21)}// the user's answer`);
    const audio = s.match(/^  audio: (.*?),?\s*(\/\/.*)?$/m), keep = audio && audio[1] !== 'false' ? audio[1].replace(/,$/, '') : '{ pad: 0.5 }';
    s = s.replace(/^  audio: .*$/m, () => `  audio: ${sound ? keep : 'false'},   // the user's answer${sound ? '' : ': no sound, so there is no sound button either'}`);
  }
  writeFileSync(p, s);
}

// ---------- the engine, without what this deck does not load ----------
cpSync(join(HOME, 'engine'), join(dir, 'engine'), { recursive: true });
const all = files.map((p) => readFileSync(p, 'utf8')).join('\n'), V = join(dir, 'engine/vendor/three');
if (!all.includes('three.webgpu.js')) for (const f of ['three.webgpu.js', 'three.tsl.js', 'addons/tsl', 'addons/lighting']) rmSync(join(V, f), { recursive: true, force: true });

// ---------- the assets it uses, and where they come from ----------
const used = [], lib = join(HOME, 'assets');
for (const f of readdirSync(join(lib, 'tex'))) { const m = f.match(/^(.+)_([a-z]+)\.\w+$/); if (m && new RegExp(`\\b${m[1]}:\\s*'[^']*\\b${m[2]}\\b`).test(all)) used.push(`tex/${f}`); }
for (const f of readdirSync(join(lib, 'models'))) if (new RegExp(`['"\`]${f.replace(/\.\w+$/, '')}['"\`]`).test(all)) used.push(`models/${f}`);
for (const f of used) { mkdirSync(dirname(join(dir, 'assets', f)), { recursive: true }); cpSync(join(lib, f), join(dir, 'assets', f)); }
const names = new Set(used.map((f) => basename(f).replace(/\.\w+$/, '').replace(/_(diff|nor|rough|arm|ao|disp)$/, '')));
const credits = readFileSync(join(lib, 'CREDITS.md'), 'utf8').split('\n').filter((l) => { const m = l.match(/^- \*\*(.+?)\*\*/); return m && names.has(m[1]); });
if (used.length) writeFileSync(join(dir, 'assets', 'CREDITS.md'), `# Where the assets come from\n\n${credits.join('\n')}\n`);

let bytes = 0; walk(dir, (p) => { bytes += statSync(p).size; });
const here = relative(process.cwd(), dir) || '.', tools = relative(process.cwd(), join(HOME, 'tools'));
console.log(`Created ${here} from "${from}": ${(bytes / 1e6).toFixed(1)} MB, phones ${mobile ? 'yes' : 'no'}, sound ${sound ? 'yes' : 'no'}.
  slides   ${join(here, 'src/slides.js')}      words, camera, light
  scene    ${join(here, 'src/world.js')}       the place or the object
  setup    ${join(here, 'src/main.js')}        title, fonts, colours, how to explore
See it:    node ${join(tools, 'serve.mjs')} ${here} 8000
Check it:  node ${join(tools, 'verify.mjs')} ${here}${mobile ? ' --mobile' : ''}   then LOOK at the pictures it writes`);
