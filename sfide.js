/* Sfide giornaliere e punteggi di costanza.
   Il catalogo sta in data/sfide.json. Qui c'e' solo il motore e i componenti. */
'use strict';

let SF = null;                                   // data/sfide.json

function SFS() {
  S.sfide ||= {};
  S.sfide.log ||= {};        // { 'YYYY-MM-DD': { id, fatta, saltata } }
  return S.sfide;
}
const catSfida = id => (SF?.categorie || []).find(c => c.id === id) || { nome: '', colore: 1 };

/**
 * La sfida del giorno, scelta in modo deterministico sulla data: lo stesso
 * giorno mostra sempre la stessa, cosi' non si puo' ricaricare finche' non
 * esce quella comoda. Evita le ultime dieci gia' uscite, altrimenti su un
 * catalogo di quaranta se ne rivedrebbero troppe di fila.
 */
function sfidaDelGiorno(k = today()) {
  if (!SF?.sfide?.length) return null;
  const st = SFS();
  if (st.log[k]?.id) {
    const s = SF.sfide.find(x => x.id === st.log[k].id);
    if (s) return s;
  }
  const recenti = new Set();
  for (let i = 1; i <= 10; i++) {
    const id = st.log[addDays(k, -i)]?.id;
    if (id) recenti.add(id);
  }
  const pool = SF.sfide.filter(s => !recenti.has(s.id));
  const lista = pool.length ? pool : SF.sfide;
  return lista[Math.abs(hashData(k)) % lista.length];
}

function statoSfida(k = today()) { return SFS().log[k] || null; }
function segnaSfida(k, come) {
  const st = SFS(), s = sfidaDelGiorno(k);
  if (!s) return;
  if (st.log[k]?.[come]) delete st.log[k];
  else st.log[k] = { id: s.id, [come]: true };
  save();
}

/** Punti accumulati e sfide fatte di fila. */
function puntiSfide(k = today(), n = 365) {
  const st = SFS();
  let punti = 0, fatte = 0, viste = 0;
  for (const g of windowDays(addDays(k, 1), n)) {
    const r = st.log[g]; if (!r) continue;
    viste++;
    if (r.fatta) {
      fatte++;
      punti += (SF?.sfide.find(x => x.id === r.id)?.punti) || 8;
    }
  }
  let filaCorrente = 0;
  for (let i = 0; i < 400; i++) {
    const g = addDays(k, -i);
    if (st.log[g]?.fatta) filaCorrente++;
    else if (i > 0) break;
  }
  return { punti, fatte, viste, fila: filaCorrente };
}

/* ------------------------------------------------------------- costanza */
/**
 * Quante sedute a settimana ci si aspetta: quelle dichiarate, o quelle che fai
 * di solito. Il bersaglio non e' mai "tutti i giorni".
 */
function seduteAttese(k = today()) {
  return (usaHyrox() && S.hyrox?.profilo?.sedute) || seduteAbituali(k) || 3;
}

/**
 * Quattro punteggi, tutti sulla stessa scala 0-100 e tutti calcolati fino a
 * IERI: oggi e' una giornata a meta' e abbasserebbe ogni numero ogni mattina.
 * Non sono un voto sulla persona: dicono quanto e' continuo il registro, che
 * e' l'unica cosa che rende affidabile tutto il resto dell'app.
 */
function costanze(k = today(), n = 28) {
  // i giorni marcati in pausa escono dal conto: se sei stato una settimana con
  // l'influenza, dividere per 28 invece che per 21 non misura la tua costanza,
  // misura che ti sei ammalato
  // la finestra comprende il giorno stesso, come tutte le altre medie
  // dell'app: una pagina che conta fino a ieri e una che conta fino a oggi
  // danno due numeri diversi per lo stesso periodo, e non si capisce perche'
  const finestra = lastDays(k, n);
  const giorni = typeof senzaPause === 'function' ? senzaPause(finestra) : finestra;
  const st = SFS();

  const nutr = giorni.filter(g => {
    const d = S.log[g];
    // i valori, non le chiavi: vedi dayScore()
    return d && (Object.values(d.pasti || {}).some(Boolean) || (d.extra || []).length);
  }).length;

  const allenati = giorni.filter(g =>
    allenatoIl(g)).length;
  const seduteObiettivo = seduteAttese(k);
  const attese = Math.max(1, Math.round(giorni.length / 7 * seduteObiettivo));

  const sfideViste = giorni.filter(g => st.log[g]).length;
  const sfideFatte = giorni.filter(g => st.log[g]?.fatta).length;

  const pesate = giorni.filter(g => S.log[g]?.peso != null).length;

  const N = Math.max(1, giorni.length);      // il denominatore vero, pause escluse
  const pct = x => Math.round(Math.max(0, Math.min(1, x)) * 100);
  const nutrizione = pct(nutr / N);
  const allenamento = pct(allenati / attese);
  const sfide = pct(sfideFatte / N);
  const registro = pct(pesate / N);
  // il generale pesa di piu' quello che rende affidabili gli altri numeri
  const generale = pct((nutrizione * 0.35 + allenamento * 0.3
                      + registro * 0.2 + sfide * 0.15) / 100);
  return { n, giorni: giorni.length, saltati: n - giorni.length,
           nutrizione, allenamento, sfide, registro, generale,
           dettaglio: { nutr, allenati, attese, sfideFatte, sfideViste, pesate } };
}

