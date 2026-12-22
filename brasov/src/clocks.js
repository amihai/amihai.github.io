import * as THREE from 'three';
import { patchWorld, U } from './materials.js';
import { canvasTexture, TAU } from './util.js';

// The tower clocks show the hour of the slide.
const ROM = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
function dial(kind) {
  return canvasTexture(512, 512, (g, W) => {
    const c = W / 2, nums = (r, size, col, font = '600') => { g.fillStyle = col; g.font = `${font} ${size}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 12; i++) { g.save(); g.translate(c + Math.sin(i / 12 * TAU) * r, c - Math.cos(i / 12 * TAU) * r); g.rotate(i / 12 * TAU); g.fillText(ROM[i], 0, 0); g.restore(); } };
    if (kind === 'neagra') {
      g.fillStyle = '#7e2f2a'; g.fillRect(0, 0, W, W); g.strokeStyle = '#d9c391'; g.lineWidth = 10; g.strokeRect(12, 12, W - 24, W - 24); g.lineWidth = 3; g.strokeRect(26, 26, W - 52, W - 52); g.fillStyle = '#c79a45'; for (const [x, y] of [[62, 62], [W - 62, 62], [62, W - 62], [W - 62, W - 62]]) { g.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, r = k % 2 ? 12 : 30; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); }
      g.fillStyle = '#e9e2cf'; g.beginPath(); g.arc(c, c, 214, 0, TAU); g.fill(); g.fillStyle = '#8b2f2b'; for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; g.save(); g.translate(c, c); g.rotate(a); g.beginPath(); g.moveTo(-9, -132); g.lineTo(9, -132); g.lineTo(3, -158); g.lineTo(-3, -158); g.fill(); g.restore(); } nums(186, 46, '#1f1c1a', '700'); g.fillStyle = '#5b7fa6'; g.beginPath(); g.arc(c, c, 128, 0, TAU); g.fill(); g.strokeStyle = '#c79a45'; g.lineWidth = 6; g.stroke(); g.fillStyle = '#d9b45a'; g.beginPath(); for (let k = 0; k < 32; k++) { const a = k / 32 * TAU, r = k % 2 ? 40 : k % 4 ? 84 : 112; g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } g.fill(); g.fillStyle = '#e8c979'; g.beginPath(); g.arc(c, c, 34, 0, TAU); g.fill();
    } else {
      const red = kind === 'nicolae'; g.clearRect(0, 0, W, W); g.fillStyle = red ? '#8d3b34' : '#55666a'; g.beginPath(); g.arc(c, c, 252, 0, TAU); g.fill(); g.strokeStyle = red ? '#efe6d2' : '#c9b783'; g.lineWidth = 12; g.beginPath(); g.arc(c, c, 240, 0, TAU); g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(c, c, 158, 0, TAU); g.stroke(); nums(200, 52, '#f2ead8', '700'); for (let k = 0; k < 60; k++) { const a = k / 60 * TAU; g.strokeStyle = '#efe6d2'; g.lineWidth = k % 5 ? 2 : 6; g.beginPath(); g.moveTo(c + Math.cos(a) * 160, c + Math.sin(a) * 160); g.lineTo(c + Math.cos(a) * (k % 5 ? 168 : 174), c + Math.sin(a) * (k % 5 ? 168 : 174)); g.stroke(); } g.fillStyle = '#d9b45a'; g.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, r = k % 2 ? 26 : 70; g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } g.fill();
    }
  });
}
export class Clocks {
  constructor(list, group) {
    const tex = {}, mats = {}; this.hands = []; const gold = patchWorld(new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: .8, roughness: .35, emissive: 0xd9a441, emissiveIntensity: 0 })); this.gold = gold;
    for (const c of list) { tex[c.kind] ||= dial(c.kind); mats[c.kind] ||= patchWorld(new THREE.MeshStandardMaterial({ map: tex[c.kind], roughness: .6, transparent: c.kind !== 'neagra', alphaTest: .4, emissive: 0xffffff, emissiveMap: tex[c.kind], emissiveIntensity: 0 })); const g = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(c.m); const s = c.size, d = new THREE.Mesh(new THREE.PlaneGeometry(s, s), mats[c.kind]); d.receiveShadow = true; g.add(d);
      const hand = (l, w, z) => { const sh = new THREE.Shape(); sh.moveTo(-w / 2, -l * .18); sh.lineTo(w / 2, -l * .18); sh.lineTo(w * .35, l * .72); sh.lineTo(w * .95, l * .76); sh.lineTo(0, l); sh.lineTo(-w * .95, l * .76); sh.lineTo(-w * .35, l * .72); const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .04, bevelEnabled: false }), gold); m.position.z = z; g.add(m); return m; }; const k = c.kind === 'neagra' ? .40 : .43; this.hands.push([hand(s * k * .66, s * .045, .06), hand(s * k * .96, s * .032, .11)]); group.add(g); }
    this.mats = Object.values(mats);
  }
  update(hour) { const h = hour % 12, m = (hour % 1) * 60; for (const [a, b] of this.hands) { a.rotation.z = -h / 12 * TAU; b.rotation.z = -m / 60 * TAU; } const e = U.uLamps.value * .22; for (const q of this.mats) q.emissiveIntensity = e; this.gold.emissiveIntensity = e * 1.6; }
}
