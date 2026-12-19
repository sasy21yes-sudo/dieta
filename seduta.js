/* La seduta guidata: un passo alla volta.
 *
 * `sheetDaScheda` e' un modulo con tutte le serie della scheda in una schermata
 * sola. Va benissimo a fine seduta o per correggere, ed e' esattamente la cosa
 * sbagliata da avere in mano mentre ti alleni: fra una serie e l'altra non
 * serve vedere quaranta caselle, serve sapere **cosa fare adesso** e quanto
 * manca prima della prossima.
 *
 * Quindi qui c'e' una carta sola: l'esercizio, la serie, il bersaglio, tre
 * numeri da confermare, e un bottone. Toccato quello, la serie e' scritta nel
 * registro — non in un buffer — e parte il recupero. Se l'app si chiude a
 * meta' seduta, quello che hai fatto e' gia' salvato: `s.guida` ricorda solo a
 * che punto eri.
 *
 * Tre cose che il modulo non sapeva fare e che qui vengono gratis:
 *
 * 1. **le superserie si fanno alternate.** Il modulo chiedeva tutte le serie di
 *    A1 e poi tutte quelle di A2, che e' l'ordine in cui si SCRIVONO, non
 *    quello in cui si FANNO. Qui l'ordine e' A1-1, A2-1, recupero, A1-2, A2-2:
 *    dentro la coppia non c'e' recupero, e il timer parte solo alla fine
 * 2. **il bersaglio della serie e' quello giusto**, non il range generico: in
 *    un piramidale 12-10-8 la seconda serie chiede 10, e lo dice
 * 3. **gli scarichi dello stripping hanno una casella ciascuno**, con le
 *    ripetizioni che la scheda si aspetta gia' scritte accanto
 */
'use strict';

/**
 * L'ordine vero della seduta.
 *
 * Le righe attaccate (superserie) formano un gruppo; dentro un giro si fa una
 * serie per riga, poi si ricomincia. Il numero di giri e' il massimo fra le
 * righe del gruppo — se una ne ha tre e l'altra due, l'ultimo giro ha una riga
 * sola, che e' quello che succede davvero in sala.
 */
/**
 * I gruppi della scheda: una riga piu' tutte quelle attaccate dopo di lei.
 *
 * E' l'unita' con cui una seduta si fa davvero — dentro una superserie A1 e
 * A2 si alternano e non si separano — e quindi e' anche l'unita' con cui
 * l'ordine si puo' cambiare. L'`id` di un gruppo e' l'indice della sua prima
 * riga nella scheda: non cambia se lo sposti, ed e' quello che si scrive
 * nell'ordine di oggi.
 */
function gruppiScheda(sc) {
  const es = sc.esercizi || [];
  const out = [];
  let i = 0;
  while (i < es.length) {
    let j = i + 1;
    while (j < es.length && es[j].superserie) j++;
    const righe = [];
    for (let x = i; x < j; x++) if (esercizio(es[x].ex)) righe.push(x);
    if (righe.length) out.push({ id: i, righe });
    i = j;
  }
  return out;
}

/**
 * I gruppi nell'ordine in cui li fai **oggi**.
 *
 * Un gruppo che l'ordine non nomina resta dov'era, in coda: la scheda si puo'
 * correggere mentre una guida e' in corso, e un ordine scritto ieri non deve
 * far sparire un esercizio aggiunto stamattina.
 */
function gruppiInOrdine(sc, ordine) {
  const g = gruppiScheda(sc);
  if (!Array.isArray(ordine) || !ordine.length) return g;
  const resta = new Map(g.map(x => [x.id, x]));
  const out = [];
  for (const id of ordine) {
    const x = resta.get(id);
    if (x) { out.push(x); resta.delete(id); }
  }
  for (const x of g) if (resta.has(x.id)) out.push(x);
  return out;
}

function passiScheda(sc, ordine) {
  const et = etichetteScheda(sc.esercizi || []);
  const passi = [];
  for (const gr of gruppiInOrdine(sc, ordine)) {
    const giri = Math.max(1, ...gr.righe.map(x => serieDiRiga(sc.esercizi[x])));
    for (let g = 0; g < giri; g++) {
      const dentro = gr.righe.filter(x => g < serieDiRiga(sc.esercizi[x]));
      dentro.forEach((x, n) => {
        passi.push({
          ei: x, gr: gr.id, si: g, riga: sc.esercizi[x], et: et[x],
          // dentro una coppia il recupero non c'e': il timer parte sull'ultima
          recupero: n === dentro.length - 1,
          insieme: dentro.length > 1,
          prossimo: n < dentro.length - 1 ? sc.esercizi[dentro[n + 1]] : null
        });
      });
    }
  }
  return passi;
}

/**
 * Sposta un gruppo **prima di quello di adesso**, solo per questa seduta.
 *
 * Il rack occupato non e' sempre un motivo per cambiare esercizio: quasi
 * sempre e' un motivo per farne un altro **di oggi** e tornare dopo. La
 * scheda non si tocca — vale domani com'e' scritta — e l'ordine vive in
 * `s.guida.ordine`, che sparisce con la guida.
 *
 * La regola che tiene in piedi il conto dei passi: **non si sposta niente
 * sopra a quello che hai gia' fatto.** I passi prima di `i` sono il registro
 * di com'e' andata, e devono restare esattamente dove sono — quindi si
 * spostano solo gruppi non ancora cominciati, e solo quando quello di adesso
 * non e' cominciato. Se una serie l'hai gia' fatta, il posto giusto per
 * quella riga e' dov'e'.
 */
function spostaGruppoQui(k, sc, gid) {
  const s = P().sessioni[k], g = s?.guida;
  if (!g || g.scheda !== sc.id) return false;
  const passi = passiScheda(sc, g.ordine);
  const idx = Math.max(0, Math.min(passi.length, g.i || 0));
  const corr = passi[idx]?.gr;
  if (corr == null || gid === corr) return false;
  const iniziati = new Set(passi.slice(0, idx).map(p => p.gr));
  if (iniziati.has(corr) || iniziati.has(gid)) return false;
  const ord = gruppiInOrdine(sc, g.ordine).map(x => x.id).filter(x => x !== gid);
  ord.splice(ord.indexOf(corr), 0, gid);
  g.ordine = ord;
  save();
  return true;
}

/** A che punto sei: l'indice del passo, o passi.length se hai finito. */
function passoCorrente(k, sc) {
  const s = P().sessioni[k];
  const g = s?.guida?.scheda === sc.id ? s.guida : null;
  const n = passiScheda(sc, g?.ordine).length;
  return Math.max(0, Math.min(n, g ? (g.i || 0) : 0));
}

/**
 * Il carico da proporre, in ordine di quanto e' vicino alla verita':
 *
 *   1. **la serie di prima, oggi.** Se hai appena fatto 60 kg su questo
 *      esercizio, la serie dopo si fa con 60 finche' non decidi altrimenti —
 *      e il caso normale e' proprio quello. Riscriverlo a ogni serie era il
 *      lavoro che l'app faceva fare a te
 *   2. la stessa serie dell'ultima volta che hai fatto quell'esercizio
 *   3. l'ultima serie dell'ultima volta
 *   4. il peso di partenza scritto nella scheda
 */
function caricoProposto(riga, k, si) {
  /* L'esercizio di OGGI, che puo' essere quello messo al posto di quello
     della scheda: proporre i chili della panca a chi ha appena sostituito la
     panca con le parallele sarebbe il numero di un altro esercizio. */
  const ex = typeof exDiRiga === 'function' ? exDiRiga(riga, k) : riga.ex;
  const oggi = (P().sessioni[k]?.serie || []).filter(x => x.ex === ex);
  if (oggi.length) return oggi[oggi.length - 1].kg ?? riga.kg ?? null;
  const prec = ultimoUso(ex, k);
  const d = prec?.serie?.[si] ?? prec?.serie?.[prec.serie.length - 1];
  // il peso della scheda vale solo se l'esercizio e' ancora quello
  return d?.kg ?? (ex === riga.ex ? riga.kg : null) ?? null;
}
/** Da dove viene, per poterlo scrivere invece di farlo indovinare. */
function fonteCarico(riga, k) {
  const ex = typeof exDiRiga === 'function' ? exDiRiga(riga, k) : riga.ex;
  if ((P().sessioni[k]?.serie || []).some(x => x.ex === ex)) return 'oggi';
  return ultimoUso(ex, k) ? 'ultima' : (ex === riga.ex && riga.kg) ? 'scheda' : null;
}

