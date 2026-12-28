#!/usr/bin/env node
// Brings textures, models and photos from the web into a deck, under the names the engine expects, and writes down where
// they came from (assets/CREDITS.md). It is not tied to any site: look for the best source first, then use whichever fits.
//
//   node tools/fetch-asset.mjs search "oiled oak"                                  ideas from the free libraries that answer
//   node tools/fetch-asset.mjs ../my-deck https://site/file.zip --as oak --license "CC0 1.0" --page https://site/oak
//   node tools/fetch-asset.mjs ../my-deck ambientcg:Wood049 --as oak               shortcuts for two CC0 libraries
//   node tools/fetch-asset.mjs ../my-deck polyhaven:rock_wall_10 --as wall
//   options: --res 1k|2k (default 1k) · --only diff,nor,rough
//
// A direct link can be an image, a .glb, an .hdr or a .zip with texture maps. --license and --page are required for it: read
// the licence on the page itself. Good for a public deck: CC0, public domain, CC BY (credit it on the last slide). Not good:
// "personal use only", "editorial use", no licence at all.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';

const argv = process.argv.slice(2), opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const words = argv.filter((a, i) => !a.startsWith('--') && !(argv[i - 1] || '').startsWith('--')), UA = { 'User-Agent': '3d-pres-engine (deck asset fetcher)' };
const res = opt('res', '1k').toLowerCase(), only = opt('only')?.split(',');
const die = (m) => { console.error(m); process.exit(1); };
if (words.length < 2) die(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 15).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));

async function get(url, as = 'buffer') {
  const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText} for ${url}`);
  return as === 'json' ? r.json() : Buffer.from(await r.arrayBuffer());
}

// ---------- search: every library is asked, those that do not answer are skipped ----------
if (words[0] === 'search') {
  const q = words.slice(1).join(' ').toLowerCase(), terms = q.split(/\s+/), size = (x, y) => (x && y ? `  one tile = ${x} x ${y} cm` : '');
  const sources = {
    'ambientCG (CC0)': async () => (await get(`https://ambientcg.com/api/v2/full_json?q=${encodeURIComponent(q)}&type=Material&limit=12&sort=popular&include=dimensionsData,tagData`, 'json')).foundAssets.map((a) => `ambientcg:${a.assetId}${size(a.dimensionX, a.dimensionY)}  ${(a.tags || []).filter((t) => /^[a-z]{3,}$/.test(t)).slice(0, 7).join(', ')}`),
    'Poly Haven (CC0)': async () => Object.entries(await get('https://api.polyhaven.com/assets', 'json')).map(([k, v]) => [terms.filter((t) => `${k} ${v.name} ${(v.tags || []).join(' ')} ${(v.categories || []).join(' ')}`.toLowerCase().includes(t)).length, k, v]).filter(([n]) => n === terms.length).slice(0, 12).map(([, k, v]) => `polyhaven:${k}  ${['HDRI', 'texture', 'model'][v.type]}${size(...(v.dimensions || []).map((d) => Math.round(d / 10)))}  ${(v.tags || []).slice(0, 6).join(', ')}`),
  };
  for (const [name, f] of Object.entries(sources)) { try { const l = await f(); console.log(`\n${name}\n${l.length ? l.map((x) => `  ${x}`).join('\n') : '  nothing'}`); } catch (e) { console.log(`\n${name}\n  not answering (${e.message})`); } }
  console.log(`
These two are only the ones with an open interface. Search the web as well, often there is something closer to the subject:
  textures   3dtextures.me (CC0), cgbookcase.com (CC0), sharetextures.com (free, no re-sharing of the files)
  models     3d.si.edu (Smithsonian, filter CC0), science.nasa.gov/3d-resources, sketchfab.com (filter Downloadable + CC0 / CC BY), poly.pizza
  pictures   commons.wikimedia.org, metmuseum.org and rijksmuseum.nl open access, unsplash.com (own licence), nasa.gov
  the real thing   the maker's press kit, a CAD file or photos the user can give you
Then: node tools/fetch-asset.mjs <deck> <direct link> --as <name> --license "<licence>" --page <page>`);
  process.exit(0);
}

// ---------- which map is this file? ----------
const mapOf = (f) => { const n = f.toLowerCase(); return /(_|-|\b)(dx|directx)|normaldx/.test(n) ? null : /normal|_nor|nrm/.test(n) ? 'nor' : /_arm|_orm/.test(n) ? 'arm' : /rough/.test(n) ? 'rough' : /ambientocclusion|_ao|occlusion/.test(n) ? 'ao' : /metal/.test(n) ? 'metal' : /disp|height|bump/.test(n) ? 'disp' : /color|colour|albedo|diff|basecol/.test(n) ? 'diff' : null; };
function unzip(buf) {
  const files = [];
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  for (let i = 0, p = buf.readUInt32LE(end + 16), n = buf.readUInt16LE(end + 10); i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), ln = buf.readUInt16LE(p + 28), le = buf.readUInt16LE(p + 30), lc = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42), name = buf.toString('utf8', p + 46, p + 46 + ln);
    const s = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), raw = buf.subarray(s, s + size);
    if (!name.endsWith('/')) files.push({ name, data: () => (method ? inflateRawSync(raw) : raw) });
    p += 46 + ln + le + lc;
  }
  return files;
}

