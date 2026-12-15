import * as THREE from 'three';

// Everything printed, shown on a screen or painted on a surface is drawn here on canvases,
// once in grey ("no style") and once in the learned style (the palette `P` = { c: cream, p: pink, d: dark }).

export const SCRIPT = '"Pacifico", "Brush Script MT", cursive';
export const SANS = '"Golos Text", "Inter", system-ui, sans-serif';
export const GREY = { c: '#E6E7E9', p: '#A8ACB3', d: '#5B5F67' };
export const VOICE_LINE = 'Start your day with something good.';

export function canvasTex(w, h, { mips = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = mips;
  tex.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.anisotropy = 8;
  return { canvas, g, tex, w, h, redraw(fn) { g.save(); g.clearRect(0, 0, w, h); fn(g, w, h); g.restore(); tex.needsUpdate = true; } };
}

// ---------- small helpers ----------
const hexToRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export const rgba = (h, a) => { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; };
export function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function wrap(g, text, x, y, maxW, lh, align = 'left') {
  const words = text.split(' ');
  let line = '', yy = y;
  const lines = [];
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  g.textAlign = align;
  for (const l of lines) { g.fillText(l, x, yy); yy += lh; }
  return yy;
}
function fitFont(g, text, family, weight, maxW, startPx) {
  let px = startPx;
  do { g.font = `${weight} ${px}px ${family}`; px -= 2; } while (g.measureText(text).width > maxW && px > 8);
  return px + 2;
}
function ball(g, x, y, r, col, light = '#ffffff') {
  const gr = g.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.05, x, y, r);
  gr.addColorStop(0, mix(col, light, 0.75));
  gr.addColorStop(0.35, mix(col, light, 0.15));
  gr.addColorStop(1, mix(col, '#000000', 0.35));
  g.fillStyle = gr;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.beginPath(); g.ellipse(x - r * 0.4, y - r * 0.45, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2); g.fill();
}
function softShadow(g, x, y, rx, ry, a = 0.18) {
  const gr = g.createRadialGradient(x, y, 0, x, y, rx);
  gr.addColorStop(0, `rgba(40,20,10,${a})`); gr.addColorStop(1, 'rgba(40,20,10,0)');
  g.save(); g.translate(x, y); g.scale(1, ry / rx); g.translate(-x, -y);
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, rx, 0, Math.PI * 2); g.fill(); g.restore();
}

// The Mojo mark (public/mojo.svg in AestheticID): four circle sectors and an eye.
export function mojoMark(g, cx, cy, size, P, { eye = null } = {}) {
  const s = size / 300;
  g.save(); g.translate(cx, cy); g.scale(s, s); g.translate(63, -40.5);
  const sec = (x, y, r, a0, a1, col) => { g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a0, a1); g.closePath(); g.fillStyle = col; g.fill(); };
  sec(-99, 63, 108, Math.PI, Math.PI * 2, P.c);
  sec(-108, 63, 99, Math.PI / 2, Math.PI, P.d);
  sec(-108, 81, 81, 0, Math.PI / 2, mix(P.c, P.p, 0.5));
  sec(-63, 63, 144, -Math.PI / 2, 0, P.p);
  g.fillStyle = eye || P.d;
  g.beginPath(); g.arc(0, 0, 27, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(-108, 72, 9, 0, Math.PI * 2); g.fill();
  g.fillStyle = P.c; g.beginPath(); g.arc(0, 0, 13.5, 0, Math.PI * 2); g.fill();
  g.restore();
}

