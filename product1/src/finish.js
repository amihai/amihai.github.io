import * as THREE from 'three';
import { canvasTex, imperfect, matte, mulberry32, DECAL } from '@engine';
import { TAU, DEG } from './form.js';

// What a watchmaker does to a surface: brushing, sunburst, perlage, Côtes de Genève, engraving, print, lume, leather, rubber.
// Brushed metal is not a picture of scratches: what one sees is how it mirrors light, stretched across the direction of the brush.
// The maps here therefore hold directions (anisotropy); the light of the studio does the rest and moves over them.
const SANS = '"Inter", "Helvetica Neue", Arial, sans-serif', { sin, cos, hypot, floor, min, max, abs, sqrt } = Math;
const mix = (a, b, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join()})`; };
const hash = (n) => { const s = sin(n * 127.1) * 43758.5453; return s - floor(s); };
const spaced = (t, k = 1) => t.split('').join('\u200a'.repeat(k));

// a texture computed pixel by pixel; fn(u, v) returns bytes
function pixels(size, fn, { srgb = false, repeat = true } = {}) {
  const T = canvasTex(size, size, { srgb, repeat, aniso: 16 }), img = T.g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const c = fn((x + 0.5) / size, 1 - (y + 0.5) / size), i = (y * size + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; }
  T.g.putImageData(img, 0, 0); T.tex.needsUpdate = true; return T.tex;
}
const way = (x, y, k = 1) => { const l = hypot(x, y) || 1; return [127.5 + (127.5 * x) / l, 127.5 + (127.5 * y) / l, 255 * k]; };       // a direction as a colour
const centred = (tex, mm) => { const t = tex.clone(); t.repeat.setScalar(1 / mm); t.offset.setScalar(0.5); t.needsUpdate = true; return t; };      // for things drawn around their middle
const every = (tex, mm, turn = 0, at = 0) => { const t = tex.clone(); t.repeat.setScalar(1 / mm); t.rotation = turn; t.offset.set(at, at); t.needsUpdate = true; return t; };

// ---------- maps (made once, shared by every watch)
export function makeMaps() {
  const M = {}, r = mulberry32(7);
  // long fine lines along u: straight brushing. Light and dark lines, and a roughness that goes with them
  M.lines = canvasTex(1024, 1024, { repeat: true, aniso: 16 }).draw((g, w, h) => { g.fillStyle = '#e9e9e9'; g.fillRect(0, 0, w, h); for (let i = 0; i < 6400; i++) { const v = r() < 0.5 ? 255 : 178 + r() * 40; g.fillStyle = `rgba(${v},${v},${v},${0.16 + r() * 0.24})`; const l = w * (0.12 + r() * 0.7), x = r() * w, y = r() * h; g.fillRect(x, y, l, 0.7 + r()); g.fillRect(x - w, y, l, 0.7 + r()); } }).tex;
  // radial brushing (dials, rotor rims, ratchet wheels): the light is stretched around the centre
  M.sun = pixels(512, (u, v) => way(-(v - 0.5), u - 0.5), { repeat: false });
  M.round = pixels(512, (u, v) => way(u - 0.5, v - 0.5), { repeat: false });                       // circular brushing: turned parts
  // perlage: overlapping spots left by a small turning peg, each with circular marks
  const N = 9, spot = (u, v) => { const x = u * N, y = v * N, i0 = floor(x), j0 = floor(y); let best = null; for (let j = 1; j >= -1; j--) for (let i = 1; i >= -1; i--) { const jj = j0 + j, ii = i0 + i, cx = ii + 0.5 + ((((jj % 2) + 2) % 2) - 0.5) * 0.5, cy = jj + 0.5, q = hypot(x - cx, y - cy); if (q < 0.92 && !best) best = [x - cx, y - cy, q, (((jj % N) + N) % N) * N + (((ii % N) + N) % N)]; } return best || [1, 0, 0.9, 0]; };
  M.perlageWay = pixels(768, (u, v) => { const s = spot(u, v); return way(s[0], s[1], min(1, s[2] * 6)); });
  M.perlage = pixels(768, (u, v) => { const [, , q, id] = spot(u, v), ring = hash(floor(q * 46) + id * 13.7), c = (0.86 + 0.14 * ring) * (1 - 0.16 * max(0, (q - 0.78) / 0.14)) * (0.95 + 0.05 * hash(id)); return [c * 236, c * 237, c * 240]; }, { srgb: true });
  // Côtes de Genève: bands with marks that swing across their width, so that light runs over each band from edge to edge
  const B = 4; M.cotesWay = pixels(512, (u) => { const t = (u * B) % 1, a = (t - 0.5) * 62 * DEG; return way(sin(a), cos(a), 1); });
  M.cotes = pixels(1024, (u, v) => { const t = (u * B) % 1, y = v * B * 5 + sqrt(max(0, 5.6 - (t - 0.12) ** 2 * 5)) * 1.9, n = hash(floor((y % (B * 5)) * 26) + floor(u * B) * 77), e = min(t, 1 - t), c = (0.88 + 0.12 * n) * (e < 0.02 ? 0.72 : 1); return [c * 238, c * 239, c * 242]; }, { srgb: true });
  M.cotesBend = pixels(256, (u) => { const t = (u * B) % 1, x = -sin((t - 0.5) * 2) * 0.055; return [127.5 + 127.5 * x, 127.5, 255]; });
  // leather: pores and small folds; rubber: a woven relief pressed into it
  M.pores = canvasTex(1024, 1024, { srgb: false, repeat: true }).draw((g, w, h) => { g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 17000; i++) { const x = r() * w, y = r() * h, q = 1.6 + r() * 4.6; g.strokeStyle = `rgba(40,40,40,${0.12 + r() * 0.25})`; g.lineWidth = 0.8 + r(); g.beginPath(); g.ellipse(x, y, q, q * (0.5 + r() * 0.5), r() * 3, 0, 7); g.stroke(); if (i % 3 === 0) { g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.1})`; g.fill(); } } }).tex;
  M.weave = pixels(512, (u, v) => { const x = u * 24, y = v * 24, o = (floor(x) + floor(y)) % 2, a = (x % 1) - 0.5, b = (y % 1) - 0.5, h = o ? cos(a * 3.1) * (0.72 + 0.28 * cos(b * 3.1)) : cos(b * 3.1) * (0.72 + 0.28 * cos(a * 3.1)), k = 70 + 165 * h; return [k, k, k]; });
  return M;
}

