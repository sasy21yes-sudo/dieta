/* Il mese: basta, devo fare di piu', o altro?
 *
 * L'app sapeva gia' tutto quello che serve per rispondere — il ritmo vero del
 * peso, l'obiettivo scelto con il suo ritmo, cosa si e' mangiato, quanto ci si
 * e' allenati — e non lo metteva mai insieme. La previsione rispondeva a "cosa
 * succederebbe seguendo il piano", la revisione confrontava gli ingressi con i
 * target, e la domanda vera restava senza risposta: *sta funzionando?*
 *
 * Qui la risposta e' una, ed e' costruita in quest'ordine:
 *
 * 1. **il risultato**: il ritmo del peso misurato sulle pesate degli ultimi 28
 *    giorni, contro il ritmo dell'obiettivo. E' l'unico confronto che dice se
 *    basta. Accanto, vita e composizione in chili, che per una ricomposizione
 *    contano piu' della bilancia;
 * 2. **perche'**: quello che ci hai messo dentro — calorie, proteine, quanto
 *    hai registrato, forza, attivita';
 * 3. **una cosa da fare**, una sola. Cambiarne cinque insieme rende
 *    impossibile capire quale ha funzionato.
 *
 * Due regole di sempre: niente si applica da solo (la cosa da fare porta dove
 * si fa), e quando i dati non bastano lo si dice invece di inventare un
 * verdetto.
 */
'use strict';

const MESE_GG = 28;
/* Le linee guida OMS 2020 per gli adulti: 150-300 minuti a settimana di
   attivita' moderata, oppure 75-150 di intensa, e la forza almeno due giorni.
   Un minuto intenso vale due moderati: e' l'equivalenza che usano loro. */
const OMS_MIN = 150;
const OMS_FORZA = 2;
const MET_INTENSO = 6;

/** La regressione del peso sulle pesate della finestra, anomalie escluse. */
function ritmoPeso(k = today(), n = MESE_GG) {
  const pts = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(k, -i), w = S.log[d]?.peso;
    if (w == null) continue;
    if (typeof pesataAnomala === 'function' && pesataAnomala(d)) continue;
    pts.push({ x: n - 1 - i, y: w, k: d });
  }
  if (pts.length < 8) return { ok: false, n: pts.length, perche: 'poche pesate' };
  const span = pts[pts.length - 1].x - pts[0].x;
  if (span < 14) return { ok: false, n: pts.length, perche: 'pesate troppo ravvicinate' };
  const mx = avg(pts.map(p => p.x)), my = avg(pts.map(p => p.y));
  let sxx = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); }
  const m = sxy / sxx;
  const res = pts.map(p => p.y - (my + m * (p.x - mx)));
  const sd = Math.sqrt(res.reduce((a, r) => a + r * r, 0) / Math.max(1, pts.length - 2));
  return { ok: true, kgSett: m * 7, se: (sd / Math.sqrt(sxx)) * 7, n: pts.length, span,
           da: pts[0].k, a: pts[pts.length - 1].k };
}

/** L'ultima rilevazione di una misura fino a quel giorno. */
function misuraAl(id, k) {
  const gg = Object.keys(S.log).filter(d => d <= k && S.log[d]?.misure?.[id] != null).sort();
  if (!gg.length) return null;
  const d = gg[gg.length - 1];
  return { k: d, v: S.log[d].misure[id] };
}

/**
 * Di quanto si e' mossa una misura nell'ultimo mese.
 * Il confronto e' fra l'ultima rilevazione e quella di almeno tre settimane
 * prima — il metro si passa ogni due settimane, e due rilevazioni a sette
 * giorni dicono rumore — ma non oltre i due mesi, che sarebbe un'altra storia.
 */
function cambioMisura(id, k = today()) {
  const ult = misuraAl(id, k);
  if (!ult || ult.k < addDays(k, -MESE_GG)) return null;
  const pre = misuraAl(id, addDays(ult.k, -21));
  if (!pre || pre.k < addDays(ult.k, -60)) return { ora: ult.v, k: ult.k, delta: null };
  return { ora: ult.v, k: ult.k, da: pre.k, prima: pre.v, delta: ult.v - pre.v };
}

/* Quanto sbaglia una misura ripetuta dalla stessa persona: il metro in
   centimetri, la bioimpedenza in punti di grasso. Sono ipotesi prudenti, non
   misure su chi usa l'app; se le sue rilevazioni ballano di piu', vale il suo
   errore. `CHIARO` e' la soglia del 90%: sotto, un cambio non si racconta. */
const ERR_METRO = 0.7;
const ERR_BIA = 1;
const CHIARO = 1.64;

