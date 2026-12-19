/* Le persone della community: il tuo profilo, quello degli altri, gli amici, la
 * privacy, l'account, e le schede e i piani che ci si scambia.
 *
 * Quello che un amico manda **si affianca, non sostituisce**: passa da
 * `sheetCaricaScambio()`, la stessa porta dei file, che chiede prima di toccare
 * qualcosa. Senza community la stessa scheda va come file in un messaggio.
 */
'use strict';

/** L'utente Instagram, anche incollando l'indirizzo del profilo. Vuoto se non e' valido. */
function socInstagram(x) {
  const m = String(x || '').trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return /^[A-Za-z0-9._]{1,30}$/.test(m) ? m : '';
}
function socLinkInstagram(h) {
  const a = el('a', 'soc-ig');
  a.href = 'https://www.instagram.com/' + encodeURIComponent(h) + '/';
  a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', 'Instagram di ' + h);
  a.append(icona('instagram', { size: 18 }), el('span', null, esc(h)));
  return a;
}
/** In "Chi sei": il collegamento se c'e', altrimenti il modo di metterlo. */
function socRigaInstagram() {
  const h = SOC().instagram;
  if (h) return socLinkInstagram(h);
  const b = el('button', 'soc-ig');
  b.append(icona('instagram', { size: 18 }), el('span', null, 'Aggiungi Instagram'));
  b.onclick = sheetProfiloPubblico;
  return b;
}

/* =============================================================== profilo */
const socParam = n => new URLSearchParams(location.hash.split('?')[1] || '').get(n);
function socIndietro(dove = '#/feed', nome = 'Feed') {
  const b = el('button', 'btn sm soc-ind', '‹ ' + nome);
  b.onclick = () => apri(dove);
  return b;
}
const socTit = (c, t) => { c.append(el('h2', 'sec', t)); c.lastChild.style.marginTop = '0'; return c; };
/** Un bottone largo che aspetta: si spegne mentre lavora, e se va male lo dice. */
function socLargo(t, fn, cls = '') {
  const b = el('button', 'btn wide ' + cls, t);
  b.style.marginTop = '8px';
  b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { toast(e.message); } b.disabled = false; };
  return b;
}

/** La testa di un profilo: la stessa per me, per un amico e per l'anteprima. */
function socTesta(p) {
  const c = el('div', 'card soc-pr');
  c.append(socVolto(p, 96), el('div', 'n', esc(p.nome)));
  if (p.handle) c.append(el('div', 'h', '@' + esc(p.handle)));
  if (p.bio) c.append(el('p', 'b', esc(p.bio)));
  const ig = socInstagram(p.instagram), f = [];
  if (ig) c.append(socLinkInstagram(ig));
  if (p.rango?.nome) f.push(`<span><b>${esc(p.rango.nome)}</b>rango</span>`);
  if (p.allenamenti != null) f.push(`<span><b>${nf(+p.allenamenti)}</b>allenamenti</span>`);
  if (f.length) c.append(el('div', 'soc-n', f.join('')));
  if (p.badge?.length) {
    const g = el('div', 'soc-bd');
    for (const b of p.badge) {
      const x = el('span');
      x.append(socMedaglia(b, 44), el('span', null, esc(b.nome)));
      g.append(x);
    }
    c.append(g);
  }
  return c;
}

