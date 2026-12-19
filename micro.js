/* I micronutrienti: quanto calcio, ferro, zinco c'e' in quello che hai mangiato.
 *
 * I valori stanno in data/micro.json (tabella USDA, riferimenti EFSA), mai qui.
 * Tre regole tengono in piedi il conto:
 *
 * 1. **Un buco si dichiara.** Di molti alimenti i micronutrienti non si sanno:
 *    accanto a ogni somma viaggia la sua `cop`, la quota di calorie di cui il
 *    dato esiste. "Basso" si dice solo quando la copertura basta; altrimenti
 *    la risposta e' "dati parziali", mai "ti manca".
 * 2. **Gli integratori non si sommano.** 2000 µg di B12 presi il lunedi' non
 *    sono 286 al giorno: se ne assorbe una parte minima, e una media del
 *    genere sarebbe un numero falso. Si dice che li hai presi, e quante volte.
 * 3. **Il riferimento e' una quantita' larga**, pensata per coprire quasi
 *    tutti: starci sotto non e' una carenza, e la UI lo dice.
 */
'use strict';

let MICRO = null;                       // data/micro.json
const MICRO_COP = 0.8;                  // sotto, "basso" non si puo' dire
const MICRO_OK = 0.9;                   // la quota del riferimento che basta
const MICRO_NEUTRE = new Set(['bio', 'biologico', 'biologica', 'fresco', 'fresca', 'freschi',
  'fresche', 'crudo', 'cruda', 'crudi', 'crude', 'surgelato', 'surgelata', 'surgelati', 'surgelate']);

const microNutrienti = () => MICRO?.nutrienti || [];

/* ------------------------------------------------- di chi si sa cosa */
/**
 * La chiave con cui si confrontano due nomi: senza parole vuote, senza
 * "bio" e "fresco", senza la vocale finale — cosi' "mandorla" trova
 * "mandorle". Di proposito **non** basta che un nome contenga l'altro: "latte
 * di cocco" contiene "latte", e gli regalerebbe la B12 del latte vaccino.
 */
function microChiave(nome) {
  return paroleAlimento(nome)
    .filter(w => w.length > 1 && !MICRO_NEUTRE.has(w))
    .map(w => w.length > 3 ? w.replace(/[aeiouàèéìòù]+$/, '') : w)
    .sort().join(' ');
}
let _microIdx = null;
function microTabella(nome) {
  if (!MICRO || !nome) return null;
  if (MICRO.alimenti[nome]) return nome;
  if (!_microIdx) {
    _microIdx = new Map();
    for (const n of Object.keys(MICRO.alimenti)) _microIdx.set(microChiave(n), n);
    for (const [a, n] of Object.entries(MICRO.alias || {})) _microIdx.set(microChiave(a), n);
  }
  return _microIdx.get(microChiave(nome)) || null;
}

/** "Somiglia a": il collegamento scelto dall'utente per un alimento senza dati. */
function microLegame(nome) { return S.piano?.micro?.[nome] || null; }
function microLega(nome, voce) {
  const p = piano();
  p.micro ||= {};
  if (voce) p.micro[nome] = voce; else delete p.micro[nome];
  save();
}

/**
 * I micronutrienti di un alimento per 100 g, o `null` se non si sa niente.
 * L'etichetta vince sulla tabella, voce per voce: una confezione dichiara il
 * calcio aggiunto e tace sul potassio, e il potassio resta quello di tabella.
 */
function microDi(nome, prod) {
  const pr = prod ? prodotti().find(x => x.id === prod) : null;
  const n = pr ? pr.nome : nome;
  const ove = pr ? null : overrideDi(n);
  const etic = pr?.micro || ove?.micro || (pr ? null : D.alimenti[n]?.micro) || null;
  const voce = microLegame(n) || microTabella(n);
  const tab = voce ? MICRO?.alimenti[voce] : null;
  if (!etic && !tab) return null;
  return { v: { ...(tab?.v || {}), ...(etic || {}) }, voce,
           animale: !!tab?.animale,
           stima: !!tab?.stima || (!!voce && voce === microLegame(n)) };
}