/**
 * Di quanto si muove una misura in un mese, e con che errore.
 *
 * La retta su tutte le rilevazioni degli ultimi due mesi, non la differenza fra
 * due: con il metro ogni due settimane l'errore si dimezza. `null` se non c'e'
 * una rilevazione recente, o se sono tutte troppo vicine.
 */
function tendenzaMisura(id, k = today()) {
  const t0 = addDays(k, -60), x = d => (new Date(d) - new Date(t0)) / 864e5;
  const pts = Object.keys(S.log).filter(d => d > t0 && d <= k && S.log[d]?.misure?.[id] != null)
    .sort().map(d => ({ k: d, x: x(d), y: +S.log[d].misure[id] }));
  const n = pts.length, ult = pts[n - 1];
  if (n < 2 || ult.k < addDays(k, -MESE_GG) || ult.x - pts[0].x < 21) return null;
  const mx = avg(pts.map(p => p.x)), my = avg(pts.map(p => p.y));
  let sxx = 0, sxy = 0;
  for (const p of pts) { sxx += (p.x - mx) ** 2; sxy += (p.x - mx) * (p.y - my); }
  const m = sxy / sxx, ora = my + m * (ult.x - mx);
  const sd = n < 4 ? 0 : Math.sqrt(pts.reduce((a, p) => a + (p.y - my - m * (p.x - mx)) ** 2, 0) / (n - 2));
  const delta = m * MESE_GG, err = Math.max(ERR_METRO, sd) / Math.sqrt(sxx) * MESE_GG;
  return { ora, prima: ora - delta, delta, err, n, chiaro: Math.abs(delta) > CHIARO * err };
}

/** Peso, grasso, magra e grassa a una certa data, con le misure di allora.
    `soloFormula` ignora la bioimpedenza: serve a chi confronta due date. */
function composizioneAl(k, soloFormula) {
  const peso = trendW(k);
  if (peso == null) return null;
  const bia = !soloFormula && typeof ultimaBia === 'function' ? ultimaBia(k) : null;
  const vita = misuraAl('vita', k), collo = misuraAl('collo', k), fi = misuraAl('fianchi', k);
  let bf = null, quando = null;
  if (bia?.fresca) { bf = bia.bf; quando = 'bia:' + bia.k; }
  else if (vita && collo && collo.v >= 32 && collo.v <= 48) {
    bf = bodyFat(vita.v, collo.v, D.profilo.altezza_cm, D.profilo.sesso, fi?.v);
    quando = 'vita:' + vita.k;
  }
  if (bf == null) return { peso };
  const fm = peso * bf / 100;
  return { peso, bf, fm, lbm: peso - fm, quando };
}

/**
 * Di quanti punti la bioimpedenza in uso sta sopra la formula, lo stesso
 * giorno. Chi disegna la composizione nel tempo sposta la formula di questo
 * scarto: il livello e' quello della bioimpedenza, il movimento quello del
 * metro. Mescolarle punto per punto disegnava uno scalino che non c'e'.
 */
function scartoBia(k = today()) {
  const b = ultimaBia(k);
  if (!b?.fresca) return 0;
  const f = composizioneAl(b.k, true);
  return f?.bf == null ? 0 : b.bf - f.bf;
}

/**
 * Come si e' divisa la variazione di peso nel mese, e quanto ci si puo' credere.
 *
 * **Mai due strumenti diversi.** Con due bioimpedenze si confrontano quelle;
 * altrimenti la formula con la formula. Metro a inizio mese e bioimpedenza alla
 * fine davano 2,7 kg di muscolo persi a un corpo immutato: era la differenza
 * fra i due strumenti.
 *
 * Il collo e' uno solo per tutte e due le date: in un mese cambia meno di
 * quanto si sbagli a misurarlo, e mezzo centimetro li' sposta la stima quanto
 * mezzo centimetro di vita.
 *
 * `sicuro` dice quali dei cambi escono dall'errore. Chi li mostra lo guarda.
 */