// ---------- metals and stones of the movement
export function movementMaterials(M) {
  const P = (o) => new THREE.MeshPhysicalMaterial({ metalness: 1, ...o }), rhodium = new THREE.Color(0.80, 0.80, 0.815), gold = new THREE.Color(0.96, 0.72, 0.36);
  const cotes = { map: every(M.cotes, 6.4, 36 * DEG), anisotropyMap: every(M.cotesWay, 6.4, 36 * DEG), normalMap: every(M.cotesBend, 6.4, 36 * DEG) };
  return {
    cotes: P({ color: rhodium, roughness: 0.27, anisotropy: 0.72, ...cotes }),
    perlage: P({ color: rhodium.clone().multiplyScalar(0.96), roughness: 0.34, anisotropy: 0.6, map: every(M.perlage, 12.5), anisotropyMap: every(M.perlageWay, 12.5) }),
    polished: P({ color: rhodium, roughness: 0.09 }),                                            // bevels, sinks
    steel: P({ color: new THREE.Color(0.62, 0.62, 0.64), roughness: 0.14 }),
    satin: P({ color: rhodium, roughness: 0.3, anisotropy: 0.7, anisotropyRotation: Math.PI / 2, map: every(M.lines, 9) }),
    brass: P({ color: gold, roughness: 0.24, anisotropy: 0.6, anisotropyMap: centred(M.round, 16) }),      // wheels: circular grain
    brassEdge: P({ color: gold, roughness: 0.16 }),
    bronze: P({ color: new THREE.Color(0.98, 0.76, 0.44), roughness: 0.1 }),                      // the balance
    sunray: P({ color: rhodium, roughness: 0.24, anisotropy: 0.85, anisotropyMap: centred(M.sun, 30) }),
    tungsten: P({ color: new THREE.Color(0.47, 0.475, 0.49), roughness: 0.3, anisotropy: 0.85, anisotropyMap: centred(M.sun, 30) }),
    cotesRotor: P({ color: rhodium, roughness: 0.26, anisotropy: 0.72, map: every(M.cotes, 6.4, 0), anisotropyMap: every(M.cotesWay, 6.4, 0), normalMap: every(M.cotesBend, 6.4, 0) }),
    sunrayGold: P({ color: gold, roughness: 0.25, anisotropy: 0.8, anisotropyMap: centred(M.sun, 16) }),
    titanium: P({ color: new THREE.Color(0.62, 0.6, 0.57), roughness: 0.28, anisotropy: 0.65, anisotropyMap: centred(M.round, 40) }),
    window: sapphire(0.5),
    blued: P({ color: new THREE.Color(0.045, 0.115, 0.52), roughness: 0.13 }),
    spring: P({ color: new THREE.Color(0.06, 0.16, 0.66), roughness: 0.2, side: THREE.DoubleSide }),
    slot: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.5, metalness: 0.6 }),
    ruby: new THREE.MeshPhysicalMaterial({ color: 0x8c0a30, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.02, emissive: 0x5a0418, emissiveIntensity: 0.22 }),
    pallet: new THREE.MeshPhysicalMaterial({ color: 0xb01440, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0x7a0a26, emissiveIntensity: 0.4 }),
    gilt: P({ color: new THREE.Color(0.95, 0.68, 0.27), roughness: 0.22, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.7 }),
  };
}
// words engraved along an arc and filled with gold, as a thin layer over a part. lines: [{ text, r, size, from (degrees, centre), out }]
export function engraving(lines, mm = 30, { color = '#f4bf62', px = 2048, metal = true } = {}) {
  const t = canvasTex(px, px, { aniso: 16 }).draw((g, w) => {
    const k = w / mm; g.translate(w / 2, w / 2); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const L of lines) {
      g.font = `${L.weight || 600} ${L.size * k}px ${SANS}`; const track = (L.track ?? 0.16) * L.size, s = L.text.split(''), wd = s.map((c) => g.measureText(c).width / k + track), all = wd.reduce((a, b) => a + b, 0), dir = L.inside ? -1 : 1; let at = -all / 2;
      if (L.straight) { g.save(); g.translate(L.x * k, -L.y * k); g.rotate(-(L.turn || 0) * DEG); s.forEach((c, i) => { g.fillText(c, (at + wd[i] / 2) * k, 0); at += wd[i]; }); g.restore(); continue; }
      s.forEach((c, i) => { const a = (at + wd[i] / 2) / L.r; g.save(); g.rotate(-(L.from * DEG) + Math.PI / 2 + a * dir); g.translate(0, -L.r * k); if (L.inside) g.rotate(Math.PI); g.fillText(c, 0, 0); g.restore(); at += wd[i]; });
    }
  }).tex;
  t.repeat.setScalar(1 / mm); t.offset.setScalar(0.5);
  return new THREE.MeshPhysicalMaterial({ map: t, metalness: metal ? 1 : 0, roughness: metal ? 0.25 : 0.6, transparent: true, alphaTest: 0.02, depthWrite: false, ...DECAL });
}

