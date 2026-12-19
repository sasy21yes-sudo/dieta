/* La community: cosa si condivide, i post, e il feed. Le persone — profilo,
 * amici, scambio, account — stanno in `amici.js`.
 *
 * **Si parte da "Solo io", su tutto.** Ogni cosa che esce e' una scelta fatta
 * qui, e si puo' guardare il risultato con gli occhi degli altri prima di
 * averlo: la pagina del profilo si mostra "come la vedono gli amici" e "come la
 * vedono tutti", costruita con la stessa funzione che prepara la spedizione
 * (`socPezzi()`), non con una che le somiglia.
 *
 * **Peso, misure, foto dei progressi, calorie e diario non si condividono, e
 * non c'e' un interruttore per farlo.** Sono dati sulla salute, e un feed in cui
 * si confrontano i chili fa male a chi ha un rapporto difficile col cibo. Un
 * post e' un riassunto a forma fissa: titolo, tre numeri, qualche riga.
 *
 * **Del percorso GPS si sceglie**: niente, la forma in un quadrato da 0 a 1000, o la
 * mappa. I primi e gli ultimi 200 metri non partono mai, e le coordinate partono
 * solo con "Mappa".
 *
 * Il server e' in `rete.js`. Spento, i post si scrivono lo stesso e restano qui.
 */
'use strict';

const SOC_CHI = { io: ['Solo io', 'lucchetto'], amici: ['Amici', 'persone'], tutti: ['Tutti', 'mondo'] };
const SOC_PRIVACY = { allenamenti: 'io', traguardi: 'io', foto: 'io', instagram: 'io',
  carichi: false, mappa: false, trovabile: false };
const SOC_FA = { allenamento: 'ha finito un allenamento', cardio: 'ha registrato un\'attività',
  traguardo: 'ha raggiunto un nuovo traguardo', rango: 'ha raggiunto un nuovo rango', testo: '' };

function SOC() {
  const s = _demo ? _demo.sociale : S.sociale ||= {};
  s.privacy = { ...SOC_PRIVACY, ...(s.privacy || {}) };
  if (s.privacy.mappa === true) s.privacy.mappa = 'forma';      // prima era un si' o un no
  s.post ||= []; s.scartati ||= [];
  return s;
}
const socNome = () => SOC().nome || D.profilo?.nome || 'Tu';

/* -------------------------------------------------- da un fatto a un post */
/**
 * La forma del percorso: via 200 metri da una parte e dall'altra, poi in scala
 * dentro un quadrato. Chi la riceve vede un disegno, non un posto.
 */
function socForma(punti, via = 200, max = 120) {
  const P0 = punti || [];
  if (P0.length < 4) return null;
  const L = via ? uscTaglia(P0, [], via).punti : P0;
  if (L.length < 4) return null;
  const kx = Math.cos(L[0][0] * Math.PI / 180), xy = L.map(p => [p[1] * kx, -p[0]]);
  const x0 = Math.min(...xy.map(p => p[0])), y0 = Math.min(...xy.map(p => p[1]));
  const lato = Math.max(...xy.map(p => p[0] - x0), ...xy.map(p => p[1] - y0)) || 1e-9;
  const n = Math.min(max, xy.length);
  return Array.from({ length: n }, (_, i) => {
    const p = xy[Math.round(i * (xy.length - 1) / (n - 1))];
    return [Math.round((p[0] - x0) / lato * 1000), Math.round((p[1] - y0) / lato * 1000)];
  });
}

/** Il percorso vero, per chi sceglie la mappa: sempre senza le estremita', e sfoltito. */
function socLinea(punti) {
  const P = uscTaglia(punti || [], [], 200).punti;
  if (P.length < 4) return null;
  const idx = trSfoltisci({ la: P.map(p => p[0]), lo: P.map(p => p[1]), m: P.map(() => 0), rotto: [] }, 4, 160);
  return trScrivi(idx.map(i => [Math.round(P[i][0] * 1e5), Math.round(P[i][1] * 1e5)]));
}
const socPuntiLinea = s => trLeggi(s, 2).map(p => [p[0] / 1e5, p[1] / 1e5]).filter(p => Math.abs(p[0]) <= 85 && Math.abs(p[1]) <= 180);

const socGiorno = k => k === today() ? '' : dataEstesa(k);
const socUnisci = (...x) => x.filter(Boolean).join(' · ');

function socDaSeduta(k, pr = SOC().privacy) {
  const r = resocontoSeduta(k);
  if (!r) return null;
  return { rif: 'gym:' + k, tipo: 'allenamento', dati: {
    titolo: r.s.nome || scheda(r.s.scheda)?.nome || 'Allenamento',
    sotto: socUnisci(r.muscoli.slice(0, 3).map(m => m.nome).join(', '), socGiorno(k)),
    numeri: [{ v: nf(r.nSerie, r.nSerie % 1 ? 1 : 0), l: 'serie' },
      pr.carichi ? { v: nf(r.tonn), l: 'kg sollevati' } : { v: nf(r.reps), l: 'ripetizioni' },
      ...(r.durata ? [{ v: r.durata + '′', l: 'durata' }] : [])],
    righe: r.record.slice(0, 3).map(x => 'Record stimato: ' + x.nome + (pr.carichi ? ` ${nf(x.ora, 1)} kg` : '')) } };
}

