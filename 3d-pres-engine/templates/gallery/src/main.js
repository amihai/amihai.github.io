import { createDeck } from '@engine';
import { picture, renderer } from './picture.js';
import { SLIDES } from './slides.js';
import { buildWorld } from './world.js';

createDeck({
  title: 'A bright room',
  loader: { kicker: 'An exhibition' },
  slides: SLIDES,
  build: buildWorld,
  renderer, picture,                 // this deck does not use the engine's own pipeline: see picture.js
  mobile: true,                      // the user was asked: phones too?
  audio: { pad: 0.25, reverb: 0.3 }, // the user was asked: sound? (false = none)
  explore: { mode: 'walk', spawn: [2.5, null, 3] },
  near: 0.05, far: 60,
  theme: { skin: 'paper', heroTone: 'dark', accent: '#b0452c', dip: '#f3efe7', fontTitle: '"Fraunces", Georgia, serif', titleWeight: 500, titleTracking: '-0.018em' },
  fonts: ['500 40px "Fraunces"', '400 16px "Inter"', '600 16px "Inter"'],
});
