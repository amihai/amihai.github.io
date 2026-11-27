/* Tipuri suplimentare de provocări pentru aventurile Rebe (rebe8, rebe9, rebe10).
   Folosire: var EXTRA = RebeQuestions.build(ctx);  → EXTRA[c] = lista de generatori pentru capitolul c (0–4).
   ctx primește helperele jocului (choices, numPad, calcPad, step, solved, …), eroul (hero) și clasele
   cardurilor pentru fiecare capitol (cards). Fiecare generator construiește o provocare completă. */
(function(){
  'use strict';

  var CSS = [
    '.rq-words{font-size:clamp(20px,4.6vw,28px);font-weight:800;line-height:1.3;text-align:center;padding:6px 10px;}',
    '.rq-digits{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;}',
    '.rq-digit{width:58px;height:70px;border-radius:14px;display:flex;align-items:center;justify-content:center;',
    '  font-size:40px;font-weight:900;background:#fff;border:3px solid #f9a8d4;box-shadow:0 4px 0 #f472b6;color:#831843;}',
    '.rq-shapes{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;max-width:460px;margin:0 auto;}',
    '.rq-shapes svg{display:block;}',
    '.rq-q{width:58px;height:58px;border-radius:12px;border:3px dashed #db2777;display:flex;align-items:center;',
    '  justify-content:center;font-size:34px;font-weight:900;color:#db2777;}',
    '.rq-clock{display:block;margin:0 auto;width:min(190px,48vw);height:auto;filter:drop-shadow(0 4px 6px rgba(0,0,0,.2));}',
    '.rq-big{font-size:clamp(44px,10vw,64px);text-align:center;line-height:1.1;}'
  ].join('\n');
  function injectCss(){
    if(document.getElementById('rq-style')) return;
    var st = document.createElement('style');
    st.id = 'rq-style';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // numerele scrise cu litere (0–999)
  var UNITS = ['zero','unu','doi','trei','patru','cinci','șase','șapte','opt','nouă'];
  var TEENS = ['zece','unsprezece','doisprezece','treisprezece','paisprezece','cincisprezece','șaisprezece','șaptesprezece','optsprezece','nouăsprezece'];
  var TENS = ['','','douăzeci','treizeci','patruzeci','cincizeci','șaizeci','șaptezeci','optzeci','nouăzeci'];
  function words(n){
    if(n < 10) return UNITS[n];
    if(n < 20) return TEENS[n - 10];
    if(n < 100){ var t = Math.floor(n / 10), u = n % 10; return TENS[t] + (u ? ' și ' + UNITS[u] : ''); }
    var h = Math.floor(n / 100), r = n % 100;
    return (h === 1 ? 'o sută' : h === 2 ? 'două sute' : UNITS[h] + ' sute') + (r ? ' ' + words(r) : '');
  }

  var NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, parent){
    var n = document.createElementNS(NS, tag);
    for(var k in attrs) n.setAttribute(k, attrs[k]);
    if(parent) parent.appendChild(n);
    return n;
  }
  function clockSvg(h, m){
    var s = svg('svg', {viewBox:'0 0 200 200', 'class':'rq-clock', role:'img', 'aria-label':'Ceas'});
    svg('circle', {cx:100, cy:100, r:94, fill:'#fff', stroke:'#db2777', 'stroke-width':8}, s);
    for(var i = 0; i < 60; i++){
      var a = i * Math.PI / 30, big = i % 5 === 0, r1 = big ? 78 : 83;
      svg('line', {x1:100 + r1 * Math.sin(a), y1:100 - r1 * Math.cos(a), x2:100 + 87 * Math.sin(a), y2:100 - 87 * Math.cos(a),
        stroke:big ? '#831843' : '#f9a8d4', 'stroke-width':big ? 3 : 1.5}, s);
    }
    for(var k = 1; k <= 12; k++){
      var b = k * Math.PI / 6;
      var t = svg('text', {x:100 + 64 * Math.sin(b), y:100 - 64 * Math.cos(b) + 7, 'text-anchor':'middle',
        'font-size':20, 'font-weight':800, fill:'#831843', 'font-family':'inherit'}, s);
      t.textContent = String(k);
    }
    var ha = ((h % 12) + m / 60) * 30, ma = m * 6;
    svg('line', {x1:100, y1:100, x2:100, y2:52, stroke:'#831843', 'stroke-width':8, 'stroke-linecap':'round', transform:'rotate(' + ha + ' 100 100)'}, s);
    svg('line', {x1:100, y1:100, x2:100, y2:26, stroke:'#ec4899', 'stroke-width':5, 'stroke-linecap':'round', transform:'rotate(' + ma + ' 100 100)'}, s);
    svg('circle', {cx:100, cy:100, r:7, fill:'#831843'}, s);
    return s;
  }

  function build(C){
    injectCss();
    var rand = C.rand, choice = C.choice, shuffle = C.shuffle, pick = C.pick, uniq = C.uniq, el = C.el;
    var de = C.de, lei = C.lei, carries = C.carries, borrows = C.borrows, calc = C.calc, sym = C.sym;
    var mul = C.mul, rep = C.rep, digitAt = C.digitAt, MINUS = C.MINUS, MUL = C.MUL;
    var numChoices = C.numChoices, storyQ = C.storyQ, say = C.say, step = C.step, solved = C.solved, fail = C.fail;
    var choices = C.choices, numPad = C.numPad, calcPad = C.calcPad, columnTask = C.columnTask;
    var eqEl = C.eqEl, inCard = C.inCard, slotEl = C.slotEl, shapeSvg = C.shapeSvg;
    var SHAPES = C.SHAPES, SHAPE_PL = C.SHAPE_PL, SHAPE_COLORS = C.SHAPE_COLORS;
    var visual = C.visual, activity = C.activity, hero = C.hero, CARD = C.cards, hint = C.setHint;
    var PLACE_NAMES = ['unităților','zecilor','sutelor'];
    function signChoices(a, b, why, onRight, slot, left, right){
      var sign = a < b ? '<' : a > b ? '>' : '=';
      choices(activity, [
        {label:'<', sub:'mai mic', ok:sign === '<', why:why},
        {label:'=', sub:'egal', ok:sign === '=', why:why},
        {label:'>', sub:'mai mare', ok:sign === '>', why:why}
      ], function(){
        slot.textContent = sign;
        slot.classList.add('ok');
        onRight(left + ' ' + sign + ' ' + right);
      }, {keep:true});
    }
    function trueFalse(ok, whyTrue, whyFalse, onRight){
      choices(activity, [
        {label:'✅ Adevărat', ok:ok, why:whyFalse},
        {label:'❌ Fals', ok:!ok, why:whyTrue}
      ], onRight, {wide:true, keep:true});
    }
    var X = [[], [], [], [], []];

    // ---------- Capitolul 1: numere 0–1000 ----------
    X[0].push(function(){ // par / impar
      var even = rand(0, 1) === 0;
      var nums = pick(function(){ return [rand(10, 999), rand(10, 999), rand(10, 999), rand(10, 999)]; }, function(a){
        return uniq(a).length === 4 && a.filter(function(x){ return (x % 2 === 0) === even; }).length === 1;
      });
      var ans = nums.filter(function(x){ return (x % 2 === 0) === even; })[0];
      storyQ(hero + ' a găsit patru pietricele cu numere.', 'Care număr este ' + (even ? 'PAR' : 'IMPAR') + '?');
      hint('Ne uităm doar la cifra unităților. Numerele PARE se termină în 0, 2, 4, 6 sau 8. Numerele IMPARE se termină în 1, 3, 5, 7 sau 9.');
      choices(activity, nums.map(function(n){
        return {label:String(n), ok:n === ans, why:n + ' se termină în ' + n % 10 + ', deci este ' + (n % 2 ? 'IMPAR' : 'PAR') + '. Caută un număr ' + (even ? 'par' : 'impar') + '! 🔍'};
      }), function(){ solved(ans + ' este un număr ' + (even ? 'par' : 'impar') + ' ✔'); });
      say('Uită-te doar la ultima cifră! 🔍');
    });
    X[0].push(function(){ // vecinii
      var n = rand(0, 2) === 0 ? rand(1, 9) * 100 + choice([0, 9, 90, 99]) : rand(101, 998);
      if(n < 2 || n > 998) n = 456;
      var opts = [
        {label:(n - 1) + ' și ' + (n + 1), ok:true},
        {label:(n - 10) + ' și ' + (n + 10), ok:false, why:'Vecinii sunt numerele cu 1 mai mic și cu 1 mai mare, nu cu 10! 🏠'},
        {label:n + ' și ' + (n + 1), ok:false, why:'Un număr nu este vecin cu el însuși. Caută numărul dinainte și numărul de după! 🏠'},
        {label:(n - 2) + ' și ' + (n + 2), ok:false, why:'Vecinii stau chiar lângă număr: cu 1 mai mic și cu 1 mai mare. 🏠'}
      ];
      storyQ('Numărul ' + n + ' locuiește pe o stradă cu numere. 🏠', 'Care sunt VECINII lui ' + n + '?');
      visual.appendChild(inCard(eqEl([{v:'?'}, '←', {v:n, hl:true}, '→', {v:'?'}]), CARD[0]));
      hint('Vecinul dinainte este cu 1 mai mic. Vecinul de după este cu 1 mai mare. Atenție când trecem peste zeci sau sute!');
      choices(activity, opts, function(){ solved((n - 1) + ' ← ' + n + ' → ' + (n + 1) + ' ✔'); }, {wide:true});
      say('Cine stă lângă ' + n + '? 🏠');
    });
    X[0].push(function(){ // cifra de pe un loc
      var n = pick(function(){ return rand(102, 987); }, function(x){ return uniq(String(x).split('')).length === 3; });
      var q = rand(0, 2), d = digitAt(n, q);
      storyQ(hero + ' citește numărul de pe o tăbliță.', 'Care este cifra ' + PLACE_NAMES[q] + ' în numărul ' + n + '?');
      visual.appendChild(inCard(eqEl([{v:n}]), CARD[0]));
      hint('Într-un număr de trei cifre: prima cifră (din stânga) arată sutele, a doua zecile, iar ultima unitățile.');
      choices(activity, String(n).split('').map(function(c){
        return {label:c, ok:Number(c) === d, why:'În ' + n + ': sutele sunt ' + digitAt(n, 2) + ', zecile sunt ' + digitAt(n, 1) + ', unitățile sunt ' + digitAt(n, 0) + '. 🔢'};
      }).concat([{label:'0', ok:d === 0, why:'Numărul ' + n + ' nu are cifra 0. 🔢'}]), function(){
        solved('Cifra ' + PLACE_NAMES[q] + ' în ' + n + ' este ' + d + ' ✔');
      }, {keep:true});
      say('Sute, zeci, unități! 🔢');
    });
    X[0].push(function(){ // descompunere
      var h = rand(1, 9), t = rand(1, 9), u = rand(1, 9), n = h * 100 + t * 10 + u;
      var parts = [h * 100, t * 10, u], hide = rand(0, 2), slot = slotEl(), items = [{v:n}, '='];
      parts.forEach(function(p, i){ if(i) items.push('+'); items.push(i === hide ? {v:slot} : {v:p}); });
      storyQ(hero + ' desface numărul ' + n + ' în sute, zeci și unități.', 'Ce număr lipsește?');
      visual.appendChild(inCard(eqEl(items), CARD[0]));
      hint(n + ' are ' + h + ' sute (' + h * 100 + '), ' + t + ' zeci (' + t * 10 + ') și ' + u + ' unități (' + u + ').');
      numPad(activity, slot, parts[hide], function(){ solved(n + ' = ' + parts.join(' + ') + ' ✔'); }, function(v){
        return v + ' nu e corect. Cifra ' + PLACE_NAMES[2 - hide] + ' este ' + String(n)[hide] + ', deci valorează ' + parts[hide] + '. 🧩';
      }, false);
      say('Sute + zeci + unități! 🧩');
    });
    X[0].push(function(){ // cel mai mare / mic număr din cifre
      var big = rand(0, 1) === 0, ds = pick(function(){ return [rand(0, 9), rand(1, 9), rand(1, 9)]; }, function(a){ return uniq(a).length === 3; });
      var desc = ds.slice().sort(function(a, b){ return b - a; }), asc = ds.slice().sort(function(a, b){ return a - b; });
      if(asc[0] === 0){ asc[0] = asc[1]; asc[1] = 0; }
      var ans = Number((big ? desc : asc).join(''));
      var perms = [];
      [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]].forEach(function(p){
        if(ds[p[0]] !== 0) perms.push(ds[p[0]] * 100 + ds[p[1]] * 10 + ds[p[2]]);
      });
      var opts = uniq([ans].concat(shuffle(perms.filter(function(x){ return x !== ans; })))).slice(0, 4);
      storyQ(hero + ' are trei cartonașe cu cifre.', 'Ce număr ' + (big ? 'CEL MAI MARE' : 'CEL MAI MIC') + ' de trei cifre poți forma cu ele?');
      var row = el('div', 'rq-digits');
      ds.forEach(function(d){ row.appendChild(el('div', 'rq-digit', String(d))); });
      visual.appendChild(row);
      hint(big ? 'Pune cifra cea mai mare la sute, apoi următoarea la zeci, iar cea mai mică la unități.' :
        'Pune cifra cea mai mică la sute (dar nu 0 – un număr nu începe cu 0!), apoi următoarea la zeci.');
      choices(activity, opts.map(function(v){
        return {label:String(v), ok:v === ans, why:big ? 'Se poate mai mare! La sute pune cifra cea mai mare. 🃏' : 'Se poate mai mic! La sute pune cea mai mică cifră care nu e 0. 🃏'};
      }), function(){ solved('Cel mai ' + (big ? 'mare' : 'mic') + ' număr este ' + ans + ' ✔'); });
      say('Așază cartonașele cu cifre! 🃏');
    });
    X[0].push(function(){ // număr scris cu litere
      var n = pick(function(){ return rand(101, 989); }, function(x){ return digitAt(x, 1) !== digitAt(x, 0) && digitAt(x, 0) !== 0 && digitAt(x, 1) > 1; });
      var h = digitAt(n, 2), t = digitAt(n, 1), u = digitAt(n, 0);
      var opts = uniq([n, h * 100 + u * 10 + t, h * 100 + u, (h * 10 + t) * 10 + (u === 9 ? 8 : u + 1)]).filter(function(x){ return x >= 100; });
      if(rand(0, 1) === 0){
        storyQ('Pe o scrisoare ✉️ e scris un număr cu litere:', 'Cum se scrie acest număr cu cifre?');
        visual.appendChild(inCard(el('div', 'rq-words', '„' + words(n) + '”'), CARD[0]));
        hint('Citește pe rând: întâi sutele, apoi zecile și la final unitățile.');
        choices(activity, opts.map(function(v){
          return {label:String(v), ok:v === n, why:String(v) + ' se citește „' + words(v) + '”. Citește din nou cu atenție! ✉️'};
        }), function(){ solved('„' + words(n) + '” = ' + n + ' ✔'); });
      } else {
        storyQ('Pe o tăbliță scrie numărul ' + n + '. 🪧', 'Cum se citește acest număr?');
        visual.appendChild(inCard(eqEl([{v:n}]), CARD[0]));
        hint('Întâi spunem sutele, apoi zecile și la final unitățile.');
        choices(activity, opts.map(function(v){
          return {label:words(v), ok:v === n, why:'„' + words(v) + '” se scrie ' + v + ', nu ' + n + '. 🪧'};
        }), function(){ solved(n + ' se citește „' + words(n) + '” ✔'); }, {wide:true});
      }
      say('Citim și scriem numere! 📖');
    });
    X[0].push(function(){ // cu 1 / 10 / 100 mai mare sau mai mic
      var d = choice([1, 10, 100]), more = rand(0, 1) === 0;
      var n = pick(function(){
        if(d === 1) return more ? rand(1, 9) * 100 + rand(0, 9) * 10 + 9 : rand(1, 9) * 100 + rand(0, 9) * 10;
        if(d === 10) return more ? rand(1, 8) * 100 + 90 + rand(0, 9) : rand(1, 9) * 100 + rand(0, 9);
        return rand(101, 899);
      }, function(x){ var r = more ? x + d : x - d; return r >= 10 && r <= 999; });
      var ans = more ? n + d : n - d, slot = slotEl();
      storyQ(hero + ' face o săritură pe axa numerelor. 🦘', 'Ce număr este cu ' + d + ' mai ' + (more ? 'MARE' : 'MIC') + ' decât ' + n + '?');
      visual.appendChild(inCard(eqEl([{v:n}, more ? '+' : MINUS, {v:d}, '=', {v:slot}]), CARD[0]));
      hint('„Cu ' + d + ' mai ' + (more ? 'mare' : 'mic') + '” înseamnă că ' + (more ? 'adunăm' : 'scădem') + ' ' + d + '. Atenție când trecem peste zeci sau sute!');
      numPad(activity, slot, ans, function(){ solved(n + ' ' + (more ? '+' : MINUS) + ' ' + d + ' = ' + ans + ' ✔'); }, function(v){
        return v + ' nu e corect. ' + (more ? 'Adună' : 'Scade') + ' ' + d + ' din ' + n + '. 🦘';
      }, false);
      say('Hop! Cu ' + d + ' mai ' + (more ? 'mult' : 'puțin') + '! 🦘');
    });
    X[0].push(function(){ // cel mai mare / mic dintr-o listă
      var big = rand(0, 1) === 0, base = rand(1, 8) * 100;
      var nums = pick(function(){ var a = []; for(var i = 0; i < 5; i++) a.push(base + rand(0, 99)); return a; }, function(a){ return uniq(a).length === 5; });
      var ans = big ? Math.max.apply(null, nums) : Math.min.apply(null, nums);
      storyQ('Cinci baloane 🎈 au numere scrise pe ele.', 'Care este cel mai ' + (big ? 'MARE' : 'MIC') + ' număr?');
      hint('Toate au aceleași sute, deci compară zecile. Dacă și zecile sunt la fel, compară unitățile.');
      choices(activity, nums.map(function(v){
        return {label:String(v), ok:v === ans, why:'Mai există un număr ' + (big ? 'mai mare' : 'mai mic') + ' decât ' + v + '. Compară zecile! 🎈'};
      }), function(){ solved('Cel mai ' + (big ? 'mare' : 'mic') + ' număr este ' + ans + ' ✔'); });
      say('Compară zecile! 🎈');
    });
    X[0].push(function(){ // șir de numere
      var st = choice([2, 3, 5, 10, 20, 25, 50, 100]), down = rand(0, 2) === 0;
      var start = pick(function(){ return rand(1, 40) * (st >= 10 ? st : 1) + (st < 10 ? rand(10, 300) : 0); }, function(x){
        var last = down ? x - 4 * st : x + 4 * st; return x <= 999 && last >= 0 && last <= 999;
      });
      var vals = []; for(var i = 0; i < 5; i++) vals.push(down ? start - i * st : start + i * st);
      var ans = vals[4], slot = slotEl(), items = [];
      vals.forEach(function(v, i){ if(i) items.push(','); items.push(i === 4 ? {v:slot} : {v:v}); });
      storyQ(hero + ' găsește un șir de numere fermecat. ✨', 'Ce număr urmează în șir?');
      visual.appendChild(inCard(eqEl(items, 'small'), CARD[0]));
      hint('Uită-te cu cât ' + (down ? 'scade' : 'crește') + ' fiecare număr față de cel dinainte. Fă încă un pas la fel.');
      numPad(activity, slot, ans, function(){ solved(vals.join(', ') + ' (' + (down ? '−' : '+') + st + ') ✔'); }, function(v){
        return v + ' nu e corect. Numerele ' + (down ? 'scad' : 'cresc') + ' din ' + st + ' în ' + st + '. ' + vals[3] + (down ? ' − ' : ' + ') + st + ' = ? ✨';
      }, false);
      say('Găsește regula șirului! ✨');
    });
    X[0].push(function(){ // sute, zeci, unități spuse cu cuvinte
      var h = rand(1, 9), t = rand(0, 9), u = rand(0, 9), n = h * 100 + t * 10 + u, slot = slotEl();
      var parts = [[h, 'sută', 'sute'], [t, 'zece', 'zeci'], [u, 'unitate', 'unități']];
      var order = rand(0, 2) === 0 ? [2, 0, 1] : [0, 1, 2];
      var txt = order.map(function(i){ var p = parts[i]; return (p[0] === 1 ? (i === 0 ? 'o sută' : i === 1 ? 'o zece' : 'o unitate') : p[0] + ' ' + p[2]); }).join(', ');
      storyQ('O ghicitoare: un număr are ' + txt + '.', 'Ce număr este?');
      visual.appendChild(inCard(eqEl([{v:'Numărul:'}, {v:slot}], 'small'), CARD[0]));
      hint('Scrie întâi cifra sutelor, apoi cifra zecilor, apoi cifra unităților.' + (t === 0 || u === 0 ? ' 0 zeci sau 0 unități înseamnă cifra 0!' : '') + (order[0] === 2 ? ' Atenție: în ghicitoare, unitățile sunt spuse primele!' : ''));
      numPad(activity, slot, n, function(){ solved(txt + ' = ' + n + ' ✔'); }, function(v){
        return v + ' nu e corect. Sute: ' + h + ', zeci: ' + t + ', unități: ' + u + '. Pune fiecare cifră la locul ei! 🧩';
      }, false);
      say('Ghicește numărul! 🧩');
    });

    // ---------- Capitolul 2: adunări și scăderi până la 100 ----------
    X[1].push(function(){ // zeci întregi
      var add = rand(0, 1) === 0, a = rand(1, 8) * 10, b = add ? rand(1, 9 - a / 10) * 10 : rand(1, a / 10) * 10;
      if(!add && b === a) b = a - 10 || 10;
      var r = calc(a, add ? '+' : '-', b);
      storyQ(hero + ' are săculețe cu câte 10 bomboane 🍬.', 'Cât face ' + a + ' ' + (add ? '+' : MINUS) + ' ' + b + '?');
      visual.appendChild(inCard(eqEl([{v:a}, add ? '+' : MINUS, {v:b}, '=', {v:'?'}]), CARD[1]));
      hint('Socotim zecile ca pe unități: ' + a / 10 + ' zeci ' + (add ? '+' : '−') + ' ' + b / 10 + ' zeci = ' + r / 10 + ' zeci.');
      choices(activity, numChoices(r, 'Gândește în zeci: ' + a / 10 + ' ' + (add ? '+' : '−') + ' ' + b / 10 + ' = ? zeci. 🍬', [10, -10, 1, -1, 20], 0, 100), function(){
        solved(a + ' ' + (add ? '+' : MINUS) + ' ' + b + ' = ' + r + ' ✔');
      });
      say('Zeci întregi – ușor! 🍬');
    });
    X[1].push(function(){ // calcul mental cu zeci
      var add = rand(0, 1) === 0, b = rand(1, 4) * 10;
      var a = pick(function(){ return add ? rand(11, 99 - b) : rand(b + 11, 99); }, function(x){ return x % 10 !== 0; });
      var r = calc(a, add ? '+' : '-', b);
      storyQ(hero + ' socotește în minte, foarte repede! ⚡', 'Cât face ' + a + ' ' + (add ? '+' : MINUS) + ' ' + b + '?');
      hint('Al doilea număr are doar zeci. Unitățile rămân la fel (' + a % 10 + '), se schimbă doar zecile.');
      calcPad(activity, a, add ? '+' : '-', b, function(){ solved(a + ' ' + (add ? '+' : MINUS) + ' ' + b + ' = ' + r + ' ⚡ ✔'); }, {card:CARD[1]});
      say('Unitățile rămân pe loc! ⚡');
    });
    X[1].push(function(){ // comparăm un calcul cu un număr
      var add = rand(0, 1) === 0, o = add ? pick(function(){ return {a:rand(15, 60), b:rand(11, 35)}; }, function(o){ return o.a + o.b <= 99; })
        : pick(function(){ return {a:rand(40, 98), b:rand(11, 35)}; }, function(o){ return o.a - o.b >= 5; });
      var r = calc(o.a, add ? '+' : '-', o.b), n = r + choice([0, 1, -1, 2, -2, 10, -10]);
      if(n < 0 || n > 100) n = r;
      var slot = el('span', 'v slot', '?'), left = o.a + ' ' + (add ? '+' : MINUS) + ' ' + o.b;
      storyQ('Pe o frunză scrie o socoteală, iar pe alta un număr. 🍃', 'Ce semn punem?');
      visual.appendChild(inCard(eqEl([{v:o.a}, add ? '+' : MINUS, {v:o.b}, {v:slot}, {v:n}]), CARD[1]));
      hint('Calculează întâi ' + left + ', apoi compară rezultatul cu ' + n + '.');
      signChoices(r, n, left + ' = ' + r + '. Compară ' + r + ' cu ' + n + '! 🔍', function(t){ solved(t + ' ✔'); }, slot, left, String(n));
      say('Întâi calculăm, apoi comparăm! 🔍');
    });
    X[1].push(function(){ // lanț de operații
      var o = pick(function(){ return {s:rand(15, 60), x:rand(11, 30), y:rand(5, 25)}; }, function(o){ return o.s + o.x <= 99 && o.s + o.x - o.y >= 5; });
      var r1 = o.s + o.x, r2 = r1 - o.y;
      storyQ(hero + ' urmează săgețile magice. ➡️', 'Ce număr ajunge la final?');
      visual.appendChild(inCard(eqEl([{v:o.s}, '→', {v:'+' + o.x}, '→', {v:MINUS + o.y}, '→', {v:'?'}], 'small'), CARD[1]));
      hint('Mergi pe rând: întâi ' + o.s + ' + ' + o.x + ', apoi din rezultat scazi ' + o.y + '.');
      var s1 = step('Pasul 1: ' + o.s + ' + ' + o.x + ' = ?');
      calcPad(s1, o.s, '+', o.x, function(){
        var s2 = step('Pasul 2: ' + r1 + ' − ' + o.y + ' = ?');
        calcPad(s2, r1, '-', o.y, function(){ solved(o.s + ' + ' + o.x + ' − ' + o.y + ' = ' + r2 + ' ✔'); }, {into:s2, small:true});
        say('Acum scădem ' + o.y + '! ➖');
      }, {into:s1, small:true});
      say('Urmează săgețile pe rând! ➡️');
    });
    X[1].push(function(){ // cât lipsește până la zecea următoare / 100
      var to100 = rand(0, 1) === 0, a = to100 ? pick(function(){ return rand(41, 96); }, function(x){ return x % 10 !== 0; }) : pick(function(){ return rand(11, 89); }, function(x){ return x % 10 !== 0; });
      var T = to100 ? 100 : a - a % 10 + 10, ans = T - a, slot = slotEl();
      storyQ(hero + ' umple borcanul cu ' + de(T, 'nasturi') + '. Are deja ' + a + '. 🫙', 'Câți nasturi mai trebuie?');
      visual.appendChild(inCard(eqEl([{v:a}, '+', {v:slot}, '=', {v:T}]), CARD[1]));
      hint('Ce număr adunăm la ' + a + ' ca să ajungem la ' + T + '? Poți calcula ' + T + ' − ' + a + '.');
      numPad(activity, slot, ans, function(){ solved(a + ' + ' + ans + ' = ' + T + ' ✔'); }, function(v){
        return 'Verifică: ' + a + ' + ' + v + ' = ' + (a + v) + ', nu ' + T + '. Calculează ' + T + ' − ' + a + '. 🫙';
      }, true);
      say('Cât mai trebuie până la ' + T + '? 🫙');
    });
    X[1].push(function(){ // dublul
      var n = rand(11, 49);
      storyQ(hero + ' are ' + de(n, 'mărgele') + '. Prietena ei are DUBLUL acestui număr. 📿', 'Câte mărgele are prietena?');
      hint('Dublul unui număr înseamnă numărul adunat cu el însuși: ' + n + ' + ' + n + '.');
      calcPad(activity, n, '+', n, function(){ solved('Dublul lui ' + n + ' este ' + 2 * n + ' ✔'); }, {card:CARD[1]});
      say('Dublul = de două ori același număr! 📿');
    });
    X[1].push(function(){ // cu cât este mai mare
      var o = pick(function(){ return {a:rand(40, 98), b:rand(11, 45)}; }, function(o){ return o.a - o.b >= 10 && borrows(o.a, o.b) <= 1; });
      var d = o.a - o.b;
      storyQ(hero + ' are ' + de(o.a, 'autocolante') + ' ⭐, iar prietenul ei are ' + de(o.b, 'autocolante') + '.', 'Cu câte autocolante are ' + hero + ' mai multe?');
      hint('„Cu cât mai mult?” aflăm prin SCĂDERE: numărul mare − numărul mic.');
      var s1 = step('Pasul 1: Ce calcul facem?');
      choices(s1, [
        {label:o.a + ' − ' + o.b, ok:true},
        {label:o.a + ' + ' + o.b, ok:false, why:'Nu le adunăm! Ca să aflăm „cu cât mai mult”, scădem. ➖'}
      ], function(){
        var s2 = step('Pasul 2: Calculează!');
        calcPad(s2, o.a, '-', o.b, function(){ solved(o.a + ' − ' + o.b + ' = ' + d + '. ' + hero + ' are cu ' + d + ' mai multe ✔'); }, {into:s2, small:true});
      }, {wide:true});
      say('„Cu cât mai mult?” – scădem! ➖');
    });
    X[1].push(function(){ // adevărat sau fals
      var add = rand(0, 1) === 0, o = add ? pick(function(){ return {a:rand(15, 69), b:rand(11, 30)}; }, function(o){ return o.a + o.b <= 99 && carries(o.a, o.b) === 1; })
        : pick(function(){ return {a:rand(31, 98), b:rand(11, 29)}; }, function(o){ return borrows(o.a, o.b) === 1 && o.a - o.b >= 10; });
      var r = calc(o.a, add ? '+' : '-', o.b), shown = rand(0, 1) ? r : r + choice(add ? [-10, 1, -1] : [10, 1, -1]), ok = shown === r;
      var txt = o.a + ' ' + (add ? '+' : MINUS) + ' ' + o.b + ' = ' + shown;
      storyQ('Un papagal 🦜 strigă o socoteală.', 'Este adevărat: ' + txt + '?');
      visual.appendChild(inCard(eqEl([{v:o.a}, add ? '+' : MINUS, {v:o.b}, '=', {v:shown}]), CARD[1]));
      hint('Calculează singur ' + o.a + ' ' + (add ? '+' : '−') + ' ' + o.b + ' și compară cu ce spune papagalul. Atenție la ' + (add ? 'trecerea peste zece' : 'împrumut') + '!');
      trueFalse(ok, 'Ba da, ' + o.a + ' ' + (add ? '+' : '−') + ' ' + o.b + ' chiar face ' + r + '! 🦜', 'Mai calculează: ' + o.a + ' ' + (add ? '+' : '−') + ' ' + o.b + ' nu face ' + shown + '. 🦜', function(){
        solved(ok ? txt + ' – adevărat ✔' : 'Fals! Corect este ' + o.a + ' ' + (add ? '+' : MINUS) + ' ' + o.b + ' = ' + r + ' ✔');
      });
      say('Papagalul are dreptate? 🦜');
    });
    X[1].push(function(){ // semnul care lipsește
      var add = rand(0, 1) === 0, o = pick(function(){ return {a:rand(25, 70), b:rand(11, 25)}; }, function(o){ return o.a + o.b <= 99; });
      var r = calc(o.a, add ? '+' : '-', o.b), slot = el('span', 'v slot', '?');
      storyQ('Vântul a șters semnul dintr-o socoteală! 🌬️', 'Ce semn lipsește?');
      visual.appendChild(inCard(eqEl([{v:o.a}, {v:slot}, {v:o.b}, '=', {v:r}]), CARD[1]));
      hint('Rezultatul ' + r + ' este ' + (add ? 'mai mare' : 'mai mic') + ' decât ' + o.a + '. Când rezultatul crește, adunăm; când scade, scădem.');
      choices(activity, [
        {label:'+', sub:'adunare', ok:add, why:'Dacă adunăm, ' + o.a + ' + ' + o.b + ' = ' + (o.a + o.b) + ', nu ' + r + '. 🌬️'},
        {label:MINUS, sub:'scădere', ok:!add, why:'Dacă scădem, ' + o.a + ' − ' + o.b + ' = ' + (o.a - o.b) + ', nu ' + r + '. 🌬️'}
      ], function(){
        slot.textContent = add ? '+' : MINUS; slot.classList.add('ok');
        solved(o.a + ' ' + (add ? '+' : MINUS) + ' ' + o.b + ' = ' + r + ' ✔');
      }, {keep:true});
      say('Plus sau minus? 🌬️');
    });
    X[1].push(function(){ // care calcul are rezultatul dat
      var T = rand(35, 88);
      function expr(v){
        if((rand(0, 1) === 0 || v > 90) && v >= 22){ var a = rand(11, v - 11); return a + ' + ' + (v - a); }
        var b = rand(5, Math.min(40, 99 - v)); return (v + b) + ' − ' + b;
      }
      var vals = [T].concat(shuffle([T + 1, T - 1, T + 10, T - 10, T + 2]).slice(0, 3));
      storyQ('Ușa castelului se deschide doar cu calculul potrivit! 🚪', 'Care calcul are rezultatul ' + T + '?');
      visual.appendChild(inCard(eqEl([{v:'?'}, '=', {v:T, hl:true}]), CARD[1]));
      hint('Calculează fiecare variantă și caută-o pe cea care dă exact ' + T + '.');
      choices(activity, vals.map(function(v){
        var e = expr(v);
        return {label:e, ok:v === T, why:e + ' = ' + v + ', nu ' + T + '. Mai încearcă! 🚪'};
      }), function(it){ solved(it.label + ' = ' + T + ' 🚪 ✔'); }, {wide:true});
      say('Găsește cheia potrivită! 🔑');
    });
    X[1].push(function(){ // problemă: cu ... mai multe, câte împreună
      var o = pick(function(){ return {a:rand(12, 35), b:rand(5, 20)}; }, function(o){ return 2 * o.a + o.b <= 99; });
      var B = o.a + o.b, T = o.a + B;
      storyQ(hero + ' a cules ' + de(o.a, 'căpșuni') + ' 🍓. Prietena ei a cules cu ' + o.b + ' mai multe.', 'Câte căpșuni au cules împreună?');
      hint('Problemă în doi pași: întâi aflăm câte a cules prietena (' + o.a + ' + ' + o.b + '), apoi adunăm căpșunile amândurora.');
      var s1 = step('Pasul 1: Câte căpșuni a cules prietena?');
      calcPad(s1, o.a, '+', o.b, function(){
        var s2 = step('Pasul 2: Câte au cules împreună?');
        calcPad(s2, o.a, '+', B, function(){ solved(o.a + ' + ' + B + ' = ' + de(T, 'căpșuni') + ' 🍓 ✔'); }, {into:s2, small:true});
        say('Acum adunăm căpșunile amândurora! 🍓');
      }, {into:s1, small:true});
      say('Întâi aflăm câte are prietena! 🍓');
    });
    X[1].push(function(){ // suma a trei numere
      var o = pick(function(){ return {a:rand(11, 40), b:rand(11, 30), c:rand(5, 25)}; }, function(o){ return o.a + o.b + o.c <= 99 && carries(o.a, o.b) <= 1; });
      var ab = o.a + o.b, T = ab + o.c;
      storyQ('În trei coșuri sunt ' + o.a + ', ' + o.b + ' și ' + de(o.c, 'mere') + ' 🍎.', 'Câte mere sunt în total?');
      visual.appendChild(inCard(eqEl([{v:o.a}, '+', {v:o.b}, '+', {v:o.c}, '=', {v:'?'}]), CARD[1]));
      hint('Adunăm pe rând: întâi primele două numere, apoi la rezultat adunăm al treilea.');
      var s1 = step('Pasul 1: ' + o.a + ' + ' + o.b + ' = ?');
      calcPad(s1, o.a, '+', o.b, function(){
        var s2 = step('Pasul 2: ' + ab + ' + ' + o.c + ' = ?');
        calcPad(s2, ab, '+', o.c, function(){ solved(o.a + ' + ' + o.b + ' + ' + o.c + ' = ' + T + ' 🍎 ✔'); }, {into:s2, small:true});
      }, {into:s1, small:true});
      say('Trei coșuri, două adunări! 🍎');
    });

    // ---------- Capitolul 3: adunări și scăderi până la 1000 ----------
    X[2].push(function(){ // sute și zeci întregi
      var add = rand(0, 1) === 0, o = add ? pick(function(){ return {a:rand(11, 89) * 10, b:rand(1, 9) * 10}; }, function(o){ return o.a + o.b <= 990 && o.a % 100 !== 0; })
        : pick(function(){ return {a:rand(12, 99) * 10, b:rand(1, 9) * 10}; }, function(o){ return o.a - o.b >= 100 && o.a % 100 !== 0; });
      var op = add ? '+' : '-', r = calc(o.a, op, o.b);
      storyQ(hero + ' numără mărgele în cutii de câte 10. 📦', 'Cât face ' + o.a + ' ' + sym(op) + ' ' + o.b + '?');
      visual.appendChild(inCard(eqEl([{v:o.a}, sym(op), {v:o.b}, '=', {v:'?'}]), CARD[2]));
      hint('Toate numerele se termină în 0, deci socotim în zeci: ' + o.a / 10 + ' zeci ' + (add ? '+' : '−') + ' ' + o.b / 10 + ' zeci.');
      choices(activity, numChoices(r, 'Socotește în zeci: ' + o.a / 10 + ' ' + (add ? '+' : '−') + ' ' + o.b / 10 + ' = ' + r / 10 + ' zeci. 📦', [10, -10, 100, -100, 20], 0, 999), function(){
        solved(o.a + ' ' + sym(op) + ' ' + o.b + ' = ' + r + ' ✔');
      });
      say('Socotim în zeci! 📦');
    });
    X[2].push(function(){ // coloană: trei cifre + două cifre, cu trecere
      var o = pick(function(){ return {a:rand(110, 899), b:rand(15, 89)}; }, function(o){ return carries(o.a, o.b) >= 1 && o.a + o.b <= 999; });
      storyQ('Pe un vagon 🚃 scrie o adunare.', 'Calculează în coloană: ' + o.a + ' + ' + o.b);
      hint('Unitățile sub unități, zecile sub zeci. Al doilea număr nu are sute: la sute coborâm cifra de sus (plus 1 dacă l-am ținut în minte).');
      columnTask(activity, o.a, '+', o.b, function(r){ solved(o.a + ' + ' + o.b + ' = ' + r + ' ✔'); });
    });
    X[2].push(function(){ // coloană: scădere cu 0 la zeci
      var o = pick(function(){ return {a:rand(2, 9) * 100 + rand(1, 9), b:rand(111, 499)}; }, function(o){ return o.a - o.b >= 100 && digitAt(o.b, 0) > digitAt(o.a, 0); });
      storyQ('O cutie cu surprize 🎁 are o scădere grea: descăzutul are 0 la zeci!', 'Calculează în coloană: ' + o.a + ' − ' + o.b);
      hint('Când împrumutăm de la un 0, acel 0 împrumută și el de la sute: sutele scad cu 1, zecile devin 9, iar unitățile primesc 10.');
      columnTask(activity, o.a, '-', o.b, function(r){ solved(o.a + ' − ' + o.b + ' = ' + r + ' ✔'); });
    });
    X[2].push(function(){ // comparăm două calcule
      var o = pick(function(){ return {a:rand(1, 6) * 100 + rand(1, 9) * 10, b:rand(1, 3) * 100, c:rand(5, 9) * 100, d:rand(1, 9) * 10}; }, function(o){
        return o.a + o.b <= 999 && Math.abs(o.a + o.b - (o.c - o.d)) <= 150;
      });
      var L = o.a + o.b, R = o.c - o.d, slot = el('span', 'v slot', '?'), left = o.a + ' + ' + o.b, right = o.c + ' − ' + o.d;
      storyQ('Două trenulețe 🚂 duc colete. Pe fiecare scrie un calcul.', 'Ce semn punem între calcule?');
      visual.appendChild(inCard(eqEl([{v:left}, {v:slot}, {v:right}]), CARD[2]));
      hint('Calculează întâi fiecare parte: ' + left + ' și ' + right + '. Apoi compară rezultatele.');
      signChoices(L, R, left + ' = ' + L + ' și ' + right + ' = ' + R + '. Compară-le! 🔍', function(t){ solved(L + ' și ' + R + ': ' + t + ' ✔'); }, slot, left, right);
      say('Calculează ambele părți! 🚂');
    });
    X[2].push(function(){ // restul la plată
      var P = choice([200, 500]), price = pick(function(){ return rand(P / 4, P - 15); }, function(x){ return x % 10 !== 0; });
      var R = P - price, g = choice([{e:'🧸', n:'un ursuleț'}, {e:'🎨', n:'o cutie de acuarele'}, {e:'🪁', n:'un zmeu'}, {e:'🛼', n:'niște role'}, {e:'🎧', n:'niște căști'}, {e:'📚', n:'o carte'}]);
      storyQ(hero + ' cumpără ' + g.n + ' ' + g.e + ' care costă ' + lei(price) + '. Plătește cu o bancnotă de ' + P + ' de lei.', 'Cât rest primește?');
      hint('Restul = cât a dat − cât costă: ' + P + ' − ' + price + '. Atenție la împrumut!');
      calcPad(activity, P, '-', price, function(){ solved('Primește rest ' + lei(R) + ' 💵 ✔'); }, {card:CARD[2]});
      say('Cât rest primim? 💵');
    });
    X[2].push(function(){ // estimare
      var add = rand(0, 1) === 0;
      function near(h){ return h * 100 + choice([-3, -2, -1, 1, 2, 3, 4, -4]); }
      var o = pick(function(){ return add ? {a:near(rand(2, 5)), b:near(rand(1, 4))} : {a:near(rand(5, 9)), b:near(rand(1, 4))}; }, function(o){
        return o.a <= 999 && o.b >= 95 && (add ? o.a + o.b <= 999 : o.a - o.b >= 100);
      });
      var ra = Math.round(o.a / 100) * 100, rb = Math.round(o.b / 100) * 100, E = add ? ra + rb : ra - rb;
      storyQ(hero + ' vrea să ghicească repede, fără să calculeze exact. 🤔', 'Cam cât face ' + o.a + ' ' + (add ? '+' : MINUS) + ' ' + o.b + '?');
      visual.appendChild(inCard(eqEl([{v:o.a}, add ? '+' : MINUS, {v:o.b}, '≈', {v:'?'}]), CARD[2]));
      hint('Rotunjește fiecare număr la sute: ' + o.a + ' ≈ ' + ra + ', ' + o.b + ' ≈ ' + rb + '. Apoi calculează cu sutele.');
      choices(activity, uniq([E, E + 100, E - 100, E + 200]).filter(function(v){ return v > 0 && v <= 1000; }).map(function(v){
        return {label:'cam ' + v, ok:v === E, why:o.a + ' e aproape de ' + ra + ', iar ' + o.b + ' e aproape de ' + rb + '. ' + ra + ' ' + (add ? '+' : '−') + ' ' + rb + ' = ? 🤔'};
      }), function(){ solved(o.a + ' ' + (add ? '+' : MINUS) + ' ' + o.b + ' ≈ ' + ra + ' ' + (add ? '+' : MINUS) + ' ' + rb + ' = ' + E + ' (exact: ' + calc(o.a, add ? '+' : '-', o.b) + ') ✔'); }, {wide:true});
      say('Rotunjim la sute și ghicim! 🤔');
    });
    X[2].push(function(){ // completare până la suta următoare
      var a = pick(function(){ return rand(101, 989); }, function(x){ return x % 100 !== 0 && x % 10 !== 0; });
      var T = a - a % 100 + 100, ans = T - a, slot = slotEl();
      storyQ(hero + ' strânge ' + de(T, 'steluțe') + ' pentru o surpriză. Are deja ' + a + '. ⭐', 'Câte steluțe mai îi trebuie?');
      visual.appendChild(inCard(eqEl([{v:a}, '+', {v:slot}, '=', {v:T}]), CARD[2]));
      hint('Ce adunăm la ' + a + ' ca să ajungem la ' + T + '? Întâi completează până la zecea următoare, apoi până la sută. Sau calculează ' + T + ' − ' + a + '.');
      numPad(activity, slot, ans, function(){ solved(a + ' + ' + ans + ' = ' + T + ' ✔'); }, function(v){
        return 'Verifică: ' + a + ' + ' + v + ' = ' + (a + v) + ', nu ' + T + '. Calculează ' + T + ' − ' + a + '. ⭐';
      }, true);
      say('Cât mai trebuie până la ' + T + '? ⭐');
    });
    X[2].push(function(){ // celălalt termen
      var o = pick(function(){ return {a:rand(110, 499), b:rand(110, 450)}; }, function(o){ return o.a + o.b <= 999 && carries(o.a, o.b) <= 1; });
      var S = o.a + o.b, slot = slotEl();
      storyQ('Ghicitoare: suma a două numere este ' + S + '. Unul dintre ele este ' + o.a + '. 🧩', 'Care este celălalt număr?');
      visual.appendChild(inCard(eqEl([{v:o.a, k:'a', l:'termen'}, '+', {v:slot, k:'b', l:'termen'}, '=', {v:S, k:'s', l:'sumă'}]), CARD[2]));
      hint('Termenul necunoscut = suma − termenul cunoscut: ' + S + ' − ' + o.a + '.');
      numPad(activity, slot, o.b, function(){ solved(o.a + ' + ' + o.b + ' = ' + S + ' ✔'); }, function(v){
        if(v === S + o.a) return 'Termenul care lipsește e mai mic decât suma. Ca să-l aflăm, SCĂDEM: ' + S + ' − ' + o.a + '. 🧩';
        return 'Verifică: ' + o.a + ' + ' + v + ' = ' + (o.a + v) + ', nu ' + S + '. Calculează ' + S + ' − ' + o.a + '. 🧩';
      }, true);
      say('Ce număr lipsește? 🧩');
    });
    X[2].push(function(){ // cumpărături cu suma exactă
      var G = [{e:'🧸', n:'ursulețul'}, {e:'🎨', n:'acuarelele'}, {e:'🪁', n:'zmeul'}, {e:'📚', n:'cartea'}, {e:'🎧', n:'căștile'}, {e:'🛼', n:'rolele'}];
      var it = pick(function(){
        var g = shuffle(G.slice()).slice(0, 4), p = [rand(11, 45) * 10, rand(11, 45) * 10, rand(11, 45) * 10, rand(11, 45) * 10];
        return {g:g, p:p, B:p[0] + p[1]};
      }, function(o){
        if(uniq(o.p).length < 4) return false;
        for(var i = 0; i < 4; i++) for(var j = i + 1; j < 4; j++) if(!(i === 0 && j === 1) && o.p[i] + o.p[j] === o.B) return false;
        return o.B <= 900;
      });
      storyQ(hero + ' are exact ' + lei(it.B) + ' și vrea să cumpere DOUĂ lucruri, cheltuind toți banii. 🛍️', 'Ce poate cumpăra?');
      var shop = el('div', 'shop');
      shuffle([0, 1, 2, 3]).forEach(function(i){ var g = it.g[i], d = el('div', 'item'); d.appendChild(el('div', 'em', g.e)); d.appendChild(el('span', 'price', lei(it.p[i]))); shop.appendChild(d); });
      visual.appendChild(shop);
      hint('Adună prețurile câte două și caută perechea care face exact ' + it.B + ' lei. Socotește în zeci!');
      var pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
      var opts = [pairs[0]].concat(shuffle(pairs.slice(1)).slice(0, 3));
      choices(activity, opts.map(function(p){
        var sum = it.p[p[0]] + it.p[p[1]];
        return {label:it.g[p[0]].e + ' + ' + it.g[p[1]].e, sub:it.p[p[0]] + ' + ' + it.p[p[1]], ok:sum === it.B, why:it.p[p[0]] + ' + ' + it.p[p[1]] + ' = ' + sum + ' lei, nu ' + it.B + '. 🛍️'};
      }), function(){ solved(it.g[0].n + ' + ' + it.g[1].n + ' = ' + it.p[0] + ' + ' + it.p[1] + ' = ' + lei(it.B) + ' 🛍️ ✔'); });
      say('Care două lucruri costă exact ' + it.B + ' lei? 🛍️');
    });
    X[2].push(function(){ // lanț de operații cu sute
      var o = pick(function(){ return {s:rand(3, 8) * 100, x:rand(11, 29) * 10, y:rand(11, 39) * 10}; }, function(o){ return o.s - o.x >= 100 && o.s - o.x + o.y <= 999; });
      var r1 = o.s - o.x, r2 = r1 + o.y;
      storyQ('Un trenuleț 🚂 pleacă cu ' + de(o.s, 'pasageri') + '. La prima stație coboară ' + o.x + ', la a doua urcă ' + o.y + '.', 'Câți pasageri sunt acum în tren?');
      visual.appendChild(inCard(eqEl([{v:o.s}, '→', {v:MINUS + o.x}, '→', {v:'+' + o.y}, '→', {v:'?'}], 'small'), CARD[2]));
      hint('Întâi scădem pasagerii care coboară, apoi adunăm pasagerii care urcă.');
      var s1 = step('Pasul 1: Câți rămân după prima stație?');
      calcPad(s1, o.s, '-', o.x, function(){
        var s2 = step('Pasul 2: Urcă ' + o.y + '. Câți sunt acum?');
        calcPad(s2, r1, '+', o.y, function(){ solved(o.s + ' − ' + o.x + ' + ' + o.y + ' = ' + de(r2, 'pasageri') + ' 🚂 ✔'); }, {into:s2, small:true});
      }, {into:s1, small:true});
      say('Coboară, apoi urcă! 🚂');
    });
    X[2].push(function(){ // adevărat sau fals, cu trei cifre
      var add = rand(0, 1) === 0, o = add ? pick(function(){ return {a:rand(120, 599), b:rand(110, 380)}; }, function(o){ return carries(o.a, o.b) === 1 && o.a + o.b <= 999; })
        : pick(function(){ return {a:rand(350, 999), b:rand(110, 340)}; }, function(o){ return borrows(o.a, o.b) === 1 && o.a - o.b >= 100; });
      var op = add ? '+' : '-', r = calc(o.a, op, o.b), shown = rand(0, 1) ? r : r + choice(add ? [-10, -100] : [10, 100]), ok = shown === r;
      var txt = o.a + ' ' + sym(op) + ' ' + o.b + ' = ' + shown;
      storyQ('Un coleg a rezolvat o socoteală pe tablă. 🧑‍🏫', 'Este corect: ' + txt + '?');
      visual.appendChild(inCard(eqEl([{v:o.a}, sym(op), {v:o.b}, '=', {v:shown}]), CARD[2]));
      hint('Calculează în minte sau pe ciornă, pe coloane. Atenție la ' + (add ? '1 ținut în minte' : 'împrumut') + '!');
      trueFalse(ok, 'Ba da, rezultatul ' + r + ' este corect! 🧑‍🏫', 'Mai verifică: ' + o.a + ' ' + sym(op) + ' ' + o.b + ' nu face ' + shown + '. Ai grijă la ' + (add ? 'trecerea peste ordin' : 'împrumut') + '. 🧑‍🏫', function(){
        solved(ok ? txt + ' – corect ✔' : 'Greșit! Corect este ' + o.a + ' ' + sym(op) + ' ' + o.b + ' = ' + r + ' ✔');
      });
      say('E corect sau nu? 🧑‍🏫');
    });

    // ---------- Capitolul 4: proba, forme, ceasul, zilele, măsurile ----------
    var addEx = function(){ return pick(function(){ return {a:rand(120, 599), b:rand(110, 399)}; }, function(o){ return carries(o.a, o.b) <= 1 && o.a + o.b <= 999; }); };
    var subEx = function(){ return pick(function(){ return {a:rand(350, 999), b:rand(110, 340)}; }, function(o){ return borrows(o.a, o.b) <= 1 && o.a - o.b >= 100; }); };
    X[3].push(function(){ // proba adunării prin adunare
      var o = addEx(), s = o.a + o.b;
      storyQ('Calculo 🤖 a scris o adunare. Vrea s-o verifice altfel decât prin scădere.', 'Care este PROBA PRIN ADUNARE?');
      visual.appendChild(inCard(eqEl([{v:o.a, k:'a', l:'termen'}, '+', {v:o.b, k:'b', l:'termen'}, '=', {v:s, k:'s', l:'sumă'}], 'small'), CARD[3]));
      hint('Proba adunării prin adunare: schimbăm locul termenilor. Suma trebuie să rămână aceeași.');
      choices(activity, [
        {label:o.b + ' + ' + o.a + ' = ' + s, ok:true},
        {label:s + ' − ' + o.b + ' = ' + o.a, ok:false, why:'Aceasta este proba prin SCĂDERE. Noi căutăm proba prin ADUNARE! ➕'},
        {label:s + ' + ' + o.a, ok:false, why:'Nu adunăm suma! Schimbăm doar locul termenilor. 🔄'},
        {label:o.a + ' + ' + s, ok:false, why:'Nu adunăm suma! Schimbăm doar locul termenilor. 🔄'}
      ], function(){ solved('Proba: ' + o.b + ' + ' + o.a + ' = ' + s + ' 🔄 ✔'); }, {wide:true});
      say('Schimbăm locul termenilor! 🔄');
    });
    X[3].push(function(){ // proba scăderii prin scădere
      var o = subEx(), d = o.a - o.b;
      storyQ('Calculo 🤖 a scris o scădere.', 'Care este PROBA PRIN SCĂDERE?');
      visual.appendChild(inCard(eqEl([{v:o.a, k:'s', l:'descăzut'}, MINUS, {v:o.b, k:'b', l:'scăzător'}, '=', {v:d, k:'a', l:'diferență'}], 'small'), CARD[3]));
      hint('Proba scăderii prin scădere: descăzutul − diferența = scăzătorul.');
      choices(activity, [
        {label:o.a + ' − ' + d + ' = ' + o.b, ok:true},
        {label:d + ' + ' + o.b + ' = ' + o.a, ok:false, why:'Aceasta este proba prin ADUNARE. Noi căutăm proba prin SCĂDERE! ➖'},
        {label:d + ' − ' + o.b, ok:false, why:'Pornim de la descăzut (' + o.a + ') și scădem diferența. 🔍'},
        {label:o.a + ' + ' + d, ok:false, why:'Proba prin scădere este o scădere! ➖'}
      ], function(){ solved('Proba: ' + o.a + ' − ' + d + ' = ' + o.b + ' ✔'); }, {wide:true});
      say('Din descăzut scădem diferența! 🔍');
    });
    X[3].push(function(){ // ce calcul a fost verificat
      var add = rand(0, 1) === 0, o = add ? addEx() : subEx(), r = add ? o.a + o.b : o.a - o.b;
      var proba = add ? r + ' − ' + o.b + ' = ' + o.a : r + ' + ' + o.b + ' = ' + o.a;
      var good = add ? o.a + ' + ' + o.b + ' = ' + r : o.a + ' − ' + o.b + ' = ' + r;
      storyQ('Calculo 🤖 a făcut o probă: ' + proba + '.', 'Ce calcul a verificat Calculo?');
      visual.appendChild(robotLine(proba));
      hint(add ? 'Proba prin scădere verifică o ADUNARE: din sumă (' + r + ') am scăzut un termen (' + o.b + ') și am obținut celălalt termen (' + o.a + ').' :
        'Proba prin adunare verifică o SCĂDERE: diferența (' + r + ') + scăzătorul (' + o.b + ') = descăzutul (' + o.a + ').');
      choices(activity, [
        {label:good, ok:true},
        {label:add ? o.a + ' − ' + o.b + ' = ' + r : o.a + ' + ' + o.b + ' = ' + r, ok:false, why:'Socoteala aceasta nu e adevărată! Uită-te la numerele din probă. 🔍'},
        {label:add ? o.a + ' + ' + r + ' = ' + o.b : r + ' − ' + o.b + ' = ' + o.a, ok:false, why:'Socoteala aceasta nu e adevărată! Uită-te la numerele din probă. 🔍'}
      ], function(){ solved(good + ' – proba: ' + proba + ' ✔'); }, {wide:true});
      say('Ce socoteală se ascunde în spatele probei? 🤖');
    });
    function robotLine(txt){ return inCard(eqEl([{v:'🤖'}, {v:txt}], 'small'), CARD[3]); }
    X[3].push(function(){ // laturi și colțuri
      var k = choice(SHAPES), corners = k === 'cerc' ? true : rand(0, 1) === 0;
      var N = {cerc:0, triunghi:3, 'pătrat':4, dreptunghi:4}[k];
      storyQ(hero + ' a desenat o formă. ✏️', 'Câte ' + (corners ? 'COLȚURI' : 'LATURI') + ' are un ' + k + '?');
      var box = el('div', 'shape-big'); box.appendChild(shapeSvg(k, choice(SHAPE_COLORS), 130)); visual.appendChild(box);
      hint('Numără cu degetul fiecare ' + (corners ? 'colț' : 'latură') + '. Cercul e rotund: nu are colțuri.');
      choices(activity, [0, 3, 4, 5].map(function(v){
        return {label:String(v), ok:v === N, why:'Numără din nou ' + (corners ? 'colțurile' : 'laturile') + ' formei! ✏️'};
      }), function(){ solved('Un ' + k + ' are ' + N + ' ' + (corners ? (N === 1 ? 'colț' : 'colțuri') : (N === 1 ? 'latură' : 'laturi')) + ' ✔'); }, {keep:true});
      say('Numără cu atenție! ✏️');
    });
    X[3].push(function(){ // numărăm formele dintr-un desen
      var target = choice(SHAPES), n = rand(2, 5), list = [];
      for(var i = 0; i < n; i++) list.push(target);
      var others = SHAPES.filter(function(s){ return s !== target; });
      while(list.length < n + rand(4, 6)) list.push(choice(others));
      shuffle(list);
      storyQ('Pe un steag sunt desenate multe forme. 🚩', 'Câte ' + SHAPE_PL[target] + ' sunt?');
      var area = el('div', 'rq-shapes');
      list.forEach(function(k){ area.appendChild(shapeSvg(k, choice(SHAPE_COLORS), 52)); });
      visual.appendChild(area);
      hint('Caută doar ' + SHAPE_PL[target] + ' și numără-le pe rând, de la stânga la dreapta.');
      choices(activity, uniq([n, n + 1, n - 1, n + 2]).filter(function(v){ return v >= 1; }).map(function(v){
        return {label:String(v), ok:v === n, why:'Mai numără o dată doar ' + SHAPE_PL[target] + '! 🔍'};
      }), function(){ solved('Sunt ' + n + ' ' + SHAPE_PL[target].replace(/le$/, '') + ' ✔'); });
      say('Numără doar ' + SHAPE_PL[target] + '! 🔍');
    });
    X[3].push(function(){ // ce formă are obiectul
      var O = [['roata bicicletei', 'cerc'], ['o monedă', 'cerc'], ['farfuria', 'cerc'], ['o felie de pizza', 'triunghi'],
        ['semnul „Cedează trecerea”', 'triunghi'], ['acoperișul unei căsuțe', 'triunghi'], ['fața unui zar', 'pătrat'],
        ['o tablă de șah', 'pătrat'], ['ușa clasei', 'dreptunghi'], ['un plic', 'dreptunghi'], ['ecranul televizorului', 'dreptunghi'], ['o bancnotă', 'dreptunghi']];
      var it = choice(O);
      storyQ(hero + ' se uită în jur și caută forme. 👀', 'Ce formă are ' + it[0] + '?');
      hint('Cercul e rotund. Triunghiul are 3 laturi. Pătratul are 4 laturi egale. Dreptunghiul are 2 laturi lungi și 2 scurte.');
      choices(activity, SHAPES.map(function(k){
        return {label:k, ok:k === it[1], why:'Gândește-te bine cum arată ' + it[0] + '. Câte laturi are? 👀'};
      }), function(){ solved(it[0].charAt(0).toUpperCase() + it[0].slice(1) + ' are formă de ' + it[1] + ' ✔'); }, {wide:true});
      say('Ce formă are? 👀');
    });
    X[3].push(function(){ // model de forme
      var len = rand(2, 3), pat = shuffle(SHAPES.slice()).slice(0, len), cols = shuffle(SHAPE_COLORS.slice()).slice(0, len), shown = len === 2 ? 7 : 8;
      var ans = pat[shown % len];
      storyQ('Forme puse după o regulă. 🔁', 'Ce formă urmează?');
      var area = el('div', 'rq-shapes');
      for(var i = 0; i < shown; i++) area.appendChild(shapeSvg(pat[i % len], cols[i % len], 46));
      area.appendChild(el('div', 'rq-q', '?'));
      visual.appendChild(area);
      hint('Caută grupul de forme care se repetă. După ce se termină grupul, el începe din nou.');
      choices(activity, SHAPES.map(function(k){
        return {label:k, ok:k === ans, why:'Uită-te care forme se repetă: ' + pat.join(', ') + ', apoi iar ' + pat[0] + '… 🔁'};
      }), function(){ solved('Regula: ' + pat.join(', ') + ' – urmează ' + ans + ' ✔'); }, {wide:true});
      say('Găsește regula! 🔁');
    });
    X[3].push(function(){ // găsește calculul greșit
      var add = rand(0, 1) === 0, o1 = add ? addEx() : subEx(), o2 = pick(add ? addEx : subEx, function(o){ return o.a !== o1.a; });
      var op = add ? '+' : '-', r1 = calc(o1.a, op, o1.b), r2 = calc(o2.a, op, o2.b) + choice([10, -10, 100, 1, -1]);
      var L1 = o1.a + ' ' + sym(op) + ' ' + o1.b + ' = ' + r1, L2 = o2.a + ' ' + sym(op) + ' ' + o2.b + ' = ' + r2;
      storyQ('Calculo 🤖 a rezolvat două exerciții, dar a greșit unul!', 'Care calcul este GREȘIT?');
      hint('Fă proba pentru fiecare: ' + (add ? 'din sumă scade un termen – trebuie să obții celălalt termen.' : 'adună diferența cu scăzătorul – trebuie să obții descăzutul.'));
      choices(activity, [
        {label:L1, ok:false, why:'Fă proba: ' + (add ? r1 + ' − ' + o1.b + ' = ' + o1.a : r1 + ' + ' + o1.b + ' = ' + o1.a) + '. Proba iese, deci acesta e corect! 🔍'},
        {label:L2, ok:true}
      ], function(){ solved('Calculo a greșit: corect este ' + o2.a + ' ' + sym(op) + ' ' + o2.b + ' = ' + calc(o2.a, op, o2.b) + ' ✔'); }, {wide:true});
      say('Prinde greșeala lui Calculo! 🔍');
    });
    X[3].push(function(){ // ceasul
      var M = [0, 30, 15, 45], h = rand(1, 12), m = choice(M);
      function lab(hh, mm){ return hh + ':' + (mm < 10 ? '0' : '') + mm; }
      function talk(hh, mm){
        var nx = hh % 12 + 1;
        return mm === 0 ? 'ora ' + hh : mm === 30 ? hh + ' și jumătate' : mm === 15 ? hh + ' și un sfert' : nx + ' fără un sfert';
      }
      var opts = [[h, m]];
      shuffle(M.filter(function(x){ return x !== m; })).slice(0, 2).forEach(function(x){ opts.push([h, x]); });
      opts.push([h % 12 + 1, m]);
      storyQ('Ceasul din turn 🕰️ arată ora.', 'Cât arată ceasul?');
      visual.appendChild(clockSvg(h, m));
      hint('Acul MIC arată ora. Acul MARE arată minutele: sus (la 12) = fix, jos (la 6) = și jumătate, la 3 = și un sfert, la 9 = fără un sfert.');
      choices(activity, opts.map(function(p){
        return {label:lab(p[0], p[1]), sub:talk(p[0], p[1]), ok:p[0] === h && p[1] === m,
          why:'Uită-te întâi la acul mare (minutele), apoi la acul mic (ora). 🕰️'};
      }), function(){ solved('Ceasul arată ' + lab(h, m) + ' – ' + talk(h, m) + ' ✔'); }, {wide:true});
      say('Acul mic – ora, acul mare – minutele! 🕰️');
    });
    X[3].push(function(){ // zilele săptămânii
      var D = ['luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică'], i = rand(0, 6), after = rand(0, 1) === 0;
      var ans = D[(i + (after ? 1 : 6)) % 7];
      storyQ('Azi este ' + D[i] + '. 📅', after ? 'Ce zi va fi MÂINE?' : 'Ce zi a fost IERI?');
      visual.appendChild(inCard(el('div', 'rq-words', '📅 Azi: ' + D[i]), CARD[3]));
      hint('Zilele săptămânii, în ordine: luni, marți, miercuri, joi, vineri, sâmbătă, duminică. După duminică vine iar luni.');
      choices(activity, uniq([ans, D[(i + 2) % 7], D[(i + 5) % 7], D[i]]).map(function(d){
        return {label:d, ok:d === ans, why:'Spune zilele în ordine, începând cu ' + D[i] + '. ' + (after ? 'Mâine' : 'Ieri') + ' e ziua ' + (after ? 'de după' : 'de dinainte') + '! 📅'};
      }), function(){ solved((after ? 'Mâine va fi ' : 'Ieri a fost ') + ans + ' ✔'); }, {wide:true});
      say('Spune zilele săptămânii în ordine! 📅');
    });
    X[3].push(function(){ // unități de măsură
      var Q = [['lungimea unei bănci', 'metrul'], ['lungimea unui creion', 'centimetrul'], ['cât cântărește un pepene', 'kilogramul'],
        ['câtă apă e într-o găleată', 'litrul'], ['cât durează un film', 'ora'], ['cât costă o carte', 'leul'], ['câtă limonadă e într-o sticlă', 'litrul'],
        ['cât cântărește un sac de cartofi', 'kilogramul'], ['înălțimea unui copac', 'metrul']];
      var it = choice(Q), all = ['metrul', 'centimetrul', 'kilogramul', 'litrul', 'ora', 'leul'];
      var opts = [it[1]].concat(shuffle(all.filter(function(u){ return u !== it[1] && !(it[1] === 'metrul' && u === 'centimetrul') && !(it[1] === 'centimetrul' && u === 'metrul'); })).slice(0, 3));
      var WHY = {metrul:'Metrul măsoară lungimi.', centimetrul:'Centimetrul măsoară lungimi mici.', kilogramul:'Kilogramul măsoară cât de greu e ceva.',
        litrul:'Litrul măsoară lichide (apă, lapte, suc).', ora:'Ora măsoară timpul.', leul:'Leul este banul nostru.'};
      storyQ(hero + ' vrea să măsoare ' + it[0] + '. 📏', 'Ce unitate de măsură folosește?');
      hint('Lungimea: metrul, centimetrul. Greutatea (masa): kilogramul. Lichidele: litrul. Timpul: ora, minutul. Banii: leul.');
      choices(activity, opts.map(function(u){
        return {label:u, ok:u === it[1], why:WHY[u] + ' Noi vrem să aflăm ' + it[0] + '. 📏'};
      }), function(){ solved('Pentru ' + it[0] + ' folosim ' + it[1] + ' ✔'); }, {wide:true});
      say('Cu ce măsurăm? 📏');
    });

    // ---------- Capitolul 5: înmulțirea până la 100 ----------
    X[4].push(function(){ // factorul care lipsește
      var a = rand(2, 9), b = rand(2, 10), p = a * b, slot = el('span', 'v slot', '?'), first = rand(0, 1) === 0;
      storyQ(first ? hero + ' a pus ' + p + ' brioșe 🧁 în câteva tăvi, câte ' + b + ' în fiecare tavă.' :
        hero + ' a pus ' + p + ' brioșe 🧁 în ' + a + ' tăvi, la fel de multe în fiecare tavă.', 'Ce număr lipsește?');
      visual.appendChild(inCard(eqEl(first ? [{v:slot, k:'a'}, MUL, {v:b, k:'b'}, '=', {v:p, k:'s'}] : [{v:a, k:'a'}, MUL, {v:slot, k:'b'}, '=', {v:p, k:'s'}]), CARD[4]));
      var known = first ? b : a, ans = first ? a : b;
      hint('Numără din ' + known + ' în ' + known + ' până ajungi la ' + p + '. De câte ori ai numărat? Acela e numărul care lipsește.');
      choices(activity, numChoices(ans, function(v){ return v + ' × ' + known + ' = ' + v * known + ', nu ' + p + '. Numără din ' + known + ' în ' + known + '! 🧁'; }, [1, -1, 2, -2], 1, 10), function(){
        slot.textContent = String(ans); slot.classList.add('ok');
        solved(a + ' × ' + b + ' = ' + p + ' ✔');
      });
      say('Ce factor lipsește? 🧁');
    });
    X[4].push(function(){ // dublul și triplul
      var k = rand(2, 3), n = rand(2, 10), name = k === 2 ? 'DUBLUL' : 'TRIPLUL';
      storyQ(hero + ' se joacă cu numere fermecate. 🪄', 'Cât este ' + name + ' lui ' + n + '?');
      hint(name.charAt(0) + name.slice(1).toLowerCase() + ' unui număr înseamnă de ' + k + ' ori numărul: ' + k + ' × ' + n + ' = ' + rep(n, k) + '.');
      calcPad(activity, k, '*', n, function(){ solved(name.charAt(0) + name.slice(1).toLowerCase() + ' lui ' + n + ' este ' + k * n + ' ✔'); }, {card:CARD[4], keys:['a', 'b', 's']});
      say(k === 2 ? 'Dublul = de 2 ori! 🪄' : 'Triplul = de 3 ori! 🪄');
    });
    X[4].push(function(){ // de k ori mai multe
      var n = rand(2, 9), k = rand(2, 5), g = choice([['baloane', '🎈'], ['fluturi', '🦋'], ['flori', '🌸'], ['steluțe', '⭐'], ['scoici', '🐚']]);
      storyQ('Prietena lui ' + hero + ' are ' + n + ' ' + g[0] + ' ' + g[1] + '. ' + hero + ' are de ' + k + ' ori mai multe.', 'Câte ' + g[0] + ' are ' + hero + '?');
      hint('„De ' + k + ' ori mai multe” înseamnă că înmulțim: ' + k + ' × ' + n + '. Nu adunăm ' + k + '!');
      calcPad(activity, k, '*', n, function(){ solved(k + ' × ' + n + ' = ' + k * n + ' ' + g[0] + ' ' + g[1] + ' ✔'); }, {card:CARD[4], keys:['a', 'b', 's']});
      say('„De ' + k + ' ori mai multe” – înmulțim! ✖️');
    });
    X[4].push(function(){ // comparăm produse
      var o = pick(function(){ return {a:rand(2, 9), b:rand(2, 9), c:rand(2, 9), d:rand(2, 9)}; }, function(o){
        return Math.abs(o.a * o.b - o.c * o.d) <= 8 && !(o.a === o.c && o.b === o.d) && !(o.a === o.d && o.b === o.c);
      });
      var L = o.a * o.b, R = o.c * o.d, slot = el('span', 'v slot', '?'), left = mul(o.a, o.b), right = mul(o.c, o.d);
      storyQ('Două cutii cu bomboane 🍬 au înmulțiri pe capac.', 'Ce semn punem?');
      visual.appendChild(inCard(eqEl([{v:left}, {v:slot}, {v:right}]), CARD[4]));
      hint('Calculează fiecare produs, apoi compară-le.');
      signChoices(L, R, left + ' = ' + L + ' și ' + right + ' = ' + R + '. Compară-le! 🍬', function(t){ solved(L + ' și ' + R + ': ' + t + ' ✔'); }, slot, left, right);
      say('Calculează ambele produse! 🍬');
    });
    X[4].push(function(){ // picioarele animalelor
      var A = [['pisici', '🐈', 4], ['găini', '🐔', 2], ['buburuze', '🐞', 6], ['păianjeni', '🕷️', 8], ['rățuște', '🦆', 2], ['cățeluși', '🐶', 4], ['albine', '🐝', 6]];
      var it = choice(A), k = rand(2, 7);
      storyQ('În grădină sunt ' + k + ' ' + it[0] + ' ' + it[1] + '. Fiecare are ' + it[2] + ' picioare.', 'Câte picioare au în total?');
      var row = el('div', 'rq-big'); row.textContent = new Array(k + 1).join(it[1]); visual.appendChild(row);
      hint('Sunt ' + k + ' ' + it[0] + ' cu câte ' + it[2] + ' picioare: de ' + k + ' ori câte ' + it[2] + '.');
      calcPad(activity, k, '*', it[2], function(){ solved(mul(k, it[2]) + ' = ' + k * it[2] + ' picioare ✔'); }, {card:CARD[4], keys:['a', 'b', 's']});
      say('Câte picioare are fiecare? 🐾');
    });
    X[4].push(function(){ // ce înmulțire are produsul dat
      var a = rand(3, 9), b = rand(2, 9), P = a * b;
      var bad = uniq(shuffle([[a + 1, b], [a, b - 1], [a - 1, b + 1], [a + 2, b], [b + 1, a]]).filter(function(x){ return x[0] >= 1 && x[1] >= 1 && x[0] * x[1] !== P; }).map(function(x){ return mul(x[0], x[1]); })).slice(0, 2);
      storyQ('Cufărul se deschide cu înmulțirea care dă ' + P + '. 🗝️', 'Care înmulțire are produsul ' + P + '?');
      visual.appendChild(inCard(eqEl([{v:'?'}, '=', {v:P, hl:true}]), CARD[4]));
      hint('Calculează fiecare înmulțire și caută produsul ' + P + '.');
      choices(activity, [{label:mul(a, b), ok:true}].concat(bad.map(function(l){
        var f = l.split(' ' + MUL + ' ');
        return {label:l, ok:false, why:l + ' = ' + Number(f[0]) * Number(f[1]) + ', nu ' + P + '. 🗝️'};
      })).concat([{label:a + ' + ' + b, ok:false, why:'Aceasta e o adunare: ' + a + ' + ' + b + ' = ' + (a + b) + '. Noi căutăm o înmulțire! ✖️'}]), function(){
        solved(mul(a, b) + ' = ' + P + ' 🗝️ ✔');
      }, {wide:true});
      say('Găsește înmulțirea potrivită! 🗝️');
    });
    X[4].push(function(){ // înmulțirea ca adunare repetată
      var a = rand(2, 5), b = pick(function(){ return rand(2, 9); }, function(v){ return v !== a; });
      storyQ(hero + ' vrea să scrie ' + mul(a, b) + ' ca adunare. ✏️', 'Care adunare este egală cu ' + mul(a, b) + '?');
      visual.appendChild(inCard(eqEl([{v:a, k:'a'}, MUL, {v:b, k:'b'}, '=', {v:'?'}]), CARD[4]));
      hint(mul(a, b) + ' înseamnă „de ' + a + ' ori câte ' + b + '”: îl adunăm pe ' + b + ' de ' + a + ' ori.');
      choices(activity, [
        {label:rep(b, a), ok:true},
        {label:a + ' + ' + b, ok:false, why:'Așa am aduna doar o dată ' + a + ' și ' + b + '. Noi adunăm ' + b + ' de ' + a + ' ori! ✏️'},
        {label:rep(b, a + 1), ok:false, why:'Numără termenii: trebuie să fie exact ' + a + '. ✏️'},
        {label:rep(b + 1, a), ok:false, why:'Termenul care se repetă este ' + b + '. ✏️'}
      ], function(){ solved(mul(a, b) + ' = ' + rep(b, a) + ' = ' + a * b + ' ✔'); }, {wide:true});
      say('De ' + a + ' ori câte ' + b + '! ✏️');
    });
    X[4].push(function(){ // problemă: înmulțire, apoi adunare
      var k = rand(2, 6), n = rand(3, 9), e = rand(2, 9), P = k * n, T = P + e;
      storyQ(hero + ' are ' + k + ' cutii cu câte ' + n + ' creioane colorate ✏️ și încă ' + e + ' creioane pe masă.', 'Câte creioane are în total?');
      visual.appendChild(C.basketsEl(k, n, '✏️'));
      hint('Întâi aflăm câte creioane sunt în cutii (înmulțire), apoi adunăm creioanele de pe masă.');
      var s1 = step('Pasul 1: Câte creioane sunt în cutii?');
      calcPad(s1, k, '*', n, function(){
        var s2 = step('Pasul 2: Adună și creioanele de pe masă!');
        calcPad(s2, P, '+', e, function(){ solved(mul(k, n) + ' + ' + e + ' = ' + P + ' + ' + e + ' = ' + T + ' creioane ✔'); }, {into:s2, small:true});
      }, {into:s1, small:true, keys:['a', 'b', 's']});
      say('Întâi înmulțim, apoi adunăm! 🧩');
    });
    X[4].push(function(){ // bani: preț × cantitate
      var p = rand(2, 10), q = rand(2, 9), g = choice([['acadele', '🍭'], ['baloane', '🎈'], ['caiete', '📒'], ['brioșe', '🧁'], ['abțibilduri', '⭐']]);
      storyQ('La magazin, o bucată costă ' + lei(p) + '. ' + hero + ' cumpără ' + q + ' ' + g[0] + ' ' + g[1] + '.', 'Câți lei plătește?');
      hint('Plătește de ' + q + ' ori câte ' + p + ' lei: ' + q + ' × ' + p + '.');
      calcPad(activity, q, '*', p, function(){ solved(mul(q, p) + ' = ' + lei(q * p) + ' 💰 ✔'); }, {card:CARD[4], keys:['a', 'b', 's']});
      say('De ' + q + ' ori câte ' + p + ' lei! 💰');
    });
    X[4].push(function(){ // numărăm din n în n (6–9)
      var n = rand(6, 9), vals = [n, 2 * n, 3 * n, 4 * n, 5 * n], hide = rand(2, 4), slot = slotEl(), items = [];
      vals.forEach(function(v, i){ if(i) items.push(','); items.push(i === hide ? {v:slot} : {v:v}); });
      storyQ(hero + ' sare pe trambulină din ' + n + ' în ' + n + '. 🤸', 'Ce număr lipsește?');
      visual.appendChild(inCard(eqEl(items, 'small'), CARD[4]));
      hint('Fiecare săritură adaugă ' + n + '. Pornește de la ' + vals[hide - 1] + ' și adună ' + n + '.');
      numPad(activity, slot, vals[hide], function(){ solved('Din ' + n + ' în ' + n + ': ' + vals.join(', ') + ' ✔'); }, function(v){
        return v + ' nu e corect. ' + vals[hide - 1] + ' + ' + n + ' = ? 🤸';
      }, false);
      say('Din ' + n + ' în ' + n + '! 🤸');
    });
    X[4].push(function(){ // adevărat sau fals
      var a = rand(3, 9), b = rand(3, 9), p = a * b, shown = rand(0, 1) ? p : p + choice([a, -a, b, -b, 1, -1, 2]), ok = shown === p;
      storyQ('O bufniță 🦉 spune o înmulțire.', 'Este adevărat: ' + mul(a, b) + ' = ' + shown + '?');
      visual.appendChild(inCard(eqEl([{v:a, k:'a'}, MUL, {v:b, k:'b'}, '=', {v:shown, k:'s'}]), CARD[4]));
      hint('Numără din ' + b + ' în ' + b + ', de ' + a + ' ori, și compară cu ' + shown + '.');
      trueFalse(ok, 'Ba da, ' + mul(a, b) + ' chiar face ' + p + '! 🦉', 'Mai socotește: ' + mul(a, b) + ' nu face ' + shown + '. 🦉', function(){
        solved(ok ? mul(a, b) + ' = ' + p + ' – adevărat ✔' : 'Fals! ' + mul(a, b) + ' = ' + p + ' ✔');
      });
      say('Are dreptate bufnița? 🦉');
    });
    X[4].push(function(){ // înmulțirea cu 10
      var n = rand(2, 9), first = rand(0, 1) === 0, a = first ? n : 10, b = first ? 10 : n;
      storyQ(hero + ' are ' + (first ? n + ' pachete cu câte 10' : '10 pachete cu câte ' + n) + ' bile. 🎱', 'Cât face ' + mul(a, b) + '?');
      visual.appendChild(inCard(eqEl([{v:a, k:'a'}, MUL, {v:b, k:'b'}, '=', {v:'?'}]), CARD[4]));
      hint('Când înmulțim cu 10, scriem numărul și adăugăm un 0 la final: ' + n + ' × 10 = ' + n + '0.');
      choices(activity, uniq([n * 10, n + 10, n * 10 + 10, n * 100]).map(function(v){
        return {label:String(v), ok:v === n * 10, why:'La înmulțirea cu 10 adăugăm un 0: ' + n + ' → ' + n + '0. 🎱'};
      }), function(){ solved(mul(a, b) + ' = ' + n * 10 + ' ✔'); });
      say('Truc: cu 10 adăugăm un 0! 🎱');
    });

    return X;
  }

  window.RebeQuestions = { build: build, words: words };
})();
