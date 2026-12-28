import { CHAPTER, LENGTH, SERIES, refusedAt, waitingAt } from './story.js';

// Every slide plays its chapter of the simulation (see world.js) and draws its part of the chart. `act` tells the auto mode
// how long the chapter takes. Sentences are short: people are watching the machine at the same time.
const part = (name) => ({ chapter: CHAPTER[name], act: CHAPTER[name][1] - CHAPTER[name][0] });
const chart = (name) => ({ series: [{ name: 'Waiting', data: SERIES.waiting, area: true }, { name: 'Stations', data: SERIES.stations, step: true }], max: 13, from: CHAPTER[name][0] / LENGTH, to: CHAPTER[name][1] / LENGTH });
const BOARD = [[-0.8, 0.02, 0.34], [0.8, 0.02, 0.34], [-0.8, 0.26, -0.3], [0.8, 0.2, -0.3]];
export const SLIDES = [
  {
    layout: 'hero', kicker: 'How a queue works', title: 'A line in the middle',
    subtitle: 'Parcels wait on the belt until a station is free.',
    pos: [0.35, 1.15, 2.3], look: [0, 0.07, 0.02], fov: 26, fit: BOARD, sun: [52, 215], ...part('calm'),
  },
  {
    layout: 'left', kicker: 'More work', title: 'The line grows, help rises',
    body: 'At 3, 5, 7 and 9 waiting parcels, one more station comes up.', chart: chart('grow'),
    pos: [0.72, 0.62, 1.15], look: [0.26, 0.1, 0], fov: 28, fit: [[-0.28, 0.06, 0.08], [0.78, 0.06, 0.2], [0.76, 0.25, -0.2]], sun: [48, 230], ...part('grow'),
  },
  {
    layout: 'right', kicker: 'In balance', title: 'Five stations keep up',
    body: `The line is down to ${waitingAt(CHAPTER.balance[1])} and nobody had to decide anything.`, chart: chart('balance'),
    pos: [-0.5, 0.6, 1.25], look: [0.3, 0.09, 0], fov: 28, fit: [[-0.2, 0.06, 0.08], [0.78, 0.06, 0.2], [0.76, 0.25, -0.2]], sun: [44, 150], ...part('balance'),
  },
  {
    layout: 'right', kicker: 'Too much at once', title: 'A gate protects the line',
    body: `The ramps fill up. The gate then lets in only what the stations can handle: ${refusedAt(LENGTH)} parcels go back, none is lost.`, chart: chart('flood'),
    pos: [-1.02, 0.62, 1.12], look: [-0.46, 0.12, 0.1], fov: 28, fit: [[-0.8, 0.05, 0.1], [-0.12, 0.05, 0.36], [-0.78, 0.3, -0.24], [-0.42, 0.05, 0.6]], sun: [46, 158], ...part('flood'),
  },
  {
    layout: 'left', kicker: 'Later', title: 'Less work, fewer stations',
    body: 'They go back down one by one. You only pay for what you use.', chart: chart('quiet'),
    pos: [0.95, 0.66, 1.0], look: [0.34, 0.09, 0], fov: 28, fit: [[-0.2, 0.06, 0.08], [0.8, 0.06, 0.2], [0.76, 0.25, -0.2]], sun: [40, 232], ...part('quiet'),
  },
  {
    layout: 'hero', title: 'Go around it', subtitle: 'Press <kbd>Esc</kbd> to look at it from anywhere, <kbd>P</kbd> to come back.',
    touch: { subtitle: 'Touch the compass and turn it with a finger.' },
    pos: [-0.9, 1.0, 2.1], look: [0, 0.07, 0.02], fov: 26, fit: BOARD, sun: [50, 205], chapter: [2, 30], act: 8, orbit: { speed: 0.05 },
  },
];
