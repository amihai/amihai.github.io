/* Probleme cu enunț pentru „Expediția lui Moș Nicolae” (rebe12.html).
   Folosire: const p = RebeProbleme.make(pos, {avoid, recent});   // pos = 0…49, oprirea din expediție
   Fiecare oprire are tipul ei de problemă (de la ușor la greu) și multe povești diferite. Când Rebe greșește,
   jocul îi dă altă poveste la aceeași oprire:
     avoid  – poveștile deja folosite la oprirea asta (nu le mai alegem)
     recent – poveștile folosite de curând în joc (le evităm, dacă se poate)
   Problema: {sid, kind, tag, text, ask, pic, steps, answer}
     sid – id-ul poveștii (nu depinde de numere; rămâne același de la o zi la alta)
     text, ask – enunțul: șiruri, {n, u, abbr} = număr evidențiat, {k, op} = cuvânt-cheie
     pic – desenul: items, bars, groups, blocks, money, clock, week, table, shapes, eq, cmp, flow
     steps – pașii rezolvării, ca în caiet:
       {q, a, op, b, unit, ops, why} – alegem operația, apoi calculăm
       {q, a, op, b, unit, fixed:true} – doar calculăm
       {q, show, input, unit} – scriem numărul
       {q, choices:[{label, ok, why}], line} – alegem răspunsul */
