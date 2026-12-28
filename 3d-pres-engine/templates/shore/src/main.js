import { createDeck } from '@engine';
import { SLIDES } from './slides.js';
import { buildWorld } from './world.js';

createDeck({
  title: 'A walk by the sea',
  loader: { kicker: 'A presentation on a beach' },
  slides: SLIDES,
  build: buildWorld,
  mobile: true,                                 // the user was asked: phones too?
  audio: { sea: 0.9, wind: 0.5, birds: 0.35 },  // the user was asked: sound? (false = none)
  explore: { mode: 'walk', spawn: [1, null, 13] },
  labels: { helpSwim: ' · walk into the sea to swim · <kbd>C</kbd> dive' },
  theme: { skin: 'soft', accent: '#1f7280', fontTitle: '"Instrument Serif", Georgia, serif', titleWeight: 400, titleTracking: '-0.012em' },
  fonts: ['400 40px "Instrument Serif"', '400 16px "Inter"', '600 16px "Inter"'],
});
