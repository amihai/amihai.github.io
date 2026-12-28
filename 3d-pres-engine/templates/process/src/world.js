import * as THREE from 'three';
import {
  Assets, Builder, DECAL, Instances, Studio, canvasTex, chapter, clamp, drop, fabric, imperfect, lathe, matte, mesh, metal, mulberry32, plate, roundedRect, smoothstep, softBox, textured, tile, toss,
} from '@engine';
import { FLIGHT, RISE, STORY, WORK, gateAt } from './story.js';

// The machine, in metres: a board of 1.6 x 0.7 m, three little houses that send parcels down their ramps, a roller belt,
// five stations that rise out of the board, a gate, and a crate for what is sent back.
const TOP = 0.04, BELT_Y = TOP + 0.078, X0 = -0.4, RAMPS = [-0.19, 0, 0.19], RAMP_TOP = [-0.7, BELT_Y + 0.1], RAMP_END = [-0.43, BELT_Y + 0.006];
const STATIONS = [[0.5, 0], [0.5, -0.19], [0.5, 0.19], [0.69, -0.095], [0.69, 0.095]], BLOCK = 0.088, PAD = TOP + BLOCK + 0.004, CRATE = [-0.36, 0.5];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export async function buildWorld(ctx) {
  const { scene } = ctx, tex = await new Assets('../../assets/', ctx).sets({ oak: 'diff nor rough' });
  await ctx.progress(0.6, 'Winding it up…');
  const studio = new Studio(ctx, { size: 0.95, backdrop: '#ece6db', key: [50, 215], gloss: 0.3 });
  const wood = (color, scale = 9) => imperfect(textured(tex.oak, { color, normal: 0.3, roughness: 0.82 }), { tone: 0.05, rough: 0.08, scale });
  const M = { oak: wood([2.2, 1.98, 1.68]), birch: wood([3.1, 2.95, 2.6]), walnut: wood([0.95, 0.72, 0.55]), steel: metal('nickel', 0.3), brass: metal('brass', 0.32), felt: fabric('#5f7f74'), gate: matte([0.52, 0.13, 0.055], 0.55), dark: matte([0.05, 0.04, 0.035], 0.9) };
  const box = (w, h, d, mat, x, y, z, r = 0.0025) => { const m = mesh(tile(softBox(w, h, d, r, 3), 0.42), mat); m.position.set(x, y, z); return m; };
  const add = (...o) => { scene.add(...o); return o[0]; };

  // ---------- the board, with its words burnt in ----------
  const board = add(mesh(tile(plate(roundedRect(1.62, 0.72, 0.05), TOP, { bevel: 0.004 }), 0.6), M.oak));
  board.rotation.x = -Math.PI / 2; board.position.y = TOP / 2;
  const words = (text, x, z, w = 0.3) => {
    const t = canvasTex(768, 128).draw((g) => { g.font = '600 62px Inter'; g.letterSpacing = '14px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(58,34,18,0.86)'; g.fillText(text, 391, 66); }).tex;
    const m = mesh(new THREE.PlaneGeometry(w, w / 6), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, ...DECAL }), { cast: false });
    m.rotation.x = -Math.PI / 2; m.position.set(x, TOP + 0.0006, z); add(m);
  };
  words('SENDERS', -0.68, 0.315); words('QUEUE', -0.02, 0.13); words('STATIONS', 0.6, 0.315);

  // ---------- houses and ramps ----------
  const B = new Builder(), oak = { size: 0.42 };
  RAMPS.forEach((z, i) => {
    const end = V(RAMP_END[0], RAMP_END[1], z * 0.32), top = V(RAMP_TOP[0], RAMP_TOP[1], z), dir = end.clone().sub(top), L = dir.length(), g = new THREE.Group();
    g.position.copy(top).lerp(end, 0.5); g.quaternion.setFromUnitVectors(V(1, 0, 0), dir.normalize());
    g.add(box(L + 0.04, 0.008, 0.07, M.birch, 0, -0.004, 0)); for (const s of [-1, 1]) g.add(box(L + 0.04, 0.02, 0.006, M.oak, 0, 0.004, s * 0.037));
    add(g, box(0.012, RAMP_TOP[1] - TOP - 0.06, 0.05, M.oak, -0.57, (RAMP_TOP[1] + TOP) / 2 - 0.03, z * 0.68));
    // a house with an open front: parcels come out of the dark, not out of nowhere
    const y = RAMP_TOP[1] - 0.014, [a, b] = [-0.78, -0.665], h = 0.095;
    B.box(M.oak, oak, [a, TOP, z - 0.052], [b, y, z + 0.052], { bevel: 0.002 });
    B.box(M.birch, oak, [a, y, z - 0.052], [b, y + h, z - 0.043], { bevel: 0.0015 }); B.box(M.birch, oak, [a, y, z + 0.043], [b, y + h, z + 0.052], { bevel: 0.0015 }); B.box(M.birch, oak, [a, y, z - 0.043], [a + 0.006, y + h, z + 0.043], { bevel: 0 }); B.box(M.dark, oak, [a + 0.006, y, z - 0.043], [a + 0.009, y + h, z + 0.043], { bevel: 0 });
    for (const s of [-1, 1]) { const roof = box(0.135, 0.007, 0.078, M.walnut, (a + b) / 2 + 0.004, y + h + 0.02, z + s * 0.031, 0.0015); roof.rotation.x = s * 0.62; add(roof); }
    const gable = mesh(plate([[-0.052, 0], [0.052, 0], [0, 0.037]], 0.004, { bevel: 0.0006 }), M.birch); gable.rotation.y = Math.PI / 2; gable.position.set(b - 0.004, y + h, z); add(gable);
  });

  // ---------- the roller belt ----------
  const rolls = new Instances(), L = 0.75;
  for (let x = X0 - 0.018; x < X0 + L; x += 0.0165) rolls.add([x, BELT_Y - 0.0055, 0], { rot: [Math.PI / 2, 0, 0] });
  add(rolls.build(new THREE.CylinderGeometry(0.0055, 0.0055, 0.078, 14), M.steel));
  for (const s of [-1, 1]) { B.box(M.oak, oak, [X0 - 0.03, BELT_Y - 0.02, s * 0.0395], [X0 + L, BELT_Y + 0.008, s * 0.0475], { bevel: 0.002 }); for (const x of [X0 + 0.02, X0 + L / 2, X0 + L - 0.04]) B.box(M.oak, oak, [x - 0.008, TOP, s * 0.0395], [x + 0.008, BELT_Y - 0.02, s * 0.0475], { bevel: 0.0015 }); }

  // ---------- the way back: a slide to the front and a crate on the table ----------
  const chute = new THREE.Group(), c0 = V(-0.4, BELT_Y - 0.012, 0.09), c1 = V(CRATE[0], 0.115, 0.4), cd = c1.clone().sub(c0), cl = cd.length();
  chute.position.copy(c0).lerp(c1, 0.5); chute.quaternion.setFromUnitVectors(V(0, 0, 1), cd.normalize());
  chute.add(box(0.074, 0.007, cl, M.birch, 0, -0.004, 0)); for (const s of [-1, 1]) chute.add(box(0.006, 0.018, cl, M.oak, s * 0.038, 0.004, 0));
  add(chute); B.box(M.oak, oak, [CRATE[0] - 0.03, TOP, 0.27], [CRATE[0] + 0.02, 0.107, 0.282], { bevel: 0.002 });
  const [cx, cz] = CRATE;
  for (const y of [0.004, 0.038, 0.072]) { for (const s of [-1, 1]) { B.box(M.birch, oak, [cx - 0.105, y, cz + s * 0.082], [cx + 0.105, y + 0.028, cz + s * 0.088], { bevel: 0.0015 }); B.box(M.birch, oak, [cx + s * 0.105, y, cz - 0.082], [cx + s * 0.099, y + 0.028, cz + 0.082], { bevel: 0.0015 }); } }
  for (const x of [-1, 1]) for (const z of [-1, 1]) B.box(M.oak, oak, [cx + x * 0.099, 0, cz + z * 0.082], [cx + x * 0.085, 0.104, cz + z * 0.068], { bevel: 0.0015 });
  B.box(M.oak, oak, [cx - 0.1, 0.002, cz - 0.08], [cx + 0.1, 0.008, cz + 0.08], { bevel: 0.001 });

  // ---------- the gate ----------
  for (const s of [-1, 1]) B.box(M.oak, oak, [X0 - 0.036, TOP, s * 0.05], [X0 - 0.02, BELT_Y + 0.135, s * 0.064], { bevel: 0.002 });
  B.box(M.oak, oak, [X0 - 0.038, BELT_Y + 0.135, -0.068], [X0 - 0.018, BELT_Y + 0.15, 0.068], { bevel: 0.002 });
  const gate = add(box(0.006, 0.07, 0.098, M.gate, X0 - 0.028, 0, 0, 0.002)), knob = mesh(lathe([[0, 0], [0.006, 0.001], [0.0045, 0.006], [0.007, 0.011], [0, 0.015]], { segments: 32, round: 0.001 }), M.brass);
  knob.position.y = 0.036; gate.add(knob);
  B.build(scene);

  // ---------- stations: a block with a felt pad and a brass stamp ----------
  const stations = STATIONS.map(([x, z], i) => {
    const g = new THREE.Group(), head = new THREE.Group(), inlay = add(mesh(plate(roundedRect(0.112, 0.112, 0.014), 0.002, { bevel: 0.0004, holes: [roundedRect(0.1, 0.1, 0.01)] }), M.walnut, { cast: false }));
    inlay.rotation.x = -Math.PI / 2; inlay.position.set(x, TOP + 0.0002, z);
    g.add(box(0.098, BLOCK, 0.098, M.birch, 0, BLOCK / 2, 0, 0.006));
    const pad = mesh(plate(roundedRect(0.066, 0.066, 0.008), 0.004, { bevel: 0.001 }), M.felt); pad.rotation.x = -Math.PI / 2; pad.position.y = BLOCK + 0.002; g.add(pad);
    const post = mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.12, 20), M.brass); post.position.set(0.04, BLOCK + 0.06, 0); g.add(post);
    head.add(box(0.05, 0.006, 0.012, M.brass, 0.02, 0, 0, 0.0015));
    const stamp = mesh(lathe([[0, -0.03], [0.0135, -0.03], [0.0135, -0.022], [0.005, -0.017], [0.0042, 0.004], [0.0075, 0.012], [0, 0.017]], { segments: 40, round: 0.0014 }), M.brass); head.add(stamp); g.add(head);
    g.position.set(x, 0, z); scene.add(g);
    return { g, head, lives: STORY.stations[i].lives, jobs: STORY.parcels.filter((p) => p.station === i).map((p) => p.taken + FLIGHT) };
  });

  // ---------- parcels ----------
  const r = mulberry32(4), kraft = canvasTex(512, 512, { repeat: true }).draw((g) => {
    g.fillStyle = '#bd9262'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5200; i++) { g.fillStyle = r() < 0.5 ? 'rgba(90,58,28,0.10)' : 'rgba(255,232,196,0.10)'; g.fillRect(r() * 512, r() * 512, 2 + r() * 16, 1 + r() * 1.4); }
    g.fillStyle = 'rgba(226,203,160,0.86)'; g.fillRect(0, 226, 512, 62); g.fillStyle = '#f4efe4'; g.fillRect(300, 50, 150, 104); g.fillStyle = '#4a4238';
    for (const [y, w] of [[72, 100], [92, 70], [112, 112]]) g.fillRect(320, y, w, 7);
  }).tex;
  const S = [0.05, 0.04, 0.046], N = STORY.parcels.length, parcels = new THREE.InstancedMesh(tile(softBox(...S, 0.0022, 3), 0.052).translate(0, S[1] / 2, 0), imperfect(new THREE.MeshStandardMaterial({ map: kraft, roughness: 0.88 }), { tone: 0.05, scale: 14 }), N);
  parcels.castShadow = parcels.receiveShadow = true; parcels.frustumCulled = false; scene.add(parcels);
  const look = STORY.parcels.map((p) => { parcels.setColorAt(p.id, new THREE.Color().setScalar(0.86 + r() * 0.26)); return { size: 0.9 + r() * 0.16, yaw: (r() - 0.5) * 0.16, nest: [(p.id % 3) * 0.058 - 0.058, ((p.id * 7) % 2) * 0.062 - 0.031, r() * 0.7 - 0.35] }; });
  // which of the refused ones is the last in its place in the crate: older ones below it need not be drawn
  const back = STORY.parcels.filter((p) => p.refused !== undefined); back.forEach((p, i) => { p.slot = i % 12; p.gone = back[i + 12]?.refused + 1.25; });

  const P = V(0, 0, 0), a = V(0, 0, 0), b = V(0, 0, 0), q = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4(), one = V(1, 1, 1), HEAD = V(X0 + 0.72, BELT_Y, 0), slope = Math.atan2(RAMP_TOP[1] - RAMP_END[1], RAMP_END[0] - RAMP_TOP[0]);
  // where a parcel is at time t, or false
  function locate(p, t) {
    if (t < p.born) return false;
    const z = RAMPS[p.ramp], w = look[p.id]; let pitch = 0, yaw = w.yaw;
    if (!(t >= p.enter) && !(t >= p.refused)) {
      const k = clamp(p.pos.at(t) / 0.3, 0, 1);
      P.set(RAMP_TOP[0] + (RAMP_END[0] - RAMP_TOP[0]) * k, RAMP_TOP[1] + (RAMP_END[1] - RAMP_TOP[1]) * k, z * (1 - 0.68 * k)); pitch = -slope; yaw += Math.atan2(z * 0.68, 0.27);
    } else if (t >= p.refused) {
      const s = t - p.refused, layer = Math.floor(p.slot / 6), y = 0.009 + layer * 0.042;
      if (s > 1.25 && t > p.gone) return false;
      if (s < 0.3) { P.set(RAMP_END[0] + 0.03 * (s / 0.3), RAMP_END[1] - 0.008 * (s / 0.3), z * 0.32 + (0.1 - z * 0.32) * smoothstep(0, 0.3, s)); yaw += s * 2; } else if (s < 0.85) { const k = ((s - 0.3) / 0.55) ** 1.3; P.lerpVectors(c0, c1, k); P.y += 0.004; e.set(0.05, 0, 0); } else {
        const k = clamp((s - 0.85) / 0.4, 0, 1); toss(P, a.copy(c1), b.set(cx + w.nest[0] + 0.012, y, cz + (p.slot % 2 ? 0.034 : -0.034)), k, 0.3); yaw += w.nest[2] * k;
      }
    } else if (!(t >= p.taken)) {
      const s = p.track.at(t), k = smoothstep(0, 0.055, s); P.set(X0 + s, RAMP_END[1] + (BELT_Y - RAMP_END[1]) * k, z * 0.32 * (1 - k));
    } else {
      const s = t - p.taken, st = STATIONS[p.station]; b.set(st[0], PAD, st[1]);
      if (s > FLIGHT + WORK) return false;
      if (s < FLIGHT) toss(P, HEAD, b, s / FLIGHT, FLIGHT); else { P.copy(b); P.y += drop(s - FLIGHT + 0.05, 0.012) - 0.05 * smoothstep(WORK - 0.34, WORK, s - FLIGHT); }
    }
    q.setFromEuler(e.set(0, yaw, pitch, 'YZX'));
    m4.compose(P, q, one.setScalar(w.size));
    return true;
  }
  const HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

  function draw(t) {
    for (const p of STORY.parcels) parcels.setMatrixAt(p.id, locate(p, t) ? m4 : HIDE);
    parcels.instanceMatrix.needsUpdate = true;
    for (const s of stations) {
      let up = 0; for (const [from, to] of s.lives) up = Math.max(up, smoothstep(from, from + RISE, t) * (1 - smoothstep(to, to + RISE, t)));
      s.g.position.y = TOP - (1 - up) * (BLOCK + 0.13); s.g.visible = up > 0.001;
      let press = 0; for (const j of s.jobs) { const x = t - j; if (x > 0 && x < WORK) press = Math.max(press, ...[0.42, 0.86].map((c) => Math.exp(-(((x - c) / 0.09) ** 2)))); }
      s.head.position.y = BLOCK + 0.115 - 0.041 * press;
    }
    // the gate comes down, and lifts for every parcel it lets through
    let lift = 0; for (const p of STORY.parcels) if (p.enter > 36) lift = Math.max(lift, smoothstep(p.enter - 0.22, p.enter - 0.05, t) * (1 - smoothstep(p.enter + 0.16, p.enter + 0.34, t)));
    gate.position.y = BELT_Y + 0.036 + 0.062 * (1 - gateAt(t) * (1 - lift));
  }

  let shown = -1;
  return {
    daylight: studio, mirrors: studio.mirrors,
    update(dt, time, deck) {
      const s = deck.content(deck.index), t = chapter(deck.t, ...s.chapter);
      if (Math.abs(t - shown) > 1e-4) { shown = t; draw(t); studio.dirty = true; }
    },
  };
}