// ---------- the artwork itself: "a poster for our new breakfast bar", in your style ----------
export function styledArt(g, w, h, P, { headline = VOICE_LINE, brand = 'your brand', compact = false } = {}) {
  const m = Math.round(Math.min(w, h) * 0.04);  // AestheticID: text and subjects 4% inside the edges
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, mix(P.c, '#ffffff', 0.35)); bg.addColorStop(1, P.c);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(w * 0.7, h * 0.62, 0, w * 0.7, h * 0.62, w * 0.75);
  glow.addColorStop(0, rgba(P.p, 0.38)); glow.addColorStop(1, rgba(P.p, 0));
  g.fillStyle = glow; g.fillRect(0, 0, w, h);
  // a glossy swirl ribbon
  g.save();
  g.lineCap = 'round';
  const rib = (lw, col, off) => {
    g.strokeStyle = col; g.lineWidth = lw;
    g.beginPath();
    g.moveTo(-w * 0.1, h * (0.78 + off));
    g.bezierCurveTo(w * 0.25, h * (0.52 + off), w * 0.55, h * (0.98 + off), w * 1.1, h * (0.6 + off));
    g.stroke();
  };
  rib(Math.min(w, h) * 0.1, P.p, 0); rib(Math.min(w, h) * 0.035, rgba('#ffffff', 0.45), -0.012);
  g.restore();
  const R = Math.min(w, h);
  softShadow(g, w * 0.66, h * 0.86, R * 0.26, R * 0.05, 0.25);
  ball(g, w * 0.66, h * 0.7, R * 0.2, P.p);
  ball(g, w * 0.36, h * 0.77, R * 0.12, P.d, P.c);
  ball(g, w * 0.84, h * 0.5, R * 0.08, mix(P.c, P.p, 0.2));
  ball(g, w * 0.22, h * 0.6, R * 0.05, P.p);
  // headline in the brand's script
  g.fillStyle = P.d;
  g.textBaseline = 'alphabetic';
  const px = Math.round(R * (compact ? 0.105 : 0.12));
  g.font = `400 ${px}px ${SCRIPT}`;
  wrap(g, headline, m * 1.6, m * 1.6 + px, w - m * 3.2, px * 1.28, 'left');
  // brand line
  mojoMark(g, w - m * 1.6 - R * 0.07, h - m * 1.6 - R * 0.05, R * 0.14, P);
  g.font = `600 ${Math.round(R * 0.032)}px ${SANS}`;
  g.fillStyle = P.d; g.textAlign = 'left';
  g.fillText(brand.toUpperCase().split('').join(String.fromCharCode(8202)), m * 1.6, h - m * 1.6);
}

// the same request without a style: the generic default every tool falls back to
export function genericArt(g, w, h) {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#5B7BD6'); bg.addColorStop(1, '#8E5BD6');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const R = Math.min(w, h);
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.beginPath(); g.arc(w * 0.72, h * 0.66, R * 0.26, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.1)';
  g.beginPath(); g.arc(w * 0.3, h * 0.8, R * 0.16, 0, Math.PI * 2); g.fill();
  // a stock coffee cup
  g.fillStyle = '#ffffff';
  rr(g, w * 0.42, h * 0.52, w * 0.2, h * 0.17, R * 0.02); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = R * 0.02;
  g.beginPath(); g.arc(w * 0.635, h * 0.6, R * 0.04, -Math.PI / 2, Math.PI / 2); g.stroke();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = `800 ${Math.round(R * 0.085)}px Arial, Helvetica, sans-serif`;
  g.fillText('BREAKFAST BAR', w / 2, h * 0.22);
  g.font = `400 ${Math.round(R * 0.045)}px Arial, Helvetica, sans-serif`;
  g.fillText('Now open. Great coffee. Great food.', w / 2, h * 0.3);
}

// ---------- gallery ----------
export function drawPoster(g, w, h, P) { styledArt(g, w, h, P, { headline: VOICE_LINE }); }

