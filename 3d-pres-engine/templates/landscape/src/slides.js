// One object per slide: where the camera stands, what it looks at, the light, and the words.
// Units are metres. x = right (east), y = up, z = toward the visitor (south). Eye height comes from the ground when y is null.
// Aim `look` at the subject itself: the engine moves the picture so that the panel never covers it.
export const SLIDES = [
  {
    layout: 'hero',
    kicker: 'Garden pavilion',
    title: 'Start with a place',
    body: 'A terrace, a roof, a sheet of water. Replace them with the place your story needs.',
    pos: [9.5, null, 21], look: [0.5, 1.5, 0], fov: 42, sun: [36, 236],
  },
  {
    layout: 'left',
    kicker: 'The slide',
    title: 'Words beside the view',
    body: 'Every slide is a position in the world. The camera walks there, the light moves along, and the text arrives last.',
    lesson: 'One idea per stop.',
    pos: [11.2, null, 8.2], look: [3.4, 0.2, -1.6], fov: 46, sun: [33, 240],
    via: [[12.5, null, 15]], follow: 0.35, walk: true,
  },
  {
    layout: 'right',
    kicker: 'The structure',
    title: 'Real sizes, real materials',
    bullets: ['Columns of 12 cm carry a roof 32 cm thick.', 'Stone slabs are 1.1 m wide, as cut in the quarry.', 'Edges are bevelled, so they catch the light.'],
    pos: [-1.2, null, 5.8], look: [-5.2, 1.7, -1.4], fov: 50, sun: [30, 244],
    via: [[4.5, null, 6.4]], follow: 0.4, walk: true,
  },
  {
    layout: 'top',
    kicker: 'The material',
    title: 'Come close to one thing',
    body: 'A slow move toward a surface says more than another bullet point. Leave time for it.',
    pos: [-4.4, 1.62, 0.3], look: [-6.2, 1.5, -2.72], fov: 46, sun: [27, 236], aperture: 5, focus: [-6.0, 1.5, -2.7],
    duration: 3.4,
  },
  {
    layout: 'hero',
    title: 'Then let them walk',
    subtitle: 'Press <kbd>Esc</kbd> to explore, <kbd>P</kbd> to come back.',
    touch: { subtitle: 'Touch the compass and walk around.' },
    pos: [-17, 7.5, 21], look: [1, 0.6, -1], fov: 42, sun: [19, 250],
    via: [[-9.5, 3.2, 9.5]], duration: 5, follow: 0.1,
    spawn: [-7, null, 11],
  },
];