function cambioComposizione(k = today()) {
  const fai = (bf, bf0, errBf, peso, peso0, da) => {
    if (bf == null || bf0 == null || peso == null || peso0 == null) return null;
    const c = (w, b) => ({ peso: w, bf: b, fm: w * b / 100, lbm: w * (1 - b / 100) });
    const ora = c(peso, bf), prima = c(peso0, bf0);
    const eB = peso * errBf / 100, eP = dailyNoise() * Math.sqrt(2 / 7), q = bf / 100;
    const r = { ora, prima, da, dFm: ora.fm - prima.fm, dLbm: ora.lbm - prima.lbm, dBf: bf - bf0,
      err: { fm: Math.hypot(eB, q * eP), lbm: Math.hypot(eB, (1 - q) * eP), bf: errBf } };
    r.sicuro = { fm: Math.abs(r.dFm) > CHIARO * r.err.fm, lbm: Math.abs(r.dLbm) > CHIARO * r.err.lbm,
      bf: Math.abs(r.dBf) > CHIARO * errBf };
    return r;
  };
  const b = ultimaBia(k), b0 = b?.fresca ? ultimaBia(addDays(b.k, -21)) : null;
  if (b0 && b0.k >= addDays(b.k, -60))
    return fai(b.bf, b0.bf, ERR_BIA * Math.SQRT2, trendW(b.k), trendW(b0.k), 'bia');

  const V = tendenzaMisura('vita', k);
  if (!V) return null;
  const colli = Object.keys(S.log).filter(d => d > addDays(k, -60) && d <= k && S.log[d]?.misure?.collo != null)
    .map(d => +S.log[d].misure.collo);
  const collo = colli.length ? avg(colli) : misuraAl('collo', k)?.v;
  if (!(collo >= 32 && collo <= 48)) return null;
  const h = D.profilo.altezza_cm, sesso = D.profilo.sesso;
  const F = sesso === 'f' ? tendenzaMisura('fianchi', k) : null, fi = misuraAl('fianchi', k)?.v;
  const bf = (v, f) => bodyFat(v, collo, h, sesso, f);
  const f1 = F ? F.ora : fi, f0 = F ? F.prima : fi;
  const perCm = Math.abs((bf(V.ora + .5, f1) ?? 0) - (bf(V.ora - .5, f1) ?? 0));
  return fai(bf(V.ora, f1), bf(V.prima, f0), perCm * Math.hypot(V.err, F ? F.err : 0),
    trendW(k), trendW(addDays(k, -MESE_GG)), 'formula');
}

/**
 * Attivita' su un elenco di giorni: minuti equivalenti (un minuto intenso ne
 * vale due) e giorni di forza. I pesi non entrano nei minuti: per l'OMS la
 * forza e' una raccomandazione a parte, e sommarli farebbe sembrare coperto il
 * cuore da chi fa solo panca.
 */
function attivitaGiorni(giorni) {
  let mod = 0, int = 0, forza = 0, sedute = 0;
  for (const d of giorni) {
    if (typeof serieDelGiorno === 'function' && serieDelGiorno(d).length) { forza++; sedute++; }
    if (typeof cardioDi === 'function') for (const c of cardioDi(d)) {
      const min = (c.durata_s || 0) / 60, met = cardioTipo(c.tipo).met || 0;
      if (met >= MET_INTENSO) int += min; else if (met >= 3) mod += min;
      sedute++;
    }
    const hs = S.hyrox?.sessioni?.[d];
    if (hs?.fatto) { int += hs.durata || 45; sedute++; }
  }
  return { mod, int, eq: mod + 2 * int, forza, sedute };
}

/** La settimana di calendario in corso, da lunedi' a oggi. */
function settimanaInCorso(k = today()) {
  const out = [];
  for (let i = dayIdx(k); i >= 0; i--) out.push(addDays(k, -i));
  return out;
}

/** Calorie, proteine e registro sui giorni chiusi della finestra. */
function ingressiMese(k = today()) {
  const giorni = lastDays(addDays(k, -1), MESE_GG);
  let n = 0, kcal = 0, p = 0, tk = 0, tp = 0;
  for (const d of giorni) {
    const c = consumed(d);
    if (!(c.kcal > 0)) continue;
    const t = dayTarget(d);
    n++; kcal += c.kcal; p += c.p; tk += t.kcal || 0; tp += t.p || 0;
  }
  if (!n) return { n: 0, giorni: giorni.length };
  return { n, giorni: giorni.length, kcal: kcal / n, p: p / n,
           tKcal: tk / n, tP: tp / n,
           rKcal: tk ? kcal / tk : null, rP: tp ? p / tp : null };
}

/* Le parole del verdetto: titolo, colore, e la riga sotto. */
const MESE_STATI = {
  linea:   { t: 'In linea', cls: 'ok' },
  lento:   { t: 'Troppo lento', cls: 'warn' },
  veloce:  { t: 'Troppo veloce', cls: 'warn' },
  opposto: { t: 'Nella direzione sbagliata', cls: 'bad' },
  giu:     { t: 'Stai perdendo peso', cls: 'warn' },
  su:      { t: 'Stai prendendo peso', cls: 'warn' },
  incerto: { t: 'Non ancora chiaro', cls: 'mute' },
  dati:    { t: 'Servono piu\' pesate', cls: 'mute' },
  libero:  { t: 'Scegli un obiettivo', cls: 'mute' },
  // quello che la bilancia da sola non dice: vita e carichi
  ricomp:  { t: 'Ti stai ricomponendo', cls: 'ok' },
  vita:    { t: 'La vita scende, il peso poco', cls: 'ok' },
  grasso:  { t: 'Peso fermo, ma la vita sale', cls: 'warn' },
  forza:   { t: 'I carichi stanno scendendo', cls: 'warn' },
  fermi:   { t: 'Il peso sale, i carichi no', cls: 'warn' },
  stallo:  { t: 'Tutto fermo', cls: 'mute' },
  meta:    { t: 'Peso fermo, il resto non si vede', cls: 'mute' }
};

