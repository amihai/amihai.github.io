import * as THREE from 'three';
import { Assets, Builder, Walkable, canvasTex, drop, matte, mesh, metal, mulberry32, softBox, textured, tile } from '@engine';

const X = 6, Z = 4.5, H = 4.2, SKY = { x0: -3.6, x1: 4.6, z0: -1.5, z1: 0.3 }, DATA = [3, 4, 4, 6, 7, 9], YEARS = ['2021', '2022', '2023', '2024', '2025', '2026'];

export async function buildWorld(ctx) {
  const { scene } = ctx, tex = await new Assets('../../assets/', ctx).sets({ oak: 'diff nor rough' }), r = mulberry32(12), B = new Builder();
  await ctx.progress(0.6, 'Hanging the pictures…');
  const oak = (k) => textured(tex.oak, { color: [2.25 * k, 1.98 * k, 1.64 * k], normal: 0.35, roughness: 0.7 });
  const M = { wall: matte([0.8, 0.785, 0.76], 0.92), floor: [oak(0.92), oak(1), oak(1.08)], oak: oak(1.05), red: matte([0.56, 0.085, 0.045], 0.6), steel: metal('nickel', 0.35), leather: matte([0.2, 0.1, 0.055], 0.6), shadowGap: matte([0.12, 0.11, 0.1], 0.9) };

  // ---------- the room: walls, a ceiling with a deep slot of sky, a floor of single boards ----------
  const box = (m, a, b, o = {}) => B.box(m, { size: 0.8 }, a, b, { bevel: 0, ...o });
  box(M.wall, [-X - 0.3, 0, -Z - 0.3], [X + 0.3, H + 0.1, -Z]); box(M.wall, [-X - 0.3, 0, Z], [X + 0.3, H + 0.1, Z + 0.3]); box(M.wall, [-X - 0.3, 0, -Z], [-X, H + 0.1, Z]); box(M.wall, [X, 0, -Z], [X + 0.3, H + 0.1, Z]);
  const { x0, x1, z0, z1 } = SKY, T = 0.7;
  const E = 0.4;        // the ceiling lies over the walls, so that no light slips in at the joint
  box(M.wall, [-X - E, H, -Z - E], [X + E, H + 0.3, z0]); box(M.wall, [-X - E, H, z1], [X + E, H + 0.3, Z + E]); box(M.wall, [-X - E, H, z0], [x0, H + 0.3, z1]); box(M.wall, [x1, H, z0], [X + E, H + 0.3, z1]);
  box(M.wall, [x0 - 0.2, H + 0.3, z0 - 0.2], [x1 + 0.2, H + T, z0]); box(M.wall, [x0 - 0.2, H + 0.3, z1], [x1 + 0.2, H + T, z1 + 0.2]); box(M.wall, [x0 - 0.2, H + 0.3, z0], [x0, H + T, z1]); box(M.wall, [x1, H + 0.3, z0], [x1 + 0.2, H + T, z1]);
  for (let row = 0, z = -Z; z < Z - 0.01; row++, z += 0.18) for (let x = -X - r() * 1.6; x < X;) { const L = 1.6 + r() * 1.1, a = Math.max(-X, x), b = Math.min(X, x + L); if (b - a > 0.02) B.box(M.floor[Math.floor(r() * 3)], { size: 0.8, at: [r() * 9, 0, r() * 9] }, [a + 0.0006, -0.02, z + 0.0006], [b - 0.0006, 0, z + 0.1794], { bevel: 0.0012, skip: '-y' }); x += L; }
  for (const [a, b] of [[[-X, 0, -Z], [X, 0.012, -Z + 0.012]], [[-X, 0, -Z], [-X + 0.012, 0.012, Z]], [[X - 0.012, 0, -Z], [X, 0.012, Z]]]) box(M.shadowGap, a, b);
  // the sky above the slot: bright, unlit, and a source of light for the room
  const sky = mesh(new THREE.PlaneGeometry(x1 - x0 + 0.4, z1 - z0 + 0.4).rotateX(Math.PI / 2).translate((x0 + x1) / 2, H + T + 0.04, (z0 + z1) / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 6.1, 7.4) }), { cast: false, receive: false });
  scene.add(sky); scene.background = new THREE.Color(0.8, 0.86, 0.95);

  // ---------- prints: landscapes in three seasons, drawn here; replace them with your own pictures ----------
  const PAL = [['#f3e3c3', '#e2744b', '#8fb0a1', '#4f7f77', '#2c5450'], ['#f7ead2', '#d9a441', '#c9793f', '#9c4a2c', '#5e2b22'], ['#e9eef0', '#f0c9a0', '#a9bcc8', '#6f8ea3', '#3f5d74']];
  const poster = (c, seed) => canvasTex(900, 1200).draw((g, w, h) => {
    const q = mulberry32(seed); g.fillStyle = c[0]; g.fillRect(0, 0, w, h); g.fillStyle = c[1]; g.beginPath(); g.arc(w * (0.34 + q() * 0.3), h * 0.33, w * 0.15, 0, 7); g.fill();
    for (let k = 0; k < 3; k++) { g.fillStyle = c[2 + k]; g.beginPath(); g.moveTo(0, h); const y = h * (0.52 + k * 0.15), a = q() * 6; for (let x = 0; x <= w; x += 10) g.lineTo(x, y + Math.sin(x / (170 + k * 60) + a) * (62 - k * 14) + Math.sin(x / 71 + a * 2) * 14); g.lineTo(w, h); g.fill(); }
    for (let i = 0; i < 26000; i++) { g.fillStyle = q() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)'; g.fillRect(q() * w, q() * h, 2, 2); }
  }).tex;
  PAL.forEach((c, i) => {
    const x = -3.75 + i * 1.45, y = 1.62, w = 0.9, h = 1.2, z = -Z, f = 0.028;
    B.box(M.oak, { size: 0.8, at: [i, 0, 0] }, [x - w / 2 - 0.12 - f, y - h / 2 - 0.12 - f, z + 0.004], [x + w / 2 + 0.12 + f, y - h / 2 - 0.12, z + 0.045], { bevel: 0.0015 }); B.box(M.oak, { size: 0.8, at: [i, 3, 0] }, [x - w / 2 - 0.12 - f, y + h / 2 + 0.12, z + 0.004], [x + w / 2 + 0.12 + f, y + h / 2 + 0.12 + f, z + 0.045], { bevel: 0.0015 });
    for (const s of [-1, 1]) B.box(M.oak, { size: 0.8, turn: true, at: [i, s, 0] }, [x + s * (w / 2 + 0.12), y - h / 2 - 0.12, z + 0.004], [x + s * (w / 2 + 0.12 + f), y + h / 2 + 0.12, z + 0.045], { bevel: 0.0015 });
    box(matte([0.84, 0.83, 0.8], 0.95), [x - w / 2 - 0.12, y - h / 2 - 0.12, z + 0.002], [x + w / 2 + 0.12, y + h / 2 + 0.12, z + 0.02]);
    const print = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: poster(c, i + 3), roughness: 0.8 }), { cast: false }); print.position.set(x, y, z + 0.0215); scene.add(print);
    box(M.wall, [x + w / 2 + 0.2, y - h / 2 - 0.1, z], [x + w / 2 + 0.32, y - h / 2 - 0.02, z + 0.006], { bevel: 0.001 });
  });

  // ---------- numbers: columns of oak cubes on a low plinth ----------
  const PL = { x0: 1.05, x1: 4.15, z0: -1.95, z1: -1.05 }, top = 0.42, S = 0.135;
  B.box(M.wall, {}, [PL.x0, 0.03, PL.z0], [PL.x1, top, PL.z1], { bevel: 0.004 }); box(M.shadowGap, [PL.x0 + 0.04, 0, PL.z0 + 0.04], [PL.x1 - 0.04, 0.03, PL.z1 - 0.04]);
  const cubes = [], geo = tile(softBox(S, S, S, 0.004, 3), 0.8);
  DATA.forEach((n, i) => {
    const x = PL.x0 + 0.36 + i * 0.476;
    for (let k = 0; k < n; k++) { const g = geo.clone(), u = g.attributes.uv, a = r(), b = r(); for (let j = 0; j < u.count; j++) u.setXY(j, u.getX(j) + a, u.getY(j) + b); const m = mesh(g, M.floor[(i + k) % 3]); m.position.set(x + (r() - 0.5) * 0.008, 0, -1.55 + (r() - 0.5) * 0.008); m.rotation.y = (r() - 0.5) * 0.09; m.userData = { y: top + S / 2 + k * S, at: 0.25 + i * 0.42 + k * 0.17 }; scene.add(m); cubes.push(m); }
    const label = canvasTex(256, 96).draw((g) => { g.font = '600 50px Inter'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#4a443b'; g.fillText(YEARS[i], 128, 50); }).tex;
    const m = mesh(new THREE.PlaneGeometry(0.3, 0.1125), new THREE.MeshStandardMaterial({ map: label, transparent: true, roughness: 0.9 }), { cast: false }); m.position.set(x, 0.3, PL.z1 + 0.002); scene.add(m);
  });

  // ---------- a red board leaning on the west wall, a bench ----------
  const board = mesh(softBox(0.035, 2.2, 1.5, 0.004, 2), M.red); board.position.set(-X + 0.235, 1.09, -0.9); board.rotation.z = 0.155; scene.add(board);
  B.box(M.oak, { size: 0.8 }, [-0.9, 0.38, 1.35], [0.9, 0.43, 1.8], { bevel: 0.004 }); for (const x of [-0.7, 0.66]) B.box(M.oak, { size: 0.8, turn: true }, [x, 0, 1.4], [x + 0.05, 0.38, 1.75], { bevel: 0.003 });
  const seat = mesh(softBox(1.76, 0.055, 0.42, 0.022, 5), M.leather); seat.position.set(0, 0.455, 1.575); scene.add(seat);
  B.build(scene);

  const sun = new THREE.DirectionalLight('#fff0d8', 9), c = sun.shadow.camera;
  sun.castShadow = true; sun.shadow.mapSize.setScalar(ctx.phone ? 1024 : 2048); Object.assign(c, { left: -7, right: 7, top: 6, bottom: -6, near: 1, far: 40 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const walk = new Walkable({ bounds: { x0: -X + 0.35, x1: X - 0.35, z0: -Z + 0.35, z1: Z - 0.35 } });
  walk.box(PL, 0, top + S * 9, { stand: false }).box({ x0: -0.9, x1: 0.9, z0: 1.35, z1: 1.8 }, 0, 0.48).box({ x0: -X, x1: -X + 0.45, z0: -1.7, z1: -0.1 }, 0, 2.2, { stand: false });

  return {
    walk, floor: 'wood', listen: () => ({ indoor: 1 }),
    update(dt, time, deck) {
      const [e, a] = (deck.sunNow || [54, 196]).map((v) => (v * Math.PI) / 180);
      sun.target.position.set(0.5, 1.5, -0.6); sun.position.copy(sun.target.position).add(new THREE.Vector3(-Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(20));
      // the cubes fall into place when their slide begins, and are there on all the others
      const t = deck.index === 2 ? deck.t : Infinity;
      for (const m of cubes) { const s = t - m.userData.at; m.visible = s > -0.02; m.position.y = m.userData.y + (s < 2 ? drop(s, 1.1, 0.16) : 0); }
    },
  };
}
