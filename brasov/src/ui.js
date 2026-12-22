import { SLIDES, KINDS } from './slides.js';
import { STOPS } from './stops.js';
import { sun as sunAt } from './ephemeris.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id), num = (v, d = 1) => v.toFixed(d).replace('.', ',').replace('-', '−');
export const hm = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const T0 = 14.5, T1 = 18.82;                       // the ends of the time line
const X = (h) => clamp((h - T0) / (T1 - T0), 0, 1) * 94;

export class UI {
  constructor({ go }) {
    this.i = -1; const ax = $('axis'); this.sunset = 16; for (let a = 16, b = 17, k = 0; k < 30; k++) { const m = (a + b) / 2; if (sunAt(m).elev > -.267) a = m; else b = m; this.sunset = m; }
    // the line takes the colour of the sky at each hour
    const col = (h) => { const e = sunAt(h).elev, K = [[14, [142, 178, 219]], [6, [178, 190, 212]], [1.5, [238, 190, 140]], [-1.5, [222, 136, 112]], [-4.5, [108, 104, 158]], [-9, [50, 66, 124]], [-16, [32, 44, 88]]]; let i = 0; while (i < K.length - 2 && e < K[i + 1][0]) i++; const t = clamp((K[i][0] - e) / (K[i][0] - K[i + 1][0]), 0, 1); return `rgb(${K[i][1].map((v, c) => Math.round(v + (K[i + 1][1][c] - v) * t))})`; };
    const g = []; for (let k = 0; k <= 24; k++) g.push(`${col(T0 + (T1 - T0) * k / 24)} ${(k / 24 * 94).toFixed(1)}%`); const line = document.createElement('div'); line.className = 'line'; line.style.background = `linear-gradient(90deg, ${g.join(',')}, ${col(T1)} 100%)`; ax.append(line);
    for (const h of [15, 16, 17, 18]) { const s = document.createElement('span'); s.className = 'hr'; s.style.left = X(h) + '%'; s.textContent = `${h}:00`; if (Math.abs(h - this.sunset) > .3) ax.append(s); } { const s = document.createElement('span'); s.className = 'hr set'; s.style.left = X(this.sunset) + '%'; s.textContent = `apus ${hm(this.sunset)}`; ax.append(s); }
    this.orb = document.createElement('div'); this.orb.className = 'orb'; ax.append(this.orb);
    this.dots = SLIDES.map((s, i) => { const b = document.createElement('button'); b.type = 'button'; b.style.left = (i < 10 ? X(STOPS[i].hour) : 100) + '%'; b.setAttribute('aria-label', `${i + 1}. ${s.tab}`); const t = document.createElement('span'); t.textContent = s.tab; b.append(t); if (i > 7) b.classList.add('end'); b.addEventListener('click', () => { b.blur(); go(i); }); ax.append(b); return b; });
    this.clock = $('clock'); this.sunline = $('sunline'); this.altline = $('altline'); this.last = '';
  }
  slide(i) {
    if (i === this.i) return; this.i = i; const s = SLIDES[i]; $('s-place').textContent = s.place; $('s-title').textContent = s.title; $('s-lead').innerHTML = s.lead; $('s-src').textContent = s.src ? `Surse: ${s.src}` : '';
    $('s-figs').innerHTML = s.figs.map(([v, l]) => `<div><dt>${l}</dt><dd>${v}</dd></div>`).join(''); $('s-facts').innerHTML = s.facts.map(([k, t]) => `<li class="${k}"><em>${KINDS[k]}</em><span>${t}</span></li>`).join(''); $('s-acts').innerHTML = '';
    if (s.id === 'glob') for (const [id, c, t] of [['a-shake', 'cta', 'Scutură globul'], ['a-again', 'link', 'De la început'], ['a-info', 'link', 'Surse și metodă']]) { const b = document.createElement('button'); b.id = id; b.className = c; b.textContent = t; $('s-acts').append(b); }
    $('count').textContent = i < 10 ? `${i + 1} din 10` : ''; this.dots.forEach((d, k) => { d.classList.toggle('past', k < i); d.classList.toggle('now', k === i); if (k === i) d.setAttribute('aria-current', 'step'); else d.removeAttribute('aria-current'); });
  }
  mode(m) { const c = document.body.classList; for (const k of ['reading', 'flying', 'free']) c.toggle(k, k === m); }
  tick(hour, elev, alt, end) {
    this.orb.style.left = (end > 0 ? X(18.6) + (100 - X(18.6)) * end : X(hour)) + '%'; const t = hm(hour); const s = elev > -.27 ? `soarele la ${num(elev)}°` : `${elev > -6 ? 'ora albastră' : elev > -18 ? 'amurg' : 'noapte'}, soarele la ${num(elev)}°`, a = `altitudine ${Math.round(alt)} m`, key = t + s + a; if (key === this.last) return; this.last = key; this.clock.textContent = t; this.sunline.textContent = s; this.altline.textContent = a;
  }
  toast(t, ms = 1800) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), ms); }
}

