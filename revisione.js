/* Revisione settimanale.
 *
 * La settimana e' l'unita' di misura giusta per questa app: il giorno e' pieno
 * di rumore, il mese arriva troppo tardi per correggere. Qui si confronta la
 * settimana appena chiusa con quella prima, si dice cosa non ha funzionato,
 * come si sistema e — la parte che conta — QUALE UNA COSA cambiare.
 *
 * Il tono resta descrittivo. Non c'e' nessun voto sulla persona e nessuna
 * riga suggerisce di saltare pasti o di compensare: il bilancio e' settimanale
 * per definizione, ed e' proprio questa schermata a dirlo.
 */
'use strict';

/* --------------------------------------------------------------- periodo
 *
 * Di suo la revisione guarda la settimana chiusa, e resta il default per il
 * motivo di sempre: sette giorni sono l'unita' giusta, il giorno e' rumore e
 * il mese arriva tardi per correggere.
 *
 * Ma il ritmo settimanale non copre tutto. Le due settimane di ferie, il mese
 * fra due visite, i dieci giorni di un ciclo di scarico sono periodi veri, e
 * tagliarli a fette di sette li spezza a meta'. Da qui la scelta delle date.
 *
 * Una regola sopra le altre: il confronto e' sempre con il periodo di **pari
 * lunghezza** subito prima. Mettere venti giorni contro i sette precedenti
 * direbbe che hai camminato tre volte tanto — vero, e senza alcun significato.
 */
let revPeriodo = null;                 // null = la settimana chiusa
const REV_MAX_GG = 366;                // oltre l'anno non e' piu' una revisione

/** Le date da `a` indietro fino a `da`, dalla piu' recente alla piu' vecchia. */
function revGiorni(da, a) {
  const out = [];
  let k = a;
  while (k >= da && out.length < REV_MAX_GG) { out.push(k); k = addDays(k, -1); }
  return out;
}

/** I sette giorni chiusi, e i sette prima di quelli. */
function revPeriodoSettimana(k = today()) {
  // le pause non si tolgono qui: la settimana resta di sette giorni per le
  // date in testata. Si tolgono nel conteggio, dove falserebbero le medie
  const giorni = windowDays(k, 7);
  /* `custom` dice **come si sta scegliendo** (bottone o campi data),
     `settimana` dice **cos'e' il tratto**. Erano la stessa cosa, e le due
     domande hanno risposta diversa in un caso che capita subito: aprire i
     campi data sulla settimana che stavi guardando. */
  return { giorni, prima: windowDays(addDays(k, -7), 7),
           da: giorni[6], a: giorni[0], n: 7, custom: false, settimana: true,
           nome: 'settimana', primaNome: 'la settimana prima',
           confronto: 'Rispetto alla settimana prima', su: 'sulla settimana prima' };
}

/** Un periodo qualunque fra due date. Lo compone anche il cruscotto. */
function revPeriodoDate(d1, d2) {
  const [da, a] = d1 <= d2 ? [d1, d2] : [d2, d1];
  const giorni = revGiorni(da, a), n = giorni.length;
  // le preposizioni articolate si scrivono qui una volta: "Rispetto a la
  // settimana prima" e' il genere di dettaglio che fa sembrare l'app tradotta
  const q = n === 7 ? 'sette' : String(n);
  /* Sette giorni chiusi **sono** la settimana chiusa, comunque ci si sia
     arrivati: le parole e l'impegno seguono il tratto, non il selettore. */
  const s = revPeriodoSettimana();
  const sett = da === s.da && a === s.a;
  if (sett) return { ...s, custom: true, da, a };
  return { giorni, prima: lastDays(addDays(da, -1), n), da, a, n,
           custom: true, settimana: false,
           nome: 'periodo', primaNome: `i ${q} giorni prima`,
           confronto: `Rispetto ai ${q} giorni prima`, su: `sui ${q} giorni prima` };
}

/** Quello scelto dall'utente, se c'e'; altrimenti la settimana chiusa. */
function revPeriodoAttivo(k = today()) {
  if (!revPeriodo || !revPeriodo.da || !revPeriodo.a) return revPeriodoSettimana(k);
  return revPeriodoDate(revPeriodo.da, revPeriodo.a);
}

const MESI_BR = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu',
                 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/** "12 mar - 18 mar", che in testata si legge meglio di due date ISO. */
function revEtichetta(per) {
  const MM = MESI_BR;
  const f = k => `${+k.slice(8)} ${MM[+k.slice(5, 7) - 1]}`;
  return `${f(per.da)} \u2013 ${f(per.a)}`;
}

/** Quanti giorni di questa settimana erano in pausa. */
function pausaSettimana(giorni) {
  return typeof inPausa === 'function' ? giorni.filter(inPausa).length : 0;
}