/* =========================================================== il recupero
 *
 * Prima era una barra che compariva sopra il foglio mentre la carta della
 * serie dopo era gia' li'. Sbagliato per come funziona una seduta: fra due
 * serie non c'e' niente da fare tranne aspettare, e mettere davanti i campi
 * della serie successiva significa chiedere di compilarli adesso — cioe'
 * prima di averla fatta.
 *
 * Quindi il recupero **e'** la schermata. Un anello che si svuota, quanto
 * manca al centro, e in fondo cosa arriva dopo. Quando scade non sparisce:
 * diventa rosso e conta all'insu', perche' quel tempo e' un dato.
 *
 * Lo stato vive dove viveva prima (`dieta.rec` in localStorage, via
 * `avviaRecupero`), quindi sopravvive a un ricaricamento e la barra torna a
 * fare il suo mestiere appena esci dal foglio: `recDisegna()` la nasconde
 * finche' l'anello e' sullo schermo, invece di disegnare due timer.
 */
function anelloRecupero(st) {
  const R = 62, C = 2 * Math.PI * R;
  const svg = mk('svg', { viewBox: '0 0 160 160', class: 'gd-anello',
                          'aria-hidden': 'true' });
  svg.append(mk('circle', { cx: 80, cy: 80, r: R, fill: 'none',
    stroke: 'var(--rule)', 'stroke-width': 11 }));
  const arco = mk('circle', { cx: 80, cy: 80, r: R, fill: 'none',
    stroke: 'var(--pine)', 'stroke-width': 11, 'stroke-linecap': 'round',
    'stroke-dasharray': C, 'stroke-dashoffset': 0,
    transform: 'rotate(-90 80 80)' });
  svg.append(arco);
  return { svg, arco, C };
}

/**
 * Cosa devi **preparare** prima di cominciare il passo che arriva.
 *
 * Non e' un doppione della carta della tecnica che sta dentro la serie:
 * quella descrive **come si fa** e la si legge con il bilanciere in mano;
 * questa dice **cosa procurarsi**, e si legge nell'unico momento in cui c'e'
 * ancora tempo per farlo — il recupero. Uno stripping annunciato quando sei
 * gia' sotto il carico e' un'informazione arrivata tardi: i dischi leggeri
 * sono dall'altra parte della sala, e fra uno scarico e l'altro non c'e'
 * recupero per andarli a prendere.
 *
 * Restituisce un elenco, perche' due cose possono valere insieme: una
 * superserie di stripping chiede **due postazioni** e **i carichi pronti**.
 *
 * Quello che **non** fa e' dire quanti chili mettere sugli scarichi: la
 * scheda tiene le ripetizioni (`strip: [6, 4]`), non i pesi, e quelli si
 * decidono mentre si scarica. Inventarli qui sarebbe un numero che nessuno
 * ha scelto.
 */
function preparaPasso(sc, passo, k) {
  const out = [];
  const riga = passo?.riga;
  if (!riga) return out;
  const scar = typeof scarichiDiRiga === 'function' ? scarichiDiRiga(riga) : [];
  const rp = typeof usaRestPause === 'function' && usaRestPause(sc, riga);

  /* Prima la postazione e poi il carico: se la seconda panca non e' libera,
     i dischi pronti non servono a niente. */
  if (passo.insieme && passo.prossimo) {
    const alt = esercizio(passo.prossimo.ex)?.nome || '';
    out.push({ cls: 'ss', tit: 'Superserie \u00b7 due postazioni',
      testo: `Questa e <b>${esc(alt)}</b> si fanno attaccate, senza recupero in `
        + 'mezzo: tieni libere <b>tutte e due</b> le postazioni prima di '
        + 'cominciare, o la seconda la trovi occupata a meta\' giro.' });
  }

  if (scar.length) {
    const quanti = scar.length;
    const reps = scar.every(x => x == null) ? ''
      : ' (' + scar.map(x => x == null ? '?' : x).join(' poi ') + ' ripetizioni)';
    out.push({ cls: 'st', tit: `Stripping \u00b7 ${quanti} scaric`
        + (quanti === 1 ? 'o' : 'hi'),
      testo: 'Finita la serie cali il peso e riparti subito, senza recupero'
        + reps + '. <b>Prepara adesso i carichi piu\' leggeri</b> e tienili a '
        + 'portata di mano: in mezzo non c\'e\' tempo per andarli a cercare.' });
  } else if (rp) {
    const n = typeof ripartenze === 'function' ? ripartenze(riga) : 2;
    out.push({ cls: 'rp', tit: `Rest-pause \u00d7${n}`,
      testo: `Finita la serie, 15-20 secondi fermo e riparti, per ${n} `
        + (n === 1 ? 'volta' : 'volte') + '. Il carico non cambia: resta al '
        + 'posto tuo, non serve preparare altro.' });
  } else if (riga.tecnica === 'piramidale') {
    const b = typeof bersaglioTesto === 'function' ? bersaglioTesto(riga, passo.si) : '';
    out.push({ cls: 'pi', tit: 'Piramidale \u00b7 il carico cambia',
      testo: `Questa serie chiede <b>${esc(b)}</b> ripetizioni`
        + (riga.piram?.length ? ` (l'elenco e\' ${esc(listaTesto(riga.piram))})` : '')
        + '. Il carico sale a ogni gradino: <b>metti il disco adesso</b>, non '
        + 'quando ti alzi.' });
  }
  return out;
}

/** Una parola sola per la stessa cosa, dove non c'e' spazio per la frase. */
function tecnicaCorta(sc, passo) {
  const riga = passo?.riga;
  if (!riga) return '';
  if (typeof scarichiDiRiga === 'function' && scarichiDiRiga(riga).length)
    return 'stripping';
  if (typeof usaRestPause === 'function' && usaRestPause(sc, riga)) return 'rest-pause';
  if (riga.tecnica === 'piramidale') return 'piramidale';
  return '';
}

/* ================================================ dove sei dentro la seduta
 *
 * Il recupero e' l'unico momento della seduta in cui non c'e' niente da fare
 * tranne aspettare, ed e' esattamente li' che viene la domanda: **quanto ne
 * manca?** Fino a ora la guida sapeva rispondere e non lo diceva — mostrava
 * la serie di adesso e la prossima, e per vedere il resto bisognava uscire
 * dalla guida, cioe' perdere il posto.
 *
 * L'occhio in alto a destra apre l'elenco. Tre stati e tre pesi diversi:
 * quello che hai fatto (spuntato, con i chili che hai davvero sollevato),
 * **quello di adesso in rilievo**, e quello che manca in grigio. Il recupero
 * intanto continua — e siccome l'anello sparisce dallo schermo, la barra in
 * basso torna a fare il suo mestiere e il conto resta sotto gli occhi.
 *
 * Una riga per **esercizio della scheda** e non per serie: dodici passi
 * diventano quattro righe, e "a che punto sono" e' una domanda sugli
 * esercizi. Le serie stanno dentro la riga, come `2 di 4`.
 *
 * I chili si prendono da `s.serie` con **un cursore per esercizio**, non con
 * l'indice della riga: la stessa panca puo' comparire su due righe, e
 * leggerle tutte e due dalla stessa posizione le farebbe apparire duplicate.
 * E' la stessa regola gia' pagata una volta sul modulo da scheda. Una serie
 * saltata non scrive niente nel registro, quindi il conto `fatte/totale`
 * viene dai **passi**, che sono l'unica cosa che non mente.
 */