/**
 * Il verdetto del peso, riletto con la vita e i carichi.
 *
 * La bilancia da sola non distingue una ricomposizione da un mese buttato: in
 * tutti e due i casi sta ferma. La differenza e' nella vita e nei pesi che si
 * sollevano, e finche' il giudizio non li guardava chi perdeva forza da due
 * mesi leggeva "In linea".
 *
 * @param gr  il grasso: 'giu', 'su', 'ferma', o null se non si distingue
 * @param fo  i carichi: 'su', 'giu', 'fermi', o null
 */
function statoCorpo(stato, ob, gr, fo) {
  if (ob.id === 'ricomp' && stato === 'linea') {
    if (gr === 'su') return 'grasso';
    if (fo === 'giu') return 'forza';
    if (gr === 'giu' && fo === 'su') return 'ricomp';
    if (gr === 'giu' || fo === 'su') return 'linea';
    return gr && fo ? 'stallo' : 'meta';
  }
  if (ob.pct < 0) {
    if (stato === 'lento' && gr === 'giu' && fo !== 'giu') return fo === 'su' ? 'ricomp' : 'vita';
    if (stato === 'linea' && fo === 'giu') return 'forza';
  }
  if (ob.pct > 0 && stato === 'linea') {
    if (fo === 'giu') return 'forza';
    if (fo === 'fermi') return 'fermi';
  }
  return stato;
}

/**
 * Il giudizio sul mese.
 *
 * Le fasce sono larghe di proposito: con un obiettivo di −0,35 kg a settimana
 * "in linea" va da −0,18 a −0,53. Il peso di tendenza ha un rumore vero, e
 * fasce strette farebbero cambiare verdetto ogni due giorni.
 */
function giudizioMese(k = today()) {
  const R = ritmoPeso(k), ob = typeof obiettivoAttivo === 'function' ? obiettivoAttivo() : null;
  const w = trendW(k);
  const I = ingressiMese(k);
  const A = attivitaGiorni(lastDays(k, MESE_GG));
  const sett = MESE_GG / 7;
  const att = { eqSett: A.eq / sett, forzaSett: A.forza / sett, sedute: A.sedute };
  const vita = cambioMisura('vita', k);
  const comp = cambioComposizione(k);
  const forza = caricoTrend(k);
  const V = tendenzaMisura('vita', k);
  const verso = (d, si) => si ? (d < 0 ? 'giu' : 'su') : null;
  const grasso = comp?.da === 'bia' && comp.sicuro.fm ? verso(comp.dFm, true)
    : !V ? null : verso(V.delta, V.chiaro) || (CHIARO * V.err <= 1.2 ? 'ferma' : null);
  const base = { R, ob, w, I, att, vita, comp, forza, grasso, misuraVita: !!V };

  if (!R.ok) return { ...base, stato: 'dati', azione: azioneMese('dati', base) };
  if (!ob) return { ...base, stato: 'libero', azione: azioneMese('libero', base) };

  const obSett = ob.pct * w;                    // kg a settimana, col segno
  const r = R.kgSett, ci = 1.96 * R.se;
  let stato;
  if (ob.pct < 0 || ob.pct > 0) {
    const s = Math.sign(ob.pct), rr = r * s, oo = Math.abs(obSett);
    if (ci > oo) stato = 'incerto';
    else if (rr <= -0.05) stato = -rr > CHIARO * R.se ? 'opposto' : 'lento';
    else if (rr < 0.5 * oo) stato = 'lento';
    else if (rr > 1.5 * oo) stato = 'veloce';
    else stato = 'linea';
  } else {
    const fascia = Math.max(0.07, 0.0015 * w);
    if (ci > 2 * fascia) stato = 'incerto';
    // fuori dalla fascia, ma anche fuori dal rumore: o e' solo un mese storto
    else if (Math.abs(r) > fascia) stato = Math.abs(r) <= CHIARO * R.se ? 'incerto' : r < 0 ? 'giu' : 'su';
    else stato = 'linea';
  }
  stato = statoCorpo(stato, ob, grasso, forza.stato);
  const g = { ...base, stato, obSett };
  g.azione = azioneMese(stato, g);
  return g;
}

