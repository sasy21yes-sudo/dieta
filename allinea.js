/* Riallineare uno scatto gia' fatto.
 *
 * Le guide della fotocamera servono **prima** di scattare. Ma un archivio ha
 * gia' dentro foto prese piu' da vicino, storte, o specchiate da un'altra app,
 * e nel timelapse si vedono tutte: sembra cambiato il corpo quando e' cambiato
 * il telefono. Qui lo scatto si sposta, si ingrandisce, si ruota e si
 * specchia, con il primo della stessa posa in trasparenza sopra.
 *
 * **L'originale non si perde.** Il record tiene `orig` (la foto com'era), `reg`
 * (la regolazione) e `blob`, che e' il risultato gia' disegnato: cosi' chi
 * mostra le foto — galleria, cursore, timelapse, fantasma — non deve sapere
 * niente di tutto questo. Ogni modifica riparte da `orig`: dieci ritocchi non
 * sono dieci compressioni una sull'altra.
 *
 * **La cornice e' una per posa**, quella del primo scatto: due foto con la
 * stessa regolazione ma in cornici diverse ballerebbero lo stesso.
 */
'use strict';

/* x, y: spostamento in frazioni della cornice (cosi' non dipende da quanto e'
   grande lo schermo). s: 1 = la foto riempie la cornice. r: gradi. m: specchio. */
const ALLI_ZERO = { x: 0, y: 0, s: 1, r: 0, m: false };
const ALLI_MIN = .4, ALLI_MAX = 4, ALLI_ROT = 30, ALLI_LATO = 1280;

const alliTocca = r => !!r && (Math.abs(r.x) > 1e-4 || Math.abs(r.y) > 1e-4
  || Math.abs(r.s - 1) > 1e-4 || Math.abs(r.r) > 1e-3 || !!r.m);

/** Gradi in [-180, 180). */
const alliGiro = g => ((g + 180) % 360 + 360) % 360 - 180;

/**
 * La matrice che porta i pixel della foto (w×h) nella cornice (W×H).
 *
 * E' una sola per l'anteprima (`transform: matrix()`) e per il file
 * (`setTransform()`): si salva quello che si vede perche' il conto e' lo
 * stesso, non perche' due conti si somigliano.
 */
function alliMatrice(reg, w, h, W, H) {
  const k = Math.max(W / w, H / h) * reg.s, t = reg.r * Math.PI / 180;
  const cx = k * Math.cos(t), sx = k * Math.sin(t), v = reg.m ? -1 : 1;
  const a = cx * v, b = sx * v, c = -sx, d = cx;
  return [a, b, c, d,
    W / 2 + reg.x * W - (a * w + c * h) / 2,
    H / 2 + reg.y * H - (b * w + d * h) / 2];
}

/** Ingrandisce di `ds`, ruota di `dr` gradi e sposta di (dx, dy), tenendo fermo
 *  il punto (px, py) della cornice: il dito resta sul pezzo di foto che tocca. */
function alliAttorno(reg, W, H, px, py, ds = 1, dr = 0, dx = 0, dy = 0) {
  const s = Math.max(ALLI_MIN, Math.min(ALLI_MAX, reg.s * ds)), f = s / reg.s;
  const t = dr * Math.PI / 180, co = Math.cos(t) * f, si = Math.sin(t) * f;
  const vx = W / 2 + reg.x * W - px, vy = H / 2 + reg.y * H - py;
  /* Il centro della foto non esce dalla cornice: una foto trascinata via del
     tutto non si ritrova piu'. */
  const fr = v => Math.max(-.5, Math.min(.5, v));
  return { ...reg, s, r: alliGiro(reg.r + dr),
    x: fr((px + dx + vx * co - vy * si) / W - .5),
    y: fr((py + dy + vx * si + vy * co) / H - .5) };
}