let _socOcchi = 'amici';
function viewProfilo(v) {
  const id = socParam('id'), s = SOC();
  v.append(socIndietro());
  const posto = el('div'); v.append(posto);
  if (id && id !== s.conto?.id) { socProfiloDi(posto, id); return; }

  const az = el('div', 'soc-az');
  for (const [t, fn] of [['Modifica', sheetProfiloPubblico], ['Privacy', () => apri('#/privacy')]]) {
    const b = el('button', 'btn', t); b.onclick = fn; az.append(b);
  }
  const seg = el('div', 'seg');
  seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Con gli occhi di chi');
  for (const [k, n] of [['amici', 'Visto dagli amici'], ['tutti', 'Visto da tutti']]) {
    const b = el('button', null, n);
    b.setAttribute('aria-pressed', String(_socOcchi === k));
    b.onclick = () => { _socOcchi = k; route(); };
    seg.append(b);
  }
  const sotto = el('div');
  posto.append(az, seg, sotto);
  socPezzi().then(z => {
    if (!sotto.isConnected) return;
    const amici = _socOcchi === 'amici';
    sotto.append(socTesta({ nome: socNome(), handle: s.conto?.handle, ...z.tutti, ...(amici ? z.amici : {}) }));
    const L = s.post.filter(x => x.chi === 'tutti' || (amici && x.chi === 'amici'));
    for (const x of L) sotto.append(socCarta(socDiCasa(x)));
    if (!L.length) sotto.append(el('p', 'note', amici ? 'Gli amici qui non vedono nessun post.' : 'Chi non è tra i tuoi amici qui non vede nessun post.'));
  });
}

async function socProfiloDi(posto, id) {
  let p;
  try { p = await rete('GET', '/utente/' + encodeURIComponent(id)); }
  catch (e) { posto.append(el('div', 'card', `<p class="muted">${esc(e.message)}</p>`)); return; }
  if (!posto.isConnected) return;
  const R = { nessuno: 'Aggiungi agli amici', chiesta: 'Ritira la richiesta', 'da accettare': 'Accetta la richiesta', amici: 'Manda una scheda' };
  const az = el('div', 'soc-az'), b = el('button', 'btn' + (p.rapporto === 'chiesta' ? '' : ' pri'), R[p.rapporto]), alt = el('button', 'btn', 'Altro');
  b.onclick = async () => {
    if (p.rapporto === 'amici') return sheetManda(p);
    b.disabled = true;
    try { await rete(p.rapporto === 'chiesta' ? 'DELETE' : 'POST', '/amici/' + p.id); _feed = null; route(); }
    catch (e) { b.disabled = false; toast(e.message); }
  };
  alt.onclick = () => {
    const w = socTit(el('div'), esc(p.nome));
    if (p.rapporto === 'amici') w.append(socLargo('Togli dagli amici', async () => {
      if (!confirm(`Togliere ${p.nome} dagli amici?`)) return;
      await rete('DELETE', '/amici/' + p.id); _feed = null; closeSheet(); route();
    }));
    w.append(socLargo('Segnala il profilo', () => sheetSegnala('persona', p.id)), socLargo('Blocca ' + esc(p.nome), () => socBlocca(p), 'danger'));
    sheet(w);
  };
  az.append(b, alt);
  posto.append(socTesta(p), az);
  for (const x of p.post) posto.append(socCarta(socDelServer(x)));
  if (!p.post.length) posto.append(el('p', 'note', p.rapporto === 'amici' ? 'Non ha ancora pubblicato niente.' : 'Nessun post visibile a tutti.'));
}

function sheetProfiloPubblico() {
  const s = SOC(), w = socTit(el('div'), 'Il tuo profilo');
  const campo = (id, lab, val, x = '') => {
    const f = el('div', 'field', `<label for="sp-${id}">${lab}</label><input type="text" id="sp-${id}" value="${esc(val || '')}" ${x}>`);
    w.append(f); return f.querySelector('input');
  };
  const senza = 'autocapitalize="none" autocorrect="off" spellcheck="false"';
  const n = campo('nome', 'Nome', socNome(), 'maxlength="40" autocomplete="name"');
  const h = reteConto() ? campo('handle', 'Nome utente', s.conto.handle, 'maxlength="20" ' + senza) : null;
  const b = campo('bio', 'Due righe su di te', s.bio, 'maxlength="140"');
  const i = campo('ig', 'Instagram', s.instagram, 'placeholder="il tuo nome utente" ' + senza);
  if (s.privacy.instagram === 'io') w.append(el('p', 'hint', 'Instagram lo vedi solo tu, finché non scegli chi altro in Privacy.'));
  w.append(socLargo('Salva', async () => {
    const ig = socInstagram(i.value), nome = n.value.trim();
    if (i.value.trim() && !ig) throw new Error('Il nome Instagram non è valido');
    if (nome.length < 2) throw new Error('Scrivi un nome di almeno due lettere');
    const nuovo = h?.value.trim().replace(/^@/, '').toLowerCase();
    if (h && nuovo !== s.conto.handle) {          // puo' essere gia' preso: prima si chiede, poi si scrive qui
      await rete('PUT', '/io', { handle: nuovo, nome, trovabile: s.privacy.trovabile, ...await socPezzi() });
      s.conto.handle = nuovo;
    }
    s.nome = nome; s.bio = b.value.trim(); s.instagram = ig;
    save(); closeSheet(); route(); socSincronizza(); toast('Salvato');
  }, 'pri'));
  sheet(w);
}