const deck = resolve(words[0]), what = words[1], assets = existsSync(join(deck, 'assets')) || existsSync(join(deck, 'index.html')) ? join(deck, 'assets') : deck;
const out = [], note = { source: '', license: opt('license', ''), page: opt('page', ''), extra: '' };
let name = opt('as');
const save = (dir, file, data) => { mkdirSync(join(assets, dir), { recursive: true }); writeFileSync(join(assets, dir, file), data); out.push(`${dir}/${file} (${Math.round(data.length / 1024)} KB)`); if (data.length > 2.5e6) console.warn(`  ${file} is heavy for the web: use --res 1k or resize it`); };
const want = (m) => m && (!only || only.includes(m)) && (only || !['disp', 'ao', 'metal'].includes(m));
const saveMap = (m, f, data) => save('tex', `${name}_${m}${extname(f).toLowerCase().replace('.jpeg', '.jpg')}`, data);
function fromZip(buf) {
  const files = unzip(buf), glb = files.find((f) => /\.glb$/i.test(f.name));
  if (glb) return save('models', `${name}.glb`, glb.data());
  for (const f of files) { const m = /\.(jpe?g|png|webp)$/i.test(f.name) ? mapOf(f.name) : null; if (want(m)) saveMap(m, f.name, f.data()); }
  if (!out.length) die(`No texture maps recognised in the archive:\n${files.map((f) => `  ${f.name}`).join('\n')}`);
}

try {
  if (what.startsWith('ambientcg:')) {
    const id = what.slice(10); name ||= id.toLowerCase();
    Object.assign(note, { source: `ambientCG "${id}"`, license: 'CC0 1.0', page: `https://ambientcg.com/a/${id}` });
    fromZip(await get(`https://ambientcg.com/get?file=${id}_${res.toUpperCase()}-JPG.zip`));
    const a = (await get(`https://ambientcg.com/api/v2/full_json?id=${id}&include=dimensionsData`, 'json').catch(() => null))?.foundAssets?.[0];
    if (a?.dimensionX) note.extra = `one tile = ${a.dimensionX / 100} m`;
  } else if (what.startsWith('polyhaven:')) {
    const id = what.slice(10), f = await get(`https://api.polyhaven.com/files/${id}`, 'json'), info = await get(`https://api.polyhaven.com/info/${id}`, 'json').catch(() => ({})); name ||= id;
    Object.assign(note, { source: `Poly Haven "${info.name || id}"`, license: 'CC0 1.0', page: `https://polyhaven.com/a/${id}` });
    const pick = (o) => o?.[res] || o?.['1k'] || (o && Object.values(o)[0]);
    if (f.hdri) save('hdri', `${name}.hdr`, await get(pick(f.hdri).hdr.url));
    else if (info.type === 2) {
      const g = pick(f.gltf).gltf;                                    // a .gltf with its files next to it
      save(`models/${name}`, `${name}.gltf`, await get(g.url));
      for (const [p, x] of Object.entries(g.include)) { mkdirSync(join(assets, 'models', name, p, '..'), { recursive: true }); writeFileSync(join(assets, 'models', name, p), await get(x.url)); }
      console.log(`  load it with A.model('models/${name}/${name}.gltf')`);
    } else for (const [k, m] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['Rough', 'rough'], ['arm', 'arm'], ['AO', 'ao'], ['Displacement', 'disp']]) { const u = pick(f[k])?.jpg?.url; if (u && (only ? only.includes(m) : m !== 'arm' && want(m))) saveMap(m, u, await get(u)); }
    if (info.dimensions?.[0] && info.type === 1) note.extra = `one tile = ${+(info.dimensions[0] / 1000).toFixed(2)} m`;
  } else {
    if (!/^https?:/.test(what)) die(`"${what}" is neither a link nor ambientcg:<id> nor polyhaven:<id>`);
    if (!note.license || !note.page) die('For a direct link, say where it comes from: --license "CC0 1.0" --page https://...  (open the page and read the licence first)');
    const url = new URL(what), file = url.pathname.split('/').pop(), ext = extname(file).toLowerCase(), data = await get(what);
    name ||= file.replace(/\.\w+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    note.source = url.hostname;
    if (data.readUInt32LE(0) === 0x04034b50) fromZip(data);
    else if (data.toString('latin1', 0, 4) === 'glTF') save('models', `${name}.glb`, data);
    else if (/\.(hdr|exr)$/.test(ext)) save('hdri', name + ext, data);
    else if (data[0] === 0xff || data[0] === 0x89 || data.toString('latin1', 8, 12) === 'WEBP') { const m = mapOf(file); if (m) saveMap(m, file || 'x.jpg', data); else save('img', name + (data[0] === 0x89 ? '.png' : data[0] === 0xff ? '.jpg' : '.webp'), data); }
    else die(`This link gives neither an image nor a model (it starts with "${data.toString('latin1', 0, 40).replace(/\s+/g, ' ')}"). Is it a page instead of the file?`);
  }
} catch (e) { die(`Could not get it: ${e.message}\nTry another source: node tools/fetch-asset.mjs search "..." and a web search.`); }

const file = join(assets, 'CREDITS.md'), line = `- **${name}**: ${note.source}, ${note.license}, ${note.page}${note.extra ? ` (${note.extra})` : ''}`;
const old = existsSync(file) ? readFileSync(file, 'utf8').trimEnd() : '# Where the assets come from\n';
writeFileSync(file, `${old.split('\n').filter((l) => !l.startsWith(`- **${name}**:`)).join('\n').trimEnd()}\n${old.includes('\n- **') ? '' : '\n'}${line}\n`);
console.log(`Saved in ${assets}:\n${out.map((o) => `  ${o}`).join('\n')}\n${line.slice(2)}`);