/** Ribalta quello che si vede, anche se la foto e' gia' storta o spostata. */
const alliSpecchia = reg => ({ ...reg, m: !reg.m, r: alliGiro(-reg.r), x: -reg.x });

/** Un quarto di giro. La scala si aggiusta perche' la foto riempia ancora la
 *  cornice, e quattro quarti riportano esattamente al punto di partenza. */
function alliQuarto(reg, w, h, W, H) {
  const dritta = Math.max(W / w, H / h), girata = Math.max(W / h, H / w);
  const sdraiata = Math.round(Math.abs(reg.r) / 90) % 2 === 1;
  return alliAttorno(reg, W, H, W / 2, H / 2,
    sdraiata ? dritta / girata : girata / dritta, 90);
}

/** La cornice della posa: la proporzione del primo scatto, sempre in piedi. */
function alliCornice(primo) {
  const w = primo?.ow || primo?.w || 3, h = primo?.oh || primo?.h || 4;
  return Math.min(w, h) / Math.max(w, h);
}

function alliImmagine(blob) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(blob), img = new Image();
    img.onload = () => ok({ img, u });
    img.onerror = () => { URL.revokeObjectURL(u); no(new Error('immagine illeggibile')); };
    img.src = u;
  });
}

/** Disegna la foto nella cornice. Dove la foto non arriva resta nero. */
function alliDisegna(img, reg, prop) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const H = Math.min(ALLI_LATO, Math.max(w, h)), W = Math.round(H * prop);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  g.setTransform(...alliMatrice(reg, w, h, W, H));
  g.drawImage(img, 0, 0);
  return cv;
}

/** Il record senza regolazione: la foto com'era quando e' entrata. */
function alliOriginale(f) {
  if (!f.orig) return f;
  const { orig, ow, oh, reg, ...resto } = f;
  return { ...resto, blob: orig, w: ow, h: oh };
}

/** Il record con la regolazione applicata, pronto da salvare. */
async function alliApplica(f, img, reg, prop) {
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!alliTocca(reg) && Math.abs(w / h - prop) < .01) return alliOriginale(f);
  const cv = alliDisegna(img, reg, prop);
  const blob = await new Promise((ok, no) => cv.toBlob(
    b => b ? ok(b) : no(new Error('conversione fallita')), 'image/jpeg', .88));
  return { ...f, blob, w: cv.width, h: cv.height,
           orig: f.orig || f.blob, ow: w, oh: h, reg: { ...reg } };
}

/* ------------------------------------------------------------ la schermata */
let alli = null;

function alliChiudi() {
  if (!alli) return;
  const c = alli; alli = null;
  removeEventListener('resize', c.onres);
  for (const u of [c.u, c.ru]) if (u) URL.revokeObjectURL(u);
  c.root.remove();
  document.documentElement.classList.remove('camf-on');
  if (c.salvato) route();
}

/**
 * @param {object[]} lista  gli scatti della posa, dal piu' vecchio
 * @param {number}   i      da quale si comincia
 * @param {boolean}  giro   true: le frecce passano da uno all'altro
 * @param {object}   o      tondo: e' la foto del profilo, cornice quadrata e
 *                          niente guide; nuovo: non e' ancora in archivio
 */
