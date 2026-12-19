/* Foto dei progressi.
   Stanno in IndexedDB e non in localStorage: un singolo scatto supererebbe
   da solo l'intera quota. Non escono mai dal telefono — non c'e' nessun
   server a cui mandarle — e per lo stesso motivo NON finiscono nel backup
   JSON: vanno salvate a parte. */
'use strict';

const FDB = 'dieta-foto', FST = 'scatti';
const POSE = [['fronte', 'Fronte'], ['lato', 'Lato'], ['schiena', 'Schiena']];

function fdb() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(FDB, 1);
    r.onupgradeneeded = () => {
      const s = r.result.createObjectStore(FST, { keyPath: 'id' });
      s.createIndex('giorno', 'giorno');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
function ftx(mode, fn) {
  return fdb().then(d => new Promise((ok, no) => {
    const t = d.transaction(FST, mode), s = t.objectStore(FST);
    const req = fn(s);
    t.oncomplete = () => ok(req && req.result);
    t.onerror = () => no(t.error);
  }));
}
/**
 * Tutti gli scatti, di qualunque tipo.
 *
 * Da quando l'assistente registra un piatto da una foto, in questo magazzino
 * non ci sono piu' solo le foto dei progressi: `tipo` distingue, e il default
 * e' `progresso` perche' e' quello che c'era prima di questa riga — un record
 * scritto da una versione precedente non ha il campo e non deve sparire dalla
 * scheda Foto.
 */
const fotoTutte = () => ftx('readonly', s => s.getAll()).then(a => (a || [])
  .sort((x, y) => (x.giorno + x.id).localeCompare(y.giorno + y.id)));
const fotoProgressi = () => fotoTutte().then(a => a.filter(x => (x.tipo || 'progresso') === 'progresso'));
const fotoDi = id => ftx('readonly', s => s.get(id));
const fotoSalva = r => ftx('readwrite', s => s.put(r));
const fotoElimina = id => ftx('readwrite', s => s.delete(id));

/**
 * Ridimensiona e comprime prima di salvare. Uno scatto da telefono e' 3–5 MB:
 * a un anno di foto quotidiane la quota salterebbe, e senza compressione
 * l'app diventerebbe inutilizzabile molto prima.
 */
function comprimi(file, lato = 1280, q = .82) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, lato / Math.max(img.width, img.height));
      const w = Math.round(img.width * s), h = Math.round(img.height * s);
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      cv.toBlob(b => b ? ok({ blob: b, w, h }) : no(new Error('conversione fallita')),
        'image/jpeg', q);
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('immagine illeggibile')); };
    img.src = url;
  });
}

/* ====================================================== autoscatto

   Il problema e' banale e blocca tutto: le foto dei progressi si fanno da
   soli, in casa, e con <input capture> si finisce nella fotocamera di
   sistema — dove il timer c'e', ma bisogna trovarlo, e a ogni scatto si
   ripassa da li'. Serve un autoscatto dentro l'app.

   Percio' la fotocamera e' nostra: getUserMedia per l'anteprima dal vivo, un
   conto alla rovescia, e il fotogramma catturato su canvas che poi passa per
   la stessa compressione di prima. Il file picker resta: serve per le foto
   che hai gia' in galleria, e come riserva dove getUserMedia non parte.

   La **schermata** sta in `camera.js` — a schermo intero, come quella che
   tutti sanno gia' usare. Qui restano i disegni delle guide e il salvataggio,
   che sono le due cose che riguardano l'archivio e non l'inquadratura.

   Tre dettagli che su iPhone non sono facoltativi:
   - playsinline, altrimenti Safari apre il video a schermo intero e
     l'anteprima sparisce dietro il player;
   - le tracce vanno fermate a mano quando si chiude, o la spia della
     fotocamera resta accesa;
   - l'anteprima frontale si specchia in CSS perche' e' cosi' che ci si
     aspetta di vedersi, ma lo scatto si salva NON specchiato: due foto a
     mesi di distanza devono essere confrontabili, e un ribaltamento in
     mezzo rovinerebbe il confronto a cursore.
*/

