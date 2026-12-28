// A product in five views. Units are metres: the radio is 25 cm wide and stands at the origin, its front toward +z.
// `fit` keeps the listed points inside the free part of the screen, whatever its shape.
const WHOLE = [[-0.14, 0, -0.06], [0.14, 0, 0.06], [-0.14, 0.19, 0], [0.14, 0.19, 0]];
export const SLIDES = [
  {
    layout: 'hero',
    kicker: 'Table radio',
    title: 'One object, good light',
    pos: [0.42, 0.2, 0.72], look: [0, 0.085, 0], fov: 27, fit: WHOLE, sun: [46, 222],
    orbit: { speed: 0.07 },
  },
  {
    layout: 'left',
    kicker: 'Materials',
    title: 'Three things you can touch',
    body: 'Come close enough to see the grain, and name only what matters.',
    pos: [0.2, 0.17, 0.42], look: [0.03, 0.088, 0.045], fov: 27, fit: [[-0.12, 0.03, 0.05], [0.13, 0.19, 0.05]], sun: [38, 246],
    aperture: 5, focus: [0.06, 0.09, 0.055],
    callouts: [{ at: 'oak', text: 'Oiled oak, bent in one piece', side: 'left', dx: 26, dy: -64 }, { at: 'cloth', text: 'Linen', side: 'left', dx: 60, dy: 96 }, { at: 'knob', text: 'Turned brass', side: 'right', dx: 44, dy: 70 }],
  },
  {
    layout: 'right',
    kicker: 'Inside',
    title: 'Seven parts, no glue',
    body: 'Everything comes apart with one screwdriver, so everything can be repaired.',
    pos: [-0.62, 0.4, 0.56], look: [0.01, 0.078, 0.05], fov: 27, sun: [50, 196], duration: 3.2,
    fit: [[-0.12, 0.08, -0.31], [0.12, 0.08, -0.31], [-0.12, 0.02, 0.24], [0.12, 0.02, 0.24], [0.09, 0.08, 0.41], [0, 0.19, 0]],
    state: { explode: 1 }, act: 3, calloutsAt: 1.6,
    callouts: [{ at: 'knob', text: 'Tuning', side: 'right', dx: 6, dy: 62 }, { at: 'driver', text: 'Paper cone', side: 'left', dx: 20, dy: 92 }, { at: 'battery', text: 'Battery, 2 cells', side: 'left', dx: 20, dy: 74 }, { at: 'body', text: 'Oak body', side: 'right', dx: 30, dy: -72 }],
  },
  {
    layout: 'left',
    kicker: 'Battery',
    title: 'It plays all weekend',
    chart: { series: [{ name: 'Quiet', data: [100, 93, 86, 79, 72, 65, 57, 49, 40, 30, 18, 4], area: true }, { name: 'Loud', data: [100, 88, 76, 64, 52, 39, 25, 8, 0, 0, 0, 0] }], labels: ['Friday evening', 'Sunday night'], unit: ' %', max: 100 },
    note: 'Sample data: use measured values in a real deck.',
    pos: [-0.36, 0.13, 0.7], look: [0, 0.085, 0], fov: 27, fit: WHOLE, sun: [30, 140],
  },
  {
    layout: 'hero',
    title: 'Now turn it yourself',
    subtitle: 'Press <kbd>Esc</kbd> to take hold of it, <kbd>P</kbd> to come back.',
    touch: { subtitle: 'Touch the compass, then turn it with a finger.' },
    pos: [-0.5, 0.3, 0.6], look: [0, 0.085, 0], fov: 27, fit: WHOLE, sun: [44, 215],
  },
];