function socDaCardio(k, rec, pr = SOC().privacy) {
  const t = cardioTipo(rec.tipo), an = andatura(rec), P = pr.mappa ? cardioPunti(rec) : [];
  const linea = pr.mappa === 'mappa' ? socLinea(P) : null, forma = pr.mappa && !linea ? socForma(P) : null;
  return { rif: 'cardio:' + rec.id, tipo: 'cardio', dati: { titolo: t.n, sotto: socGiorno(k),
    numeri: [...(rec.distanza_m ? [{ v: nf(rec.distanza_m / 1000, 2), l: 'km' }] : []),
      { v: hms2(rec.durata_s || 0), l: 'tempo' }, ...(an ? [{ v: an.v, l: an.u }] : [])],
    ...(linea ? { linea } : forma ? { forma } : {}) } };
}
const socDaBadge = t => ({ rif: 'badge:' + t.id, tipo: 'traguardo',
  dati: { titolo: t.n, sotto: t.d, badge: { tipo: t.tipo, liv: badgeLivello(t) } } });
const socDaRango = r => ({ rif: `rango:${r.grado}:${today().slice(0, 7)}`, tipo: 'rango',
  dati: { titolo: r.nome, sotto: `${Math.floor(r.quota * 100)}% dei punti negli ultimi ${RANGO_GG} giorni`, grado: r.grado } });

/**
 * Le cose degli ultimi giorni che si potrebbero condividere. Si propongono, non
 * partono da sole: una seduta si corregge ancora per ore dopo averla finita.
 */
function socProposte(k = today()) {
  const s = SOC(), fatti = new Set([...s.post.map(p => p.rif), ...s.scartati]), out = [];
  const metti = (g, b) => { if (b && !fatti.has(b.rif)) out.push({ g, ...b }); };
  for (const g of lastDays(k, 7)) {
    if (P().sessioni[g]?.serie?.length) metti(g, socDaSeduta(g));
    for (const r of cardioDi(g)) if (r.id) metti(g, socDaCardio(g, r));
  }
  // un traguardo di cui non si sa la data (`quando: null`) non e' una notizia
  for (const t of traguardi())
    if (t.preso && t.quando && t.quando > addDays(k, -14)) metti(t.quando, socDaBadge(t));
  const r = rangoAttuale(k);
  // il rango si propone quando sale; la prima volta, o se scende, si prende solo nota di dove sei
  if (r.ok && (s.rangoVisto == null || r.grado < s.rangoVisto)) { s.rangoVisto = r.grado; save(); }
  if (r.ok && r.grado > s.rangoVisto) metti(k, socDaRango(r));
  return out.sort((a, b) => a.g < b.g ? 1 : a.g > b.g ? -1 : 0).slice(0, 3);
}
/** Come si rifa' una bozza con altri interruttori, a partire dal suo riferimento. */
function socRifai(b) {
  const [che, id] = b.rif.split(':');
  if (che === 'gym') return pr => socDaSeduta(id, pr);
  if (che === 'cardio') return pr => socDaCardio(b.g, cardioDi(b.g).find(r => r.id === id), pr);
  return null;
}

/* ------------------------------------------------------- spedire e togliere */
/**
 * Il profilo, diviso fra quello che vedono tutti e quello che vedono gli amici.
 * Quello che e' "Solo io" non finisce da nessuna parte: non parte proprio.
 */
async function socPezzi() {
  const s = SOC(), pr = s.privacy, out = { tutti: {}, amici: {} };
  const metti = (chi, k, v) => { if (chi !== 'io' && v) out[chi][k] = v; };
  if (s.bio) out.tutti.bio = s.bio;
  metti(pr.instagram, 'instagram', s.instagram);
  if (pr.foto !== 'io') metti(pr.foto, 'foto', await socFoto());
  const r = rangoAttuale();
  metti(pr.traguardi, 'rango', r.ok && { nome: r.nome, grado: r.grado });
  const b = badgeVetrina().map(t => ({ nome: t.n, tipo: t.tipo, liv: badgeLivello(t) }));
  metti(pr.traguardi, 'badge', b.length && b);
  metti(pr.allenamenti, 'allenamenti', [...new Set([...Object.keys(S.log), ...Object.keys(P().sessioni)])].filter(allenatoIl).length);
  return out;
}

/** La foto del profilo, piccola: 128 px bastano a un cerchio da 44. */
async function socFoto() {
  const f = await fotoDi(fotoProfiloId()).catch(() => null);
  if (!f?.blob) return null;
  const { blob } = await comprimi(f.blob, 128, .7);
  return new Promise(ok => {
    const r = new FileReader();
    r.onload = () => ok(r.result); r.onerror = () => ok(null);
    r.readAsDataURL(blob);
  });
}