/* ====================================================== guide di inquadratura

   Il problema delle foto dei progressi non e' la qualita' dello scatto: e' che
   fra una e l'altra cambia la distanza, l'altezza del telefono e l'angolo, e
   allora due foto a due mesi di distanza non sono confrontabili. Il confronto
   a cursore lo rende evidente: se l'inquadratura balla, sembra che sia
   cambiato il corpo quando e' cambiato il fotografo.

   Tre guide, in ordine di quanto servono davvero:

   1. FANTASMA — l'ultimo scatto di quella posa in trasparenza sopra
      l'anteprima. E' quello che conta: allinei te stesso alla foto di prima e
      l'inquadratura torna identica senza dover ricordare niente. Le app
      dedicate all'allineamento fanno esattamente questo.
   2. SAGOMA — una figura di riferimento, per il primo scatto quando un
      fantasma non c'e' ancora. Si riusa la silhouette neutra di
      data/corpo.json: serve a dire "stai a questa distanza", non a fare
      anatomia.
   3. GRIGLIA — i terzi. Aiuta a tenere il telefono dritto e il corpo
      centrato, ed e' la guida piu' leggera quando le altre due danno fastidio.

   L'opacita' si regola perche' con una foto scura il fantasma sparisce e con
   una chiara copre l'anteprima.

   Qui restano i **disegni**; a mostrarli, a farli scegliere e a regolarne la
   trasparenza ci pensa `camera.js`, che e' la schermata in cui si inquadra. */

/** La griglia dei terzi, piu' due tacche per testa e piedi. */
function svgGriglia() {
  const s = mk('svg', { viewBox: '0 0 100 133', preserveAspectRatio: 'none',
    class: 'gd-svg', 'aria-hidden': 'true' });
  const linea = (x1, y1, x2, y2, forte) => s.append(mk('line', { x1, y1, x2, y2,
    stroke: '#fff', 'stroke-width': forte ? .7 : .4,
    opacity: forte ? .85 : .5, 'vector-effect': 'non-scaling-stroke' }));
  for (const f of [1 / 3, 2 / 3]) {
    linea(f * 100, 0, f * 100, 133);
    linea(0, f * 133, 100, f * 133);
  }
  // le due tacche dove dovrebbero cadere testa e piedi: e' la distanza dal
  // telefono che cambia di piu' fra uno scatto e l'altro
  for (const y of [10, 123]) {
    linea(6, y, 20, y, true);
    linea(80, y, 94, y, true);
  }
  return s;
}

/** La sagoma neutra, presa dalla stessa figura della mappa muscolare. */
function svgSagoma(posa) {
  if (typeof CORPO === 'undefined' || !CORPO) return null;
  const sesso = D.profilo?.sesso === 'f' ? 'f' : 'm';
  const lato = posa === 'schiena' ? 'schiena' : 'fronte';
  const V = CORPO.viste[sesso + '-' + lato] || CORPO.viste['m-' + lato];
  if (!V) return null;
  const s = mk('svg', { viewBox: V.viewBox, class: 'gd-svg gd-sag', 'aria-hidden': 'true' });
  const g = mk('g', { fill: 'none', stroke: '#fff', 'stroke-width': 2.2,
    'stroke-linejoin': 'round', opacity: .9 });
  for (const d of V.neutri) g.append(mk('path', { d }));
  for (const paths of Object.values(V.muscoli))
    for (const d of paths) g.append(mk('path', { d }));
  s.append(g);
  return s;
}

/** Comprime, salva, aggiorna. Unico punto in cui una foto entra in archivio. */
async function salvaScatto(fileOBlob, posa) {
  toast('Elaboro…');
  const { blob, w: bw, h: bh } = await comprimi(fileOBlob);
  await fotoSalva({ id: uid(), giorno: today(), posa, blob, w: bw, h: bh,
                    peso: S.log[today()]?.peso ?? null });
  // contatore per i traguardi: le foto stanno in IndexedDB e i traguardi
  // si calcolano su S, che e' sincrono
  S.settings.nFoto = (S.settings.nFoto || 0) + 1; save();
  closeSheet(); route(); toast('Scatto salvato');
}

/* ---------------------------------------------------------------- vista */
let fotoPosa = 'fronte';
const fotoUrls = [];
function liberaUrl() { while (fotoUrls.length) URL.revokeObjectURL(fotoUrls.pop()); }

