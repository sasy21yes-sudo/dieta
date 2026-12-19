/* Breek — PWA offline per il piano vegano di ricomposizione.
   Nessuna dipendenza, nessun build step. Stato in localStorage. */
'use strict';

const KEY = 'dieta.v1';
let D = null;                 // dieta.json
let S = null;                 // stato utente

/* ---------------------------------------------------------------- utils */
const $ = (s, r = document) => r.querySelector(s);
const el = (t, c, h) => { const e = document.createElement(t);
  if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
/* Un numero che non c'e' si scrive "—", non fa esplodere la pagina.
   `nf(null)` lanciava (`Cannot read properties of null`), e siccome nf sta in
   qualche centinaio di punti bastava un dato mancante in uno solo di quelli
   per lasciare mezza schermata non disegnata — con l'eccezione in console,
   dove non la legge nessuno. Il trattino e' gia' quello che le tabelle usano
   per "non misurato", quindi non introduce un simbolo nuovo. Lo zero resta
   zero: e' un valore, non un buco. */
const nf = (n, d = 0) => (n == null || (typeof n === 'number' && !isFinite(n)))
  ? '—'
  : Number(n).toLocaleString('it-IT',
      { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = s => String(s).replace(/[&<>"]/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dkey = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 10); };
const today = () => dkey(new Date());
const dayIdx = d => (new Date(d).getDay() + 6) % 7;   // 0 = lunedì
const addDays = (k, n) => { const d = new Date(k); d.setDate(d.getDate() + n); return dkey(d); };

/**
 * Legge un numero accettando sia il punto sia la virgola. Serve perché su
 * tastiera italiana si digita 67,5 e <input type="number"> considera quel
 * valore non valido: .value torna stringa vuota, +"" fa 0, e il campo diventa
 * inutilizzabile senza dare nessun errore. Per questo i campi numerici sono
 * type="text" con inputmode="decimal": la tastiera resta quella dei numeri,
 * ma il testo digitato arriva intero fin qui.
 */
function parseNum(v) {
  if (v == null) return undefined;
  const t = String(v).trim().replace(',', '.');
  if (!t || !/^-?\d*\.?\d+$/.test(t)) return undefined;
  const n = parseFloat(t);
  return isNaN(n) ? undefined : n;
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, 2200);
}

/* ---------------------------------------------------------------- stato */
function load() {
  // la chiave dipende dal profilo attivo: due utenti, due diari separati
  try { S = JSON.parse(localStorage.getItem(chiaveStato())) || null; } catch { S = null; }
  if (!S) S = { log: {}, spesa: {}, settings: { start: today() } };
  normalize();
}
/* ============================================================== moduli

   Non tutti vogliono la stessa app. C'e' chi si costruisce il piano
   settimanale e ci si attiene, e c'e' chi vuole solo scrivere cosa ha mangiato
   oggi e vedere se torna con i target. Allo stesso modo HYROX interessa a
   pochi, e a chi non gara e' solo una sezione in piu' da ignorare.

   Spegnere un modulo NON cancella niente: i dati restano dove sono e
   riaccendendolo tornano tutti. Nasconde soltanto le parti di interfaccia che
   non servono, e con esse i conti che ne dipendono.

   Se il modulo non c'e' — backup vecchio, o profilo nato prima di questa
   modifica — vale la regola di prima: il piano c'era sempre, quindi resta
   acceso. HYROX invece si accende solo se ci sono dati veri dentro, perche'
   accenderlo a tutti riproporrebbe a tutti una sezione che quasi nessuno usa.
   In nessuno dei due casi si perde un dato: si perde al massimo una voce di
   menu, che si riaccende con un tocco. */
function modulliDaStato() {
  const h = S.hyrox || {};
  const usati = !!(h.profilo?.gara || Object.keys(h.pb || {}).length
    || (h.sim || []).length || Object.keys(h.sessioni || {}).length
    || Object.keys(h.checklist || {}).length);
  /* L'assistente nasce spento **anche su un'installazione nuova**, e non e'
     prudenza: non e' collegato a nessun modello, quindi acceso a tutti
     sarebbe una nuvoletta che galleggia su ogni schermata per comporre un
     testo che quasi nessuno ha chiesto. Si accende da "Cosa ti serve". */
  return { piano: true, hyrox: usati, ai: false };
}
function moduli() {
  S.settings ||= {};
  if (!S.settings.moduli) S.settings.moduli = modulliDaStato();
  return S.settings.moduli;
}
const usaPiano = () => moduli().piano !== false;
const usaHyrox = () => moduli().hyrox === true;

/** Riempie i campi mancanti: serve all'avvio e dopo l'import di un backup
    vecchio, scritto da una versione che certe chiavi non le aveva. */
function normalize() {
  S.log ||= {}; S.spesa ||= {}; S.dispensa ||= {}; S.settings ||= { start: today() };
  S.settings.pause ||= [];
  delete S.settings.rango;          // i punti non si regolano piu'
  S.model ||= {}; S.model.prev ||= []; S.prodotti ||= [];
  S.palestra ||= {}; S.palestra.sessioni ||= {}; S.palestra.esercizi ||= [];
  // Le sedute a zero serie sono la traccia di un tocco, non di un
  // allenamento: per un po' aprire la schermata di scelta ne creava una, e
  // chi ci e' passato se le ritrova nel registro. Entrano nel conteggio
  // delle sedute della revisione e fanno scrivere "Continua la seduta" a chi
  // non ha ancora cominciato. Si buttano una volta sola, all'avvio.
  for (const [k, s] of Object.entries(S.palestra.sessioni))
    if (!s || !s.serie?.length) delete S.palestra.sessioni[k];
  S.palestra.schede ||= []; S.palestra.acciacchi ||= [];
  S.palestra.esec ||= {}; S.palestra.cardio ||= {};   // esercizio -> esecuzione nel catalogo pubblico
  // dedotto dai dati la prima volta, poi e' una scelta dell'utente
  if (!S.settings.moduli) S.settings.moduli = modulliDaStato();
  // hyrox mancava: un backup fatto prima di questa riga si importava
  // senza gara, record e simulazioni
  S.sfide ||= {}; S.sfide.log ||= {};
  S.hyrox ||= {}; S.hyrox.profilo ||= {}; S.hyrox.pb ||= {};
  S.hyrox.sim ||= []; S.hyrox.sessioni ||= {}; S.hyrox.checklist ||= {};
  S.piano ||= {}; S.piano.alimenti ||= {}; S.piano.pasti ||= {};
  S.piano.target ||= {}; S.piano.profilo ||= {};
  for (const k of Object.keys(S.log)) {
    const d = S.log[k]; if (!d || typeof d !== 'object') { delete S.log[k]; continue; }
    // le scatole vuote lasciate dal solo aver guardato una data: si buttano
    // all'avvio, dove nessuno ci sta scrivendo dentro. Non contengono niente,
    // per definizione: `giornoPieno` guarda prima che le chiavi di struttura
    // vengano create qui sotto, o sembrerebbero tutte piene
    if (!giornoPieno(d)) { delete S.log[k]; continue; }
    d.pasti ||= {}; d.extra ||= []; d.misure ||= {}; d.integratori ||= {};
    d.porzioni ||= {};
    /* Gli strati svuotati e non cancellati: `porzioni: { c1: {} }` non cambia
       nessun conto ma e' uno stato che non dovrebbe esistere, ed e' il tipo
       di residuo da cui nasce un "modificato" su un pasto che nessuno ha
       toccato. Adesso si chiudono dove nascono; questi sono quelli gia' in
       giro, e si buttano una volta all'avvio. */
    // le spunte tolte lasciavano `false` invece di sparire, e da li' una
    // giornata svuotata continuava a contare come registrata
    for (const [ch, v] of Object.entries(d.pasti)) if (!v) delete d.pasti[ch];
    for (const nome of ['porzioni', 'swap', 'aggiunti', 'pastoSwap', 'fatti']) {
      const o = d[nome]; if (!o || typeof o !== 'object') continue;
      for (const [ch, v] of Object.entries(o))
        if (v == null || (Array.isArray(v) ? !v.length
          : typeof v === 'object' && !Object.keys(v).length)) delete o[ch];
      if (!Object.keys(o).length && nome !== 'porzioni') delete d[nome];
    }
  }
}

/**
 * Accetta anche i backup delle versioni precedenti. Un file vecchio non ha
 * model, prodotti o palestra, e puo' avere giornate senza le sotto-chiavi:
 * normalize() le ricostruisce. Se il file e' direttamente la mappa dei giorni
 * (formato piu' vecchio, senza involucro) lo si riconosce dalle chiavi-data e
 * lo si avvolge, invece di rifiutarlo.
 */
function migra(o) {
  if (!o || typeof o !== 'object') return null;
  if (o.log && typeof o.log === 'object') return o;
  const chiavi = Object.keys(o);
  const sonoDate = chiavi.length && chiavi.every(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
  if (sonoDate) return { log: o, spesa: {}, settings: { start: chiavi.sort()[0] } };
  return null;
}
function save() {
  try { localStorage.setItem(chiaveStato(), JSON.stringify(S)); }
  catch { toast('Memoria piena: esporta un backup'); }
}
/**
 * La giornata, creandola se non c'e'.
 *
 * **Attenzione: questa funzione crea.** E' chiamata anche in lettura da mezza
 * app — aprire Oggi su una data, scorrere il diario, guardare la scheda di un
 * giorno — quindi `S.log` si riempie di **scatole vuote** solo navigando. Non
 * e' un problema di spazio: e' che quelle scatole venivano contate come
 * "giorni registrati". Chi si e' guardato indietro cinque giorni si ritrovava
 * cinque giorni registrati che non aveva registrato.
 * Per questo il conteggio non passa mai da `Object.keys(S.log).length` ma da
 * `giornoPieno()` / `loggedDays()`, e le scatole rimaste si buttano all'avvio.
 */
function day(k = today()) {
  S.log[k] ||= { pasti: {}, extra: [], misure: {}, integratori: {} };
  const d = S.log[k];
  d.pasti ||= {}; d.extra ||= []; d.misure ||= {}; d.integratori ||= {};
  return d;
}

/**
 * C'e' davvero qualcosa dentro questa giornata?
 *
 * Il criterio e' **generico di proposito**: qualunque campo con un contenuto
 * conta. La versione di prima elencava a mano peso, pasti e misure, e da li'
 * nascevano due errori opposti allo stesso tempo — una giornata con solo
 * acqua, passi e sonno non veniva contata (registrata eccome), e una scatola
 * vuota creata scorrendo veniva contata (registrata per niente). Cosi' invece
 * un campo nuovo aggiunto in futuro conta da solo, senza che nessuno debba
 * ricordarsi di aggiungerlo a un elenco.
 */
/* Non sono contenuto: sono come l'app ha registrato quella giornata. E'
   l'unica eccezione alla regola generica qui sotto, ed e' dichiarata perche'
   una copia congelata e il target di allora esistono **solo** su una giornata
   che era gia' piena: contarli la farebbe risultare registrata da sola. */
const GIORNO_META = new Set(['fatti', 'target', 'slots']);

function giornoPieno(d) {
  if (!d || typeof d !== 'object') return false;
  for (const [key, v] of Object.entries(d)) {
    if (GIORNO_META.has(key)) continue;
    if (v == null || v === false || v === '') continue;
    if (Array.isArray(v)) { if (v.length) return true; continue; }
    if (typeof v === 'object') { if (Object.keys(v).length) return true; continue; }
    return true;                       // un numero, una stringa, `true`
  }
  return false;
}

/* ------------------------------------------------------------ nutrizione */
const M0 = () => ({ kcal: 0, p: 0, c: 0, g: 0, fibre: 0 });
/**
 * I quattro macro in una riga sola, senza le calorie.
 *
 * Sta qui e non in tre posti diversi perche' e' comparso in tre posti diversi
 * — pasto del giorno, fuori piano, anteprima — e tre versioni della stessa
 * riga diventano prima o poi tre ordini diversi degli stessi numeri.
 */
function macroRiga(m, sep = ' ') {
  // compatta di proposito: "23P 81C 22G 9fib" sta in novanta pixel, e la
  // stessa riga con i puntini in mezzo ne prendeva centocinquanta, cioe' meta'
  // della larghezza di un telefono per quattro numeri
  return [[m.p, 'P'], [m.c, 'C'], [m.g, 'G'], [m.fibre, 'fib']]
    .map(([v, l]) => `${nf(v || 0, (v || 0) < 10 ? 1 : 0)}${l}`).join(sep);
}
function addM(a, b, k = 1) {
  for (const x of ['kcal', 'p', 'c', 'g', 'fibre']) a[x] += (b[x] || 0) * k;
  return a;
}
function foodM(nome, qta) {
  const a = alimento(nome); if (!a) return M0();   // rispetta i prodotti reali
  const m = M0(); return addM(m, a, qta / 100);
}
/* ============================ un pasto puo' essere anche un alimento solo
 *
 * Uno slot della settimana poteva contenere **solo una ricetta**, e per
 * mettere uno yogurt di soia allo spuntino bisognava comporre una ricetta con
 * dentro un ingrediente: un giro assurdo, e un elenco di ricette che si
 * riempie di voci che ricette non sono.
 *
 * La strada scelta non tocca il modello: il codice del pasto puo' essere un
 * **codice sintetico** `ali:<qta>:<nome>`, e `pasto()` lo risolve in un
 * oggetto della stessa forma di una ricetta — nome, ingredienti, macro. Da li'
 * in poi tutto il resto dell'app non si accorge di niente: i macro si
 * calcolano, la lista della spesa lo somma, la spunta lo congela, le porzioni
 * lo modificano, il resoconto lo conta.
 *
 * La quantita' sta **dentro il codice** e non a fianco, e va bene perche' gli
 * strati del giorno sono indicizzati sull'id del pasto e non sul codice della
 * ricetta: cambiare la quantita' non lascia orfano niente.
 */
const PRE_ALI = 'ali:';
const codiceAlimento = (nome, qta) => PRE_ALI + (+qta || 0) + ':' + nome;

/* ============================ la stessa ricetta con pesi diversi
 *
 * La stessa ricetta puo' comparire in due giorni con quantita' diverse: pasta
 * e tonno 100/100 il lunedi', 50/150 il giovedi'. E' lo stesso piatto — stesso
 * nome, stessi ingredienti, stesso posto nell'elenco — e finora le strade
 * erano due, tutte e due sbagliate: comporre due ricette quasi identiche, e
 * ritrovarsi un elenco di "Pasta con tonno", "Pasta con tonno 2" che non si
 * legge piu'; oppure cambiare le porzioni dal diario, che pero' vale **un
 * giorno solo** e non entra nella lista della spesa.
 *
 * La strada scelta e' la stessa dell'alimento singolo, e per la stessa
 * ragione: **non tocca il modello.** Il codice del pasto diventa
 * `ric:<ricetta>:<peso>|<peso>` e `pasto()` lo risolve in un oggetto della
 * stessa forma di sempre — nome, ingredienti, macro. Da li' in poi il resto
 * dell'app non si accorge di niente: Oggi, la spunta, i totali del giorno, la
 * lista della spesa, le porzioni del diario che si applicano sopra, il
 * resoconto.
 *
 * Due dettagli del formato:
 *
 * - **si scrive solo quello che cambia**, e si indicizza sul **nome**
 *   dell'ingrediente, non sulla sua posizione. Correggendo la ricetta piu'
 *   avanti — un ingrediente aggiunto, uno tolto — i pesi restano attaccati a
 *   quello che nominano invece di scivolare sul vicino, che e' l'errore gia'
 *   fatto una volta indicizzando gli alimenti aggiunti sull'indice;
 * - **nome e codice passano da `encodeURIComponent`**: il separatore e' `:`,
 *   e un alimento che ne contenesse uno spezzerebbe il codice in silenzio.
 */
const PRE_RIC = 'ric:';

/** Il codice di una ricetta con dei pesi suoi. Senza pesi resta il codice. */
function codiceRicetta(code, pesi) {
  const v = Object.entries(pesi || {}).filter(([, q]) => q != null && q >= 0);
  if (!code || !v.length) return code;
  return PRE_RIC + encodeURIComponent(code) + ':'
    + v.map(([n, q]) => encodeURIComponent(n) + '=' + (+q || 0)).join('|');
}

/** `{ code, pesi }` se e' un codice con i pesi, `null` se e' un codice normale. */
function scomponiRicetta(code) {
  if (typeof code !== 'string' || !code.startsWith(PRE_RIC)) return null;
  const i = code.indexOf(':', PRE_RIC.length);
  if (i < 0) return null;
  const pesi = {};
  for (const t of code.slice(i + 1).split('|')) {
    const j = t.lastIndexOf('=');
    if (j > 0) pesi[decodeURIComponent(t.slice(0, j))] = +t.slice(j + 1);
  }
  return { code: decodeURIComponent(code.slice(PRE_RIC.length, i)), pesi };
}

/**
 * La ricetta sotto un codice, quali che siano i pesi.
 *
 * Serve dove si confrontano due codici — "e' la ricetta che ho gia' in questo
 * slot?", "in che momento della giornata compare di solito?" — perche' li' la
 * risposta e' sul **piatto**, non su quanto ne metti quel giorno.
 */
function codiceBaseRic(code) {
  return scomponiRicetta(code)?.code ?? code;
}

/** I macro si **ricalcolano**: cambiati i pesi, il totale precalcolato e' void. */
function ricettaPesata(code) {
  const r = scomponiRicetta(code);
  const base = r && pasto(r.code);
  if (!base) return null;
  if (!base.ingredienti?.length) return base;
  const ing = base.ingredienti.map(i => ({ ...i,
    qta: r.pesi[i.alimento] != null ? r.pesi[i.alimento] : i.qta }));
  const m = M0();
  for (const i of ing) addM(m, foodM(i.alimento, i.qta));
  for (const x of ['kcal', 'p', 'c', 'g', 'fibre']) m[x] = Math.round(m[x] * 10) / 10;
  return { ...base, ingredienti: ing, macro: m, ricettaBase: r.code, pesiPiano: r.pesi };
}

/* ======================== piu' ricette dentro lo stesso pasto
 *
 * Un pranzo non e' sempre un piatto. E' la pasta **e** l'insalata, il primo
 * **e** la frutta: due ricette nello stesso momento della giornata. Finora lo
 * slot ne teneva una sola, e sceglierne un'altra la **sostituiva** — quindi
 * l'unica strada era comporre una ricetta "Pasta e insalata" che duplica due
 * ricette che gia' esistono, e che va rifatta ogni volta che si cambia il
 * contorno.
 *
 * Terzo codice sintetico, dopo `ali:` e `ric:`, e per la terza volta la stessa
 * ragione: **non tocca il modello.** `piu:<a>+<b>` e `pasto()` lo risolve in
 * un oggetto della forma di sempre — un nome, un elenco di ingredienti, dei
 * macro. Da li' in poi Oggi, la spunta, i totali del giorno, la lista della
 * spesa, le porzioni e il resoconto non si accorgono di niente.
 *
 * Si annida: una parte puo' essere a sua volta un `ric:` con i suoi pesi o un
 * `ali:` con la sua quantita'. Un pranzo puo' quindi essere "pasta con tonno
 * pesata 150/50" **piu'** "una mela da 180 g".
 *
 * Due decisioni:
 *
 * - **gli ingredienti ripetuti si sommano.** Se tutte e due le ricette hanno
 *   il tonno, nel pasto c'e' una riga di tonno con la somma. Non e' cosmesi:
 *   gli strati del diario — porzioni, sostituzioni — sono indicizzati sul
 *   **nome** dell'ingrediente, e due righe con la stessa chiave si
 *   sovrascriverebbero a vicenda;
 * - **i macro si sommano parte per parte**, non si ricalcolano dall'elenco
 *   fuso: i valori di una ricetta sono verificati a monte, e rifarli da capo
 *   li sostituirebbe con la somma 4/4/9 anche quando nessuno ha toccato niente.
 */
const PRE_MULTI = 'piu:';

/** Le parti di un pasto, sempre un elenco: un codice solo ne fa uno. */
function partiPasto(code) {
  if (!code) return [];
  if (typeof code !== 'string' || !code.startsWith(PRE_MULTI)) return [code];
  return code.slice(PRE_MULTI.length).split('+').filter(Boolean)
    .map(decodeURIComponent);
}

/** Il codice di un pasto fatto di queste parti. Zero parti = nessun pasto. */
function codicePasto(parti) {
  const v = (parti || []).filter(Boolean);
  if (!v.length) return null;
  if (v.length === 1) return v[0];
  return PRE_MULTI + v.map(encodeURIComponent).join('+');
}

function ricettaMultipla(code) {
  const parti = partiPasto(code);
  const ric = parti.map(c => pasto(c)).filter(Boolean);
  if (!ric.length) return null;
  if (ric.length === 1) return ric[0];
  const map = new Map();
  for (const r of ric)
    for (const i of (r.ingredienti || [])) {
      const e = map.get(i.alimento);
      if (e) e.qta = Math.round((e.qta + i.qta) * 10) / 10;
      else map.set(i.alimento, { ...i });
    }
  const m = M0();
  for (const r of ric) addM(m, macroRicetta(r));
  for (const x of ['kcal', 'p', 'c', 'g', 'fibre']) m[x] = Math.round(m[x] * 10) / 10;
  return { nome: ric.map(r => r.nome).join(' + '), ingredienti: [...map.values()],
           macro: m, parti, ricette: ric };
}

/** La ricetta di un codice: quella composta, o l'alimento singolo. */
function pasto(code) {
  if (!code) return null;
  if (typeof code !== 'string') return D.pasti[code] || null;
  if (code.startsWith(PRE_MULTI)) return ricettaMultipla(code);
  if (code.startsWith(PRE_RIC)) return ricettaPesata(code);
  if (!code.startsWith(PRE_ALI)) return D.pasti[code] || null;
  const i = code.indexOf(':', PRE_ALI.length);
  const qta = +code.slice(PRE_ALI.length, i);
  const nome = code.slice(i + 1);
  if (!alimento(nome)) return null;              // l'alimento non c'e' piu'
  const u = alimento(nome)?.unita || 'g';
  return {
    nome: nome.charAt(0).toUpperCase() + nome.slice(1) + ' \u00b7 ' + nf(qta) + ' ' + u,
    soloAlimento: nome, qta,
    ingredienti: [{ alimento: nome, qta }],
    macro: foodM(nome, qta)
  };
}

function mealM(code) {
  const p = pasto(code); if (!p) return M0();
  // I macro del piano sono precalcolati e verificati a monte: si usano cosi'
  // come sono. L'unica eccezione e' un ingrediente per cui l'utente ha
  // registrato il prodotto vero letto in etichetta — li' la stima va superata.
  if (p.ingredienti && p.ingredienti.some(i => overrideDi(i.alimento))) {
    const m = M0();
    for (const i of p.ingredienti) addM(m, foodM(i.alimento, i.qta));
    return m;
  }
  return { ...p.macro };
}
/** Macro effettivamente consumate: pasti spuntati + extra fuori piano. */
function consumed(k) {
  const d = day(k), t = M0();
  // gli slot del giorno, non quelli del piano di adesso: una cena
  // riassegnata dopo non deve far sparire la spunta di tre settimane fa
  const slots = typeof slotsGiorno === 'function'
    ? slotsGiorno(k) : D.settimana[dayIdx(k)].pasti;
  // la chiave e' il PASTO, non la ricetta: due pasti con la stessa ricetta
  // sono due pasti, e prima ne contavano uno solo due volte
  for (const s of slots) if (d.pasti[chiaveP(s)])
    addM(t, typeof mealMGiorno === 'function' ? mealMGiorno(chiaveP(s), k) : mealM(s.codice));
  for (const e of d.extra) addM(t, e);
  return t;
}
/** Se al giorno non e' assegnato nessun pasto, il metro sono i target. */
/** Il target come lo dice il piano **di adesso**. */
function dayTargetVivo(k) {
  const t = D.settimana[dayIdx(k)].totali;
  return (t && t.kcal > 0) ? t : { ...D.target };
}

/**
 * Il target con cui quella giornata e' stata giudicata.
 *
 * Leggeva `D.settimana[...].totali`, cioe' il piano **di adesso**: cambiare
 * la settimana oggi riscriveva all'indietro il metro di ogni martedi' mai
 * registrato, e una giornata chiusa da tre settimane si ritrovava barre e
 * scarti diversi da quelli che aveva. E' la stessa cosa gia' vietata per i
 * pasti — *il piano e' un modello, il diario e' un fatto* — che pero' era
 * stata chiusa solo dalla parte del **consumato**, non da quella del metro.
 *
 * Il target di una giornata passata si fissa (`pinnaPassato()`) e da li' in
 * poi e' suo. Oggi no: oggi non e' finito, e se cambi il piano stamattina il
 * metro di stamattina e' quello nuovo.
 */
function dayTarget(k) {
  const s = S.log[k]?.target;
  return (s && s.kcal > 0) ? s : dayTargetVivo(k);
}

/* --------------------------------------------------- motore sostituzioni */
/* Le parole che non distinguono un alimento da un altro: "latte di soia" e
   "latte al cioccolato" hanno in comune solo rumore, e contarlo farebbe
   sembrare parenti due cose che non lo sono. */
const PAROLE_VUOTE = new Set(['di', 'al', 'alla', 'ai', 'con', 'e', 'a', 'in', 'da',
  'del', 'della', 'dei', 'delle', 'lo', 'la', 'il', 'i', 'gli', 'le', 'un', 'una']);

function paroleAlimento(s) {
  return String(s).toLowerCase()
    .replace(/[^a-zà-ù0-9]+/g, ' ').trim().split(/\s+/)
    .filter(x => x && !PAROLE_VUOTE.has(x));
}

/**
 * Quanto due alimenti si somigliano NEL NOME, da 0 a 1.
 *
 * Serve a un caso che il solo confronto dei macro sbagliava sempre: se uno ha
 * in dispensa "latte di soia" e "latte di soia proteico", il secondo e' la
 * sostituzione piu' ovvia che esista — ed e' proprio quella che il motore
 * scartava, perche' i macro sono diversi apposta e la distanza lo mandava in
 * fondo, o fuori del tutto se stava in un'altra categoria.
 *
 * Un nome contenuto nell'altro vale 1: e' la stessa cosa in un'altra versione.
 * Altrimenti si contano le parole in comune sul totale.
 */
function affinitaNome(a, b) {
  const x = String(a).toLowerCase().trim(), y = String(b).toLowerCase().trim();
  if (!x || !y) return 0;
  if (x.includes(y) || y.includes(x)) return 1;
  const A = new Set(paroleAlimento(x)), B = new Set(paroleAlimento(y));
  if (!A.size || !B.size) return 0;
  let comuni = 0;
  for (const w of A) if (B.has(w)) comuni++;
  return comuni / (A.size + B.size - comuni);
}

/**
 * Le alternative a un alimento, in ordine di quanto gli assomigliano.
 *
 * Due criteri, non uno: i macro riscalati sul dominante (proteine se danno piu'
 * del 20% delle calorie, altrimenti calorie) e l'affinita' del nome. La
 * categoria resta il recinto — sostituire il pane con il tonno non aiuta
 * nessuno — ma **una variante dello stesso alimento entra anche da un'altra
 * categoria**: "latte di soia proteico" puo' stare fra i proteici mentre il
 * latte sta fra le bevande, e restano la stessa cosa in due versioni.
 */
const AFFINE_PARENTI = 0.5;      // meta' delle parole in comune: stessa famiglia

function swaps(nome, qta, n = 8) {
  const a = alimento(nome); if (!a) return [];
  const src = foodM(nome, qta);
  // se >20% delle calorie viene da proteine, la proteina è il vincolo
  const dom = a.kcal && (a.p * 4) / a.kcal > 0.2 ? 'p' : 'kcal';
  const out = [];
  for (const k of Object.keys(D.alimenti)) {
    const v = alimento(k);
    if (k === nome) continue;
    const aff = affinitaNome(nome, k);
    /* Fuori categoria si entra solo da parenti stretti, o l'elenco diventa un
       catalogo e smette di essere un consiglio. Meta' delle parole in comune
       e' la soglia giusta: "latte soia cioccolato" e "latte di soia proteico"
       ne condividono due su quattro e sono la stessa cosa in due versioni,
       mentre "latte di mandorla" si ferma a un terzo e resta fuori. */
    if (v.categoria !== a.categoria && aff < AFFINE_PARENTI) continue;
    if (!v[dom]) continue;
    const q = (src[dom] / v[dom]) * 100;
    if (q < 3 || q > 900) continue;
    const m = foodM(k, q);
    // distanza normalizzata su kcal e sui tre macro
    let dist = 0;
    for (const x of ['kcal', 'p', 'c', 'g']) {
      const base = Math.max(src[x], 5);
      dist += Math.abs(m[x] - src[x]) / base;
    }
    // l'affinita' del nome accorcia la distanza fino a meta': non la annulla,
    // perche' una variante con i macro molto diversi resta una scelta e non
    // un'equivalenza, e infatti la riga continua a mostrare lo scarto
    out.push({ nome: k, qta: q, macro: m, dist: dist * (1 - 0.5 * aff), scarto: dist,
               variante: aff >= AFFINE_PARENTI, unita: v.unita, fonte: v.fonte });
  }
  out.sort((x, y) => x.dist - y.dist);
  return out.slice(0, n);
}

/* ------------------------------------------------------- medie e trend */
function lastDays(k, n) {
  const out = []; for (let i = 0; i < n; i++) out.push(addDays(k, -i)); return out;
}
/**
 * Ancora delle medie: il giorno PRIMA di quello indicato.
 * Oggi e' una giornata a meta' — i pasti non sono ancora tutti spuntati, i
 * passi non sono ancora tutti fatti — e infilarla in una media la tira giu'
 * sistematicamente. Le medie di comportamento e introito si fermano a ieri.
 * Il peso fa eccezione ed e' l'unica: la pesata del mattino e' un dato
 * completo, non un pezzo di giornata, quindi la tendenza la usa subito.
 */
const ieri = (k = today()) => addDays(k, -1);
/** Finestra di n giorni che finisce ieri. */
function windowDays(k, n) { return lastDays(ieri(k), n); }
function avg(vals) {
  const v = vals.filter(x => typeof x === 'number' && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function weightMA(k, n = 7) {
  return avg(lastDays(k, n).map(d => S.log[d]?.peso));
}
function measTrend(id, k) {
  const days = Object.keys(S.log).filter(d => S.log[d]?.misure?.[id] != null).sort();
  if (days.length < 2) return null;
  const last = S.log[days[days.length - 1]].misure[id];
  const first = S.log[days[0]].misure[id];
  return { last, delta: last - first, n: days.length };
}

/* ------------------------------------------------ composizione corporea */
/** Ultima misura registrata per un punto, con fallback sul valore di partenza. */
function lastMeas(id) {
  const days = Object.keys(S.log).filter(d => S.log[d]?.misure?.[id] != null).sort();
  if (days.length) return S.log[days[days.length - 1]].misure[id];
  return D.misure.find(x => x.id === id)?.base ?? null;
}
function lastWeight() {
  const days = Object.keys(S.log).filter(d => S.log[d]?.peso != null).sort();
  return days.length ? S.log[days[days.length - 1]].peso : null;
}

/**
 * Formula della Marina USA. Errore reale ±3–4 punti: è una stima, non una DEXA.
 * Uomini e donne hanno equazioni diverse, e quella femminile richiede anche i
 * fianchi: usare la maschile su una donna sbaglia di parecchi punti, quindi
 * senza la misura dei fianchi è meglio non rispondere.
 */
function bodyFat(vita, collo, h, sesso, fianchi) {
  if (!(vita > 0 && collo > 0 && h > 0)) return null;
  let bf;
  if ((sesso || D.profilo.sesso) === 'f') {
    if (!(fianchi > 0)) return null;
    const somma = vita + fianchi - collo;
    if (somma <= 0) return null;
    bf = 495 / (1.29579 - 0.35004 * Math.log10(somma)
                        + 0.22100 * Math.log10(h)) - 450;
  } else {
    if (vita - collo < 5) return null;
    bf = 495 / (1.0324 - 0.19077 * Math.log10(vita - collo)
                       + 0.15456 * Math.log10(h)) - 450;
  }
  return bf > 2 && bf < 60 ? bf : null;
}

/* ------------------------------------------------------ la bioimpedenza
 *
 * La formula della Marina e' una **stima** da tre circonferenze, e sbaglia di
 * tre o quattro punti: e' scritto in ogni schermata che la usa. Una BIA fatta
 * in farmacia non e' una DEXA, ma e' una **misura** — con i suoi limiti, che
 * dipendono soprattutto da quanto sei idratato — e dove c'e' una misura una
 * stima non serve.
 *
 * Ma una BIA e' anche un punto nel tempo. La vita si rimisura ogni settimana e
 * segue il corpo; una bioimpedenza di due mesi fa no, descrive quello di due
 * mesi fa. Quindi vale come valore di adesso per **trenta giorni** e poi lascia
 * il posto alla formula — dicendolo, invece di continuare a mostrare un numero
 * vecchio come se fosse di oggi.
 */
const BIA_GG = 30;

/** L'ultima bioimpedenza registrata entro `k`, con quanti giorni sono passati. */
function ultimaBia(k = today()) {
  const gg = Object.keys(S.log)
    .filter(d => d <= k && S.log[d]?.bia?.bf > 0).sort();
  if (!gg.length) return null;
  const d = gg[gg.length - 1];
  const eta = Math.round((new Date(k) - new Date(d)) / 86400000);
  return { ...S.log[d].bia, k: d, eta, fresca: eta <= BIA_GG };
}

/** Tutte le bioimpedenze, dalla piu' recente. */
function tutteBia() {
  return Object.keys(S.log).filter(d => S.log[d]?.bia?.bf > 0).sort().reverse()
    .map(d => ({ ...S.log[d].bia, k: d }));
}

/**
 * Composizione di oggi, gia' confrontata con il fisico target.
 * `fonte` dice da dove viene il numero — 'bia' o 'formula' — perche' fra una
 * misura e una stima la differenza e' piu' grande di quella che stai
 * guardando, e chi legge deve saperlo.
 */
function composition(k = today()) {
  // il fisico di riferimento si sceglie, e chi non l'ha scelto non ha una
  // colonna "target": `t` resta un oggetto di null, cosi' chi legge non deve
  // sapere se c'e' o no, e le righe che non hanno un termine di paragone
  // spariscono da sole
  const h = D.profilo.altezza_cm, TF = D.target_fisico || {};
  const vita = lastMeas('vita'), collo = lastMeas('collo'), torace = lastMeas('torace');
  const peso = trendW(k) ?? lastWeight() ?? D.profilo.peso_iniziale_kg;
  // un collo fuori scala falsa tutto: 7 cm di errore valgono 5 punti di grasso
  const colloSospetto = collo != null && (collo < 32 || collo > 48);
  const stima = colloSospetto ? null
    : bodyFat(vita, collo, h, D.profilo.sesso, lastMeas('fianchi'));
  const bia = ultimaBia(k);
  const bf = bia?.fresca ? bia.bf : stima;
  const fonte = bia?.fresca ? 'bia' : 'formula';
  /* La divisione si fa **sempre** con il peso di oggi.
     La tentazione era di prendere la massa magra dichiarata dallo strumento —
     e' quello che misura, dopotutto. Ma la massa grassa diventa allora
     `peso di oggi − magra della farmacia`, cioe' la differenza fra due
     bilance diverse pesate in due momenti diversi: con 21,3% dichiarato e
     54,2 kg di magra su una pesata di 69,8 usciva una grassa di 15,6 kg,
     che e' il 22,4% — la carta avrebbe scritto due percentuali diverse
     nella stessa tabella.
     Quindi dalla BIA si prende **la percentuale**, che e' il numero che
     descrive il corpo e non la bilancia; la magra dichiarata resta nel
     registro, dove serve a confrontare due BIA fra loro. */
  const lbm = bf != null ? peso * (1 - bf / 100) : null;
  const fm = bf != null ? peso - lbm : null;
  return {
    peso, vita, collo, torace, colloSospetto, bf, lbm, fm, bia, stima, fonte,
    vitaAltezza: vita ? vita / h : null,
    toraceVita: torace && vita ? torace / vita : null,
    conTarget: !!D.target_fisico,
    t: { peso: TF.peso_kg ?? null, bf: TF.bf_pct ?? null,
         lbm: TF.massa_magra_kg ?? null,
         vitaAltezza: TF.rapporti?.vita_altezza ?? null,
         toraceVita: TF.rapporti?.torace_vita ?? null },
    dLbm: lbm != null && TF.massa_magra_kg != null ? TF.massa_magra_kg - lbm : null,
    dFm: fm != null && TF.peso_kg != null ? fm - (TF.peso_kg * TF.bf_pct / 100) : null
  };
}

/**
 * Ti sei allenato quel giorno?
 *
 * Era un interruttore nel diario, e chiedeva una cosa che l'app sapeva gia':
 * se ci sono delle serie registrate in palestra, una corsa nel cardio o una
 * seduta HYROX segnata, l'allenamento c'e' stato — e nessuna delle due
 * risposte possibili al "Sì / No" aggiungeva niente a quello che era gia'
 * scritto. Peggio: le due potevano contraddirsi, e allora quale valeva?
 *
 * Il flag `allenamento` resta letto per i backup vecchi, dove qualcuno ha
 * spuntato "sì" senza registrare le serie: quel giorno e' un allenamento
 * dichiarato, e cancellarlo dai conti a posteriori vorrebbe dire riscrivere
 * la storia di chi ha usato l'app com'era.
 *
 * Quattro motori facevano questo stesso conto ognuno per conto suo — costanza,
 * revisione, statistiche, resoconto — e quattro copie di una regola prima o
 * poi diventano quattro regole.
 */
function allenatoIl(k) {
  return !!((typeof serieDelGiorno === 'function' && serieDelGiorno(k).length)
    || (typeof cardioDi === 'function' && cardioDi(k).length)
    || S.hyrox?.sessioni?.[k]?.fatto
    || S.log[k]?.allenamento === true);
}

/* --------------------------------------------- motore di previsione */
/**
 * Peso di tendenza: media su finestra elastica, tollera i giorni saltati.
 * Da quando esiste peso.js le pesate fuori scala vengono scartate: una sola
 * sbagliata di due chili sposta la media di 0,3 kg, e quei 0,3 kg diventano
 * 165 kcal al giorno di dispendio inventato dentro il bilancio energetico.
 */
function trendW(k = today(), n = 7) {
  if (typeof trendWRobusto === 'function') return trendWRobusto(k, n).peso;
  const vals = [];
  for (let i = 0; i < n * 2 && vals.length < n; i++) {
    const w = S.log[addDays(k, -i)]?.peso;
    if (w != null) vals.push(w);
  }
  return vals.length ? avg(vals) : null;
}

/** Rumore giornaliero misurato sui dati dell'utente, non su una costante. */
function dailyNoise() {
  const res = [];
  for (const d of Object.keys(S.log).sort()) {
    if (S.log[d]?.peso == null) continue;
    const ma = weightMA(d, 7);
    if (ma != null) res.push(S.log[d].peso - ma);
  }
  if (res.length < 8) return D.modello.sigma_peso_giornaliero;
  const m = avg(res);
  return Math.max(0.2, Math.min(2, Math.sqrt(avg(res.map(x => (x - m) ** 2)))));
}

/** Dispendio a priori: Mifflin-St Jeor × fattore di attività. */
function priorTDEE() {
  // il peso di tendenza e il fattore di attivita' di chi usa l'app: vedi
  // pesoConti() e lafAttivo() in obiettivo.js
  const p = D.profilo, w = typeof pesoConti === 'function' ? pesoConti() : lastWeight() ?? p.peso_iniziale_kg;
  const bmr = 10 * w + 6.25 * p.altezza_cm - 5 * p.eta + (p.sesso === 'm' ? 5 : -161);
  return bmr * (typeof lafAttivo === 'function' ? lafAttivo().laf : D.modello.laf);
}

/**
 * Dispendio osservato su una finestra, dal bilancio energetico:
 *   TDEE = introito medio − (variazione del peso di tendenza × 7700) / giorni
 */
function observedTDEE(k, span) {
  const M = D.modello;
  k = ieri(k);                       // l'introito di oggi e' ancora parziale
  const w1 = trendW(k), w0 = trendW(addDays(k, -span));
  if (w1 == null || w0 == null) return null;
  const ins = [];
  for (let i = 0; i < span; i++) {
    const dk = addDays(k, -i);
    const c = S.log[dk] ? consumed(dk) : null;
    if (c && c.kcal > 800) ins.push(c.kcal);
  }
  if (ins.length < Math.ceil(span * 0.6)) return null;
  const intake = avg(ins), dw = w1 - w0;
  // il peso di tendenza è una media di ~7 pesate: l'errore sulla differenza di
  // due medie vale sigma·√(2/7), riportato al giorno dividendo per span
  let sigma = Math.max(40, (dailyNoise() * M.kcal_per_kg * Math.sqrt(2 / 7)) / span);
  // una finestra che attraversa il confine fra follicolare e luteale contiene
  // acqua che il bilancio energetico legge come grasso: non la si sottrae —
  // quanta sia non lo sappiamo — si dice al filtro di fidarsi meno
  if (typeof inflazioneCiclo === 'function') sigma *= inflazioneCiclo(k, span);
  return { tdee: intake - (dw * M.kcal_per_kg) / span, sigma, intake, dw, span,
           copertura: ins.length / span };
}

/**
 * Filtro di Kalman sul dispendio: parte dalla formula, poi a ogni finestra
 * confronta previsto e osservato e sposta la stima di quanto merita — poco
 * se l'osservazione è rumorosa, molto se è pulita. Se le ultime innovazioni
 * puntano tutte nello stesso verso il modello è rimasto indietro, e allora
 * gli si allarga il passo perché recuperi.
 */
let _mkey = null, _mval = null;
function energyModel(k = today()) {
  const sig = k + '|' + Object.keys(S.log).length + '|' + (S.model?.rev || 0)
    + '|' + (typeof lafAttivo === 'function' ? lafAttivo(k).laf : '') + '|' + (D.profilo?.eta || '');
  if (_mkey === sig) return _mval;
  const M = D.modello, days = Object.keys(S.log).filter(x => x <= k).sort();
  let mu = priorTDEE(), s2 = M.sigma_tdee_prior ** 2;
  const steps = [], innov = [];
  const span = Math.max(14, M.min_giorni_calibrazione);
  let prev = null;
  for (let cur = addDays(days[0] || k, span); cur <= k; cur = addDays(cur, 7)) {
    const o = observedTDEE(cur, span);
    if (!o) continue;
    const gap = prev ? Math.round((new Date(cur) - new Date(prev)) / 864e5) : span;
    let q = (M.deriva_tdee_giorno ** 2) * gap;
    if (innov.length >= 3 && Math.abs(innov.slice(-3).reduce((a, b) => a + b, 0)) === 3) q *= 4;
    s2 += q;
    const K = s2 / (s2 + o.sigma ** 2), y = o.tdee - mu;
    mu += K * y; s2 = (1 - K) * s2;
    innov.push(Math.sign(y));
    steps.push({ k: cur, obs: o.tdee, mu, K, sigma: Math.sqrt(s2), copertura: o.copertura });
    prev = cur;
  }
  _mkey = sig;
  _mval = { tdee: mu, sigma: Math.sqrt(s2), n: steps.length, steps,
            prior: priorTDEE(), ultimo: steps[steps.length - 1] || null };
  return _mval;
}

/** Previsione del peso di tendenza a h giorni, con banda di confidenza. */
function forecast(h, intake, k = today()) {
  const M = D.modello, E = energyModel(k), w = trendW(k);
  if (w == null) return null;
  const rate = (intake - E.tdee) / M.kcal_per_kg;          // kg al giorno
  const sTrend = dailyNoise() / Math.sqrt(7);
  const sTdee = (E.sigma * h) / M.kcal_per_kg;
  const sd = Math.sqrt(sTdee ** 2 + sTrend ** 2);
  return { h, base: w, peso: w + rate * h, delta: rate * h, settimana: rate * 7,
           sd, banda: 1.96 * sd, tdee: E.tdee, sigmaTdee: E.sigma, intake,
           n: E.n, rumore: dailyNoise() };
}

/** Introito medio reale delle ultime due settimane, se ce n'è abbastanza. */
function realIntake(k = today()) {
  const o = observedTDEE(k, 14) || observedTDEE(k, 21);
  return o ? o.intake : null;
}

/* ------------------------------------------- registro delle previsioni */
/** Deposita le previsioni di oggi, così potranno essere verificate a scadenza. */
function ledgerRecord(k = today()) {
  S.model ||= {}; S.model.prev ||= [];
  if (trendW(k) == null) return;
  let added = 0;
  /* La pagella giudica la previsione che la carta mostra: quella sul ritmo
     misurato, o su quello che mangi davvero. Registrava la previsione
     "seguendo il piano", cioe' un numero che nessuno vedeva piu' — e chi non
     segue il piano al grammo si ritrovava un motore bocciato per una
     previsione mai fatta. */
  const R = typeof ritmoPeso === 'function' ? ritmoPeso(k) : { ok: false };
  const ri = realIntake(k);
  for (const h of [7, 14]) {
    if (S.model.prev.some(p => p.fatta === k && p.h === h)) continue;
    const f = forecast(h, ri ?? D.target.kcal, k);
    if (!f) continue;
    if (R.ok) {
      f.peso = f.base + R.kgSett * h / 7;
      f.banda = 1.96 * Math.sqrt((R.se * h / 7) ** 2 + (f.rumore / Math.sqrt(7)) ** 2);
    }
    S.model.prev.push({ fatta: k, h, target: addDays(k, h),
      previsto: +f.peso.toFixed(2), banda: +f.banda.toFixed(2),
      tdee: Math.round(f.tdee) });
    added++;
  }
  if (S.model.prev.length > 80) S.model.prev = S.model.prev.slice(-80);
  if (added) save();
}

/** Verifica le previsioni scadute contro il dato reale: è la pagella del motore. */
function ledgerScore(k = today()) {
  const L = S.model?.prev || [], done = [];
  for (const p of L) {
    if (p.target > k) continue;
    const real = trendW(p.target);
    if (real == null) continue;
    p.reale = +real.toFixed(2);
    p.errore = +(real - p.previsto).toFixed(2);
    p.dentro = Math.abs(p.errore) <= p.banda;
    done.push(p);
  }
  const aperte = L.filter(p => p.target > k).length;
  if (!done.length) return { n: 0, aperte };
  const errs = done.map(p => p.errore);
  return { n: done.length, aperte, mae: avg(errs.map(Math.abs)), bias: avg(errs),
           colpiti: done.filter(p => p.dentro).length / done.length,
           ultime: done.slice(-6) };
}

/* --------------------------------------------- quello che registri spesso

   Con il piano spento il registro a mano e' l'unico modo di usare l'app, e si
   rifanno gli stessi cinque alimenti ogni giorno. Cercarli ogni volta e' il
   costo piu' alto e piu' stupido dell'intera applicazione.

   Si contano le voci gia' registrate e si ordinano per un misto di quante
   volte e quanto di recente: la sola frequenza terrebbe in cima per settimane
   una cosa mangiata tutti i giorni del mese scorso e mai piu'. */
function extraFrequenti(k = today(), quanti = 6) {
  const conti = new Map();
  for (const g of Object.keys(S.log)) {
    if (g > k) continue;
    const eta = Math.round((new Date(k) - new Date(g)) / 864e5);
    if (eta > 60) continue;
    // meta' peso ogni tre settimane: quello di ieri conta piu' di quello di un mese fa
    const peso = Math.pow(0.5, eta / 21);
    for (const e of (S.log[g].extra || [])) {
      if (!e.nome) continue;
      const c = conti.get(e.nome) || { ...e, n: 0, punti: 0, ultimo: g };
      c.n++; c.punti += peso;
      if (g > c.ultimo) { c.ultimo = g; Object.assign(c, e, { n: c.n, punti: c.punti, ultimo: g }); }
      conti.set(e.nome, c);
    }
  }
  return [...conti.values()].sort((x, y) => y.punti - x.punti).slice(0, quanti);
}

/** La stessa voce, registrata un'altra volta: senza foto, con cosa c'era dentro. */
function rifaiExtra({ nome, kcal, p, c, g, fibre, ricetta, ing }) {
  return { nome, kcal, p, c: c || 0, g: g || 0, fibre: fibre || 0,
           ...(ricetta ? { ricetta } : {}), ...(ing ? { ing } : {}) };
}

/* ------------------------------------------------------- giorni in pausa

   Vacanza, influenza, trasferta. Fino a ieri quella settimana entrava nella
   diagnosi e ti diceva che avevi sbagliato tutto — che e' vero e inutile
   insieme. Marcare una pausa NON cancella niente: i dati restano e si vedono
   ovunque, ma la revisione e i punteggi di costanza saltano quei giorni,
   perche' giudicare una settimana d'ospedale col metro di una normale non
   misura niente. */
function pause() { S.settings.pause ||= []; return S.settings.pause; }
function inPausa(k) {
  return pause().some(p => k >= p.dal && k <= (p.al || '9999'));
}
function pausaDi(k) {
  return pause().find(p => k >= p.dal && k <= (p.al || '9999')) || null;
}
/** Toglie dai giorni di una finestra quelli in pausa. */
function senzaPause(giorni) { return giorni.filter(g => !inPausa(g)); }

/* ------------------------------------------------- motore "cosa sbaglio" */
/**
 * Il pavimento dei grassi.
 *
 * Sotto una certa quota i grassi smettono di essere una voce del bilancio e
 * diventano un problema di funzionamento: sono il substrato degli ormoni
 * steroidei e il veicolo delle vitamine liposolubili, e un piano che li
 * schiaccia per far posto al resto si paga altrove. La letteratura mette il
 * minimo prudenziale fra 0,6 e 0,8 g per kg di peso: qui si usa 0,6, il bordo
 * basso, perche' e' una soglia d'allarme e non un obiettivo.
 *
 * Come tutte le costanti di letteratura di quest'app non e' una misura
 * sull'utente, e dove compare la UI lo dice.
 */
function pavimentoGrassi(k = today()) {
  const peso = (typeof weightMA === 'function' && weightMA(k))
    || D.profilo?.peso_iniziale_kg;
  return peso > 0 ? Math.round(peso * 0.6) : null;
}

/**
 * I registri scritti quando la chiave era la ricetta.
 *
 * Fino a ieri tutti gli strati del giorno erano indicizzati sul **codice
 * della ricetta**, e da oggi sull'**id del pasto**. Le giornate gia' scritte
 * vanno riportate, o dal giorno dell'aggiornamento tutto lo storico
 * risulterebbe con niente spuntato.
 *
 * La regola sui doppioni e' la parte che conta. Una ricetta che compariva in
 * due pasti dello stesso giorno aveva **una chiave sola condivisa**, ed e'
 * esattamente il difetto che si sta togliendo: ma quello che l'utente vedeva
 * — e che i totali di quel giorno hanno registrato — era che **erano spuntati
 * tutti e due**. Copiare il valore su ogni pasto che usava quella ricetta e'
 * quindi l'unica scelta che non cambia il passato: cosi' `consumed()` di ieri
 * fa lo stesso numero di ieri.
 *
 * I valori composti si duplicano **per copia** e non per riferimento:
 * altrimenti correggere le porzioni di uno dei due cambierebbe anche l'altro,
 * cioe' il bug tornerebbe dentro dalla porta della migrazione.
 */
function migraPastiPerSlot() {
  if (S.settings.slotId || !D?.settimana?.length) return;
  const strati = ['pasti', 'swap', 'porzioni', 'aggiunti', 'pastoSwap', 'fatti'];
  const copia = v => (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
  for (const [k, d] of Object.entries(S.log)) {
    const slots = D.settimana[dayIdx(k)]?.pasti || [];
    const ids = new Set(slots.map(x => x.id));
    for (const nome of strati) {
      const vecchio = d[nome];
      if (!vecchio || typeof vecchio !== 'object' || Array.isArray(vecchio)) continue;
      const nuovo = {};
      for (const [ch, val] of Object.entries(vecchio)) {
        if (ids.has(ch)) { nuovo[ch] = val; continue; }         // gia' un id
        const dove = slots.filter(x => codiceBaseRic(x.codice) === ch);
        if (!dove.length) { nuovo[ch] = val; continue; }        // non nel piano
        for (const x of dove) nuovo[x.id] = dove.length > 1 ? copia(val) : val;
      }
      d[nome] = nuovo;
    }
  }
  S.settings.slotId = 1;
  save();
}

function analyse(k = today()) {
  const F = [], T = D.target;
  const d7 = windowDays(k, 7), d14 = windowDays(k, 14);
  // i giorni con qualcosa dentro, non le scatole create scorrendo: con quelle
  // l'analisi poteva superare la soglia dei tre giorni senza un solo dato e
  // mettersi a giudicare il nulla
  const logged = d7.filter(x => giornoPieno(S.log[x])).length;

  if (logged < 3) {
    F.push(['warn', '!', 'Servono più dati',
      `Hai registrato ${logged} giorni sugli ultimi 7. L'analisi diventa affidabile da 7 giorni in su — prima di allora qualsiasi conclusione è rumore.`]);
    return F;
  }

  /* Senza un target non si giudica niente.
     Quasi tutte le regole qui sotto sono uno scarto dal target, e con
     `T.kcal` a zero la divisione da' Infinity: chi mangiava 1200 kcal con il
     target ancora vuoto si vedeva scrivere **"Mangi piu' del piano"**, che e'
     letteralmente falso ed e' la peggiore delle risposte possibili. Il target
     e' zero solo al primo avvio, finche' il profilo non c'e': e li' la cosa
     onesta da dire e' che manca il metro, non un verdetto. */
  if (!(T.kcal > 0)) {
    F.push(['warn', '!', 'Manca il target',
      'Senza calorie e macro da centrare non c\'e\' niente con cui confrontare '
      + 'quello che registri, e ogni giudizio sarebbe inventato. Si calcolano da '
      + 'soli appena metti peso, altezza ed eta\' in "Chi sei", e da li\' si '
      + 'scelgono in "Quanto mangiare".']);
    return F;
  }

  // --- calorie e proteine effettive (dai pasti spuntati)
  const cons = d7.map(x => S.log[x] ? consumed(x) : null).filter(Boolean)
                 .filter(m => m.kcal > 400);
  if (cons.length >= 3) {
    const ak = avg(cons.map(m => m.kcal)), ap = avg(cons.map(m => m.p));
    const af = avg(cons.map(m => m.fibre));
    const dk = (ak - T.kcal) / T.kcal;
    if (dk < -0.10) F.push(['bad', '↓', 'Mangi meno del piano',
      `Media ${nf(ak)} kcal contro un target di ${nf(T.kcal)} (${nf(dk * 100, 0)}%). In ricomposizione il deficit involontario è il modo più comune di non crescere: stai allenandoti senza il materiale per costruire.`]);
    else if (dk > 0.10) F.push(['warn', '↑', 'Mangi più del piano',
      `Media ${nf(ak)} kcal contro ${nf(T.kcal)}. Non è un dramma su una settimana, ma se continua vedrai salire la vita prima dei carichi.`]);
    if (ap < T.p * 0.9) F.push(['bad', 'P', 'Proteine sotto target',
      `Media ${nf(ap, 1)} g contro ${T.p} g. È la variabile che protegge la massa magra: prima di toccare qualsiasi altra cosa, sistema questa.`]);
    if (af && af < 25) F.push(['warn', 'F', 'Fibre basse',
      `Media ${nf(af, 1)} g. Il piano ne prevede ~${T.fibre}. Se stai saltando i legumi, stai anche perdendo ferro e sazietà.`]);

    /* Carboidrati e grassi non sono contorno degli altri due. Il carboidrato
       e' il carburante del lavoro pesante; il grasso ha un pavimento sotto il
       quale non e' piu' una questione di bilancio. Le calorie da sole non
       bastano a vederlo: si puo' centrare il totale ed essere fuori su tutti
       e due, uno in su e uno in giu'. */
    const ac = avg(cons.map(m => m.c)), ag = avg(cons.map(m => m.g));
    if (T.c && ac != null && ac < T.c * 0.85) F.push(['warn', 'C', 'Carboidrati sotto il target',
      `Media ${nf(ac)} g contro ${T.c} g. Sono il carburante delle serie pesanti e il modo piu' rapido di rimettere glicogeno: quando calano il primo segno non è sulla bilancia, è sulle ultime ripetizioni e sul recupero fra le serie.`]);
    else if (T.c && ac != null && ac > T.c * 1.2) F.push(['warn', 'C', 'Carboidrati sopra il target',
      `Media ${nf(ac)} g contro ${T.c} g. Di per sé non è un problema; guarda però se proteine o grassi sono scesi per fare posto, perché è lì che si perde qualcosa.`]);

    const pav = pavimentoGrassi(k);
    if (T.g && ag != null && pav && ag < pav) F.push(['bad', 'G', 'Grassi sotto il minimo',
      `Media ${nf(ag)} g, sotto i ${pav} g che corrispondono a 0,6 g per kg di peso. Sotto quella quota i grassi non sono più una voce del bilancio: sono il substrato degli ormoni steroidei e il veicolo delle vitamine liposolubili. È un valore di letteratura, non una misura su di te.`]);
    else if (T.g && ag != null && ag < T.g * 0.8) F.push(['warn', 'G', 'Grassi sotto il target',
      `Media ${nf(ag)} g contro ${T.g} g. Sei sopra il minimo, quindi non è urgente: è però la voce più facile da riportare in linea, perché bastano pochi grammi di frutta secca o di olio.`]);
    else if (T.g && ag != null && ag > T.g * 1.25) F.push(['warn', 'G', 'Grassi sopra il target',
      `Media ${nf(ag)} g contro ${T.g} g. Nove calorie al grammo contro quattro: senza accorgersene comprimono i carboidrati, e i carboidrati sono quelli che ti fanno finire l'allenamento.`]);
  }

  // --- peso: media mobile 7 giorni contro quella di 7 giorni prima
  const ma = weightMA(k), maPrev = weightMA(addDays(k, -7));
  const pesate = d14.filter(x => S.log[x]?.peso != null).length;
  if (ma && maPrev && pesate >= 8) {
    const rate = ma - maPrev;                        // kg / settimana
    const vita = measTrend('vita', k);
    const vTrend = vita ? (vita.delta > 1 ? 'su' : vita.delta < -1 ? 'giu' : 'stabile') : 'stabile';
    // i carichi non si dichiarano piu' a mano: si leggono dalle schede
    const ct = typeof caricoTrend === 'function' ? caricoTrend(k) : { stato: null };
    const car = ct.stato || S.settings.carichi || 'fermi';
    let hit = null;
    for (const r of D.regole_calorie) {
      const [lo, hi] = r.peso_kg_sett;
      if (rate >= lo && rate <= hi && r.vita === vTrend && r.carichi === car) { hit = r; break; }
    }
    const seg = `Media mobile ${nf(ma, 2)} kg (${rate >= 0 ? '+' : ''}${nf(rate, 2)} kg/sett), vita ${vTrend}, carichi ${car}.`;
    if (hit && hit.azione === 0)
      F.push(['ok', '✓', hit.esito, `${seg} È lo scenario che stavi cercando: non cambiare le calorie.`]);
    else if (hit)
      F.push(['warn', hit.azione > 0 ? '↑' : '↓', hit.esito,
        `${seg} La regola dice: ${hit.azione > 0 ? '+' : ''}${hit.azione} kcal/die. Aspetta di avere 3 settimane piene prima di applicarla.`]);
    else
      F.push(['ok', '=', 'Andamento nella norma', seg]);
  } else {
    F.push(['warn', '!', 'Pesate insufficienti',
      `${pesate} pesate negli ultimi 14 giorni. Servono almeno 8 per calcolare una media mobile che significhi qualcosa. Pesati al mattino, dopo il bagno, prima di bere.`]);
  }

  // --- idratazione, sonno, Coca Zero, passi
  const aq = avg(d7.map(x => S.log[x]?.acqua));
  if (aq != null && aq < 2) F.push(['warn', 'H', 'Bevi poco',
    `Media ${nf(aq, 1)} L al giorno contro un target di ${T.acqua_l} L. Con ${T.fibre} g di fibre l'acqua non è opzionale: fibre alte e acqua bassa significano gonfiore e stitichezza.`]);

  const sn = avg(d7.map(x => S.log[x]?.sonno));
  if (sn != null && sn < 6.5) F.push(['bad', 'Z', 'Dormi troppo poco',
    `Media ${nf(sn, 1)} ore. Il sonno insufficiente abbassa la sintesi proteica e alza la fame serale. Passare a 7 ore farebbe più della somma di tutti gli aggiustamenti sui macro.`]);

  const cz = avg(d7.map(x => S.log[x]?.coca));
  if (cz != null && cz >= 3) F.push(['warn', 'C', 'Molta Coca Zero',
    `Media ${nf(cz, 1)} lattine al giorno. Non è un problema calorico, è un problema di caffeina: l'emivita è 5–6 ore, quindi quella delle 18:00 è ancora in circolo a mezzanotte. Stop dopo le 16:00.`]);

  const ps = avg(d7.map(x => S.log[x]?.passi));
  if (ps != null && ps < 6000) F.push(['warn', 'S', 'Passi in calo',
    `Media ${nf(ps)} al giorno. Sei già molto sedentario: i passi sono la leva più indolore per alzare il dispendio senza toccare la dieta.`]);

  // --- aderenza e pasti fuori piano
  const ad = d7.map(x => S.log[x]?.aderenza).filter(Boolean);
  const ok = ad.filter(a => a === 'ok').length;
  if (ad.length >= 4 && ok / ad.length < 0.7) F.push(['warn', 'A', 'Aderenza bassa',
    `${ok} giorni pieni su ${ad.length}. Se succede spesso non è mancanza di disciplina: è il piano che non ti sta bene. Guarda i motivi che hai annotato e cambia i pasti che salti sempre.`]);

  // --- sintomi gastrointestinali -> indizio glutine
  const gi = d7.filter(x => S.log[x]?.gi).length;
  if (gi >= 2) F.push(['warn', 'G', 'Sintomi gastrointestinali ricorrenti',
    `${gi} giorni su 7. Straccetti Garden Gourmet e Fette Veg contengono glutine di frumento come primo ingrediente proteico. Provane una settimana senza e vedi se cambia qualcosa.`]);

  // --- B12
  const b12 = d7.some(x => S.log[x]?.integratori?.['B12 (cianocobalamina)']);
  if (!b12) F.push(['bad', 'B', 'B12 non registrata',
    `Nessuna assunzione negli ultimi 7 giorni. È l'unico integratore non negoziabile di una dieta vegana e la carenza è silenziosa per mesi.`]);

  // --- distribuzione proteica di oggi
  const dd = day(k), plan = { ...D.settimana[dayIdx(k)], pasti: slotsGiorno(k) };
  const main = plan.pasti.filter(s => ['Colazione', 'Pranzo', 'Cena'].includes(s.slot));
  // il pasto di oggi, non quello previsto: se lo hai cambiato conta il nuovo
  const low = main.filter(s => {
    if (!dd.pasti[chiaveP(s)]) return false;
    const m = typeof mealMGiorno === 'function' ? mealMGiorno(chiaveP(s), k)
      : pasto(s.codice)?.macro;
    return m && m.p < T.min_p_per_pasto;
  });
  if (low.length) F.push(['warn', 'L', 'Dose proteica bassa in un pasto',
    `Oggi ${low.length} pasto/i principali sotto i ${T.min_p_per_pasto} g. Da fonti vegetali sotto quella soglia la leucina non basta ad attivare la sintesi proteica: meglio ridistribuire che aggiungere alla fine della giornata.`]);

  if (!F.some(f => f[0] !== 'ok')) F.unshift(['ok', '✓', 'Niente da correggere',
    'Sugli ultimi 7 giorni non emergono scostamenti. Continua così e lascia lavorare il tempo.']);
  return F;
}

/* ---------------------------------------------------------- persistenza */
/**
 * Su iOS i dati di questa app vivono soltanto qui: niente server, niente
 * account, nessuna copia altrove. Sopravvivono alla chiusura e al riavvio del
 * telefono, ma NON a "Cancella dati siti web" e non alla rimozione dell'app
 * dalla schermata Home. Per questo l'export non e' un extra: e' la rete.
 */
async function persist() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();   // il browser puo' rifiutare
  } catch { return false; }
}

/** Giorni con qualcosa dentro davvero, non solo la struttura vuota. */
function loggedDays() {
  return Object.keys(S.log).filter(k => giornoPieno(S.log[k])).sort();
}

/** Giorni registrati dall'ultimo backup; 0 se non e' ancora il caso di insistere. */
function backupDue() {
  const days = loggedDays(); if (!days.length) return 0;
  const last = S.settings.backup;
  const nuovi = last ? days.filter(k => k > last).length : days.length;
  return nuovi >= 20 ? nuovi : 0;
}

/**
 * Il backup di TUTTI i profili, non solo di quello aperto.
 *
 * Prima si esportava JSON.stringify(S), cioe' il profilo attivo e basta: chi
 * ne aveva un secondo si portava a casa mezzo archivio senza accorgersene,
 * perche' il file sembrava completo. Ora il formato ha una busta con dentro
 * ogni profilo, e resta capace di rileggere i file vecchi — che sono
 * esattamente lo stato nudo, e vengono trattati come un profilo solo.
 */
function esportabile() {
  const P = profili();
  const stati = {};
  for (const x of P.lista) {
    const chiave = x.id === 'principale' ? KEY : KEY + ':' + x.id;
    // il profilo attivo si prende dalla memoria, non dal disco: potrebbe
    // esserci qualcosa non ancora salvato
    if (x.id === P.attivo) { stati[x.id] = S; continue; }
    try { stati[x.id] = JSON.parse(localStorage.getItem(chiave) || 'null'); } catch {}
  }
  return { formato: 2, app: 'dieta', quando: today(),
           profili: P, stati };
}

/** Cosa c'e' dentro un file, in una riga leggibile prima di sovrascrivere. */
function riassuntoBackup(o) {
  const righe = [];
  const conta = (nome, st) => {
    if (!st || !st.log) return;
    const gg = Object.keys(st.log).sort();
    const pesate = gg.filter(g => st.log[g]?.peso != null).length;
    const sedute = Object.keys(st.palestra?.sessioni || {}).length;
    righe.push({ nome, giorni: gg.length, da: gg[0], a: gg[gg.length - 1], pesate, sedute });
  };
  if (o.formato === 2) {
    // un backup troncato o scritto a mano puo' non avere l'elenco dei profili:
    // meglio zero righe — che l'anteprima sa gia' raccontare — di un errore
    // che lascia il foglio a meta'
    for (const p of (o.profili?.lista || [])) conta(p.nome, o.stati?.[p.id]);
  } else {
    conta('Profilo unico', o);
  }
  return righe;
}

function exportBackup() {
  const o = esportabile();
  const n = Object.keys(o.stati).length;
  download('breek-backup-' + today() + '.json', JSON.stringify(o, null, 1),
           'application/json');
  S.settings.backup = today(); save();
  return n;
}

/**
 * **Il passato smette di muoversi.**
 *
 * Due giornate registrate potevano ancora cambiare sotto le mani, e per due
 * ragioni diverse:
 *
 * 1. **le spunte senza copia congelata.** Il congelamento alla spunta e'
 *    arrivato dopo, e chi ha usato l'app prima ha giornate con `pasti[sid] =
 *    true` e nessun `fatti[sid]`: quelle leggono la ricetta **di adesso**, e
 *    correggere un ingrediente sposta i loro macro all'indietro. La ricetta di
 *    allora non esiste piu' da nessuna parte e inventarla sarebbe peggio —
 *    ma si puo' **smettere di muoverle**, fissandole com'erano l'ultima volta
 *    che l'app le ha calcolate. Non e' la storia vera, e' la fine della deriva;
 * 2. **il target.** Stessa cosa dall'altra parte del confronto: `dayTarget()`
 *    leggeva il piano di adesso, quindi cambiare la settimana riscriveva il
 *    metro di ogni giornata passata.
 *
 * Gira una volta all'avvio, dopo `fondiPiano()` — servono `D.pasti` e
 * `D.settimana` — e **non tocca oggi**: oggi non e' finito.
 */
function pinnaPassato() {
  const oggi = today();
  let tocco = false;
  for (const [k, d] of Object.entries(S.log)) {
    if (!d || k >= oggi) continue;
    for (const [sid, v] of Object.entries(d.pasti || {})) {
      if (!v) continue;
      const f = d.fatti?.[sid];
      if (f?.ingredienti?.length || f?.macro) continue;
      if (typeof congelaPasto === 'function') { congelaPasto(sid, k); tocco = true; }
    }
    if (!d.target && giornoPieno(d)) {
      const t = dayTargetVivo(k);
      if (t?.kcal > 0) { d.target = { ...t }; tocco = true; }
    }
    /* La fotografia dei pasti che quel giorno prevedeva. Senza, aggiungere
       uno spuntino al mercoledi' regalava un pasto saltato a ogni mercoledi'
       gia' registrato. Si tiene solo quello che serve a ricostruire il
       giorno: il posto, l'ora e la ricetta assegnata. */
    if (!d.slots && giornoPieno(d)) {
      const sl = (D.settimana?.[dayIdx(k)]?.pasti || [])
        .map(s => ({ id: s.id, slot: s.slot, ora: s.ora || '', codice: s.codice || null }));
      if (sl.length) { d.slots = sl; tocco = true; }
    }
    /* E il timbro sulle sedute di palestra gia' registrate: senza, smettendo
       di seguire una scheda le loro spunte passavano da verdi a oro. La
       ricostruzione usa il programma di adesso — l'unico che c'e' — e da li'
       in poi quel giorno non si muove piu'. Come per i pasti: non e' la
       storia vera, e' la fine della deriva. */
    const sg = S.palestra?.sessioni?.[k];
    if (sg && sg.serie?.length && sg.previsto === undefined
        && typeof schedaDelGiorno === 'function') {
      sg.previsto = sg.scheda || schedaDelGiorno(k) || '';
      tocco = true;
    }
  }
  if (tocco) save();
}

/** Promemoria in cima a Oggi, solo quando serve davvero. */
/** "30 ottobre", con l'anno solo se non e' quello in corso: una data si
    legge, e `2026-10-30` e' come la scrive un computer. */
/** "VENERDÌ" -> "Venerdì": il maiuscolo tutto pieno si legge come un grido. */
const capIniziale = s => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';

function dataEstesa(k) {
  const a = k.slice(0, 4);
  return `${+k.slice(8)} ${MESI_L[+k.slice(5, 7) - 1]}${a !== today().slice(0, 4) ? ' ' + a : ''}`;
}

function backupBanner(v) {
  const n = backupDue(); if (!n) return;
  const mai = !S.settings.backup;
  /* Una riga, come un avviso di iOS: era una carta con un paragrafo e un
     bottone largo quanto lo schermo, in cima a Oggi, sopra il conto del
     giorno. Il rischio si dice in mezza riga. */
  const c = el('div', 'card bk-r');
  const ic = el('span', 'ic');
  if (typeof icona === 'function') ic.append(icona('download', { size: 18 }));
  c.append(ic);
  c.append(el('div', 'body', `<b>${n} giorni ${mai ? 'senza backup' : 'dall\'ultimo backup'}</b>`
    + '<span>Svuotando Safari si perdono: fuori dal telefono non c\'e\' una copia.</span>'));
  const b = el('button', 'spu-go', 'Esporta');
  b.onclick = () => { exportBackup(); route(); toast('Backup scaricato'); };
  c.append(b);
  v.append(c);
}

/* ----------------------------------------------------- consiglio del giorno */
/**
 * Preferisce sempre un consiglio che nasce dai TUOI dati a uno generico: un
 * suggerimento che descrive la tua settimana viene letto, uno da bugiardino
 * no. I generici entrano solo quando non c'e' niente di specifico da dire, e
 * ruotano in modo deterministico sulla data: lo stesso giorno mostra lo stesso
 * consiglio, cosi' non cambia a ogni tocco.
 */
function consiglioDelGiorno(k = today()) {
  const T = D.target, d7 = windowDays(k, 7);
  const cons = d7.map(x => S.log[x] ? consumed(x) : null).filter(m => m && m.kcal > 400);
  const media = id => avg(d7.map(x => S.log[x]?.[id]));

  const mirati = [];
  const collo = lastMeas('collo');
  if (collo != null && (collo < 32 || collo > 48)) mirati.push({
    t: 'Rimisura il collo', c: `Con ${nf(collo, 1)} cm la stima del grasso resta bloccata:
    la formula si regge sulla differenza vita-collo e un valore fuori scala la rende inutile.
    E' la misura che sblocca meta' della scheda Corpo.` });

  if (cons.length >= 3) {
    const ap = avg(cons.map(m => m.p));
    if (ap < T.p * 0.9) mirati.push({
      t: 'Proteine sotto target', c: `Media ${nf(ap, 0)} g contro ${T.p}. In ricomposizione
      e' la variabile che protegge la massa magra mentre tutto il resto si muove:
      prima di toccare qualsiasi altra cosa, sistema questa.` });
    const af = avg(cons.map(m => m.fibre));
    if (af && af < T.fibre * 0.7) mirati.push({
      t: 'Fibre indietro', c: `Media ${nf(af, 0)} g contro ${T.fibre} previsti. Di solito
      significa che stai saltando i legumi, e con loro se ne vanno anche ferro e sazieta'.` });
  }
  const sn = media('sonno');
  if (sn != null && sn < 6.5) mirati.push({
    t: 'Dormi poco', c: `Media ${nf(sn, 1)} ore. Il sonno insufficiente alza la fame del
    giorno dopo e abbassa la sintesi proteica: sistemarlo sposta piu' della somma di
    tutti gli aggiustamenti sui macro.` });
  const aq = media('acqua');
  if (aq != null && aq < T.acqua_l * 0.75) mirati.push({
    t: 'Bevi poco per le fibre che mangi', c: `Media ${nf(aq, 1)} L contro ${T.acqua_l}.
    Con ${T.fibre} g di fibre l'acqua non e' un dettaglio: fibre alte e acqua bassa
    danno gonfiore, non regolarita'.` });

  const pesate = windowDays(k, 14).filter(x => S.log[x]?.peso != null).length;
  if (pesate < 6) mirati.push({
    t: 'Servono piu\' pesate', c: `${pesate} negli ultimi 14 giorni. Sotto le otto la media
    mobile non significa niente, e senza quella il motore di previsione resta fermo
    alla stima da formula.` });

  if (typeof statoMuscoli === 'function' && PD) {
    const st = statoMuscoli(k);
    const fermi = Object.values(st).filter(x => x.serie === 0 && x.forma > 0.15);
    if (fermi.length) mirati.push({
      t: 'Un gruppo e\' rimasto indietro', c: `Questa settimana non hai allenato
      ${fermi.slice(0, 3).map(x => x.nome.toLowerCase()).join(', ')}. Non e' un dramma su una
      settimana, ma la forma accumulata svanisce in circa sei settimane se non la ritocchi.` });
  }
  if (backupDue()) mirati.push({
    t: 'Fai un backup', c: 'Hai parecchi giorni registrati dall\'ultimo export. I dati stanno solo su questo telefono: senza un file salvato altrove, svuotare Safari significa ricominciare.' });

  if (mirati.length) {
    // ruota anche fra i mirati, cosi' non vedi sempre lo stesso
    const i = Math.abs(hashData(k)) % mirati.length;
    return { ...mirati[i], mirato: true, quanti: mirati.length };
  }
  const G = D.consigli || [];
  if (!G.length) return null;
  return { ...G[Math.abs(hashData(k)) % G.length], mirato: false };
}
/** Numero stabile ricavato dalla data: stesso giorno, stesso consiglio. */
function hashData(k) {
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0;
  return h;
}

function cardConsiglio(k) {
  const c = consiglioDelGiorno(k);
  if (!c) return null;
  const box = el('div', 'card advice' + (c.mirato ? ' mirato' : ''));
  box.append(el('div', 'eyebrow', c.mirato ? 'Dai tuoi dati' : 'Consiglio del giorno'));
  box.append(el('h3', 'advice-t', esc(c.t)));
  box.append(el('p', 'advice-c', esc(c.c.replace(/\s+/g, ' ').trim())));
  return box;
}

/* --------------------------------------------------------------- router */
const ROUTES = { oggi: viewOggi, diario: viewDiario, corpo: viewCorpo,
                 feed: viewFeed, profilo: viewProfilo, amici: viewAmici, privacy: viewPrivacy,
                 palestra: viewPalestra, andamento: viewAndamento,
                 spesa: viewSpesa, dispensa: viewDispensa,
                 prodotti: viewProdotti, foto: viewFoto,
                 piano: viewPiano, hyrox: viewHyrox, benvenuto: viewBenvenuto,
                 importa: viewImporta, salute: viewSalute,
                 previsioni: viewPrevisioni };
const TITLES = { oggi: 'Oggi', diario: 'Oggi', corpo: 'Corpo',
                 feed: 'Feed', profilo: 'Profilo', amici: 'Amici', privacy: 'Privacy',
                 palestra: 'Palestra', dati: 'Dati', analisi: 'Analisi',
                 andamento: 'Andamento',
                 spesa: 'Spesa', dispensa: 'Dispensa',
                 prodotti: 'Lista ingredienti', foto: 'Foto',
                 piano: 'Piano', hyrox: 'Road to HYROX', benvenuto: 'Benvenuto',
                 revisione: 'La settimana', importa: 'Importo da Salute',
                 salute: 'Dati dal telefono', previsioni: 'Dove stai andando' };

/* Le schermate dentro una voce della barra: il Diario e' la seconda vista di
   Oggi, e profilo, amici e privacy stanno dentro Feed. La voce resta accesa. */
const VOCE = { diario: 'oggi', profilo: 'feed', amici: 'feed', privacy: 'feed' };

/**
 * Vai a `hash`, **anche se e' la pagina che hai gia' davanti**.
 *
 * Scrivere in `location.hash` un indirizzo identico a quello di adesso non fa
 * scattare `hashchange`, quindi il router non ridisegna: il foglio si chiude e
 * sullo schermo resta esattamente quello che c'era. Da fuori sembra un bottone
 * rotto, ed e' il motivo per cui ogni navigazione passa da qui invece di
 * scrivere l'indirizzo per conto suo.
 */
function apri(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function route() {
  let name = (location.hash.replace('#/', '') || 'oggi').split('?')[0];
  // finche' non si e' scelto da cosa partire non si mostra il piano di nessuno
  if (typeof pianoScelto === 'function' && !pianoScelto()) name = 'benvenuto';
  /* #/dati, #/analisi e #/revisione erano tre schermate e ora sono tre viste
     di una: restano indirizzi validi — ci puntano i link dentro l'app e i
     segnalibri di chi ce li ha — e aprono Andamento sulla vista giusta. */
  if (typeof rottaAndamento === 'function') name = rottaAndamento(name);
  const fn = ROUTES[name] || viewOggi;
  $('#top-title').textContent = TITLES[name] || 'Oggi';
  /* Le icone si mettono una volta sola e poi restano: `route()` gira a ogni
     cambio di schermata, e ridisegnarle ogni volta sarebbe cinque SVG buttati
     via per niente. Il testo sta gia' nell'HTML — se `icone.js` non ci fosse,
     la barra resterebbe quella di prima invece di svuotarsi. */
  document.querySelectorAll('#tabbar a').forEach(a => {
    if (typeof icona === 'function' && !a.querySelector('svg'))
      a.prepend(icona(a.dataset.ic, { size: 23 }));
    a.toggleAttribute('aria-current', a.dataset.tab === (VOCE[name] || name));
  });
  const v = $('#view'); v.innerHTML = '';
  if (name === 'oggi') backupBanner(v);
  if (name === 'feed' || VOCE[name] === 'feed') demoRiga(v);
  fn(v); window.scrollTo(0, 0);
  // la nuvoletta vive fuori da #view: qui si controlla solo se deve esserci
  if (typeof montaAssistente === 'function') montaAssistente();
}

/* ---------------------------------------------------------- vista OGGI */
let viewDate = today();

/**
 * Pasti o Diario: la stessa giornata, due viste. Il Diario era una voce della
 * barra e girava gia' sullo stesso giorno di Oggi.
 */
function segGiorno(ora) {
  const g = el('div', 'seg');
  g.style.marginTop = '12px';
  g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Vista della giornata');
  for (const [id, n] of [['oggi', usaPiano() ? 'Pasti' : 'Cibo'], ['diario', 'Diario']]) {
    const b = el('button', null, n);
    b.setAttribute('aria-pressed', String(id === ora));
    // il diario di domani non esiste: si torna a oggi
    b.onclick = () => { if (id === 'diario' && viewDate > today()) viewDate = today(); apri('#/' + id); };
    g.append(b);
  }
  return g;
}

/* Quanto in la' si puo' guardare.
   Sette giorni, non perche' sia prudente ma perche' oltre non c'e' niente di
   nuovo: il piano e' settimanale e l'ottavo giorno e' identico al primo. */
const OGGI_AVANTI = 7;

function viewOggi(v) {
  /* Gli slot del GIORNO, non quelli del piano di adesso: una cena
     riassegnata la settimana dopo non deve far sparire dalla scheda un pasto
     che avevi spuntato. `slotsGiorno()` li unisce. */
  const k = viewDate, d = day(k);
  const plan = { ...D.settimana[dayIdx(k)], pasti: slotsGiorno(k) };
  /* In avanti si puo' andare, ma solo a leggere.
     Guardare cosa si mangia domani e' una domanda legittima — il piano
     esiste anche per quello — mentre spuntare un pasto che non e' ancora
     stato mangiato non lo e': quella giornata arriverebbe con le caselle
     gia' segnate, e il registro direbbe una cosa che non e' successa. */
  const futuro = k > today();

  // selettore giorno
  const nav = el('div', 'card flat');
  nav.append(el('div', 'eyebrow', esc(plan.attivita)));
  const r = el('div', 'row between');
  r.append(el('button', 'btn sm', '‹'),
           el('div', 'grow', `<strong style="font-family:var(--serif);font-size:19px">${esc(capIniziale(plan.giorno))}</strong>
             <div class="muted" style="font-size:12.5px">${dataEstesa(k)}${k === today() ? ' · oggi' : ''}</div>`),
           el('button', 'btn sm', '›'));
  r.children[0].onclick = () => { viewDate = addDays(viewDate, -1); route(); };
  r.children[2].onclick = () => {
    if (viewDate >= addDays(today(), OGGI_AVANTI)) {
      toast('Il piano si ripete: oltre una settimana rivedresti questi giorni');
      return;
    }
    viewDate = addDays(viewDate, 1); route();
  };
  r.children[1].style.textAlign = 'center';
  r.children[1].style.cursor = 'pointer';
  if (typeof sheetGiorno === 'function') r.children[1].onclick = () => sheetGiorno(k);
  if (futuro) {
    const q = Math.round((new Date(k) - new Date(today())) / 864e5);
    const av = el('div', 'card flat futuro');
    av.append(el('div', 'row between',
      `<div><div class="eyebrow">Non e' ancora arrivato</div>
         <div class="muted">${q === 1 ? 'Domani' : 'Fra ' + q + ' giorni'}: questo e'
         il piano, non un registro. Le spunte e le sostituzioni si fanno il
         giorno stesso — segnarle adesso scriverebbe qualcosa che non e'
         successo.</div></div>`));
    const t = el('button', 'btn wide');
    t.style.marginTop = '10px';
    t.textContent = 'Torna a oggi';
    t.onclick = () => { viewDate = today(); route(); };
    av.append(t);
    v.append(av);
  }
  nav.append(r, segGiorno('oggi')); v.append(nav);


  /* ------------------------------------------------- il conto del giorno
   *
   * Erano quattro barre in fila — kcal, proteine, carboidrati, grassi — e le
   * calorie erano una colonna come le altre. Ma delle cinque non sono una
   * come le altre: sono **la domanda**, e le altre sono come e' fatta la
   * risposta. Una barra alta quattro pixel larga un quarto di schermo per il
   * numero che si viene a guardare dieci volte al giorno e' il posto
   * sbagliato.
   *
   * Adesso le calorie sono un anello, con dentro quello che resta, e ai lati
   * i due fatti che lo spiegano: quanto e' entrato e quanto e' stato bruciato.
   *
   * **E "bruciate" NON entra nel conto.** E' la riga su cui quasi tutte le
   * app sbagliano — MyFitnessPal calcola `restano = target − mangiato +
   * bruciato` — e qui e' vietato da sempre: il dispendio che il filtro di
   * Kalman misura nasce dal bilancio fra quanto mangi e come cambia il peso,
   * quindi contiene gia' tutto il movimento, allenamenti compresi. Sommarlo
   * di nuovo sarebbe contarlo due volte. Sta li' perche' e' un dato vero —
   * quanto lavoro hai fatto oggi — e la nota sotto dice a cosa serve e a cosa
   * no, invece di lasciarlo intendere.
   *
   * Liberata la colonna delle calorie, le fibre tornano: erano state tolte
   * perche' erano la quinta di cinque e stringevano le altre quattro su un
   * telefono, e non perche' non contassero — hanno un target vero (38 g) e
   * una rampa apposta.
   */
  const cons = consumed(k), tgt = dayTarget(k);
  /* La carta si tocca e apre il dettaglio della giornata. E' la stessa cosa
     che fa gia' la data in testa, ma qui e' dove si guarda: chi vuole sapere
     di piu' sul conto che ha davanti tocca il conto, non risale a cercare
     un'altra porta. Un `<button>` e non un `div` con `onclick`, o la tastiera
     e VoiceOver non ci arrivano — e allora gli serve anche il reset dello
     stile, o al buio prende il fondo chiaro di sistema. */
  const box = el('button', 'card sum-card');
  if (typeof sheetGiorno === 'function') box.onclick = () => sheetGiorno(k);
  const go = el('span', 'sum-go', '&rsaquo;');
  go.setAttribute('aria-hidden', 'true');
  box.append(go);
  /* Senza un target non si dice niente: e' la regola gia' scritta per
     `analyse()`, che con `D.target.kcal` a zero divideva per zero e scriveva
     "Mangi piu' del piano" a chi ne aveva mangiate 1200. Qui sarebbe uscito
     un anello vuoto con dentro "0 restano di 0" — un numero inventato al
     posto di un metro che manca. L'anello resta, con dentro quello che c'e'
     davvero: quanto e' entrato. */
  const senzaMetro = !(tgt.kcal > 0);
  const rest = tgt.kcal - cons.kcal;
  const quota = senzaMetro ? 0 : cons.kcal / tgt.kcal;
  const clsK = quota > 1.15 ? 'way' : quota > 1.02 ? 'over' : '';
  const bruc = typeof kcalAllenamento === 'function'
    ? Math.round(kcalAllenamento(k).tot || 0) : 0;

  const sum = el('div', 'sum');
  sum.append(el('div', 'sum-c',
    `<div class="k">Mangiato</div><div class="v js-mang">${nf(Math.round(cons.kcal))}</div>
     <div class="u">kcal</div>`));

  const ring = el('div', 'sum-r');
  ring.innerHTML = `<svg viewBox="0 0 132 132" aria-hidden="true">
      <circle class="tr" cx="66" cy="66" r="57" fill="none" stroke-width="13"></circle>
      <circle class="ar ${clsK}" cx="66" cy="66" r="57" fill="none"
        stroke-width="13" stroke-linecap="round"></circle>
    </svg>
    <div class="mid">${senzaMetro
      ? `<div class="n">${nf(Math.round(cons.kcal))}</div>
         <div class="u">kcal</div><div class="t">senza target</div>`
      : `<div class="n ${clsK}">${nf(Math.abs(Math.round(rest)))}</div>
         <div class="u">${rest >= 0 ? 'restano' : 'oltre'}</div>
         <div class="t">di ${nf(Math.round(tgt.kcal))}</div>`}
    </div>`;
  /* L'anello si disegna gia' pieno al valore giusto: se l'IntersectionObserver
     non scatta — scheda in secondo piano, elemento fuori vista — la pagina
     deve essere comunque leggibile. L'animazione riparte da capo e ci
     riarriva. */
  const arco = ring.querySelector('.ar');
  if (typeof anelloFermo === 'function') anelloFermo(arco, Math.min(quota, 1));
  sum.append(ring);

  /* "non si sommano" non e' una didascalia che si puo' togliere: e' la riga
     su cui quasi tutte le app sbagliano, ed e' la sola cosa che distingue
     questo numero da un credito da spendere. Erano tre righe di spiegazione
     sotto l'anello — troppe per una carta che si legge in un secondo — e
     adesso sono due parole attaccate al numero, dove il numero si guarda. */
  sum.append(el('div', 'sum-c' + (bruc ? '' : ' spenta'),
    `<div class="k">Bruciate</div><div class="v">${nf(bruc)}</div>
     <div class="u">kcal${bruc ? ', non si sommano' : ''}</div>`));
  box.append(sum);

  if (typeof osserva === 'function') osserva(ring, () => {
    if (typeof riempiAnello === 'function') riempiAnello(arco, Math.min(quota, 1));
    contaSu(ring.querySelector('.n'),
      senzaMetro ? Math.round(cons.kcal) : Math.abs(Math.round(rest)), { dec: 0, dur: 800 });
    contaSu(sum.querySelector('.js-mang'), Math.round(cons.kcal), { dec: 0, dur: 800 });
  });

  /* Tre barre, non quattro. Le fibre hanno un target vero e una rampa
     apposta, ma non sono una cosa che si guarda dieci volte al giorno come
     gli altri tre: la loro riga sta nel dettaglio della giornata, che adesso
     si apre toccando questa carta. Quattro colonne su un telefono stringono
     le tre che si guardano davvero. */
  const g = el('div', 'macros');
  for (const [id, lab, dec] of [['p', 'Proteine', 0], ['c', 'Carboidrati', 0],
                                ['g', 'Grassi', 0]]) {
    const pc = tgt[id] ? cons[id] / tgt[id] : 0;
    const cls = pc > 1.15 ? 'way' : pc > 1.02 ? 'over' : '';
    const mb = el('div', 'macro',
      `<div class="lab">${lab}</div><div class="val">${nf(cons[id], dec)}</div>
       <div class="of">/ ${nf(tgt[id], dec)} g</div>
       <div class="bar"><i class="${cls}" style="width:${Math.min(pc * 100, 100)}%"></i></div>`);
    g.append(mb);
    // la barra cresce da sinistra con scaleX: animare width farebbe ricalcolare
    // il layout a ogni fotogramma, e la larghezza e' gia' quella giusta
    if (typeof osserva === 'function') osserva(mb, () => {
      if (!motionOk()) return;
      const i = mb.querySelector('.bar i');
      i.style.transformOrigin = 'left center';
      i.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }],
        { duration: 620, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
      contaSu(mb.querySelector('.val'), cons[id], { dec, dur: 700 });
    });
  }
  box.append(g);

  /* Sotto le barre non c'e' nessuna riga che descrive quello che si vede
     gia': l'anello dice quante calorie restano e le tre barre dicono di cosa
     sono fatte, e riscriverlo in italiano non aggiunge un dato. Restano le
     due frasi che dicono qualcosa che i numeri non dicono — che manca il
     metro, e che oltre il target non si compensa il giorno dopo. */
  const frase = senzaMetro
    ? 'Manca il metro: finche\' non c\'e\' un target giornaliero non si puo\' dire '
      + 'se una giornata e\' dentro o fuori. Si mette in Piano, passo "Quanto mangiare".'
    : rest >= 0 ? ''
    : `Sei a <strong>${nf(-rest)} kcal</strong> oltre il totale del giorno. Non compensare domani: conta la media della settimana.`;
  if (frase) {
    box.append(el('div', 'muted', frase));
    box.lastChild.style.marginTop = '10px';
  }
  v.append(box);

  /* **Prima il conto, poi gli spunti.** Il conto del giorno — il motivo per
     cui si apre l'app — era la quarta carta, sotto il consiglio del giorno e
     la sfida, grandi mezzo schermo l'una. Adesso viene subito dopo il giorno;
     sotto ci sono gli avvisi del momento e "Oggi, per il tuo obiettivo", che
     prende il posto del consiglio: dice cosa fare oggi, con un tocco, invece
     di una frase che ruota sulla data. La sfida scende in fondo. */
  if (k === today()) {
    if (typeof cardPesataAnomala === 'function') {
      const ca = cardPesataAnomala(k); if (ca) v.append(ca);
    }
    if (typeof revisionePronta === 'function' && revisionePronta(k)) {
      const inv = el('button', 'card rev-invito');
      inv.innerHTML = `<span class="eyebrow">La settimana e' chiusa</span>
        <span class="t">Guarda com'e' andata</span>
        <span class="d">Il confronto con la settimana prima, cosa non ha funzionato e la sola cosa da cambiare.</span>
        <span class="g">Apri la revisione &rsaquo;</span>`;
      inv.onclick = () => { apri('#/revisione'); };
      v.append(inv);
      if (typeof pulsa === 'function') setTimeout(() => pulsa(inv), 250);
    }
    if (typeof cardSpunti === 'function') v.append(cardSpunti(k));
    else { const cc = cardConsiglio(k); if (cc) v.append(cc); }
  }

  // pasti — solo se il piano e' acceso
  if (!usaPiano()) {
    v.append(cardGiornoLibero(k, d));
    return;
  }
  if (!plan.pasti.some(s => pasto(s.codice))) {
    const av = el('div', 'card flat');
    av.append(el('div', 'eyebrow', 'Giornata da comporre'));
    /* Su un giorno passato mandare al piano e' un consiglio sbagliato: la
       struttura di quel giorno e' gia' congelata, e assegnare le ricette nel
       piano non lo tocchera'. Quello che si puo' ancora fare e' scrivere qui
       cosa e' stato mangiato, un pasto alla volta. */
    av.append(el('div', 'muted', k < today()
      ? 'Questo giorno e\' passato senza nessuna ricetta assegnata. Tocca un '
        + 'pasto qui sotto per scrivere cosa hai mangiato: vale per questo '
        + 'giorno e basta. Cambiare il piano adesso non lo tocca piu\'.'
      : 'A questo giorno non e ancora assegnata nessuna ricetta. Vai in Piano, passo "Quando li mangi", e scegli cosa mettere in ogni slot.'));
    /* E il bottone sparisce: su un giorno chiuso porterebbe a fare un lavoro
       che quel giorno non vedra' mai. La strada per il piano resta dentro il
       foglio del pasto, dove pero' e' scritto anche che i giorni passati non
       si muovono. */
    if (k >= today()) {
      const b = el('button', 'btn wide pri', 'Apri il piano');
      b.style.marginTop = '10px';
      b.onclick = () => { if (typeof pianoTab !== 'undefined') pianoTab = 'settimana';
        apri('#/piano'); };
      av.append(b);
    }
    v.append(av);
  }
  /* I pasti in una lista raggruppata, come le liste di iOS: erano cinque
     carte separate con sotto ognuna la riga "4 ingredienti · apri e
     modifica" — il nome del pasto si apriva gia' con un tocco e aveva la sua
     freccia, quindi quella riga allungava la pagina senza dire niente. */
  const listaPasti = el('div', 'meal-gruppo');
  for (const s of plan.pasti) {
    // il pasto che c'e' oggi: se lo hai cambiato, si vede quello
    const eff = typeof pastoDelGiorno === 'function'
      ? pastoDelGiorno(chiaveP(s), k) : s.codice;
    /* Il nome viene dalla copia congelata quando c'e': riassegnando lo slot,
       una giornata gia' spuntata si vedeva cambiare il nome del pasto sotto —
       e con lo slot svuotato scriveva perfino "Da assegnare" su un pasto che
       era stato mangiato. */
    const p = (typeof ricettaGiorno === 'function' ? ricettaGiorno(chiaveP(s), k) : null)
      || pasto(eff);
    const done = !!d.pasti[chiaveP(s)];
    // slot senza pasto: con il piano vuoto e' la norma, non un errore
    if (!p) {
      const vuoto = el('button', 'meal vuoto');
      vuoto.innerHTML = `<div class="meal-h"><div class="grow">
        <div class="meal-slot">${esc(s.slot)}${s.ora ? ' · ' + esc(s.ora) : ''}</div>
        <div class="meal-name">Da assegnare</div></div></div>`;
      /* Su un giorno che non e' ancora arrivato non si scrive niente — in
         avanti si legge — e li' l'unica strada e' il piano. */
      vuoto.onclick = () => {
        if (!futuro && typeof sheetSlotVuoto === 'function')
          return sheetSlotVuoto(k, chiaveP(s));
        if (typeof pianoTab !== 'undefined') pianoTab = 'settimana';
        apri('#/piano');
      };
      listaPasti.append(vuoto);
      continue;
    }
    const m = el('div', 'meal' + (done ? ' done' : ''));
    const h = el('div', 'meal-h');
    const tick = el('button', 'tick', '✓');
    // l'icona del momento della giornata: un pasto lo si riconosce dall'ora
    // prima che dal nome, e una lista di cinque righe uguali si legge peggio
    if (typeof slotBadge === 'function') h.append(slotBadge(s.slot, s.ora));
    if (futuro) { tick.disabled = true; tick.title = 'Il giorno non e\' ancora arrivato'; }
    else tick.onclick = () => {
      // il rimbalzo conferma il tocco prima che la pagina si ridisegni: senza,
      // su un telefono lento sembra che non sia successo niente
      if (!done && typeof pulsa === 'function') pulsa(tick, { scala: 1.35, dur: 320 });
      /* Qui la riga smette di essere "quello che dovrei mangiare" e diventa
         "quello che ho mangiato": la ricetta si congela com'e' adesso, e da
         quel momento correggerla nel piano non tocca piu' questa giornata.
         Togliendo la spunta il fatto non c'e' piu', e la copia se ne va con
         lui — rimettendola si ricongela sulla versione di quel momento. */
      if (!done) { if (typeof congelaPasto === 'function') congelaPasto(chiaveP(s), k); }
      else if (typeof scongelaPasto === 'function') scongelaPasto(chiaveP(s), k);
      /* Togliendo la spunta la chiave si **cancella**, non si mette a `false`.
         Sembra la stessa cosa e non lo e': mezza app conta i pasti di una
         giornata con `Object.keys(d.pasti).length`, e una chiave a `false` la
         fa risultare come un pasto registrato. Misurato: spuntando un pasto e
         togliendolo la giornata restava "registrata", entrava nel punteggio di
         nutrizione della costanza e nel conteggio del resoconto — mentre
         `consumed()` diceva giustamente zero. Un giorno che risulta pieno e
         vuoto nello stesso momento. */
      if (done) delete d.pasti[chiaveP(s)];
      else d.pasti[chiaveP(s)] = true;
      save();
      setTimeout(route, done ? 0 : 130);
    };
    // toccare il nome del pasto apre le porzioni DI QUEL GIORNO: il piano dice
    // 50 g di salsa, ma se oggi ne hai usati 100 il conto deve seguire te
    /* Cosa e' cambiato rispetto al piano, in una parola e un numero.
       Gli ingredienti non stanno piu' in questa lista — cinque righe per
       pasto facevano di Oggi un elenco della spesa lungo due schermate, e
       quasi sempre non si stava cercando niente li' dentro. Si aprono
       toccando il pasto, che e' anche il posto in cui si modificano. */
    const mgOggi = typeof mealMGiorno === 'function' ? mealMGiorno(chiaveP(s), k) : p.macro;
    /* Il metro: con una sostituzione il piano, altrimenti la ricetta di
       allora. Vedi `ricettaMetro()`. */
    const metro = eff !== s.codice ? pasto(s.codice)
      : (typeof ricettaMetro === 'function' ? ricettaMetro(chiaveP(s), k) : pasto(s.codice));
    const mgPiano = metro ? macroRicetta(metro) : null;
    const dk = mgPiano ? Math.round((mgOggi.kcal || 0) - (mgPiano.kcal || 0)) : 0;
    const toccato = eff !== s.codice
      || (typeof porzioniCambiate === 'function' && porzioniCambiate(chiaveP(s), k))
      || !!(d.swap?.[chiaveP(s)] && Object.keys(d.swap[chiaveP(s)]).length)
      || !!(d.aggiunti?.[chiaveP(s)] || []).length;
    /* "Al posto di" presuppone che ci fosse qualcosa: su uno slot che il
       piano lasciava vuoto non c'e' niente al cui posto stare, e la riga
       usciva con `al posto di null`. Li' il pasto non sostituisce, si
       **aggiunge** — ed e' anche l'unica parola che dice la verita' su un
       giorno passato in cui il piano non prevedeva niente. */
    const tag = eff !== s.codice
      ? (s.codice ? 'al posto di ' + (pasto(s.codice)?.nome || s.codice) : 'aggiunto')
      : toccato ? 'modificato' : '';
    const testa = el('div', 'grow tap',
      `<div class="meal-slot">${esc(s.slot)}${s.ora ? ' · ' + esc(s.ora) : ''}</div>
       <div class="meal-name">${esc(p.nome)}${tag
         ? ` <em class="mod-tag">${esc(tag)}${
             toccato && Math.abs(dk) >= 1 ? ` ${dk > 0 ? '+' : '−'}${nf(Math.abs(dk))} kcal` : ''}</em>`
         : ''}</div>`);
    if (!futuro && typeof sheetPorzioni === 'function' && p.ingredienti)
      testa.onclick = () => sheetPorzioni(k, chiaveP(s));
    h.append(tick, testa,
      el('div', 'meal-kcal', (() => {
        // prima c'erano solo calorie e proteine, e per sapere quanti
        // carboidrati aveva un pasto bisognava aprirlo e sommare a mano
        const mg = typeof mealMGiorno === 'function' ? mealMGiorno(chiaveP(s), k) : p.macro;
        return `<b>${nf(mg.kcal)}</b> kcal<span class="mm">${macroRiga(mg)}</span>`;
      })()));
    m.append(h);
    listaPasti.append(m);
  }
  if (listaPasti.children.length) v.append(listaPasti);

  // fuori piano: su un giorno che deve ancora arrivare non c'e' niente da
  // aggiungere, e il bottone chiederebbe di registrare una cena di giovedi'
  if (!futuro) v.append(listaExtra(k, d, true));
  // il rango e la sfida in fondo: sono un gioco, non la ragione per cui si apre la giornata
  if (k === today() && typeof rigaRango === 'function') v.append(rigaRango(k));
  if (k === today() && typeof cardSfida === 'function') {
    const cs = cardSfida(k); if (cs) v.append(cs);
  }
}

/**
 * Il blocco per registrare qualcosa, in fondo a Oggi.
 *
 * Era una carta a se' in cima, ed era due errori insieme. Il primo: due
 * carte che chiedono la stessa cosa — "aggiungi in fretta" sopra e "fuori
 * piano" sotto — sono un doppione, e in questo file c'e' scritto da tempo
 * che due elenchi che si somigliano sono peggio di uno lungo. Il secondo:
 * un bottone verde pieno largo quanto lo schermo, in mezzo alla pagina, si
 * prende un'attenzione che non merita — la scheda Oggi serve a leggere come
 * sta andando, non a gridare "aggiungi".
 *
 * Adesso e' uno solo, in coda, e ha la forma delle altre liste dell'app:
 * righe con l'icona a sinistra e il chevron a destra, come i prodotti e le
 * schede. La gerarchia e' quella vera — prima quello che hai gia'
 * registrato, poi le due strade per aggiungerne dell'altro.
 */
function cardExtraEAggiungi(k, d, conPiano) {
  const c = el('div', 'card');
  c.append(el('h2', 'sec', conPiano ? 'Fuori piano' : 'Cosa hai mangiato'));
  c.lastChild.style.marginTop = conPiano ? '' : '0';
  c.append(el('p', 'muted', conPiano
    ? 'Registralo e basta. Non serve compensare: il bilancio è settimanale.'
    : 'Aggiungi quello che mangi durante la giornata: cercando un alimento i macro li calcola lui, tutti e cinque.'));

  /* --- quello che c'e' gia' --- */
  for (const [i, e] of d.extra.entries()) {
    const row = el('div', 'ex-r');
    /* La miniatura di un piatto fotografato. Si appende **dopo**, quando il
       blob arriva da IndexedDB: la riga si disegna sincrona e aspettare
       l'immagine vorrebbe dire far comparire tutta la giornata in ritardo
       per una foto. Se la foto non c'e' piu', resta la riga. */
    if (e.foto && typeof fotoDi === 'function') {
      const ph = el('img', 'ex-foto');
      ph.alt = ''; ph.decoding = 'async';
      row.append(ph);
      fotoDi(e.foto).then(f => {
        if (!f?.blob || !ph.isConnected) return;
        const u = URL.createObjectURL(f.blob);
        ph.src = u;
        if (typeof fotoUrls !== 'undefined') fotoUrls.push(u);
      }).catch(() => ph.remove());
    }
    row.innerHTML += `<span class="grow"><span class="n">${esc(e.nome)}`
      + (e.stimato ? '<i class="ex-st">stimato</i>' : '') + `</span>`
      + `<span class="mm">${macroRiga(e)}</span></span>`
      + `<span class="kc">${nf(e.kcal)}<em>kcal</em></span>`;
    const del = el('button', 'ico-b');
    del.title = 'Togli';
    del.setAttribute('aria-label', 'Togli ' + e.nome);
    if (typeof icona === 'function') del.append(icona('trash', { size: 16 }));
    else del.textContent = '×';
    del.onclick = () => { d.extra.splice(i, 1); save(); route(); };
    row.append(del);
    c.append(row);
  }
  if (!d.extra.length) c.append(el('p', 'hint', conPiano
    ? 'Niente fuori piano oggi.' : 'Ancora niente registrato oggi.'));

  /* --- le due strade per aggiungere --- */
  const az = el('div', 'ex-az');

  const b1 = el('button', 'ex-b');
  b1.innerHTML = '<span class="ic"></span>'
    + '<span class="grow"><span class="n">Aggiungi un alimento</span>'
    + '<span class="d">cerchi, scegli quanto e dove finisce</span></span>'
    + '<span class="go">&rsaquo;</span>';
  if (typeof icona === 'function')
    b1.querySelector('.ic').append(icona('plus', { size: 18 }));
  b1.onclick = () => sheetAggiungiAlPasto(k, null);
  az.append(b1);

  /* Una ricetta intera: il panino mangiato fuori non e' un alimento, e
     metterlo ingrediente per ingrediente erano sei giri dello stesso foglio.
     Compare solo se di ricette ce n'e' almeno una. */
  if (Object.keys(D.pasti || {}).length && typeof sheetAggiungiRicetta === 'function') {
    const br = el('button', 'ex-b');
    br.innerHTML = '<span class="ic"></span>'
      + '<span class="grow"><span class="n">Aggiungi una ricetta</span>'
      + '<span class="d">una delle tue, intera o in porzione</span></span>'
      + '<span class="go">&rsaquo;</span>';
    if (typeof icona === 'function')
      br.querySelector('.ic').append(icona('cappello', { size: 18 }));
    br.onclick = () => sheetAggiungiRicetta(k);
    az.append(br);
  }

  /* La foto sta **prima** di "scrivi i valori a mano", e non e' gusto: e' la
     strada piu' corta fra "ho il piatto davanti" e "e' registrato". Compare
     solo con l'assistente acceso, perche' senza di lui non c'e' nessuno che
     guardi la foto — e un bottone che porta a un vicolo cieco e' peggio di un
     bottone che non c'e'. */
  if (typeof aiAcceso === 'function' && aiAcceso()
      && typeof sheetPastoFoto === 'function') {
    const bf = el('button', 'ex-b ex-foto-b');
    bf.innerHTML = '<span class="ic"></span>'
      + '<span class="grow"><span class="n">Fotografa il piatto</span>'
      + '<span class="d">l\'assistente riconosce gli alimenti e stima i grammi</span></span>'
      + '<span class="go">&rsaquo;</span>';
    if (typeof assIcona === 'function')
      bf.querySelector('.ic').append(assIcona('scatto'));
    bf.onclick = () => sheetPastoFoto(k);
    az.append(bf);
  }

  const b2 = el('button', 'ex-b');
  b2.innerHTML = '<span class="ic"></span>'
    + '<span class="grow"><span class="n">Scrivi i valori a mano</span>'
    + '<span class="d">quando l\'alimento non c\'e\': calorie e macro li metti tu</span></span>'
    + '<span class="go">&rsaquo;</span>';
  if (typeof icona === 'function')
    b2.querySelector('.ic').append(icona('utensils', { size: 18 }));
  b2.onclick = () => sheetExtra(k);
  az.append(b2);

  /* La terza strada e' l'unica che non registra niente: porta all'elenco.
     E' il posto giusto in cui metterla — chi cerca un alimento e non lo
     trova sta guardando proprio qui, e finora l'unica via era il menu del
     profilo, cioe' due tocchi in un posto che con la giornata non c'entra. */
  const b3 = el('button', 'ex-b');
  b3.innerHTML = '<span class="ic quieto"></span>'
    + '<span class="grow"><span class="n">Lista ingredienti</span>'
    + '<span class="d">aggiungi un alimento che non c\'e\', o correggi i suoi valori</span></span>'
    + '<span class="go">&rsaquo;</span>';
  if (typeof icona === 'function')
    b3.querySelector('.ic').append(icona('list', { size: 18 }));
  b3.onclick = () => { apri('#/prodotti'); };
  az.append(b3);
  c.append(az);

  /* --- e in fondo quello che registri sempre: un tocco e basta ---
     `extraFrequenti()` c'era gia' e lo usava solo il foglio del fuori piano,
     cioe' l'ultimo posto in cui si arriva. Qui e' a un tocco. */
  const freq = typeof extraFrequenti === 'function' ? extraFrequenti(k, 5) : [];
  if (freq.length) {
    c.append(el('div', 'eyebrow ex-e', 'Di solito registri'));
    const chips = el('div', 'chips ex-chips');
    for (const f of freq) {
      const b = el('button', 'chip');
      b.innerHTML = `<span class="n">${esc(f.nome)}</span>`
        + `<span class="k">${nf(f.kcal)} kcal</span>`;
      b.onclick = () => {
        day(k).extra.push(rifaiExtra(f));
        save(); route(); toast(f.nome + ' registrato');
      };
      chips.append(b);
    }
    c.append(chips);
  }
  return c;
}

/**
 * L'elenco di quello che hai mangiato scrivendolo a mano.
 * Con il piano acceso e' il "fuori piano", l'eccezione. Con il piano spento
 * e' l'unico registro che c'e', e allora cambia nome e tono: non c'e' niente
 * da cui essere fuori.
 */
function listaExtra(k, d, conPiano) {
  return cardExtraEAggiungi(k, d, conPiano);
}

/** La scheda Oggi quando il piano e' spento: solo il registro del giorno. */
function cardGiornoLibero(k, d) {
  const box = el('div');
  box.append(listaExtra(k, d, false));
  const c = el('div', 'card flat');
  c.append(el('div', 'eyebrow', 'Stai andando a mano libera'));
  c.append(el('div', 'muted',
    'Il piano alimentare e\' spento: nessuna ricetta assegnata ai giorni, nessuna lista '
    + 'della spesa. Le barre qui sopra misurano quello che registri contro i target '
    + 'della scheda "Quanto mangiare", e tutto il resto — peso, previsione, palestra, '
    + 'revisione settimanale — funziona esattamente come prima.'));
  const b = el('button', 'btn wide');
  b.style.marginTop = '10px';
  b.textContent = 'Accendi il piano alimentare';
  b.onclick = () => { if (typeof pianoTab !== 'undefined') pianoTab = 'profilo';
    apri('#/piano'); };
  c.append(b);
  box.append(c);
  return box;
}

/* ------------------------------------------------------ sheet: swap */
/* Il foglio NON si sposta quando si apre la tastiera, ed e' una scelta dopo
   una prova andata male: spostarlo con `visualViewport` faceva ballare lo
   scroll invece di sistemarlo. Su iOS resta quindi il comportamento di
   sempre — la tastiera copre il fondo del foglio — che e' scomodo ma
   prevedibile. */
function sheet(html) {
  $('#sheet-body').innerHTML = ''; $('#sheet-body').append(html);
  $('#sheet').hidden = false;
}
function closeSheet() { $('#sheet').hidden = true; }

/**
 * Fa scegliere un file. Su iOS servono due cose: l'input **dentro la pagina**
 * (fuori puo' non aprirsi, o perdere la scelta) e la chiamata **dentro il
 * tocco**, senza nessun `await` prima.
 */
function scegliFile(accept, fn) {
  const i = el('input');
  i.type = 'file'; i.accept = accept; i.hidden = true;
  document.body.append(i);
  i.onchange = () => { const f = i.files?.[0]; i.remove(); if (f) fn(f); };
  i.addEventListener('cancel', () => i.remove());
  i.click();
}

/**
 * Le sostituzioni, e il bottone che le applica davvero.
 *
 * Per molto tempo questo foglio era una tabella: diceva "al posto di 100 g di
 * riso vanno 120 g di patate" e poi lasciava li'. Chi la sostituzione la
 * faceva davvero doveva andare in "porzioni", azzerare l'ingrediente
 * originale e aggiungere l'altro come pasto fuori piano — tre schermate per
 * una cosa che l'app aveva gia' calcolato.
 *
 * Ora si applica, e vale SOLO PER QUEL GIORNO. E' la stessa regola delle
 * porzioni ed e' quella giusta: il pasto nel piano e' la ricetta, il diario
 * dice cos'e' successo quel giorno. Sostituire il riso per sempre si fa
 * nell'editor del pasto, che e' un'altra cosa e un altro posto.
 *
 * `ctx` porta il giorno e il codice del pasto. Senza, il foglio resta quello
 * di prima e informa e basta: e' il caso di chi lo apre da un punto dove non
 * c'e' una giornata a cui applicarlo.
 */
function sheetSwap(nome, qta, ctx) {
  const wrap = el('div');
  /* Da dove si e' arrivati.
     Aprendo la sostituzione dalla scheda del pasto, chiudere tutto e tornare
     a Oggi vuol dire perdere il posto: si stava lavorando su quel pasto, e la
     riga sostituita e' proprio quella che si vuole rivedere. E' la stessa
     lezione dell'editor di una riga di scheda, dove `closeSheet()` faceva
     sparire il lavoro in corso. */
  const esci = () => {
    if (ctx?.torna) ctx.torna(); else { closeSheet(); route(); }
  };
  /* Quello che c'e' adesso in quel posto puo' essere un alimento del piano
     oppure un prodotto col codice a barre, che nel piano un nome non ce l'ha:
     i suoi valori si prendono dal registro dei prodotti. */
  const pr = ctx?.prod && typeof mangiabile === 'function'
    ? mangiabile('p:' + ctx.prod) : null;
  const a = D.alimenti[nome] || pr;
  const src = pr && typeof macroMangiabile === 'function'
    ? (macroMangiabile('p:' + ctx.prod, qta) || M0())
    : foodM(nome, qta);
  /* Il motore delle alternative ragiona per categoria, e un prodotto non ne
     ha una: si parte dall'ingrediente che il PIANO prevedeva in quel posto,
     che e' comunque la domanda giusta — "cos'altro ci puo' andare". */
  const rif = ctx?.slot && D.alimenti[ctx.slot] ? ctx.slot
    : (D.alimenti[nome] ? nome : null);
  const attiva = ctx && typeof swapDelGiorno === 'function'
    ? swapDelGiorno(ctx.code, ctx.k, ctx.slot ?? nome) : null;

  wrap.append(el('div', 'eyebrow', 'Sostituzioni equivalenti'));
  wrap.append(el('h2', 'sec',
    `${nf(qta, qta % 1 ? 1 : 0)} ${a?.unita || 'g'} di ${esc(nome)}`));
  wrap.lastChild.style.marginTop = '0';
  wrap.append(el('p', 'muted', `${nf(src.kcal)} kcal · ${macroRiga(src)}`
    + (pr ? ' · <span class="mono">dalla tua etichetta</span>' : '')));

  if (ctx) wrap.append(el('p', 'hint',
    'Quello che scegli vale <strong>solo per oggi</strong>: la ricetta nel piano '
    + 'resta com\'e\' e domani torna al suo ingrediente. Per cambiarlo per sempre '
    + 'si passa dall\'editor della ricetta, in Piano.'));

  if (attiva) {
    const box = el('div', 'card flat');
    box.append(el('div', 'eyebrow', 'Adesso al suo posto c\'e\''));
    box.append(el('div', 'muted',
      `<strong>${esc(attiva.a)}</strong> · ${nf(attiva.qta, attiva.qta % 1 ? 1 : 0)} `
      + `${esc(D.alimenti[attiva.a]?.unita || 'g')}`));
    const via = el('button', 'btn wide');
    via.style.marginTop = '9px';
    via.textContent = 'Rimetti ' + nome;
    via.onclick = () => {
      metteSwap(ctx.code, ctx.k, ctx.slot ?? nome, null);
      esci(); toast('Rimesso ' + nome);
    };
    box.append(via);
    wrap.append(box);
  }

  /** Una riga scegliibile: se c'e' un giorno a cui applicarla, la applica. */
  const opzione = (titolo, dettaglio, alimento, quanto, tag) => {
    const r = el(ctx ? 'button' : 'div', 'swapopt');
    r.innerHTML = `<div class="grow"><strong>${esc(titolo)}</strong>${
         tag ? `<span class="pill ok">${esc(tag)}</span>` : ''}
         <div class="d">${dettaglio}</div></div>
       <div class="mono">${nf(quanto, quanto % 1 ? 1 : 0)} ${
         esc(D.alimenti[alimento]?.unita || 'g')}${ctx ? ' ›' : ''}</div>`;
    if (ctx) r.onclick = () => {
      metteSwap(ctx.code, ctx.k, ctx.slot ?? nome, alimento, quanto);
      esci();
      toast(alimento + ' al posto di ' + nome + ', solo per oggi');
    };
    wrap.append(r);
  };

  const curated = (D.sostituzioni_consigliate || []).filter(x => x.da === rif
    && D.alimenti[x.a]);
  if (curated.length) {
    wrap.append(el('h2', 'sec', 'Consigliate'));
    for (const x of curated) opzione(x.a, esc(x.nota || ''), x.a, x.qta_a);
  }

  wrap.append(el('h2', 'sec', 'Calcolate a parita’ di macro'));
  const list = rif ? swaps(rif, qta) : [];
  if (!list.length) wrap.append(el('p', 'muted', 'Nessuna alternativa nella stessa categoria.'));
  else if (rif !== nome) wrap.append(el('p', 'hint',
    `Calcolate su <strong>${esc(rif)}</strong>, l\'ingrediente che il piano prevede `
    + 'in questo posto: quello che ci hai messo oggi e\' un prodotto, e i prodotti '
    + 'non hanno una categoria da cui partire.'));
  for (const x of list) {
    // il motore riscala sul macro dominante, ma la sostituzione la paghi su
    // tutti e quattro: vedere solo lo scarto in proteine nasconde la meta'
    // dei casi in cui il cambio costa venti grammi di carboidrati
    const dk = x.macro.kcal - src.kcal;
    const dd = ([id, l]) => {
      const q = x.macro[id] - src[id];
      return `${q >= 0 ? '+' : '−'}${nf(Math.abs(q), 1)} ${l}`;
    };
    opzione(x.nome,
      `${dk >= 0 ? '+' : '−'}${nf(Math.abs(dk))} kcal · `
      + [['p', 'P'], ['c', 'C'], ['g', 'G'], ['fibre', 'fib']].map(dd).join(' · ')
      + (x.fonte === 'stima' ? ' · valore stimato' : ''),
      x.nome, x.qta, x.variante ? 'stesso alimento, altra versione' : null);
  }

  /* --- e se nessuna delle proposte e' quella giusta ---
     Il motore ordina per somiglianza, ma "somigliante" non e' "voluto": chi
     ha in casa il latte proteico oggi e quello normale domani sta scegliendo,
     non cercando un'equivalenza. Qui si prende qualunque alimento, la
     quantita' si propone a parita' di macro dominante e resta modificabile. */
  if (ctx && typeof selettoreCercabile === 'function' && typeof mangiabili === 'function') {
    wrap.append(el('h2', 'sec', 'Oppure scegli tu'));
    let scelto = null;
    const f = el('div', 'field');
    const q = el('div', 'field',
      `<label>Quanto ne metti</label>
       <input type="text" inputmode="decimal" id="sw-q" value="">`);
    q.hidden = true;
    const ant = el('div', 'read');
    ant.hidden = true;
    const ok = el('button', 'btn wide pri', 'Usa questo');
    ok.style.marginTop = '10px';
    ok.hidden = true;

    const aggiorna = () => {
      const x = mangiabile(scelto);
      if (!x) return;
      const qta2 = parseNum($('#sw-q')?.value) ?? 0;
      const m = macroMangiabile(scelto, qta2) || M0();
      const dd2 = ([id, l]) => {
        const v = (m[id] || 0) - (src[id] || 0);
        return `<span>${v >= 0 ? '+' : '−'}${nf(Math.abs(v), 1)} ${l}</span>`;
      };
      ant.innerHTML = `<span><b>${nf(m.kcal)} kcal</b></span>`
        + `<span>${(m.kcal - src.kcal) >= 0 ? '+' : '−'}${nf(Math.abs(m.kcal - src.kcal))} kcal</span>`
        + [['p', 'P'], ['c', 'C'], ['g', 'G'], ['fibre', 'fib']].map(dd2).join('')
        + (x.stima ? '<span class="mono muted">valore stimato</span>' : '');
    };

    /* Tutto quello che si puo' mangiare, prodotti col codice a barre compresi.
       Prima erano esclusi perche' la ricetta di un pasto ragiona per nomi di
       alimenti e un prodotto sciolto un nome dentro il piano non ce l'ha — ma
       il problema era del modello, non dell'utente: se lo hai registrato e
       stasera lo mangi, il diario deve saperlo scrivere. Adesso la
       sostituzione si porta dietro l'id del prodotto. */
    const opz = mangiabili().filter(x => x.nome !== nome).map(x => ({
      v: x.id, lab: x.nome,
      sub: `${x.fonte === 'prodotto' ? (x.marca ? x.marca + ' · ' : 'tuo prodotto · ') : ''}${
        nf(x.kcal)} kcal · ${nf(x.p, 1)} P per 100 ${x.unita}`
    }));
    f.append(selettoreCercabile(opz, null, id => {
      scelto = id;
      const x = mangiabile(id);
      ok.textContent = 'Usa ' + (x ? x.nome : 'questo');
      // la quantita' proposta pareggia il macro dominante, come fa il motore:
      // e' un punto di partenza, non un vincolo
      const dom2 = src.p * 4 > src.kcal * 0.2 ? 'p' : 'kcal';
      const per100 = x ? x[dom2 === 'p' ? 'p' : 'kcal'] : 0;
      const prop = per100 > 0 ? Math.round((src[dom2] / per100) * 100) : 100;
      $('#sw-q').value = Math.max(1, Math.min(2000, prop));
      q.hidden = false; ant.hidden = false; ok.hidden = false;
      aggiorna();
    }, 'latte proteico, avena, la tua barretta…'));
    wrap.append(f, q, ant);
    wrap.addEventListener('input', e => { if (e.target.id === 'sw-q') aggiorna(); });

    ok.onclick = () => {
      const x = mangiabile(scelto);
      const qta2 = parseNum($('#sw-q').value);
      if (!x || !(qta2 > 0)) { toast('Serve una quantita\''); return; }
      // un prodotto si porta dietro il suo id: e' l'unico modo di ritrovarne
      // i valori, visto che nel piano un nome non ce l'ha
      metteSwap(ctx.code, ctx.k, ctx.slot ?? nome, x.nome, qta2,
        x.fonte === 'prodotto' ? scelto.slice(2) : null);
      esci();
      toast(x.nome + ' al posto di ' + nome + ', solo per oggi');
    };
    wrap.append(ok);
    wrap.append(el('p', 'note',
      'La quantita\' proposta pareggia il macro che conta di piu\' in questo '
      + 'alimento — le proteine se ne danno piu\' di un quinto delle calorie, '
      + 'altrimenti le calorie. Cambiala e i quattro scarti si aggiornano. '
      + 'Ci sono anche i prodotti registrati col codice a barre: quelli usano i '
      + 'valori della loro etichetta.'));
  }

  const b = el('button', 'btn wide pri', 'Chiudi');
  b.style.marginTop = '14px';
  b.onclick = closeSheet;
  wrap.append(b);
  sheet(wrap);
}

function sheetExtra(k) {
  const w = el('div');
  w.append(el('div', 'eyebrow', usaPiano() ? 'Fuori piano' : 'Registro del giorno'));
  w.append(el('h2', 'sec', 'Cosa hai mangiato'));
  w.lastChild.style.marginTop = '0';

  /* Le cose che registri spesso, a portata di un tocco solo. */
  const freq = extraFrequenti(k);
  if (freq.length) {
    w.append(el('div', 'eyebrow', 'Di solito registri'));
    const chips = el('div', 'chips');
    for (const f of freq) {
      const b = el('button', 'chip');
      b.innerHTML = `<span class="n">${esc(f.nome)}</span>`
        + `<span class="k">${nf(f.kcal)} kcal</span>`;
      b.onclick = () => {
        day(k).extra.push(rifaiExtra(f));
        save(); closeSheet(); route(); toast('Registrato');
      };
      chips.append(b);
    }
    w.append(chips);
    if (typeof osserva === 'function')
      osserva(chips, () => entrata([...chips.children], { passo: 40, su: 6 }));
  }

  /* Scrivere kcal e proteine a mano per ogni cosa e' sopportabile finche' e'
     l'eccezione. Con il piano spento diventa l'unico modo di usare l'app, e
     allora non lo e' piu': si sceglie l'alimento e la quantita', e i macro —
     tutti e cinque, non solo due — li fa lui. */
  let scelto = null;
  if (typeof selettoreCercabile === 'function') {
    const f = el('div', 'field', '<label>Cerca un alimento o un tuo prodotto</label>');
    // l'elenco comprende i prodotti registrati col codice a barre: prima
    // restavano nel registro dei prodotti senza poter finire in una giornata
    const opz = (typeof mangiabili === 'function' ? mangiabili() : []).map(x => ({
      v: x.id, lab: x.nome,
      sub: `${x.fonte === 'prodotto' ? (x.marca ? x.marca + ' · ' : 'tuo prodotto · ') : ''}${
        nf(x.kcal)} kcal · ${nf(x.p, 1)} P · ${nf(x.c, 1)} C · ${nf(x.g, 1)} G per 100 ${x.unita}`
    }));
    const selA = selettoreCercabile(opz, null, n => { scelto = n; aggiorna(); },
      'pane, tofu, la tua barretta…');
    f.append(selA);
    w.append(f);
  }
  const fq = el('div', 'field',
    '<label>Quantita (g o ml)</label><input type="text" inputmode="decimal" id="x-q" value="100">');
  fq.hidden = true;
  w.append(fq);
  const anteprima = el('div', 'read');
  anteprima.hidden = true;
  w.append(anteprima);

  w.append(el('div', 'field',
    `<label>Oppure scrivilo tu</label><input type="text" id="x-n" placeholder="Es. cornetto al bar">`));
  const g = el('div'); g.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:10px';
  g.append(el('div', 'field', `<label>kcal</label><input type="text" id="x-k" inputmode="numeric">`),
           el('div', 'field', `<label>Proteine (g)</label><input type="text" id="x-p" inputmode="decimal">`));
  w.append(g);

  const macroScelti = () => {
    if (!scelto) return null;
    const q = parseNum($('#x-q')?.value) ?? 100;
    const x = typeof mangiabile === 'function' ? mangiabile(scelto) : null;
    if (!x) return null;
    return { id: scelto, nome: x.nome, unita: x.unita, stima: x.stima,
             prodotto: x.fonte === 'prodotto', q, m: macroMangiabile(scelto, q) };
  };
  const aggiorna = () => {
    const s = macroScelti();
    fq.hidden = !s; anteprima.hidden = !s;
    if (!s) return;
    anteprima.innerHTML = `<span><b>${nf(s.m.kcal)} kcal</b></span><span>${nf(s.m.p, 1)} P</span>`
      + `<span>${nf(s.m.c, 1)} C</span><span>${nf(s.m.g, 1)} G</span><span>${nf(s.m.fibre, 1)} fibre</span>`;
    if (s.stima) anteprima.innerHTML += '<span class="mono muted">valore stimato</span>';
    else if (s.prodotto)
      anteprima.innerHTML += '<span class="mono muted">dalla tua etichetta</span>';
  };
  w.addEventListener('input', e => { if (e.target.id === 'x-q') aggiorna(); });

  const b = el('button', 'btn wide pri', 'Registra');
  b.onclick = () => {
    const s = macroScelti();
    if (s) {
      day(k).extra.push({ nome: `${s.nome} · ${nf(s.q)} ${s.unita}`, ...s.m });
    } else {
      const n = $('#x-n').value.trim();
      const kc = parseNum($('#x-k').value) || 0;
      if (!n && !kc) { toast('Scegli un alimento o scrivi cosa hai mangiato'); return; }
      day(k).extra.push({ nome: n || 'Fuori piano', kcal: kc,
        p: parseNum($('#x-p').value) || 0, c: 0, g: 0, fibre: 0 });
    }
    save(); closeSheet(); route(); toast('Registrato');
  };
  w.append(b); sheet(w);
}

/* --------------------------------------------------------- vista DIARIO */
/* ==================================================================== acqua
 *
 * Era un campo numerico in litri, e chiedeva la cosa sbagliata: nessuno beve
 * "0,25 L", si beve un bicchiere. E soprattutto l'acqua non si registra una
 * volta al giorno — si aggiunge otto volte — quindi ogni registrazione doveva
 * costare un tocco, non "apri la tastiera, cancella 1.2, scrivi 1.4".
 *
 * I recipienti sono quattro perche' quattro sono quelli che uno ha in casa, e
 * i millilitri sono quelli tipici: un bicchiere da tavola sta fra i 200 e i
 * 250, una tazza da colazione sui 250, la bottiglietta da banco e' 500, la
 * bottiglia grande 1,5 L. Sono capienze convenzionali, non misure: chi ha una
 * borraccia da 750 scrive il numero, e il campo per farlo e' rimasto.
 */
const BICCHIERI = [
  { id: 'bicchiere', n: 'Bicchiere', ml: 200 },
  { id: 'tazza', n: 'Tazza', ml: 250 },
  { id: 'bottiglietta', n: 'Bottiglietta', ml: 500 },
  { id: 'bottiglia', n: 'Bottiglia', ml: 1500 }
];

/** La lattina della Coca Zero, disegnata come i quattro recipienti. */
function iconaLattina() {
  const s = mk('svg', { viewBox: '0 0 24 24', class: 'ic-g', 'aria-hidden': 'true' });
  s.append(mk('path', {
    d: 'M8 3.4h8v2.2l-.7 13a2.2 2.2 0 0 1-2.2 2.1h-2.2a2.2 2.2 0 0 1-2.2-2.1l-.7-13z'
       + 'M8 6.4h8',
    fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6,
    'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  return s;
}

/** I quattro recipienti, disegnati. Sette tratti l'uno, come le icone di Gym. */
function iconaBicchiere(id) {
  const P = {
    // un tronco di cono: il bicchiere da tavola
    bicchiere: 'M7.5 4h9l-1.2 16h-6.6z',
    // la tazza, col manico
    tazza: 'M6 5h11v9a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 6 14zM17 7.5h1.8a2.4 2.4 0 0 1 0 4.8H17',
    // la bottiglietta: collo corto, spalle piene
    bottiglietta: 'M10 3h4v2.6l1.8 2.6V21H8.2V8.2L10 5.6z',
    // la bottiglia grande: collo lungo
    bottiglia: 'M10.2 2.6h3.6v4l2 2.8V21H8.2V9.4l2-2.8z'
  };
  const s = mk('svg', { viewBox: '0 0 24 24', class: 'ic-g', 'aria-hidden': 'true' });
  s.append(mk('path', { d: P[id] || P.bicchiere, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  return s;
}

/**
 * La bottiglia che si riempie.
 *
 * Il livello e' scritto nell'SVG prima di qualunque animazione: se
 * l'IntersectionObserver non scatta, o il browser non anima, il disegno e'
 * comunque giusto — e' il riempimento a portare il dato, il movimento e' solo
 * il modo in cui ci arriva.
 */
function bottigliaSVG(quota) {
  const q = Math.max(0, Math.min(1, quota || 0));
  const W = 74, H = 122;
  const s = mk('svg', { viewBox: `0 0 ${W} ${H}`, class: 'bott', 'aria-hidden': 'true' });
  const sagoma = 'M27 6h20v13.5l9 12.5v78a6 6 0 0 1-6 6H24a6 6 0 0 1-6-6V32l9-12.5z';
  const cid = 'bott-clip-' + Math.random().toString(36).slice(2, 7);
  const cp = mk('clipPath', { id: cid });
  cp.append(mk('path', { d: sagoma }));
  s.append(cp);
  s.append(mk('path', { d: sagoma, fill: 'var(--wash)' }));
  const g = mk('g', { 'clip-path': `url(#${cid})`, class: 'liv' });
  // l'acqua parte dal fondo: alta quanto la quota, e con la superficie mossa
  const h = 6 + q * (H - 12);
  const y = H - h;
  const acqua = mk('path', {
    d: `M-4 ${y + 4} q 10 -5 20 0 t 20 0 t 20 0 t 20 0 V${H + 4} H-4 Z`,
    fill: 'var(--media)', opacity: q ? .85 : 0
  });
  g.append(acqua);
  s.append(g);
  s.append(mk('path', { d: sagoma, fill: 'none', stroke: 'var(--ink-3)',
    'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
  /* `livello(q)` dice a che altezza starebbe l'acqua con quella quota: serve
     all'animazione per partire dal livello di prima invece che da vuota. */
  return { svg: s, gruppo: g, acqua, h, livello: x => 6 + Math.max(0, Math.min(1, x || 0)) * (H - 12) };
}

/* Il livello d'acqua prima dell'ultimo bicchiere: la pagina si ridisegna a
   ogni tocco, e senza questo l'animazione ripartiva da bottiglia vuota. */
let _acquaPrima = null;

/**
 * La carta dell'acqua.
 *
 * `d.sorsi` e' l'elenco dei millilitri aggiunti, e non e' ridondante rispetto
 * a `d.acqua`: serve a togliere l'ultimo esattamente com'era, senza chiedere
 * a chi ha toccato per sbaglio di ricordarsi quanto valeva.
 */
function cardAcqua(k) {
  const d = day(k);
  const tgt = D.target?.acqua_l || 2.5;
  const litri = d.acqua || 0;
  const quota = tgt ? litri / tgt : 0;

  const c = el('div', 'card acqua');
  c.append(el('div', 'eyebrow', 'Cosa bevi'));

  const testa = el('div', 'acq-testa');
  const { svg, acqua, h: hOra, livello } = bottigliaSVG(quota);
  testa.append(svg);
  const nums = el('div', 'acq-num');
  const manca = Math.max(0, tgt - litri);
  // il numero sta in uno span suo: contaSu() scrive textContent, e con l'unita'
  // dentro lo stesso nodo la "L" sparirebbe al primo fotogramma
  nums.innerHTML = `<div class="v"><span class="n">${nf(litri, 2)}</span><em>L</em></div>
    <div class="t">su ${nf(tgt, 2)} L</div>
    <div class="s">${litri >= tgt
      ? 'target raggiunto'
      : `ne mancano ${nf(manca, 2)} L`}</div>`;
  testa.append(nums);
  c.append(testa);
  /* **Sale l'acqua, non si schiaccia la bottiglia.** L'animazione scalava in
     verticale il gruppo che porta anche il ritaglio a forma di bottiglia: si
     deformava la sagoma dell'acqua invece di vederla salire. Adesso si sposta
     solo l'acqua, dentro la sagoma che resta ferma — e dopo un bicchiere
     parte dal livello di prima, non da vuota. Il livello giusto e' gia'
     disegnato prima dell'animazione: senza, la bottiglia sarebbe comunque
     piena al punto giusto. */
  const daQuota = _acquaPrima != null ? _acquaPrima / tgt : 0;
  const dopoTocco = _acquaPrima != null;
  _acquaPrima = null;
  const parti = () => {
    if (typeof motionOk === 'function' && !motionOk()) return;
    const dy = hOra - livello(daQuota);
    if (dy > 0.5) acqua.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
      { duration: dopoTocco ? 550 : 800, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
    contaSu(nums.querySelector('.v .n'), litri, { dec: 2, dur: dopoTocco ? 550 : 800,
      da: dopoTocco ? daQuota * tgt : 0 });
  };
  if (dopoTocco) requestAnimationFrame(parti);
  else if (typeof osserva === 'function') osserva(c, parti);

  const aggiungi = ml => {
    const dd = day(k);
    _acquaPrima = dd.acqua || 0;
    dd.sorsi = [...(dd.sorsi || []), ml];
    dd.acqua = Math.round(((dd.acqua || 0) + ml / 1000) * 1000) / 1000;
    save(); route();
  };

  const g = el('div', 'acq-grid');
  for (const b of BICCHIERI) {
    const bt = el('button', 'acq-b');
    bt.append(iconaBicchiere(b.id));
    bt.append(el('span', 'n', esc(b.n)));
    bt.append(el('span', 'ml', b.ml >= 1000 ? nf(b.ml / 1000, 1) + ' L' : b.ml + ' ml'));
    bt.onclick = () => {
      if (typeof pulsa === 'function') pulsa(bt, { scala: 1.08, dur: 260 });
      setTimeout(() => aggiungi(b.ml), 90);
    };
    g.append(bt);
  }
  c.append(g);

  const riga = el('div', 'row');
  riga.style.cssText = 'gap:8px;margin-top:10px';
  const undo = el('button', 'btn sm');
  const ultimo = (d.sorsi || [])[(d.sorsi || []).length - 1];
  undo.textContent = ultimo
    ? `Annulla ${ultimo >= 1000 ? nf(ultimo / 1000, 1) + ' L' : ultimo + ' ml'}`
    : 'Annulla l\'ultimo';
  undo.disabled = !ultimo;
  undo.onclick = () => {
    const dd = day(k);
    _acquaPrima = dd.acqua || 0;             // scende senza ripartire da vuota
    const ml = (dd.sorsi || []).pop();
    if (!ml) return;
    dd.acqua = Math.max(0, Math.round(((dd.acqua || 0) - ml / 1000) * 1000) / 1000);
    if (!dd.sorsi.length) delete dd.sorsi;
    save(); route();
  };
  riga.append(undo);

  const man = el('button', 'btn sm', 'Scrivi tu');
  man.onclick = () => sheetAcquaManuale(k);
  riga.append(man);
  c.append(riga);

  if ((d.sorsi || []).length) c.append(el('div', 'hint',
    `Oggi: ${d.sorsi.map(x => x >= 1000 ? nf(x / 1000, 1) + ' L' : x + ' ml').join(' + ')}.`));
  c.append(el('p', 'note',
    'Le capienze sono quelle convenzionali, non misurate: un bicchiere da tavola '
    + 'sta fra i 200 e i 250 ml. Per una borraccia da 750 o per correggere il '
    + 'totale c\'e\' "scrivi tu".'));

  /* La Coca Zero sta qui e non piu' nella griglia dei numeri, per la stessa
     ragione dell'acqua: e' una cosa che si beve, si conta a lattine, e si
     aggiunge nel momento in cui la si apre. Un campo di testo chiedeva di
     ricordarsi a sera quante ne erano passate. */
  c.append(el('div', 'sep'));
  const lat = d.coca || 0;
  const cz = el('div', 'coca-r');
  const men = el('button', 'stp', '−');
  men.setAttribute('aria-label', 'Una lattina in meno');
  men.disabled = !lat;
  men.onclick = () => { const dd = day(k); dd.coca = Math.max(0, (dd.coca || 0) - 1);
    if (!dd.coca) delete dd.coca; save(); route(); };
  const piu = el('button', 'stp', '+');
  piu.setAttribute('aria-label', 'Una lattina in piu\'');
  piu.onclick = () => { const dd = day(k); dd.coca = (dd.coca || 0) + 1; save(); route(); };
  const mid = el('div', 'mid');
  mid.append(iconaLattina());
  const txt = el('div', 'tx');
  txt.innerHTML = `<div class="n">Coca Zero</div>
    <div class="s">${lat ? lat + (lat === 1 ? ' lattina oggi' : ' lattine oggi')
      : 'nessuna oggi'}</div>`;
  mid.append(txt);
  cz.append(men, mid, piu);
  c.append(cz);
  if (lat >= 3) c.append(el('p', 'hint',
    'Tre lattine sono circa ' + (lat * 34) + ' mg di caffeina: se il sonno e\' '
    + 'corto, e\' il primo posto dove guardare.'));
  return c;
}

/** Il totale a mano: per le borracce che non stanno in nessuna delle quattro. */
function sheetAcquaManuale(k) {
  const d = day(k);
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Acqua'));
  w.append(el('h2', 'sec', 'Scrivi il totale'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted',
    'Il totale di oggi, in litri. Scrivendolo qui l\'elenco dei bicchieri di oggi '
    + 'si azzera: da quel momento il numero sei tu ad averlo deciso, e i tocchi '
    + 'successivi ripartono da li\'.'));
  w.append(el('div', 'field',
    `<label>Litri</label><input type="text" inputmode="decimal" id="aq-v"
      value="${d.acqua != null ? esc(String(d.acqua)) : ''}">`));
  const ok = el('button', 'btn wide pri', 'Salva');
  ok.onclick = () => {
    const n = parseNum($('#aq-v').value);
    if (n == null || n < 0 || n > 20) { toast('Un numero fra 0 e 20'); return; }
    const dd = day(k);
    dd.acqua = n;
    delete dd.sorsi;
    save(); closeSheet(); route();
  };
  w.append(ok);
  const ann = el('button', 'btn wide', 'Annulla');
  ann.style.marginTop = '8px';
  ann.onclick = closeSheet;
  w.append(ann);
  sheet(w);
}

function viewDiario(v) {
  const k = viewDate, d = day(k);
  const set = (id, val) => { d[id] = val; save(); };

  // stesso giorno selezionato della scheda Oggi: si naviga il giorno, non la scheda
  const nav = el('div', 'card flat');
  const r = el('div', 'row between');
  const nomi = ['lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato', 'domenica'];
  r.append(el('button', 'btn sm', '‹'),
    el('div', 'grow', `<strong style="font-family:var(--serif);font-size:19px">${esc(capIniziale(nomi[dayIdx(k)]))}</strong>
       <div class="muted" style="font-size:12.5px">${dataEstesa(k)}${k === today() ? ' · oggi' : ''}</div>`),
    el('button', 'btn sm', '›'));
  r.children[0].onclick = () => { viewDate = addDays(viewDate, -1); route(); };
  r.children[2].onclick = () => {
    if (viewDate >= today()) { toast('Il futuro non si registra'); return; }
    viewDate = addDays(viewDate, 1); route();
  };
  r.children[1].style.textAlign = 'center';
  nav.append(r, segGiorno('diario')); v.append(nav);

  if (k !== today()) {
    const t = el('button', 'btn wide');
    t.textContent = 'Torna a oggi';
    t.style.marginBottom = '12px';
    t.onclick = () => { viewDate = today(); route(); };
    v.append(t);
  }

  const num = (id, lab, unit, step, hint) => {
    const f = el('div', 'field',
      `<label>${lab}${unit ? ` <span class="muted">(${unit})</span>` : ''}</label>
       <input type="text" inputmode="decimal" id="f-${id}"
              value="${d[id] == null ? '' : Math.round(d[id] * 100) / 100}">${hint ? `<div class="hint">${hint}</div>` : ''}`);
    f.querySelector('input').oninput = e => set(id, parseNum(e.target.value));
    return f;
  };

  if (D.profilo?.sesso === 'f' && typeof cardCiclo === 'function') v.append(cardCiclo(k));

  v.append(cardAcqua(k));


  /* La carta "Allenamento" stava qui e ripeteva quello che dice Gym: quante
     serie, quante uscite, e un bottone per andarci. L'allenamento resta un
     dato della giornata — `allenatoIl()` lo legge per costanza e revisione —
     ma si guarda dove si registra. */

  /* Passi e sonno non hanno piu' un riquadro loro: erano due campi dentro una
     carta con un titolo, cioe' piu' cornice che contenuto. Stanno qui, in cima
     alla carta che gia' chiede com'e' andata la giornata — il sonno di stanotte
     e' esattamente il primo pezzo di quella risposta. */
  const c2 = el('div', 'card');
  c2.append(el('h2', 'sec', 'Com\'e\' andata'));
  c2.lastChild.style.marginTop = '0';
  const grid = el('div');
  grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:0 10px';
  grid.append(num('passi', 'Passi', '', '100'), num('sonno', 'Sonno', 'ore', '0.5'));
  c2.append(grid);
  /* Un cursore da 1 a 10, come quelli di Impostazioni: erano dieci bottoni
     spezzati su due righe (sette e tre), cioe' una griglia da decifrare per
     dire un numero. Finche' non lo tocchi il valore non c'e' — il cursore
     sta a meta' e spento — e non si ridisegna la pagina mentre trascini. */
  for (const [id, lab, lo, hi] of [['fame', 'Fame', 'poca', 'tanta'],
                                   ['energia', 'Energia', 'scarico', 'carico']]) {
    const val = d[id];
    const f = el('div', 'field cursore' + (val == null ? ' vuoto' : ''),
      `<label><span>${lab}</span><b class="mono">${val == null ? '—' : val}</b></label>
       <input type="range" min="1" max="10" step="1" value="${val ?? 5}" aria-label="${lab} da 1 a 10">
       <div class="estremi"><span>${lo}</span><span>${hi}</span></div>`);
    const inp = f.querySelector('input'), cifra = f.querySelector('b');
    inp.oninput = () => {
      set(id, +inp.value);
      cifra.textContent = inp.value;
      f.classList.remove('vuoto');
    };
    c2.append(f);
  }
  const fa = el('div', 'field', `<label>Aderenza al piano</label>`);
  const sa = el('div', 'seg');
  for (const [val, lab] of [['ok', 'Piena'], ['parz', 'Parziale'], ['no', 'Saltata']]) {
    const b = el('button', null, lab);
    b.setAttribute('aria-pressed', d.aderenza === val);
    b.onclick = () => { set('aderenza', val); route(); };
    sa.append(b);
  }
  fa.append(sa); c2.append(fa);

  const fg = el('div', 'field', `<label>Sintomi gastrointestinali</label>`);
  const sg = el('div', 'seg');
  for (const [val, lab] of [[true, 'Sì'], [false, 'No']]) {
    const b = el('button', null, lab);
    b.setAttribute('aria-pressed', d.gi === val);
    b.onclick = () => { set('gi', val); route(); };
    sg.append(b);
  }
  fg.append(sg); c2.append(fg); v.append(c2);

  // integratori
  const c3 = el('div', 'card');
  c3.append(el('h2', 'sec', 'Integrazione'));
  c3.lastChild.style.marginTop = '0';
  // solo quello che tocca oggi: la B12 settimanale in mezzo agli altri sei
  // giorni su sette era una riga da ignorare, e a furia di ignorarla si
  // finisce per ignorare anche le altre
  const oggiInt = typeof integratoreOggi === 'function'
    ? D.integratori.filter(s => integratoreOggi(s, k)) : D.integratori;
  if (!D.integratori.length) {
    c3.append(el('p', 'muted',
      'Nessun integratore in elenco. Se ne prendi, aggiungili dal piano: da li\' '
      + 'escono questa checklist e i promemoria del calendario.'));
  }
  for (const s of oggiInt) {
    const on = !!d.integratori[s.nome];
    const ad = typeof aderenzaIntegratore === 'function' ? aderenzaIntegratore(s.nome, k) : null;
    const row = el('div', 'buy' + (on ? ' got' : ''));
    row.append(el('div', 'box', '✓'),
      el('div', 'grow', `<div><strong>${esc(s.nome)}</strong></div>
        <div class="muted" style="font-size:12px">${esc(s.dose || '')} · ${esc(s.cadenza || '')}${s.nota ? ' · ' + esc(s.nota) : ''}${
          ad && ad.su >= 5 ? ` · <span class="mono">${ad.pct}% su ${ad.su} ${ad.unita || 'giorni'}</span>` : ''}</div>`),
      el('span', 'pill' + (s.priorita === 'obbligatorio' ? ' bad' : ''), esc(s.priorita || '')));
    row.onclick = () => {
      if (!on && typeof pulsa === 'function') pulsa(row.firstChild, { scala: 1.3, dur: 300 });
      d.integratori[s.nome] = !on; save();
      setTimeout(route, on ? 0 : 120);
    };
    c3.append(row);
  }
  /* I settimanali stanno in un blocco loro, con lo stato della SETTIMANA:
     restano segnabili in qualunque giorno finche' non li segni. */
  const sett = D.integratori.filter(s => s.cadenza === 'settimanale');
  if (sett.length && typeof statoSettimanale === 'function') {
    const NOMI = ['lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato', 'domenica'];
    c3.append(el('div', 'eyebrow', 'Questa settimana'));
    for (const s of sett) {
      const stw = statoSettimanale(s, k);
      const on = !!stw.preso;
      const row = el('div', 'buy' + (on ? ' got' : ''));
      const giornoIdx = Math.min(6, Math.max(0, s.giorno ?? 0));
      const quando = on
        ? `presa ${stw.preso === k ? 'oggi' : NOMI[dayIdx(stw.preso)]}`
        : stw.passato
          ? `toccava ${NOMI[giornoIdx]}, non ancora segnata`
          : `tocca ${NOMI[giornoIdx]}`;
      row.append(el('div', 'box', '✓'),
        el('div', 'grow', `<div><strong>${esc(s.nome)}</strong></div>
          <div class="muted" style="font-size:12px">${esc(s.dose || '')} · ${quando}</div>`),
        el('span', 'pill' + (s.priorita === 'obbligatorio' && !on ? ' bad' : ''),
           esc(s.priorita || '')));
      row.onclick = () => {
        // si segna sul giorno in cui l'hai presa davvero, non su quello previsto
        if (on) delete day(stw.preso).integratori[s.nome];
        else {
          if (!on && typeof pulsa === 'function') pulsa(row.firstChild, { scala: 1.3, dur: 300 });
          day(k).integratori[s.nome] = true;
        }
        save(); setTimeout(route, on ? 0 : 120);
      };
      c3.append(row);
    }
  }

  const bi = el('button', 'btn wide', 'Modifica cosa prendi');
  bi.style.marginTop = '10px';
  bi.onclick = () => { if (typeof pianoTab !== 'undefined') pianoTab = 'integratori';
    apri('#/piano'); };
  c3.append(bi);
  v.append(c3);
}

/* ---------------------------------------------------------- vista CORPO */
/* La figura non è un disegno: è un grafico. Ogni larghezza viene dalla
   circonferenza misurata, quindi la sagoma cambia quando cambiano i numeri.
   Resta comunque schematica — serve a vedere le proporzioni, non a fare
   una scansione del corpo. */
/* Punti di repere, in unità SVG. Le proporzioni verticali seguono il canone
   anatomico: inguine a metà altezza, ginocchio al 73%, caviglia al 94%. */
const FIG = { W: 240, H: 520, CX: 120,
  yCrown: 26, yChin: 83, yNeck: 96, ySh: 114, yPit: 142,
  yWaist: 197, yHip: 235, yCrotch: 254, yElbow: 197, yWrist: 254, yHand: 288,
  yKnee: 354, yCalf: 388, yAnkle: 459, ySole: 482 };

/* Mezze larghezze del template, tarate su una figura maschile ben proporzionata
   alta quanto il riquadro. Corrispondono al fisico di riferimento in
   target_fisico.misure: disegnato con quelle misure, l'omino È il template.
   Le misure dell'utente lo modulano per rapporto, così la figura resta sempre
   ben disegnata e insieme onesta sui numeri. */
const TPL = { collo: 17.5, torace: 46, vita: 37, fianchi: 43, coscia: 22, braccio: 14.5 };

function widths(m) {
  // senza fisico di riferimento il template resta se stesso: e' gia' una
  // figura ben proporzionata, e modularla per rapporto contro il nulla
  // vorrebbe dire inventarsi un riferimento
  const R = D.target_fisico?.misure || {};
  const w = {};
  for (const id of Object.keys(TPL))
    w[id] = TPL[id] * (m[id] > 0 && R[id] > 0 ? m[id] / R[id] : 1);
  // La spalla non si misura col metro: nasce dalla gabbia toracica più il
  // deltoide, quindi risponde sia al torace sia al braccio.
  w.spalla = w.torace * 0.86 + w.braccio * 1.62;
  return w;
}

/** Catmull-Rom → Bézier: curve morbide che passano per i punti dati. */
function smooth(pts, close) {
  if (pts.length < 2) return '';
  const n = v => v.toFixed(1);
  let d = 'M ' + n(pts[0][0]) + ' ' + n(pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i];
    const p2 = pts[i + 1], p3 = pts[i + 2] || pts[i + 1];
    d += ' C ' + n(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + n(p1[1] + (p2[1] - p0[1]) / 6)
       + ' ' + n(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + n(p2[1] - (p3[1] - p1[1]) / 6)
       + ' ' + n(p2[0]) + ' ' + n(p2[1]);
  }
  return d + (close ? ' Z' : '');
}

/** Misure da usare per disegnare, con ripiego sui valori di partenza. */
function figMeas(src) {
  const g = id => src[id] ?? D.misure.find(m => m.id === id)?.base ?? null;
  return {
    collo: g('collo') || 37, torace: g('torace') || 91, vita: g('vita') || 85,
    fianchi: g('fianchi') || g('vita') || 90, coscia: g('coscia') || 52,
    braccio: g('braccio') || 30
  };
}

/** Sagoma completa: corpo (tronco + gambe + piedi), braccia, testa. */
function figure(m) {
  const F = FIG, cx = F.CX, W = widths(m);
  const nw = W.collo, cw = W.torace, ww = W.vita, hw = W.fianchi;
  const tw = W.coscia, aw = W.braccio, sw = W.spalla;

  // --- tronco: la spalla appartiene al tronco, così la silhouette ha
  //     le spalle larghe della foto invece del gancio da appendiabiti
  const busto = [
    // il collo sale DENTRO la testa: fermarlo sotto il mento lascia un vuoto,
    // perché l'ellisse si assottiglia a zero sul fondo
    [nw * 0.92, F.yChin - 13], [nw, F.yNeck],
    // il trapezio si allarga in fretta perché la spalla sta solo ~30 unità
    // sotto il mento: allungare il collo è ciò che produce l'appendiabiti
    [nw * 1.55, F.yNeck + 5], [sw * 0.62, F.yNeck + 11], [sw * 0.88, F.ySh - 2],
    // due punti oltre il massimo: senza, la spalla resta uno spigolo netto
    [sw, F.ySh + 4], [sw * 0.96, F.ySh + 16],
    [cw * 1.05, F.yPit - 2], [cw, F.yPit + 8], [cw * 0.98, F.yPit + 26],
    [ww, F.yWaist], [hw * 0.96, F.yHip - 16], [hw, F.yHip]
  ];

  // --- gambe: le cosce non possono compenetrarsi, l'asse si allarga se sono grosse
  const ax = Math.max(hw * 0.50, tw + 3.5);
  const lvG = [
    { y: F.yCrotch + 28, x: ax,        w: tw },
    { y: F.yKnee - 22,   x: ax * 0.91, w: tw * 0.56 },
    { y: F.yKnee,        x: ax * 0.90, w: tw * 0.49 },
    { y: F.yCalf,        x: ax * 0.88, w: tw * 0.57 },
    { y: F.yAnkle,       x: ax * 0.83, w: tw * 0.23 },
    // due livelli quasi coincidenti: la suola esce piatta invece che a uncino
    { y: F.ySole - 3,    x: ax * 0.82, w: tw * 0.30 },
    { y: F.ySole,        x: ax * 0.82, w: tw * 0.30 }   // piede
  ];

  // Tronco e gambe sono un profilo unico: se il tronco si chiudesse per conto
  // suo, il suo bordo inferiore verrebbe disegnato sopra le cosce e la figura
  // sembrerebbe in mutande. L'apice dell'inguine chiude i due lati.
  const half = busto
    .concat([[ax + tw * 0.99, F.yCrotch - 12]])                  // anca → coscia
    .concat(lvG.map(l => [l.x + l.w, l.y]))                      // esterno, giù
    .concat(lvG.slice().reverse().map(l => [l.x - l.w, l.y]));   // interno, su
  const corpo = smooth(half.map(p => [cx + p[0], p[1]])
    .concat([[cx, F.yCrotch]])
    .concat(half.slice().reverse().map(p => [cx - p[0], p[1]])), true);

  // --- braccia: definite dal BORDO ESTERNO, che in alto coincide con la
  // spalla del tronco. Disegnate DIETRO il busto: la parte alta resta coperta
  // e il braccio emerge da solo sotto l'ascella, dove il tronco si restringe.
  // Sopra il busto invece la cupola del deltoide spunterebbe oltre il trapezio
  // e la spalla verrebbe a punta.
  const lvB = [
    { y: F.ySh + 6,     o: sw * 0.99, w: aw * 1.22 },   // deltoide
    { y: F.yPit + 6,    o: sw * 1.00, w: aw * 1.00 },
    { y: F.yElbow,      o: sw * 1.01, w: aw * 0.60 },
    { y: F.yWrist - 26, o: sw * 1.03, w: aw * 0.64 },   // avambraccio
    { y: F.yWrist,      o: sw * 1.00, w: aw * 0.42 },
    { y: F.yHand,       o: sw * 1.02, w: aw * 0.52 }    // mano
  ].map(l => ({ y: l.y, x: l.o - l.w, w: l.w }));

  const braccio = s => {
    const out = lvB.map(l => [cx + s * (l.x + l.w), l.y]);
    const inn = lvB.slice().reverse().map(l => [cx + s * (l.x - l.w), l.y]);
    const t = lvB[lvB.length - 1], h = lvB[0];
    return smooth(out
      .concat([[cx + s * t.x, t.y + t.w * 1.1]])     // punta della mano
      .concat(inn)
      .concat([[cx + s * h.x, h.y - h.w * 0.15]]),   // capo, coperto dal busto
      true);
  };

  // profili aperti per la sagoma target: sovrapporre le forme chiuse
  // taglierebbe la figura con i loro bordi inferiori
  const apri = (pts, s) => smooth(pts.map(p => [cx + s * p[0], p[1]]), false);
  const bordo = (lv, s) => apri(lv.map(l => [l.x + l.w, l.y]), s);

  return {
    corpo, braccia: [braccio(1), braccio(-1)],
    profili: [apri(busto.slice(1), 1), apri(busto.slice(1), -1),
              bordo(lvB, 1), bordo(lvB, -1), bordo(lvG, 1), bordo(lvG, -1)],
    // La testa NON si scala sulla circonferenza del collo: non è una misura
    // del cranio. Legarcela faceva rimpicciolire la testa fino a sembrare
    // spillata sul corpo quando il collo era fuori scala.
    testa: { cx, cy: (F.yCrown + F.yChin) / 2, rx: (F.ySole - F.yCrown) * 0.0405,
             ry: (F.yChin - F.yCrown) / 2 }, nw, cw, ww, hw, tw, aw, sw };
}

/** SVG: sagoma attuale piena, target tratteggiato SOPRA — se stesse dietro
    sparirebbe dove il target è più stretto, cioè proprio dove conta. */
function bodySVG(cur, tgt) {
  const a = figure(cur), b = tgt ? figure(tgt) : null;
  const solid = d => '<path d="' + d + '" fill="var(--pine-soft)" '
    + 'stroke="var(--pine)" stroke-width="2" stroke-linejoin="round"/>';
  const ghost = b ? '<g fill="none" stroke="var(--pine)" stroke-width="1.6" '
    + 'stroke-dasharray="6 4" stroke-linecap="round" opacity=".55">'
    + b.profili.map(d => '<path d="' + d + '"/>').join('') + '</g>' : '';
  return '<svg viewBox="0 0 ' + FIG.W + ' ' + FIG.H + '" '
    + 'xmlns="http://www.w3.org/2000/svg" role="img" '
    + 'aria-label="Figura in scala sulle misure registrate">'
    + '<g>' + a.braccia.map(solid).join('') + solid(a.corpo)
    + '<ellipse cx="' + a.testa.cx + '" cy="' + a.testa.cy.toFixed(1) + '" '
    + 'rx="' + a.testa.rx.toFixed(1) + '" ry="' + a.testa.ry.toFixed(1) + '" '
    + 'fill="var(--pine-soft)" stroke="var(--pine)" stroke-width="2"/></g>'
    + ghost + '</svg>';
}

/* ------------------------------------------------------------ vista */
/* ===================================================== il peso del giorno
 *
 * Stava nella griglia del diario, terzo campo di testo fra la Coca Zero e i
 * passi, e non era il posto giusto per due ragioni. La prima: e' il numero
 * che si registra per primo, appena scesi dalla bilancia, e cercarlo dentro
 * un modulo lungo e' un attrito su un gesto quotidiano. La seconda: e' il
 * numero attorno a cui gira tutto il resto — tendenza, dispendio, previsione,
 * composizione — e viveva in una casella grande come quella delle lattine.
 *
 * Qui e' grande, al centro, e si muove con due bottoni. Il passo e' 100 g:
 * e' la risoluzione delle bilance da casa, e sotto quella cifra non c'e'
 * informazione, c'e' il bicchiere d'acqua che hai bevuto prima.
 */
const PESO_PASSO = 0.1;

function cardPeso(k) {
  const d = day(k);
  const p = d.peso;
  const tr = trendW(k);
  const ieri = S.log[addDays(k, -1)]?.peso;

  const c = el('div', 'card peso-c');
  c.append(el('div', 'eyebrow', k === today() ? 'Peso del giorno' : 'Peso del ' + esc(k)));

  const rig = el('div', 'peso-r');
  const meno = el('button', 'stp big', '−');
  meno.setAttribute('aria-label', 'Cento grammi in meno');
  const piu = el('button', 'stp big', '+');
  piu.setAttribute('aria-label', 'Cento grammi in piu\'');
  const muovi = seg => {
    const dd = day(k);
    // senza una pesata di oggi il primo tocco non muove niente: appoggia il
    // numero sulla tendenza, che e' il valore piu' vicino al vero che l'app
    // conosce, e da li' si aggiusta. Inventare un incremento su un numero che
    // non c'e' vorrebbe dire registrare una pesata che nessuno ha fatto
    if (dd.peso == null) {
      dd.peso = Math.round((tr ?? D.profilo?.peso ?? 70) * 10) / 10;
    } else {
      dd.peso = Math.round((dd.peso + seg * PESO_PASSO) * 10) / 10;
    }
    save(); route();
  };
  meno.onclick = () => muovi(-1);
  piu.onclick = () => muovi(1);

  const val = el('button', 'peso-v');
  val.innerHTML = p == null
    ? '<span class="n vuoto">—</span><em>kg</em>'
    : `<span class="n">${nf(p, 1)}</span><em>kg</em>`;
  val.setAttribute('aria-label', 'Scrivi il peso');
  val.onclick = () => sheetPeso(k);
  rig.append(meno, val, piu);
  c.append(rig);

  const sotto = [];
  if (p == null) sotto.push('non ancora registrato');
  if (tr != null) sotto.push(`media 7 giorni ${nf(tr, 1)} kg`);
  if (p != null && ieri != null) {
    const dd = p - ieri;
    sotto.push(`${dd >= 0 ? '+' : ''}${nf(dd, 1)} kg da ieri`);
  }
  c.append(el('div', 'peso-s', esc(sotto.join(' · ') || ' ')));

  const alt = el('button', 'btn wide');
  alt.style.marginTop = '10px';
  alt.textContent = 'Scrivilo, o correggi un altro giorno';
  alt.onclick = () => sheetPeso(k);
  c.append(alt);

  c.append(el('p', 'note',
    'Al mattino, dopo il bagno, prima di bere. Conta la media a 7 giorni, non '
    + 'la pesata del giorno.'));
  return c;
}

/** Il numero esatto, e la giornata a cui appartiene. */
function sheetPeso(k) {
  let giorno = k;
  /* Nel campo non ci va nf(): formatterebbe 69,4 col separatore italiano e
     rileggerlo darebbe un altro numero. E non ci va nemmeno il valore grezzo:
     una pesata importata puo' arrivare con dodici decimali, e un campo che
     dice 69,58359734839807 chiede di correggere una precisione che non
     esiste. Due decimali sono gia' dieci volte la risoluzione della bilancia. */
  const scritto = x => x == null ? '' : String(Math.round(x * 100) / 100);
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Peso'));
  w.append(el('h2', 'sec', 'Scrivi la pesata'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted',
    'Il giorno si puo\' cambiare: una pesata segnata sulla data sbagliata resta '
    + 'nella tendenza per due settimane, e correggerla deve essere possibile.'));
  w.append(el('div', 'field',
    `<label>Giorno</label>
     <input type="date" id="pk-g" value="${esc(giorno)}" max="${esc(today())}">`));
  const campo = el('div', 'field',
    `<label>Peso <span class="muted">(kg)</span></label>
     <input type="text" inputmode="decimal" id="pk-v"
       value="${esc(scritto(S.log[giorno]?.peso))}">`);
  w.append(campo);
  w.querySelector('#pk-g').onchange = e => {
    giorno = e.target.value || today();
    w.querySelector('#pk-v').value = scritto(S.log[giorno]?.peso);
  };

  const ok = el('button', 'btn wide pri', 'Salva');
  ok.onclick = () => {
    const n = parseNum(w.querySelector('#pk-v').value);
    if (n == null || n < 25 || n > 300) { toast('Un peso fra 25 e 300 kg'); return; }
    day(giorno).peso = n;
    save(); closeSheet(); route();
  };
  w.append(ok);

  if (S.log[giorno]?.peso != null) {
    const via = el('button', 'btn wide', 'Togli la pesata di quel giorno');
    via.style.marginTop = '8px';
    via.onclick = () => {
      const g = w.querySelector('#pk-g').value || giorno;
      if (S.log[g]) delete S.log[g].peso;
      save(); closeSheet(); route(); toast('Tolta');
    };
    w.append(via);
  }
  const ann = el('button', 'btn wide', 'Annulla');
  ann.style.marginTop = '8px';
  ann.onclick = closeSheet;
  w.append(ann);
  sheet(w);
}

function viewCorpo(v) {
  const k = today(), C = composition(k), TF = D.target_fisico || {};
  ledgerRecord(k);

  /* In cima c'e' il peso, che e' il numero che si scrive tutti i giorni.
     La carta del target che stava qui diceva cose vere ma non chiedeva
     niente: le misure di riferimento restano dove servono davvero — la
     sagoma tratteggiata qui sotto e la colonna "Target" della tabella. */
  v.append(cardPeso(k));
  /* Il mese in versione corta stava qui, e ripeteva il ritmo del peso che la
     carta della previsione dice piu' sotto: il giudizio sta in Andamento, e
     quando non e' in linea lo ricordano gli spunti di Oggi. */

  /* --- figura --- */
  const curM = figMeas(Object.fromEntries(D.misure.map(m => [m.id, lastMeas(m.id)])));
  const cf = el('div', 'card');
  cf.append(el('div', 'bodywrap', bodySVG(curM, TF.misure)));
  // senza riferimento la tratteggiata non c'e', e allora non va nemmeno
  // nominata in legenda: una voce che indica una cosa che non si vede fa
  // cercare un difetto del disegno
  cf.append(el('div', 'legend',
    '<span><i class="sw sw-now"></i>Ora</span>'
    + (TF.misure ? '<span><i class="sw sw-tgt"></i>Riferimento</span>' : '')));
  cf.append(el('p', 'hint',
    'Disegnata sulle tue circonferenze: schematica, serve a leggere le proporzioni.'));
  // la nota sulla provenienza del target segue il target, che ora e' solo qui
  // e nella tabella: presentare come rilevato cio' che e' stimato sarebbe la
  // stessa bugia anche detta in un punto diverso
  if (TF.misure) cf.append(el('p', 'note',
    `La tratteggiata e\' <strong>${esc(TF.nome || 'il fisico di riferimento')}</strong>`
    + (TF.fonte === 'stima' || TF.fonte === 'dichiarazione'
      ? ': numeri dichiarati, non rilevati. Una direzione, non una soglia.' : '.')));
  else {
    cf.append(el('p', 'note',
      'Non hai scelto un fisico di riferimento, quindi c\'e\' solo la tua sagoma. '
      + 'Va benissimo cosi\': il confronto piu\' utile e\' con te di un mese fa.'));
    const bf = el('button', 'btn wide');
    bf.style.marginTop = '4px';
    bf.textContent = 'Scegline uno';
    bf.onclick = () => { if (typeof sheetFisici === 'function') sheetFisici(k); };
    cf.append(bf);
  }
  v.append(cf);

  /* --- composizione --- */
  const cc = el('div', 'card');
  cc.append(el('h2', 'sec', 'Composizione'));
  cc.lastChild.style.marginTop = '0';
  if (C.colloSospetto) {
    cc.append(el('div', 'flag warn',
      `<div class="ico">!</div><div class="grow"><h4>Collo da rimisurare</h4>
       <p>${nf(C.collo, 1)} cm è fuori scala (la norma è 36–40). La stima del grasso
       si regge sulla differenza vita−collo: 7 cm di errore lì valgono 5 punti di
       grasso qui, quindi finché non lo rimisuri non calcolo niente.</p></div>`));
  }
  /* La composizione e' **come si divide il peso**, non il peso: quello sta
     grande in cima alla stessa schermata, e ripeterlo qui era una riga che
     diceva una cosa gia' detta due carte sopra. E i due rapporti — vita su
     altezza, torace su vita — non sono composizione ma proporzioni, e sono
     scesi nella carta delle misure da cui escono. */
  /* **Una sola unita' per riga, e i chili sono chili.**
     La tabella mescolava tre righe in kg e una in percentuale sotto le
     stesse colonne, e "Manca" diceva +4,8 o −6,2 senza dire in cosa. La
     percentuale adesso compare una volta, come titolo; la tabella e' la
     somma che si legge dall'alto in basso — magra piu' grassa fa il peso —
     e la seconda colonna e' il cambio dell'ultimo mese, che e' la domanda
     che si fa guardandola. */
  if (C.bf != null) {
    const cm = typeof cambioComposizione === 'function' ? cambioComposizione(k) : null;
    /* Kg o percentuale si sceglie, e vale per tutta la carta: barre, tabella
       e frase. Il titolo dice la grassa nell'**altra** unita', cosi' nessuno
       dei due numeri sparisce e non stanno mai mischiati in una colonna. */
    const pct = S.settings.compUnita === 'pct';
    
    const seg = el('div', 'seg comp-u');
    for (const [id, lab] of [['kg', 'Chili'], ['pct', 'Percentuale']]) {
      const b = el('button', null, lab);
      b.setAttribute('aria-pressed', String((id === 'pct') === pct));
      b.onclick = () => { S.settings.compUnita = id; save(); route(); };
      seg.append(b);
    }
    cc.append(seg);
    cc.append(el('div', 'cmp-big', pct
      ? `<b class="mono">${nf(C.fm, 1)}<em>kg</em></b><span>di grasso, su ${nf(C.peso, 1)} kg</span>`
      : `<b class="mono">${nf(C.bf, 1)}<em>%</em></b><span>di grasso, su ${nf(C.peso, 1)} kg</span>`));
    cc.append(divisionePeso(C, pct));
    const conT = C.t.peso != null && C.t.bf != null;
    const tFm = conT ? C.t.peso * C.t.bf / 100 : null;
    const tLbm = conT ? (C.t.lbm ?? C.t.peso - tFm) : null;
    const cmp = el('div', 'cmp');
    cmp.append(el('div', 'cmp-h',
      `<span>${pct ? '% del peso' : 'kg'}</span><span>Ora</span><span>Mese</span><span>${conT ? 'Rif.' : ''}</span>`));
    const sg = x => x == null ? '—' : (x > 0.05 ? '+' : x < -0.05 ? '−' : '') + nf(Math.abs(x), 1);
    const rowC = (lab, now, d, tgt, buono, cls = '', si = true) => {
      // il colore e' un giudizio: solo se il cambio esce dall'errore
      const col = d == null || !si || Math.abs(d) < 0.1 ? '' : buono(d) ? 'good' : 'dn';
      cmp.append(el('div', 'cmp-r ' + cls,
        `<span>${lab}</span><span class="mono">${nf(now, 1)}</span>
         <span class="mono ${col}">${sg(d)}</span>
         <span class="mono muted">${tgt == null ? '' : nf(tgt, 1)}</span>`));
    };
    if (pct) {
      const tBf = conT ? tFm / (tFm + tLbm) * 100 : null;
      rowC('Massa magra', 100 - C.bf, cm ? -cm.dBf : null, conT ? 100 - tBf : null, d => d > 0, '', cm?.sicuro.bf);
      rowC('Massa grassa', C.bf, cm?.dBf, tBf, d => d < 0, '', cm?.sicuro.bf);
    } else {
      rowC('Massa magra', C.lbm, cm?.dLbm, tLbm, d => d > 0, '', cm?.sicuro.lbm);
      rowC('Massa grassa', C.fm, cm?.dFm, tFm, d => d < 0, '', cm?.sicuro.fm);
      rowC('Peso', C.peso, cm ? cm.ora.peso - cm.prima.peso : null, conT ? C.t.peso : null,
        () => true, 'tot');
    }
    cc.append(cmp);
    cc.append(el('p', 'hint', cm && !(pct ? cm.sicuro.bf : cm.sicuro.fm || cm.sicuro.lbm)
      ? `Il cambio del mese è più piccolo dell'errore con cui si misura, circa ${
        pct ? nf(CHIARO * cm.err.bf, 1) + ' punti' : nf(CHIARO * cm.err.fm, 1) + ' kg di grasso'}: `
        + 'per ora non si distingue da zero.'
      : cm && pct
      ? `Nell'ultimo mese la quota di grasso e' ${cm.dBf < 0 ? 'scesa' : 'salita'} di ${nf(Math.abs(cm.dBf), 1)} punti. `
        + 'La massa magra in percentuale puo\' salire anche solo perche\' scende il grasso: per sapere '
        + 'se hai messo muscolo guarda i chili.'
      : cm
      ? `Nell'ultimo mese la massa grassa e' ${cm.dFm < 0 ? 'scesa' : 'salita'} di ${nf(Math.abs(cm.dFm), 1)} kg `
        + `e la magra ${cm.dLbm >= 0 ? 'salita' : 'scesa'} di ${nf(Math.abs(cm.dLbm), 1)} kg`
        + (cm.sicuro.fm && cm.sicuro.lbm ? '.' : `, ma ${cm.sicuro.fm ? 'sulla magra' : 'sul grasso'} l'errore è più grande del cambio.`)
        + (conT ? ` Al riferimento mancano ${nf(Math.max(0, C.fm - tFm), 1)} kg di grassa`
          + (tLbm > C.lbm ? ` e ${nf(tLbm - C.lbm, 1)} kg di magra.` : '.') : '')
      : 'Per vedere come cambia serve una misura della vita di almeno un mese fa, '
        + 'oppure due bioimpedenze.'));
  } else if (!C.colloSospetto) {
    cc.append(el('p', 'muted',
      'Servono vita e collo per stimare il grasso, oppure una bioimpedenza. '
      + 'Senza uno dei due qui non c\'e\' niente da dividere.'));
  }

  /* Da dove viene il numero. Fra una misura e una stima la differenza puo'
     essere piu' grande di quella che stai guardando. */
  cc.append(fonteComposizione(C));
  const bBia = el('button', 'btn wide');
  bBia.style.marginTop = '10px';
  bBia.textContent = C.bia ? 'Registra una nuova bioimpedenza' : 'Ho fatto una bioimpedenza';
  bBia.onclick = () => sheetBia(k);
  cc.append(bBia);
  v.append(cc);
  const calc = typeof cardCalcoli === 'function' ? cardCalcoli(k, C) : null;
  if (calc) v.append(calc);

  /* --- misure --- */
  const cm = el('div', 'card');
  cm.append(el('h2', 'sec', 'Misure'));
  cm.lastChild.style.marginTop = '0';
  cm.append(el('p', 'muted', 'Al mattino, a digiuno, sempre nello stesso punto: conta piu\u2019 '
    + 'della precisione del metro.'));
  const fatteOggi = D.misure.filter(m => day(k).misure[m.id] != null).length;
  const giro = el('button', 'btn wide' + (fatteOggi ? '' : ' pri'));
  giro.style.marginBottom = '10px';
  giro.textContent = fatteOggi
    ? `Rifai il giro · ${fatteOggi} su ${D.misure.length} gia\u2019 prese oggi`
    : 'Prendi le misure · una alla volta';
  giro.onclick = () => sheetMisura(D.misure[0], k, D.misure);
  cm.append(giro);
  /* **Tre domande, tre colonne**: quanto misura adesso, quanto si e' mosso
     nell'ultimo mese, e quanto manca al riferimento — con la freccia che dice
     da che parte. Prima l'ultima colonna era "Manca +3,0", che non diceva se
     salire o scendere, e il movimento era un numerino attaccato al nome
     contato dalla prima misura di sempre. Il cambio si colora solo quando
     c'e' un riferimento: verde se va verso, rosso se si allontana. */
  const tb = el('div', 'cmp');
  tb.append(el('div', 'cmp-h', '<span>cm</span><span>Ora</span><span>Mese</span><span>Al rif.</span>'));
  for (const m of D.misure) {
    // il valore corrente deve essere lo stesso che usa la composizione,
    // altrimenti le due tabelle si contraddicono
    const cur = lastMeas(m.id);
    const cmb = typeof cambioMisura === 'function' ? cambioMisura(m.id, k) : null;
    const d = cur != null && m.target != null ? m.target - cur : null;
    const vicino = d != null && Math.abs(d) <= 1;
    const md = cmb?.delta;
    const verso = md == null || Math.abs(md) < 0.3 || d == null || vicino ? ''
      : Math.sign(md) === Math.sign(d) ? 'good' : 'dn';
    const r = el('button', 'cmp-r tap',
      `<span>${esc(m.label)}</span>
       <span class="mono">${cur != null ? nf(cur, 1) : '—'}</span>
       <span class="mono ${verso}">${md == null ? '—'
         : (md > 0.05 ? '+' : md < -0.05 ? '−' : '') + nf(Math.abs(md), 1)}</span>
       <span class="mono ${vicino ? 'good' : 'muted'}">${d == null ? '—'
         : vicino ? '✓' : (d > 0 ? '↑ ' : '↓ ') + nf(Math.abs(d), 1)}</span>`);
    r.onclick = () => sheetMisura(m, k);   // una sola, fuori dal giro
    tb.append(r);
  }
  /* I rapporti stanno qui e non in Composizione: sono proporzioni fra due
     circonferenze, e le circonferenze sono le righe qui sopra. */
  if (C.vitaAltezza || C.toraceVita) {
    const rp = el('div', 'cmp rapp');
    // stesse colonne delle circonferenze: un rapporto non ha "un mese fa"
    // che valga la pena calcolare, e l'ultima colonna dice da che parte
    const rowR = (lab, now, tgt) => {
      if (now == null) return;
      const noT = tgt == null;
      const d = noT ? 0 : tgt - now, vicino = !noT && Math.abs(d) <= Math.abs(tgt) * 0.03;
      rp.append(el('div', 'cmp-r',
        `<span>${lab}</span><span class="mono">${nf(now, 2)}</span><span></span>
         <span class="mono ${vicino ? 'good' : 'muted'}">${noT ? '—' : vicino ? '✓'
           : (d > 0 ? '↑ ' : '↓ ') + nf(Math.abs(d), 2)}</span>`));
    };
    rowR('Vita / altezza', C.vitaAltezza, C.t.vitaAltezza);
    rowR('Torace / vita', C.toraceVita, C.t.toraceVita);
    tb.append(rp);
  }
  cm.append(tb);
  cm.append(el('p', 'hint',
    '↓ 5,6 vuol dire 5,6 cm da togliere per arrivare al riferimento, ↑ da mettere. '
    + 'Il cambio del mese e\' verde quando va verso il riferimento.'));

  /* **Dove ti porta questo ritmo**, in frasi e dentro la carta delle misure.
     Era una pagina a parte con una tabella da quattro colonne, le forbici e
     l'R²: numeri veri, ma la domanda era "sta funzionando?", e la risposta
     sta qui accanto ai numeri da cui nasce. Chiuso, perche' e' una
     proiezione e non una misura. */
  if (typeof proiezioneMisura === 'function') {
    const pr = D.misure.map(m => ({ m, p: proiezioneMisura(m.id) })).filter(x => x.p.ok);
    if (pr.length) {
      const det = el('details', 'fc-det');
      det.append(el('summary', null, '<span>Dove ti porta questo ritmo</span>'
        + `<span class="mono">fra ${ORIZZONTE} giorni</span>`));
      for (const { m, p } of pr) {
        const fermo = Math.abs(p.fra - p.ora) < 0.3;
        let frase = fermo ? `resta intorno a ${nf(p.ora, 1)} cm`
          : `da ${nf(p.ora, 1)} a ${nf(p.fra, 1)} cm, ±${nf(p.banda, 1)}`;
        if (m.target != null && !fermo) {
          const t = typeof tempoAlTarget === 'function' ? tempoAlTarget(p, m.target) : null;
          if (t?.stato === 'ci-sei') frase += ': il riferimento e\' dentro';
          else if (t?.stato === 'lontano') frase += ': si allontana dal riferimento';
        }
        det.append(el('div', 'pv-r', `<b>${esc(m.label)}</b><span>${frase}</span>`));
      }
      det.append(el('p', 'note',
        'E\' la retta sulle tue rilevazioni proseguita di quattro settimane, con la forbice dentro '
        + 'cui ci si aspetta di stare. Una direzione, non una promessa: servono almeno tre misure '
        + 'su due settimane perche\' compaia.'));
      cm.append(det);
    }
  }
  const nota = D.misure.find(m => m.nota);
  if (nota) cm.append(el('p', 'hint', `<strong>${esc(nota.label)}:</strong> ${esc(nota.nota)}.`));
  v.append(cm);

  /* --- il peso: dove sta andando, con il grafico dentro ---
     Erano due carte una sotto l'altra che dicevano il ritmo due volte (il
     titolo della previsione e la pastiglia sotto il grafico) e la media a
     sette giorni una terza, dopo la carta del peso in cima. */
  v.append(forecastCard(k));

  /* L'invito a "Dove stai andando" non c'e' piu': le misure hanno la loro
     proiezione dentro la loro carta, e il giudizio sul mese sta in cima. La
     pagina resta, per la forza e per chi ci arriva da Andamento. */
}

/* =========================================================== previsione
 *
 * Segnalato con tre parole: **"la parte delle previsioni e' incomprensibile"**.
 * Ed era vero, e non perche' i numeri fossero sbagliati: la carta apriva con
 * `Dispendio stimato 2159 kcal/die ±120 · ricalibrato 3 volte`, proseguiva con
 * una tabella intestata `Tendenza · Banda · Δ` e chiudeva con quattro righe di
 * `09-02 → 69,41  reale 69,60  +0,19`. Sono tutti numeri veri, ed e' un
 * cruscotto da motore: chi apre Corpo non chiede **come funziona il filtro**,
 * chiede **dove sta andando**.
 *
 * Adesso l'ordine e' quello della domanda:
 *
 * 1. **la risposta, in italiano** — "stai scendendo di 0,32 kg a settimana" —
 *    e sotto i due numeri che la reggono, fra una settimana e fra un mese;
 * 2. **quanto vale la pesata di domani**, che e' la cosa che fa sbagliare
 *    lettura ogni mattina;
 * 3. **da dove escono quei numeri** — il dispendio e la pagella del motore —
 *    in fondo e dietro un tocco, perche' e' come lo sa, non cosa dice.
 *
 * Le parole al posto delle sigle: "quanto puo' sbagliare" invece di "banda",
 * "quanto cambia" invece di "Δ", "quello che il motore aveva previsto" invece
 * di una freccia. E il verdetto **si rifiuta** quando il ritmo e' dentro il
 * rumore: dire "stai scendendo di 0,02 kg a settimana" e' inventare una
 * direzione che i dati non hanno.
 */
function forecastCard(k) {
  const c = el('div', 'card'), E = energyModel(k), M = D.modello;
  c.append(el('h2', 'sec', 'Dove sta andando il peso'));
  c.lastChild.style.marginTop = '0';

  const w = trendW(k);
  if (w == null) {
    c.append(el('p', 'muted',
      'Serve almeno una pesata. Quello che l\'app prevede e\' la linea di '
      + 'tendenza, non il numero del mattino: quello oscilla di un chilo per '
      + 'acqua e contenuto intestinale, e non contiene informazione.'));
    return c;
  }

  /* **Prima quello che succede, poi quello che succederebbe.**
     Il titolo era il ritmo che avresti *seguendo il piano*, e quello vero
     stava piu' sotto in un riquadro "ma non stai mangiando cosi'": con le
     pesate in discesa il titolo poteva dire "il peso sta fermo". Due risposte
     opposte alla stessa domanda, e la sbagliata era la piu' grande.
     Adesso il titolo e' la retta sulle pesate del mese (`ritmoPeso()`, la
     stessa del verdetto del mese), le tre colonne proseguono quella, e il
     piano e' il confronto sotto. Senza abbastanza pesate si ripiega sul
     modello, alimentato da quello che mangi davvero se c'e'. */
  const R = typeof ritmoPeso === 'function' ? ritmoPeso(k) : { ok: false };
  const ri = realIntake(k);
  const fp = forecast(7, ri ?? D.target.kcal, k);
  const f28 = forecast(28, ri ?? D.target.kcal, k);
  const fPiano = forecast(7, D.target.kcal, k);
  if (R.ok) {
    // le colonne seguono la retta, con la forbice dell'incertezza del ritmo
    // sommata al rumore della tendenza
    const proj = h => {
      const sd = Math.sqrt((R.se * h / 7) ** 2 + (fp.rumore / Math.sqrt(7)) ** 2);
      return { peso: w + R.kgSett * h / 7, delta: R.kgSett * h / 7, banda: 1.96 * sd };
    };
    Object.assign(fp, proj(7), { settimana: R.kgSett });
    Object.assign(f28, proj(28));
  }

  /* --- 1. la risposta --- */
  const rit = R.ok ? R.kgSett : fp.settimana;
  /* Sotto i cinquanta grammi a settimana non si scrive una direzione: e'
     dentro il rumore della bilancia, e un "stai scendendo" li' dentro e' una
     direzione inventata. E' la stessa regola di `tempoAlTarget()`, che si
     rifiuta quando l'intervallo del ritmo contiene lo zero. */
  const fermo = Math.abs(rit) < 0.05;
  const su = rit > 0;
  const fonteRit = R.ok
    ? `Misurato sulle ${R.n} pesate degli ultimi 28 giorni.`
    : ri != null ? 'Stimato da quello che hai mangiato nelle ultime due settimane: servono '
      + 'piu\' pesate per misurarlo.'
    : `Stimato seguendo il piano da ${nf(D.target.kcal)} kcal: servono piu\' pesate per misurarlo.`;
  const ver = el('div', 'fc-ver' + (fermo ? ' fermo' : ''));
  ver.innerHTML = fermo
    ? `<b>Il peso sta fermo</b><span>${fonteRit}</span>`
    : `<b>Stai ${su ? 'salendo' : 'scendendo'} di ${nf(Math.abs(rit), 2)} kg a settimana</b>`
      + `<span>${fonteRit}</span>`;
  c.append(ver);
  c.append(weightCard(k, true));

  const oggi = el('div', 'fc-tre');
  /* Una riga sola sotto il numero, e non due: su un telefono stretto tre
     colonne con dentro una frase diventano tre paragrafi affiancati. */
  const cella = (et, kg, pm, delta) => `<div class="fc-c">
      <span class="et">${et}</span>
      <span class="v mono">${nf(kg, 1)}<em>kg</em></span>
      ${delta == null ? '' : `<span class="d mono">${delta >= 0 ? '+' : '\u2212'}${nf(Math.abs(delta), 1)}`
        + ` \u00b7 \u00b1${nf(pm, 1)}</span>`}
    </div>`;
  oggi.innerHTML = cella('Oggi', w, null, null)
    + cella('Fra una settimana', fp.peso, fp.banda, fp.delta)
    + cella('Fra un mese', f28.peso, f28.banda, f28.delta);
  c.append(oggi);
  c.append(el('p', 'hint',
    'Sotto ogni numero: quanto cambieresti, e <strong>±</strong> di quanto la '
    + 'previsione puo\' sbagliare. Piu\' lontano guardi, piu\' si allarga.'));

  /* Il piano viene dopo, come confronto: il piano e' un'intenzione, quello
     che succede e' un fatto. Si dice solo quando i due ritmi si separano. */
  if (fPiano && D.target.kcal > 0 && Math.abs(fPiano.settimana - rit) > 0.05) {
    const d = el('div', 'fc-vero');
    d.innerHTML = `<b>Seguendo il piano da ${nf(D.target.kcal)} kcal</b>`
      + '<span>il peso '
      + (Math.abs(fPiano.settimana) < 0.05 ? 'starebbe <strong>fermo</strong>'
         : `${fPiano.settimana > 0 ? 'salirebbe' : 'scenderebbe'} di `
           + `<strong>${nf(Math.abs(fPiano.settimana), 2)} kg a settimana</strong>`)
      + (ri != null ? `. Nelle ultime due settimane hai mangiato in media ${nf(ri)} kcal.` : '.')
      + '</span>';
    c.append(d);
  }

  /* --- 2. la pesata di domani --- */
  const rum = fp.rumore;
  c.append(el('div', 'card flat',
    `<div class="eyebrow">La pesata di domani</div>
     <div class="muted">Cadra\' quasi certamente fra
     <strong>${nf(w - 1.96 * rum, 1)}</strong> e <strong>${nf(w + 1.96 * rum, 1)} kg</strong>,
     e dentro quella forbice <strong>non vuol dire niente</strong>: sono
     ${nf(3.92 * rum, 1)} kg di acqua e contenuto intestinale, misurati sulle
     tue pesate. E\' il motivo per cui qui si guarda la media e non il
     mattino.</div>`));

  /* --- 3. come fa a saperlo: in fondo, e chiuso --- */
  const cal = E.n > 0;
  const det = el('details', 'fc-det');
  const sm = el('summary');
  sm.innerHTML = '<span>Come fa a saperlo</span>'
    + `<span class="mono">${nf(E.tdee)} kcal/giorno</span>`;
  det.append(sm);

  det.append(el('p', 'muted',
    `L'app stima che tu spenda <strong>${nf(E.tdee)} kcal al giorno</strong>, `
    + (cal
        ? `e non e\' una formula: e\' <strong>misurato sul tuo bilancio</strong> — `
          + `quanto mangi contro come si muove il peso — e corretto ${E.n} volt`
          + `${E.n === 1 ? 'a' : 'e'} da quando registri. Allenamenti compresi: `
          + 'per questo le calorie bruciate non si sommano da nessuna parte.'
        : `ma per ora e\' solo una <strong>formula</strong> (Mifflin-St Jeor `
          + `${lafTesto(lafAttivo(k).laf)}, ${lafAttivo(k).livello ? lafAttivo(k).livello.n.toLowerCase() : 'il fattore del modello'}`
          + `${lafAttivo(k).fonte === 'dati' ? ' dai tuoi allenamenti e passi' : ''}), non un dato tuo: diventa una misura dopo un paio di `
          + 'settimane di pesate e di pasti registrati.')
    + ` Il margine di questa stima e\' di ±${nf(E.sigma)} kcal.`));

  const L = ledgerScore(k);
  det.append(el('div', 'eyebrow', 'Quanto ci prende'));
  if (!L.n) {
    det.append(el('p', 'muted',
      `Ogni giorno l'app scrive quanto peserai fra una e due settimane, e quando `
      + `la data arriva confronta con la bilancia. Ci sono ${L.aperte} prevision`
      + `${L.aperte === 1 ? 'e' : 'i'} in attesa: la prima pagella compare fra `
      + 'una settimana.'));
  } else {
    det.append(el('p', 'muted',
      `Su ${L.n} prevision${L.n === 1 ? 'e' : 'i'} gia\' verificat`
      + `${L.n === 1 ? 'a' : 'e'} ha sbagliato in media `
      + `<strong>${nf(L.mae, 2)} kg</strong>, e ${nf(L.colpiti * 100)} volte su 100 `
      + 'il peso vero e\' caduto dentro la forbice che aveva dichiarato. '
      + (Math.abs(L.bias) > 0.15
         ? `Sbaglia sempre dalla stessa parte (${L.bias > 0 ? '+' : '\u2212'}`
           + `${nf(Math.abs(L.bias), 2)} kg): il dispendio si sta ancora spostando, `
           + 'e il filtro ha allargato il passo per stargli dietro.'
         : 'Non sbaglia sempre dalla stessa parte, quindi la stima del dispendio '
           + 'e\' assestata.')));
    const t = el('div', 'led');
    t.append(el('div', 'led-r led-h',
      '<span>quando</span><span>diceva</span><span>era</span><span>scarto</span>'));
    for (const x of L.ultime.slice().reverse())
      t.append(el('div', 'led-r' + (x.dentro ? ' ok' : ''),
        `<span class="mono">${x.fatta.slice(5)}</span>
         <span class="mono">${nf(x.previsto, 2)}</span>
         <span class="mono">${nf(x.reale, 2)}</span>
         <span class="mono">${x.errore >= 0 ? '+' : '\u2212'}${nf(Math.abs(x.errore), 2)}</span>`));
    det.append(t);
    det.append(el('p', 'hint', 'Le righe verdi sono quelle in cui il peso vero '
      + 'e\' caduto dentro la forbice.'));
  }
  c.append(det);
  return c;
}

/* ---------------------------------------------------------- grafico */
function weightCard(k, dentro = false) {
  const c = el('div', dentro ? 'peso-graf' : 'card');
  if (!dentro) {
    c.append(el('h2', 'sec', 'Peso'));
    c.lastChild.style.marginTop = '0';
  }
  const days = Object.keys(S.log).filter(x => S.log[x]?.peso != null).sort();
  if (days.length < 2) {
    c.append(el('p', 'muted', 'Servono almeno due pesate. La linea che conterà è la media mobile a 7 giorni, non i singoli punti.'));
    return c;
  }
  const pts = days.map(x => ({ k: x, w: S.log[x].peso }));
  const ma = pts.map(p => ({ k: p.k, w: weightMA(p.k) })).filter(p => p.w);
  /* Il tratteggio prosegue il ritmo vero, come il titolo della previsione
     qui sopra: seguiva il piano, e con le pesate in discesa disegnava una
     linea piatta che smentiva le due carte vicine. */
  const H = 28, ri = realIntake(k), f = forecast(H, ri ?? D.target.kcal, k);
  const Rw = typeof ritmoPeso === 'function' ? ritmoPeso(k) : { ok: false };
  if (f && Rw.ok) {
    f.peso = f.base + Rw.kgSett * H / 7;
    f.banda = 1.96 * Math.sqrt((Rw.se * H / 7) ** 2 + (f.rumore / Math.sqrt(7)) ** 2);
  }
  /* Il riquadro lascia una spalla a sinistra per i chili: senza numeri
     sull'asse la linea dice solo "sale" o "scende", e su un grafico del peso
     la domanda vera e' **di quanto** — mezzo chilo e tre chili disegnano la
     stessa curva se la scala si adatta ai dati, e questa si adatta. */
  const W = 320, HT = 148, PL = 30, PR = 8, PY = 12;
  const span = days.length - 1 + (f ? H : 0);
  const all = pts.map(p => p.w).concat(ma.map(p => p.w));
  if (f) all.push(f.peso + f.banda, f.peso - f.banda);
  const lo = Math.min(...all) - 0.3, hi = Math.max(...all) + 0.3;
  const sx = i => PL + (i / Math.max(span, 1)) * (W - PL - PR);
  const sy = w => PY + (1 - (w - lo) / (hi - lo || 1)) * (HT - PY * 2);
  /* Valori tondi, non l'intervallo diviso in parti uguali: quello produce
     due etichette "69" per due numeri diversi. E' la stessa `niceTicks()` di
     tutti gli altri grafici. */
  const tick = typeof niceTicks === 'function' ? niceTicks(lo, hi, 4) : [];
  const passoT = tick.length > 1 ? Math.abs(tick[1] - tick[0]) : 1;
  const decT = passoT >= 1 ? 0 : 1;
  const griglia = tick.map(val => {
    const y = sy(val).toFixed(1);
    return `<line x1="${PL}" x2="${W - PR}" y1="${y}" y2="${y}"
              stroke="var(--grid)" stroke-width="1"/>
            <text x="${PL - 5}" y="${(+y + 3.4).toFixed(1)}" text-anchor="end"
              fill="var(--ink-3)" font-size="9"
              font-family="var(--mono)">${nf(val, decT)}</text>`;
  }).join('');
  const idx = Object.fromEntries(days.map((x, i) => [x, i]));
  const last = days.length - 1;

  const dots = pts.map((p, i) => `<circle cx="${sx(i).toFixed(1)}" cy="${sy(p.w).toFixed(1)}" r="1.8" fill="var(--ink-3)"/>`).join('');
  const line = ma.map((p, i) => `${i ? 'L' : 'M'}${sx(idx[p.k]).toFixed(1)},${sy(p.w).toFixed(1)}`).join(' ');
  let fc = '';
  if (f) {
    const x0 = sx(last), x1 = sx(last + H), y0 = sy(f.base);
    fc = `<path d="M${x0},${y0} L${x1},${sy(f.peso + f.banda).toFixed(1)}
            L${x1},${sy(f.peso - f.banda).toFixed(1)} Z"
            fill="var(--pine)" opacity=".13"/>
          <path d="M${x0},${y0} L${x1},${sy(f.peso).toFixed(1)}" fill="none"
            stroke="var(--pine)" stroke-width="1.8" stroke-dasharray="4 3"/>`;
  }
  // i punti grezzi uniti da una linea tenue: senza, sembrano sparsi a caso
  // rispetto alla media mobile, che e' una serie diversa
  const grezza = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(p.w).toFixed(1)}`).join(' ');
  c.append(el('div', null, `<svg class="chart" viewBox="0 0 ${W} ${HT}">
    ${griglia}
    ${fc}<path d="${grezza}" fill="none" stroke="var(--ink-3)" stroke-width="1" opacity=".35"/>
    <path d="${line}" fill="none" stroke="var(--pine)" stroke-width="2"
      stroke-linejoin="round" stroke-linecap="round"/>${dots}</svg>`));
  c.append(el('div', 'leg',
    '<span><i style="background:var(--ink-3)"></i>pesata del giorno</span>'
    + '<span><i style="background:var(--pine)"></i>media mobile a 7 giorni</span>'
    + (f ? '<span><i style="background:var(--pine);opacity:.35"></i>previsione</span>' : '')));
  c.lastChild.insertAdjacentHTML('afterend',
    `<div class="hint" style="margin-top:2px">Asse in kg, da ${nf(lo, 1)} a ${nf(hi, 1)}: la scala si adatta ai dati, quindi guarda i numeri e non la pendenza.</div>`);

  const cur = weightMA(days[last]), prev = weightMA(addDays(days[last], -7));
  // dentro la previsione la media e il ritmo li dice gia' il titolo sopra
  if (!dentro) c.append(el('div', 'row between',
    `<span class="muted">Media mobile 7 giorni</span>
     <span class="mono"><strong>${nf(cur, 2)} kg</strong>${prev
       // neutra: era ambra oltre 0,35 kg, cioe' "fuori target" anche quando
       // scendere era proprio l'obiettivo. Se basta lo dice Il mese
       ? ` <span class="pill">${cur - prev >= 0 ? '+' : ''}${nf(cur - prev, 2)}/sett</span>` : ''}</span>`));
  if (!dentro) c.lastChild.style.marginTop = '8px';
  if (f) c.append(el('p', 'hint',
    `Il tratteggio prosegue il ritmo ${Rw.ok ? 'delle pesate dell\'ultimo mese' : 'di quello che mangi'} `
    + `per 28 giorni; l'area e' la forbice al 95%, e si allarga perche' l'incertezza si accumula.`));
  return c;
}

/**
 * Come si divide il peso: magra e grassa, con il target sotto.
 *
 * La tabella dice i tre numeri, ma tre numeri incolonnati non fanno vedere la
 * cosa che conta — che il totale puo' restare fermo mentre le due parti si
 * scambiano. Due barre allineate sulla stessa scala lo fanno vedere e basta.
 * La scala e' condivisa fra "ora" e "target", o confrontarle non direbbe niente.
 */
function divisionePeso(C, pct = false) {
  // senza riferimento la seconda barra non c'e': prima usciva con larghezze NaN
  const conT = C.t.peso != null && C.t.bf != null;
  const tFm = conT ? C.t.peso * C.t.bf / 100 : 0;
  const tLbm = conT ? (C.t.lbm ?? C.t.peso - tFm) : 0;
  // in percentuale ogni barra e' lunga uguale: si confronta come e' divisa
  const max = Math.max(C.peso, tFm + tLbm) || 1;
  const box = el('div', 'dvp');
  const barra = (lab, magra, grassa, cls) => {
    const tutto = pct ? magra + grassa : max;
    const r = el('div', 'dvp-r' + (cls ? ' ' + cls : ''));
    r.innerHTML = `<span class="l">${lab}</span>
      <span class="t">
        <i class="m" style="width:${(magra / tutto * 100).toFixed(1)}%"></i>
        <i class="g" style="width:${(grassa / tutto * 100).toFixed(1)}%"></i>
      </span>
      <span class="v mono">${pct ? nf(grassa / tutto * 100, 1) + '%' : nf(magra + grassa, 1)}</span>`;
    return r;
  };
  box.append(barra('Ora', C.lbm, C.fm));
  if (conT) box.append(barra('Rif.', tLbm, tFm, 'tgt'));
  box.append(el('div', 'leg',
    '<span><i style="background:var(--pine)"></i>massa magra</span>'
    + '<span><i style="background:var(--amber)"></i>massa grassa</span>'));
  return box;
}

/**
 * Da dove viene il numero della composizione.
 *
 * Non e' una nota a pie' di pagina: fra una bioimpedenza e la formula della
 * Marina la differenza puo' essere piu' grande del cambiamento che stai
 * guardando, e leggere "18,4%" senza sapere quale delle due e' vuol dire non
 * sapere cosa si sta leggendo.
 */
function fonteComposizione(C) {
  const p = el('p', 'note');
  if (C.fonte === 'bia') {
    const q = C.bia.eta === 0 ? 'oggi' : C.bia.eta === 1 ? 'ieri'
      : `${C.bia.eta} giorni fa`;
    p.innerHTML = `<strong>Misurata</strong> con una bioimpedenza ${esc(q)}${
      C.bia.dove ? ' (' + esc(C.bia.dove) + ')' : ''}. Una BIA non e' una DEXA e
      risente molto di quanto sei idratato — la stessa persona a due ore di
      distanza puo' uscire con due punti di differenza — ma resta una misura,
      e finche' e' recente vale piu' di una stima da tre circonferenze.
      Dopo ${BIA_GG} giorni torna a valere la formula.`;
    if (C.stima != null) p.innerHTML += ` La formula, sulle tue misure di oggi,
      direbbe ${nf(C.stima, 1)}%.`;
  } else {
    p.innerHTML = `<strong>Stimato</strong> con la formula della Marina USA da
      vita, collo e altezza: ±3-4 punti di errore reale. Serve a vedere la
      direzione, non il valore assoluto.`;
    if (C.bia) p.innerHTML += ` L'ultima bioimpedenza (${esc(C.bia.k)},
      ${nf(C.bia.bf, 1)}%) ha piu' di ${BIA_GG} giorni: resta nello storico,
      ma non descrive piu' il corpo di adesso.`;
  }
  return p;
}

/**
 * Registrare una bioimpedenza.
 *
 * Si chiede **il grasso** e basta come obbligatorio: e' il numero che tutti gli
 * strumenti danno ed e' quello che serve alla composizione. Massa magra,
 * muscolo e acqua sono facoltativi — se la stampa della farmacia li porta si
 * scrivono, e la massa magra dichiarata vince sul calcolo, perche' e' quello
 * che lo strumento misura davvero.
 *
 * La data si sceglie: una BIA la si registra spesso la sera tornando a casa, e
 * segnarla sul giorno sbagliato la fa poi valere trenta giorni dal giorno
 * sbagliato.
 */
function sheetBia(k = today()) {
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Composizione misurata'));
  w.append(el('h2', 'sec', 'Bioimpedenza'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted',
    'Quella della farmacia, della palestra o di una bilancia impedenziometrica. '
    + 'Basta la percentuale di grasso: il resto e\' facoltativo.'));

  const gia = day(k).bia || {};
  const campo = (id, lab, unit, val, ph) => el('div', 'field',
    `<label>${lab}${unit ? ` <span class="muted">(${unit})</span>` : ''}</label>
     <input type="text" inputmode="decimal" id="bia-${id}" value="${val ?? ''}"
       placeholder="${esc(ph || '')}">`);

  const dt = el('div', 'field',
    `<label>Giorno in cui l'hai fatta</label>
     <input type="date" id="bia-k" value="${k}" max="${today()}">`);
  w.append(dt);
  w.append(campo('bf', 'Grasso corporeo', '%', gia.bf, 'per esempio 18,4'));
  const g2 = el('div');
  g2.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:0 10px';
  g2.append(campo('lbm', 'Massa magra', 'kg', gia.lbm),
            campo('mus', 'Massa muscolare', 'kg', gia.mus),
            campo('acqua', 'Acqua', '%', gia.acqua),
            campo('peso', 'Peso segnato', 'kg', gia.peso));
  w.append(g2);
  w.append(el('div', 'field',
    `<label>Dove <span class="muted">(facoltativo)</span></label>
     <input type="text" id="bia-dove" value="${esc(gia.dove || '')}"
       placeholder="Farmacia, palestra, bilancia di casa">`));
  w.append(el('p', 'hint',
    'Se ne fai piu\' di una, falle sempre nelle stesse condizioni: stessa ora, '
    + 'stesso stato di idratazione, prima di allenarti. Fra due BIA fatte in '
    + 'momenti diversi della giornata la differenza e\' quasi tutta acqua, e '
    + 'confrontarle direbbe una cosa che non e\' successa.'));
  w.append(el('p', 'note',
    'Dei numeri qui sopra la composizione usa <strong>solo la percentuale di '
    + 'grasso</strong>, e la applica al tuo peso di oggi. Massa magra, muscolo, '
    + 'acqua e il peso dello strumento restano registrati e servono a '
    + 'confrontare due bioimpedenze fra loro: usarli insieme alla tua pesata '
    + 'mescolerebbe due bilance diverse in due momenti diversi, e la somma '
    + 'delle due parti non farebbe piu\' il tuo peso.'));

  const salva = el('button', 'btn wide pri', 'Salva la bioimpedenza');
  salva.onclick = () => {
    const bf = parseNum($('#bia-bf').value);
    if (!(bf > 2 && bf < 70)) { toast('La percentuale di grasso non torna'); return; }
    const kk = $('#bia-k').value || k;
    if (kk > today()) { toast('Non puoi segnarla su un giorno che non e\' arrivato'); return; }
    const b = { bf };
    for (const [id, campo2] of [['lbm', 'lbm'], ['mus', 'mus'],
                                ['acqua', 'acqua'], ['peso', 'peso']]) {
      const n = parseNum($('#bia-' + id).value);
      if (n > 0) b[campo2] = n;
    }
    const dove = $('#bia-dove').value.trim();
    if (dove) b.dove = dove;
    day(kk).bia = b;
    // il peso segnato dallo strumento non sovrascrive la pesata del giorno:
    // sono due bilance diverse, e la tendenza si regge sull'essere sempre la
    // stessa. Resta dentro la BIA, dove si puo' confrontare
    save(); closeSheet(); route();
    toast('Bioimpedenza registrata');
  };
  w.append(salva);

  /* --- quelle di prima --- */
  const st = tutteBia();
  if (st.length) {
    const c = el('div', 'card flat');
    c.style.marginTop = '14px';
    c.append(el('div', 'eyebrow', st.length === 1 ? 'Una registrata' : st.length + ' registrate'));
    for (const b of st) {
      const r = el('div', 'row between');
      r.style.cssText = 'padding:7px 0;border-bottom:1px solid var(--rule)';
      r.innerHTML = `<span><strong>${nf(b.bf, 1)}%</strong>
        <span class="muted"> ${esc(b.k)}${b.dove ? ' · ' + esc(b.dove) : ''}</span></span>`;
      const x = el('button', 'ico-b');
      x.innerHTML = '&times;';
      x.setAttribute('aria-label', 'Elimina');
      x.onclick = () => {
        if (!confirm(`Eliminare la bioimpedenza del ${b.k}?`)) return;
        delete day(b.k).bia; save(); sheetBia(k); route();
      };
      r.append(x);
      c.append(r);
    }
    if (st.length > 1) {
      const d = st[0].bf - st[st.length - 1].bf;
      c.append(el('p', 'hint',
        `Dalla prima all'ultima: ${d > 0 ? '+' : ''}${nf(d, 1)} punti di grasso. `
        + 'Vale come confronto solo se le condizioni erano le stesse.'));
    }
    w.append(c);
  }

  const ch = el('button', 'btn wide', 'Chiudi');
  ch.style.marginTop = '10px';
  ch.onclick = closeSheet;
  w.append(ch);
  sheet(w);
}

/**
 * Una sagoma neutra con il metro disegnato dove va messo.
 * Le coordinate x e y sono gia' in data/dieta.json su ogni misura, in
 * percentuale del riquadro: finora non le usava nessuno.
 */
function figuraPunto(m) {
  const W = 120, H = 260;
  const y = (m.y / 100 * H).toFixed(1);
  const box = el('div', 'mis-fig');
  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" '
    + 'xmlns="http://www.w3.org/2000/svg" role="img" '
    + 'aria-label="Dove passare il metro per ' + esc(m.label) + '">'
    // una sagoma di riferimento, non una figura in scala: quella sta in Corpo,
    // e qui distrarrebbe da quello che si deve guardare, cioe' la riga
    + '<g fill="none" stroke="var(--rule)" stroke-width="2.4" '
    + 'stroke-linejoin="round" stroke-linecap="round">'
    + '<circle cx="60" cy="21" r="13"/>'
    + '<path d="M60,34 L60,43"/>'
    + '<path d="M42,49 Q60,43 78,49 L84,97 Q80,123 76,151 L44,151 Q40,123 36,97 Z"/>'
    + '<path d="M42,51 L26,105 L22,141"/><path d="M78,51 L94,105 L98,141"/>'
    + '<path d="M48,151 L44,207 L42,247"/><path d="M72,151 L76,207 L78,247"/>'
    + '</g>'
    + '<line x1="14" x2="106" y1="' + y + '" y2="' + y + '" '
    + 'stroke="var(--pine)" stroke-width="2.4" stroke-dasharray="5 4"/>'
    + '<circle cx="' + (m.x / 100 * W).toFixed(1) + '" cy="' + y + '" r="6" '
    + 'fill="var(--pine)"/></svg>';
  return box;
}

/**
 * Il foglio di una misura.
 *
 * Il problema delle circonferenze non e' scrivere il numero: e' prenderlo
 * sempre nello stesso punto. Due centimetri di scarto fra una volta e l'altra
 * sono piu' grandi di qualunque cambiamento reale in un mese, e il grafico
 * delle misure diventa rumore. Per questo qui viene prima COME si misura e
 * dove, e solo dopo il campo.
 *
 * `seq` fa il giro completo: si prendono tutte di fila, senza tornare indietro
 * al menu ogni volta.
 */
function sheetMisura(m, k, seq) {
  const w = el('div'), d = day(k);
  const i = seq ? seq.findIndex(x => x.id === m.id) : -1;
  w.append(el('div', 'eyebrow', seq ? `Misura ${i + 1} di ${seq.length}` : 'Misura'));
  w.append(el('h2', 'sec', esc(m.label)));
  w.lastChild.style.marginTop = '0';

  if (m.come) w.append(el('p', 'muted', esc(m.come)));
  if (m.x != null && m.y != null) w.append(figuraPunto(m));

  /* --- a che punto sei --- */
  const cur = lastMeas(m.id);
  const giorni = Object.keys(S.log).filter(x => S.log[x]?.misure?.[m.id] != null).sort();
  const ultima = giorni[giorni.length - 1];
  const info = el('div', 'read');
  info.innerHTML = (cur != null
      ? `<span><b>${nf(cur, 1)} cm</b> l'ultima volta</span>`
        + (ultima && ultima !== k ? `<span>${ultima}</span>` : '')
      : '<span>Mai presa</span>')
    + (m.target != null ? `<span>target ${nf(m.target, 1)}</span>` : '')
    + (cur != null && m.target != null
      ? `<span>${Math.abs(m.target - cur) <= 1 ? 'ci sei'
        : nf(Math.abs(m.target - cur), 1) + ' cm ' + (m.target > cur ? 'da mettere' : 'da togliere')}</span>`
      : '');
  w.append(info);

  /* --- il campo, con i mezzi centimetri a portata di pollice --- */
  const riga = el('div', 'mis-in');
  const meno = el('button', 'btn', '−');
  const inp = el('input');
  inp.type = 'text'; inp.inputMode = 'decimal'; inp.id = 'm-v';
  inp.value = d.misure[m.id] ?? cur ?? '';
  const piu = el('button', 'btn', '+');
  const passo = v => {
    const n = (parseNum(inp.value) ?? cur ?? 0) + v;
    inp.value = Math.max(0, Math.round(n * 10) / 10);
    controlla();
  };
  meno.onclick = () => passo(-0.5);
  piu.onclick = () => passo(0.5);
  riga.append(meno, inp, el('span', 'u', 'cm'), piu);
  w.append(riga);

  /* Un valore fuori scala e' quasi sempre un metro letto male o una cifra
     saltata, non un corpo cambiato. Non si rifiuta — magari e' vero — ma si
     dice, perche' una misura sbagliata resta nei grafici per mesi e sposta
     anche la stima del grasso. */
  const av = el('div', 'hint');
  w.append(av);
  const controlla = () => {
    const val = parseNum(inp.value);
    const fuori = val != null && m.min != null && (val < m.min || val > m.max);
    if (fuori) {
      av.hidden = false;
      av.innerHTML = `<strong>${nf(val, 1)} cm e' fuori scala</strong> per `
        + `${esc(m.label.toLowerCase())}: di solito sta fra ${m.min} e ${m.max} cm. `
        + 'Ricontrolla il metro. Se e\' giusto, salvalo pure.';
    } else if (m.nota) {
      av.hidden = false; av.textContent = m.nota + '.';
    } else {
      av.hidden = true; av.textContent = '';
    }
  };
  inp.oninput = controlla;
  controlla();

  const salva = poi => {
    const raw = inp.value.trim(), val = parseNum(raw);
    // campo vuoto = cancella; numero valido = salva; scritto male = fermati e
    // dillo, invece di azzerare in silenzio una misura che l'utente credeva
    // di aver aggiornato
    if (raw === '') delete d.misure[m.id];
    else if (val > 0 && val < 300) d.misure[m.id] = val;
    else { toast('Valore non valido'); return; }
    S.model ||= {}; S.model.rev = (S.model.rev || 0) + 1;
    save();
    if (poi) { sheetMisura(poi, k, seq); return; }
    closeSheet(); route();
    toast(seq ? 'Misure aggiornate' : 'Misura salvata');
  };

  if (seq && i >= 0 && i < seq.length - 1) {
    const avanti = el('button', 'btn wide pri', 'Avanti · ' + esc(seq[i + 1].label));
    avanti.onclick = () => salva(seq[i + 1]);
    w.append(avanti);
    const salta = el('button', 'btn wide', 'Salta questa');
    salta.style.marginTop = '8px';
    salta.onclick = () => sheetMisura(seq[i + 1], k, seq);
    w.append(salta);
  } else {
    const b = el('button', 'btn wide pri', seq ? 'Finito' : 'Salva');
    b.onclick = () => salva(null);
    w.append(b);
  }
  sheet(w);
}

/* La vista Sintesi stava qui ed e' stata tolta: rispondeva a "come sta
   andando" con un terzo metro (sette giorni) accanto al mese e alla
   revisione. `analyse()` resta, e i suoi avvisi che nessun altro dice
   stanno sotto Il mese (`cardDaTenereDOcchio()`). */

/* ---------------------------------------------------------- vista SPESA */
function shoppingList() {
  const need = {};
  for (const g of D.settimana)
    for (const s of g.pasti) {
      const p = pasto(s.codice);            // con il piano vuoto lo slot e' libero
      if (!p || !p.ingredienti) continue;
      for (const i of p.ingredienti)
        need[i.alimento] = (need[i.alimento] || 0) + i.qta;
    }
  const byCat = {};
  for (const [nome, q] of Object.entries(need)) {
    const cat = D.alimenti[nome]?.categoria || 'altro';
    (byCat[cat] ||= []).push({ nome, q, unita: D.alimenti[nome]?.unita || 'g' });
  }
  for (const l of Object.values(byCat)) l.sort((a, b) => a.nome.localeCompare(b.nome));
  return byCat;
}

/* viewSpesa e viewDispensa stanno in spesa.js: la lista della spesa e la
   dispensa sono un dominio loro, e questo file era gia' il piu' lungo. */

/* ------------------------------------------------ calendario (notifiche) */
function icsFile() {
  const pad = n => String(n).padStart(2, '0');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Breek//IT',
             'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Breek'];
  const DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  const base = new Date(); base.setHours(0, 0, 0, 0);
  const monday = new Date(base); monday.setDate(base.getDate() - dayIdx(base));
  const ev = (uid, title, hh, mm, rule, alarm) => {
    const st = new Date(monday); st.setHours(hh, mm, 0, 0);
    const f = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
    const en = new Date(st.getTime() + 20 * 60000);
    L.push('BEGIN:VEVENT', `UID:${uid}@dieta`, `DTSTART:${f(st)}`, `DTEND:${f(en)}`,
      `SUMMARY:${title}`, `RRULE:${rule}`,
      'BEGIN:VALARM', `TRIGGER:-PT${alarm}M`, 'ACTION:DISPLAY',
      `DESCRIPTION:${title}`, 'END:VALARM', 'END:VEVENT');
  };
  const slots = {};
  if (usaPiano()) for (const [i, g] of D.settimana.entries())
    for (const s of g.pasti) (slots[`${s.slot}|${s.ora}`] ||= []).push(DAYS[i]);
  let n = 0;
  for (const [key, days] of Object.entries(slots)) {
    const [slot, ora] = key.split('|'), [hh, mm] = ora.split(':').map(Number);
    ev(`meal${n++}`, `${slot}`, hh, mm,
       `FREQ=WEEKLY;BYDAY=${[...new Set(days)].join(',')}`, 10);
  }
  for (const s of D.integratori) {
    const [hh, mm] = (s.ora || '09:30').split(':').map(Number);
    ev(`sup${n++}`, `${s.nome} — ${s.dose}`, hh, mm,
       s.cadenza === 'settimanale' ? 'FREQ=WEEKLY;BYDAY=MO' : 'FREQ=DAILY', 0);
  }
  ev(`weigh${n++}`, 'Pesati (a digiuno, dopo il bagno)', 8, 55, 'FREQ=DAILY', 0);
  ev(`rev${n++}`, 'Revisione settimanale: medie, vita, carichi', 19, 0,
     'FREQ=WEEKLY;BYDAY=SU', 0);
  L.push('END:VCALENDAR');
  return L.join('\r\n');
}

function download(name, text, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  const a = el('a'); a.href = url; a.download = name; document.body.append(a);
  // dieci minuti: su iPhone il file si scrive solo dopo aver scelto dove, e
  // quello delle foto e' grande. In quattro secondi l'indirizzo era gia' morto
  a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 6e5);
}

/**
 * L'anteprima di un backup prima di applicarlo.
 *
 * L'import sostituisce tutto e non si annulla. Chiedere "procedo?" mostrando
 * solo un numero di giorni non basta: due file si assomigliano, e quello
 * sbagliato cancella l'archivio buono. Qui si vede cosa c'e' dentro — profili,
 * intervallo di date, pesate, sedute — e solo dopo si decide.
 */
function sheetImport(grezzo) {
  /* Un file di scambio finito nella porta del backup non e' un errore
     dell'utente: sono due bottoni che chiedono tutti e due un .json, e da
     fuori si somigliano. Il carica-scambio la cortesia la faceva gia' — "e'
     un backup completo, usa l'altro" — e qui mancava: usciva "formato non
     riconosciuto", che e' un vicolo cieco e per giunta falso, perche' il
     formato l'app lo conosce benissimo. Ora non si rimanda a cercare un
     altro bottone: si apre direttamente quello giusto. */
  if (grezzo && typeof SCAMBIO_FMT === 'string' && grezzo.formato === SCAMBIO_FMT
      && typeof sheetCaricaScambio === 'function') {
    toast('Questo e\' un file di piano o schede: te lo apro di la\'');
    sheetCaricaScambio(grezzo);
    return;
  }
  /* Stessa cortesia per il file delle foto: sono tre bottoni che chiedono
     tutti e tre un .json, e da fuori si somigliano. Chi ha scelto un file lo
     vuole importare — sapere quale porta l'app si aspettava non e' un
     problema suo. */
  if (grezzo && typeof FOTO_FMT === 'string' && grezzo.formato === FOTO_FMT
      && typeof sheetFotoBackup === 'function') {
    toast('Questo e\' il file delle foto: te lo apro di la\'');
    sheetFotoBackup();
    return;
  }
  const v2 = grezzo && grezzo.formato === 2 && grezzo.stati;
  const o = v2 ? grezzo : migra(grezzo);
  if (!o) { toast('Formato non riconosciuto'); return; }
  const righe = riassuntoBackup(v2 ? grezzo : o);
  if (!righe.length) { toast('Il file non contiene nessun diario'); return; }

  const w = el('div');
  w.append(el('div', 'eyebrow', 'Cosa c\'e\' nel file'));
  w.append(el('h2', 'sec', v2 ? righe.length + ' profili' : 'Backup di un profilo'));
  w.lastChild.style.marginTop = '0';
  if (grezzo.quando) w.append(el('p', 'muted', 'Esportato il ' + esc(grezzo.quando) + '.'));
  else w.append(el('p', 'muted',
    'Formato vecchio, di prima che il backup portasse tutti i profili: '
    + 'lo leggo lo stesso e lo tratto come un profilo solo.'));

  for (const r of righe) {
    const b = el('div', 'imp-riga');
    b.innerHTML = `<span class="n">${esc(r.nome)}</span>`
      + `<span class="d">${r.giorni} giorni · dal ${esc(r.da || '?')} al ${esc(r.a || '?')}</span>`
      + `<span class="d">${r.pesate} pesate · ${r.sedute} sedute</span>`;
    w.append(b);
  }

  /* --- cosa c'e' adesso, per il confronto --- */
  const ora = loggedDays().length;
  w.append(el('div', 'hint', ora
    ? `Adesso in memoria hai <strong>${ora} giorni</strong> nel profilo aperto. `
      + 'Importare li sostituisce, e non si torna indietro.'
    : 'Adesso non hai nessun giorno registrato: non c\'e\' niente da perdere.'));

  if (ora) {
    const salva = el('button', 'btn wide');
    salva.textContent = 'Prima esporta quello che ho adesso';
    salva.onclick = () => { exportBackup(); toast('Esportato: ora puoi importare'); };
    w.append(salva);
  }

  const ok = el('button', 'btn wide pri', 'Importa e sostituisci');
  ok.style.marginTop = '8px';
  ok.onclick = () => {
    if (v2) {
      // ogni profilo torna nella sua chiave, poi si ricarica: stato, piano e
      // indice dei profili devono cambiare insieme
      for (const p of grezzo.profili.lista) {
        const st = grezzo.stati[p.id];
        if (!st) continue;
        const chiave = p.id === 'principale' ? KEY : KEY + ':' + p.id;
        localStorage.setItem(chiave, JSON.stringify(st));
      }
      salvaProfili(grezzo.profili);
      toast('Importato: ricarico');
      setTimeout(() => location.reload(), 400);
      return;
    }
    S = o; normalize(); fondiPiano(); migraPastiPerSlot(); pinnaPassato();
    save(); closeSheet(); route();
    toast('Backup importato');
  };
  w.append(ok);
  const no = el('button', 'btn wide', 'Annulla');
  no.style.marginTop = '8px';
  no.onclick = closeSheet;
  w.append(no);

  w.append(el('p', 'note',
    'Le foto non sono in questo file. Hanno il loro: si salva e si rimette dal menu, '
    + '«Le foto, a parte».'));
  sheet(w);
}

/* --------------------------------------------------------------- pause */
/** Il foglio dei periodi in pausa. */
function sheetPause() {
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Vacanza, influenza, trasferta'));
  w.append(el('h2', 'sec', 'Giorni che non contano'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted',
    'Una settimana d\'ospedale giudicata col metro di una normale non misura '
    + 'niente: dice solo che e\' andata male, cosa che sapevi. Marcando una pausa '
    + 'i dati restano tutti — si vedono nei grafici e nel diario — ma la revisione '
    + 'settimanale e i punteggi di costanza saltano quei giorni.'));

  const L = pause();
  if (!L.length) w.append(el('p', 'hint', 'Nessuna pausa segnata.'));
  for (const [i, p] of L.entries()) {
    const r = el('div', 'row between');
    r.style.cssText = 'padding:10px 0;border-top:1px solid var(--rule)';
    r.append(el('div', 'grow',
      `<strong>${esc(p.nota || 'Pausa')}</strong>
       <div class="mono muted" style="font-size:11px">dal ${esc(p.dal)}${
         p.al ? ' al ' + esc(p.al) : ' — ancora aperta'}</div>`));
    const x = el('button', 'btn sm', '×');
    x.onclick = () => { L.splice(i, 1); save(); closeSheet(); sheetPause(); };
    r.append(x);
    w.append(r);
  }

  w.append(el('div', 'field',
    `<label>Dal</label><input type="date" id="pa-dal" value="${today()}">`));
  w.append(el('div', 'field',
    `<label>Al (vuoto = ancora in corso)</label><input type="date" id="pa-al">`));
  w.append(el('div', 'field',
    `<label>Cosa</label><input type="text" id="pa-n" placeholder="Vacanza, influenza…">`));
  const b = el('button', 'btn wide pri', 'Aggiungi');
  b.onclick = () => {
    const dal = $('#pa-dal').value, al = $('#pa-al').value || null;
    if (!dal) { toast('Serve almeno la data di inizio'); return; }
    if (al && al < dal) { toast('La fine viene prima dell\'inizio'); return; }
    L.push({ dal, al, nota: $('#pa-n').value.trim() });
    save(); closeSheet(); route(); toast('Segnata');
  };
  w.append(b);
  w.append(el('p', 'note',
    'Non e\' un modo di nascondere le settimane storte: quelle servono, ed e\' da '
    + 'quelle che la revisione impara. E\' per i giorni in cui il piano non era '
    + 'nemmeno in gioco.'));
  sheet(w);
}

/* --------------------------------------------------------------- menu */
/**
 * Il profilo, dalla testata.
 *
 * Al suo posto c'era l'icona della fotocamera, che portava dritta alle foto
 * dei progressi: un solo pezzo dell'app promosso al posto piu' visibile che
 * esiste, mentre "chi sono, quale profilo sto usando, come mi vedo cambiare"
 * non aveva nessuna porta. Le foto stanno qui dentro, dove uno le cerca quando
 * pensa a se stesso, e non in cima a ogni schermata.
 */
function sheetProfilo() {
  const w = el('div');
  const P0 = typeof profili === 'function' ? profili() : { lista: [], attivo: null };
  const nome = D.profilo?.nome || (typeof profiloAttivo === 'function'
    ? profiloAttivo()?.nome : '') || '';

  w.append(el('div', 'eyebrow', 'Profilo'));
  w.append(el('h2', 'sec', nome ? esc(nome) : 'Non hai ancora un nome'));
  w.lastChild.style.marginTop = '0';

  const d = [];
  if (D.profilo?.eta) d.push(D.profilo.eta + ' anni');
  if (D.profilo?.altezza_cm) d.push(nf(D.profilo.altezza_cm) + ' cm');
  const pw = typeof lastWeight === 'function' ? lastWeight() : null;
  if (pw) d.push(nf(pw, 1) + ' kg');
  const gg = loggedDays().length;
  d.push(gg + (gg === 1 ? ' giorno registrato' : ' giorni registrati'));
  w.append(el('p', 'muted', d.join(' · ')));

  /* Le quattro voci del piano portano allo stesso indirizzo e cambiano solo
     il passo, quindi il passo va scelto **prima** di chiedere il disegno: da
     "#/piano" toccare "Ricette" non cambia l'indirizzo, e senza `apri()` il
     foglio si chiudeva lasciando sullo schermo la pagina di prima. */
  const porta = (hash, tab = null) => () => {
    if (typeof pianoTab !== 'undefined') pianoTab = tab;
    apri(hash);
  };

  /* Sei righe di testo tutte uguali si leggono una per una anche quando si
     torna sulla stessa per la decima volta. L'icona a sinistra e' quella che
     fa riconoscere la riga prima di leggerla — ed e' il quadratino da 34 px
     che l'app usa gia' nelle liste di Oggi e dei prodotti, non un disegno
     nuovo per questo foglio. */
  const vai = (t, ic, sub2, fn) => {
    const b = el('button', 'nav-r');
    b.innerHTML = `<span class="ic"></span>
      <span class="body"><span class="t">${esc(t)}</span>
      <span class="d">${esc(sub2)}</span></span><span class="go">›</span>`;
    if (typeof icona === 'function') b.querySelector('.ic').append(icona(ic, { size: 19 }));
    b.onclick = () => { closeSheet(); fn(); };
    w.append(b);
  };

  /* L'ordine e' quello in cui un piano si costruisce e in cui ci si torna:
     prima chi sei, poi come stai cambiando, poi la settimana, le ricette che
     la riempiono e gli ingredienti che compongono le ricette. E ogni voce
     nomina **una** schermata: "Il piano" e "Quello che mangi" erano etichette
     a cui rispondevano tre pagine diverse. */
  vai('Chi sei', 'persona', 'Il tuo rango, i badge, la foto, e i dati su cui si fanno i conti.',
    porta('#/piano', 'profilo'));
  vai('Profilo pubblico', 'persone', 'Come ti vedono gli altri, e cosa scegli di condividere.', porta('#/profilo'));
  vai('Foto dei progressi', 'fotocamera', 'Uno scatto al giorno nella stessa posa: e\' l\'unico modo '
    + 'di vedere un cambiamento che sulla bilancia non si vede.',
    porta('#/foto'));
  /* Il target sta qui e non solo dentro l'elenco dei passi del piano: e' il
     metro con cui l'app giudica ogni giornata, quindi ci si torna spesso e da
     ogni schermata — e finora ci si arrivava scegliendo due volte. */
  vai('Quanto mangiare', 'bersaglio', 'Il tuo target di calorie e macro, e se basta per il tuo obiettivo.',
    porta('#/piano', 'target'));
  if (usaPiano()) {
    vai('Piano settimanale', 'calendario', 'Quale ricetta in quale pasto, nei sette giorni. Da qui '
      + 'escono le barre della scheda Oggi e la lista della spesa.',
      porta('#/piano', 'settimana'));
    vai('Ricette', 'cappello', 'I piatti composti pesando gli ingredienti, con i macro calcolati '
      + 'da soli mentre aggiungi.',
      porta('#/piano', 'pasti'));
  }
  vai('Lista ingredienti', 'list', 'Tutto quello che mangi in un elenco solo, con da dove viene '
    + 'il numero di ognuno. Da qui si aggiunge e si confronta.',
    porta('#/prodotti'));

  /* --- i profili, se ce n'e' piu' di uno --- */
  if (P0.lista.length > 1) {
    const c = el('div', 'card flat');
    c.append(el('div', 'eyebrow', 'Cambia profilo'));
    c.append(el('div', 'muted',
      'Ognuno ha il suo diario, il suo piano, le sue foto e la sua palestra, '
      + 'separati del tutto.'));
    const seg = el('div', 'seg wrap');
    for (const x of P0.lista) {
      const b = el('button', null, x.nome);
      b.setAttribute('aria-pressed', String(x.id === P0.attivo));
      if (x.id !== P0.attivo) b.onclick = () => cambiaProfilo(x.id);
      seg.append(b);
    }
    c.append(seg);
    w.append(c);
  }

  const ch = el('button', 'btn wide pri', 'Chiudi');
  ch.style.marginTop = '12px';
  ch.onclick = closeSheet;
  w.append(ch);
  sheet(w);
}

/* ============================================== il menu dell'app (il ⋯)
 *
 * Erano dieci bottoni larghi quanto lo schermo, ognuno seguito da un
 * paragrafo di tre o quattro righe: perche' esiste il file .ics, perche'
 * nessuna pagina web puo' leggere Salute, cosa succede se svuoti Safari.
 * Sono tutte cose vere e vale la pena averle scritte — ma tutte insieme, a
 * schermo, fanno **un muro di testo davanti a un elenco di dieci voci**, e un
 * elenco che si legge tutto per trovarne una non e' un elenco, e' una pagina.
 *
 * Tre mosse:
 *
 * 1. **la forma delle liste dell'app** — icona a sinistra, nome, una riga
 *    sotto, chevron a destra: la stessa `.nav-r` del menu del profilo, con lo
 *    stesso quadratino da 34 px di Oggi e dei prodotti;
 * 2. **una riga sola per voce**, e dice *cosa fa*, non *perche' esiste*. Il
 *    perche' non si perde: sta gia' dentro la schermata che si apre, che e'
 *    il momento in cui serve — chi tocca "Passi e sonno dal telefono" trova
 *    li' la spiegazione del Comando, e chi non lo tocca non aveva bisogno di
 *    leggerla;
 * 3. **tre gruppi**, perche' dieci voci in fila si scorrono e basta: la spesa,
 *    i tuoi dati, l'app.
 *
 * Quello che resta **fuori** da una riga, ed e' voluto: la data dell'ultimo
 * backup e la versione in uso. Sono **stato**, non descrizione — la prima e'
 * la sola cosa che dice se quella voce ti riguarda oggi — e stanno a destra
 * della riga, dove si leggono scorrendo senza aprire niente.
 */
function sheetMenu() {
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Impostazioni'));
  w.append(el('h2', 'sec', 'L\'app e i tuoi dati'));
  w.lastChild.style.marginTop = '0';

  const days = loggedDays().length;
  const riga = el('p', 'muted',
    `${days} giorn${days === 1 ? 'o' : 'i'} registrat${days === 1 ? 'o' : 'i'} · `
    + `target ${nf(D.target.kcal)} kcal · dati v${D.meta.versione}`);
  w.append(riga);

  const tit = t => { w.append(el('div', 'ai-tit', t)); };
  /**
   * Una voce. `stato` e' quello che si vuole sapere **senza aprire**: quando
   * hai fatto l'ultimo backup, che versione stai usando.
   */
  const vai = (ic, t, d, fn, stato) => {
    const b = el('button', 'nav-r');
    b.innerHTML = '<span class="ic"></span>'
      + `<span class="body"><span class="t">${esc(t)}</span>`
      + `<span class="d">${esc(d)}</span></span>`
      + (stato ? `<span class="st">${esc(stato)}</span>` : '')
      + '<span class="go">\u203a</span>';
    if (typeof icona === 'function') b.querySelector('.ic').append(icona(ic, { size: 19 }));
    b.onclick = fn;
    w.append(b);
    return b;
  };

  /* --- la spesa --- */
  if (usaPiano()) {
    tit('La spesa');
    vai('check', 'Lista della spesa',
      'Il fabbisogno della settimana, in ordine di corsia.',
      () => { closeSheet(); apri('#/spesa'); });
    vai('home', 'Dispensa',
      'Quello che hai in casa si sottrae dalla lista.',
      () => { closeSheet(); apri('#/dispensa'); });
  }

  /* --- i tuoi dati --- */
  tit('I tuoi dati');
  vai('lucchetto', 'Privacy', 'Cosa condividi, e con chi. Si parte da niente.', () => { closeSheet(); apri('#/privacy'); });
  vai('download', 'Esporta il backup',
    'Tutti i profili in un file: diario, piano, palestra, prodotti.',
    () => { const n = exportBackup();
            toast(n > 1 ? n + ' profili esportati' : 'Backup scaricato'); },
    S.settings.backup
      ? 'ultimo ' + (typeof copieData === 'function' ? copieData(S.settings.backup) : S.settings.backup)
      : 'mai fatto');

  /* Le copie automatiche stanno accanto all'export perche' sono la stessa
     cosa fatta da sola: e lo stato a destra dice quando e' stata l'ultima,
     che e' la sola cosa da sapere senza aprire. */
  if (typeof sheetCopie === 'function') {
    const bc = vai('copie', 'Copie automatiche',
      'Ogni tre giorni, qui sul telefono. Si rimettono con un tocco.',
      () => sheetCopie(), '\u2026');
    copieElenco().then(a => {
      const st = bc.querySelector('.st');
      if (st) st.textContent = a[0] ? 'ultima ' + copieData(a[0].quando) : 'nessuna';
    }).catch(() => bc.querySelector('.st')?.remove());
  }

  vai('carica', 'Importa un backup',
    'Prima ti mostra cosa contiene il file, poi chiede conferma.', () => {
      scegliFile('.json,application/json', f => {
        const r = new FileReader();
        r.onload = () => {
          try {
            const grezzo = JSON.parse(r.result);
            // sovrascrivere tutto alla cieca e' il modo piu' rapido di perdere
            // l'archivio: prima si guarda cosa c'e' nel file
            sheetImport(grezzo);
          } catch (e) { toast('File non valido: ' + (e.message || 'illeggibile')); }
        };
        r.readAsText(f);
      });
    });

  /* Che le foto restino fuori dal backup era scritto in fondo al foglio
     dell'IMPORT, cioe' dopo: chi esporta e chiude non lo legge mai. Adesso e'
     il nome stesso della riga, accanto a quella dell'export. */
  vai('immagine', 'Le foto, a parte',
    'Nel backup non ci sono: stanno in un file loro.',
    () => { if (typeof sheetFotoBackup === 'function') sheetFotoBackup(); });

  vai('condividi', 'Passa la dieta o le schede',
    'Un pezzo solo, da dare a qualcuno o al secondo profilo.',
    () => sheetScambio());

  vai('pausa', 'Giorni che non contano',
    'Vacanza o influenza: i dati restano, i punteggi li saltano.',
    () => sheetPause());

  /* --- l'app --- */
  tit('L\'app');
  vai('calendario', 'Promemoria nel Calendario',
    'Un file .ics con pasti, integratori, pesata e revisione.',
    () => { download('breek-promemoria.ics', icsFile(), 'text/calendar');
            toast('Aprilo con Calendario'); });

  vai('telefono', 'Passi e sonno dal telefono',
    'Un Comando iOS li legge e li scrive qui, senza copiarli a mano.',
    () => { closeSheet(); apri('#/salute'); });

  const bv = vai('gira', 'Versione e aggiornamenti',
    'Quale versione stai usando, e se ce n\'e\' una piu\' nuova.',
    () => sheetVersione(), '\u2026');
  /* Una sola lettura per due posti: la riga in testa e lo stato della voce.
     Due `versioneInUso()` in parallelo davano lo stesso numero due volte, e
     bastava che una delle due arrivasse dopo il disegno perche' uno dei due
     posti restasse vuoto. */
  versioneInUso().then(v => {
    const st = bv.querySelector('.st');
    if (!v) { st?.remove(); return; }
    riga.append(' · app ' + v);
    if (st) st.textContent = v.replace('dieta-', '');
  });

  const b = el('button', 'btn wide pri', 'Chiudi');
  b.style.marginTop = '18px';
  b.onclick = closeSheet; w.append(b);
  sheet(w);
}

/* --------------------------------------------------------------- avvio */
async function init() {
  if (typeof recRiprendi === 'function') recRiprendi();
  load();
  try {
    DBASE = await (await fetch('data/dieta.json', { cache: 'no-cache' })).json();
    fondiPiano();       // D = piano di base + modifiche di questo profilo
    // i registri scritti quando la chiave era la ricetta: una volta sola
    migraPastiPerSlot();
    // e quelli che potevano ancora muoversi sotto le mani
    pinnaPassato();
    // il catalogo palestra non e' vitale: se manca, il resto dell'app vive
    try { PD = await (await fetch('data/palestra.json', { cache: 'no-cache' })).json(); }
    catch { PD = null; }
    try { HX = await (await fetch('data/hyrox.json', { cache: 'no-cache' })).json(); }
    catch { HX = null; }
    try { CORPO = await (await fetch('data/corpo.json', { cache: 'no-cache' })).json(); }
    catch { CORPO = null; }
    try { MICRO = await (await fetch('data/micro.json', { cache: 'no-cache' })).json(); }
    catch { MICRO = null; }
    try { SF = await (await fetch('data/sfide.json', { cache: 'no-cache' })).json(); }
    catch { SF = null; }
  } catch {
    $('#view').innerHTML = '<div class="card">Dati non caricati. Serve un server HTTP (anche GitHub Pages): aprire il file da disco non funziona.</div>';
    return;
  }
  // il ⋯ apre le impostazioni e basta: prima passava da una tendina con tre
  // voci, due delle quali portavano dove porta gia' l'icona del profilo
  $('#btn-menu').onclick = sheetMenu;
  $('#btn-profilo').onclick = () => sheetProfilo();
  $('#sheet-backdrop').onclick = closeSheet;
  addEventListener('hashchange', route);
  if (!location.hash) location.hash = '#/oggi';
  route();
  persist();
  registraSW();
  setTimeout(uscRipresa, 900);
  // la copia automatica non compete col primo disegno
  if (typeof copiaSeServe === 'function') setTimeout(copiaSeServe, 1500);
  // gli avvisi della community: una volta all'apertura, e se la rete non c'e' pazienza
  setTimeout(() => socAggiorna().catch(() => {}), 2500);
}
init();

/* ==================================================== prendere la versione nuova
 *
 * Il service worker e' rete-prima, quindi una versione nuova arriva alla prima
 * navigazione. Il guaio e' che su iOS una web app aggiunta alla Home spesso non
 * naviga per niente: riaprendola dall'icona il sistema ripristina il documento
 * che era gia' in memoria, con dentro il JavaScript vecchio. Il worker si
 * aggiorna sotto, la pagina no.
 *
 * E dentro una PWA a schermo intero non c'e' la barra del browser, quindi non
 * c'e' un bottone di ricarica; il pull-to-refresh non c'e' perche' il body ha
 * `overscroll-behavior: none`. Messe insieme le due cose: non esisteva NESSUN
 * modo, dall'interno dell'app, di prendere una versione nuova. Si restava a
 * guardare la copia vecchia convinti che le modifiche non fossero arrivate.
 *
 * Tre pezzi, e il terzo e' quello che conta:
 * 1. a ogni ritorno in primo piano si richiede al browser di ricontrollare sw.js
 * 2. quando un worker nuovo e' pronto compare una striscia con "Ricarica"
 * 3. in Impostazioni c'e' un controllo esplicito, che dice anche quale versione
 *    stai usando: senza quel numero non si puo' nemmeno capire se il problema
 *    e' il telefono o il codice
 *
 * Non si ricarica MAI da soli: la pagina puo' avere sotto un pasto a meta' di
 * inserimento, e una ricarica a sorpresa lo butterebbe via.
 */
let SW_REG = null;

const numeroV = k => +(String(k).match(/v(\d+)/)?.[1] || 0);

/** La versione che stai usando davvero: il nome della cache del worker. */
async function versioneInUso() {
  try {
    const ks = (await caches.keys()).filter(k => k.startsWith('dieta-v'));
    return ks.sort((a, b) => numeroV(a) - numeroV(b)).pop() || null;
  } catch { return null; }
}

/** Quella pubblicata: si legge da sw.js, saltando ogni cache. */
async function versionePubblicata() {
  const r = await fetch('sw.js?v=' + Date.now(), { cache: 'no-store' });
  const t = await r.text();
  return t.match(/const V = '([^']+)'/)?.[1] || null;
}

function bannerAggiornamento() {
  if ($('#upd')) return;
  const b = el('div', 'upd');
  b.id = 'upd';
  b.append(el('span', 'grow', 'C\'e\' una versione nuova dell\'app.'));
  const go = el('button', 'btn sm pri', 'Ricarica');
  go.onclick = () => location.reload();
  const no = el('button', 'btn sm', 'Dopo');
  no.onclick = () => b.remove();
  b.append(go, no);
  document.body.append(b);
}

function registraSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(reg => {
    SW_REG = reg;
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => {
        // "installed" con un controller gia' presente vuol dire versione nuova
        // pronta; senza controller e' la primissima installazione, e li' non
        // c'e' niente da annunciare
        if (nw.state === 'installed' && navigator.serviceWorker.controller)
          bannerAggiornamento();
      });
    });
  }).catch(() => {});

  // riaprendo l'app dall'icona iOS spesso non ricarica niente: e' qui che si
  // chiede al browser di andare a vedere se sw.js e' cambiato
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && SW_REG) SW_REG.update().catch(() => {});
  });
}

/** Il controllo a mano, con il numero di versione in chiaro. */
async function sheetVersione() {
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Versione'));
  w.append(el('h2', 'sec', 'Aggiornamenti'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted',
    'L\'app si aggiorna da sola quando la riapri, ma su iPhone una web app '
    + 'aggiunta alla Home a volte viene solo ripristinata dalla memoria, e resta '
    + 'quella di prima. Qui si controlla e si ricarica a mano.'));

  const riga = el('div', 'read');
  riga.innerHTML = '<span>controllo in corso…</span>';
  w.append(riga);

  const b = el('button', 'btn wide pri', 'Controlla adesso');
  b.style.marginTop = '12px';
  w.append(b);
  const ric = el('button', 'btn wide', 'Ricarica comunque');
  ric.style.marginTop = '8px';
  ric.onclick = () => location.reload();
  w.append(ric);
  w.append(el('p', 'note',
    'Ricaricare non tocca i dati: diario, piano, foto e schede stanno in una '
    + 'memoria separata dal codice dell\'app.'));

  const guarda = async () => {
    riga.innerHTML = '<span>controllo in corso…</span>';
    const [in_uso, pub] = await Promise.all([
      versioneInUso(),
      versionePubblicata().catch(() => null)
    ]);
    if (SW_REG) SW_REG.update().catch(() => {});
    riga.innerHTML = `<span>in uso <b>${esc(in_uso || 'non registrata')}</b></span>`
      + `<span>pubblicata <b>${esc(pub || 'non raggiungibile')}</b></span>`;
    if (pub && in_uso && numeroV(pub) > numeroV(in_uso)) {
      riga.innerHTML += '<span class="mono">c\'e\' una versione nuova</span>';
      bannerAggiornamento();
      b.textContent = 'Ricarica e prendi la nuova';
      b.onclick = () => location.reload();
    } else if (pub && in_uso) {
      riga.innerHTML += '<span class="mono muted">sei aggiornato</span>';
      b.textContent = 'Controlla di nuovo';
      b.onclick = guarda;
    } else {
      b.textContent = 'Riprova';
      b.onclick = guarda;
    }
  };
  b.onclick = guarda;
  sheet(w);
  guarda();
}
