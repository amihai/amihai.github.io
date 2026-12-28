import { createDeck } from '@engine';
import { SLIDES } from './slides.js';
import { buildWorld } from './world.js';

createDeck({
  title: 'How a queue works',
  loader: { kicker: 'A small wooden machine' },
  slides: SLIDES,
  build: buildWorld,
  mobile: true,                      // the user was asked: phones too?
  audio: false,                      // the user was asked: sound? Here: none, so there is no sound button either
  explore: { mode: 'orbit', min: 0.4, max: 3.5, floor: 0.08 },
  auto: { loop: true },
  near: 0.03, far: 80,
  theme: { skin: 'soft', heroTone: 'dark', accent: '#b0562f', dip: '#efeae0', fontTitle: '"Fraunces", Georgia, serif', titleWeight: 500, titleTracking: '-0.018em' },
  fonts: ['500 40px "Fraunces"', '400 16px "Inter"', '600 16px "Inter"'],
});
