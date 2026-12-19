/* Il motore delle uscite: dai punti del GPS alla distanza, ai chilometri, al
 * dislivello. Qui non c'e' schermo ne' stato dell'app: solo conti, che si provano
 * in `test.js` su corse finte di cui si sa la distanza vera.
 *
 * Il GPS sbaglia in tre modi, e ognuno ha la sua cura:
 * - **trema**: ogni punto sta qualche metro fuori, e sommare i tremori allunga
 *   la strada. Un filtro di Kalman (posizione e velocita') li attenua, poi si
 *   ripassa all'indietro, perche' un punto si capisce meglio sapendo dove si e'
 *   andati dopo;
 * - **salta**: fra i palazzi un punto finisce a cento metri. Chi e' troppo lontano
 *   da dove si doveva essere non entra;
 * - **tace**: con lo schermo bloccato non arriva niente. Il buco si conta in linea
 *   d'aria, e si dice.
 *
 * Da fermi la posizione gira su se stessa: se per una decina di secondi resta
 * tutta in un cerchietto, e' una sosta, e non aggiunge ne' metri ne' tempo.
 */
'use strict';

/** q: quanto puo' cambiare la velocita'; raggio e finestra: cos'e' una sosta; vmax in m/s. */
const TR_TIPI = {
  camminata: { q: .3, vmax: 4, raggio: 3.5, finestra: 12 },
  corsa: { q: 1, vmax: 9, raggio: 4.5, finestra: 10 },
  bici: { q: 2.5, vmax: 28, raggio: 6, finestra: 10 }
};
const trTipo = id => TR_TIPI[id] || TR_TIPI.corsa;
const TR_ACC = 50, TR_BUCO = 20, TR_M = 6371000 * Math.PI / 180;

/**
 * @param fix    [{ t (secondi), la, lo, acc?, alt?, aacc?, v?, dir? }] in ordine di tempo
 * @param o      { pause: [[da, a]], auto: si ferma da sola, buco: secondi }
 * @returns colonne lunghe uguali: la, lo, t, d (metri fin li'), m (secondi in
 *          movimento fin li'), alt, rotto (fra questo punto e quello prima non si sa)
 */
