import * as THREE from 'three';
import { bentBar, canvasTex, fabric, glazed, grain, imperfect, lathe, matte, mesh, metal, plate, roundedRect, softBox, textured, tile, weave } from '@engine';

// The object: a radio of our own design. Real sizes, real wall thickness, every edge rounded, parts that could be made.
const W = 0.25, H = 0.145, D = 0.105, FOOT = 0.008, FRONT = D / 2 - 0.007, DIAL = [0.068, 0.004];

export function buildRadio(tex) {
  const cloth = weave('#cbbfa6', { threads: 128 }), strap = grain({ count: 9000 });
  for (const t of [cloth.diff, cloth.bump]) t.repeat.set(9, 9);
  strap.repeat.set(26, 26);
  const M = {
    oak: imperfect(textured(tex.oak, { color: [2.1, 1.86, 1.56], normal: 0.35, roughness: 0.78 }), { tone: 0.05, rough: 0.08, scale: 9 }),
    linen: fabric('#ffffff', { map: cloth.diff, bumpMap: cloth.bump, bumpScale: 1.6 }),
    brass: metal('brass', 0.33, { anisotropy: 0.55 }),
    enamel: glazed([0.8, 0.77, 0.7], { roughness: 0.4, coatRoughness: 0.08 }),
    leather: matte([0.27, 0.12, 0.055], 0.62, { bumpMap: strap, bumpScale: 0.8 }),
    steel: metal('nickel', 0.34), paper: matte([0.055, 0.052, 0.05], 0.92), rubber: matte([0.03, 0.03, 0.03], 0.7), cork: imperfect(matte([0.42, 0.27, 0.15], 0.95), { tone: 0.2, scale: 160 }),
    board: glazed([0.03, 0.09, 0.075], { roughness: 0.5, coat: 0.6, coatRoughness: 0.25 }), chip: matte([0.025, 0.025, 0.027], 0.55), sleeve: matte([0.62, 0.3, 0.13], 0.7), tray: metal('aluminium', 0.42),
  };
  const root = new THREE.Group(), parts = {};
  root.position.y = FOOT + H / 2;
  // away: how far the part travels along z when the radio comes apart
  const part = (name, away, ...items) => { const g = new THREE.Group(); g.add(...items); g.userData.away = away; root.add(g); parts[name] = g; return g; };
  const put = (m, x = 0, y = 0, z = 0, rx = 0) => { m.position.set(x, y, z); m.rotation.x = rx; return m; };
  const turned = (profile, mat, o) => { const m = mesh(lathe(profile, o), mat); m.rotation.x = Math.PI / 2; return m; };       // a lathe part whose axis is z

  // the body: one strip of oak bent around, a leather handle, cork feet
  const shell = mesh(tile(plate(roundedRect(W, H, 0.034), D, { bevel: 0.0016, holes: [roundedRect(W - 0.02, H - 0.02, 0.025)], curve: 32 }), 0.62), M.oak);
  const handle = mesh(bentBar([[-0.078, H / 2 + 0.0016, 0], [-0.07, H / 2 + 0.004, 0], [-0.045, H / 2 + 0.017, 0], [0, H / 2 + 0.024, 0], [0.045, H / 2 + 0.017, 0], [0.07, H / 2 + 0.004, 0], [0.078, H / 2 + 0.0016, 0]], { w: 0.021, t: 0.0028, across: [0, 0, 1], samples: 96 }), M.leather);
  const screws = [-0.074, 0.074].map((x) => put(mesh(lathe([[0, 0.0052], [0.003, 0.0048], [0.0046, 0.003], [0.0048, 0]].reverse(), { segments: 32 }), M.brass), x, H / 2 + 0.0008));
  const feet = [[-0.09, -0.034], [0.09, -0.034], [-0.09, 0.034], [0.09, 0.034]].map(([x, z]) => put(mesh(new THREE.CylinderGeometry(0.0085, 0.0085, FOOT, 32), M.cork), x, -H / 2 - FOOT / 2, z));
  part('body', 0, shell, handle, ...screws, ...feet);

  part('cloth', 0.19, put(mesh(softBox(W - 0.0212, H - 0.0212, 0.006, 0.0028, 5), M.linen), 0, 0, FRONT - 0.003));
  // an enamel ring with the frequencies printed on it, and the brass knob in the middle
  const print = canvasTex(1024, 1024).draw((g, w) => {
    g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, w, w); g.translate(w / 2, w / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i <= 40; i++) {
      const a = (-130 + (i / 40) * 260) * (Math.PI / 180), big = i % 8 === 0;
      g.save(); g.rotate(a); g.fillStyle = big ? '#2b2620' : '#8d8474'; g.fillRect(-(big ? 3 : 1.5), -462, big ? 6 : 3, big ? 34 : 20);
      if (big) { g.font = '600 46px Inter'; g.fillText(String(88 + i / 2), 0, -388); }
      g.restore();
    }
    g.font = '500 30px Inter'; g.fillStyle = '#8d8474'; g.fillText('MHz', 0, 404);
  }).tex;
  const face = mesh(new THREE.CircleGeometry(0.0335, 96), M.enamel.clone(), { cast: false });
  face.material.map = print; face.material.color.set(0xffffff); face.position.set(...DIAL, FRONT + 0.0031);
  const ring = turned([[0.0336, 0], [0.0352, 0], [0.0352, 0.0034], [0.0336, 0.0036]], M.brass, { round: 0.0005 });
  ring.position.set(...DIAL, FRONT);
  part('dial', 0.27, face, ring);
  const knob = turned([[0, 0], [0.0202, 0], [0.0202, 0.013], [0.0186, 0.0148], [0.0005, 0.0144]], M.brass, { round: 0.0011 });
  const grip = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.00055, 0.00055, 0.0115, 6), M.brass, 72), m4 = new THREE.Matrix4();
  for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; grip.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * 0.0203, 0.0066, Math.sin(a) * 0.0203)); }
  grip.castShadow = true; knob.add(grip);
  const mark = put(mesh(softBox(0.0014, 0.0085, 0.0006, 0.0003, 2), M.paper, { cast: false }), 0.0068, 0.0118, 0.0147);
  mark.rotation.z = -0.52;
  const tuning = part('knob', 0.35, knob, mark);
  tuning.position.set(...DIAL, FRONT + 0.0036);

  // inside: a paper-cone speaker, a tray with the board and two cells, the back
  const cone = turned([[0.0355, 0], [0.0372, 0.0012], [0.034, 0.0026], [0.0318, 0.0006], [0.0135, -0.0105], [0.0125, -0.0098], [0.008, -0.0052], [0, -0.0038]].reverse(), M.paper, { round: 0.001 });
  M.paper.side = THREE.DoubleSide;
  const frame = turned([[0.0405, -0.0014], [0.0405, 0.0012], [0.0352, 0.0012], [0.0352, -0.002], [0.019, -0.018], [0.0165, -0.018]], M.steel, { round: 0.0006 }), magnet = turned([[0, -0.031], [0.021, -0.031], [0.021, -0.018], [0, -0.018]], M.rubber, { round: 0.001 });
  M.steel.side = THREE.DoubleSide;
  const driver = part('driver', 0.1, cone, frame, magnet);
  driver.position.set(-0.05, 0, 0.028);
  const cells = [-0.0105, 0.0105].map((y) => { const g = new THREE.Group(), c = mesh(new THREE.CylinderGeometry(0.0092, 0.0092, 0.061, 40), M.sleeve), t = mesh(new THREE.CylinderGeometry(0.0089, 0.0089, 0.0645, 40), M.steel); c.rotation.z = t.rotation.z = Math.PI / 2; g.add(c, t); return put(g, -0.055, y - 0.02, -0.0165); });
  const chips = [[0.045, 0.018, 0.018, 0.014], [0.078, 0.014, 0.01, 0.01], [0.05, -0.02, 0.012, 0.012], [0.08, -0.022, 0.016, 0.008]].map(([x, y, w, h]) => put(mesh(softBox(w, h, 0.0022, 0.0004, 2), M.chip), x, y, -0.0238));
  const coil = put(mesh(new THREE.TorusGeometry(0.0062, 0.0026, 14, 40), M.brass), 0.022, 0.022, -0.022);
  const inside = part('battery', -0.14, put(mesh(softBox(0.216, 0.108, 0.0016, 0.0007, 3), M.tray), 0, 0, -0.0282), put(mesh(softBox(0.094, 0.082, 0.0016, 0.0006, 3), M.board), 0.058, 0, -0.0258), ...cells, ...chips, coil);
  const holes = []; for (let i = 0; i < 11; i++) for (let j = 0; j < 4; j++) { const p = new THREE.Path(); p.absarc(-0.06 + i * 0.012, -0.018 + j * 0.012, 0.0024, 0, Math.PI * 2, true); holes.push(p); }
  part('back', -0.25, put(mesh(tile(plate(roundedRect(W - 0.0206, H - 0.0206, 0.0248), 0.005, { bevel: 0.0008, holes }), 0.62), M.oak), 0, 0, -D / 2 + 0.0065));

  const at = (g, x, y, z) => () => root.localToWorld(new THREE.Vector3(x, y, z).add(g.position));
  return {
    root, parts,
    anchors: { radio: root, oak: at(parts.body, -0.07, H / 2 - 0.004, 0.049), cloth: at(parts.cloth, -0.04, -0.012, FRONT), knob: at(parts.knob, 0.012, -0.012, 0.014), driver: at(parts.driver, 0, -0.038, 0.002), battery: at(parts.battery, -0.075, -0.036, -0.012), body: at(parts.body, 0.02, H / 2 + 0.002, 0.04) },
    // k: 0 together, 1 apart. The outer parts leave first
    explode(k) { const far = 0.35; for (const g of Object.values(parts)) { const a = g.userData.away, late = 0.35 * (1 - Math.abs(a) / far), q = Math.min(1, Math.max(0, (k - late * (1 - k)) )); g.userData.z0 ??= g.position.z; g.position.z = g.userData.z0 + a * q; } },
  };
}
