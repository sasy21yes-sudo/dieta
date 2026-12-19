/* Un'uscita all'aperto, dall'inizio alla fine: si registra, si rilegge, si manda.
 *
 * I conti stanno in `traccia.js`, le strade in `mappa.js`. Qui ci sono la schermata
 * dal vivo, la scheda di una sessione, i file degli orologi e la cartolina.
 *
 * Su iPhone una pagina web **non registra a schermo spento**: iOS la sospende e il
 * GPS tace. Si tiene lo schermo acceso (Wake Lock), lo si dice prima di partire, e
 * chi ha un orologio puo' importare il suo GPX, che il problema non ce l'ha.
 * Quello che e' gia' arrivato si scrive man mano: se iOS chiude l'app a meta'
 * corsa, alla riapertura la corsa c'e' ancora.
 */
'use strict';

let usc = null;                       // l'uscita in corso, o niente
const USC_CHIAVE = 'dieta.traccia';
const uscAttiva = () => !!usc?.v;
const uscImp = () => ({ auto: true, voce: false, cad: false, ...(S.settings.uscita || {}) });
const uscOra = () => Date.now() / 1000 - usc.t0;
const uscPausa = () => { const p = usc?.pause[usc.pause.length - 1]; return !!p && p[1] == null; };

/* ------------------------------------------------------ non perderla per strada */
/* A pezzi di cento punti: riscrivere tutto ogni volta, dopo due ore, sarebbero
   centinaia di KB ogni dieci secondi. */
function uscScrivi() {
  if (!usc?.v) return;
  const f = usc.v.fix, n = Math.floor((f.length - 1) / 100);
  try {
    for (let i = usc.scritti; i <= n; i++)
      localStorage.setItem(`${USC_CHIAVE}.${i}`, JSON.stringify(f.slice(i * 100, i * 100 + 100)
        .map(p => [+p.t.toFixed(1), +p.la.toFixed(6), +p.lo.toFixed(6), Math.round(p.acc ?? 5), p.alt == null ? null : +p.alt.toFixed(1), p.aacc == null ? null : Math.round(p.aacc),
          p.v == null ? null : +p.v.toFixed(2), p.dir == null ? null : Math.round(p.dir), p.cad ?? null])));
    usc.scritti = Math.max(0, n);
    localStorage.setItem(USC_CHIAVE, JSON.stringify({ tipo: usc.tipo, t0: usc.t0, pause: usc.pause, n: n + 1, auto: usc.v.o.auto, chi: chiaveStato(), quando: Date.now() }));
  } catch { if (!usc.piena) { usc.piena = true; toast('Memoria piena: se chiudi l\'app questa uscita si perde'); } }
}
function uscLeggi() {
  try {
    const h = JSON.parse(localStorage.getItem(USC_CHIAVE));
    if (!h || h.chi !== chiaveStato()) return null;
    const fix = [];
    for (let i = 0; i < h.n; i++) for (const [t, la, lo, acc, alt, aacc, v, dir, cad] of JSON.parse(localStorage.getItem(`${USC_CHIAVE}.${i}`)) || [])
      fix.push({ t, la, lo, acc, alt, aacc, v, dir, cad });
    return fix.length > 1 ? { ...h, fix } : null;
  } catch { return null; }
}
function uscPulisci() {
  for (const k of Object.keys(localStorage)) if (k === USC_CHIAVE || k.startsWith(USC_CHIAVE + '.')) localStorage.removeItem(k);
}
/** All'avvio: c'era un'uscita rimasta a meta'? */
function uscRipresa() {
  const h = uscLeggi();
  if (!h || uscAttiva()) return;
  const w = el('div'), min = Math.round((Date.now() - h.quando) / 6e4);
  w.append(el('h2', 'sec', 'Hai un\'uscita in sospeso'), el('p', 'muted', `${esc(cardioTipo(h.tipo).n)}, interrotta ${min < 1 ? 'adesso' : min < 60 ? (min === 1 ? 'un minuto fa' : min + ' minuti fa') : esc(dataEstesa(dkey(new Date(h.quando))))}. I punti registrati ci sono tutti.`));
  w.firstChild.style.marginTop = '0';
  const b = (t, fn, cls = '') => { const x = el('button', 'btn wide ' + cls, t); x.style.marginTop = '8px'; x.onclick = fn; w.append(x); };
  if (min < 240) b('Riprendi', () => { closeSheet(); uscApri(h.tipo, h); }, 'pri');
  b('Salvala così', () => uscSalva(trRecord(h.fix, h.tipo, { pause: h.pause, auto: h.auto }), h.t0), min < 240 ? '' : 'pri');
  b('Buttala', () => { if (confirm('Buttare questa uscita?')) { uscPulisci(); closeSheet(); } }, 'danger');
  sheet(w);
}

