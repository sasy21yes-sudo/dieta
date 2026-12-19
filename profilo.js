/* Chi sei, a colpo d'occhio: la foto nella cornice del rango, e i badge.
 *
 * La cornice non e' un premio che si compra o si sceglie: e' il rango di
 * adesso (`rangoAttuale()`), quindi sale e scende con la costanza. I badge
 * invece sono fatti accaduti, e **non si perdono**: quando uno si prende, la
 * data finisce in `S.badge.presi` e da li' non si ricalcola piu'.
 *
 * La foto del profilo sta in IndexedDB con le altre (`tipo: 'profilo'`), una
 * per profilo: non esce dal telefono, non va all'assistente, e si salva con
 * l'export delle foto.
 *
 * Le tinte di cornici e badge sono **materiali** — terracotta, bronzo, marmo,
 * oro — e stanno solo li': non vogliono dire "bene" o "fuori target".
 */
'use strict';

/* ------------------------------------------------------------- la foto */
const fotoProfiloId = () => 'profilo:' + (profili().attivo || 'principale');
let _fotoProf = null;                  // { id, url }: url null = non c'e'

async function fotoProfiloUrl() {
  const id = fotoProfiloId();
  if (_fotoProf?.id === id) return _fotoProf.url;
  const f = await fotoDi(id);
  _fotoProf = { id, url: f?.blob ? URL.createObjectURL(f.blob) : null };
  return _fotoProf.url;
}
/** Dopo averla cambiata, tolta o rimessa da un file. */
function fotoProfiloScorda() {
  if (_fotoProf?.url) URL.revokeObjectURL(_fotoProf.url);
  _fotoProf = null;
}

function fotoProfiloScegli() {
  scegliFile('image/*', async file => {
    try {
      const { blob, w, h } = await comprimi(file, 900);
      alliApri([{ id: fotoProfiloId(), tipo: 'profilo', giorno: today(), posa: null, blob, w, h, peso: null }],
        0, false, { tondo: true, nuovo: true });
    } catch { toast('Non riesco a leggere l\'immagine'); }
  });
}

/**
 * Qui non si aspetta l'archivio. iOS apre la galleria solo **dentro** il tocco:
 * un `await` su IndexedDB prima del click, e il tocco non fa niente, senza
 * errori. Se la foto c'e' lo sa gia' il medaglione che si sta toccando.
 */
function sheetFotoProfilo() {
  if (_fotoProf?.id === fotoProfiloId() && !_fotoProf.url) { fotoProfiloScegli(); return; }
  const w = el('div');
  w.append(el('h2', 'sec', 'Foto del profilo'));
  w.lastChild.style.marginTop = '0';
  const b = (t, cls, fn) => {
    const x = el('button', 'btn wide ' + cls, t);
    x.style.marginTop = '8px'; x.onclick = fn; w.append(x);
  };
  b('Scegline un\'altra', 'pri', fotoProfiloScegli);
  b('Inquadrala meglio', '', async () => {
    const f = await fotoDi(fotoProfiloId()).catch(() => null);
    if (f) alliApri([f], 0, false, { tondo: true }); else toast('Non c\'è ancora una foto');
  });
  b('Togli la foto', '', async () => {
    await fotoElimina(fotoProfiloId()); fotoProfiloScorda(); closeSheet(); route(); toast('Foto tolta');
  });
  w.append(el('p', 'note', 'Resta su questo telefono. Si salva insieme alle altre foto, non nel backup del diario.'));
  sheet(w);
}

/* ---------------------------------------------------------- la cornice */
/** Un punto a `g` gradi dall'alto, in senso orario, nel quadrato 200 x 200. */
const corPunto = (r, g) => {
  const a = (g - 90) * Math.PI / 180;
  return [(100 + r * Math.cos(a)).toFixed(2), (100 + r * Math.sin(a)).toFixed(2)];
};

/** La greca, piegata in cerchio fra i raggi `a` e `b`. */
function corGreca(a, b, n) {
  const u = 360 / n, p = (x, y) => corPunto(a + (b - a) * y, x).join(' ');
  // gli archi si fanno a pezzetti: un segmento solo taglierebbe la curva
  const lungo = (x0, x1, y) => [1, 2, 3].map(i => 'L ' + p(x0 + (x1 - x0) * i / 3, y)).join(' ');
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = i * u, X = f => x + u * f;
    d += `M ${p(X(1), 0)} ${lungo(X(1), X(0), 0)} L ${p(X(0), 1)} ${lungo(X(0), X(.7), 1)} `
      + `L ${p(X(.7), .38)} ${lungo(X(.7), X(.36), .38)} `;
  }
  return d;
}

