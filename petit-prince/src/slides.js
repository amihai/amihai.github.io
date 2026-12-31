import { spot } from './director.js';
import { AT } from './planet.js';

// The stops of the guided walk. pos and look: [metres east, metres up (null = eye height), metres north] from a place on the map.
// sun: height of the sun above the seen horizon at that place, in degrees; evening: true = it is going down.
const S = (place, o) => ({ ...o, place, at: Object.values(AT[place]), pos: spot(place, o.pos).toArray(), look: typeof o.look === 'function' ? o.look : spot(place, o.look).toArray() });

// a point to look at in the direction of the Earth, `down` radians below it: so that there is ground in the picture too
const toEarth = (down) => (h) => { const p = h.eye, u = { x: p.x, y: p.y, z: p.z }, l = Math.hypot(u.x, u.y, u.z), e = h.earthDir, k = Math.tan(down); return e.clone().addScaledVector(p, -k / l).multiplyScalar(60).add(p); };

export const STOPS = () => [
  { layout: 'hero', panelClass: 'opening', title: 'Astéroïde B\u00a0612', subtitle: 'A planet the size of a walk.', dwell: 12, extra: '<button type="button" class="go" data-act="explore">Start walking</button>',
    space: { planet: [0.33, 0.52], earth: [0.785, 0.265], far: 455, roll: -0.05 }, place: 'meadow', at: Object.values(AT.lake), pos: [0, 0, 455], look: [0, 0, 0], sun: 39, evening: true, fov: 28, allowDark: true },
  S('meadow', { title: 'The meadow', subtitle: 'The horizon is about twenty steps away.', pos: [3.5, null, -1.6], look: [-9, 3.2, 3.4], sun: 57, fov: 58 }),
  S('lake', { title: 'The round lake', subtitle: 'The water stands highest in the middle.', pos: [-17, 2.0, 12], look: [3, 2.3, 5], sun: 34, fov: 54 }),
  S('rain', { title: 'The cloud that stays', subtitle: 'It always rains here.', pos: [-26, 2.2, 14], look: [0, 7.5, 0], sun: 7, evening: true, fov: 60 }),
  S('chair', { title: 'A chair for sunsets', subtitle: 'Walk west, and the sunset never ends.', pos: [2.75, 1.28, -0.95], look: [-3.0, 0.98, 0.28], sun: 1.6, evening: true, fov: 48 }),
  S('rose', { title: 'The rose', subtitle: 'Only one flower here has a house of glass.', pos: [0.62, 0.30, -0.86], look: [-0.115, 0.262, 0.03], sun: 30, fov: 32 }),
  S('lamp', { title: 'The lamp', subtitle: 'Someone left the light on.', pos: [-3.4, 1.5, -4.6], look: [0.5, 2.35, 1.0], sun: -5.5, evening: true, fov: 54, allowDark: true }),
  S('hill', { title: 'Earthrise', subtitle: 'The whole world is over there. Here, it is quiet.', pos: [0, null, 0], look: toEarth(0.10), sun: -28, evening: true, fov: 54, allowDark: true }),
];
