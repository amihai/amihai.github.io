// Slide content + where each slide "lives" in the world.
// pos: [x, y|null|'low'|'float', z] (null => top walkable surface + eye, 'low' => terrain + eye,
// 'float' => on the water surface + floatOff), look: target point,
// path: waypoints walked to reach the slide ([x, z] or [x, z, 'low'] for terrain level, e.g. under the pier),
// enter: scripted transition from the previous slide instead of a path (keys documented in presentation.js),
// duration: seconds for the transition into this slide (default 5).
// panelClass: extra CSS class on the panel, chipsJoin: separator shown between the tags (chips).
export const SLIDES = [
  {
    layout: 'hero', panelClass: 'title-slide',
    kicker: '01 · A NEW KIND OF PRESENTATION',
    title: '<span class="lead">3D GENERATE with</span> D<span class="d3">3</span>GENERATE',
    bullets: [
      'Beyond slides. Beyond templates. Beyond flat.',
      'Presentations you can actually step inside.',
      'Decks that are not boring.',
    ],
    chips: ['3D', 'Interactive'],
    pos: [-22, null, 66], look: [14, 0.5, -55], sun: 31,
    path: [],
  },
  {
    layout: 'right',
    kicker: '02 · THIS IS D3GENERATE',
    title: 'Not just another slide engine',
    bullets: [
      'An engine for generating <b>interactive 3D presentation decks</b>.',
      'Every deck exists inside a <b>real-time, explorable 3D world</b>.',
      '<b>Content, environment and storytelling</b> become one experience.',
    ],
    chips: ['Spatial storytelling', 'Real-time rendering', 'Immersive decks'],
    pos: [-31, null, 36], look: [-35.6, 2.2, -7.8], sun: 28,
    path: [[-24.5, 56], [-27.5, 46]],
  },
  {
    layout: 'left',
    kicker: '03 · BUILD ONCE, GENERATE FOREVER',
    title: 'Worlds as templates',
    bullets: [
      'Start from <b>prebuilt 3D presentation environments</b>.',
      'Customize lighting, atmosphere, layout, objects and <b>visual identity</b>.',
      'Highly <b>customizable, reusable and extensible</b> by design.',
    ],
    chips: ['Modular', 'Customizable', 'Extensible'],
    pos: [-13, null, 7.4], look: [3, 0.4, -26], sun: 25.5,
    path: [[-27, 25], [-20, 14]],
  },
  {
    layout: 'left',
    kicker: '04 · BIG MODELS, SMALL BILLS',
    title: 'Intelligence where it matters',
    bullets: [
      '<b>Powerful LLMs</b> build the engine and reusable 3D worlds upfront.',
      '<b>Smaller, cheaper models</b> generate slide content and customize existing environments.',
      'Less code generation, fewer iterations, <b>lower inference costs</b>.',
    ],
    chips: ['Cost-efficient', 'Reusable architecture', 'Lightweight generation'],
    pos: [0.35, 'low', 5.2], look: [-15.4, 0.75, -37], sun: 23,
    path: [[-8, 6.6, 'low'], [-3.6, 5.3, 'low']],
  },
  {
    layout: 'left',
    kicker: '05 · PRESS ESC TO ESCAPE REALITY',
    title: 'Break out of the deck',
    bullets: [
      'Press <kbd>Escape</kbd> at any point to leave presentation mode.',
      'Explore the world freely, <b>dive underwater</b> or <b>control the sunlight</b>.',
      '<b>Return to your slides</b> whenever you want.',
    ],
    chips: ['Free exploration', 'Environmental controls', 'Seamless navigation'],
    // floating out past the shallows, riding the swell
    pos: [-5.8, 'float', -15.6], floatOff: 0.12, look: [-1.5, 1.0, -70], sun: 20.5,
    // out from under the pier, wade into the clear water, then swim out
    enter: {
      duration: 10, fx: 'walk',
      keys: [
        { t: 1.5, p: [-1.25, 5.0], y: 'low', look: { path: true, pitch: -0.04 }, fx: 'walk' },
        { t: 2.8, p: [-3.3, 3.1], y: 'low', look: { path: true, pitch: -0.18 }, fx: 'wade' },
        { t: 4.3, p: [-4.5, -1.8], y: 'low', look: { path: true, pitch: -0.22 }, fx: 'wade' },
        // about 1 m deep, past most of the surf: look down into the clear water
        { t: 5.9, p: [-5.1, -6.6], y: 'low', look: { path: true, pitch: -0.55 }, fx: 'wade' },
        { t: 7.2, p: [-5.5, -9.8], y: ['water', 0.14], look: { path: true, pitch: -0.12 }, fx: 'swim' },
      ],
    },
  },
  {
    layout: 'left',
    kicker: '06 · THIS IS JUST THE BEGINNING',
    title: 'One engine. Infinite worlds.',
    bullets: [
      "What you're seeing today is <b>just one world</b>.",
      'Future environments can range from <b>realistic landscapes</b> to <b>entirely fictional universes</b>.',
      'New worlds <b>extend the engine</b> without rebuilding it.',
    ],
    chips: ['Underwater', 'Space', 'Cyberpunk', 'Nature', 'Abstract'],
    pos: [0.3, null, -14.9], look: [-70, 2.5, -140], sun: 18,
    // a breath, head under water (piles + light shafts), back up, swim to the ladder and climb onto the pier
    enter: {
      duration: 11, fx: 'swim',
      keys: [
        { t: 1.3, p: [-5.5, -15.4], y: ['water', 0.24], look: [-1.75, 0.3, -14.6], fx: 'dunk' },
        { t: 2.2, p: [-5.25, -15.25], y: ['water', -0.8], look: [-1.75, -0.9, -15.6], fx: 'dunk' },
        { t: 3.4, p: [-4.85, -15.0], y: ['water', -0.9], look: [-1.75, -0.6, -13.4], fx: 'dunk' },
        { t: 4.1, p: [-4.5, -14.8], y: ['water', 0.12], look: [-1.72, 0.9, -14.2], fx: 'swim' },
        { t: 5.9, p: [-2.38, -14.2], y: ['water', 0.1], look: { yaw: -Math.PI / 2, pitch: 0.5 }, fx: 'climb' },
        { t: 8.9, p: [-2.06, -14.2], y: ['abs', 4.42], look: { yaw: -Math.PI / 2, pitch: -0.3 }, fx: 'walk' },
        { t: 9.7, p: [-0.85, -14.2], y: ['abs', 4.28], look: { yaw: -0.6, pitch: -0.1 }, fx: 'walk' },
      ],
    },
  },
  {
    layout: 'right',
    kicker: '07 · MORE THAN EYE CANDY',
    title: 'Why immersion matters',
    bullets: [
      'Spatial environments can help communicate <b>complex concepts</b>.',
      'Interactive exploration encourages <b>active rather than passive</b> engagement.',
      'A meta-analysis of 48 studies found a <b>positive learning effect</b> from immersive VR.',
    ],
    chips: ['Engagement', 'Spatial understanding', 'Active learning'],
    pos: [6.5, null, -70.6], look: [-121, 10, -595], sun: 15, duration: 8.5,
    path: [[0.6, -27], [0.9, -44], [1.0, -48.5], [1.5, -52.5], [3.8, -56.2], [5.8, -59.2], [6.2, -62.6], [6.2, -66.2], [6.4, -68.6]],
  },
  {
    layout: 'left',
    kicker: '08 · NOT EVERYTHING SHOULD BE A SLIDE',
    title: 'Beyond traditional presentations',
    bullets: [
      '<b>Education</b> — explore concepts instead of just reading about them.',
      '<b>Product demos</b> — experience products in their intended environments.',
      '<b>Storytelling</b> — use space, atmosphere and movement to communicate ideas.',
    ],
    chips: ['Education', 'Product launches', 'Technical demos', 'Storytelling'],
    pos: [6.6, null, -57.4], look: [169.8, 13, -146.6], sun: 12,
    path: [[6.2, -66.4], [6.2, -62.2], [6.5, -60]],
  },
  {
    layout: 'right',
    kicker: '09 · A DIFFERENT BREED OF PRESENTATIONS',
    title: 'A new presentation paradigm',
    bullets: [
      'Not a slide editor. Not a game. <b>Not another AI wrapper.</b>',
      'A distinctive combination of <b>AI-generated decks</b>, <b>reusable 3D worlds</b> and <b>unrestricted exploration</b>.',
      'Make immersive presentations <b>as easy to generate as traditional slides</b>.',
    ],
    chips: ['AI generation', 'Game engines', 'Presentations'], chipsJoin: '×',
    pos: [-6.5, null, -58.6], look: [-32, 4.5, 30], sun: 9,
    path: [[2, -59.4]],
  },
  {
    layout: 'hero',
    kicker: 'Thank you',
    title: 'Questions?',
    subtitle: 'Or press <kbd>Esc</kbd> and take a walk on the beach.',
    chips: [],
    pos: [1.6, null, -61.2], look: null, sun: 4.2,
    path: [[-3, -58.9], [0.4, -59.6]],
  },
];
