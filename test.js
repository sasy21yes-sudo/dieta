/* I controlli fissi sui motori delicati.
 *
 * Ogni verifica fatta finora era a mano, con una pagina headless costruita e
 * buttata via: funziona una volta e poi non protegge piu' niente. Qui restano.
 * Coprono i punti in cui l'app ha gia' sbagliato almeno una volta — il
 * giudizio sul mese, la previsione che partiva dal piano, la chiave dei pasti,
 * il congelamento del passato, lo scarico che scattava da solo.
 *
 * Gli script dell'app si leggono da index.html, cosi' l'elenco non va tenuto
 * allineato a mano: un file nuovo aggiunto la' viene caricato anche qui.
 */
'use strict';

const RISULTATI = [];
function verifica(nome, cond, dettaglio = '') {
  RISULTATI.push({ nome, ok: !!cond, dettaglio });
}
const vicino = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol;

/* ------------------------------------------------------------- caricamento */
async function caricaApp() {
  const html = await (await fetch('index.html', { cache: 'no-cache' })).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const srcs = [...doc.querySelectorAll('script[src]')].map(s => s.getAttribute('src'));
  doc.querySelectorAll('script').forEach(s => s.remove());
  document.getElementById('app').innerHTML = doc.body.innerHTML;
  for (const src of srcs) await new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => ko(new Error('non carica ' + src));
    document.body.append(s);
  });
  // init() e' asincrona: si aspetta che il piano e il catalogo ci siano
  for (let i = 0; i < 200 && !(typeof D !== 'undefined' && D?.alimenti && typeof PD !== 'undefined' && PD); i++)
    await new Promise(r => setTimeout(r, 50));
}

/** Stato pulito per un caso: diario, impostazioni, palestra. */
function stato({ log = {}, settings = {}, palestra = {} } = {}) {
  S.log = log;
  S.settings = { pianoBase: 'esempio', moduli: { piano: true, hyrox: false }, ...settings };
  S.palestra = palestra;
  S.piano = {};
  S.model = {};
  delete S.badge;
  fondiPiano();
  // le memorie dei motori sono indicizzate su conteggi: fra un caso e l'altro
  // possono coincidere, e risponderebbero coi numeri del caso prima
  if (typeof _ffCache !== 'undefined') _ffCache.clear();
  if (typeof _trCache !== 'undefined') _trCache.clear();
  _mkey = null;
  if (typeof _lafKey !== 'undefined') _lafKey = null;
}

/** Pesate al ritmo dato (kg a settimana) per n giorni, con un rumore fisso. */
function pesate(kgSett, n = 28, w0 = 72, saltaOgni = 0) {
  const log = {};
  const rum = [0.3, -0.2, 0.1, -0.4, 0.2, 0, -0.1, 0.35, -0.25, 0.05];
  for (let i = n - 1; i >= 0; i--) {
    if (saltaOgni && i % saltaOgni) continue;
    const k = addDays(today(), -i);
    log[k] = { pasti: {}, extra: [], peso: +(w0 + kgSett * (n - 1 - i) / 7 + rum[i % 10]).toFixed(2) };
  }
  return log;
}
/** Un giorno registrato con una voce fuori piano da tante kcal. */
function mangia(log, kcal, p = 120, n = 28) {
  for (let i = 1; i <= n; i++) {
    const k = addDays(today(), -i);
    log[k] ||= { pasti: {}, extra: [] };
    log[k].extra.push({ nome: 'giornata', kcal, p, c: 250, g: 70, fibre: 30 });
  }
  return log;
}
const cut = { obiettivo: { id: 'cut', pct: -0.005 } };

/* ------------------------------------------------------------------- casi */
function casiMese() {
  // il ritmo misurato
  stato({ log: pesate(-0.35), settings: cut });
  const R = ritmoPeso();
  verifica('ritmoPeso ritrova il ritmo vero', R.ok && vicino(R.kgSett, -0.35, 0.06),
    R.ok ? nf(R.kgSett, 3) : R.perche);

  // le cinque risposte di un obiettivo di perdita
  const casi = [[-0.36, 'linea'], [-0.05, 'lento'], [0.25, 'opposto'], [-0.8, 'veloce']];
  for (const [r, atteso] of casi) {
    stato({ log: pesate(r), settings: cut });
    const g = giudizioMese();
    verifica(`perdere grasso a ${r} kg/sett: "${atteso}"`, g.stato === atteso, g.stato);
  }
  stato({ log: pesate(-0.35, 28, 72, 7), settings: cut });
  verifica('quattro pesate in un mese: servono dati', giudizioMese().stato === 'dati');
  stato({ log: pesate(-0.35) });
  verifica('senza obiettivo: chiede di sceglierlo', giudizioMese().stato === 'libero');
  stato({ log: pesate(0.02), settings: { obiettivo: { id: 'ricomp', pct: 0 } } });
  verifica('ricomposizione col solo peso fermo: dice che non basta', giudizioMese().stato === 'meta'
    && /vita/i.test(giudizioMese().azione.t), giudizioMese().stato);

  // la cosa da fare: prima il piano seguito, poi il piano cambiato
  stato({ log: mangia(pesate(-0.02), 3000), settings: cut });
  verifica('troppo lento mangiando sopra il target: torna al target',
    /Torna al target/.test(giudizioMese().azione.t), giudizioMese().azione.t);
  stato({ log: mangia(pesate(-0.02), 2482), settings: cut });
  const az = giudizioMese().azione;
  verifica('troppo lento seguendo il target: propone un passo, non lo applica',
    /150/.test(az.t) && typeof az.go === 'function', az.t);
  verifica('nessuna azione suggerisce di saltare pasti o digiunare',
    !/salt|digiun|compens/i.test(JSON.stringify(az)));
}

function casiPrevisione() {
  // il titolo e' il ritmo vero, non quello del piano
  stato({ log: mangia(pesate(-0.35), 2000), settings: cut });
  const t = forecastCard(today()).textContent;
  verifica('la previsione apre con il ritmo misurato', /Stai scendendo/.test(t) && /pesate/.test(t),
    t.slice(0, 90));
}

function casiAttivita() {
  stato({ palestra: { cardio: { [today()]: [
    { tipo: 'corsa', durata_s: 1800 }, { tipo: 'camminata', durata_s: 1800 }] },
    sessioni: { [today()]: { serie: [{ ex: 'panca-piana', kg: 60, reps: 8, rir: 2 }] } } } });
  const A = attivitaGiorni([today()]);
  verifica('un minuto intenso vale due moderati', vicino(A.eq, 90, 0.5), nf(A.eq));
  verifica('i pesi contano come giorno di forza, non come minuti', A.forza === 1 && A.int === 30);
}

function casiMisure() {
  const log = {};
  log[addDays(today(), -30)] = { misure: { vita: 86, collo: 37.5 } };
  log[addDays(today(), -2)] = { misure: { vita: 84.6, collo: 37.5 } };
  stato({ log });
  const c = cambioMisura('vita');
  verifica('il cambio del mese confronta con almeno tre settimane prima',
    c && vicino(c.delta, -1.4, 0.01), c && nf(c.delta, 2));
  const log2 = {};
  log2[addDays(today(), -9)] = { misure: { vita: 85 } };
  log2[addDays(today(), -2)] = { misure: { vita: 84.6 } };
  stato({ log: log2 });
  verifica('due misure a una settimana non fanno un mese', cambioMisura('vita').delta === null);

  // composizione: con la stessa vita non c'e' un cambio da dichiarare
  const log3 = pesate(-0.35, 40);
  log3[addDays(today(), -39)].misure = { vita: 85, collo: 37.5 };
  stato({ log: log3 });
  verifica('stessa vita, nessun cambio di composizione inventato', cambioComposizione() === null);
}

function casiDiario() {
  stato({});
  const k = addDays(today(), -3);
  const slots = slotsGiorno(k).filter(s => s.codice && pasto(s.codice));
  verifica('il piano di esempio ha pasti per il test', slots.length > 1);
  if (slots.length < 2) return;

  // le pastiglie del "dove" usano la chiave del pasto, non la ricetta
  const f = campoDove(slots, { code: null }, '');
  const chiavi = [...f.querySelectorAll('button')].map(b => b.dataset.c).filter(Boolean);
  verifica('il "dove" indirizza il pasto (chiaveP), non la ricetta',
    chiavi.length === slots.length && chiavi.every((c, i) => c === chiaveP(slots[i])),
    chiavi.slice(0, 2).join(', '));

  // il passato non si muove quando si corregge una ricetta
  const s = slots[0], sid = chiaveP(s), d = day(k);
  d.pasti[sid] = true; congelaPasto(sid, k);
  const prima = consumed(k).kcal;
  const nuova = JSON.parse(JSON.stringify(D.pasti[s.codice]));
  nuova.ingredienti[0].qta *= 3; nuova.macro = macroDaIngredienti(nuova.ingredienti);
  S.piano.pasti = { [s.codice]: nuova }; fondiPiano();
  verifica('correggere una ricetta non riscrive una giornata spuntata',
    vicino(consumed(k).kcal, prima, 0.5), `${nf(prima)} → ${nf(consumed(k).kcal)}`);

  // una spunta tolta sparisce, non diventa false
  delete d.pasti[sid]; scongelaPasto(sid, k);
  verifica('togliere la spunta non lascia chiavi a false',
    !Object.values(d.pasti).some(v => v === false));
}

function casiScarico() {
  // dieci settimane regolari, carichi in salita: niente scarico da un segnale solo
  const sessioni = {};
  for (let i = 70; i >= 0; i--) {
    const k = addDays(today(), -i);
    if (![1, 3, 5].includes(new Date(k).getDay())) continue;
    const kg = 50 + (70 - i) * 0.1;
    sessioni[k] = { serie: [
      { ex: 'panca-piana', kg, reps: 8, rir: 2 }, { ex: 'panca-piana', kg, reps: 8, rir: 2 },
      { ex: 'squat', kg: kg + 20, reps: 8, rir: 2 }, { ex: 'squat', kg: kg + 20, reps: 8, rir: 2 }] };
  }
  stato({ palestra: { sessioni } });
  const sc = scaricoConsigliato();
  verifica('volume regolare e forza in salita: nessuno scarico obbligato',
    sc.dati && !sc.serve, `serve=${sc.serve} filata=${sc.filata}`);
}

/** Gli spunti di oggi: nascono dai numeri, si fanno con un tocco. */
function casiSpunti() {
  const k = today();
  stato({ settings: { moduli: { piano: false, hyrox: false }, ...cut } });
  day(k).extra.push({ nome: 'colazione', kcal: 400, p: 15, c: 60, g: 10, fibre: 5 });
  const S0 = spuntiOggi(k);
  const pr = S0.lista.find(s => s.id === 'proteine');
  verifica("mancano proteine: lo spunto c'e' e porta tre proposte", pr && pr.proposte.length === 3,
    pr ? pr.t : S0.lista.map(s => s.id).join(','));
  if (pr) {
    verifica('le proposte sono porzioni da mangiare (20-250 g, fino a ~30 g di proteine)',
      pr.proposte.every(x => x.qta >= 20 && x.qta <= 250 && x.pq <= 40));
    const p0 = consumed(k).p;
    aggiungiProposta(k, pr.proposte[0]);
    verifica('un tocco su una proposta la registra', consumed(k).p > p0 + 5,
      `${nf(p0)} -> ${nf(consumed(k).p)}`);
  }
  verifica('nessuno spunto suggerisce di saltare pasti, digiunare o compensare',
    !/salt|digiun|compens/i.test(JSON.stringify(spuntiOggi(k).lista.map(s => [s.t, s.d]))));
  verifica("settimana senza attivita': piu' di uno spunto calcolato", spuntiOggi(k).tutti >= 2);
  const c = cardSpunti(k);
  verifica('la carta degli spunti si disegna senza parole rotte', !/NaN|undefined|\bnull\b/.test(c.textContent));
}

/** Dal calendario un allenamento si aggiunge, si corregge e si toglie. */
function casiCalendario() {
  const ieri = addDays(today(), -1), l_altro = addDays(today(), -2);
  const conferma = window.confirm;
  window.confirm = () => true;
  try {
    stato({ palestra: { cardio: { [ieri]: [{ id: 'c1', tipo: 'camminata', durata_s: 1800 }] },
      sessioni: { [ieri]: { serie: [{ ex: 'panca-piana', kg: 60, reps: 8, rir: 2 }] } } } });

    sheetRiassuntoGiorno(ieri);
    verifica('il resoconto di un giorno con pesi mostra anche il cardio, e si tocca',
      !!document.querySelector('#sheet-body .gd-cardio'));
    verifica('il resoconto ha "Elimina la seduta"',
      [...document.querySelectorAll('#sheet-body button')].some(b => /Elimina la seduta/.test(b.textContent)));

    sheetCardioModifica(ieri, 0);
    document.querySelector('#sheet-body #cm-min').value = '45';
    document.querySelector('#sheet-body #cm-k').value = l_altro;
    document.querySelector('#sheet-body [data-t="corsa"]').click();
    [...document.querySelectorAll('#sheet-body button')].find(b => b.textContent === 'Salva').click();
    const spostata = cardioDi(l_altro)[0];
    verifica('una sessione si corregge e si sposta di giorno',
      !cardioDi(ieri).length && spostata?.durata_s === 2700 && spostata?.tipo === 'corsa',
      JSON.stringify(spostata));
    verifica('le calorie si ricalcolano sul tipo nuovo', spostata?.kcal === kcalCardio(spostata));

    eliminaSeduta(ieri);
    verifica('una seduta di pesi si elimina', !P().sessioni[ieri]);
  } finally {
    window.confirm = conferma;
    if (typeof closeSheet === 'function') closeSheet();
  }
}

