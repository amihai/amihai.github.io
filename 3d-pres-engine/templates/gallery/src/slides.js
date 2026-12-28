// A room of 12 x 9 m with a slot of sky in the ceiling. x = right, z = toward the visitor. `sun` moves the light: the patch
// on the floor travels, and because the light really bounces, the whole room changes with it.
export const SLIDES = [
  {
    layout: 'hero', kicker: 'An exhibition', title: 'A bright room', subtitle: 'One slot of sky, and light that finds its own way.',
    pos: [3.4, null, 3.9], look: [-0.8, 1.15, -3.2], fov: 52, sun: [54, 196],
  },
  {
    layout: 'right', kicker: 'Prints', title: 'Hang your pictures', body: 'Photographs, screens, charts: anything that can be drawn becomes a print on the wall.',
    pos: [-1.6, null, 0.5], look: [-2.3, 1.62, -4.4], fov: 44, fit: [[-4.4, 0.8, -4.4], [-0.2, 0.8, -4.4], [-0.2, 2.45, -4.4]], sun: [57, 188], via: [[1.2, null, 2.4]], walk: true, follow: 0.3,
  },
  {
    layout: 'left', kicker: 'Numbers', title: 'Data one could touch', body: 'Each cube of oak stands for a hundred visitors.', note: 'Sample data: use real numbers in a real deck.',
    pos: [4.9, 1.75, 1.7], look: [2.6, 0.98, -1.5], fov: 42, fit: [[1.1, 0.4, -1.1], [4.1, 0.4, -1.1], [4.1, 1.75, -1.9], [1.1, 1.75, -1.9]], sun: [60, 172], act: 5, via: [[1.6, 1.7, 1.9]],
  },
  {
    layout: 'right', kicker: 'Colour', title: 'The wall blushes', body: 'Stand a red board against a white wall and the wall turns warm. Nobody painted it: the light carried the colour over.',
    pos: [-2.2, 1.55, 2.2], look: [-5.6, 1.1, -0.8], fov: 46, sun: [51, 266], via: [[1.5, 1.7, 2.6]], follow: 0.2,
  },
  {
    layout: 'hero', title: 'Walk around', subtitle: 'Press <kbd>Esc</kbd> to explore, <kbd>P</kbd> to come back.', touch: { subtitle: 'Touch the compass and walk around.' },
    pos: [-4.7, null, 3.7], look: [1.6, 1.3, -2.6], fov: 54, sun: [52, 205],
  },
];