let _socSync = 0;
/** Dopo ogni modifica al profilo o alla privacy. Senza rete, ci riprova alla prossima apertura del feed. */
async function socSincronizza() {
  const s = SOC();
  if (!reteConto()) return;
  s.daSpedire = true; save();
  const giro = ++_socSync;
  try {
    const p = await socPezzi();
    if (giro !== _socSync) return;                  // ne e' partita un'altra piu' nuova
    await rete('PUT', '/io', { handle: s.conto.handle, nome: socNome(), trovabile: s.privacy.trovabile, ...p });
    if (giro === _socSync) { delete s.daSpedire; save(); }
  } catch (e) { toast(e.message + '. Le modifiche non sono ancora visibili agli altri'); }
}

/** Manda un post, o lo toglie dal server se e' diventato "Solo io". */
async function socSpedisci(p) {
  if (!reteConto()) return;
  if (p.chi === 'io') { if (p.inviato) await rete('DELETE', '/post/' + p.id); p.inviato = false; }
  else {
    await rete('PUT', '/post', { locale: p.id, tipo: p.tipo, testo: p.testo, dati: p.dati, chi: p.chi, quando: p.quando });
    p.inviato = true;
  }
  _feed = null; save();
}

async function socTogli(p) {
  if (p.inviato && reteConto()) await rete('DELETE', '/post/' + p.id);
  const s = SOC();
  s.post = s.post.filter(x => x.id !== p.id);
  if (p.rif) s.scartati = [...s.scartati, p.rif].slice(-200);
  _feed = null; save();
}

/* ---------------------------------------------------------------- pezzi */
function socQuando(ms) {
  const d = new Date(ms), min = (Date.now() - ms) / 6e4, k = dkey(d);
  const ora = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return min < 1 ? 'adesso' : min < 60 ? `${Math.floor(min)} min fa` : k === today() ? 'oggi alle ' + ora
    : k === addDays(today(), -1) ? 'ieri alle ' + ora : dataEstesa(k);
}

const socTra = (x, a, b) => Math.max(a, Math.min(b, Math.round(+x) || a));
/** Il volto: foto o iniziale, nella cornice del rango se si vede. */
function socVolto(a, dim = 44) {
  const m = el('span', 'md'), f = el('span', 'md-f');
  m.style.width = m.style.height = dim + 'px';
  f.append(el('b', null, esc((a.nome || '?').trim().charAt(0).toUpperCase())));
  f.firstChild.style.fontSize = Math.round(dim * .34) + 'px';
  const metti = u => { if (u) { f.innerHTML = ''; const i = el('img'); i.alt = ''; i.src = u; f.append(i); } };
  if (a.io) fotoProfiloUrl().then(metti).catch(() => {});
  else if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(a.foto || '')) metti(a.foto);
  m.append(f);
  m.insertAdjacentHTML('beforeend', corniceSVG(socTra(a.rango?.grado, 0, 7), dim));
  return m;
}
const socIo = () => {
  const r = rangoAttuale(), c = SOC().conto;
  return { io: true, id: c?.id, nome: socNome(), handle: c?.handle, rango: r.ok ? r : null };
};
function socMedaglia(b, dim) {
  const m = el('span', 'bd bd-' + socTra(b.liv, 1, 3));
  m.style.width = m.style.height = dim + 'px';
  m.append(icona(BADGE_IC[b.tipo] || 'medaglia', { size: Math.round(dim * .42) }));
  return m;
}