/* ====================================================== la fiamma

   La striscia di giorni era una riga di testo in fondo a una carta, e una riga
   di testo non si guarda. Qui diventa una fiamma che CRESCE davvero con i
   giorni: non e' decorazione, e' la stessa informazione disegnata invece che
   scritta — l'altezza del riempimento interno viene dal numero.

   Sei stadi, non un continuo: a occhio nudo la differenza fra 14 e 15 giorni
   non si vede comunque, e fingere una precisione che l'occhio non coglie
   sarebbe come mettere due decimali su una stima.

   Lo sfarfallio e' l'unica animazione infinita di tutta l'app, dura 2,4 s e
   muove solo transform. Con reduced-motion la fiamma sta ferma: resta piena
   allo stesso modo, perche' e' il riempimento a portare il dato. */

const STADI_FIAMMA = [
  { min: 60, q: 1,   n: 'Fuoco vivo',   d: 'Due mesi. A questo punto non e\' piu\' disciplina, e\' abitudine.' },
  { min: 21, q: .82, n: 'Fiamma alta',  d: 'Tre settimane: la soglia oltre la quale saltare un giorno costa fatica.' },
  { min: 7,  q: .62, n: 'Fiamma',       d: 'Una settimana piena. Il registro comincia a essere affidabile.' },
  { min: 3,  q: .42, n: 'Presa',        d: 'Tre giorni. E\' il tratto in cui di solito si molla: tienila.' },
  { min: 1,  q: .24, n: 'Scintilla',    d: 'Cominciato. Domani vale piu\' di oggi.' },
  { min: 0,  q: 0,   n: 'Spenta',       d: 'Basta registrare qualcosa — anche solo la pesata — per riaccenderla.' }
];
const stadioFiamma = n => STADI_FIAMMA.find(s => n >= s.min) || STADI_FIAMMA[5];

/**
 * La fiamma. `dim` e' il lato in pixel; il numero sta accanto, non dentro:
 * dentro sarebbe illeggibile sotto i quaranta pixel.
 */
function fiamma(giorni, dim = 34) {
  const st = stadioFiamma(giorni);
  const box = el('span', 'fiamma' + (giorni ? '' : ' off'));
  box.style.setProperty('--f', dim + 'px');
  // il riempimento parte dal basso: clip a una frazione dell'altezza
  const y = (1 - st.q) * 24;
  box.innerHTML = '<svg viewBox="0 0 24 26" aria-hidden="true">'
    + '<defs><clipPath id="fc' + Math.round(st.q * 100) + '">'
    + '<rect x="0" y="' + y.toFixed(1) + '" width="24" height="26"/>'
    + '</clipPath></defs>'
    + '<path class="cont" d="M12,1.5 C13.4,6.4 18.5,8.2 18.5,14.2 '
    + 'a6.5,6.5 0 0 1 -13,0 C5.5,10.6 8.2,9.6 9.2,6.4 '
    + 'c1.6,1.4 1.9,3 1.6,4.6 C12.6,9.4 12.9,5.4 12,1.5 Z"/>'
    + (st.q > 0
      ? '<path class="pieno" clip-path="url(#fc' + Math.round(st.q * 100) + ')" '
        + 'd="M12,1.5 C13.4,6.4 18.5,8.2 18.5,14.2 '
        + 'a6.5,6.5 0 0 1 -13,0 C5.5,10.6 8.2,9.6 9.2,6.4 '
        + 'c1.6,1.4 1.9,3 1.6,4.6 C12.6,9.4 12.9,5.4 12,1.5 Z"/>'
      : '')
    + '</svg>';
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', giorni + ' giorni di fila');
  return box;
}