/* =============================================================== privacy */
function viewPrivacy(v) {
  const s = SOC(), pr = s.privacy;
  v.append(socIndietro('#/profilo', 'Profilo'));
  const carta = (t, d) => { const c = socTit(el('div', 'card'), t); if (d) c.append(el('p', 'muted', d)); v.append(c); return c; };
  const cambia = (k, x) => { pr[k] = x; save(); socSincronizza(); };

  const c1 = carta('Chi vede cosa', 'Vale per il profilo e per i prossimi post. Di ogni post scegli comunque sul momento.');
  for (const [k, t] of [['allenamenti', 'Allenamenti'], ['traguardi', 'Traguardi e rango'], ['foto', 'Foto del profilo'], ['instagram', 'Instagram']]) {
    const f = el('div', 'soc-priv', `<span>${t}</span>`);
    f.append(socSegChi(pr[k], t, x => cambia(k, x)));
    c1.append(f);
  }
  c1.append(el('p', 'hint', 'Il nome, il nome utente e le due righe su di te li vede chiunque apra il tuo profilo.'));

  carta('Nei tuoi allenamenti').append(
    socLevetta('Mostra i chili', 'Il totale sollevato e i record stimati. Senza, si vedono serie e ripetizioni.', pr.carichi, x => cambia('carichi', x)),
    el('h3', 'mic-h', 'Percorso delle uscite'), ...socPercorso(pr.mappa, x => cambia('mappa', x)));
  carta('Mappe').append(
    socLevetta('Mostra le strade', 'Arrivano da OpenFreeMap, che vede la zona che guardi e il tuo indirizzo di rete, non il percorso né chi sei.', mapSi(), x => { S.settings.mappe = x; save(); }));
  carta('Farsi trovare').append(
    socLevetta('Compari nella ricerca', 'Chi cerca il tuo nome ti trova e può chiederti l\'amicizia. Spento, puoi comunque cercare tu.', pr.trovabile, x => cambia('trovabile', x)));
  carta('Non si condividono mai', 'Peso, misure e composizione, foto dei progressi, diario e calorie, sonno, ciclo, dolori e infortuni. Non c\'è un interruttore: restano sul telefono.');

  const n = s.post.filter(p => p.chi !== 'io').length;
  const c4 = carta('I post già fatti', n ? `${nf(n)} ${n === 1 ? 'post non è' : 'post non sono'} «Solo io».` : 'Sono tutti «Solo io», o non ce ne sono.');
  if (n) c4.append(socLargo('Rendili tutti «Solo io»', async () => {
    if (!confirm('Nascondere tutti i post? Mi piace e commenti si perdono.')) return;
    if (reteConto()) await rete('DELETE', '/post');
    for (const p of s.post) { p.chi = 'io'; p.inviato = false; }
    _feed = null; save(); route(); toast('Adesso li vedi solo tu');
  }));
  if (reteConto()) v.append(socCartaConto());
}