/**
 * La cosa da fare, una sola, e dove si fa.
 *
 * L'ordine delle domande e' quello che evita il consiglio sbagliato: prima se
 * i dati bastano, poi se il piano e' stato seguito — abbassare il target a chi
 * non lo sta centrando vorrebbe dire correggere il metro invece del gesto — e
 * solo alla fine se il piano va cambiato. Mai saltare pasti, mai compensare:
 * il passo e' sempre di circa 150 kcal al giorno, cioe' una delle leve del
 * piano, e si decide altrove.
 */
function azioneMese(stato, g) {
  const target = { bt: 'Apri “Quanto mangiare”',
    go: () => { if (typeof pianoTab !== 'undefined') pianoTab = 'target'; apri('#/piano'); } };
  const gym = { bt: 'Apri Gym', go: () => apri('#/palestra') };
  const I = g.I, att = g.att;
  const poco = I.n < I.giorni / 2;
  if (stato === 'dati') return {
    t: 'Pesati almeno quattro mattine a settimana',
    d: `Negli ultimi ${MESE_GG} giorni ci sono ${g.R.n} pesate utili. Ne servono almeno otto, `
      + 'distribuite su due settimane, per distinguere un ritmo dall\'oscillazione dell\'acqua.' };
  if (stato === 'libero') return {
    t: 'Scegli cosa stai cercando di fare',
    d: 'Perdere grasso, ricomporsi, mantenere o crescere: senza un obiettivo il ritmo si vede, '
      + 'ma non si puo\' dire se basta.', ...target };
  if (stato === 'incerto') return {
    t: 'Continua cosi\' ancora una o due settimane',
    d: 'Le pesate oscillano piu\' di quanto il peso si sia mosso: per ora il ritmo non si '
      + 'distingue dal rumore. Pesarsi ogni mattina lo rende chiaro prima.' };
  if (stato === 'meta') {
    if (!g.misuraVita) return { t: 'Misura la vita ogni due settimane',
      d: 'In una ricomposizione il peso resta fermo: se sta funzionando lo dicono la vita che scende e '
        + 'i carichi che salgono. Servono due misure ad almeno tre settimane, una recente.',
      bt: 'Apri Corpo', go: () => apri('#/corpo') };
    if (att.forzaSett < OMS_FORZA) return { t: 'Servono i pesi, e qui ce ne sono pochi',
      d: `${nf(att.forzaSett, 1)} giorni di forza a settimana negli ultimi ${MESE_GG}. Senza, il peso fermo `
        + 'resta solo peso fermo. Se ti alleni altrove, registra le serie.', ...gym };
    return { t: 'Continua, e riguarda fra due settimane',
      d: 'Vita e carichi si sono mossi meno di quanto si sbaglia a misurarli: per ora non si puo\' dire '
        + 'se ti stai ricomponendo.' };
  }
  if (poco) return {
    t: 'Registra quello che mangi',
    d: `Hai registrato ${I.n} giorni su ${I.giorni}. Prima di cambiare il piano serve sapere se `
      + 'lo stai seguendo: con meta\' delle giornate vuote non si puo\' dire.' };

  const sopra = I.rKcal != null && I.rKcal > 1.05, sotto = I.rKcal != null && I.rKcal < 0.95;
  const dk = I.tKcal != null ? Math.round(I.kcal - I.tKcal) : 0;
  const proteBasse = I.rP != null && I.rP < 0.9;
  const proteRiga = proteBasse
    ? `Le proteine sono a ${nf(I.p)} g contro ${nf(I.tP)}: portarle al target protegge la massa magra.`
    : null;
  const cut = g.ob.pct < 0, bulk = g.ob.pct > 0;

  if ((cut && (stato === 'lento' || stato === 'opposto')) || (!cut && !bulk && stato === 'su')) {
    if (sopra) return { t: 'Torna al target, prima di abbassarlo',
      d: `In media hai mangiato ${nf(dk)} kcal al giorno sopra il target. Centrarlo e\' gia\' la `
        + 'correzione: abbassare il numero non serve se non lo si sta seguendo.' };
    if (att.eqSett < OMS_MIN) return { t: 'Aggiungi un po\' di movimento, oppure 150 kcal in meno',
      d: `Il target lo stai seguendo. Fai ${nf(att.eqSett)} minuti di attivita\' a settimana, sotto i `
        + `${OMS_MIN} delle linee guida: due camminate veloci da mezz'ora, o circa 150 kcal in meno `
        + 'al giorno, spostano il ritmo verso l\'obiettivo.', ...target };
    return { t: 'Abbassa il target di circa 150 kcal',
      d: 'Il target lo stai seguendo e ti muovi abbastanza: il dispendio vero e\' piu\' basso di '
        + 'quanto il piano supponeva. Un passo da 150 kcal al giorno, poi si riguarda fra un mese.',
      ...target };
  }
  if (cut && stato === 'veloce') return {
    t: 'Rallenta: circa 150 kcal in piu\' al giorno',
    d: (sotto ? `Stai mangiando ${nf(-dk)} kcal sotto il target. ` : '')
      + 'Scendere piu\' in fretta del ritmo scelto costa massa magra ed e\' difficile da reggere.'
      + (proteRiga ? ' ' + proteRiga : ''), ...target };
  if ((bulk && (stato === 'lento' || stato === 'opposto')) || (!cut && !bulk && stato === 'giu')) {
    if (sotto) return { t: 'Arriva al target, prima di alzarlo',
      d: `In media hai mangiato ${nf(-dk)} kcal al giorno sotto il target: centrarlo e\' gia\' la correzione.` };
    return { t: 'Alza il target di circa 150 kcal',
      d: 'Il target lo stai seguendo e il peso non sale quanto serve: il dispendio e\' piu\' alto '
        + 'di quanto il piano supponeva.', ...target };
  }
  if (bulk && stato === 'veloce') return {
    t: 'Rallenta: circa 150 kcal in meno al giorno',
    d: 'Salire piu\' in fretta del ritmo scelto aggiunge soprattutto grasso.', ...target };

  /* La bilancia va dove deve e il corpo no. Prima quello che manca di sicuro —
     proteine, sedute — e solo dopo le calorie. */
  if (['forza', 'fermi', 'stallo', 'grasso'].includes(stato)) {
    if (proteBasse) return { t: 'Alza le proteine', d: proteRiga };
    if (att.forzaSett < OMS_FORZA) return { t: 'Aggiungi la forza',
      d: `${nf(att.forzaSett, 1)} giorni di pesi a settimana: con almeno ${OMS_FORZA} il muscolo ha un `
        + 'motivo per restare.', ...gym };
    if (stato === 'grasso') return sopra ? { t: 'Torna al target, prima di abbassarlo',
      d: `In media hai mangiato ${nf(dk)} kcal al giorno sopra il target, e la vita sale.` }
      : { t: 'Circa 150 kcal in meno al giorno',
        d: 'In una ricomposizione la bilancia resta ferma e la vita scende. Se sale, conviene un '
          + 'piccolo deficit, poi si riguarda fra un mese.', ...target };
    const cala = g.forza.mediana == null ? '' : `Nelle ultime otto settimane i massimali stimati scendono di circa ${nf(Math.abs(g.forza.mediana), 1)}% a settimana, `
      + 'contando anche le ripetizioni. ';
    if (stato === 'forza') {
      if (sotto) return { t: 'Arriva al target',
        d: cala + `Stai mangiando ${nf(-dk)} kcal al giorno sotto quello che avevi deciso.` };
      return cut ? { t: 'Rallenta: circa 150 kcal in piu\' al giorno',
        d: cala + 'Il peso scende come volevi, ma perdere forza a lungo puo\' voler dire perdere anche '
          + 'muscolo. Se in questo periodo hai dormito male, parti da li\'.', ...target }
        : { t: 'Guarda il recupero, prima delle calorie',
          d: cala + 'Sonno, troppe serie o una settimana di scarico rimandata sono le cause piu\' comuni.', ...gym };
    }
    return { t: 'Fai salire i carichi',
      d: (stato === 'stallo' ? 'Peso, vita e carichi sono fermi. ' : 'Se i carichi non salgono, quello che prendi '
        + 'rischia di essere soprattutto grasso. ')
        + 'Una ripetizione in piu\' alla volta, o il disco piu\' piccolo che hai.', ...gym };
  }

  // in linea: la cosa da fare e' non cambiare niente, salvo un buco evidente
  if (proteBasse) return { t: 'Il ritmo va bene: alza le proteine', d: proteRiga };
  if (att.forzaSett < OMS_FORZA) return {
    t: 'Il ritmo va bene: aggiungi la forza',
    d: `${nf(att.forzaSett, 1)} giorni di pesi a settimana: con almeno ${OMS_FORZA} quello che `
      + 'perdi o prendi e\' piu\' grasso e meno muscolo.', ...gym };
  const prove = [g.grasso === 'giu' && 'la vita scende', g.forza.stato === 'su' && 'i carichi salgono'].filter(Boolean);
  return { t: 'Non cambiare niente',
    d: (prove.length ? capIniziale(prove.join(' e ')) + '. ' : 'Il ritmo e\' quello che hai scelto. ')
      + 'Riguarda fra un mese.' };
}