// the gallery screen: the same request, with and without style
export function drawScreen(g, w, h, P, { request = true, left = true, right = true } = {}) {
  g.fillStyle = '#16181c'; g.fillRect(0, 0, w, h);
  const pad = w * 0.04;
  if (request) {
    g.fillStyle = '#2a2d33'; rr(g, pad, pad, w - pad * 2, h * 0.14, h * 0.07); g.fill();
    g.fillStyle = '#9aa0aa'; g.font = `500 ${h * 0.036}px ${SANS}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('Request', pad * 1.7, pad + h * 0.07);
    g.fillStyle = '#ffffff'; g.font = `500 ${h * 0.05}px ${SANS}`;
    g.fillText('“A poster for our new breakfast bar.”', pad * 1.7 + h * 0.2, pad + h * 0.07);
  }
  const top = pad * 2 + h * 0.14, cw = (w - pad * 3) / 2, ch = h - top - pad - h * 0.08;
  const card = (x, label, on, styled) => {
    g.fillStyle = '#ffffff'; g.globalAlpha = 0.6;
    g.font = `600 ${h * 0.034}px ${SANS}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(label, x, h - pad - h * 0.035);
    g.globalAlpha = 1;
    if (!on) { g.strokeStyle = '#3a3e45'; g.lineWidth = 2; g.setLineDash([10, 10]); rr(g, x, top, cw, ch, 18); g.stroke(); g.setLineDash([]); return; }
    g.save(); rr(g, x, top, cw, ch, 18); g.clip();
    g.translate(x, top);
    if (styled) styledArt(g, cw, ch, P, { headline: VOICE_LINE, compact: true }); else genericArt(g, cw, ch);
    g.restore();
  };
  card(pad, 'Without a style', left, false);
  card(pad * 2 + cw, 'With your Mojo', right, true);
}

export function drawSizeTag(g, w, h, P) {
  g.fillStyle = P.d; g.font = `600 ${h * 0.5}px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('10 × 15 cm · print', w / 2, h / 2);
}

// ---------- the town ----------
export function drawBillboard(g, w, h, P, styled) {
  if (!styled) {
    g.fillStyle = GREY.c; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d0d2d6'; g.fillRect(w * 0.06, h * 0.18, w * 0.42, h * 0.12); g.fillRect(w * 0.06, h * 0.38, w * 0.3, h * 0.08);
    g.fillStyle = '#c4c7cc'; rr(g, w * 0.62, h * 0.14, w * 0.3, h * 0.72, 16); g.fill();
    g.fillStyle = '#9fa3aa'; g.font = `700 ${h * 0.1}px ${SANS}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('YOUR AD HERE', w * 0.06, h * 0.78);
    return;
  }
  const bg = g.createLinearGradient(0, 0, w, 0);
  bg.addColorStop(0, P.p); bg.addColorStop(1, mix(P.p, P.d, 0.25));
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const R = h;
  ball(g, w * 0.8, h * 0.56, R * 0.3, P.c);
  ball(g, w * 0.66, h * 0.76, R * 0.14, P.d, P.c);
  ball(g, w * 0.93, h * 0.2, R * 0.08, mix(P.c, P.p, 0.4));
  g.fillStyle = P.c; g.font = `400 ${h * 0.16}px ${SCRIPT}`; g.textBaseline = 'alphabetic';
  wrap(g, VOICE_LINE, w * 0.05, h * 0.34, w * 0.56, h * 0.21, 'left');
  g.font = `600 ${h * 0.055}px ${SANS}`; g.fillStyle = mix(P.c, P.p, 0.2);
  g.fillText('YOUR BRAND · BREAKFAST BAR · NOW OPEN', w * 0.05, h * 0.9);
}

