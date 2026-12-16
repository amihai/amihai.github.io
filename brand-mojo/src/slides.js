import * as THREE from 'three';
import { CONST_POS, STAGE, DIMENSIONS } from './layout.js';
import { PALETTES } from './palette.js';

// Slide content + where each slide lives in the universe.
// pos / look: camera position and target · via: waypoints of the glide from the previous slide · duration (s).
// hold / holdLook: going forward, the camera first stays `hold` s and turns toward holdLook, then glides.
// layout: 'hero' | 'left' | 'right' | 'top'. `act` names the animation that plays on the slide (see acts.js).

// the camera "enters" the Mood constellation: in front of it, the constellation pushed to the right of the frame
function insideConstellation(k, dist = 12, shift = 3.4) {
  const c = CONST_POS[k];
  const dir = new THREE.Vector3().subVectors(STAGE, c).setY(0).normalize();
  const pos = c.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, -1.0, 0));
  const fwd = dir.clone().negate();
  const left = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const look = c.clone().addScaledVector(left, shift).add(new THREE.Vector3(0, -0.4, 0));
  return { pos: pos.toArray(), look: look.toArray() };
}
const MOOD = insideConstellation(0);

const swatches = PALETTES[0].colors.map((c, k) => `<span class="swatch" style="--sw:${c.hex};--d:${0.45 + k * 0.12}s"><i></i><b>${c.hex}</b><em>${c.name}</em></span>`).join('');
const moodChips = ['Calm and grounded', 'Fun and warm', 'Bold and energetic', 'Elegant and premium']
  .map((m, i) => `<span class="chip${i === 1 ? ' on' : ''}" style="--d:${0.4 + i * 0.08}s">${i === 1 ? '✓ ' : ''}${m}</span>`).join('');

export const SLIDES = [
  {
    layout: 'hero', panelClass: 'title-slide', act: 'void',
    kicker: 'Brand Mojo',
    title: 'Every brand has a style. Most tools forget it.',
    body: ['Every new prompt starts from the same grey defaults. Your colours, your type, your voice get lost between one tool and the next.'],
    pos: [0, 2.4, 22], look: [0, 4.4, -10], fov: 50,
  },
  {
    layout: 'left', act: 'mood',
    kicker: '01 · Mood',
    title: 'It starts with a feeling: <span class="script">fun and warm.</span>',
    body: ['Mojo asks one thing at a time, with pictures instead of jargon. Pick a mood and the world takes its first breath.'],
    extra: `<div class="chips">${moodChips}</div>`,
    pos: MOOD.pos, look: MOOD.look, fov: 52,
    // a banked arc that turns with the view: the camera flies where it looks instead of sliding sideways
    via: [[-5.4, 5.4, 7.5], [-13.5, 6.6, -5.8]], duration: 2.8, follow: 0.8,
  },
  {
    layout: 'left', act: 'colors',
    kicker: '02 · Colors',
    title: 'Then your colors: white chocolate cream, raspberry pink, dark chocolate.',
    body: ['Say it in words, paste a HEX, or show a picture. Mojo turns it into exact codes it repeats in every design.'],
    extra: `<div class="swatches">${swatches}</div>`,
    pos: [0, 3.4, 14.5], look: [-4.4, 4.0, 0], fov: 50,
    via: [[-13, 5.2, -3]], duration: 2.8, follow: 0.15,
  },
  {
    layout: 'left', act: 'imagery',
    kicker: '03 · Imagery',
    title: 'How your world looks: <span class="script">rich, 3D, glossy.</span>',
    body: ['Mojo also learns from what you love. Rendering, finish and colour energy are read from the images you keep, download or share.'],
    lesson: 'Rendering · Finish · Color energy',
    pos: [7.0, 2.7, 9.5], look: [-3.2, 3.0, -1.2], fov: 50,
    via: [[4.5, 3.2, 12.5]], duration: 3.0, follow: 0.1,
  },
  {
    layout: 'left', act: 'type', panelClass: 'with-dims',
    kicker: '04 · Type, layout &amp; voice',
    title: 'And the rest clicks into place: playful script, airy space, a warm voice.',
    extra: '<p class="voice"><span class="type-line" data-text="Start your day with something good."></span><span class="caret"></span></p>',
    note: 'Typography is asked. Layout and voice are suggested by the model, and you confirm or edit them.',
    pos: [-5.5, 3.9, 12.5], look: [-0.4, 3.5, 0], fov: 52,
    via: [[1.5, 3.4, 13.5]], duration: 3.0, follow: 0.1,
  },
  {
    layout: 'left', act: 'mojo', panelClass: 'mojo-slide',
    kicker: '05 · Your Mojo',
    title: 'This is your <span class="script">Mojo.</span>',
    body: ['Six dimensions become one profile, never asked again. Your brand stays locked at the core: logo, name, the facts. Your style moves around it.'],
    lesson: 'Brand stays. Style moves.',
    pos: [0, 3.7, 11], look: [-2.4, 3.3, 0], fov: 48,
    via: [[-3.5, 4.6, 12.5]], duration: 3.4, follow: 0,
  },
  {
    layout: 'top', act: 'print',
    kicker: 'Context · Print',
    title: 'Mojo walks into a poster.',
    body: ['Same request, with and without your style. Then it prints on a 10×15 cm sheet: flat artwork, safe margins, colours made for paper.'],
    pos: [60, 2.5, 10.5], look: [60, 3.1, -4], fov: 50,
    via: [[22, 6.5, 14], [44, 4.6, 13]], duration: 4.8, follow: 0.1,
  },
  {
    layout: 'top', act: 'city',
    kicker: 'Context · Everywhere your brand lives',
    title: 'Every surface becomes yours.',
    body: ['A billboard, a box, a social post, a shop window. Each one is grey until Mojo touches it, then it takes your palette, your type and your shapes.'],
    pos: [-59.5, 4.8, 13.5], look: [-59.5, 2.6, -3], fov: 50,
    // first the camera stays in the gallery and turns to watch Mojo bump into the wall above the door (acts.js)
    hold: 1.7, holdLook: [52, 2.4, 0.5],
    via: [[30, 11, 24], [-25, 11, 26]], duration: 5.4, follow: 0.05,
  },
  {
    layout: 'top', act: 'apps',
    kicker: 'Context · Any app, any AI',
    title: 'Your style, portable. In any app, any AI chat.',
    body: ['Mojo is a profile, not a feature of one tool. Carry it into any chat or app and it speaks your style there too.'],
    pos: [0, 3.7, -65.5], look: [0, 3.3, -90], fov: 50,
    via: [[-42, 9, 6], [-18, 7, -46]], duration: 5.0, follow: 0.05,
  },
  {
    layout: 'right', act: 'cta', panelClass: 'cta-slide',
    kicker: 'Brand Mojo',
    title: 'Find your <span class="script">Mojo.</span>',
    body: ['Try it at our booth · Vote for us'],
    extra: `<div class="cta-row"><a class="qr" href="https://adobe.brightidea.com/D66614" target="_blank" rel="noopener"><canvas id="qr" width="232" height="232" aria-label="QR code to adobe.brightidea.com/D66614"></canvas></a>
      <div class="cta-side"><span class="url">adobe.brightidea.com<wbr>/D66614</span><button id="btn-restyle" class="btn restyle" type="button">↻ Restart in another style</button></div></div>`,
    pos: [-3, 8.8, 33], look: [5.8, 4.7, 0], fov: 50,
    via: [[0, 13, -44], [-6, 13, 10]], duration: 5.2, follow: 0,
  },
];

export const DIMS = DIMENSIONS;