/* ------------------------------------------------------------ i conti */
/**
 * Di cosa era fatta una voce del fuori piano. Le voci salvano nome e macro, non
 * l'alimento: quando c'e' la ricetta si riscala sulle calorie registrate,
 * altrimenti si legge "tofu 150 g" dal nome, che l'app scrive sempre uguale.
 */
function microExtra(e) {
  if (Array.isArray(e.ing) && e.ing.length) return e.ing;
  if (e.ricetta) {
    const p = pasto(e.ricetta), m = p ? macroRicetta(p) : null;
    if (p?.ingredienti?.length && m?.kcal > 0) {
      const f = (e.kcal || 0) / m.kcal;
      return p.ingredienti.map(i => ({ ...i, qta: i.qta * f }));
    }
  }
  const x = String(e.nome || '').match(/^(.+?)(?:\s*·)?\s+([\d.]+(?:,\d+)?)\s*(?:g|ml)$/);
  if (!x) return null;
  const nome = x[1].trim(), qta = +x[2].replace(/\./g, '').replace(',', '.');
  if (!(qta > 0)) return null;
  if (D.alimenti[nome]) return [{ alimento: nome, qta }];
  const pr = prodotti().find(p => p.nome === nome);
  return pr ? [{ alimento: nome, qta, prod: pr.id }] : null;
}

/** Tutto quello che e' stato mangiato in un giorno: ingredienti, e il resto. */
function microVoci(k) {
  const d = S.log[k], out = [];
  if (!d) return out;
  const metti = (i) => {
    const kcal = macroIngrediente(i).kcal || 0;
    out.push({ nome: i.alimento, qta: i.qta, prod: i.prod || null, kcal });
  };
  for (const s of slotsGiorno(k)) {
    const sid = chiaveP(s);
    if (!d.pasti?.[sid]) continue;
    const ing = ingredientiGiorno(sid, k);
    if (ing.length) ing.forEach(metti);
    else out.push({ nome: ricettaGiorno(sid, k)?.nome || s.slot, ignoto: true,
                    kcal: mealMGiorno(sid, k).kcal || 0 });
  }
  for (const e of (d.extra || [])) {
    const ing = microExtra(e);
    if (ing) ing.forEach(metti);
    else out.push({ nome: e.nome || 'Fuori piano', ignoto: true, kcal: e.kcal || 0 });
  }
  return out;
}

/**
 * Il riferimento di un nutriente per chi usa l'app.
 * Lo zinco delle piante e' legato ai fitati e se ne assorbe meno: senza
 * alimenti animali nel periodo il riferimento e' quello alto di EFSA.
 */
function microRif(x, vegetale) {
  const f = D.profilo?.sesso === 'f', eta = D.profilo?.eta;
  if (x.giovani && eta >= 18 && eta <= 24) return x.giovani;
  if (f && x.f50 && eta >= 51) return x.f50;
  if (vegetale && x.m_veg) return f ? x.f_veg : x.m_veg;
  return f ? x.f : x.m;
}

/** Quante volte, nel periodo, hai preso un integratore che porta quel nutriente. */
function microIntegratori(x, giorni) {
  const re = new RegExp(x.cerca, 'i');
  const presi = {};
  for (const k of giorni)
    for (const [nome, v] of Object.entries(S.log[k]?.integratori || {}))
      if (v && re.test(nome)) presi[nome] = (presi[nome] || 0) + 1;
  const n = Object.keys(presi);
  if (!n.length) return null;
  const nome = n.sort((a, b) => presi[b] - presi[a])[0];
  const s = D.integratori.find(i => i.nome === nome);
  return { nome, volte: presi[nome], settimanale: s?.cadenza === 'settimanale' };
}

/**
 * Le medie del periodo, sui giorni registrati davvero. Come per i macro, un
 * giorno sotto le 400 kcal e' un giorno segnato a meta' e abbasserebbe tutto.
 * Un giorno solo si prende com'e'.
 */