/** Il grafico degli errori regge gli errori negativi, e la pagella giudica la previsione mostrata. */
function casiPrevisioni() {
  const prev = [];
  const err = [0.3, -0.4, 0.1, -0.2, 0.5, -0.6, 0.05];
  err.forEach((e, i) => {
    const t = addDays(today(), -10 + i);
    prev.push({ fatta: addDays(t, -7), h: 7, target: t, previsto: 70, reale: 70 + e, errore: e,
                banda: 0.45, dentro: Math.abs(e) <= 0.45 });
    prev.push({ fatta: addDays(t, -14), h: 14, target: t, previsto: 70, reale: 70 + e, errore: e,
                banda: 0.6, dentro: true });
  });
  const c = chartErrori(prev, { mae: 0.3, colpiti: 0.7 });
  const rect = [...c.querySelectorAll('svg rect')].filter(r => r.getAttribute('rx') === '2');
  const svgH = 140;
  verifica('errori: una barra per previsione a una settimana, non due per data', rect.length === err.length,
    rect.length + ' barre');
  verifica('errori: anche le barre negative stanno dentro il disegno',
    rect.every(r => +r.getAttribute('y') >= 0 && +r.getAttribute('y') + +r.getAttribute('height') <= svgH));
  verifica('errori: fuori dalla forbice e\' ambra, dentro e\' verde',
    rect.some(r => r.getAttribute('fill') === 'var(--amber)') && rect.some(r => r.getAttribute('fill') === 'var(--pine)'));

  // il registro salva la previsione sul ritmo vero, non quella del piano
  stato({ log: mangia(pesate(-0.35), 2000), settings: cut });
  ledgerRecord(today());
  const p7 = S.model.prev.find(p => p.fatta === today() && p.h === 7);
  const w = trendW(today()), R = ritmoPeso(today());
  verifica('la pagella registra la previsione che la carta mostra (ritmo misurato)',
    p7 && vicino(p7.previsto, w + R.kgSett, 0.02), p7 && `${nf(p7.previsto, 2)} vs ${nf(w + R.kgSett, 2)}`);
}

/** Il piano settimanale dell'assistente: contesto pieno ma aggregato, risposta controllata, applica e torna. */
function casiGeneraSettimana() {
  const log = mangia(pesate(-0.1, 28, 70), 2400);
  for (let i = 1; i <= 28; i++) if (i % 7 < 4) log[addDays(today(), -i)].allenamento = true;
  stato({ log, settings: { obiettivo: { id: 'ricomp', pct: 0 } } });
  const pref = { di_piu: ['tofu'], di_meno: ['pasta di semola'], mai: ['arachidi'], note: 'vegano' };
  const r = ai.richiesta('generaSettimana', { modo: 'misto', preferenze: pref });
  const ctx = JSON.parse(r.utente.slice(r.utente.indexOf('Contesto:') + 9));
  verifica('la domanda porta abitudini, allenamento, corpo, struttura e gusti',
    ctx.abitudini?.introito_medio?.kcal > 0 && ctx.attivita?.sedute_settimana > 0
    && ctx.corpo?.peso_tendenza_kg > 0 && ctx.struttura?.length === 7
    && ctx.preferenze?.mai?.[0] === 'arachidi' && ctx.obiettivo?.proposta_app?.kcal > 0,
    Object.keys(ctx).join(','));
  const date = (r.utente.match(/\d{4}-\d{2}-\d{2}/g) || []).length;
  verifica('il diario giorno per giorno non esce: nessuna data nella domanda', date === 0, date + ' date');

  // una risposta: un alimento nuovo, una ricetta nuova, una con le arachidi
  const sl = D.settimana[0].pasti.map(s => s.slot);
  const azioni = [
    { tipo: 'creaAlimento', nome: 'lupini', unita: 'g', kcal: 119, p: 16.4, c: 7.2, g: 2.4, fibre: 4.8 },
    { tipo: 'creaAlimento', nome: 'tempeh', unita: 'g', kcal: 999, p: 1, c: 1, g: 1, fibre: 0 },
    { tipo: 'creaRicetta', codice: 'ai-bowl', nome: 'Bowl di tempeh', macro: { kcal: 9999 },
      ingredienti: [{ alimento: 'lupini', qta: 120 }, { alimento: 'tempeh', qta: 100 }, { alimento: 'riso', qta: 80 }] },
    { tipo: 'creaRicetta', codice: 'ai-satay', nome: 'Satay',
      ingredienti: [{ alimento: 'tofu', qta: 150 }, { alimento: "burro d'arachidi", qta: 30 }] }
  ];
  for (let gi = 0; gi < 7; gi++) sl.forEach((s, si) =>
    azioni.push({ tipo: 'assegnaPasto', giorno: gi, slot: s, codice: si === 1 ? 'ai-bowl' : si === 3 ? 'ai-satay' : 'C1' }));
  const res = ai.valida('generaSettimana', JSON.stringify({ verdetto: 'ok', azioni }),
    { modo: 'misto', preferenze: pref });
  const P = res.piano;
  const bowl = P.ricette.find(x => x.nome === 'Bowl di tempeh');
  verifica('la ricetta nuova usa l\'alimento creato nella stessa risposta, coi macro rifatti dall\'app',
    bowl && P.alimenti.length === 1 && P.alimenti[0].nome === 'lupini' && P.alimenti[0].fonte === 'stima'
    && vicino(bowl.macro.kcal, 1.2 * 119 + D.alimenti.tempeh.kcal + 0.8 * D.alimenti.riso.kcal, 1), bowl ? nf(bowl.macro.kcal) : 'manca');
  verifica('un ingrediente in "mai" scarta la ricetta e lascia il pasto vuoto, dicendolo',
    !P.ricette.some(x => x.nome === 'Satay') && P.giorni[0].pasti[3].codice === null
    && res.avvisi.some(a => /arachidi/.test(a)) && res.avvisi.some(a => /senza ricetta/.test(a)),
    res.avvisi.join(' | '));

  // C1 contiene burro d'arachidi: anche le ricette che hai gia' passano dal filtro
  verifica('una ricetta che hai gia\' con un ingrediente in "mai" non viene assegnata',
    P.giorni[0].pasti[0].codice === null);

  // "olio evo" e' il tuo "olio EVO": le maiuscole non scartano una ricetta
  const ev = ai.valida('generaSettimana', JSON.stringify({ azioni: [
    { tipo: 'creaRicetta', codice: 'ai-x', nome: 'Riso all\'olio', ingredienti: [
      { alimento: 'olio evo', qta: 10 }, { alimento: 'riso', qta: 80 }] },
    { tipo: 'assegnaPasto', giorno: 0, slot: sl[1], codice: 'ai-x' }] }), { modo: 'salvati' });
  const sola = ai._azione({ tipo: 'creaRicetta', nome: 'y',
    ingredienti: [{ alimento: 'Olio Evo', qta: 10 }] }, []);
  verifica('un alimento scritto con altre maiuscole si riconosce, nella settimana e nella ricetta singola',
    ev.piano.ricette[0]?.ingredienti[0].alimento === 'olio EVO' && sola?.ingredienti[0].alimento === 'olio EVO',
    ev.avvisi.join(' | '));

  // un alimento a pezzi: la domanda lo dice, la risposta va al multiplo giusto
  piano().alimenti.tempeh = { ...D.alimenti.tempeh, pezzo: 75 };
  fondiPiano();
  const rq = ai.richiesta('generaSettimana', { modo: 'misto' });
  const ctxP = JSON.parse(rq.utente.slice(rq.utente.indexOf('Contesto:') + 9));
  const tp = ai.valida('generaSettimana', JSON.stringify({ azioni: [
    { tipo: 'creaRicetta', codice: 'ai-t', nome: 'Tempeh e riso', ingredienti: [
      { alimento: 'tempeh', qta: 170 }, { alimento: 'riso', qta: 80 }] },
    { tipo: 'assegnaPasto', giorno: 0, slot: sl[1], codice: 'ai-t' }] }), { modo: 'misto' });
  verifica('il tempeh a pezzi da 75 g: la domanda lo dice, 170 g diventano 150 e lo si avvisa',
    ctxP.alimenti.find(a => a.nome === 'tempeh')?.pezzo_g === 75
    && tp.piano.ricette[0]?.ingredienti[0].qta === 150 && tp.avvisi.some(a => /pezzi da 75/.test(a)),
    tp.avvisi.join(' | '));
  delete piano().alimenti.tempeh; fondiPiano();

  // tre "Spuntino" nello stesso giorno: ognuno prende il suo, nell'ordine
  const sett = JSON.parse(JSON.stringify(D.settimana));
  sett[5].pasti = [{ slot: 'Spuntino', ora: null, codice: null }, { slot: 'Spuntino', ora: null, codice: null },
                   { slot: 'Pranzo', ora: '13:00', codice: null }, { slot: 'Spuntino', ora: '16:30', codice: null }];
  piano().settimana = sett; fondiPiano();
  const tre = ai.valida('generaSettimana', JSON.stringify({ azioni: [
    { tipo: 'assegnaPasto', giorno: 5, slot: 'Spuntino', codice: 'S1' },
    { tipo: 'assegnaPasto', giorno: 5, slot: 'Spuntino', codice: 'S2' },
    { tipo: 'assegnaPasto', giorno: 5, slot: 'Pranzo', codice: 'P1' },
    { tipo: 'assegnaPasto', giorno: 5, slot: 'Spuntino', codice: 'S6' }] }), {});
  verifica('tre pasti con lo stesso nome prendono tre ricette, non una sopra l\'altra',
    tre.piano.giorni[5].pasti.map(s => s.codice).join() === 'S1,S2,P1,S6',
    tre.piano.giorni[5].pasti.map(s => s.codice).join());
  delete piano().settimana; fondiPiano();

  // applicata, e poi tolta
  const prima = JSON.stringify(D.settimana.map(g => g.pasti.map(s => s.codice)));
  pgS = { passo: 'piano', modo: 'misto', prop: res, fatto: false };
  pgApplica();
  verifica('applicata: la settimana usa la ricetta nuova, che e\' nel piano con i suoi macro',
    D.settimana[2].pasti[1].codice === bowl.codice && D.pasti[bowl.codice]?.macro?.kcal > 0
    && D.alimenti.lupini?.fonte === 'stima' && D.alimenti.tempeh.kcal !== 999);
  pgAnnulla();
  verifica('"torna alla settimana di prima" la rimette com\'era',
    JSON.stringify(D.settimana.map(g => g.pasti.map(s => s.codice))) === prima);
}

/** I target dell'obiettivo: peso di tendenza, e il fattore di attivita' di chi li usa. */
function casiTarget() {
  // l'ultima pesata gonfiata d'acqua non sposta la proposta
  const log = pesate(0, 21, 70);
  log[today()] = { pasti: {}, extra: [], peso: 73.5 };
  stato({ log, settings: { obiettivo: { id: 'ricomp', pct: 0 } } });
  const pc = pianoCalorico('ricomp');
  verifica('le proteine dell\'obiettivo vengono dal peso di tendenza, non dall\'ultima pesata',
    vicino(pc.peso, trendW(today()), 0.01) && pc.macro.p < Math.round(73.5 * 2.2), `peso ${nf(pc.peso, 1)}, P ${pc.macro.p}`);

  // senza allenamenti ne' passi resta il fattore del modello
  stato({ log: pesate(0, 21, 70) });
  verifica('senza dati di attivita\' il fattore e\' quello del modello',
    lafAttivo().fonte === 'modello' && lafAttivo().laf === D.modello.laf);

  // quattro allenamenti a settimana: attivo, e la proposta sale di conseguenza
  const lg = pesate(0, 28, 70);
  for (let i = 0; i < 28; i++) if (i % 7 < 4) (lg[addDays(today(), -i)] ||= { pasti: {}, extra: [] }).allenamento = true;
  stato({ log: lg });
  const L = lafAttivo();
  const bmr = bmrDi(pesoConti(), D.profilo.altezza_cm, D.profilo.eta, D.profilo.sesso);
  verifica('quattro allenamenti a settimana: livello attivo (×1,55)', L.fonte === 'dati' && L.laf === 1.55,
    `${L.fonte} ${L.laf}`);
  verifica('il mantenimento proposto usa quel fattore', vicino(pianoCalorico('mant').tdee, bmr * 1.55, 2),
    `${pianoCalorico('mant').tdee} contro ${Math.round(bmr * 1.55)}`);

  // il livello scelto vince su quello dedotto, e arriva al dispendio di partenza
  piano().profilo.attivita = 'molto';
  fondiPiano();
  verifica('il livello scelto vince: molto attivo (×1,725) anche nel dispendio di partenza',
    lafAttivo().laf === 1.725 && vicino(priorTDEE(), bmr * 1.725, 2), nf(priorTDEE()));
}

