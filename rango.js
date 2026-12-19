/* Il rango: punti per il piano seguito, punti per gli allenamenti fatti.
 *
 * Le regole sono **uguali per tutti e non si regolano**: un giorno di piano vale
 * 10 punti, un allenamento 20. Un punteggio che ognuno si aggiusta non misura
 * niente. Il rango non e' il totale accumulato, ma la quota di punti presi su
 * quelli possibili negli ultimi 28 giorni chiusi: sale e scende con la costanza.
 *
 * **Una settimana negativa toglie punti.** E' quella chiusa sotto la meta' dei
 * punti possibili, e toglie quanto manca alla meta': niente gradino, sotto di
 * poco costa poco. Con una pausa o un infortunio dentro non toglie niente.
 *
 * Tre cose che i punti non devono mai premiare:
 * - **mangiare meno**: il giorno pieno e' quello vicino al target, o quello con
 *   i pasti del piano spuntati. Stare sotto non vale di piu';
 * - **non riposare**: oltre le sedute della settimana gli allenamenti non danno
 *   altri punti, e chi riposa quando era previsto non ne perde;
 * - **ammalarsi**: i giorni in pausa escono dal conto, dai punti e dal massimo.
 */
'use strict';

const RANGO_GG = 28;
const RANGO_X = 10, RANGO_Y = 20, RANGO_META = 0.5;
/* La scala e' quella degli atleti greci. Il gladiatore non c'e' perche' e'
   romano: al suo posto, come combattente, c'e' il pancraziaste. */
const RANGHI = [
  { min: 0.92, n: 'Eroe', d: 'Pochi campioni, come Teagene di Taso, furono onorati come eroi dopo la morte.' },
  { min: 0.82, n: 'Olimpionico', d: 'Chi vinceva a Olimpia. In premio aveva una corona d\'ulivo.' },
  { min: 0.70, n: 'Pancraziaste', d: 'Pugilato e lotta insieme, quasi senza regole: la gara più dura.' },
  { min: 0.55, n: 'Pentatleta', d: 'Disco, giavellotto, salto, corsa e lotta: completo in tutto.' },
  { min: 0.40, n: 'Atleta', d: 'Chi gareggia per un premio, in greco «athlon».' },
  { min: 0.25, n: 'Palestrita', d: 'Chi si allena in palestra, il cortile di sabbia dove si lottava.' },
  { min: 0, n: 'Efebo', d: 'Ad Atene, il giovane di diciotto anni che cominciava l\'addestramento.' }
];

/**
 * Le regole, con le sedute della settimana: i giorni che hanno una scheda nel
 * programma, o quelle che fai di solito. Il programma viene prima perche'
 * l'abitudine cala insieme a chi smette, e il metro si abbasserebbe da solo.
 */
function rangoConf(k = today()) {
  const prog = Object.values(gymSettimana() || {}).filter(Boolean).length;
  return { x: RANGO_X, y: RANGO_Y, programma: prog > 0, sedute: Math.min(6, prog || seduteAttese(k)) };
}

/**
 * Quanto hai seguito il piano quel giorno, da 0 a 1.
 * Sono due strade, e vale la migliore: i pasti spuntati su quelli assegnati,
 * oppure la giornata centrata sui numeri (calorie entro il 10%, proteine
 * almeno al 90%) anche mangiando tutt'altro. Senza piano c'e' solo la seconda,
 * e aver registrato vale meta'. Senza un target non si giudica: registrare basta.
 */
function quotaPiano(k) {
  const d = S.log[k];
  if (!d || !(Object.values(d.pasti || {}).some(Boolean) || (d.extra || []).length)) return 0;
  const c = consumed(k), t = dayTarget(k);
  if (t?.kcal > 0 && Math.abs(c.kcal / t.kcal - 1) <= 0.10
      && (!(t.p > 0) || c.p >= t.p * 0.9)) return 1;
  if (usaPiano()) {
    const previsti = slotsGiorno(k).filter(s => s.codice || d.pasti?.[chiaveP(s)]);
    if (previsti.length)
      return previsti.filter(s => d.pasti?.[chiaveP(s)]).length / previsti.length;
  }
  return t?.kcal > 0 ? 0.5 : 1;
}