// ---------- the dial: metal under blue lacquer with a sunburst, print on top of it (print is not metal)
export const EDITIONS = {
  glacier: { name: 'Glacier', metal: 'Grade 5 titanium', word: 'titanium', color: [0.565, 0.545, 0.515], dial: '#2c669c', edge: '#0b2038', print: '#f2f5f7', ring: '#173a5e', accent: '#ff4710', strap: 'rubber', tint: '#28323d', applied: [0.83, 0.83, 0.85], swatch: '#2c669c' },
  obsidian: { name: 'Obsidian', metal: '316L steel', word: 'steel', color: [0.77, 0.775, 0.785], dial: '#33363b', edge: '#060708', print: '#eef0f1', ring: '#17191c', accent: '#d9ae55', strap: 'leather', tint: '#1c1b1b', applied: [0.86, 0.86, 0.87], swatch: '#1d1f22' },
  forest: { name: 'Forest', metal: 'CuSn8 bronze', word: 'bronze', color: [0.72, 0.475, 0.265], dial: '#2f6a49', edge: '#07170f', print: '#f3ead4', ring: '#15382a', accent: '#efc06a', strap: 'leather', tint: '#6d4224', applied: [0.95, 0.74, 0.42], swatch: '#23573c' },
};
export const DIAL = 16.25;                                                                         // radius in mm
function printing(g, k, E) {                                                                       // k: pixels per mm, origin in the middle
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 60; i++) { if (i % 5 === 0) continue; g.save(); g.rotate((i / 60) * TAU); g.fillRect(-0.055 * k, -14.35 * k, 0.11 * k, 0.75 * k); g.restore(); }
  g.lineWidth = 0.05 * k; g.beginPath(); g.arc(0, 0, 14.45 * k, 0, TAU); g.stroke();
  g.font = `500 ${0.92 * k}px ${SANS}`; g.fillText(spaced('MERIDIAN', 2), 0, 5.1 * k);
  g.font = `400 ${0.72 * k}px ${SANS}`; g.fillText(spaced('AUTOMATIC  200 M', 1), 0, 6.45 * k);
  const c = g.fillStyle; g.fillStyle = E.accent === c ? c : (g.accent || c); g.font = `600 ${0.7 * k}px ${SANS}`; g.fillText(spaced('CHRONOMETER', 1), 0, 7.7 * k);
}
export function dialMaterial(M, E, px = 2048) {
  const k = px / (2 * DIAL), r = mulberry32(3), sheet = (bg, ink, accent, srgb) => canvasTex(px, px, { srgb, aniso: 16 }).draw((g, w) => {
    g.translate(w / 2, w / 2); bg(g, w); g.fillStyle = g.strokeStyle = ink; g.accent = accent; printing(g, k, E);
  }).tex;
  const map = sheet((g, w) => {
    const q = g.createRadialGradient(0, 0, 0, 0, 0, w / 2); q.addColorStop(0, mix(E.dial, '#ffffff', 0.2)); q.addColorStop(0.42, E.dial); q.addColorStop(0.86, mix(E.dial, E.edge, 0.72)); q.addColorStop(1, E.edge); g.fillStyle = q; g.fillRect(-w / 2, -w / 2, w, w);
    for (let i = 0; i < 5200; i++) { const a = r() * TAU, r0 = w * (0.02 + r() * 0.2); g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.075)'; g.lineWidth = 0.7 + r() * 1.1; g.beginPath(); g.moveTo(cos(a) * r0, sin(a) * r0); g.lineTo(cos(a) * w * 0.5, sin(a) * w * 0.5); g.stroke(); }
  }, E.print, E.accent, true);
  // green = roughness, blue = metal: lacquered metal around, matte ink where it is printed
  const orm = sheet((g, w) => { g.fillStyle = 'rgb(0,96,255)'; g.fillRect(-w / 2, -w / 2, w, w); }, 'rgb(0,170,0)', 'rgb(0,170,0)', false);
  for (const t of [map, orm]) { t.repeat.setScalar(1 / (2 * DIAL)); t.offset.setScalar(0.5); }
  const way = M.sun.clone(); way.repeat.setScalar(1 / (2 * DIAL)); way.offset.setScalar(0.5); way.needsUpdate = true;
  return new THREE.MeshPhysicalMaterial({ map, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1, anisotropy: 0.9, anisotropyMap: way, clearcoat: 0.5, clearcoatRoughness: 0.12 });
}
// the sloping ring around the dial: every minute, numbered every five, each number exactly at its minute
export function ringMaterial(E) {
  const t = canvasTex(4096, 160, { aniso: 16 }).draw((g, w, h) => {
    g.fillStyle = E.ring; g.fillRect(0, 0, w, h); g.fillStyle = E.print;                          // the upper edge of the sheet is the outer edge of the ring
    for (let i = 0; i <= 240; i++) { const l = i % 20 === 0 ? 0.38 : i % 4 === 0 ? 0.3 : 0.16; g.fillRect((i / 240) * w - (i % 4 ? 1.6 : 2.6), 0, i % 4 ? 3.2 : 5.2, h * l); }
    g.font = `600 ${h * 0.44}px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 0; k <= 12; k++) { g.save(); g.translate((k / 12) * w, h * 0.68); if (k > 3 && k < 9) g.rotate(Math.PI); g.fillText(String((k % 12) * 5 || 60).padStart(2, '0'), 0, h * 0.02); g.restore(); }      // the lower half is turned so that it reads upright
  }).tex; t.wrapS = THREE.RepeatWrapping;
  return new THREE.MeshPhysicalMaterial({ map: t, metalness: 0.35, roughness: 0.42, side: THREE.DoubleSide });
}
export function dateSheet() {                                                                       // redrawn when the day changes
  const T = canvasTex(256, 192, { aniso: 16 }), show = (n) => T.draw((g, w, h) => { g.fillStyle = '#f5f4f0'; g.fillRect(0, 0, w, h); g.fillStyle = '#15171a'; g.font = `600 ${h * 0.74}px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h * 0.54); });
  return { tex: T.tex, show };
}