export function drawBoxLabel(g, w, h, P, styled) {
  if (!styled) {
    g.fillStyle = '#d6d8db'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c4c7cb'; g.fillRect(w * 0.15, h * 0.4, w * 0.7, h * 0.2);
    return;
  }
  g.fillStyle = P.c; g.fillRect(0, 0, w, h);
  g.fillStyle = P.p; g.fillRect(0, h * 0.78, w, h * 0.22);
  mojoMark(g, w * 0.5, h * 0.34, w * 0.42, P);
  g.fillStyle = P.d; g.font = `400 ${h * 0.12}px ${SCRIPT}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText('good mornings', w / 2, h * 0.7);
  g.fillStyle = P.c; g.font = `700 ${h * 0.055}px ${SANS}`;
  g.fillText('HANDLE WITH JOY', w / 2, h * 0.905);
}

export function drawPhone(g, w, h, P, styled) {
  const S = styled ? P : { c: '#eceef0', p: '#b3b7bd', d: '#7c8088' };
  g.fillStyle = styled ? mix(P.c, '#ffffff', 0.5) : '#f1f2f4'; g.fillRect(0, 0, w, h);
  const u = w / 100;
  // status bar + header
  g.fillStyle = S.d; g.globalAlpha = 0.5; g.fillRect(6 * u, 5 * u, 14 * u, 2 * u); g.fillRect(78 * u, 5 * u, 16 * u, 2 * u); g.globalAlpha = 1;
  g.fillStyle = styled ? P.p : '#c9ccd1';
  g.beginPath(); g.arc(13 * u, 18 * u, 6.5 * u, 0, Math.PI * 2); g.fill();
  if (styled) mojoMark(g, 13 * u, 18 * u, 10 * u, { c: P.c, p: P.c, d: P.d });
  if (styled) { g.fillStyle = P.d; g.font = `400 ${6 * u}px ${SCRIPT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('yourbrand', 23 * u, 17 * u); }
  else { g.fillStyle = '#c4c7cc'; g.fillRect(23 * u, 15.5 * u, 30 * u, 3.5 * u); }
  // the post image
  const iy = 28 * u, ih = 100 * u;
  if (styled) { g.save(); g.beginPath(); g.rect(0, iy, w, ih); g.clip(); g.translate(0, iy); styledArt(g, w, ih, P, { headline: 'Good morning!', compact: true }); g.restore(); }
  else { g.fillStyle = '#d5d7db'; g.fillRect(0, iy, w, ih); g.fillStyle = '#c3c6cb'; g.beginPath(); g.moveTo(15 * u, iy + 80 * u); g.lineTo(42 * u, iy + 45 * u); g.lineTo(62 * u, iy + 70 * u); g.lineTo(74 * u, iy + 58 * u); g.lineTo(90 * u, iy + 80 * u); g.fill(); }
  // actions
  const ay = iy + ih + 9 * u;
  g.fillStyle = styled ? P.p : '#b9bcc2';
  const heart = (x, y, s) => { g.beginPath(); g.moveTo(x, y + s * 0.3); g.bezierCurveTo(x, y - s * 0.3, x - s, y - s * 0.2, x - s, y + s * 0.2); g.bezierCurveTo(x - s, y + s * 0.6, x, y + s * 0.9, x, y + s); g.bezierCurveTo(x, y + s * 0.9, x + s, y + s * 0.6, x + s, y + s * 0.2); g.bezierCurveTo(x + s, y - s * 0.2, x, y - s * 0.3, x, y + s * 0.3); g.fill(); };
  heart(10 * u, ay - 3 * u, 4 * u);
  g.fillStyle = styled ? P.d : '#b9bcc2';
  g.beginPath(); g.arc(24 * u, ay, 3.6 * u, 0, Math.PI * 2); g.fill();
  g.fillRect(34 * u, ay - 3 * u, 7 * u, 6 * u);
  // caption
  if (styled) {
    g.fillStyle = P.d; g.font = `600 ${4.6 * u}px ${SANS}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText('1,204 likes', 6 * u, ay + 12 * u);
    g.font = `400 ${4.6 * u}px ${SANS}`;
    wrap(g, VOICE_LINE + ' Our breakfast bar opens tomorrow at 7.', 6 * u, ay + 20 * u, 88 * u, 6.5 * u);
  } else {
    g.fillStyle = '#cfd2d6';
    g.fillRect(6 * u, ay + 8 * u, 26 * u, 4 * u); g.fillRect(6 * u, ay + 16 * u, 84 * u, 4 * u); g.fillRect(6 * u, ay + 23 * u, 60 * u, 4 * u);
  }
}

export function drawShopSign(g, w, h, P, styled) {
  g.fillStyle = styled ? P.d : '#9a9ea5'; g.fillRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (styled) {
    g.fillStyle = P.c; g.font = `400 ${h * 0.5}px ${SCRIPT}`; g.fillText('something good', w * 0.54, h * 0.46);
    mojoMark(g, w * 0.1, h * 0.5, h * 0.6, P);
  } else {
    g.fillStyle = '#d4d6da'; g.font = `700 ${h * 0.42}px ${SANS}`; g.fillText('SHOP', w / 2, h * 0.52);
  }
}

export function drawAwning(g, w, h, P, styled) {
  const n = 9;
  for (let i = 0; i < n; i++) {
    g.fillStyle = styled ? (i % 2 ? P.c : P.p) : (i % 2 ? '#c9ccd0' : '#a9adb3');
    g.fillRect((i * w) / n, 0, w / n + 1, h);
  }
}

// ---------- apps & AI chats (generic, unbranded) ----------
function windowChrome(g, w, h, S, styled, title) {
  g.fillStyle = styled ? mix(S.c, '#ffffff', 0.55) : '#f4f5f6'; rr(g, 0, 0, w, h, 26); g.fill();
  g.fillStyle = styled ? S.c : '#e4e6e8'; rr(g, 0, 0, w, 64, 26); g.fill(); g.fillRect(0, 34, w, 30);
  ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { g.fillStyle = styled ? [S.p, mix(S.p, S.c, 0.5), S.d][i] : ['#c4c7cb', '#cfd1d5', '#d8dadd'][i]; g.beginPath(); g.arc(34 + i * 26, 32, 8, 0, Math.PI * 2); g.fill(); });
  g.fillStyle = styled ? S.d : '#8f949b'; g.font = `600 22px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(title, w / 2, 33);
}
function mojoChip(g, x, y, P) {
  g.fillStyle = P.d; rr(g, x, y, 150, 40, 20); g.fill();
  mojoMark(g, x + 22, y + 20, 30, P);
  g.fillStyle = P.c; g.font = `600 17px ${SANS}`; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText('Mojo · on', x + 46, y + 21);
}
function bubble(g, x, y, w, h, col) { g.fillStyle = col; rr(g, x, y, w, h, 18); g.fill(); }
function lines(g, x, y, w, n, col, lh = 22) { g.fillStyle = col; for (let i = 0; i < n; i++) g.fillRect(x, y + i * lh, w * (i === n - 1 ? 0.6 : 1), 10); }
function artBox(g, x, y, w, h, P, styled, headline) {
  g.save(); rr(g, x, y, w, h, 16); g.clip(); g.translate(x, y);
  if (styled) styledArt(g, w, h, P, { headline, compact: true });
  else { g.fillStyle = '#d7d9dc'; g.fillRect(0, 0, w, h); g.fillStyle = '#c6c9cd'; g.beginPath(); g.arc(w * 0.3, h * 0.35, h * 0.12, 0, 7); g.fill(); g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.4, h * 0.5); g.lineTo(w * 0.7, h * 0.8); g.lineTo(w * 0.85, h * 0.65); g.lineTo(w, h); g.fill(); }
  g.restore();
}