(function(){
  'use strict';
  const TOTAL = 50, PER = 10;

  const R = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const C = arr => arr[Math.floor(Math.random() * arr.length)];
  function shuffle(a){ for(let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); const x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function pick(gen, ok){ let o; for(let i = 0; i < 5000; i++){ o = gen(); if(ok(o)) return o; } return o; }
  const uniq = a => a.filter((v, i) => a.indexOf(v) === i);
  const digitAt = (n, q) => Math.floor(n / Math.pow(10, q)) % 10;
  function carries(a, b){ let c = 0, n = 0; for(let q = 0; q < 4; q++){ const s = digitAt(a, q) + digitAt(b, q) + c; c = s >= 10 ? 1 : 0; n += c; } return n; }
  function borrows(a, b){ let c = 0, n = 0; for(let q = 0; q < 4; q++){ const d = digitAt(a, q) - c - digitAt(b, q); c = d < 0 ? 1 : 0; n += c; } return n; }
  // „24 de mere”, dar „13 mere” și „112 mere”
  function de(n, noun){ const r = n % 100; return n + ((r === 0 && n > 0) || r >= 20 ? ' de ' : ' ') + noun; }
  const lei = n => de(n, 'lei');
  const rep = (n, k) => Array(k).fill(n).join(' + ');
  const cate = m => m ? 'Câți' : 'Câte', mult = m => m ? 'mulți' : 'multe', putin = m => m ? 'puțini' : 'puține';

  // bucăți de enunț: N = număr evidențiat, K = cuvânt-cheie (op: operația la care ne duce)
  const N = (n, u, abbr) => ({n: n, u: u || '', abbr: !!abbr});
  const K = (w, op) => ({k: String(w), op: op || ''});
  function t(strs, ...vals){
    const out = [];
    strs.forEach((s, i) => {
      if(s) out.push(s);
      if(i < vals.length) out.push(vals[i] !== null && typeof vals[i] === 'object' ? vals[i] : String(vals[i]));
    });
    return out;
  }
  const chipText = x => x.abbr ? x.n + ' ' + x.u : x.u ? de(x.n, x.u) : String(x.n);
  function plain(x){
    if(typeof x === 'string') return x;
    return x.map(p => typeof p === 'string' ? p : p.k != null ? p.k : chipText(p)).join('');
  }

  // pașii din caiet
  const opStep = (q, a, op, b, unit, why, ops) => ({q: plain(q), a: a, op: op, b: b, unit: unit || '', why: why || null, ops: ops || null});
  const calcStep = (q, a, op, b, unit) => ({q: plain(q), a: a, op: op, b: b, unit: unit || '', fixed: true});
  const inputStep = (q, show, input, unit) => ({q: plain(q), show: show, input: input, unit: unit || ''});
  const choiceStep = (q, choices, line) => ({q: plain(q), choices: choices, line: line || null});

  // desene simple: bare (segmente) pentru adunare / scădere
  const barsAdd = (a, b) => ({t: 'bars', rows: [{segs: [{v: a, txt: a}, {v: b, txt: b, cls: 'plus'}], total: '?'}]});
  const barsSub = (a, b) => ({t: 'bars', rows: [{segs: [{v: a - b, txt: '?'}, {v: b, txt: b, cls: 'minus'}], total: a}]});

  // poveștile fiecărei opriri: {id, f}
  const POS = Array.from({length: TOTAL}, () => []);
  const story = (pos, id, f) => { POS[pos].push({id: id, f: f}); };
  const sized = (list, k) => list.filter(x => x.sz.indexOf(k) >= 0); // s = până la 20, m = până la 100, b = până la 1000

  // ===================== Povești cu adunare: „se adaugă” sau „cât în total” =====================
  const ADD = [
    {id: 'add.sack-squirrel', sz: 'sm', e: '🌰', u: 'nuci', f: (a, b, s) => ({
      text: t`Moș Nicolae are în sac ${N(a, 'nuci')}. O veveriță îi ${K('mai dă', '+')} ${N(b, 'nuci')}.`,
      ask: 'Câte nuci are acum în sac?', ans: `Moș Nicolae are acum în sac ${de(s, 'nuci')}.`})},
    {id: 'add.boot', sz: 'sm', e: '🍬', u: 'bomboane', f: (a, b, s) => ({
      text: t`Într-o ghetuță sunt ${N(a, 'bomboane')}. Moș Nicolae ${K('mai pune', '+')} ${N(b, 'bomboane')}.`,
      ask: 'Câte bomboane sunt acum în ghetuță?', ans: `Acum în ghetuță sunt ${de(s, 'bomboane')}.`})},
    {id: 'add.girls-boys', sz: 'smb', e: '🍊', u: 'portocale', f: (a, b, s) => ({
      text: t`Moș Nicolae a pregătit ${N(a, 'portocale')} pentru fete și ${N(b, 'portocale')} pentru băieți.`,
      ask: t`Câte portocale a pregătit ${K('în total', '+')}?`, ans: `Moș Nicolae a pregătit în total ${de(s, 'portocale')}.`})},
    {id: 'add.letters', sz: 'mb', e: '✉️', u: 'scrisori', f: (a, b, s) => ({
      text: t`Luni, Moș Nicolae a primit ${N(a, 'scrisori')}. Marți a mai primit ${N(b, 'scrisori')}.`,
      ask: t`Câte scrisori a primit ${K('în cele două zile', '+')}?`, ans: `În cele două zile, Moș Nicolae a primit ${de(s, 'scrisori')}.`})},
    {id: 'add.cabin-kids', sz: 'sm', e: '🧒', u: 'copii', f: (a, b, s) => ({
      text: t`La cabana din pădure erau ${N(a, 'copii')}. ${K('Au mai venit', '+')} ${N(b, 'copii')}.`,
      ask: 'Câți copii sunt acum la cabană?', ans: `Acum la cabană sunt ${de(s, 'copii')}.`})},
    {id: 'add.fence-birds', sz: 'sm', e: '🐦', u: 'vrăbiuțe', f: (a, b, s) => ({
      text: t`Pe gardul cabanei stau ${N(a, 'vrăbiuțe')}. ${K('Mai vin', '+')} ${N(b, 'vrăbiuțe')}.`,
      ask: 'Câte vrăbiuțe sunt acum pe gard?', ans: `Acum pe gard sunt ${de(s, 'vrăbiuțe')}.`})},
    {id: 'add.tree-stars', sz: 'sm', e: '⭐', u: 'steluțe', f: (a, b, s) => ({
      text: t`Pe bradul din piață atârnă ${N(a, 'steluțe')}. Copiii ${K('mai agață', '+')} ${N(b, 'steluțe')}.`,
      ask: 'Câte steluțe sunt acum pe brad?', ans: `Acum pe brad sunt ${de(s, 'steluțe')}.`})},
    {id: 'add.snowballs', sz: 'sm', e: '⚪', u: 'bulgări', f: (a, b, s) => ({
      text: t`Rebe a făcut ${N(a, 'bulgări de zăpadă')}, iar Matei a făcut ${N(b, 'bulgări de zăpadă')}.`,
      ask: t`Câți bulgări au făcut ${K('împreună', '+')}?`, ans: `Împreună au făcut ${de(s, 'bulgări de zăpadă')}.`})},
    {id: 'add.skaters', sz: 'sm', e: '🧒', u: 'copii', f: (a, b, s) => ({
      text: t`Pe lacul înghețat patinează ${N(a, 'copii')}. ${K('Mai vin', '+')} la patinaj ${N(b, 'copii')}.`,
      ask: 'Câți copii patinează acum?', ans: `Acum patinează ${de(s, 'copii')}.`})},
    {id: 'add.gingerbread', sz: 'mb', e: '🍪', u: 'turte dulci', f: (a, b, s) => ({
      text: t`La târgul de iarnă, brutarul a copt dimineața ${N(a, 'turte dulci')}, iar după-amiază ${K('încă', '+')} ${N(b, 'turte dulci')}.`,
      ask: t`Câte turte dulci a copt ${K('în total', '+')}?`, ans: `Brutarul a copt în total ${de(s, 'turte dulci')}.`})},
    {id: 'add.capy-oranges', sz: 'sm', e: '🍊', u: 'portocale', f: (a, b, s) => ({
      text: t`La izvorul cald, capibarele au ${N(a, 'portocale')}. Moș Nicolae le ${K('mai aduce', '+')} ${N(b, 'portocale')}.`,
      ask: 'Câte portocale au acum capibarele?', ans: `Acum capibarele au ${de(s, 'portocale')}.`})},
    {id: 'add.carols', sz: 's', e: '🎶', u: 'colinde', f: (a, b, s) => ({
      text: t`Colindătorii au cântat ${N(a, 'colinde')} în prima seară și ${N(b, 'colinde')} în a doua seară.`,
      ask: t`Câte colinde au cântat ${K('în total', '+')}?`, ans: `Colindătorii au cântat în total ${de(s, 'colinde')}.`})},
    {id: 'add.steps', sz: 'mb', e: '👣', u: 'pași', f: (a, b, s) => ({
      text: t`Moș Nicolae a făcut ${N(a, 'pași')} până la pod și ${K('încă', '+')} ${N(b, 'pași')} până la moară.`,
      ask: t`Câți pași a făcut ${K('în total', '+')}?`, ans: `Moș Nicolae a făcut în total ${de(s, 'pași')}.`})},
    {id: 'add.snowflakes', sz: 'sm', e: '❄️', u: 'fulgi', f: (a, b, s) => ({
      text: t`Pe mănușa lui Rebe au căzut ${N(a, 'fulgi de nea')}. Apoi ${K('au mai căzut', '+')} ${N(b, 'fulgi de nea')}.`,
      ask: t`Câți fulgi de nea au căzut ${K('în total', '+')}?`, ans: `Pe mănușa lui Rebe au căzut în total ${de(s, 'fulgi de nea')}.`})},
    {id: 'add.books', sz: 'mb', e: '📚', u: 'cărți', f: (a, b, s) => ({
      text: t`În biblioteca școlii sunt ${N(a, 'cărți')} cu povești. Moș Nicolae ${K('mai aduce', '+')} ${N(b, 'cărți')}.`,
      ask: 'Câte cărți cu povești sunt acum în bibliotecă?', ans: `Acum în bibliotecă sunt ${de(s, 'cărți')} cu povești.`})},
    {id: 'add.apples', sz: 'smb', e: '🍎', u: 'mere', f: (a, b, s) => ({
      text: t`În cămara bunicii Ana sunt ${N(a, 'mere')} roșii și ${N(b, 'mere')} galbene.`,
      ask: t`Câte mere sunt ${K('în total', '+')} în cămară?`, ans: `În cămară sunt în total ${de(s, 'mere')}.`})},
    {id: 'add.visitors', sz: 'mb', e: '🧑', u: 'oameni', f: (a, b, s) => ({
      text: t`Sâmbătă, la târgul de iarnă au venit ${N(a, 'oameni')}. Duminică au venit ${K('încă', '+')} ${N(b, 'oameni')}.`,
      ask: 'Câți oameni au venit la târg în cele două zile?', ans: `În cele două zile au venit la târg ${de(s, 'oameni')}.`})},
    {id: 'add.trees', sz: 'mb', e: '🌲', u: 'brazi', f: (a, b, s) => ({
      text: t`În pădurea de brazi sunt ${N(a, 'brazi')} tineri și ${N(b, 'brazi')} bătrâni.`,
      ask: t`Câți brazi sunt ${K('în total', '+')}?`, ans: `În pădure sunt în total ${de(s, 'brazi')}.`})},
    {id: 'add.paper-stars', sz: 'mb', e: '⭐', u: 'steluțe', f: (a, b, s) => ({
      text: t`Copiii din sat au decupat ${N(a, 'steluțe')} de hârtie, iar bunicile ${K('încă', '+')} ${N(b, 'steluțe')}.`,
      ask: t`Câte steluțe au decupat ${K('în total', '+')}?`, ans: `Au decupat în total ${de(s, 'steluțe')}.`})}
  ];
  function addProblem(st, a, b, kind, items){
    const s = a + b, v = st.f(a, b, s);
    return {kind: kind, tag: '🟢 O singură operație', text: v.text, ask: v.ask,
      pic: items ? {t: 'items', groups: [{e: st.e, n: a}, {e: st.e, n: b, mark: 'new'}]} : barsAdd(a, b),
      steps: [opStep(v.ask, a, '+', b, st.u, {'-': 'Nu se ia nimic! Se adaugă sau punem laolaltă, deci la final sunt mai multe. ADUNĂM. ➕'})],
      answer: v.ans};
  }

  // ===================== Povești cu scădere: „se ia” sau „cât a mai rămas” =====================
  const SUB = [
    {id: 'sub.sack-cabin', sz: 'smb', e: '🍬', u: 'bomboane', f: (a, b, r) => ({
      text: t`În sacul lui Moș Nicolae sunt ${N(a, 'bomboane')}. El ${K('a dat', '-')} ${N(b, 'bomboane')} copiilor de la cabană.`,
      ask: 'Câte bomboane au rămas în sac?', ans: `În sac au rămas ${de(r, 'bomboane')}.`})},
    {id: 'sub.table-ate', sz: 'sm', e: '🍪', u: 'biscuiți', m: 1, f: (a, b, r) => ({
      text: t`Pe masa din căsuța lui Moș Nicolae erau ${N(a, 'biscuiți')}. Rebe și Moș Nicolae ${K('au mâncat', '-')} ${N(b, 'biscuiți')}.`,
      ask: 'Câți biscuiți au rămas pe masă?', ans: `Pe masă au rămas ${de(r, 'biscuiți')}.`})},
    {id: 'sub.bunnies', sz: 'sm', e: '🐰', u: 'iepurași', m: 1, f: (a, b, r) => ({
      text: t`Pe pajiștea înzăpezită se jucau ${N(a, 'iepurași')}. ${K('Au fugit', '-')} în vizuini ${N(b, 'iepurași')}.`,
      ask: 'Câți iepurași au rămas afară?', ans: `Afară au rămas ${de(r, 'iepurași')}.`})},
    {id: 'sub.cones', sz: 'sm', e: '🌲', u: 'conuri', f: (a, b, r) => ({
      text: t`Într-un brad erau ${N(a, 'conuri')}. Veverițele ${K('au luat', '-')} ${N(b, 'conuri')}.`,
      ask: 'Câte conuri au rămas în brad?', ans: `În brad au rămas ${de(r, 'conuri')}.`})},
    {id: 'sub.snowballs', sz: 'sm', e: '⚪', u: 'bulgări', m: 1, f: (a, b, r) => ({
      text: t`Copiii au făcut ${N(a, 'bulgări de zăpadă')}. ${K('Au aruncat', '-')} deja ${N(b, 'bulgări')}.`,
      ask: t`Câți bulgări ${K('au mai rămas', '-')}?`, ans: `Au mai rămas ${de(r, 'bulgări de zăpadă')}.`})},
    {id: 'sub.birds-flew', sz: 'sm', e: '🐦', u: 'vrăbiuțe', f: (a, b, r) => ({
      text: t`Pe gardul cabanei stăteau ${N(a, 'vrăbiuțe')}. ${K('Au zburat', '-')} ${N(b, 'vrăbiuțe')}.`,
      ask: 'Câte vrăbiuțe au rămas pe gard?', ans: `Pe gard au rămas ${de(r, 'vrăbiuțe')}.`})},
    {id: 'sub.fair-sold', sz: 'mb', e: '🍪', u: 'turte dulci', f: (a, b, r) => ({
      text: t`La târg, brutarul avea ${N(a, 'turte dulci')}. ${K('A vândut', '-')} ${N(b, 'turte dulci')}.`,
      ask: 'Câte turte dulci i-au rămas?', ans: `Brutarului i-au rămas ${de(r, 'turte dulci')}.`})},
    {id: 'sub.letters-read', sz: 'mb', e: '✉️', u: 'scrisori', f: (a, b, r) => ({
      text: t`Moș Nicolae a primit ${N(a, 'scrisori')}. A citit deja ${N(b, 'scrisori')}.`,
      ask: t`Câte scrisori ${K('mai are', '-')} de citit?`, ans: `Moș Nicolae mai are de citit ${de(r, 'scrisori')}.`})},
    {id: 'sub.path-trees', sz: 'mb', e: '🌲', u: 'brazi', m: 1, f: (a, b, r) => ({
      text: t`Pe marginea drumului sunt ${N(a, 'brazi')}. Moș Nicolae a trecut deja de ${N(b, 'brazi')}.`,
      ask: t`De câți brazi ${K('mai are', '-')} de trecut?`, ans: `Moș Nicolae mai are de trecut de ${de(r, 'brazi')}.`})},
    {id: 'sub.skaters', sz: 'sm', e: '🧒', u: 'copii', m: 1, f: (a, b, r) => ({
      text: t`Pe lacul înghețat patinau ${N(a, 'copii')}. ${K('Au plecat', '-')} acasă ${N(b, 'copii')}.`,
      ask: 'Câți copii au rămas pe lac?', ans: `Pe lac au rămas ${de(r, 'copii')}.`})},
    {id: 'sub.capy-oranges', sz: 'sm', e: '🍊', u: 'portocale', f: (a, b, r) => ({
      text: t`Capibarele de la izvorul cald aveau ${N(a, 'portocale')}. ${K('Au mâncat', '-')} ${N(b, 'portocale')}.`,
      ask: 'Câte portocale le-au rămas?', ans: `Capibarelor le-au rămas ${de(r, 'portocale')}.`})},
    {id: 'sub.gifts', sz: 'mb', e: '🎁', u: 'cadouri', f: (a, b, r) => ({
      text: t`Moș Nicolae avea în sac ${N(a, 'cadouri')}. ${K('A lăsat', '-')} deja la copii ${N(b, 'cadouri')}.`,
      ask: t`Câte cadouri ${K('mai are', '-')} în sac?`, ans: `Moș Nicolae mai are în sac ${de(r, 'cadouri')}.`})},
    {id: 'sub.pages', sz: 'mb', e: '📖', u: 'pagini', f: (a, b, r) => ({
      text: t`Cartea de povești a lui Rebe are ${N(a, 'pagini')}. Rebe a citit deja ${N(b, 'pagini')}.`,
      ask: t`Câte pagini ${K('mai are', '-')} de citit?`, ans: `Rebe mai are de citit ${de(r, 'pagini')}.`})},
    {id: 'sub.steps-bridge', sz: 'mb', e: '👣', u: 'pași', m: 1, f: (a, b, r) => ({
      text: t`Până la pod sunt ${N(a, 'pași')}. Moș Nicolae a făcut deja ${N(b, 'pași')}.`,
      ask: t`Câți pași ${K('mai are', '-')} de făcut?`, ans: `Moș Nicolae mai are de făcut ${de(r, 'pași')}.`})},
    {id: 'sub.fish', sz: 'sm', e: '🐟', u: 'pești', m: 1, f: (a, b, r) => ({
      text: t`Pescarul a prins la copcă ${N(a, 'pești')}. ${K('A dat', '-')} vecinilor ${N(b, 'pești')}.`,
      ask: 'Câți pești i-au rămas?', ans: `Pescarului i-au rămas ${de(r, 'pești')}.`})},
    {id: 'sub.lollipops', sz: 'smb', e: '🍭', u: 'acadele', f: (a, b, r) => ({
      text: t`Moș Nicolae avea ${N(a, 'acadele')}. ${K('A dat', '-')} copiilor de la cabană ${N(b, 'acadele')}.`,
      ask: t`Câte acadele ${K('i-au rămas', '-')}?`, ans: `Lui Moș Nicolae i-au rămas ${de(r, 'acadele')}.`})},
    {id: 'sub.nuts-boots', sz: 'smb', e: '🌰', u: 'nuci', f: (a, b, r) => ({
      text: t`Moș Nicolae avea ${N(a, 'nuci')}. ${K('A pus', '-')} în ghetuțele copiilor ${N(b, 'nuci')}.`,
      ask: 'Câte nuci i-au rămas?', ans: `Lui Moș Nicolae i-au rămas ${de(r, 'nuci')}.`})},
    {id: 'sub.visitors', sz: 'mb', e: '🧑', u: 'oameni', m: 1, f: (a, b, r) => ({
      text: t`La târgul de iarnă erau ${N(a, 'oameni')}. Seara ${K('au plecat', '-')} acasă ${N(b, 'oameni')}.`,
      ask: 'Câți oameni au rămas la târg?', ans: `La târg au rămas ${de(r, 'oameni')}.`})}
  ];
  function subProblem(st, a, b, kind, items){
    const r = a - b, v = st.f(a, b, r);
    return {kind: kind, tag: '🟢 O singură operație', text: v.text, ask: v.ask,
      pic: items ? {t: 'items', groups: [{e: st.e, n: r}, {e: st.e, n: b, mark: 'gone'}]} : barsSub(a, b),
      steps: [opStep(v.ask, a, '-', b, st.u, {'+': `Nu se adaugă nimic! Se ia o parte sau aflăm cât a mai rămas, deci rămân mai ${putin(st.m)}. SCĂDEM. ➖`})],
      answer: v.ans};
  }

  // ===================== 🌲 Capitolul 1: Pădurea de brazi — adunăm sau scădem? =====================
  sized(ADD, 's').forEach(st => story(0, st.id, () => { const a = R(5, 12), b = R(3, Math.min(8, 20 - a)); return addProblem(st, a, b, 'add_small', true); }));
  sized(SUB, 's').forEach(st => story(1, st.id, () => { const a = R(11, 18), b = R(3, Math.min(9, a - 4)); return subProblem(st, a, b, 'sub_small', true); }));
  sized(ADD, 'm').forEach(st => story(2, st.id, () => {
    const o = pick(() => ({a: R(21, 64), b: R(12, 35)}), o => carries(o.a, o.b) === 0 && o.a + o.b <= 99);
    return addProblem(st, o.a, o.b, 'add_100');
  }));
  sized(SUB, 'm').forEach(st => story(3, st.id, () => {
    const o = pick(() => ({a: R(45, 98), b: R(12, 34)}), o => borrows(o.a, o.b) === 0 && o.a - o.b >= 11);
    return subProblem(st, o.a, o.b, 'sub_100');
  }));

  // sute, zeci și unități: cutii cu câte 100, pungi cu câte 10 și bucăți
  [
    {id: 'pv.candies', who: 'Moș Nicolae', big: 'cutii', mid: 'pungi', mid1: 'o pungă', u: 'bomboane', one: 'o bomboană', e: '🍬'},
    {id: 'pv.nuts', who: 'Moș Nicolae', big: 'cutii', mid: 'pungi', mid1: 'o pungă', u: 'nuci', one: 'o nucă', e: '🌰'},
    {id: 'pv.lollipops', who: 'Brutarul', big: 'cutii', mid: 'pungi', mid1: 'o pungă', u: 'acadele', one: 'o acadea', e: '🍭'},
    {id: 'pv.paper', who: 'Rebe', big: 'pachete', mid: 'teancuri', mid1: 'un teanc', u: 'foi colorate', one: 'o foaie colorată', e: '📄'},
    {id: 'pv.beads', who: 'Ana', big: 'cutii', mid: 'șiraguri', mid1: 'un șirag', u: 'mărgele', one: 'o mărgea', e: '📿'},
    {id: 'pv.stickers', who: 'Matei', big: 'albume', mid: 'plicuri', mid1: 'un plic', u: 'abțibilduri', one: 'un abțibild', e: '⭐'},
    {id: 'pv.pencils', who: 'Învățătoarea', big: 'cutii', mid: 'pachete', mid1: 'un pachet', u: 'creioane', one: 'un creion', e: '✏️'},
    {id: 'pv.stars', who: 'Bunica Ana', big: 'cutii', mid: 'pungi', mid1: 'o pungă', u: 'steluțe', one: 'o steluță', e: '⭐'},
    {id: 'pv.money'}
  ].forEach(it => story(4, it.id, () => {
    const h = R(2, 8); let z = R(0, 9), u = R(0, 9);
    if(z === 0 && u === 0) u = R(1, 9);
    const n = h * 100 + z * 10 + u, show = [h * 100].concat(z ? [z * 10] : [], u ? [u] : []).join(' + ');
    let text, ask, ans, unit;
    if(it.id === 'pv.money'){
      text = t`În pușculița lui Rebe sunt ${N(h, 'bancnote')} de 100 de lei`;
      const sep = u ? ', ' : ' și ';
      if(z) text = text.concat(z === 1 ? [sep + 'o bancnotă de 10 lei'] : t`${sep}${N(z, 'bancnote')} de 10 lei`);
      if(u) text = text.concat(u === 1 ? [' și o monedă de 1 leu'] : t` și ${N(u, 'monede')} de 1 leu`);
      text.push('.');
      ask = 'Câți lei are Rebe în pușculiță?'; ans = `Rebe are în pușculiță ${lei(n)}.`; unit = 'lei';
    } else {
      text = t`${it.who} are ${N(h, it.big)} cu câte 100 de ${it.u}`;
      const sep = u ? ', ' : ' și ';
      if(z) text = text.concat(z === 1 ? [sep + it.mid1 + ' cu 10 ' + it.u] : t`${sep}${N(z, it.mid)} cu câte 10 ${it.u}`);
      if(u) text = text.concat(u === 1 ? [' și încă ' + it.one] : t` și încă ${N(u, it.u)}`);
      text.push('.');
      ask = `Câte ${it.u} are în total?`; ans = `${it.who} are în total ${de(n, it.u)}.`; unit = it.u;
    }
    return {kind: 'place_value', tag: '🔢 Numerele până la 1000', text: text, ask: ask,
      pic: {t: 'blocks', h: h, z: z, u: u, e: it.e || '🪙'}, steps: [inputStep(ask, show, n, unit)], answer: ans};
  }));

  sized(ADD, 'm').forEach(st => story(5, st.id, () => {
    const o = pick(() => ({a: R(15, 59), b: R(15, 39)}), o => carries(o.a, o.b) === 1 && o.a + o.b <= 99);
    return addProblem(st, o.a, o.b, 'add_100c');
  }));
  sized(SUB, 'm').forEach(st => story(6, st.id, () => {
    const o = pick(() => ({a: R(41, 95), b: R(17, 48)}), o => borrows(o.a, o.b) === 1 && o.a - o.b >= 12);
    return subProblem(st, o.a, o.b, 'sub_100b');
  }));

  // comparăm numere: două numere apropiate (cu cifre schimbate) sau trei numere
  const near = a => { const d = [digitAt(a, 2), digitAt(a, 1), digitAt(a, 0)];
    return C(uniq([d[0] * 100 + d[2] * 10 + d[1], a + 10, a - 10, a + 1, a - 1, a + 100, a - 100]).filter(x => x !== a && x >= 100 && x <= 999)); };
  const CMP_WHY = 'Compară cifrele de la stânga la dreapta: întâi sutele, apoi zecile, apoi unitățile. 🔍';
  const clean = n => n.replace(/^\S+ /, ''), cap = x => x[0].toUpperCase() + x.slice(1), low = x => x[0].toLowerCase() + x.slice(1);
  [
    {id: 'cmp.squirrels', la: '🐿️ Riri', lb: '🐿️ Lili', text: (a, b) => t`Veverița Riri a strâns ${N(a, 'alune')}. Veverița Lili a strâns ${N(b, 'alune')}.`,
     ask: 'Care veveriță a strâns mai multe alune?', line: w => `${clean(w)} a strâns mai multe alune`},
    {id: 'cmp.classes', la: '📝 Clasa lui Rebe', lb: '📝 Clasa lui Matei', text: (a, b) => t`Clasa lui Rebe a scris ${N(a, 'scrisori')} pentru Moș Nicolae. Clasa lui Matei a scris ${N(b, 'scrisori')}.`,
     ask: 'Care clasă a scris mai multe scrisori?', line: w => `${low(clean(w))} a scris mai multe scrisori`},
    {id: 'cmp.steps', la: '👧 Rebe', lb: '👧 Ana', text: (a, b) => t`Până la școală, Rebe a făcut ${N(a, 'pași')}, iar Ana a făcut ${N(b, 'pași')}.`,
     ask: 'Cine a făcut mai mulți pași?', line: w => `${clean(w)} a făcut mai mulți pași`},
    {id: 'cmp.villages', la: '⛰️ Satul de sub munte', lb: '🌊 Satul de lângă râu', text: (a, b) => t`În satul de sub munte sunt ${N(a, 'copii')}, iar în satul de lângă râu sunt ${N(b, 'copii')}.`,
     ask: 'În care sat sunt mai mulți copii?', line: w => `mai mulți copii sunt în ${low(clean(w))}`},
    {id: 'cmp.fair', la: '📅 Sâmbătă', lb: '📅 Duminică', text: (a, b) => t`La târg s-au vândut sâmbătă ${N(a, 'turte dulci')}, iar duminică ${N(b, 'turte dulci')}.`,
     ask: 'În care zi s-au vândut mai multe turte dulci?', line: w => `${low(clean(w))} s-au vândut mai multe turte dulci`}
  ].forEach(c => story(7, c.id, () => {
    const a = R(102, 989), b = near(a), w = a > b ? c.la : c.lb;
    return {kind: 'compare', tag: '🔢 Numerele până la 1000', text: c.text(a, b), ask: c.ask,
      pic: {t: 'cmp', a: a, b: b, la: c.la, lb: c.lb},
      steps: [choiceStep(c.ask, [{label: c.la, ok: a > b, why: CMP_WHY}, {label: c.lb, ok: b > a, why: CMP_WHY}],
        `${Math.max(a, b)} > ${Math.min(a, b)}, deci ${c.line(w)}.`)],
      answer: cap(c.line(w)) + '.'};
  }));
  const three = () => pick(() => { const h = R(2, 8); return [h * 100 + R(0, 99), h * 100 + R(0, 99), R(h - 1, h + 1) * 100 + R(0, 99)]; },
    v => uniq(v).length === 3 && v.every(x => x >= 100 && x <= 999));
  [
    {id: 'cmp3.short-path', small: true, unit: 'm', head: ['Poteca', 'Lungimea'], names: ['🌲 prin pădure', '🧊 pe lângă lac', '⛰️ peste deal'],
     text: v => t`Spre sat sunt trei poteci: prin pădure ${N(v[0], 'm', 1)}, pe lângă lac ${N(v[1], 'm', 1)} și peste deal ${N(v[2], 'm', 1)}. Moș Nicolae alege poteca ${K('cea mai scurtă')}.`,
     ask: 'Pe unde merge Moș Nicolae?', ans: n => `Moș Nicolae merge ${n}.`},
    {id: 'cmp3.long-slope', small: false, unit: 'm', head: ['Pârtia', 'Lungimea'], names: ['🔴 roșie', '🔵 albastră', '🟢 verde'],
     text: v => t`La săniuș sunt trei pârtii: pârtia roșie are ${N(v[0], 'm', 1)}, pârtia albastră ${N(v[1], 'm', 1)} și pârtia verde ${N(v[2], 'm', 1)}. Rebe alege pârtia ${K('cea mai lungă')}.`,
     ask: 'Ce pârtie alege Rebe?', ans: n => `Rebe alege pârtia ${n}.`},
    {id: 'cmp3.cheap-sled', small: true, unit: 'lei', head: ['Sania', 'Prețul'], names: ['🪵 de lemn', '🛷 de plastic', '⭐ cu steluțe'],
     text: v => t`La târg sunt trei sănii: sania de lemn costă ${N(v[0], 'lei')}, sania de plastic ${N(v[1], 'lei')} și sania cu steluțe ${N(v[2], 'lei')}. Moș Nicolae o alege pe ${K('cea mai ieftină')}.`,
     ask: 'Ce sanie alege Moș Nicolae?', ans: n => `Moș Nicolae alege sania ${n}.`},
    {id: 'cmp3.big-village', small: false, unit: 'copii', head: ['Satul', 'Copii'], names: ['🌲 de lângă pădure', '🌊 de lângă râu', '⛰️ de sub munte'],
     text: v => t`Moș Nicolae are de vizitat trei sate: cel de lângă pădure, cu ${N(v[0], 'copii')}, cel de lângă râu, cu ${N(v[1], 'copii')}, și cel de sub munte, cu ${N(v[2], 'copii')}. Pornește întâi spre satul cu ${K('cei mai mulți copii')}.`,
     ask: 'În ce sat merge întâi Moș Nicolae?', ans: n => `Moș Nicolae merge întâi în satul ${n}.`}
  ].forEach(c => story(7, c.id, () => {
    const v = three(), best = v.indexOf((c.small ? Math.min : Math.max).apply(null, v));
    const val = x => c.unit === 'm' ? x + ' m' : c.unit === 'lei' ? lei(x) : String(x);
    return {kind: 'compare3', tag: '🔢 Numerele până la 1000', text: c.text(v), ask: c.ask,
      pic: {t: 'table', head: c.head, rows: c.names.map((n, i) => [n, val(v[i])])},
      steps: [choiceStep(c.ask, c.names.map((n, i) => ({label: n, ok: i === best,
        why: `${v[i]} nu este cel mai ${c.small ? 'mic' : 'mare'} număr. Compară întâi sutele, apoi zecile. 🔍`})),
        `${v[best]} este cel mai ${c.small ? 'mic' : 'mare'} număr.`)],
      answer: c.ans(clean(c.names[best]))};
  }));

  sized(ADD, 'b').forEach(st => story(8, st.id, () => {
    const o = pick(() => ({a: R(120, 560), b: R(110, 390)}), o => carries(o.a, o.b) <= 1 && o.a + o.b <= 999);
    return addProblem(st, o.a, o.b, 'add_1000');
  }));
  sized(SUB, 'b').forEach(st => story(9, st.id, () => {
    const o = pick(() => ({a: R(350, 980), b: R(110, 340)}), o => borrows(o.a, o.b) <= 1 && o.a - o.b >= 100);
    return subProblem(st, o.a, o.b, 'sub_1000');
  }));
  // ===================== 🦌 Capitolul 2: Lacul înghețat — cu atât mai mult, cu atât mai puțin =====================
  // „cu d mai mult” → adunăm. Poveștile primesc (a, d, b), unde b = a + d.
  const MORE = [
    {id: 'more.carrots', sz: 'm', A: 'Lia', B: 'Țup', u: 'morcovi', m: 1, f: (a, d, b) => ({
      text: t`Căprioara Lia are ${N(a, 'morcovi')}. Iepurașul Țup are ${K(`cu ${d} mai mulți`, '+')}.`, ask: 'Câți morcovi are Țup?', ans: `Țup are ${de(b, 'morcovi')}.`})},
    {id: 'more.snowballs', sz: 'm', A: 'Rebe', B: 'Moșul', u: 'bulgări', m: 1, f: (a, d, b) => ({
      text: t`Rebe a făcut ${N(a, 'bulgări de zăpadă')}. Moș Nicolae a făcut ${K(`cu ${d} mai mulți`, '+')}.`, ask: 'Câți bulgări a făcut Moș Nicolae?', ans: `Moș Nicolae a făcut ${de(b, 'bulgări de zăpadă')}.`})},
    {id: 'more.sledding', sz: 'm', A: 'Patinaj', B: 'Săniuș', u: 'copii', m: 1, f: (a, d, b) => ({
      text: t`Pe lac patinează ${N(a, 'copii')}. La săniuș sunt ${K(`cu ${d} mai mulți`, '+')} copii.`, ask: 'Câți copii sunt la săniuș?', ans: `La săniuș sunt ${de(b, 'copii')}.`})},
    {id: 'more.letters', sz: 'mb', A: 'Luni', B: 'Marți', u: 'scrisori', f: (a, d, b) => ({
      text: t`Luni, Moș Nicolae a primit ${N(a, 'scrisori')}. Marți a primit ${K(`cu ${d} mai multe`, '+')}.`, ask: 'Câte scrisori a primit marți?', ans: `Marți, Moș Nicolae a primit ${de(b, 'scrisori')}.`})},
    {id: 'more.steps', sz: 'b', A: 'Dimineața', B: 'Seara', u: 'pași', m: 1, f: (a, d, b) => ({
      text: t`Dimineața, Moș Nicolae a făcut ${N(a, 'pași')}. Seara a făcut ${K(`cu ${d} mai mulți`, '+')}.`, ask: 'Câți pași a făcut seara?', ans: `Seara, Moș Nicolae a făcut ${de(b, 'pași')}.`})},
    {id: 'more.stars', sz: 'mb', A: 'Ana', B: 'Matei', u: 'steluțe', f: (a, d, b) => ({
      text: t`Ana a decupat ${N(a, 'steluțe')} pentru brad. Matei a decupat ${K(`cu ${d} mai multe`, '+')}.`, ask: 'Câte steluțe a decupat Matei?', ans: `Matei a decupat ${de(b, 'steluțe')}.`})},
    {id: 'more.nuts', sz: 'mb', A: 'Riri', B: 'Lili', u: 'alune', f: (a, d, b) => ({
      text: t`Veverița Riri a strâns ${N(a, 'alune')}. Veverița Lili a strâns ${K(`cu ${d} mai multe`, '+')}.`, ask: 'Câte alune a strâns Lili?', ans: `Lili a strâns ${de(b, 'alune')}.`})},
    {id: 'more.gingerbread', sz: 'm', A: 'Bunica', B: 'Mama', u: 'turte dulci', f: (a, d, b) => ({
      text: t`Bunica a copt ${N(a, 'turte dulci')}. Mama a copt ${K(`cu ${d} mai multe`, '+')}.`, ask: 'Câte turte dulci a copt mama?', ans: `Mama a copt ${de(b, 'turte dulci')}.`})},
    {id: 'more.apples', sz: 'mb', A: 'Roșii', B: 'Galbene', u: 'mere', f: (a, d, b) => ({
      text: t`În livadă, bunicul a cules ${N(a, 'mere')} roșii și ${K(`cu ${d} mai multe`, '+')} mere galbene.`, ask: 'Câte mere galbene a cules bunicul?', ans: `Bunicul a cules ${de(b, 'mere')} galbene.`})},
    {id: 'more.fish', sz: 'm', A: 'Luni', B: 'Marți', u: 'pești', m: 1, f: (a, d, b) => ({
      text: t`Luni, pescarul a prins ${N(a, 'pești')}. Marți a prins ${K(`cu ${d} mai mulți`, '+')}.`, ask: 'Câți pești a prins marți?', ans: `Marți, pescarul a prins ${de(b, 'pești')}.`})},
    {id: 'more.gifts', sz: 'b', A: 'Satul mic', B: 'Satul mare', u: 'cadouri', f: (a, d, b) => ({
      text: t`În satul mic, Moș Nicolae are de dus ${N(a, 'cadouri')}. În satul mare are de dus ${K(`cu ${d} mai multe`, '+')}.`, ask: 'Câte cadouri are de dus în satul mare?', ans: `În satul mare, Moș Nicolae are de dus ${de(b, 'cadouri')}.`})},
    {id: 'more.pages', sz: 'b', A: 'Rebe', B: 'Ana', u: 'pagini', f: (a, d, b) => ({
      text: t`În vacanță, Rebe a citit ${N(a, 'pagini')}. Ana a citit ${K(`cu ${d} mai multe`, '+')}.`, ask: 'Câte pagini a citit Ana?', ans: `Ana a citit ${de(b, 'pagini')}.`})},
    {id: 'more.visitors', sz: 'b', A: 'Sâmbătă', B: 'Duminică', u: 'oameni', m: 1, f: (a, d, b) => ({
      text: t`Sâmbătă, la târg au venit ${N(a, 'oameni')}. Duminică au venit ${K(`cu ${d} mai mulți`, '+')}.`, ask: 'Câți oameni au venit duminică?', ans: `Duminică au venit la târg ${de(b, 'oameni')}.`})}
  ];
  function moreProblem(st, a, d, kind){
    const b = a + d, v = st.f(a, d, b), many = mult(st.m);
    return {kind: kind, tag: '🔵 Cu … mai mult', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: st.A, segs: [{v: a, txt: a}]}, {name: st.B, segs: [{v: a, txt: a, cls: 'ghost'}, {v: d, txt: '+' + d, cls: 'plus'}], end: '?'}]},
      steps: [opStep(v.ask, a, '+', d, st.u, {'-': `„Cu ${d} mai ${many}” înseamnă: același număr ȘI ÎNCĂ ${d}. Sunt mai ${many}, deci ADUNĂM. ➕`})],
      answer: v.ans};
  }
  // „cu d mai puțin” → scădem. Poveștile primesc (a, d, b), unde b = a − d.
  const LESS = [
    {id: 'less.skaters', sz: 'm', A: 'Patinaj', B: 'Săniuș', u: 'copii', m: 1, f: (a, d, b) => ({
      text: t`Pe lac patinează ${N(a, 'copii')}. La săniuș sunt ${K(`cu ${d} mai puțini`, '-')}.`, ask: 'Câți copii sunt la săniuș?', ans: `La săniuș sunt ${de(b, 'copii')}.`})},
    {id: 'less.nuts', sz: 'mb', A: 'Riri', B: 'Lili', u: 'alune', f: (a, d, b) => ({
      text: t`Veverița Riri are ${N(a, 'alune')}. Veverița Lili are ${K(`cu ${d} mai puține`, '-')}.`, ask: 'Câte alune are Lili?', ans: `Lili are ${de(b, 'alune')}.`})},
    {id: 'less.apples', sz: 'mb', A: 'Roșii', B: 'Galbene', u: 'mere', f: (a, d, b) => ({
      text: t`Moș Nicolae are ${N(a, 'mere')} roșii și ${K(`cu ${d} mai puține`, '-')} mere galbene.`, ask: 'Câte mere galbene are?', ans: `Moș Nicolae are ${de(b, 'mere')} galbene.`})},
    {id: 'less.candies', sz: 'mb', A: 'De mentă', B: 'De fructe', u: 'bomboane', f: (a, d, b) => ({
      text: t`Moș Nicolae are ${N(a, 'bomboane')} de mentă și ${K(`cu ${d} mai puține`, '-')} bomboane de fructe.`, ask: 'Câte bomboane de fructe are?', ans: `Moș Nicolae are ${de(b, 'bomboane')} de fructe.`})},
    {id: 'less.stars', sz: 'mb', A: 'Băieții', B: 'Fetele', u: 'steluțe', f: (a, d, b) => ({
      text: t`Băieții din sat au decupat ${N(a, 'steluțe')} pentru brad. Fetele au decupat ${K(`cu ${d} mai puține`, '-')}.`, ask: 'Câte steluțe au decupat fetele?', ans: `Fetele au decupat ${de(b, 'steluțe')}.`})},
    {id: 'less.snowballs', sz: 'm', A: 'Moșul', B: 'Rebe', u: 'bulgări', m: 1, f: (a, d, b) => ({
      text: t`Moș Nicolae a făcut ${N(a, 'bulgări de zăpadă')}. Rebe a făcut ${K(`cu ${d} mai puțini`, '-')}.`, ask: 'Câți bulgări a făcut Rebe?', ans: `Rebe a făcut ${de(b, 'bulgări de zăpadă')}.`})},
    {id: 'less.letters', sz: 'b', A: 'Luni', B: 'Marți', u: 'scrisori', f: (a, d, b) => ({
      text: t`Luni, Moș Nicolae a primit ${N(a, 'scrisori')}. Marți a primit ${K(`cu ${d} mai puține`, '-')}.`, ask: 'Câte scrisori a primit marți?', ans: `Marți, Moș Nicolae a primit ${de(b, 'scrisori')}.`})},
    {id: 'less.carrots', sz: 'm', A: 'Țup', B: 'Lia', u: 'morcovi', m: 1, f: (a, d, b) => ({
      text: t`Iepurașul Țup are ${N(a, 'morcovi')}. Căprioara Lia are ${K(`cu ${d} mai puțini`, '-')}.`, ask: 'Câți morcovi are Lia?', ans: `Lia are ${de(b, 'morcovi')}.`})},
    {id: 'less.fish', sz: 'm', A: 'Luni', B: 'Marți', u: 'pești', m: 1, f: (a, d, b) => ({
      text: t`Luni, pescarul a prins ${N(a, 'pești')}. Marți a prins ${K(`cu ${d} mai puțini`, '-')}.`, ask: 'Câți pești a prins marți?', ans: `Marți, pescarul a prins ${de(b, 'pești')}.`})},
    {id: 'less.pages', sz: 'b', A: 'Povești', B: 'Ghicitori', u: 'pagini', f: (a, d, b) => ({
      text: t`Cartea de povești are ${N(a, 'pagini')}. Cartea de ghicitori are ${K(`cu ${d} mai puține`, '-')}.`, ask: 'Câte pagini are cartea de ghicitori?', ans: `Cartea de ghicitori are ${de(b, 'pagini')}.`})},
    {id: 'less.gingerbread', sz: 'm', A: 'Bunica', B: 'Mama', u: 'turte dulci', f: (a, d, b) => ({
      text: t`Bunica a copt ${N(a, 'turte dulci')}. Mama a copt ${K(`cu ${d} mai puține`, '-')}.`, ask: 'Câte turte dulci a copt mama?', ans: `Mama a copt ${de(b, 'turte dulci')}.`})},
    {id: 'less.visitors', sz: 'b', A: 'Sâmbătă', B: 'Duminică', u: 'oameni', m: 1, f: (a, d, b) => ({
      text: t`Sâmbătă, la târg au venit ${N(a, 'oameni')}. Duminică au venit ${K(`cu ${d} mai puțini`, '-')}.`, ask: 'Câți oameni au venit duminică?', ans: `Duminică au venit la târg ${de(b, 'oameni')}.`})},
    {id: 'less.steps', sz: 'b', A: 'Dimineața', B: 'Seara', u: 'pași', m: 1, f: (a, d, b) => ({
      text: t`Dimineața, Moș Nicolae a făcut ${N(a, 'pași')}. Seara a făcut ${K(`cu ${d} mai puțini`, '-')}.`, ask: 'Câți pași a făcut seara?', ans: `Seara, Moș Nicolae a făcut ${de(b, 'pași')}.`})}
  ];
  function lessProblem(st, a, d, kind){
    const b = a - d, v = st.f(a, d, b), few = putin(st.m);
    return {kind: kind, tag: '🔵 Cu … mai puțin', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: st.A, segs: [{v: a, txt: a}]}, {name: st.B, segs: [{v: b, txt: '?'}, {v: d, txt: '−' + d, cls: 'minus'}]}]},
      steps: [opStep(v.ask, a, '-', d, st.u, {'+': `„Cu ${d} mai ${few}” înseamnă MAI ${few.toUpperCase()}: îi lipsesc ${d}. Deci SCĂDEM. ➖`})],
      answer: v.ans};
  }
  // „cu cât mai mult / mai puțin?” → scădem: numărul mare − numărul mic. (a, b) cu a > b; A e bara mai lungă.
  const DIFF = [
    {id: 'diff.squirrel-bear', sz: 'm', A: 'Veverița', B: 'Ursulețul', u: 'alune', f: (a, b, d) => ({
      text: t`Veverița are ${N(a, 'alune')}, iar ursulețul are ${N(b, 'alune')}.`,
      ask: t`${K('Cu câte', '-')} alune are veverița mai multe decât ursulețul?`, ans: `Veverița are cu ${de(d, 'alune')} mai multe decât ursulețul.`})},
    {id: 'diff.steps', sz: 'mb', A: 'Moșul', B: 'Rebe', u: 'pași', f: (a, b, d) => ({
      text: t`Moș Nicolae a făcut prin zăpadă ${N(a, 'pași')}, iar Rebe a făcut ${N(b, 'pași')}.`,
      ask: t`${K('Cu câți', '-')} pași a făcut Moș Nicolae mai mulți decât Rebe?`, ans: `Moș Nicolae a făcut cu ${de(d, 'pași')} mai mulți decât Rebe.`})},
    {id: 'diff.letters', sz: 'mb', A: 'Luni', B: 'Marți', u: 'scrisori', f: (a, b, d) => ({
      text: t`Luni, Moș Nicolae a primit ${N(a, 'scrisori')}, iar marți ${N(b, 'scrisori')}.`,
      ask: t`${K('Cu câte', '-')} scrisori a primit mai multe luni decât marți?`, ans: `Luni, Moș Nicolae a primit cu ${de(d, 'scrisori')} mai multe decât marți.`})},
    {id: 'diff.stars', sz: 'b', A: 'Bunicile', B: 'Copiii', u: 'steluțe', f: (a, b, d) => ({
      text: t`Copiii din sat au decupat ${N(b, 'steluțe')} pentru brad. Bunicile au decupat ${N(a, 'steluțe')}.`,
      ask: t`${K('Cu câte', '-')} steluțe au decupat bunicile mai multe decât copiii?`, ans: `Bunicile au decupat cu ${de(d, 'steluțe')} mai multe decât copiii.`})},
    {id: 'diff.distance', sz: 'b', A: 'Moara', B: 'Podul', u: 'm', f: (a, b, d) => ({
      text: t`De la căsuța lui Moș Nicolae până la moară sunt ${N(a, 'm', 1)}, iar până la pod sunt ${N(b, 'm', 1)}.`,
      ask: t`${K('Cu câți', '-')} metri este mai departe moara decât podul?`, ans: `Moara este mai departe decât podul cu ${d} m.`})},
    {id: 'diff.snowballs', sz: 'm', A: 'Matei', B: 'Ana', u: 'bulgări', f: (a, b, d) => ({
      text: t`Matei a făcut ${N(a, 'bulgări de zăpadă')}, iar Ana a făcut ${N(b, 'bulgări de zăpadă')}.`,
      ask: t`${K('Cu câți', '-')} bulgări a făcut Matei mai mulți decât Ana?`, ans: `Matei a făcut cu ${de(d, 'bulgări')} mai mulți decât Ana.`})},
    {id: 'diff.skaters', sz: 'm', A: 'Patinaj', B: 'Săniuș', u: 'copii', f: (a, b, d) => ({
      text: t`Pe lacul înghețat patinează ${N(a, 'copii')}, iar la săniuș sunt ${N(b, 'copii')}.`,
      ask: t`${K('Cu câți', '-')} copii sunt mai mulți la patinaj decât la săniuș?`, ans: `La patinaj sunt cu ${de(d, 'copii')} mai mulți decât la săniuș.`})},
    {id: 'diff.apples', sz: 'mb', A: 'Roșii', B: 'Galbene', u: 'mere', f: (a, b, d) => ({
      text: t`În cămară sunt ${N(a, 'mere')} roșii și ${N(b, 'mere')} galbene.`,
      ask: t`${K('Cu câte', '-')} mere roșii sunt mai multe decât merele galbene?`, ans: `Sunt cu ${de(d, 'mere')} roșii mai multe decât merele galbene.`})},
    {id: 'diff.candies', sz: 'm', A: 'Rebe', B: 'Ana', u: 'bomboane', f: (a, b, d) => ({
      text: t`Rebe are ${N(a, 'bomboane')}, iar Ana are ${N(b, 'bomboane')}.`,
      ask: t`${K('Cu câte', '-')} bomboane are Rebe mai multe decât Ana?`, ans: `Rebe are cu ${de(d, 'bomboane')} mai multe decât Ana.`})},
    {id: 'diff.pages', sz: 'b', A: 'Povești', B: 'Ghicitori', u: 'pagini', f: (a, b, d) => ({
      text: t`Cartea de povești are ${N(a, 'pagini')}, iar cartea de ghicitori are ${N(b, 'pagini')}.`,
      ask: t`${K('Cu câte', '-')} pagini are cartea de povești mai multe?`, ans: `Cartea de povești are cu ${de(d, 'pagini')} mai multe.`})},
    {id: 'diff.visitors', sz: 'b', A: 'Sâmbătă', B: 'Duminică', u: 'oameni', f: (a, b, d) => ({
      text: t`Sâmbătă, la târg au venit ${N(a, 'oameni')}, iar duminică ${N(b, 'oameni')}.`,
      ask: t`${K('Cu câți', '-')} oameni au venit mai mulți sâmbătă decât duminică?`, ans: `Sâmbătă au venit cu ${de(d, 'oameni')} mai mulți decât duminică.`})},
    {id: 'diff.cookies', sz: 'b', A: 'Brutarul', B: 'Bunica', u: 'turte dulci', f: (a, b, d) => ({
      text: t`Brutarul a copt ${N(a, 'turte dulci')}, iar bunica Ana a copt ${N(b, 'turte dulci')}.`,
      ask: t`${K('Cu câte', '-')} turte dulci a copt brutarul mai multe?`, ans: `Brutarul a copt cu ${de(d, 'turte dulci')} mai multe decât bunica Ana.`})},
    {id: 'diff.fish', sz: 'm', A: 'Luni', B: 'Marți', u: 'pești', f: (a, b, d) => ({
      text: t`Luni, pescarul a prins ${N(a, 'pești')}, iar marți ${N(b, 'pești')}.`,
      ask: t`${K('Cu câți', '-')} pești a prins mai mulți luni decât marți?`, ans: `Luni, pescarul a prins cu ${de(d, 'pești')} mai mulți decât marți.`})}
  ];
  // „cu cât mai puțin?” – aceleași idei, întrebate dinspre numărul mic
  const DLESS = [
    {id: 'dless.branches', A: 'Bradul', B: 'Brăduțul', u: 'crenguțe', f: (a, b, d) => ({
      text: t`Un brad mare are ${N(a, 'crenguțe')}, iar un brăduț are ${N(b, 'crenguțe')}.`,
      ask: t`${K('Cu câte', '-')} crenguțe are brăduțul ${K('mai puține', '-')}?`, ans: `Brăduțul are cu ${de(d, 'crenguțe')} mai puține.`})},
    {id: 'dless.jumps', A: 'Țup', B: 'Lia', u: 'sărituri', f: (a, b, d) => ({
      text: t`Iepurașul Țup a făcut în zăpadă ${N(a, 'sărituri')}. Căprioara Lia a făcut ${N(b, 'sărituri')}.`,
      ask: t`${K('Cu câte', '-')} sărituri a făcut Lia ${K('mai puține', '-')}?`, ans: `Lia a făcut cu ${de(d, 'sărituri')} mai puține.`})},
    {id: 'dless.nuts', A: 'Riri', B: 'Lili', u: 'alune', f: (a, b, d) => ({
      text: t`Veverița Riri are ${N(a, 'alune')}, iar veverița Lili are ${N(b, 'alune')}.`,
      ask: t`${K('Cu câte', '-')} alune are Lili ${K('mai puține', '-')} decât Riri?`, ans: `Lili are cu ${de(d, 'alune')} mai puține decât Riri.`})},
    {id: 'dless.snowballs', A: 'Moșul', B: 'Rebe', u: 'bulgări', f: (a, b, d) => ({
      text: t`Moș Nicolae a făcut ${N(a, 'bulgări de zăpadă')}, iar Rebe a făcut ${N(b, 'bulgări de zăpadă')}.`,
      ask: t`${K('Cu câți', '-')} bulgări a făcut Rebe ${K('mai puțini', '-')}?`, ans: `Rebe a făcut cu ${de(d, 'bulgări')} mai puțini.`})},
    {id: 'dless.skaters', A: 'Patinaj', B: 'Săniuș', u: 'copii', f: (a, b, d) => ({
      text: t`Pe lac patinează ${N(a, 'copii')}, iar la săniuș sunt ${N(b, 'copii')}.`,
      ask: t`${K('Cu câți', '-')} copii sunt ${K('mai puțini', '-')} la săniuș?`, ans: `La săniuș sunt cu ${de(d, 'copii')} mai puțini.`})},
    {id: 'dless.letters', A: 'Luni', B: 'Marți', u: 'scrisori', f: (a, b, d) => ({
      text: t`Luni, Moș Nicolae a primit ${N(a, 'scrisori')}, iar marți ${N(b, 'scrisori')}.`,
      ask: t`${K('Cu câte', '-')} scrisori a primit ${K('mai puține', '-')} marți?`, ans: `Marți, Moș Nicolae a primit cu ${de(d, 'scrisori')} mai puține.`})},
    {id: 'dless.candies', A: 'Rebe', B: 'Ana', u: 'bomboane', f: (a, b, d) => ({
      text: t`Rebe are ${N(a, 'bomboane')}, iar Ana are ${N(b, 'bomboane')}.`,
      ask: t`${K('Cu câte', '-')} bomboane are Ana ${K('mai puține', '-')} decât Rebe?`, ans: `Ana are cu ${de(d, 'bomboane')} mai puține decât Rebe.`})},
    {id: 'dless.fish', A: 'Luni', B: 'Marți', u: 'pești', f: (a, b, d) => ({
      text: t`Luni, pescarul a prins ${N(a, 'pești')}, iar marți ${N(b, 'pești')}.`,
      ask: t`${K('Cu câți', '-')} pești a prins ${K('mai puțini', '-')} marți?`, ans: `Marți, pescarul a prins cu ${de(d, 'pești')} mai puțini.`})},
    {id: 'dless.capy', A: 'Mare', B: 'Mică', u: 'portocale', f: (a, b, d) => ({
      text: t`La izvorul cald, capibara mare a mâncat ${N(a, 'portocale')}, iar capibara mică ${N(b, 'portocale')}.`,
      ask: t`${K('Cu câte', '-')} portocale a mâncat capibara mică ${K('mai puține', '-')}?`, ans: `Capibara mică a mâncat cu ${de(d, 'portocale')} mai puține.`})}
  ];
  function diffProblem(st, a, b, kind, less){
    const d = a - b, v = st.f(a, b, d);
    return {kind: kind, tag: '🔵 Cu cât?', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: st.A, segs: [{v: b, txt: b, cls: 'ghost'}, {v: d, txt: '?', cls: 'diff'}], end: a}, {name: st.B, segs: [{v: b, txt: b}], end: b}]},
      steps: [opStep(v.ask, a, '-', b, st.u, {'+': `Nu adunăm! Ca să aflăm „cu cât mai ${less ? 'puțin' : 'mult'}”, SCĂDEM: numărul mare − numărul mic. ➖`})],
      answer: v.ans};
  }

  sized(MORE, 'm').forEach(st => story(10, st.id, () => {
    const o = pick(() => ({a: R(12, 45), d: R(4, 15)}), o => o.a + o.d <= 60 && carries(o.a, o.d) <= 1);
    return moreProblem(st, o.a, o.d, 'more');
  }));
  sized(LESS, 'm').forEach(st => story(11, st.id, () => {
    const o = pick(() => ({a: R(25, 68), d: R(5, 19)}), o => o.a - o.d >= 8 && borrows(o.a, o.d) <= 1);
    return lessProblem(st, o.a, o.d, 'less');
  }));
  sized(DIFF, 'm').forEach(st => story(12, st.id, () => {
    const o = pick(() => ({a: R(30, 90), b: R(12, 60)}), o => o.a - o.b >= 6 && borrows(o.a, o.b) <= 1);
    return diffProblem(st, o.a, o.b, 'diff');
  }));
  sized(MORE, 'b').forEach(st => story(13, st.id, () => {
    const o = pick(() => ({a: R(110, 540), d: R(20, 180)}), o => o.a + o.d <= 999 && carries(o.a, o.d) <= 1);
    return moreProblem(st, o.a, o.d, 'more_1000');
  }));
  sized(LESS, 'b').forEach(st => story(14, st.id, () => {
    const o = pick(() => ({a: R(300, 900), d: R(50, 250)}), o => o.a - o.d >= 100 && borrows(o.a, o.d) <= 1);
    return lessProblem(st, o.a, o.d, 'less_1000');
  }));
  DLESS.forEach(st => story(15, st.id, () => {
    const o = pick(() => ({a: R(40, 98), b: R(15, 80)}), o => o.a - o.b >= 8 && borrows(o.a, o.b) <= 1);
    return diffProblem(st, o.a, o.b, 'diff_less', true);
  }));

  // jocuri cu numere: par sau impar (perechi), vecinii unui număr, rotunjirea la zeci
  [
    {id: 'eo.deer', e: '🦌', u: 'căprioare', one: 'căprioară', f: 1, text: n => t`Pe lacul înghețat, ${N(n, 'căprioare')} vor să patineze în perechi, ${K('câte două')}.`},
    {id: 'eo.skaters', e: '🧒', u: 'copii', one: 'copil', f: 0, text: n => t`La patinaj au venit ${N(n, 'copii')}. Vor să patineze în perechi, ${K('câte doi')}.`},
    {id: 'eo.mittens', e: '🧤', u: 'mănuși', one: 'mănușă', f: 1, text: n => t`Rebe a găsit în sertar ${N(n, 'mănuși')} la fel. Le pune în perechi, ${K('câte două')}.`}
  ].forEach(c => story(16, c.id, () => {
    const n = R(11, 29), even = n % 2 === 0, no = c.f ? 'nicio' : 'niciun', ask = `Rămâne ${c.f ? 'vreo' : 'vreun'} ${c.one} fără pereche?`;
    return {kind: 'even_odd', tag: '🔢 Numerele până la 1000', text: c.text(n), ask: ask,
      pic: {t: 'items', groups: [{e: c.e, n: n, pairs: true}]},
      steps: [choiceStep(ask, [
        {label: `Nu, ${c.f ? 'toate au' : 'toți au'} pereche`, ok: even, why: `${n} se termină în ${n % 10}, deci este număr IMPAR: ${c.f ? 'una rămâne singură' : 'unul rămâne singur'}. 🔢`},
        {label: `Da, rămâne ${c.f ? 'una singură' : 'unul singur'}`, ok: !even, why: `${n} se termină în ${n % 10}, deci este număr PAR: ${c.f ? 'toate au' : 'toți au'} pereche. 🔢`}
      ], `${n} este număr ${even ? 'PAR' : 'IMPAR'}, deci ${even ? `nu rămâne ${no} ${c.one} fără pereche` : `rămâne ${c.f ? 'o' : 'un'} ${c.one} fără pereche`}.`)],
      answer: even ? `Nu rămâne ${no} ${c.one} fără pereche: ${n} este număr par.` : `Rămâne ${c.f ? 'o' : 'un'} ${c.one} fără pereche: ${n} este număr impar.`};
  }));
  [
    {id: 'nb.house-next', up: true, text: n => t`Moș Nicolae a ajuns la casa cu numărul ${N(n)}. Bunica Ana locuiește în casa vecină, cu numărul ${K('mai mare cu 1')}.`,
     ask: 'Ce număr are casa bunicii Ana?', ans: x => `Bunica Ana locuiește la numărul ${x}.`},
    {id: 'nb.page-next', up: true, text: n => t`Rebe a citit cartea de povești până la pagina ${N(n)}. Mâine începe cu pagina următoare, ${K('mai mare cu 1')}.`,
     ask: 'Cu ce pagină începe Rebe mâine?', ans: x => `Mâine, Rebe începe cu pagina ${x}.`},
    {id: 'nb.house-prev', up: false, text: n => t`Moș Nicolae a ajuns la casa cu numărul ${N(n)}. Casa dinainte are numărul ${K('mai mic cu 1')}.`,
     ask: 'Ce număr are casa dinainte?', ans: x => `Casa dinainte are numărul ${x}.`}
  ].forEach(c => story(16, c.id, () => {
    const n = R(0, 1) ? (c.up ? R(1, 8) * 100 + C([9, 99, 19, 49]) : R(2, 9) * 100 + C([0, 10, 50, 1])) : R(102, 988), x = c.up ? n + 1 : n - 1;
    const opts = shuffle(uniq(c.up ? [n + 1, n - 1, n + 10, n + 2] : [n - 1, n + 1, n - 10, n - 2]).filter(v => v >= 100));
    return {kind: 'neighbor', tag: '🔢 Numerele până la 1000', text: c.text(n), ask: c.ask,
      pic: {t: 'eq', items: c.up ? [n, '→', '?'] : ['?', '←', n]},
      steps: [choiceStep(c.ask, opts.map(v => ({label: String(v), ok: v === x,
        why: v === (c.up ? n - 1 : n + 1) ? `${v} este vecinul ${c.up ? 'MAI MIC' : 'MAI MARE'}. Noi căutăm vecinul ${c.up ? 'mai mare' : 'mai mic'}! 🔢`
          : `Vecinul ${c.up ? 'mai mare' : 'mai mic'} este cu 1 ${c.up ? 'mai mare' : 'mai mic'} decât ${n}, nu cu ${Math.abs(v - n)}. 🔢`})),
        `Vecinul ${c.up ? 'mai mare' : 'mai mic'} al lui ${n} este ${x}.`)],
      answer: c.ans(x)};
  }));
  [
    {id: 'rd.bridge', u: 'm', text: n => t`Până la pod mai sunt ${N(n, 'm', 1)}. Moș Nicolae spune un număr rotund: ${K('rotunjește la zeci')}.`,
     ask: 'Cam câți metri mai sunt până la pod?', ans: r => `Până la pod mai sunt cam ${r} m.`},
    {id: 'rd.letters', u: '', text: n => t`Moș Nicolae a primit ${N(n, 'scrisori')}. Rebe spune un număr rotund: ${K('rotunjește la zeci')}.`,
     ask: 'Cam câte scrisori a primit Moș Nicolae?', ans: r => `Moș Nicolae a primit cam ${de(r, 'scrisori')}.`},
    {id: 'rd.steps', u: '', text: n => t`Până la moară sunt ${N(n, 'pași')}. Rebe spune un număr rotund: ${K('rotunjește la zeci')}.`,
     ask: 'Cam câți pași sunt până la moară?', ans: r => `Până la moară sunt cam ${de(r, 'pași')}.`}
  ].forEach(c => story(16, c.id, () => {
    const n = pick(() => R(121, 989), x => x % 10 !== 0), r = Math.round(n / 10) * 10;
    const opts = shuffle(uniq([r, r + 10, r - 10, r === n - n % 10 ? r + 10 : n - n % 10]));
    return {kind: 'round', tag: '🔢 Numerele până la 1000', text: c.text(n), ask: c.ask,
      pic: {t: 'eq', items: [n, '≈', '?']},
      steps: [choiceStep(c.ask, opts.map(x => ({label: 'cam ' + x + (c.u ? ' ' + c.u : ''), ok: x === r,
        why: `Uită-te la cifra unităților din ${n}: este ${n % 10}. ${n % 10 >= 5 ? 'De la 5 în sus urcăm la zecea următoare.' : 'Sub 5 rămânem la zecea de dinainte.'} 🔢`})),
        `${n} rotunjit la zeci este ${r}.`)],
      answer: c.ans(r)};
  }));

  // cu … mai mult, apoi împreună (doi pași). (a, d, b, s): b = a + d, s = a + b
  [
    {id: 'mt.cones', A: 'Rebe', B: 'Moșul', u: 'conuri', f: (a, d, b, s) => ({text: t`Rebe a strâns ${N(a, 'conuri')} de brad. Moș Nicolae a strâns ${K(`cu ${d} mai multe`, '+')}.`,
      q1: 'Câte conuri a strâns Moș Nicolae?', ask: t`Câte conuri au strâns ${K('împreună', '+')}?`, ans: `Împreună au strâns ${de(s, 'conuri')}.`})},
    {id: 'mt.nuts', A: 'Riri', B: 'Lili', u: 'alune', f: (a, d, b, s) => ({text: t`Veverița Riri a ascuns ${N(a, 'alune')}. Veverița Lili a ascuns ${K(`cu ${d} mai multe`, '+')}.`,
      q1: 'Câte alune a ascuns Lili?', ask: t`Câte alune au ascuns ${K('împreună', '+')}?`, ans: `Împreună au ascuns ${de(s, 'alune')}.`})},
    {id: 'mt.snowballs', A: 'Ana', B: 'Matei', u: 'bulgări', f: (a, d, b, s) => ({text: t`Ana a făcut ${N(a, 'bulgări de zăpadă')}. Matei a făcut ${K(`cu ${d} mai mulți`, '+')}.`,
      q1: 'Câți bulgări a făcut Matei?', ask: t`Câți bulgări au făcut ${K('împreună', '+')}?`, ans: `Împreună au făcut ${de(s, 'bulgări de zăpadă')}.`})},
    {id: 'mt.stars', A: 'Rebe', B: 'Ana', u: 'steluțe', f: (a, d, b, s) => ({text: t`Rebe a decupat ${N(a, 'steluțe')} pentru brad. Ana a decupat ${K(`cu ${d} mai multe`, '+')}.`,
      q1: 'Câte steluțe a decupat Ana?', ask: t`Câte steluțe au decupat ${K('împreună', '+')}?`, ans: `Împreună au decupat ${de(s, 'steluțe')}.`})},
    {id: 'mt.gingerbread', A: 'Bunica', B: 'Mama', u: 'turte dulci', f: (a, d, b, s) => ({text: t`Bunica a copt ${N(a, 'turte dulci')}. Mama a copt ${K(`cu ${d} mai multe`, '+')}.`,
      q1: 'Câte turte dulci a copt mama?', ask: t`Câte turte dulci au copt ${K('împreună', '+')}?`, ans: `Împreună au copt ${de(s, 'turte dulci')}.`})},
    {id: 'mt.fish', A: 'Luni', B: 'Marți', u: 'pești', f: (a, d, b, s) => ({text: t`Luni, pescarul a prins ${N(a, 'pești')}. Marți a prins ${K(`cu ${d} mai mulți`, '+')}.`,
      q1: 'Câți pești a prins marți?', ask: t`Câți pești a prins ${K('în cele două zile', '+')}?`, ans: `În cele două zile, pescarul a prins ${de(s, 'pești')}.`})},
    {id: 'mt.letters', A: 'Luni', B: 'Marți', u: 'scrisori', f: (a, d, b, s) => ({text: t`Luni, Moș Nicolae a citit ${N(a, 'scrisori')}. Marți a citit ${K(`cu ${d} mai multe`, '+')}.`,
      q1: 'Câte scrisori a citit marți?', ask: t`Câte scrisori a citit ${K('în cele două zile', '+')}?`, ans: `În cele două zile, Moș Nicolae a citit ${de(s, 'scrisori')}.`})},
    {id: 'mt.carrots', A: 'Lia', B: 'Țup', u: 'morcovi', f: (a, d, b, s) => ({text: t`Căprioara Lia a primit ${N(a, 'morcovi')}. Iepurașul Țup a primit ${K(`cu ${d} mai mulți`, '+')}.`,
      q1: 'Câți morcovi a primit Țup?', ask: t`Câți morcovi au primit ${K('împreună', '+')}?`, ans: `Împreună au primit ${de(s, 'morcovi')}.`})}
  ].forEach(st => story(17, st.id, () => {
    const o = pick(() => ({a: R(15, 40), d: R(4, 15)}), o => 2 * o.a + o.d <= 99 && carries(o.a, o.d) <= 1);
    const a = o.a, d = o.d, b = a + d, s = a + b, v = st.f(a, d, b, s);
    return {kind: 'more_total', tag: '🧩 Problemă în doi pași', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: st.A, segs: [{v: a, txt: a}]}, {name: st.B, segs: [{v: a, txt: a, cls: 'ghost'}, {v: d, txt: '+' + d, cls: 'plus'}], end: '?'}], foot: 'Împreună: ?'},
      steps: [opStep(v.q1, a, '+', d, st.u), opStep(v.ask, a, '+', b, st.u)], answer: v.ans};
  }));

  // câte au fost la început? (r = câte au rămas, g = câte au plecat)
  [
    {id: 'start.carrots', u: 'morcovi', sr: 'rămași', sg: 'dați', gave: 'dea', f: (r, g, s) => ({text: t`Moș Nicolae a dat iepurașilor ${N(g, 'morcovi')}. I-au mai rămas ${N(r, 'morcovi')}.`,
      ask: t`Câți morcovi a avut ${K('la început')}?`, ans: `La început, Moș Nicolae a avut ${de(s, 'morcovi')}.`})},
    {id: 'start.birds', u: 'vrăbiuțe', sr: 'rămase', sg: 'zburate', gave: 'zboare', f: (r, g, s) => ({text: t`De pe gardul cabanei au zburat ${N(g, 'vrăbiuțe')}. Pe gard au rămas ${N(r, 'vrăbiuțe')}.`,
      ask: t`Câte vrăbiuțe erau pe gard ${K('la început')}?`, ans: `La început, pe gard erau ${de(s, 'vrăbiuțe')}.`})},
    {id: 'start.candies', u: 'bomboane', sr: 'rămase', sg: 'date', gave: 'dea', f: (r, g, s) => ({text: t`Rebe a dat colegilor ${N(g, 'bomboane')} și i-au mai rămas ${N(r, 'bomboane')}.`,
      ask: t`Câte bomboane a avut Rebe ${K('la început')}?`, ans: `La început, Rebe a avut ${de(s, 'bomboane')}.`})},
    {id: 'start.gingerbread', u: 'turte dulci', sr: 'rămase', sg: 'date', gave: 'dea', f: (r, g, s) => ({text: t`Bunica Ana a dat vecinilor ${N(g, 'turte dulci')}. I-au mai rămas ${N(r, 'turte dulci')}.`,
      ask: t`Câte turte dulci a avut bunica ${K('la început')}?`, ans: `La început, bunica Ana a avut ${de(s, 'turte dulci')}.`})},
    {id: 'start.skaters', u: 'copii', sr: 'rămași', sg: 'plecați', gave: 'plece', f: (r, g, s) => ({text: t`De pe lacul înghețat au plecat acasă ${N(g, 'copii')}. Pe lac au rămas ${N(r, 'copii')}.`,
      ask: t`Câți copii erau pe lac ${K('la început')}?`, ans: `La început, pe lac erau ${de(s, 'copii')}.`})},
    {id: 'start.letters', u: 'scrisori', sr: 'necitite', sg: 'citite', gave: 'citească', f: (r, g, s) => ({text: t`Moș Nicolae a citit ${N(g, 'scrisori')}. Mai are de citit ${N(r, 'scrisori')}.`,
      ask: t`Câte scrisori a primit Moș Nicolae ${K('la început')}?`, ans: `La început, Moș Nicolae a primit ${de(s, 'scrisori')}.`})},
    {id: 'start.nuts', u: 'alune', sr: 'rămase', sg: 'ascunse', gave: 'ascundă', f: (r, g, s) => ({text: t`Veverița Riri a ascuns sub zăpadă ${N(g, 'alune')}. În scorbură i-au mai rămas ${N(r, 'alune')}.`,
      ask: t`Câte alune a avut Riri ${K('la început')}?`, ans: `La început, Riri a avut ${de(s, 'alune')}.`})},
    {id: 'start.gifts', u: 'cadouri', sr: 'rămase', sg: 'lăsate', gave: 'lase', f: (r, g, s) => ({text: t`Moș Nicolae a lăsat în ghetuțe ${N(g, 'cadouri')}. În sac i-au mai rămas ${N(r, 'cadouri')}.`,
      ask: t`Câte cadouri avea în sac ${K('la început')}?`, ans: `La început, Moș Nicolae avea în sac ${de(s, 'cadouri')}.`})},
    {id: 'start.capy', u: 'portocale', sr: 'rămase', sg: 'mâncate', gave: 'mănânce', f: (r, g, s) => ({text: t`La izvorul cald, capibarele au mâncat ${N(g, 'portocale')}. Pe mal au mai rămas ${N(r, 'portocale')}.`,
      ask: t`Câte portocale erau pe mal ${K('la început')}?`, ans: `La început, pe mal erau ${de(s, 'portocale')}.`})},
    {id: 'start.fish', u: 'pești', sr: 'rămași', sg: 'dați', gave: 'dea', f: (r, g, s) => ({text: t`Pescarul a dat vecinilor ${N(g, 'pești')}. I-au mai rămas ${N(r, 'pești')}.`,
      ask: t`Câți pești a prins pescarul ${K('la început')}?`, ans: `La început, pescarul a prins ${de(s, 'pești')}.`})}
  ].forEach(st => story(18, st.id, () => {
    const o = pick(() => ({r: R(20, 70), g: R(11, 35)}), o => o.r + o.g <= 99), s = o.r + o.g, v = st.f(o.r, o.g, s);
    return {kind: 'start', tag: '🔁 Câte au fost la început?', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{segs: [{v: o.r, txt: o.r, sub: st.sr}, {v: o.g, txt: o.g, sub: st.sg, cls: 'minus'}], total: '?'}]},
      steps: [opStep(v.ask, o.r, '+', o.g, st.u, {'-': `Căutăm câte erau LA ÎNCEPUT, înainte să ${st.gave}. Atunci erau MAI MULTE: cele rămase + cele plecate. ADUNĂM! ➕`})],
      answer: v.ans};
  }));

  // a dat de două ori: câte au rămas? (doi pași)
  [
    {id: 'two.candies', u: 'bomboane', f: (T, x, y, r) => ({text: t`Moș Nicolae avea ${N(T, 'bomboane')}. ${K('A dat', '-')} ${N(x, 'bomboane')} copiilor de la cabană și ${N(y, 'bomboane')} copiilor de la moară.`,
      q1: 'Câte bomboane a dat în total?', ask: t`Câte bomboane ${K('i-au rămas', '-')}?`, ans: `Lui Moș Nicolae i-au rămas ${de(r, 'bomboane')}.`})},
    {id: 'two.apples', u: 'mere', f: (T, x, y, r) => ({text: t`În sac erau ${N(T, 'mere')}. Moș Nicolae ${K('a dat', '-')} ${N(x, 'mere')} căprioarelor și ${N(y, 'mere')} unui căluț.`,
      q1: 'Câte mere a dat în total?', ask: t`Câte mere ${K('au rămas', '-')} în sac?`, ans: `În sac au rămas ${de(r, 'mere')}.`})},
    {id: 'two.gingerbread', u: 'turte dulci', f: (T, x, y, r) => ({text: t`Bunica Ana a copt ${N(T, 'turte dulci')}. ${K('A dat', '-')} ${N(x, 'turte dulci')} colindătorilor și ${N(y, 'turte dulci')} vecinilor.`,
      q1: 'Câte turte dulci a dat în total?', ask: t`Câte turte dulci ${K('i-au rămas', '-')}?`, ans: `Bunicii Ana i-au rămas ${de(r, 'turte dulci')}.`})},
    {id: 'two.capy', u: 'portocale', f: (T, x, y, r) => ({text: t`La izvorul cald erau ${N(T, 'portocale')}. Capibarele ${K('au mâncat', '-')} ${N(x, 'portocale')} dimineața și ${N(y, 'portocale')} seara.`,
      q1: 'Câte portocale au mâncat în total?', ask: t`Câte portocale ${K('au mai rămas', '-')}?`, ans: `Au mai rămas ${de(r, 'portocale')}.`})},
    {id: 'two.letters', u: 'scrisori', f: (T, x, y, r) => ({text: t`Moș Nicolae avea de citit ${N(T, 'scrisori')}. A citit ${N(x, 'scrisori')} luni și ${N(y, 'scrisori')} marți.`,
      q1: 'Câte scrisori a citit în total?', ask: t`Câte scrisori ${K('mai are', '-')} de citit?`, ans: `Moș Nicolae mai are de citit ${de(r, 'scrisori')}.`})},
    {id: 'two.nuts', u: 'alune', f: (T, x, y, r) => ({text: t`Veverița Riri avea ${N(T, 'alune')}. ${K('A mâncat', '-')} ${N(x, 'alune')} și ${K('a dat', '-')} ${N(y, 'alune')} veveriței Lili.`,
      q1: 'Câte alune a mâncat și a dat, în total?', ask: t`Câte alune ${K('i-au rămas', '-')} lui Riri?`, ans: `Lui Riri i-au rămas ${de(r, 'alune')}.`})},
    {id: 'two.fish', u: 'pești', f: (T, x, y, r) => ({text: t`Pescarul a prins ${N(T, 'pești')}. ${K('A dat', '-')} ${N(x, 'pești')} vecinilor și ${N(y, 'pești')} bunicii Ana.`,
      q1: 'Câți pești a dat în total?', ask: t`Câți pești ${K('i-au rămas', '-')}?`, ans: `Pescarului i-au rămas ${de(r, 'pești')}.`})},
    {id: 'two.gifts', u: 'cadouri', f: (T, x, y, r) => ({text: t`În sac erau ${N(T, 'cadouri')}. Moș Nicolae ${K('a lăsat', '-')} ${N(x, 'cadouri')} în satul de lângă pod și ${N(y, 'cadouri')} la cabană.`,
      q1: 'Câte cadouri a lăsat în total?', ask: t`Câte cadouri ${K('au rămas', '-')} în sac?`, ans: `În sac au rămas ${de(r, 'cadouri')}.`})}
  ].forEach(st => story(19, st.id, () => {
    const o = pick(() => ({T: R(60, 99), x: R(11, 30), y: R(10, 25)}), o => o.x + o.y <= o.T - 8 && carries(o.x, o.y) <= 1);
    const g = o.x + o.y, r = o.T - g, v = st.f(o.T, o.x, o.y, r);
    return {kind: 'two_sub', tag: '🧩 Problemă în doi pași', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{segs: [{v: o.x, txt: o.x, cls: 'minus'}, {v: o.y, txt: o.y, cls: 'minus'}, {v: r, txt: '?'}], total: o.T}]},
      steps: [opStep(v.q1, o.x, '+', o.y, st.u), opStep(v.ask, o.T, '-', g, st.u)], answer: v.ans};
  }));

  // ===================== 🌉 Capitolul 3: Podul și moara — bani, măsuri și timp =====================
  // magazine: cine cumpără, unde și ce lucruri găsește acolo
  const SHOPS = [
    {id: 'fair', place: 'La târgul de lângă pod', who: 'Moș Nicolae', goods: [{e: '🍪', n: 'o turtă dulce'}, {e: '🔔', n: 'un clopoțel'}, {e: '🧣', n: 'un fular'}, {e: '🧤', n: 'o pereche de mănuși'}]},
    {id: 'books', place: 'La librărie', who: 'Rebe', goods: [{e: '📚', n: 'o carte de povești'}, {e: '✏️', n: 'o cutie cu creioane colorate'}, {e: '📒', n: 'un caiet de desen'}, {e: '🧩', n: 'un puzzle'}]},
    {id: 'bakery', place: 'La brutărie', who: 'bunica Ana', goods: [{e: '🍞', n: 'un cozonac'}, {e: '🥐', n: 'o tavă cu cornulețe'}, {e: '🎂', n: 'un tort mic'}, {e: '🥨', n: 'o pungă cu covrigi'}]},
    {id: 'toys', place: 'La magazinul de jucării', who: 'Matei', goods: [{e: '🚗', n: 'o mașinuță'}, {e: '⚽', n: 'o minge'}, {e: '🪁', n: 'un zmeu'}, {e: '🤖', n: 'un robot de jucărie'}]},
    {id: 'market', place: 'La piață', who: 'morarul', goods: [{e: '🪣', n: 'o găleată'}, {e: '🧺', n: 'un coș de nuiele'}, {e: '🏮', n: 'un felinar'}, {e: '🧤', n: 'o pereche de mănuși groase'}]},
    {id: 'sweets', place: 'La cofetărie', who: 'Ana', goods: [{e: '🍰', n: 'o prăjitură'}, {e: '🍫', n: 'o ciocolată mare'}, {e: '🍭', n: 'o acadea uriașă'}, {e: '🍬', n: 'o cutie cu bomboane'}]},
    {id: 'xmas', place: 'La târgul de iarnă', who: 'Rebe', goods: [{e: '🧸', n: 'o capibara de pluș'}, {e: '🎄', n: 'un glob de Crăciun'}, {e: '🧶', n: 'o căciulă cu moț'}, {e: '⭐', n: 'o steluță aurie'}]},
    {id: 'lights', place: 'La magazinul satului', who: 'Tudor', goods: [{e: '🌲', n: 'un brăduț în ghiveci'}, {e: '💡', n: 'o instalație cu beculețe'}, {e: '✨', n: 'o ghirlandă'}, {e: '🕯️', n: 'o lumânare'}]}
  ];
  SHOPS.forEach(sh => story(20, 'chg.' + sh.id, () => { // restul la plată
    const note = C([50, 100]), price = pick(() => R(note === 50 ? 12 : 25, note - 6), p => p % 10 !== 0), r = note - price, g = C(sh.goods);
    return {kind: 'change', tag: '💰 Bani',
      text: t`${sh.place}, ${sh.who} cumpără ${g.n} ${g.e} care costă ${N(price, 'lei')}. Plătește cu o bancnotă de ${N(note, 'lei')}.`,
      ask: t`Cât ${K('rest', '-')} primește?`,
      pic: {t: 'money', notes: [note], items: [{e: g.e, p: price}]},
      steps: [opStep('Cât rest primește?', note, '-', price, 'lei', {'+': 'Restul este mai mic decât bancnota! RESTUL = banii dați − prețul, deci SCĂDEM. ➖'})],
      answer: `${cap(sh.who)} primește rest ${lei(r)}.`};
  }));
  SHOPS.forEach(sh => story(21, 'enough.' + sh.id, () => { // îi ajung banii?
    const enough = R(0, 1) === 0, money = enough ? C([50, 60, 80, 100]) : C([50, 60, 80]); // cu 100 de lei, două lucruri de sub 100 ajung mereu
    const o = pick(() => ({p1: R(11, 49), p2: R(9, 39)}), o => {
      const s = o.p1 + o.p2;
      return s <= 99 && carries(o.p1, o.p2) <= 1 && (enough ? s <= money && s >= money - 25 : s > money && s <= money + 25);
    });
    const s = o.p1 + o.p2, gg = shuffle(sh.goods.slice()), g1 = gg[0], g2 = gg[1];
    const ok = s <= money, sign = s < money ? '<' : s === money ? '=' : '>';
    return {kind: 'enough', tag: '💰 Bani',
      text: t`${sh.place}, ${sh.who} are ${N(money, 'lei')}. Vrea să cumpere ${g1.n} ${g1.e} cu ${N(o.p1, 'lei')} și ${g2.n} ${g2.e} cu ${N(o.p2, 'lei')}.`,
      ask: t`${K('Îi ajung banii')}?`,
      pic: {t: 'money', wallet: money, items: [{e: g1.e, p: o.p1}, {e: g2.e, p: o.p2}]},
      steps: [
        opStep('Cât costă cele două lucruri?', o.p1, '+', o.p2, 'lei'),
        choiceStep('Îi ajung banii?', [
          {label: '✅ Da', ok: ok, why: `Totul costă ${lei(s)}, dar ${sh.who} are doar ${lei(money)}: ${s} > ${money}. 💰`},
          {label: '❌ Nu', ok: !ok, why: `${cap(sh.who)} are ${lei(money)}, iar totul costă ${lei(s)}: ${s} ${sign} ${money}, deci îi ajung! 💰`}
        ], `${ok ? 'Da' : 'Nu'}, pentru că ${lei(s)} ${sign} ${lei(money)}.`)
      ],
      answer: ok ? `Da, îi ajung banii: totul costă ${lei(s)}, iar ${sh.who} are ${lei(money)}.` : `Nu, nu îi ajung banii: totul costă ${lei(s)}, iar ${sh.who} are doar ${lei(money)}.`};
  }));

  // o operație cu unități de măsură; fiecare poveste are numerele ei
  function measure(pos, kind, list){
    list.forEach(v => story(pos, v.id, () => {
      const o = pick(v.gen, v.ok), r = v.op === '+' ? o.a + o.b : o.a - o.b, tx = v.text(o.a, o.b);
      return {kind: kind, tag: '⚖️ Măsurăm', text: tx.text, ask: tx.ask,
        pic: v.op === '+' ? barsAdd(o.a, o.b) : barsSub(o.a, o.b),
        steps: [opStep(tx.ask, o.a, v.op, o.b, v.unit)], answer: tx.ans(r)};
    }));
  }
  const addG = (a1, a2, b1, b2, max) => ({op: '+', gen: () => ({a: R(a1, a2), b: R(b1, b2)}), ok: o => o.a + o.b <= max && carries(o.a, o.b) <= 1});
  const subG = (a1, a2, b1, b2, min) => ({op: '-', gen: () => ({a: R(a1, a2), b: R(b1, b2)}), ok: o => o.a - o.b >= min && borrows(o.a, o.b) <= 1});
  measure(22, 'kg', [
    Object.assign({id: 'kg.flour', unit: 'kg', text: (a, b) => ({text: t`Morarul avea ${N(a, 'kg', 1)} de făină. A dat brutarului din sat ${N(b, 'kg', 1)}.`,
      ask: t`Câte kilograme de făină ${K('i-au rămas', '-')}?`, ans: r => `Morarului i-au rămas ${r} kg de făină.`})}, subG(35, 95, 12, 40, 10)),
    Object.assign({id: 'kg.sacks', unit: 'kg', text: (a, b) => ({text: t`Moș Nicolae cară un sac cu mere de ${N(a, 'kg', 1)} și un sac cu nuci de ${N(b, 'kg', 1)}.`,
      ask: t`Câte kilograme cară ${K('în total', '+')}?`, ans: r => `Moș Nicolae cară în total ${r} kg.`})}, addG(8, 30, 6, 25, 50)),
    Object.assign({id: 'kg.sugar', unit: 'kg', text: (a, b) => ({text: t`Bunica Ana avea ${N(a, 'kg', 1)} de zahăr. A folosit ${N(b, 'kg', 1)} pentru cozonaci.`,
      ask: t`Câte kilograme de zahăr ${K('i-au rămas', '-')}?`, ans: r => `Bunicii Ana i-au rămas ${r} kg de zahăr.`})}, subG(20, 45, 6, 18, 5)),
    Object.assign({id: 'kg.cellar', unit: 'kg', text: (a, b) => ({text: t`În pivniță erau ${N(a, 'kg', 1)} de mere. Bunicul ${K('a mai adus', '+')} ${N(b, 'kg', 1)}.`,
      ask: 'Câte kilograme de mere sunt acum în pivniță?', ans: r => `Acum în pivniță sunt ${r} kg de mere.`})}, addG(20, 60, 10, 35, 90)),
    Object.assign({id: 'kg.potatoes', unit: 'kg', text: (a, b) => ({text: t`Bunicul avea ${N(a, 'kg', 1)} de cartofi. ${K('A vândut', '-')} la târg ${N(b, 'kg', 1)}.`,
      ask: 'Câte kilograme de cartofi i-au rămas?', ans: r => `Bunicului i-au rămas ${r} kg de cartofi.`})}, subG(40, 95, 15, 40, 10)),
    Object.assign({id: 'kg.sack-gifts', unit: 'kg', text: (a, b) => ({text: t`Sacul lui Moș Nicolae cântărește ${N(a, 'kg', 1)}. Moș Nicolae ${K('mai pune', '+')} în el daruri de ${N(b, 'kg', 1)}.`,
      ask: 'Câte kilograme cântărește acum sacul?', ans: r => `Acum sacul cântărește ${r} kg.`})}, addG(10, 35, 5, 20, 50)),
    Object.assign({id: 'kg.hay', unit: 'kg', text: (a, b) => ({text: t`În căpiță erau ${N(a, 'kg', 1)} de fân. Calul alb ${K('a mâncat', '-')} ${N(b, 'kg', 1)}.`,
      ask: 'Câte kilograme de fân au rămas în căpiță?', ans: r => `În căpiță au rămas ${r} kg de fân.`})}, subG(50, 98, 12, 35, 15)),
    Object.assign({id: 'kg.oranges', unit: 'kg', text: (a, b) => ({text: t`Moș Nicolae a cumpărat ${N(a, 'kg', 1)} de portocale și ${N(b, 'kg', 1)} de mandarine.`,
      ask: t`Câte kilograme de fructe a cumpărat ${K('în total', '+')}?`, ans: r => `Moș Nicolae a cumpărat în total ${r} kg de fructe.`})}, addG(12, 40, 8, 30, 70))
  ]);
  measure(23, 'litri', [
    Object.assign({id: 'l.milk', unit: 'l', text: (a, b) => ({text: t`Bunica a pus în cazan ${N(a, 'l', 1)} de lapte pentru cozonaci, apoi ${K('încă', '+')} ${N(b, 'l', 1)}.`,
      ask: 'Câți litri de lapte sunt acum în cazan?', ans: r => `În cazan sunt acum ${r} l de lapte.`})}, addG(6, 30, 5, 25, 50)),
    Object.assign({id: 'l.barrel', unit: 'l', text: (a, b) => ({text: t`Într-un butoi de lângă moară erau ${N(a, 'l', 1)} de apă. Morarul ${K('a folosit', '-')} ${N(b, 'l', 1)}.`,
      ask: 'Câți litri de apă au rămas în butoi?', ans: r => `În butoi au rămas ${r} l de apă.`})}, subG(50, 100, 15, 45, 10)),
    Object.assign({id: 'l.tea', unit: 'l', text: (a, b) => ({text: t`Bunica a făcut ${N(a, 'l', 1)} de ceai pentru colindători, apoi ${K('încă', '+')} ${N(b, 'l', 1)}.`,
      ask: t`Câți litri de ceai a făcut ${K('în total', '+')}?`, ans: r => `Bunica a făcut în total ${r} l de ceai.`})}, addG(5, 20, 4, 15, 30)),
    Object.assign({id: 'l.juice', unit: 'l', text: (a, b) => ({text: t`Pentru serbare, părinții au adus ${N(a, 'l', 1)} de suc. Copiii ${K('au băut', '-')} ${N(b, 'l', 1)}.`,
      ask: 'Câți litri de suc au rămas?', ans: r => `Au rămas ${r} l de suc.`})}, subG(20, 40, 8, 19, 4)),
    Object.assign({id: 'l.cow', unit: 'l', text: (a, b) => ({text: t`Văcuța bunicii a dat dimineața ${N(a, 'l', 1)} de lapte și seara ${N(b, 'l', 1)}.`,
      ask: t`Câți litri de lapte a dat ${K('în total', '+')}?`, ans: r => `Văcuța a dat în total ${r} l de lapte.`})}, addG(8, 16, 6, 14, 30)),
    Object.assign({id: 'l.trough', unit: 'l', text: (a, b) => ({text: t`În jgheabul de lângă grajd erau ${N(a, 'l', 1)} de apă. Calul alb ${K('a băut', '-')} ${N(b, 'l', 1)}.`,
      ask: 'Câți litri de apă au rămas în jgheab?', ans: r => `În jgheab au rămas ${r} l de apă.`})}, subG(40, 90, 12, 30, 10)),
    Object.assign({id: 'l.soup', unit: 'l', text: (a, b) => ({text: t`La cantina școlii s-au gătit ${N(a, 'l', 1)} de supă și ${N(b, 'l', 1)} de ciorbă.`,
      ask: t`Câți litri de mâncare s-au gătit ${K('în total', '+')}?`, ans: r => `S-au gătit în total ${r} l de mâncare.`})}, addG(15, 40, 10, 35, 70)),
    Object.assign({id: 'l.cocoa', unit: 'l', text: (a, b) => ({text: t`Mama a pregătit ${N(a, 'l', 1)} de cacao. Rebe și prietenii ei ${K('au băut', '-')} ${N(b, 'l', 1)}.`,
      ask: 'Câți litri de cacao au mai rămas?', ans: r => `Au mai rămas ${r} l de cacao.`})}, subG(12, 30, 5, 11, 4))
  ]);
  measure(24, 'lungimi', [
    Object.assign({id: 'len.bridge', unit: 'm', text: (a, b) => ({text: t`Podul de lemn are ${N(a, 'm', 1)}. Moș Nicolae a mers deja ${N(b, 'm', 1)} pe pod.`,
      ask: t`Câți metri ${K('mai are', '-')} până la capătul podului?`, ans: r => `Moș Nicolae mai are ${r} m până la capătul podului.`})}, subG(30, 90, 11, 60, 8)),
    Object.assign({id: 'len.scarf', unit: 'cm', text: (a, b) => ({text: t`Fularul lui Rebe are ${N(a, 'cm', 1)}. Fularul lui Moș Nicolae este ${K(`cu ${b} cm mai lung`, '+')}.`,
      ask: 'Ce lungime are fularul lui Moș Nicolae?', ans: r => `Fularul lui Moș Nicolae are ${r} cm.`})}, addG(45, 80, 12, 30, 110)),
    Object.assign({id: 'len.rope', unit: 'm', text: (a, b) => ({text: t`Frânghia fântânii are ${N(a, 'm', 1)}. Bunicul ${K('a tăiat', '-')} din ea ${N(b, 'm', 1)} pentru sania lui Rebe.`,
      ask: 'Câți metri are acum frânghia?', ans: r => `Acum frânghia are ${r} m.`})}, subG(20, 60, 4, 15, 8)),
    Object.assign({id: 'len.garland', unit: 'm', text: (a, b) => ({text: t`Ghirlanda din bradul din piață are ${N(a, 'm', 1)}. Copiii îi ${K('mai leagă', '+')} ${N(b, 'm', 1)}.`,
      ask: 'Ce lungime are acum ghirlanda?', ans: r => `Acum ghirlanda are ${r} m.`})}, addG(12, 40, 6, 20, 60)),
    Object.assign({id: 'len.slope', unit: 'm', text: (a, b) => ({text: t`Pârtia de săniuș are ${N(a, 'm', 1)}. Rebe a coborât deja ${N(b, 'm', 1)}.`,
      ask: t`Câți metri ${K('mai are', '-')} de coborât?`, ans: r => `Rebe mai are de coborât ${r} m.`})}, subG(40, 95, 12, 38, 10)),
    Object.assign({id: 'len.fence', unit: 'm', text: (a, b) => ({text: t`Gardul bunicii are ${N(a, 'm', 1)}. Bunicul ${K('mai face', '+')} ${N(b, 'm', 1)} de gard.`,
      ask: 'Ce lungime va avea gardul?', ans: r => `Gardul va avea ${r} m.`})}, addG(20, 60, 8, 30, 90)),
    Object.assign({id: 'len.ribbon', unit: 'cm', text: (a, b) => ({text: t`Panglica roșie are ${N(a, 'cm', 1)}. Rebe ${K('a tăiat', '-')} ${N(b, 'cm', 1)} pentru un cadou.`,
      ask: 'Câți centimetri au rămas din panglică?', ans: r => `Din panglică au rămas ${r} cm.`})}, subG(50, 99, 15, 40, 10)),
    Object.assign({id: 'len.snowman', unit: 'cm', text: (a, b) => ({text: t`Omul de zăpadă al lui Rebe are ${N(a, 'cm', 1)}. Omul de zăpadă al lui Matei este ${K(`cu ${b} cm mai înalt`, '+')}.`,
      ask: 'Cât de înalt este omul de zăpadă al lui Matei?', ans: r => `Omul de zăpadă al lui Matei are ${r} cm.`})}, addG(60, 90, 8, 30, 120))
  ]);

  // ceasul: când ajunge (adunăm orele), când a plecat (scădem orele), o jumătate de oră
  [
    {id: 'clk.mill', back: false, h: [1, 9], text: (h, d) => t`Moș Nicolae pleacă de la moară la ${K('ora ' + h)}. Merge ${N(d, 'ore')} până la dealul cu sănii.`, ask: 'La ce oră ajunge?', ans: x => `Moș Nicolae ajunge la ora ${x}.`},
    {id: 'clk.school', back: false, h: [7, 9], text: (h, d) => t`Rebe începe școala la ${K('ora ' + h)}. Stă la școală ${N(d, 'ore')}.`, ask: 'La ce oră se termină școala?', ans: x => `Școala se termină la ora ${x}.`},
    {id: 'clk.cozonac', back: false, h: [1, 8], text: (h, d) => t`Bunica Ana începe să facă cozonaci la ${K('ora ' + h)}. Lucrează ${N(d, 'ore')}.`, ask: 'La ce oră termină bunica?', ans: x => `Bunica termină la ora ${x}.`},
    {id: 'clk.carols', back: false, h: [5, 8], text: (h, d) => t`Colindătorii pornesc la ${K('ora ' + h)} seara. Colindă ${N(d, 'ore')}.`, ask: 'La ce oră termină colindatul?', ans: x => `Colindătorii termină la ora ${x}.`},
    {id: 'clk.hill-back', back: true, h: [4, 12], text: (e, d) => t`Moș Nicolae a ajuns la dealul cu sănii la ${K('ora ' + e)}. A mers pe drum ${N(d, 'ore')}.`, ask: 'La ce oră a plecat?', ans: x => `Moș Nicolae a plecat la ora ${x}.`},
    {id: 'clk.sled-back', back: true, h: [4, 7], text: (e, d) => t`Copiii s-au întors de la săniuș la ${K('ora ' + e)}. Au stat pe deal ${N(d, 'ore')}.`, ask: 'La ce oră au plecat copiii la săniuș?', ans: x => `Copiii au plecat la săniuș la ora ${x}.`},
    {id: 'clk.train-back', back: true, h: [5, 12], text: (e, d) => t`Trenul cu care vine bunica a ajuns în sat la ${K('ora ' + e)}. Drumul a durat ${N(d, 'ore')}.`, ask: 'La ce oră a plecat trenul?', ans: x => `Trenul a plecat la ora ${x}.`}
  ].forEach(c => story(25, c.id, () => {
    const d = R(2, 3), s = c.back ? R(Math.max(c.h[0], d + 1), c.h[1]) : R(c.h[0], Math.min(c.h[1], 12 - d)), x = c.back ? s - d : s + d;
    return {kind: c.back ? 'clock_back' : 'clock', tag: '🕒 Timpul', text: c.text(s, d), ask: c.ask,
      pic: {t: 'clock', h: s, m: 0},
      steps: [opStep(c.ask, s, c.back ? '-' : '+', d, '',
        c.back ? {'+': 'A plecat ÎNAINTE, deci mai devreme: ora e mai mică. SCĂDEM orele. ➖'} : {'-': 'Se termină DUPĂ, deci mai târziu: ora e mai mare. ADUNĂM orele. ➕'})],
      answer: c.ans(x)};
  }));
  [
    {id: 'clk.half-bridge', text: h => t`Moș Nicolae pleacă de pe pod la ${K('ora ' + h)}. Până la moară merge ${K('o jumătate de oră')}.`, ask: 'La ce oră ajunge la moară?', ans: x => `Moș Nicolae ajunge la moară la ${x}.`},
    {id: 'clk.half-skate', text: h => t`Rebe începe să patineze la ${K('ora ' + h)}. Patinează ${K('o jumătate de oră')}.`, ask: 'La ce oră se oprește din patinat?', ans: x => `Rebe se oprește din patinat la ${x}.`}
  ].forEach(c => story(25, c.id, () => {
    const h = R(1, 10), opts = shuffle([h + ' și jumătate', h + ' și un sfert', (h + 1) + ' fix', (h + 1) + ' și jumătate']);
    return {kind: 'clock_half', tag: '🕒 Timpul', text: c.text(h), ask: c.ask, pic: {t: 'clock', h: h, m: 0},
      steps: [choiceStep(c.ask, opts.map(o => ({label: 'ora ' + o, ok: o === h + ' și jumătate',
        why: 'O jumătate de oră înseamnă 30 de minute: acul mare face o jumătate de cerc, de la 12 până la 6. 🕒'})),
        `Ora ${h} + o jumătate de oră = ${h} și jumătate (${h}:30).`)],
      answer: c.ans(`${h} și jumătate`)};
  }));

  // zilele săptămânii: peste câteva zile, sau câte zile au trecut
  const D = ['luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică'];
  [
    {id: 'days.mos', text: (d, k) => t`Azi este ${K(d)}. Moș Nicolae îi promite lui Rebe că vine din nou ${K('peste ' + k + ' zile')}.`, ask: 'În ce zi vine din nou Moș Nicolae?', ans: x => `Moș Nicolae vine din nou ${x}.`},
    {id: 'days.party', text: (d, k) => t`Azi este ${K(d)}. Serbarea de iarnă a clasei lui Rebe este ${K('peste ' + k + ' zile')}.`, ask: 'În ce zi este serbarea?', ans: x => `Serbarea este ${x}.`},
    {id: 'days.grandma', text: (d, k) => t`Azi este ${K(d)}. Rebe merge la bunica Ana ${K('peste ' + k + ' zile')}.`, ask: 'În ce zi merge Rebe la bunica?', ans: x => `Rebe merge la bunica ${x}.`},
    {id: 'days.fair', text: (d, k) => t`Azi este ${K(d)}. Târgul de iarnă se deschide ${K('peste ' + k + ' zile')}.`, ask: 'În ce zi se deschide târgul?', ans: x => `Târgul se deschide ${x}.`},
    {id: 'days.capy', text: (d, k) => t`Azi este ${K(d)}. Capibarele vin la izvorul cald ${K('peste ' + k + ' zile')}.`, ask: 'În ce zi vin capibarele?', ans: x => `Capibarele vin ${x}.`}
  ].forEach(c => story(26, c.id, () => {
    const i = R(0, 6), k = R(2, 4), x = D[(i + k) % 7];
    const opts = shuffle(uniq([x, D[(i + k + 1) % 7], D[(i + k + 6) % 7], D[i]]));
    return {kind: 'days', tag: '📅 Zilele săptămânii', text: c.text(D[i], k), ask: c.ask, pic: {t: 'week', today: i},
      steps: [choiceStep(c.ask, opts.map(d => ({label: d, ok: d === x,
        why: `Pornește de la ${D[i]} și numără ${k} zile înainte, pe rând: ${D[(i + 1) % 7]}, ${D[(i + 2) % 7]}… 📅`})),
        `Peste ${k} zile de ${D[i]} este ${x}.`)],
      answer: c.ans(x)};
  }));
  [
    {id: 'weeks.bubu', who: 'Bubu', two: t`Ursulețul Bubu doarme iarna. A dormit deja ${K('2 săptămâni')}.`, one: e => t`Ursulețul Bubu doarme iarna. A dormit deja ${K('o săptămână')} și încă ${N(e, 'zile')}.`,
     ask: 'Câte zile a dormit Bubu?', ans: n => `Bubu a dormit ${de(n, 'zile')}.`},
    {id: 'weeks.holiday', who: 'vacanța', two: t`Vacanța de iarnă a lui Rebe ține ${K('2 săptămâni')}.`, one: e => t`Vacanța de iarnă a lui Rebe ține ${K('o săptămână')} și încă ${N(e, 'zile')}.`,
     ask: 'Câte zile ține vacanța?', ans: n => `Vacanța ține ${de(n, 'zile')}.`},
    {id: 'weeks.capy', who: 'capibarele', two: t`Capibarele stau la izvorul cald ${K('2 săptămâni')}.`, one: e => t`Capibarele stau la izvorul cald ${K('o săptămână')} și încă ${N(e, 'zile')}.`,
     ask: 'Câte zile stau capibarele la izvor?', ans: n => `Capibarele stau la izvor ${de(n, 'zile')}.`}
  ].forEach(c => story(26, c.id, () => {
    const e = R(0, 1) === 0 ? 7 : R(2, 6), two = e === 7;
    return {kind: 'weeks', tag: '📅 Zilele săptămânii', text: (two ? c.two : c.one(e)).concat(t` O săptămână are ${N(7, 'zile')}.`), ask: c.ask,
      pic: {t: 'week', today: -1},
      steps: [opStep(c.ask, 7, '+', e, 'zile', {'-': 'Zilele se adună: o săptămână are 7 zile, apoi mai trec câteva. ADUNĂM. ➕'})],
      answer: c.ans(7 + e)};
  }));

  // proba: verificăm un calcul cu operația inversă
  [
    {id: 'pb.miller', sub: true, who: 'morarului', text: (x) => t`Morarul a socotit câți saci de făină mai are: ${K(x)}. Moș Nicolae îl ajută să ${K('facă proba')}.`, ok: 'Morarul a socotit corect!'},
    {id: 'pb.letters', sub: false, who: 'lui Rebe', text: (x) => t`Rebe a socotit câte scrisori a primit Moș Nicolae: ${K(x)}. Acum vrea să ${K('facă proba')}.`, ok: 'Rebe a socotit corect!'},
    {id: 'pb.baker', sub: true, who: 'brutarului', text: (x) => t`Brutarul a socotit câte turte dulci mai are de vândut: ${K(x)}. Acum vrea să ${K('facă proba')}.`, ok: 'Brutarul a socotit corect!'},
    {id: 'pb.steps', sub: false, who: 'lui Matei', text: (x) => t`Matei a socotit câți pași a făcut până la școală și înapoi: ${K(x)}. Acum vrea să ${K('facă proba')}.`, ok: 'Matei a socotit corect!'},
    {id: 'pb.read', sub: true, who: 'lui Moș Nicolae', text: (x) => t`Moș Nicolae a socotit câte scrisori mai are de citit: ${K(x)}. Rebe îl ajută să ${K('facă proba')}.`, ok: 'Moș Nicolae a socotit corect!'},
    {id: 'pb.visitors', sub: false, who: 'Anei', text: (x) => t`Ana a socotit câți oameni au venit la târg în două zile: ${K(x)}. Acum vrea să ${K('facă proba')}.`, ok: 'Ana a socotit corect!'},
    {id: 'pb.pages', sub: true, who: 'lui Rebe', text: (x) => t`Rebe a socotit câte pagini mai are de citit: ${K(x)}. Acum vrea să ${K('facă proba')}.`, ok: 'Rebe a socotit corect!'},
    {id: 'pb.stars', sub: false, who: 'bunicii', text: (x) => t`Bunica a socotit câte steluțe au decupat copiii: ${K(x)}. Acum vrea să ${K('facă proba')}.`, ok: 'Bunica a socotit corect!'}
  ].forEach(c => story(27, c.id, () => {
    const ask = `Este corect calculul ${c.who}?`;
    if(c.sub){
      const o = pick(() => ({a: R(250, 980), b: R(110, 240)}), o => borrows(o.a, o.b) <= 1 && o.a - o.b >= 100), a = o.a, b = o.b, d = a - b;
      return {kind: 'proba_sub', tag: '🔍 Proba', text: c.text(`${a} − ${b} = ${d}`), ask: ask,
        pic: {t: 'eq', items: [{v: a, l: 'descăzut'}, '−', {v: b, l: 'scăzător'}, '=', {v: d, l: 'diferență'}]},
        steps: [
          choiceStep('Cum facem proba scăderii?', shuffle([
            {label: `${d} + ${b}`, ok: true},
            {label: `${a} + ${b}`, ok: false, why: `La proba scăderii adunăm DIFERENȚA (${d}) cu SCĂZĂTORUL (${b}), nu descăzutul. 🔍`},
            {label: `${d} − ${b}`, ok: false, why: 'Proba scăderii se face prin ADUNARE: diferența + scăzătorul. 🔍'}
          ])),
          calcStep('Calculăm proba:', d, '+', b, '')
        ],
        answer: `Proba iese: ${d} + ${b} = ${a}. ${c.ok}`};
    }
    const o = pick(() => ({a: R(120, 560), b: R(110, 390)}), o => carries(o.a, o.b) <= 1 && o.a + o.b <= 999), a = o.a, b = o.b, s = a + b;
    return {kind: 'proba_add', tag: '🔍 Proba', text: c.text(`${a} + ${b} = ${s}`), ask: ask,
      pic: {t: 'eq', items: [{v: a, l: 'termen'}, '+', {v: b, l: 'termen'}, '=', {v: s, l: 'sumă'}]},
      steps: [
        choiceStep('Cum facem proba adunării?', shuffle([
          {label: `${s} − ${b}`, ok: true},
          {label: `${s} + ${b}`, ok: false, why: `La proba adunării SCĂDEM din sumă (${s}) un termen (${b}). 🔍`},
          {label: `${a} − ${b}`, ok: false, why: `Pornim de la SUMĂ (${s}) și scădem un termen. 🔍`}
        ])),
        calcStep('Calculăm proba:', s, '-', b, '')
      ],
      answer: `Proba iese: ${s} − ${b} = ${a}. ${c.ok}`};
  }));

  // date dintr-un tabel (luni, marți, miercuri): adunăm două zile sau aflăm cu cât e mai mult
  [
    {id: 'letters', row: '✉️ Scrisori', u: 'scrisori', intro: 'În tabel scrie câte scrisori a primit Moș Nicolae în fiecare zi.',
     sum: 'Câte scrisori a primit luni și marți', diff: ['Cu câte', ' scrisori a primit mai multe miercuri decât luni?'], ansS: n => `Luni și marți, Moș Nicolae a primit ${de(n, 'scrisori')}.`, ansD: n => `Miercuri, Moș Nicolae a primit cu ${de(n, 'scrisori')} mai multe decât luni.`},
    {id: 'visitors', row: '🧑 Oameni', u: 'oameni', intro: 'În tabel scrie câți oameni au venit la târg în fiecare zi.',
     sum: 'Câți oameni au venit luni și marți', diff: ['Cu câți', ' oameni au venit mai mulți miercuri decât luni?'], ansS: n => `Luni și marți au venit ${de(n, 'oameni')}.`, ansD: n => `Miercuri au venit cu ${de(n, 'oameni')} mai mulți decât luni.`},
    {id: 'cookies', row: '🍪 Turte dulci', u: 'turte dulci', intro: 'În tabel scrie câte turte dulci a vândut brutarul în fiecare zi.',
     sum: 'Câte turte dulci a vândut luni și marți', diff: ['Cu câte', ' turte dulci a vândut mai multe miercuri decât luni?'], ansS: n => `Luni și marți, brutarul a vândut ${de(n, 'turte dulci')}.`, ansD: n => `Miercuri, brutarul a vândut cu ${de(n, 'turte dulci')} mai multe decât luni.`},
    {id: 'globes', row: '🎄 Globulețe', u: 'globulețe', intro: 'În tabel scrie câte globulețe s-au vândut la târg în fiecare zi.',
     sum: 'Câte globulețe s-au vândut luni și marți', diff: ['Cu câte', ' globulețe s-au vândut mai multe miercuri decât luni?'], ansS: n => `Luni și marți s-au vândut ${de(n, 'globulețe')}.`, ansD: n => `Miercuri s-au vândut cu ${de(n, 'globulețe')} mai multe decât luni.`}
  ].forEach(c => [true, false].forEach(sum => story(28, 'tb.' + c.id + (sum ? '-sum' : '-diff'), () => {
    const v = pick(() => [R(105, 380), R(105, 380), R(105, 380)], v => uniq(v).length === 3 && carries(v[0], v[1]) <= 1 && v[2] - v[0] >= 20 && borrows(v[2], v[0]) <= 1);
    const pic = {t: 'table', head: ['', 'Luni', 'Marți', 'Miercuri'], rows: [[c.row, v[0], v[1], v[2]]]};
    if(sum){
      const ask = t`${c.sum}, ${K('împreună', '+')}?`;
      return {kind: 'table_sum', tag: '📊 Tabel', text: [c.intro], ask: ask, pic: pic,
        steps: [opStep(ask, v[0], '+', v[1], c.u)], answer: c.ansS(v[0] + v[1])};
    }
    const ask = t`${K(c.diff[0], '-')}${c.diff[1]}`;
    return {kind: 'table_diff', tag: '📊 Tabel', text: [c.intro], ask: ask, pic: pic,
      steps: [opStep(ask, v[2], '-', v[0], c.u, {'+': 'Nu adunăm! Ca să aflăm „cu cât mai mult”, SCĂDEM: numărul mare − numărul mic. ➖'})], answer: c.ansD(v[2] - v[0])};
  })));

  SHOPS.forEach(sh => story(29, 'shop.' + sh.id, () => { // cumpărături și rest (doi pași)
    const o = pick(() => ({p1: R(21, 55), p2: R(11, 35)}), o => o.p1 + o.p2 <= 90 && carries(o.p1, o.p2) <= 1 && (o.p1 + o.p2) % 10 !== 0);
    const s = o.p1 + o.p2, r = 100 - s, gg = shuffle(sh.goods.slice()), g1 = gg[0], g2 = gg[1];
    return {kind: 'shop_change', tag: '🧩 Problemă în doi pași',
      text: t`${sh.place}, ${sh.who} cumpără ${g1.n} ${g1.e} cu ${N(o.p1, 'lei')} și ${g2.n} ${g2.e} cu ${N(o.p2, 'lei')}. Plătește cu o bancnotă de ${N(100, 'lei')}.`,
      ask: t`Cât ${K('rest', '-')} primește?`,
      pic: {t: 'money', notes: [100], items: [{e: g1.e, p: o.p1}, {e: g2.e, p: o.p2}]},
      steps: [opStep('Cât costă cele două lucruri?', o.p1, '+', o.p2, 'lei'), opStep('Cât rest primește?', 100, '-', s, 'lei')],
      answer: `${cap(sh.who)} primește rest ${lei(r)}.`};
  }));

  // ===================== 🛷 Capitolul 4: Dealul cu sănii — înmulțim grupe egale =====================
  const MULOPS = ['+', '*'];
  const mulWhy = (k, n, what) => ({'+': `Avem ${k} grupe la fel, cu câte ${n} ${what}: ${rep(n, k)}. Mai scurt: ${k} × ${n}. ÎNMULȚIM! ✖️`});
  [ // grupe egale: k grupe cu câte n
    {id: 'gr.sleds', box: '🛷', e: '🧒', u: 'copii', text: (k, n) => t`Pe dealul cu sănii sunt ${N(k, 'sănii')}. Pe fiecare sanie stau ${K('câte ' + n, '*')} copii.`, ask: 'Câți copii sunt pe sănii?', ans: r => `Pe sănii sunt ${de(r, 'copii')}.`},
    {id: 'gr.baskets', box: '🧺', e: '🍎', u: 'mere', text: (k, n) => t`Moș Nicolae are ${N(k, 'coșulețe')}. În fiecare coșuleț sunt ${K('câte ' + n, '*')} mere.`, ask: 'Câte mere sunt în coșulețe?', ans: r => `În coșulețe sunt ${de(r, 'mere')}.`},
    {id: 'gr.plates', box: '🍽️', e: '🍪', u: 'biscuiți', text: (k, n) => t`Pe masă sunt ${N(k, 'farfurii')}. Pe fiecare farfurie sunt ${K('câte ' + n, '*')} biscuiți.`, ask: 'Câți biscuiți sunt pe farfurii?', ans: r => `Pe farfurii sunt ${de(r, 'biscuiți')}.`},
    {id: 'gr.boxes', box: '📦', e: '🍬', u: 'bomboane', text: (k, n) => t`Moș Nicolae are ${N(k, 'cutii')}. În fiecare cutie sunt ${K('câte ' + n, '*')} bomboane.`, ask: 'Câte bomboane sunt în cutii?', ans: r => `În cutii sunt ${de(r, 'bomboane')}.`},
    {id: 'gr.branches', box: '🌿', e: '🔴', u: 'globulețe', text: (k, n) => t`Rebe a ales ${N(k, 'crenguțe')} de brad. Pe fiecare crenguță agață ${K('câte ' + n, '*')} globulețe.`, ask: 'Câte globulețe agață Rebe?', ans: r => `Rebe agață ${de(r, 'globulețe')}.`},
    {id: 'gr.windows', box: '🪟', e: '🕯️', u: 'lumânări', text: (k, n) => t`Casa bunicii are ${N(k, 'ferestre')}. La fiecare fereastră ard ${K('câte ' + n, '*')} lumânări.`, ask: 'Câte lumânări ard la ferestre?', ans: r => `La ferestre ard ${de(r, 'lumânări')}.`},
    {id: 'gr.benches', box: '🪑', e: '🧒', u: 'copii', text: (k, n) => t`La serbare sunt ${N(k, 'bănci')}. Pe fiecare bancă stau ${K('câte ' + n, '*')} copii.`, ask: 'Câți copii stau pe bănci?', ans: r => `Pe bănci stau ${de(r, 'copii')}.`},
    {id: 'gr.bags', box: '🛍️', e: '🌰', u: 'nuci', text: (k, n) => t`Veverița Riri are ${N(k, 'pungi')}. În fiecare pungă sunt ${K('câte ' + n, '*')} nuci.`, ask: 'Câte nuci are Riri în pungi?', ans: r => `Riri are în pungi ${de(r, 'nuci')}.`},
    {id: 'gr.boots', box: '👢', e: '🍬', u: 'bomboane', text: (k, n) => t`Moș Nicolae umple ${N(k, 'ghetuțe')}. În fiecare ghetuță pune ${K('câte ' + n, '*')} bomboane.`, ask: 'Câte bomboane pune în ghetuțe?', ans: r => `Moș Nicolae pune în ghetuțe ${de(r, 'bomboane')}.`},
    {id: 'gr.capy', box: '♨️', e: '🍊', u: 'portocale', text: (k, n) => t`La izvorul cald fac baie ${N(k, 'capibare')}. Lângă fiecare capibară sunt ${K('câte ' + n, '*')} portocale.`, ask: 'Câte portocale sunt lângă capibare?', ans: r => `Lângă capibare sunt ${de(r, 'portocale')}.`}
  ].forEach(c => story(30, c.id, () => {
    const k = R(3, 5), n = R(2, 5);
    return {kind: 'groups', tag: '✖️ Grupe egale', text: c.text(k, n), ask: c.ask, pic: {t: 'groups', k: k, n: n, e: c.e, box: c.box},
      steps: [opStep(c.ask, k, '*', n, c.u, mulWhy(k, n, c.u), MULOPS)], answer: c.ans(k * n)};
  }));
  [ // perechi: câte 2
    {id: 'pair.boots', box: '🧒', e: '👢', u: 'ghetuțe', text: k => t`În sat sunt ${N(k, 'copii')}. Fiecare copil a pus la fereastră ${K('câte 2', '*')} ghetuțe.`, ask: 'Câte ghetuțe trebuie să umple Moș Nicolae?', ans: r => `Moș Nicolae trebuie să umple ${de(r, 'ghetuțe')}.`},
    {id: 'pair.mittens', box: '🧒', e: '🧤', u: 'mănuși', text: k => t`La săniuș au venit ${N(k, 'copii')}. Fiecare copil poartă ${K('câte 2', '*')} mănuși.`, ask: 'Câte mănuși poartă copiii?', ans: r => `Copiii poartă ${de(r, 'mănuși')}.`},
    {id: 'pair.skates', box: '🧒', e: '⛸️', u: 'patine', text: k => t`Pe lacul înghețat patinează ${N(k, 'copii')}. Fiecare copil are ${K('câte 2', '*')} patine.`, ask: 'Câte patine sunt pe gheață?', ans: r => `Pe gheață sunt ${de(r, 'patine')}.`},
    {id: 'pair.ears', box: '♨️', e: '👂', u: 'urechi', text: k => t`La izvorul cald fac baie ${N(k, 'capibare')}. Fiecare capibară are ${K('câte 2', '*')} urechi mici.`, ask: 'Câte urechi au capibarele?', ans: r => `Capibarele au ${de(r, 'urechi')}.`},
    {id: 'pair.skis', box: '🧒', e: '🎿', u: 'schiuri', text: k => t`La munte au plecat ${N(k, 'copii')}. Fiecare copil are ${K('câte 2', '*')} schiuri.`, ask: 'Câte schiuri au copiii?', ans: r => `Copiii au ${de(r, 'schiuri')}.`},
    {id: 'pair.candles', box: '🪟', e: '🕯️', u: 'lumânări', text: k => t`Casa lui Rebe are ${N(k, 'ferestre')}. La fiecare fereastră sunt ${K('câte 2', '*')} lumânări.`, ask: 'Câte lumânări sunt la ferestre?', ans: r => `La ferestre sunt ${de(r, 'lumânări')}.`},
    {id: 'pair.sleds', box: '🛷', e: '🧒', u: 'copii', text: k => t`Pe deal sunt ${N(k, 'sănii')}. Pe fiecare sanie stau ${K('câte 2', '*')} copii.`, ask: 'Câți copii sunt pe sănii?', ans: r => `Pe sănii sunt ${de(r, 'copii')}.`},
    {id: 'pair.socks', box: '📦', e: '🧦', u: 'șosete', text: k => t`Rebe are în sertar ${N(k, 'perechi')} de șosete de iarnă. O pereche are ${K('câte 2', '*')} șosete.`, ask: 'Câte șosete are Rebe?', ans: r => `Rebe are ${de(r, 'șosete')}.`}
  ].forEach(c => story(31, c.id, () => {
    const k = R(4, 9);
    return {kind: 'pairs', tag: '✖️ Grupe egale', text: c.text(k), ask: c.ask, pic: {t: 'groups', k: k, n: 2, e: c.e, box: c.box},
      steps: [opStep(c.ask, k, '*', 2, c.u, mulWhy(k, 2, c.u), MULOPS)], answer: c.ans(k * 2)};
  }));
  [ // dublul
    {id: 'dbl.carrots', A: 'Țup', B: 'Lia', u: 'morcovi', text: n => t`Iepurașul Țup are ${N(n, 'morcovi')}. Căprioara Lia are ${K('dublul', '*')} acestui număr.`, ask: 'Câți morcovi are Lia?', ans: r => `Lia are ${de(r, 'morcovi')}.`},
    {id: 'dbl.snowballs', A: 'Rebe', B: 'Moșul', u: 'bulgări', text: n => t`Rebe a făcut ${N(n, 'bulgări de zăpadă')}. Moș Nicolae a făcut ${K('dublul', '*')} acestui număr.`, ask: 'Câți bulgări a făcut Moș Nicolae?', ans: r => `Moș Nicolae a făcut ${de(r, 'bulgări de zăpadă')}.`},
    {id: 'dbl.stars', A: 'Ana', B: 'Matei', u: 'steluțe', text: n => t`Ana a decupat ${N(n, 'steluțe')}. Matei a decupat ${K('dublul', '*')} acestui număr.`, ask: 'Câte steluțe a decupat Matei?', ans: r => `Matei a decupat ${de(r, 'steluțe')}.`},
    {id: 'dbl.cookies', A: 'Rebe', B: 'Bunica', u: 'turte dulci', text: n => t`Rebe a ornat ${N(n, 'turte dulci')}. Bunica a ornat ${K('dublul', '*')} acestui număr.`, ask: 'Câte turte dulci a ornat bunica?', ans: r => `Bunica a ornat ${de(r, 'turte dulci')}.`},
    {id: 'dbl.fish', A: 'Luni', B: 'Marți', u: 'pești', text: n => t`Luni, pescarul a prins ${N(n, 'pești')}. Marți a prins ${K('dublul', '*')} acestui număr.`, ask: 'Câți pești a prins marți?', ans: r => `Marți, pescarul a prins ${de(r, 'pești')}.`},
    {id: 'dbl.nuts', A: 'Lili', B: 'Riri', u: 'alune', text: n => t`Veverița Lili are ${N(n, 'alune')}. Veverița Riri are ${K('dublul', '*')} acestui număr.`, ask: 'Câte alune are Riri?', ans: r => `Riri are ${de(r, 'alune')}.`},
    {id: 'dbl.lines', A: 'Rebe', B: 'Ana', u: 'rânduri', text: n => t`Rebe i-a scris lui Moș Nicolae ${N(n, 'rânduri')}. Ana i-a scris ${K('dublul', '*')} acestui număr.`, ask: 'Câte rânduri a scris Ana?', ans: r => `Ana a scris ${de(r, 'rânduri')}.`},
    {id: 'dbl.capy', A: 'Mica', B: 'Marea', u: 'portocale', text: n => t`Capibara mică a mâncat ${N(n, 'portocale')}. Capibara mare a mâncat ${K('dublul', '*')} acestui număr.`, ask: 'Câte portocale a mâncat capibara mare?', ans: r => `Capibara mare a mâncat ${de(r, 'portocale')}.`}
  ].forEach(c => story(32, c.id, () => {
    const n = R(3, 10);
    return {kind: 'double', tag: '✖️ Dublul', text: c.text(n), ask: c.ask,
      pic: {t: 'bars', rows: [{name: c.A, segs: [{v: n, txt: n}]}, {name: c.B, segs: [{v: n, txt: n}, {v: n, txt: n}], end: '?'}]},
      steps: [opStep(c.ask, 2, '*', n, c.u, {'+': `Dublul nu înseamnă „plus 2”, ci „de 2 ori”: ${n} + ${n} = 2 × ${n}. ÎNMULȚIM! ✖️`}, MULOPS)],
      answer: c.ans(2 * n)};
  }));
  [ // de k ori mai mult
    {id: 'tm.snowmen', A: 'Rebe', B: 'Copiii', u: 'oameni', m: 1, text: (b, k, w) => t`Rebe a făcut ${N(b, 'oameni de zăpadă')}. Copiii din sat au făcut ${w}.`, ask: 'Câți oameni de zăpadă au făcut copiii?', ans: r => `Copiii au făcut ${de(r, 'oameni de zăpadă')}.`},
    {id: 'tm.stars', A: 'Lia', B: 'Țup', u: 'steluțe', text: (b, k, w) => t`Căprioara Lia a găsit ${N(b, 'steluțe')} căzute din cer. Iepurașul Țup a găsit ${w}.`, ask: 'Câte steluțe a găsit Țup?', ans: r => `Țup a găsit ${de(r, 'steluțe')}.`},
    {id: 'tm.cookies', A: 'Rebe', B: 'Bunica', u: 'turte dulci', text: (b, k, w) => t`Rebe a copt ${N(b, 'turte dulci')}. Bunica a copt ${w}.`, ask: 'Câte turte dulci a copt bunica?', ans: r => `Bunica a copt ${de(r, 'turte dulci')}.`},
    {id: 'tm.fish', A: 'Luni', B: 'Marți', u: 'pești', m: 1, text: (b, k, w) => t`Luni, pescarul a prins ${N(b, 'pești')}. Marți a prins ${w}.`, ask: 'Câți pești a prins marți?', ans: r => `Marți, pescarul a prins ${de(r, 'pești')}.`},
    {id: 'tm.nuts', A: 'Lili', B: 'Riri', u: 'alune', text: (b, k, w) => t`Veverița Lili a ascuns ${N(b, 'alune')}. Veverița Riri a ascuns ${w}.`, ask: 'Câte alune a ascuns Riri?', ans: r => `Riri a ascuns ${de(r, 'alune')}.`},
    {id: 'tm.capy', A: 'Mica', B: 'Marea', u: 'portocale', text: (b, k, w) => t`Capibara mică a mâncat ${N(b, 'portocale')}. Capibara mare a mâncat ${w}.`, ask: 'Câte portocale a mâncat capibara mare?', ans: r => `Capibara mare a mâncat ${de(r, 'portocale')}.`},
    {id: 'tm.letters', A: 'Rebe', B: 'Colegii', u: 'scrisori', text: (b, k, w) => t`Rebe a scris ${N(b, 'scrisori')} pentru Moș Nicolae. Colegii ei au scris ${w}.`, ask: 'Câte scrisori au scris colegii?', ans: r => `Colegii lui Rebe au scris ${de(r, 'scrisori')}.`},
    {id: 'tm.carrots', A: 'Lia', B: 'Țup', u: 'morcovi', m: 1, text: (b, k, w) => t`Căprioara Lia a mâncat ${N(b, 'morcovi')}. Iepurașul Țup a mâncat ${w}.`, ask: 'Câți morcovi a mâncat Țup?', ans: r => `Țup a mâncat ${de(r, 'morcovi')}.`}
  ].forEach(c => story(33, c.id, () => {
    const o = pick(() => ({b: R(2, 9), k: R(3, 5)}), o => o.b * o.k <= 45), b = o.b, k = o.k;
    return {kind: 'times_more', tag: '✖️ De … ori mai mult', text: c.text(b, k, K(`de ${k} ori mai ${mult(c.m)}`, '*')), ask: c.ask,
      pic: {t: 'bars', rows: [{name: c.A, segs: [{v: b, txt: b}]}, {name: c.B, segs: Array.from({length: k}, () => ({v: b, txt: b})), end: '?'}]},
      steps: [opStep(c.ask, k, '*', b, c.u, {'+': `„De ${k} ori mai mult” înseamnă de ${k} ori câte ${b}: ÎNMULȚIM! Nu adunăm ${k}. ✖️`}, MULOPS)],
      answer: c.ans(b * k)};
  }));
  [ // picioarele animalelor
    ['legs.deer', '🦌', 'căprioare', 'căprioară', 'Căprioarele', 4, 'În zăpadă se joacă'],
    ['legs.bunnies', '🐰', 'iepurași', 'iepuraș', 'Iepurașii', 4, 'Pe pajiștea albă țopăie'],
    ['legs.horses', '🐴', 'căluți', 'căluț', 'Căluții', 4, 'Lângă sanie stau'],
    ['legs.capy', '♨️', 'capibare', 'capibară', 'Capibarele', 4, 'La izvorul cald fac baie'],
    ['legs.foxes', '🦊', 'vulpițe', 'vulpiță', 'Vulpițele', 4, 'Pe câmpul cu căpițe aleargă'],
    ['legs.kittens', '🐱', 'pisicuțe', 'pisicuță', 'Pisicuțele', 4, 'Lângă soba bunicii dorm'],
    ['legs.sparrows', '🐦', 'vrăbiuțe', 'vrăbiuță', 'Vrăbiuțele', 2, 'Pe gardul cabanei stau'],
    ['legs.owls', '🦉', 'bufnițe', 'bufniță', 'Bufnițele', 2, 'Pe o creangă stau'],
    ['legs.ducks', '🦆', 'rățuște', 'rățușcă', 'Rățuștele', 2, 'Pe malul râului se plimbă'],
    ['legs.hens', '🐔', 'găini', 'găină', 'Găinile', 2, 'În curtea bunicii ciugulesc']
  ].forEach(a => story(34, a[0], () => {
    const legs = a[5], k = legs === 4 ? R(3, 9) : R(4, 9);
    return {kind: 'legs', tag: '✖️ Grupe egale', text: t`${a[6]} ${N(k, a[2])}. Fiecare ${a[3]} are ${K(legs + ' picioare', '*')}.`,
      ask: 'Câte picioare au în total?', pic: {t: 'groups', k: k, e: a[1], label: legs + ' 🦶'},
      steps: [opStep('Câte picioare au în total?', k, '*', legs, 'picioare', mulWhy(k, legs, 'picioare'), MULOPS)],
      answer: `${a[4]} au în total ${de(k * legs, 'picioare')}.`};
  }));
  [ // preț × bucăți
    ['price.gingerbread', '🍪', 'turte dulci', 'O turtă dulce', 'Moș Nicolae'], ['price.lollipops', '🍭', 'acadele', 'O acadea', 'Rebe'],
    ['price.bells', '🔔', 'clopoței', 'Un clopoțel', 'bunica Ana'], ['price.globes', '🔴', 'globulețe', 'Un globuleț', 'Matei'],
    ['price.candles', '🕯️', 'lumânări', 'O lumânare', 'mama'], ['price.cards', '💌', 'felicitări', 'O felicitare', 'Ana'],
    ['price.pencils', '✏️', 'creioane colorate', 'Un creion colorat', 'învățătoarea'], ['price.oranges', '🍊', 'portocale', 'O portocală', 'Moș Nicolae']
  ].forEach(a => story(35, a[0], () => {
    const p = R(2, 10), q = R(2, 9);
    return {kind: 'price', tag: '💰 Bani și înmulțire', text: t`${a[3]} costă ${N(p, 'lei')}. ${cap(a[4])} cumpără ${N(q, a[2])}.`,
      ask: 'Câți lei plătește?', pic: {t: 'groups', k: q, e: a[1], label: p + ' lei'},
      steps: [opStep('Câți lei plătește?', q, '*', p, 'lei', {'+': `Fiecare bucată costă ${p} lei. ${q} bucăți: de ${q} ori câte ${p} lei. ÎNMULȚIM! ✖️`}, MULOPS)],
      answer: `${cap(a[4])} plătește ${lei(q * p)}.`};
  }));
  [ // înmulțim, apoi adunăm
    {id: 'ma.baskets', box: '🧺', e: '🍎', u: 'mere', text: (k, n, x) => t`Moș Nicolae are ${N(k, 'coșulețe')} cu ${K('câte ' + n, '*')} mere și ${K('încă', '+')} ${N(x, 'mere')} în sac.`, q1: 'Câte mere sunt în coșulețe?', ask: 'Câte mere are în total?', ans: r => `Moș Nicolae are în total ${de(r, 'mere')}.`},
    {id: 'ma.boxes', box: '📦', e: '🍬', u: 'bomboane', text: (k, n, x) => t`Rebe are ${N(k, 'cutii')} cu ${K('câte ' + n, '*')} bomboane și ${K('încă', '+')} ${N(x, 'bomboane')} în buzunar.`, q1: 'Câte bomboane sunt în cutii?', ask: 'Câte bomboane are Rebe în total?', ans: r => `Rebe are în total ${de(r, 'bomboane')}.`},
    {id: 'ma.sleds', box: '🛷', e: '🧒', u: 'copii', text: (k, n, x) => t`Pe deal sunt ${N(k, 'sănii')} cu ${K('câte ' + n, '*')} copii și ${K('încă', '+')} ${N(x, 'copii')} care fac un om de zăpadă.`, q1: 'Câți copii sunt pe sănii?', ask: 'Câți copii sunt pe deal în total?', ans: r => `Pe deal sunt în total ${de(r, 'copii')}.`},
    {id: 'ma.plates', box: '🍽️', e: '🍪', u: 'biscuiți', text: (k, n, x) => t`Pe masă sunt ${N(k, 'farfurii')} cu ${K('câte ' + n, '*')} biscuiți și ${K('încă', '+')} ${N(x, 'biscuiți')} într-un borcan.`, q1: 'Câți biscuiți sunt pe farfurii?', ask: 'Câți biscuiți sunt în total?', ans: r => `Sunt în total ${de(r, 'biscuiți')}.`},
    {id: 'ma.shelves', box: '📚', e: '📕', u: 'cărți', text: (k, n, x) => t`În clasa lui Rebe sunt ${N(k, 'rafturi')} cu ${K('câte ' + n, '*')} cărți și ${K('încă', '+')} ${N(x, 'cărți')} pe catedră.`, q1: 'Câte cărți sunt pe rafturi?', ask: 'Câte cărți sunt în total?', ans: r => `În clasă sunt în total ${de(r, 'cărți')}.`},
    {id: 'ma.bags', box: '🛍️', e: '🌰', u: 'nuci', text: (k, n, x) => t`Veverița Riri are ${N(k, 'pungi')} cu ${K('câte ' + n, '*')} nuci și ${K('încă', '+')} ${N(x, 'nuci')} în scorbură.`, q1: 'Câte nuci sunt în pungi?', ask: 'Câte nuci are Riri în total?', ans: r => `Riri are în total ${de(r, 'nuci')}.`},
    {id: 'ma.windows', box: '🪟', e: '🕯️', u: 'lumânări', text: (k, n, x) => t`Casa bunicii are ${N(k, 'ferestre')} cu ${K('câte ' + n, '*')} lumânări și ${K('încă', '+')} ${N(x, 'lumânări')} pe masă.`, q1: 'Câte lumânări sunt la ferestre?', ask: 'Câte lumânări sunt în total?', ans: r => `Sunt în total ${de(r, 'lumânări')}.`},
    {id: 'ma.branches', box: '🌿', e: '🔴', u: 'globulețe', text: (k, n, x) => t`Pe brad sunt ${N(k, 'crenguțe')} cu ${K('câte ' + n, '*')} globulețe și ${K('încă', '+')} ${N(x, 'globulețe')} în vârf.`, q1: 'Câte globulețe sunt pe crenguțe?', ask: 'Câte globulețe sunt pe brad în total?', ans: r => `Pe brad sunt în total ${de(r, 'globulețe')}.`}
  ].forEach(c => story(36, c.id, () => {
    const o = pick(() => ({k: R(3, 6), n: R(4, 9), x: R(3, 9)}), o => o.k * o.n <= 54), P1 = o.k * o.n;
    return {kind: 'mul_add', tag: '🧩 Problemă în doi pași', text: c.text(o.k, o.n, o.x), ask: c.ask,
      pic: {t: 'groups', k: o.k, n: o.n, e: c.e, box: c.box, extra: o.x},
      steps: [opStep(c.q1, o.k, '*', o.n, c.u, mulWhy(o.k, o.n, c.u), MULOPS), opStep(c.ask, P1, '+', o.x, c.u)],
      answer: c.ans(P1 + o.x)};
  }));
  [ // înmulțim, apoi scădem
    {id: 'ms.sleds', box: '🛷', e: '🧒', u: 'copii', text: (k, n, w) => t`Pe deal erau ${N(k, 'sănii')} cu ${K('câte ' + n, '*')} copii. Apoi ${N(w, 'copii')} ${K('au plecat', '-')} acasă.`, q1: 'Câți copii erau pe sănii?', ask: 'Câți copii au rămas pe deal?', ans: r => `Pe deal au rămas ${de(r, 'copii')}.`},
    {id: 'ms.boxes', box: '📦', e: '🍬', u: 'bomboane', text: (k, n, w) => t`Moș Nicolae avea ${N(k, 'cutii')} cu ${K('câte ' + n, '*')} bomboane. ${K('A dat', '-')} copiilor ${N(w, 'bomboane')}.`, q1: 'Câte bomboane erau în cutii?', ask: 'Câte bomboane i-au rămas?', ans: r => `Lui Moș Nicolae i-au rămas ${de(r, 'bomboane')}.`},
    {id: 'ms.baskets', box: '🧺', e: '🍎', u: 'mere', text: (k, n, w) => t`În pivniță erau ${N(k, 'coșulețe')} cu ${K('câte ' + n, '*')} mere. Căprioarele ${K('au mâncat', '-')} ${N(w, 'mere')}.`, q1: 'Câte mere erau în coșulețe?', ask: 'Câte mere au rămas?', ans: r => `Au rămas ${de(r, 'mere')}.`},
    {id: 'ms.plates', box: '🍽️', e: '🍪', u: 'biscuiți', text: (k, n, w) => t`Pe masă erau ${N(k, 'farfurii')} cu ${K('câte ' + n, '*')} biscuiți. Rebe și colegii ei ${K('au mâncat', '-')} ${N(w, 'biscuiți')}.`, q1: 'Câți biscuiți erau pe farfurii?', ask: 'Câți biscuiți au rămas?', ans: r => `Au rămas ${de(r, 'biscuiți')}.`},
    {id: 'ms.bags', box: '🛍️', e: '🌰', u: 'nuci', text: (k, n, w) => t`Veverița Riri avea ${N(k, 'pungi')} cu ${K('câte ' + n, '*')} nuci. ${K('A mâncat', '-')} ${N(w, 'nuci')}.`, q1: 'Câte nuci erau în pungi?', ask: 'Câte nuci i-au rămas lui Riri?', ans: r => `Lui Riri i-au rămas ${de(r, 'nuci')}.`},
    {id: 'ms.benches', box: '🪑', e: '🧒', u: 'copii', text: (k, n, w) => t`La serbare erau ${N(k, 'bănci')} cu ${K('câte ' + n, '*')} copii. Apoi ${N(w, 'copii')} ${K('au urcat', '-')} pe scenă.`, q1: 'Câți copii erau pe bănci?', ask: 'Câți copii au rămas pe bănci?', ans: r => `Pe bănci au rămas ${de(r, 'copii')}.`},
    {id: 'ms.shelves', box: '📚', e: '📕', u: 'cărți', text: (k, n, w) => t`În bibliotecă erau ${N(k, 'rafturi')} cu ${K('câte ' + n, '*')} cărți. Copiii ${K('au împrumutat', '-')} ${N(w, 'cărți')}.`, q1: 'Câte cărți erau pe rafturi?', ask: 'Câte cărți au rămas pe rafturi?', ans: r => `Pe rafturi au rămas ${de(r, 'cărți')}.`},
    {id: 'ms.capy', box: '♨️', e: '🍊', u: 'portocale', text: (k, n, w) => t`La izvorul cald erau ${N(k, 'coșuri')} cu ${K('câte ' + n, '*')} portocale. Capibarele ${K('au mâncat', '-')} ${N(w, 'portocale')}.`, q1: 'Câte portocale erau în coșuri?', ask: 'Câte portocale au rămas?', ans: r => `Au rămas ${de(r, 'portocale')}.`}
  ].forEach(c => story(37, c.id, () => {
    const o = pick(() => ({k: R(3, 6), n: R(3, 8), w: R(3, 15)}), o => o.k * o.n <= 48 && o.k * o.n - o.w >= 5), P1 = o.k * o.n;
    return {kind: 'mul_sub', tag: '🧩 Problemă în doi pași', text: c.text(o.k, o.n, o.w), ask: c.ask,
      pic: {t: 'groups', k: o.k, n: o.n, e: c.e, box: c.box},
      steps: [opStep(c.q1, o.k, '*', o.n, c.u, mulWhy(o.k, o.n, c.u), MULOPS), opStep(c.ask, P1, '-', o.w, c.u)],
      answer: c.ans(P1 - o.w)};
  }));
  [ // forme din bețișoare: fiecare latură e un bețișor
    ['st.rebe-tri', 'Rebe', 'bețișoare', 1], ['st.rebe-sq', 'Rebe', 'bețișoare', 0],
    ['st.matei-tri', 'Matei', 'crenguțe', 1], ['st.matei-sq', 'Matei', 'crenguțe', 0],
    ['st.ana-tri', 'Ana', 'paie', 1], ['st.ana-sq', 'Ana', 'paie', 0],
    ['st.mos-tri', 'Moș Nicolae', 'bețișoare de scorțișoară', 1], ['st.mos-sq', 'Moș Nicolae', 'bețișoare de scorțișoară', 0]
  ].forEach(a => story(38, a[0], () => {
    const tri = !!a[3], sides = tri ? 3 : 4, c = tri ? R(3, 9) : R(3, 8), name = tri ? 'triunghiuri' : 'pătrate', one = tri ? 'Un triunghi' : 'Un pătrat';
    const ask = `Câte ${a[2]} folosește ${a[1]}?`;
    return {kind: 'sticks', tag: '🔺 Forme și înmulțire', text: t`${a[1]} face din ${a[2]} ${N(c, name)}, fiecare separat. ${one} are ${K(sides + ' laturi', '*')}.`,
      ask: ask, pic: {t: 'shapes', shape: tri ? 'triunghi' : 'pătrat', k: c},
      steps: [opStep(ask, c, '*', sides, a[2], {'+': `${one} are ${sides} laturi. Sunt ${c} forme: de ${c} ori câte ${sides}. ÎNMULȚIM! ✖️`}, MULOPS)],
      answer: `${a[1]} folosește ${de(c * sides, a[2])}.`};
  }));
  [ // ce problemă se rezolvă prin a × b?
    {id: 'wh.cookies', u: 'biscuiți', f: (a, b) => ({good: `Pe masă sunt ${a} farfurii cu câte ${b} biscuiți. Câți biscuiți sunt?`, add: `Pe masă sunt ${a} biscuiți și încă ${b} biscuiți. Câți biscuiți sunt?`,
      sub: `Pe masă erau ${a + b} biscuiți. S-au mâncat ${a}. Câți au rămas?`, ans: `Pe masă sunt ${de(a * b, 'biscuiți')}.`})},
    {id: 'wh.candies', u: 'bomboane', f: (a, b) => ({good: `Moș Nicolae are ${a} cutii cu câte ${b} bomboane. Câte bomboane are?`, add: `Moș Nicolae are ${a} bomboane și primește încă ${b}. Câte bomboane are?`,
      sub: `Moș Nicolae avea ${a + b} bomboane și a dat ${a}. Câte i-au rămas?`, ans: `Moș Nicolae are ${de(a * b, 'bomboane')}.`})},
    {id: 'wh.apples', u: 'mere', f: (a, b) => ({good: `Bunica are ${a} coșulețe cu câte ${b} mere. Câte mere are?`, add: `Bunica are ${a} mere roșii și ${b} mere galbene. Câte mere are?`,
      sub: `Bunica avea ${a + b} mere și a pus ${a} în plăcintă. Câte mere i-au rămas?`, ans: `Bunica are ${de(a * b, 'mere')}.`})},
    {id: 'wh.sleds', u: 'copii', f: (a, b) => ({good: `Pe deal sunt ${a} sănii cu câte ${b} copii. Câți copii sunt pe sănii?`, add: `Pe deal sunt ${a} copii, apoi mai vin ${b} copii. Câți copii sunt?`,
      sub: `Pe deal erau ${a + b} copii și au plecat ${a}. Câți copii au rămas?`, ans: `Pe sănii sunt ${de(a * b, 'copii')}.`})},
    {id: 'wh.nuts', u: 'nuci', f: (a, b) => ({good: `Veverița Riri are ${a} pungi cu câte ${b} nuci. Câte nuci are?`, add: `Veverița Riri are ${a} nuci și mai găsește ${b} nuci. Câte nuci are?`,
      sub: `Veverița Riri avea ${a + b} nuci și a mâncat ${a}. Câte nuci i-au rămas?`, ans: `Veverița Riri are ${de(a * b, 'nuci')}.`})},
    {id: 'wh.candles', u: 'lumânări', f: (a, b) => ({good: `Casa are ${a} ferestre cu câte ${b} lumânări. Câte lumânări sunt?`, add: `Pe masă sunt ${a} lumânări albe și ${b} lumânări roșii. Câte lumânări sunt?`,
      sub: `Ardeau ${a + b} lumânări și s-au stins ${a}. Câte lumânări mai ard?`, ans: `Sunt ${de(a * b, 'lumânări')}.`})},
    {id: 'wh.globes', u: 'globulețe', f: (a, b) => ({good: `Pe brad sunt ${a} crenguțe cu câte ${b} globulețe. Câte globulețe sunt?`, add: `Rebe pune pe brad ${a} globulețe, iar Ana încă ${b}. Câte globulețe sunt?`,
      sub: `În cutie erau ${a + b} globulețe și Rebe a pus pe brad ${a}. Câte au rămas în cutie?`, ans: `Pe brad sunt ${de(a * b, 'globulețe')}.`})},
    {id: 'wh.books', u: 'cărți', f: (a, b) => ({good: `În clasă sunt ${a} rafturi cu câte ${b} cărți. Câte cărți sunt?`, add: `Pe un raft sunt ${a} cărți, iar pe altul ${b} cărți. Câte cărți sunt?`,
      sub: `Pe raft erau ${a + b} cărți și copiii au luat ${a}. Câte cărți au rămas?`, ans: `În clasă sunt ${de(a * b, 'cărți')}.`})}
  ].forEach(c => story(39, c.id, () => {
    const o = pick(() => ({a: R(3, 6), b: R(4, 9)}), o => o.a !== o.b), a = o.a, b = o.b, v = c.f(a, b), q = `Care problemă se rezolvă prin ${a} × ${b}?`;
    return {kind: 'which', tag: '✍️ Alegem problema', text: t`Moș Nicolae a scris pe zăpadă: ${K(a + ' × ' + b)}. Rebe trebuie să găsească problema potrivită.`,
      ask: q, pic: {t: 'eq', items: [a, '×', b, '=', '?']},
      steps: [
        choiceStep(q, [
          {label: v.good, ok: true},
          {label: v.add, ok: false, why: `Aici punem doar două grămezi împreună: ${a} + ${b}. Nu avem grupe egale! 🔍`},
          {label: v.sub, ok: false, why: `Aici se ia ceva: este o scădere, ${a + b} − ${a}. 🔍`}
        ], v.good),
        calcStep('Rezolvăm problema:', a, '*', b, c.u)
      ],
      answer: v.ans};
  }));

  // ===================== 🏘️ Capitolul 5: Satul copiilor — probleme în doi pași =====================
  [ // a primit, apoi a dat
    {id: 'as.oranges', e: '🍊', u: 'portocale', text: (T, x, y) => t`În sacul lui Moș Nicolae erau ${N(T, 'portocale')}. La moară ${K('a mai primit', '+')} ${N(x, 'portocale')}, apoi ${K('a pus', '-')} în ghetuțe ${N(y, 'portocale')}.`,
     q1: 'Câte portocale avea după ce a primit?', ask: 'Câte portocale au rămas în sac?', ans: r => `În sac au rămas ${de(r, 'portocale')}.`},
    {id: 'as.letters', e: '✉️', u: 'scrisori', text: (T, x, y) => t`Moș Nicolae avea ${N(T, 'scrisori')}. Luni ${K('a mai primit', '+')} ${N(x, 'scrisori')}, apoi ${K('a citit', '-')} ${N(y, 'scrisori')}.`,
     q1: 'Câte scrisori avea după ce a mai primit?', ask: 'Câte scrisori mai are de citit?', ans: r => `Moș Nicolae mai are de citit ${de(r, 'scrisori')}.`},
    {id: 'as.fair', e: '🍪', u: 'turte dulci', text: (T, x, y) => t`La târg erau ${N(T, 'turte dulci')}. Brutarul ${K('a mai adus', '+')} ${N(x, 'turte dulci')}, apoi ${K('s-au vândut', '-')} ${N(y, 'turte dulci')}.`,
     q1: 'Câte turte dulci erau după ce a mai adus brutarul?', ask: 'Câte turte dulci au rămas?', ans: r => `Au rămas ${de(r, 'turte dulci')}.`},
    {id: 'as.visitors', e: '🧑', u: 'oameni', text: (T, x, y) => t`La târgul de iarnă erau ${N(T, 'oameni')}. ${K('Au mai venit', '+')} ${N(x, 'oameni')}, apoi ${K('au plecat', '-')} acasă ${N(y, 'oameni')}.`,
     q1: 'Câți oameni erau după ce au mai venit?', ask: 'Câți oameni au rămas la târg?', ans: r => `La târg au rămas ${de(r, 'oameni')}.`},
    {id: 'as.apples', e: '🍎', u: 'mere', text: (T, x, y) => t`În pivniță erau ${N(T, 'mere')}. Bunicul ${K('a mai adus', '+')} ${N(x, 'mere')}, apoi bunica ${K('a folosit', '-')} ${N(y, 'mere')} pentru plăcinte.`,
     q1: 'Câte mere erau după ce a mai adus bunicul?', ask: 'Câte mere au rămas în pivniță?', ans: r => `În pivniță au rămas ${de(r, 'mere')}.`},
    {id: 'as.nuts', e: '🌰', u: 'alune', text: (T, x, y) => t`Veverița Riri avea ${N(T, 'alune')}. ${K('A mai găsit', '+')} ${N(x, 'alune')}, apoi ${K('a mâncat', '-')} ${N(y, 'alune')}.`,
     q1: 'Câte alune avea după ce a mai găsit?', ask: 'Câte alune i-au rămas lui Riri?', ans: r => `Lui Riri i-au rămas ${de(r, 'alune')}.`},
    {id: 'as.books', e: '📚', u: 'cărți', text: (T, x, y) => t`În biblioteca școlii erau ${N(T, 'cărți')}. Moș Nicolae ${K('a mai adus', '+')} ${N(x, 'cărți')}, apoi copiii ${K('au împrumutat', '-')} ${N(y, 'cărți')}.`,
     q1: 'Câte cărți erau după ce a adus Moș Nicolae?', ask: 'Câte cărți au rămas în bibliotecă?', ans: r => `În bibliotecă au rămas ${de(r, 'cărți')}.`},
    {id: 'as.candies', e: '🍬', u: 'bomboane', text: (T, x, y) => t`Moș Nicolae avea ${N(T, 'bomboane')}. ${K('A mai cumpărat', '+')} ${N(x, 'bomboane')}, apoi ${K('a pus', '-')} în ghetuțe ${N(y, 'bomboane')}.`,
     q1: 'Câte bomboane avea după ce a mai cumpărat?', ask: 'Câte bomboane i-au rămas?', ans: r => `Lui Moș Nicolae i-au rămas ${de(r, 'bomboane')}.`}
  ].forEach(c => story(40, c.id, () => {
    const o = pick(() => ({T: R(120, 600), x: R(15, 90), y: R(20, 150)}),
      o => o.T + o.x <= 999 && o.T + o.x - o.y >= 50 && carries(o.T, o.x) <= 1 && borrows(o.T + o.x, o.y) <= 1);
    const S = o.T + o.x;
    return {kind: 'add_sub', tag: '🧩 Problemă în doi pași', text: c.text(o.T, o.x, o.y), ask: c.ask,
      pic: {t: 'flow', start: o.T, ops: [['+', o.x], ['-', o.y]], e: c.e},
      steps: [opStep(c.q1, o.T, '+', o.x, c.u), opStep(c.ask, S, '-', o.y, c.u)], answer: c.ans(S - o.y)};
  }));
  [ // cu … mai puțin, apoi în total
    {id: 'lt.letters', A: 'Băieții', B: 'Fetele', u: 'scrisori', text: (a, w) => t`Băieții din sat i-au scris lui Moș Nicolae ${N(a, 'scrisori')}. Fetele au scris ${w}.`,
     q1: 'Câte scrisori au scris fetele?', ask: t`Câte scrisori au scris ${K('în total', '+')}?`, ans: s => `Copiii au scris în total ${de(s, 'scrisori')}.`},
    {id: 'lt.steps', A: 'Dimineața', B: 'Seara', u: 'pași', m: 1, text: (a, w) => t`Dimineața, Moș Nicolae a făcut ${N(a, 'pași')}. Seara a făcut ${w}.`,
     q1: 'Câți pași a făcut seara?', ask: t`Câți pași a făcut ${K('în total', '+')}?`, ans: s => `Moș Nicolae a făcut în total ${de(s, 'pași')}.`},
    {id: 'lt.stars', A: 'Băieții', B: 'Fetele', u: 'steluțe', text: (a, w) => t`Băieții au decupat ${N(a, 'steluțe')} pentru bradul din piață. Fetele au decupat ${w}.`,
     q1: 'Câte steluțe au decupat fetele?', ask: t`Câte steluțe au decupat ${K('împreună', '+')}?`, ans: s => `Împreună au decupat ${de(s, 'steluțe')}.`},
    {id: 'lt.apples', A: 'Roșii', B: 'Galbene', u: 'mere', text: (a, w) => t`Bunicul a cules ${N(a, 'mere')} roșii și ${w} mere galbene.`,
     q1: 'Câte mere galbene a cules?', ask: t`Câte mere a cules ${K('în total', '+')}?`, ans: s => `Bunicul a cules în total ${de(s, 'mere')}.`},
    {id: 'lt.pages', A: 'Ana', B: 'Rebe', u: 'pagini', text: (a, w) => t`În vacanță, Ana a citit ${N(a, 'pagini')}. Rebe a citit ${w}.`,
     q1: 'Câte pagini a citit Rebe?', ask: t`Câte pagini au citit ${K('împreună', '+')}?`, ans: s => `Împreună au citit ${de(s, 'pagini')}.`},
    {id: 'lt.gifts', A: 'Satul mare', B: 'Satul mic', u: 'cadouri', text: (a, w) => t`În satul mare, Moș Nicolae a lăsat ${N(a, 'cadouri')}. În satul mic a lăsat ${w}.`,
     q1: 'Câte cadouri a lăsat în satul mic?', ask: t`Câte cadouri a lăsat ${K('în total', '+')}?`, ans: s => `Moș Nicolae a lăsat în total ${de(s, 'cadouri')}.`},
    {id: 'lt.nuts', A: 'Riri', B: 'Lili', u: 'alune', text: (a, w) => t`Veverița Riri a strâns ${N(a, 'alune')}. Veverița Lili a strâns ${w}.`,
     q1: 'Câte alune a strâns Lili?', ask: t`Câte alune au strâns ${K('împreună', '+')}?`, ans: s => `Împreună au strâns ${de(s, 'alune')}.`},
    {id: 'lt.visitors', A: 'Sâmbătă', B: 'Duminică', u: 'oameni', m: 1, text: (a, w) => t`Sâmbătă, la târg au venit ${N(a, 'oameni')}. Duminică au venit ${w}.`,
     q1: 'Câți oameni au venit duminică?', ask: t`Câți oameni au venit ${K('în cele două zile', '+')}?`, ans: s => `În cele două zile au venit ${de(s, 'oameni')}.`}
  ].forEach(c => story(41, c.id, () => {
    const o = pick(() => ({a: R(150, 450), d: R(20, 120)}), o => { const b = o.a - o.d; return borrows(o.a, o.d) <= 1 && carries(o.a, b) <= 1 && o.a + b <= 999; });
    const a = o.a, d = o.d, b = a - d;
    return {kind: 'less_total', tag: '🧩 Problemă în doi pași', text: c.text(a, K(`cu ${d} mai ${putin(c.m)}`, '-')), ask: c.ask,
      pic: {t: 'bars', rows: [{name: c.A, segs: [{v: a, txt: a}]}, {name: c.B, segs: [{v: b, txt: '?'}, {v: d, txt: '−' + d, cls: 'minus'}]}], foot: 'În total: ?'},
      steps: [opStep(c.q1, a, '-', d, c.u), opStep(c.ask, a, '+', b, c.u)], answer: c.ans(a + b)};
  }));
  [ // cumpărături cu înmulțire: câteva bucăți la același preț + încă un lucru
    ['mm.scarves', 'Moș Nicolae', '🧣', 'fulare', 'fularele', '🧤', 'o pereche de mănuși'],
    ['mm.globes', 'Rebe', '🔴', 'globulețe', 'globulețele', '✨', 'o ghirlandă'],
    ['mm.gingerbread', 'bunica Ana', '🍪', 'turte dulci', 'turtele dulci', '🍯', 'un borcan cu miere'],
    ['mm.notebooks', 'Matei', '📒', 'caiete', 'caietele', '✏️', 'o cutie cu creioane'],
    ['mm.lollipops', 'Ana', '🍭', 'acadele', 'acadelele', '🍫', 'o ciocolată'],
    ['mm.bells', 'Tudor', '🔔', 'clopoței', 'clopoțeii', '⭐', 'o stea pentru vârful bradului'],
    ['mm.candles', 'mama', '🕯️', 'lumânări', 'lumânările', '🌲', 'un brăduț mic'],
    ['mm.cards', 'Sofia', '💌', 'felicitări', 'felicitările', '🎁', 'o cutie de cadou']
  ].forEach(a => story(42, a[0], () => {
    const o = pick(() => ({q: R(2, 5), p: R(4, 9), m: R(11, 40)}), o => o.q * o.p <= 45 && carries(o.q * o.p, o.m) <= 1), c1 = o.q * o.p;
    return {kind: 'money_mul', tag: '🧩 Problemă în doi pași',
      text: t`${cap(a[1])} cumpără ${N(o.q, a[3])} ${a[2]} cu ${K('câte ' + o.p + ' lei', '*')} și ${a[6]} ${a[5]} cu ${N(o.m, 'lei')}.`,
      ask: t`Câți lei plătește ${K('în total', '+')}?`,
      pic: {t: 'money', items: [{e: a[2], p: o.p, k: o.q}, {e: a[5], p: o.m}]},
      steps: [opStep(`Cât costă ${a[4]}?`, o.q, '*', o.p, 'lei'), opStep('Câți lei plătește în total?', c1, '+', o.m, 'lei')],
      answer: `${cap(a[1])} plătește în total ${lei(c1 + o.m)}.`};
  }));
  [ // de k ori mai mult, apoi în total
    {id: 'tt.boot', A: 'Rebe', B: 'Moșul', u: 'bomboane', text: (b, w) => t`Rebe a pus într-o ghetuță ${N(b, 'bomboane')}. Moș Nicolae a pus în aceeași ghetuță ${w}.`,
     q1: 'Câte bomboane a pus Moș Nicolae?', ask: t`Câte bomboane sunt ${K('în total', '+')} în ghetuță?`, ans: s => `În ghetuță sunt în total ${de(s, 'bomboane')}.`},
    {id: 'tt.stars', A: 'Ana', B: 'Matei', u: 'steluțe', text: (b, w) => t`Ana a decupat ${N(b, 'steluțe')}. Matei a decupat ${w}.`,
     q1: 'Câte steluțe a decupat Matei?', ask: t`Câte steluțe au decupat ${K('împreună', '+')}?`, ans: s => `Împreună au decupat ${de(s, 'steluțe')}.`},
    {id: 'tt.cookies', A: 'Rebe', B: 'Bunica', u: 'turte dulci', text: (b, w) => t`Rebe a ornat ${N(b, 'turte dulci')}. Bunica a ornat ${w}.`,
     q1: 'Câte turte dulci a ornat bunica?', ask: t`Câte turte dulci au ornat ${K('împreună', '+')}?`, ans: s => `Împreună au ornat ${de(s, 'turte dulci')}.`},
    {id: 'tt.snowmen', A: 'Rebe', B: 'Colegii', u: 'oameni', m: 1, text: (b, w) => t`Rebe a făcut ${N(b, 'oameni de zăpadă')}. Colegii ei au făcut ${w}.`,
     q1: 'Câți oameni de zăpadă au făcut colegii?', ask: t`Câți oameni de zăpadă au făcut ${K('împreună', '+')}?`, ans: s => `Împreună au făcut ${de(s, 'oameni de zăpadă')}.`},
    {id: 'tt.carrots', A: 'Lia', B: 'Țup', u: 'morcovi', m: 1, text: (b, w) => t`Căprioara Lia a mâncat ${N(b, 'morcovi')}. Iepurașul Țup a mâncat ${w}.`,
     q1: 'Câți morcovi a mâncat Țup?', ask: t`Câți morcovi au mâncat ${K('împreună', '+')}?`, ans: s => `Împreună au mâncat ${de(s, 'morcovi')}.`},
    {id: 'tt.nuts', A: 'Lili', B: 'Riri', u: 'alune', text: (b, w) => t`Veverița Lili a strâns ${N(b, 'alune')}. Veverița Riri a strâns ${w}.`,
     q1: 'Câte alune a strâns Riri?', ask: t`Câte alune au strâns ${K('împreună', '+')}?`, ans: s => `Împreună au strâns ${de(s, 'alune')}.`},
    {id: 'tt.fish', A: 'Luni', B: 'Marți', u: 'pești', m: 1, text: (b, w) => t`Luni, pescarul a prins ${N(b, 'pești')}. Marți a prins ${w}.`,
     q1: 'Câți pești a prins marți?', ask: t`Câți pești a prins ${K('în cele două zile', '+')}?`, ans: s => `În cele două zile, pescarul a prins ${de(s, 'pești')}.`},
    {id: 'tt.capy', A: 'Mica', B: 'Marea', u: 'portocale', text: (b, w) => t`Capibara mică a mâncat ${N(b, 'portocale')}. Capibara mare a mâncat ${w}.`,
     q1: 'Câte portocale a mâncat capibara mare?', ask: t`Câte portocale au mâncat ${K('împreună', '+')}?`, ans: s => `Împreună au mâncat ${de(s, 'portocale')}.`}
  ].forEach(c => story(43, c.id, () => {
    const o = pick(() => ({b: R(3, 9), k: R(2, 4)}), o => o.b + o.b * o.k <= 50), b = o.b, k = o.k, M = b * k;
    return {kind: 'times_total', tag: '🧩 Problemă în doi pași', text: c.text(b, K(`de ${k} ori mai ${mult(c.m)}`, '*')), ask: c.ask,
      pic: {t: 'bars', rows: [{name: c.A, segs: [{v: b, txt: b}]}, {name: c.B, segs: Array.from({length: k}, () => ({v: b, txt: b})), end: '?'}], foot: 'În total: ?'},
      steps: [opStep(c.q1, k, '*', b, c.u), opStep(c.ask, b, '+', M, c.u)], answer: c.ans(b + M)};
  }));
  [ // numărul ascuns: cine se gândește la un număr
    ['un.add-mos', true, 'Moș Nicolae'], ['un.sub-rebe', false, 'Rebe'], ['un.add-owl', true, 'bufnița cea înțeleaptă'], ['un.sub-owl', false, 'bufnița cea înțeleaptă'],
    ['un.add-capy', true, 'capibara cea isteață'], ['un.sub-ana', false, 'Ana'], ['un.add-matei', true, 'Matei'], ['un.sub-bunica', false, 'bunica Ana']
  ].forEach(a => story(44, a[0], () => {
    const who = a[2], ask = `La ce număr s-a gândit ${who}?`;
    if(a[1]){
      const o = pick(() => ({x: R(110, 600), b: R(100, 350)}), o => o.x + o.b <= 999 && carries(o.x, o.b) <= 1), s = o.x + o.b;
      return {kind: 'unknown_add', tag: '🔁 Numărul ascuns', text: t`${cap(who)} se gândește la un număr. Dacă îl ${K('adună', '+')} cu ${N(o.b)}, obține ${N(s)}.`, ask: ask,
        pic: {t: 'eq', items: [{v: '?', l: 'termen'}, '+', {v: o.b, l: 'termen'}, '=', {v: s, l: 'sumă'}]},
        steps: [opStep(ask, s, '-', o.b, '', {'+': `Numărul ascuns e MAI MIC decât ${s}, pentru că i s-a adăugat ${o.b}. Ca să-l aflăm, SCĂDEM: ${s} − ${o.b}. ➖`}, ['+', '-'])],
        answer: `${cap(who)} s-a gândit la numărul ${o.x}. Verificăm: ${o.x} + ${o.b} = ${s} ✔`};
    }
    const o = pick(() => ({r: R(110, 600), b: R(100, 350)}), o => o.r + o.b <= 999 && carries(o.r, o.b) <= 1), x = o.r + o.b;
    return {kind: 'unknown_sub', tag: '🔁 Numărul ascuns', text: t`${cap(who)} se gândește la un număr. Dacă ${K('scade', '-')} din el ${N(o.b)}, obține ${N(o.r)}.`, ask: ask,
      pic: {t: 'eq', items: [{v: '?', l: 'descăzut'}, '−', {v: o.b, l: 'scăzător'}, '=', {v: o.r, l: 'diferență'}]},
      steps: [opStep(ask, o.r, '+', o.b, '', {'-': `Numărul ascuns e MAI MARE decât ${o.r}: din el s-a scăzut ${o.b}. Ca să-l aflăm, ADUNĂM: ${o.r} + ${o.b}. ➕`}, ['+', '-'])],
      answer: `${cap(who)} s-a gândit la numărul ${x}. Verificăm: ${x} − ${o.b} = ${o.r} ✔`};
  }));
  sized(DIFF, 'b').forEach(st => story(45, st.id, () => {
    const o = pick(() => ({a: R(300, 950), b: R(120, 700)}), o => o.a - o.b >= 60 && borrows(o.a, o.b) <= 1);
    return diffProblem(st, o.a, o.b, 'diff_1000');
  }));
  [ // tabel cu trei numere: le adunăm pe toate
    {id: 't3.streets', intro: 'Moș Nicolae are de dus cadouri pe trei străzi din sat. În tabel scrie câte cadouri sunt pentru fiecare stradă.', head: ['Strada', '🎁 Cadouri'],
     rows: ['🌸 Strada Florilor', '🌾 Strada Morii', '⛪ Strada Mare'], u: 'cadouri', q1: 'Câte cadouri duce pe primele două străzi?', ask: 'Câte cadouri duce pe toate cele trei străzi?', ans: s => `Moș Nicolae duce în total ${de(s, 'cadouri')}.`},
    {id: 't3.toys', intro: 'Trei clase ale școlii au strâns jucării pentru copiii din satul vecin. În tabel scrie câte jucării a strâns fiecare clasă.', head: ['Clasa', '🧸 Jucării'],
     rows: ['Clasa I', 'Clasa a II-a', 'Clasa a III-a'], u: 'jucării', q1: 'Câte jucării au strâns primele două clase?', ask: 'Câte jucării au strâns cele trei clase?', ans: s => `Cele trei clase au strâns ${de(s, 'jucării')}.`},
    {id: 't3.stalls', intro: 'La târg sunt trei tarabe. În tabel scrie câte lucruri s-au vândut la fiecare tarabă.', head: ['Taraba', 'Vândute'],
     rows: ['🍪 Turte dulci', '🔔 Clopoței', '🍊 Portocale'], u: 'lucruri', q1: 'Câte lucruri s-au vândut la primele două tarabe?', ask: 'Câte lucruri s-au vândut la toate cele trei tarabe?', ans: s => `La cele trei tarabe s-au vândut ${de(s, 'lucruri')}.`},
    {id: 't3.letters', intro: 'În tabel scrie câte scrisori a citit Moș Nicolae în fiecare seară.', head: ['Seara', '✉️ Scrisori'],
     rows: ['Luni', 'Marți', 'Miercuri'], u: 'scrisori', q1: 'Câte scrisori a citit luni și marți?', ask: 'Câte scrisori a citit în cele trei seri?', ans: s => `În cele trei seri, Moș Nicolae a citit ${de(s, 'scrisori')}.`},
    {id: 't3.tracks', intro: 'Pădurarul a numărat urmele din zăpadă. În tabel scrie câte urme a găsit de la fiecare animal.', head: ['Animalul', '🐾 Urme'],
     rows: ['🦌 Căprioare', '🐰 Iepuri', '🦊 Vulpi'], u: 'urme', q1: 'Câte urme de căprioare și de iepuri a găsit?', ask: 'Câte urme a găsit pădurarul în total?', ans: s => `Pădurarul a găsit în total ${de(s, 'urme')}.`},
    {id: 't3.carols', intro: 'Colindătorii au primit daruri. În tabel scrie câte daruri au primit de fiecare fel.', head: ['Darul', 'Câte'],
     rows: ['🍎 Mere', '🌰 Nuci', '🥨 Covrigi'], u: 'daruri', q1: 'Câte mere și nuci au primit?', ask: 'Câte daruri au primit colindătorii în total?', ans: s => `Colindătorii au primit în total ${de(s, 'daruri')}.`},
    {id: 't3.ornaments', intro: 'Copiii au făcut ornamente pentru brad. În tabel scrie câte ornamente au făcut de fiecare fel.', head: ['Ornamentul', 'Câte'],
     rows: ['⭐ Steluțe', '👼 Îngerași', '🔔 Clopoței'], u: 'ornamente', q1: 'Câte steluțe și îngerași au făcut?', ask: 'Câte ornamente au făcut copiii în total?', ans: s => `Copiii au făcut în total ${de(s, 'ornamente')}.`},
    {id: 't3.capy', intro: 'La izvorul cald vin capibare la baie. În tabel scrie câte capibare au venit în fiecare zi.', head: ['Ziua', '♨️ Capibare'],
     rows: ['Luni', 'Marți', 'Miercuri'], u: 'capibare', q1: 'Câte capibare au venit luni și marți?', ask: 'Câte capibare au venit în cele trei zile?', ans: s => `În cele trei zile au venit ${de(s, 'capibare')}.`}
  ].forEach(c => story(46, c.id, () => {
    const v = pick(() => [R(15, 60), R(15, 60), R(15, 60)], v => uniq(v).length === 3 && carries(v[0], v[1]) <= 1 && carries(v[0] + v[1], v[2]) <= 1);
    const s1 = v[0] + v[1], ask = c.ask;
    return {kind: 'table3', tag: '📊 Tabel', text: [c.intro], ask: ask,
      pic: {t: 'table', head: c.head, rows: c.rows.map((n, i) => [n, v[i]])},
      steps: [opStep(c.q1, v[0], '+', v[1], c.u), opStep(c.ask, s1, '+', v[2], c.u)], answer: c.ans(s1 + v[2])};
  }));
  [ // măsuri în doi pași: din cât era, scădem ce s-a folosit în două rânduri
    {id: 'm2.milk', u: 'l', small: true, text: (T, x, y) => t`Bunica avea ${N(T, 'l', 1)} de lapte. A folosit ${N(x, 'l', 1)} pentru cozonaci și ${N(y, 'l', 1)} pentru budincă.`,
     q1: 'Câți litri a folosit în total?', ask: t`Câți litri de lapte ${K('i-au rămas', '-')}?`, ans: r => `Bunicii i-au rămas ${r} l de lapte.`},
    {id: 'm2.flour', u: 'kg', text: (T, x, y) => t`Morarul avea ${N(T, 'kg', 1)} de făină. A dat ${N(x, 'kg', 1)} brutarului și ${N(y, 'kg', 1)} bunicii Ana.`,
     q1: 'Câte kilograme a dat în total?', ask: t`Câte kilograme de făină ${K('i-au rămas', '-')}?`, ans: r => `Morarului i-au rămas ${r} kg de făină.`},
    {id: 'm2.sugar', u: 'kg', small: true, text: (T, x, y) => t`Bunica Ana avea ${N(T, 'kg', 1)} de zahăr. A folosit ${N(x, 'kg', 1)} pentru cozonaci și ${N(y, 'kg', 1)} pentru prăjituri.`,
     q1: 'Câte kilograme de zahăr a folosit în total?', ask: t`Câte kilograme de zahăr ${K('i-au rămas', '-')}?`, ans: r => `Bunicii Ana i-au rămas ${r} kg de zahăr.`},
    {id: 'm2.tea', u: 'l', small: true, text: (T, x, y) => t`Într-un cazan erau ${N(T, 'l', 1)} de ceai. Colindătorii au băut ${N(x, 'l', 1)}, iar copiii ${N(y, 'l', 1)}.`,
     q1: 'Câți litri de ceai s-au băut în total?', ask: t`Câți litri de ceai ${K('au rămas', '-')} în cazan?`, ans: r => `În cazan au rămas ${r} l de ceai.`},
    {id: 'm2.hay', u: 'kg', text: (T, x, y) => t`În căpiță erau ${N(T, 'kg', 1)} de fân. Calul alb a mâncat ${N(x, 'kg', 1)}, iar căprioarele ${N(y, 'kg', 1)}.`,
     q1: 'Câte kilograme de fân s-au mâncat în total?', ask: t`Câte kilograme de fân ${K('au rămas', '-')}?`, ans: r => `În căpiță au rămas ${r} kg de fân.`},
    {id: 'm2.water', u: 'l', text: (T, x, y) => t`Butoiul morii avea ${N(T, 'l', 1)} de apă. Morarul a folosit ${N(x, 'l', 1)} dimineața și ${N(y, 'l', 1)} seara.`,
     q1: 'Câți litri de apă a folosit în total?', ask: t`Câți litri de apă ${K('au rămas', '-')} în butoi?`, ans: r => `În butoi au rămas ${r} l de apă.`},
    {id: 'm2.apples', u: 'kg', text: (T, x, y) => t`Bunicul avea ${N(T, 'kg', 1)} de mere. A dat ${N(x, 'kg', 1)} vecinilor și a vândut ${N(y, 'kg', 1)} la târg.`,
     q1: 'Câte kilograme de mere a dat și a vândut în total?', ask: t`Câte kilograme de mere ${K('i-au rămas', '-')}?`, ans: r => `Bunicului i-au rămas ${r} kg de mere.`},
    {id: 'm2.cow', u: 'l', small: true, text: (T, x, y) => t`Văcuța bunicii a dat ${N(T, 'l', 1)} de lapte. Bunica a făcut brânză din ${N(x, 'l', 1)} și a dat vecinilor ${N(y, 'l', 1)}.`,
     q1: 'Câți litri de lapte a folosit bunica în total?', ask: t`Câți litri de lapte ${K('au rămas', '-')}?`, ans: r => `Au rămas ${r} l de lapte.`}
  ].forEach(c => story(47, c.id, () => {
    const o = c.small ? pick(() => ({T: R(20, 60), x: R(3, 12), y: R(3, 12)}), o => o.x + o.y <= o.T - 4 && borrows(o.T, o.x + o.y) <= 1)
                      : pick(() => ({T: R(60, 99), x: R(12, 30), y: R(10, 30)}), o => o.x + o.y <= o.T - 8 && carries(o.x, o.y) <= 1 && borrows(o.T, o.x + o.y) <= 1);
    const g = o.x + o.y, r = o.T - g;
    return {kind: c.u === 'l' ? 'liters2' : 'kg2', tag: '🧩 Problemă în doi pași', text: c.text(o.T, o.x, o.y), ask: c.ask,
      pic: {t: 'bars', rows: [{segs: [{v: o.x, txt: o.x, cls: 'minus'}, {v: o.y, txt: o.y, cls: 'minus'}, {v: r, txt: '?'}], total: o.T + ' ' + c.u}]},
      steps: [opStep(c.q1, o.x, '+', o.y, c.u), opStep(c.ask, o.T, '-', g, c.u)], answer: c.ans(r)};
  }));
  [ // daruri: fiecare primește câte n, apoi aflăm cât rămâne
    {id: 'gf.oranges', e: '🍊', box: '🧒', u: 'portocale', text: (T, k, n) => t`Moș Nicolae are în sac ${N(T, 'portocale')}. Fiecare dintre cei ${N(k, 'copii')} din sat primește ${K('câte ' + n, '*')} portocale.`,
     q1: 'Câte portocale primesc copiii?', ask: t`Câte portocale ${K('îi rămân', '-')} în sac?`, ans: r => `În sac îi rămân ${de(r, 'portocale')}.`},
    {id: 'gf.candies', e: '🍬', box: '🧒', u: 'bomboane', text: (T, k, n) => t`Moș Nicolae are ${N(T, 'bomboane')}. Fiecare dintre cei ${N(k, 'copii')} de la cabană primește ${K('câte ' + n, '*')} bomboane.`,
     q1: 'Câte bomboane primesc copiii?', ask: t`Câte bomboane ${K('îi rămân', '-')} lui Moș Nicolae?`, ans: r => `Lui Moș Nicolae îi rămân ${de(r, 'bomboane')}.`},
    {id: 'gf.cookies', e: '🍪', box: '🎶', u: 'turte dulci', text: (T, k, n) => t`Bunica Ana a copt ${N(T, 'turte dulci')}. Fiecare dintre cei ${N(k, 'colindători')} primește ${K('câte ' + n, '*')} turte dulci.`,
     q1: 'Câte turte dulci primesc colindătorii?', ask: t`Câte turte dulci ${K('îi rămân', '-')} bunicii?`, ans: r => `Bunicii Ana îi rămân ${de(r, 'turte dulci')}.`},
    {id: 'gf.apples', e: '🍎', box: '🦌', u: 'mere', text: (T, k, n) => t`Moș Nicolae are ${N(T, 'mere')}. Fiecare dintre cele ${N(k, 'căprioare')} din pădure primește ${K('câte ' + n, '*')} mere.`,
     q1: 'Câte mere primesc căprioarele?', ask: t`Câte mere ${K('îi rămân', '-')} lui Moș Nicolae?`, ans: r => `Lui Moș Nicolae îi rămân ${de(r, 'mere')}.`},
    {id: 'gf.nuts', e: '🌰', box: '🐿️', u: 'alune', text: (T, k, n) => t`Veverița Riri are ${N(T, 'alune')}. Fiecare dintre cele ${N(k, 'veverițe')} prietene primește ${K('câte ' + n, '*')} alune.`,
     q1: 'Câte alune primesc prietenele lui Riri?', ask: t`Câte alune ${K('îi rămân', '-')} lui Riri?`, ans: r => `Lui Riri îi rămân ${de(r, 'alune')}.`},
    {id: 'gf.carrots', e: '🥕', box: '🐰', u: 'morcovi', text: (T, k, n) => t`Moș Nicolae are ${N(T, 'morcovi')}. Fiecare dintre cei ${N(k, 'iepurași')} primește ${K('câte ' + n, '*')} morcovi.`,
     q1: 'Câți morcovi primesc iepurașii?', ask: t`Câți morcovi ${K('îi rămân', '-')} lui Moș Nicolae?`, ans: r => `Lui Moș Nicolae îi rămân ${de(r, 'morcovi')}.`},
    {id: 'gf.pencils', e: '✏️', box: '🧒', u: 'creioane', text: (T, k, n) => t`Învățătoarea are ${N(T, 'creioane')} colorate. Fiecare dintre cei ${N(k, 'elevi')} primește ${K('câte ' + n, '*')} creioane.`,
     q1: 'Câte creioane primesc elevii?', ask: t`Câte creioane ${K('îi rămân', '-')} învățătoarei?`, ans: r => `Învățătoarei îi rămân ${de(r, 'creioane')}.`},
    {id: 'gf.capy', e: '🍊', box: '♨️', u: 'portocale', text: (T, k, n) => t`Lângă izvorul cald sunt ${N(T, 'portocale')}. Fiecare dintre cele ${N(k, 'capibare')} ia ${K('câte ' + n, '*')} portocale.`,
     q1: 'Câte portocale iau capibarele?', ask: t`Câte portocale ${K('rămân', '-')} lângă izvor?`, ans: r => `Lângă izvor rămân ${de(r, 'portocale')}.`}
  ].forEach(c => story(48, c.id, () => {
    const o = pick(() => ({k: R(4, 9), n: R(3, 6), T: R(40, 99)}), o => o.k * o.n <= o.T - 5 && borrows(o.T, o.k * o.n) <= 1), g = o.k * o.n;
    return {kind: 'gifts', tag: '🧩 Problemă în doi pași', text: c.text(o.T, o.k, o.n), ask: c.ask,
      pic: {t: 'groups', k: o.k, n: o.n, e: c.e, box: c.box},
      steps: [opStep(c.q1, o.k, '*', o.n, c.u), opStep(c.ask, o.T, '-', g, c.u)], answer: c.ans(o.T - g)};
  }));
  [ // ultima oprire: ghetuțele lui Rebe
    ['fn.sweets-oranges', '🍬', 'dulciuri', 0, '🍊', 'portocale'], ['fn.chocolate-apples', '🍫', 'ciocolățele', 0, '🍎', 'mere'],
    ['fn.candies-nuts', '🍬', 'bomboane', 0, '🌰', 'nuci'], ['fn.cookies-tangerines', '🍪', 'biscuiți', 1, '🍊', 'mandarine'],
    ['fn.lollipops-apples', '🍭', 'acadele', 0, '🍎', 'mere'], ['fn.gingerbread-oranges', '🍪', 'turte dulci', 0, '🍊', 'portocale'],
    ['fn.stars-nuts', '⭐', 'steluțe de ciocolată', 0, '🌰', 'nuci'], ['fn.candies-oranges', '🍬', 'bomboane', 0, '🍊', 'portocale']
  ].forEach(a => story(49, a[0], () => {
    const n = R(4, 9), e = R(2, 6), s = 2 * n + e;
    return {kind: 'final', tag: '🎁 Ultima problemă',
      text: t`Ultima oprire: casa lui Rebe! 🏠 Moș Nicolae pune în fiecare dintre cele ${N(2, 'ghetuțe')} ale ei ${K('câte ' + n, '*')} ${a[2]}, iar lângă ele ${K('încă', '+')} ${N(e, a[5])}.`,
      ask: t`Câte daruri primește Rebe ${K('în total', '+')}?`,
      pic: {t: 'groups', k: 2, n: n, e: a[1], box: '👢', extra: e, extraE: a[4]},
      steps: [opStep(`${cate(a[3])} ${a[2]} sunt în ghetuțe?`, 2, '*', n, a[2]), opStep('Câte daruri primește Rebe în total?', 2 * n, '+', e, 'daruri')],
      answer: `Rebe primește în total ${de(s, 'daruri')}! 🎁`};
  }));

  // ===================== Capitolele expediției =====================
  const CHAPTERS = [
    {name: 'Pădurea de brazi', icon: '🌲', title: 'Adunăm sau scădem?',
     tips: ['➕ ADUNĂM când se adaugă ceva sau când aflăm câte sunt ÎN TOTAL, ÎMPREUNĂ.',
            '➖ SCĂDEM când se ia ceva (a dat, a mâncat, au plecat) sau când aflăm câte AU RĂMAS.',
            '🔢 Cutiile cu câte 100 sunt sutele, pungile cu câte 10 sunt zecile.']},
    {name: 'Lacul înghețat', icon: '🦌', title: 'Cu atât mai mult, cu atât mai puțin',
     tips: ['„cu 5 mai mult” → ADUNĂM 5.', '„cu 5 mai puțin” → SCĂDEM 5.',
            '„cu cât mai mult?” → SCĂDEM: numărul mare − numărul mic.', '📊 Desenul cu bare ne arată ce avem de făcut!']},
    {name: 'Podul și moara', icon: '🌉', title: 'Bani, măsuri și timp',
     tips: ['💰 Restul = banii dați − prețul.', '⚖️ Scriem unitatea de măsură: lei, kg, l, m, cm, ore, zile.',
            '🔍 Proba: verificăm calculul cu operația inversă.']},
    {name: 'Dealul cu sănii', icon: '🛷', title: 'Înmulțim grupe egale',
     tips: ['✖️ 4 sănii cu câte 3 copii = 4 × 3 („de 4 ori câte 3”).', '✖️ Dublul = de 2 ori.',
            '✖️ „de 3 ori mai mult” → înmulțim cu 3, nu adunăm 3!']},
    {name: 'Satul copiilor', icon: '🏘️', title: 'Probleme în doi pași',
     tips: ['📖 Citim problema de două ori.', '🤔 Ne întrebăm: ce aflăm ÎNTÂI?', '✅ La final răspundem la întrebarea problemei.']}
  ];

  // alegem o poveste pe care Rebe n-a văzut-o la oprirea asta (și, dacă se poate, nici de curând);
  // operațiile din care alege: la început doar + și −, apoi și ×
  function make(pos, opts){
    pos = Math.max(0, Math.min(TOTAL - 1, Math.floor(pos) || 0));
    const list = POS[pos], avoid = (opts && opts.avoid) || [], recent = (opts && opts.recent) || [];
    let cand = list.filter(v => avoid.indexOf(v.id) < 0 && recent.indexOf(v.id) < 0);
    if(!cand.length) cand = list.filter(v => avoid.indexOf(v.id) < 0);
    if(!cand.length) cand = list.filter(v => v.id !== avoid[avoid.length - 1]);
    if(!cand.length) cand = list;
    const v = C(cand), c = Math.floor(pos / PER), p = v.f();
    p.sid = v.id;
    p.pos = pos;
    p.chapter = c;
    p.steps.forEach(s => {
      if(s.op == null || s.fixed) return;
      if(!s.ops) s.ops = c >= 4 ? ['+', '-', '*'] : s.op === '*' ? ['+', '*'] : ['+', '-'];
      s.ops = s.ops.filter(o => o === s.op || !(o === '*' && s.a * s.b > 100));
    });
    return p;
  }

  window.RebeProbleme = {TOTAL: TOTAL, PER: PER, make: make, sids: pos => POS[pos].map(v => v.id), de: de, lei: lei, plain: plain, chipText: chipText, CHAPTERS: CHAPTERS};
})();