function microPeriodo(giorni) {
  const N = microNutrienti();
  const tot = {}, cop = {}, fonti = {}, ignoti = new Map(), stimati = new Set();
  for (const x of N) { tot[x.id] = 0; cop[x.id] = 0; fonti[x.id] = new Map(); }
  let n = 0, kcal = 0, animale = false;
  for (const k of giorni) {
    const voci = microVoci(k);
    const kg = voci.reduce((a, v) => a + v.kcal, 0);
    if (!voci.length || (giorni.length > 1 && kg <= 400)) continue;
    n++; kcal += kg;
    for (const v of voci) {
      const m = v.ignoto ? null : microDi(v.nome, v.prod);
      if (!m) {
        const g = ignoti.get(v.nome) || { nome: v.nome, kcal: 0, ignoto: !!v.ignoto };
        g.kcal += v.kcal; ignoti.set(v.nome, g);
        continue;
      }
      if (m.animale) animale = true;
      if (m.stima) stimati.add(v.nome);
      for (const x of N) {
        const q = m.v[x.id];
        if (q == null) continue;
        const parte = q * v.qta / 100;
        tot[x.id] += parte; cop[x.id] += v.kcal;
        if (parte > 0) fonti[x.id].set(v.nome, (fonti[x.id].get(v.nome) || 0) + parte);
      }
    }
  }
  const righe = N.map(x => {
    const rif = microRif(x, !animale), media = n ? tot[x.id] / n : null;
    const c = kcal > 0 ? cop[x.id] / kcal : 0;
    const integr = microIntegratori(x, giorni);
    const quota = media != null && rif ? media / rif : null;
    let stato = 'vuoto';
    if (n) {
      if (x.max && media > x.max) stato = 'sopra';
      else if (quota >= MICRO_OK) stato = 'ok';
      else if (integr) stato = 'integrato';
      // se la parte che non si conosce fosse come il resto, basterebbe? allora non si sa
      else if (c < MICRO_COP || quota / c >= MICRO_OK) stato = 'parziale';
      else stato = 'basso';
    }
    return { ...x, rif, media, quota, cop: c, integr, stato,
      fonti: [...fonti[x.id]].sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([nome, v]) => ({ nome, stima: stimati.has(nome), quota: tot[x.id] ? v / tot[x.id] : 0 })) };
  });
  const senza = [...ignoti.values()].sort((a, b) => b.kcal - a.kcal);
  const kSenza = senza.reduce((a, g) => a + g.kcal, 0);
  return { n, giorni: giorni.length, kcal, cop: kcal > 0 ? 1 - kSenza / kcal : 0,
           vegetale: !animale, righe, senza };
}

/** Fra gli alimenti che hai in elenco, quelli che ne portano di piu'. */
function microRicchi(x, quanti = 3) {
  const out = [];
  for (const nome of Object.keys(D.alimenti)) {
    const m = microDi(nome), v = m?.v?.[x.id];
    // un condimento ricco di ferro si usa a cucchiaini: non e' una risposta
    if (!(v > 0) || D.alimenti[nome].categoria === 'condimenti') continue;
    out.push({ nome, v, stima: m.stima });
  }
  out.sort((a, b) => b.v - a.v);
  const min = microRif(x, false) * 0.1;      // sotto un decimo non e' una fonte
  return out.filter(o => o.v >= min).slice(0, quanti);
}

/* ---------------------------------------------------------- la carta */
const MICRO_STATI = {
  ok: ['ok', 'al riferimento'], basso: ['warn', 'sotto'], sopra: ['warn', 'sopra il massimo'],
  integrato: ['mute', 'con l\'integratore'], parziale: ['mute', 'dati parziali'],
  vuoto: ['mute', 'nessun dato']
};
const microElenco = v => v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' e ' + v[v.length - 1];