export const APP_KINDS = ['chat', 'studio', 'docs', 'ask', 'slides'];
export function drawApp(kind, g, w, h, P, styled) {
  const S = styled ? P : { c: '#e8e9eb', p: '#b4b8be', d: '#7d828a' };
  const ink = styled ? P.d : '#8a8f96', soft = styled ? rgba(P.d, 0.22) : '#d9dbde';
  const titles = { chat: 'AI Chat', studio: 'Image Studio', docs: 'Docs', ask: 'Assistant', slides: 'Slides' };
  windowChrome(g, w, h, S, styled, titles[kind]);
  g.textBaseline = 'alphabetic';
  if (kind === 'chat') {
    bubble(g, w - 430, 96, 390, 66, styled ? P.p : '#cfd2d6');
    g.fillStyle = styled ? P.c : '#ffffff'; g.font = `500 20px ${SANS}`; g.textAlign = 'left';
    g.fillText('Make a banner for our breakfast bar', w - 410, 136);
    bubble(g, 40, 186, 520, 300, styled ? '#ffffff' : '#ebecee');
    artBox(g, 60, 206, 480, 200, P, styled, 'Good morning!');
    lines(g, 60, 426, 400, 2, soft);
  } else if (kind === 'studio') {
    g.fillStyle = soft; rr(g, 40, 92, w - 80, 56, 28); g.fill();
    g.fillStyle = ink; g.font = `500 20px ${SANS}`; g.textAlign = 'left'; g.fillText('A box for our granola', 66, 127);
    const cw = (w - 100) / 2, chh = (h - 200) / 2;
    for (let i = 0; i < 4; i++) artBox(g, 40 + (i % 2) * (cw + 20), 166 + Math.floor(i / 2) * (chh + 14), cw, chh - 6, P, styled, ['Crunch!', 'Hello sun', 'Good day', 'Yum.'][i]);
  } else if (kind === 'docs') {
    g.fillStyle = ink; g.textAlign = 'left';
    if (styled) { g.font = `400 46px ${SCRIPT}`; g.fillText('Spring menu', 50, 140); }
    else { g.font = `700 36px ${SANS}`; g.fillText('Spring menu', 50, 134); }
    lines(g, 50, 176, w - 100, 4, soft, 26);
    artBox(g, 50, 290, w - 100, h - 330, P, styled, 'Fresh & good');
  } else if (kind === 'ask') {
    g.fillStyle = ink; g.textAlign = 'center';
    if (styled) { g.font = `400 48px ${SCRIPT}`; g.fillText('Good morning!', w / 2, 190); }
    else { g.font = `600 38px ${SANS}`; g.fillText('How can I help?', w / 2, 186); }
    g.fillStyle = styled ? '#ffffff' : '#ebecee'; rr(g, 60, 250, w - 120, 96, 30); g.fill();
    g.fillStyle = styled ? rgba(P.d, 0.5) : '#a7abb1'; g.font = `500 21px ${SANS}`; g.textAlign = 'left';
    g.fillText('Ask anything…', 92, 306);
    if (styled) mojoChip(g, w - 250, 278, P);
    ['Write a post', 'Plan a launch', 'Make an image'].forEach((t, i) => {
      g.fillStyle = styled ? (i === 2 ? P.p : rgba(P.p, 0.18)) : '#e3e5e7'; rr(g, 60 + i * 200, 380, 184, 46, 23); g.fill();
      g.fillStyle = styled ? (i === 2 ? P.c : P.d) : '#9a9ea5'; g.font = `500 18px ${SANS}`; g.textAlign = 'center'; g.fillText(t, 152 + i * 200, 410);
    });
    artBox(g, 60, 452, w - 120, h - 476, P, styled, VOICE_LINE);
  } else if (kind === 'slides') {
    for (let i = 0; i < 4; i++) { g.save(); g.globalAlpha = i === 0 ? 1 : 0.85; artBox(g, 30, 90 + i * 110, 150, 92, P, styled, ''); g.restore(); }
    artBox(g, 210, 90, w - 240, h - 120, P, styled, 'Our story');
  }
  if (styled && kind !== 'ask') mojoChip(g, w - 180, h - 60, P);
}