function elencoPassi(k, sc, passi, idx, s) {
  const w = el('div', 'guida gd-el');

  const cap = el('div', 'gd-cap');
  cap.append(el('span', 'eyebrow', esc(sc.nome) + ' \u00b7 a che punto sei'));
  w.append(cap);

  /* le serie registrate, in coda per esercizio: si consumano in ordine */
  const coda = new Map();
  for (const x of (s.serie || [])) {
    if (!coda.has(x.ex)) coda.set(x.ex, []);
    coda.get(x.ex).push(x);
  }
  const preso = new Map();

  /* le righe della scheda, nell'ordine in cui i passi le incontrano: dentro
     una superserie A1 e A2 si alternano, e l'ordine dei passi e' quello vero */
  const ordine = [];
  const perRiga = new Map();
  passi.forEach((p, i) => {
    if (!perRiga.has(p.ei)) { perRiga.set(p.ei, []); ordine.push(p.ei); }
    perRiga.get(p.ei).push(i);
  });

  let fatteTot = 0, totTot = 0;
  for (const ei of ordine) {
    const ind = perRiga.get(ei);
    const p0 = passi[ind[0]];
    const riga = p0.riga;
    const exId = typeof exDiRiga === 'function' ? exDiRiga(riga, k) : riga.ex;
    const ex = esercizio(exId);
    const fatte = ind.filter(i => i < idx).length;
    const tot = ind.length;
    fatteTot += fatte; totTot += tot;
    const ora = ind.includes(idx);
    /* Quattro stati e non tre. Il quarto salta fuori dalle **superserie**:
       dentro una coppia A1/A2 si alternano, quindi mentre tocca ad A2 la riga
       di A1 ha gia' delle serie fatte e non e' ne' finita ne' da fare. Con
       tre stati finiva fra quelle "da fare", spenta al 62% — cioe' l'app
       diceva che non l'avevi cominciata mentre ci stavi dentro. */
    const cl = fatte >= tot ? 'fatto' : ora ? 'ora' : fatte ? 'corso' : 'poi';

    const r = el('div', 'gp-r ' + cl);
    const seg = el('span', 'seg');
    seg.textContent = { fatto: '\u2713', ora: '\u25b6', corso: '\u00b7' }[cl] || '';
    r.append(seg);

    /* `et` e' l'oggetto delle etichette (`A1`, `B`\u2026), non una stringa: la
       lettera sta in `.testo`, e la si mostra solo quando c'e' un gruppo —
       una "A" davanti a un esercizio da solo non distingue niente. */
    const b = el('span', 'b');
    const et = p0.et?.inGruppo ? p0.et.testo : '';
    b.innerHTML = (et ? `<span class="et">${esc(et)}</span>` : '')
      + `<span class="n">${esc(ex?.nome || exId)}</span>`
      + `<span class="q">${fatte}/${tot} serie</span>`;

    /* Sotto la riga di adesso, cosa stai per fare; sotto quelle finite, cosa
       hai sollevato davvero. Le altre non hanno niente da dire ancora. */
    if (ora) {
      const bers = typeof bersaglioTesto === 'function'
        ? bersaglioTesto(passi[idx].riga, passi[idx].si) : '';
      const tec = tecnicaCorta(sc, passi[idx]);
      b.innerHTML += `<span class="d">tocca a te \u00b7 serie ${passi[idx].si + 1}`
        + (bers ? ' \u00b7 bersaglio ' + esc(bers) : '')
        + (tec ? ` \u00b7 <b>${esc(tec)}</b>` : '') + '</span>';
    } else if (fatte) {
      const q = coda.get(exId) || [];
      const da = preso.get(exId) || 0;
      const mie = q.slice(da, da + fatte);
      preso.set(exId, da + mie.length);
      if (mie.length)
        b.innerHTML += `<span class="d mono">${mie.map(x => `${nf(x.kg, 1)}\u00d7${x.reps}`
          + (x.drop?.length ? '+' + x.drop.length : '')).join(' \u00b7 ')}</span>`;
    }
    r.append(b);
    w.append(r);
  }

  const chiusi = ordine.filter(ei => perRiga.get(ei).every(i => i < idx)).length;
  const testa = el('p', 'muted');
  testa.innerHTML = `<strong>${fatteTot} serie su ${totTot}</strong> \u00b7 `
    + (chiusi === 1 ? '1 esercizio finito' : chiusi + ' esercizi finiti')
    + ` su ${ordine.length}.`;
  cap.after(testa);

  const ch = el('button', 'btn wide pri', 'Chiudi e torna al recupero');
  ch.style.marginTop = '14px';
  /* Torna da `sheetGuidata`, non ricostruendo la schermata a mano: e' lei che
     sa se il recupero e' ancora vivo o se nel frattempo e' scaduto. */
  ch.onclick = () => sheetGuidata(k, sc.id);
  w.append(ch);
  return w;
}

function schermataRecupero(k, sc, passi, idx, s) {
  const st = recStato();
  const prossimo = passi[idx];
  const ex = esercizio(prossimo?.riga?.ex);
  const w = el('div', 'guida gd-rec');

  /* Testata a due lati: quello che stai facendo a sinistra, l'occhio a
     destra. Il recupero e' il solo momento in cui c'e' tempo per guardare
     l'elenco, ed e' anche l'unico in cui la domanda viene in mente. */
  const cap = el('div', 'gd-cap');
  cap.append(el('span', 'eyebrow', `${esc(sc.nome)} · recupero`));
  const occ = el('button', 'gd-occhio');
  occ.type = 'button';
  occ.setAttribute('aria-label', 'Vedi a che punto sei');
  if (typeof icona === 'function') occ.append(icona('occhio', { size: 19 }));
  occ.onclick = () => sheet(elencoPassi(k, sc, passi, idx, s));
  cap.append(occ);
  w.append(cap);
  const { svg, arco, C } = anelloRecupero(st);
  const box = el('div', 'gd-ring');
  box.append(svg);
  const mid = el('div', 'mid');
  mid.innerHTML = `<div class="t">0:00</div><div class="l">recupero</div>`;
  box.append(mid);
  w.append(box);

  const mmss = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  let sonato = false;
  const dipingi = () => {
    const x = recStato();
    if (!x) return;
    const r = recRestanti(x);
    const oltre = r === 0 ? recOltre(x) : 0;
    mid.querySelector('.t').textContent = oltre ? '+' + mmss(oltre) : mmss(r);
    mid.querySelector('.l').textContent = oltre ? 'oltre il recupero'
      : 'su ' + recTesto(x.sec);
    arco.setAttribute('stroke-dashoffset', String(C * (1 - r / Math.max(1, x.sec))));
    arco.setAttribute('stroke', oltre ? 'var(--alert)' : 'var(--pine)');
    box.classList.toggle('oltre', !!oltre);
    if (!r && !sonato) { sonato = true; if (typeof recBip === 'function') recBip(); }
  };
  dipingi();
  const tick = setInterval(() => {
    if (!document.body.contains(box)) { clearInterval(tick); return; }
    dipingi();
  }, 250);

  /* i due bottoni, che qui sono grandi: si toccano col dorso della mano */
  const riga = el('div', 'gd-piu');
  for (const d of [-30, 30]) {
    const b = el('button', 'btn');
    b.textContent = (d > 0 ? '+' : '−') + Math.abs(d) + '″';
    b.onclick = () => { spostaRecupero(d); sonato = recRestanti(recStato()) === 0; dipingi(); };
    riga.append(b);
  }
  w.append(riga);

  /* cosa arriva dopo: e' l'unica cosa da sapere mentre aspetti */
  if (ex) {
    const bers = bersaglioTesto(prossimo.riga, prossimo.si);
    w.append(el('div', 'gd-poi',
      `<span class="l">poi</span><span class="n">${esc(ex.nome)}</span>
       <span class="d">serie ${prossimo.si + 1} di ${serieDiRiga(prossimo.riga)}
       · bersaglio ${esc(bers)}</span>`));
    /* E cosa serve **prepararlo**. Qui e non dentro la serie: il recupero e'
       l'ultimo momento in cui c'e' ancora tempo per liberare una panca o
       tirare fuori i dischi leggeri. */
    for (const p of preparaPasso(sc, prossimo, k))
      w.append(el('div', 'gd-tec gd-prep ' + p.cls,
        `<strong>${p.tit}</strong> — ${p.testo}`));
  }

  const vai = el('button', 'btn wide pri gd-ok', 'Recupero finito, vai');
  vai.onclick = () => {
    chiudiRecupero(k, s);
    sheetGuidata(k, sc.id);
  };
  w.append(vai);

  const esci = el('button', 'btn wide', 'Metti in pausa e chiudi');
  esci.style.marginTop = '8px';
  esci.onclick = () => { closeSheet(); route();
    toast('Il recupero continua nella barra in basso'); };
  w.append(esci);

  w.append(el('p', 'note',
    'Il tempo che passa qui viene registrato sulla serie appena fatta: e\' il '
    + 'recupero vero, non quello previsto, ed e\' quello che dice se una seduta '
    + 'e\' stata densa o lunga.'));
  return w;
}

/**
 * Chiude il recupero e ne scrive la durata VERA sulla serie appena fatta.
 *
 * Non su quella che sta per arrivare: il recupero appartiene alla serie che
 * lo ha reso necessario. Sopra l'ora non si registra niente — quello non e'
 * un recupero, e' il telefono lasciato aperto sul tavolo.
 */
function chiudiRecupero(k, s) {
  const st = recStato();
  if (st) {
    const vero = Math.round((Date.now() - st.t0) / 1000);
    const ultima = s.serie[s.serie.length - 1];
    if (ultima && vero > 0 && vero < 3600) ultima.rec_s = vero;
  }
  if (s.guida) delete s.guida.attesa;
  fermaRecupero();
  save();
}