// The plan: the same footprints, with the way walked so far.
export class MiniMap {
  constructor(city, route) {
    this.c = $('map'); this.S = 540; this.c.width = this.c.height = this.S; this.g = this.c.getContext('2d'); const b = (this.base = document.createElement('canvas')); b.width = b.height = this.S; const g = b.getContext('2d'); this.x0 = -790; this.z0 = -480; this.k = this.S / 1470; const X = (x) => (x - this.x0) * this.k, Z = (z) => (z - this.z0) * this.k; this.X = X; this.Z = Z;
    g.beginPath(); g.arc(this.S / 2, this.S / 2, this.S / 2 - 2, 0, 7); g.clip(); g.fillStyle = 'rgba(8,14,28,.60)'; g.fillRect(0, 0, this.S, this.S);
    g.strokeStyle = 'rgba(200,214,240,.20)'; for (const s of city.streets) { if (s[0] === 3 || s[0] === 2) continue; g.lineWidth = Math.max(.8, s[1] / 10 * this.k); g.beginPath(); for (let i = 0; i < s[2].length; i += 2) g.lineTo(X(s[2][i] / 10), Z(-s[2][i + 1] / 10)); g.stroke(); }
    g.fillStyle = 'rgba(226,233,247,.62)'; for (const v of city.volumes) { const r = v[6]; g.beginPath(); for (const p of r) g.lineTo(X(p[0] / 20), Z(-p[1] / 20)); g.fill(); }
    this.pts = []; route.legs.forEach((l, i) => { for (let k = 0; k <= 60; k++) { const q = l.eval(k / 60, []); this.pts.push([i + k / 60, X(q[0]), Z(q[2])]); } }); this.stops = route.stops.map((s) => [X(s.p[0]), Z(s.p[2])]);
    g.strokeStyle = 'rgba(242,245,250,.34)'; g.lineWidth = 2; g.beginPath(); for (const p of this.pts) g.lineTo(p[1], p[2]); g.stroke();
  }
  draw(x, z, yaw, fov, prog) {
    const g = this.g, S = this.S, px = this.X(x), pz = this.Z(z); g.clearRect(0, 0, S, S); g.drawImage(this.base, 0, 0); g.save(); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.clip();
    g.strokeStyle = '#ffbf73'; g.lineWidth = 3.4; g.lineJoin = 'round'; g.beginPath(); for (const p of this.pts) { if (p[0] > prog) break; g.lineTo(p[1], p[2]); } g.stroke(); for (let i = 0; i < 10; i++) { g.fillStyle = i <= prog + .001 ? '#ffbf73' : '#0a1222'; g.strokeStyle = i <= prog + .001 ? '#ffbf73' : 'rgba(242,245,250,.8)'; g.lineWidth = 2.4; g.beginPath(); g.arc(this.stops[i][0], this.stops[i][1], 5, 0, 7); g.fill(); g.stroke(); }
    const a = -yaw - Math.PI / 2, w = fov * .8, gr = g.createRadialGradient(px, pz, 0, px, pz, 120); gr.addColorStop(0, 'rgba(255,214,160,.75)'); gr.addColorStop(1, 'rgba(255,214,160,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(px, pz); g.arc(px, pz, 120, a - w, a + w); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(px, pz, 7, 0, 7); g.fill(); g.restore();
  }
}