// ---------- the Mojo card, the brand core ----------
export function drawCardFront(g, w, h, P, dims) {
  g.fillStyle = P.c; rr(g, 0, 0, w, h, h * 0.12); g.fill();
  const glow = g.createRadialGradient(w * 0.8, h * 0.2, 0, w * 0.8, h * 0.2, w * 0.6);
  glow.addColorStop(0, rgba(P.p, 0.35)); glow.addColorStop(1, rgba(P.p, 0));
  g.fillStyle = glow; rr(g, 0, 0, w, h, h * 0.12); g.fill();
  mojoMark(g, w * 0.17, h * 0.27, h * 0.36, P);
  g.fillStyle = P.d; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `400 ${h * 0.16}px ${SCRIPT}`; g.fillText('My Mojo', w * 0.32, h * 0.33);
  g.font = `600 ${h * 0.052}px ${SANS}`; g.globalAlpha = 0.7; g.fillText('PORTABLE STYLE PROFILE', w * 0.33, h * 0.43); g.globalAlpha = 1;
  [P.c, P.p, P.d].forEach((c, i) => { g.fillStyle = c; g.strokeStyle = rgba(P.d, 0.25); g.lineWidth = 3; rr(g, w * 0.07 + i * w * 0.13, h * 0.53, w * 0.11, h * 0.14, h * 0.04); g.fill(); g.stroke(); });
  g.font = `500 ${h * 0.05}px ${SANS}`;
  dims.forEach((d, i) => {
    const x = w * 0.07 + (i % 3) * w * 0.29, y = h * 0.76 + Math.floor(i / 3) * h * 0.11;
    g.fillStyle = d.status === 'confirmed' ? P.p : rgba(P.p, 0.2); rr(g, x, y, w * 0.27, h * 0.085, h * 0.04); g.fill();
    g.fillStyle = d.status === 'confirmed' ? P.c : P.d; g.textAlign = 'center';
    g.fillText(d.name, x + w * 0.135, y + h * 0.06);
  });
}
export function drawCardBack(g, w, h, P) {
  g.fillStyle = P.p; rr(g, 0, 0, w, h, h * 0.12); g.fill();
  mojoMark(g, w / 2, h / 2, h * 0.7, { c: P.c, p: P.d, d: P.d });
}

