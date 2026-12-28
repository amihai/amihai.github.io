// The text of a slide. Every field is optional except `title`; strings may contain simple HTML (<b>, <em>, <br>, links).
//
//   layout     'left' | 'right' | 'top' | 'hero' (big words over the scene, no panel)
//   kicker     small line above the title          subtitle   one line under it
//   body       a string or several paragraphs      bullets    ['...', ...] (3 or fewer reads best)
//   stats      [['72 h', 'power reserve'], ...]    specs      [['Weight', '58 g'], ...]
//   steps      ['Plan', 'Build', 'Ship']           levels     [['1', 'Name', 'what it means'], ...]
//   quote      { text, by }                        image      { src, alt }
//   chips      ['tag', ...]                        links      [['Label', 'https://...'], ...]
//   lesson     the one sentence to remember        note       small print, sources
//   after      { at: seconds, text } appears later extra      raw HTML for anything else
//   chart      { series: [{ name, data: [numbers], color, area, step }], labels: ['2019', '2026'], unit, max, digits, seconds, from, to }
//              drawn from left to right while the act of the slide plays, with the current values next to the names.
//              from, to (0..1): this slide draws only that part, the next one goes on. Real numbers only: from data or a simulation
//   tone       'light' | 'dark': colour of hero words (default: the deck's `heroTone`)
//   mobile     { any of these }: other words on an upright phone     touch  { ... }: on any touch screen (there is no Esc key there)

const pad = (n) => String(n).padStart(2, '0');
const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

// words on the slide, for the reading time of the auto mode
export function wordCount(s) {
  const t = [s.title, s.subtitle, ...list(s.body), ...list(s.bullets), ...list(s.stats).flat(), ...list(s.specs).flat(), ...list(s.steps), ...list(s.levels).flat(),
    s.quote?.text, s.lesson, s.note, s.after?.text, s.extra].filter(Boolean).join(' ');
  return t.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
}

const topOf = (c) => (c.max ?? Math.max(...c.series.flatMap((s) => s.data)) * 1.06) || 1;
const COLORS = ['var(--accent)', 'var(--ink)', '#6f8a6a', '#8a7a66'];
function chartHTML(c) {
  const top = topOf(c), f = (v) => v.toFixed(2);
  const y = (v) => f(40 - (39 * v) / top), x = (k, s) => f((100 * k) / Math.max(1, s.data.length - 1));
  const path = (s) => s.data.map((v, k) => (!k ? `M0 ${y(v)}` : s.step ? `H${x(k, s)}V${y(v)}` : `L${x(k, s)} ${y(v)}`)).join('');
  const color = (s, k) => s.color || COLORS[k % COLORS.length];
  return `<figcaption>${c.series.map((s, k) => `<span style="--c:${color(s, k)}"><i></i>${s.name} <b></b></span>`).join('')}</figcaption>
    <div class="plot"><svg viewBox="0 0 100 40" preserveAspectRatio="none">${c.series.map((s, k) => `${s.area ? `<path class="area" style="--c:${color(s, k)}" d="${path(s)}V40H0Z"/>` : ''}<path style="--c:${color(s, k)}" d="${path(s)}"/>`).join('')}</svg>
    ${c.series.map((s, k) => `<i class="head" style="--c:${color(s, k)}"></i>`).join('')}</div>${c.labels ? `<div class="labels">${c.labels.map((l) => `<span>${l}</span>`).join('')}</div>` : ''}`;
}
// the part of the chart that is drawn at p (0..1), the dots at its end and the values there
export function drawChart(el, c, p) {
  const at = (c.from ?? 0) + ((c.to ?? 1) - (c.from ?? 0)) * p, top = topOf(c);
  el.style.setProperty('--drawn', at.toFixed(4));
  c.series.forEach((s, k) => {
    const f = at * (s.data.length - 1), i = Math.min(s.data.length - 1, Math.floor(f + 1e-6)), j = Math.min(s.data.length - 1, i + 1), v = s.step ? s.data[i] : s.data[i] + (s.data[j] - s.data[i]) * (f - i);
    const head = el.querySelectorAll('.head')[k], b = el.querySelectorAll('b')[k], text = `${v.toLocaleString(undefined, { maximumFractionDigits: c.digits ?? 0, minimumFractionDigits: c.digits ?? 0 })}${c.unit || ''}`;
    head.style.left = `${at * 100}%`; head.style.bottom = `${(97.5 * v) / top}%`;
    if (b.textContent !== text) b.textContent = text;
  });
}

export function panelHTML(s, index, total) {
  let i = 0;
  const d = () => `style="--i:${i++}"`;
  const head = [
    s.kicker && `<p class="kicker">${s.kicker}</p>`,
    `<h2>${s.title || ''}</h2>`,
    s.subtitle && `<p class="subtitle">${s.subtitle}</p>`,
  ];
  const body = [
    ...list(s.body).map((p) => `<p class="body" ${d()}>${p}</p>`),
    s.bullets && `<ul class="bullets">${s.bullets.map((b) => `<li ${d()}>${b}</li>`).join('')}</ul>`,
    s.steps && `<ol class="steps">${s.steps.map((b) => `<li ${d()}>${b}</li>`).join('')}</ol>`,
    s.levels && `<div class="levels">${s.levels.map(([n, t, x]) => `<div ${d()}><b>${n}</b><strong>${t}</strong>${x ? `<span>${x}</span>` : ''}</div>`).join('')}</div>`,
    s.stats && `<dl class="stats">${s.stats.map(([v, l]) => `<div ${d()}><dd>${v}</dd><dt>${l}</dt></div>`).join('')}</dl>`,
    s.specs && `<dl class="specs">${s.specs.map(([k, v]) => `<div ${d()}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`,
    s.chart && `<figure class="chart" ${d()}>${chartHTML(s.chart)}</figure>`,
    s.quote && `<blockquote ${d()}><p>${s.quote.text}</p>${s.quote.by ? `<cite>${s.quote.by}</cite>` : ''}</blockquote>`,
    s.image && `<img class="image" ${d()} src="${s.image.src}" alt="${s.image.alt || ''}">`,
    s.extra && `<div class="extra" ${d()}>${s.extra}</div>`,
    s.after && `<p class="after">${s.after.text}</p>`,
    s.lesson && `<p class="lesson" ${d()}>${s.lesson}</p>`,
    s.note && `<p class="note" ${d()}>${s.note}</p>`,
    s.chips?.length && `<div class="chips" ${d()}>${s.chips.map((c) => `<span>${c}</span>`).join('')}</div>`,
    s.links?.length && `<div class="links" ${d()}>${s.links.map(([t, u], k) => `<a class="link${k ? '' : ' primary'}" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('')}</div>`,
  ];
  const folio = s.layout === 'hero' || s.folio === false ? '' : `<div class="folio">${pad(index + 1)} / ${pad(total)}</div>`;
  return `${folio}<header class="p-head">${head.filter(Boolean).join('')}</header><div class="p-body">${body.filter(Boolean).join('')}</div>`;
}

export function renderSlide(el, slide, index, total, { visible = false } = {}) {
  const layout = slide.layout || 'left';
  el.className = `dk-panel layout-${layout}${slide.panelClass ? ` ${slide.panelClass}` : ''}${visible ? ' visible' : ''}`;
  el.dataset.tone = slide.tone || '';
  el.innerHTML = panelHTML(slide, index, total);
  el.scrollTop = 0;
}