function socCartaConto() {
  const s = SOC(), c = socTit(el('div', 'card'), 'Account');
  c.append(el('p', 'muted', `@${esc(s.conto.handle)}. L'accesso sta su questo telefono e nel backup: non dare il backup a nessuno.`));
  c.append(socLargo('Persone bloccate', async () => {
    const L = (await rete('GET', '/blocchi')).persone, w = socTit(el('div'), 'Persone bloccate');
    if (!L.length) w.append(el('p', 'muted', 'Nessuna.'));
    for (const p of L) {
      const r = el('div', 'soc-r'), b = el('button', 'btn sm', 'Sblocca');
      r.append(socVolto(p, 40), el('span', 'grow', `<b>${esc(p.nome)}</b><span>@${esc(p.handle)}</span>`), b);
      b.onclick = async () => { try { await rete('DELETE', '/blocchi/' + p.id); r.remove(); } catch (e) { toast(e.message); } };
      w.append(r);
    }
    sheet(w);
  }));
  c.append(socLargo('Scarica quello che il server sa di te', async () =>
    download('breek-account-' + today() + '.json', JSON.stringify(await rete('GET', '/io/dati'), null, 1), 'application/json')));
  c.append(socLargo('Elimina l\'account', async () => {
    if (!confirm('Eliminare l\'account? Profilo, post, commenti, mi piace e amicizie si cancellano subito dal server, e non si torna indietro. Il diario e le schede sul telefono restano.')) return;
    await rete('DELETE', '/io');
    delete s.conto; delete s.daSpedire;
    for (const p of s.post) p.inviato = false;
    _feed = _socStato = null; socPallino(); save(); apri('#/feed'); toast('Account eliminato');
  }, 'danger'));
  return c;
}

/* ================================================================ account */
function sheetConto(poi = null) {
  const s = SOC(), w = socTit(el('div'), 'Crea il profilo');
  let eta = false, trova = s.privacy.trovabile;
  w.append(el('p', 'muted', 'Niente email e niente password. L\'accesso resta su questo telefono e nel tuo backup: se perdi tutti e due, l\'account non si recupera.'),
    el('div', 'field', `<label for="sc-n">Nome</label><input type="text" id="sc-n" maxlength="40" autocomplete="name" value="${esc(socNome())}">`),
    el('div', 'field', '<label for="sc-h">Nome utente</label><input type="text" id="sc-h" maxlength="20" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="per esempio mario.rossi">'),
    socLevetta('Compari nella ricerca', 'Così gli amici ti trovano per nome. Si cambia quando vuoi.', trova, x => { trova = x; }),
    socLevetta('Ho almeno 14 anni', 'È l\'età minima per la community.', eta, x => { eta = x; }),
    el('p', 'hint', 'Pubblica solo cose tue e tratta bene gli altri: insulti e spam si segnalano e si tolgono.'));
  w.append(socLargo('Crea', async () => {
    if (!eta) throw new Error('Per la community servono almeno 14 anni');
    const nome = w.querySelector('#sc-n').value.trim();
    const { id, handle, chiave } = await rete('POST', '/conto', { nome, handle: w.querySelector('#sc-h').value.trim(), eta14: true });
    s.conto = { id, handle, chiave }; s.nome = nome; s.privacy.trovabile = trova; save();
    await socSincronizza();
    toast('Profilo creato');
    if (poi) poi(); else { closeSheet(); apri('#/privacy'); }
  }, 'pri'));
  sheet(w);
}

/* ================================================================== amici */
/** Una persona in una lista: il tocco apre il profilo, i bottoni fanno il resto. */
function socPersona(p, ...azioni) {
  const r = el('div', 'soc-r'), b = el('button', 'soc-a');
  b.append(socVolto(p, 40), el('span', 'grow', `<b>${esc(p.nome)}</b><span>@${esc(p.handle)}</span>`));
  b.onclick = () => { closeSheet(); apri('#/profilo?id=' + encodeURIComponent(p.id)); };
  r.append(b);
  for (const [t, fn, pri] of azioni) {
    const x = el('button', 'btn sm' + (pri ? ' pri' : ''), t);
    x.onclick = async () => { x.disabled = true; try { await fn(); } catch (e) { toast(e.message); } x.disabled = false; };
    r.append(x);
  }
  return r;
}