/* ================================================================ la carta */

/** Il ritmo scritto per un umano: "−0,17 kg a settimana". */
function ritmoTesto(x) {
  return `${x > 0 ? '+' : x < 0 ? '−' : ''}${nf(Math.abs(x), 2)} kg`;
}

/** Una riga dell'elenco "cosa ci hai messo": nome, valore, metro, e se va. */
function rigaIngresso(lab, val, metro, stato) {
  return `<div class="ms-r"><span class="l">${lab}</span>`
    + `<span class="v">${val}</span><span class="m">${metro}</span>`
    + `<span class="s ${stato}">${stato === 'ok' ? '✓' : stato === 'warn' ? '!' : '–'}</span></div>`;
}

function cardMese(k = today()) {
  const g = giudizioMese(k), S0 = MESE_STATI[g.stato];
  const c = el('div', 'card mese');
  // il periodo sotto il verdetto, non sopra: un'etichetta sopra il titolo
  // e' il segno piu' comune del design generato, e il titolo e' la risposta
  c.append(el('div', 'ms-ver ' + S0.cls, `<span class="dot"></span><b>${S0.t}</b>`));
  c.append(el('div', 'ms-per', `Gli ultimi ${MESE_GG} giorni${g.ob ? ', obiettivo: ' + esc(g.ob.n.toLowerCase()) : ''}`));

  /* --- il risultato: tre riquadri, e i chili sono chili --- */
  const T = el('div', 'ms-tiles');
  const tile = (et, v, sub, cls = '') =>
    `<div class="ms-t ${cls}"><span class="et">${et}</span><span class="v">${v}</span>`
    + `<span class="sub">${sub}</span></div>`;
  let h = '';
  const segno = x => x > 0 ? '+' : x < 0 ? '−' : '';
  if (g.R.ok) h += tile('Peso',
    `${segno(g.R.kgSett)}${nf(Math.abs(g.R.kgSett), 2)}<em>kg</em>`,
    'a settimana' + (g.obSett != null ? `, obiettivo ${ritmoTesto(g.obSett)}` : ''));
  else h += tile('Peso', '–', `${g.R.n} pesate su 8`);
  if (g.vita?.delta != null) h += tile('Vita', `${g.vita.delta > 0 ? '+' : g.vita.delta < 0 ? '−' : ''}${nf(Math.abs(g.vita.delta), 1)}<em>cm</em>`,
    `${nf(g.vita.ora, 1)} cm adesso`);
  else h += tile('Vita', g.vita ? `${nf(g.vita.ora, 1)}<em>cm</em>` : '–',
    g.vita ? 'manca una misura di un mese fa' : 'nessuna misura recente');
  if (g.comp?.sicuro.fm) h += tile('Grasso', `${g.comp.dFm > 0 ? '+' : '−'}${nf(Math.abs(g.comp.dFm), 1)}<em>kg</em>`,
    g.comp.sicuro.lbm ? `magra ${g.comp.dLbm > 0 ? '+' : '−'}${nf(Math.abs(g.comp.dLbm), 1)} kg` : 'magra: non si distingue');
  else if (g.comp) h += tile('Grasso', '–', `meno di ${nf(CHIARO * g.comp.err.fm, 1)} kg: non si distingue`);
  else h += tile('Grasso', '–', 'serve una misura nuova della vita');
  T.innerHTML = h;
  c.append(T);

  /* --- la cosa da fare --- */
  const a = g.azione;
  const box = el('div', 'ms-fai');
  box.innerHTML = `<b>${esc(a.t)}</b>` + (a.d ? `<p>${esc(a.d)}</p>` : '');
  // la cosa da fare porta dove si fa, e non la fa: niente si applica da solo
  if (a.go) {
    const b = el('button', 'btn wide');
    b.textContent = a.bt;
    b.onclick = a.go;
    box.append(b);
  }
  c.append(box);

  /* --- perche': cosa ci hai messo --- */
  const I = g.I, at = g.att;
  const st = (r, lo = 0.95, hi = 1.05) => r == null ? 'mute' : r >= lo && r <= hi ? 'ok' : 'warn';
  let rr = '';
  rr += rigaIngresso('Registro', `${I.n}/${I.giorni}`, 'giorni', I.n >= I.giorni * 0.75 ? 'ok' : I.n >= I.giorni / 2 ? 'mute' : 'warn');
  if (I.n) {
    rr += rigaIngresso('Calorie', nf(I.kcal), `/ ${nf(I.tKcal)} kcal`, st(I.rKcal));
    rr += rigaIngresso('Proteine', nf(I.p), `/ ${nf(I.tP)} g`, I.rP == null ? 'mute' : I.rP >= 0.9 ? 'ok' : 'warn');
  }
  rr += rigaIngresso('Forza', nf(at.forzaSett, 1), `/ ${OMS_FORZA} giorni a sett.`, at.forzaSett >= OMS_FORZA ? 'ok' : 'warn');
  rr += rigaIngresso('Attività', nf(at.eqSett), `/ ${OMS_MIN} min a sett.`, at.eqSett >= OMS_MIN ? 'ok' : 'warn');
  const fo = g.forza;
  if (fo.mediana != null) rr += rigaIngresso('Carichi', `${fo.mediana > 0 ? '+' : fo.mediana < 0 ? '−' : ''}${nf(Math.abs(fo.mediana), 1)}%`,
    'a settimana', fo.stato === 'su' ? 'ok' : fo.stato === 'giu' ? 'warn' : 'mute');
  else if (at.forzaSett > 0) rr += rigaIngresso('Carichi', '–', 'servono più sedute', 'mute');
  const det = el('div', 'ms-in');
  det.innerHTML = `<span class="et">Cosa ci hai messo</span>${rr}`;
  c.append(det);

  c.append(el('p', 'note',
    'Ritmo: la retta sulle pesate del mese. Calorie e proteine: media dei giorni registrati '
    + 'fino a ieri. Attività: i minuti intensi contano doppio, come per l\'OMS. Carichi: i massimali '
    + 'stimati delle ultime otto settimane, esercizio per esercizio.'));
  return c;
}

