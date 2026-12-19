/* Cardio e sport: cosa si puo' registrare, le calorie, l'elenco e la scrittura a
 * mano. Le uscite col GPS, la scheda di una sessione e la cartolina stanno in
 * `uscita.js`, i conti del GPS in `traccia.js`.
 */
'use strict';

/**
 * Cosa si puo' registrare qui dentro, oltre ai pesi.
 *
 * All'inizio erano solo corsa, bici e nuoto — roba che si misura in
 * chilometri — e il posto si chiamava "Cardio". Ma chi fa **BJJ** due sere a
 * settimana ha lo stesso identico problema: sono ore di allenamento vero che
 * l'app non vedeva, quindi non entravano nel conto delle sedute, non
 * comparivano nella striscia dei giorni e non pesavano nella spesa
 * energetica. Registrarle qui invece che in un magazzino nuovo vuol dire che
 * tutti i motori che leggono gia' `cardioDi()` se ne accorgono da soli.
 *
 * I **MET** vengono dal Compendium of Physical Activities: sono medie di
 * popolazione per tipo di attivita', non misure su di te. Per le arti
 * marziali il Compendium ne ha due — 10,3 a ritmo pieno e 5,3 per una
 * pratica lenta da principianti — e qui c'e' il primo: una lezione fatta
 * soprattutto di tecnica sta piu' vicino al secondo, cioe' vale circa la
 * meta'. In ogni caso queste calorie **non si sommano al target**, come
 * tutte le altre: servono a misurare il lavoro, non a mangiare di piu'.
 */
const CARDIO_TIPI = [
  { id: 'corsa', n: 'Corsa', met: 9.8, gps: true, passo: 'min', gruppo: 'cardio', ic: 'corsa' },
  { id: 'camminata', n: 'Camminata', met: 3.8, gps: true, passo: 'min', gruppo: 'cardio', ic: 'camminata' },
  { id: 'bici', n: 'Bici', met: 7.5, gps: true, passo: 'kmh', gruppo: 'cardio', ic: 'bici' },
  { id: 'nuoto', n: 'Nuoto', met: 7.0, gps: false, passo: 'min', gruppo: 'cardio', ic: 'nuoto' },
  { id: 'vogatore', n: 'Vogatore', met: 8.0, gps: false, passo: 'min', gruppo: 'cardio', ic: 'remo' },
  { id: 'ellittica', n: 'Ellittica', met: 5.0, gps: false, passo: null, gruppo: 'cardio', ic: 'macchina' },
  { id: 'altro', n: 'Altro cardio', met: 6.0, gps: false, passo: null, gruppo: 'cardio', ic: 'battito' },
  { id: 'bjj', n: 'BJJ / arti marziali', met: 10.3, gps: false, passo: null, gruppo: 'sport', ic: 'bjj' },
  { id: 'boxe', n: 'Boxe / kickboxing', met: 7.8, gps: false, passo: null, gruppo: 'sport', ic: 'boxe' },
  { id: 'calcio', n: 'Calcio', met: 7.0, gps: false, passo: null, gruppo: 'sport', ic: 'calcio' },
  { id: 'tennis', n: 'Tennis / padel', met: 7.3, gps: false, passo: null, gruppo: 'sport', ic: 'tennis' },
  { id: 'basket', n: 'Basket', met: 6.5, gps: false, passo: null, gruppo: 'sport', ic: 'basket' },
  { id: 'arrampicata', n: 'Arrampicata', met: 8.0, gps: false, passo: null, gruppo: 'sport', ic: 'montagna' },
  { id: 'yoga', n: 'Yoga / mobilita\u0300', met: 2.5, gps: false, passo: null, gruppo: 'sport', ic: 'yoga' },
  { id: 'sport', n: 'Altro sport', met: 6.0, gps: false, passo: null, gruppo: 'sport', ic: 'medaglia' }
];
/* Il ripiego era `CARDIO_TIPI[6]`, cioe' "altro cardio" **per posizione**:
   bastava aggiungere un tipo in mezzo perche' diventasse un altro. */