/**
 * Sali o resti?
 *
 * `prossimoPasso()` la risposta ce l'aveva gia' — e' la doppia progressione,
 * il motore che dice di caricare solo quando **tutte** le serie toccano il
 * tetto del range con RIR <= 2. Ma nella guida usciva come una riga grigia in
 * mezzo alle altre, e per giunta un periodo intero da leggere sotto un
 * bilanciere.
 *
 * Qui diventa quello che e': **una decisione, tre parole e un numero**. Sopra
 * il verdetto, sotto il perche' — cioe' cosa hai fatto l'ultima volta, che e'
 * l'unica cosa che permette di non fidarsi ciecamente.
 *
 * Sta **solo sulla prima serie** dell'esercizio, ed e' voluto: la decisione
 * sul carico si prende li'. Dalla seconda in poi il campo arriva gia' pieno
 * con quello che hai appena sollevato, e ripetere "sali a 62,5" mentre sei a
 * 60 e a meta' esercizio sarebbe un consiglio fuori tempo.
 */
function cartaCarico(riga, k) {
  // la progressione e' quella dell'esercizio che fai OGGI: se hai sostituito
  // la panca con le parallele, il "sali a 62,5" della panca non c'entra
  const exId = typeof exDiRiga === 'function' ? exDiRiga(riga, k) : riga.ex;
  const pp = prossimoPasso(exId);
  if (!pp) return null;                  // mai fatto: non c'e' niente da dire
  const ex = esercizio(exId);
  const prec = ultimoUso(exId, k);

  const stile = { carico: 'su', attesa: 'tieni', ripetizioni: 'tieni' }[pp.tipo];
  const cap = pp.tipo === 'carico'
    ? `Sali a ${nf(pp.kg, 1)} kg`
    : `Resta a ${nf(pp.kg, 1)} kg`;
  const perche = pp.tipo === 'carico'
    ? `hai chiuso tutte le serie in cima al range`
    : pp.tipo === 'attesa'
      ? 'sei in cima al range ma con RIR alto: stessi chili, piu\' vicino al cedimento'
      : `porta la serie piu\' bassa a ${pp.reps} ripetizioni`;

  /* Quando la carta dice "sali a 62,5" e il campo sotto e' precompilato con
     60 ci sono due centimetri di contraddizione, e ha ragione il campo: quel
     numero e' il peso che avevi sul bilanciere, non un consiglio. Invece di
     far vincere uno dei due, la carta diventa **toccabile**: un tocco e il
     nuovo carico e' nel campo. Cosi' il campo continua a non mentire da solo
     e il consiglio si applica senza scrivere a mano. */
  const sale = pp.tipo === 'carico';
  const c = el(sale ? 'button' : 'div', 'gd-prog-c ' + stile);
  const delta = sale && pp.da != null
    ? `<span class="d">+${nf(pp.kg - pp.da, 1)}</span>` : '';
  c.innerHTML = `<div class="r"><span class="t">${esc(cap)}</span>${delta}</div>
    <div class="p">${esc(perche)}</div>`
    + (prec ? `<div class="u mono">l'ultima volta ${nf(
        Math.max(...prec.serie.map(x => +x.kg || 0)), 1)} kg${
        typeof x2 === 'function' ? x2(ex) : ''} · ${
        prec.serie.map(x => x.reps).join(', ')} rip</div>` : '')
    + (sale ? '<div class="go mono">tocca per metterlo nel campo</div>' : '');
  if (sale) c.onclick = () => {
    const campo = $('#gd-kg');
    if (!campo) return;                     // la carta puo' sopravvivere al foglio
    campo.value = nf(pp.kg, 1).replace('.', ',');
    c.classList.add('fatto');
    c.querySelector('.go').textContent = 'messo';
    if (typeof pulsa === 'function') pulsa(campo, { scala: 1.06, dur: 260 });
  };
  return c;
}

/**
 * L'esercizio di oggi, che puo' non essere quello della scheda.
 *
 * Il rack occupato, la macchina rotta, una spalla che oggi non ne vuole
 * sapere: succede di continuo, e l'unica strada era abbandonare la guida e
 * registrare a mano. La scheda pero' **non si tocca** — vale anche domani — e
 * questa sostituzione dura quanto la seduta: sta in `s.guida.sost`, sparisce
 * con lei, e le serie che scrivi portano gia' l'esercizio nuovo, che e' il
 * dato vero.
 */
function exDiRiga(riga, k) {
  const alt = P().sessioni[k]?.guida?.sost?.[riga.ex];
  return alt && esercizio(alt) ? alt : riga.ex;
}

/**
 * Il foglio: con cosa lo sostituisci, per oggi.
 *
 * L'elenco e' lo stesso del modulo da scheda (`sheetScegliRicambio`), e non e'
 * un caso: e' la stessa domanda fatta in due momenti diversi della stessa
 * seduta, e due elenchi ordinati con criteri diversi darebbero due consigli
 * diversi sullo stesso attrezzo occupato. Qui cambia solo dove finisce la
 * risposta — in `s.guida.sost`, che vive quanto la guida.
 */
function sheetCambiaEsercizio(k, schedaId, exOrig, torna) {
  sheetScegliRicambio(exOrig, nuovo => {
    const s2 = P().sessioni[k];
    if (!s2?.guida) { toast('La guida non e\' attiva'); return; }
    s2.guida.sost ||= {};
    s2.guida.sost[exOrig] = nuovo;
    save();
    toast(esercizio(nuovo)?.nome + ' al posto di ' + (esercizio(exOrig)?.nome || ''));
    if (torna) torna(); else { closeSheet(); route(); }
  }, torna);
}

/**
 * Avanza l'indice della guida **senza buttare via il resto**.
 *
 * `s.guida = { scheda, i }` riscriveva l'oggetto a ogni serie completata o
 * saltata, e con lui sparivano la sostituzione dell'esercizio e l'ordine di
 * oggi: una panca sostituita alla prima serie tornava a essere la panca alla
 * seconda, in silenzio. Qui si muove l'indice e basta.
 */
function avanzaGuida(s, schedaId, i) {
  s.guida ||= { scheda: schedaId, i: 0 };
  s.guida.scheda = schedaId;
  s.guida.i = Math.max(0, i);
  // l'attesa appartiene al passo che l'ha fatta partire, non al prossimo
  delete s.guida.attesa;
}

/**
 * "Non posso farlo": le due risposte, in ordine di quanto costano.
 *
 * La prima non tocca niente — **fai prima un altro esercizio di oggi**, e
 * quello occupato lo riprendi dopo: il programma resta quello che e' e non
 * c'e' nessun dato da spiegare piu' avanti. La seconda cambia l'esercizio, e
 * quindi cambia lo storico dei carichi: sta sotto perche' e' la piu' cara
 * delle due, non perche' sia sbagliata.
 */