function socTraccia(forma, h = 150) {
  const s = mk('svg', { viewBox: '-40 -40 1080 1080', class: 'soc-tr', style: `height:${h}px`, role: 'img', 'aria-label': 'La forma del percorso' });
  const w = Math.max(...forma.map(p => p[0])), y = Math.max(...forma.map(p => p[1]));
  s.append(mk('polyline', { points: forma.map(p => `${Math.round(+p[0] + (1000 - w) / 2)},${Math.round(+p[1] + (1000 - y) / 2)}`).join(' '),
    fill: 'none', stroke: 'var(--pine)', 'stroke-width': 26, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return s;
}

/** Quello che dice un post: uguale nel feed, nell'anteprima e nel profilo. */
function socContenuto(p) {
  const d = p.dati || {}, c = el('div', 'soc-c');
  if (p.testo) c.append(el('p', 'soc-t', esc(p.testo)));
  if (d.titolo) {
    const t = el('div', 'soc-ti');
    if (d.badge) t.append(socMedaglia(d.badge, 52));
    else if (d.grado) {
      const b = el('span', 'md'); b.style.width = b.style.height = '60px';
      b.innerHTML = corniceSVG(socTra(d.grado, 1, 7), 72);
      t.append(b);
    }
    t.append(el('span', 'grow', `<b>${esc(d.titolo)}</b>${d.sotto ? `<span>${esc(d.sotto)}</span>` : ''}`));
    c.append(t);
  }
  if (d.numeri?.length) c.append(el('div', 'soc-n', d.numeri.map(n => `<span><b>${esc(n.v)}</b>${esc(n.l)}</span>`).join('')));
  const linea = d.linea ? socPuntiLinea(d.linea) : [];
  if (linea.length > 3) {
    const m = el('div', 'soc-m'), L = [{ punti: linea }];
    mapViva(m, { percorsi: L, fissa: true, nome: 'Mappa del percorso, tocca per aprirla', tocca: () => mapApri([{ punti: linea }], d.titolo || 'Percorso') });
    c.append(m);
  } else if (d.forma?.length > 3) c.append(socTraccia(d.forma));
  for (const r of d.righe || []) c.append(el('div', 'soc-ri', esc(r)));
  return c;
}

/**
 * Una carta del feed. `p.mio` e' il mi piace di chi guarda; `autore.io` dice che
 * il post e' suo, e allora sotto c'e' chi lo vede. `p.sid` c'e' se sta sul server.
 */
function socCarta(p, dentro = false) {
  const c = el('div', 'card soc'), a = p.autore;
  const t = el('div', 'soc-h'), chi = el('button', 'soc-a'), alt = el('button', 'soc-i');
  chi.append(socVolto(a), el('span', 'grow', `<b>${esc(a.nome)}</b><span>${esc(socUnisci(SOC_FA[p.tipo], socQuando(p.quando)))}</span>`));
  chi.onclick = () => { closeSheet(); apri('#/profilo' + (a.io ? '' : '?id=' + encodeURIComponent(a.id))); };
  alt.setAttribute('aria-label', 'Altre azioni');
  alt.append(icona('puntini', { size: 20 })); alt.onclick = () => sheetPostAzioni(p);
  t.append(chi, alt);
  c.append(t, socContenuto(p));
  const b = el('div', 'soc-b');
  const tasto = (ic, txt, nome, fn, cls = '') => {
    const x = el('button', 'soc-i ' + cls); x.setAttribute('aria-label', nome);
    x.append(icona(ic, { size: 20 })); if (txt) x.append(el('span', null, txt));
    x.onclick = fn; b.append(x); return x;
  };
  if (p.sid) {
    tasto('cuore', p.piace ? nf(p.piace) : '', p.mio ? 'Togli il mi piace' : 'Mi piace', async () => {
      const si = !p.mio;
      p.mio = si; p.piace += si ? 1 : -1;
      const n = socCarta(p, dentro); c.replaceWith(n);
      try { await rete(si ? 'PUT' : 'DELETE', `/post/${p.sid}/piace`); }
      catch (e) { p.mio = !si; p.piace += si ? -1 : 1; n.replaceWith(socCarta(p, dentro)); toast(e.message); }
    }, p.mio ? 'on' : '').setAttribute('aria-pressed', String(!!p.mio));
    if (!dentro) tasto('fumetto', p.commenti ? nf(p.commenti) : '', 'Commenti', () => sheetPost(p.sid));
  }
  if (a.io) {
    tasto('condividi', '', 'Condividi l\'immagine', () => socImmagine(p));
    const [n, ic] = SOC_CHI[p.chi], v = el('span', 'soc-v'), fermo = p.chi !== 'io' && !p.sid && !p.inviato;
    v.append(icona(ic, { size: 14 }), el('span', null, fermo ? n + ', non ancora pubblicato' : n));
    b.append(v);
  }
  if (b.children.length) c.append(b);
  return c;
}

/* ------------------------------------------------------- scrivere un post */
function socLevetta(t, d, on, fn) {
  const b = el('button', 'mod-r' + (on ? ' on' : ''), `<span class="mod-sw" aria-hidden="true"><i></i></span>
    <span class="body"><span class="t">${esc(t)}</span><span class="d">${esc(d)}</span></span>`);
  b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(!!on));
  b.onclick = () => { on = !on; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); fn(on); };
  return b;
}
/** "Solo io, Amici, Tutti". */
function socSegChi(chi, nome, fn) {
  const g = el('div', 'seg');
  g.setAttribute('role', 'group'); g.setAttribute('aria-label', nome);
  for (const [id, [n]] of Object.entries(SOC_CHI)) {
    const b = el('button', null, n); b.setAttribute('aria-pressed', String(chi === id));
    b.onclick = () => { [...g.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); fn(id); };
    g.append(b);
  }
  return g;
}

const SOC_PERC = { '': ['Nascosto', 'Solo distanza, tempo e passo.'], forma: ['Disegno', 'La forma del giro, senza dire dove sei.'],
  mappa: ['Mappa', 'Le strade vere, senza i primi e gli ultimi 200 metri. Chi vede il post sa dove ti alleni.'] };
/** Quanto mostrare del percorso, e cosa vuol dire. */
function socPercorso(ora, fn) {
  const g = el('div', 'seg'), n = el('p', 'hint', SOC_PERC[ora || ''][1]);
  g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Percorso');
  for (const [id, [t, d]] of Object.entries(SOC_PERC)) {
    const b = el('button', null, t); b.setAttribute('aria-pressed', String((ora || '') === id));
    b.onclick = () => { [...g.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); n.textContent = d; fn(id || false); };
    g.append(b);
  }
  return [g, n];
}

/** `rifai(pr)` ridisegna la bozza quando si accendono carichi o percorso. */
function sheetPubblica(bozza, rifai = null, post = null) {
  const s = SOC(), w = el('div'), pr = { ...s.privacy };
  let chi = post?.chi || (['traguardo', 'rango'].includes(bozza.tipo) ? pr.traguardi : pr.allenamenti), B = bozza;
  w.append(el('h2', 'sec', post ? 'Modifica il post' : bozza.tipo === 'testo' ? 'Nuovo post' : 'Condividi'));
  w.lastChild.style.marginTop = '0';
  const ta = el('textarea', 'soc-ta');
  ta.maxLength = 500; ta.rows = 3; ta.value = post?.testo || '';
  ta.placeholder = bozza.tipo === 'testo' ? 'Cosa vuoi raccontare?' : 'Aggiungi due righe';
  ta.setAttribute('aria-label', 'Testo del post');
  const ant = el('div', 'card soc');
  w.append(ta, ant);
  const mostra = () => { ant.innerHTML = ''; ant.append(socContenuto({ ...B, testo: '' })); ant.hidden = !B.dati?.titolo; };
  mostra();
  if (rifai) {
    const vg = (k, t, d) => w.append(socLevetta(t, d, pr[k], v => { pr[k] = v; B = rifai(pr); mostra(); }));
    if (bozza.tipo === 'allenamento') vg('carichi', 'Mostra i chili', 'Il totale sollevato e i record stimati.');
    if (bozza.tipo === 'cardio' && rifai({ ...pr, mappa: 'forma' }).dati.forma)
      w.append(el('h3', 'mic-h', 'Percorso'), ...socPercorso(pr.mappa, v => { pr.mappa = v; B = rifai(pr); mostra(); }));
  }
  w.append(el('h3', 'mic-h', 'Chi lo vede'));
  const nota = el('p', 'hint');
  const dici = () => { nota.textContent = _demo ? 'Sei nella demo: il post lo vedono solo persone finte, e all\'uscita si cancella.'
    : chi === 'io' ? 'Resta su questo telefono.'
    : !reteAccesa() ? 'La community non è ancora aperta: il post resta su questo telefono, e quando apre decidi tu se pubblicarlo.'
      : chi === 'amici' ? 'Lo vedono solo i tuoi amici.' : 'Lo vede chiunque apra il tuo profilo.'; };
  dici();
  w.append(socSegChi(chi, 'Chi lo vede', x => { chi = x; dici(); }), nota);
  const ok = el('button', 'btn wide pri', post || !reteAccesa() ? 'Salva' : 'Pubblica');
  ok.style.marginTop = '10px';
  ok.onclick = async () => {
    const testo = ta.value.trim();
    if (!testo && !B.dati?.titolo) { toast('Scrivi qualcosa'); return; }
    if (chi !== 'io' && reteAccesa() && !reteConto()) { sheetConto(() => sheetPubblica(B, rifai, post)); return; }
    ok.disabled = true;
    const p = post || { id: uid(), ...(B.rif ? { rif: B.rif } : {}), tipo: B.tipo, quando: Date.now() };
    Object.assign(p, { testo, dati: B.dati || {}, chi });
    if (!post) s.post.unshift(p);
    if (B.tipo === 'rango') s.rangoVisto = B.dati.grado;
    save();
    try { await socSpedisci(p); toast(p.inviato ? 'Pubblicato' : 'Salvato'); }
    catch (e) { toast(e.message + ': il post è salvato, lo trovi nel feed'); }
    closeSheet(); apri('#/feed');
  };
  w.append(ok);
  sheet(w);
}

/** Il bottone "Condividi nel feed" dentro il resoconto di una seduta o di un'uscita. */
function socBottone(fai) {
  const b = el('button', 'btn wide'), B = fai(SOC().privacy), gia = SOC().post.some(p => p.rif === B?.rif);
  b.textContent = gia ? 'È nel tuo feed' : 'Condividi nel feed';
  b.style.marginTop = '8px';
  b.onclick = () => { if (gia) { closeSheet(); apri('#/feed'); } else sheetPubblica(B, fai); };
  return b;
}

function sheetPostAzioni(p) {
  const w = el('div'), a = p.autore;
  const via = (t, fn, cls = '') => { const b = el('button', 'btn wide ' + cls, t); b.style.marginTop = '8px'; b.onclick = fn; w.append(b); };
  w.append(el('h2', 'sec', a.io ? 'Il tuo post' : esc(a.nome))); w.lastChild.style.marginTop = '0';
  if (a.io) {
    const mio = SOC().post.find(x => x.id === p.id);
    if (mio) via('Modifica testo e chi lo vede', () => sheetPubblica(mio, null, mio));
    via('Condividi l\'immagine', () => socImmagine(p));
    via('Elimina il post', async () => {
      if (!confirm('Eliminare il post? Si tolgono anche mi piace e commenti.')) return;
      try {
        if (mio) await socTogli(mio); else { await rete('DELETE', '/post/' + p.sid); _feed = null; }
        closeSheet(); route(); toast('Post eliminato');
      } catch (e) { toast(e.message); }
    }, 'danger');
  } else {
    via('Segnala il post', () => sheetSegnala('post', p.sid));
    via('Blocca ' + esc(a.nome), () => socBlocca(a), 'danger');
  }
  sheet(w);
}

/* ------------------------------------------------- l'immagine da mandare fuori */
/** 1080x1350, le stesse tinte della cartolina: per Instagram, o per chi l'app non ce l'ha. */
function socDisegna(p) {
  const W = 1080, H = 1350, M = 84, T = CART_T.scuro, d = { ...(p.dati || {}) }, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), F = '-apple-system, system-ui, "Segoe UI", sans-serif', tenue = 'rgba(255,255,255,.6)';
  x.fillStyle = T.fondo; x.fillRect(0, 0, W, H);
  const righe = (testo, max, quante) => {
    const L = []; let r = '';
    for (const q of String(testo).split(/\s+/)) {
      if (r && x.measureText(r + ' ' + q).width > max) { L.push(r); r = q; } else r = r ? r + ' ' + q : q;
    }
    if (r) L.push(r);
    return L.length > quante ? [...L.slice(0, quante - 1), L[quante - 1] + '…'] : L;
  };
  const scrivi = (testo, font, col, y, alto, quante) => {
    x.font = font + ' ' + F; x.fillStyle = col;
    for (const r of righe(testo, W - M * 2, quante)) { x.fillText(r, M, y, W - M * 2); y += alto; }
    return y;
  };
  let y = scrivi(socUnisci(socNome(), dataEstesa(dkey(new Date(p.quando)))), '500 34px', tenue, M + 34, 46, 1) + 76;
  if (d.titolo) y = scrivi(d.titolo, '700 84px', T.testo, y, 94, 2) - 20;
  if (d.sotto) y = scrivi(d.sotto, '400 38px', tenue, y, 50, 2);
  if (p.testo) y = scrivi(p.testo, '400 42px', T.testo, y + 46, 58, 5);
  if (d.linea) d.forma = socForma(socPuntiLinea(d.linea), 0);
  if (d.forma?.length > 3) {
    const w = Math.max(...d.forma.map(q => q[0])), h = Math.max(...d.forma.map(q => q[1]));
    const s = Math.min((W - M * 2) / (w || 1), (920 - y) / (h || 1)), ox = (W - w * s) / 2;
    if (920 - y > 180) {
      x.strokeStyle = T.pine; x.lineWidth = 13; x.lineCap = x.lineJoin = 'round'; x.beginPath();
      d.forma.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](ox + q[0] * s, y + 20 + q[1] * s)); x.stroke();
    }
  } else for (const r of d.righe || []) y = scrivi(r, '600 38px', T.pine, y + 34, 46, 1) - 24;
  const n = d.numeri || [], largo = (W - M * 2) / (n.length || 1);
  n.forEach((q, i) => {
    x.font = '700 84px ' + F; x.fillStyle = T.testo; x.fillText(q.v, M + largo * i, 1080, largo - 24);
    x.font = '400 34px ' + F; x.fillStyle = tenue; x.fillText(q.l, M + largo * i, 1128, largo - 24);
  });
  logoFirma(x, W, H, { h: 98, margine: 40, testo: T.testo });
  return cv;
}
async function socImmagine(p) {
  // di un'uscita c'e' ancora il percorso vero: la cartolina ha la mappa, la foto e l'adesivo
  const rif = SOC().post.find(x => x.id === p.id)?.rif || '', r = rif.startsWith('cardio:') && Object.values(cardioTutti()).flat().find(x => 'cardio:' + x.id === rif);
  if (r) { sheetCartolina(r); return; }
  const blob = await new Promise(r => socDisegna(p).toBlob(r, 'image/png'));
  if (blob) await logoConsegna(blob, `breek-post-${dkey(new Date(p.quando))}.png`);
  else toast('Non riesco a generare l\'immagine');
}