function mediaSu(giorni, fn) {
  const v = giorni.map(fn).filter(x => x != null && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
function contaSu2(giorni, fn) { return giorni.filter(fn).length; }

/**
 * Le metriche della settimana, ognuna con il valore di adesso, quello di
 * prima e il bersaglio. `verso` dice in che direzione e' un miglioramento:
 * serve a colorare il delta senza doverlo decidere ogni volta a mano.
 */
/**
 * Quante sedute a settimana fai di solito.
 * Serve come metro quando non c'e' un obiettivo dichiarato: confrontarti con
 * un 4 tirato fuori dal nulla direbbe "sotto" a chi si allena tre volte per
 * scelta, il che e' un giudizio e non una misura.
 */
function seduteAbituali(k = today(), settimane = 8) {
  const conta = [];
  for (let w = 1; w <= settimane; w++) {
    const gg = windowDays(addDays(k, -7 * (w - 1)), 7);
    const n = gg.filter(x => allenatoIl(x)).length;
    if (n) conta.push(n);
  }
  if (!conta.length) return 0;
  conta.sort((a, b) => a - b);
  return Math.max(1, Math.round(conta[Math.floor(conta.length / 2)]));
}

function revMetriche(per) {
  const filtra = g => typeof senzaPause === 'function' ? senzaPause(g) : g;
  // un periodo interamente in pausa non si filtra a zero: si lascia com'e',
  // altrimenti non resterebbe niente da confrontare e la revisione direbbe
  // "nessun dato" quando invece i dati ci sono, sono solo da non giudicare
  const q = filtra(per.giorni), p0 = filtra(per.prima);
  const questa = q.length ? q : per.giorni;
  const prima = p0.length ? p0 : per.prima;
  const cons = g => g.map(x => S.log[x] ? consumed(x) : null).filter(m => m && m.kcal > 400);
  const cm = (g, id) => { const c = cons(g); return c.length ? c.reduce((a, m) => a + m[id], 0) / c.length : null; };
  const md = (g, id) => mediaSu(g, x => S.log[x]?.[id]);
  const sed = g => contaSu2(g, x => allenatoIl(x));
  const T = D.target;
  // con HYROX spento il numero di sedute a settimana non lo dichiara nessuno:
  // si prende il ritmo abituale delle ultime otto settimane, non una costante
  // l'obiettivo e' per settimana: su un periodo di altra lunghezza si scala,
  // altrimenti un mese risulterebbe sempre "sopra" e cinque giorni sempre sotto
  const perSett = (typeof usaHyrox === 'function' && usaHyrox()
    && S.hyrox?.profilo?.sedute) || seduteAbituali(per.a) || 3;
  const seduteObiettivo = Math.max(1, Math.round(perSett * per.n / 7));

  return [
    { id: 'kcal', lab: 'Calorie', ora: cm(questa, 'kcal'), pre: cm(prima, 'kcal'),
      tgt: T.kcal, unit: 'kcal', dec: 0, verso: 'target' },
    { id: 'p', lab: 'Proteine', ora: cm(questa, 'p'), pre: cm(prima, 'p'),
      tgt: T.p, unit: 'g', dec: 0, verso: 'su' },
    /* Carboidrati e grassi guardano al TARGET e non verso l'alto: per le
       proteine "di piu'" e' quasi sempre meglio, per questi due no. Nove
       calorie al grammo di grasso comprimono i carboidrati senza che il
       totale si muova, ed e' esattamente il caso che le calorie da sole non
       fanno vedere. */
    { id: 'c', lab: 'Carboidrati', ora: cm(questa, 'c'), pre: cm(prima, 'c'),
      tgt: T.c, unit: 'g', dec: 0, verso: 'target' },
    { id: 'g', lab: 'Grassi', ora: cm(questa, 'g'), pre: cm(prima, 'g'),
      tgt: T.g, unit: 'g', dec: 0, verso: 'target' },
    { id: 'fibre', lab: 'Fibre', ora: cm(questa, 'fibre'), pre: cm(prima, 'fibre'),
      tgt: T.fibre, unit: 'g', dec: 0, verso: 'su' },
    { id: 'acqua', lab: 'Acqua', ora: md(questa, 'acqua'), pre: md(prima, 'acqua'),
      tgt: T.acqua_l, unit: 'L', dec: 1, verso: 'su' },
    { id: 'sonno', lab: 'Sonno', ora: md(questa, 'sonno'), pre: md(prima, 'sonno'),
      tgt: T.sonno_h, unit: 'h', dec: 1, verso: 'su' },
    { id: 'passi', lab: 'Passi', ora: md(questa, 'passi'), pre: md(prima, 'passi'),
      tgt: T.passi, unit: '', dec: 0, verso: 'su' },
    { id: 'sedute', lab: 'Allenamenti', ora: sed(questa), pre: sed(prima),
      tgt: seduteObiettivo, unit: '', dec: 0, verso: 'su' },
    /* Si chiamava "Giorni registrati" e contava le **pesate**: chi registrava
       tutto tranne il peso si vedeva dare zero su sette e il primo posto fra
       gli errori. Il criterio e' giusto — la pesata e' quella che alimenta il
       filtro di Kalman, ed e' il motivo per cui questa riga pesa 100 — quindi
       si corregge l'etichetta, che era l'unica cosa a mentire. */
    { id: 'registro', lab: 'Giorni con la pesata', ora: contaSu2(questa, x => S.log[x]?.peso != null),
      pre: contaSu2(prima, x => S.log[x]?.peso != null), tgt: per.n, unit: '', dec: 0, verso: 'su' }
  ];
}

/**
 * Cosa non ha funzionato, come si sistema, e la UNA cosa da cambiare.
 * L'ordine di priorita' non e' l'ordine in cui i controlli sono scritti: e'
 * quello dell'impatto reale. Il sonno prima dei passi, il registro prima delle
 * fibre, perche' senza dati non si corregge niente.
 */
function revDiagnosi(per) {
  const questa = per.giorni;
  const M = revMetriche(per);
  // "questa settimana" e "nel periodo" non sono la stessa frase: la diagnosi
  // deve leggersi uguale in entrambi i casi, e non c'e' modo di scriverlo una
  // volta sola senza che una delle due suoni sbagliata
  const NP = per.settimana ? 'in settimana' : 'nel periodo';
  const m = id => M.find(x => x.id === id);
  const T = D.target;
  const errori = [];
  const agg = (peso, id, t, cosa, come) => errori.push({ peso, id, t, cosa, come });

  const reg = m('registro');
  if (reg.ora <= Math.floor(per.n / 2)) agg(100, 'registro', 'Troppi giorni senza pesata',
    `${reg.ora} pesate su ${per.n}. Sotto la meta' la media mobile non significa niente, e senza quella il motore di previsione resta fermo alla formula: tutti i numeri che leggi valgono meno.`,
    'Pesati appena sveglio, dopo il bagno, prima di bere. Trenta secondi, sempre alla stessa ora: e\' l\'unica abitudine da cui dipendono tutte le altre.');

  const p = m('p');
  if (p.ora != null && p.ora < T.p * 0.9) agg(92, 'p', 'Proteine sotto il target',
    `Media ${nf(p.ora)} g contro ${T.p}. In ricomposizione e' la variabile che protegge la massa magra mentre tutto il resto si muove: e' quella che si sistema per prima.`,
    `Ti mancano circa ${nf(T.p - p.ora)} g al giorno. Il punto piu' facile e' la colazione, dove quasi tutti stanno sotto i 20 g: aggiungere una fonte proteica li' vale piu' che aumentare la cena.`);

  const sn = m('sonno');
  if (sn.ora != null && sn.ora < 6.5) agg(88, 'sonno', 'Dormi troppo poco',
    `Media ${nf(sn.ora, 1)} ore. Il sonno insufficiente alza la fame del giorno dopo e abbassa la sintesi proteica: agisce contemporaneamente su quanto mangi e su quanto costruisci.`,
    'Sposta indietro la sveglia della sera, non avanti quella del mattino. E l\'ultimo caffe entro le 16: l\'emivita della caffeina e\' cinque-sei ore.');

  const sed = m('sedute');
  if (sed.ora < sed.tgt) agg(80, 'sedute', 'Meno allenamenti del previsto',
    `${sed.ora} sedute su ${sed.tgt} attese ${NP}. Un periodo sotto non rompe niente; se succede due volte di fila, il problema non e' la volonta\' ma il numero che hai scelto.`,
    `Se ${sed.tgt} sono troppe, abbassale a ${Math.max(2, sed.tgt - 1)}: un programma che rispetti batte sempre uno piu' ambizioso che salti.`);

  const kc = m('kcal');
  if (kc.ora != null) {
    const scarto = (kc.ora - T.kcal) / T.kcal;
    if (scarto < -0.12) agg(76, 'kcal', 'Mangi meno del piano',
      `Media ${nf(kc.ora)} kcal contro ${nf(T.kcal)} (${nf(scarto * 100)}%). Il deficit involontario e' il modo piu' comune di allenarsi senza costruire: il materiale non c'e'.`,
      'Guarda quale pasto salti piu' + 'spesso e sostituiscilo con qualcosa che mangeresti davvero. Non serve aggiungere alla cena quello che manca al mattino.');
    else if (scarto > 0.12) agg(70, 'kcal', 'Mangi piu\' del piano',
      `Media ${nf(kc.ora)} kcal contro ${nf(T.kcal)}. Su un periodo breve non e' un problema; se continua, la vita sale prima dei carichi.`,
      'Prima di togliere calorie, controlla che il piano sia ancora quello giusto: se il target e\' vecchio di due mesi il problema e\' il target, non la settimana.');
  }

  /* I grassi sotto il pavimento pesano piu' di qualsiasi altra cosa dopo le
     proteine, e piu' delle calorie: li' non si sta sbagliando un bilancio, si
     sta togliendo il substrato agli ormoni. Sopra il pavimento tornano a
     essere una voce come le altre, e scendono in fondo. */
  const gr = m('g'), pav = typeof pavimentoGrassi === 'function' ? pavimentoGrassi(per.a) : null;
  if (gr.ora != null && T.g) {
    if (pav && gr.ora < pav) agg(84, 'g', 'Grassi sotto il minimo',
      `Media ${nf(gr.ora)} g, sotto i ${pav} g che sono 0,6 g per kg del tuo peso. Sotto quella quota il grasso non e' piu' una voce del bilancio: e' il substrato degli ormoni steroidei e il veicolo delle vitamine liposolubili. E' una soglia di letteratura, non una misura su di te.`,
      `Trenta grammi di frutta secca, o un cucchiaio d'olio in piu' al giorno, coprono da soli il divario. Non serve cambiare i pasti: serve non toglierli.`);
    else if (gr.ora < T.g * 0.8) agg(54, 'g', 'Grassi sotto il target',
      `Media ${nf(gr.ora)} g contro ${T.g}. Sei sopra il minimo, quindi non e' urgente — ma e' la voce piu' facile da rimettere in riga, perche' bastano pochi grammi.`,
      'Frutta secca a colazione o un filo d\'olio a crudo sulla verdura: sono grammi che entrano senza doverli pesare tutti i giorni.');
    else if (gr.ora > T.g * 1.25) agg(50, 'g', 'Grassi sopra il target',
      `Media ${nf(gr.ora)} g contro ${T.g}. Non c'e' niente di sbagliato nel grasso in se': il punto e' che a nove calorie al grammo occupa spazio in fretta, e lo toglie ai carboidrati.`,
      'Guarda i condimenti prima dei cibi: l\'olio a occhio sulla padella e\' il posto dove finiscono piu\' grammi di quanti se ne contino.');
  }

  const ca = m('c');
  if (ca.ora != null && T.c) {
    if (ca.ora < T.c * 0.85) agg(74, 'c', 'Carboidrati sotto il target',
      `Media ${nf(ca.ora)} g contro ${T.c}. Sono il carburante delle serie pesanti e il modo piu' rapido di rimettere glicogeno: quando calano, il primo segno non e' sulla bilancia, e' sulle ultime ripetizioni e sul recupero fra le serie.`,
      'Il punto piu\' facile e\' il pasto prima dell\'allenamento: e\' li\' che i carboidrati fanno la differenza che si sente, e non serve aggiungerli altrove.');
    else if (ca.ora > T.c * 1.2) agg(46, 'c', 'Carboidrati sopra il target',
      `Media ${nf(ca.ora)} g contro ${T.c}. Di per se' non e' un problema: vale la pena guardare se proteine o grassi sono scesi per fargli posto, perche' e' li' che si perde qualcosa.`,
      'Prima di togliere, controlla gli altri due: se proteine e grassi sono in linea, questo scarto e\' solo il modo in cui hai distribuito le calorie.');
  }

  const aq = m('acqua');
  if (aq.ora != null && aq.ora < T.acqua_l * 0.75) agg(58, 'acqua', 'Bevi poco per le fibre che mangi',
    `Media ${nf(aq.ora, 1)} L contro ${nf(T.acqua_l, 1)}. Fibre alte e acqua bassa danno gonfiore e stitichezza, non regolarita'.`,
    'Bottiglia in vista sulla scrivania: si beve quello che si vede. Un bicchiere prima di ogni pasto sono gia\' tre.');

  const fb = m('fibre');
  if (fb.ora != null && fb.ora < T.fibre * 0.7) agg(52, 'fibre', 'Fibre indietro',
    `Media ${nf(fb.ora)} g contro ${T.fibre}. Di solito significa che stai saltando i legumi, e con loro se ne vanno anche ferro e sazieta'.`,
    'Una porzione di legumi al giorno chiude quasi tutto il divario da sola. Alza gradualmente: piu' + ' di 5 g a settimana di salto si sente sulla pancia.');

  const ps = m('passi');
  if (ps.ora != null && ps.ora < T.passi * 0.7) agg(44, 'passi', 'Poco movimento fuori dagli allenamenti',
    `Media ${nf(ps.ora)} passi contro ${nf(T.passi)}. E' la leva piu' indolore sul dispendio: non fa venire fame come il cardio e non costa recupero.`,
    'Duemila passi in piu\' sono circa venti minuti di camminata, o le scale al posto dell\'ascensore per una settimana.');

  errori.sort((a, b) => b.peso - a.peso);
  const priorita = errori[0] || null;
  return { metriche: M, errori, priorita, giorni: questa, per };
}

/** Il giudizio di sintesi: una parola, e il perche'. */
function revVerdetto(diag) {
  const n = diag.errori.length;
  const grave = diag.errori.filter(e => e.peso >= 80).length;
  const nome = diag.per?.settimana ? 'settimana' : 'periodo';
  if (!n) return { parola: 'Impeccabile', d: 'Nessuno scostamento degno di nota. Continua cosi\' e lascia lavorare il tempo.' };
  if (grave === 0 && n <= 2) return { parola: 'Buona', d: 'Qualche dettaglio da limare, niente che cambi la direzione.' };
  if (grave === 0) return { parola: 'Nella norma', d: 'Diverse cose da sistemare, nessuna urgente. Prendine una.' };
  if (grave === 1) return { parola: 'Da correggere', d: 'Una cosa importante e\' scivolata. Vale la pena occuparsene subito.' };
  return { parola: nome === 'settimana' ? 'Settimana storta' : 'Periodo storto',
           d: 'Piu\' di una cosa importante e\' saltata. Non e\' il momento di cambiare il piano: e\' il momento di tornare a registrare.' };
}

/**
 * La leva giusta per la priorita' della settimana.
 *
 * Il file data/dieta.json contiene una chiave leve: quattro mosse da +/-150
 * kcal scritte a mano da chi ha costruito il piano — "+25 g di burro
 * d'arachidi a colazione". Erano li' dalla prima versione e non le leggeva
 * nessuno. Sono esattamente la risposta alla domanda che la revisione
 * lasciava aperta.
 *
 * Si sceglie per SEGNO: se mangi meno del piano servono le leve che aggiungono,
 * se mangi di piu' quelle che tolgono. Sulle altre priorita' — sonno, passi,
 * acqua — non si propone niente: le calorie non c'entrano, e infilarcele
 * sarebbe un consiglio a caso.
 */
function levaPerPriorita(p) {
  const leve = D.leve || [];
  if (!leve.length || !p) return [];
  const su = /sotto il target|mangi meno|proteine/i.test(p.t);
  const giu = /sopra il target|mangi piu/i.test(p.t);
  if (!su && !giu) return [];
  return leve.filter(l => su ? l.delta_kcal > 0 : l.delta_kcal < 0).slice(0, 2);
}

/** L'impegno in corso, se e' di questa settimana o della precedente. */
function impegno() { return S.settings?.impegno || null; }

/**
 * L'impegno della settimana scorsa e' stato mantenuto?
 * Non lo chiede all'utente e basta: guarda se la metrica che aveva generato la
 * priorita' e' migliorata davvero. Una domanda a cui si puo' rispondere "si'"
 * senza che sia vero non serve a niente.
 */
function esitoImpegno(k = today()) {
  const imp = impegno();
  if (!imp) return null;
  // l'impegno e' settimanale per costruzione: si guarda sempre la settimana
  // chiusa, anche se sullo schermo l'utente sta guardando un altro periodo
  const sett = revPeriodoSettimana(k);
  if (imp.settimana === sett.giorni[0]) return null;      // e' quello in corso
  const ora = revDiagnosi(sett);
  const ancora = ora.errori.find(e => e.t === imp.cosa);
  return { imp, risolto: !ancora, gravita: ancora ? ancora.peso : 0,
           priorita: ora.priorita && ora.priorita.t === imp.cosa };
}

/* ================================================================= vista */
function viewRevisione(v) {
  const k = today();
  const per = revPeriodoAttivo(k);
  const diag = revDiagnosi(per);
  const ver = revVerdetto(diag);
  const questa = per.giorni;
  // la costanza deve coprire lo stesso tratto del periodo, ultimo giorno
  // compreso
  const co = typeof costanze === 'function' ? costanze(per.a, per.n) : null;

  /* --- testata --- */
  const testa = el('div', 'rev-hero');
  testa.append(el('div', 'rev-kick',
    `${per.settimana ? 'Settimana chiusa' : per.n + ' giorni'} · ${revEtichetta(per)}`));
  const parola = el('div', 'rev-parola', esc(ver.parola));
  testa.append(parola);
  testa.append(el('div', 'rev-sotto', esc(ver.d)));

  if (co) {
    const box = el('div', 'rev-anello');
    const R = 34, W = 86;
    const s = mk('svg', { viewBox: `0 0 ${W} ${W}` });
    s.append(mk('circle', { cx: W / 2, cy: W / 2, r: R, fill: 'none',
      stroke: 'var(--wash)', 'stroke-width': 8 }));
    const arco = mk('circle', { cx: W / 2, cy: W / 2, r: R, fill: 'none',
      stroke: 'var(--pine)', 'stroke-width': 8, 'stroke-linecap': 'round',
      transform: `rotate(-90 ${W / 2} ${W / 2})` });
    s.append(arco);
    box.append(s);
    const num = el('div', 'rev-anello-n', nf(co.generale, 0));
    anelloFermo(arco, co.generale / 100);   // stato finale subito leggibile
    box.append(num);
    box.append(el('div', 'rev-anello-l', 'costanza'));
    testa.append(box);
    osserva(box, () => {
      riempiAnello(arco, co.generale / 100);
      contaSu(num, co.generale, { dur: 1000 });
    });
  }
  v.append(testa);
  osserva(parola, () => pulsa(parola, { scala: 1.05, dur: 620 }));

  v.append(cardPeriodoRevisione(per));

  /* --- l'impegno della settimana scorsa ---
     Vale solo sulla settimana: e' un patto che si chiude di domenica, e su un
     periodo scelto a mano non ci sarebbe niente a cui agganciarlo. */
  const es = per.settimana ? esitoImpegno(k) : null;
  if (es) {
    const ci = el('div', 'card imp-esito' + (es.risolto ? ' ok' : ''));
    ci.append(el('div', 'eyebrow', 'L\'impegno della settimana scorsa'));
    ci.append(el('div', 'imp-t', esc(es.imp.cosa)));
    ci.append(el('div', 'muted', es.risolto
      ? 'Non compare piu\' fra le cose che non hanno funzionato. Non e\' una tua '
        + 'impressione: e\' sparito dai numeri. Tienilo, e passa al prossimo.'
      : es.priorita
        ? 'E\' ancora la prima cosa che non funziona. Non e\' un rimprovero: vuol dire '
          + 'che la mossa scelta era troppo grande, o che non era quella giusta. '
          + 'Prova a spezzarla in qualcosa di piu\' piccolo.'
        : 'C\'e\' ancora, ma pesa meno di prima: qualcosa si e\' mosso. Vale la pena '
          + 'tenerlo un\'altra settimana.'));
    const b = el('button', 'btn wide');
    b.style.marginTop = '10px';
    b.textContent = es.risolto ? 'Chiudilo' : 'Lo lascio perdere';
    b.onclick = () => { delete S.settings.impegno; save(); route(); };
    ci.append(b);
    v.append(ci);
    if (es.risolto) osserva(ci, () => { pulsa(ci); coriandoli(ci); });
    ci.style.position = 'relative';
  }

  /* --- i numeri, con il confronto --- */
  const cn = el('div', 'cw');
  cn.append(el('h3', null, per.confronto));
  cn.append(el('div', 'sub', `Una riga per voce. Il pallino vuoto e\' ${per.primaNome}, quello pieno il periodo che stai guardando: la lunghezza del tratto e\' quanto ti sei mosso.`));
  cn.append(chartPendenza(diag.metriche, per));
  v.append(cn);

  /* --- griglia dei numeri animati --- */
  const g = el('div', 'rev-nums');
  for (const m of diag.metriche) {
    if (m.ora == null) continue;
    const d = m.pre == null ? null : m.ora - m.pre;
    const meglio = d == null ? null
      : m.verso === 'target' ? Math.abs(m.ora - m.tgt) < Math.abs(m.pre - m.tgt)
      : d > 0;
    const box = el('div', 'rev-num');
    const optD = { dec: m.dec, segno: true, suffisso: ' ' + per.su };
    const uguale = d != null && Math.abs(d) < .5 / Math.pow(10, m.dec);
    box.innerHTML = `<span class="l">${esc(m.lab)}</span>
      <span class="v">${esc(testoNum(m.ora, { dec: m.dec }))}</span>
      <span class="d ${d == null ? '' : uguale ? '' : meglio ? 'up' : 'dn'}">${
        d == null ? 'niente prima' : uguale ? 'come ' + per.primaNome
          : esc(testoNum(d, optD))}</span>`;
    g.append(box);
    osserva(box, () => {
      contaSu(box.querySelector('.v'), m.ora, { dec: m.dec, dur: 850 });
      if (d != null && !uguale) contaSu(box.querySelector('.d'), d, { ...optD, dur: 850 });
    });
  }
  v.append(g);
  osserva(g, () => entrata([...g.children], { passo: 45 }));

  /* --- cosa non ha funzionato --- */
  const ce = el('div', 'cw');
  ce.append(el('h3', null, diag.errori.length ? 'Cosa non ha funzionato' : 'Non e\' andato storto niente'));
  if (!diag.errori.length) {
    ce.append(el('p', 'note', 'Su questo tratto non emergono scostamenti degni di nota. E\' il caso piu\' raro e il piu\' noioso da leggere: va benissimo cosi\'.'));
  } else {
    ce.append(el('div', 'sub', 'In ordine di quanto pesa sul risultato, non di quanto e\' evidente.'));
    for (const [i, e] of diag.errori.entries()) {
      const r = el('div', 'rev-err' + (e.peso >= 80 ? ' grave' : ''));
      r.innerHTML = `<span class="n">${i + 1}</span>
        <span class="b"><span class="t">${esc(e.t)}</span>
        <span class="c">${e.cosa}</span></span>`;
      ce.append(r);
    }
    osserva(ce, () => entrata([...ce.querySelectorAll('.rev-err')], { passo: 90 }));
  }
  v.append(ce);

  /* --- come migliorare --- */
  if (diag.errori.length) {
    const cm = el('div', 'cw');
    cm.append(el('h3', null, 'Come si sistema'));
    cm.append(el('div', 'sub', 'Una mossa concreta per ognuna. Non servono tutte insieme.'));
    for (const e of diag.errori) {
      const r = el('div', 'rev-fix');
      r.innerHTML = `<span class="t">${esc(e.t)}</span><span class="c">${e.come}</span>`;
      cm.append(r);
    }
    osserva(cm, () => entrata([...cm.querySelectorAll('.rev-fix')], { passo: 80 }));
    v.append(cm);
  }

  /* --- la priorita', e l'impegno che ne nasce --- */
  if (diag.priorita) {
    const cp = el('div', 'rev-prio');
    cp.append(el('div', 'rev-kick', 'Se cambi una cosa sola'));
    cp.append(el('div', 'rev-prio-t', esc(diag.priorita.t)));
    cp.append(el('div', 'rev-prio-c', diag.priorita.come));

    /* La leva concreta, se ce n'e' una che c'entra.
       In data/dieta.json c'e' `leve`: quattro mosse da 150 kcal scritte a mano
       da chi il piano l'ha costruito. Fino a ieri quel campo non lo leggeva
       nessuno — la revisione diceva "mangi meno del piano" e poi ti lasciava
       li' a inventarti come rimediare. */
    const lv = levaPerPriorita(diag.priorita);
    if (lv.length) {
      const box = el('div', 'rev-leve');
      box.append(el('div', 'rev-kick', 'Una mossa gia\' pronta'));
      for (const l of lv) {
        const r = el('div', 'rev-leva');
        r.innerHTML = `<span class="k">${l.delta_kcal > 0 ? '+' : ''}${l.delta_kcal}</span>`
          + `<span class="a">${esc(l.azione)}</span>`;
        box.append(r);
      }
      cp.append(box);
    }

    /* L'impegno. Una diagnosi che nessuno ricorda la settimana dopo e' un
       elenco, non un ciclo: qui si prende nota di UNA cosa e domenica
       prossima l'app chiede se e' andata. */
    const imp = per.settimana ? impegno() : null;
    const sett = revPeriodoSettimana(k).giorni[0];
    if (imp && imp.settimana === sett) {
      const g = el('div', 'rev-imp preso');
      g.innerHTML = `<span class="t">Impegno preso</span>`
        + `<span class="d">${esc(imp.cosa)}</span>`;
      const via = el('button', 'btn wide');
      via.textContent = 'Ci ho ripensato, toglilo';
      via.onclick = () => { delete S.settings.impegno; save(); route(); };
      g.append(via);
      cp.append(g);
    } else if (per.settimana) {
      const b = el('button', 'btn wide pri');
      b.style.marginTop = '12px';
      b.textContent = 'Prendo questo impegno per la settimana';
      b.onclick = () => {
        S.settings.impegno = { settimana: sett, cosa: diag.priorita.t,
                               come: diag.priorita.come, preso: today() };
        save(); route();
        toast('Domenica prossima ti chiedo com\'e\' andata');
      };
      cp.append(b);
    }

    cp.append(el('p', 'rev-prio-n',
      'Una alla volta, non tutte. Cambiare cinque cose insieme rende impossibile capire quale ha funzionato, e la settimana prossima saresti al punto di prima con piu\' confusione.'));
    v.append(cp);
    osserva(cp, () => pulsa(cp, { scala: 1.015, dur: 700 }));
  }

  /* --- traguardi sbloccati in settimana --- */
  if (typeof traguardi === 'function') {
    const presi = traguardi().filter(t => t.preso);
    if (presi.length) {
      const ct = el('div', 'cw');
      ct.style.position = 'relative';   // i coriandoli sono in overlay assoluto
      ct.append(el('h3', null, 'I tuoi badge'));
      ct.append(el('div', 'sub', `${presi.length} in tutto. Non si perdono piu'.`));
      const gr = el('div', 'bd-g');
      // gli ultimi presi; quelli senza data vengono prima, nell'ordine del file
      const ult = presi.slice().sort((a, b) => String(a.quando || '').localeCompare(String(b.quando || ''))).slice(-6);
      for (const t of ult) gr.append(badgeBottone(t, 54, () => sheetBadgeUno(t.id)));
      ct.append(gr);
      v.append(ct);
      osserva(gr, () => { entrata([...gr.children], { passo: 70 }); coriandoli(ct); });
    }
  }

  /* --- chiusura --- */
  const fine = el('div', 'card flat');
  fine.append(el('div', 'eyebrow', 'Il bilancio e\' settimanale'));
  fine.append(el('div', 'muted',
    'Una cena fuori piano non annulla sei giorni buoni e non va compensata saltando il pasto dopo. Questa schermata esiste proprio per guardare la settimana intera invece del singolo giorno.'));
  const bp = el('button', 'btn wide');
  bp.style.marginTop = '10px';
  /* Il periodo sta scritto sul bottone. Con due viste che scaricano lo stesso
     documento, un bottone che dice solo "in PDF" lascia la domanda aperta —
     quale periodo? — ed e' esattamente la domanda che ha fatto sembrare rotto
     il filtro. */
  bp.textContent = `Scarica il resoconto in PDF · ${revEtichetta(per)}`;
  bp.onclick = () => scaricaResoconto(per);
  fine.append(bp);
  const b = el('button', 'btn wide pri', per.settimana
    ? 'Ho letto, chiudi la revisione' : 'Ho letto, torna a oggi');
  b.style.marginTop = '8px';
  b.onclick = () => {
    // "letta" vale per la settimana: chiudere un periodo scelto a mano non
    // deve zittire la revisione di domenica, che e' un'altra cosa
    if (per.settimana) { S.settings.revisioneLetta = today(); save(); }
    apri('#/oggi');
  };
  fine.append(b);
  v.append(fine);
}

/* --------------------------------------------------------- scelta del periodo
 *
 * Due modi, e non tre: la settimana chiusa (quella che l'app propone da sola
 * la domenica) oppure due date. Le scorciatoie da 14, 30 e 90 giorni non sono
 * un terzo modo, sono le date gia' riempite: nove volte su dieci e' quello che
 * si vuole, e chi vuole "dal 3 al 19" li corregge.
 */
function cardPeriodoRevisione(per) {
  const c = el('div', 'card flat');
  c.append(el('div', 'eyebrow', 'Periodo di riferimento'));

  const seg = el('div', 'seg');
  for (const [cust, lab] of [[false, 'Settimana chiusa'], [true, 'Scegli le date']]) {
    const b = el('button', null, lab);
    b.setAttribute('aria-pressed', String(per.custom === cust));
    b.onclick = () => {
      if (!cust) { periodoAndamento(null, null); route(); return; }
      // si parte dalla settimana che stavi guardando, non da un mese a caso
      const s0 = revPeriodoSettimana();
      periodoAndamento(per.custom ? per.da : s0.da, per.custom ? per.a : s0.a);
      route();
    };
    seg.append(b);
  }
  c.append(seg);

  if (!per.custom) {
    c.append(el('p', 'hint',
      'I sette giorni chiusi, confrontati con i sette prima. E\' l\'unita\' su cui '
      + 'la revisione e\' costruita: il giorno da solo e\' rumore, il mese arriva '
      + 'tardi per correggere.'));
  } else {
    const g = el('div');
    g.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px';
    const campo = (chiave, lab) => {
      const f = el('div', 'field', `<label>${lab}</label>`);
      const i = el('input');
      i.type = 'date'; i.value = per[chiave]; i.max = today();
      i.onchange = () => {
        if (!i.value) return;
        const n = { da: per.da, a: per.a, [chiave]: i.value };
        periodoAndamento(n.da, n.a);
        route();
      };
      f.append(i); g.append(f);
    };
    campo('da', 'Dal giorno');
    campo('a', 'Al giorno');
    c.append(g);

    const rapide = el('div', 'seg wrap gg');
    rapide.style.marginTop = '4px';
    for (const n of [7, 14, 30, 90]) {
      const b = el('button', null, n + ' gg');
      b.setAttribute('aria-pressed', String(per.n === n && per.a === ieri()));
      b.onclick = () => {
        const gg = windowDays(today(), n);
        periodoAndamento(gg[n - 1], gg[0]);
        route();
      };
      rapide.append(b);
    }
    c.append(rapide);

    c.append(el('p', 'hint',
      `${per.n} giorni, confrontati con ${per.primaNome}. Il confronto e\' sempre con `
      + 'un tratto della stessa lunghezza: mettere venti giorni contro sette direbbe '
      + 'che hai camminato tre volte tanto, che e\' vero e non significa niente.'));
    if (per.a >= today())
      c.append(el('div', 'hint acciacco',
        'Il periodo arriva a oggi, e oggi non e\' finito: pasti, passi e acqua '
        + 'sono a meta\', e tirano giu\' le medie. Per un conto pulito fermati a ieri.'));
    if (per.n < 4)
      c.append(el('div', 'hint acciacco',
        `${per.n} giorni sono pochi perche\' le medie dicano qualcosa: quello che leggi `
        + 'qui sotto e\' piu\' vicino al singolo giorno che a una tendenza.'));
  }
  return c;
}

/**
 * Grafico a manubrio: una riga per metrica, due pallini (settimana prima,
 * questa) uniti da un segmento. L'asse e' uno solo — la percentuale del
 * proprio target — perche' e' l'unico metro che mette sulla stessa riga i
 * passi e i litri d'acqua. Il segmento colorato dice la direzione: verde
 * verso il target, ambra lontano.
 */
function chartPendenza(metriche, per) {
  const righe = metriche.filter(m => m.ora != null && m.tgt);
  const box = el('div');
  if (!righe.length) {
    box.append(el('p', 'note', 'Servono almeno alcuni giorni registrati per fare il confronto.'));
    return box;
  }
  const W = 320, L = 96, RH = 22, TOP = 22;
  const H = TOP + righe.length * RH + 20;
  /* L'asse arrivava sempre al 135%, e chi stava piu' in la' si appoggiava al
     bordo indistinguibile da chi stava esattamente li'. Con carboidrati e
     grassi in lista capita spesso: 116 g su un target di 82 fa 141%. Quindi
     l'asse cresce coi dati, ma non oltre il 220% — piu' in la' schiaccerebbe
     tutte le altre righe in un dito di spazio per far vedere un punto solo. */
  const qMax = Math.max(...righe.flatMap(m =>
    [m.ora / m.tgt, m.pre == null ? 0 : m.pre / m.tgt]));
  const MAX = Math.min(2.2, Math.max(1.35, qMax * 1.06));
  const tagliato = qMax > MAX;
  const x0 = L, x1 = W - 14;
  const s = mk('svg', { viewBox: `0 0 ${W} ${H}` });
  const X = q => x0 + Math.max(0, Math.min(MAX, q)) / MAX * (x1 - x0);
  const testo = (x, y, t, o = {}) => {
    const n = mk('text', Object.assign({ x, y, 'font-size': 9.5,
      'font-family': 'var(--sans)', fill: 'var(--ink-2)' }, o));
    n.textContent = t; s.append(n); return n;
  };

  /* le tacche: 0, meta', target. Niente valori tondi arbitrari — qui i numeri
     tondi che contano sono questi tre */
  for (const [q, lab] of [[0, '0'], [.5, '50%'], [1, 'target']]) {
    const x = X(q), forte = q === 1;
    s.append(mk('line', { x1: x, x2: x, y1: TOP - 4, y2: H - 18,
      stroke: forte ? 'var(--ink-3)' : 'var(--rule)', 'stroke-width': 1,
      'stroke-dasharray': forte ? '4 4' : null, opacity: forte ? .65 : 1 }));
    testo(x, H - 6, lab, { 'text-anchor': 'middle', 'font-size': 8.5,
      'font-family': 'var(--mono)', fill: forte ? 'var(--ink-2)' : 'var(--ink-3)' });
  }

  /* La lettura al tocco. Il manubrio dice benissimo la direzione e nasconde
     il numero: si vede che le proteine sono salite, non che sono passate da
     118 a 131 g. Toccare una riga scrive i numeri qui sotto, che e' la stessa
     riga `.read` di tutti gli altri grafici — su un telefono il passaggio del
     mouse non esiste, e infilare dieci etichette dentro il disegno lo
     renderebbe illeggibile. */
  const read = el('div', 'read',
    '<span class="ph">Tocca una riga per i numeri esatti</span>');
  const scrivi = m => {
    const q = m.ora / m.tgt;
    const d = m.pre == null ? null : m.ora - m.pre;
    read.innerHTML = `<span><b>${esc(m.lab)}</b></span>`
      + `<span>${nf(m.ora, m.dec)}${m.unit ? ' ' + esc(m.unit) : ''} adesso</span>`
      + (m.pre == null
        ? `<span class="muted">niente ${esc(per?.primaNome || 'prima')}</span>`
        : `<span>${nf(m.pre, m.dec)} ${esc(per?.primaNome || 'prima')}</span>`
          + `<span class="${Math.abs(d) < Math.pow(10, -(m.dec || 0)) / 2 ? '' :
              (m.verso === 'target'
                ? (Math.abs(m.ora - m.tgt) < Math.abs(m.pre - m.tgt) ? 'su' : 'giu')
                : (d > 0 ? 'su' : 'giu'))}">${d > 0 ? '+' : ''}${nf(d, m.dec)}</span>`)
      + `<span>target ${nf(m.tgt, m.dec)}</span>`
      + `<span>${nf(q * 100)}% del target</span>`;
  };

  righe.forEach((m, i) => {
    const y = TOP + i * RH + RH / 2;
    const qb = m.ora / m.tgt, qa = m.pre == null ? null : m.pre / m.tgt;
    const meglio = qa == null ? null : m.verso === 'target'
      ? Math.abs(qb - 1) < Math.abs(qa - 1) : qb > qa;
    const fermo = qa != null && Math.abs(qb - qa) < .02;
    const tinta = qa == null ? 'var(--pine)' : fermo ? 'var(--ink-3)'
      : meglio ? 'var(--pine)' : 'var(--amber)';
    testo(L - 8, y + 3.2, m.lab, { 'text-anchor': 'end', fill: 'var(--ink-2)' });
    if (qa != null && !fermo) {
      s.append(mk('path', { d: `M${X(qa)},${y} L${X(qb)},${y}`, fill: 'none',
        stroke: tinta, 'stroke-width': 2.5, 'stroke-linecap': 'round', opacity: .85 }));
      s.append(mk('circle', { cx: X(qa), cy: y, r: 2.6, fill: 'var(--paper)',
        stroke: 'var(--ink-3)', 'stroke-width': 1.4 }));
    }
    s.append(mk('circle', { cx: X(qb), cy: y, r: 4, fill: tinta }));

    /* La zona da toccare e' tutta la riga, non il pallino: un cerchio da
       quattro pixel su un telefono non lo prende nessuno, e la riga e' un
       bersaglio alto ventidue. Va aggiunta DOPO i disegni, o coprirebbe i
       tocchi delle righe gia' fatte. */
    const hit = mk('rect', { x: 0, y: y - RH / 2, width: W, height: RH,
      fill: 'transparent', style: 'cursor:pointer' });
    hit.addEventListener('pointerdown', () => {
      scrivi(m);
      evid.setAttribute('y', String(y - RH / 2));
      evid.classList.add('sel');
    });
    s.append(hit);
  });
  // la fascia che dice quale riga stai leggendo: sotto a tutto, e invisibile
  // finche' non si tocca
  const evid = mk('rect', { x: 0, y: 0, width: W, height: RH, rx: 5,
    fill: 'var(--wash)', class: 'db-sel' });
  s.insertBefore(evid, s.firstChild);
  box.append(s);
  box.append(read);

  const leg = el('div', 'legend');
  leg.innerHTML = `<span><i class="dt vuoto"></i>${esc(per?.primaNome || 'il periodo prima')}</span>
    <span><i class="dt" style="background:var(--pine)"></i>verso il target</span>
    <span><i class="dt" style="background:var(--amber)"></i>lontano dal target</span>`;
  box.append(leg);

  osserva(box, () => {
    [...s.querySelectorAll('path')].forEach((p, i) => disegnaPath(p, { dur: 560, ritardo: 120 + i * 70 }));
    if (motionOk())
      [...s.querySelectorAll('circle')].forEach((c, i) =>
        c.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }],
          { duration: 320, delay: 160 + i * 40, easing: 'cubic-bezier(.3,1.4,.5,1)',
            fill: 'backwards' }));
  });
  box.append(el('p', 'note',
    `Ogni riga e\' in percentuale del suo target: e\' l\'unico modo di mettere i passi e i litri d\'acqua sullo stesso disegno. Le voci senza pallino vuoto non avevano un valore ${per?.primaNome || 'prima'}.`
    + (tagliato ? ' Qualche valore supera il bordo destro e li\' si ferma: l\'asse non si allunga oltre il doppio del target, o le altre righe diventerebbero illeggibili.' : '')));
  return box;
}