function alliApri(lista, i, giro = false, o = {}) {
  alliChiudi(); closeSheet();
  const c = alli = { lista, i, giro, reg: { ...ALLI_ZERO }, partenza: null,
    rif: S.settings.allineaRif || 'primo', opac: +(S.settings.allineaOpacita ?? 45),
    prop: o.tondo ? 1 : alliCornice(lista[0]), tondo: o.tondo, nuovo: o.nuovo, dita: new Map(), occupato: false, salvato: false };

  const root = c.root = el('div', 'camf alli');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Allinea lo scatto');

  const top = el('div', 'alli-top');
  const x = el('button', 'camf-t', '&#10005;');
  x.setAttribute('aria-label', 'Chiudi senza salvare questo scatto');
  x.onclick = alliChiudi;
  c.titolo = el('div', 'alli-tit');
  c.ok = el('button', 'alli-ok', 'Salva');
  c.ok.onclick = async () => { if (await alliSalva()) { alliChiudi(); toast(c.tondo ? 'Foto salvata' : 'Scatto salvato'); } };
  top.append(x, c.titolo, c.ok);

  const stage = c.stage = el('div', 'camf-stage alli-stage');
  c.box = el('div', 'camf-v');
  c.img = el('img', 'alli-img'); c.img.alt = '';
  c.ov = el('div', 'gd-strato');
  c.box.append(c.img, c.ov);
  stage.append(c.box);
  alliGesti(stage);

  /* --- i comandi --- */
  const pan = el('div', 'alli-pan');
  c.rifs = el('div', 'camf-riga');
  pan.append(c.rifs);
  const cursore = (nome, min, max, passo, fn) => {
    const r = el('label', 'alli-cur');
    const inp = el('input');
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = passo;
    const v = el('span', 'v');
    inp.oninput = () => { fn(+inp.value); alliMostra(inp); };
    r.append(el('span', 'l', nome), inp, v);
    pan.append(r);
    return { r, inp, v };
  };
  /* Il cursore e' logaritmico: il doppio e la meta' stanno alla stessa
     distanza dal centro. */
  c.cs = cursore('Grandezza', Math.log2(ALLI_MIN), Math.log2(ALLI_MAX), .005, v => {
    const { W, H } = alliMisure();
    c.reg = alliAttorno(c.reg, W, H, W / 2, H / 2, 2 ** v / c.reg.s);
  });
  c.cr = cursore('Rotazione', -ALLI_ROT, ALLI_ROT, .1, v => {
    const { W, H } = alliMisure();
    c.reg = alliAttorno(c.reg, W, H, W / 2, H / 2, 1, c.quarto + v - c.reg.r);
  });
  c.co = cursore('Guida', 0, 100, 1, v => { c.opac = v; });
  c.co.inp.onchange = () => { S.settings.allineaOpacita = c.opac; save(); };

  const bar = el('div', 'alli-bar');
  const bott = (ic, nome, fn) => {
    const b = el('button', 'alli-b');
    b.append(icona(ic, { size: 21 }), el('span', null, nome));
    b.onclick = () => { if (!c.occupato && c.u) fn(); };
    bar.append(b);
    return b;
  };
  if (giro) c.prima = bott('indietro', 'Precedente', () => alliVai(c.i - 1));
  bott('specchia', 'Specchia', () => { c.reg = alliSpecchia(c.reg); alliQuarti(); alliMostra(); });
  bott('ruota', 'Ruota 90°', () => {
    const { W, H } = alliMisure();
    c.reg = alliQuarto(c.reg, c.img.naturalWidth, c.img.naturalHeight, W, H);
    alliQuarti(); alliMostra();
  });
  c.zero = bott('undo', 'Azzera', () => { c.reg = { ...ALLI_ZERO }; alliQuarti(); alliMostra(); });
  if (giro) c.dopo = bott('avanti', 'Successivo', () => alliVai(c.i + 1));
  pan.append(bar);

  root.append(top, stage, pan);
  document.body.append(root);
  document.documentElement.classList.add('camf-on');
  c.onres = () => { alliProporzione(); alliMostra(); };
  addEventListener('resize', c.onres);
  alliCarica();
}

/** La cornice sullo schermo, in pixel. */
const alliMisure = () => ({ W: alli.box.clientWidth || 3, H: alli.box.clientHeight || 4 });

function alliProporzione() {
  const c = alli; if (!c) return;
  const s = c.stage.getBoundingClientRect();
  const h = Math.min(s.height - 12, (s.width - 24) / c.prop);
  c.box.style.height = Math.round(h) + 'px';
  c.box.style.width = Math.round(h * c.prop) + 'px';
}