function trElabora(fix, tipo, o = {}) {
  const T = trTipo(tipo), pause = o.pause || [], buco = o.buco || TR_BUCO;
  const P = [], segmenti = [];
  let la0 = null, lo0, kx, seg = null, ult = null, via = 0, scartati = 0;

  for (const f of fix) {
    if (pause.some(([a, b]) => f.t >= a && f.t < (b ?? Infinity))) continue;
    if ((f.acc ?? 5) > TR_ACC || (ult && f.t <= ult.t)) { scartati++; continue; }
    if (la0 === null) { la0 = f.la; lo0 = f.lo; kx = Math.cos(f.la * Math.PI / 180) * TR_M; }
    const z = [(f.lo - lo0) * kx, (f.la - la0) * TR_M], r = Math.max(2.5, (f.acc ?? 5) * .7) ** 2;
    const dt = ult ? f.t - ult.t : 0, inPausa = !!ult && pause.some(([a, b]) => a <= f.t && (b ?? Infinity) > ult.t);
    const p = { f, t: f.t, ax: [null, null], perche: null };
    if (seg && (inPausa || dt > buco)) { p.perche = inPausa ? 'pausa' : 'buco'; seg = null; }
    if (seg) {
      // dove dovrebbe essere, e quanto ci si fida
      let fuori = 0;
      const pr = [0, 1].map(i => {
        const { x, v, a, b, c } = ult.ax[i];
        const s = { x: x + v * dt, v, a: a + 2 * dt * b + dt * dt * c + T.q * dt ** 3 / 3, b: b + dt * c + T.q * dt * dt / 2, c: c + T.q * dt };
        fuori += (z[i] - s.x) ** 2 / (s.a + r);
        return s;
      });
      if (fuori > 25 && via < 4) { via++; scartati++; continue; }
      if (fuori > 25) { p.perche = 'salto'; seg = null; }
      else p.pr = pr;
    }
    via = 0;
    if (!seg) { seg = []; segmenti.push(seg); }
    // velocita' e direzione misurate dal ricevitore valgono piu' della differenza fra due posizioni
    const vz = f.v > .3 && f.dir != null && Number.isFinite(f.dir)
      ? [f.v * Math.sin(f.dir * Math.PI / 180), f.v * Math.cos(f.dir * Math.PI / 180)] : null;
    for (const i of [0, 1]) {
      let s = p.pr ? { ...p.pr[i] } : { x: z[i], v: vz ? vz[i] : 0, a: r, b: 0, c: vz ? 1 : 9 };
      if (p.pr) {
        const S = s.a + r, k = s.a / S, h = s.b / S, e = z[i] - s.x;
        s = { x: s.x + k * e, v: s.v + h * e, a: s.a * (1 - k), b: s.b * (1 - k), c: s.c - h * s.b };
      }
      if (vz) {
        const S = s.c + .36, k = s.b / S, h = s.c / S, e = vz[i] - s.v;
        s = { x: s.x + k * e, v: s.v + h * e, a: s.a - k * s.b, b: s.b * (1 - h), c: s.c * (1 - h) };
      }
      p.ax[i] = s;
    }
    seg.push(p); P.push(p); ult = p;
  }

  // il ritorno: ogni punto corretto da quelli venuti dopo
  for (const g of segmenti) for (let n = g.length - 2; n >= 0; n--) for (const i of [0, 1]) {
    const s = g[n].ax[i], q = g[n + 1].pr[i], d = g[n + 1].ax[i], dt = g[n + 1].t - g[n].t;
    const D = q.a * q.c - q.b * q.b || 1e-9;
    // G = P F' inv(Pprevista)
    const e = s.a + dt * s.b, h = s.b + dt * s.c;
    const g00 = (e * q.c - s.b * q.b) / D, g01 = (s.b * q.a - e * q.b) / D;
    const g10 = (h * q.c - s.c * q.b) / D, g11 = (s.c * q.a - h * q.b) / D;
    const dx = d.x - q.x, dv = d.v - q.v;
    g[n].ax[i] = { ...s, x: s.x + g00 * dx + g01 * dv, v: s.v + g10 * dx + g11 * dv };
  }

  // le soste: una finestra che sta tutta dentro un cerchietto
  for (const g of segmenti) {
    let j = 0;
    for (let i = 0; i < g.length; i++) {
      while (j < i && g[i].t - g[j + 1].t >= T.finestra) j++;
      if (g[i].t - g[j].t < T.finestra) continue;
      let sx = 0, sy = 0;
      for (let k = j; k <= i; k++) { sx += g[k].ax[0].x; sy += g[k].ax[1].x; }
      sx /= i - j + 1; sy /= i - j + 1;
      let ok = true;
      for (let k = j; k <= i && ok; k++) ok = Math.hypot(g[k].ax[0].x - sx, g[k].ax[1].x - sy) < T.raggio;
      if (ok) for (let k = j; k <= i; k++) g[k].fermo = true;
    }
  }

  const out = { la: [], lo: [], t: [], d: [], m: [], alt: [], rotto: [], fermo: [], scartati, buchi_s: 0 };
  let d = 0, m = 0;
  P.forEach((p, i) => {
    const la = la0 + p.ax[1].x / TR_M, lo = lo0 + p.ax[0].x / kx;
    if (i) {
      const q = P[i - 1], dt = p.t - q.t, dd = haversine([out.la[i - 1], out.lo[i - 1]], [la, lo]);
      if (p.perche === 'pausa') { /* niente: era in pausa */ }
      else if (p.perche === 'buco') {
        out.buchi_s += dt;
        if (dd / dt > .3 && dd / dt <= T.vmax) { d += dd; m += dt; }
        else if (o.auto === false) m += dt;
      } else if (p.perche === 'salto') { m += dt; if (dd / dt <= T.vmax) d += dd; }
      else if (p.fermo && q.fermo) { if (o.auto === false) m += dt; }
      else {
        /* Il filtro taglia un po' le curve, e la velocita' misurata dal ricevitore no:
           la media delle due sbaglia meno di ognuna, se raccontano la stessa strada. */
        const w = p.f.v > 0 && q.f.v > 0 ? (p.f.v + q.f.v) / 2 * dt : 0;
        d += w > dd * .6 && w < dd * 1.8 ? (dd + w) / 2 : dd; m += dt;
      }
    }
    out.la.push(la); out.lo.push(lo); out.t.push(p.t); out.d.push(d); out.m.push(m);
    out.rotto.push(!!p.perche); out.fermo.push(!!p.fermo);
    out.alt.push(p.f.alt != null && (p.f.aacc ?? 5) <= 15 ? p.f.alt : null);
  });
  out.alt = trQuote(out.alt, out.t);
  return out;
}