/* ================================================================== feed */
let _feed = null, _socStato = null;             // { conto, post, fine }, e i numeri di /io

/** Un post del telefono e uno del server hanno la stessa forma da qui in poi. */
const socDiCasa = p => ({ ...p, autore: socIo() });
function socDelServer(p) {
  const io = p.autore.id === SOC().conto?.id;
  return { ...p, sid: p.id, id: io ? p.locale : p.id, autore: io ? { ...p.autore, io: true } : p.autore };
}
/** Il feed: quello del server, piu' i post di casa che il server non ha. */
function socUnisciFeed(locali, server) {
  const visti = new Set(server.filter(p => p.autore.io).map(p => p.id));
  return [...server, ...locali.filter(p => !visti.has(p.id)).map(socDiCasa)].sort((a, b) => b.quando - a.quando);
}
async function socCarica(c, altri = false) {
  const vecchi = altri ? _feed.post : [];
  const r = await rete('GET', '/feed' + (altri ? '?prima=' + vecchi[vecchi.length - 1].quando : ''));
  _feed = { conto: c.id, post: [...vecchi, ...r.post.map(socDelServer)], fine: r.post.length < 20 };
}

async function socAggiorna() {
  if (!reteConto()) return null;
  _socStato = await rete('GET', '/io');
  socPallino();
  // rango, badge e conti cambiano da soli: il profilo si rimanda una volta al giorno
  const s = SOC();
  if (s.daSpedire || s.spedito !== today()) { s.spedito = today(); socSincronizza(); }
  return _socStato;
}
const socSegna = (x, n) => { if (!x) return; if (n) x.dataset.n = n > 99 ? '99' : n; else delete x.dataset.n; };
/** Il numero sulla voce Feed: gli avvisi non letti. */
const socPallino = () => socSegna(document.querySelector('#tabbar a[data-tab="feed"]'), _socStato?.avvisi);

