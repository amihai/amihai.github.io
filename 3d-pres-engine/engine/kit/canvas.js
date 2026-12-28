import * as THREE from 'three';
import { mulberry32 } from '../core/util.js';

// Anything printed, painted, engraved or shown on a screen is drawn on a canvas and used as a texture.
//   const poster = canvasTex(1200, 1600); poster.draw((g, w, h) => { ... });  material.map = poster.tex;  // draw again to change it
// Wait for the fonts before drawing text: list them in createDeck({ fonts: ['600 64px "Inter"'] }).
export function canvasTex(w, h, { srgb = true, repeat = false, mips = true, aniso = 8 } = {}) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = canvas.getContext('2d'), tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = mips; tex.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; tex.anisotropy = aniso;
  return { canvas, g, tex, w, h, draw(fn) { g.save(); g.clearRect(0, 0, w, h); fn(g, w, h); g.restore(); tex.needsUpdate = true; return this; } };
}

const parts = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export function mixHex(a, b, t) { const A = parts(a), B = parts(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; }
export const rgba = (h, a) => `rgba(${parts(h).join(',')},${a})`;
export function roundRect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
// text broken into lines of at most `max` pixels; returns the y after the last line
export function wrapText(g, text, x, y, max, lineHeight) {
  let line = '';
  for (const w of text.split(' ')) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > max && line) { g.fillText(line, x, y); y += lineHeight; line = w; } else line = t; }
  if (line) { g.fillText(line, x, y); y += lineHeight; }
  return y;
}
export function fitText(g, text, font, max, px) { do { g.font = font.replace('PX', `${px}px`); px -= 2; } while (g.measureText(text).width > max && px > 8); return px + 2; }

// ---------- surfaces ----------
// fine parallel scratches: brushed metal (use as roughnessMap or bumpMap, or multiply it into the colour)
export function brushed({ size = 1024, lines = 5200, from = 150, to = 215, seed = 3 } = {}) {
  const r = mulberry32(seed);
  return canvasTex(size, size, { srgb: false, repeat: true }).draw((g, w, h) => {
    g.fillStyle = `rgb(${(from + to) / 2},${(from + to) / 2},${(from + to) / 2})`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < lines; i++) { const v = from + r() * (to - from), y = r() * h; g.fillStyle = `rgba(${v},${v},${v},0.35)`; g.fillRect(r() * w - w * 0.2, y, w * (0.15 + r() * 0.6), 0.6 + r() * 1.1); }
  }).tex;
}
// pebbled leather or powder-coated metal, as a bump map
export function grain({ size = 512, count = 12000, radius = 2.2, seed = 19 } = {}) {
  const r = mulberry32(seed);
  return canvasTex(size, size, { srgb: false, repeat: true }).draw((g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < count; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.18)'; g.beginPath(); g.arc(r() * w, r() * h, 0.5 + r() * radius, 0, 7); g.fill(); }
  }).tex;
}
// woven cloth: a colour that is never quite flat, plus its bump
export function weave(color = '#c9bfae', { size = 512, threads = 96, seed = 5 } = {}) {
  const r = mulberry32(seed), step = size / threads, paint = (c0, bump) => canvasTex(size, size, { srgb: !bump, repeat: true }).draw((g, w, h) => {
    g.fillStyle = c0; g.fillRect(0, 0, w, h);
    for (let y = 0; y < threads; y++) for (let x = 0; x < threads; x++) {
      const over = (x + y) % 2, k = r(); g.fillStyle = bump ? (over ? `rgba(255,255,255,${0.25 + k * 0.2})` : `rgba(0,0,0,${0.25 + k * 0.2})`) : mixHex(color, over ? '#ffffff' : '#000000', 0.04 + k * 0.1);
      g.fillRect(x * step, y * step, step * (over ? 1 : 0.86), step * (over ? 0.86 : 1));
    }
  }).tex;
  return { diff: paint(color, false), bump: paint('#808080', true) };
}
// white in the middle, black at the rim: as alphaMap it lets a floor dissolve into the backdrop
export function radialFade(inner = 0.5) {
  return canvasTex(512, 512, { srgb: false }).draw((g, w, h) => {
    const q = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    q.addColorStop(0, '#fff'); q.addColorStop(inner, '#fff'); q.addColorStop(inner + (1 - inner) * 0.5, '#666'); q.addColorStop(1, '#000');
    g.fillStyle = q; g.fillRect(0, 0, w, h);
  }).tex;
}