const rangoLunedi = k => addDays(k, -dayIdx(k));

/** I punti di un elenco di giorni: il tetto degli allenamenti e' per settimana. */
function puntiRango(giorni, conf) {
  const validi = senzaPause(giorni);
  let piano = 0, allenati = 0, contati = 0;
  const sett = {};
  for (const g of validi) {
    piano += conf.x * quotaPiano(g);
    if (!allenatoIl(g)) continue;
    allenati++;
    const l = rangoLunedi(g);
    sett[l] = (sett[l] || 0) + 1;
    if (sett[l] <= conf.sedute) contati++;
  }
  const pianoMax = validi.length * conf.x;
  const attese = validi.length / 7 * conf.sedute;
  const gymMax = attese * conf.y, gym = Math.min(contati * conf.y, gymMax);
  return { giorni: validi.length, piano, pianoMax, gym, gymMax, allenati, attese,
           punti: Math.round(piano + gym), max: Math.round(pianoMax + gymMax),
           quota: pianoMax + gymMax > 0 ? Math.min(1, (piano + gym) / (pianoMax + gymMax)) : 0 };
}

/** Il primo giorno che conta: prima di cominciare non si perdono punti. */
function rangoInizio() {
  const gg = [...loggedDays(), ...Object.keys(S.palestra?.sessioni || {})].sort();
  return gg[0] || null;
}

/** Fermo per forza: in pausa, o con un dolore che limita o un infortunio (non un fastidio). */
const rangoFermo = k => inPausa(k) || acciacchiAttivi(k).some(a => a.livello >= 2);

/**
 * Quanto toglie la settimana che comincia il lunedi' `l`. Si giudica solo
 * intera e chiusa: quella in corso e la prima, cominciata a meta', no.
 */
function rangoPersi(l, conf, k = today(), inizio = rangoInizio()) {
  const gg = [0, 1, 2, 3, 4, 5, 6].map(j => addDays(l, j));
  const no = { persi: 0, fermo: false };
  if (!inizio || l < inizio || gg[6] >= k) return no;
  const p = puntiRango(gg, conf), manca = RANGO_META * (p.pianoMax + p.gymMax) - p.piano - p.gym;
  if (manca <= 0) return no;
  return gg.some(rangoFermo) ? { persi: 0, fermo: true } : { persi: manca, fermo: false };
}

/** Il rango di adesso, sugli ultimi 28 giorni chiusi. */
function rangoAttuale(k = today()) {
  const conf = rangoConf(k), inizio = rangoInizio();
  const giorni = windowDays(k, RANGO_GG).filter(g => inizio && g >= inizio);
  const p = puntiRango(giorni, conf);
  /* La finestra scorre ogni giorno e le settimane no: di una settimana a cavallo
     pesa solo la parte che c'e' dentro, o il rango salterebbe di lunedi'. */
  const dentro = {};
  for (const g of giorni) dentro[rangoLunedi(g)] = (dentro[rangoLunedi(g)] || 0) + 1;
  let persi = 0, negative = 0;
  for (const [l, n] of Object.entries(dentro)) {
    const q = rangoPersi(l, conf, k, inizio).persi * n / 7;
    if (q > 0) { persi += q; negative++; }
  }
  const max = p.pianoMax + p.gymMax, netti = Math.max(0, p.piano + p.gym - persi);
  Object.assign(p, { persi, negative, punti: Math.round(netti), quota: max > 0 ? Math.min(1, netti / max) : 0 });
  if (p.giorni < 7) return { ...p, conf, ok: false, mancano: 7 - p.giorni };
  const i = RANGHI.findIndex(r => p.quota >= r.min);
  const su = RANGHI[i - 1] || null;
  return { ...p, conf, ok: true, nome: RANGHI[i].n, grado: RANGHI.length - i, su,
           alProssimo: su ? Math.max(1, Math.ceil(su.min * max - netti)) : 0 };
}