function viewFeed(v) {
  const s = SOC(), c = reteConto();
  const t = el('div', 'card soc-top'), me = el('button', 'soc-a');
  me.append(socVolto(socIo()), el('span', 'grow', `<b>${esc(socNome())}</b><span>${c ? '@' + esc(c.handle) : 'Il tuo profilo'}</span>`));
  me.onclick = () => apri('#/profilo');
  t.append(me);
  const bt = (ic, nome, fn) => {
    const b = el('button', 'soc-i tondo'); b.setAttribute('aria-label', nome);
    b.append(icona(ic, { size: 20 })); b.onclick = fn; t.append(b); return b;
  };
  bt('plus', 'Scrivi un post', () => sheetPubblica({ tipo: 'testo', dati: {} }));
  const am = bt('persone', 'Amici', () => apri('#/amici')), av = c && bt('campanella', 'Avvisi', sheetAvvisi);
  const conti = () => { if (_socStato) { socSegna(am, _socStato.richieste + _socStato.invii); socSegna(av, _socStato.avvisi); } };
  conti();
  v.append(t);
  if (!c) v.append(reteAccesa() ? socInvito() : socChiusa());

  const pp = socProposte();
  if (pp.length) {
    const k = el('div', 'card');
    k.append(el('h2', 'sec', 'Da condividere')); k.lastChild.style.marginTop = '0';
    for (const b of pp) {
      const r = el('div', 'soc-p'), si = el('button', 'btn sm', 'Condividi'), no = el('button', 'soc-i');
      r.append(el('span', 'ic'), el('span', 'grow', `<b>${esc(b.dati.titolo)}</b><span>${b.g === today() ? 'Oggi' : esc(dataEstesa(b.g))}</span>`));
      r.firstChild.append(icona({ allenamento: 'manubrio', cardio: 'corsa' }[b.tipo] || 'medaglia', { size: 19 }));
      si.onclick = () => sheetPubblica(b, socRifai(b));
      no.setAttribute('aria-label', 'Non proporlo più'); no.append(icona('chiudi', { size: 18 }));
      no.onclick = () => {
        s.scartati = [...s.scartati, b.rif].slice(-200);
        if (b.tipo === 'rango') s.rangoVisto = b.dati.grado;
        save(); r.remove(); if (!k.querySelector('.soc-p')) k.remove();
      };
      r.append(si, no); k.append(r);
    }
    v.append(k);
  }

  const lista = el('div'); v.append(lista);
  const prova = async (b, fn) => { b.disabled = true; try { await fn(); } catch (e) { b.disabled = false; toast(e.message); } };
  const disegna = () => {
    lista.innerHTML = '';
    const L = socUnisciFeed(s.post, c && _feed?.conto === c.id ? _feed.post : []);
    if (!L.length) lista.append(el('div', 'card', `<h2 class="sec" style="margin-top:0">Ancora nessun post</h2><p class="muted">${c
      ? 'Qui arrivano gli allenamenti e i traguardi tuoi e dei tuoi amici.'
      : 'Qui stanno gli allenamenti e i traguardi che vuoi raccontare. Li scegli uno per uno, e ne puoi fare un\'immagine da mandare a chi vuoi.'}</p>`));
    for (const p of L) {
      lista.append(socCarta(p));
      if (c && p.autore.io && p.chi !== 'io' && !p.sid && !p.inviato) {
        const b = el('button', 'btn wide', 'Pubblica adesso'); b.style.marginTop = '8px';
        b.onclick = () => prova(b, async () => { await socSpedisci(s.post.find(x => x.id === p.id)); route(); toast('Pubblicato'); });
        lista.lastChild.append(b);
      }
    }
    if (c && _feed && !_feed.fine) {
      const b = el('button', 'btn wide', 'Mostra altri');
      b.onclick = () => prova(b, async () => { await socCarica(c, true); disegna(); });
      lista.append(b);
    }
  };
  disegna();
  if (c) (async () => {
    try {
      await Promise.all([socCarica(c), socAggiorna()]);
      if (lista.isConnected) { disegna(); conti(); }
    } catch (e) { if (lista.isConnected) lista.prepend(el('p', 'note', esc(e.message) + '. Intanto vedi quello che c\'è sul telefono.')); }
  })();
}