/** Le quote lisciate su mezzo minuto, o `null` se ne mancano troppe. */
function trQuote(alt, t) {
  const b = alt.map((a, i) => a == null ? null : [t[i], a]).filter(Boolean);
  if (b.length < 10 || b.length < alt.length * .6) return null;
  const med = b.map((_, i) => {
    const w = b.slice(Math.max(0, i - 2), i + 3).map(x => x[1]).sort((x, y) => x - y);
    return w[w.length >> 1];
  });
  let j = 0, k = 0, s = 0;
  const lisce = b.map(([x]) => {
    while (k < b.length && b[k][0] <= x + 15) s += med[k++];
    while (b[j][0] < x - 15) s -= med[j++];
    return s / (k - j);
  });
  j = 0;
  return t.map(x => { while (j < b.length - 1 && b[j + 1][0] <= x) j++; return lisce[j]; });
}

/** Metri di salita: solo quando superano tre metri, o il tremore delle quote diventa una collina. */
function trSalita(alt, da = 0, a = alt ? alt.length - 1 : 0) {
  if (!alt) return null;
  let su = 0, min = alt[da], max = alt[da];
  for (let i = da + 1; i <= a; i++) {
    if (alt[i] > max) max = alt[i];
    if (alt[i] < max - 3 || i === a) { if (max - min >= 3) su += max - min; min = max = alt[i]; }
    else if (alt[i] < min) { min = alt[i]; max = alt[i]; }
  }
  return Math.round(su);
}

/** A che secondo di movimento si passa per `metri`. */
function trTempoA(e, metri, da = 0) {
  let i = da;
  while (i < e.d.length && e.d[i] < metri) i++;
  if (i >= e.d.length) return null;
  if (!i || e.d[i] === e.d[i - 1]) return { s: e.m[i], i };
  const q = (metri - e.d[i - 1]) / (e.d[i] - e.d[i - 1]);
  return { s: e.m[i - 1] + q * (e.m[i] - e.m[i - 1]), i };
}

/** I chilometri: secondi e salita di ognuno, e il pezzo che avanza se supera i 100 metri. */
function trChilometri(e) {
  const out = [], tot = e.d[e.d.length - 1] || 0;
  let s0 = 0, i0 = 0;
  for (let k = 1; k * 1000 <= tot; k++) {
    const x = trTempoA(e, k * 1000, i0);
    out.push({ m: 1000, s: Math.round(x.s - s0), su: trSalita(e.alt, i0, x.i) });
    s0 = x.s; i0 = x.i;
  }
  const resto = tot - out.length * 1000;
  if (resto >= 100) out.push({ m: Math.round(resto), s: Math.round(e.m[e.m.length - 1] - s0), su: trSalita(e.alt, i0) });
  return out;
}

const TR_MIGLIORI = [1000, 5000, 10000, 21097, 42195];
/** Il tratto piu' veloce per ogni distanza che c'e' tutta dentro. */
function trMigliori(e) {
  const out = {}, n = e.d.length;
  for (const D of TR_MIGLIORI) {
    if (!n || e.d[n - 1] < D) break;
    let best = Infinity, i = 0;
    for (let j = 1; j < n; j++) {
      while (i + 1 < j && e.d[j] - e.d[i + 1] >= D) i++;
      const dd = e.d[j] - e.d[i];
      // un tratto con dentro un buco o un salto non e' un record: la strada vera non si sa
      if (dd >= D && !e.rotto.slice(i + 1, j + 1).some(Boolean)) best = Math.min(best, (e.m[j] - e.m[i]) * D / dd);
    }
    if (best < Infinity) out[D] = Math.round(best);
  }
  return out;
}