/** Una foglia d'ulivo: lunga `l`, dal punto a raggio `r`, piegata di `inc`. */
function corFoglia(r, g, l, inc) {
  const [x, y] = corPunto(r, g);
  const w = l * .24;
  return `<path transform="translate(${x} ${y}) rotate(${(g + inc).toFixed(1)})" `
    + `d="M 0 0 C ${w} ${-l * .3} ${w} ${-l * .75} 0 ${-l} C ${-w} ${-l * .75} ${-w} ${-l * .3} 0 0 Z"/>`;
}

/** La corona: due rami che salgono dal basso e non si chiudono in cima. */
function corCorona(r, l, n) {
  let s = '';
  for (const v of [1, -1]) for (let i = 0; i < n; i++) {
    const g = v * (176 - i * (158 / n)), q = l * (1 - .28 * i / n);
    s += corFoglia(r, g, q, v * -52) + corFoglia(r, g, q * .86, v * -118);
    if (i % 3 === 1) {
      const [x, y] = corPunto(r + l * .34, g - v * 5);
      s += `<circle class="c2" cx="${x}" cy="${y}" r="2.6"/>`;
    }
  }
  return s;
}

/**
 * La cornice di un grado, da 0 (ancora nessun rango) a 7. Da piccola la greca
 * diventa rumore: sotto i 72 px resta una fascia piena.
 */
function corniceSVG(grado, dim) {
  const fine = dim >= 72;
  const anello = (r, w, c = 'c1') => `<circle class="${c} l" cx="100" cy="100" r="${r}" stroke-width="${w}"/>`;
  const greca = (a, b, n, w) => fine
    ? `<path class="c1 l" stroke-width="${w}" stroke-linejoin="miter" d="${corGreca(a, b, n)}"/>`
    : anello((a + b) / 2, b - a + w);
  const perle = (r, n, q, c = 'c1') => Array.from({ length: n }, (_, i) => {
    const [x, y] = corPunto(r, i * 360 / n);
    return `<circle class="${c}" cx="${x}" cy="${y}" r="${q}"/>`;
  }).join('');
  const punte = (a, b, n) => Array.from({ length: n }, (_, i) => {
    const g = i * 360 / n, m = 180 / n * .8;
    return `<path class="c1" d="M ${corPunto(a, g - m).join(' ')} L ${corPunto(b, g).join(' ')} L ${corPunto(a, g + m).join(' ')} Z"/>`;
  }).join('');
  const disegni = [
    () => `<circle class="c0 l" cx="100" cy="100" r="80" stroke-width="3"/>`,
    () => anello(80, 8),
    () => anello(78, 4) + perle(90, fine ? 36 : 20, fine ? 4 : 6),
    () => anello(77, 2.5) + greca(82, 93, 24, 2.6) + anello(98, 2.5),
    () => anello(77, 2.5) + greca(82, 93, 24, 2.6) + anello(98, 2.5)
      + perle(88, 5, 11.5) + perle(88, 5, 7, 'c2') + perle(88, 5, 3),
    () => anello(79, 7) + greca(85.5, 91.5, 30, 1.8) + punte(93, 99.5, 40),
    () => anello(77, 3) + `<g class="c1">${corCorona(88, 19, 11)}</g>`,
    () => punte(80, 99.5, 24) + `<circle class="c3 l" cx="100" cy="100" r="82" stroke-width="13"/>`
      + anello(77, 3) + greca(80, 86, 30, 1.8) + `<g class="c1 orlo">${corCorona(91, 16, 12)}</g>`
  ];
  return `<svg viewBox="0 0 200 200" class="cor cor-${grado}" aria-hidden="true">${disegni[grado]()}</svg>`;
}

/** La foto (o la sagoma) dentro la cornice del grado. */
function medaglione(grado, dim, { foto = true } = {}) {
  const m = el('span', 'md');
  m.style.width = m.style.height = dim + 'px';
  const t = el('span', 'md-f');
  t.append(icona('persona', { size: Math.round(dim * .34) }));
  m.append(t);
  m.insertAdjacentHTML('beforeend', corniceSVG(grado, dim));
  if (foto) {
    const metti = u => { if (u) t.innerHTML = `<img src="${u}" alt="">`; };
    // gia' letta: si disegna subito, senza il lampo della sagoma
    if (_fotoProf?.id === fotoProfiloId()) metti(_fotoProf.url);
    else fotoProfiloUrl().then(metti).catch(() => {});
  }
  return m;
}