function viewFoto(v) {
  liberaUrl();

  const intro = el('div', 'card flat');
  intro.append(el('div', 'eyebrow', 'Come si usa'));
  intro.append(el('div', 'muted',
    'Stessa posa, stessa luce, stessa ora del giorno — meglio al mattino a digiuno. '
    + 'Le differenze reali su un mese sono piccole: e\' la costanza dell\'inquadratura '
    + 'che le rende visibili, non la qualita\' dello scatto.'));
  v.append(intro);

  const bar = el('div', 'posebar');
  for (const [id, lab] of POSE) {
    const b = el('button', 'btn' + (fotoPosa === id ? ' pri' : ''), lab);
    b.onclick = () => { fotoPosa = id; route(); };
    bar.append(b);
  }
  v.append(bar);

  const inp = el('input');
  inp.id = 'foto-file';
  inp.type = 'file'; inp.accept = 'image/*';
  inp.style.display = 'none';
  inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try { await salvaScatto(file, fotoPosa); }
    catch (e) { toast('Non riesco a leggere l\'immagine'); }
  };
  v.append(inp);

  const auto = el('button', 'btn wide pri', 'Autoscatto');
  auto.onclick = () => camApri({ modo: 'progressi', posa: fotoPosa,
    onScatto: b => salvaScatto(b, fotoPosa) });
  v.append(auto);
  v.append(el('p', 'hint',
    'Appoggia il telefono, avvia il conto alla rovescia e mettiti in posa. '
    + 'Da soli non si scatta in nessun altro modo.'));

  const scegli = el('button', 'btn wide', 'Scegli una foto che hai gia\'');
  scegli.style.marginTop = '4px';
  scegli.onclick = () => inp.click();
  v.append(scegli);

  const cont = el('div');
  v.append(cont);

  fotoProgressi().then(tutte => {
    const mie = tutte.filter(f => f.posa === fotoPosa);
    if (!tutte.length && S.settings.nFoto > 0) { cont.append(cartaFotoMancanti()); return; }
    if (!mie.length) {
      cont.append(el('div', 'card', '<p class="muted">Nessuno scatto in questa posa. '
        + 'Il primo e\' il riferimento: da li\' in poi ogni confronto ha senso.</p>'));
      return;
    }

    /* --- confronto primo/ultimo --- */
    if (mie.length >= 2) {
      const a = mie[0], b = mie[mie.length - 1];
      const c = el('div', 'cw');
      c.append(el('h3', null, 'Primo e ultimo'));
      c.append(el('div', 'sub', `${a.giorno} → ${b.giorno} · ${giorniFra(a.giorno, b.giorno)} giorni`));
      const gr = el('div');
      gr.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:6px';
      for (const f of [a, b]) {
        const u = URL.createObjectURL(f.blob); fotoUrls.push(u);
        const fig = el('figure');
        fig.style.cssText = 'margin:0;position:relative;aspect-ratio:3/4;border-radius:9px;overflow:hidden;background:var(--wash)';
        fig.innerHTML = `<img src="${u}" style="width:100%;height:100%;object-fit:cover;display:block">
          <figcaption style="position:absolute;left:0;right:0;bottom:0;font-family:var(--mono);font-size:10px;color:#fff;padding:9px 5px 4px;background:linear-gradient(transparent,rgba(0,0,0,.72));text-align:center">
          ${f.giorno.slice(5)}${f.peso != null ? ' · ' + nf(f.peso, 1) + ' kg' : ''}</figcaption>`;
        gr.append(fig);
      }
      c.append(gr);
      c.append(sliderConfronto(a, b));
      cont.append(c);
    }

    /* --- timelapse --- */
    if (mie.length >= 3) cont.append(lapseCard(mie));

    /* --- galleria --- */
    const c = el('div', 'card');
    c.append(el('h2', 'sec', `Tutti gli scatti (${mie.length})`));
    c.lastChild.style.marginTop = '0';
    const gal = el('div', 'shots');
    for (const f of mie.slice().reverse()) {
      const u = URL.createObjectURL(f.blob); fotoUrls.push(u);
      const fig = el('figure');
      fig.innerHTML = `<img src="${u}" alt="${esc(f.giorno)}">`
        + `<figcaption>${esc(f.giorno.slice(5))}</figcaption>`;
      fig.onclick = () => sheetScatto(f, u, mie);
      gal.append(fig);
    }
    c.append(gal);
    cont.append(c);

    /* --- avviso backup --- */
    const av = el('div', 'card flat');
    av.append(el('div', 'eyebrow', 'Attenzione al backup'));
    av.append(el('div', 'muted',
      `Le foto <strong>non</strong> entrano nel backup JSON: sono troppo grandi. '
       Stanno solo qui, in questo telefono. Se svuoti i dati di Safari o togli
       l'app dalla schermata Home, spariscono.`.replace(/'\s+/, ' ')));
    navigator.storage?.estimate?.().then(e => {
      if (!e || !e.usage) return;
      av.append(el('div', 'hint',
        `Spazio in uso: ${nf(e.usage / 1048576, 1)} MB su ${nf(e.quota / 1048576, 0)} MB disponibili.`));
    }).catch(() => {});
    cont.append(av);
  }).catch(e => {
    cont.append(el('div', 'card', `<p class="muted">Archivio foto non disponibile: ${esc(e.message || e)}</p>`));
  });
}

/**
 * Il diario dice che le foto c'erano, e qui non ce n'e' nessuna: e' il caso di
 * chi ha appena rimesso un backup. "Il primo scatto e' il riferimento" gli
 * faceva credere di averle perse.
 */
function cartaFotoMancanti() {
  const n = S.settings.nFoto, c = el('div', 'card');
  c.append(el('h2', 'sec', n === 1 ? 'Manca la tua foto' : `Mancano le tue ${n} foto`));
  c.lastChild.style.marginTop = '0';
  c.append(el('p', 'muted', 'Il backup porta i dati, le foto stanno in un altro file. Aprendo la vecchia '
    + 'app: menu ⋯, «Le foto, a parte», «Salva le foto». Poi rimetti qui quel file, che si chiama '
    + '<strong>dieta-foto</strong> con la data.'));
  const b = el('button', 'btn wide pri', 'Rimetti le foto da un file');
  b.style.marginTop = '10px';
  b.onclick = () => sheetFotoBackup();
  const no = el('button', 'btn wide', 'Non mi servono più');
  no.style.marginTop = '8px';
  no.onclick = () => { S.settings.nFoto = 0; save(); route(); };
  c.append(b, no);
  c.append(el('p', 'hint', 'Finché non le vedi qui, non togliere la vecchia app dalla schermata Home.'));
  return c;
}

function giorniFra(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 864e5);
}

/* ------------------------------------------------------------ timelapse */
function lapseCard(mie) {
  const c = el('div', 'cw');
  c.append(el('h3', null, 'Timelapse'));
  c.append(el('div', 'sub',
    `${mie.length} scatti su ${giorniFra(mie[0].giorno, mie[mie.length - 1].giorno)} giorni. `
    + 'Scorri a mano o premi Riproduci.'));

  const box = el('div', 'lapse');
  const img = el('img');
  box.append(img, logoMarchio()); c.append(box);

  const info = el('div', 'read');
  c.append(info);

  const bar = el('div', 'lapsebar');
  const play = el('button', 'btn sm', '▶');
  const rng = el('input');
  rng.type = 'range'; rng.min = 0; rng.max = mie.length - 1; rng.value = mie.length - 1;
  bar.append(play, rng); c.append(bar);

  const urls = mie.map(f => { const u = URL.createObjectURL(f.blob); fotoUrls.push(u); return u; });
  let i = mie.length - 1, timer = null;
  const mostra = n => {
    i = n; img.src = urls[n]; rng.value = n;
    const f = mie[n];
    info.innerHTML = `<span><b>${f.giorno}</b></span>`
      + `<span>${n + 1} di ${mie.length}</span>`
      + (f.peso != null ? `<span>${nf(f.peso, 1)} kg</span>` : '')
      + `<span>giorno ${giorniFra(mie[0].giorno, f.giorno)}</span>`;
  };
  rng.oninput = () => mostra(+rng.value);
  play.onclick = () => {
    if (timer) { clearInterval(timer); timer = null; play.textContent = '▶'; return; }
    play.textContent = '❚❚';
    if (i >= mie.length - 1) i = -1;
    timer = setInterval(() => {
      if (i >= mie.length - 1) { clearInterval(timer); timer = null; play.textContent = '▶'; return; }
      mostra(i + 1);
    }, 420);
  };
  mostra(i);

  /* Si parte dal primo ancora da sistemare: lo scatto zero e' il riferimento. */
  const al = el('button', 'btn wide', 'Allinea gli scatti');
  al.style.marginTop = '10px';
  al.onclick = () => {
    const n = mie.findIndex((f, j) => j > 0 && !f.reg);
    alliApri(mie, n < 0 ? 1 : n, true);
  };
  c.append(al);
  c.append(el('p', 'note',
    'Non e\' un file video: l\'app non puo\' generarne uno senza librerie esterne. '
    + 'E\' una sequenza sfogliabile, che per guardare i progressi fa lo stesso lavoro.'));
  return c;
}

/* --------------------------------------------------------- singolo scatto */
function sheetScatto(f, url, mie = [f]) {
  const w = el('div');
  w.append(el('div', 'eyebrow', esc(f.posa)));
  w.append(el('h2', 'sec', f.giorno));
  w.lastChild.style.marginTop = '0';
  const box = el('div', 'lapse');
  box.style.maxHeight = '46vh';
  box.innerHTML = `<img src="${url}">`;
  box.append(logoMarchio());
  w.append(box);
  w.append(el('p', 'muted',
    `${f.w}×${f.h} px${f.peso != null ? ' · ' + nf(f.peso, 1) + ' kg quel giorno' : ''}`));

  const al = el('button', 'btn wide pri', 'Sposta, ruota, specchia');
  al.style.marginBottom = '8px';
  al.onclick = () => alliApri(mie, mie.indexOf(f));
  w.append(al);

  if (f.orig) {
    const or = el('button', 'btn wide', 'Torna alla foto originale');
    or.style.marginBottom = '8px';
    or.onclick = async () => {
      await fotoSalva(alliOriginale(f)); closeSheet(); route(); toast('Originale ripristinato');
    };
    w.append(or);
  }

  const sc = el('button', 'btn wide', 'Salva sul telefono');
  sc.onclick = async () => {
    const nome = `dieta-${f.posa}-${f.giorno}.jpg`;
    // se la firma non riesce la foto esce lo stesso: e' lei che serve
    logoConsegna(await logoFirmaFoto(f.blob).catch(() => f.blob), nome);
  };
  w.append(sc);

  const del = el('button', 'btn wide');
  del.style.marginTop = '8px';
  del.textContent = 'Elimina scatto';
  del.onclick = async () => {
    if (!confirm('Eliminare questo scatto? Non si puo\' annullare.')) return;
    await fotoElimina(f.id);
    // tolta apposta: non deve risultare "mancante"
    S.settings.nFoto = (await fotoProgressi()).length; save();
    closeSheet(); route(); toast('Eliminato');
  };
  w.append(del);
  sheet(w);
}

/**
 * Confronto a cursore: la foto di adesso sopra quella di prima, tagliata da
 * una riga che si trascina.
 *
 * Perche' non due foto affiancate: affiancate se ne guarda una alla volta e
 * il cervello non tiene a mente i contorni. Sovrapposte, con il taglio che
 * si muove, la differenza si vede nel punto esatto in cui passa la riga —
 * che su un mese di dieta e' l'unico modo di accorgersene.
 *
 * Il taglio usa clip-path e non due contenitori di larghezza variabile:
 * cambiare la larghezza fa ricalcolare il layout a ogni pixel di
 * trascinamento, clip-path no.
 */
function sliderConfronto(a, b) {
  const ua = URL.createObjectURL(a.blob), ub = URL.createObjectURL(b.blob);
  fotoUrls.push(ua, ub);
  const box = el('div', 'cfr');
  box.innerHTML = `<img class="sotto" src="${ua}" alt="prima">
    <img class="sopra" src="${ub}" alt="dopo">
    <span class="riga"><i></i></span>
    <span class="tag sx">${esc(a.giorno.slice(5))}</span>
    <span class="tag dx">${esc(b.giorno.slice(5))}</span>`;
  box.append(logoMarchio());
  const sopra = box.querySelector('.sopra'), riga = box.querySelector('.riga');
  const metti = v => {
    const q = Math.max(0, Math.min(1, v));
    sopra.style.clipPath = `inset(0 0 0 ${q * 100}%)`;
    riga.style.left = (q * 100) + '%';
  };
  const daEvento = e => {
    const r = box.getBoundingClientRect();
    metti((e.clientX - r.left) / r.width);
  };
  let giu = false;
  box.addEventListener('pointerdown', e => {
    giu = true;
    try { box.setPointerCapture(e.pointerId); } catch {}
    daEvento(e);
  });
  box.addEventListener('pointermove', e => { if (giu) { e.preventDefault(); daEvento(e); } });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave'])
    box.addEventListener(ev, () => { giu = false; });
  metti(.5);

  /* All'entrata in vista la riga fa un giro completo. E' il modo piu' corto
     di far capire che si trascina senza scrivere "trascina" da nessuna parte
     — e con reduced-motion resta ferma a meta', che si capisce comunque. */
  if (typeof osserva === 'function') osserva(box, () => {
    if (!motionOk()) return;
    const t0 = performance.now(), dur = 1600;
    const passo = now => {
      const t = Math.min(1, (now - t0) / dur);
      metti(.5 + Math.sin(t * Math.PI * 2) * .42);
      if (t < 1) requestAnimationFrame(passo); else metti(.5);
    };
    requestAnimationFrame(passo);
  });
  return box;
}


/* ============================================ le foto dentro un backup
 *
 * Il backup completo porta **tutto** quello che sta in `localStorage`:
 * verificato campo per campo, non ne perde nemmeno uno. Le foto pero' non
 * stanno li' — sono Blob in IndexedDB, perche' in `localStorage` non ci
 * starebbero — e restavano fuori. La cosa era scritta in fondo al foglio
 * dell'import, cioe' **dopo**, quando il file l'hai gia' fatto: chi esporta
 * e chiude non lo legge mai.
 *
 * Adesso hanno un file loro, e si rimettono dalla stessa porta. Il formato e'
 * JSON con le immagini in base64 e non uno zip, per una ragione sola: cosi'
 * si **rilegge**. Uno zip scritto a mano andrebbe anche letto a mano, e un
 * export che non si puo' reimportare non e' un backup, e' un salvataggio.
 *
 * Il prezzo e' il 33% di peso in piu' della base64, e si dichiara prima di
 * cominciare invece di far scoprire un file da settanta megabyte a
 * scaricamento finito.
 */
const FOTO_FMT = 'dieta-foto/1';

const bloB64 = b => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => no(r.error);
  r.readAsDataURL(b);
});