/** Aggiusta i macro: sposta quello scelto, tiene fermo il resto, scrive quello che dice. */
function casiLeve() {
  verifica('il sistema 3x3 si risolve esatto',
    JSON.stringify(levSolve([[2, 1, 0], [1, 3, 1], [0, 1, 4]], [3, 5, 5]).map(x => +x.toFixed(6))) === '[1,1,1]');

  stato();
  const ric = JSON.stringify(D.pasti);
  for (const [id, dv] of [['p', 10], ['c', -20], ['g', -6]]) {
    const r = leveGiorno(0, id, dv, 'altri');
    const m = [...r.porzioni, ...r.nuovi, ...r.ricette].find(x => x.buona);
    const altri = LEV_VOCI.filter(v => v.id !== id);
    verifica(`${id} ${dv > 0 ? '+' : ''}${dv}: si sposta e gli altri due restano fermi`,
      m && vicino(m.d[id], dv, levVoce(id).tol * 2) && altri.every(v => Math.abs(m.d[v.id]) <= v.tol * 2),
      m ? JSON.stringify(m.d) : 'nessuna proposta');
  }
  const k = leveGiorno(0, 'p', 10, 'kcal');
  const mk = k.porzioni.find(x => x.buona);
  verifica('proteine +10 a calorie ferme: le calorie non si muovono',
    mk && vicino(mk.d.p, 10, 4) && Math.abs(mk.d.kcal) <= 2 * LEV_TOL_KCAL, mk ? JSON.stringify(mk.d) : 'nessuna');

  // applicata, il giorno finisce dove la riga aveva scritto, e il registro non si muove
  const m = leveGiorno(2, 'p', 15, 'altri').porzioni.find(x => x.buona);
  if (m) {
    levApplica(2, m);
    const t = D.settimana[2].totali;
    verifica('applicata, il giorno fa quello che la proposta scriveva',
      vicino(t.kcal, m.dopo.kcal, 1) && vicino(t.p, m.dopo.p, 0.5), `${nf(t.kcal)} contro ${nf(m.dopo.kcal)}`);
    verifica('applicata, le ricette del registro restano quelle', JSON.stringify(D.pasti) === ric);
  } else verifica('proteine +15 il mercoledi\' ha una proposta', false);

  // piu' macro insieme
  stato();
  const tutte = r => [...r.porzioni, ...r.nuovi, ...r.ricette];
  const mm = tutte(leveGiorno(0, { p: 10, c: -20, g: 0 })).find(x => x.buona);
  verifica('proteine +10 e carboidrati −20 insieme, grassi fermi',
    mm && vicino(mm.d.p, 10, 4) && vicino(mm.d.c, -20, 6) && Math.abs(mm.d.g) <= 3, mm ? JSON.stringify(mm.d) : 'nessuna');

  // porta a target: ogni macro finisce piu' vicino al suo target (o resta li')
  const tg = D.target;
  for (const gi of [1, 4, 6]) {
    const tot = levTotali(D.settimana[gi].pasti.map(s => s.codice));
    const d = {};
    for (const v of LEV_VOCI) d[v.id] = levDeltaVerso(v.id, tot, tg, false);
    const best = tutte(leveGiorno(gi, d)).find(x => x.buona);
    verifica(`porta a target il giorno ${gi}: ogni macro si avvicina`,
      !LEV_VOCI.some(v => d[v.id]) || (best && LEV_VOCI.every(v =>
        Math.abs(best.dopo[v.id] - tg[v.id]) <= Math.abs(tot[v.id] - tg[v.id]) + v.tol * 2)),
      best ? JSON.stringify(best.d) + ' da ' + JSON.stringify(d) : 'nessuna');
  }

  // un pasto bloccato non si tocca, in nessuna proposta
  stato();
  levRegole().pasti.push('Pranzo');
  const iPr = D.settimana[0].pasti.findIndex(s => s.slot === 'Pranzo');
  const conBlocco = tutte(leveGiorno(0, 'p', 10, 'altri'));
  verifica('il pranzo bloccato resta com\'e\'', conBlocco.length > 0
    && conBlocco.every(m => m.codici[iPr] === D.settimana[0].pasti[iPr].codice), conBlocco.length + ' proposte');

  // tutti gli ingredienti bloccati: resta solo aggiungere qualcosa
  stato();
  const reg = levRegole();
  for (const s of D.settimana[0].pasti)
    for (const i of (pasto(s.codice)?.ingredienti || [])) reg.ingredienti.push(i.alimento);
  const soloNuovi = leveGiorno(0, 'p', 10, 'altri');
  verifica('ingredienti bloccati: nessuna dose cambiata, si propone un alimento nuovo',
    !soloNuovi.porzioni.length && !soloNuovi.ricette.length && soloNuovi.nuovi.length > 0
    && soloNuovi.nuovi.every(m => m.cambi.every(c => c.it.nuovo)),
    `${soloNuovi.porzioni.length} porzioni, ${soloNuovi.nuovi.length} nuovi`);
  const nv = soloNuovi.nuovi[0];
  if (nv) {
    levApplica(0, nv);
    const c = nv.cambi[0];
    verifica('l\'alimento nuovo entra nel pasto come parte in piu\', la ricetta resta',
      partiPasto(D.settimana[0].pasti[c.it.si].codice).includes(codiceAlimento(c.it.nome, c.q)));
  }

  // la soglia di proteine dei pasti principali
  stato();
  const min = D.target.min_p_per_pasto;
  let rotte = 0;
  for (const gi of [0, 2, 5]) for (const d of [{ p: -20 }, { c: 30 }, { g: -8 }]) {
    const prima = D.settimana[gi].pasti.map(s => s.codice);
    for (const m of tutte(leveGiorno(gi, d)))
      D.settimana[gi].pasti.forEach((s, si) => {
        if (!LEV_PRINCIPALI.includes(s.slot)) return;
        const a = levM(prima[si]).p, b = levM(m.codici[si]).p;
        if (a >= min && b < min) rotte++;
      });
  }
  verifica(`nessuna proposta porta un pasto principale sotto ${min} g di proteine`, rotte === 0, rotte + ' casi');

  // una proposta scartata non torna
  stato();
  const r1 = leveGiorno(2, 'g', -6, 'altri');
  const prima1 = tutte(r1)[0];
  levRegole().scartati.push(levFirma(prima1));
  const r2 = tutte(leveGiorno(2, 'g', -6, 'altri'));
  verifica('una proposta scartata non viene riproposta',
    !r2.some(m => JSON.stringify(levFirma(m)) === JSON.stringify(levFirma(prima1))));

  // un alimento che si compra a pezzi si muove solo di pezzi interi
  stato();
  piano().alimenti.tofu = { ...D.alimenti.tofu, pezzo: 100 };
  fondiPiano();
  const pz = [];
  for (const gi of [0, 2, 3]) for (const d of [{ p: 10 }, { p: -10 }, { g: -6 }, { p: 15, c: -20 }])
    for (const m of tutte(leveGiorno(gi, d))) for (const c of m.cambi)
      if (c.it.nome === 'tofu') pz.push(c.q);
  verifica('il tofu a pezzi da 100 g cambia solo di pezzi interi', pz.length > 0 && pz.every(q => q % 100 === 0),
    pz.join(', ') || 'mai toccato');

  stato({ settings: { pianoBase: 'vuoto' } });
  const v = leveGiorno(0, 'p', 10, 'altri');
  verifica('piano vuoto: nessuna proposta, nessun errore', !tutte(v).length);
}

/** Le schermate nuove si disegnano anche senza niente dentro, e senza parole rotte. */
function casiVuoto() {
  for (const base of ['vuoto', 'esempio']) {
    stato({ settings: { pianoBase: base } });
    const v = document.createElement('div');
    for (const f of [cardMese, cardAnelliSettimana, cardMicro, cardRango, rigaRango, cardRiepilogo]) v.append(f());
    for (const f of [sheetMicro, sheetRango, sheetScala, sheetBadge, () => sheetBadgeUno('fila-7')]) { f(); v.append(document.querySelector('#sheet-body').cloneNode(true)); }
    closeSheet();
    viewCorpo(v); viewPrevisioni(v); viewPalestra(v); sezTarget(v); viewDiario(v);
    const t = v.textContent;
    verifica(`piano ${base} senza dati: niente NaN, undefined o null a schermo`,
      !/NaN|undefined|\bnull\b/.test(t), (t.match(/.{30}(NaN|undefined|\bnull\b).{10}/) || [''])[0]);
  }
  // la revisione disegna davvero i suoi pallini (non solo l'animazione)
  stato({ log: mangia(pesate(-0.3, 40), 2300), settings: cut });
  const vr = document.createElement('div');
  viewRevisione(vr);
  verifica('il manubrio della revisione ha i pallini disegnati',
    vr.querySelectorAll('svg circle').length >= 4, vr.querySelectorAll('svg circle').length + ' cerchi');
  stato({ settings: { pianoBase: 'esempio' } });
  verifica('senza pesate il mese chiede pesate, non inventa un verdetto', giudizioMese().stato === 'dati');
}

/** Riallineare uno scatto: l'anteprima e il file escono dalla stessa matrice. */
async function casiAllinea() {
  const porta = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const uguali = (a, b, tol = 1e-6) => a.every((v, i) => vicino(v, b[i], tol));
  const z = ALLI_ZERO;
  verifica('allinea: senza tocchi una 3:4 riempie la cornice 3:4',
    uguali(porta(alliMatrice(z, 900, 1200, 300, 400), 0, 0), [0, 0])
    && uguali(porta(alliMatrice(z, 900, 1200, 300, 400), 900, 1200), [300, 400]));
  verifica('allinea: lo specchio scambia destra e sinistra e basta',
    uguali(porta(alliMatrice(alliSpecchia(z), 900, 1200, 300, 400), 0, 0), [300, 0]));

  const storta = { x: .1, y: -.05, s: 1.3, r: 12, m: true };
  const M = alliMatrice(storta, 900, 1200, 300, 400);
  const P = porta(M, 250, 700);
  const S2 = porta(alliMatrice(alliSpecchia(storta), 900, 1200, 300, 400), 250, 700);
  verifica('allinea: specchiare una foto gia\' storta ribalta quello che si vede',
    uguali(S2, [300 - P[0], P[1]]), S2 + ' contro ' + P);
  const N = porta(alliMatrice(alliAttorno(storta, 300, 400, P[0], P[1], 1.4, 9), 900, 1200, 300, 400), 250, 700);
  verifica('allinea: il punto sotto il dito resta fermo mentre si ingrandisce e si gira', uguali(N, P));
  let q = { ...z };
  for (let i = 0; i < 4; i++) {
    q = alliQuarto(q, 1600, 900, 300, 400);
    if (i === 0) {
      const a = porta(alliMatrice(q, 1600, 900, 300, 400), 0, 0);
      const b = porta(alliMatrice(q, 1600, 900, 300, 400), 1600, 900);
      verifica('allinea: una foto sdraiata, girata, riempie la cornice in piedi',
        vicino(Math.abs(a[0] - b[0]), 300, 1e-6) && Math.abs(a[1] - b[1]) >= 400);
    }
  }
  verifica('allinea: quattro quarti di giro riportano al punto di partenza',
    vicino(q.s, 1, 1e-9) && vicino(q.r, 0, 1e-9) && vicino(q.x, 0, 1e-9));
  const via = alliAttorno(z, 300, 400, 0, 0, 99, 0, 5000, 0);
  verifica('allinea: la foto non si perde fuori dalla cornice', via.x <= .5 && via.s <= ALLI_MAX);

  // il file: un quadrante rosso, girato, specchiato, e poi l'originale che torna
  const cv = document.createElement('canvas'); cv.width = 300; cv.height = 400;
  const g = cv.getContext('2d');
  g.fillStyle = '#00f'; g.fillRect(0, 0, 300, 400);
  g.fillStyle = '#f00'; g.fillRect(0, 0, 150, 200);
  const blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
  const f = { id: 'a', giorno: today(), posa: 'fronte', blob, w: 300, h: 400, peso: 70 };
  const { img } = await alliImmagine(blob);
  const n = await alliApplica(f, img, alliSpecchia(z), .75);
  const { img: fatta } = await alliImmagine(n.blob);
  const px = (im, x, y) => { const k = document.createElement('canvas'); k.width = 300; k.height = 400;
    k.getContext('2d').drawImage(im, 0, 0); return k.getContext('2d').getImageData(x, y, 1, 1).data; };
  verifica('allinea: il file salvato e\' specchiato come l\'anteprima',
    px(fatta, 225, 100)[0] > 200 && px(fatta, 75, 100)[2] > 200);
  verifica('allinea: l\'originale resta, col peso e il giorno', n.orig === blob && n.peso === 70 && n.reg.m);
  const t = alliOriginale(n);
  verifica('allinea: si torna alla foto com\'era', t.blob === blob && t.w === 300 && !t.orig && !t.reg);
  const az = await alliApplica(n, img, { ...z }, .75);
  verifica('allinea: azzerare e salvare butta la copia', az.blob === blob && !az.orig);
}