/* ================================================== il resoconto stampabile
 *
 * Serve a una cosa che sullo schermo non si puo' fare: portarselo via. Il
 * medico, il nutrizionista, l'allenatore non installano l'app per guardare i
 * tuoi numeri, e uno screenshot di sei schermate non e' un documento.
 *
 * Il contenuto e' lo stesso della schermata, nello stesso ordine, con le
 * stesse parole: verdetto, numeri a confronto, cosa non ha funzionato, come si
 * sistema, la sola cosa da cambiare. Riscriverlo per la carta avrebbe voluto
 * dire mantenere due testi che dicono la stessa cosa, e prima o poi due testi
 * che dicono cose diverse.
 *
 * I colori sono quelli del tema chiaro e sono fissi: un PDF si stampa su carta
 * bianca, e generare il resoconto scuro solo perche' il telefono e' in modalita'
 * notturna vorrebbe dire consegnare una pagina nera.
 */
const RES_C = {
  ink: [21, 26, 31], ink2: [74, 85, 96], ink3: [138, 147, 160],
  pine: [18, 89, 74], amber: [138, 93, 15],
  rule: [221, 227, 232], wash: [244, 247, 249], carta: [255, 255, 255]
};

function scaricaResoconto(per) {
  const bytes = pdfResoconto(per || revPeriodoAttivo());
  scaricaPdf(`resoconto-${per.da}_${per.a}.pdf`, bytes);
  toast('Resoconto scaricato');
}