/** Quante sono e quanto pesano, prima di decidere. */
async function fotoPeso() {
  const t = await fotoTutte();
  const byte = t.reduce((a, f) => a + (f.blob?.size || 0) + (f.orig?.size || 0), 0);
  const prog = t.filter(f => (f.tipo || 'progresso') === 'progresso').length;
  const piatti = t.filter(f => f.tipo === 'pasto').length;
  return { n: t.length, prog, piatti, altre: t.length - prog - piatti, byte,
           stima: Math.round(byte * 1.37) };
}

async function fotoEsporta() {
  const t = await fotoTutte();
  if (!t.length) { toast('Non hai nessuna foto'); return 0; }
  toast('Preparo ' + t.length + ' foto…');
  const scatti = [];
  for (const f of t) scatti.push({
    id: f.id, giorno: f.giorno, posa: f.posa, w: f.w, h: f.h,
    tipo: f.tipo || 'progresso', nota: f.nota || null,
    peso: f.peso ?? null, dati: await bloB64(f.blob),
    // uno scatto riallineato porta con se' l'originale, o dopo un ripristino
    // non si potrebbe piu' tornare indietro
    ...(f.orig ? { orig: await bloB64(f.orig), ow: f.ow, oh: f.oh, reg: f.reg } : {})
  });
  download('dieta-foto-' + today() + '.json',
    JSON.stringify({ formato: FOTO_FMT, quando: today(), n: scatti.length, scatti }),
    'application/json');
  return scatti.length;
}