/** I micronutrienti: il conto, i buchi dichiarati, gli integratori a parte. */
function casiMicro() {
  const k = addDays(today(), -1);
  const extra = (...v) => ({ [k]: { pasti: {}, extra: v } });
  const tofu = { nome: 'tofu 200 g', kcal: 280, p: 32, c: 3, g: 16, fibre: 2 };
  const riga = (P, id) => P.righe.find(r => r.id === id);

  stato({ log: extra(tofu) });
  let P = microPeriodo([k]);
  const ca = MICRO.alimenti.tofu.v.ca * 2;
  verifica('micro: dal nome "tofu 200 g" esce il calcio di 200 g', vicino(riga(P, 'ca').media, ca, 0.01), riga(P, 'ca').media);
  verifica('micro: ogni alimento del piano base o ha un dato o e\' un marchio', Object.keys(DBASE.alimenti)
    .filter(n => !microDi(n)).join() === 'straccetti GG,fette veg salame,formaggio vegano',
    Object.keys(DBASE.alimenti).filter(n => !microDi(n)).join());
  verifica('micro: "latte di cocco" non prende la B12 del latte', microDi('latte di cocco').v.b12 === 0);
  verifica('micro: "Mandorla bio" trova le mandorle, "latte di canapa" niente',
    microTabella('Mandorla bio') === 'mandorle' && microTabella('latte di canapa') === null);

  stato({ log: extra(tofu, { nome: 'cena fuori', kcal: 900, p: 30, c: 90, g: 40, fibre: 5 }) });
  P = microPeriodo([k]);
  verifica('micro: con un buco grande si dice "parziale", mai "sotto"',
    riga(P, 'fe').stato === 'parziale' && !P.righe.some(r => r.stato === 'basso'), riga(P, 'fe').stato);
  verifica('micro: il buco compare fra quelli di cui non si sa', P.senza[0]?.nome === 'cena fuori');

  const b12 = extra(tofu);
  b12[k].integratori = { 'B12 (cianocobalamina)': true };
  stato({ log: b12 });
  P = microPeriodo([k]);
  verifica('micro: la B12 presa non si somma al cibo e non risulta bassa',
    riga(P, 'b12').media === 0 && riga(P, 'b12').stato === 'integrato', riga(P, 'b12').stato);
  verifica('micro: senza animali lo zinco ha il riferimento alto', riga(P, 'zn').rif === 16.3, riga(P, 'zn').rif);

  stato({ log: extra({ nome: 'noci brasiliane 30 g', kcal: 198, p: 4, c: 1, g: 20, fibre: 2 }) });
  verifica('micro: 30 g di noci brasiliane superano il massimo di selenio',
    riga(microPeriodo([k]), 'se').stato === 'sopra');

  stato({ log: extra({ nome: 'straccetti GG 150 g', kcal: 337, p: 33, c: 5, g: 16, fibre: 11 }) });
  S.piano.micro = { 'straccetti GG': 'tempeh' };
  verifica('micro: il collegamento scelto dall\'utente vale e resta una stima',
    microDi('straccetti GG').stima && riga(microPeriodo([k]), 'mg').media > 0);
  S.prodotti = [{ id: 'z', nome: 'Soia +', sostituisce: 'latte soia cioccolato', kcal: 60, p: 3, c: 8, g: 2, fibre: 0, micro: { ca: 120, b12: .38 } }];
  const so = microDi('latte soia cioccolato').v;
  S.prodotti = [];
  verifica('micro: l\'etichetta vince sulla tabella, voce per voce',
    so.ca === 120 && so.b12 === .38 && so.k === MICRO.alimenti['latte soia cioccolato'].v.k);
  const off = microDaOFF({ calcium_100g: .12, 'vitamin-b12_100g': 3.8e-7, iron_100g: 8 });
  verifica('micro: Open Food Facts e\' in grammi, e l\'assurdo si scarta',
    off.ca === 120 && off.b12 === .38 && off.fe === undefined, JSON.stringify(off));
}

/** Il rango: cosa premia, e cosa non deve premiare. */
function casiRango() {
  const gg = n => lastDays(addDays(today(), -1), n);
  const reg = (kcal, p = 140) => ({ pasti: {}, extra: [{ nome: 'x', kcal, p, c: 250, g: 70, fibre: 30 }] });
  const log = (n, f) => Object.fromEntries(gg(n).map((k, i) => [k, f(k, i)]).filter(x => x[1]));
  const libero = { moduli: { piano: false, hyrox: false } };
  const T = DBASE.target.kcal;
  const prog = () => ({ settimana: { 0: 'a', 2: 'a', 4: 'a' } });

  stato({ log: log(28, () => reg(T)), settings: libero, palestra: prog() });
  for (const k of gg(28)) if ([0, 2, 4].includes(dayIdx(k))) S.log[k].allenamento = true;
  let r = rangoAttuale();
  verifica('rango: target e tre sedute su tre fanno il massimo', r.ok && r.nome === 'Eroe' && vicino(r.quota, 1, .02), r.quota);
  const pieno = r.punti;
  for (const k of gg(28)) S.log[k].allenamento = true;
  verifica('rango: allenarsi tutti i giorni non da\' piu\' punti', rangoAttuale().punti <= pieno + 20 && rangoAttuale().punti <= rangoAttuale().max,
    rangoAttuale().punti + ' contro ' + pieno);
  const meno = gg(28)[10];
  S.log[meno] = reg(T * 0.5);
  verifica('rango: mangiare la meta\' vale meno di mangiare il target', quotaPiano(meno) === 0.5 && quotaPiano(gg(28)[11]) === 1);
  S.log[meno] = reg(0); S.log[meno].extra = [];
  verifica('rango: un giorno vuoto non da\' punti', quotaPiano(meno) === 0);
  const prima = rangoAttuale().quota;
  S.settings.pause = [{ dal: meno, al: meno }];
  verifica('rango: un giorno in pausa esce dal conto', rangoAttuale().quota > prima, prima + ' → ' + rangoAttuale().quota);

  stato({ log: log(3, () => reg(T)), settings: libero });
  verifica('rango: con tre giorni non c\'e\' ancora', rangoAttuale().ok === false && rangoAttuale().mancano === 4);
  stato({ log: log(10, () => reg(T)), settings: libero, palestra: prog() });
  verifica('rango: prima di cominciare non si perdono punti', rangoAttuale().giorni === 10);
  const C = classificaSettimane();
  verifica('rango: le settimane sono in ordine di punti, e una e\' quella in corso',
    C.every((x, i) => !i || C[i - 1].punti >= x.punti) && C.filter(x => x.corso).length === 1);

  // le regole sono uguali per tutti: quelle salvate da una versione vecchia non contano
  S.settings.rango = { x: 50, y: 5, sedute: 1 };
  verifica('rango: i punti non si regolano', rangoConf().x === 10 && rangoConf().y === 20 && rangoConf().sedute === 3);
  normalize();
  verifica('rango: le regole vecchie si buttano', !('rango' in S.settings));

  // quattro settimane piene, tranne la penultima chiusa, vuota
  const lun = rangoLunedi(today()), vuota = addDays(lun, -14);
  const buca = () => {
    stato({ log: Object.fromEntries(lastDays(addDays(today(), -1), 40).filter(g => g < vuota || g > addDays(vuota, 6))
      .map(g => [g, { ...reg(T), allenamento: [0, 2, 4].includes(dayIdx(g)) }])), settings: libero, palestra: prog() });
  };
  const sett = () => classificaSettimane().find(x => x.da === vuota);
  buca();
  verifica('rango: una settimana vuota toglie la metà dei suoi punti', sett().punti === -65, sett().punti);
  const senza = puntiRango(windowDays(today(), RANGO_GG), rangoConf());
  verifica('rango: la settimana negativa abbassa anche il rango', rangoAttuale().persi > 0
    && rangoAttuale().quota < senza.quota, rangoAttuale().quota + ' contro ' + senza.quota);
  const conPersi = rangoTotale(classificaSettimane());
  S.palestra.acciacchi = [{ id: 'i', mus: 'petto', livello: 3, dal: addDays(vuota, 2), al: addDays(vuota, 4) }];
  verifica('rango: con un infortunio non toglie niente', sett().punti === 0 && sett().fermo && rangoAttuale().persi === 0);
  verifica('rango: e il totale risale', rangoTotale(classificaSettimane()) === conPersi + 65);
  S.palestra.acciacchi[0].livello = 1;
  verifica('rango: un fastidio non basta', sett().punti === -65);
  S.palestra.acciacchi = []; S.settings.pause = [{ dal: addDays(vuota, 1), al: addDays(vuota, 2) }];
  verifica('rango: con una pausa non toglie niente', sett().persi === 0);
  buca(); delete S.log[addDays(lun, -1)]; for (const g of settimanaInCorso()) delete S.log[g];
  verifica('rango: la settimana in corso non toglie niente', classificaSettimane().find(x => x.corso).punti === 0);
  stato({ log: { [addDays(lun, -5)]: reg(T) }, settings: libero, palestra: prog() });
  verifica('rango: la prima settimana, cominciata a metà, non toglie niente', classificaSettimane().every(x => x.punti >= 0));
  verifica('rango: il totale non va sotto zero', rangoTotale([{ da: 'a', punti: 20 }, { da: 'b', punti: -65 }, { da: 'c', punti: 10 }]) === 10);

  // con il piano: i pasti spuntati, in proporzione
  stato({});
  const k = addDays(today(), -1), sl = slotsGiorno(k).filter(s => s.codice);
  S.log[k] = { pasti: { [chiaveP(sl[0])]: true }, extra: [] };
  verifica('rango: un pasto su cinque vale un quinto del giorno', vicino(quotaPiano(k), 1 / sl.length, 1e-9), quotaPiano(k));
}

/** Kg o percentuale, e i conti che nascono dalla composizione. */
function casiComposizione() {
  const k = today(), log = pesate(-0.4, 35, 74);
  log[addDays(k, -30)].misure = { vita: 84, collo: 38 };
  log[k].misure = { vita: 81, collo: 38 };
  stato({ log });
  const C = composition(), v = () => { const d = document.createElement('div'); viewCorpo(d); return d; };
  const righe = d => [...d.querySelector('.comp-u').parentNode.querySelectorAll('.cmp-r')]
    .map(r => [...r.children].map(x => x.textContent.trim()));
  let R = righe(v());
  verifica('corpo: in chili magra piu\' grassa fa il peso', R.length === 3 && R[0][1] === nf(C.lbm, 1) && R[2][1] === nf(C.peso, 1), R.join(' | '));
  S.settings.compUnita = 'pct';
  const d = v(); R = righe(d);
  verifica('corpo: in percentuale le due righe fanno cento', R.length === 2 && R[0][1] === nf(100 - C.bf, 1) && R[1][1] === nf(C.bf, 1), R.join(' | '));
  verifica('corpo: in percentuale il titolo tiene i chili', d.querySelector('.cmp-big').textContent.includes(nf(C.fm, 1) + 'kg'));

  const a = pesoAlGrasso(80, 16, 15), b = pesoAlGrasso(80, 16, 15, .25);
  verifica('calcoli: tenendo la magra, 80 kg al 20% diventano 75,3 al 15%', vicino(a.peso, 64 / .85, 1e-9), a.peso);
  verifica('calcoli: perdendo anche magra si pesa meno, e il grasso torna al 15%',
    b.peso < a.peso && vicino((16 - b.grasso) / b.peso, .15, 1e-9), b.peso);
  stato({});
  verifica('calcoli: senza composizione la carta non c\'e\'', cardCalcoli() === null || composition().lbm != null);
}

/**
 * Il bilanciere dal video, con una palestra disegnata: un disco che gira, uno
 * sfondo mezzo chiaro e mezzo scuro, e una traiettoria che si conosce. La
 * salita va a velocita' costante, quindi la media attesa e' esatta.
 */