/** La risposta in italiano, prima dei numeri. */
function microFrase(P) {
  if (!P.n) return 'Nessun giorno registrato in questo periodo.';
  const di = s => P.righe.filter(r => r.stato === s).map(r => r.n.toLowerCase().replace('b12', 'B12').replace(/ ([cd])$/, (m, l) => ' ' + l.toUpperCase()));
  const basso = di('basso'), sopra = di('sopra'), parz = di('parziale');
  const pezzi = [];
  if (sopra.length) pezzi.push(`Sopra il massimo: ${microElenco(sopra)}.`);
  if (basso.length) pezzi.push(`Sotto il riferimento: ${microElenco(basso)}.`);
  if (parz.length) pezzi.push(`Non si può dire per ${microElenco(parz)}: mancano dati.`);
  if (!pezzi.length) pezzi.push('Tutti al riferimento, o coperti da un integratore.');
  return pezzi.join(' ');
}

function microRiga(r, aperta = false) {
  const [cls, parola] = MICRO_STATI[r.stato];
  const det = el('details', 'mic-r');
  det.open = aperta;
  const v = r.media == null ? '—' : nf(r.media, r.dec);
  const almeno = r.media != null && r.cop < 0.95 && r.stato !== 'sopra' ? 'almeno ' : '';
  det.innerHTML = `<summary><span class="n">${esc(r.n)}</span>
      <span class="v">${almeno}${v}<em> / ${nf(r.rif, r.rif % 1 ? 1 : 0)} ${r.u}</em></span>
      <span class="b"><i class="${cls}" style="width:${Math.min(100, (r.quota || 0) * 100).toFixed(0)}%"></i></span>
      <span class="s ${cls}">${parola}</span></summary>`;
  const d = el('div', 'mic-d');
  if (r.integr) d.append(el('p', null, `<b>${esc(r.integr.nome)}</b>: segnato ${r.integr.volte} `
    + `${r.integr.volte === 1 ? 'volta' : 'volte'} nel periodo. Non si somma al cibo: `
    + 'di una dose concentrata se ne assorbe solo una parte.'));
  if (r.stato === 'sopra') d.append(el('p', null, `Il massimo di ${nf(r.max)} ${r.u} al giorno vale per `
    + 'le abitudini, non per un giorno solo.'));
  if (r.fonti.length) d.append(el('p', null, 'Viene da '
    + microElenco(r.fonti.map(f => `${esc(f.nome)} (${nf(f.quota * 100)}%${f.stima ? ', stimato' : ''})`)) + '.'));
  const ric = microRicchi(r);
  d.append(el('p', null, ric.length
    ? 'Fra i tuoi alimenti ne hanno di più '
      + microElenco(ric.map(a => `${esc(a.nome)} (${nf(a.v, r.dec)} ${r.u} ogni 100 g${a.stima ? ', stimato' : ''})`)) + '.'
    : 'Nessuno dei tuoi alimenti ne porta in modo utile: di solito arriva da un prodotto arricchito '
      + 'o da un integratore.'));
  if (r.id === 'd') d.append(el('p', null, 'Il riferimento vale senza sole: in estate la pelle ne produce da sé.'));
  if (r.id === 'se') d.append(el('p', null, 'Le noci brasiliane cambiano molto da un lotto all\'altro, '
    + 'e il selenio dei cereali italiani non è nei dati.'));
  if (r.id === 'zn' && r.rif === r.m_veg || r.id === 'zn' && r.rif === r.f_veg)
    d.append(el('p', null, 'È il riferimento per chi mangia solo vegetale: legumi e cereali ne trattengono una parte.'));
  if (r.cop < 0.95) d.append(el('p', null, `Il dato esiste per il ${nf(r.cop * 100)}% delle calorie.`));
  det.append(d);
  return det;
}