export function drawBadge(g, w, h, P) {
  g.fillStyle = P.d; rr(g, 0, 0, w, h, h * 0.2); g.fill();
  g.strokeStyle = rgba(P.c, 0.35); g.lineWidth = 4; rr(g, 8, 8, w - 16, h - 16, h * 0.17); g.stroke();
  // padlock
  const lx = w * 0.17, ly = h * 0.52, s = h * 0.36;
  g.strokeStyle = P.c; g.lineWidth = s * 0.14; g.lineCap = 'round';
  g.beginPath(); g.arc(lx, ly - s * 0.18, s * 0.3, Math.PI, 0); g.lineTo(lx + s * 0.3, ly); g.moveTo(lx - s * 0.3, ly - s * 0.18); g.lineTo(lx - s * 0.3, ly); g.stroke();
  g.fillStyle = P.c; rr(g, lx - s * 0.45, ly - s * 0.05, s * 0.9, s * 0.7, s * 0.12); g.fill();
  g.fillStyle = P.d; g.beginPath(); g.arc(lx, ly + s * 0.25, s * 0.09, 0, 7); g.fill();
  g.fillStyle = P.c; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.font = `700 ${h * 0.2}px ${SANS}`; g.fillText('YOUR BRAND', w * 0.33, h * 0.48);
  g.globalAlpha = 0.75; g.font = `500 ${h * 0.1}px ${SANS}`; g.fillText('logo · name · facts  —  locked', w * 0.33, h * 0.7); g.globalAlpha = 1;
}

// ---------- labels ----------
export function drawConstLabel(g, w, h, name, value) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = `600 ${h * 0.3}px ${SANS}`;
  g.fillText(name.toUpperCase().split('').join(String.fromCharCode(8202)), w / 2, h * 0.3);
  if (value) { fitFont(g, value, SCRIPT, 400, w * 0.95, h * 0.3); g.fillText(value, w / 2, h * 0.74); }
}
export function drawHexLabel(g, w, h, name, hex, ink) {
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
  g.font = `700 ${h * 0.34}px ${SANS}`; g.fillText(hex, w / 2, h * 0.36);
  fitFont(g, name, SANS, 500, w * 0.92, h * 0.19); g.globalAlpha = 0.85; g.fillText(name, w / 2, h * 0.74); g.globalAlpha = 1;
}
export function drawGlyph(g, w, h, ch) {
  g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `400 ${h * 0.62}px ${SCRIPT}`; g.fillText(ch, w / 2, h * 0.5);
}
export function drawHalo(g, w, h) {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}