/** Rimette gli scatti. Stesso id = stessa foto: si sovrascrive, non si duplica. */
async function fotoImporta(o) {
  const arr = Array.isArray(o?.scatti) ? o.scatti : [];
  let n = 0;
  for (const s of arr) {
    if (!s?.dati || !s.id) continue;
    const blob = await (await fetch(s.dati)).blob();
    await fotoSalva({ id: s.id, giorno: s.giorno || today(), posa: s.posa || 'fronte',
                      blob, w: s.w || 0, h: s.h || 0, peso: s.peso ?? null,
                      tipo: s.tipo || 'progresso', nota: s.nota || null,
                      ...(s.orig ? { orig: await (await fetch(s.orig)).blob(),
                                     ow: s.ow, oh: s.oh, reg: s.reg } : {}) });
    n++;
  }
  /* Il contatore dei traguardi vive in `S` perche' i traguardi si calcolano
     sincroni: dopo un import va riallineato, o resta quello di prima. */
  fotoProfiloScorda();
  const tutte = await fotoProgressi();
  S.settings.nFoto = tutte.length; save();
  return n;
}

/** Il foglio: quanto pesa, cosa contiene, e le due direzioni. */
async function sheetFotoBackup() {
  const w = el('div');
  w.append(el('div', 'eyebrow', 'Le foto'));
  w.append(el('h2', 'sec', 'Un file a parte'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted',
    'Il backup completo porta tutto quello che sta nella memoria del browser: '
    + 'diario, piano, palestra, prodotti, impostazioni. Le foto no — sono '
    + 'immagini in IndexedDB, e in un file di testo ci stanno solo se le si '
    + 'riscrive come testo. Questo e\u2019 quel file.'));

  const info = el('div', 'read');
  info.innerHTML = '<span>conto in corso…</span>';
  w.append(info);

  const esp = el('button', 'btn wide pri', 'Salva le foto');
  esp.style.marginTop = '10px';
  esp.disabled = true;
  esp.onclick = async () => {
    esp.disabled = true;
    const n = await fotoEsporta();
    if (n) toast(n + ' foto salvate');
    esp.disabled = false;
  };
  w.append(esp);

  const imp = el('button', 'btn wide', 'Rimetti le foto da un file');
  imp.style.marginTop = '8px';
  imp.onclick = () => {
    const i = el('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = () => {
      const f = i.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = async () => {
        try {
          const o = JSON.parse(r.result);
          if (o?.formato !== FOTO_FMT) { toast('Non e\u2019 un file di foto'); return; }
          toast('Rimetto ' + (o.n || 0) + ' foto…');
          const n = await fotoImporta(o);
          closeSheet(); route();
          toast(n + ' foto rimesse');
        } catch (e) { toast('File non valido: ' + (e.message || 'illeggibile')); }
      };
      r.readAsText(f);
    };
    i.click();
  };
  w.append(imp);
  w.append(el('p', 'note',
    'Rimettendole si aggiungono a quelle che hai: uno scatto con lo stesso '
    + 'codice sostituisce se stesso, non si duplica. Il file e\u2019 circa un '
    + 'terzo piu\u2019 grande delle foto, perche\u2019 dentro un JSON le immagini '
    + 'si scrivono come testo.'));
  sheet(w);

  const p = await fotoPeso();
  info.innerHTML = `<span>${p.prog} dei progressi</span>`
    + (p.piatti ? `<span>${p.piatti} di piatti</span>` : '')
    + (p.altre ? '<span>quella del profilo</span>' : '')
    + `<span>${nf(p.byte / 1048576, 1)} MB sul telefono</span>`
    + `<span>file circa ${nf(p.stima / 1048576, 1)} MB</span>`;
  esp.disabled = !p.n;
  if (!p.n) esp.textContent = 'Non hai ancora nessuna foto';
}

/**
 * Lo scatto di un piatto.
 *
 * Sta nello stesso magazzino delle foto dei progressi — e' un'immagine, e un
 * secondo database per la stessa cosa vorrebbe dire due backup — ma porta
 * `tipo: 'pasto'`, cosi' non finisce nel confronto a cursore ne' nel
 * timelapse, che parlano d'altro.
 *
 * Piu' piccola dei progressi: 900 px invece di 1280. Un piatto lo si guarda
 * per ricordarsi cosa c'era, non per misurare mezzo centimetro di vita, e
 * questa foto va anche **allegata a un modello** — dove ogni megabyte e' un
 * megabyte che parte dal telefono.
 */
async function fotoPasto(fileOBlob, giorno = today(), nota = null) {
  const { blob, w, h } = await comprimi(fileOBlob, 900, 0.72);
  const id = 'pf' + uid();
  await fotoSalva({ id, giorno, posa: 'pasto', tipo: 'pasto', blob, w, h, nota,
                    peso: null });
  return { id, blob, w, h };
}