/** Dove sei e cosa manca, in una riga. */
function rangoFrase(r) {
  if (!r.ok) return `Il rango arriva dopo una settimana di registro: ${r.mancano === 1
    ? 'manca un giorno' : `mancano ${r.mancano} giorni`}.`;
  return r.su
    ? `Con ${nf(r.alProssimo)} punti in più negli ultimi ${RANGO_GG} giorni saresti ${r.su.n}.`
    : 'È il rango più alto: da qui si tratta di restarci.';
}

/** I punti di oggi finora: gli allenamenti oltre il tetto non ne danno altri. */
function puntiOggi(k = today()) {
  const conf = rangoConf(k);
  const prima = senzaPause(settimanaInCorso(k)).filter(g => g < k && allenatoIl(g)).length;
  return Math.round(conf.x * quotaPiano(k)
    + (allenatoIl(k) && prima < conf.sedute ? conf.y : 0));
}

/**
 * La classifica delle proprie settimane. L'app non ha un server, quindi non
 * c'e' nessun altro con cui misurarsi — ed e' anche il confronto piu' utile.
 */
function classificaSettimane(k = today(), n = 52) {
  const conf = rangoConf(k), inizio = rangoInizio();
  if (!inizio) return [];
  const out = [];
  for (let i = 0, l = rangoLunedi(k); i < n && addDays(l, 6) >= inizio; i++, l = addDays(l, -7)) {
    const gg = [];
    for (let j = 0; j < 7; j++) { const g = addDays(l, j); if (g <= k && g >= inizio) gg.push(g); }
    const p = puntiRango(gg, conf);
    // una settimana intera in pausa non e' una settimana persa
    if (!p.giorni) continue;
    const q = rangoPersi(l, conf, k, inizio);
    out.push({ ...p, ...q, punti: Math.round(p.piano + p.gym - q.persi), da: l, a: addDays(l, 6), corso: i === 0 });
  }
  return out.sort((a, b) => b.punti - a.punti || (a.da < b.da ? 1 : -1));
}

/** Il totale, dalla prima settimana a oggi: le negative lo abbassano, ma mai sotto zero. */
const rangoTotale = L => [...L].sort((a, b) => a.da < b.da ? -1 : 1).reduce((t, x) => Math.max(0, t + x.punti), 0);

/* ------------------------------------------------------------- la carta */
function rangoGradi(grado) {
  return '<span class="rg-g" aria-hidden="true">'
    + RANGHI.map((_, i) => `<i${i < grado ? ' class="on"' : ''}></i>`).join('') + '</span>';
}

function cardRango(k = today()) {
  const r = rangoAttuale(k);
  const c = el('div', 'card rango');
  c.append(el('h2', 'sec', 'Costanza'));
  c.lastChild.style.marginTop = '0';
  if (!r.ok) {
    c.append(el('p', 'muted', rangoFrase(r)));
  } else {
    const t = el('button', 'rg-t', `<span class="grow"><b>${r.nome}</b><span>${nf(r.punti)} punti su ${nf(r.max)}</span></span>
      <span class="go" aria-hidden="true">›</span>`);
    t.prepend(medaglione(r.grado, 76));
    t.onclick = () => sheetScala(k);
    c.append(t);
    c.append(el('div', null, rangoGradi(r.grado)));
    c.append(el('p', 'rg-p', rangoFrase(r)));
    const barra = (lab, v, max, sotto) =>
      `<div class="rg-b"><span class="l">${lab}</span><span class="v">${nf(v)}<em> / ${nf(max)}</em></span>
        <span class="t"><i style="width:${max ? Math.min(100, v / max * 100).toFixed(1) : 0}%"></i></span>
        <span class="d">${sotto}</span></div>`;
    c.append(el('div', 'rg-bb',
      barra(usaPiano() ? 'Piano alimentare' : 'Alimentazione', r.piano, r.pianoMax,
        `${nf(r.conf.x)} punti per un giorno pieno`)
      + barra('Allenamenti', r.gym, r.gymMax,
        `${r.allenati} ${r.allenati === 1 ? 'fatto' : 'fatti'}, ${nf(r.conf.sedute)} a settimana bastano`)
      + (r.persi >= .5 ? `<div class="rg-b"><span class="l">Settimane negative</span><span class="v giu">−${nf(r.persi)}</span>
        <span class="d">${r.negative === 1 ? 'una chiusa' : r.negative + ' chiuse'} sotto la metà dei punti</span></div>` : '')));
  }
  if (typeof streak === 'function') c.append(bloccoFiamma(streak(k), true));
  const b = el('button', 'btn wide', 'Le tue settimane e i punti');
  b.style.marginTop = '12px';
  b.onclick = () => sheetRango(k);
  c.append(b);
  return c;
}