function casiBilanciere() {
  const W = 270, H = 480, R = 32, cmPx = 45 / (2 * R), fps = 30;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const foto = (x, y, giro, davanti) => {
    g.fillStyle = '#b9b4aa'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2c2f33'; g.fillRect(0, 0, W, 215);
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#6d5a3c' : '#4b6b7a'; g.fillRect(i * 33, 40 + (i * 53) % 150, 18, 44); }
    g.save(); g.translate(x, y); g.rotate(giro);
    g.fillStyle = '#15161a'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill();
    g.strokeStyle = '#8d9298'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, R * .55, 0, 7); g.stroke();
    g.fillStyle = '#d7d9dc'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); g.fillRect(-4, -R * .85, 8, 6);
    g.restore();
    if (davanti) { g.fillStyle = '#7b2d26'; g.fillRect(x - 60, 0, 130, H); }
    return bilGrigi(g.getImageData(0, 0, W, H).data, W, H);
  };
  /* y dal basso in cm: fermo, poi per ogni rip giu' in 1 s e su alla velocita'
     data. `copre` dice in quali secondi passa qualcuno davanti. */
  const serie = (vel, copre = () => false) => {
    const corsa = 50, tappe = [[0, 0], [.6, 0]];
    for (const v of vel) {
      let t = tappe[tappe.length - 1][0];
      tappe.push([t += 1, -corsa], [t += .2, -corsa], [t += corsa / 100 / v, 0], [t += .4, 0]);
    }
    const fine = tappe[tappe.length - 1][0], P = [];
    let tr = null, cerchio = null;
    for (let i = 0; i / fps <= fine; i++) {
      const t = i / fps; let j = 0;
      while (j < tappe.length - 2 && tappe[j + 1][0] < t) j++;
      const [a, b] = [tappe[j], tappe[j + 1]], h = a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
      const f = foto(135 + h * .06 / cmPx, 190 - h / cmPx, t * .5, copre(t));
      if (!tr) { cerchio = bilCerchio(f, 141, 184); tr = bilSegui(f, cerchio.x, cerchio.y, cerchio.r); }
      P.push({ t, ...bilPasso(tr, f) });
    }
    return { cerchio, A: bilAnalizza(P, cmPx) };
  };
  const vel = [.6, .55, .5, .3], { cerchio, A } = serie(vel);
  verifica('bilanciere: un tocco impreciso trova il disco', vicino(cerchio.x, 135, 2) && vicino(cerchio.y, 190, 2) && vicino(cerchio.r, R, 2), JSON.stringify(cerchio));
  verifica('bilanciere: quattro ripetizioni sono quattro', A.reps.length === 4 && !A.perso, A.reps.length + ' / ' + A.perso);
  verifica('bilanciere: la velocita\' di ognuna entro il 6%', A.reps.every((r, i) => vicino(r.v, vel[i], vel[i] * .06)), A.reps.map(r => nf(r.v, 3)).join(' '));
  verifica('bilanciere: la corsa entro 1,5 cm', A.reps.every(r => vicino(r.rom, 50, 1.5)), A.reps.map(r => nf(r.rom, 1)).join(' '));
  verifica('bilanciere: tre centimetri di scarto sono tre', A.reps.every(r => vicino(r.orz, 3, 1)), A.reps.map(r => nf(r.orz, 1)).join(' '));
  verifica('bilanciere: la discesa, 50 cm in un secondo, entro il 6%', A.reps.every(r => vicino(r.vg, .5, .03)), A.reps.map(r => nf(r.vg, 3)).join(' '));
  const r1 = A.reps[1], meta = bilDati(A, (r1.ta + r1.tb) / 2), fine = bilDati(A, A.t0 + A.durata);
  verifica('riquadro: a meta\' della seconda salita ne ha contata una', meta.n === 1 && meta.su.ora && !meta.giu.ora, JSON.stringify([meta.n, meta.su, meta.giu]));
  verifica('riquadro: la media fin li\' e\' quella della salita', vicino(meta.su.val, vel[1], .05), meta.su.val);
  verifica('riquadro: alla fine dice i numeri dell\'esito', fine.n === 4 && !fine.su.ora && fine.su.val === A.reps[3].v
    && vicino(fine.calo, .5, .05) && fine.vv.length === 4, JSON.stringify([fine.n, fine.su, fine.calo]));
  const inizio = bilDati(A, A.t0);
  verifica('riquadro: prima di cominciare non inventa numeri', !inizio.n && inizio.su.val === null && inizio.giu.val === null && inizio.corsa === null && inizio.calo === null);
  /* il segno sullo schermo: fermo quando il disco e' fermo, e mai indietro */
  const tm = { r: 32 }, segni = Array.from({ length: 40 }, (_, i) =>
    bilMostra(tm, { ok: true, x: 100 + (i % 2 ? .4 : -.4), y: 200 + (i % 3 - 1) * .4 }));
  verifica('bilanciere: da fermo il cerchio non trema', segni.slice(6).every(p => p.mx === segni[6].mx && p.my === segni[6].my));
  const via = Array.from({ length: 20 }, (_, i) => bilMostra(tm, { ok: true, x: 100, y: 200 - i * 12 }));
  verifica('bilanciere: in salita il cerchio resta sul disco', via.every(p => Math.hypot(p.mx - p.x, p.my - p.y) < 1.01));
  /* dal vivo: il file comincia 0,4 s dopo il primo punto, con un altro orologio */
  const onda = (da, t0) => Array.from({ length: 90 }, (_, i) => ({ t: t0 + i / 30, ok: true, x: 0, y: 60 * Math.sin((da + i / 30) * 2) }));
  verifica('bilanciere: i due orologi si ritrovano', vicino(bilScarto(onda(.4, 0), onda(0, 500), 32), 500.4, .03), bilScarto(onda(.4, 0), onda(0, 500), 32));
  const bar = bilRiassunto(A, 45);
  verifica('bilanciere: l\'ultima e\' la meta\' piu\' lenta', vicino(bilCalo(bar).calo, .5, .05), bilCalo(bar).calo);
  verifica('bilanciere: quello che si salva e\' piccolo', JSON.stringify(bar).length < 1000, JSON.stringify(bar).length);

  // qualcuno passa davanti durante la seconda salita (2,5 - 3,7 s circa)
  const B = serie(vel, t => t > 3.95 && t < 4.6).A;
  verifica('bilanciere: coperto a meta\' serie, il conto torna e la velocita\' no',
    B.reps.length === 4 && B.perso > .4 && B.reps[1].dubbia && !B.reps[3].dubbia,
    B.reps.map(r => nf(r.v, 2) + (r.dubbia ? '?' : '')).join(' ') + ' perso ' + B.perso);

  // sui soli punti: cose che non sono ripetizioni
  const punti = q => q.flatMap(([t, h], i) => !i ? [] : Array.from({ length: Math.round((t - q[i - 1][0]) * fps) },
    (_, n) => ({ ok: true, x: 0, t: q[i - 1][0] + n / fps, y: -(q[i - 1][1] + (h - q[i - 1][1]) * n / ((t - q[i - 1][0]) * fps)) })));
  const C = bilAnalizza(punti([[0, 0], [1, 0], [1.4, 7], [2, 6], [3, -40], [4, 5], [5, -40], [6, 5], [7, 0], [8, 0]]), 1);
  verifica('bilanciere: staccare dai ganci non e\' una ripetizione', C.reps.length === 2, C.reps.length);
  const E = bilAnalizza(punti([[0, 0], [1, 80], [2, 40], [3, 75], [4, 40], [5, 75], [6, 40], [7, 75], [8, 0]]), 1);
  verifica('bilanciere: prendere da terra il rematore non e\' una ripetizione', E.reps.length === 3 && E.scartate === 1, E.reps.length + '/' + E.scartate);
  verifica('bilanciere: fermo non conta niente', bilAnalizza(punti([[0, 0], [9, 0]]), 1).reps.length === 0);

  // la misura sta nella serie, e si ritrova
  stato({ palestra: { sessioni: { [addDays(today(), -3)]: { nome: '', serie: [{ ex: 'squat', kg: 100, reps: 4, rir: 2, bar }] } } } });
  verifica('bilanciere: ritrova la misura allo stesso carico', bilPrima('squat', 100)?.best === Math.max(...bar.v) && !bilPrima('squat', 80));
  const d = document.createElement('div'); bilCorpoEsito(d, bar, 'squat', 100);
  verifica('bilanciere: una riga per ripetizione e le due salite', d.querySelectorAll('.bil-r:not(.testa)').length === 4 && d.querySelectorAll('svg path').length === 2);
  sheetBilanciere(); sheetSerie(addDays(today(), -3), 0); closeSheet();
  stato({ palestra: {} }); sheetBilanciere(); closeSheet();
}

/** Il marchio: lo stesso tracciato su schermo, tela e carta. */
async function casiLogo() {
  // dentro `.cw` le svg sono larghe 100%: il logo deve portarsi le sue misure
  const firma = [...logoMarchio().querySelectorAll('svg')];
  verifica('logo: le misure stanno nello stile, nessuna carta lo ingrandisce',
    firma.length === 2 && firma.every(x => parseFloat(x.style.width) > 0 && parseFloat(x.style.height) <= 46), firma.map(x => x.style.cssText).join(' / '));
  for (const k of ['sagoma', 'mezzo', 'luce'])
    verifica(`logo: "${k}" usa solo M, C e Z`, /^[MCZ\d\s-]+$/.test(LOGO[k]) && LOGO[k].startsWith('M') && LOGO[k].endsWith('Z'));
  const sc = logoScritta('Dietà è'), solo = logoScritta('DIETA E');
  verifica('logo: il nome si scrive in lettere sue, accenti e minuscole compresi',
    sc.d === solo.d && /^[MLZ\d\s-]+$/.test(sc.d) && sc.w > 2000, sc.w);
  verifica('logo: l\'alfabeto c\'è tutto', [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].every(c => logoScritta(c).d));
  const cv = document.createElement('canvas'); cv.width = 400; cv.height = 300;
  const g = cv.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 400, 300);
  logoFirma(g, 400, 300);
  const d = g.getImageData(0, 0, 400, 300).data;
  let dx = 0, altrove = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 128) > 12) {
    const n = i / 4; (n % 400 > 280 && n / 400 > 250) ? dx++ : altrove++;
  }
  verifica('logo: la firma sta in basso a destra e da nessun\'altra parte', dx > 300 && !altrove, dx + ' / ' + altrove);
  const foto = await new Promise(r => cv.toBlob(r, 'image/jpeg'));
  const f = await logoFirmaFoto(foto);
  verifica('logo: una foto firmata resta una foto', f.type === 'image/jpeg' && f.size > 0);

  verifica('pdf: il trattino lungo è largo quanto il corpo', pdfLarghezza('\u2014', 10) === 10, pdfLarghezza('\u2014', 10));
  stato({});
  for (const [n, b] of [['piano', pdfPiano()], ['resoconto', pdfResoconto(revPeriodoAttivo())]]) {
    const s = Array.from(b, c => String.fromCharCode(c)).join('');
    const pag = (s.match(/\/Type \/Page /g) || []).length;
    verifica(`logo: nel PDF "${n}" è su ogni pagina, disegnato una volta`,
      pag > 0 && (s.match(/\/Lg Do/g) || []).length === pag && (s.match(/\/Subtype \/Form/g) || []).length === 1, pag);
    const x = +s.match(/startxref\n(\d+)/)[1], riga = s.slice(x).split('\n');
    const ok = riga.slice(3, 2 + +riga[1].split(' ')[1]).every((r, i) => s.startsWith(`${i + 1} 0 obj`, +r.slice(0, 10)));
    verifica(`logo: nel PDF "${n}" gli indirizzi degli oggetti tornano`, s.startsWith('xref', x) && ok);
    // fuori dal foglio A4 non si disegna niente (il logo ha una scala sua)
    const fuori = s.replace(/\/Subtype \/Form[\s\S]*?endstream/, '').match(/-?[\d.]+ -?[\d.]+ [ml]\b/g)
      .filter(t => { const [a, c] = t.split(' ').map(Number); return a < 0 || a > 596 || c < 0 || c > 843; });
    verifica(`pdf: nel "${n}" senza misure nessuna linea esce dal foglio`, !fuori.length, fuori[0]);
  }
}

/** Rango, cornici e badge in "Chi sei". */
function casiProfilo() {
  verifica('scala: sette gradi in ordine, dal fondo a zero',
    RANGHI.length === 7 && RANGHI.at(-1).min === 0 && RANGHI.every((r, i) => r.d && (!i || RANGHI[i - 1].min > r.min)));
  const C = Array.from({ length: 8 }, (_, g) => corniceSVG(g, 168));
  verifica('cornici: una diversa per grado, senza numeri rotti', new Set(C).size === 8 && !/NaN|undefined/.test(C.join('') + corniceSVG(7, 44)));

  // dieci giorni di fila, poi un buco: la fila di adesso si rompe, il badge no
  const log = {};
  for (let i = 15; i > 5; i--) log[addDays(today(), -i)] = { pasti: {}, extra: [{ nome: 'x', kcal: 2400, p: 130, c: 250, g: 70, fibre: 30 }], peso: 70 };
  stato({ log });
  const b = id => traguardi().find(t => t.id === id);
  verifica('badge: la fila di sette giorni resta dopo un giorno saltato', streak() === 0 && filaMigliore() === 10 && b('fila-7').preso && !b('fila-30').preso);
  verifica('badge: la prima volta non inventa la data', b('fila-7').quando === null);
  S.palestra = { schede: [{ id: 'a', nome: 'A', esercizi: [] }] };
  verifica('badge: preso oggi, ha la data di oggi', b('prima-scheda').quando === today());
  S.palestra = {};
  verifica('badge: cancellare la scheda non lo toglie', b('prima-scheda').preso);
  verifica('badge: HYROX spento, niente badge della simulazione', !b('prima-sim'));

  S.settings.nFoto = 1; S.settings.backup = today(); traguardi();
  verifica('vetrina: si riempie da sola con i presi, al massimo tre', badgeVetrina().length === 3 && badgeVetrina().every(t => t.preso));
  const prima = badgeVetrina().map(t => t.id), nuovo = traguardi().find(t => t.preso && !prima.includes(t.id)).id;
  badgeMostra(nuovo, true);
  verifica('vetrina: il quarto prende il posto del primo', badgeVetrina().map(t => t.id).join() === [...prima.slice(1), nuovo].join());
  for (const t of badgeVetrina()) badgeMostra(t.id, false);
  verifica('vetrina: svuotata resta vuota', badgeVetrina().length === 0);
  const c = cardRiepilogo();
  verifica('riepilogo: cornice, rango e tre posti', !!c.querySelector('.cor') && c.querySelectorAll('.rie-b > button').length === 3);
  // iOS apre la galleria solo dentro il tocco: il click deve partire subito, con l'input nella pagina
  const vero = HTMLInputElement.prototype.click, messi = [], prec = _fotoProf;
  HTMLInputElement.prototype.click = function () { messi.push(this.isConnected && this.accept); };
  _fotoProf = { id: fotoProfiloId(), url: null };
  sheetFotoProfilo();
  verifica('foto profilo: la galleria si apre nello stesso tocco', messi.join() === 'image/*', messi.join());
  _fotoProf = { id: fotoProfiloId(), url: 'data:,' };
  sheetFotoProfilo(); document.querySelector('#sheet-body .btn').click();
  verifica('foto profilo: anche per cambiarla', messi.length === 2 && messi[1] === 'image/*', messi.join());
  HTMLInputElement.prototype.click = vero; _fotoProf = prec; closeSheet();
  document.querySelectorAll('body > input[type=file]').forEach(x => x.remove());

  const v = document.createElement('div'); sezProfilo(v);
  verifica('chi sei: c\'è il riepilogo e non più le foto dei progressi', !!v.querySelector('.rie') && !/Come ti vedi cambiare/.test(v.textContent));
}