function pdfResoconto(per) {
  const diag = revDiagnosi(per);
  const ver = revVerdetto(diag);
  const doc = pdfNuovo();
  const X = doc.M, W = doc.larghezza;
  const nome = (typeof profiloAttivo === 'function' && profiloAttivo()?.nome)
    || D.profilo?.nome || '';

  const titolo = t => {
    // il titolo si prende con se' anche tre righe di testo: un'intestazione
    // in fondo alla pagina e il suo paragrafo in cima alla successiva e' il
    // modo piu' rapido di far sembrare rotto un documento che non lo e'
    doc.serve(82);
    doc.y += 16;
    doc.linea(X, doc.y, X + W, doc.y, { col: RES_C.rule });
    doc.y += 13;
    doc.testo(t, X, doc.y, { size: 11, bold: true, col: RES_C.pine });
    doc.y += 8;
  };

  /* --- testata --- */
  doc.nuovaPagina();
  doc.y += 6;
  doc.testo('RESOCONTO', X, doc.y, { size: 8.5, bold: true, col: RES_C.ink3 });
  doc.y += 22;
  doc.testo(revEtichetta(per), X, doc.y, { size: 21, bold: true, col: RES_C.ink });
  doc.y += 15;
  doc.testo(`${per.n} giorni${nome ? ' · ' + nome : ''} · confronto con ${per.primaNome}`,
    X, doc.y, { size: 9.5, col: RES_C.ink2 });
  doc.y += 6;

  /* --- di chi sono questi numeri ---
     Apre il documento, e non a meta'. Chi lo riceve — un nutrizionista, un
     medico, un allenatore — quei numeri non li ha mai visti: la prima domanda
     non e' "com'e' andata la settimana" ma "di chi stiamo parlando". Dopo il
     profilo si va a capo pagina, cosi' il verdetto comincia pulito invece di
     appoggiarsi in fondo a un grafico. */
  pdfProfilo(doc, titolo, per.a);
  doc.nuovaPagina();

  /* --- verdetto --- */
  const hVer = 30 + Math.max(1, pdfRighe(ver.d, W - 24, 9.5, false).length) * 13;
  doc.serve(hVer);
  doc.y += 12;
  doc.rett(X, doc.y, W, hVer, { fill: RES_C.wash });
  const y0 = doc.y;
  doc.y += 20;
  doc.testo(ver.parola, X + 12, doc.y, { size: 15, bold: true, col: RES_C.ink });
  doc.y += 8;
  doc.paragrafo(ver.d, { x: X + 12, w: W - 24, size: 9.5, col: RES_C.ink2, interlinea: 13 });
  doc.y = y0 + hVer;

  /* --- la tabella dei numeri --- */
  titolo('I numeri, e come si sono mossi');
  const col = [X, X + W - 300, X + W - 215, X + W - 130, X + W];
  const intest = ['Voce', 'Periodo', per.settimana ? 'Sett. prima' : 'Prima', 'Target', 'Scarto'];
  doc.y += 14;
  intest.forEach((t, i) => doc.testo(t, col[i], doc.y,
    { size: 8, bold: true, col: RES_C.ink3, align: i ? 'right' : 'left' }));
  doc.y += 5;
  doc.linea(X, doc.y, X + W, doc.y, { col: RES_C.rule });

  for (const m of diag.metriche) {
    doc.serve(18);
    doc.y += 14;
    const val = (v, dec) => v == null ? '—' : nf(v, dec);
    const sc = m.ora == null || !m.tgt ? null : (m.ora - m.tgt) / m.tgt * 100;
    doc.testo(m.lab, col[0], doc.y, { size: 9.5, col: RES_C.ink });
    doc.testo(val(m.ora, m.dec) + (m.unit ? ' ' + m.unit : ''), col[1], doc.y,
      { size: 9.5, bold: true, col: RES_C.ink, align: 'right' });
    doc.testo(val(m.pre, m.dec), col[2], doc.y, { size: 9.5, col: RES_C.ink3, align: 'right' });
    doc.testo(val(m.tgt, m.dec), col[3], doc.y, { size: 9.5, col: RES_C.ink2, align: 'right' });
    // il colore dello scarto segue `verso`: per le calorie contano i due lati,
    // per le proteine solo quello sotto
    const bene = sc == null ? null : m.verso === 'target' ? Math.abs(sc) <= 8 : sc >= -8;
    doc.testo(sc == null ? '—' : (sc > 0 ? '+' : '') + nf(sc, 0) + '%', col[4], doc.y,
      { size: 9.5, col: bene === null ? RES_C.ink3 : bene ? RES_C.pine : RES_C.amber,
        align: 'right' });
    doc.y += 5;
    doc.linea(X, doc.y, X + W, doc.y, { col: RES_C.rule, w: .4 });
  }
  doc.y += 8;
  doc.paragrafo('Lo scarto e’ rispetto al target, non rispetto al periodo prima. '
    + 'Le medie di introito escludono i giorni senza pasti spuntati: una giornata '
    + 'non registrata non e’ una giornata a zero calorie.',
    { size: 8, col: RES_C.ink3, interlinea: 11 });

  /* --- il manubrio, lo stesso disegno della schermata --- */
  const righe = diag.metriche.filter(m => m.ora != null && m.tgt);
  if (righe.length) {
    titolo(per.confronto);
    const RH = 17, LAB = 108, hG = righe.length * RH + 30;
    doc.serve(hG + 14);
    doc.y += 12;
    const qMax = Math.max(...righe.flatMap(m =>
      [m.ora / m.tgt, m.pre == null ? 0 : m.pre / m.tgt]));
    const MAXQ = Math.min(2.2, Math.max(1.35, qMax * 1.06));
    const gy = doc.y, gx0 = X + LAB, gx1 = X + W - 26;
    const PX = q => gx0 + Math.max(0, Math.min(MAXQ, q)) / MAXQ * (gx1 - gx0);
    for (const [q, lab] of [[0, '0'], [.5, '50%'], [1, 'target']]) {
      const x = PX(q), forte = q === 1;
      doc.linea(x, gy, x, gy + righe.length * RH + 6,
        { col: forte ? RES_C.ink3 : RES_C.rule, tratto: forte ? '3 3' : null });
      doc.testo(lab, x, gy + righe.length * RH + 17,
        { size: 7.5, col: RES_C.ink3, align: 'center' });
    }
    righe.forEach((m, i) => {
      const y = gy + i * RH + RH / 2;
      const qb = m.ora / m.tgt, qa = m.pre == null ? null : m.pre / m.tgt;
      const meglio = qa == null ? null : m.verso === 'target'
        ? Math.abs(qb - 1) < Math.abs(qa - 1) : qb > qa;
      const fermo = qa != null && Math.abs(qb - qa) < .02;
      const tinta = qa == null ? RES_C.pine : fermo ? RES_C.ink3
        : meglio ? RES_C.pine : RES_C.amber;
      doc.testo(m.lab, gx0 - 8, y + 2.6, { size: 8, col: RES_C.ink2, align: 'right' });
      if (qa != null && !fermo) {
        doc.linea(PX(qa), y, PX(qb), y, { col: tinta, w: 2 });
        doc.cerchio(PX(qa), y, 2.2, { fill: RES_C.carta, stroke: RES_C.ink3, w: 1 });
      }
      doc.cerchio(PX(qb), y, 3.2, { fill: tinta });
    });
    doc.y = gy + hG;
    doc.paragrafo('Ogni riga e’ in percentuale del suo target: e’ l’unico modo di '
      + 'mettere i passi e i litri d’acqua sullo stesso disegno. Il pallino vuoto e’ '
      + `${per.primaNome}, quello pieno il periodo del resoconto. Verde vuol dire verso il `
      + 'target, ambra lontano.', { size: 8, col: RES_C.ink3, interlinea: 11 });
  }

  /* --- cosa non ha funzionato --- */
  titolo(diag.errori.length ? 'Cosa non ha funzionato' : 'Non e’ andato storto niente');
  doc.y += 10;
  if (!diag.errori.length) {
    doc.paragrafo('Su questo tratto non emergono scostamenti degni di nota. E’ il caso '
      + 'piu’ raro e il piu’ noioso da leggere: va benissimo cosi’.',
      { size: 9.5, col: RES_C.ink2 });
  } else {
    doc.paragrafo('In ordine di quanto pesa sul risultato, non di quanto e’ evidente.',
      { size: 8.5, col: RES_C.ink3, interlinea: 12 });
    doc.y += 4;
    for (const [i, e] of diag.errori.entries()) {
      doc.serve(46);
      doc.y += 10;
      doc.testo(String(i + 1), X, doc.y + 9, { size: 12, bold: true, col: RES_C.ink3 });
      doc.testo(e.t, X + 20, doc.y + 9, { size: 10.5, bold: true, col: RES_C.ink });
      doc.y += 14;
      doc.paragrafo(e.cosa, { x: X + 20, w: W - 20, size: 9, col: RES_C.ink2, interlinea: 12.5 });
    }
  }

  /* --- come si sistema --- */
  if (diag.errori.length) {
    titolo('Come si sistema');
    doc.y += 10;
    doc.paragrafo('Una mossa concreta per ognuna. Non servono tutte insieme.',
      { size: 8.5, col: RES_C.ink3, interlinea: 12 });
    for (const e of diag.errori) {
      doc.serve(44);
      doc.y += 10;
      doc.testo(e.t, X, doc.y + 8, { size: 9.5, bold: true, col: RES_C.ink });
      doc.y += 13;
      doc.paragrafo(e.come, { size: 9, col: RES_C.ink2, interlinea: 12.5 });
    }
  }

  /* --- la priorita' --- */
  if (diag.priorita) {
    const lv = levaPerPriorita(diag.priorita);
    const testi = [diag.priorita.come, ...lv.map(l =>
      `${l.delta_kcal > 0 ? '+' : ''}${l.delta_kcal} kcal — ${l.azione}`)];
    const h = 46 + testi.reduce((a, t) =>
      a + pdfRighe(pdfTesto(t), W - 24, 9, false).length * 12.5, 0);
    doc.serve(h + 14);
    doc.y += 18;
    doc.rett(X, doc.y, W, h, { fill: RES_C.wash });
    doc.rett(X, doc.y, 3, h, { fill: RES_C.pine });
    const yb = doc.y;
    doc.y += 16;
    doc.testo('SE CAMBI UNA COSA SOLA', X + 12, doc.y, { size: 7.5, bold: true, col: RES_C.ink3 });
    doc.y += 15;
    doc.testo(diag.priorita.t, X + 12, doc.y, { size: 11.5, bold: true, col: RES_C.ink });
    doc.y += 7;
    for (const t of testi)
      doc.paragrafo(t, { x: X + 12, w: W - 24, size: 9, col: RES_C.ink2, interlinea: 12.5 });
    doc.y = yb + h;
  }

  /* ================================================== i dati per chi legge
   *
   * Da qui in giu' il resoconto smette di rispondere a "cosa cambio domani" e
   * risponde a un'altra domanda: cosa serve a un nutrizionista o a un medico
   * che questi numeri non li ha mai visti. Sono fatti, in tabella, senza
   * commento — il commento sta nelle due sezioni qui sopra.
   */

  /** Una tabella: intestazione, righe, e le colonne allineate a destra. */
  const tabella = (intest, righe, larghezze, nota) => {
    if (!righe.length) return;
    const tot = larghezze.reduce((a, b) => a + b, 0);
    const bordi = [X];
    for (const l of larghezze) bordi.push(bordi[bordi.length - 1] + l / tot * W);
    doc.serve(30 + righe.length * 13);
    doc.y += 13;
    intest.forEach((t, i) => doc.testo(t, i ? bordi[i + 1] : bordi[0], doc.y,
      { size: 8, bold: true, col: RES_C.ink3, align: i ? 'right' : 'left' }));
    doc.y += 5;
    doc.linea(X, doc.y, X + W, doc.y, { col: RES_C.rule });
    for (const r of righe) {
      doc.serve(15);
      doc.y += 12.5;
      r.forEach((t, i) => {
        const forte = r.forte === i;
        doc.testo(t, i ? bordi[i + 1] : bordi[0], doc.y,
          { size: 9, bold: !!forte || i === 0 && r.grassetto,
            col: r.col && r.col[i] ? r.col[i] : (i ? RES_C.ink : RES_C.ink2),
            align: i ? 'right' : 'left' });
      });
      doc.y += 3.5;
      doc.linea(X, doc.y, X + W, doc.y, { col: RES_C.rule, w: .35 });
    }
    if (nota) {
      doc.y += 7;
      doc.paragrafo(nota, { size: 8, col: RES_C.ink3, interlinea: 11 });
    }
  };

  const nn = (v, d = 0, u = '') => v == null ? '—' : nf(v, d) + (u ? ' ' + u : '');
  const pct = v => v == null ? '—' : nf(v, 0) + '%';

  /* --- quanto vale quello che segue --- */
  const reg = statRegistro(per);
  titolo('Il registro');
  doc.y += 10;
  doc.paragrafo('Tutte le medie di questo foglio valgono quanto vale questa riga: '
    + 'una media di calorie su nove giorni registrati su trenta non e’ '
    + 'un’alimentazione, e’ quello che si e’ avuto voglia di scrivere.',
    { size: 8.5, col: RES_C.ink3, interlinea: 11.5 });
  tabella(['', 'Giorni', 'Sul periodo'], [
    ['Giornate con qualcosa registrato', String(reg.registrati), pct(reg.registrati * 100 / reg.giorni)],
    ['Pesate', String(reg.pesate), pct(reg.pesate * 100 / reg.giorni)],
    ['Giornate con pasti o fuori piano', String(reg.conPasti), pct(reg.conPasti * 100 / reg.giorni)],
    ['Completezza media della giornata', '—', pct(reg.completezza == null ? null : reg.completezza * 100)]
  ].concat(reg.inPausa ? [['Giorni marcati come pausa', String(reg.inPausa), pct(reg.inPausa * 100 / reg.giorni)]] : []),
    [3, 1, 1],
    'La completezza media conta cinque voci per giornata: peso, pasti, acqua, passi, sonno.'
    + (reg.inPausa ? ' I giorni in pausa restano nei conti di questa tabella, ma escono dalla '
      + 'diagnosi e dai punteggi di costanza: sono giorni in cui il piano non era in gioco.' : ''));

  /* --- la ripartizione, come la legge un professionista --- */
  const mac = statMacro(per);
  if (mac) {
    titolo('La ripartizione');
    doc.y += 10;
    tabella(['Macro', 'Media', 'Quota kcal', 'Per kg'], [
      ['Proteine', nn(mac.p, 0, 'g'), pct(mac.quotaP), mac.pPerKg ? nf(mac.pPerKg, 2) + ' g/kg' : '—'],
      ['Carboidrati', nn(mac.c, 0, 'g'), pct(mac.quotaC), '—'],
      ['Grassi', nn(mac.g, 0, 'g'), pct(mac.quotaG), mac.gPerKg ? nf(mac.gPerKg, 2) + ' g/kg' : '—'],
      ['Fibre', nn(mac.fibre, 0, 'g'), '—',
        mac.fibrePer1000 ? nf(mac.fibrePer1000, 1) + ' g/1000 kcal' : '—']
    ], [2, 1, 1, 1.3],
      `Medie su ${mac.giorni} giornate con pasti registrati, di ${reg.giorni} del periodo`
      + (mac.peso ? `, su un peso di riferimento di ${nf(mac.peso, 1)} kg` : '')
      + '. I grammi per chilo sono il modo in cui proteine e grassi si leggono in clinica: '
      + '"135 g" non dice niente senza il peso della persona.');
  }

  /* --- dove si concentra il problema --- */
  const set = statSettimana(per);
  const conDati = set.giorni.filter(r => r.giorni > 0);
  if (conDati.length) {
    titolo('Come si distribuisce nella settimana');
    doc.y += 10;
    doc.paragrafo('Non quanto si mangia, ma quando le cose si spostano. La media dei '
      + 'sette giorni nasconde sia il sabato sia il mercoledi’.',
      { size: 8.5, col: RES_C.ink3, interlinea: 11.5 });
    tabella(['Giorno', 'Volte', 'kcal', 'P/C/G', 'Passi', 'Allen.'],
      conDati.map(r => {
        const riga = [r.nome, String(r.giorni), nn(r.kcal),
          r.p == null ? '—' : `${nf(r.p, 0)}/${nf(r.c, 0)}/${nf(r.g, 0)}`,
          nn(r.passi), `${r.sedute}/${r.giorni}`];
        // il giorno piu' lontano dal target si segna, non si commenta
        if (set.peggiore && r.nome === set.peggiore.nome && conDati.length > 2)
          riga.col = [RES_C.amber, RES_C.amber, RES_C.amber, RES_C.amber, RES_C.amber, RES_C.amber];
        return riga;
      }), [1.7, .8, 1, 1.4, 1, .9]);
    const frasi = [];
    if (set.migliore && set.peggiore && set.migliore.nome !== set.peggiore.nome)
      frasi.push('Le calorie si avvicinano di piu’ al target di '
        + `${set.migliore.nome.toLowerCase()} (${nn(set.migliore.kcal)} kcal, `
        + `${set.migliore.scarto > 0 ? '+' : ''}${nf(set.migliore.scarto * 100, 0)}%) e se ne allontanano `
        + `di piu’ ${set.peggiore.nome.toLowerCase()} (${nn(set.peggiore.kcal)} kcal, `
        + `${set.peggiore.scarto > 0 ? '+' : ''}${nf(set.peggiore.scarto * 100, 0)}%).`);
    if (set.piuAllenato && set.piuAllenato.sedute)
      frasi.push(`Ci si allena piu’ spesso di ${set.piuAllenato.nome.toLowerCase()} `
        + `(${set.piuAllenato.sedute} volte su ${set.piuAllenato.giorni})`
        + (set.menoAllenato && set.menoAllenato.sedute === 0
          ? `, e mai di ${set.menoAllenato.nome.toLowerCase()}.` : '.'));
    if (frasi.length) {
      doc.y += 6;
      doc.paragrafo(frasi.join(' '), { size: 9, col: RES_C.ink2, interlinea: 12.5 });
    }
  }

  /* --- quale pasto salta --- */
  const pst = statPasti(per);
  if (pst && pst.slot.length) {
    titolo('I pasti, uno per uno');
    doc.y += 10;
    doc.paragrafo('Quante volte quel pasto era previsto dal piano nel periodo, e quante '
      + 'volte risulta consumato. Il denominatore non e’ il numero di giorni: uno '
      + 'spuntino puo’ comparire tre volte a settimana e la colazione sette.',
      { size: 8.5, col: RES_C.ink3, interlinea: 11.5 });
    tabella(['Momento', 'Previsti', 'Consumati', 'Quota'],
      pst.slot.map(r => [r.nome, String(r.previsti), String(r.spuntati), pct(r.quota)]),
      [2.4, 1, 1, 1]);
    if (pst.piuSaltato && pst.piuCostante && pst.piuSaltato.chiave !== pst.piuCostante.chiave) {
      doc.y += 6;
      doc.paragrafo(`Il piu’ costante e’ ${pst.piuCostante.nome.toLowerCase()} `
        + `(${nf(pst.piuCostante.quota, 0)}%), quello che salta piu’ spesso e’ `
        + `${pst.piuSaltato.nome.toLowerCase()} (${nf(pst.piuSaltato.quota, 0)}%). `
        + 'Un pasto che si salta sistematicamente e’ quasi sempre un pasto che non '
        + 'sta nella giornata di chi lo deve fare, non una questione di volonta’.',
        { size: 9, col: RES_C.ink2, interlinea: 12.5 });
    }
    const top = pst.pasti.filter(r => r.previsti >= 3).slice(0, 8);
    if (top.length > 1) {
      doc.y += 4;
      tabella(['Ricetta del piano', 'Previsto', 'Consumato', 'Quota'],
        top.map(r => [r.nome, String(r.previsti), String(r.spuntati), pct(r.quota)]),
        [3, 1, 1, 1]);
    }
  }

  /* --- cosa entra fuori dal piano --- */
  const ext = statExtra(per);
  if (ext.voci.length) {
    titolo('Fuori dal piano');
    doc.y += 10;
    tabella(['Voce', 'Volte', 'kcal tot.', 'kcal medie'],
      ext.voci.map(r => [r.nome, String(r.n), nn(r.kcal), nn(r.kcal / r.n)]),
      [3, .9, 1.1, 1.2],
      `${ext.quante} voci diverse in tutto, ${nf(ext.kcalTot)} kcal, `
      + `in media ${nf(ext.kcalGiorno)} kcal al giorno sul periodo. `
      + 'Registrato non vuol dire sbagliato: e’ quello che e’ stato mangiato '
      + 'oltre ai pasti previsti, ed e’ esattamente il dato che di solito manca.');
  }

  /* --- peso, misure, composizione --- */
  const pes = statPeso(per), mis = statMisure(per);
  if (pes.primo || mis.length) {
    titolo('Peso e misure');
    doc.y += 10;
    const righe = [];
    if (pes.primo) {
      righe.push(['Peso rilevato', nf(pes.primo.v, 1) + ' kg', nf(pes.ultimo.v, 1) + ' kg',
        `${pes.ultimo.v - pes.primo.v >= 0 ? '+' : ''}${nf(pes.ultimo.v - pes.primo.v, 1)} kg`]);
      if (pes.tendenzaIn != null && pes.tendenzaFin != null)
        righe.push(['Peso di tendenza', nf(pes.tendenzaIn, 2) + ' kg', nf(pes.tendenzaFin, 2) + ' kg',
          `${pes.delta >= 0 ? '+' : ''}${nf(pes.delta, 2)} kg`]);
    }
    // il tratto vero di ogni circonferenza, scritto accanto al nome quando
    // parte da prima del periodo: senza, la riga direbbe una differenza su un
    // tratto che il lettore crede lungo quanto il resoconto
    const gio = k => `${+k.slice(8)} ${MESI_BR[+k.slice(5, 7) - 1]}`;
    let fuori = 0;
    for (const m of mis) {
      if (m.fuori) fuori++;
      righe.push([m.nome + (m.fuori ? ` · dal ${gio(m.daK)}` : ''),
        m.prima == null ? '—' : nf(m.prima, 1) + ' cm', nf(m.ultima, 1) + ' cm',
        m.delta == null ? '—' : `${m.delta >= 0 ? '+' : ''}${nf(m.delta, 1)} cm`]);
    }
    tabella(['', 'Inizio', 'Fine', 'Differenza'], righe, [2.2, 1, 1, 1.2],
      (pes.primo ? `${pes.pesate} pesate su ${reg.giorni} giorni, ritmo `
        + `${pes.kgSettimana >= 0 ? '+' : ''}${nf(pes.kgSettimana, 2)} kg a settimana sulla tendenza. ` : '')
      + 'La differenza sulle circonferenze e’ fra due rilevazioni vere, non fra '
      + 'due date fisse: il metro si passa ogni tanto, quindi il tratto coperto '
      + 'e’ quasi sempre diverso dal periodo.'
      + (fuori ? ' Dove dentro il periodo ce n’e’ una sola, il confronto parte '
        + 'dall’ultima precedente e la riga dice da quando.' : '')
      + (mis.some(m => m.prima == null)
        ? ' Un trattino vuol dire che prima non c’e’ nessuna rilevazione con cui '
          + 'confrontarla.' : ''));
  }

  /* --- allenamento --- */
  const all = statAllenamento(per);
  if (all.totali) {
    titolo('Allenamento');
    doc.y += 10;
    const righe = [
      ['Giornate di allenamento', String(all.totali), ''],
      ['Sedute in palestra', String(all.sedute), ''],
      // con gli scarichi il conto e' a mezze serie: 12,5 e' un numero giusto
      ['Serie registrate', nf(all.serie, all.serie % 1 ? 1 : 0),
        all.sedute ? nf(all.serie / all.sedute, 1) + ' a seduta' : ''],
      ['Tonnellaggio', nf(all.tonnellaggio) + ' kg', ''],
      ['Sessioni di cardio', String(all.cardioN),
        all.cardioKm ? nf(all.cardioKm, 1) + ' km' : ''],
      ['Minuti di cardio', nf(all.cardioMin), ''],
      ['Ritmo', nf(all.seduteSettimana, 1) + ' a settimana', '']
    ].filter(r => r[1] !== '0' && r[1] !== '0 kg');
    tabella(['', 'Nel periodo', ''], righe, [2.4, 1.3, 1.3],
      all.esercizi.length
        ? 'Esercizi piu’ frequenti: '
          + all.esercizi.map(e => `${e.nome} (${e.n})`).join(', ') + '.'
        : null);
  }

  /* --- integratori --- */
  const intg = statIntegratori(per).filter(r => r.attese > 0);
  if (intg.length) {
    titolo('Integrazione');
    doc.y += 10;
    tabella(['Voce', 'Dose', 'Prese', 'Aderenza'],
      intg.map(r => [r.nome, r.dose || '—', `${r.prese}/${r.attese}`, pct(r.quota)]),
      [2.4, 1.2, .9, 1],
      'Le voci settimanali sono contate a settimane e non a giorni: contare i giorni '
      + 'darebbe 4 su 30 anche a chi non ne ha saltata nemmeno una. L’app tiene '
      + 'l’elenco che le viene dato e ricorda quando tocca: cosa prendere si decide '
      + 'altrove.');
  }

  /* --- abitudini --- */
  const ab = statAbitudini(per);
  if (ab.acqua != null || ab.sonno != null || ab.passi != null) {
    titolo('Abitudini');
    doc.y += 10;
    const righe = [
      ['Acqua', nn(ab.acqua, 1, 'L'), nn(D.target.acqua_l, 1, 'L')],
      ['Sonno', nn(ab.sonno, 1, 'h'), nn(D.target.sonno_h, 1, 'h')],
      ['Passi', nn(ab.passi), nn(D.target.passi)],
      ['Coca Zero', nn(ab.coca, 1, 'lattine al di’'), '—'],
      ['Fame percepita', nn(ab.fame, 1, 'su 5'), '—'],
      ['Energia percepita', nn(ab.energia, 1, 'su 5'), '—']
    ].filter(r => r[1] !== '—');
    tabella(['', 'Media', 'Target'], righe, [2.4, 1.3, 1.3],
      ab.gi ? `Sintomi gastrointestinali segnalati in ${ab.gi} giornate su ${ab.giorniGi}.` : null);
  }

  /* --- chiusura --- */
  titolo('Come va letto');
  doc.y += 10;
  doc.paragrafo('Il bilancio e’ settimanale: una cena fuori piano non annulla sei giorni '
    + 'buoni e non va compensata saltando il pasto dopo. Questo foglio guarda il periodo '
    + 'intero proprio per non giudicare il singolo giorno.\n'
    + 'I valori di composizione corporea e di dispendio energetico che l’app calcola '
    + 'altrove sono stime, non misure: servono a dare una direzione. Qui dentro non ce ne '
    + 'sono, ma i target da cui nascono gli scarti sono quelli del tuo piano, e valgono '
    + 'quanto vale il piano.', { size: 9, col: RES_C.ink2, interlinea: 12.5 });

  /* --- pie' di pagina, quando si sa quante sono --- */
  doc.chiudi((d, i, n) => {
    const y = d.H - 26;
    d.linea(X, y, X + W, y, { col: RES_C.rule, w: .4 });
    d.testo(`Generato il ${today()}`, X, y + 10,
      { size: 7.5, col: RES_C.ink3 });
    d.testo(`${i} / ${n}`, X + W / 2, y + 10, { size: 7.5, col: RES_C.ink3, align: 'center' });
  });

  return doc.bytes();
}

