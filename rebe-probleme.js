/* Probleme cu enunț pentru „Expediția lui Moș Nicolae” (rebe12.html).
   Folosire: const p = RebeProbleme.make(pos);   // pos = 0…49, oprirea din expediție
   Fiecare oprire are tipul ei de problemă (de la ușor la greu); numerele și povestea se aleg la întâmplare.
   Problema: {kind, tag, text, ask, pic, steps, answer, hint}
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

  // lucruri din poveste: e = emoji, pl = plural, sg = „o/un …”, m = masculin („Câți”, „mai mulți”)
  const I = {
    portocale: {e: '🍊', pl: 'portocale', sg: 'o portocală'}, mere: {e: '🍎', pl: 'mere', sg: 'un măr'},
    nuci: {e: '🌰', pl: 'nuci', sg: 'o nucă'}, bomboane: {e: '🍬', pl: 'bomboane', sg: 'o bomboană'},
    acadele: {e: '🍭', pl: 'acadele', sg: 'o acadea'}, biscuiti: {e: '🍪', pl: 'biscuiți', sg: 'un biscuit', m: 1},
    morcovi: {e: '🥕', pl: 'morcovi', sg: 'un morcov', m: 1}
  };
  const cate = it => it.m ? 'Câți' : 'Câte';
  const putin = it => it.m ? 'puțini' : 'puține';

  const P = [];

  // ===================== 🌲 Capitolul 1: Pădurea de brazi — adunăm sau scădem? =====================
  P[0] = () => { // adunare, numere mici, cu desen
    const it = C([I.portocale, I.mere, I.nuci, I.bomboane, I.acadele]);
    const a = R(5, 12), b = R(3, Math.min(8, 20 - a)), s = a + b;
    const v = C([
      {text: t`Moș Nicolae are în sac ${N(a, it.pl)}. O veveriță îi ${K('mai dă', '+')} ${N(b, it.pl)}.`,
       ask: `${cate(it)} ${it.pl} are acum în sac?`, ans: `Moș Nicolae are acum în sac ${de(s, it.pl)}.`},
      {text: t`Într-o ghetuță sunt ${N(a, it.pl)}. Moș Nicolae ${K('mai pune', '+')} ${N(b, it.pl)}.`,
       ask: `${cate(it)} ${it.pl} sunt acum în ghetuță?`, ans: `Acum în ghetuță sunt ${de(s, it.pl)}.`},
      {text: t`Moș Nicolae a pregătit ${N(a, it.pl)} pentru fete și ${N(b, it.pl)} pentru băieți.`,
       ask: t`${cate(it)} ${it.pl} a pregătit ${K('în total', '+')}?`, ans: `Moș Nicolae a pregătit în total ${de(s, it.pl)}.`}
    ]);
    return {kind: 'add_small', tag: '🟢 O singură operație', text: v.text, ask: v.ask,
      pic: {t: 'items', groups: [{e: it.e, n: a}, {e: it.e, n: b, mark: 'new'}]},
      steps: [opStep(v.ask, a, '+', b, it.pl, {'-': 'Nu se ia nimic! Se adaugă, deci la final sunt mai multe. Când se adaugă, ADUNĂM. ➕'})],
      answer: v.ans,
      hint: `Se adaugă, deci la final sunt MAI MULTE. Când se adaugă sau punem împreună, ADUNĂM. În desen: ${a} și încă ${b}.`};
  };

  P[1] = () => { // scădere, numere mici, cu desen
    let it = C([I.nuci, I.bomboane, I.mere, I.biscuiti, I.morcovi]);
    const a = R(11, 18), b = R(3, Math.min(9, a - 4)), r = a - b;
    let v = C([
      {text: t`În sacul lui Moș Nicolae sunt ${N(a, it.pl)}. El ${K('a dat', '-')} ${N(b, it.pl)} copiilor de la cabană.`,
       ask: `${cate(it)} ${it.pl} au rămas în sac?`, ans: `În sac au rămas ${de(r, it.pl)}.`},
      {text: t`Pe masa din căsuța lui Moș Nicolae erau ${N(a, it.pl)}. Rebe și Moș Nicolae ${K('au mâncat', '-')} ${N(b, it.pl)}.`,
       ask: `${cate(it)} ${it.pl} au rămas pe masă?`, ans: `Pe masă au rămas ${de(r, it.pl)}.`}
    ]);
    if(R(0, 2) === 0){
      it = {e: '🐰', pl: 'iepurași', m: 1};
      v = {text: t`Pe lacul înghețat patinau ${N(a, it.pl)}. ${K('Au plecat', '-')} acasă ${N(b, it.pl)}.`,
           ask: 'Câți iepurași au rămas pe lac?', ans: `Pe lac au rămas ${de(r, it.pl)}.`};
    }
    return {kind: 'sub_small', tag: '🟢 O singură operație', text: v.text, ask: v.ask,
      pic: {t: 'items', groups: [{e: it.e, n: r}, {e: it.e, n: b, mark: 'gone'}]},
      steps: [opStep(v.ask, a, '-', b, it.pl, {'+': `Nu se adaugă nimic! Se iau, deci rămân mai ${putin(it)}. Când se ia ceva, SCĂDEM. ➖`})],
      answer: v.ans,
      hint: `Se iau câteva, deci rămân MAI ${putin(it).toUpperCase()}. Când se ia ceva (a dat, a mâncat, au plecat), SCĂDEM. În desen, cele tăiate au plecat.`};
  };

  P[2] = () => { // adunare până la 100, fără trecere
    const o = pick(() => ({a: R(21, 64), b: R(12, 35)}), o => carries(o.a, o.b) === 0 && o.a + o.b <= 99);
    const a = o.a, b = o.b, s = a + b;
    const v = C([
      {u: 'cadouri', text: t`Dimineața, Moș Nicolae a ambalat ${N(a, 'cadouri')}. După-amiaza ${K('a mai ambalat', '+')} ${N(b, 'cadouri')}.`,
       ask: t`Câte cadouri a ambalat ${K('în total', '+')}?`, ans: `Moș Nicolae a ambalat în total ${de(s, 'cadouri')}.`},
      {u: 'brazi', text: t`În pădure, Moș Nicolae a numărat ${N(a, 'brazi')} mari și ${N(b, 'brazi')} mici.`,
       ask: t`Câți brazi a numărat ${K('în total', '+')}?`, ans: `Moș Nicolae a numărat în total ${de(s, 'brazi')}.`},
      {u: 'copii', text: t`La cabana din pădure erau ${N(a, 'copii')}. ${K('Au mai venit', '+')} ${N(b, 'copii')}.`,
       ask: 'Câți copii sunt acum la cabană?', ans: `Acum la cabană sunt ${de(s, 'copii')}.`}
    ]);
    return {kind: 'add_100', tag: '🟢 O singură operație', text: v.text, ask: v.ask, pic: barsAdd(a, b),
      steps: [opStep(v.ask, a, '+', b, v.u)], answer: v.ans,
      hint: 'Avem două grupe și aflăm câte sunt ÎN TOTAL. Când punem grupele împreună, ADUNĂM. În desen, cele două bucăți fac bara întreagă.'};
  };

  P[3] = () => { // scădere până la 100, fără împrumut
    const o = pick(() => ({a: R(45, 98), b: R(12, 34)}), o => borrows(o.a, o.b) === 0 && o.a - o.b >= 11);
    const a = o.a, b = o.b, r = a - b;
    const v = C([
      {u: 'acadele', text: t`Moș Nicolae avea ${N(a, 'acadele')}. ${K('A dat', '-')} copiilor de la cabană ${N(b, 'acadele')}.`,
       ask: t`Câte acadele ${K('i-au rămas', '-')}?`, ans: `Lui Moș Nicolae i-au rămas ${de(r, 'acadele')}.`},
      {u: 'iepurași', text: t`În pădure se jucau ${N(a, 'iepurași')}. Dintre ei, ${N(b, 'iepurași')} ${K('au fugit', '-')} în vizuini.`,
       ask: 'Câți iepurași au rămas afară?', ans: `Afară au rămas ${de(r, 'iepurași')}.`},
      {u: 'brazi', text: t`Pe marginea drumului sunt ${N(a, 'brazi')}. Moș Nicolae a trecut deja de ${N(b, 'brazi')}.`,
       ask: t`De câți brazi ${K('mai are', '-')} de trecut?`, ans: `Moș Nicolae mai are de trecut de ${de(r, 'brazi')}.`}
    ]);
    return {kind: 'sub_100', tag: '🟢 O singură operație', text: v.text, ask: v.ask, pic: barsSub(a, b),
      steps: [opStep(v.ask, a, '-', b, v.u)], answer: v.ans,
      hint: 'Din toate se iau câteva, deci rămân MAI PUȚINE. Când se ia ceva sau aflăm cât a mai rămas, SCĂDEM. În desen, partea hașurată a plecat.'};
  };

  P[4] = () => { // sute, zeci și unități
    const it = C([I.bomboane, I.nuci, I.acadele]);
    const h = R(2, 8); let z = R(0, 9), u = R(0, 9);
    if(z === 0 && u === 0) u = R(1, 9);
    const n = h * 100 + z * 10 + u;
    let text = t`Moș Nicolae are ${N(h, 'cutii')} cu câte 100 de ${it.pl}`;
    const sep = u ? ', ' : ' și ';
    if(z) text = text.concat(z === 1 ? [sep + 'o pungă cu 10 ' + it.pl] : t`${sep}${N(z, 'pungi')} cu câte 10 ${it.pl}`);
    if(u) text = text.concat(u === 1 ? [' și încă ' + it.sg] : t` și încă ${N(u, it.pl)}`);
    text.push('.');
    const show = [h * 100].concat(z ? [z * 10] : [], u ? [u] : []).join(' + ');
    const ask = `${cate(it)} ${it.pl} are în total?`;
    return {kind: 'place_value', tag: '🔢 Numerele până la 1000', text: text, ask: ask,
      pic: {t: 'blocks', h: h, z: z, u: u, e: it.e},
      steps: [inputStep(ask, show, n, it.pl)],
      answer: `Moș Nicolae are în total ${de(n, it.pl)}.`,
      hint: `Cutiile cu câte 100 sunt SUTELE (${h}). Pungile cu câte 10 sunt ZECILE (${z}). Cele singure sunt UNITĂȚILE (${u}). Scriem cifrele în ordine: sute, zeci, unități.`};
  };

  P[5] = () => { // adunare până la 100, cu trecere
    const o = pick(() => ({a: R(15, 59), b: R(15, 39)}), o => carries(o.a, o.b) === 1 && o.a + o.b <= 99);
    const a = o.a, b = o.b, s = a + b;
    const v = C([
      {u: 'scrisori', text: t`Luni, Moș Nicolae a primit de la copii ${N(a, 'scrisori')}. Marți a primit ${N(b, 'scrisori')}.`,
       ask: t`Câte scrisori a primit ${K('în cele două zile', '+')}?`, ans: `În cele două zile, Moș Nicolae a primit ${de(s, 'scrisori')}.`},
      {u: 'lumânări', text: t`În căsuța lui Moș Nicolae ard ${N(a, 'lumânări')} albe și ${N(b, 'lumânări')} roșii.`,
       ask: t`Câte lumânări ard ${K('în total', '+')}?`, ans: `În căsuță ard în total ${de(s, 'lumânări')}.`},
      {u: 'vrăbiuțe', text: t`Pe gardul cabanei stau ${N(a, 'vrăbiuțe')}. ${K('Mai vin', '+')} ${N(b, 'vrăbiuțe')}.`,
       ask: 'Câte vrăbiuțe sunt acum pe gard?', ans: `Acum pe gard sunt ${de(s, 'vrăbiuțe')}.`}
    ]);
    return {kind: 'add_100c', tag: '🟢 O singură operație', text: v.text, ask: v.ask, pic: barsAdd(a, b),
      steps: [opStep(v.ask, a, '+', b, v.u)], answer: v.ans,
      hint: 'Aflăm câte sunt ÎN TOTAL, deci ADUNĂM. Atenție: când unitățile trec de 10, ținem 1 în minte la zeci!'};
  };

  P[6] = () => { // scădere până la 100, cu împrumut
    const o = pick(() => ({a: R(41, 95), b: R(17, 48)}), o => borrows(o.a, o.b) === 1 && o.a - o.b >= 12);
    const a = o.a, b = o.b, r = a - b;
    const v = C([
      {u: 'nuci', text: t`Moș Nicolae avea ${N(a, 'nuci')}. A pus în ghetuțele copiilor ${N(b, 'nuci')}.`,
       ask: t`Câte nuci ${K('i-au rămas', '-')}?`, ans: `Lui Moș Nicolae i-au rămas ${de(r, 'nuci')}.`},
      {u: 'conuri', text: t`Într-un brad erau ${N(a, 'conuri')}. Veverițele ${K('au luat', '-')} ${N(b, 'conuri')}.`,
       ask: 'Câte conuri au rămas în brad?', ans: `În brad au rămas ${de(r, 'conuri')}.`},
      {u: 'bulgări', text: t`Copiii au făcut ${N(a, 'bulgări de zăpadă')}. Au aruncat deja ${N(b, 'bulgări')}.`,
       ask: t`Câți bulgări ${K('au mai rămas', '-')}?`, ans: `Au mai rămas ${de(r, 'bulgări de zăpadă')}.`}
    ]);
    return {kind: 'sub_100b', tag: '🟢 O singură operație', text: v.text, ask: v.ask, pic: barsSub(a, b),
      steps: [opStep(v.ask, a, '-', b, v.u)], answer: v.ans,
      hint: 'Aflăm cât a RĂMAS, deci SCĂDEM. Atenție: dacă cifra unităților de sus e mai mică, împrumutăm 1 zece.'};
  };

  P[7] = () => { // comparăm numere
    if(R(0, 1) === 0){
      const a = R(102, 989), d = [digitAt(a, 2), digitAt(a, 1), digitAt(a, 0)];
      const cands = uniq([d[0] * 100 + d[2] * 10 + d[1], a + 10, a - 10, a + 1, a - 1, a + 100, a - 100])
        .filter(x => x !== a && x >= 100 && x <= 999);
      const b = C(cands), win = a > b ? 'Riri' : 'Lili';
      const why = `Compară cifrele de la stânga la dreapta: întâi sutele, apoi zecile, apoi unitățile. 🔍`;
      return {kind: 'compare', tag: '🔢 Numerele până la 1000',
        text: t`Veverița Riri a strâns ${N(a, 'alune')}. Veverița Lili a strâns ${N(b, 'alune')}.`,
        ask: 'Care veveriță a strâns mai multe alune?',
        pic: {t: 'cmp', a: a, b: b, la: '🐿️ Riri', lb: '🐿️ Lili'},
        steps: [choiceStep('Care veveriță a strâns mai multe alune?', [
          {label: '🐿️ Riri', ok: a > b, why: why}, {label: '🐿️ Lili', ok: b > a, why: why}
        ], `${Math.max(a, b)} > ${Math.min(a, b)}, deci ${win} a strâns mai multe alune.`)],
        answer: `${win} a strâns mai multe alune.`,
        hint: 'Comparăm întâi SUTELE. Dacă sutele sunt la fel, comparăm ZECILE, apoi UNITĂȚILE.'};
    }
    const vals = pick(() => { const h = R(2, 8); return [h * 100 + R(0, 99), h * 100 + R(0, 99), R(h - 1, h + 1) * 100 + R(0, 99)]; },
      v => uniq(v).length === 3 && v.every(x => x >= 100 && x <= 999));
    const names = ['🌲 prin pădure', '🧊 pe lângă lac', '⛰️ peste deal'];
    const best = vals.indexOf(Math.min.apply(null, vals));
    return {kind: 'compare3', tag: '🔢 Numerele până la 1000',
      text: t`Spre sat sunt trei poteci: prin pădure ${N(vals[0], 'm', 1)}, pe lângă lac ${N(vals[1], 'm', 1)} și peste deal ${N(vals[2], 'm', 1)}. Moș Nicolae alege poteca ${K('cea mai scurtă')}.`,
      ask: 'Pe unde merge Moș Nicolae?',
      pic: {t: 'table', head: ['Poteca', 'Lungimea'], rows: names.map((n, i) => [n, vals[i] + ' m'])},
      steps: [choiceStep('Pe unde merge Moș Nicolae?', names.map((n, i) => ({label: n, ok: i === best,
        why: `${vals[i]} m nu este cel mai mic număr. Compară întâi sutele, apoi zecile. 🔍`})),
        `Cea mai scurtă este poteca ${names[best].replace(/^\S+ /, '')}: ${vals[best]} m.`)],
      answer: `Moș Nicolae merge ${names[best].replace(/^\S+ /, '')}.`,
      hint: 'Cea mai scurtă potecă are numărul CEL MAI MIC. Comparăm întâi sutele, apoi zecile, apoi unitățile.'};
  };

  P[8] = () => { // adunare până la 1000
    const o = pick(() => ({a: R(120, 560), b: R(110, 390)}), o => carries(o.a, o.b) <= 1 && o.a + o.b <= 999);
    const a = o.a, b = o.b, s = a + b;
    const v = C([
      {u: 'scrisori', text: t`Copiii din sat i-au scris lui Moș Nicolae luni ${N(a, 'scrisori')}, iar marți ${N(b, 'scrisori')}.`,
       ask: t`Câte scrisori au scris ${K('în total', '+')}?`, ans: `Copiii au scris în total ${de(s, 'scrisori')}.`},
      {u: 'brazi', text: t`În pădurea de brazi sunt ${N(a, 'brazi')} tineri și ${N(b, 'brazi')} bătrâni.`,
       ask: t`Câți brazi sunt ${K('în total', '+')}?`, ans: `În pădure sunt în total ${de(s, 'brazi')}.`},
      {u: 'fructe', text: t`Moș Nicolae a pregătit ${N(a, 'portocale')} și ${N(b, 'mere')}.`,
       ask: t`Câte fructe a pregătit ${K('în total', '+')}?`, ans: `Moș Nicolae a pregătit în total ${de(s, 'fructe')}.`}
    ]);
    return {kind: 'add_1000', tag: '🟢 O singură operație', text: v.text, ask: v.ask, pic: barsAdd(a, b),
      steps: [opStep(v.ask, a, '+', b, v.u)], answer: v.ans,
      hint: 'Aflăm câte sunt ÎN TOTAL, deci ADUNĂM. Adunăm pe rând: unitățile, zecile, apoi sutele. Dacă trecem de 9, ținem 1 în minte.'};
  };

  P[9] = () => { // scădere până la 1000
    const o = pick(() => ({a: R(350, 980), b: R(110, 340)}), o => borrows(o.a, o.b) <= 1 && o.a - o.b >= 100);
    const a = o.a, b = o.b, r = a - b;
    const v = C([
      {u: 'dulciuri', text: t`Moș Nicolae a pregătit ${N(a, 'dulciuri')}. Până acum a pus în ghetuțe ${N(b, 'dulciuri')}.`,
       ask: t`Câte dulciuri ${K('mai are', '-')} de pus?`, ans: `Moș Nicolae mai are de pus ${de(r, 'dulciuri')}.`},
      {u: 'm', text: t`Drumul prin pădure are ${N(a, 'm', 1)}. Moș Nicolae a mers deja ${N(b, 'm', 1)}.`,
       ask: t`Câți metri ${K('mai are', '-')} de mers prin pădure?`, ans: `Moș Nicolae mai are de mers ${r} m.`}
    ]);
    return {kind: 'sub_1000', tag: '🟢 O singură operație', text: v.text, ask: v.ask, pic: barsSub(a, b),
      steps: [opStep(v.ask, a, '-', b, v.u)], answer: v.ans,
      hint: 'Aflăm cât MAI ARE, adică ce a rămas, deci SCĂDEM: din tot scădem ce a făcut deja. Scădem pe rând: unitățile, zecile, sutele.'};
  };

  // ===================== 🦌 Capitolul 2: Lacul înghețat — cu atât mai mult, cu atât mai puțin =====================
  function moreProblem(kind, o, list){ // „cu d mai mult” → adunăm
    const a = o.a, d = o.d, b = a + d, v = C(list(a, d, b));
    return {kind: kind, tag: '🔵 Cu … mai mult', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: v.A, segs: [{v: a, txt: a}]},
        {name: v.B, segs: [{v: a, txt: a, cls: 'ghost'}, {v: d, txt: '+' + d, cls: 'plus'}], end: '?'}]},
      steps: [opStep(v.ask, a, '+', d, v.u, {'-': `„Cu ${d} mai ${v.many}” înseamnă: același număr ȘI ÎNCĂ ${d}. Sunt mai ${v.many}, deci ADUNĂM. ➕`})],
      answer: v.ans,
      hint: `„Cu ${d} mai mult” înseamnă: același număr și ÎNCĂ ${d}. În desen, bara „${v.B}” e la fel de lungă ca bara „${v.A}”, plus o bucată de ${d}. Deci ADUNĂM.`};
  }
  function lessProblem(kind, o, list){ // „cu d mai puțin” → scădem
    const a = o.a, d = o.d, b = a - d, v = C(list(a, d, b));
    return {kind: kind, tag: '🔵 Cu … mai puțin', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: v.A, segs: [{v: a, txt: a}]},
        {name: v.B, segs: [{v: b, txt: '?'}, {v: d, txt: '−' + d, cls: 'minus'}]}]},
      steps: [opStep(v.ask, a, '-', d, v.u, {'+': `„Cu ${d} mai ${v.few}” înseamnă MAI ${v.few.toUpperCase()}: îi lipsesc ${d}. Deci SCĂDEM. ➖`})],
      answer: v.ans,
      hint: `„Cu ${d} mai puțin” înseamnă: același număr, dar FĂRĂ ${d}. În desen, bara „${v.B}” e mai scurtă cu ${d} decât bara „${v.A}”. Deci SCĂDEM.`};
  }
  function diffProblem(kind, o, list, less){ // „cu cât mai mult / mai puțin?” → scădem
    const a = o.a, b = o.b, d = a - b, v = C(list(a, b, d));
    return {kind: kind, tag: '🔵 Cu cât?', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: v.A, segs: [{v: b, txt: b, cls: 'ghost'}, {v: d, txt: '?', cls: 'diff'}], end: a},
        {name: v.B, segs: [{v: b, txt: b}], end: b}]},
      steps: [opStep(v.ask, a, '-', b, v.u, {'+': `Nu adunăm! Ca să aflăm „cu cât mai ${less ? 'puțin' : 'mult'}”, SCĂDEM: numărul mare − numărul mic. ➖`})],
      answer: v.ans,
      hint: `Ca să aflăm „cu cât mai ${less ? 'puțin' : 'mult'}”, SCĂDEM numărul mic din numărul mare. În desen, „?” este bucata cu care o bară e mai lungă decât cealaltă.`};
  }

  P[10] = () => moreProblem('more', pick(() => ({a: R(12, 45), d: R(4, 15)}), o => o.a + o.d <= 60 && carries(o.a, o.d) <= 1), (a, d, b) => [
    {A: 'Lia', B: 'Țup', u: 'morcovi', many: 'mulți', text: t`Căprioara Lia are ${N(a, 'morcovi')}. Iepurașul Țup are ${K(`cu ${d} mai mulți`, '+')}.`,
     ask: 'Câți morcovi are Țup?', ans: `Țup are ${de(b, 'morcovi')}.`},
    {A: 'Rebe', B: 'Moșul', u: 'bulgări', many: 'mulți', text: t`Rebe a făcut ${N(a, 'bulgări de zăpadă')}. Moș Nicolae a făcut ${K(`cu ${d} mai mulți`, '+')}.`,
     ask: 'Câți bulgări a făcut Moș Nicolae?', ans: `Moș Nicolae a făcut ${de(b, 'bulgări de zăpadă')}.`},
    {A: 'Patinaj', B: 'Săniuș', u: 'copii', many: 'mulți', text: t`Pe lac patinează ${N(a, 'copii')}. La săniuș sunt ${K(`cu ${d} mai mulți`, '+')} copii.`,
     ask: 'Câți copii sunt la săniuș?', ans: `La săniuș sunt ${de(b, 'copii')}.`}
  ]);

  P[11] = () => lessProblem('less', pick(() => ({a: R(25, 68), d: R(5, 19)}), o => o.a - o.d >= 8 && borrows(o.a, o.d) <= 1), (a, d, b) => [
    {A: 'Patinaj', B: 'Săniuș', u: 'copii', few: 'puțini', text: t`Pe lac patinează ${N(a, 'copii')}. La săniuș sunt ${K(`cu ${d} mai puțini`, '-')}.`,
     ask: 'Câți copii sunt la săniuș?', ans: `La săniuș sunt ${de(b, 'copii')}.`},
    {A: 'Riri', B: 'Lili', u: 'alune', few: 'puține', text: t`Veverița Riri are ${N(a, 'alune')}. Veverița Lili are ${K(`cu ${d} mai puține`, '-')}.`,
     ask: 'Câte alune are Lili?', ans: `Lili are ${de(b, 'alune')}.`},
    {A: 'Roșii', B: 'Galbene', u: 'mere', few: 'puține', text: t`Moș Nicolae are ${N(a, 'mere')} roșii și ${K(`cu ${d} mai puține`, '-')} mere galbene.`,
     ask: 'Câte mere galbene are?', ans: `Moș Nicolae are ${de(b, 'mere')} galbene.`}
  ]);

  P[12] = () => diffProblem('diff', pick(() => ({a: R(30, 90), b: R(12, 60)}), o => o.a - o.b >= 6 && borrows(o.a, o.b) <= 1), (a, b, d) => [
    {A: 'Veverița', B: 'Ursulețul', u: 'alune', text: t`Veverița are ${N(a, 'alune')}, iar ursulețul are ${N(b, 'alune')}.`,
     ask: t`${K('Cu câte', '-')} alune are veverița mai multe decât ursulețul?`, ans: `Veverița are cu ${de(d, 'alune')} mai multe decât ursulețul.`},
    {A: 'Moșul', B: 'Rebe', u: 'pași', text: t`Moș Nicolae a făcut ${N(a, 'pași')} prin zăpadă, iar Rebe a făcut ${N(b, 'pași')}.`,
     ask: t`${K('Cu câți', '-')} pași mai mult a făcut Moș Nicolae?`, ans: `Moș Nicolae a făcut cu ${de(d, 'pași')} mai mult decât Rebe.`}
  ]);

  P[13] = () => moreProblem('more_1000', pick(() => ({a: R(110, 540), d: R(20, 180)}), o => o.a + o.d <= 999 && carries(o.a, o.d) <= 1), (a, d, b) => [
    {A: 'Luni', B: 'Marți', u: 'scrisori', many: 'multe', text: t`Luni, Moș Nicolae a primit ${N(a, 'scrisori')}. Marți a primit ${K(`cu ${d} mai multe`, '+')}.`,
     ask: 'Câte scrisori a primit marți?', ans: `Marți, Moș Nicolae a primit ${de(b, 'scrisori')}.`},
    {A: 'Dimineața', B: 'Seara', u: 'pași', many: 'mulți', text: t`Dimineața, Moș Nicolae a făcut ${N(a, 'pași')}. Seara a făcut ${K(`cu ${d} mai mulți`, '+')}.`,
     ask: 'Câți pași a făcut seara?', ans: `Seara, Moș Nicolae a făcut ${de(b, 'pași')}.`}
  ]);

  P[14] = () => lessProblem('less_1000', pick(() => ({a: R(300, 900), d: R(50, 250)}), o => o.a - o.d >= 100 && borrows(o.a, o.d) <= 1), (a, d, b) => [
    {A: 'De mentă', B: 'De fructe', u: 'bomboane', few: 'puține', text: t`Moș Nicolae are ${N(a, 'bomboane')} de mentă și ${K(`cu ${d} mai puține`, '-')} bomboane de fructe.`,
     ask: 'Câte bomboane de fructe are?', ans: `Moș Nicolae are ${de(b, 'bomboane')} de fructe.`},
    {A: 'Băieții', B: 'Fetele', u: 'steluțe', few: 'puține', text: t`Băieții din sat au decupat ${N(a, 'steluțe')} pentru brad. Fetele au decupat ${K(`cu ${d} mai puține`, '-')}.`,
     ask: 'Câte steluțe au decupat fetele?', ans: `Fetele au decupat ${de(b, 'steluțe')}.`}
  ]);

  P[15] = () => diffProblem('diff_less', pick(() => ({a: R(40, 98), b: R(15, 80)}), o => o.a - o.b >= 8 && borrows(o.a, o.b) <= 1), (a, b, d) => [
    {A: 'Bradul', B: 'Brăduțul', u: 'crenguțe', text: t`Un brad mare are ${N(a, 'crenguțe')}, iar un brăduț are ${N(b, 'crenguțe')}.`,
     ask: t`${K('Cu câte', '-')} crenguțe are brăduțul ${K('mai puține', '-')}?`, ans: `Brăduțul are cu ${de(d, 'crenguțe')} mai puține.`},
    {A: 'Țup', B: 'Lia', u: 'sărituri', text: t`Iepurașul Țup a făcut în zăpadă ${N(a, 'sărituri')}. Căprioara Lia a făcut ${N(b, 'sărituri')}.`,
     ask: t`${K('Cu câte', '-')} sărituri a făcut Lia ${K('mai puține', '-')}?`, ans: `Lia a făcut cu ${de(d, 'sărituri')} mai puține.`}
  ], true);

  P[16] = () => { // jocuri cu numere: par/impar, vecini, rotunjire
    const k = R(0, 2);
    if(k === 0){
      const n = R(11, 29), even = n % 2 === 0;
      return {kind: 'even_odd', tag: '🔢 Numerele până la 1000',
        text: t`Pe lacul înghețat, ${N(n, 'căprioare')} vor să patineze în perechi, ${K('câte două')}.`,
        ask: 'Rămâne vreo căprioară fără pereche?',
        pic: {t: 'items', groups: [{e: '🦌', n: n, pairs: true}]},
        steps: [choiceStep('Rămâne vreo căprioară fără pereche?', [
          {label: 'Nu, toate au pereche', ok: even, why: `${n} se termină în ${n % 10}, deci este număr IMPAR: una rămâne singură. 🦌`},
          {label: 'Da, rămâne una singură', ok: !even, why: `${n} se termină în ${n % 10}, deci este număr PAR: toate au pereche. 🦌`}
        ], `${n} este număr ${even ? 'PAR' : 'IMPAR'}, deci ${even ? 'toate căprioarele au pereche' : 'rămâne o căprioară fără pereche'}.`)],
        answer: even ? 'Toate căprioarele au pereche.' : 'Rămâne o căprioară fără pereche.',
        hint: 'Numerele PARE se termină în 0, 2, 4, 6 sau 8: atunci toți au pereche. Numerele IMPARE se termină în 1, 3, 5, 7 sau 9: atunci rămâne unul singur.'};
    }
    if(k === 1){
      const n = R(0, 1) ? R(1, 9) * 100 + C([9, 99, 19, 49]) : R(101, 989);
      const opts = shuffle(uniq([n + 1, n - 1, n + 10, n + 2]));
      return {kind: 'neighbor', tag: '🔢 Numerele până la 1000',
        text: t`Moș Nicolae a ajuns la casa cu numărul ${N(n)}. Bunica Ana locuiește în casa vecină, cu numărul ${K('mai mare cu 1')}.`,
        ask: 'Ce număr are casa bunicii Ana?',
        pic: {t: 'eq', items: [n, '→', '?']},
        steps: [choiceStep('Ce număr are casa bunicii Ana?', opts.map(x => ({label: String(x), ok: x === n + 1,
          why: x === n - 1 ? `${x} este vecinul MAI MIC. Noi căutăm vecinul mai mare! 🏠` : `Vecinul mai mare este cu 1 mai mare decât ${n}, nu cu ${x - n}. 🏠`})),
          `Vecinul mai mare al lui ${n} este ${n + 1}.`)],
        answer: `Bunica Ana locuiește la numărul ${n + 1}.`,
        hint: 'Vecinul mai mare al unui număr vine imediat după el: îi adăugăm 1. Atenție când trecem peste zeci sau sute: după 299 vine 300!'};
    }
    const n = pick(() => R(121, 989), x => x % 10 !== 0), r = Math.round(n / 10) * 10;
    const opts = shuffle(uniq([r, r + 10, r - 10, r === n - n % 10 ? r + 10 : n - n % 10]));
    return {kind: 'round', tag: '🔢 Numerele până la 1000',
      text: t`Până la pod mai sunt ${N(n, 'm', 1)}. Moș Nicolae spune un număr rotund: ${K('rotunjește la zeci')}.`,
      ask: 'Cam câți metri mai sunt până la pod?',
      pic: {t: 'eq', items: [n, '≈', '?']},
      steps: [choiceStep('Cam câți metri mai sunt?', opts.map(x => ({label: 'cam ' + x + ' m', ok: x === r,
        why: `Uită-te la cifra unităților din ${n}: este ${n % 10}. ${n % 10 >= 5 ? 'De la 5 în sus urcăm la zecea următoare.' : 'Sub 5 rămânem la zecea de dinainte.'} 📏`})),
        `${n} rotunjit la zeci este ${r}.`)],
      answer: `Până la pod mai sunt cam ${r} m.`,
      hint: 'Ne uităm la cifra unităților: 0, 1, 2, 3, 4 → rămânem la zecea mai mică; 5, 6, 7, 8, 9 → urcăm la zecea mai mare.'};
  };

  P[17] = () => { // cu … mai mult, apoi împreună (doi pași)
    const o = pick(() => ({a: R(15, 40), d: R(4, 15)}), o => 2 * o.a + o.d <= 99 && carries(o.a, o.d) <= 1);
    const a = o.a, d = o.d, b = a + d, s = a + b;
    const v = C([
      {A: 'Rebe', B: 'Moșul', u: 'conuri', text: t`Rebe a strâns ${N(a, 'conuri')} de brad. Moș Nicolae a strâns ${K(`cu ${d} mai multe`, '+')}.`,
       ask: t`Câte conuri au strâns ${K('împreună', '+')}?`, q1: 'Câte conuri a strâns Moș Nicolae?', ans: `Împreună au strâns ${de(s, 'conuri')}.`},
      {A: 'Riri', B: 'Lili', u: 'alune', text: t`Veverița Riri a ascuns ${N(a, 'alune')}. Veverița Lili a ascuns ${K(`cu ${d} mai multe`, '+')}.`,
       ask: t`Câte alune au ascuns ${K('împreună', '+')}?`, q1: 'Câte alune a ascuns Lili?', ans: `Împreună au ascuns ${de(s, 'alune')}.`}
    ]);
    return {kind: 'more_total', tag: '🧩 Problemă în doi pași', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: v.A, segs: [{v: a, txt: a}]},
        {name: v.B, segs: [{v: a, txt: a, cls: 'ghost'}, {v: d, txt: '+' + d, cls: 'plus'}], end: '?'}], foot: 'Împreună: ?'},
      steps: [opStep(v.q1, a, '+', d, v.u), opStep(v.ask, a, '+', b, v.u)],
      answer: v.ans,
      hint: `Problemă în doi pași! ÎNTÂI aflăm cât are ${v.B} („cu ${d} mai mult” → adunăm). APOI adunăm ce au amândoi.`};
  };

  P[18] = () => { // câte au fost la început?
    const o = pick(() => ({r: R(20, 70), g: R(11, 35)}), o => o.r + o.g <= 99);
    const r = o.r, g = o.g, s = r + g;
    const v = C([
      {u: 'morcovi', gave: 'dea', sr: 'rămași', sg: 'dați', text: t`Moș Nicolae a dat iepurașilor ${N(g, 'morcovi')}. I-au mai rămas ${N(r, 'morcovi')}.`,
       ask: t`Câți morcovi a avut ${K('la început')}?`, ans: `La început, Moș Nicolae a avut ${de(s, 'morcovi')}.`},
      {u: 'vrăbiuțe', gave: 'zboare', sr: 'rămase', sg: 'zburate', text: t`De pe gardul cabanei au zburat ${N(g, 'vrăbiuțe')}. Pe gard au rămas ${N(r, 'vrăbiuțe')}.`,
       ask: t`Câte vrăbiuțe erau pe gard ${K('la început')}?`, ans: `La început, pe gard erau ${de(s, 'vrăbiuțe')}.`},
      {u: 'bomboane', gave: 'dea', sr: 'rămase', sg: 'date', text: t`Rebe a dat colegilor ${N(g, 'bomboane')} și i-au mai rămas ${N(r, 'bomboane')}.`,
       ask: t`Câte bomboane a avut Rebe ${K('la început')}?`, ans: `La început, Rebe a avut ${de(s, 'bomboane')}.`}
    ]);
    return {kind: 'start', tag: '🔁 Câte au fost la început?', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{segs: [{v: r, txt: r, sub: v.sr}, {v: g, txt: g, sub: v.sg, cls: 'minus'}], total: '?'}]},
      steps: [opStep(v.ask, r, '+', g, v.u, {'-': `Căutăm câte erau LA ÎNCEPUT, înainte să ${v.gave}. Atunci erau MAI MULTE: cele rămase + cele plecate. ADUNĂM! ➕`})],
      answer: v.ans,
      hint: 'La început erau și cele care au plecat, și cele care au rămas. Le punem la loc împreună, deci ADUNĂM.'};
  };

  P[19] = () => { // a dat de două ori: câte au rămas? (doi pași)
    const o = pick(() => ({T: R(60, 99), x: R(11, 30), y: R(10, 25)}), o => o.x + o.y <= o.T - 8 && carries(o.x, o.y) <= 1);
    const T = o.T, x = o.x, y = o.y, g = x + y, r = T - g;
    const v = C([
      {u: 'bomboane', text: t`Moș Nicolae avea ${N(T, 'bomboane')}. ${K('A dat', '-')} ${N(x, 'bomboane')} copiilor de la cabană și ${N(y, 'bomboane')} copiilor de la moară.`,
       q1: 'Câte bomboane a dat în total?', ask: t`Câte bomboane ${K('i-au rămas', '-')}?`, ans: `Lui Moș Nicolae i-au rămas ${de(r, 'bomboane')}.`},
      {u: 'mere', text: t`În sac erau ${N(T, 'mere')}. Moș Nicolae ${K('a dat', '-')} ${N(x, 'mere')} căprioarelor și ${N(y, 'mere')} unui căluț.`,
       q1: 'Câte mere a dat în total?', ask: t`Câte mere ${K('au rămas', '-')} în sac?`, ans: `În sac au rămas ${de(r, 'mere')}.`}
    ]);
    return {kind: 'two_sub', tag: '🧩 Problemă în doi pași', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{segs: [{v: x, txt: x, cls: 'minus'}, {v: y, txt: y, cls: 'minus'}, {v: r, txt: '?'}], total: T}]},
      steps: [opStep(v.q1, x, '+', y, v.u), opStep(v.ask, T, '-', g, v.u)],
      answer: v.ans,
      hint: 'Doi pași: ÎNTÂI aflăm câte a dat în total (adunăm cele două grămezi). APOI scădem din câte avea la început.'};
  };

  // ===================== 🌉 Capitolul 3: Podul și moara — bani, măsuri și timp =====================
  const GOODS = [{e: '🍪', n: 'o turtă dulce'}, {e: '🔔', n: 'un clopoțel'}, {e: '🧣', n: 'un fular'},
    {e: '🧤', n: 'o pereche de mănuși'}, {e: '📚', n: 'o carte de povești'}, {e: '🕯️', n: 'o lumânare parfumată'}, {e: '🛷', n: 'o săniuță de jucărie'}];
  function measure(kind, tag, unit, list){ // o operație cu unități de măsură
    const v = C(list);
    const o = pick(v.gen, v.ok), r = v.op === '+' ? o.a + o.b : o.a - o.b;
    const tx = v.text(o.a, o.b);
    return {kind: kind, tag: tag, text: tx.text, ask: tx.ask,
      pic: v.op === '+' ? barsAdd(o.a, o.b) : barsSub(o.a, o.b),
      steps: [opStep(tx.ask, o.a, v.op, o.b, v.unit || unit)], answer: tx.ans(r), hint: v.hint};
  }

  P[20] = () => { // restul la plată
    const note = C([50, 100]), price = pick(() => R(note === 50 ? 12 : 25, note - 6), p => p % 10 !== 0), r = note - price, g = C(GOODS);
    return {kind: 'change', tag: '💰 Bani',
      text: t`La târgul de lângă pod, Moș Nicolae cumpără ${g.n} ${g.e} care costă ${N(price, 'lei')}. Plătește cu o bancnotă de ${N(note, 'lei')}.`,
      ask: t`Cât ${K('rest', '-')} primește?`,
      pic: {t: 'money', notes: [note], items: [{e: g.e, p: price}]},
      steps: [opStep('Cât rest primește?', note, '-', price, 'lei', {'+': 'Restul este mai mic decât bancnota! RESTUL = banii dați − prețul, deci SCĂDEM. ➖'})],
      answer: `Moș Nicolae primește rest ${lei(r)}.`,
      hint: 'RESTUL = cât a dat − cât costă. Deci SCĂDEM prețul din bancnotă.'};
  };

  P[21] = () => { // îi ajung banii?
    const money = C([50, 60, 80, 100]), enough = R(0, 1) === 0;
    const o = pick(() => ({p1: R(11, 49), p2: R(9, 39)}), o => {
      const s = o.p1 + o.p2;
      return s <= 99 && carries(o.p1, o.p2) <= 1 && (enough ? s <= money && s >= money - 25 : s > money && s <= money + 25);
    });
    const s = o.p1 + o.p2, gg = shuffle(GOODS.slice()), g1 = gg[0], g2 = gg[1];
    const ok = s <= money, sign = s < money ? '<' : s === money ? '=' : '>';
    return {kind: 'enough', tag: '💰 Bani',
      text: t`Rebe are ${N(money, 'lei')}. Vrea să cumpere ${g1.n} ${g1.e} cu ${N(o.p1, 'lei')} și ${g2.n} ${g2.e} cu ${N(o.p2, 'lei')}.`,
      ask: t`${K('Îi ajung banii')}?`,
      pic: {t: 'money', wallet: money, items: [{e: g1.e, p: o.p1}, {e: g2.e, p: o.p2}]},
      steps: [
        opStep('Cât costă cele două lucruri?', o.p1, '+', o.p2, 'lei'),
        choiceStep('Îi ajung banii?', [
          {label: '✅ Da', ok: ok, why: `Totul costă ${lei(s)}, dar Rebe are doar ${lei(money)}: ${s} > ${money}. 💰`},
          {label: '❌ Nu', ok: !ok, why: `Rebe are ${lei(money)}, iar totul costă ${lei(s)}: ${s} ${sign} ${money}, deci îi ajung! 💰`}
        ], `${ok ? 'Da' : 'Nu'}, pentru că ${lei(s)} ${sign} ${lei(money)}.`)
      ],
      answer: ok ? `Da, îi ajung banii: totul costă ${lei(s)}, iar Rebe are ${lei(money)}.` : `Nu, nu îi ajung banii: totul costă ${lei(s)}, iar Rebe are doar ${lei(money)}.`,
      hint: 'ÎNTÂI aflăm cât costă totul (adunăm prețurile). APOI comparăm cu banii lui Rebe: dacă totul costă mai puțin sau la fel, îi ajung.'};
  };

  P[22] = () => measure('kg', '⚖️ Măsurăm', 'kg', [
    {op: '-', gen: () => ({a: R(35, 95), b: R(12, 40)}), ok: o => o.a - o.b >= 10 && borrows(o.a, o.b) <= 1,
     hint: 'Kilogramul (kg) arată cât de greu e ceva. Morarul a dat o parte din făină, deci îi rămâne mai puțină: SCĂDEM.',
     text: (a, b) => ({text: t`Morarul avea ${N(a, 'kg', 1)} de făină. A dat brutarului din sat ${N(b, 'kg', 1)}.`,
       ask: t`Câte kilograme de făină ${K('i-au rămas', '-')}?`, ans: r => `Morarului i-au rămas ${r} kg de făină.`})},
    {op: '+', gen: () => ({a: R(8, 30), b: R(6, 25)}), ok: o => o.a + o.b <= 50,
     hint: 'Kilogramul (kg) arată cât de greu e ceva. Punem sacii împreună, deci ADUNĂM kilogramele.',
     text: (a, b) => ({text: t`Moș Nicolae cară un sac cu mere de ${N(a, 'kg', 1)} și un sac cu nuci de ${N(b, 'kg', 1)}.`,
       ask: t`Câte kilograme cară ${K('în total', '+')}?`, ans: r => `Moș Nicolae cară în total ${r} kg.`})}
  ]);

  P[23] = () => measure('litri', '⚖️ Măsurăm', 'l', [
    {op: '+', gen: () => ({a: R(6, 30), b: R(5, 25)}), ok: o => o.a + o.b <= 50,
     hint: 'Litrul (l) măsoară lichidele: apă, lapte, suc. Bunica a mai turnat lapte, deci ADUNĂM litrii.',
     text: (a, b) => ({text: t`Bunica a pus în cazan ${N(a, 'l', 1)} de lapte pentru cozonaci, apoi ${K('încă', '+')} ${N(b, 'l', 1)}.`,
       ask: 'Câți litri de lapte sunt acum în cazan?', ans: r => `În cazan sunt acum ${r} l de lapte.`})},
    {op: '-', gen: () => ({a: R(50, 100), b: R(15, 45)}), ok: o => o.a - o.b >= 10 && borrows(o.a, o.b) <= 1,
     hint: 'Litrul (l) măsoară lichidele: apă, lapte, suc. Morarul a folosit o parte din apă, deci SCĂDEM.',
     text: (a, b) => ({text: t`Într-un butoi de lângă moară erau ${N(a, 'l', 1)} de apă. Morarul ${K('a folosit', '-')} ${N(b, 'l', 1)}.`,
       ask: 'Câți litri de apă au rămas în butoi?', ans: r => `În butoi au rămas ${r} l de apă.`})}
  ]);

  P[24] = () => measure('lungimi', '⚖️ Măsurăm', '', [
    {op: '-', unit: 'm', gen: () => ({a: R(30, 90), b: R(11, 60)}), ok: o => o.a - o.b >= 8 && borrows(o.a, o.b) <= 1,
     hint: 'Metrul (m) măsoară lungimi. Din tot podul scădem bucata pe care a mers-o deja: SCĂDEM.',
     text: (a, b) => ({text: t`Podul de lemn are ${N(a, 'm', 1)}. Moș Nicolae a mers deja ${N(b, 'm', 1)} pe pod.`,
       ask: t`Câți metri ${K('mai are', '-')} până la capătul podului?`, ans: r => `Moș Nicolae mai are ${r} m până la capătul podului.`})},
    {op: '+', unit: 'cm', gen: () => ({a: R(45, 80), b: R(12, 30)}), ok: o => carries(o.a, o.b) <= 1,
     hint: 'Centimetrul (cm) măsoară lungimi mici. „Mai lung cu” înseamnă că adăugăm: ADUNĂM.',
     text: (a, b) => ({text: t`Fularul lui Rebe are ${N(a, 'cm', 1)}. Fularul lui Moș Nicolae este ${K(`cu ${b} cm mai lung`, '+')}.`,
       ask: 'Ce lungime are fularul lui Moș Nicolae?', ans: r => `Fularul lui Moș Nicolae are ${r} cm.`})}
  ]);

  P[25] = () => { // ceasul
    const k = R(0, 2);
    if(k < 2){
      const dur = R(2, 3), h = R(1, 12 - dur), end = h + dur, back = k === 1;
      return {kind: back ? 'clock_back' : 'clock', tag: '🕒 Timpul',
        text: back ? t`Moș Nicolae a ajuns la dealul cu sănii la ${K('ora ' + end)}. A mers pe drum ${N(dur, 'ore')}.`
                   : t`Moș Nicolae pleacă de la moară la ${K('ora ' + h)}. Merge ${N(dur, 'ore')} până la dealul cu sănii.`,
        ask: back ? 'La ce oră a plecat?' : 'La ce oră ajunge?',
        pic: {t: 'clock', h: back ? end : h, m: 0},
        steps: [opStep(back ? 'La ce oră a plecat?' : 'La ce oră ajunge?', back ? end : h, back ? '-' : '+', dur, '',
          back ? {'+': `A plecat ÎNAINTE să ajungă, deci mai devreme: ora e mai mică. SCĂDEM orele de mers. ➖`}
               : {'-': `Ajunge DUPĂ ce merge, deci mai târziu: ora e mai mare. ADUNĂM orele de mers. ➕`})],
        answer: back ? `Moș Nicolae a plecat la ora ${h}.` : `Moș Nicolae ajunge la ora ${end}.`,
        hint: back ? 'Ca să aflăm când a PLECAT, ne întoarcem în timp: din ora la care a ajuns scădem orele de mers.'
                   : 'Ca să aflăm când AJUNGE, mergem înainte în timp: la ora de plecare adunăm orele de mers. Acul mic arată ora.'};
    }
    const h = R(1, 10);
    const opts = shuffle([h + ' și jumătate', h + ' și un sfert', (h + 1) + ' fix', (h + 1) + ' și jumătate']);
    return {kind: 'clock_half', tag: '🕒 Timpul',
      text: t`Moș Nicolae pleacă de pe pod la ${K('ora ' + h)}. Până la moară merge ${K('o jumătate de oră')}.`,
      ask: 'La ce oră ajunge la moară?',
      pic: {t: 'clock', h: h, m: 0},
      steps: [choiceStep('La ce oră ajunge la moară?', opts.map(o => ({label: 'ora ' + o, ok: o === h + ' și jumătate',
        why: 'O jumătate de oră înseamnă 30 de minute: acul mare face o jumătate de cerc, de la 12 până la 6. 🕒'})),
        `Ora ${h} + o jumătate de oră = ${h} și jumătate (${h}:30).`)],
      answer: `Moș Nicolae ajunge la moară la ${h} și jumătate.`,
      hint: 'O oră are 60 de minute. O jumătate de oră are 30 de minute: acul mare merge de la 12 până la 6.'};
  };

  P[26] = () => { // zilele săptămânii
    const D = ['luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică'];
    if(R(0, 1) === 0){
      const i = R(0, 6), k = R(2, 4), ans = D[(i + k) % 7];
      const opts = shuffle(uniq([ans, D[(i + k + 1) % 7], D[(i + k + 6) % 7], D[i]]));
      return {kind: 'days', tag: '📅 Zilele săptămânii',
        text: t`Azi este ${K(D[i])}. Moș Nicolae îi promite lui Rebe că vine din nou ${K('peste ' + k + ' zile')}.`,
        ask: 'În ce zi vine din nou Moș Nicolae?',
        pic: {t: 'week', today: i},
        steps: [choiceStep('În ce zi vine din nou?', opts.map(d => ({label: d, ok: d === ans,
          why: `Pornește de la ${D[i]} și numără ${k} zile înainte, pe rând: ${D[(i + 1) % 7]}, ${D[(i + 2) % 7]}… 📅`})),
          `Peste ${k} zile de ${D[i]} este ${ans}.`)],
        answer: `Moș Nicolae vine din nou ${ans}.`,
        hint: 'Zilele săptămânii, în ordine: luni, marți, miercuri, joi, vineri, sâmbătă, duminică. După duminică vine iar luni. Numără înainte câte o zi.'};
    }
    const extra = R(0, 1) === 0 ? 7 : R(2, 6), two = extra === 7;
    return {kind: 'weeks', tag: '📅 Zilele săptămânii',
      text: two ? t`Ursulețul Bubu doarme iarna. A dormit deja ${K('2 săptămâni')}. O săptămână are ${N(7, 'zile')}.`
                : t`Ursulețul Bubu doarme iarna. A dormit deja ${K('o săptămână')} și încă ${N(extra, 'zile')}. O săptămână are ${N(7, 'zile')}.`,
      ask: 'Câte zile a dormit Bubu?',
      pic: {t: 'week', today: -1},
      steps: [opStep('Câte zile a dormit Bubu?', 7, '+', extra, 'zile')],
      answer: `Bubu a dormit ${de(7 + extra, 'zile')}.`,
      hint: two ? 'O săptămână are 7 zile. Două săptămâni înseamnă 7 zile și încă 7 zile: ADUNĂM.' : `O săptămână are 7 zile. Apoi au mai trecut ${extra} zile: ADUNĂM.`};
  };

  P[27] = () => { // proba
    if(R(0, 1) === 0){
      const o = pick(() => ({a: R(250, 980), b: R(110, 240)}), o => borrows(o.a, o.b) <= 1 && o.a - o.b >= 100);
      const a = o.a, b = o.b, d = a - b;
      return {kind: 'proba_sub', tag: '🔍 Proba',
        text: t`Morarul a socotit câți saci de făină mai are: ${K(`${a} − ${b} = ${d}`)}. Moș Nicolae îl ajută să ${K('facă proba')}.`,
        ask: 'Este corect calculul morarului?',
        pic: {t: 'eq', items: [{v: a, l: 'descăzut'}, '−', {v: b, l: 'scăzător'}, '=', {v: d, l: 'diferență'}]},
        steps: [
          choiceStep('Cum facem proba scăderii?', shuffle([
            {label: `${d} + ${b}`, ok: true},
            {label: `${a} + ${b}`, ok: false, why: `La proba scăderii adunăm DIFERENȚA (${d}) cu SCĂZĂTORUL (${b}), nu descăzutul. 🔍`},
            {label: `${d} − ${b}`, ok: false, why: 'Proba scăderii se face prin ADUNARE: diferența + scăzătorul. 🔍'}
          ])),
          calcStep('Calculăm proba:', d, '+', b, '')
        ],
        answer: `Proba iese: ${d} + ${b} = ${a}. Morarul a socotit corect!`,
        hint: 'Proba scăderii: DIFERENȚA + SCĂZĂTORUL = DESCĂZUTUL. Dacă obținem numărul de la început, calculul e corect.'};
    }
    const o = pick(() => ({a: R(120, 560), b: R(110, 390)}), o => carries(o.a, o.b) <= 1 && o.a + o.b <= 999);
    const a = o.a, b = o.b, s = a + b;
    return {kind: 'proba_add', tag: '🔍 Proba',
      text: t`Rebe a socotit câte scrisori a primit Moș Nicolae: ${K(`${a} + ${b} = ${s}`)}. Acum vrea să ${K('facă proba')}.`,
      ask: 'Este corect calculul lui Rebe?',
      pic: {t: 'eq', items: [{v: a, l: 'termen'}, '+', {v: b, l: 'termen'}, '=', {v: s, l: 'sumă'}]},
      steps: [
        choiceStep('Cum facem proba adunării?', shuffle([
          {label: `${s} − ${b}`, ok: true},
          {label: `${s} + ${b}`, ok: false, why: `La proba adunării SCĂDEM din sumă (${s}) un termen (${b}). 🔍`},
          {label: `${a} − ${b}`, ok: false, why: `Pornim de la SUMĂ (${s}) și scădem un termen. 🔍`}
        ])),
        calcStep('Calculăm proba:', s, '-', b, '')
      ],
      answer: `Proba iese: ${s} − ${b} = ${a}. Rebe a socotit corect!`,
      hint: 'Proba adunării prin scădere: SUMA − un TERMEN = celălalt TERMEN. Dacă obținem celălalt termen, calculul e corect.'};
  };

  P[28] = () => { // date dintr-un tabel
    const days = ['Luni', 'Marți', 'Miercuri'];
    const v = pick(() => [R(105, 380), R(105, 380), R(105, 380)], v => uniq(v).length === 3 && carries(v[0], v[1]) <= 1 && v[2] - v[0] >= 20 && borrows(v[2], v[0]) <= 1);
    const pic = {t: 'table', head: ['', days[0], days[1], days[2]], rows: [['✉️ Scrisori', v[0], v[1], v[2]]]};
    if(R(0, 1) === 0){
      const s = v[0] + v[1];
      return {kind: 'table_sum', tag: '📊 Tabel', text: t`În tabel scrie câte scrisori a primit Moș Nicolae în fiecare zi.`,
        ask: t`Câte scrisori a primit luni și marți, ${K('împreună', '+')}?`, pic: pic,
        steps: [opStep('Câte scrisori a primit luni și marți?', v[0], '+', v[1], 'scrisori')],
        answer: `Luni și marți, Moș Nicolae a primit ${de(s, 'scrisori')}.`,
        hint: 'Caută în tabel numărul de luni și numărul de marți. Le punem împreună, deci ADUNĂM.'};
    }
    const d = v[2] - v[0];
    return {kind: 'table_diff', tag: '📊 Tabel', text: t`În tabel scrie câte scrisori a primit Moș Nicolae în fiecare zi.`,
      ask: t`${K('Cu câte', '-')} scrisori a primit mai multe miercuri decât luni?`, pic: pic,
      steps: [opStep('Cu câte scrisori a primit mai multe miercuri?', v[2], '-', v[0], 'scrisori')],
      answer: `Miercuri, Moș Nicolae a primit cu ${de(d, 'scrisori')} mai multe decât luni.`,
      hint: 'Caută în tabel numărul de miercuri și numărul de luni. „Cu cât mai mult?” aflăm prin SCĂDERE: numărul mare − numărul mic.'};
  };

  P[29] = () => { // cumpărături și rest (doi pași)
    const o = pick(() => ({p1: R(21, 55), p2: R(11, 35)}), o => o.p1 + o.p2 <= 90 && carries(o.p1, o.p2) <= 1 && (o.p1 + o.p2) % 10 !== 0);
    const s = o.p1 + o.p2, r = 100 - s, gg = shuffle(GOODS.slice()), g1 = gg[0], g2 = gg[1];
    return {kind: 'shop_change', tag: '🧩 Problemă în doi pași',
      text: t`La târg, Moș Nicolae cumpără ${g1.n} ${g1.e} cu ${N(o.p1, 'lei')} și ${g2.n} ${g2.e} cu ${N(o.p2, 'lei')}. Plătește cu o bancnotă de ${N(100, 'lei')}.`,
      ask: t`Cât ${K('rest', '-')} primește?`,
      pic: {t: 'money', notes: [100], items: [{e: g1.e, p: o.p1}, {e: g2.e, p: o.p2}]},
      steps: [opStep('Cât costă cele două lucruri?', o.p1, '+', o.p2, 'lei'), opStep('Cât rest primește?', 100, '-', s, 'lei')],
      answer: `Moș Nicolae primește rest ${lei(r)}.`,
      hint: 'Doi pași: ÎNTÂI aflăm cât costă totul (adunăm prețurile). APOI aflăm restul: bancnota − cât costă totul.'};
  };

  // ===================== 🛷 Capitolul 4: Dealul cu sănii — înmulțim grupe egale =====================
  const MULOPS = ['+', '*'];
  const mulWhy = (k, n, what) => ({'+': `Avem ${k} grupe la fel, cu câte ${n} ${what}: ${rep(n, k)}. Mai scurt: ${k} × ${n}. ÎNMULȚIM! ✖️`});

  P[30] = () => { // grupe egale
    const k = R(3, 5), n = R(2, 5);
    const v = C([
      {u: 'copii', e: '🧒', box: '🛷', text: t`Pe dealul cu sănii sunt ${N(k, 'sănii')}. Pe fiecare sanie stau ${K('câte ' + n, '*')} copii.`,
       ask: 'Câți copii sunt pe sănii?', ans: `Pe sănii sunt ${de(k * n, 'copii')}.`},
      {u: 'mere', e: '🍎', box: '🧺', text: t`Moș Nicolae are ${N(k, 'coșulețe')}. În fiecare coșuleț sunt ${K('câte ' + n, '*')} mere.`,
       ask: 'Câte mere sunt în coșulețe?', ans: `În coșulețe sunt ${de(k * n, 'mere')}.`}
    ]);
    return {kind: 'groups', tag: '✖️ Grupe egale', text: v.text, ask: v.ask,
      pic: {t: 'groups', k: k, n: n, e: v.e, box: v.box},
      steps: [opStep(v.ask, k, '*', n, v.u, mulWhy(k, n, v.u), MULOPS)], answer: v.ans,
      hint: `Avem ${k} grupe LA FEL, cu câte ${n} în fiecare. Putem aduna: ${rep(n, k)}. Mai scurt, ÎNMULȚIM: ${k} × ${n} („de ${k} ori câte ${n}”).`};
  };

  P[31] = () => { // perechi de ghetuțe
    const k = R(4, 9);
    return {kind: 'pairs', tag: '✖️ Grupe egale',
      text: t`În sat sunt ${N(k, 'copii')}. Fiecare copil a pus la fereastră ${K('câte 2', '*')} ghetuțe.`,
      ask: 'Câte ghetuțe trebuie să umple Moș Nicolae?',
      pic: {t: 'groups', k: k, n: 2, e: '👢', box: '🧒'},
      steps: [opStep('Câte ghetuțe trebuie să umple?', k, '*', 2, 'ghetuțe', mulWhy(k, 2, 'ghetuțe'), MULOPS)],
      answer: `Moș Nicolae trebuie să umple ${de(k * 2, 'ghetuțe')}.`,
      hint: `Fiecare copil are 2 ghetuțe. ${k} copii cu câte 2 ghetuțe: de ${k} ori câte 2, adică ${k} × 2.`};
  };

  P[32] = () => { // dublul
    const n = R(3, 10);
    const v = C([
      {A: 'Țup', B: 'Lia', u: 'morcovi', text: t`Iepurașul Țup are ${N(n, 'morcovi')}. Căprioara Lia are ${K('dublul', '*')} acestui număr.`,
       ask: 'Câți morcovi are Lia?', ans: `Lia are ${de(2 * n, 'morcovi')}.`},
      {A: 'Rebe', B: 'Moșul', u: 'bulgări', text: t`Rebe a făcut ${N(n, 'bulgări de zăpadă')}. Moș Nicolae a făcut ${K('dublul', '*')} acestui număr.`,
       ask: 'Câți bulgări a făcut Moș Nicolae?', ans: `Moș Nicolae a făcut ${de(2 * n, 'bulgări de zăpadă')}.`}
    ]);
    return {kind: 'double', tag: '✖️ Dublul', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: v.A, segs: [{v: n, txt: n}]}, {name: v.B, segs: [{v: n, txt: n}, {v: n, txt: n}], end: '?'}]},
      steps: [opStep(v.ask, 2, '*', n, v.u, {'+': `Dublul nu înseamnă „plus 2”, ci „de 2 ori”: ${n} + ${n} = 2 × ${n}. ÎNMULȚIM! ✖️`}, MULOPS)],
      answer: v.ans,
      hint: `DUBLUL unui număr înseamnă de 2 ori numărul: ${n} + ${n} = 2 × ${n}. În desen, bara „${v.B}” are de 2 ori bucata din bara „${v.A}”.`};
  };

  P[33] = () => { // de k ori mai mult
    const o = pick(() => ({b: R(2, 9), k: R(3, 5)}), o => o.b * o.k <= 45), b = o.b, k = o.k, r = b * k;
    const v = C([
      {A: 'Rebe', B: 'Copiii', u: 'oameni de zăpadă', text: t`Rebe a făcut ${N(b, 'oameni de zăpadă')}. Copiii din sat au făcut ${K(`de ${k} ori mai mulți`, '*')}.`,
       ask: 'Câți oameni de zăpadă au făcut copiii?', ans: `Copiii au făcut ${de(r, 'oameni de zăpadă')}.`},
      {A: 'Lia', B: 'Țup', u: 'steluțe', text: t`Căprioara Lia a găsit ${N(b, 'steluțe')} căzute din cer. Iepurașul Țup a găsit ${K(`de ${k} ori mai multe`, '*')}.`,
       ask: 'Câte steluțe a găsit Țup?', ans: `Țup a găsit ${de(r, 'steluțe')}.`}
    ]);
    return {kind: 'times_more', tag: '✖️ De … ori mai mult', text: v.text, ask: v.ask,
      pic: {t: 'bars', rows: [{name: v.A, segs: [{v: b, txt: b}]}, {name: v.B, segs: Array.from({length: k}, () => ({v: b, txt: b})), end: '?'}]},
      steps: [opStep(v.ask, k, '*', b, v.u === 'oameni de zăpadă' ? 'oameni' : v.u, {'+': `„De ${k} ori mai mult” înseamnă de ${k} ori câte ${b}: ÎNMULȚIM! Nu adunăm ${k}. ✖️`}, MULOPS)],
      answer: v.ans,
      hint: `„De ${k} ori mai mult” înseamnă: luăm numărul ${b} de ${k} ori. În desen, bara „${v.B}” are ${k} bucăți la fel. ÎNMULȚIM: ${k} × ${b}.`};
  };

  P[34] = () => { // picioarele animalelor
    const four = R(0, 2) > 0;
    const it = four ? C([{e: '🦌', pl: 'căprioare', one: 'căprioară', art: 'Căprioarele'}, {e: '🐰', pl: 'iepurași', one: 'iepuraș', art: 'Iepurașii'}, {e: '🐴', pl: 'căluți', one: 'căluț', art: 'Căluții'}])
                    : C([{e: '🐦', pl: 'vrăbiuțe', one: 'vrăbiuță', art: 'Vrăbiuțele'}, {e: '🦉', pl: 'bufnițe', one: 'bufniță', art: 'Bufnițele'}]);
    const legs = four ? 4 : 2, k = four ? R(3, 9) : R(4, 9);
    return {kind: 'legs', tag: '✖️ Grupe egale',
      text: t`În zăpadă se joacă ${N(k, it.pl)}. Fiecare ${it.one} are ${K(legs + ' picioare', '*')}.`,
      ask: 'Câte picioare au în total?',
      pic: {t: 'groups', k: k, e: it.e, label: legs + ' 🦶'},
      steps: [opStep('Câte picioare au în total?', k, '*', legs, 'picioare', mulWhy(k, legs, 'picioare'), MULOPS)],
      answer: `${it.art} au în total ${de(k * legs, 'picioare')}.`,
      hint: `Fiecare are ${legs} picioare. Sunt ${k}: de ${k} ori câte ${legs}, adică ${k} × ${legs}.`};
  };

  P[35] = () => { // preț × bucăți
    const p = R(2, 10), q = R(2, 9);
    const it = C([{e: '🍪', pl: 'turte dulci', one: 'O turtă dulce'}, {e: '🍭', pl: 'acadele', one: 'O acadea'}, {e: '🔔', pl: 'clopoței', one: 'Un clopoțel'}]);
    return {kind: 'price', tag: '💰 Bani și înmulțire',
      text: t`${it.one} costă ${N(p, 'lei')}. Moș Nicolae cumpără ${N(q, it.pl)}.`,
      ask: 'Câți lei plătește?',
      pic: {t: 'groups', k: q, e: it.e, label: p + ' lei'},
      steps: [opStep('Câți lei plătește?', q, '*', p, 'lei', {'+': `Fiecare bucată costă ${p} lei. ${q} bucăți: de ${q} ori câte ${p} lei. ÎNMULȚIM! ✖️`}, MULOPS)],
      answer: `Moș Nicolae plătește ${lei(q * p)}.`,
      hint: `Plătește de ${q} ori câte ${p} lei: ${q} × ${p}.`};
  };

  P[36] = () => { // înmulțim, apoi adunăm
    const o = pick(() => ({k: R(3, 6), n: R(4, 9), e: R(3, 9)}), o => o.k * o.n <= 54), P1 = o.k * o.n;
    return {kind: 'mul_add', tag: '🧩 Problemă în doi pași',
      text: t`Moș Nicolae are ${N(o.k, 'coșulețe')} cu ${K('câte ' + o.n, '*')} mere și ${K('încă', '+')} ${N(o.e, 'mere')} în sac.`,
      ask: t`Câte mere are ${K('în total', '+')}?`,
      pic: {t: 'groups', k: o.k, n: o.n, e: '🍎', box: '🧺', extra: o.e},
      steps: [opStep('Câte mere sunt în coșulețe?', o.k, '*', o.n, 'mere', mulWhy(o.k, o.n, 'mere'), MULOPS),
              opStep('Câte mere are în total?', P1, '+', o.e, 'mere')],
      answer: `Moș Nicolae are în total ${de(P1 + o.e, 'mere')}.`,
      hint: 'Doi pași: ÎNTÂI aflăm câte mere sunt în coșulețe (grupe egale → înmulțim). APOI adunăm și merele din sac.'};
  };

  P[37] = () => { // înmulțim, apoi scădem
    const o = pick(() => ({k: R(3, 6), n: R(3, 8), w: R(3, 15)}), o => o.k * o.n <= 48 && o.k * o.n - o.w >= 5), P1 = o.k * o.n;
    return {kind: 'mul_sub', tag: '🧩 Problemă în doi pași',
      text: t`Pe deal erau ${N(o.k, 'sănii')} cu ${K('câte ' + o.n, '*')} copii. Apoi ${N(o.w, 'copii')} ${K('au plecat', '-')} acasă.`,
      ask: 'Câți copii au rămas pe deal?',
      pic: {t: 'groups', k: o.k, n: o.n, e: '🧒', box: '🛷'},
      steps: [opStep('Câți copii erau pe sănii?', o.k, '*', o.n, 'copii', mulWhy(o.k, o.n, 'copii'), MULOPS),
              opStep('Câți copii au rămas pe deal?', P1, '-', o.w, 'copii')],
      answer: `Pe deal au rămas ${de(P1 - o.w, 'copii')}.`,
      hint: 'Doi pași: ÎNTÂI aflăm câți copii erau pe sănii (grupe egale → înmulțim). APOI scădem copiii care au plecat.'};
  };

  P[38] = () => { // forme din bețișoare
    const tri = R(0, 1) === 0, sides = tri ? 3 : 4, c = tri ? R(3, 9) : R(3, 8);
    const name = tri ? 'triunghiuri' : 'pătrate', one = tri ? 'Un triunghi' : 'Un pătrat';
    return {kind: 'sticks', tag: '🔺 Forme și înmulțire',
      text: t`Rebe face din bețișoare ${N(c, name)}, fiecare separat. ${one} are ${K(sides + ' laturi', '*')}.`,
      ask: 'Câte bețișoare folosește Rebe?',
      pic: {t: 'shapes', shape: tri ? 'triunghi' : 'pătrat', k: c},
      steps: [opStep('Câte bețișoare folosește?', c, '*', sides, 'bețișoare',
        {'+': `${one} are ${sides} laturi, deci ${sides} bețișoare. Sunt ${c} forme: de ${c} ori câte ${sides}. ÎNMULȚIM! ✖️`}, MULOPS)],
      answer: `Rebe folosește ${de(c * sides, 'bețișoare')}.`,
      hint: `Fiecare latură este un bețișor. ${one} are ${sides} laturi. Avem ${c} forme la fel → înmulțim: ${c} × ${sides}.`};
  };

  P[39] = () => { // ce problemă se rezolvă prin a × b?
    const o = pick(() => ({a: R(3, 6), b: R(4, 9)}), o => o.a !== o.b), a = o.a, b = o.b;
    const v = C([
      {u: 'biscuiți', good: `Pe masă sunt ${a} farfurii cu câte ${b} biscuiți. Câți biscuiți sunt?`,
       add: `Pe masă sunt ${a} biscuiți și încă ${b} biscuiți. Câți biscuiți sunt?`,
       sub: `Pe masă erau ${a + b} biscuiți. S-au mâncat ${a}. Câți au rămas?`, ans: `Pe masă sunt ${de(a * b, 'biscuiți')}.`},
      {u: 'bomboane', good: `Moș Nicolae are ${a} cutii cu câte ${b} bomboane. Câte bomboane are?`,
       add: `Moș Nicolae are ${a} bomboane și primește încă ${b}. Câte bomboane are?`,
       sub: `Moș Nicolae avea ${a + b} bomboane și a dat ${a}. Câte i-au rămas?`, ans: `Moș Nicolae are ${de(a * b, 'bomboane')}.`}
    ]);
    return {kind: 'which', tag: '✍️ Alegem problema',
      text: t`Moș Nicolae a scris pe zăpadă: ${K(a + ' × ' + b)}. Rebe trebuie să găsească problema potrivită.`,
      ask: `Care problemă se rezolvă prin ${a} × ${b}?`,
      pic: {t: 'eq', items: [a, '×', b, '=', '?']},
      steps: [
        choiceStep(`Care problemă se rezolvă prin ${a} × ${b}?`, [
          {label: v.good, ok: true},
          {label: v.add, ok: false, why: `Aici punem doar două grămezi împreună: ${a} + ${b}. Nu avem grupe egale! 🔍`},
          {label: v.sub, ok: false, why: `Aici se ia ceva: este o scădere, ${a + b} − ${a}. 🔍`}
        ], v.good),
        calcStep('Rezolvăm problema:', a, '*', b, v.u)
      ],
      answer: v.ans,
      hint: `${a} × ${b} înseamnă „de ${a} ori câte ${b}”: căutăm problema cu ${a} grupe la fel, cu câte ${b} în fiecare.`};
  };

  // ===================== 🏘️ Capitolul 5: Satul copiilor — probleme în doi pași =====================
  P[40] = () => { // a primit, apoi a dat
    const o = pick(() => ({T: R(120, 600), x: R(15, 90), y: R(20, 150)}),
      o => o.T + o.x <= 999 && o.T + o.x - o.y >= 50 && carries(o.T, o.x) <= 1 && borrows(o.T + o.x, o.y) <= 1);
    const S = o.T + o.x, r = S - o.y;
    return {kind: 'add_sub', tag: '🧩 Problemă în doi pași',
      text: t`În sacul lui Moș Nicolae erau ${N(o.T, 'portocale')}. La moară ${K('a mai primit', '+')} ${N(o.x, 'portocale')}, apoi ${K('a pus', '-')} în ghetuțe ${N(o.y, 'portocale')}.`,
      ask: 'Câte portocale au rămas în sac?',
      pic: {t: 'flow', start: o.T, ops: [['+', o.x], ['-', o.y]], e: '🍊'},
      steps: [opStep('Câte portocale avea după ce a primit?', o.T, '+', o.x, 'portocale'), opStep('Câte portocale au rămas în sac?', S, '-', o.y, 'portocale')],
      answer: `În sac au rămas ${de(r, 'portocale')}.`,
      hint: 'Mergem pe rând, ca în poveste: ÎNTÂI a primit (adunăm), APOI a pus în ghetuțe (scădem).'};
  };

  P[41] = () => { // cu … mai puțin, apoi în total
    const o = pick(() => ({a: R(150, 450), d: R(20, 120)}), o => { const b = o.a - o.d; return borrows(o.a, o.d) <= 1 && carries(o.a, b) <= 1 && o.a + b <= 999; });
    const a = o.a, d = o.d, b = a - d, s = a + b;
    return {kind: 'less_total', tag: '🧩 Problemă în doi pași',
      text: t`Băieții din sat i-au scris lui Moș Nicolae ${N(a, 'scrisori')}. Fetele au scris ${K(`cu ${d} mai puține`, '-')}.`,
      ask: t`Câte scrisori au scris ${K('în total', '+')}?`,
      pic: {t: 'bars', rows: [{name: 'Băieții', segs: [{v: a, txt: a}]}, {name: 'Fetele', segs: [{v: b, txt: '?'}, {v: d, txt: '−' + d, cls: 'minus'}]}], foot: 'În total: ?'},
      steps: [opStep('Câte scrisori au scris fetele?', a, '-', d, 'scrisori'), opStep('Câte scrisori au scris în total?', a, '+', b, 'scrisori')],
      answer: `Copiii au scris în total ${de(s, 'scrisori')}.`,
      hint: 'Doi pași: ÎNTÂI aflăm câte scrisori au scris fetele („cu … mai puține” → scădem). APOI adunăm scrisorile băieților și ale fetelor.'};
  };

  P[42] = () => { // cumpărături cu înmulțire
    const o = pick(() => ({q: R(2, 5), p: R(4, 9), m: R(11, 40)}), o => o.q * o.p <= 45 && carries(o.q * o.p, o.m) <= 1);
    const c1 = o.q * o.p, s = c1 + o.m;
    return {kind: 'money_mul', tag: '🧩 Problemă în doi pași',
      text: t`Moș Nicolae cumpără ${N(o.q, 'fulare')} 🧣 cu ${K('câte ' + o.p + ' lei', '*')} și o pereche de mănuși 🧤 cu ${N(o.m, 'lei')}.`,
      ask: t`Câți lei plătește ${K('în total', '+')}?`,
      pic: {t: 'money', items: [{e: '🧣', p: o.p, k: o.q}, {e: '🧤', p: o.m}]},
      steps: [opStep('Cât costă fularele?', o.q, '*', o.p, 'lei'), opStep('Câți lei plătește în total?', c1, '+', o.m, 'lei')],
      answer: `Moș Nicolae plătește în total ${lei(s)}.`,
      hint: 'Doi pași: ÎNTÂI aflăm cât costă fularele (de câte ori câte… → înmulțim). APOI adunăm prețul mănușilor.'};
  };

  P[43] = () => { // de k ori mai mult, apoi în total
    const o = pick(() => ({b: R(3, 9), k: R(2, 4)}), o => o.b + o.b * o.k <= 50), b = o.b, k = o.k, M = b * k;
    return {kind: 'times_total', tag: '🧩 Problemă în doi pași',
      text: t`Rebe a pus într-o ghetuță ${N(b, 'bomboane')}. Moș Nicolae a pus în aceeași ghetuță ${K(`de ${k} ori mai multe`, '*')}.`,
      ask: t`Câte bomboane sunt ${K('în total', '+')} în ghetuță?`,
      pic: {t: 'bars', rows: [{name: 'Rebe', segs: [{v: b, txt: b}]}, {name: 'Moșul', segs: Array.from({length: k}, () => ({v: b, txt: b})), end: '?'}], foot: 'În total: ?'},
      steps: [opStep('Câte bomboane a pus Moș Nicolae?', k, '*', b, 'bomboane'), opStep('Câte bomboane sunt în total?', b, '+', M, 'bomboane')],
      answer: `În ghetuță sunt în total ${de(b + M, 'bomboane')}.`,
      hint: `Doi pași: ÎNTÂI aflăm câte a pus Moș Nicolae („de ${k} ori mai multe” → înmulțim). APOI adunăm bomboanele lui Rebe și ale Moșului.`};
  };

  P[44] = () => { // numărul ascuns
    if(R(0, 1) === 0){
      const o = pick(() => ({x: R(110, 600), b: R(100, 350)}), o => o.x + o.b <= 999 && carries(o.x, o.b) <= 1), s = o.x + o.b;
      return {kind: 'unknown_add', tag: '🔁 Numărul ascuns',
        text: t`Moș Nicolae se gândește la un număr. Dacă îl ${K('adună', '+')} cu ${N(o.b)}, obține ${N(s)}.`,
        ask: 'La ce număr s-a gândit Moș Nicolae?',
        pic: {t: 'eq', items: [{v: '?', l: 'termen'}, '+', {v: o.b, l: 'termen'}, '=', {v: s, l: 'sumă'}]},
        steps: [opStep('La ce număr s-a gândit?', s, '-', o.b, '', {'+': `Numărul ascuns e MAI MIC decât ${s}, pentru că i s-a adăugat ${o.b}. Ca să-l aflăm, SCĂDEM: ${s} − ${o.b}. ➖`}, ['+', '-'])],
        answer: `Moș Nicolae s-a gândit la numărul ${o.x}. Verificăm: ${o.x} + ${o.b} = ${s} ✔`,
        hint: 'Termenul necunoscut = SUMA − termenul cunoscut. Numărul ascuns e mai mic decât rezultatul, deci SCĂDEM.'};
    }
    const o = pick(() => ({r: R(110, 600), b: R(100, 350)}), o => o.r + o.b <= 999 && carries(o.r, o.b) <= 1), x = o.r + o.b;
    return {kind: 'unknown_sub', tag: '🔁 Numărul ascuns',
      text: t`Rebe se gândește la un număr. Dacă ${K('scade', '-')} din el ${N(o.b)}, obține ${N(o.r)}.`,
      ask: 'La ce număr s-a gândit Rebe?',
      pic: {t: 'eq', items: [{v: '?', l: 'descăzut'}, '−', {v: o.b, l: 'scăzător'}, '=', {v: o.r, l: 'diferență'}]},
      steps: [opStep('La ce număr s-a gândit?', o.r, '+', o.b, '', {'-': `Numărul ascuns e MAI MARE decât ${o.r}: din el s-a scăzut ${o.b}. Ca să-l aflăm, ADUNĂM: ${o.r} + ${o.b}. ➕`}, ['+', '-'])],
      answer: `Rebe s-a gândit la numărul ${x}. Verificăm: ${x} − ${o.b} = ${o.r} ✔`,
      hint: 'Descăzutul = DIFERENȚA + SCĂZĂTORUL. Numărul ascuns e mai mare decât rezultatul, deci ADUNĂM.'};
  };

  P[45] = () => diffProblem('diff_1000', pick(() => ({a: R(300, 950), b: R(120, 700)}), o => o.a - o.b >= 60 && borrows(o.a, o.b) <= 1), (a, b, d) => [
    {A: 'Bunicile', B: 'Copiii', u: 'steluțe', text: t`Copiii din sat au decupat ${N(b, 'steluțe')} pentru brad. Bunicile au decupat ${N(a, 'steluțe')}.`,
     ask: t`${K('Cu câte', '-')} steluțe au decupat bunicile mai multe?`, ans: `Bunicile au decupat cu ${de(d, 'steluțe')} mai multe.`},
    {A: 'Moara', B: 'Podul', u: 'm', text: t`De la căsuța lui Moș Nicolae până la moară sunt ${N(a, 'm', 1)}, iar până la pod sunt ${N(b, 'm', 1)}.`,
     ask: t`${K('Cu câți', '-')} metri este mai departe moara decât podul?`, ans: `Moara este mai departe cu ${d} m.`}
  ]);

  P[46] = () => { // tabel cu trei numere
    const v = pick(() => [R(15, 60), R(15, 60), R(15, 60)], v => uniq(v).length === 3 && carries(v[0], v[1]) <= 1 && carries(v[0] + v[1], v[2]) <= 1);
    const s1 = v[0] + v[1], s = s1 + v[2];
    const streets = ['🌸 Strada Florilor', '🌾 Strada Morii', '⛪ Strada Mare'];
    return {kind: 'table3', tag: '📊 Tabel',
      text: t`Moș Nicolae are de dus cadouri pe trei străzi din sat. În tabel scrie câte cadouri sunt pentru fiecare stradă.`,
      ask: t`Câte cadouri duce ${K('în total', '+')} pe toate cele trei străzi?`,
      pic: {t: 'table', head: ['Strada', '🎁 Cadouri'], rows: streets.map((n, i) => [n, v[i]])},
      steps: [opStep('Câte cadouri duce pe primele două străzi?', v[0], '+', v[1], 'cadouri'), opStep('Câte cadouri duce pe toate cele trei străzi?', s1, '+', v[2], 'cadouri')],
      answer: `Moș Nicolae duce în total ${de(s, 'cadouri')}.`,
      hint: 'Adunăm toate numerele din tabel, pe rând: ÎNTÂI primele două, APOI adăugăm al treilea.'};
  };

  P[47] = () => { // măsuri în doi pași
    const liters = R(0, 1) === 0;
    const o = liters ? pick(() => ({T: R(20, 60), x: R(3, 12), y: R(3, 12)}), o => o.x + o.y <= o.T - 4 && borrows(o.T, o.x + o.y) <= 1)
                     : pick(() => ({T: R(60, 99), x: R(12, 30), y: R(10, 30)}), o => o.x + o.y <= o.T - 8 && carries(o.x, o.y) <= 1 && borrows(o.T, o.x + o.y) <= 1);
    const g = o.x + o.y, r = o.T - g, u = liters ? 'l' : 'kg';
    return {kind: liters ? 'liters2' : 'kg2', tag: '🧩 Problemă în doi pași',
      text: liters ? t`Bunica avea ${N(o.T, 'l', 1)} de lapte. A folosit ${N(o.x, 'l', 1)} pentru cozonaci și ${N(o.y, 'l', 1)} pentru budincă.`
                   : t`Morarul avea ${N(o.T, 'kg', 1)} de făină. A dat ${N(o.x, 'kg', 1)} brutarului și ${N(o.y, 'kg', 1)} bunicii Ana.`,
      ask: liters ? t`Câți litri de lapte ${K('i-au rămas', '-')}?` : t`Câte kilograme de făină ${K('i-au rămas', '-')}?`,
      pic: {t: 'bars', rows: [{segs: [{v: o.x, txt: o.x, cls: 'minus'}, {v: o.y, txt: o.y, cls: 'minus'}, {v: r, txt: '?'}], total: o.T + ' ' + u}]},
      steps: [opStep(liters ? 'Câți litri a folosit în total?' : 'Câte kilograme a dat în total?', o.x, '+', o.y, u),
              opStep(liters ? 'Câți litri de lapte i-au rămas?' : 'Câte kilograme i-au rămas?', o.T, '-', g, u)],
      answer: liters ? `Bunicii i-au rămas ${r} l de lapte.` : `Morarului i-au rămas ${r} kg de făină.`,
      hint: `Doi pași: ÎNTÂI aflăm cât ${liters ? 'a folosit' : 'a dat'} în total (adunăm). APOI scădem din cât avea la început.`};
  };

  P[48] = () => { // daruri pentru copii: înmulțim, apoi scădem
    const o = pick(() => ({k: R(4, 9), n: R(3, 6), T: R(40, 99)}), o => o.k * o.n <= o.T - 5 && borrows(o.T, o.k * o.n) <= 1);
    const g = o.k * o.n;
    return {kind: 'gifts', tag: '🧩 Problemă în doi pași',
      text: t`Moș Nicolae are în sac ${N(o.T, 'portocale')}. Fiecare dintre cei ${N(o.k, 'copii')} din sat primește ${K('câte ' + o.n, '*')} portocale.`,
      ask: t`Câte portocale ${K('îi rămân', '-')} în sac?`,
      pic: {t: 'groups', k: o.k, n: o.n, e: '🍊', box: '🧒'},
      steps: [opStep('Câte portocale primesc copiii?', o.k, '*', o.n, 'portocale'), opStep('Câte portocale îi rămân în sac?', o.T, '-', g, 'portocale')],
      answer: `În sac îi rămân ${de(o.T - g, 'portocale')}.`,
      hint: 'Doi pași: ÎNTÂI aflăm câte portocale primesc toți copiii (grupe egale → înmulțim). APOI le scădem din sac.'};
  };

  P[49] = () => { // ultima oprire: ghetuțele lui Rebe
    const n = R(4, 9), e = R(2, 6), s = 2 * n + e;
    return {kind: 'final', tag: '🎁 Ultima problemă',
      text: t`Ultima oprire: casa lui Rebe! 🏠 Moș Nicolae pune în fiecare dintre cele ${N(2, 'ghetuțe')} ale ei ${K('câte ' + n, '*')} dulciuri, iar lângă ele ${K('încă', '+')} ${N(e, 'portocale')}.`,
      ask: t`Câte daruri primește Rebe ${K('în total', '+')}?`,
      pic: {t: 'groups', k: 2, n: n, e: '🍬', box: '👢', extra: e, extraE: '🍊'},
      steps: [opStep('Câte dulciuri sunt în ghetuțe?', 2, '*', n, 'dulciuri'), opStep('Câte daruri primește Rebe în total?', 2 * n, '+', e, 'daruri')],
      answer: `Rebe primește în total ${de(s, 'daruri')}! 🎁`,
      hint: 'Doi pași: ÎNTÂI aflăm câte dulciuri sunt în cele 2 ghetuțe (de 2 ori câte… → înmulțim). APOI adunăm și portocalele.'};
  };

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

  // operațiile din care alegem: la început doar + și −, apoi și ×
  function make(pos){
    pos = Math.max(0, Math.min(TOTAL - 1, Math.floor(pos) || 0));
    const c = Math.floor(pos / PER), p = P[pos]();
    p.pos = pos;
    p.chapter = c;
    p.steps.forEach(s => {
      if(s.op == null || s.fixed) return;
      if(!s.ops) s.ops = c >= 4 ? ['+', '-', '*'] : s.op === '*' ? ['+', '*'] : ['+', '-'];
      s.ops = s.ops.filter(o => o === s.op || !(o === '*' && s.a * s.b > 100));
    });
    return p;
  }

  window.RebeProbleme = {TOTAL: TOTAL, PER: PER, make: make, de: de, lei: lei, plain: plain, chipText: chipText, CHAPTERS: CHAPTERS};
})();
