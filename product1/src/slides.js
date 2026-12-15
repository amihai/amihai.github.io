// AEVUM Meridian A1 — eight slides. AEVUM is a fictional brand made for this presentation.
// Camera: pos / look / fov (+ via, duration). `state`: how the watch and the studio look on this slide.
const PI = Math.PI;

const STUDIO = { env: 'studio', envI: 1.0, envSpin: 0.05, key: 3.2, rim: 5, caustic: 0, top: '#16181c', bot: '#040405', glow: '#2b2f36', rays: 0, floor: 0, bubbles: 0, dust: 0.6, exposure: 1.0, lume: 0, explode: 0 };

export const SLIDES = [
  {
    id: 'hero', layout: 'left hero',
    kicker: 'AEVUM · Introducing', title: 'Meridian A1', sub: 'Time, made visible.',
    body: 'A 39 mm automatic chronometer, engineered in grade 5 titanium and finished by hand.',
    pos: [-3.3, 0.9, 16.5], look: [-3.3, 0.25, 0], fov: 30,
    state: { ...STUDIO, rot: [-0.1, -0.42, 0.04], sway: 0.28, aperture: 3, focus: [0, 0, 0] },
  },
  {
    id: 'case', layout: 'left',
    kicker: '01 — The case', title: 'Grade 5 titanium. 39 × 11.2 mm.',
    body: 'Vertically brushed flanks, polished bevels and a domed sapphire set into a slim stepped bezel. At 48 mm lug to lug, it sits on the wrist as if it was always there.',
    specs: [['Case', '39 mm · 11.2 mm'], ['Lug width', '20 mm'], ['Head weight', '58 g'], ['Crystal', 'Sapphire, AR ×2']],
    pos: [6.2, 1.35, 4.9], look: [1.25, 0.0, 0.3], fov: 30, via: [[2, 2.2, 12]], duration: 3.6,
    state: { ...STUDIO, rot: [0.05, -1.08, 0.0], sway: 0.06, envSpin: 0.16, aperture: 20, focus: [1.9, 0.05, 0.1] },
  },
  {
    id: 'dial', layout: 'left',
    kicker: '02 — The dial', title: 'A sunburst that follows the light.',
    body: 'Glacier blue, brushed radially and lacquered in seven layers. The applied indices are diamond-cut and filled by hand.',
    after: { at: 6.5, text: 'And when the lights go out: grade X1 lume, legible for up to eight hours.' },
    pos: [-1.45, 0.25, 6.7], look: [-1.45, 0.1, 0], fov: 34, via: [[1.5, 1.0, 7.5]], duration: 3.4,
    state: { ...STUDIO, rot: [0.03, 0.1, 0], sway: 0.1, envSpin: 0.22, aperture: 10, focus: [0, 0, 0.2] },
  },
  {
    id: 'movement', layout: 'left',
    kicker: '03 — Calibre A1', title: '182 parts. One heartbeat.',
    body: 'An in-house automatic movement, finished with perlage, Côtes de Genève and blued screws, visible through the sapphire caseback.',
    specs: [['Jewels', '28'], ['Power reserve', '72 h'], ['Frequency', '4 Hz · 28,800 vph'], ['Rotor', 'Tungsten, bidirectional']],
    callouts: [
      ['back', 'Sapphire caseback', 'left'], ['rotor', 'Rotor · tungsten rim', 'right'], ['bridges', 'Bridges · Côtes de Genève', 'left'],
      ['balance', 'Balance · free-sprung, 4 Hz', 'right'], ['train', 'Going train · 28 jewels', 'right'], ['plate', 'Main plate · perlage', 'left'],
    ],
    pos: [6.4, 3.0, 11.6], look: [0.6, -0.1, 1.5], fov: 38, via: [[5, 2, 9]], duration: 4.2,
    state: { ...STUDIO, rot: [0.12, PI - 0.5, 0], sway: 0.05, explode: 1, aperture: 6, focus: [0, 0, 1.5], envSpin: 0.06 },
  },
  {
    id: 'precision', layout: 'left',
    kicker: '04 — Precision', title: '−2 / +3 seconds a day.',
    body: 'Every movement is regulated in five positions and tested for fifteen days before it is cased. A free-sprung balance keeps the rate steady through shocks.',
    note: 'Balance shown at 1/8 speed.',
    pos: [-0.1, -0.5, 5.3], look: [-0.55, -0.85, 2.78], fov: 22, via: [[1.2, 0.4, 6.5]], duration: 3.6,
    state: { ...STUDIO, rot: [0, PI, 0], sway: 0, explode: 1, aside: 1, aperture: 34, focus: [-0.55, -0.85, 2.78], key: 2.2, rim: 7, envSpin: 0.08, balance: 1 / 8 },
  },
  {
    id: 'depth', layout: 'left',
    kicker: '05 — Depth', title: '200 metres.',
    body: 'A screw-down crown, a 3.5 mm sapphire crystal and a double-gasket caseback. Every watch is pressure-tested, one by one, to 25 bar.',
    specs: [['Water resistance', '200 m · 20 bar'], ['Crown', 'Screw-down, double gasket'], ['Crystal', '3.5 mm sapphire']],
    pos: [-2.8, 1.3, 13], look: [-2.7, 0.2, 0], fov: 32, via: [[1, 2, 10]], duration: 4,
    state: { ...STUDIO, env: 'ocean', envI: 0.9, key: 0.6, rim: 2.5, caustic: 7, top: '#0b3150', bot: '#010810', glow: '#2b7bb0', rays: 1, bubbles: 1, dust: 0, rot: [-0.18, 0.5, 0.12], sway: 0.18, aperture: 4, focus: [0, 0, 0], exposure: 1.05 },
  },
  {
    id: 'editions', layout: 'top',
    kicker: '06 — Editions', title: 'Three metals. Three moods.',
    body: 'Glacier in titanium, Obsidian in steel, and Forest in bronze that slowly takes on a patina of its own.',
    pos: [0, 2.4, 31], look: [0, -0.6, 0], fov: 32, via: [[0, 3, 22]], duration: 4,
    state: { ...STUDIO, rot: [-0.08, 0.38, 0], sway: 0.12, editions: 1, floor: 0.9, aperture: 1.5, focus: [0, 0, 0], envSpin: 0.08 },
  },
  {
    id: 'cta', layout: 'left cta',
    kicker: 'Meridian A1', title: 'From €3,200.',
    body: 'Limited to 1,000 numbered pieces. Reservations open today; deliveries from spring 2027.',
    specs: [['Case', '39 mm grade 5 titanium'], ['Movement', 'Calibre A1, automatic, 72 h'], ['Water', '200 m'], ['Warranty', '8 years']],
    buttons: [['Reserve yours', 'primary'], ['Download the spec sheet', 'ghost']],
    pos: [-3.4, 0.8, 15.5], look: [-3.4, 0.2, 0], fov: 30, via: [[0, 2.5, 24]], duration: 4.2,
    state: { ...STUDIO, rot: [-0.1, 0, 0.03], spin: 0.32, floor: 0.6, aperture: 3, focus: [0, 0, 0] },
  },
];