/** Va mostrata? La domenica sera, o il lunedi, se non l'hai gia' letta. */
function revisionePronta(k = today()) {
  const gi = dayIdx(k);
  if (gi !== 6 && gi !== 0) return false;
  const letta = S.settings?.revisioneLetta;
  if (!letta) return true;
  return Math.abs(Math.round((new Date(k) - new Date(letta)) / 864e5)) >= 5;
}

/* ===================================================== il profilo, sul PDF
 *
 * Il resoconto racconta **un periodo**: cosa e' andato storto, i numeri, come
 * si sistema. Chi lo riceve — un nutrizionista, un medico, un allenatore —
 * quei numeri non li ha mai visti, e prima ancora di leggerli ha bisogno di
 * sapere **di chi sono** e **dove sta andando** quella persona. Le medie
 * settimanali di qualcuno che non si sa quanto e' alto, quanto pesa e cosa
 * sta cercando di fare sono numeri senza soggetto.
 *
 * Quindi una sezione che apre la meta' dati del documento con quattro cose:
 * chi, la sagoma disegnata sulle circonferenze vere, i target, e tre piani
 * cartesiani che dicono **dove sei rispetto a dove vuoi arrivare**.
 *
 * Tre piani e non uno, perche' sono tre domande diverse e la risposta a una
 * non contiene le altre:
 *
 * | Piano | La domanda |
 * |---|---|
 * | vita/altezza x grasso | quanto sei lontano dalle fasce di riferimento |
 * | massa grassa x massa magra | in che direzione ti stai muovendo |
 * | FFMI x grasso | quanto muscolo chiede il fisico che hai scelto |
 *
 * Le fasce disegnate sono **riferimenti di popolazione, non un giudizio su di
 * te**, ed e' scritto sotto ogni piano — la stessa regola delle costanti di
 * Banister e delle soglie di HYROX. Sono:
 *
 * - **vita/altezza 0,5 e 0,6** — NICE NG246 chiama la prima fascia "adiposita'
 *   centrale aumentata" e la seconda "alta". E' anche la soglia con la frase
 *   piu' facile da ricordare che esista in tutta questa materia: la vita meno
 *   della meta' dell'altezza. La letteratura le contesta di penalizzare le
 *   persone basse, perche' la vita non scala con l'altezza — e per questo la
 *   nota lo scrive invece di consegnare una riga sola.
 * - **le fasce di grasso corporeo** — American Council on Exercise: essenziale
 *   2-5% (uomini) e 10-13% (donne), atleti 6-13 / 14-20, in forma 14-17 /
 *   21-24, accettabile 18-24 / 25-31.
 * - **il tetto dell'FFMI** — 25 negli uomini e 22 nelle donne, da Kouri 1995
 *   su atleti prima e dopo l'era degli steroidi. Gia' usato dalla scheda del
 *   fisico di riferimento: usarne uno diverso qui direbbe due cose diverse
 *   sulla stessa persona nello stesso documento.
 *
 * E la regola di sempre, che qui vale doppio perche' il foglio finisce in
 * mano a qualcun altro: **niente date di arrivo**. I piani dicono dove sei e
 * dove punti, la distanza fra i due punti si vede; quanto ci vuole non e'
 * scritto da nessuna parte.
 */

