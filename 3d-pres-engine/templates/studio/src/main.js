import { createDeck } from '@engine';
import { SLIDES } from './slides.js';
import { buildWorld } from './world.js';

createDeck({
  title: 'Table radio',
  loader: { kicker: 'A product in a studio' },
  slides: SLIDES,
  build: buildWorld,
  mobile: true,                      // the user was asked: phones too?
  audio: { pad: 0.5 },               // the user was asked: sound? (false = none)
  explore: { mode: 'orbit', min: 0.2, max: 1.3, floor: 0.02 },
  state: { explode: 0 },             // numbers the world reads; slides change them and the engine eases them
  rates: { explode: 2 },
  near: 0.01, far: 30,               // a small object seen from close by
  theme: { skin: 'bare', heroTone: 'dark', accent: '#9a5a2b', dip: '#efeae0', fontTitle: '"Instrument Serif", Georgia, serif', titleWeight: 400, titleTracking: '-0.012em' },
  fonts: ['400 40px "Instrument Serif"', '400 16px "Inter"', '600 16px "Inter"'],
});