/* ------------------------------------------------------ tenerla, in poco posto */
/** Douglas-Peucker in metri: via i punti che non cambiano il disegno. Le rotture restano. */
function trSfoltisci(e, tol = 2.5, max = 1200) {
  const n = e.la.length;
  if (n < 3) return [...e.la.keys()];
  const kx = Math.cos(e.la[0] * Math.PI / 180) * TR_M, x = e.lo.map(v => (v - e.lo[0]) * kx), y = e.la.map(v => (v - e.la[0]) * TR_M);
  for (;; tol *= 1.6) {
    const tieni = new Uint8Array(n); tieni[0] = tieni[n - 1] = 1;
    e.rotto.forEach((r, i) => { if (r) tieni[i] = tieni[i - 1] = 1; });
    // un punto ogni minuto resta comunque: serve al passo e alle quote
    for (let i = 1, u = 0; i < n; i++) if (e.m[i] - e.m[u] >= 60) { tieni[i] = 1; u = i; }
    const fissi = [...tieni.keys()].filter(i => tieni[i]), pila = fissi.slice(1).map((b, i) => [fissi[i], b]);
    while (pila.length) {
      const [a, b] = pila.pop();
      const dx = x[b] - x[a], dy = y[b] - y[a], L = dx * dx + dy * dy;
      let w = -1, m = tol * tol;
      for (let i = a + 1; i < b; i++) {
        const u = L ? Math.max(0, Math.min(1, ((x[i] - x[a]) * dx + (y[i] - y[a]) * dy) / L)) : 0;
        const q = (x[i] - x[a] - u * dx) ** 2 + (y[i] - y[a] - u * dy) ** 2;
        if (q > m) { m = q; w = i; }
      }
      if (w > 0) { tieni[w] = 1; pila.push([a, w], [w, b]); }
    }
    const idx = [...tieni.keys()].filter(i => tieni[i]);
    if (idx.length <= max) return idx;
  }
}

/** Numeri interi in lettere, come fanno le mappe: si scrive solo la differenza da quello prima. */
function trScrivi(righe) {
  let s = '';
  const prima = [];
  for (const r of righe) r.forEach((n, i) => {
    let v = n - (prima[i] || 0); prima[i] = n;
    v = v < 0 ? -v * 2 - 1 : v * 2;
    while (v >= 32) { s += String.fromCharCode((v % 32 + 32) + 63); v = Math.floor(v / 32); }
    s += String.fromCharCode(v + 63);
  });
  return s;
}
function trLeggi(s, colonne) {
  const out = [], prima = Array(colonne).fill(0);
  let r = [], v = 0, k = 1;
  for (let i = 0; i < (s || '').length; i++) {
    const b = s.charCodeAt(i) - 63;
    if (b < 0 || b > 63) return [];
    v += (b % 32) * k; k *= 32;
    if (b >= 32) continue;
    const c = r.length;
    r.push(prima[c] += v % 2 ? -(v + 1) / 2 : v / 2);
    v = 0; k = 1;
    if (r.length === colonne) { out.push(r); r = []; }
  }
  return out;
}

/**
 * Il record da salvare. `durata_s` e' il tempo in movimento, cosi' il passo e' quello
 * vero; `totale_s` ha dentro le soste.
 */
function trRecord(fix, tipo, o = {}) {
  const e = trElabora(fix, tipo, o), n = e.t.length;
  if (n < 2) return null;
  const idx = trSfoltisci(e), media = k => {
    const L = fix.map(f => f[k]).filter(x => x > 0);
    return L.length > fix.length * .4 ? Math.round(L.reduce((a, b) => a + b, 0) / L.length) : null;
  };
  const rec = { tipo, durata_s: Math.round(e.m[n - 1]), totale_s: Math.round(e.t[n - 1] - e.t[0]), distanza_m: Math.round(e.d[n - 1]),
    tr: trScrivi(idx.map(i => [Math.round(e.la[i] * 1e5), Math.round(e.lo[i] * 1e5), Math.round(e.m[i]), Math.round((e.alt?.[i] ?? 0) * 10)])),
    km: trChilometri(e).map(k => [k.m, k.s, k.su]), best: trMigliori(e) };
  const rotti = idx.map((i, j) => e.rotto[i] ? j : -1).filter(j => j > 0), su = trSalita(e.alt);
  if (rotti.length) rec.rotti = rotti;
  if (su != null) rec.salita_m = su;
  if (e.buchi_s >= 30) rec.buchi_s = Math.round(e.buchi_s);
  if (media('cad')) rec.cad = media('cad');
  if (media('fc')) rec.fc = media('fc');
  return rec;
}