/** In Andamento, sotto il mese: la frase, le righe che contano, la porta. */
function cardMicro(k = today()) {
  if (!MICRO) return null;
  const P = microPeriodo(windowDays(k, 7));
  const c = el('div', 'card mic');
  c.append(el('h2', 'sec', 'Micronutrienti'));
  c.lastChild.style.marginTop = '0';
  if (P.n < 3) {
    c.append(el('p', 'muted', 'Servono almeno tre giorni registrati negli ultimi sette per una media '
      + 'che dica qualcosa.'));
  } else {
    c.append(el('p', 'mic-f', microFrase(P)));
    for (const r of P.righe.filter(x => x.stato === 'sopra' || x.stato === 'basso').slice(0, 3))
      c.append(microRiga(r));
  }
  const b = el('button', 'btn wide', 'Vedi tutti');
  b.style.marginTop = '12px';
  b.onclick = () => sheetMicro(k, 7);
  c.append(b);
  c.append(el('p', 'note', P.n ? `Media al giorno su ${P.n} giorni registrati degli ultimi 7, solo dal cibo. `
    + `I dati coprono il ${nf(P.cop * 100)}% delle calorie.` : 'Solo dal cibo che registri.'));
  return c;
}

/** Il foglio: tutti i nutrienti, il periodo, e gli alimenti di cui non si sa. */
function sheetMicro(k = today(), n = 7) {
  const w = el('div');
  w.append(el('h2', 'sec', 'Micronutrienti'));
  w.lastChild.style.marginTop = '0';
  const seg = el('div', 'seg');
  const giorno = k === today() ? 'Oggi' : capIniziale(dataEstesa(k));
  for (const [q, lab] of [[1, giorno], [7, '7 giorni'], [28, '28 giorni']]) {
    const b = el('button', null, lab);
    b.setAttribute('aria-pressed', String(q === n));
    b.onclick = () => sheetMicro(k, q);
    seg.append(b);
  }
  w.append(seg);
  const P = microPeriodo(n === 1 ? [k] : windowDays(k, n));
  w.append(el('p', 'mic-f', n === 1 && k === today() && P.n
    ? 'La giornata è in corso: questo è quello che c\'è finora.' : microFrase(P)));
  for (const r of P.righe) w.append(microRiga(r));

  if (P.senza.length) {
    w.append(el('h3', 'mic-h', 'Di questi non si sa'));
    w.append(el('p', 'muted', `Sono il ${nf((1 - P.cop) * 100)}% delle calorie del periodo. `
      + 'Se uno somiglia a un alimento della tabella, collegalo.'));
    for (const g of P.senza.slice(0, 12)) {
      const b = el(g.ignoto ? 'div' : 'button', 'mic-s');
      b.innerHTML = `<span>${esc(g.nome)}</span><em>${nf(g.kcal / P.n)} kcal al giorno</em>`
        + (g.ignoto ? '' : '<span class="go">Collega</span>');
      if (!g.ignoto) b.onclick = () => sheetMicroLega(g.nome, () => sheetMicro(k, n));
      w.append(b);
    }
  }
  const leg = Object.entries(S.piano?.micro || {});
  if (leg.length) {
    w.append(el('h3', 'mic-h', 'Collegati da te'));
    for (const [nome, voce] of leg) {
      const b = el('button', 'mic-s');
      b.innerHTML = `<span>${esc(nome)}</span><em>come ${esc(voce)}</em><span class="go">Cambia</span>`;
      b.onclick = () => sheetMicroLega(nome, () => sheetMicro(k, n));
      w.append(b);
    }
  }
  const det = el('details', 'fc-det');
  det.append(el('summary', null, '<span>Da dove vengono questi numeri</span><span></span>'));
  det.append(el('p', 'note', 'Alimenti: la tabella USDA, per 100 g; le etichette, dove le hai scritte, '
    + 'vincono sulla tabella. Riferimenti e massimi: EFSA. Sono valori pensati per coprire quasi tutti: '
    + 'starci sotto non vuol dire avere una carenza, e quella la dicono solo le analisi del sangue. '
    + 'La cottura, che toglie soprattutto vitamina C e folati, non è contata.'));
  det.append(el('p', 'note', 'La B12 aggiunta nei prodotti vegetali arricchiti conta solo se la scrivi '
    + 'dall\'etichetta. Iodio e omega-3 per ora non ci sono: le tabelle sono troppo incomplete.'));
  w.append(det);
  const ch = el('button', 'btn wide pri', 'Chiudi');
  ch.style.marginTop = '14px';
  ch.onclick = closeSheet;
  w.append(ch);
  sheet(w);
}