function sheetNonPosso(k, sc, passi, idx) {
  const passo = passi[idx], riga = passo.riga;
  const exId = exDiRiga(riga, k);
  const sostituito = exId !== riga.ex;
  const torna = () => sheetGuidata(k, sc.id);

  const w = el('div');
  w.append(el('div', 'eyebrow', 'Solo per questa seduta'));
  w.append(el('h2', 'sec', esc(esercizio(exId)?.nome || riga.ex)));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted',
    'Il rack occupato, la macchina rotta, una spalla che oggi non ne vuole '
    + 'sapere. La scheda non cambia in nessuno dei due casi: vale domani '
    + 'com\'e\' scritta.'));

  /* --- 1. un altro esercizio di oggi, e questo si riprende dopo --- */
  const iniziati = new Set(passi.slice(0, idx).map(p => p.gr));
  const dopo = [];
  for (const p of passi.slice(idx))
    if (p.gr !== passo.gr && !dopo.includes(p.gr)) dopo.push(p.gr);
  const spostabili = dopo.filter(g => !iniziati.has(g));
  const qui = !iniziati.has(passo.gr);

  if (spostabili.length && qui) {
    w.append(el('div', 'eyebrow', 'Fai prima un altro esercizio di oggi'));
    for (const gid of spostabili) {
      const righe = passi.filter(p => p.gr === gid);
      const nomi = [...new Set(righe.map(p => esercizio(exDiRiga(p.riga, k))?.nome || p.riga.ex))];
      const b = el('button', 'prod');
      b.innerHTML = `<div class="grow"><div class="nm">${esc(nomi.join(' + '))}</div>
        <div class="mt">${esc(righe[0].et?.gruppo || '')} \u00b7 ${righe.length} ${
          righe.length === 1 ? 'serie' : 'serie'}</div></div>
        <div class="kc">fai questo &rsaquo;</div>`;
      b.onclick = () => {
        if (!spostaGruppoQui(k, sc, gid)) { toast('Questo non si puo\' spostare'); return; }
        toast(nomi[0] + ' adesso \u00b7 ' + (esercizio(exId)?.nome || '') + ' dopo');
        torna();
      };
      w.append(b);
    }
    w.append(el('p', 'hint',
      'L\'ordine vale solo per oggi, e quello che salti lo trovi subito dopo. '
      + 'Il conto dei passi e le serie gia\' registrate non si muovono.'));
  } else if (spostabili.length) {
    /* Il limite, detto invece che nascosto: i passi prima di questo sono il
       registro di com'e' andata, e spostare un gruppo gia' cominciato
       vorrebbe dire spezzarlo a meta'. */
    w.append(el('p', 'hint',
      'Questo esercizio l\'hai gia\' cominciato, quindi l\'ordine non si tocca '
      + 'piu\': le serie gia\' registrate devono restare dove sono. Puoi saltare '
      + 'la serie, oppure sostituirlo qui sotto.'));
  }

  /* --- 2. sostituiscilo, e da li' in poi lo storico e' di un altro --- */
  const eb = el('div', 'eyebrow', spostabili.length && qui ? 'Oppure' : 'Cosa puoi fare');
  eb.style.marginTop = '16px';
  w.append(eb);
  const nav = (ic, t, d, fn) => {
    const b = el('button', 'nav-r');
    b.innerHTML = '<span class="ic"></span>'
      + `<span class="body"><span class="t">${esc(t)}</span>`
      + `<span class="d">${esc(d)}</span></span><span class="go">\u203a</span>`;
    if (typeof icona === 'function') b.querySelector('.ic').append(icona(ic, { size: 19 }));
    b.onclick = fn;
    w.append(b);
  };
  nav('manubrio', 'Sostituisci l\'esercizio',
    'Un altro che allena la stessa cosa, solo per oggi.',
    () => sheetCambiaEsercizio(k, sc.id, riga.ex, torna));

  if (sostituito) {
    const rim = el('button', 'btn wide');
    rim.style.marginTop = '10px';
    rim.textContent = 'Rimetti ' + (esercizio(riga.ex)?.nome || 'quello della scheda');
    rim.onclick = () => {
      const g2 = P().sessioni[k]?.guida;
      if (g2?.sost) { delete g2.sost[riga.ex]; save(); }
      torna();
    };
    w.append(rim);
  }

  const ind = el('button', 'btn wide');
  ind.style.marginTop = '8px';
  ind.textContent = 'Lascia com\'e\'';
  ind.onclick = torna;
  w.append(ind);
  sheet(w);
}

