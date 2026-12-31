// AEVUM Meridian A1: nine pictures. AEVUM is a fictional brand, made for this presentation.
// place: 'table' (default), 'sea' or 'row' (the three editions). The change is a cut, so nothing appears or vanishes in view.
import { EDITIONS } from './finish.js';
const Cap = (t) => t[0].toUpperCase() + t.slice(1);
const HERE = [0, 0.15, 0], BENCH = [1.5, 0.12, 0], DIAL = [0, 0.19, 0.02];

export const slides = (shop) => {
  const E = () => EDITIONS[shop.key];
  return [
    {
      layout: 'left', kicker: 'AEVUM', title: 'Meridian A1', subtitle: 'Time, made visible.', panelClass: 'first',
      get body() { return `A 39 mm automatic chronometer in ${E().word}, finished by hand.`; },
      after: { at: 6.6, text: 'Now set to your time: <b class="now"></b>' },
      pos: [0.24, 0.27, 0.95], look: DIAL, fov: 27, fit: ['top', 'foot', 'west', 'crown'], sun: [48, 215], state: { aim: HERE }, act: 7, mobile: { body: '' },
    },
    {
      layout: 'left', kicker: 'The case', get title() { return `${Cap(E().word)}, shaped for the wrist`; },
      body: 'Brushed flanks, polished edges, and lugs that bend down so that it lies flat.',
      get specs() { return [['Diameter', '39 mm'], ['Thickness', '11.2 mm'], ['Lug to lug', '48 mm'], shop.key === 'glacier' ? ['Head weight', '58 g'] : ['Strap width', '20 mm']]; },
      pos: [0.52, 0.27, 0.27], look: [0, 0.165, -0.085], fov: 27, fit: ['top', 'base', 'west', 'crown', 'back'], fitMargin: 0.045, sun: [46, 238], aperture: 3, focus: [0.05, 0.2, 0.05], duration: 3.2, state: { aim: HERE }, mobile: { body: '' },
    },
    {
      layout: 'left', kicker: 'The dial', title: 'A sunburst that follows the light',
      body: 'Brushed from the centre out, then lacquered in seven layers. Every marker is cut like a stone.',
      pos: [-0.02, 0.33, 0.55], look: DIAL, fov: 27, fit: ['north', 'south', 'west', 'crown'], fitMargin: -0.05, sun: [50, 205], duration: 3, act: 9, state: { aim: HERE, sway: 1 }, mobile: { fit: ['north', 'base', 'west', 'crown'], fitMargin: 0.02 },
    },
    {
      layout: 'left', kicker: 'After dark', title: 'Then the lights go out', tone: 'light', allowDark: true,
      body: 'Grade X1 lume, charged by daylight, legible for up to eight hours.',
      pos: [-0.02, 0.33, 0.55], look: DIAL, fov: 27, fit: ['north', 'south', 'west', 'crown'], fitMargin: -0.05, sun: [50, 205], duration: 2.2, state: { aim: HERE, night: 1 }, mobile: { fit: ['north', 'base', 'west', 'crown'], fitMargin: 0.02 },
    },
    {
      layout: 'left', kicker: 'Calibre A1', title: '182 parts, one heartbeat',
      body: 'Pearled plate, Geneva stripes, blued screws: made and finished in our own workshop.',
      specs: [['Jewels', '28'], ['Power reserve', '72 hours'], ['Frequency', '4 Hz'], ['Winding', 'Automatic']],
      pos: [1.22, 0.68, 1.0], look: [1.5, 0.21, 0], fov: 27, fit: ['bL', 'bR', 'bN', 'bF', 'bT'], fitMargin: 0.035, sun: [50, 138], via: [[0.34, 0.62, 1.95], [0.95, 0.8, 2.15]], duration: 4.6, follow: 0,
      state: { aim: [1.5, 0.2, 0], pace: 0.125, apart: 1, bench: 1 }, act: 4, calloutsAt: 1.2,
      callouts: [
        { at: 'glass', text: 'Sapphire case back', side: 'left', dx: 30, dy: -34 }, { at: 'rotor', text: 'Rotor, tungsten rim', side: 'right', dx: 40, dy: -36 },
        { at: 'bridges', text: 'Bridges, Geneva stripes', side: 'right', dx: 40, dy: -20 }, { at: 'balance', text: 'Balance, free-sprung', side: 'left', dx: 56, dy: 0 },
        { at: 'train', text: 'Going train', side: 'right', dx: 80, dy: 10 }, { at: 'plate', text: 'Main plate, pearled', side: 'left', dx: 50, dy: 20 },
      ],
      mobile: { body: '', callouts: [{ at: 'rotor', text: 'Rotor', side: 'right', dx: 74, dy: -20 }, { at: 'bridges', text: 'Bridges', side: 'right', dx: 60, dy: -10 }, { at: 'balance', text: 'Balance', side: 'left', dx: 90, dy: 0 }, { at: 'plate', text: 'Plate', side: 'left', dx: 90, dy: 0 }] },
    },
    {
      layout: 'left', kicker: 'Precision', title: '−2 / +3 seconds a day', paperIn: true,
      body: 'Eight times a second the balance swings, the lever lets one tooth pass, and time moves on.',
      note: 'Seen and heard at 1/8 speed.',
      pos: [1.53, 0.52, 0.17], look: [1.5 + 0.0045, 0.107, 0.037], fov: 27, fit: ['m1', 'm2', 'm3', 'm4'], fitMargin: 0.01, sun: [50, 222], via: [[1.36, 0.93, 0.74]], duration: 3.8, follow: 0, aperture: 2.2,
      state: { aim: BENCH, pace: 0.125, open: 1, bench: 1 }, act: 6,
    },
    {
      layout: 'left', kicker: 'Depth', title: '200 metres', tone: 'light', allowDark: true, place: 'sea', cut: { out: 0.8, hold: 0.3, from: [[-0.62, 0.42, 1.5], [0.02, 0.24, 0]] },
      body: 'A screw-down crown, two gaskets, 3.5 mm of sapphire. Every watch is tested to 25 bar.',
      pos: [-0.2, 0.13, 1.1], look: [0.0, 0.19, 0], fov: 30, fit: ['s-top', 's-foot', 's-west', 's-crown'], fitMargin: 0.06, sun: [62, 212], duration: 3.4, aperture: 2, state: { aim: [0, 0.15, 0] }, act: 6, mobile: { paperIn: 'deep' },
    },
    {
      layout: 'hero', kicker: 'Editions', title: 'Three metals, three moods', subtitle: 'Click the one you like. It stays with you.', touch: { subtitle: 'Touch the one you like. It stays with you.' },
      place: 'row', cut: { out: 0.8, hold: 0.3 }, duration: 2, panelClass: 'editions',
      pos: [0, 0.42, 1.7], look: [0, 0.15, 0.02], fov: 27, fit: ['obsidian-l', 'obsidian-t', 'forest-r', 'forest-t'], fitMargin: 0.07, sun: [50, 212], state: { aim: [0, 0.12, 0.02] },
    },
    {
      layout: 'left', get kicker() { return `Meridian A1 · ${E().name}`; }, title: 'From €3,200', panelClass: 'price',
      body: 'One thousand numbered pieces. Deliveries begin in spring 2027.',
      get specs() { return [['Case', E().metal], ['Warranty', '8 years']]; },
      get extra() { return `<div class="swatches" role="group" aria-label="Edition">${['obsidian', 'glacier', 'forest'].map((k) => `<button type="button" data-edition="${k}" aria-pressed="${k === shop.key}"><i style="--c:${EDITIONS[k].swatch}"></i>${EDITIONS[k].name}</button>`).join('')}</div><div class="links"><button type="button" class="link primary" data-do="turn">Turn it yourself</button><button type="button" class="link" data-do="sheet">Spec sheet</button></div>`; },
      note: 'AEVUM is a fictional brand, made for this presentation.',
      cut: { out: 0.55, hold: 0.15 }, pos: [-0.36, 0.3, 0.88], look: DIAL, fov: 27, fit: ['top', 'foot', 'west', 'crown'], sun: [48, 140], state: { aim: HERE },
    },
  ];
};