function viewAmici(v) {
  v.append(socIndietro());
  const m = socLargo('Manda una scheda o il piano', () => sheetManda());
  if (!reteConto()) {
    if (reteAccesa()) v.append(socInvito());
    else {
      const c = socTit(el('div', 'card'), 'Cerca amici');
      c.append(el('p', 'muted', 'La community non è ancora aperta, quindi non c\'è ancora nessuno da cercare. Schede e piano puoi già mandarli con un messaggio.'), demoBottone());
      v.append(c);
    }
    const r = el('button', 'btn wide', 'Apri una scheda ricevuta');
    r.style.marginTop = '8px';
    r.onclick = () => scegliFile('.json,application/json', async f => {
      try { sheetCaricaScambio(retePulisci(JSON.parse(await f.text()))); } catch { toast('File non valido'); }
    });
    v.append(m, r);
    return;
  }

  const c = el('div', 'card'), i = el('input', 'soc-q'), out = el('div');
  i.type = 'search'; i.placeholder = 'Cerca un nome o un nome utente'; i.autocapitalize = 'none';
  i.setAttribute('aria-label', 'Cerca amici');
  let t = 0, giro = 0;
  // non passa da route(): la tastiera si chiuderebbe a ogni lettera
  i.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
    const q = i.value.trim(), g = ++giro;
    if (q.replace('@', '').length < 2) { out.innerHTML = ''; return; }
    try {
      const L = (await rete('GET', '/cerca?q=' + encodeURIComponent(q))).persone;
      if (g !== giro) return;
      out.innerHTML = '';
      for (const p of L) out.append(socPersona(p));
      if (!L.length) out.append(el('p', 'muted', 'Nessuno con questo nome. Chi non vuole farsi trovare non compare.'));
    } catch (e) { toast(e.message); }
  }, 350); };
  c.append(i, out);
  const posto = el('div');
  v.append(c, posto, m);
  (async () => {
    let A, I;
    try { [A, I] = await Promise.all([rete('GET', '/amici'), rete('GET', '/invii')]); }
    catch (e) { posto.append(el('p', 'note', esc(e.message))); return; }
    const gruppo = (tit, L, fn) => { if (!L.length) return; const g = socTit(el('div', 'card'), tit); for (const x of L) g.append(fn(x)); posto.append(g); };
    const cambia = async (come, p) => { await rete(come, '/amici/' + p.id); _feed = null; route(); };
    gruppo('Richieste', A.ricevute, p => socPersona(p, ['Rifiuta', () => cambia('DELETE', p)], ['Accetta', () => cambia('POST', p), true]));
    gruppo('Schede e piani ricevuti', I.invii, x => {
      const r = el('div', 'soc-r'), ap = el('button', 'btn sm pri', 'Apri'), no = el('button', 'soc-i');
      no.setAttribute('aria-label', 'Elimina'); no.append(icona('trash', { size: 17 }));
      r.append(socVolto(x.da, 40), el('span', 'grow', `<b>${esc(x.titolo)}</b><span>${esc(x.da.nome)}, ${esc(socQuando(x.quando))}</span>`), ap, no);
      ap.onclick = async () => { try { sheetCaricaScambio(retePulisci((await rete('GET', '/invii/' + x.id)).contenuto)); } catch (e) { toast(e.message); } };
      no.onclick = async () => { try { await rete('DELETE', '/invii/' + x.id); r.remove(); } catch (e) { toast(e.message); } };
      return r;
    });
    gruppo('Amici', A.amici, p => socPersona(p, ['Manda', () => sheetManda(p)]));
    gruppo('Richieste inviate', A.inviate, p => socPersona(p, ['Ritira', () => cambia('DELETE', p)]));
    if (!A.amici.length && !A.ricevute.length) posto.append(el('p', 'note', 'Ancora nessuno tra gli amici: cerca qualcuno qui sopra.'));
  })();
}

