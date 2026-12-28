// The sea lies toward -z, the waterline is near z = 0, the jetty runs out at x = -7. Units are metres.
export const SLIDES = [
  {
    layout: 'hero', kicker: 'A walk by the sea', title: 'Begin where the road ends',
    pos: [10.5, null, 19], look: [-5.5, 1.1, -12], fov: 46, sun: [36, 236],
  },
  {
    layout: 'right', kicker: 'The way', title: 'One path, one direction', body: 'A jetty is a good outline: it has a beginning, a line to follow and an end worth reaching.',
    pos: [-6.6, null, 3.4], look: [-7.6, 1.0, -30], fov: 50, sun: [33, 226], via: [[1, null, 13]], walk: true, follow: 0.4,
  },
  {
    layout: 'left', kicker: 'The edge', title: 'Water behaves like water', bullets: ['Waves slow down, rise and break.', 'Wet sand is darker, and it shines.', 'Foam stays behind for a moment.'],
    pos: [13, 2.3, 10.5], look: [1.6, 0.05, -3.6], fov: 44, sun: [29, 246], via: [[0.5, 2.6, 7]], duration: 4.5,
  },
  {
    layout: 'right', kicker: 'Below', title: 'And there is more underneath', body: 'Light falls through the surface and draws on the sand.',
    pos: [-1.6, -1.25, -25.5], look: [-8.6, -1.75, -32.5], fov: 58, sun: [48, 232], cut: { dive: 1.2 }, spawn: [-7, null, -20],
  },
  {
    layout: 'hero', title: 'Now go for a swim', subtitle: 'Press <kbd>Esc</kbd> to explore, <kbd>P</kbd> to come back.', touch: { subtitle: 'Touch the compass and walk into the sea.' },
    pos: [4, 15.5, 45], look: [-5, 0.2, -12], fov: 40, sun: [26, 238], cut: {}, spawn: [1, null, 13],
  },
];
