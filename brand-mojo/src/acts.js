import * as THREE from 'three';
import { smoothstep as sm, clamp, lerp, easeOutBack } from './util.js';
import { STAGE, GALLERY, CITY, APPS } from './layout.js';
import { MOJO_HALF_HEIGHT } from './mojo.js';
import { APP_WINDOWS } from './scenes.js';

// The timeline of every slide. `t` is the time since the move to slide `i` started (the glide takes `D` s);
// going back (or jumping) plays the slide as already finished (t = Infinity).
// plan() returns targets for the world's slow values (eased in main.js) and exact poses for the act props.

export const MOJO_STAGE_SCALE = 2.2;
export const MOJO_CTA_SCALE = 3.6;
const fy = (s) => MOJO_HALF_HEIGHT * s + 0.02;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// key places for Mojo
const S7 = 0.85, S8 = 0.8, S9 = 0.8;
// the arc from the stage to GAL_IN crosses the gallery's left wall through its side door (GALLERY_DOOR in scenes.js)
const GAL_IN = V(GALLERY.x - 11.5, fy(S7), 1.6), GAL_STOP = V(GALLERY.x - 2.9, fy(S7), 1.1);
const CITY_KEYS = [
  V(CITY.x + 13, fy(S8), 2.6),          // arrival
  V(CITY.x + 6.6, fy(S8), -3.3),        // the shop window
  V(CITY.x + 2.5, fy(S8), -1.5),        // the phone
  V(CITY.x - 2.2, 1.6 + fy(S8), -1.2),  // on top of the box
  V(CITY.x - 6.4, fy(S8), -3.0),        // the billboard
  V(CITY.x - 0.6, fy(S8), 2.6),         // a bow at the front
];
const HOP0 = 1.0, HOP_STEP = 1.4, HOP_DUR = 0.95;
const APP_IN = V(APPS.x - 14.5, 3.4, APPS.z + 3);

// leaving the gallery: Mojo jumps a bit too high and bonks its head on the wall above the door, is knocked back
// to the floor, shakes it off, then hops out low through the door and takes the long jump to the town
// (the camera holds and watches meanwhile: `hold` on the town slide in slides.js)
const DOOR_X = GALLERY.x - 13, DOOR_Z = 1.55;               // inner face of the left wall, middle of the door (scenes.js)
const BONK_AT = V(DOOR_X + 1.005 * S7, 3.72, DOOR_Z);      // the front of the head touches the wall just above the door
const BACK_AT = V(DOOR_X + 2.7, fy(S7), DOOR_Z);
const BONK_JUMP = new THREE.QuadraticBezierCurve3(GAL_STOP, V((GAL_STOP.x + BONK_AT.x) / 2, 4.0, (GAL_STOP.z + DOOR_Z) / 2), BONK_AT);
const T_JUMP = 0.25, T_BONK = 0.95, T_LAND = 1.4, T_OUT = 1.75;
const kick = (b, rate, freq) => (b > 0 ? Math.exp(-b * rate) * Math.cos(b * freq) : 0);
function leaveGallery(t, D, m) {
  if (t < T_JUMP) {
    m.pos.copy(GAL_STOP);
    const c = sm(0, T_JUMP, t);
    m.squash.set(1 + 0.08 * c, 1 - 0.12 * c);
  } else if (t < T_BONK) {
    BONK_JUMP.getPoint((t - T_JUMP) / (T_BONK - T_JUMP), m.pos);
    m.walk = 0.3;
  } else if (t < T_LAND) {
    const e = (t - T_BONK) / (T_LAND - T_BONK);
    m.pos.set(lerp(BONK_AT.x, BACK_AT.x, 1 - (1 - e) * (1 - e)), lerp(BONK_AT.y, BACK_AT.y, e * e) + Math.sin(Math.PI * e) * 0.3, BONK_AT.z);
  } else if (t < T_OUT) {
    m.pos.copy(BACK_AT);
  } else {
    // low under the lintel, then up into the long arc; starts with some speed and lands softly
    const u = clamp((t - T_OUT) / (D - T_OUT), 0, 1);
    const e = 0.35 * u + 2.3 * u * u - 1.65 * u * u * u;
    m.pos.copy(BACK_AT).lerp(CITY_KEYS[0], e);
    m.pos.y += Math.sin(Math.PI * e) * 14 * sm(-0.06, 0.16, e);
    m.walk = 0.3;
  }
  // squashed along the face by the impact, then by the landing, and a dizzy wobble
  const b = t - T_BONK;
  if (b > 0) {
    const k = kick(b, 9, 30), kl = kick(t - T_LAND, 10, 26);
    m.squash.set((1 - 0.28 * k) * (1 + 0.12 * kl), (1 + 0.12 * k) * (1 - 0.2 * kl));
    m.tilt = 0.35 * Math.exp(-b * 2.6) * Math.sin(b * 10);
  }
}