/** Gli anelli della settimana in Gym: attività e forza, come Fitness. */
function cardAnelliSettimana(k = today()) {
  const gg = settimanaInCorso(k), A = attivitaGiorni(gg);
  const qa = A.eq / OMS_MIN, qf = A.forza / OMS_FORZA;
  const c = el('div', 'card anelli');
  const svg = `<svg viewBox="0 0 120 120" aria-hidden="true">
      <circle class="tr a" cx="60" cy="60" r="50" fill="none" stroke-width="14"></circle>
      <circle class="ar a" cx="60" cy="60" r="50" fill="none" stroke-width="14" stroke-linecap="round"></circle>
      <circle class="tr f" cx="60" cy="60" r="33" fill="none" stroke-width="14"></circle>
      <circle class="ar f" cx="60" cy="60" r="33" fill="none" stroke-width="14" stroke-linecap="round"></circle>
    </svg>`;
  const ring = el('div', 'an-r', svg);
  c.append(ring);
  const t = el('div', 'an-t');
  t.innerHTML = `<span class="eyebrow">Questa settimana</span>
    <div class="an-l a"><i></i><span class="n">Attività</span>
      <span class="v">${nf(A.eq)}<em>/${OMS_MIN} min</em></span></div>
    <div class="an-l f"><i></i><span class="n">Forza</span>
      <span class="v">${A.forza}<em>/${OMS_FORZA} giorni</em></span></div>
    <span class="an-s">${A.int ? `${nf(A.int)} min intensi contano doppio` : 'cardio e sport, non i pesi'}</span>`;
  c.append(t);
  const [aA, aF] = [ring.querySelector('.ar.a'), ring.querySelector('.ar.f')];
  // pieni al valore giusto prima di qualunque animazione
  if (typeof anelloFermo === 'function') { anelloFermo(aA, Math.min(qa, 1)); anelloFermo(aF, Math.min(qf, 1)); }
  if (typeof osserva === 'function' && typeof riempiAnello === 'function')
    osserva(ring, () => { riempiAnello(aA, Math.min(qa, 1)); riempiAnello(aF, Math.min(qf, 1), { ritardo: 260 }); });
  return c;
}