/** Le fasce di grasso corporeo, ACE. Estremi in percentuale. */
const PROF_BF = {
  m: [['essenziale', 2, 5], ['atleti', 6, 13], ['in forma', 14, 17],
      ['accettabile', 18, 24], ['sopra', 25, 42]],
  f: [['essenziale', 10, 13], ['atleti', 14, 20], ['in forma', 21, 24],
      ['accettabile', 25, 31], ['sopra', 32, 48]]
};

/**
 * Dove sei stato, non solo dove sei.
 *
 * Un punto solo su un piano dice una posizione; due punti dicono una
 * direzione, ed e' la direzione la cosa che si guarda. La serie si costruisce
 * sulle date in cui la **vita** e' stata misurata — sono le uniche in cui la
 * composizione ha davvero un dato nuovo dalla parte del metro — e per collo e
 * fianchi si prende l'ultima misura **fino a quel giorno**, non l'ultima in
 * assoluto: `lastMeas()` risponde sempre con l'ultima, che va benissimo per
 * "adesso" e falserebbe il passato.
 */
function serieComposizione(k = today(), n = 12) {
  const h = D.profilo?.altezza_cm, sesso = D.profilo?.sesso;
  if (!(h > 0)) return [];
  const fino = (id, d) => {
    const gg = Object.keys(S.log)
      .filter(x => x <= d && S.log[x]?.misure?.[id] != null).sort();
    return gg.length ? S.log[gg[gg.length - 1]].misure[id]
      : (D.misure.find(m => m.id === id)?.base ?? null);
  };
  // sullo stesso livello del punto "adesso", che puo' venire da una bioimpedenza
  const scarto = scartoBia(k);
  const out = [];
  for (const d of Object.keys(S.log)
      .filter(x => x <= k && S.log[x]?.misure?.vita > 0).sort()) {
    const vita = S.log[d].misure.vita;
    const stima = bodyFat(vita, fino('collo', d), h, sesso, fino('fianchi', d));
    const bf = stima == null ? null : stima + scarto;
    const peso = trendW(d) ?? null;
    if (bf == null || !(peso > 0)) continue;
    const lbm = peso * (1 - bf / 100);
    out.push({ k: d, vita, bf, peso, lbm, fm: peso - lbm,
               wh: vita / h, ffmi: ffmi(lbm, h)?.norm ?? null });
  }
  return out.slice(-n);
}

/**
 * Il riquadro di un grafico del profilo: griglia leggera, assi aperti, niente
 * cornice.
 *
 * La prima versione incorniciava tutto e riempiva le fasce di riferimento con
 * dei rettangoli grigi: su A4 il risultato era una scatola pesante con dentro
 * tre pallini, e il disegno pesava piu' del dato. Qui restano solo le righe
 * orizzontali della griglia, chiare, e una linea di base un filo piu' scura.
 */
function pdfGriglia(doc, o) {
  const { x, y, w, h } = o;
  for (const t of (o.tickY || [])) {
    const py = y + h - (t.v - o.y0) / (o.y1 - o.y0) * h;
    if (py < y - .5 || py > y + h + .5) continue;
    doc.linea(x, py, x + w, py, { col: RES_C.rule, w: .4 });
    doc.testo(t.l, x - 5, py + 2.4, { size: 7, col: RES_C.ink3, align: 'right' });
  }
  doc.linea(x, y + h, x + w, y + h, { col: RES_C.ink3, w: .6 });
  for (const t of (o.tickX || [])) {
    const px = x + (t.v - o.x0) / (o.x1 - o.x0) * w;
    if (px < x - .5 || px > x + w + .5) continue;
    doc.linea(px, y + h, px, y + h + 3, { col: RES_C.ink3, w: .5 });
    /* L'etichetta si **rientra** dentro il riquadro invece di restare
       centrata sulla tacca: l'ultima cade sul bordo destro, che nei grafici
       larghi tutta la pagina e' il margine, e centrata ci finiva sopra
       meta' fuori. */
    doc.testo(t.l, pdfDentro(t.l, px, x, x + w, 7),
      y + h + 12, { size: 7, col: RES_C.ink3, align: 'center' });
  }
  if (o.labY) doc.testo(o.labY, x - 5, y - 5, { size: 7.5, col: RES_C.ink2 });
  /* Una riga sotto le tacche, non sulla loro: a destra c'e' sempre l'ultima
     etichetta dell'asse, e le due si stampavano una sopra l'altra. */
  if (o.labX) doc.testo(o.labX, x + w / 2, y + h + 23,
    { size: 7.5, col: RES_C.ink2, align: 'center' });
}

/**
 * La `x` di un'etichetta centrata, rientrata perche' non sfori il riquadro.
 *
 * L'ultima tacca di un asse cade sul bordo destro, e nei grafici larghi tutta
 * la pagina quel bordo **e'** il margine: centrata, l'etichetta ci finiva
 * sopra per meta'. Misurato con le stesse metriche di Helvetica che usa il
 * ritorno a capo, non a occhio.
 */
function pdfDentro(testo, px, x0, x1, size, bold) {
  const m = pdfLarghezza(String(testo), size, bold) / 2;
  return Math.max(x0 + m - 6, Math.min(px, x1 - m));
}

/** Un pallino con l'alone: sopra una linea o una griglia resta leggibile. */
function pdfPunto(doc, x, y, col, r = 3.4) {
  doc.cerchio(x, y, r + 1.4, { fill: RES_C.carta });
  doc.cerchio(x, y, r, { fill: col });
}

/**
 * **Il peso, giorno per giorno.**
 *
 * Il resoconto non aveva un grafico del peso, che e' la prima cosa che si
 * cerca aprendo un documento del genere. I pallini sono le pesate, la linea
 * e' la tendenza a sette giorni — l'unica delle due che significhi qualcosa
 * su una settimana — e la riga tratteggiata il peso del riferimento, dove c'e'.
 */