async function alliCarica() {
  const c = alli, f = c.lista[c.i];
  c.occupato = true;
  c.titolo.innerHTML = `<b>${c.tondo ? 'Foto del profilo' : esc(dataEstesa(f.giorno))}</b>`
    + (c.giro ? `<span>${c.i + 1} di ${c.lista.length}</span>` : '');
  if (c.prima) c.prima.disabled = c.i === 0;
  if (c.dopo) c.dopo.disabled = c.i === c.lista.length - 1;
  try {
    const { img, u } = await alliImmagine(f.orig || f.blob);
    if (alli !== c) { URL.revokeObjectURL(u); return; }
    if (c.u) URL.revokeObjectURL(c.u);
    c.u = u;
    img.className = 'alli-img'; img.alt = '';
    c.img.replaceWith(img); c.img = img;
    c.reg = { ...ALLI_ZERO, ...(f.reg || {}) };
    c.partenza = JSON.stringify(c.reg);
    alliQuarti(); alliProporzione(); alliRif(); alliMostra();
    c.occupato = false;
  } catch (e) {
    if (alli === c) { alliChiudi(); toast('Non riesco a leggere l\'immagine'); }
  }
}

/* I quarti di giro si tengono a parte: il cursore regola solo lo storto, e
   dopo un "Ruota 90°" deve ripartire dal centro. */
function alliQuarti() { alli.quarto = Math.round(alli.reg.r / 90) * 90; }

/** Ridisegna tutto dallo stato. `salta`: il cursore che si sta trascinando. */
function alliMostra(salta) {
  const c = alli; if (!c || !c.u) return;
  const { W, H } = alliMisure();
  c.img.style.transform = 'matrix(' + alliMatrice(c.reg,
    c.img.naturalWidth, c.img.naturalHeight, W, H).join(',') + ')';
  const storto = alliGiro(c.reg.r - c.quarto);
  if (salta !== c.cs.inp) c.cs.inp.value = Math.log2(c.reg.s);
  if (salta !== c.cr.inp) c.cr.inp.value = storto;
  if (salta !== c.co.inp) c.co.inp.value = c.opac;
  c.cs.v.textContent = Math.round(c.reg.s * 100) + '%';
  c.cr.v.textContent = nf(Math.abs(storto) < .05 ? 0 : storto, 1) + '°';
  c.co.v.textContent = c.opac + '%';
  c.zero.disabled = !alliTocca(c.reg);
  const g = c.ov.firstChild;
  if (g) g.style.opacity = c.opac / 100;
}

/* ------------------------------------------------------------- la guida */
function alliRif() {
  const c = alli;
  if (c.tondo) {
    c.ov.innerHTML = '<div class="alli-tondo"></div>';
    c.rifs.hidden = true; c.co.r.hidden = true;
    return;
  }
  const voci = [];
  if (c.i > 0) voci.push(['primo', 'Primo scatto']);
  if (c.i > 1) voci.push(['prima', 'Quello prima']);
  voci.push(['griglia', 'Griglia'], ['niente', 'Niente']);
  /* Sul primo scatto non c'e' niente a cui allinearsi: e' lui il riferimento. */
  const att = voci.some(v => v[0] === c.rif) ? c.rif : voci[0][0];
  c.rifs.innerHTML = '';
  for (const [id, nome] of voci) {
    const b = el('button', null, nome);
    b.setAttribute('aria-pressed', String(id === att));
    b.onclick = () => { c.rif = id; S.settings.allineaRif = id; save(); alliRif(); alliMostra(); };
    c.rifs.append(b);
  }
  c.ov.innerHTML = '';
  if (c.ru) { URL.revokeObjectURL(c.ru); c.ru = null; }
  if (att === 'griglia') c.ov.append(svgGriglia());
  else if (att !== 'niente') {
    c.ru = URL.createObjectURL(c.lista[att === 'primo' ? 0 : c.i - 1].blob);
    const g = el('img', 'gd-ghost'); g.src = c.ru; g.alt = '';
    c.ov.append(g);
  }
  c.co.r.classList.toggle('spento', att === 'niente');
}