/**
 * Da tenere d'occhio: quello che il verdetto del mese non dice gia'.
 *
 * Gli avvisi dell'analisi stavano nella vista Sintesi, che e' stata tolta
 * perche' rispondeva alla stessa domanda del mese e della revisione con un
 * terzo metro (sette giorni). Restano solo quelli che il mese non copre —
 * fibre, carboidrati, grassi, acqua, sonno, caffeina, passi, aderenza,
 * sintomi, B12 — o la stessa cosa verrebbe detta due volte nella stessa
 * pagina: calorie, proteine e pesate le dice gia' la carta sopra.
 */
const DA_OCCHIO = /Fibre|Carboidrati|Grassi|Bevi|Dormi|Coca|Passi|Aderenza|Sintomi|B12|Dose/;
function cardDaTenereDOcchio(k = today()) {
  if (typeof analyse !== 'function') return null;
  const F = analyse(k).filter(f => f[0] !== 'ok' && DA_OCCHIO.test(f[2]));
  if (!F.length) return null;
  const c = el('div', 'card');
  c.append(el('h2', 'sec', 'Da tenere d\'occhio'));
  c.lastChild.style.marginTop = '0';
  c.append(el('p', 'note', 'Sugli ultimi sette giorni chiusi.'));
  for (const [kind, , title, body] of F) {
    c.append(el('div', 'occ-r ' + kind,
      `<span class="dot"></span><div><b>${esc(title)}</b><p>${body}</p></div>`));
  }
  return c;
}