/* ------------------------------------------------------------ il ricevitore */
function uscFix(pos) {
  const c = pos.coords, ora = Date.now();
  // l'orologio del fix e' quello buono, ma qualche versione di Safari lo da' in un'altra epoca
  const ms = Math.abs(pos.timestamp - ora) < 60000 ? pos.timestamp : ora;
  return { ms, la: c.latitude, lo: c.longitude, acc: c.accuracy, alt: c.altitude, aacc: c.altitudeAccuracy, v: c.speed, dir: c.heading };
}
function uscAscolta() {
  if (!usc) return;
  if (usc.watch != null) navigator.geolocation.clearWatch(usc.watch);
  usc.watch = navigator.geolocation.watchPosition(pos => {
    if (!usc) return;
    const f = uscFix(pos);
    usc.ultimo = f; usc.err = null;
    if (usc.v && !uscPausa()) {
      const t = f.ms / 1000 - usc.t0, u = usc.v.fix[usc.v.fix.length - 1];
      if (t >= 0 && (!u || t > u.t)) {
        const prima = usc.v.km.length;
        trAggiungi(usc.v, { ...f, t, cad: usc.cad || null });
        if (usc.v.fix.length % 10 === 0) uscScrivi();
        for (let i = prima; i < usc.v.km.length; i++) uscDici(i);
      }
    }
    uscMostra();
  }, e => { if (usc) { usc.err = e.code === 1 ? 'negato' : 'cerca'; uscMostra(); } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
}
const uscSveglia = async () => { try { if (usc && document.visibilityState === 'visible') usc.lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => {
  if (!usc) return;
  if (document.visibilityState === 'hidden') { usc.via = Date.now(); uscScrivi(); return; }
  uscSveglia(); uscAscolta();          // iOS lascia muto un ascolto interrotto: si riapre
  const s = Math.round((Date.now() - (usc.via || Date.now())) / 1000);
  if (usc.v && !uscPausa() && s > TR_BUCO) toast(`GPS fermo per ${hms2(s)}: quel tratto è in linea d'aria`);
});

/** La voce a ogni chilometro. Su iPhone parla solo se la prima volta e' partita da un tocco. */
function uscDici(i) {
  if (!uscImp().voce || !window.speechSynthesis) return;
  const v = usc.v, t = s => `${Math.floor(s / 60)} minuti${s % 60 >= 1 ? ' e ' + Math.round(s % 60) : ''}`;
  const km = cardioTipo(usc.tipo).passo === 'kmh' ? `${nf(3600 / v.km[i], 1)} chilometri orari` : t(v.km[i]);
  const u = new SpeechSynthesisUtterance(`${i + 1} ${i ? 'chilometri' : 'chilometro'}. Ultimo: ${km}. Tempo: ${t(v.m)}.`);
  u.lang = 'it-IT'; speechSynthesis.speak(u);
}

/** I passi al minuto, dall'accelerometro: solo se accesa, perche' iOS chiede un permesso in piu'. */
async function uscPassi() {
  if (!uscImp().cad || usc.tipo === 'bici' || !window.DeviceMotionEvent) return;
  try { if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') return; } catch { return; }
  if (!usc) return;
  const b = [];
  usc.moto = e => { const a = e.accelerationIncludingGravity; if (a?.x != null) { b.push([e.timeStamp, Math.hypot(a.x, a.y, a.z)]); if (b.length > 1200) b.splice(0, 600); } };
  window.addEventListener('devicemotion', usc.moto);
  usc.motoT = setInterval(() => {
    const fine = b[b.length - 1]?.[0], F = b.filter(x => x[0] > fine - 6000);
    if (F.length < 60) { usc.cad = null; return; }
    // a passo fisso: i campioni arrivano quando vogliono loro
    const a = [], hz = 30; let j = 0;
    for (let t = F[0][0]; t < fine; t += 1000 / hz) { while (j < F.length - 1 && F[j + 1][0] <= t) j++; a.push(F[j][1]); }
    usc.cad = trCadenza(a, hz, usc.tipo);
  }, 3000);
}

/* ---------------------------------------------------------- la schermata */
function uscApri(tipo, ripresa = null) {
  if (usc) { usc.ui.hidden = false; uscBarra(); return; }
  if (!navigator.geolocation) { toast('Questo telefono non dà la posizione'); return; }
  const ui = el('div', 'usc');
  usc = { tipo, pause: [], ui, scritti: 0, t0: null, v: null };
  ui.innerHTML = '<div class="usc-map"></div><div class="usc-top"><button class="map-b" data-x></button><span class="usc-gps" role="status"></span></div><div class="usc-p"></div>';
  document.body.append(ui);
  const x = ui.querySelector('[data-x]');
  x.onclick = () => { if (usc.v) { ui.hidden = true; uscBarra(); } else uscChiudi(); };
  usc.map = mapViva(ui.querySelector('.usc-map'), { percorsi: [{ punti: [] }], segui: true, nome: 'Dove sei' });
  if (ripresa) {
    usc.t0 = ripresa.t0; usc.pause = ripresa.pause;
    usc.v = trVivo(tipo, { auto: ripresa.auto, pause: usc.pause });
    for (const f of ripresa.fix) trAggiungi(usc.v, f);
    usc.scritti = 0; uscAvviata();
  } else uscAttesa();
  uscAscolta(); uscSveglia();
  uscMostra();
}

/** Prima di partire: il GPS si aggancia gia' adesso, cosi' i primi cento metri sono buoni. */
function uscAttesa() {
  const p = usc.ui.querySelector('.usc-p'), t = cardioTipo(usc.tipo), imp = uscImp();
  const x = usc.ui.querySelector('[data-x]'); x.innerHTML = ''; x.append(icona('chiudi', { size: 20 })); x.setAttribute('aria-label', 'Chiudi');
  p.innerHTML = `<h2>${esc(t.n)}</h2><p class="muted">Tieni l'app aperta: a schermo bloccato l'iPhone ferma il GPS. Lo schermo resta acceso da solo.</p>`;
  const lev = (k, tit, d) => p.append(socLevetta(tit, d, imp[k], v => { S.settings.uscita = { ...uscImp(), [k]: v }; save(); }));
  lev('auto', 'Pausa automatica', 'Al semaforo il tempo si ferma da solo.');
  lev('voce', 'Annuncia i chilometri', 'A voce, anche in cuffia.');
  if (usc.tipo !== 'bici') lev('cad', 'Conta i passi al minuto', 'Dal sensore di movimento: l\'iPhone chiede il permesso.');
  const b = el('button', 'btn wide pri usc-via', 'Parti');
  b.onclick = () => {
    if (usc.err === 'negato') { toast('Posizione negata: si rimette da Impostazioni, Safari, Posizione'); return; }
    uscPassi();
    if (uscImp().voce && window.speechSynthesis) { const u = new SpeechSynthesisUtterance('Si parte'); u.lang = 'it-IT'; speechSynthesis.speak(u); }
    usc.t0 = Date.now() / 1000;
    usc.v = trVivo(usc.tipo, { auto: uscImp().auto, pause: usc.pause });
    const f = usc.ultimo;
    if (f && Date.now() - f.ms < 5000) trAggiungi(usc.v, { ...f, t: 0 });
    uscAvviata();
  };
  p.append(b);
}

function uscAvviata() {
  const p = usc.ui.querySelector('.usc-p'), x = usc.ui.querySelector('[data-x]');
  x.innerHTML = ''; x.append(icona('indietro', { size: 20 })); x.setAttribute('aria-label', 'Torna all\'app, la registrazione continua');
  p.innerHTML = `<div class="usc-g"><span class="max"><b data-d>0,00</b>km</span><span class="max"><b data-t>0:00</b><i data-s>tempo</i></span>
    <span><b data-p>—</b><i data-pu></i></span><span><b data-m>—</b>media</span><span><b data-k>—</b><i data-ku></i></span></div><div class="usc-b"></div>`;
  uscTasti();
  clearInterval(usc.tick); usc.tick = setInterval(uscMostra, 1000);
}
function uscTasti() {
  const b = usc.ui.querySelector('.usc-b'), ferma = uscPausa();
  const t = (n, cls, fn) => { const x = el('button', 'btn ' + cls, n); x.onclick = fn; b.append(x); };
  b.innerHTML = '';
  if (!ferma) { t('Pausa', 'pri', () => { usc.pause.push([uscOra(), null]); uscScrivi(); uscTasti(); uscMostra(); }); return; }
  t('Fine', '', uscFine);
  t('Riprendi', 'pri', () => { usc.pause[usc.pause.length - 1][1] = uscOra(); uscScrivi(); uscTasti(); uscMostra(); });
}

const uscPasso = (vel, t) => !vel ? '—' : t.passo === 'kmh' ? nf(vel * 3.6, 1) : vel < .45 ? '—' : hms2(1000 / vel);
function uscMostra() {
  if (!usc) return;
  const ui = usc.ui, f = usc.ultimo, v = usc.v, t = cardioTipo(usc.tipo), g = ui.querySelector('.usc-gps');
  const vecchio = !f || Date.now() - f.ms > 12000, acc = Math.round(f?.acc ?? 99);
  const [cls, testo] = usc.err === 'negato' ? ['ko', 'Posizione negata'] : vecchio ? ['ko', 'Cerco il GPS'] : acc <= 12 ? ['ok', `GPS buono, ±${acc} m`] : acc <= 30 ? ['cosi', `GPS incerto, ±${acc} m`] : ['ko', `GPS debole, ±${acc} m`];
  g.className = 'usc-gps ' + cls; g.textContent = testo;
  if (!v) { if (f) usc.map.aggiorna({ qui: [f.la, f.lo] }); return; }
  const ferma = uscPausa(), u = v.fix[v.fix.length - 1];
  // fra un punto e l'altro il cronometro va avanti lo stesso
  const s = v.m + (u && !ferma && !v.fermo ? Math.min(6, Math.max(0, uscOra() - u.t)) : 0);
  usc.s = s;
  const q = n => ui.querySelector(`[data-${n}]`), vel = ferma ? null : v.vel;
  q('d').textContent = nf(v.d / 1000, 2); q('t').textContent = hms2(s);
  q('s').textContent = ferma ? 'in pausa' : v.fermo ? 'fermo' : 'tempo';
  q('p').textContent = uscPasso(vel, t); q('pu').textContent = t.passo === 'kmh' ? 'km/h' : 'min/km';
  q('m').textContent = v.d > 50 ? uscPasso(v.d / v.m, t) : '—';
  const km = v.km[v.km.length - 1];
  q('k').textContent = usc.cad ? usc.cad : km ? (t.passo === 'kmh' ? nf(3600 / km, 1) : hms2(km)) : '—';
  q('ku').textContent = usc.cad ? 'passi/min' : 'ultimo km';
  if (!ui.hidden) {
    const P = trSegno(v);
    usc.map.aggiorna({ qui: v.qui || (f && [f.la, f.lo]), percorsi: [{ punti: P, rotti: P.map((x, i) => x[2] ? i : 0).filter(Boolean), senzaCapi: true }] });
  }
  const bar = $('#uscbar');
  if (bar) bar.querySelector('span').textContent = `${t.n}, ${nf(v.d / 1000, 2)} km in ${hms2(s)}${ferma ? ', in pausa' : ''}`;
}
/** Mentre si guarda altro, l'uscita resta in una riga sopra la barra. */
function uscBarra() {
  $('#uscbar')?.remove();
  if (!usc?.v || !usc.ui.hidden) return;
  const b = el('button', null, '<span></span><b>Apri</b>'); b.id = 'uscbar';
  b.onclick = () => { usc.ui.hidden = false; uscBarra(); uscMostra(); };
  document.body.append(b); uscMostra();
}

function uscChiudi() {
  if (!usc) return;
  navigator.geolocation.clearWatch(usc.watch);
  clearInterval(usc.tick); clearInterval(usc.motoT);
  if (usc.moto) window.removeEventListener('devicemotion', usc.moto);
  try { usc.lock?.release(); } catch {}
  usc.map.via(); usc.ui.remove(); usc = null; uscBarra();
}
function uscFine() {
  const v = usc.v, rec = trRecord(v.fix, usc.tipo, { pause: usc.pause, auto: v.o.auto }), t0 = usc.t0;
  if (!rec || rec.durata_s < 20 || rec.distanza_m < 20) {
    if (!confirm('È troppo breve per salvarla. La butto?')) return;
    uscPulisci(); uscChiudi(); return;
  }
  uscChiudi(); uscSalva(rec, t0);
}
function uscSalva(rec, t0) {
  if (!rec) { toast('Non ci sono abbastanza punti'); return; }
  const k = dkey(new Date(t0 * 1000)), r = { id: uid(), ...rec, quando: new Date(t0 * 1000).toISOString() };
  salvaCardio(k, r); uscPulisci(); closeSheet(); route();
  sheetCardioRec(k, cardioDi(k).findIndex(x => x.id === r.id));
}

/* ------------------------------------------------------------- dai file */
function uscImporta() {
  scegliFile('', async f => {
    try {
      const { fix, tipo, quando } = trDaFile(await f.text()), k = dkey(new Date(quando));
      const gia = cardioDi(k).findIndex(r => r.quando === quando);
      if (gia >= 0) { toast('C\'è già'); sheetCardioRec(k, gia); return; }
      const r = trRecord(fix, tipo, { buco: 90 });
      if (!r || r.distanza_m < 20) throw new Error('Il percorso è troppo corto');
      salvaCardio(k, { id: uid(), ...r, quando, fonte: 'file' });
      closeSheet(); route(); sheetCardioRec(k, cardioDi(k).length - 1);
    } catch (e) { toast(e.message || 'Il file non si legge'); }
  });
}

/* -------------------------------------------------- la scheda di una sessione */
const USC_DIST = { 1000: '1 km', 5000: '5 km', 10000: '10 km', 21097: 'Mezza maratona', 42195: 'Maratona' };
/** Il tempo migliore di sempre su ogni distanza, e quante volte l'hai corsa. */
function uscMigliori(tipo) {
  const out = {};
  for (const L of Object.values(cardioTutti())) for (const r of L) if (r.tipo === tipo)
    for (const [d, s] of Object.entries(r.best || {})) { const x = out[d] ||= { s: Infinity, n: 0 }; x.n++; if (s < x.s) x.s = s; }
  return out;
}

function uscQuote(P) {
  const d = [0]; for (let i = 1; i < P.length; i++) d.push(d[i - 1] + haversine(P[i - 1], P[i]));
  const q = P.map(p => p[3]), min = Math.min(...q), max = Math.max(...q), alto = Math.max(20, max - min), tot = d[d.length - 1] || 1;
  const W = 320, H = 92, X = i => d[i] / tot * W, Y = v => H - 4 - (v - min) / alto * (H - 16);
  const w = el('div', 'usc-q'), s = mk('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `Quota da ${nf(min)} a ${nf(max)} metri` });
  const L = P.map((_, i) => `${X(i).toFixed(1)},${Y(q[i]).toFixed(1)}`);
  s.append(mk('polygon', { points: `0,${H} ${L.join(' ')} ${W},${H}`, fill: 'var(--pine)', opacity: .16 }),
    mk('polyline', { points: L.join(' '), fill: 'none', stroke: 'var(--pine)', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }));
  const riga = mk('line', { y1: 0, y2: H, stroke: 'var(--ink-2)', 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke', visibility: 'hidden' }), n = el('p', 'hint');
  s.append(riga);
  const base = n.textContent = `Da ${nf(min)} a ${nf(max)} metri.`;
  s.onpointermove = s.onpointerdown = e => {
    const r = s.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * tot;
    let i = d.findIndex(v => v >= x); if (i < 0) i = d.length - 1;
    riga.setAttribute('x1', X(i)); riga.setAttribute('x2', X(i)); riga.setAttribute('visibility', 'visible');
    n.textContent = `Al km ${nf(d[i] / 1000, 1)}: ${nf(q[i])} metri.`;
  };
  s.onpointerleave = () => { riga.setAttribute('visibility', 'hidden'); n.textContent = base; };
  w.append(s, n);
  return w;
}

/** Il foglio di una sessione salvata. */
function sheetCardioRec(k, i, dopo = null) {
  const r = cardioDi(k)[i];
  if (!r) return;
  const t = cardioTipo(r.tipo), an = andatura(r), w = el('div'), P = cardioPunti(r);
  const ora = r.tr && r.quando ? new Date(r.quando) : null;
  w.append(el('h2', 'sec', esc(t.n)), el('p', 'muted', esc((k === today() ? 'Oggi' : dataEstesa(k)) + (ora ? ` alle ${ora.getHours()}:${String(ora.getMinutes()).padStart(2, '0')}` : ''))));
  w.firstChild.style.marginTop = '0';

  if (P.length > 2) {
    const passo = mapPassi(P), percorsi = [{ punti: P, rotti: r.rotti, passo }], box = el('div', 'usc-m');
    const nota = passo ? `<span>più lento</span>${MAP_T[mapTema()].passo.map(c => `<i style="background:${c}"></i>`).join('')}<span>più veloce</span>` : '';
    mapViva(box, { percorsi, fissa: true, nome: 'Mappa del percorso, tocca per aprirla', tocca: () => mapApri(percorsi.map(x => ({ ...x })), t.n, nota) });
    w.append(box);
  }
  const V = [[r.distanza_m ? nf(r.distanza_m / 1000, 2) : null, 'km'], [hms2(r.durata_s || 0), 'tempo'], [an?.v, an?.u],
    [r.salita_m != null ? nf(r.salita_m) : null, 'm di salita'], [nf(r.kcal ?? kcalCardio(r)), 'kcal'], [r.fc, 'battiti medi'], [r.cad, 'passi/min'],
    [r.totale_s > r.durata_s + 30 ? hms2(r.totale_s) : null, 'con le soste']].filter(x => x[0] != null);
  w.append(el('div', 'usc-n', V.map(([v, u]) => `<span><b>${esc(v)}</b>${esc(u)}</span>`).join('')));
  if (r.buchi_s) w.append(el('p', 'hint', `Per ${hms2(r.buchi_s)} il GPS non è arrivato: quei tratti sono in linea d'aria, tratteggiati sulla mappa.`));

  const ch = (r.km || []).filter(x => x[0] >= 100);
  if (ch.length > 1) {
    w.append(el('h3', 'mic-h', 'Chilometri'));
    const pa = x => x[1] / x[0] * 1000, interi = ch.filter(x => x[0] === 1000), min = Math.min(...ch.map(pa)), forte = Math.min(...interi.map(pa));
    const tab = el('div', 'usc-k');
    ch.forEach((x, j) => {
      const s = pa(x), q = el('div', x[0] === 1000 && s === forte && interi.length > 1 ? 'top' : '');
      q.innerHTML = `<span>${x[0] === 1000 ? j + 1 : nf(x[0] / 1000, 2)}</span><i><u style="width:${Math.round(min / s * 100)}%"></u></i><b>${t.passo === 'kmh' ? nf(3600 / s, 1) : hms2(s)}</b><span>${x[2] ? '+' + x[2] + ' m' : ''}</span>`;
      tab.append(q);
    });
    w.append(tab);
  }
  if (r.salita_m != null && P.length > 10 && P.some(p => p[3])) w.append(el('h3', 'mic-h', 'Quota'), uscQuote(P));
  const tu = uscMigliori(r.tipo), B = Object.entries(r.best || {}).filter(([d]) => USC_DIST[d]);
  if (B.length && t.passo === 'min') {
    w.append(el('h3', 'mic-h', 'Tratti più veloci'));
    for (const [d, s] of B) w.append(el('div', 'usc-r', `<span>${USC_DIST[d]}</span><b>${hms2(s)}</b><span>${tu[d].n < 2 ? '' : s <= tu[d].s ? 'il tuo migliore' : `il migliore è ${hms2(tu[d].s)}`}</span>`));
  }

  const b = (n, fn, cls = '') => { const x = el('button', 'btn wide ' + cls, n); x.style.marginTop = '8px'; x.onclick = fn; w.append(x); return x; };
  b('Crea l\'immagine', () => sheetCartolina(r), 'pri').style.marginTop = '16px';
  if (r.id) w.append(socBottone(pr => socDaCardio(k, r, pr)));
  b('Modifica', () => sheetCardioModifica(k, i, dopo));
  if (P.length > 2 && r.quando && P[0][2] != null) b('Esporta il GPX', () => download(`breek-${r.tipo}-${k}.gpx`, trGpx(r, t.n), 'application/gpx+xml'));
  b('Elimina', () => {
    if (!confirm('Eliminare questa sessione?')) return;
    cardioTutti()[k].splice(i, 1);
    if (!cardioTutti()[k].length) delete cardioTutti()[k];
    save(); closeSheet(); route(); toast('Sessione eliminata');
  }, 'danger');
  if (dopo) b('Indietro', dopo);
  sheet(w);
}

/** Tutti i percorsi insieme: le strade che fai di piu' diventano piu' scure. */
function uscPercorsi() {
  const L = Object.values(cardioTutti()).flat().map(r => ({ punti: cardioPunti(r), rotti: r.rotti })).filter(x => x.punti.length > 3);
  if (!L.length) { toast('Ancora nessun percorso'); return; }
  const tinta = mapTema() === 'scuro' ? 'rgba(92,196,168,.55)' : 'rgba(18,89,74,.5)';
  mapApri(L.map(x => ({ ...x, tinta, spessore: 3, nudo: true, senzaCapi: true })), `${nf(L.length)} ${L.length === 1 ? 'percorso' : 'percorsi'}`);
}

/* =============================================================== cartolina */
/* Le tinte sono scritte qui e non lette dal CSS: un'immagine da mandare a qualcuno
   non dipende da che ora e' sul tuo telefono. */
const CART_T = {
  scuro: { fondo: '#1D1D1F', testo: '#FFFFFF', tenue: 'rgba(255,255,255,.66)', pine: '#4FA88F', amber: '#D9A441' },
  chiaro: { fondo: '#FFFFFF', testo: '#1D1D1F', tenue: 'rgba(0,0,0,.58)', pine: '#12594A', amber: '#8A5D0F' }
};

/** Via i metri all'inizio e alla fine: da li' si capisce dove abiti. */
function uscTaglia(P, rotti = [], via = 200) {
  const a = P.findIndex(p => haversine(P[0], p) > via);
  let b = P.length - 1;
  while (b > a && haversine(P[P.length - 1], P[b]) <= via) b--;
  return a < 0 || b - a < 3 ? { punti: [], rotti: [] } : { punti: P.slice(a, b + 1), rotti: rotti.map(i => i - a).filter(i => i > 0 && i <= b - a) };
}

/**
 * L'immagine di una sessione.
 * @param o { stile: mappa | linea | foto | adesivo, tema, formato: post | storia, nascondi, foto }
 * @returns la tela; `o.senzaMappa` diventa vero se le strade non sono arrivate
 */
async function disegnaCartolina(rec, o = {}) {
  const st = o.stile || 'linea', W = 1080, H = st === 'adesivo' ? 1080 : o.formato === 'storia' ? 1920 : 1350, M = 72;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), sopra = st === 'foto' || st === 'adesivo', tema = sopra ? 'scuro' : o.tema || 'scuro', T = CART_T[tema];
  const F = '-apple-system, system-ui, "Segoe UI", sans-serif', tipo = cardioTipo(rec.tipo);
  const tutti = cardioPunti(rec), tr = o.nascondi === false ? { punti: tutti, rotti: rec.rotti } : uscTaglia(tutti, rec.rotti);
  // Instagram copre i bordi di una storia con le sue scritte: si sta piu' dentro
  const su = H === 1920 ? 190 : 0, giu = H === 1920 ? 150 : 0;

  if (st !== 'adesivo') { x.fillStyle = T.fondo; x.fillRect(0, 0, W, H); }
  if (st === 'foto' && o.foto) {
    const i = o.foto, s = Math.max(W / i.width, H / i.height);
    x.drawImage(i, (W - i.width * s) / 2, (H - i.height * s) / 2, i.width * s, i.height * s);
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(.35, 'rgba(0,0,0,.16)'); g.addColorStop(.6, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,.78)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
  }

  // il percorso si disegna in punti da telefono, cosi' strade e nomi hanno le stesse misure che nell'app
  const k = W / 430, w = 430, h = H / k;
  if (tr.punti.length > 3) {
    const v = mapVista(tr.punti, w, h, [(su + 250) / k, 46, (giu + 380) / k, 46], 16);
    x.save(); x.scale(k, k);
    if (st === 'mappa') {
      o.senzaMappa = !(mapSi() && await mapFerma(x, v, w, h, tema));
      if (o.senzaMappa) { x.fillStyle = T.fondo; x.fillRect(0, 0, w, h); }
    }
    const px = tr.punti.map(p => mapPunto(p[0], p[1])).map(mapSu(v, w, h));
    if (sopra) { x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 14; }
    mapPercorso(x, px, { tema, rotti: tr.rotti, spessore: 5.5, nudo: st !== 'mappa' || o.senzaMappa, tinta: sopra ? '#FFFFFF' : null, senzaCapi: sopra });
    x.restore();
  }
  if (st === 'mappa' && !o.senzaMappa) {
    const vel = (y0, y1, a) => { const g = x.createLinearGradient(0, y0, 0, y1), c = tema === 'scuro' ? '29,29,31' : '255,255,255';
      g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(.55, `rgba(${c},${a * .9})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
    vel(0, su + 300, .94); vel(H, H - giu - 440, .97);
  }

  if (sopra) { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 18; }
  x.textBaseline = 'alphabetic';
  const scrivi = (t, font, col, X, Y, max) => { x.font = font + ' ' + F; x.fillStyle = col; x.fillText(t, X, Y, max); };
  scrivi(tipo.n, '700 84px', T.testo, M, su + M + 74, W - M * 2);
  scrivi(dataEstesa(dkey(new Date(rec.quando || Date.now()))), '500 36px', T.tenue, M, su + M + 130, W - M * 2);

  const an = andatura(rec), N = [rec.distanza_m && [nf(rec.distanza_m / 1000, 2), 'km'], [hms2(rec.durata_s || 0), 'tempo'], an && [an.v, an.u],
    rec.salita_m >= 10 && [nf(rec.salita_m), 'm di salita']].filter(Boolean);
  // senza percorso il centro porta il numero piu' grande, non una riga finta
  if (tr.punti.length <= 3) { x.textAlign = 'center'; scrivi(N[0][0], '700 250px', T.pine, W / 2, H / 2 + 60, W - M * 2); scrivi(N[0][1], '500 48px', T.tenue, W / 2, H / 2 + 136); x.textAlign = 'left'; N.shift(); }
  const L = N.slice(0, 4), largo = (W - M * 2) / Math.max(3, L.length), y = H - giu - 210;
  L.forEach(([v, u], i) => {
    scrivi(v, `700 ${L.length > 3 ? 70 : 84}px`, T.testo, M + largo * i, y, largo - 18);
    scrivi(u, '500 34px', T.tenue, M + largo * i, y + 46, largo - 18);
  });
  x.shadowColor = 'transparent';
  if (st === 'mappa' && !o.senzaMappa) scrivi(MAP_FIRMA, '400 22px', T.tenue, M, H - giu - 52);
  logoFirma(x, W, H - giu, { h: 98, margine: 40, ...(sopra ? {} : { testo: T.testo, tessera: tema === 'chiaro' }) });
  return cv;
}

function sheetCartolina(rec) {
  const w = el('div'), ha = cardioPunti(rec).length > 3, prev = el('div', 'cd-prev');
  const o = { stile: ha ? (mapSi() ? 'mappa' : 'linea') : 'linea', tema: 'scuro', formato: 'post', nascondi: true, ...(S.settings.cartolina || {}) };
  if (o.stile === 'foto' || (!ha && o.stile === 'mappa') || (o.stile === 'mappa' && !mapSi())) o.stile = 'linea';
  w.append(el('h2', 'sec', 'L\'immagine')); w.firstChild.style.marginTop = '0';
  let cv = null, giro = 0;
  const nota = el('p', 'hint'), com = el('div');
  const rifai = async () => {
    const g = ++giro;
    prev.classList.add('attesa');
    delete o.senzaMappa;
    const n = await disegnaCartolina(rec, o);
    if (g !== giro) return;
    cv = n; prev.innerHTML = ''; prev.classList.remove('attesa'); prev.classList.toggle('vuoto', o.stile === 'adesivo'); prev.append(cv);
    nota.textContent = o.senzaMappa ? 'Le strade non si sono caricate: controlla la rete e riprova.'
      : o.stile === 'adesivo' ? 'Sfondo trasparente, da appoggiare sulle tue foto.'
        : ha && o.nascondi ? 'Mancano i primi e gli ultimi 200 metri, così non si vede da dove parti.'
          : ha ? 'Si vede tutto il percorso, anche da dove parti.' : '';
  };
  const tieni = () => { const { foto, senzaMappa, ...r } = o; S.settings.cartolina = r; save(); };
  const seg = (k, voci, nome) => {
    const s = el('div', 'seg'); s.style.marginTop = '10px'; s.setAttribute('role', 'group'); s.setAttribute('aria-label', nome);
    for (const [v, n] of voci) {
      const b = el('button', null, n); b.setAttribute('aria-pressed', String(o[k] === v));
      b.onclick = () => {
        const vai = () => { o[k] = v; tieni(); comandi(); rifai(); };
        if (k === 'stile' && v === 'mappa' && !mapSi()) mapChiedi(vai);
        else if (k === 'stile' && v === 'foto') scegliFile('image/*', async f => { try { o.foto = await createImageBitmap(f, { imageOrientation: 'from-image' }); vai(); } catch { toast('Questa foto non si apre'); } });
        else vai();
      };
      s.append(b);
    }
    com.append(s);
  };
  const comandi = () => {
    com.innerHTML = '';
    seg('stile', [...(ha ? [['mappa', 'Mappa']] : []), ['linea', ha ? 'Percorso' : 'Numeri'], ['foto', 'Foto'], ['adesivo', 'Adesivo']], 'Sfondo');
    if (o.stile !== 'adesivo') seg('formato', [['post', 'Post'], ['storia', 'Storia']], 'Formato');
    if (!['foto', 'adesivo'].includes(o.stile)) seg('tema', [['scuro', 'Scura'], ['chiaro', 'Chiara']], 'Tinta');
    if (ha) com.append(socLevetta('Nascondi partenza e arrivo', 'Toglie 200 metri da una parte e dall\'altra.', o.nascondi, v => { o.nascondi = v; tieni(); rifai(); }));
  };
  comandi();
  const b = el('button', 'btn wide pri', 'Condividi'); b.style.marginTop = '12px';
  b.onclick = async () => {
    if (!cv) return;
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    if (blob) await logoConsegna(blob, `breek-${rec.tipo}-${(rec.quando || today()).slice(0, 10)}.png`); else toast('Non riesco a creare l\'immagine');
  };
  w.append(prev, nota, com, b);
  sheet(w); $('#sheet-body').parentElement.scrollTop = $('#sheet-body').scrollTop = 0; rifai();
}
