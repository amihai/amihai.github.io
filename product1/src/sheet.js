// The spec sheet: one page, to read here or to print (the browser saves it as a PDF)
export function sheet(root, shop, E) {
  const d = document.createElement('dialog'); d.className = 'sheet'; root.appendChild(d);
  const rows = (t, l) => `<section><h3>${t}</h3><dl>${l.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`;
  const fill = () => { const e = E[shop.key]; d.innerHTML = `<article><header><p>AEVUM</p><h2>Meridian A1 · ${e.name}</h2></header>
    ${rows('Case', [['Metal', e.metal], ['Diameter', '39 mm'], ['Thickness', '11.2 mm'], ['Lug to lug', '48 mm'], ['Strap width', '20 mm'], ['Head weight', '58 g in titanium'], ['Crystal', 'Domed sapphire, 3.5 mm, coated twice'], ['Crown', 'Screw-down, double gasket'], ['Water resistance', '200 m, tested to 25 bar'], ['Strap', e.strap === 'rubber' ? 'Rubber, pin buckle' : 'Calf leather, pin buckle']])}
    ${rows('Calibre A1', [['Winding', 'Automatic, both directions, tungsten rotor'], ['Parts', '182'], ['Jewels', '28'], ['Frequency', '4 Hz, 28,800 beats an hour'], ['Power reserve', '72 hours'], ['Rate', '−2 / +3 seconds a day'], ['Tested', '15 days, five positions'], ['Finish', 'Perlage, Côtes de Genève, blued screws']])}
    ${rows('Dial', [['Dial', 'Sunburst, seven layers of lacquer'], ['Lume', 'Grade X1, up to eight hours'], ['Date', 'At 3 o’clock']])}
    ${rows('Edition', [['Pieces', '1,000, numbered'], ['Price', 'From €3,200'], ['Deliveries', 'From spring 2027'], ['Warranty', '8 years']])}
    <footer><p>AEVUM is a fictional brand, made for this presentation.</p><div class="acts"><button type="button" data-act2="print">Print or save as PDF</button><button type="button" data-act2="close" class="main">Close</button></div></footer></article>`; };
  d.addEventListener('click', (e) => { const a = e.target.closest('[data-act2]')?.dataset.act2; if (a === 'print') window.print(); else if (a === 'close' || e.target === d) d.close(); });
  for (const k of ['keydown', 'wheel', 'touchstart', 'touchend']) d.addEventListener(k, (e) => e.stopPropagation(), { passive: true });
  return { open() { fill(); d.showModal(); d.scrollTop = 0; } };
}