/* --------------------------------------------------------------- le dita */
function alliGesti(stage) {
  const c = alli;
  const punto = e => {
    const r = c.box.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  stage.addEventListener('pointerdown', e => {
    if (c.occupato) return;
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch {}
    c.dita.set(e.pointerId, punto(e));
    c.gira = 0;
  });
  stage.addEventListener('pointermove', e => {
    const a = c.dita.get(e.pointerId);
    if (!a || c.occupato) return;
    e.preventDefault();
    const b = punto(e), { W, H } = alliMisure();
    const altro = [...c.dita].find(([id]) => id !== e.pointerId)?.[1];
    c.dita.set(e.pointerId, b);
    if (!altro) {
      c.reg = alliAttorno(c.reg, W, H, 0, 0, 1, 0, b.x - a.x, b.y - a.y);
    } else {
      /* Un dito si e' mosso, l'altro no: il giro e la scala si fanno attorno a
         quello fermo, e la somma dei due e' il pizzico intero. */
      const da = Math.hypot(a.x - altro.x, a.y - altro.y) || 1;
      const db = Math.hypot(b.x - altro.x, b.y - altro.y) || 1;
      let dr = alliGiro((Math.atan2(b.y - altro.y, b.x - altro.x)
        - Math.atan2(a.y - altro.y, a.x - altro.x)) * 180 / Math.PI);
      /* Chi pizzica per ingrandire gira sempre un po' le dita: la rotazione
         comincia solo quando e' chiaro che la si vuole. */
      if (Math.abs(c.gira) < 5) { c.gira += dr; dr = 0; }
      c.reg = alliAttorno(c.reg, W, H, altro.x, altro.y, db / da, dr);
      alliQuarti();
    }
    alliMostra();
  });
  for (const ev of ['pointerup', 'pointercancel'])
    stage.addEventListener(ev, e => { c.dita.delete(e.pointerId); c.gira = 0; });
  stage.addEventListener('wheel', e => {
    if (c.occupato) return;
    e.preventDefault();
    const p = punto(e), { W, H } = alliMisure();
    c.reg = alliAttorno(c.reg, W, H, p.x, p.y, 2 ** (-e.deltaY / 500));
    alliMostra();
  }, { passive: false });
}

/* ------------------------------------------------------------ il salvataggio */
async function alliSalva() {
  const c = alli; if (!c || c.occupato) return false;
  const f = c.lista[c.i];
  /* Anche senza tocchi, una foto di un'altra proporzione va ritagliata: nella
     cornice la si e' vista cosi', e nel timelapse deve restare cosi'. */
  if (!c.nuovo && JSON.stringify(c.reg) === c.partenza && Math.abs(f.w / f.h - c.prop) < .01) return true;
  c.occupato = true;
  try {
    const n = await alliApplica(f, c.img, c.reg, c.prop);
    await fotoSalva(n);
    c.lista[c.i] = n;
    c.partenza = JSON.stringify(c.reg);
    c.salvato = true; c.nuovo = false;
    if (c.tondo) { fotoProfiloScorda(); if (SOC().privacy.foto !== 'io') socSincronizza(); }
    return true;
  } catch (e) {
    toast('Non riesco a salvare: ' + (e?.message || 'memoria piena?'));
    return false;
  } finally { c.occupato = false; }
}

/** Le frecce salvano: allineare venti scatti non deve chiedere venti "Salva". */
async function alliVai(i) {
  const c = alli;
  if (i < 0 || i >= c.lista.length || !await alliSalva() || alli !== c) return;
  c.i = i;
  alliCarica();
}

addEventListener('hashchange', () => alliChiudi());