/** La community: cosa esce dal telefono, e cosa non deve uscire mai. */
async function casiSociale() {
  const ieri = addDays(today(), -1), ex = catalogo().slice(0, 2).map(x => x.id);
  const punti = Array.from({ length: 200 }, (_, i) => [41.9 + i * .0002, 12.5 + Math.sin(i / 20) * .002, i]);
  const semina = () => stato({ log: { [today()]: { pasti: {}, extra: [], peso: 71.4, misure: { vita: 83.7 } } },
    palestra: { schede: [{ id: 'a', nome: 'Spinta', esercizi: ex.map(e => ({ ex: e, serie: 3, reps: 8 })) }, { id: 'b', nome: 'Gambe', esercizi: [] }],
      sessioni: { [ieri]: { scheda: 'a', serie: ex.map(e => ({ ex: e, kg: 61.5, reps: 8, rir: 2 })) } },
      cardio: { [ieri]: [{ id: 'c', tipo: 'corsa', durata_s: 1800, distanza_m: 5000, punti }] } } });
  semina(); delete S.sociale; P();

  verifica('privacy: si parte da "Solo io"', Object.values(SOC().privacy).every(x => x === 'io' || x === false));
  Object.assign(SOC(), { instagram: 'prova.ok' });
  const z = await socPezzi();
  verifica('privacy: senza scelte non parte niente', !Object.keys(z.tutti).length && !Object.keys(z.amici).length, JSON.stringify(z));
  Object.assign(SOC().privacy, { instagram: 'amici', allenamenti: 'tutti', traguardi: 'amici' });
  const y = await socPezzi(), tutto = JSON.stringify(y);
  verifica('privacy: ognuno vede solo la sua parte', y.amici.instagram === 'prova.ok' && !y.tutti.instagram && y.tutti.allenamenti === 1 && y.amici.allenamenti === undefined, tutto);
  verifica('privacy: peso e vita non ci sono', !/71[.,]4|83[.,]7/.test(tutto));

  const s0 = socDaSeduta(ieri), s1 = socDaSeduta(ieri, { ...SOC().privacy, carichi: true });
  verifica('post: i chili solo se lo dici', !/61[.,]5|984|kg/.test(JSON.stringify(s0)) && s1.dati.numeri[1].l === 'kg sollevati', JSON.stringify(s0));
  const c0 = socDaCardio(ieri, cardioDi(ieri)[0]), c1 = socDaCardio(ieri, cardioDi(ieri)[0], { mappa: true });
  verifica('post: il percorso solo se lo dici, e senza coordinate', !c0.dati.forma && c1.dati.forma.length > 3 && !/41\.9|12\.5/.test(JSON.stringify(c1))
    && c1.dati.forma.flat().every(n => n >= 0 && n <= 1000 && Number.isInteger(n)));
  // 200 punti da 22 metri: i 200 metri alle estremita' sono 9-10 punti per parte
  const f = socForma(punti, 200, 999);
  verifica('post: via i primi e gli ultimi 200 metri', f.length < 185 && f.length > 175, f.length);
  verifica('post: un giro sotto casa non ha percorso', socForma(punti.slice(0, 8)) === null && socForma([]) === null);

  const p = socProposte();
  verifica('feed: propone la seduta e la corsa di ieri', p.map(x => x.rif).sort().join() === `cardio:c,gym:${ieri}`, p.map(x => x.rif).join());
  SOC().scartati = [`gym:${ieri}`]; SOC().post = [{ id: 'x', rif: 'cardio:c', tipo: 'cardio', dati: c0.dati, testo: '<img src=x onerror=alert(1)>', chi: 'io', quando: Date.now() }];
  verifica('feed: non ripropone quello gia\' fatto o scartato', socProposte().length === 0);
  const v = document.createElement('div'); viewFeed(v);
  verifica('feed: un testo scritto da altri resta testo', !v.querySelector('img[src="x"]') && v.textContent.includes('<img src=x'));
  verifica('feed: a community chiusa niente tasti che non funzionano', !v.querySelector('[aria-label="Mi piace"],[aria-label="Commenti"],[aria-label="Avvisi"]'));
  const mio = { id: 'x', sid: 's', quando: 2, autore: { io: true } }, suo = { id: 'q', quando: 3, autore: {} };
  verifica('feed: un post pubblicato non compare due volte', socUnisciFeed([{ id: 'x', quando: 2 }, { id: 'z', quando: 1 }], [mio, suo]).map(q => q.id).join() === 'q,x,z');

  for (const [x, ok] of [['https://www.instagram.com/mario.rossi/?hl=it', 'mario.rossi'], ['@mario_r', 'mario_r'], ['mario rossi', ''], ['"><b>', ''], ['', '']])
    verifica('instagram: ' + JSON.stringify(x), socInstagram(x) === ok, socInstagram(x));
  const pacco = socPaccoScheda('a');
  verifica('scambio: una scheda sola, e nessun diario', pacco.parti.schede.schede.length === 1 && !pacco.parti.dieta && !/61[.,]5|71[.,]4/.test(JSON.stringify(pacco)));
  const brutto = retePulisci(JSON.parse('{"__proto__":{"a":1},"nome":"<img src=x>","l":[{"constructor":"x","v":2}]}'));
  verifica('scambio: via tag e chiavi pericolose', brutto.nome === 'img src=x' && Object.keys(brutto).join() === 'nome,l' && Object.keys(brutto.l[0]).join() === 'v');

  for (const piano of [true, false]) {
    if (!piano) { delete S.sociale; stato({ settings: { pianoBase: 'vuoto', moduli: { piano: false, hyrox: false } } }); P(); }
    const w = document.createElement('div');
    for (const fn of [viewFeed, viewAmici, viewProfilo, viewPrivacy]) fn(w);
    sheetManda(); sheetProfiloPubblico();
    verifica('community: le schermate reggono ' + (piano ? 'coi dati' : 'da zero'), w.textContent.includes('Non si condividono mai') && !/undefined|null|NaN/.test(w.textContent), (w.textContent.match(/.{20}(undefined|null|NaN).{20}/) || [])[0]);
  }
  closeSheet(); delete S.sociale;

  // la demo: si prova tutto, e dei dati veri non cambia niente
  semina(); P(); delete S.sociale; SOC().post = [{ id: 'vero', tipo: 'testo', testo: 'mio', dati: {}, chi: 'io', quando: 1 }];
  viewFeed(document.createElement('div')); await socPezzi();   // i campi vuoti nascono al primo disegno
  const prima = JSON.stringify(S);
  demoEntra();
  await socCarica(reteConto());
  verifica('demo: amici finti nel feed, e non chi non e\' amico', _feed.post.length === 3 && !_feed.post.some(q => q.autore.id === 'luca'));
  await sheetPubblica(socDaSeduta(ieri)); document.querySelector('#sheet-body .btn.pri').click(); await new Promise(r => setTimeout(r, 50));
  verifica('demo: un post si pubblica', SOC().post[0].inviato && _demo.post.some(q => q.autore === 'io'));
  await rete('PUT', '/post/d1/piace'); await rete('POST', '/post/d1/commenti', { testo: 'ciao' });
  const d1 = await rete('GET', '/post/d1');
  verifica('demo: mi piace e commento', d1.mio && d1.piace === 2 && d1.elenco.length === 2 && d1.elenco[1].togli);
  const lu = await rete('GET', '/utente/giulia'), st = await rete('GET', '/utente/luca');
  verifica('demo: un estraneo mostra meno di un amico', lu.instagram && lu.allenamenti && st.allenamenti === undefined && st.rapporto === 'nessuno');
  const iv = (await rete('GET', '/invii/i1')).contenuto;
  sheetCaricaScambio(retePulisci(iv)); const nS = schede().length;
  verifica('demo: gli esercizi della scheda ricevuta esistono', iv.parti.schede.schede[0].esercizi.every(e => catalogo().some(x => x.id === e.ex)));
  [...document.querySelectorAll('#sheet-body .btn')].find(b => b.textContent === 'Aggiungi al mio piano').click();
  verifica('demo: la scheda ricevuta non entra nel piano', schede().length === nS);
  await rete('POST', '/blocchi/giulia');
  verifica('demo: chi blocchi sparisce', !(await rete('GET', '/feed')).post.some(q => q.autore.id === 'giulia') && !(await rete('GET', '/invii')).invii.length);
  const rg = document.createElement('div'); demoRiga(rg); for (const fn of [viewFeed, viewAmici, viewProfilo, viewPrivacy]) fn(rg);
  verifica('demo: si vede che e\' una demo', rg.textContent.startsWith('Demo') && !/undefined|null|NaN/.test(rg.textContent));
  demoEsci();
  verifica('demo: uscendo i dati veri sono quelli di prima', JSON.stringify(S) === prima && !reteAccesa() && SOC().post.length === 1);
  delete S.sociale;

  // il Diario dentro Oggi
  stato({});
  const t = document.createElement('div'); viewOggi(t); viewDiario(t);
  verifica('oggi: pasti e diario sono due viste', [...t.querySelectorAll('.seg[aria-label="Vista della giornata"]')].map(g => g.querySelector('[aria-pressed=true]').textContent).join() === 'Pasti,Diario');
  verifica('barra: cinque voci, e ognuna ha la sua schermata', document.querySelectorAll('#tabbar a').length === 5
    && [...document.querySelectorAll('#tabbar a')].every(a => ROUTES[a.dataset.tab]) && Object.keys(VOCE).every(k => ROUTES[k]));
}