/** Finche' il server non c'e': i post restano qui, e il resto si prova nella demo. */
function socChiusa() {
  const c = el('div', 'card');
  c.append(el('h2', 'sec', 'Prova la community')); c.lastChild.style.marginTop = '0';
  c.append(el('p', 'muted', 'Non è ancora aperta, e i tuoi post restano su questo telefono. Nella demo trovi amici finti con cui provare post, mi piace, commenti e schede.'),
    demoBottone());
  return c;
}

function socInvito() {
  const c = el('div', 'card');
  c.append(el('h2', 'sec', 'Allenati con i tuoi amici')); c.lastChild.style.marginTop = '0';
  c.append(el('p', 'muted', 'Con un profilo trovi gli amici, vedi cosa fanno, commenti e vi scambiate schede e piani. L\'app funziona uguale anche senza.'));
  const b = el('button', 'btn wide pri', 'Crea il profilo');
  b.style.marginTop = '10px'; b.onclick = () => sheetConto();
  c.append(b);
  return c;
}

/* ------------------------------------------------------ il post aperto */
async function sheetPost(sid) {
  let p;
  try { p = socDelServer(await rete('GET', '/post/' + sid)); } catch (e) { toast(e.message); return; }
  const w = el('div');
  w.append(socCarta(p, true), el('h3', 'mic-h', p.elenco.length ? 'Commenti' : 'Ancora nessun commento'));
  for (const x of p.elenco) {
    const r = el('div', 'soc-co'), io = x.autore.id === SOC().conto?.id, b = el('button', 'soc-i');
    r.append(socVolto(io ? socIo() : x.autore, 36), el('span', 'grow', `<b>${esc(x.autore.nome)}</b><span class="q">${esc(socQuando(x.quando))}</span><p>${esc(x.testo)}</p>`));
    b.append(icona(x.togli ? 'trash' : 'puntini', { size: 17 }));
    b.setAttribute('aria-label', x.togli ? 'Elimina il commento' : 'Segnala il commento');
    b.onclick = x.togli ? async () => {
      try { await rete('DELETE', '/commenti/' + x.id); _feed = null; sheetPost(sid); } catch (e) { toast(e.message); }
    } : () => sheetSegnala('commento', x.id);
    r.append(b); w.append(r);
  }
  const f = el('form', 'soc-f'), i = el('input'), b = el('button', 'btn pri', 'Invia');
  i.type = 'text'; i.maxLength = 300; i.placeholder = 'Scrivi un commento'; i.enterKeyHint = 'send';
  i.setAttribute('aria-label', 'Scrivi un commento');
  f.append(i, b);
  f.onsubmit = async e => {
    e.preventDefault();
    if (!i.value.trim()) return;
    b.disabled = true;
    try { await rete('POST', `/post/${sid}/commenti`, { testo: i.value.trim() }); _feed = null; await sheetPost(sid); }
    catch (er) { b.disabled = false; toast(er.message); }
  };
  w.append(f);
  foglioDaCapo(w);
}