/* ------------------------------------------------------------- la schermata */
function sheetGuidata(k, schedaId) {
  const p = P(), sc = scheda(schedaId);
  if (!sc) return sheetSceltaModo(k);
  p.sessioni[k] ||= { nome: '', serie: [] };
  if (typeof timbraPrevisto === 'function') timbraPrevisto(k);
  const s = p.sessioni[k];

  // una seduta gia' cominciata con un'altra scheda non si sovrascrive di
  // nascosto: sono serie vere, e chi le ha fatte deve poter dire di no
  if (s.serie.length && s.scheda && s.scheda !== sc.id) {
    if (!confirm(`Oggi hai gia' registrato ${s.serie.length} serie con "${
      s.nome || 'un\'altra scheda'}". Ricominciare con "${sc.nome}" le sostituisce.`))
      return sheetSceltaModo(k);
    s.serie = [];
  }
  if (!s.guida || s.guida.scheda !== sc.id) {
    s.scheda = sc.id; s.nome = sc.nome;
    // chi ha gia' scritto delle serie a mano oggi non deve riscriverle: la
    // guida scrive un record per passo, quindi quante ne ha gia' e' anche a
    // che punto e'. E' una stima, ma l'alternativa e' ricominciare da capo
    s.guida = { scheda: sc.id, i: Math.min(s.serie.length, passiScheda(sc).length) };
    save();
  }
  /* I passi vanno letti **nell'ordine di oggi**: e' la guida a tenerlo, e la
     scheda resta quella che e'. */
  const passi = passiScheda(sc, s.guida.ordine);
  const idx = passoCorrente(k, sc);

  /* Se c'e' un recupero in corso, la schermata e' quella: la serie dopo si
     compila quando si va a farla, non mentre si aspetta. */
  if (s.guida?.attesa && recStato() && idx < passi.length)
    return sheet(schermataRecupero(k, sc, passi, idx, s));
  // un recupero segnato ma senza piu' stato (ricaricato, o chiuso a mano):
  // la giornata riprende dalla serie, non resta appesa
  if (s.guida?.attesa) { delete s.guida.attesa; save(); }

  const w = el('div', 'guida');

  /* --- finita --- */
  if (idx >= passi.length) {
    // il recupero dell'ultima serie non serve piu' a niente: non c'e' una
    // serie dopo da aspettare, e una barra che conta sulla schermata di fine
    // chiede di stare fermi per un lavoro che non arrivera'
    fermaRecupero();
    w.append(el('div', 'eyebrow', esc(sc.nome)));
    w.append(el('h2', 'sec', 'Seduta finita'));
    w.lastChild.style.marginTop = '0';
    w.append(el('p', 'muted',
      `${s.serie.length} ${s.serie.length === 1 ? 'serie registrata' : 'serie registrate'}. `
      + 'Sono gia\' salvate: non c\'e\' niente da confermare.'));
    w.append(riepilogoGuida(k));
    const fine = el('button', 'btn wide pri', 'Chiudi');
    fine.onclick = () => {
      delete s.guida; save(); fermaRecupero(); closeSheet(); route();
      toast(`${s.serie.length} serie registrate`);
    };
    w.append(fine);
    const rif = el('button', 'btn wide', 'Correggi qualcosa a mano');
    rif.style.marginTop = '8px';
    rif.onclick = () => { delete s.guida; save(); sheetDaScheda(k, sc.id); };
    w.append(rif);
    return sheet(w);
  }

  const passo = passi[idx];
  const riga = passo.riga;
  // l'esercizio di oggi, che puo' essere quello sostituito al volo
  const exId = exDiRiga(riga, k);
  const ex = esercizio(exId);
  const sostituito = exId !== riga.ex;
  const scar = scarichiDiRiga(riga);
  const rp = usaRestPause(sc, riga);
  const bers = bersaglioTesto(riga, passo.si);
  const kgProp = caricoProposto(riga, k, passo.si);

  /* --- dove sei --- */
  w.append(el('div', 'eyebrow', `${esc(sc.nome)} · passo ${idx + 1} di ${passi.length}`));
  const barra = el('div', 'gd-prog');
  barra.append(el('i', null, ''));
  barra.firstChild.style.width = (100 * idx / passi.length).toFixed(1) + '%';
  w.append(barra);

  w.append(el('h2', 'sec', esc(ex.nome)));
  w.lastChild.style.marginTop = '6px';
  if (sostituito) w.append(el('div', 'hint',
    `Al posto di <strong>${esc(esercizio(riga.ex)?.nome || riga.ex)}</strong>, `
    + 'solo per oggi. La scheda non e\' cambiata.'));

  const sotto = [`<span class="sk-g">${esc(passo.et.testo)}</span>`,
    `serie <b>${passo.si + 1}</b> di ${serieDiRiga(riga)}${
      typeof x2 === 'function' ? x2(ex) : ''}`,
    `bersaglio <b>${esc(bers)}</b> ${+bers === 1 ? 'ripetizione' : 'ripetizioni'}`];
  if (kgProp != null) {
    const fc = fonteCarico(riga, k);
    sotto.push(`${nf(kgProp, 1)} kg ${fc === 'oggi' ? 'la serie prima'
      : fc === 'ultima' ? "l'ultima volta" : 'da scheda'}`);
  }
  // quanto durera' il recupero si sa prima di cominciare la serie, non dopo:
  // e' meta' della decisione su come farla
  if (passo.recupero && idx + 1 < passi.length)
    sotto.push(`recupero <b>${recTesto(recupeoConsigliato(ex, riga, sc))}</b>`);
  w.append(el('div', 'read', sotto.map(x => `<span>${x}</span>`).join('')));

  const av = typeof avvisoAcciacco === 'function' ? avvisoAcciacco(exId, k) : null;
  if (av) w.append(av);

  /* --- cosa chiede questa serie --- */
  if (riga.tecnica === 'stripping')
    w.append(el('div', 'gd-tec',
      `<strong>Stripping</strong> — arrivi a ${esc(bers)}, poi cali subito il peso `
      + `e continui: ${scar.map(x => x == null ? 'uno scarico'
          : x + ' ripetizioni').join(', poi ')}. Senza recupero in mezzo.`));
  else if (riga.tecnica === 'piramidale')
    w.append(el('div', 'gd-tec',
      `<strong>Piramidale</strong> — questa serie chiede <b>${esc(bers)}</b> ripetizioni`
      + (riga.piram?.length ? ` (l'elenco e' ${esc(listaTesto(riga.piram))})` : '')
      + '. Il carico sale a ogni serie: mettine un po\' piu\' della volta prima.'));
  else if (rp)
    w.append(el('div', 'gd-tec',
      `<strong>Rest-pause ×${ripartenze(riga)}</strong> — finita la serie, 15-20 `
      + 'secondi di pausa e riprendi, per '
      + `${ripartenze(riga)} ${ripartenze(riga) === 1 ? 'volta' : 'volte'}. `
      + 'Scrivi il <b>totale</b> delle ripetizioni, ripartenze comprese.'));
  if (passo.insieme && passo.prossimo)
    w.append(el('div', 'gd-tec ss',
      `<strong>Superserie</strong> — appena finita questa vai subito su `
      + `<b>${esc(esercizio(passo.prossimo.ex)?.nome || '')}</b>, senza recupero.`));
  if (passo.si === 0) {
    const cc = cartaCarico(riga, k);
    if (cc) w.append(cc);
  }

  /* --- i tre numeri ---
     Il kg arriva gia' scritto perche' e' quello che hai messo sul bilanciere e
     quasi sempre e' lo stesso della volta prima. Le ripetizioni no: quelle
     sono l'unica cosa che la serie ti ha detto, e il bersaglio sta nel
     segnaposto proprio perche' non venga scambiato per una risposta. Un
     campo prevompilato col bersaglio registrerebbe quello che DOVEVI fare. */
  const g = el('div', 'gd-in');
  g.innerHTML = `<div class="field"><label>kg${
      typeof x2 === 'function' ? x2(ex) : ''}</label>
      <input type="text" inputmode="decimal" id="gd-kg" value="${kgProp ?? ''}"></div>
    <div class="field"><label>rip fatte</label>
      <input type="text" inputmode="numeric" id="gd-rp" placeholder="${esc(bers)}"></div>
    <div class="field"><label>RIR</label>
      <input type="text" inputmode="numeric" id="gd-rr" value="2"></div>`;
  w.append(g);

  /* Le ripetizioni si toccano, non si scrivono: aprire la tastiera con le mani
     sudate per un numero fra 5 e 15 e' il modo piu' lento di dire "otto". Le
     pastiglie stanno intorno al bersaglio, che e' dove finiscono quasi tutte
     le serie; il campo resta li' per i casi fuori scala. */
  const centro = parseNum(bers) || riga.reps || 8;
  const vicini = [];
  for (let n = Math.max(1, centro - 3); n <= centro + 3; n++) vicini.push(n);
  const chip = el('div', 'seg chips gd-rip');
  const segna = n => {
    $('#gd-rp').value = n;
    [...chip.children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n));
  };
  for (const n of vicini) {
    const b = el('button', null, String(n));
    b.dataset.n = n;
    b.onclick = () => segna(n);
    chip.append(b);
  }
  w.append(chip);

  /* Col bilanciere le ripetizioni le puo' contare il telefono. Riempie il
     campo e tiene la misura da parte: la serie la si conferma comunque. */
  let misura = null;
  if (typeof bilAdatto === 'function' && bilAdatto(ex)) {
    const bv = bilBottone('Contale dal video',
      () => ({ ex: exId, kg: parseNum($('#gd-kg').value) }),
      m => {
        segna(m.reps); misura = m.bar;
        const C = bilCalo(m.bar);
        bv.querySelector('span').textContent = C
          ? `Misurata: ${nf(C.best, 2)} m/s la piu\u0300 rapida` : 'Misurata dal video';
      });
    w.append(bv);
  }
  w.append(el('div', 'hint',
    'Quante ne hai fatte davvero, non quante ne chiedeva la scheda: e\' da '
    + 'quel numero che escono il massimale stimato e la progressione.'));

  /* **Quanti scarichi li decidi mentre li fai.**
     Le caselle erano esattamente quante ne dichiarava la scheda, e uno
     stripping non funziona cosi': quante volte scarichi dipende da come ti
     senti quel giorno e da quanto ti resta nel serbatoio. Chi ne faceva tre su
     una riga che ne prevedeva due non aveva dove scrivere il terzo, e quel
     lavoro spariva dal volume.
     La scheda resta il bersaglio — i segnaposto dicono ancora quello che
     chiedeva — ma le caselle si aggiungono. */
  const drops = [];
  if (scar.length) {
    const cd = el('div', 'gd-drop');
    cd.append(el('div', 'lab', 'Scarichi'));
    const campi = el('div');
    cd.append(campi);
    let n = 0;
    const aggiungi = (bersaglio) => {
      const i2 = n++;
      const f = el('div', 'gd-in due');
      f.innerHTML = `<div class="field"><label>kg</label>
          <input type="text" inputmode="decimal" id="gd-dk-${i2}"></div>
        <div class="field"><label>rip</label>
          <input type="text" inputmode="numeric" id="gd-dr-${i2}"
            placeholder="${bersaglio ?? ''}"></div>`;
      campi.append(f);
      drops.push(i2);
      return f;
    };
    scar.forEach(r2 => aggiungi(r2));
    const piu = el('button', 'btn wide', '+ un altro scarico');
    piu.style.marginTop = '4px';
    piu.onclick = () => { const f = aggiungi(null); f.querySelector('input').focus(); };
    cd.append(piu);
    cd.append(el('div', 'hint',
      'Lascia vuoto quello che non hai fatto, e aggiungine se ne fai piu\' di '
      + 'quanti ne chiedeva la scheda. Ogni scarico conta mezza serie nel '
      + 'volume: e\' lavoro vero, ma piu\' corto.'));
    w.append(cd);
  }

  if (rp) {
    const b20 = el('button', 'btn wide', 'Pausa di 20 secondi');
    b20.style.marginTop = '4px';
    b20.onclick = () => avviaRecupero(20, 'rest-pause · ' + ex.nome);
    w.append(b20);
  }

  /* --- il bottone che fa tutto --- */
  const fatto = el('button', 'btn wide pri gd-ok');
  fatto.textContent = passo.recupero ? 'Serie completata' : 'Fatta — vai al prossimo';
  fatto.onclick = () => {
    /* Senza ripetizioni non si registra. Prima il bersaglio faceva da
       ripiego, e questo significava scrivere nel registro quello che la
       scheda chiedeva invece di quello che e' successo — proprio il numero da
       cui escono massimale stimato, doppia progressione e verdetto sulla
       scheda. Se la serie non l'hai fatta c'e' "Salta questa serie". */
    const reps = parseNum($('#gd-rp').value);
    if (!(reps > 0)) {
      toast('Quante ripetizioni hai fatto?');
      $('#gd-rp').focus();
      return;
    }
    const rec = { ex: exId,
      kg: parseNum($('#gd-kg').value) ?? 0,
      reps,
      rir: parseNum($('#gd-rr').value) ?? 2 };
    if (riga.tecnica && riga.tecnica !== 'normale') rec.tecnica = riga.tecnica;
    else if (rp) rec.tecnica = 'rest-pause';
    if (riga.superserie) rec.superserie = true;
    const dr = [];
    for (const i2 of drops) {
      const kg = parseNum(($('#gd-dk-' + i2) || {}).value);
      const rr = parseNum(($('#gd-dr-' + i2) || {}).value) ?? scar[i2];
      if (kg != null && rr > 0) dr.push({ kg, reps: rr });
    }
    if (dr.length) rec.drop = dr;
    if (misura) rec.bar = misura;
    s.serie.push(rec);
    /* **Si avanza, non si riscrive.** Qui c'era `s.guida = { scheda, i }`, che
       buttava via tutto il resto dello stato della guida: la sostituzione
       dell'esercizio durava una serie sola, e la seconda tornava a quello
       della scheda senza dire niente. Adesso si muove l'indice e basta. */
    avanzaGuida(s, sc.id, idx + 1);
    s.scheda = sc.id; s.nome = sc.nome;
    scordaFatica();
    save();
    /* Dentro una superserie il recupero non c'e': si va di la' e basta.
       E dopo l'ultima serie della seduta nemmeno: non c'e' niente da
       recuperare, e una barra che conta sulla schermata "seduta finita"
       chiede di aspettare per una serie che non esiste. */
    if (passo.recupero && idx + 1 < passi.length) {
      const sec = recupeoConsigliato(ex, riga, sc);
      avviaRecupero(sec, ex.nome, true);
      s.guida.attesa = 1;
      save();
    }
    sheetGuidata(k, sc.id);
  };
  w.append(fatto);

  /* Il rack occupato, la macchina rotta, una spalla che oggi non ne vuole
     sapere. Le risposte sono due — fare prima un altro esercizio di oggi,
     oppure sostituirlo — e stanno tutte e due dietro questo bottone: sulla
     carta della serie sarebbero due eccezioni in piu' da leggere ogni volta. */
  const camb = el('button', 'btn', 'Non posso farlo');
  camb.onclick = () => sheetNonPosso(k, sc, passi, idx);

  const salta = el('button', 'btn', 'Salta la serie');
  salta.onclick = () => {
    avanzaGuida(s, sc.id, idx + 1);
    save(); sheetGuidata(k, sc.id);
  };

  /* Due righe da due invece di cinque bottoni larghi uguali: con cinque
     nessuno e' piu' secondario, e quello che si tocca dieci volte per seduta
     finiva in mezzo alle eccezioni. Sopra il primario, qui le eccezioni, e
     sotto — piu' piccole — le due che non appartengono alla serie. */
  const az = el('div', 'gd-azioni');
  az.append(salta, camb);
  w.append(az);

  const az2 = el('div', 'gd-azioni min');
  if (idx > 0) {
    const ind = el('button', 'btn', '\u2039 Serie prima');
    ind.onclick = () => {
      // tornare indietro toglie l'ultima serie scritta: e' l'unico modo per
      // correggere un numero sbagliato senza uscire dalla guida
      if (s.serie.length) s.serie.pop();
      avanzaGuida(s, sc.id, idx - 1);
      scordaFatica();
      save(); fermaRecupero(); sheetGuidata(k, sc.id);
    };
    az2.append(ind);
  }
  const esci = el('button', 'btn', 'Pausa e chiudi');
  esci.onclick = () => { closeSheet(); route();
    toast('Le serie fatte sono salvate: riaprendo la scheda riprendi da qui'); };
  az2.append(esci);
  if (az2.children.length === 1) az2.classList.add('uno');
  w.append(az2);

  if (s.serie.length) w.append(riepilogoGuida(k));
  w.append(el('p', 'hint', RIR_SPIEGA));
  sheet(w);
}