/* ------------------------------------------------- schede e piani fra amici */
/** Una scheda sola, con gli esercizi tuoi che le servono. */
function socPaccoScheda(id) {
  const f = fileScambio(['schede']), p = f.parti.schede;
  p.schede = p.schede.filter(x => x.id === id).map(({ archiviata, ...x }) => x);
  const usati = new Set(p.schede.flatMap(x => (x.esercizi || []).map(e => e.ex)));
  p.esercizi = p.esercizi.filter(e => usati.has(e.id));
  p.esec = Object.fromEntries(Object.entries(p.esec).filter(([k]) => usati.has(k)));
  return { ...f, da: socNome() };
}

/** Cosa mando, e a chi. Senza community va come file in un messaggio. */
function sheetManda(a = null) {
  const w = socTit(el('div'), a ? 'Manda a ' + esc(a.nome) : 'Cosa vuoi mandare');
  const voce = (ic, t, d, fa) => {
    const b = el('button', 'nav-r', `<span class="ic"></span><span class="body"><span class="t">${esc(t)}</span><span class="d">${esc(d)}</span></span><span class="go">›</span>`);
    b.querySelector('.ic').append(icona(ic, { size: 19 }));
    b.onclick = () => a ? socManda(a, t, fa()).catch(e => toast(e.message)) : sheetAChi(t, fa());
    w.append(b);
  };
  for (const x of schedeVive()) voce('manubrio', x.nome, `${(x.esercizi || []).length} esercizi`, () => socPaccoScheda(x.id));
  if (usaPiano() && contiScambio(fileScambio(['dieta']).parti).length)
    voce('utensils', 'Il piano alimentare', 'Ricette, settimana, target e integratori. Non il diario e non il peso.', () => ({ ...fileScambio(['dieta']), da: socNome() }));
  if (!w.querySelector('.nav-r')) w.append(el('p', 'muted', 'Non hai ancora schede né un piano da mandare.'));
  sheet(w);
}
async function socManda(a, titolo, contenuto) {
  await rete('POST', '/invii/' + a.id, { titolo, contenuto });
  closeSheet(); toast('Mandata a ' + a.nome);
}
async function sheetAChi(titolo, pacco) {
  const nome = titolo.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'scheda';
  const file = () => logoConsegna(new Blob([JSON.stringify(pacco, null, 1)], { type: 'application/json' }), `breek-${nome}.json`);
  if (!reteConto()) return file();
  let L = [];
  try { L = (await rete('GET', '/amici')).amici; } catch (e) { toast(e.message); }
  const w = socTit(el('div'), 'A chi');
  for (const p of L) w.append(socPersona(p, ['Manda', () => socManda(p, titolo, pacco), true]));
  w.append(socLargo('Con un\'altra app', file));
  sheet(w);
}

/* ------------------------------------------------------ segnalare, bloccare */
function sheetSegnala(cosa, rif) {
  const w = socTit(el('div'), 'Cosa c\'è che non va?');
  w.append(el('p', 'muted', 'Chi ha scritto non viene a sapere chi ha segnalato.'));
  for (const [m, t] of [['offensivo', 'È offensivo o violento'], ['spam', 'È spam'], ['falso', 'Finge di essere qualcun altro'], ['altro', 'Altro']])
    w.append(socLargo(t, async () => { await rete('POST', '/segnala', { cosa, rif, motivo: m }); closeSheet(); toast('Segnalato, grazie'); }));
  sheet(w);
}
async function socBlocca(a) {
  if (!confirm(`Bloccare ${a.nome}? Non vi vedrete più: né profilo, né post, né commenti. Non riceve nessun avviso.`)) return;
  try { await rete('POST', '/blocchi/' + a.id); _feed = null; closeSheet(); apri('#/feed'); toast('Persona bloccata'); }
  catch (e) { toast(e.message); }
}