// the card's flight: through each window, alternately front-to-back and back-to-front
const cardPts = [APP_IN.clone()];
const cardCross = [];
APP_WINDOWS.forEach((w, k) => {
  const s = k % 2 ? -1 : 1;
  cardPts.push(w.pos.clone().add(V(-1.4, 0.15, s * 1.7)));
  cardCross.push(cardPts.length);
  cardPts.push(w.pos.clone());
  cardPts.push(w.pos.clone().add(V(1.4, -0.15, -s * 1.7)));
});
cardPts.push(V(APPS.x + 6, 3.6, APPS.z + 5.5), V(APPS.x, 3.4, APPS.z + 9));
export const CARD_CURVE = new THREE.CatmullRomCurve3(cardPts, false, 'centripetal', 0.5);
const CARD_T0 = 0.85, CARD_T = 7.0;
const crossU = cardCross.map((i) => i / (cardPts.length - 1));
export const CARD_END = CARD_CURVE.getPoint(1);

// how long each slide's act goes on once the camera has arrived (the auto mode waits for it): the colour burst,
// the gloss, the voice line typing in the panel (main.js), the orbit, the print, the hops in town, the card
export const ACT_AFTER = [0, 0.4, 5.0, 1.6, 2.6, 2.4, 8.6, HOP0 + HOP_STEP * (CITY_KEYS.length - 2), CARD_T0 + CARD_T, 0];

function arc(a, b, u, h, out) {
  const e = sm(0, 1, u);
  out.copy(a).lerp(b, e);
  out.y += Math.sin(Math.PI * e) * h;
  return out;
}

const zeros = () => [0, 0, 0, 0, 0, 0];
export function makePlan() {
  return {
    warm: 0, bounce: 0, color: 0, gloss: 0, air: 0, letters: 0, orbit: 0, core: 0,
    lit: zeros(), asmF: zeros(), asmP: zeros(),
    drops: { visible: false, descend: 0, explode: -1 },
    mojo: { pos: V(0, 0, 0), scale: MOJO_STAGE_SCALE, vis: 1, rotY: 0, walk: 0, squash: new THREE.Vector2(1, 1), tilt: 0 },
    card: { visible: false, pos: V(0, 0, 0), scale: 1, look: V(0, 0, 0), faceCam: false },
    gallery: { paintX: -1e4, poster: 0, screenOn: 0, screenA: 0, screenB: 0, emerge: 0, fly: 0 },
    city: [0, 0, 0, 0], apps: [0, 0, 0, 0, 0],
    orbitScale: 1, focus: STAGE.clone(), events: [],
  };
}