/** Le uscite: corse finte di cui si sa la distanza vera. */
async function casiUscite() {
  let seme = 7;
  const caso = () => (seme = seme * 16807 % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(caso() || 1e-9)) * Math.cos(2 * Math.PI * caso());
  // un giro tondo a 3 m/s col GPS che trema di 4 metri, un salto ogni tanto e una sosta
  const giro = ({ min = 20, vel = 3, sosta = 0, buco = null, salti = .01 } = {}) => {
    const fix = []; let s = 0, ex = 0, ey = 0, mov = 0;
    for (let t = 0; t < min * 60; t++) {
      const v = sosta && t > 300 && t < 300 + sosta ? 0 : vel; s += v; if (v) mov++;
      ex = ex * .967 + gauss(); ey = ey * .967 + gauss();
      if (buco && t > buco[0] && t < buco[1]) continue;
      const j = caso() < salti ? 90 : 0, a = s / 300;
      fix.push({ t, la: 41.9 + (300 * Math.sin(a) + ey + j) / 111195, lo: 12.5 + (300 * Math.cos(a) + ex + j) / 82765, acc: 6, alt: 50 + 20 * Math.sin(t / 200) + gauss(), aacc: 4 });
    }
    return { fix, d: s, mov };
  };
  const a = giro(), r = trRecord(a.fix, 'corsa');
  verifica('gps: la distanza sta entro il 3%', Math.abs(r.distanza_m / a.d - 1) < .03, r.distanza_m + ' su ' + a.d);
  const f = giro({ vel: 0, salti: 0 }), rf = trElabora(f.fix, 'corsa');
  verifica('gps: da fermi non si fa strada', rf.d[rf.d.length - 1] < 30, rf.d[rf.d.length - 1]);
  const b = giro({ sosta: 120 }), rb = trRecord(b.fix, 'corsa');
  verifica('gps: una sosta si toglie dal tempo', Math.abs(rb.durata_s - b.mov) < 25 && rb.totale_s === 1199, rb.durata_s + ' su ' + b.mov);
  const c = giro({ buco: [600, 700] }), rc = trRecord(c.fix, 'corsa');
  verifica('gps: un buco si dichiara e si tratteggia', rc.buchi_s >= 95 && rc.rotti.length >= 1);
  const pz = trRecord(a.fix.filter(x => x.t < 400 || x.t > 700), 'corsa', { pause: [[400, 700]] });
  verifica('gps: quello che succede in pausa non conta', Math.abs(pz.distanza_m - 2700) < 120 && Math.abs(pz.durata_s - 900) < 8, pz.distanza_m + ' ' + pz.durata_s);
  verifica('uscita: i chilometri fanno il totale', r.km.reduce((x, k) => x + k[0], 0) === r.distanza_m && Math.abs(r.km.reduce((x, k) => x + k[1], 0) - r.durata_s) <= 2, JSON.stringify(r.km));
  verifica('uscita: il chilometro migliore non e\' piu\' lento del migliore intero', r.best[1000] <= Math.min(...r.km.filter(k => k[0] === 1000).map(k => k[1])) + 1);
  verifica('uscita: la salita non conta il tremore', Math.abs(r.salita_m - trSalita(a.fix.map(x => 50 + 20 * Math.sin(x.t / 200)))) < 8, r.salita_m);
  const vv = trVivo('corsa'); for (const x of a.fix) trAggiungi(vv, x);
  verifica('uscita: dal vivo e alla fine dicono lo stesso', Math.abs(vv.d / r.distanza_m - 1) < .01 && vv.km.length === 3, Math.round(vv.d) + ' ' + r.distanza_m);
  const P = cardioPunti(r);
  verifica('uscita: il percorso sta in poco posto e torna com\'era', r.tr.length < 2500 && Math.abs(P[0][0] - 41.9) < .001 && Math.abs(P[P.length - 1][2] - r.durata_s) <= 1 && P[5][3] > 25 && P[5][3] < 75, r.tr.length);
  verifica('uscita: le vecchie sessioni hanno ancora i punti', cardioPunti({ punti: [[1, 2, 3]] }).length === 1 && !cardioPunti({}).length);
  verifica('cadenza: 170 passi si leggono, il rumore no', Math.abs(trCadenza(Array.from({ length: 180 }, (_, i) => 9.8 + 5 * Math.abs(Math.sin(Math.PI * 170 / 60 * i / 30))), 30, 'corsa') - 170) <= 3
    && trCadenza(Array.from({ length: 180 }, () => 9.8 + gauss() * 2), 30, 'corsa') === null);

  const rec = { ...r, quando: '2026-05-02T07:00:00.000Z' }, g = trDaFile(trGpx(rec, 'Corsa & "giro"')), g2 = trRecord(g.fix, g.tipo, { buco: 90 });
  verifica('gpx: esce e rientra uguale', g.tipo === 'corsa' && g.quando === rec.quando && Math.abs(g2.distanza_m / r.distanza_m - 1) < .03, g2.distanza_m + ' ' + r.distanza_m);
  for (const [t, n] of [['<gpx>', 'rotto'], ['<gpx></gpx>', 'vuoto'], ['<gpx><trk><trkseg><trkpt lat="1" lon="2"/><trkpt lat="1" lon="3"/></trkseg></trk></gpx>', 'senza orari']]) {
    let m = ''; try { trDaFile(t); } catch (e) { m = e.message; }
    verifica('gpx: un file ' + n + ' dice cosa manca', m.length > 10, m);
  }

  verifica('calorie: piano in bici non e\' come forte', metCardio({ tipo: 'bici', durata_s: 3600, distanza_m: 12000 }) === 4 && metCardio({ tipo: 'bici', durata_s: 3600, distanza_m: 27000 }) === 12 && metCardio({ tipo: 'bici', durata_s: 3600 }) === 7.5);
  const l = socLinea(P), LP = socPuntiLinea(l), inizio = haversine(P[0], LP[0]);
  verifica('post: la mappa parte senza i primi e gli ultimi 200 metri', inizio > 195 && haversine(P[P.length - 1], LP[LP.length - 1]) > 195 && l.length < 3000, inizio);
  stato({ palestra: { cardio: { [today()]: [{ id: 'q', ...r, kcal: 200 }] }, sessioni: {}, schede: [] } }); delete S.sociale;
  const d = socDaCardio(today(), cardioDi(today())[0]).dati, dm = socDaCardio(today(), cardioDi(today())[0], { mappa: 'mappa' }).dati, df = socDaCardio(today(), cardioDi(today())[0], { mappa: 'forma' }).dati;
  verifica('post: niente, disegno o mappa, e si parte da niente', !d.linea && !d.forma && dm.linea && !dm.forma && df.forma && !df.linea);
  SOC().privacy.mappa = true; verifica('post: chi mostrava il percorso resta al disegno', SOC().privacy.mappa === 'forma'); delete S.sociale;

  // le mappe: proiezione, lettura, e nessuna richiesta senza un si'
  const v = mapVista(P, 390, 300), q = P.map(p => mapPunto(p[0], p[1])).map(mapSu(v, 390, 300));
  verifica('mappa: il percorso ci sta tutto', q.every(p => p[0] >= 29 && p[0] <= 361 && p[1] >= 29 && p[1] <= 271));
  const T = mapLeggi(new Uint8Array([26, 28, 10, 5, 119, 97, 116, 101, 114, 18, 13, 24, 3, 34, 9, 9, 0, 0, 18, 20, 0, 0, 20, 15, 40, 128, 32, 120, 2, 0].slice(0, 30)).buffer);
  verifica('mappa: una tile si legge', T.water?.pezzi[0].tipo === 3 && T.water.pezzi[0].linee[0].join() === '0,0,10,0,10,10' && T.water.pezzi[0].linee[0].chiusa, JSON.stringify(T));
  const vera = window.fetch; let chieste = 0; window.fetch = (...x) => { chieste++; return vera(...x); };
  const w = document.createElement('div'); w.style.cssText = 'width:300px;height:200px'; document.body.append(w);
  delete S.settings.mappe; const m = mapViva(w, { percorsi: [{ punti: P }], fissa: true }); await new Promise(z => setTimeout(z, 120));
  verifica('mappa: senza un si\' non parte niente', chieste === 0 && w.textContent.includes('Mostra la mappa'), chieste);
  m.via(); w.remove(); window.fetch = vera;

  sheetCardioRec(today(), 0);
  const tx = document.querySelector('#sheet-body').textContent;
  verifica('uscita: la scheda si apre', /Chilometri/.test(tx) && /Quota/.test(tx) && /Tratti più veloci/.test(tx) && !/undefined|null|NaN/.test(tx));
  for (const o of [{ stile: 'linea' }, { stile: 'adesivo' }, { stile: 'linea', formato: 'storia' }]) { const cv = await disegnaCartolina(cardioDi(today())[0], o); verifica('cartolina: ' + JSON.stringify(o), cv.width === 1080 && cv.height === (o.formato ? 1920 : o.stile === 'adesivo' ? 1080 : 1350)); }
  verifica('cartolina: anche senza percorso', (await disegnaCartolina({ tipo: 'yoga', durata_s: 1800, kcal: 90 })).width === 1080);
  closeSheet();
}

/** Le schede archiviate: via dagli elenchi, non dallo storico. */
function casiArchivio() {
  const riga = { ex: catalogo()[0].id, serie: 3, reps: 8 }, ieri = addDays(today(), -1);
  stato({ palestra: { schede: [{ id: 'a', nome: 'Spinta vecchia', esercizi: [riga] }, { id: 'b', nome: 'Tirata', esercizi: [riga] }],
    sessioni: { [ieri]: { scheda: 'a', serie: [{ ex: riga.ex, kg: 60, reps: 8 }] } } } });
  P(); seguiScheda('a', true); assegnaSettimana('a', [0, 2]);
  archiviaScheda('a', true);
  const foglio = () => document.querySelector('#sheet-body').textContent;
  verifica('archivio: esce da programma e calendario', !segui('a') && !giorniScheda('a').length);
  verifica('archivio: la scheda e le sue sedute ci sono ancora', scheda('a') && seduteScheda('a').length === 1);
  sheetSeduta(today());
  verifica('archivio: non si propone quando registri', !foglio().includes('Spinta vecchia') && foglio().includes('Tirata'));
  sheetSchede();
  verifica('archivio: nell\'elenco resta solo la voce Archiviate', !foglio().includes('Spinta vecchia') && foglio().includes('Archiviate'));
  sheetScheda('a');
  [...document.querySelectorAll('#sheet-body button')].find(b => b.textContent === 'Salva la scheda').click();
  verifica('archivio: correggerla non la ripristina', scheda('a').archiviata === true);
  sheetArchivio();
  document.querySelector('#sheet-body .arch-r .btn').click();
  verifica('archivio: si ripristina con un tocco', schedeVive().length === 2 && !schedeArchiviate().length);
  closeSheet();
}

/** Il mese letto con la vita e i carichi, e i cambi che l'errore copre. */
function casiCorpoVero() {
  const ob = id => ({ obiettivo: { id, pct: { ricomp: 0, cut: -.005, bulk: .0025 }[id] } });
  // due sedute a settimana per nove settimane, carico che cambia di pc% a settimana
  const carichi = pc => {
    const sessioni = {};
    for (let w = 8; w >= 0; w--) for (const g of [1, 4]) {
      const kg = 80 * (1 + pc / 100 * (8 - w));
      sessioni[addDays(today(), -(w * 7 + g))] = { serie: ['panca-piana', 'squat'].map(ex => ({ ex, kg, reps: 8, rir: 2 })) };
    }
    return { sessioni };
  };
  // la vita ogni due settimane, che cambia di cm ogni quattro
  const corpo = (kgSett, cm) => {
    const log = mangia(pesate(kgSett, 60), 2482, 200);
    for (let i = 56; i >= 0; i -= 14) log[addDays(today(), -i)].misure = { vita: 84 + cm * (56 - i) / 28, collo: 38 };
    return log;
  };
  const prova = (nome, id, kgSett, cm, pc, atteso) => {
    stato({ log: corpo(kgSett, cm), settings: ob(id), palestra: pc == null ? {} : carichi(pc) });
    const g = giudizioMese();
    verifica('mese: ' + nome, g.stato === atteso && !!g.azione?.t && !!MESE_STATI[g.stato], `${g.stato} / ${g.azione?.t}`);
    return g;
  };
  prova('peso fermo, vita giu\', carichi su: ti ricomponi', 'ricomp', 0, -1.2, 1, 'ricomp');
  const f = prova('peso fermo e carichi in calo: non e\' "in linea"', 'ricomp', 0, 0, -1, 'forza');
  verifica('mese: coi carichi in calo non propone di tagliare', !/in meno/.test(f.azione.t), f.azione.t);
  prova('peso fermo, vita su', 'ricomp', 0, 1.5, 0, 'grasso');
  prova('peso, vita e carichi immobili', 'ricomp', 0, 0, 0, 'stallo');
  prova('senza pesi non si parla di ricomposizione', 'ricomp', 0, 0, null, 'meta');
  prova('il peso scende bene ma si perde forza', 'cut', -.35, -1.2, -1, 'forza');
  prova('peso quasi fermo, vita giu\', carichi su: non e\' "troppo lento"', 'cut', -.02, -1.5, 1, 'ricomp');
  prova('cresce il peso e non i carichi', 'bulk', .18, 0, 0, 'fermi');
  verifica('mese: la carta ha la riga dei carichi', /Carichi/.test(cardMese().textContent));

  // tre sedute in dieci giorni non sono una tendenza
  const p = carichi(3), tre = {};
  for (const k of Object.keys(p.sessioni).sort().slice(-3)) tre[k] = p.sessioni[k];
  stato({ palestra: { sessioni: tre } });
  verifica('carichi: tre sedute ravvicinate non dicono niente', caricoTrend().stato === null);

  // mezzo centimetro in un mese sta dentro l'errore del metro
  stato({ log: corpo(0, -.4) });
  const c = cambioComposizione();
  verifica('composizione: un cambio piccolo non e\' sicuro', c && !c.sicuro.fm && !c.sicuro.lbm, c && nf(c.dFm, 2));
  verifica('composizione: e allora niente spunta di ricomposizione', !/Ricomposizione/.test(cardCalcoli()?.textContent || ''));
  stato({ log: corpo(0, -2) });
  const d = cambioComposizione();
  verifica('composizione: due centimetri in un mese si vedono', d.sicuro.fm && d.sicuro.lbm && d.dFm < -.8, nf(d.dFm, 2));

  // metro e bioimpedenza non si confrontano fra loro
  const log = corpo(0, 0);
  stato({ log });
  log[addDays(today(), -2)].bia = { bf: composizioneAl(today()).bf + 4 };
  const m = cambioComposizione();
  verifica('composizione: una bioimpedenza nuova non inventa muscolo perso', Math.abs(m.dLbm) < .3, nf(m.dLbm, 2));
  const pr = proiezioneComposizione();
  verifica('previsione: parte dalla bioimpedenza senza scalino', pr.ok && Math.abs(pr.dBf) < .3, pr.ok ? nf(pr.dBf, 2) : pr.perche);
  const s = serieComposizione();
  verifica('composizione nel tempo: un livello solo', Math.abs(s[s.length - 1].bf - composition().bf) < .3
    && Math.abs(s[0].bf - s[s.length - 1].bf) < .3, s.map(x => nf(x.bf, 1)).join(' '));
  log[addDays(today(), -32)].bia = { bf: composizioneAl(today()).bf + 3 };
  const b = cambioComposizione();
  verifica('composizione: due bioimpedenze si confrontano fra loro', b.da === 'bia' && vicino(b.dBf, -3, .01) && b.sicuro.fm, nf(b.dBf, 2));
}