/** I punti di una sessione, `[lat, lon, secondi, quota]`: quelle vecchie li hanno in chiaro. */
function cardioPunti(rec) {
  if (rec?.tr) return trLeggi(rec.tr, 4).map(p => [p[0] / 1e5, p[1] / 1e5, p[2], rec.salita_m == null ? null : p[3] / 10]);
  return rec?.punti || [];
}

/* ------------------------------------------------------------- dal vivo */
/**
 * Lo stesso conto mentre si va. Rifarlo tutto a ogni secondo su tre ore di giro
 * sarebbe lento: si tiene il totale di quello che non cambia piu', e si rifanno gli
 * ultimi tre minuti.
 */
function trVivo(tipo, o = {}) {
  const v = { tipo, o, fix: [], pause: o.pause || [], da: 0, d0: 0, m0: 0, km: [], segno: [], d: 0, m: 0, e: null };
  return v;
}
function trAggiungi(v, f) {
  if (f) v.fix.push(f);
  const coda = v.fix.slice(v.da);
  const e = v.e = trElabora(coda, v.tipo, { ...v.o, pause: v.pause }), n = e.t.length;
  if (!n) return v;
  const dove = s => { let i = 0; while (i < n - 1 && e.t[i + 1] <= s) i++; return i; };
  const c = v.ctx != null ? dove(v.ctx) : 0;
  v.d = v.d0 + e.d[n - 1] - e.d[c]; v.m = v.m0 + e.m[n - 1] - e.m[c];
  v.fermo = e.fermo[n - 1]; v.scartati = e.scartati;
  // il passo di adesso: gli ultimi venticinque secondi in movimento
  let j = n - 1; while (j > 0 && e.m[n - 1] - e.m[j] < 25 && !e.rotto[j]) j--;
  const dd = e.d[n - 1] - e.d[j], dm = e.m[n - 1] - e.m[j];
  v.vel = !v.fermo && dm >= 8 ? dd / dm : null;
  v.qui = [e.la[n - 1], e.lo[n - 1]];
  while (v.d >= (v.km.length + 1) * 1000) {
    const x = trTempoA(e, (v.km.length + 1) * 1000 - v.d0 + e.d[c], c);
    const s = x ? v.m0 + x.s - e.m[c] : v.m;
    v.km.push(Math.round(s - v.km.reduce((a, b) => a + b, 0)));
  }
  if (coda.length > 180) {
    const k = n - 61, ctx = Math.max(c, k);
    if (k > c) {
      for (let i = c; i < ctx; i += 4) v.segno.push([e.la[i], e.lo[i], e.rotto[i]]);
      v.d0 += e.d[ctx] - e.d[c]; v.m0 += e.m[ctx] - e.m[c]; v.ctx = e.t[ctx];
      // trenta punti prima del taglio restano dentro: senza, il filtro ripartirebbe da zero
      v.da = v.fix.findIndex(x => x.t >= e.t[Math.max(0, ctx - 30)]);
    }
  }
  return v;
}
/** Il percorso fin qui, per la mappa. */
function trSegno(v) {
  const e = v.e;
  if (!e) return [];
  let c = 0; while (v.ctx != null && c < e.t.length - 1 && e.t[c + 1] <= v.ctx) c++;
  return [...v.segno, ...e.la.slice(c).map((la, i) => [la, e.lo[c + i], e.rotto[c + i]])];
}

/* -------------------------------------------------------------- la cadenza */
/**
 * Passi al minuto dall'accelerometro: ogni appoggio e' un picco, e il ritmo si
 * trova cercando dopo quanto il segnale somiglia a se stesso. `a` sono i moduli
 * dell'accelerazione a `hz` campioni al secondo. Sotto mezzo di somiglianza, niente.
 */