function pdfGraficoPeso(doc, x, y, w, h, k) {
  const gg = Object.keys(S.log)
    .filter(d => d <= k && S.log[d]?.peso > 0).sort();
  if (gg.length < 2) return false;
  const da = gg[0], a = gg[gg.length - 1];
  const t0 = new Date(da).getTime(), t1 = new Date(a).getTime();
  if (!(t1 > t0)) return false;
  const pesi = gg.map(d => S.log[d].peso);
  const tend = gg.map(d => trendW(d)).filter(v => v > 0);
  const tgt = D.target_fisico?.peso_kg ?? null;
  const tutti = [...pesi, ...tend, ...(tgt ? [tgt] : [])];
  const lo = Math.min(...tutti) - 0.6, hi = Math.max(...tutti) + 0.6;
  const PX = d => x + (new Date(d).getTime() - t0) / (t1 - t0) * w;
  const PY = v => y + h - (v - lo) / (hi - lo) * h;

  const nt = niceTicks(lo, hi, 4);
  // quattro date lungo l'asse, la prima e l'ultima comprese
  const nx = 4;
  const tickX = Array.from({ length: nx + 1 }, (_, i) => {
    const t = t0 + (t1 - t0) * i / nx;
    const dd = new Date(t);
    return { v: t, l: String(dd.getDate()).padStart(2, '0') + '/'
      + String(dd.getMonth() + 1).padStart(2, '0') };
  });
  pdfGriglia(doc, { x, y, w, h, y0: lo, y1: hi, x0: t0, x1: t1,
    tickY: nt.map(v => ({ v, l: nf(v, 1) })), tickX, labY: 'kg' });

  if (tgt != null && tgt > lo && tgt < hi) {
    doc.linea(x, PY(tgt), x + w, PY(tgt), { col: RES_C.ink2, w: .8, tratto: '4 3' });
    doc.testo('riferimento ' + nf(tgt, 1) + ' kg', x + w, PY(tgt) - 4,
      { size: 7, col: RES_C.ink2, align: 'right' });
  }
  for (const d of gg) doc.cerchio(PX(d), PY(S.log[d].peso), 1.4, { fill: RES_C.rule });
  let prec = null;
  for (const d of gg) {
    const v = trendW(d);
    if (!(v > 0)) continue;
    if (prec) doc.linea(PX(prec.d), PY(prec.v), PX(d), PY(v), { col: RES_C.pine, w: 1.5 });
    prec = { d, v };
  }
  if (prec) {
    pdfPunto(doc, PX(prec.d), PY(prec.v), RES_C.pine, 3);
    doc.testo(nf(prec.v, 1) + ' kg', PX(prec.d) - 6, PY(prec.v) - 6,
      { size: 7.5, bold: true, col: RES_C.pine, align: 'right' });
  }
  return true;
}

/**
 * **Le circonferenze: dove sono e dove puntano.**
 *
 * Un manubrio per voce — la stessa figura della revisione settimanale, e non
 * e' un caso: e' la stessa domanda, "quanto dista da dove punto", e due
 * disegni diversi per la stessa domanda si leggono due volte.
 *
 * Tutte le voci sono in centimetri, quindi stanno su un asse solo. Sulla riga
 * della vita ci sono anche le due soglie di NICE, ma **in centimetri per
 * questa altezza**: "0,5 x altezza" e' una frase, `88 cm` e' un numero con cui
 * si puo' fare qualcosa davanti a uno specchio.
 */
function pdfGraficoMisure(doc, x, y, w, k) {
  const righe = D.misure
    .map(m => ({ m, ora: lastMeas(m.id), tgt: m.target }))
    .filter(r => r.ora > 0);
  if (!righe.length) return 0;
  const h = D.profilo?.altezza_cm;
  const soglie = h > 0 ? [[h * 0.5, '0,5·h'], [h * 0.6, '0,6·h']] : [];
  const vals = righe.flatMap(r => [r.ora, r.tgt]).filter(v => v > 0)
    .concat(righe.some(r => r.m.id === 'vita') ? soglie.map(s => s[0]) : []);
  const lo = Math.floor((Math.min(...vals) - 4) / 5) * 5;
  const hi = Math.ceil((Math.max(...vals) + 4) / 5) * 5;
  const LAB = 92, VAL = 78;
  const gx = x + LAB, gw = w - LAB - VAL;
  const PX = v => gx + (v - lo) / (hi - lo) * gw;
  const RH = 19, H = righe.length * RH;

  for (const t of niceTicks(lo, hi, 5)) {
    if (t < lo || t > hi) continue;
    doc.linea(PX(t), y - 2, PX(t), y + H, { col: RES_C.rule, w: .4 });
    doc.testo(nf(t, 0), pdfDentro(nf(t, 0), PX(t), gx, gx + gw, 7),
      y + H + 11, { size: 7, col: RES_C.ink3, align: 'center' });
  }
  doc.testo('cm', x + w, y + H + 11, { size: 7.5, col: RES_C.ink2, align: 'right' });

  righe.forEach((r, i) => {
    const yy = y + i * RH + RH / 2;
    doc.testo(r.m.label, x, yy + 2.6, { size: 8, col: RES_C.ink2 });
    if (r.m.id === 'vita') for (const [v, lab] of soglie) {
      if (v < lo || v > hi) continue;
      doc.linea(PX(v), yy - 7, PX(v), yy + 7, { col: RES_C.ink3, w: .7, tratto: '1 2' });
      doc.testo(lab, PX(v), yy - 9, { size: 6, col: RES_C.ink3, align: 'center' });
    }
    if (r.tgt > 0) {
      doc.linea(PX(r.ora), yy, PX(r.tgt), yy, { col: RES_C.pine, w: 1.6 });
      doc.cerchio(PX(r.tgt), yy, 3.2, { fill: RES_C.carta, stroke: RES_C.pine, w: 1.2 });
    }
    pdfPunto(doc, PX(r.ora), yy, RES_C.ink, 2.8);
    /* `›` e non `→`: la freccia non sta in WinAnsi e usciva un punto
       interrogativo, che e' il modo in cui questo generatore segnala di non
       avere un carattere. */
    doc.testo(nf(r.ora, 1) + (r.tgt > 0 ? ' › ' + nf(r.tgt, 1) : ''),
      x + w, yy + 2.6, { size: 8, col: RES_C.ink2, align: 'right' });
  });
  return H;
}

/**
 * **Grassa e magra**, l'unico dei tre che parla di grasso.
 *
 * Le diagonali sono il peso totale: lungo una di quelle la bilancia non si
 * muove, e una ricomposizione e' esattamente il movimento che le attraversa.
 * E' la cosa che quattro numeri incolonnati non fanno vedere, ed e' il motivo
 * per cui questo resta un piano a due assi mentre gli altri due no.
 */
function pdfGraficoComposizione(doc, x, y, w, h, k, serie) {
  /* `composition()` risponde anche quando la stima non c'e', coi campi vuoti:
     un punto a zero finisce fuori dal foglio, e la linea verso il riferimento
     lo attraversa tutto. Senza misura si disegna solo il riferimento. */
  const misura = composition(k);
  const C = misura?.fm > 0 && misura?.lbm > 0 ? misura : null;
  const TF = D.target_fisico || null;
  const tgt = TF ? { fm: TF.peso_kg * TF.bf_pct / 100, lbm: TF.massa_magra_kg } : null;
  const fms = [C?.fm, tgt?.fm, ...serie.map(s => s.fm)].filter(v => v > 0);
  const lbs = [C?.lbm, tgt?.lbm, ...serie.map(s => s.lbm)].filter(v => v > 0);
  if (!fms.length || !lbs.length) return false;
  const mx = (arr, p) => {
    const a = Math.min(...arr), b = Math.max(...arr);
    const d = Math.max(b - a, p);
    return [a - d * .35, b + d * .35];
  };
  const [x0, x1] = mx(fms, 3), [y0, y1] = mx(lbs, 3);
  const PX = v => x + (v - x0) / (x1 - x0) * w;
  const PY = v => y + h - (v - y0) / (y1 - y0) * h;

  pdfGriglia(doc, { x, y, w, h, x0, x1, y0, y1,
    tickX: niceTicks(x0, x1, 4).map(v => ({ v, l: nf(v, 0) })),
    tickY: niceTicks(y0, y1, 4).map(v => ({ v, l: nf(v, 0) })),
    labY: 'massa magra, kg', labX: 'massa grassa, kg' });

  /* Le diagonali del peso si **tagliano** sul riquadro. Filtrando gli estremi
     non ne compariva nessuna: con `x + y` fissato quasi nessuna retta ha tutti
     e due gli estremi dentro il grafico. */
  for (let s = Math.ceil((x0 + y0) / 5) * 5; s <= x1 + y1; s += 5) {
    const xa = Math.max(x0, s - y1), xb = Math.min(x1, s - y0);
    if (!(xb > xa)) continue;
    doc.linea(PX(xa), PY(s - xa), PX(xb), PY(s - xb),
      { col: RES_C.rule, w: .5, tratto: '1 3' });
    doc.testo(nf(s, 0) + ' kg', PX(xa) + 3, PY(s - xa) + 7,
      { size: 6, col: RES_C.ink3 });
  }

  const scia = serie.slice(0, -1).filter(s => s.fm > 0 && s.lbm > 0);
  for (let i = 1; i < scia.length; i++)
    doc.linea(PX(scia[i - 1].fm), PY(scia[i - 1].lbm), PX(scia[i].fm), PY(scia[i].lbm),
      { col: RES_C.rule, w: 1 });
  for (const s of scia) doc.cerchio(PX(s.fm), PY(s.lbm), 1.6, { fill: RES_C.rule });
  if (scia.length)
    doc.testo(scia[0].k.slice(5).replace('-', '/'), PX(scia[0].fm), PY(scia[0].lbm) - 6,
      { size: 6.5, col: RES_C.ink3, align: 'center' });

  if (tgt) {
    if (C) doc.linea(PX(C.fm), PY(C.lbm), PX(tgt.fm), PY(tgt.lbm),
      { col: RES_C.pine, w: .9, tratto: '2 2' });
    doc.cerchio(PX(tgt.fm), PY(tgt.lbm), 4, { fill: RES_C.carta, stroke: RES_C.pine, w: 1.3 });
  }
  if (C) pdfPunto(doc, PX(C.fm), PY(C.lbm), RES_C.ink, 3.4);

  /* Le etichette da parti opposte, e quale sia "opposta" lo decide la
     posizione dei due punti: fisse si sovrappongono ogni volta che l'anello
     finisce sotto il pallino, cioe' nel caso normale di chi sta scendendo. */
  const giu = tgt && C ? PY(tgt.lbm) > PY(C.lbm) : false;
  if (C) doc.testo('adesso', PX(C.fm), PY(C.lbm) + (giu ? -8 : 13),
    { size: 7.5, bold: true, col: RES_C.ink, align: 'center' });
  if (tgt) doc.testo('riferimento', PX(tgt.fm), PY(tgt.lbm) + (giu ? 13 : -8),
    { size: 7.5, col: RES_C.pine, align: 'center' });
  return true;
}

/**
 * La striscia del grasso corporeo: le fasce dell'American Council on
 * Exercise, e dove cadi tu.
 *
 * Un asse solo, alto dodici punti: e' un dato a una dimensione, e disegnarlo
 * su due assi vorrebbe dire riempire meta' pagina di bianco per collocare un
 * numero — che e' esattamente il difetto della prima versione.
 */
function pdfStrisciaGrasso(doc, x, y, w, k) {
  const C = composition(k);
  if (C?.bf == null) return false;
  const sesso = D.profilo?.sesso === 'f' ? 'f' : 'm';
  const b = PROF_BF[sesso];
  const lo = b[0][1], hi = b[b.length - 1][2];
  const PX = v => x + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * w;
  /* Tre righe di testo su tre livelli diversi, e non su due: i numeri delle
     fasce sopra, i nomi sotto, e i due indicatori piu' in basso ancora. Con
     due soli livelli "rif. 10,0%" finiva stampato sopra "atleti". */
  const H = 12;
  b.forEach(([lab, da, a], i) => {
    doc.rett(PX(da), y, PX(a) - PX(da), H,
      { fill: i % 2 ? RES_C.wash : RES_C.carta, stroke: RES_C.rule, w: .4 });
    doc.testo(lab, (PX(da) + PX(a)) / 2, y + H + 9,
      { size: 6.5, col: RES_C.ink3, align: 'center' });
    doc.testo(nf(da, 0), PX(da), y - 4, { size: 6.5, col: RES_C.ink3, align: 'center' });
  });
  doc.testo(nf(hi, 0) + '%', PX(hi), y - 4, { size: 6.5, col: RES_C.ink3, align: 'center' });

  const TF = D.target_fisico || null;
  const segni = [{ v: C.bf, col: RES_C.ink, lab: nf(C.bf, 1) + '% adesso', b: true }];
  if (TF?.bf_pct != null)
    segni.push({ v: TF.bf_pct, col: RES_C.pine, lab: nf(TF.bf_pct, 1) + '% riferimento' });
  /* Due indicatori vicini si scriverebbero uno sopra l'altro: si scostano di
     quel tanto che basta, in direzioni opposte. */
  segni.sort((m, n) => m.v - n.v);
  const dx = segni.length === 2 && Math.abs(PX(segni[1].v) - PX(segni[0].v)) < 76
    ? [-30, 30] : [0, 0];
  segni.forEach((sg, i) => {
    doc.linea(PX(sg.v), y - 2, PX(sg.v), y + H + 2, { col: sg.col, w: 1.6 });
    const tx = Math.max(x + 22, Math.min(x + w - 22, PX(sg.v) + dx[i]));
    if (dx[i]) doc.linea(PX(sg.v), y + H + 16, tx, y + H + 16,
      { col: sg.col, w: .5 });
    doc.testo(sg.lab, tx, y + H + 22,
      { size: 7.5, bold: !!sg.b, col: sg.col, align: 'center' });
  });
  return H + 16;
}

/**
 * La sagoma, disegnata sulle circonferenze registrate.
 *
 * E' la stessa figura di Corpo — `figure()` produce percorsi fatti solo di
 * `M` e `C`, quindi passano nel PDF senza conversione. La sagoma di
 * riferimento resta **tratteggiata sopra**, come a schermo: dietro
 * sparirebbe dove il target e' piu' stretto, cioe' proprio dove serve.
 */