/** L'assistente: connettori, report, chat. Il servizio e' finto: nessuna richiesta esce. */
async function casiAI() {
  const vera = window.fetch, viste = [];
  const sse = (pezzi, ok = 200) => new Response(new ReadableStream({ start(x) {
    // i pacchetti si spezzano dove capita, anche in mezzo a una lettera accentata
    const b = new TextEncoder().encode(pezzi.join('')); for (let i = 0; i < b.length; i += 7) x.enqueue(b.slice(i, i + 7)); x.close();
  } }), { status: ok });
  const risposte = {
    gemini: t => sse([`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'penso', thought: true }, { text: t }] } }] })}\r\n\r\n`,
      `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: ' è' }] }, finishReason: 'STOP' }] })}\r\n\r\n`]),
    openai: t => sse([`: ping\n\ndata: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`, `data: ${JSON.stringify({ choices: [{ delta: { content: ' è' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`]),
    anthropic: t => sse([`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } })}\n\n`,
      `event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', delta: { type: 'text_delta', text: ' è' } })}\n\nevent: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' } })}\n\n`])
  };
  let fa = null;
  window.fetch = async (u, o = {}) => { viste.push({ u: String(u), h: o.headers || {}, b: o.body ? JSON.parse(o.body) : null }); return fa(String(u), o); };
  const fermi = () => { for (const k in _conFermi) delete _conFermi[k]; };
  try {
    const log = mangia(pesate(-0.35), 2300);
    const C1 = chiaveP(D.settimana[dayIdx(ieri())].pasti[0]);
    log[ieri()].pasti[C1] = true; log[ieri()].sonno = 7.5;
    stato({ log, settings: cut, palestra: { sessioni: { [ieri()]: { scheda: 's1', serie: [{ ex: 'panca-piana', kg: 62.5, reps: 8, rir: 2, drop: [{ kg: 40, reps: 10 }] }] } },
      schede: [{ id: 's1', nome: 'Push A', esercizi: [{ ex: 'panca-piana', serie: 3, reps: 6, repsMax: 10, kg: 60 }] }], settimana: { 0: 's1' } } });
    normalize(); S.piano = {}; fondiPiano();

    /* il report */
    const R = dosCrea();
    verifica('report: nessuna sezione saltata', !dosErrori.length, dosErrori.join(' | '));
    verifica('report: porta diario, serie, scheda, obiettivo e ricette', /62,5×8@2\+40×10/.test(R.testo) && /Scheda "Push A"/.test(R.testo)
      && /Perdere grasso/.test(R.testo) && /Fuori piano: giornata 2300/.test(R.testo) && R.testo.includes(dosT(pasto('C1').nome)) && /sonno 7,5/.test(R.testo), R.testo.slice(0, 300));
    verifica('report: il nome non c\'e\'', !R.testo.includes(D.profilo.nome), D.profilo.nome);
    verifica('report: quello che si spegne non esce', (() => { const t = dosCrea({ parti: { cibo: false, gym: false, corpo: false, salute: false, ciclo: false } }).testo;
      return !/giornata|panca|Push A|sonno|Peso di tendenza|kg a settimana/i.test(t) && /Obiettivo/.test(t); })());
    const corto = dosCrea({ max: 11000 });
    verifica('report: sta nel limite del servizio', corto.testo.length <= 11000 && corto.giorni < R.giorni && /Obiettivo/.test(corto.testo), corto.testo.length);

    /* la chiave */
    conScrivi({ attivo: 'gemini', servizi: { gemini: { chiave: 'CHIAVE-PROVA', modelli: ['gemini-3.8-flash', 'gemini-helium', 'gemini-3.5-flash-lite'] } } });
    verifica('chiave: fuori dallo stato, quindi fuori dal backup', !JSON.stringify(S).includes('CHIAVE-PROVA') && conAccendi() && ai.pronta);
    verifica('modelli: si parte dal migliore fra quelli che ci sono', conCoda(conAttivo())[0] === 'gemini-helium');

    /* i tre formati */
    const storia = [{ io: true, testo: 'ciao' }, { testo: 'sì' }, { io: true, testo: 'guarda', immagine: 'data:image/jpeg;base64,QUJD' }];
    const manda = (id, altro = {}) => conManda({ sistema: 'SIS', messaggi: storia, ...altro }, { ...CONNETTORI[id], id, chiave: 'K', scelto: null, modelli: altro.modelli || [] });
    fa = () => risposte.gemini('Ciao'); viste.length = 0;
    let r = await manda('gemini'), v = viste[0];
    verifica('gemini: formato, chiave nell\'intestazione, pensieri esclusi', r.testo === 'Ciao è' && v.h['x-goog-api-key'] === 'K' && !v.u.includes('K&') && !/key=/.test(v.u)
      && v.b.systemInstruction.parts[0].text === 'SIS' && v.b.contents[1].role === 'model' && v.b.contents[2].parts[0].inlineData.data === 'QUJD', JSON.stringify(r));
    fa = () => risposte.openai('Ciao'); viste.length = 0;
    r = await manda('groq', { json: true }); v = viste[0];
    verifica('compatibili OpenAI: formato', r.testo === 'Ciao è' && v.h.authorization === 'Bearer K' && v.b.messages[0].role === 'system' && v.b.messages[2].role === 'assistant'
      && v.b.messages[3].content[1].image_url.url.startsWith('data:') && v.b.response_format.type === 'json_object', JSON.stringify(v.b).slice(0, 200));
    fa = () => risposte.anthropic('Ciao'); viste.length = 0;
    r = await manda('anthropic'); v = viste[0];
    verifica('claude: formato', r.testo === 'Ciao è' && v.h['x-api-key'] === 'K' && v.b.model === 'claude-opus-5-5' && v.b.system === 'SIS' && v.b.max_tokens > 0
      && v.b.messages[2].content[0].source.data === 'QUJD' && !('temperature' in v.b), JSON.stringify(v.b).slice(0, 200));

    /* quando va storto */
    const no = (n, t) => new Response(t, { status: n });
    fa = u => u.includes('helium') ? no(429, '{"error":{"message":"quota","details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}') : risposte.gemini('Ok');
    fermi(); viste.length = 0; r = await manda('gemini'); await manda('gemini');
    verifica('quota finita: passa al modello dopo, lo dice, e non ci riprova', r.modello === 'gemini-4-hydrogen' && r.ripiego === 'gemini-helium' && viste.filter(x => x.u.includes('helium')).length === 1, JSON.stringify(r));
    fermi(); let e = null; fa = () => no(400, '{"error":{"code":400,"message":"API key not valid","details":[{"reason":"API_KEY_INVALID"}]}}'); viste.length = 0;
    try { await manda('gemini'); } catch (x) { e = x; }
    verifica('chiave sbagliata: si ferma subito e lo spiega', e?.codice === 'AI_CHIAVE' && viste.length === 1 && /chiave/.test(e.message), e?.message);
    let n = 0; fa = () => ++n === 1 ? no(400, '{"error":{"message":"Unknown name thinkingConfig"}}') : risposte.gemini('Ok'); viste.length = 0;
    r = await manda('gemini');
    verifica('un campo facoltativo rifiutato: riprova senza', r.testo === 'Ok è' && r.modello === 'gemini-helium' && viste[0].b.generationConfig && !viste[1].b.generationConfig);
    e = null; fa = () => sse([`data: ${JSON.stringify({ choices: [{ delta: { content: 'Meta' } }] })}\n\n`, 'data: {"error":{"message":"x","code":502}}\n\n']); viste.length = 0;
    try { await manda('openrouter'); } catch (x) { e = x; }
    verifica('rotta a meta\': tiene quello scritto e non ricomincia', e?.testo === 'Meta' && viste.length === 1, e?.message);

    /* la chat: il report c'e' dalla prima domanda, il testo resta testo */
    fermi(); _chatMsg = []; _chatDi = chatChiave(); fa = () => risposte.gemini('Ecco.\n```azioni\n[{"tipo":"creaExtra","nome":"pizza","kcal":850,"p":33,"c":110,"g":30,"fibre":6}]\n```'); viste.length = 0;
    await chatManda('Come va?');
    const M = chatMsg(); v = viste[0];
    verifica('chat: il report parte con la prima domanda', v.b.systemInstruction.parts[0].text.includes('62,5×8@2+40×10') && v.b.contents.length === 1 && /Come va\?/.test(v.b.contents[0].parts[0].text));
    verifica('chat: la proposta esce dal testo e non si applica da sola', chatSpezza(M[1].testo).testo.startsWith('Ecco.') && M[1].az?.extra[0].kcal === 850 && !(S.log[today()]?.extra || []).some(x => x.nome === 'pizza'), JSON.stringify(M[1]));
    chatApplica(M[1]); const messa = S.log[today()].extra.some(x => x.nome === 'pizza'); chatAnnulla(M[1]);
    verifica('chat: applica e annulla una voce del diario', messa && !S.log[today()].extra.some(x => x.nome === 'pizza'));
    viste.length = 0; await chatManda('E ora?');
    verifica('chat: ricorda la conversazione e che fine ha fatto la proposta', viste[0].b.contents.length === 3 && /annullata/.test(viste[0].b.contents[2].parts[0].text));
    verifica('chat: un blocco a meta\' non si vede', chatSpezza('Testo\n```azi').testo === 'Testo' && chatSpezza('Testo\n```azioni\n[{"ti').testo === 'Testo');
    const d = el('div'); d.append(chatMd('# Titolo\n- **uno** <img src=x onerror=alert(1)>\n- [due](javascript:alert(1))\n\n|a|b|\n|-|-|\n|1|2|\n![x](http://x/y.png)'));
    verifica('chat: niente HTML, link o immagini dal modello', !d.querySelector('img,a,script') && d.querySelectorAll('li').length === 2 && d.querySelector('b').textContent === 'uno' && d.querySelectorAll('tr').length === 2, d.innerHTML);
    verifica('chat: "non saltare la cena" e\' un buon consiglio', !chatStona('Non saltare la cena. Salti lo spuntino una volta su sei.') && chatStona('Domani salta la cena.'));

    /* le proposte nel piano */
    const s0 = D.settimana[0].pasti.map(x => x.codice).join();
    const az = chatControlla([{ tipo: 'creaAlimento', nome: 'Lupini Prova', kcal: 192, p: 20.3, c: 7.6, g: 10.8, fibre: 5 },
      { tipo: 'creaRicetta', codice: 'ai-bowl', nome: 'Bowl', ingredienti: [{ alimento: 'lupini prova', qta: 150 }] },
      { tipo: 'assegnaPasto', giorno: 0, slot: 'pranzo', codice: 'ai-bowl' }, { tipo: 'assegnaPasto', giorno: 9, slot: 'x', codice: 'C1' },
      { tipo: 'creaScheda', nome: 'Petto', esercizi: [{ id: 'panca-piana', serie: 99, reps: 6, repsMax: 4, kg: 60 }, { id: 'inventato' }] }, { tipo: 'cancellaTutto' }]);
    verifica('proposte: si tiene solo quello che esiste', az.pasti.length === 1 && az.ricette.length === 1 && az.schede[0].esercizi.length === 1
      && az.schede[0].esercizi[0].serie === 12 && az.schede[0].esercizi[0].repsMax === 6 && az.avvisi.length === 3, JSON.stringify(az.avvisi));
    const m = { az }; chatApplica(m);
    const dentro = D.settimana[0].pasti[1].codice === 'ai-bowl' && D.alimenti['lupini prova']?.fonte === 'stima' && schede().length === 2;
    chatAnnulla(m);
    verifica('proposte: applica al piano e torna com\'era', dentro && D.settimana[0].pasti.map(x => x.codice).join() === s0 && !D.alimenti['lupini prova'] && !D.pasti['ai-bowl'] && schede().length === 1);
    S.settings.preferenze = { di_piu: [], di_meno: [], mai: ['soia'], note: '' };
    const mai = chatControlla([{ tipo: 'assegnaPasto', giorno: 1, slot: 'Colazione', codice: 'C1' }]);
    verifica('proposte: quello che non mangi mai non passa', !mai.pasti.length && /mai/.test(mai.avvisi[0]), mai.avvisi.join());

    /* comincio da zero */
    stato({}); S.settings.pianoBase = 'vuoto'; S.palestra = {}; normalize(); fondiPiano();
    const V = dosCrea();
    verifica('report: regge il piano vuoto, e dice cosa manca', !dosErrori.length && /non dichiarato/.test(V.testo) && /Nessuna pesata/.test(V.testo) && !/null|undefined|NaN/.test(V.testo), dosErrori.join(' | ') || V.testo.slice(0, 600));
  } finally { window.fetch = vera; localStorage.removeItem(CON_CHIAVE); localStorage.removeItem(chatChiave()); _chatMsg = null; conAccendi(); }
}

/* ------------------------------------------------------------------ via */
(async () => {
  const out = document.getElementById('esito');
  try {
    await caricaApp();
    for (const f of [casiMese, casiPrevisione, casiAttivita, casiMisure, casiDiario, casiScarico, casiCalendario, casiSpunti, casiPrevisioni, casiTarget, casiGeneraSettimana, casiLeve, casiAllinea, casiMicro, casiRango, casiComposizione, casiBilanciere, casiLogo, casiProfilo, casiArchivio, casiSociale, casiUscite, casiAI, casiCorpoVero, casiVuoto]) {
      try { await f(); } catch (e) { verifica(f.name + ' non deve lanciare', false, e.message); }
    }
  } catch (e) {
    verifica('l\'app si carica', false, e.message);
  }
  const ko = RISULTATI.filter(r => !r.ok);
  document.title = ko.length ? `FALLITI ${ko.length}/${RISULTATI.length}` : `OK ${RISULTATI.length}/${RISULTATI.length}`;
  out.innerHTML = `<b class="${ko.length ? 'ko' : 'ok'}">${document.title}</b>\n\n`
    + RISULTATI.map(r => `<span class="${r.ok ? 'ok' : 'ko'}">${r.ok ? '✓' : '✗'}</span> ${r.nome}`
      + (r.dettaglio && !r.ok ? `  — ${r.dettaglio}` : '')).join('\n');
})();
