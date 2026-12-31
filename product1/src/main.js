import { createDeck } from '@engine';
import { slides } from './slides.js';
import { ORDER, buildWorld } from './world.js';
import { WatchSound } from './sound.js';
import { sheet } from './sheet.js';

// the edition that was chosen. It is remembered from the moment it is picked until the page is closed; ?edition=forest starts with one
const query = new URLSearchParams(location.search).get('edition'), ears = [];
const shop = { key: ORDER.includes(query) ? query : 'glacier', on: (f) => ears.push(f), choose(k) { if (k === shop.key) return; shop.key = k; const u = new URL(location.href); u.searchParams.set('edition', k); history.replaceState(null, '', u); for (const f of ears) f(k); } };

const deck = await createDeck({
  title: 'AEVUM Meridian A1', brand: 'AEVUM', loader: { kicker: 'AEVUM', title: 'Meridian A1' },
  slides: slides(shop), build: (ctx) => buildWorld(ctx, shop), mobile: true, audio: new WatchSound({ pad: 0.22, reverb: 0.1, volume: 0.9 }),
  explore: { mode: 'orbit', min: 0.16, max: 1.5, floor: 0.03 }, near: 0.02, far: 40, auto: { min: 7, max: 16 },
  state: { night: 0, apart: 0, open: 0, bench: 0, pace: 1, sway: 0, aim: [0, 0.15, 0] }, rates: { night: 1.5, apart: 1.7, open: 1.9, pace: 1.6, bench: 6, sway: 1.2, aim: 2.2 },
  labels: { hint: '<kbd>→</kbd> next · <kbd>A</kbd> auto · <kbd>Esc</kbd> turn it yourself · <kbd>M</kbd> sound', explore: 'Turn it', exploring: 'In your hands' },
  theme: { skin: 'bare', heroTone: 'dark', accent: '#97340f', ink: '#121416', paper: '#f7f7f5', dip: '#e9e8e5', light: '#f4fbff', fontTitle: '"Instrument Serif", Georgia, serif', titleWeight: 400, titleTracking: '-0.008em' },
  fonts: ['400 40px "Instrument Serif"', '400 16px "Inter"', '500 16px "Inter"', '600 16px "Inter"'],
});
const { world, root, canvas, director } = deck;

// a jump to another place is a cut; coming back from turning the watch is a glide
const go = director.goTo.bind(director), over = director.jump.bind(director); let same = false;
director.goTo = (j, o) => { same = j === director.index; return go(j, o); };
director.jump = (from, to) => (same ? over(from, to) : director.cut(to));

// ---------- three watches to choose from: labels under them, or a click on the watch itself
const paperIn = document.createElement('div'); paperIn.className = 'paper-in'; root.appendChild(paperIn);
const tags = document.createElement('div'); tags.className = 'tags'; root.appendChild(tags);
tags.innerHTML = ORDER.map((k) => `<button type="button" data-edition="${k}"><b>${world.names[k].name}</b><span>${world.names[k].metal}</span></button>`).join('');
const tag = Object.fromEntries([...tags.children].map((b) => [b.dataset.edition, b]));
const mark = () => { for (const b of root.querySelectorAll('[data-edition]')) b.setAttribute('aria-pressed', String(b.dataset.edition === shop.key)); };
function choose(k) {
  deck.audio?.start(); if (k === shop.key) return; deck.audio?.pick(); deck.stopAuto();
  const swap = () => { shop.choose(k); mark(); if (deck.index === deck.slides.length - 1) deck.showPanel(deck.index); };
  if (deck.content(deck.index).place === 'row') swap(); else deck.blink(swap);
}
canvas.addEventListener('click', (e) => { const k = deck.mode === 'present' && !director.moving && world.pick(e.clientX, e.clientY); if (k) { e.stopImmediatePropagation(); choose(k); } }, true);
root.addEventListener('touchend', (e) => { if (e.target === canvas && deck.mode === 'present' && !director.moving) touch = e.changedTouches[0]; }, { passive: true }); let touch = null;
canvas.addEventListener('click', () => { if (touch) { const k = world.pick(touch.clientX, touch.clientY); touch = null; if (k) choose(k); } });
canvas.addEventListener('pointermove', (e) => { canvas.style.cursor = deck.mode === 'present' && world.pick(e.clientX, e.clientY) ? 'pointer' : ''; });
root.addEventListener('click', (e) => {
  const b = e.target.closest('[data-edition], [data-do]'); if (!b) return;
  if (b.dataset.edition) choose(b.dataset.edition); else if (b.dataset.do === 'turn') deck.enterExplore(); else if (b.dataset.do === 'sheet') paper.open();
});
const paper = sheet(root, shop, world.names), draw = world.update;
world.update = (dt, time, d) => {
  draw(dt, time, d);
  const on = deck.mode === 'present' && !director.moving && deck.content(deck.index).place === 'row'; tags.classList.toggle('on', on);
  const under = deck.content(deck.index).paperIn; if (under) paperIn.classList.toggle('deep', under === 'deep');
  paperIn.classList.toggle('on', !!under && deck.panel.classList.contains('visible') && !root.classList.contains('noui'));
  if (on || tags.dataset.was) for (const k of ORDER) { const p = world.show[k].g.position, s = deck.toScreen(p.clone().setY(0).setZ(p.z + 0.1)); tag[k].style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) translateX(-50%)`; }
  tags.dataset.was = on ? '1' : '';
};
mark();