const SOC_AVVISI = { richiesta: 'ti ha chiesto l\'amicizia', accettata: 'ha accettato la tua richiesta', piace: 'ha messo mi piace al tuo post',
  commento: 'ha commentato il tuo post', invio: 'ti ha mandato una scheda o un piano' };
async function sheetAvvisi() {
  let L;
  try { L = (await rete('GET', '/avvisi')).avvisi; } catch (e) { toast(e.message); return; }
  if (_socStato) { _socStato.avvisi = 0; socPallino(); }
  const w = el('div');
  w.append(el('h2', 'sec', 'Avvisi')); w.lastChild.style.marginTop = '0';
  if (!L.length) w.append(el('p', 'muted', 'Ancora niente: qui arrivano richieste, mi piace, commenti e schede ricevute.'));
  for (const x of L) {
    const r = el('button', 'soc-a riga' + (x.letto ? '' : ' nuovo'));
    r.append(socVolto(x.da, 40), el('span', 'grow', `<b>${esc(x.da.nome)}</b><span>${esc(socUnisci(SOC_AVVISI[x.tipo], socQuando(x.quando)))}</span>`));
    r.onclick = () => {
      if (x.post) return sheetPost(x.post);
      closeSheet(); apri(x.tipo === 'accettata' ? '#/profilo?id=' + encodeURIComponent(x.da.id) : '#/amici');
    };
    w.append(r);
  }
  sheet(w);
}