export function plan(i, t, D, P, gliding = false) {
  const done = (k) => i > k;
  P.events = [];
  // --- the slow values: everything earlier slides learned, plus this slide's progress ---
  P.warm = done(1) ? 1 : i === 1 ? sm(0.4, D + 0.4, t) : 0;
  P.bounce = P.warm;
  const E = D + 3.0; // slide 3: the colour burst
  P.color = done(2) ? 1 : i === 2 ? sm(E, E + 2.0, t) : 0;
  P.gloss = done(3) ? 1 : i === 3 ? sm(0.5, D + 1.6, t) : 0;
  P.air = done(4) ? 1 : i === 4 ? sm(0.2, D + 1.0, t) : 0;
  P.letters = done(4) ? 1 : i === 4 ? sm(0.3, D + 0.8, t) : 0;
  P.orbit = done(5) ? 1 : i === 5 ? sm(D + 0.8, D + 2.4, t) : 0;
  P.core = i === 9 ? 1 : i === 5 ? sm(D + 1.3, D + 2.3, t) : 0;
  P.lit[0] = done(1) ? 1 : i === 1 ? sm(0.8, D, t) : 0;
  P.lit[1] = done(2) ? 1 : i === 2 ? sm(E, E + 1, t) : 0;
  P.lit[2] = done(3) ? 1 : i === 3 ? sm(0.5, D, t) : 0;
  for (let k = 3; k < 6; k++) P.lit[k] = done(4) ? 1 : i === 4 ? sm(0.4 + (k - 3) * 0.5, D + (k - 3) * 0.5, t) : 0;
  for (let k = 0; k < 6; k++) {
    P.asmF[k] = done(5) ? 1 : i === 5 ? clamp((t - 0.1 - 0.12 * k) / (D - 0.6), 0, 1) : 0;
    P.asmP[k] = done(5) ? 1 : i === 5 ? clamp((t - (D - 0.55 + 0.2 * k)) / 0.9, 0, 1) : 0;
  }
  if (i === 1) P.events.push([0.6, 'warm']);
  if (i === 2) P.events.push([E, 'pop'], [E + 0.12, 'pop'], [E + 0.24, 'pop']);
  if (i === 5) for (let k = 0; k < 6; k++) P.events.push([D - 0.55 + 0.2 * k, 'note', k]);

  // --- slide 3: the colour drops ---
  P.drops.visible = i === 2 && t < E + 3.5;
  P.drops.descend = i === 2 ? clamp((t - (D - 1.4)) / 2.6, 0, 1) : 0;
  P.drops.explode = i === 2 ? t - E : -1;

  // --- Mojo ---
  const m = P.mojo;
  m.walk = 0; m.rotY = 0; m.vis = 1; m.squash.set(1, 1); m.tilt = 0;
  P.card.visible = false; P.card.faceCam = false;
  P.orbitScale = 1;
  P.focus.copy(STAGE);
  if (i <= 5) {
    m.pos.copy(STAGE); m.scale = MOJO_STAGE_SCALE;
  } else if (i === 6) {
    P.focus.set(GALLERY.x, 0, -1);
    const s7 = (u) => lerp(MOJO_STAGE_SCALE, S7, sm(0, 1, u));
    if (t < D) { arc(STAGE, GAL_IN, t / D, 7, m.pos); m.scale = s7(t / D); m.walk = 0.3; }
    else {
      const u = clamp((t - D) / 3.4, 0, 1);
      m.pos.copy(GAL_IN).lerp(GAL_STOP, u); m.scale = S7;
      m.walk = u < 1 ? 1 : 0;
      const cheer = t - (D + 8.0);
      if (cheer > 0 && cheer < 0.6) m.pos.y += Math.sin((cheer / 0.6) * Math.PI) * 0.5;
    }
    const g = P.gallery;
    const spread = sm(D + 2.2, D + 7.0, t) * 32;
    g.paintX = Math.max(m.pos.x + 1.2, GALLERY.x - 14 + spread);
    if (t < D * 0.4) g.paintX = -1e4;
    g.poster = clamp((t - (D + 1.9)) / 1.5, 0, 1);
    g.screenOn = sm(D + 2.5, D + 2.9, t);
    g.screenA = sm(D + 3.0, D + 3.8, t);
    g.screenB = sm(D + 4.2, D + 5.0, t);
    g.emerge = sm(D + 5.4, D + 6.6, t);
    g.fly = clamp((t - (D + 6.8)) / 1.3, 0, 1);
    P.events.push([D + 2.0, 'note', 2], [D + 3.0, 'note', 3], [D + 4.2, 'note', 5], [D + 5.4, 'note', 1], [D + 6.8, 'whoosh'], [D + 8.0, 'note', 6]);
  } else if (i === 7) {
    // the shadows stay in the gallery while the camera (gliding out of it) can still see Mojo there
    P.focus.set(gliding && t < T_OUT + 1.0 ? GALLERY.x : CITY.x, 0, -1);
    if (t < D) { leaveGallery(t, D, m); m.scale = lerp(S7, S8, t / D); m.rotY = Math.PI; }
    else {
      m.scale = S8;
      m.pos.copy(CITY_KEYS[0]); m.rotY = Math.PI;
      for (let j = 0; j < CITY_KEYS.length - 1; j++) {
        const land = D + HOP0 + HOP_STEP * j;
        if (t >= land - HOP_DUR) {
          const u = clamp((t - (land - HOP_DUR)) / HOP_DUR, 0, 1);
          arc(CITY_KEYS[j], CITY_KEYS[j + 1], u, 1.4, m.pos);
          m.rotY = CITY_KEYS[j + 1].x < CITY_KEYS[j].x ? Math.PI : 0;
        }
      }
    }
    for (let k = 0; k < 4; k++) {
      const land = D + HOP0 + HOP_STEP * k;
      P.city[k] = clamp((t - land + 0.05) / 1.15, 0, 1);
      P.events.push([land, 'note', k + 1]);
    }
    P.events.push([T_BONK, 'bonk'], [T_OUT + 0.25, 'note', 0]);
  } else if (i === 8) {
    P.focus.set(APPS.x, 0, APPS.z);
    const from = CITY_KEYS[CITY_KEYS.length - 1];
    if (t < D) { arc(from, APP_IN, t / D, 10, m.pos); m.scale = S9; m.walk = 0.3; m.rotY = 0; }
    else { m.pos.copy(APP_IN); m.scale = S9; }
    const shrink = sm(D, D + 0.6, t);
    m.vis = 1 - shrink;
    const c = P.card;
    c.visible = t > D;
    const u = clamp((t - (D + CARD_T0)) / CARD_T, 0, 1);
    if (u <= 0) { c.pos.copy(APP_IN); c.look.copy(APP_IN).add(V(1, 0, 0)); }
    else {
      CARD_CURVE.getPoint(u, c.pos);
      CARD_CURVE.getPoint(Math.min(1, u + 0.01), c.look);
      if (u >= 1) c.faceCam = true;
    }
    c.scale = easeOutBack(sm(D + 0.1, D + 0.8, t), 2) * 1.2;
    for (let k = 0; k < 5; k++) {
      const tc = D + CARD_T0 + crossU[k] * CARD_T;
      P.apps[k] = clamp((t - tc + 0.05) / 1.0, 0, 1);
      P.events.push([tc, 'note', k + 2]);
    }
    P.events.push([D, 'pop']);
  } else if (i === 9) {
    const pt = D * 0.62;
    const c = P.card;
    c.visible = t < pt + 0.1;
    const u = sm(0, pt, t);
    c.pos.copy(CARD_END).lerp(STAGE, u); c.pos.y += Math.sin(Math.PI * u) * 8;
    c.look.copy(STAGE); c.scale = 1.2 * (1 - sm(pt - 0.3, pt + 0.1, t));
    m.pos.copy(STAGE); m.scale = MOJO_CTA_SCALE;
    m.vis = t >= pt ? easeOutBack(clamp((t - pt) / 0.9, 0, 1), 2) : 0;
    P.orbitScale = lerp(1, 1.6, sm(0, D, t));
    P.events.push([pt, 'pop']);
  }
  // after their slide, the contexts stay styled
  if (i > 6) Object.assign(P.gallery, { paintX: 1e4, poster: 1, screenOn: 1, screenA: 1, screenB: 1, emerge: 1, fly: 1 });
  else if (i < 6) Object.assign(P.gallery, { paintX: -1e4, poster: 0, screenOn: 0, screenA: 0, screenB: 0, emerge: 0, fly: 0 });
  if (i > 7) P.city.fill(1); else if (i < 7) P.city.fill(0);
  if (i > 8) P.apps.fill(1); else if (i < 8) P.apps.fill(0);
  return P;
}
