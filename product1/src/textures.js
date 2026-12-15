import * as THREE from 'three';
import { mulberry32 } from './util.js';

// Procedural surfaces: a sunburst dial (+ its anisotropy map), the chapter ring, perlage, Côtes de Genève,
// leather with stitching, caseback engraving, a caustic pattern for the depth scene.
export const SANS = '"Inter", "Helvetica Neue", Arial, sans-serif';
export const SERIF = '"Cormorant Garamond", Garamond, serif';

export function canvas(w, h, fn, { srgb = true, repeat = false, mips = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  fn(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.anisotropy = 16;
  return t;
}
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const spaced = (t) => t.split('').join(String.fromCharCode(8202));

// ---- the dial: colour (sunburst gradient, printing) ----
export function dialTexture({ color = '#1f3f63', print = '#e9eef2', accent = '#e25a2a', brand = 'AEVUM', model = 'MERIDIAN', date = '17' } = {}) {
  return canvas(2048, 2048, (g, w, h) => {
    const cx = w / 2, cy = h / 2, R = w / 2;
    // fumé gradient: brighter centre, darker edge
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    gr.addColorStop(0, mix(color, '#ffffff', 0.22)); gr.addColorStop(0.55, color); gr.addColorStop(1, mix(color, '#000000', 0.62));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // fine radial brushing (also visible in colour)
    const rnd = mulberry32(3);
    for (let i = 0; i < 2400; i++) {
      const a = rnd() * Math.PI * 2, r0 = R * 0.05 + rnd() * R * 0.2;
      g.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      g.lineWidth = 1 + rnd();
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
    }
    g.fillStyle = print; g.strokeStyle = print;
    // minute track
    const rt = R * 0.885;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
      if (i % 5 === 0) continue;
      const r0 = rt - R * 0.028, r1 = rt;
      g.lineWidth = R * 0.006;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.stroke();
    }
    g.lineWidth = R * 0.003;
    g.beginPath(); g.arc(cx, cy, rt + R * 0.006, 0, Math.PI * 2); g.stroke();
    // brand and model
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${R * 0.105}px ${SANS}`; g.fillText(spaced(brand), cx, cy - R * 0.4);
    g.font = `500 ${R * 0.042}px ${SANS}`; g.globalAlpha = 0.82;
    g.fillText(spaced(model), cx, cy + R * 0.34);
    g.font = `400 ${R * 0.036}px ${SANS}`; g.globalAlpha = 0.6;
    g.fillText(spaced('AUTOMATIC · 200 M'), cx, cy + R * 0.42);
    g.globalAlpha = 1;
    g.fillStyle = accent; g.font = `600 ${R * 0.034}px ${SANS}`;
    g.fillText(spaced('CHRONOMETER'), cx, cy + R * 0.5);
    // date aperture at 3 o'clock (bevelled frame + wheel)
    const dx = cx + R * 0.62, dw = R * 0.15, dh = R * 0.11;
    g.fillStyle = mix(color, '#000000', 0.7); g.fillRect(dx - dw / 2 - 6, cy - dh / 2 - 6, dw + 12, dh + 12);
    g.fillStyle = '#f2f2ee'; g.fillRect(dx - dw / 2, cy - dh / 2, dw, dh);
    g.fillStyle = '#1a1a1a'; g.font = `600 ${dh * 0.72}px ${SANS}`; g.fillText(date, dx, cy + dh * 0.04);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(dx - dw / 2, cy - dh / 2, dw, dh * 0.12);
  });
}
// anisotropy directions for the sunburst: radial brushing (R,G = direction in tangent space, B = strength)
export function dialAnisotropy() {
  return canvas(512, 512, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = (x + 0.5) / w - 0.5, dy = 0.5 - (y + 0.5) / h;
      const l = Math.hypot(dx, dy) || 1;
      const i = (y * w + x) * 4;
      img.data[i] = Math.round((dx / l * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((dy / l * 0.5 + 0.5) * 255);
      img.data[i + 2] = 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false, mips: false });
}
// the sloped chapter ring (rehaut): seconds track, engraved
export function rehautTexture(print = '#c9d2da', base = '#1b2a3a') {
  return canvas(2048, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    g.fillStyle = print;
    for (let i = 0; i < 240; i++) {
      const x = (i / 240) * w;
      const tall = i % 20 === 0 ? 0.62 : i % 4 === 0 ? 0.42 : 0.24;
      g.fillRect(x - 1.5, h * (1 - tall), 3, h * tall);
    }
    g.font = `600 ${h * 0.32}px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'top';
    for (let k = 0; k < 12; k++) g.fillText(String((k * 5 + 60) % 60 || 60).padStart(2, '0'), ((k * 20 + 10) / 240) * w, h * 0.04);
  });
}
// perlage (circular graining) for the main plate
export function perlage() {
  return canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b9bcbf'; g.fillRect(0, 0, w, h);
    const s = w / 22;
    for (let y = 0; y < h + s; y += s * 0.7) for (let x = 0; x < w + s; x += s * 0.7) {
      const gr = g.createRadialGradient(x, y, 0, x, y, s * 0.55);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(160,163,166,0.4)'); gr.addColorStop(1, 'rgba(90,92,95,0.5)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, s * 0.55, 0, Math.PI * 2); g.fill();
    }
  });
}
// Côtes de Genève stripes for the bridges and rotor
export function genevaStripes(base = '#c4c7ca') {
  return canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * w;
      const gr = g.createLinearGradient(x, 0, x + w / n, 0);
      gr.addColorStop(0, 'rgba(90,92,96,0.55)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.65)'); gr.addColorStop(1, 'rgba(110,112,116,0.55)');
      g.fillStyle = gr; g.fillRect(x, 0, w / n, h);
    }
  }, { repeat: true });
}
export function rotorTexture() {
  return canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b8bbbe'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < w * 0.75; r += 3) { g.strokeStyle = r % 6 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)'; g.beginPath(); g.arc(w / 2, h / 2, r, 0, Math.PI * 2); g.stroke(); }
    g.save(); g.translate(w / 2, h / 2);
    g.fillStyle = 'rgba(60,62,66,0.85)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${w * 0.06}px ${SANS}`; g.fillText(spaced('AEVUM'), 0, h * 0.22);
    g.font = `500 ${w * 0.028}px ${SANS}`; g.fillText(spaced('CALIBRE A1 · 28 JEWELS · 72 H'), 0, h * 0.3);
    g.restore();
  });
}
export function casebackTexture() {
  return canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = '#9a9a98'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < w * 0.75; r += 2) { g.strokeStyle = r % 4 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)'; g.beginPath(); g.arc(w / 2, h / 2, r, 0, Math.PI * 2); g.stroke(); }
    g.save(); g.translate(w / 2, h / 2);
    g.fillStyle = 'rgba(40,40,40,0.75)'; g.font = `500 ${w * 0.024}px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = spaced('AEVUM MERIDIAN A1 · TITANIUM GRADE 5 · SAPPHIRE · WATER RESISTANT 200 M · Nº 0417 / 1000 · ');
    const R = w * 0.43;
    for (let i = 0; i < txt.length; i++) {
      g.save(); g.rotate((i / txt.length) * Math.PI * 2); g.translate(0, -R); g.fillText(txt[i], 0, 0); g.restore();
    }
    g.restore();
  });
}
export function leatherTexture(color = '#3a2a20') {
  return canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    const rnd = mulberry32(17);
    for (let i = 0; i < 26000; i++) {
      const x = rnd() * w, y = rnd() * h, r = 0.6 + rnd() * 2.4;
      g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.035)';
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // stitching along both edges (u runs along the strap, v across it)
    g.strokeStyle = 'rgba(235,225,205,0.9)'; g.lineWidth = h * 0.012; g.lineCap = 'round';
    for (const v of [0.1, 0.9]) {
      for (let x = 0; x < w; x += w / 40) { g.beginPath(); g.moveTo(x + 2, v * h); g.lineTo(x + w / 40 * 0.62, v * h); g.stroke(); }
    }
  }, { repeat: true });
}
export function leatherBump() {
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    const rnd = mulberry32(19);
    for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.18)'; g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 2, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = h * 0.014;
    for (const v of [0.1, 0.9]) for (let x = 0; x < w; x += w / 40) { g.beginPath(); g.moveTo(x + 1, v * h); g.lineTo(x + w / 40 * 0.62, v * h); g.stroke(); }
  }, { srgb: false, repeat: true });
}
// a caustic light pattern (water), used as a spotlight map
export function causticTexture() {
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const rnd = mulberry32(23);
    const pts = Array.from({ length: 36 }, () => [rnd() * w, rnd() * h]);
    const img = g.getImageData(0, 0, w, h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      let d1 = 1e9, d2 = 1e9;
      for (const [px, py] of pts) {
        for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
          const d = Math.hypot(x - px - ox, y - py - oy);
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
      }
      const e = Math.exp(-(d2 - d1) * 0.32);
      const v = Math.min(255, Math.round(255 * e * 1.3));
      const i = (y * w + x) * 4;
      img.data[i] = v * 0.75; img.data[i + 1] = v * 0.95; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}
export function radialFade() {
  return canvas(512, 512, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.55, '#bbbbbb'); gr.addColorStop(1, '#000000');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { srgb: false });
}