const CARDIO_ALTRO = { id: 'altro', n: 'Altro cardio', met: 6.0, gps: false, passo: null, gruppo: 'cardio', ic: 'battito' };
const cardioTipo = id => CARDIO_TIPI.find(t => t.id === id) || CARDIO_ALTRO;
/** Le sessioni di quel giorno che non sono cardio ma sport. */
const cardioSport = id => cardioTipo(id).gruppo === 'sport';

function cardioTutti() { P().cardio ||= {}; return P().cardio; }
function cardioDi(k) { return cardioTutti()[k] || []; }

/**
 * Calorie di una sessione cardio.
 * Sulla corsa si usa il costo per chilometro (1,036 kcal per kg per km del
 * catalogo) invece del MET: e' molto meno sensibile all'andatura, e su una
 * corsa lenta il MET medio sbaglia parecchio. Sul resto il MET va bene.
 */
/** Il MET di una sessione: a piedi e in bici cambia con la velocita', se la si sa. */
function metCardio(rec) {
  const g = PD?.met?.velocita?.[rec.tipo], kmh = (rec.distanza_m || 0) / (rec.durata_s || 1) * 3.6;
  if (!g || kmh <= 0) return cardioTipo(rec.tipo).met;
  return g.reduce((m, [da, met]) => kmh >= da ? met : m, g[0][1]);
}
function kcalCardio(rec) {
  const peso = lastWeight() ?? D.profilo.peso_iniziale_kg ?? 70;
  const min = (rec.durata_s || 0) / 60;
  const km = (rec.distanza_m || 0) / 1000;
  if (rec.tipo === 'corsa' && km > 0)
    return Math.round(km * peso * (PD?.met?.corsa_kcal_per_kg_km ?? 1.036));
  return Math.round(metCardio(rec) * 3.5 * peso / 200 * min);
}