/** Un foglio che ne sostituisce un altro si apre dall'alto, non a meta'. */
function foglioDaCapo(w) {
  sheet(w);
  for (let n = w; n && n !== document.body; n = n.parentElement) n.scrollTop = 0;
}

/* ------------------------------------------------------------- i badge */
const BADGE_MAX = 3;
const BADGE_IC = { pesate: 'andamento', fila: 'fiamma', sedute: 'manubrio', schede: 'list',
  forza: 'montagna', sfide: 'check', punti: 'medaglia', foto: 'fotocamera', vita: 'metro',
  prodotti: 'etichetta', sim: 'corsa', backup: 'copie' };

/** Il metallo di un badge: il primo del suo genere e' bronzo, il terzo oro. */
function badgeLivello(t) {
  return Math.min(3, 1 + (SF?.traguardi || []).filter(x => x.tipo === t.tipo && x.soglia < t.soglia).length);
}

function badgeMedaglia(t, dim = 54) {
  const m = el('span', 'bd ' + (t.preso ? 'bd-' + badgeLivello(t) : 'bd-no'));
  m.style.width = m.style.height = dim + 'px';
  m.append(icona(BADGE_IC[t.tipo] || 'medaglia', { size: Math.round(dim * .42) }));
  return m;
}

/** Quelli in mostra: i tuoi, o i piu' preziosi finche' non scegli. */
function badgeVetrina(L = traguardi()) {
  const presi = L.filter(t => t.preso), ids = S.badge?.vetrina;
  if (ids) return ids.map(id => presi.find(t => t.id === id)).filter(Boolean);
  return presi.sort((a, b) => badgeLivello(b) - badgeLivello(a)
    || String(b.quando || '').localeCompare(String(a.quando || ''))).slice(0, BADGE_MAX);
}

/** Mette o toglie un badge dalla vetrina. Al quarto esce il primo entrato. */
function badgeMostra(id, si) {
  const ora = badgeVetrina().map(t => t.id).filter(x => x !== id);
  S.badge = { ...(S.badge || {}), vetrina: si ? [...ora, id].slice(-BADGE_MAX) : ora };
  save();
}

/** La misura di un badge non ancora preso, in parole. */
function badgeManca(t) {
  const dec = t.tipo === 'vita' || t.tipo === 'forza' ? 1 : 0;
  const u = t.tipo === 'vita' ? ' cm' : t.tipo === 'forza' ? '%' : '';
  // per difetto: "30 su 30" e il badge che non c'e' sarebbe una contraddizione
  const v = Math.floor(t.val * 10 ** dec) / 10 ** dec;
  return `${nf(v, dec)}${u} su ${nf(t.soglia)}${u}`;
}

function badgeBottone(t, dim, fn) {
  const b = el('button', 'bd-b' + (t.preso ? '' : ' no'));
  b.append(badgeMedaglia(t, dim), el('span', 'n', esc(t.n)));
  if (!t.preso) b.append(el('span', 'q', badgeManca(t)));
  b.onclick = fn;
  return b;
}