function pdfSagoma(doc, x, y, w, cur, tgt) {
  const sc = w / FIG.W, h = FIG.H * sc;
  const a = figure(cur), b = tgt ? figure(tgt) : null;
  const O = { sx: sc, sy: sc, ox: x, oy: y };
  for (const d of a.braccia)
    doc.percorso(d, { ...O, fill: RES_C.wash, stroke: RES_C.pine, w: 1.1 });
  doc.percorso(a.corpo, { ...O, fill: RES_C.wash, stroke: RES_C.pine, w: 1.1 });
  doc.ellisse(x + a.testa.cx * sc, y + a.testa.cy * sc,
    a.testa.rx * sc, a.testa.ry * sc,
    { fill: RES_C.wash, stroke: RES_C.pine, w: 1.1 });
  /* Sullo schermo il riferimento e' verde tratteggiato e si distingue perche'
     la figura e' grande. Su A4 la sagoma sta in quattro centimetri, e li' due
     verdi a un millimetro di distanza sono la stessa linea: il riferimento
     prende quindi un colore suo, oltre al tratteggio. */
  if (b) for (const d of b.profili)
    doc.percorso(d, { ...O, stroke: RES_C.ink2, w: 1, tratto: '3 2' });
  return h;
}

/**
 * La sezione. Apre la meta' dati del resoconto: prima di sapere quanto ha
 * mangiato, chi legge deve sapere di chi si parla.
 */
function pdfProfilo(doc, titolo, k = today()) {
  const X = doc.M, W = doc.larghezza;
  const P = D.profilo || {};
  const h = P.altezza_cm;
  const C = typeof composition === 'function' ? composition(k) : null;
  const TF = D.target_fisico || null;
  const sesso = P.sesso === 'f' ? 'f' : 'm';
  const nn = (v, d = 0, u = '') => v == null ? '—' : nf(v, d) + (u ? ' ' + u : '');

  titolo('Profilo');

  /* --- chi, in una riga --- */
  doc.y += 12;
  const chi = [P.nome, P.eta ? P.eta + ' anni' : null,
    sesso === 'f' ? 'donna' : 'uomo', h ? nf(h) + ' cm' : null,
    C?.peso ? nf(C.peso, 1) + ' kg' : null].filter(Boolean).join(' · ');
  doc.paragrafo(chi || 'Profilo non compilato.',
    { size: 10, bold: true, col: RES_C.ink });

  const ob = typeof obiettivoAttivo === 'function' ? obiettivoAttivo() : null;
  const E = typeof energyModel === 'function' ? energyModel(k) : null;
  const bmr = (typeof bmrDi === 'function' && h && P.eta)
    ? bmrDi(C?.peso ?? P.peso_iniziale_kg, h, P.eta, sesso) : null;
  doc.y += 2;
  doc.paragrafo([
    ob ? 'Obiettivo dichiarato: ' + (ob.n || ob.id).toLowerCase()
       + (ob.pct ? ' (' + (ob.pct > 0 ? '+' : '') + nf(ob.pct * 100, 2)
          + '% del peso a settimana)' : '') : 'Nessun obiettivo dichiarato',
    bmr ? 'metabolismo a riposo stimato ' + nf(bmr) + ' kcal' : null,
    E?.tdee > 0 ? 'dispendio ' + (E.n >= 2 ? 'misurato' : 'stimato') + ' '
      + nf(E.tdee) + ' kcal' : null,
    D.target?.kcal ? 'target ' + nf(D.target.kcal) + ' kcal' : null
  ].filter(Boolean).join(' · ') + '.',
    { size: 8.5, col: RES_C.ink3, interlinea: 11.5 });

  /* --- la sagoma, e accanto la composizione --- */
  const mis = {};
  for (const m of D.misure) mis[m.id] = lastMeas(m.id);
  const misT = {};
  for (const m of D.misure) if (m.target != null) misT[m.id] = m.target;

  const LW = 118;                                  // larghezza della figura
  const hFig = FIG.H * (LW / FIG.W);
  doc.serve(hFig + 30);
  doc.y += 14;
  const yFig = doc.y;
  let disegnata = false;
  try {
    if (h > 0) { pdfSagoma(doc, X + 6, yFig, LW, mis,
      Object.keys(misT).length ? misT : null); disegnata = true; }
  } catch { disegnata = false; }
  if (!disegnata)
    doc.testo('(figura non disponibile)', X + 6, yFig + 20,
      { size: 8, col: RES_C.ink3 });

  /* La tabella accanto alla figura si disegna a mano invece di passare da
     `tabella()`: quella occupa tutta la larghezza, e qui la meta' sinistra e'
     gia' presa. */
  const TX = X + LW + 26, TW = W - LW - 26;
  const col = [TX, TX + TW * 0.52, TX + TW * 0.76, TX + TW];
  let ty = yFig + 6;
  const riga = (lab, ora, tg, manca, forte) => {
    doc.testo(lab, col[0], ty, { size: 8.5, col: RES_C.ink2, bold: !!forte });
    doc.testo(ora, col[1], ty, { size: 8.5, bold: true, col: RES_C.ink, align: 'right' });
    doc.testo(tg, col[2], ty, { size: 8.5, col: RES_C.ink3, align: 'right' });
    doc.testo(manca, col[3], ty, { size: 8.5, col: RES_C.ink2, align: 'right' });
    ty += 4;
    doc.linea(TX, ty, TX + TW, ty, { col: RES_C.rule, w: .35 });
    ty += 11;
  };
  doc.testo('COMPOSIZIONE E MISURE', col[0], ty, { size: 7, bold: true, col: RES_C.ink3 });
  ['Ora', 'Target', 'Manca'].forEach((t, i) => doc.testo(t, col[i + 1], ty,
    { size: 7, bold: true, col: RES_C.ink3, align: 'right' }));
  ty += 4;
  doc.linea(TX, ty, TX + TW, ty, { col: RES_C.rule });
  ty += 11;

  const dl = (a, b, d = 1, u = '') => (a == null || b == null) ? '—'
    : (b - a > 0 ? '+' : '−') + nf(Math.abs(b - a), d) + (u ? ' ' + u : '');
  riga('Peso', nn(C?.peso, 1, 'kg'), nn(TF?.peso_kg, 1), dl(C?.peso, TF?.peso_kg), true);
  riga('Grasso corporeo', nn(C?.bf, 1, '%'), nn(TF?.bf_pct, 1), dl(C?.bf, TF?.bf_pct));
  riga('Massa magra', nn(C?.lbm, 1, 'kg'), nn(TF?.massa_magra_kg, 1),
    dl(C?.lbm, TF?.massa_magra_kg));
  riga('Massa grassa', nn(C?.fm, 1, 'kg'),
    nn(TF ? TF.peso_kg * TF.bf_pct / 100 : null, 1),
    dl(C?.fm, TF ? TF.peso_kg * TF.bf_pct / 100 : null));
  const fO = C?.lbm != null ? ffmi(C.lbm, h) : null;
  const fT = TF?.massa_magra_kg ? ffmi(TF.massa_magra_kg, h) : null;
  riga('FFMI (normalizzato)', nn(fO?.norm, 1), nn(fT?.norm, 1), dl(fO?.norm, fT?.norm));
  for (const m of D.misure)
    riga(m.label, nn(mis[m.id], 1, 'cm'), nn(m.target, 1),
      dl(mis[m.id], m.target));
  riga('Vita / altezza', nn(C?.vitaAltezza, 2), nn(C?.t?.vitaAltezza, 2),
    dl(C?.vitaAltezza, C?.t?.vitaAltezza, 2));

  doc.y = Math.max(yFig + hFig, ty) + 6;
  doc.paragrafo('Il grasso corporeo '
    + (C?.fonte === 'bia'
      ? 'viene da una bioimpedenza registrata' + (C.bia?.k ? ' il ' + C.bia.k : '') + '.'
      : 'e’ stimato con la formula su vita, collo e altezza, che sbaglia di 3-4 punti.')
    + ' La massa magra e la massa grassa ne discendono, quindi portano lo stesso errore. '
    + 'La sagoma piena e’ disegnata sulle circonferenze registrate — cambia quando '
    + 'cambiano i numeri — ed e’ schematica: serve a leggere le proporzioni, non a fare '
    + 'una scansione. Il profilo tratteggiato, dove c’e’, e’ il riferimento scelto. '
    + (TF ? 'Il riferimento e’ ' + (TF.nome || 'il fisico scelto')
        + (TF.scalato ? ', riportato sulla tua altezza' : '')
        + ': sono misure dichiarate, non rilevate.'
      : 'Non e’ stato scelto nessun fisico di riferimento, quindi la colonna del target '
        + 'resta vuota dove non l’hai impostata a mano.'),
    { size: 8, col: RES_C.ink3, interlinea: 11 });

  /* --- i grafici ---
     Tre soggetti diversi e tre forme diverse. La prima versione erano tre
     piani cartesiani che parlavano **tutti e tre di grasso** — l'asse y del
     primo, l'asse x del secondo, l'asse y del terzo — e tre disegni per dire
     tre volte la stessa cosa sono un disegno solo, ripetuto. Adesso: il peso
     nel tempo, le circonferenze, e la composizione, che e' l'unico dei tre a
     nominare il grasso. */
  const serie = serieComposizione(k);

  /* `sotto` e' lo spazio fra il disegno e la sua didascalia: chi ha
     l'etichetta dell'asse x sotto le tacche ne chiede di piu', o la didascalia
     ci finisce sopra. */
  const grafico = (tit, spazio, disegna, nota, sotto = 20) => {
    doc.serve(spazio + 76);
    doc.y += 22;
    doc.testo(tit, X, doc.y, { size: 10, bold: true, col: RES_C.ink });
    doc.y += 15;
    const alt = disegna(doc.y);
    if (alt === false) {
      /* Un grafico senza dati dice che mancano i dati: disegnare una scatola
         vuota e' peggio, perche' sembra un errore invece di un registro
         corto. */
      doc.paragrafo('Non ci sono ancora abbastanza rilevazioni per disegnarlo.',
        { size: 8.5, col: RES_C.ink3 });
      return;
    }
    doc.y += (typeof alt === 'number' ? alt : spazio) + sotto;
    doc.paragrafo(nota, { size: 8, col: RES_C.ink3, interlinea: 11 });
  };

  grafico('Il peso, giorno per giorno', 138,
    yy => pdfGraficoPeso(doc, X + 30, yy, W - 30, 138, k),
    'I pallini chiari sono le pesate, la linea e’ la tendenza a sette giorni. '
    + 'Quella che conta e’ la seconda: la variazione da un giorno all’altro e’ '
    + 'in larga parte acqua e contenuto intestinale, e sta dentro il chilo — '
    + 'piu’ grande di qualunque cambiamento reale in ventiquattro ore. La riga '
    + 'tratteggiata, dove c’e’, e’ il peso del riferimento scelto.');

  grafico('Le circonferenze, e dove puntano', 0,
    yy => pdfGraficoMisure(doc, X, yy, W, k),
    'Il pallino pieno e’ l’ultima misura, l’anello il target, e la barra fra i '
    + 'due e’ quanto manca. Sono tutte in centimetri, quindi stanno sullo stesso '
    + 'asse e si confrontano fra loro. Sulla riga della vita ci sono anche le due '
    + 'soglie di adiposita’ centrale di NICE (NG246), ma in centimetri per '
    + 'questa altezza: 0,5 e 0,6 sono rapporti, un numero in centimetri e’ una '
    + 'cosa che si puo’ misurare. La letteratura contesta a quelle soglie di '
    + 'penalizzare gli adulti bassi, perche’ la vita non cresce in proporzione '
    + 'all’altezza: sono riferimenti di popolazione, non un giudizio.');

  grafico('Grassa e magra, e in che direzione vanno', 150,
    yy => pdfGraficoComposizione(doc, X + 30, yy, W - 30, 150, k, serie),
    'Le diagonali tratteggiate sono il peso totale: lungo una di quelle il '
    + 'numero sulla bilancia non si muove. E’ il motivo per cui questo e’ '
    + 'rimasto un piano a due assi — una ricomposizione e’ il movimento che le '
    + 'attraversa, verso sinistra e verso l’alto, e quattro numeri incolonnati '
    + 'non lo fanno vedere. I pallini chiari sono le rilevazioni precedenti, in '
    + 'ordine di tempo.', 32);

  /* La striscia sotto il piano della composizione, e non un grafico suo: la
     percentuale di grasso e' un dato a **una** dimensione, e metterla su due
     assi vuol dire riempire mezza pagina di bianco per collocare un numero. */
  const hS = (() => {
    doc.serve(64);
    doc.y += 16;
    doc.testo('Dove cade la percentuale di grasso', X, doc.y,
      { size: 10, bold: true, col: RES_C.ink });
    doc.y += 20;
    return pdfStrisciaGrasso(doc, X + 14, doc.y, W - 28, k);
  })();
  if (hS === false) {
    doc.paragrafo('Non c’e’ una stima del grasso corporeo: servono vita, collo '
      + 'e altezza, o una bioimpedenza recente.', { size: 8.5, col: RES_C.ink3 });
  } else {
    doc.y += hS + 20;
    doc.paragrafo('Le fasce sono quelle dell’American Council on Exercise per il '
      + 'sesso dichiarato. Sono intervalli di popolazione e non un obiettivo: la '
      + 'fascia “atleti” descrive dove si trova chi gareggia, non dove dovrebbe '
      + 'stare chi legge. '
      + (composition(k)?.fonte === 'bia'
        ? 'Il valore viene da una bioimpedenza registrata.'
        : 'Il valore e’ stimato con la formula su vita, collo e altezza, che '
          + 'sbaglia di 3-4 punti: la fascia giusta puo’ essere quella accanto.'),
      { size: 8, col: RES_C.ink3, interlinea: 11 });
  }

  doc.y += 4;
  doc.paragrafo('Nessuno dei quattro porta una data di arrivo, ed e’ voluto: la '
    + 'distanza fra dove sei e dove punti si legge sugli assi, il tempo per '
    + 'coprirla dipende dal ritmo di adesso e cambia insieme a quello.',
    { size: 8, col: RES_C.ink3, interlinea: 11 });

}