function trCadenza(a, hz, tipo) {
  const [lo, hi] = tipo === 'corsa' ? [135, 215] : [80, 145], n = a.length;
  if (tipo === 'bici' || n < hz * 4) return null;
  const med = a.reduce((x, y) => x + y, 0) / n, z = a.map(x => x - med);
  const e0 = z.reduce((x, y) => x + y * y, 0) / n;
  if (e0 < .25) return null;                       // telefono fermo
  const sim = L => { let s = 0; for (let i = L; i < n; i++) s += z[i] * z[i - L]; return s / (n - L) / e0; };
  let best = 0, quale = 0;
  for (let L = Math.floor(hz * 60 / hi); L <= Math.ceil(hz * 60 / lo); L++) { const s = sim(L); if (s > best) { best = s; quale = L; } }
  if (best < .5) return null;
  const p = sim(quale - 1), q = sim(quale + 1), c = p - 2 * best + q;
  return Math.round(hz * 60 / (quale + (c ? (p - q) / (2 * c) : 0)));
}

/* ------------------------------------------------------- da e verso un file */
/** GPX e TCX: quello che esportano orologi e altre app. Torna i punti pronti per `trRecord()`. */
function trDaFile(testo) {
  const x = new DOMParser().parseFromString(testo, 'application/xml');
  if (x.getElementsByTagName('parsererror').length) throw new Error('Il file non si legge');
  const di = (e, n) => [...e.getElementsByTagName('*')].find(q => q.localName.toLowerCase() === n)?.textContent.trim();
  const tutti = n => [...x.getElementsByTagName('*')].filter(q => q.localName === n);
  const num = s => s == null || s === '' || !Number.isFinite(+s) ? null : +s;
  const tcx = !tutti('trkpt').length;
  const P = (tcx ? tutti('Trackpoint') : tutti('trkpt')).map(e => ({
    la: num(tcx ? di(e, 'latitudedegrees') : e.getAttribute('lat')), lo: num(tcx ? di(e, 'longitudedegrees') : e.getAttribute('lon')),
    ms: Date.parse(di(e, 'time') || ''), alt: num(tcx ? di(e, 'altitudemeters') : di(e, 'ele')),
    fc: num(tcx ? di(e, 'heartratebpm') : di(e, 'hr')), cad: num(di(e, 'cad') ?? di(e, 'runcadence')) }))
    .filter(p => Math.abs(p.la) <= 90 && Math.abs(p.lo) <= 180 && p.la != null && p.lo != null);
  if (!P.length) throw new Error('Nel file non c\'è un percorso');
  const T = P.filter(p => Number.isFinite(p.ms)).sort((a, b) => a.ms - b.ms);
  if (T.length < 2) throw new Error('Il file ha il percorso ma non gli orari, quindi tempo e passo non si possono sapere');
  const t0 = T[0].ms, che = (tcx ? tutti('Activity')[0]?.getAttribute('Sport') : di(tutti('trk')[0] || x.documentElement, 'type')) || '';
  const fix = T.map(p => ({ t: (p.ms - t0) / 1000, la: p.la, lo: p.lo, acc: 4, alt: p.alt,
    fc: p.fc, cad: p.cad && p.cad < 120 ? p.cad * 2 : p.cad }));   // GPX e TCX contano una gamba sola
  let tipo = /bik|cycl|bici|ride/i.test(che) ? 'bici' : /walk|hik|cammin/i.test(che) ? 'camminata' : /run|cors/i.test(che) ? 'corsa' : null;
  if (!tipo) {
    const e = trElabora(fix, 'bici', { buco: 90 }), kmh = e.d[e.d.length - 1] / (e.m[e.m.length - 1] || 1) * 3.6;
    tipo = kmh < 7 ? 'camminata' : kmh < 17 ? 'corsa' : 'bici';
  }
  return { fix, tipo, quando: new Date(t0).toISOString() };
}

function trGpx(rec, nome) {
  const t0 = Date.parse(rec.quando), P = cardioPunti(rec), x = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const rotti = new Set(rec.rotti || []), q = (rec.totale_s || rec.durata_s || 0) / (rec.durata_s || 1);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Breek" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${x(nome)}</name><type>${
    { corsa: 'running', camminata: 'walking', bici: 'cycling' }[rec.tipo] || 'other'}</type><trkseg>${
    P.map((p, i) => `${rotti.has(i) ? '</trkseg><trkseg>' : ''}<trkpt lat="${p[0]}" lon="${p[1]}">${p[3] != null ? `<ele>${p[3]}</ele>` : ''}<time>${
      new Date(t0 + p[2] * q * 1000).toISOString()}</time></trkpt>`).join('\n')}</trkseg></trk></gpx>`;
}