function sheetBadge() {
  const L = traguardi(), w = el('div');
  const presi = L.filter(t => t.preso), altri = L.filter(t => !t.preso).sort((a, b) => b.quota - a.quota);
  w.append(el('h2', 'sec', 'I tuoi badge'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted', `${presi.length} su ${L.length}. Toccane uno per metterlo in mostra, fino a tre.`));
  const griglia = X => {
    const g = el('div', 'bd-g');
    for (const t of X) g.append(badgeBottone(t, 58, () => sheetBadgeUno(t.id)));
    w.append(g);
  };
  if (presi.length) griglia(presi);
  if (altri.length) { w.append(el('h3', 'mic-h', 'Ancora da prendere')); griglia(altri); }
  foglioDaCapo(w);
}

function sheetBadgeUno(id) {
  const t = traguardi().find(x => x.id === id);
  if (!t) return;
  const w = el('div', 'bd-uno');
  w.append(badgeMedaglia(t, 112), el('h2', 'sec', esc(t.n)), el('p', 'muted', esc(t.d)));
  if (t.preso) {
    if (t.quando) w.append(el('p', 'q', `Preso ${esc(dataEstesa(t.quando))}`));
    w.append(socBottone(() => socDaBadge(t)));
    const c = badgeVetrina().some(x => x.id === id);
    const b = el('button', 'btn wide' + (c ? '' : ' pri'), c ? 'Togli dalla vetrina' : 'Metti in mostra');
    b.onclick = () => { badgeMostra(id, !c); route(); sheetBadge(); };
    w.append(b);
  } else {
    w.append(el('span', 'bd-t', `<i style="width:${(t.quota * 100).toFixed(1)}%"></i>`), el('p', 'q', badgeManca(t)));
  }
  const i = el('button', 'btn wide', 'Tutti i badge');
  i.onclick = sheetBadge;
  w.append(i);
  foglioDaCapo(w);
}

/* ---------------------------------------------------------- la scala */
function sheetScala(k = today()) {
  const r = rangoAttuale(k), w = el('div');
  w.append(el('h2', 'sec', 'La scala degli atleti'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted', r.ok
    ? `Negli ultimi ${RANGO_GG} giorni hai il ${Math.floor(r.quota * 100)}% dei punti possibili${r.persi >= .5 ? ', tolti quelli delle settimane negative' : ''}.`
    : 'Il rango è la quota di punti presi su quelli possibili negli ultimi 28 giorni.'));
  RANGHI.forEach((x, i) => {
    const g = RANGHI.length - i, ora = r.ok && g === r.grado;
    const riga = el('div', 'sc-r' + (ora ? ' ora' : ''));
    riga.append(medaglione(g, 76, { foto: ora }));
    riga.append(el('div', 'b', `<b>${x.n}</b><span class="d">${esc(x.d)}</span>
      <span class="q">${ora ? 'Sei qui' : x.min ? `dal ${Math.round(x.min * 100)}% dei punti` : 'da qui si parte'}</span>`));
    w.append(riga);
  });
  const b = el('button', 'btn wide', 'Le tue settimane e i punti');
  b.style.marginTop = '14px';
  b.onclick = () => { sheetRango(k); foglioDaCapo($('#sheet-body').firstChild); };
  w.append(b);
  foglioDaCapo(w);
}

/* ------------------------------------------------------- il riepilogo */
function cardRiepilogo(k = today()) {
  const r = rangoAttuale(k), c = el('div', 'card rie');

  const f = el('button', 'rie-f');
  f.setAttribute('aria-label', 'Cambia la foto del profilo');
  f.append(medaglione(r.ok ? r.grado : 0, 168));
  const p = el('span', 'rie-c');
  p.append(icona('fotocamera', { size: 17 }));
  f.append(p);
  f.onclick = sheetFotoProfilo;
  c.append(f, el('div', 'rie-n', esc(D.profilo.nome)), socRigaInstagram());

  const g = el('button', 'rie-r', `<b>${r.ok ? r.nome : 'Ancora nessun rango'}</b><span class="go" aria-hidden="true">›</span>`);
  g.onclick = () => sheetScala(k);
  c.append(g);
  c.append(el('p', 'rie-d', rangoFrase(r)));

  const all = new Set([...Object.keys(S.log), ...Object.keys(S.palestra?.sessioni || {})]);
  const num = [[loggedDays().length, 'giorni registrati'], [[...all].filter(allenatoIl).length, 'allenamenti'],
    [streak(k), 'giorni di fila']];
  c.append(el('div', 'rie-s', num.map(([v, l]) => `<span><b>${nf(v)}</b>${l}</span>`).join('')));

  const L = traguardi();
  if (L.length) {
    const V = badgeVetrina(L), q = el('div', 'rie-b');
    for (const t of V) q.append(badgeBottone(t, 58, () => sheetBadgeUno(t.id)));
    for (let i = V.length; i < BADGE_MAX; i++) {
      const b = el('button', 'bd-b no', '<span class="bd bd-no" style="width:58px;height:58px">+</span><span class="n">' + (L.some(t => t.preso) ? 'Scegli' : 'Da prendere') + '</span>');
      b.onclick = sheetBadge;
      q.append(b);
    }
    c.append(q);
    const b = el('button', 'btn wide', `Tutti i badge, ${L.filter(t => t.preso).length} su ${L.length}`);
    b.onclick = sheetBadge;
    c.append(b);
  }
  return c;
}