// ---------- the outside of the watch
export function watchMaterials(M, E) {
  const metal = new THREE.Color(...E.color), P = (o) => new THREE.MeshPhysicalMaterial({ color: metal, metalness: 1, ...o }), leather = E.strap === 'leather', tint = new THREE.Color(E.tint);
  return {
    brushed: P({ roughness: 0.33, anisotropy: 0.72, anisotropyRotation: Math.PI / 2, map: every(M.lines, 11) }),
    polished: P({ roughness: 0.07, color: metal.clone().lerp(new THREE.Color(1, 1, 1), 0.12) }),
    logo: P({ roughness: 0.34, color: new THREE.Color(...E.applied).lerp(new THREE.Color(1, 1, 1), 0.5) }), glow: glowMaterial(),
    applied: P({ roughness: 0.08, color: new THREE.Color(...E.applied) }),
    accent: new THREE.MeshPhysicalMaterial({ color: E.accent, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
    lume: new THREE.MeshStandardMaterial({ color: 0xe9eddb, roughness: 0.6, emissive: 0x62ffc4, emissiveIntensity: 0 }),
    sunray: P({ roughness: 0.26, anisotropy: 0.8, anisotropyMap: centred(M.sun, 40) }),
    dial: dialMaterial(M, E), ring: ringMaterial(E),
    hole: new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.9 }),
    strap: leather
      ? new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.56, bumpMap: every(M.pores, 13), bumpScale: 1.1, sheen: 0.35, sheenRoughness: 0.5, sheenColor: tint.clone().lerp(new THREE.Color(1, 1, 1), 0.3) })
      : new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.6, bumpMap: every(M.weave, 9), bumpScale: 1.6, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.5, 0.55, 0.6) }),
    lining: new THREE.MeshStandardMaterial({ color: leather ? new THREE.Color(E.tint).lerp(new THREE.Color(0xc9a27a), 0.6) : tint.clone().multiplyScalar(0.8), roughness: 0.8 }),
    side: new THREE.MeshStandardMaterial({ color: tint.clone().multiplyScalar(leather ? 0.55 : 0.9), roughness: 0.62 }),
    thread: new THREE.MeshStandardMaterial({ color: leather ? new THREE.Color(E.tint).lerp(new THREE.Color(0xe9dcc3), 0.75) : tint, roughness: 0.85 }),
  };
}
// Coated sapphire: only its reflection is drawn, added to what is behind it. The coating leaves a faint blue
export function sapphire(strength = 0.42) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: 0.02, specularIntensity: strength, specularColor: new THREE.Color(0.62, 0.74, 1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.userData.noShadow = true; return m;
}
// fine limestone: grains, a few darker specks, tiny pores
export function stone() {
  const r = mulberry32(31), N = 1024, a = canvasTex(N, N, { repeat: true, aniso: 8 }), b = canvasTex(N, N, { srgb: false, repeat: true, aniso: 8 }); a.g.fillStyle = '#d6d1c6'; a.g.fillRect(0, 0, N, N); b.g.fillStyle = '#9a9a9a'; b.g.fillRect(0, 0, N, N);
  const dot = (g, x, y, q, k, t) => { for (const [ox, oy] of [[0, 0], [N, 0], [0, N], [-N, 0], [0, -N]]) { if (x + ox < -9 || x + ox > N + 9 || y + oy < -9 || y + oy > N + 9) continue; g.beginPath(); g.ellipse(x + ox, y + oy, q, q * k, t, 0, 7); g.fill(); } };
  for (let i = 0; i < 26000; i++) { const x = r() * N, y = r() * N, q = 0.8 + r() * 2.4, v = r(); a.g.fillStyle = v < 0.5 ? `rgba(255,253,246,${0.1 + r() * 0.3})` : v < 0.93 ? `rgba(168,156,136,${0.1 + r() * 0.3})` : `rgba(110,98,82,${0.2 + r() * 0.35})`; dot(a.g, x, y, q, 0.5 + r() * 0.5, r() * 3); b.g.fillStyle = v < 0.5 ? 'rgba(200,200,200,0.35)' : 'rgba(90,90,90,0.35)'; dot(b.g, x, y, q, 0.8, 0); }
  for (let i = 0; i < 240; i++) { const x = r() * N, y = r() * N, q = 1.2 + r() * 3.4, k = 0.35 + r() * 0.5, t = r() * 0.8; a.g.fillStyle = 'rgba(118,106,90,0.75)'; dot(a.g, x, y, q, k, t); b.g.fillStyle = 'rgba(0,0,0,0.9)'; dot(b.g, x, y, q, k, t); }
  a.tex.needsUpdate = b.tex.needsUpdate = true; for (const t of [a.tex, b.tex]) t.repeat.setScalar(1 / 30);
  return imperfect(new THREE.MeshStandardMaterial({ map: a.tex, bumpMap: b.tex, bumpScale: 1.4, roughness: 0.82 }), { tone: 0.05, rough: 0.08, scale: 7 });
}
// light that falls on the dial from what glows on it: a soft spot, brightest under the middle
export function glowMaterial() {
  const t = canvasTex(128, 128, { srgb: false }).draw((g, w, h) => { const d = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = abs(x / w - 0.5) * 2, b = max(0, (abs(y / h - 0.5) * 2 - 0.3) / 0.7), q = hypot(a, b), v = q < 1 ? (1 / (1 + 26 * q * q) - 1 / 27) * (1 - q * q) * 255 : 0, i = (y * w + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(d, 0, 0); }).tex;
  const m = new THREE.MeshBasicMaterial({ map: t, color: 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...DECAL }); m.userData.noShadow = true; return m;
}