/** Quello che hai gia' messo dentro, cosi' non serve fidarsi. */
function riepilogoGuida(k) {
  const s = P().sessioni[k];
  const c = el('div', 'gd-fatte');
  c.append(el('div', 'lab', `Fatte finora (${s.serie.length})`));
  const perEx = new Map();
  for (const x of s.serie) {
    const n = esercizio(x.ex)?.nome || x.ex;
    if (!perEx.has(n)) perEx.set(n, []);
    perEx.get(n).push(x);
  }
  for (const [nome, lista] of perEx) {
    const r = el('div', 'r');
    r.innerHTML = `<span class="n">${esc(nome)}</span>
      <span class="v">${lista.map(x => `${nf(x.kg, 1)}×${x.reps}${
        x.drop?.length ? '+' + x.drop.length : ''}`).join(' · ')}</span>`;
    c.append(r);
  }
  return c;
}


/* ===================================================== il resoconto di una seduta
 *
 * Non un voto: i numeri di quella giornata messi accanto a quelli che l'app
 * ha gia'. E' un motore che non ne inventa nessuno di suo — chiede a quelli
 * che ci sono, che e' il motivo per cui i conti tornano con la mappa
 * muscolare, con i progressi e col resoconto in PDF:
 *
 *   serieEquivalenti / tonnellaggioSerie  quanto vale una serie, scarichi compresi
 *   volumeMuscoli                         dove e' finito il lavoro
 *   e1rm / e1rmPerSeduta                  se qualcosa non era mai stato fatto
 *   formaFatica                           su che gambe ci sei arrivato
 *   prossimoPasso                         cosa chiede la prossima volta
 *
 * Il confronto e' con le **sedute confrontabili**: quelle fatte con la stessa
 * scheda se ce n'e' una, tutte le altre altrimenti. Confrontare una giornata
 * di gambe con la media di tutto direbbe soltanto che le gambe pesano piu'
 * delle braccia.
 */
function resocontoSeduta(k) {
  const s = P().sessioni[k];
  if (!s || !(s.serie || []).length) return null;
  const serie = s.serie;

  const nSerie = serie.reduce((a, x) => a + serieEquivalenti(x), 0);
  const tonn = serie.reduce((a, x) => a + tonnellaggioSerie(x), 0);
  const reps = serie.reduce((a, x) => a + ripetizioniSerie(x), 0);
  const conRir = serie.filter(x => x.rir != null);
  const rir = conRir.length ? conRir.reduce((a, x) => a + (+x.rir || 0), 0) / conRir.length : null;
  const scarichi = serie.reduce((a, x) => a + (x.drop?.length || 0), 0);

  /* per esercizio, nell'ordine in cui li hai fatti */
  const ordine = [];
  const perEx = new Map();
  for (const x of serie) {
    if (!perEx.has(x.ex)) { perEx.set(x.ex, { ex: x.ex, n: 0, tonn: 0, top: 0 }); ordine.push(x.ex); }
    const v = perEx.get(x.ex);
    v.n += serieEquivalenti(x);
    v.tonn += tonnellaggioSerie(x);
    v.top = Math.max(v.top, e1rm(x.kg, x.reps, x.rir));
  }
  const esercizi = ordine.map(id => ({ ...perEx.get(id),
    nome: esercizio(id)?.nome || id }));

  /* dove e' finito il lavoro: gli stessi numeri della mappa muscolare */
  const vol = typeof volumeMuscoli === 'function' ? volumeMuscoli([k]) : {};
  const muscoli_ = Object.entries(vol)
    .filter(([, v]) => v.serie > 0.4)
    .map(([id, v]) => ({ id, nome: muscolo(id)?.nome || id, serie: v.serie }))
    .sort((a, b) => b.serie - a.serie);

  /* quanto e' durata: i recuperi veri dove ci sono, piu' il tempo sotto il
     carico. Se i recuperi registrati sono meno di meta' non si scrive niente:
     una durata stimata su tre serie di dieci non e' una durata */
  const conRec = serie.filter(x => x.rec_s > 0);
  const durata = conRec.length >= Math.ceil(serie.length / 2)
    ? Math.round((conRec.reduce((a, x) => a + x.rec_s, 0) + reps * 3) / 60)
    : null;
  const recMedio = conRec.length
    ? Math.round(conRec.reduce((a, x) => a + x.rec_s, 0) / conRec.length) : null;

  /* le sedute confrontabili, prima di questa */
  const tutte = Object.keys(P().sessioni)
    .filter(x => x < k && (P().sessioni[x]?.serie || []).length);
  const stessaScheda = s.scheda
    ? tutte.filter(x => P().sessioni[x].scheda === s.scheda) : [];
  const base = (stessaScheda.length >= 2 ? stessaScheda : tutte).sort().reverse().slice(0, 6);
  const conf = base.length ? {
    n: base.length,
    // la frase deve reggere sia dopo "sopra" sia dopo "il confronto e' con"
    quali: stessaScheda.length >= 2
      ? 'la media di questa scheda' : 'la media delle ultime sedute',
    tonn: base.reduce((a, x) => a + P().sessioni[x].serie
      .reduce((b, y) => b + tonnellaggioSerie(y), 0), 0) / base.length,
    serie: base.reduce((a, x) => a + P().sessioni[x].serie
      .reduce((b, y) => b + serieEquivalenti(y), 0), 0) / base.length
  } : null;
  const scarto = conf && conf.tonn > 0 ? (tonn - conf.tonn) / conf.tonn * 100 : null;

  /* record stimati: un massimale che prima non c'era mai stato */
  const record = [];
  for (const e of esercizi) {
    if (!(e.top > 0)) continue;
    const storia = (typeof e1rmPerSeduta === 'function' ? e1rmPerSeduta(e.ex) : [])
      .filter(x => x.k < k);
    if (storia.length < 2) continue;          // con un punto solo non e' un record
    const prima = Math.max(...storia.map(x => x.v));
    if (e.top > prima * 1.005)
      record.push({ nome: e.nome, ora: e.top, prima, su: (e.top - prima) / prima * 100 });
  }

  /* su che gambe ci sei arrivato: la prontezza del muscolo piu' colpito,
     letta il giorno PRIMA — dopo la seduta la fatica e' quella della seduta */
  /* Il metro e' lo stesso di tutta la sezione: la fatica di quel giorno
     divisa quella che quel muscolo porta di solito. Una soglia fissa sul
     rapporto di Banister non direbbe niente — con tau 42 contro 7 sta sempre
     bassa — e due schermate con metri diversi direbbero due cose diverse
     dello stesso muscolo lo stesso giorno. */
  let prontezza = null;
  if (muscoli_.length && typeof caricoRelativo === 'function') {
    const rl = caricoRelativo(muscoli_[0].id, addDays(k, -1));
    if (rl?.dati)
      prontezza = { mus: muscoli_[0].nome, pronto: rl.rel < 1.25, rel: rl.rel };
  }

  /* il titolo: un fatto, non un voto */
  let titolo, perche;
  if (record.length) {
    titolo = record.length === 1 ? 'Un massimale stimato mai visto prima'
      : `${record.length} massimali stimati mai visti prima`;
    perche = 'Epley sulle ripetizioni piu' + '’ il RIR: e’ una stima, non una prova di forza.';
  } else if (scarto != null && scarto >= 12) {
    titolo = 'Piu’ lavoro del solito';
    perche = `${nf(Math.abs(scarto))}% di tonnellaggio sopra ${conf.quali}.`;
  } else if (scarto != null && scarto <= -20) {
    titolo = 'Piu’ leggera del solito';
    perche = `${nf(Math.abs(scarto))}% di tonnellaggio sotto ${conf.quali}. `
      + 'Non e’ un problema: una scarica serve, e la scheda non e’ un obbligo.';
  } else if (conf) {
    titolo = 'In linea con le ultime';
    perche = `Tonnellaggio a ${scarto >= 0 ? '+' : ''}${nf(scarto)}% su ${conf.quali}.`;
  } else {
    titolo = 'La prima con cui confrontare le prossime';
    perche = 'Da qui in poi questa seduta diventa il metro delle altre.';
  }

  return { k, s, serie, nSerie, tonn, reps, rir, scarichi, esercizi, muscoli: muscoli_,
           durata, recMedio, conf, scarto, record, prontezza, titolo, perche };
}