/** "Somiglia a…": un alimento senza dati prende quelli di uno in tabella. */
function sheetMicroLega(nome, indietro) {
  const w = el('div');
  w.append(el('h2', 'sec', `A cosa somiglia ${esc(nome)}?`));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted', 'Prende i suoi micronutrienti, marcati come stima. I macro restano i suoi.'));
  let scelto = microLegame(nome) || '';
  const opz = Object.keys(MICRO.alimenti).sort((a, b) => a.localeCompare(b))
    .map(n => ({ v: n, lab: n, sub: MICRO.alimenti[n].stima ? 'valore stimato' : '' }));
  w.append(selettoreCercabile(opz, scelto, x => { scelto = x; }, 'lenticchie, tofu, pane…'));
  const ok = el('button', 'btn wide pri', 'Collega');
  ok.style.marginTop = '12px';
  ok.onclick = () => { if (!scelto) { toast('Scegli un alimento'); return; } microLega(nome, scelto); indietro(); };
  w.append(ok);
  if (microLegame(nome)) {
    const t = el('button', 'btn wide', 'Togli il collegamento');
    t.style.marginTop = '8px';
    t.onclick = () => { microLega(nome, null); indietro(); };
    w.append(t);
  }
  const b = el('button', 'btn wide', 'Torna indietro');
  b.style.marginTop = '8px';
  b.onclick = indietro;
  w.append(b);
  sheet(w);
}

/* ---------------------------------------------------- l'etichetta */
/** I campi facoltativi dentro l'editor di un alimento o di un prodotto. */
function microCampi(micro) {
  const N = microNutrienti();
  if (!N.length) return null;
  const quanti = Object.keys(micro || {}).length;
  const det = el('details', 'fc-det mic-campi');
  det.append(el('summary', null, '<span>Micronutrienti in etichetta</span>'
    + `<span>${quanti ? quanti + (quanti === 1 ? ' scritto' : ' scritti') : 'facoltativi'}</span>`));
  const g = el('div');
  g.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:0 10px';
  for (const x of N) g.append(el('div', 'field',
    `<label>${esc(x.n)} <span class="muted">(${x.u})</span></label>
     <input type="text" inputmode="decimal" data-mic="${x.id}" value="${micro?.[x.id] ?? ''}">`));
  det.append(g);
  det.append(el('p', 'hint', 'Per 100 g o 100 ml. Scrivi solo quelli che leggi: servono per i prodotti '
    + 'arricchiti, come una bevanda con calcio e B12 aggiunti.'));
  return det;
}
/** Quello che c'e' scritto nei campi, o `undefined` se sono tutti vuoti. */
function microLeggi(radice) {
  const out = {};
  for (const i of radice.querySelectorAll('[data-mic]')) {
    const v = parseNum(i.value);
    if (v >= 0) out[i.dataset.mic] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Da Open Food Facts, che scrive tutto in grammi. Un valore che da solo fa
 * venti volte il riferimento in 100 g e' quasi sempre un'unita' sbagliata da
 * chi ha compilato la scheda, e si scarta.
 */
function microDaOFF(nutriments) {
  const out = {};
  for (const x of microNutrienti()) for (const key of x.off) {
    const g = nutriments?.[key + '_100g'];
    if (typeof g !== 'number' || !isFinite(g) || g < 0 || out[x.id] != null) continue;
    const v = g * (x.u === 'mg' ? 1e3 : 1e6);
    if (v <= x.m * 20) out[x.id] = Math.round(v * 100) / 100;
  }
  return Object.keys(out).length ? out : undefined;
}