/* --------------------------------------------------------------- formati */
const hms2 = s => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`
           : `${m}:${String(x).padStart(2, '0')}`;
};
/** Passo o velocita', a seconda di cosa ha senso per quel tipo. */
function andatura(rec) {
  const t = cardioTipo(rec.tipo);
  const km = (rec.distanza_m || 0) / 1000, s = rec.durata_s || 0;
  if (!km || !s || !t.passo) return null;
  if (t.passo === 'kmh') return { v: nf(km / (s / 3600), 1), u: 'km/h' };
  const secKm = s / km;
  return { v: hms2(secKm), u: 'min/km' };
}

/** Distanza fra due punti sulla sfera. */
function haversine(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const s = Math.sin(dLat / 2) ** 2
    + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function salvaCardio(k, rec) {
  const L = cardioTutti();
  (L[k] ||= []).push({ ...rec, kcal: kcalCardio(rec) });
  save();
}

/* =============================================================== interfaccia */

/**
 * **Prima cosa hai fatto, poi come lo scrivi.**
 *
 * Questa schermata cominciava con due bottoni — *registra col GPS* e
 * *scrivilo a mano* — cioe' chiedeva per prima cosa **il modo**. Ma il modo e'
 * una conseguenza: il GPS ha senso sulla corsa e non sul BJJ, e chi arriva qui
 * ha in testa lo sport, non la tecnologia. Segnalata cosi': *"appena atterro
 * vedo registra col GPS o scrivilo a mano, non si capisce nulla"*.
 *
 * Adesso e' l'elenco degli allenamenti, come sull'orologio: si scorre, si
 * sceglie, e **solo dove la domanda esiste** — corsa, camminata, bici — l'app
 * chiede col GPS o a mano. Sugli altri non c'e' niente da chiedere: minuti e
 * via.
 */
/** L'ultima volta che quello sport e' stato registrato, fino a `k`. */
function ultimoCardio(tipo, k = today()) {
  const tutti = cardioTutti();
  let best = null;
  for (const g of Object.keys(tutti)) {
    if (g > k) continue;                 // il futuro non e' "l'ultima volta"
    if (best && g < best.k) continue;
    for (const r of tutti[g] || []) if (r.tipo === tipo) best = { k: g, r };
  }
  return best;
}

/**
 * La riga di uno sport dice **quando l'hai fatto l'ultima volta**.
 *
 * Sotto ogni nome c'era "minuti e via", dodici volte uguale: una riga che si
 * ripete su tutto l'elenco non distingue niente e si impara a saltarla.
 * L'ultima seduta invece e' il dato che si cerca aprendo questa pagina —
 * *"quanto e' che non corro?"* — e su uno sport mai fatto non si scrive
 * niente, perche' non c'e' niente da dire. La riga del GPS resta solo dove
 * c'e' davvero una scelta da fare.
 */
function sottoAllenamento(t, k) {
  const u = ultimoCardio(t.id, k);
  // su un giorno passato il GPS non c'e', e "oggi" vuol dire oggi, non k
  if (!u) return t.gps && k === today() ? 'col GPS, o i minuti a mano' : '';
  const q = [u.k === today() ? 'oggi' : `${+u.k.slice(8)} ${MESI_BR[+u.k.slice(5, 7) - 1]}`];
  const min = Math.round((u.r.durata_s || 0) / 60);
  if (min) q.push(min + '\u2032');
  if (u.r.distanza_m) q.push(nf(u.r.distanza_m / 1000, 1) + ' km');
  return q.join(' \u00b7 ');
}

function listaAllenamenti(k) {
  const box = el('div', 'act-l');
  const righe = [];
  for (const [g, lab] of [['cardio', 'Cardio'], ['sport', 'Sport']]) {
    box.append(el('div', 'eyebrow', lab));
    for (const t of CARDIO_TIPI.filter(x => (x.gruppo || 'cardio') === g)) {
      const b = el('button', 'nav-r act-r');
      const sotto = sottoAllenamento(t, k);
      b.innerHTML = '<span class="ic"></span>'
        + `<span class="body"><span class="t">${esc(t.n)}</span>`
        + (sotto ? `<span class="d">${esc(sotto)}</span>` : '') + '</span>'
        + '<span class="go">\u203a</span>';
      if (typeof icona === 'function')
        b.querySelector('.ic').append(icona(t.ic || 'battito', { size: 19 }));
      b.onclick = () => avviaAllenamento(k, t);
      box.append(b);
      righe.push(b);
    }
  }
  /* L'entrata scaglionata una volta sola, quando l'elenco entra in vista: e'
     lo stesso `entrata()` delle altre liste, e con `reduced-motion` non parte
     affatto — le righe sono gia' tutte leggibili da ferme. */
  if (typeof osserva === 'function' && typeof entrata === 'function')
    osserva(box, () => entrata(righe, { passo: 22, dur: 340, su: 10 }));
  return box;
}

/** Scelto lo sport, la domanda dopo esiste solo dove il GPS serve. */
function avviaAllenamento(k, t) {
  // il GPS traccia adesso: su un giorno passato resta solo il modo a mano
  if (t.gps && k === today()) return sheetComeRegistri(k, t);
  sheetCardioManuale(k, t.id);
}

/** Il foglio della scelta, per chi ci arriva da "Come registri?" in Gym. */
function sheetScegliSport(k) {
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Non sono pesi'));
  w.append(el('h2', 'sec', 'Cosa hai fatto?'));
  w.lastChild.style.marginTop = '0';
  w.append(listaAllenamenti(k));
  const x = el('button', 'btn wide');
  x.style.marginTop = '12px';
  x.textContent = 'Annulla';
  x.onclick = closeSheet;
  w.append(x);
  sheet(w);
}

/** Due modi, e la differenza la fa il telefono in mano oppure no. */
function sheetComeRegistri(k, t) {
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Come la registri'));
  w.append(el('h2', 'sec', esc(t.n)));
  w.lastChild.style.marginTop = '0';

  const gps = el('button', 'btn wide pri', 'Registra col GPS');
  gps.onclick = () => { closeSheet(); uscApri(t.id); };
  w.append(gps);
  w.append(el('p', 'hint',
    'Mappa, chilometri, passo e salita. Lo schermo deve restare acceso: a telefono '
    + 'bloccato l\'iPhone ferma il GPS.'));

  const man = el('button', 'btn wide', 'Scrivi i minuti a mano');
  man.style.marginTop = '4px';
  man.onclick = () => sheetCardioManuale(k, t.id);
  w.append(man);
  w.append(el('p', 'hint',
    'Durata e, se ti va, distanza. Le calorie si contano allo stesso modo.'));
  const imp = el('button', 'btn wide', 'Importa da un orologio');
  imp.style.marginTop = '4px';
  imp.onclick = uscImporta;
  w.append(imp);
  w.append(el('p', 'hint', 'Un file GPX o TCX, quello che esportano Garmin, Strava e le app per Apple Watch.'));

  const x = el('button', 'btn wide');
  x.style.marginTop = '10px';
  x.textContent = 'Annulla';
  x.onclick = closeSheet;
  w.append(x);
  sheet(w);
}

/** La carta in Gym: cosa hai fatto oggi, e l'elenco per aggiungerne. */
function cardCardio(k = today()) {
  const oggi = cardioDi(k);
  const c = el('div', 'card');
  c.append(el('div', 'row between',
    `<strong>Cardio e sport</strong><span class="mono muted" style="font-size:11px">${
      oggi.length ? oggi.length + ' oggi' : 'niente oggi'}</span>`));

  for (const [i, r] of oggi.entries()) {
    const t = cardioTipo(r.tipo), an = andatura(r);
    const row = el('button', 'cd-r');
    row.innerHTML = `<span class="nm">${esc(t.n)}${(r.tr || r.punti?.length)
        ? ' <em class="pill">tracciato</em>' : ''}</span>
      <span class="mt">${hms2(r.durata_s || 0)}${r.distanza_m
        ? ' · ' + nf(r.distanza_m / 1000, 2) + ' km' : ''}${an ? ' · ' + an.v + ' ' + an.u : ''}</span>
      <span class="kc">${nf(r.kcal ?? kcalCardio(r))}<br><span class="mt">kcal</span></span>`;
    row.onclick = () => sheetCardioRec(k, i);
    c.append(row);
  }

  c.append(el('div', 'act-tit', oggi.length ? 'Aggiungine un\'altra' : 'Cosa hai fatto?'));
  c.append(listaAllenamenti(k));
  const pie = el('div', 'act-pie');
  const imp = el('button', 'btn sm', 'Importa un GPX'); imp.onclick = uscImporta; pie.append(imp);
  if (Object.values(cardioTutti()).flat().filter(r => r.tr || r.punti?.length > 3).length > 1) {
    const m = el('button', 'btn sm', 'Tutti i percorsi'); m.onclick = uscPercorsi; pie.append(m);
  }
  c.append(pie);
  c.append(el('p', 'note',
    'Tutto quello che registri qui entra nel conto delle sedute della settimana '
    + 'e nella spesa energetica \u2014 che resta una misura del lavoro fatto, non '
    + 'calorie da rimangiare: quelle stanno gia\' dentro il dispendio stimato.'));
  return c;
}

/**
 * Correggere una sessione: tipo, minuti, distanza e giorno.
 * Il giorno si sposta perche' l'errore piu' comune e' proprio quello — la
 * corsa di ieri segnata stamattina — e una sessione sul giorno sbagliato
 * sporca la striscia, la costanza e il conto delle sedute della revisione.
 * Le calorie si ricalcolano con la stessa regola del salvataggio.
 */
function sheetCardioModifica(k, i, dopo = null) {
  const r = cardioDi(k)[i];
  if (!r) return;
  let tipo = r.tipo;
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Modifica la sessione'));
  w.append(el('h2', 'sec', esc(cardioTipo(tipo).n)));
  w.lastChild.style.marginTop = '0';

  const tutte = [];
  const marca = () => {
    tutte.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === tipo)));
    w.querySelector('h2').textContent = cardioTipo(tipo).n;
  };
  for (const [g, lab] of [['cardio', 'Cardio'], ['sport', 'Sport']]) {
    w.append(el('div', 'eyebrow', lab));
    const seg = el('div', 'seg wrap');
    for (const t of CARDIO_TIPI.filter(x => (x.gruppo || 'cardio') === g)) {
      const b = el('button', null, t.n);
      b.dataset.t = t.id;
      b.onclick = () => { tipo = t.id; marca(); };
      seg.append(b); tutte.push(b);
    }
    w.append(seg);
  }

  const g = el('div');
  g.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:0 10px;margin-top:12px';
  g.innerHTML = `<div class="field"><label>Minuti</label>
      <input type="text" inputmode="decimal" id="cm-min" value="${Math.round((r.durata_s || 0) / 6) / 10}"></div>
    <div class="field"><label>Distanza <span class="muted">(km)</span></label>
      <input type="text" inputmode="decimal" id="cm-km" value="${r.distanza_m ? Math.round(r.distanza_m / 10) / 100 : ''}"
        placeholder="facoltativa"></div>
    <div class="field" style="grid-column:1/-1"><label>Giorno</label>
      <input type="date" id="cm-k" value="${k}" max="${today()}"></div>`;
  w.append(g);
  marca();
  const min0 = g.querySelector('#cm-min').value, km0 = g.querySelector('#cm-km').value;

  const ok = el('button', 'btn wide pri', 'Salva');
  ok.onclick = () => {
    const min = parseNum($('#cm-min').value);
    if (!(min > 0)) { toast('Servono i minuti'); return; }
    const km = parseNum($('#cm-km').value) || 0;
    const k2 = $('#cm-k').value || k;
    if (k2 > today()) { toast('Il giorno non puo\' essere nel futuro'); return; }
    const nuovo = { ...r, tipo };
    // si tocca solo cio' che e' stato riscritto: i campi mostrano numeri arrotondati
    if ($('#cm-min').value !== min0) nuovo.durata_s = Math.round(min * 60);
    if ($('#cm-km').value !== km0) nuovo.distanza_m = Math.round(km * 1000);
    if (nuovo.durata_s !== r.durata_s || nuovo.distanza_m !== r.distanza_m) { delete nuovo.km; delete nuovo.best; delete nuovo.totale_s; }
    nuovo.kcal = kcalCardio(nuovo);
    const L = cardioTutti();
    L[k].splice(i, 1);
    if (!L[k].length) delete L[k];
    (L[k2] ||= []).push(nuovo);
    save(); closeSheet(); route();
    toast(k2 === k ? 'Sessione corretta' : 'Sessione spostata');
  };
  w.append(ok);
  const ann = el('button', 'btn wide', 'Annulla');
  ann.style.marginTop = '8px';
  ann.onclick = () => sheetCardioRec(k, i, dopo);
  w.append(ann);
  if (r.tr || r.punti?.length) w.append(el('p', 'note',
    'La mappa resta quella registrata. Se correggi minuti o distanza, i tempi dei singoli chilometri si tolgono.'));
  sheet(w);
}

/** Registrazione a mano: due campi e via. */
function sheetCardioManuale(k, tipo0) {
  let tipo = tipo0 && cardioTipo(tipo0).id === tipo0 ? tipo0 : 'corsa';
  const scelto = cardioTipo(tipo);
  const w = el('div');
  w.append(el('div', 'eyebrow', tipo0 ? 'Salva la seduta' : 'Senza GPS'));
  w.append(el('h2', 'sec', tipo0 ? esc(scelto.n) : 'Cosa hai fatto'));
  w.lastChild.style.marginTop = '0';
  if (typeof icona === 'function' && tipo0) {
    const t0 = el('div', 'act-big');
    t0.append(icona(scelto.ic || 'battito', { size: 26 }));
    w.lastChild.before(t0);
  }

  /* Le pastiglie restano solo per chi arriva qui **senza** aver scelto: chi
     ha appena toccato "BJJ" nell'elenco si vedrebbe riproporre quindici
     alternative fra cui quella che ha gia' scelto. */
  const tutte = [];
  const marca = () => tutte.forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tipo));
  if (!tipo0) {
    for (const [g, lab] of [['cardio', 'Cardio'], ['sport', 'Sport']]) {
      w.append(el('div', 'eyebrow', lab));
      const seg = el('div', 'seg wrap');
      for (const t of CARDIO_TIPI.filter(x => (x.gruppo || 'cardio') === g)) {
        const b = el('button', null, t.n);
        b.dataset.t = t.id;
        b.onclick = () => { tipo = t.id; marca(); };
        seg.append(b); tutte.push(b);
      }
      w.append(seg);
    }
    marca();
  }

  /* La distanza si chiede dove esiste: su un'ora di BJJ e' una casella che
     non si puo' riempire, e una casella vuota chiede comunque di decidere. */
  const conKm = !tipo0 || scelto.gps || scelto.passo;
  const g = el('div');
  g.style.cssText = 'display:grid;grid-template-columns:' + (conKm ? '1fr 1fr' : '1fr')
    + ';gap:0 10px;margin-top:12px';
  g.innerHTML = `<div class="field"><label>Minuti</label>
      <input type="text" inputmode="numeric" id="cd-min" value="30"></div>`
    + (conKm ? `<div class="field"><label>Distanza <span class="muted">(km)</span></label>
      <input type="text" inputmode="decimal" id="cd-km" placeholder="facoltativa"></div>` : '');
  w.append(g);

  const b = el('button', 'btn wide pri', 'Salva la seduta');
  b.onclick = () => {
    const min = parseNum($('#cd-min').value);
    if (!(min > 0)) { toast('Servono i minuti'); return; }
    const km = parseNum(($('#cd-km') || {}).value) || 0;
    salvaCardio(k, { id: uid(), tipo, durata_s: Math.round(min * 60),
      distanza_m: Math.round(km * 1000), punti: [],
      quando: new Date(k + 'T12:00:00').toISOString() });
    closeSheet(); route(); toast('Registrato');
  };
  w.append(b);
  /* La nota dice quello che riguarda **questo** sport: la storia del costo
     per chilometro sotto un'ora di yoga e' una riga da saltare. */
  w.append(el('p', 'note',
    (conKm
      ? 'La distanza e\' facoltativa ovunque tranne che sulla corsa, dove serve '
        + 'al conto delle calorie: li\' si usa il costo per chilometro invece del '
        + 'MET, perche\' cambia molto meno con l\'andatura. '
      : '')
    + 'Le calorie escono dai MET del Compendium of Physical Activities: sono '
    + 'medie di popolazione per tipo di attivita\', non misure su di te. '
    + (tipo === 'bjj'
      ? 'Sulle arti marziali e\' il valore del ritmo pieno (10,3): una lezione '
        + 'fatta soprattutto di tecnica ne vale circa la meta\'. ' : '')
    + 'E come tutte le calorie bruciate non si sommano al target \u2014 servono '
    + 'a misurare il lavoro, non a mangiare di piu\'.'));
  sheet(w);
}
