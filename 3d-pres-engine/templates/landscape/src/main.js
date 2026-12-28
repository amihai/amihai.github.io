import { createDeck } from '@engine';
import { SLIDES } from './slides.js';
import { buildWorld } from './world.js';

createDeck({
  title: 'Garden pavilion',
  loader: { kicker: 'A presentation in a garden' },
  slides: SLIDES,
  build: buildWorld,
  mobile: true,                                  // the user was asked: phones too?
  audio: { wind: 0.5, leaves: 0.5, birds: 0.6 }, // the user was asked: sound? (false = none)
  explore: { mode: 'walk', spawn: [0, null, 13] },
  theme: { skin: 'paper', accent: '#9a5a2b', fontTitle: '"Fraunces", Georgia, serif', titleWeight: 500, titleTracking: '-0.015em' },
  fonts: ['500 40px "Fraunces"', '400 16px "Inter"', '600 16px "Inter"'],
});