/** In fondo a Oggi: il rango e i punti di oggi, in una riga. */
function rigaRango(k = today()) {
  const r = rangoAttuale(k), p = puntiOggi(k);
  const b = el('button', 'card rg-riga');
  b.innerHTML = `<span class="grow"><b>${r.ok ? r.nome : 'Costanza'}</b>${r.ok ? rangoGradi(r.grado) : ''}</span>
    <span class="p">${p ? '+' + nf(p) + ' punti oggi' : 'ancora nessun punto oggi'}</span>
    <span class="go" aria-hidden="true">›</span>`;
  b.prepend(medaglione(r.ok ? r.grado : 0, 44));
  b.onclick = () => sheetRango(k);
  return b;
}

function sheetRango(k = today()) {
  const w = el('div');
  const conf = rangoConf(k), L = classificaSettimane(k);
  w.append(el('h2', 'sec', 'Le tue settimane'));
  w.lastChild.style.marginTop = '0';
  if (!L.length) w.append(el('p', 'muted', 'Compaiono appena registri qualcosa.'));
  else {
    const pos = L.findIndex(x => x.corso);
    const mas = Math.max(1, L[0].punti);
    const riga = (x, i) => {
      w.append(el('div', 'rg-s' + (x.corso ? ' ora' : ''),
        `<span class="n">${i + 1}</span>
         <span class="q">${x.corso ? 'Questa settimana' : esc(revEtichetta({ da: x.da, a: x.a }))}${x.fermo ? '<em>fermo, niente tolto</em>' : ''}</span>
         <span class="p${x.punti < 0 ? ' giu' : ''}">${x.punti < 0 ? '−' : ''}${nf(Math.abs(x.punti))}</span>
         <span class="t"><i style="width:${Math.max(0, x.punti / mas * 100).toFixed(1)}%"></i></span>`));
    };
    L.slice(0, 8).forEach(riga);
    if (pos >= 8) riga(L[pos], pos);
    const neg = L.filter(x => x.persi > 0).length;
    w.append(el('p', 'hint', `${nf(rangoTotale(L))} punti in ${L.length} ${L.length === 1 ? 'settimana' : 'settimane'}`
      + (neg ? `, già tolti quelli di ${neg === 1 ? 'una settimana negativa' : neg + ' settimane negative'}.` : '.')
      + (pos > 0 ? ` Questa è ${pos + 1}ª, e non è finita.` : '')));
  }

  w.append(el('h3', 'mic-h', 'Come si contano'));
  const regola = (lab, v, d, giu) => `<div class="rg-b"><span class="l">${lab}</span><span class="v${giu ? ' giu' : ''}">${v}</span><span class="d">${d}</span></div>`;
  w.append(el('div', 'rg-bb',
    regola('Un giorno di piano seguito', '+' + RANGO_X, 'Tutti i pasti spuntati, o vicino al target mangiando altro. Altrimenti in proporzione.')
    + regola('Un allenamento', '+' + RANGO_Y, `Fino a ${nf(conf.sedute)} a settimana, ${conf.programma ? 'come nel tuo programma' : 'quanti ne fai di solito'}. Riposare non costa niente.`)
    + regola('Una settimana negativa', 'toglie', 'Se chiudi sotto la metà dei punti possibili, perdi quelli che mancano alla metà.', true)
    + regola('Pausa o infortunio', '0', 'Con una pausa, un dolore o un infortunio segnato, quella settimana non toglie niente.')));
  w.append(el('p', 'note', 'Le regole sono uguali per tutti e non si cambiano.'));
  const b = el('button', 'btn wide pri', 'Chiudi');
  b.style.marginTop = '14px';
  b.onclick = closeSheet;
  w.append(b);
  sheet(w);
}