/**
 * La carta del resoconto. Corta di proposito: un titolo, quattro numeri e
 * due righe. Il dettaglio sta gia' in mappa muscolare, progressi e volume, e
 * ripeterlo qui vorrebbe dire mantenere due versioni degli stessi conti.
 */
function cardResoconto(r) {
  const c = el('div', 'card res');
  c.append(el('div', 'eyebrow', `${esc(r.k)}${r.s.nome ? ' · ' + esc(r.s.nome) : ''}`));
  c.append(el('h2', 'sec', esc(r.titolo)));
  c.lastChild.style.marginTop = '2px';
  c.append(el('p', 'muted', esc(r.perche)));

  const g = el('div', 'res-n');
  const cella = (v, l) => `<div><div class="v">${v}</div><div class="l">${l}</div></div>`;
  g.innerHTML = cella(nf(r.nSerie, r.nSerie % 1 ? 1 : 0), 'serie')
    + cella(nf(r.tonn), 'kg sollevati')
    + cella(r.rir == null ? '—' : nf(r.rir, 1), 'RIR medio')
    + cella(r.durata == null ? '—' : r.durata + '′', 'durata');
  c.append(g);

  if (r.muscoli.length) {
    const top = r.muscoli.slice(0, 3)
      .map(m => `${esc(m.nome)} <b>${nf(m.serie, 1)}</b>`).join(' · ');
    c.append(el('div', 'res-r', `<span class="l">Dove e’ finito</span>${top}`));
  }
  if (r.record.length)
    c.append(el('div', 'res-r su', `<span class="l">Record stimati</span>`
      + r.record.map(x => `${esc(x.nome)} <b>${nf(x.ora, 1)} kg</b> (+${nf(x.su, 1)}%)`).join(' · ')));
  if (r.recMedio != null)
    c.append(el('div', 'res-r',
      `<span class="l">Recupero vero</span>${recTesto(r.recMedio)} in media fra le serie`));
  if (r.scarichi)
    c.append(el('div', 'res-r',
      `<span class="l">Scarichi</span>${r.scarichi} `
      + `${r.scarichi === 1 ? 'scarico' : 'scarichi'}, mezza serie ciascuno nel volume`));
  if (r.prontezza)
    c.append(el('div', 'res-r',
      `<span class="l">Ci sei arrivato</span>${esc(r.prontezza.mus)}: `
      + `${r.prontezza.pronto ? 'nella norma' : 'piu\' carico del solito'}, `
      + `<b>${nf(r.prontezza.rel, 2)}×</b> la fatica che porti di solito`));

  c.append(el('p', 'note',
    (r.conf ? `Il confronto e’ con ${r.conf.quali}: ${r.conf.n} sedute, `
      + `${nf(r.conf.tonn)} kg e ${nf(r.conf.serie, 1)} serie in media. ` : '')
    + 'I numeri sono gli stessi che alimentano mappa muscolare, volume e '
    + 'progressi: qui sono solo messi insieme. Non e’ un voto sulla seduta.'));
  return c;
}

/**
 * Una seduta aperta dallo storico: prima cos’e’ stata, poi cosa c’e’
 * scritto dentro. L’ordine conta — chi apre una seduta di tre settimane fa
 * quasi sempre vuole ricordarsela, non correggerla.
 */
function sheetResoconto(k) {
  const r = resocontoSeduta(k);
  if (!r) return sheetSceltaModo(k);
  const w = el('div');
  w.append(cardResoconto(r));

  const c = el('div', 'card');
  c.append(el('h2', 'sec', 'Le serie'));
  c.lastChild.style.marginTop = '0';
  c.append(el('p', 'muted',
    'Toccane una per correggerla: carico, ripetizioni, RIR, e anche l’esercizio.'));
  let ultimo = null;
  r.serie.forEach((x, i) => {
    const ex = esercizio(x.ex);
    if (ex && ex.id !== ultimo) {
      const h = el('div', 'eyebrow', esc(ex.nome));
      h.style.marginTop = '10px';
      c.append(h);
      ultimo = ex.id;
    }
    const riga = el('button', 'serie-r');
    riga.innerHTML = `<span class="mono n">serie ${i + 1}</span>
      <span class="mono">${nf(x.kg, 1)} kg</span>
      <span class="mono">${x.reps} rip</span>
      <span class="mono muted">RIR ${x.rir}</span>
      ${x.drop?.length ? `<span class="mono muted">+${x.drop.length}</span>` : ''}
      <span class="go">&rsaquo;</span>`;
    riga.onclick = () => sheetSerie(k, i, () => sheetResoconto(k));
    c.append(riga);
  });
  w.append(c);

  w.append(socBottone(pr => socDaSeduta(k, pr)));
  const mod = el('button', 'btn wide', 'Aggiungi o togli serie');
  mod.style.marginTop = '8px';
  mod.onclick = () => sheetLibero(k);
  w.append(mod);

  /* Il cardio dello stesso giorno: dal calendario un giorno con pesi apre
     questo resoconto, e una corsa fatta la stessa sera non si vedeva piu' —
     quindi non si poteva ne' correggere ne' togliere. */
  const cd = typeof cardioDi === 'function' ? cardioDi(k) : [];
  if (cd.length) {
    const cc = el('div', 'card');
    cc.append(el('h2', 'sec', 'Anche quel giorno'));
    cc.lastChild.style.marginTop = '0';
    cd.forEach((x, i) => {
      const r = el('button', 'cmp-r tap gd-cardio');
      r.innerHTML = `<span>${esc(cardioTipo(x.tipo).n)}</span>`
        + `<span class="mono">${hms2(x.durata_s || 0)}</span>`
        + `<span class="mono muted">${x.distanza_m ? nf(x.distanza_m / 1000, 2) + ' km' : ''}</span>`
        + '<span class="muted">›</span>';
      r.onclick = () => sheetCardioRec(k, i, () => sheetResoconto(k));
      cc.append(r);
    });
    w.append(cc);
  }

  // i pesi e una corsa nello stesso giorno: si aggiunge su QUESTA data
  if (typeof sheetScegliSport === 'function') {
    const sp = el('button', 'btn wide', 'Aggiungi cardio o sport a questo giorno');
    sp.style.marginTop = '8px';
    sp.onclick = () => sheetScegliSport(k);
    w.append(sp);
  }

  const ch = el('button', 'btn wide', 'Chiudi');
  ch.style.marginTop = '8px';
  ch.onclick = () => { closeSheet(); route(); };
  w.append(ch);

  // in fondo e staccato: e' l'unica azione che non si annulla
  if (typeof eliminaSeduta === 'function') {
    const del = el('button', 'btn wide danger', 'Elimina la seduta');
    del.style.marginTop = '18px';
    del.onclick = () => eliminaSeduta(k);
    w.append(del);
    w.append(el('p', 'note', 'Toglie le serie di palestra di quel giorno, non il cardio.'));
  }
  sheet(w);
}