/** Fiamma + numero + nome dello stadio: il blocco completo. */
function bloccoFiamma(giorni, compatto) {
  const st = stadioFiamma(giorni);
  const b = el('div', 'fi-blocco' + (compatto ? ' cp' : ''));
  b.append(fiamma(giorni, compatto ? 28 : 44));
  const t = el('span', 'fi-t');
  const num = el('span', 'fi-n', String(giorni));
  t.append(num);
  const lab = el('span', 'fi-l');
  lab.textContent = giorni === 1 ? 'giorno di fila' : 'giorni di fila';
  t.append(lab);
  if (!compatto) {
    const s = el('span', 'fi-s');
    s.textContent = st.n;
    t.append(s);
  }
  b.append(t);
  if (typeof osserva === 'function')
    osserva(b, () => contaSu(num, giorni, { dur: 700 }));
  return b;
}

/* ---------------------------------------------------------- componenti */
/** La carta della sfida, su Oggi. */
function cardSfida(k) {
  const s = sfidaDelGiorno(k);
  if (!s) return null;
  const st = statoSfida(k), fatta = !!st?.fatta, saltata = !!st?.saltata;
  const cat = catSfida(s.cat);
  const p = puntiSfide(k);

  const c = el('div', 'card sfida' + (fatta ? ' ok' : saltata ? ' skip' : ''));
  c.append(el('div', 'row between',
    `<span class="eyebrow">Sfida di oggi · ${esc(cat.nome)}</span>
     <span class="mono sf-p">+${s.punti}</span>`));
  /* Il segno di spunta si disegna invece di comparire: e' un fotogramma solo
     ma e' quello che fa sentire che l'hai fatta tu, non che era gia' cosi'. */
  const tit = el('h3', 'sfida-t');
  if (fatta) {
    const sv = mk('svg', { viewBox: '0 0 24 24', class: 'sf-tick' });
    sv.append(mk('path', { d: 'M4,13 L9.5,18.5 L20,6', fill: 'none',
      stroke: 'var(--pine)', 'stroke-width': 3, 'stroke-linecap': 'round',
      'stroke-linejoin': 'round' }));
    tit.append(sv);
  }
  tit.append(document.createTextNode(esc(s.t).replace(/&[a-z]+;/g, m =>
    ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&#39;': "'", '&quot;': '"' }[m] || m))));
  c.append(tit);
  c.append(el('p', 'sfida-d', esc(s.d)));

  if (!fatta && !saltata) {
    const r = el('div', 'row');
    r.style.gap = '8px';
    const ok = el('button', 'btn pri grow', 'Fatta');
    ok.onclick = () => {
      // i coriandoli prima del route(): dopo, la carta e' un altro elemento
      if (typeof coriandoli === 'function') coriandoli(c);
      if (typeof pulsa === 'function') pulsa(c, { scala: 1.02, dur: 380 });
      segnaSfida(k, 'fatta');
      setTimeout(() => { route(); toast(`+${s.punti} punti`); }, 260);
    };
    const no = el('button', 'btn', 'Oggi no');
    no.onclick = () => { segnaSfida(k, 'saltata'); route(); };
    r.append(ok, no);
    c.append(r);
  } else {
    const undo = el('button', 'btn wide', fatta ? 'Annulla' : 'Ci riprovo');
    undo.onclick = () => { segnaSfida(k, fatta ? 'fatta' : 'saltata'); route(); };
    c.append(undo);
  }

  /* Il piede: la fiamma della striscia, e i punti che salgono contando. */
  const f = el('div', 'sfida-f');
  // la fiamma sta nella carta della costanza: qui rubava la scena alla sfida
  f.append(el('span', 'mono muted',
    (typeof streak === 'function' ? streak(k) : p.fila) + ' giorni di fila'));
  const nums = el('div', 'sf-nums');
  const np = el('span', 'v'), nf2 = el('span', 'v');
  nums.append(el('span', 'l', 'punti sfide'), np, el('span', 'l', 'fatte'), nf2);
  f.append(nums);
  c.append(f);
  if (typeof osserva === 'function') osserva(nums, () => {
    contaSu(np, p.punti, { dur: 800 });
    contaSu(nf2, p.fatte, { dur: 800 });
  });
  // stato finale scritto subito: se l'osservatore non scatta la carta e' giusta
  np.textContent = nf(p.punti); nf2.textContent = nf(p.fatte);

  if (typeof osserva === 'function' && fatta)
    osserva(c, () => {
      const t = c.querySelector('.sf-tick path');
      if (t && typeof disegnaPath === 'function') disegnaPath(t, { dur: 420 });
    });
  return c;
}

/* ------------------------------------------------------ menu a tendina */
/**
 * I tre puntini aprono un menu, non direttamente le impostazioni: profilo,
 * ingredienti e impostazioni erano tre cose diverse nascoste dietro lo stesso
 * gesto.
 */
/* La tendina del ⋯ non c'e' piu'.

   Aveva tre voci: Profilo, Liste ingredienti, Impostazioni. Le prime due
   portano esattamente dove porta l'icona del profilo qui accanto, e la terza
   era un tocco in piu' per arrivare a un foglio che ora si apre da solo. Era
   una terza superficie di navigazione che non aggiungeva una destinazione. */

/* ------------------------------------------------------------ traguardi
   Qui si contano; a mostrarli, come badge, ci pensa `profilo.js`. */
/**
 * I traguardi si leggono dai dati gia' registrati: non chiedono niente in piu'
 * e non si possono perdere. Servono a rendere visibile il tempo passato, che
 * e' l'unica cosa che costruisce davvero un fisico — e che nessun grafico
 * settimanale riesce a mostrare.
 */
function valoreTraguardo(tipo) {
  switch (tipo) {
    case 'pesate': return Object.values(S.log).filter(d => d?.peso != null).length;
    case 'fila': return filaMigliore();
    case 'sedute': return Object.keys(S.palestra?.sessioni || {})
      .filter(k => (S.palestra.sessioni[k].serie || []).length).length;
    case 'schede': return (S.palestra?.schede || []).length;
    case 'sfide': return Object.values(S.sfide?.log || {}).filter(x => x.fatta).length;
    case 'punti': return puntiSfide().punti;
    case 'prodotti': return (S.prodotti || []).length;
    case 'sim': return (S.hyrox?.sim || []).length;
    case 'backup': return S.settings?.backup ? 1 : 0;
    case 'foto': return S.settings?.nFoto || 0;
    case 'vita': {
      const g = Object.keys(S.log).filter(k => S.log[k]?.misure?.vita != null).sort();
      if (g.length < 2) return 0;
      return Math.max(0, S.log[g[0]].misure.vita - S.log[g[g.length - 1]].misure.vita);
    }
    case 'forza': {
      if (typeof e1rmPerSeduta !== 'function') return 0;
      let best = 0;
      const usati = [...new Set(Object.keys(S.palestra?.sessioni || {})
        .flatMap(k => (S.palestra.sessioni[k].serie || []).map(s => s.ex)))];
      for (const id of usati) {
        const serie = e1rmPerSeduta(id);
        if (serie.length < 2) continue;
        const primo = serie[0].v, ultimo = Math.max(...serie.map(x => x.v));
        if (primo > 0) best = Math.max(best, (ultimo - primo) / primo * 100);
      }
      return best;
    }
    default: return 0;
  }
}

/** La fila piu' lunga di sempre: quella di adesso si rompe, e il badge con lei. */
function filaMigliore() {
  let top = 0, n = 0, prima = null;
  for (const k of loggedDays().slice().sort()) {
    if (!(dayScore(k) > 0)) continue;
    n = prima && addDays(prima, 1) === k ? n + 1 : 1;
    top = Math.max(top, n); prima = k;
  }
  return top;
}

/**
 * Tutti i traguardi, con quelli presi. Una volta preso resta: la data finisce
 * in `S.badge.presi`, o cancellare una scheda toglierebbe un badge in mostra.
 * La prima volta che l'app li guarda non sa *quando* sono stati presi, e non
 * lo inventa: `null`.
 */
function traguardi() {
  if (!SF?.traguardi) return [];
  const gia = S.badge?.presi, presi = { ...(gia || {}) };
  const L = SF.traguardi.map(t => {
    const v = valoreTraguardo(t.tipo);
    if (v >= t.soglia && !(t.id in presi)) presi[t.id] = gia ? today() : null;
    const preso = t.id in presi;
    return { ...t, val: v, preso, quando: presi[t.id] || null,
             quota: preso ? 1 : Math.max(0, Math.min(1, v / t.soglia)) };
  });
  if (!gia || Object.keys(presi).length > Object.keys(gia).length) {
    S.badge = { ...(S.badge || {}), presi };
    save();
  }
  // una simulazione HYROX non si propone a chi quella parte l'ha spenta
  return L.filter(t => t.preso || t.tipo !== 'sim' || usaHyrox());
}
