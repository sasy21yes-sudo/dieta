/* Il bilanciere visto dal telefono: ripetizioni, velocita', traiettoria.
 *
 * Si riprende la serie **di lato**, si tocca il disco, e l'app lo segue
 * fotogramma per fotogramma. Il disco fa due mestieri insieme: e' la cosa piu'
 * facile da riconoscere nell'inquadratura — tondo, grosso, rigido — ed e' un
 * righello che sta gia' alla distanza giusta, perche' un disco olimpico e'
 * largo 45 cm ovunque. Da li' i pixel diventano centimetri senza chiedere
 * niente a nessuno.
 *
 * **Segue il ferro, non il corpo.** Riconoscere le articolazioni vorrebbe dire
 * portarsi dietro un modello da parecchi megabyte e una libreria, e l'app non
 * ha dipendenze. Il prezzo e' che qui non si giudica la tecnica: ne' la
 * profondita' dello squat, ne' la schiena nello stacco. Lo dice anche la UI.
 *
 * Il file e' in tre pezzi, e il primo non sa niente del secondo:
 *   1. il motore: conti su fotogrammi in grigio e su liste di punti. Si prova
 *      con un disco disegnato, senza fotocamera (test.js);
 *   2. la schermata: video da file o dal vivo, stesso percorso;
 *   3. il risultato, e dove finisce: dentro la serie, come `bar`.
 *
 * Il video non si conserva e non esce dal telefono: restano i numeri.
 */
'use strict';

/* =================================================================== motore */

const BIL_LATO = 480;         // lato lungo del fotogramma su cui si lavora
const BIL_OK = 0.6;           // sotto questa somiglianza il disco e' perso
const BIL_BUCO = 0.3;         // secondi oltre i quali un vuoto non si colma in silenzio

/** Da RGBA a grigi. Il fotogramma e' `{d, w, h}`. */
function bilGrigi(rgba, w, h) {
  const d = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i++, j += 4)
    d[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
  return { d, w, h };
}

/** Un pixel, anche fuori dal bordo: il disco puo' uscire a meta'. */
function bilPx(f, x, y) {
  x = x < 0 ? 0 : x >= f.w ? f.w - 1 : x;
  y = y < 0 ? 0 : y >= f.h ? f.h - 1 : y;
  return f.d[y * f.w + x];
}

/* Quanto il cerchio (cx,cy,r) sta su un bordo: il salto di grigio fra dentro
   e fuori, mediato sul giro. Il salto e' tagliato a 40, altrimenti un riflesso
   solo vale piu' di mezzo bordo vero. */
const BIL_GIRO = Array.from({ length: 36 }, (_, i) =>
  [Math.cos(i * Math.PI / 18), Math.sin(i * Math.PI / 18)]);
function bilBordo(f, cx, cy, r) {
  let s = 0;
  const a = r + 2, b = r - 2;
  for (const [c, q] of BIL_GIRO) {
    const v = Math.abs(bilPx(f, Math.round(cx + a * c), Math.round(cy + a * q))
                     - bilPx(f, Math.round(cx + b * c), Math.round(cy + b * q)));
    s += v > 40 ? 40 : v;
  }
  return s / BIL_GIRO.length;
}
/* Per scegliere il cerchio conta anche **quanto giro** ci sta: un raggio troppo
   grande che taglia una gamba e il pavimento ha due salti fortissimi e il
   resto nel vuoto, e sulla sola media batteva il disco vero. */
function bilTondo(f, cx, cy, r) {
  let s = 0, n = 0;
  for (const [c, q] of BIL_GIRO) {
    const v = Math.abs(bilPx(f, Math.round(cx + (r + 2) * c), Math.round(cy + (r + 2) * q))
                     - bilPx(f, Math.round(cx + (r - 2) * c), Math.round(cy + (r - 2) * q)));
    s += v > 40 ? 40 : v;
    if (v > 9) n++;
  }
  return s * n / (BIL_GIRO.length * BIL_GIRO.length);
}

/**
 * Il cerchio del disco attorno al punto toccato.
 *
 * Un disco e' fatto di cerchi uno dentro l'altro — il foro, il mozzo, il
 * bordo, i dischi piccoli davanti — e serve il piu' grande: **a parita' di
 * centro** vince il raggio maggiore anche se e' parecchio meno netto, perche'
 * un anello chiaro stampato sul disco batte spesso il bordo nero su sfondo
 * scuro. Se il centro si sposta, no: e' un'altra cosa. Resta una proposta: il cursore
 * accanto serve a correggerla.
 */
function bilCerchio(f, x, y) {
  const corto = Math.min(f.w, f.h), M = Math.round(corto * 0.1);
  const rMin = Math.max(8, Math.round(corto * 0.045)), rMax = Math.round(corto * 0.38);
  const prove = [];
  for (let dy = -M; dy <= M; dy += 3) for (let dx = -M; dx <= M; dx += 3) {
    const lontano = 1 - 0.35 * Math.hypot(dx, dy) / M;
    for (let r = rMin; r <= rMax; r += 2)
      prove.push({ x: x + dx, y: y + dy, r, s: bilTondo(f, x + dx, y + dy, r) * lontano });
  }
  const top = prove.reduce((a, b) => b.s > a.s ? b : a);
  let m = top;
  for (const p of prove) {
    const stesso = Math.hypot(p.x - top.x, p.y - top.y) <= Math.max(3.1, top.r * 0.1);
    if (p.r > m.r && p.s >= top.s * (stesso ? 0.7 : 0.96)) m = p;
  }
  const giro = { ...m, s: bilTondo(f, m.x, m.y, m.r) };
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) for (let dr = -2; dr <= 2; dr++) {
    const s = bilTondo(f, m.x + dx, m.y + dy, m.r + dr);
    if (s > giro.s) Object.assign(giro, { x: m.x + dx, y: m.y + dy, r: m.r + dr, s });
  }
  return giro;
}

/* ------------------------------------------------------------ l'inseguimento */

/** Legge il campione attorno a un punto, gia' centrato e normalizzato. */
function bilLeggi(f, pti, x, y, out) {
  const n = pti.length / 2, { d, w, h } = f;
  let m = 0;
  if (x - pti.max >= 0 && y - pti.max >= 0 && x + pti.max < w && y + pti.max < h) {
    for (let i = 0; i < n; i++) m += out[i] = d[(y + pti[2 * i + 1]) * w + x + pti[2 * i]];
  } else {
    for (let i = 0; i < n; i++) m += out[i] = bilPx(f, x + pti[2 * i], y + pti[2 * i + 1]);
  }
  m /= n;
  let q = 0;
  for (let i = 0; i < n; i++) { out[i] -= m; q += out[i] * out[i]; }
  q = Math.sqrt(q) || 1;
  for (let i = 0; i < n; i++) out[i] /= q;
  return out;
}

const bilSomiglia = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

/**
 * Comincia a seguire il disco.
 *
 * I campioni stanno su anelli concentrici, piu' fitti verso il bordo, e
 * arrivano un po' fuori: un disco nero e' una macchia uniforme, e senza il suo
 * contorno non ha un posto dove stare. Due modelli: `base` e' quello toccato
 * dall'utente e non cambia mai, `vivo` si aggiorna piano perche' i dischi
 * girano e la luce cambia. Solo `vivo` scivolerebbe via un pizzico alla volta.
 */
function bilSegui(f, cx, cy, r) {
  const pti = [];
  for (const q of [0.12, 0.34, 0.54, 0.7, 0.82, 0.91, 1.08, 1.18])
    for (let i = 0; i < 32; i++) {
      const a = (i + (q * 100 % 2) / 2) * Math.PI / 16;
      pti.push(Math.round(q * r * Math.cos(a)), Math.round(q * r * Math.sin(a)));
    }
  pti.max = Math.ceil(r * 1.2) + 1;
  const n = pti.length / 2, x = Math.round(cx), y = Math.round(cy);
  const base = bilLeggi(f, pti, x, y, new Float32Array(n));
  return { x, y, r, vx: 0, vy: 0, persi: 0, pti, base, vivo: base.slice(),
           bordo: Math.max(4, bilBordo(f, x, y, r) * 0.8), buf: new Float32Array(n) };
}

/**
 * Un fotogramma: cerca il disco attorno a dove dovrebbe essere.
 * Torna `{x, y, ok, s}`; con `ok: false` il punto e' quello di prima.
 */
function bilPasso(tr, f) {
  const { pti, buf, r } = tr;
  /* Due indizi a meta': la somiglianza del disegno, e quanto il cerchio sta
     su un bordo. Il disegno da solo si perdeva quando il disco passava da uno
     sfondo chiaro a uno scuro — il contorno c'e' ancora, ma col segno
     rovesciato, e per la somiglianza e' un'altra cosa. Il bordo da solo si
     attaccherebbe a qualunque tondo della palestra. */
  const val = (mod, x, y) => {
    const s = bilSomiglia(mod, bilLeggi(f, pti, x, y, buf));
    return 0.6 * s + 0.4 * Math.min(1, bilBordo(f, x, y, r) / tr.bordo);
  };
  /* Chi e' perso cerca piu' largo a ogni fotogramma, ma attorno all'ultimo
     posto sicuro: quasi sempre e' qualcuno che e' passato davanti. */
  const W = Math.round(Math.min(r * (0.8 + tr.persi * 0.12), r * 3.2));
  const passo = W > r * 1.6 ? 4 : r > 22 ? 3 : 2;
  const px = Math.round(tr.x + tr.vx), py = Math.round(tr.y + tr.vy);
  let bx = px, by = py, bs = -2;
  for (let dy = -W; dy <= W; dy += passo) for (let dx = -W; dx <= W; dx += passo) {
    // a parita' di somiglianza vince il posto atteso
    const s = val(tr.vivo, px + dx, py + dy) - 0.04 * Math.hypot(dx, dy) / W;
    if (s > bs) { bs = s; bx = px + dx; by = py + dy; }
  }
  const sali = (mod, x, y, lim) => {
    let s = val(mod, x, y);
    for (let g = 0; g < lim; g++) {
      let mx = x, my = y, ms = s;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const v = val(mod, x + dx, y + dy);
        if (v > ms) { ms = v; mx = x + dx; my = y + dy; }
      }
      if (mx === x && my === y) break;
      x = mx; y = my; s = ms;
    }
    return { x, y, s };
  };
  const V = sali(tr.vivo, bx, by, 5), B = sali(tr.base, V.x, V.y, 3);
  const mod = B.s >= 0.6 ? tr.base : tr.vivo, m = B.s >= 0.6 ? B : V;
  const soglia = tr.persi ? BIL_OK + 0.07 : BIL_OK;
  if (Math.max(V.s, B.s) < soglia) {
    tr.persi++; tr.vx = tr.vy = 0;
    return { x: tr.x, y: tr.y, ok: false, s: Math.max(V.s, B.s) };
  }
  /* Sotto il pixel: la cima della parabola per i tre valori attorno al
     massimo. Senza, a 0,7 cm per pixel una serie lenta va a scatti. */
  const cima = (a, b, c) => { const k = a - 2 * b + c; return k < 0 ? Math.max(-.5, Math.min(.5, (a - c) / (2 * k))) : 0; };
  const x = m.x + cima(val(mod, m.x - 1, m.y), m.s, val(mod, m.x + 1, m.y));
  const y = m.y + cima(val(mod, m.x, m.y - 1), m.s, val(mod, m.x, m.y + 1));
  // dopo un vuoto la velocita' non si sa: quella stimata attraverso un salto
  // manderebbe la ricerca successiva dalla parte sbagliata
  tr.vx = tr.persi ? 0 : x - tr.x; tr.vy = tr.persi ? 0 : y - tr.y;
  tr.x = x; tr.y = y; tr.persi = 0;
  if (V.s > 0.75) {
    bilLeggi(f, pti, m.x, m.y, buf);
    for (let i = 0; i < buf.length; i++) tr.vivo[i] = tr.vivo[i] * 0.9 + buf[i] * 0.1;
  }
  return { x, y, ok: true, s: m.s };
}

/**
 * Il punto da **disegnare**, che non e' quello misurato.
 *
 * Da fermo la misura balla di qualche decimo di pixel: nei conti non pesa
 * (vengono lisciati), ma sullo schermo il cerchio trema e la scia diventa uno
 * scarabocchio. Il segno e' tirato come da uno spago: finche' la misura sta
 * dentro lo spago non si muove, oltre la segue a quella distanza. Un filtro
 * nel tempo avrebbe tolto lo stesso tremolio restando indietro nelle salite
 * veloci; questo e' indietro al massimo di uno spago.
 */
function bilMostra(tr, p) {
  if (tr.mx == null) { tr.mx = p.x; tr.my = p.y; }
  if (p.ok) {
    const z = Math.max(0.8, tr.r * 0.03), dx = p.x - tr.mx, dy = p.y - tr.my, d = Math.hypot(dx, dy);
    if (d > z) { tr.mx += dx * (1 - z / d); tr.my += dy * (1 - z / d); }
  }
  p.mx = tr.mx; p.my = tr.my;
  return p;
}

/* ---------------------------------------------------------------- la serie */

/**
 * Dai punti alle ripetizioni.
 *
 * @param punti  [{t, x, y, ok}] in secondi e pixel, y verso il basso
 * @param cmPx   centimetri per pixel
 *
 * Una ripetizione e' **una salita**: vale per la panca, lo squat, lo stacco e
 * il rematore, dove la fase che si misura e' sempre quella in cui il
 * bilanciere sale. La velocita' e' la media della salita (quella che la
 * letteratura chiama media concentrica), presa fra il 3% e il 97% della corsa:
 * il fermo in fondo e l'assestamento in cima non sono spinta.
 */
function bilAnalizza(punti, cmPx) {
  const vuota = { reps: [], scartate: 0, perso: 0, durata: 0 };
  const buoni = punti.filter(p => p.ok);
  if (buoni.length < 8) return vuota;
  const t0 = buoni[0].t, t1 = buoni[buoni.length - 1].t, x0 = buoni[0].x, y0 = buoni[0].y;
  const dt = 1 / 30, n = Math.floor((t1 - t0) / dt) + 1;
  if (n < 12) return vuota;

  // passo regolare, e i vuoti lunghi segnati
  let h = new Array(n), x = new Array(n);
  const buchi = [];
  for (let i = 1; i < buoni.length; i++)
    if (buoni[i].t - buoni[i - 1].t > BIL_BUCO) buchi.push([buoni[i - 1].t, buoni[i].t]);
  // perso sul finire e mai piu' ritrovato: e' un vuoto anche quello
  const coda = punti[punti.length - 1].t;
  if (coda - t1 > BIL_BUCO) buchi.push([t1 - 0.1, coda]);
  for (let i = 0, j = 0; i < n; i++) {
    const t = t0 + i * dt;
    while (j < buoni.length - 2 && buoni[j + 1].t < t) j++;
    const a = buoni[j], b = buoni[j + 1], q = Math.max(0, Math.min(1, (t - a.t) / ((b.t - a.t) || 1)));
    h[i] = (y0 - (a.y + (b.y - a.y) * q)) * cmPx;
    x[i] = (a.x + (b.x - a.x) * q - x0) * cmPx;
  }
  const liscia = v => {
    const K = [0.06, 0.24, 0.4, 0.24, 0.06];
    return v.map((_, i) => K.reduce((s, k, j) => s + k * v[Math.max(0, Math.min(n - 1, i + j - 2))], 0));
  };
  h = liscia(h); x = liscia(x);

  /* Cime e valli con un'isteresi: un'inversione esiste quando il bilanciere e'
     tornato indietro di un pezzo vero. La soglia viene dalla corsa di questa
     serie, cosi' staccare la panca dai ganci o fare un passo con lo squat non
     contano come ripetizioni, e il minimo di 8 cm regge il rumore. */
  const ord = h.slice().sort((a, b) => a - b);
  const corsa = ord[Math.floor(n * 0.97)] - ord[Math.floor(n * 0.03)];
  const T = Math.max(8, corsa * 0.35);
  const est = [];
  let lo = 0, hi = 0, verso = 0;
  for (let i = 1; i < n; i++) {
    if (h[i] > h[hi]) hi = i;
    if (h[i] < h[lo]) lo = i;
    if (verso >= 0 && h[hi] - h[i] >= T) { est.push({ i: hi, cima: true }); verso = -1; lo = i; }
    else if (verso <= 0 && h[i] - h[lo] >= T) { est.push({ i: lo, cima: false }); verso = 1; hi = i; }
  }
  if (verso) est.push(verso > 0 ? { i: hi, cima: true } : { i: lo, cima: false });

  let reps = [];
  for (let e = 1; e < est.length; e++) {
    if (!est[e].cima || est[e - 1].cima) continue;
    const a = est[e - 1].i, b = est[e].i, rom = h[b] - h[a];
    if (rom < T) continue;
    // inizio e fine della spinta, cercati dalla meta' corsa verso fuori
    let m = a; while (h[m] < h[a] + rom / 2) m++;
    let i0 = m, i1 = m;
    while (i0 > a && h[i0] > h[a] + rom * 0.03) i0--;
    while (i1 < b && h[i1] < h[b] - rom * 0.03) i1++;
    let giu = null, vg = null, ga = null, gb = null;
    if (e >= 2) {
      const c = est[e - 2].i, romG = h[c] - h[a];
      let g = c; while (g < a && h[g] > h[c] - romG / 2) g++;
      let g0 = g, g1 = g;
      while (g0 > c && h[g0] < h[c] - romG * 0.03) g0--;
      while (g1 < a && h[g1] > h[a] + romG * 0.03) g1++;
      giu = (g1 - g0) * dt;
      vg = (h[g0] - h[g1]) / 100 / (giu || dt);
      ga = t0 + g0 * dt; gb = t0 + g1 * dt;
    }
    let picco = 0;
    for (let i = i0 + 1; i < i1; i++) picco = Math.max(picco, (h[i + 1] - h[i - 1]) / (2 * dt));
    const fetta = x.slice(i0, i1 + 1);
    const ta = t0 + i0 * dt, tb = t0 + i1 * dt;
    const via = [];
    for (let q = 0; q < 16; q++) {
      const i = Math.round(i0 + (i1 - i0) * q / 15);
      via.push(Math.round((x[i] - x[i0]) * 10), Math.round((h[i] - h[i0]) * 10));   // millimetri
    }
    reps.push({ ta, tb, ga, gb, rom, su: tb - ta, giu, vg,
      v: (h[i1] - h[i0]) / 100 / ((i1 - i0) * dt || dt), picco: picco / 100,
      orz: Math.max(...fetta) - Math.min(...fetta), via,
      dubbia: buchi.some(([p, q]) => p < tb && q > ta),
      dubbiaGiu: ga != null && buchi.some(([p, q]) => p < gb && q > ga) });
  }
  /* Le salite che non sono ripetizioni: troppo corte (un aggiustamento, una
     ripetizione non chiusa) o, in testa alla serie, molto piu' lunghe delle
     altre — prendere da terra il bilanciere del rematore o del curl. */
  const tutte = reps.length;
  if (tutte >= 3) {
    const med = reps.map(r => r.rom).sort((a, b) => a - b)[tutte >> 1];
    reps = reps.filter((r, i) => r.rom >= med * 0.55 && !(i === 0 && r.rom > med * 1.6));
  }
  return { reps, scartate: tutte - reps.length, durata: t1 - t0, h, t0, dt,
           perso: buchi.reduce((s, [a, b]) => s + b - a, 0) };
}

/** Quello che resta scritto nella serie: numeri tondi, due salite intere. */
function bilRiassunto(A, disco) {
  const R = A.reps.filter(r => !r.dubbia);
  const q = (v, d) => v == null ? null : +v.toFixed(d);
  const bar = { disco, v: A.reps.map(r => r.dubbia ? null : q(r.v, 2)),
    rom: A.reps.map(r => Math.round(r.rom)), su: A.reps.map(r => q(r.su, 1)),
    giu: A.reps.map(r => q(r.giu, 1)), orz: A.reps.map(r => Math.round(r.orz)) };
  if (R.length) {
    const best = R.reduce((a, b) => b.v > a.v ? b : a), ult = R[R.length - 1];
    bar.via = best.via;
    if (ult !== best) bar.viaUlt = ult.via;
  }
  return bar;
}

/** La piu' veloce, l'ultima, e quanto si e' perso fra le due. */
function bilCalo(bar) {
  const v = (bar?.v || []).filter(x => x > 0);
  if (!v.length) return null;
  const best = Math.max(...v), ult = v[v.length - 1];
  return { best, ult, n: v.length, calo: v.length > 1 ? (best - ult) / best : null };
}

/**
 * Cosa si sa della serie all'istante `t`: e' quello che scrive il riquadro sul
 * video. Viene tutto dall'analisi gia' fatta, quindi i numeri sono gli stessi
 * dell'esito. La fase in corso mostra la media **fin li'**, e si ferma sul suo
 * valore quando finisce.
 */
function bilDati(A, t) {
  const alt = s => A.h[Math.max(0, Math.min(A.h.length - 1, Math.round((s - A.t0) / A.dt)))];
  const leggi = (da, a, vel, buio) => {
    let val = null, ora = false;
    for (const r of A.reps) {
      if (r[da] == null || r[da] > t) continue;
      if (t >= r[a]) { val = r[buio] ? null : r[vel]; ora = false; continue; }
      ora = true;
      // i primi decimi sono rumore: resta il numero di prima
      if (r[buio]) val = null;
      else if (t - r[da] > 0.2) val = Math.abs(alt(t) - alt(r[da])) / 100 / (t - r[da]);
    }
    return { val, ora };
  };
  const fatte = A.reps.filter(r => r.tb <= t), ult = fatte[fatte.length - 1];
  const vv = fatte.map(r => r.dubbia ? null : r.v), buone = vv.filter(v => v > 0);
  return { n: fatte.length, vv, max: Math.max(0, ...A.reps.filter(r => !r.dubbia).map(r => r.v)),
    giu: leggi('ga', 'gb', 'vg', 'dubbiaGiu'), su: leggi('ta', 'tb', 'v', 'dubbia'),
    corsa: ult ? ult.rom : null,
    calo: buone.length > 1 && ult.v > 0 && !ult.dubbia ? 1 - ult.v / Math.max(...buone) : null };
}

/**
 * Di quanto l'orologio della ripresa dal vivo e' avanti su quello del file.
 *
 * Il registratore parte quando vuole, e non dice quando. I due inseguimenti
 * pero' guardano lo stesso disco: lo scarto giusto e' quello che fa combaciare
 * le due altezze. Finche' il disco e' fermo tutti gli scarti vanno bene, e si
 * torna `null`.
 */
function bilScarto(nuovi, prima, r) {
  const a = nuovi.filter(p => p.ok), b = prima.filter(p => p.ok);
  if (a.length < 8 || b.length < 8) return null;
  const yy = a.map(p => p.y);
  if (Math.max(...yy) - Math.min(...yy) < r * 0.6) return null;
  const base = prima[0].t - nuovi[0].t;
  let best = null;
  for (let q = -0.5; q <= 2; q += 0.02) {
    let s = 0, n = 0, j = 0;
    for (const p of a) {
      const t = p.t + base + q;
      if (t < b[0].t || t > b[b.length - 1].t) continue;
      while (j < b.length - 2 && b[j + 1].t < t) j++;
      const f = (t - b[j].t) / ((b[j + 1].t - b[j].t) || 1);
      s += Math.abs(b[j].y + (b[j + 1].y - b[j].y) * f - p.y); n++;
    }
    if (n >= a.length * 0.6 && (!best || s / n < best.s)) best = { s: s / n, q };
  }
  return best && base + best.q;
}

/* ================================================================ schermata
 *
 * Lo stesso nero della fotocamera e di "riallinea", e le stesse classi: e'
 * il terzo mestiere della stessa schermata. Tre momenti, uno alla volta:
 *   disco   si inquadra (o si sceglie il punto del video) e si tocca il disco
 *   segue   il disco e' seguito, le ripetizioni si contano in grande
 *   esito   il risultato, sulle superfici dell'app
 */
let bil = null;

function bilChiudi() {
  if (!bil) return;
  const c = bil; bil = null;
  c.segue = false;
  for (const r of [c.rec, c.scrive])
    if (r && r.state !== 'inactive') { try { r.stop(); } catch {} }
  bilSpegni(c);
  if (c.onres) {
    removeEventListener('resize', c.onres);
    removeEventListener('orientationchange', c.onres);
  }
  try { c.video?.pause(); } catch {}
  if (c.url) URL.revokeObjectURL(c.url);
  c.root?.remove();
  document.documentElement.classList.remove('camf-on');
}
/** Solo la fotocamera e lo schermo acceso: il resto della schermata resta. */
function bilSpegni(c) {
  c.stream?.getTracks().forEach(t => t.stop());
  c.stream = null;
  try { c.lock?.release?.(); } catch {}
  c.lock = null;
}

/** Gli esercizi in cui c'e' un disco da seguire. */
const bilAdatto = ex => !!ex && (ex.attrezzo === 'bilanciere' || /multipower/i.test(ex.nome || ''));

/**
 * Apre la schermata.
 * @param {object} o
 *   file    un video gia' girato; senza, parte la fotocamera
 *   ex, kg  l'esercizio e il carico, se si sanno gia'
 *   onUsa   ({reps, bar}) => void — chi la apre da una serie si riprende i
 *           numeri; senza, il risultato si salva da qui come serie nuova
 */
function bilApri(o = {}) {
  bilChiudi(); camfChiudi();
  const c = bil = { ...o, fase: 'disco', cerchio: null, punti: [], tr: null,
    disco: +(S.settings?.discoCm) || 45, segue: false };
  const root = c.root = el('div', 'camf bil');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Segui il bilanciere');

  const top = el('div', 'alli-top');
  const x = el('button', 'camf-t', '&#10005;');
  x.setAttribute('aria-label', 'Chiudi');
  x.onclick = bilChiudi;
  c.tit = el('div', 'alli-tit');
  c.via = el('button', 'alli-ok');
  top.append(x, c.tit, c.via);

  const stage = c.stage = el('div', 'camf-stage');
  const box = c.box = el('div', 'camf-v');
  const v = c.video = el('video');
  v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
  c.ov = el('canvas', 'bil-ov');
  c.num = el('div', 'bil-num'); c.num.hidden = true;
  c.err = el('div', 'camf-err'); c.err.hidden = true;
  box.append(v, c.ov, c.num, logoMarchio());
  stage.append(box, c.err);
  c.pan = el('div', 'alli-pan bil-pan');
  root.append(top, stage, c.pan);
  document.body.append(root);
  document.documentElement.classList.add('camf-on');

  c.cv = document.createElement('canvas');
  c.cx = c.cv.getContext('2d', { willReadFrequently: true });
  v.onloadedmetadata = () => { if (bil !== c) return; bilMisura(); if (c.fase === 'disco') bilComandi(); };
  c.onres = () => bilMisura();
  addEventListener('resize', c.onres);
  addEventListener('orientationchange', c.onres);
  bilTocchi(c);
  if (o.file) bilCaricaFile(o.file); else bilAccendi();
  bilMisura();
  bilComandi();
}

/** Il riquadro prende la forma del fotogramma, come nella fotocamera. */
function bilMisura() {
  const c = bil; if (!c || c.fase === 'esito') return;
  const vw = c.video.videoWidth || 9, vh = c.video.videoHeight || 16;
  const s = c.stage.getBoundingClientRect();
  if (!s.width || !s.height) return;
  const f = Math.min(s.width / vw, s.height / vh);
  c.box.style.width = Math.round(vw * f) + 'px';
  c.box.style.height = Math.round(vh * f) + 'px';
  /* Se il telefono ruota mentre si sceglie il disco, il fotogramma e' un altro
     e il cerchio di prima non vuol dire piu' niente. Mentre si segue non si
     tocca: la forma del lavoro e' quella con cui si e' cominciato. */
  const k = BIL_LATO / Math.max(vw, vh);
  const w = Math.round(vw * k), h = Math.round(vh * k);
  if (!c.segue && (c.cv.width !== w || c.cv.height !== h)) {
    c.cv.width = w; c.cv.height = h; c.cerchio = null;
  }
  const d = Math.min(3, devicePixelRatio || 1);
  c.ov.width = Math.round(vw * f * d); c.ov.height = Math.round(vh * f * d);
  bilDisegna();
}

async function bilAccendi() {
  const c = bil; if (!c) return;
  try {
    const st = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, frameRate: { ideal: 60 } },
      audio: false });
    if (bil !== c) return st.getTracks().forEach(t => t.stop());
    c.stream = st;
    c.video.srcObject = st;
    await c.video.play().catch(() => {});
    // se il telefono si spegne a meta' serie la ripresa finisce li'
    try { c.lock = await navigator.wakeLock?.request('screen'); } catch {}
    if (bil !== c) bilSpegni(c);
  } catch (e) {
    if (bil !== c) return;
    c.err.hidden = false;
    c.err.innerHTML = '<b>Non riesco ad accendere la fotocamera.</b>'
      + '<span>Su iPhone succede se il permesso è stato negato — si rimette '
      + 'da Impostazioni &rsaquo; Safari. Intanto puoi girare il video con '
      + 'la fotocamera del telefono e sceglierlo qui.</span>';
    c.tit.innerHTML = '<b>Senza fotocamera</b>';
  }
}

function bilCaricaFile(file) {
  const c = bil; if (!c) return;
  c.file = file; c.err.hidden = true;
  if (c.url) URL.revokeObjectURL(c.url);
  const v = c.video;
  v.srcObject = null;
  v.src = c.url = URL.createObjectURL(file);
  v.onerror = () => {
    if (bil !== c) return;
    c.err.hidden = false;
    c.err.innerHTML = '<b>Questo video non si apre.</b><span>Prova con un altro '
      + 'file, o con un video girato dalla fotocamera del telefono.</span>';
  };
  /* Safari non mostra niente finche' non gli si chiede un istante, e un video
     registrato qui dentro puo' non sapere quanto dura: saltare oltre la fine
     glielo fa scoprire. */
  v.onloadeddata = () => {
    if (bil !== c) return;
    if (!isFinite(v.duration)) {
      v.ondurationchange = () => {
        if (!isFinite(v.duration)) return;
        v.ondurationchange = null; v.currentTime = 0.01;
        if (bil === c) bilComandi();
      };
      v.currentTime = 1e7;
    } else if (!v.currentTime) v.currentTime = 0.01;
    bilMisura(); bilComandi();
  };
  v.load();
}

/** Il fotogramma che si vede adesso, in grigio e alla misura di lavoro. */
function bilFoto(c) {
  const { width: w, height: h } = c.cv;
  if (!c.video.videoWidth || !w) return null;
  c.cx.drawImage(c.video, 0, 0, w, h);
  return bilGrigi(c.cx.getImageData(0, 0, w, h).data, w, h);
}

/* ---------------------------------------------------------- toccare il disco */
function bilTocchi(c) {
  let p = null;
  const dove = e => {
    const r = c.box.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width * c.cv.width,
             y: (e.clientY - r.top) / r.height * c.cv.height };
  };
  c.box.onpointerdown = e => {
    if (c.fase !== 'disco' || !c.video.videoWidth) return;
    p = { ...dove(e), da: c.cerchio && { ...c.cerchio }, mosso: false };
    try { c.box.setPointerCapture(e.pointerId); } catch {}
  };
  // trascinare sposta il cerchio, toccare ne cerca uno nuovo
  c.box.onpointermove = e => {
    if (!p || !p.da) return;
    const q = dove(e), dx = q.x - p.x, dy = q.y - p.y;
    if (!p.mosso && Math.hypot(dx, dy) < 5) return;
    p.mosso = true;
    c.cerchio = { ...p.da, x: p.da.x + dx, y: p.da.y + dy };
    bilDisegna();
  };
  c.box.onpointerup = () => {
    if (p && !p.mosso) {
      const f = bilFoto(c);
      if (f) c.cerchio = bilCerchio(f, Math.round(p.x), Math.round(p.y));
      bilComandi(); bilDisegna();
    }
    p = null;
  };
  c.box.onpointercancel = () => { p = null; };
}

/* ------------------------------------------------------------- i comandi */
function bilCursore(nome, min, max, val, testo, fn, passo = 1) {
  const r = el('label', 'alli-cur');
  const i = el('input');
  i.type = 'range'; i.min = min; i.max = max; i.step = passo; i.value = val;
  i.setAttribute('aria-label', nome);
  const v = el('span', 'v', testo(+val));
  i.oninput = () => { fn(+i.value); v.textContent = testo(+i.value); };
  r.append(el('span', 'l', nome), i, v);
  return r;
}

function bilComandi() {
  const c = bil; if (!c) return;
  const pan = c.pan, v = c.video;
  pan.innerHTML = '';
  if (c.fase === 'segue') {
    c.via.textContent = 'Ferma'; c.via.disabled = false; c.via.className = 'alli-ok ferma';
    c.via.onclick = () => bilFine();
    c.tit.innerHTML = c.file ? '<b>Seguo il disco</b><span>si ferma da solo a fine video</span>'
      : '<b>Vai con la serie</b><span>torna a fermare quando hai finito</span>';
    c.stato = el('p', 'bil-nota', '');
    pan.append(c.stato);
    return bilMisuraDopo();
  }
  if (c.fase === 'esporta') {
    c.via.textContent = 'Annulla'; c.via.disabled = false; c.via.className = 'alli-ok';
    c.via.onclick = () => { c.fase = 'esito'; };
    c.tit.innerHTML = '<b>Preparo il video</b><span>ci mette quanto dura la serie</span>';
    return bilMisuraDopo();
  }
  const pronto = !!v.videoWidth;
  c.via.className = 'alli-ok';
  c.via.textContent = c.file ? 'Analizza' : 'Avvia';
  c.via.disabled = !c.cerchio;
  c.via.onclick = () => bilParti();
  c.tit.innerHTML = !pronto ? (c.file ? '<b>Apro il video…</b>' : '<b>Accendo la fotocamera…</b>')
    : c.cerchio ? '<b>Il cerchio sta sul bordo?</b><span>trascinalo, o regolalo qui sotto</span>'
    : '<b>Tocca il centro del disco</b><span>il più grande, quello verso di te</span>';

  if (c.file && isFinite(v.duration) && v.duration > 0)
    pan.append(bilCursore('Inizio', 0, Math.max(0, v.duration - 0.3).toFixed(2),
      v.currentTime.toFixed(2), t => nf(t, 1) + ' s', t => {
        v.currentTime = t;
        // il cerchio vale per il fotogramma su cui e' stato messo
        if (c.cerchio) { c.cerchio = null; c.via.disabled = true; bilDisegna(); }
      }, 0.05));
  if (c.cerchio) {
    const corto = Math.min(c.cv.width, c.cv.height);
    pan.append(bilCursore('Cerchio', 8, Math.round(corto * .48), c.cerchio.r,
      () => '', r => { if (c.cerchio) { c.cerchio.r = r; bilDisegna(); } }));
    pan.append(bilCursore('Disco', 20, 50, c.disco, n => n + ' cm',
      n => { c.disco = n; S.settings.discoCm = n; save(); }));
    pan.append(el('p', 'bil-nota', c.cerchio.r < corto * .06
      ? 'Il disco è molto piccolo: avvicina il telefono, o la misura balla.'
      : '45 cm è il disco olimpico. Se i tuoi sono più piccoli, misurali una volta.'));
  } else if (!c.file) {
    pan.append(el('p', 'bil-nota', 'Telefono fermo e di lato, all’altezza del '
      + 'bilanciere, con tutta la corsa dentro l’inquadratura.'));
  }
  const b = el('button', 'bil-alt', c.file ? 'Cambia video' : 'Scegli un video');
  b.onclick = () => bilScegliFile(f => {
    if (bil !== c) return;
    bilSpegni(c); c.cerchio = null; c.girato = null; bilCaricaFile(f); bilComandi();
  });
  pan.append(b);
  bilMisuraDopo();
}
/* I comandi cambiano altezza, e il palco con loro. */
function bilMisuraDopo() { requestAnimationFrame(() => bilMisura()); }

function bilScegliFile(fn) {
  const i = el('input');
  i.type = 'file'; i.accept = 'video/*'; i.hidden = true;
  document.body.append(i);          // su iOS un input fuori pagina puo' non aprirsi
  i.onchange = () => { const f = i.files?.[0]; i.remove(); if (f) fn(f); };
  i.addEventListener('cancel', () => i.remove());
  i.click();
}

/* ------------------------------------------------------------ l'inseguimento */
function bilParti() {
  const c = bil; if (!c?.cerchio) return;
  const f = bilFoto(c); if (!f) return;
  c.tr = bilSegui(f, c.cerchio.x, c.cerchio.y, c.cerchio.r);
  c.daDove = { x: c.tr.x, y: c.tr.y, t: c.file ? c.video.currentTime : 0 };
  // di chi e' l'orologio dei punti: `c.file` non basta, l'esportazione carica
  // anche la ripresa dal vivo come file
  c.suFile = !!c.file;
  c.punti = []; c.scelto = null; c.segue = true; c.fase = 'segue'; c.letto = -1; c.perso = false;
  c.num.hidden = false; c.num.textContent = '0';
  bilComandi();
  const v = c.video;
  if (c.file) {
    v.onended = () => { if (bil === c && c.segue) bilFine(); };
    v.play().catch(() => {
      if (bil !== c || !c.segue) return;
      c.segue = false; c.fase = 'disco'; c.num.hidden = true; bilComandi();
      toast('Il video non parte: riprova.');
    });
  } else {
    /* Intanto si registra. Se il disco si perde a meta' serie, la serie non e'
       da rifare: si ritocca sul video appena girato. */
    c.pezzi = [];
    try {
      c.rec = new MediaRecorder(c.stream, { videoBitsPerSecond: 4e6 });
      c.rec.ondataavailable = e => { if (e.data?.size) c.pezzi.push(e.data); };
      c.rec.start(1000);
    } catch { c.rec = null; }
  }
  bilGiro(c);
}

function bilGiro(c) {
  const v = c.video;
  const prenota = () => {
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(uno);
    else requestAnimationFrame(n => uno(n, null));
  };
  function uno(ora, meta) {
    if (bil !== c || !c.segue) return;
    /* Il tempo e' quello del **fotogramma**, non quello in cui ci si arriva:
       un telefono impegnato ne salta qualcuno, e con l'orologio del codice la
       velocita' ballerebbe insieme al carico del processore. */
    if (!c.file && !c.orologio) c.orologio = isFinite(meta?.captureTime) ? 'scatto' : 'arrivo';
    const t = c.file ? (meta?.mediaTime ?? v.currentTime)
      : (c.orologio === 'scatto' ? meta?.captureTime : ora) / 1000;
    if (t > c.letto) {
      c.letto = t;
      const f = bilFoto(c);
      if (f) { c.punti.push(bilMostra(c.tr, { t, ...bilPasso(c.tr, f) })); bilAggiorna(c); }
    }
    prenota();
  }
  prenota();
}

function bilAggiorna(c) {
  bilDisegna();
  if (c.punti.length % 6) return;
  c.num.textContent = bilAnalizza(c.punti, c.disco / (2 * c.tr.r)).reps.length;
  const perso = c.tr.persi > 8;
  if (c.stato && c.perso !== perso) {
    c.perso = perso;
    c.stato.textContent = perso ? 'Non vedo il disco: lo riprendo appena torna libero.' : '';
  }
}

async function bilFine() {
  const c = bil; if (!c || !c.segue) return;
  c.segue = false; c.fase = 'esito';
  c.video.pause();
  if (c.rec && c.rec.state !== 'inactive')
    await new Promise(ok => {
      c.rec.onstop = ok;
      try { c.rec.stop(); } catch { ok(); }
      setTimeout(ok, 1500);          // se `stop` non arriva mai, si va avanti senza
    });
  if (bil !== c) return;
  if (c.pezzi?.length)
    c.girato = new Blob(c.pezzi, { type: c.rec?.mimeType || c.pezzi[0].type || 'video/mp4' });
  c.pezzi = null; c.rec = null;
  bilSpegni(c);
  c.A = bilAnalizza(c.punti, c.disco / (2 * c.tr.r));
  bilEsito();
}

/** Si torna al video — quello scelto, o quello appena girato — a ritoccare. */
function bilRifai() {
  const c = bil; if (!c) return;
  c.esito?.remove(); c.esito = null;
  c.fase = 'disco'; c.cerchio = null; c.num.hidden = true; c.punti = []; c.tr = null; c.pronto = null;
  const f = c.file || c.girato;
  if (f) bilCaricaFile(f); else { c.video.srcObject = null; bilAccendi(); }
  bilComandi();
}

/* ------------------------------------------------------- quello che si vede */
/* due passate, scura sotto e chiara sopra: si legge su qualunque palestra */
function bilTratto(g, u, fn, col) {
  g.lineJoin = g.lineCap = 'round';
  g.beginPath(); fn(); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 5 * u; g.stroke();
  g.beginPath(); fn(); g.strokeStyle = col; g.lineWidth = 2.5 * u; g.stroke();
}
/** Il disco e la sua scia: gli ultimi sei secondi, o sarebbe uno scarabocchio. */
function bilScia(g, k, u, tr, punti) {
  const ult = punti[punti.length - 1]?.t ?? 0;
  const pp = punti.filter(p => p.ok && p.t > ult - 6);
  // curva per i punti di mezzo: coi segmenti ogni fotogramma era uno spigolo
  if (pp.length > 1) bilTratto(g, u, () => {
    g.moveTo(pp[0].mx * k, pp[0].my * k);
    for (let i = 1; i < pp.length; i++) {
      const a = pp[i - 1], b = pp[i];
      g.quadraticCurveTo(a.mx * k, a.my * k, (a.mx + b.mx) / 2 * k, (a.my + b.my) / 2 * k);
    }
    g.lineTo(tr.mx * k, tr.my * k);
  }, '#fff');
  bilTratto(g, u, () => g.arc((tr.mx ?? tr.x) * k, (tr.my ?? tr.y) * k, tr.r * k, 0, 7),
    tr.persi ? '#F2C33C' : '#6FC8AA');
}
/* ------------------------------------------------- il riquadro sul video */
const BIL_RIQ = { w: 168, h: 152 };       // in trecentosessantesimi del lato corto

/**
 * In che angolo sta il riquadro: quello dove il disco passa meno. Il quarto
 * angolo, in basso a destra, e' della firma.
 */
function bilAngolo(punti, k, W, H, r, w, h, m) {
  let best = null;
  for (const [x, y] of [[m, m], [W - m - w, m], [m, H - m - h]]) {
    const n = punti.filter(p => p.ok && p.x * k > x - r && p.x * k < x + w + r
      && p.y * k > y - r && p.y * k < y + h + r).length;
    if (!best || n < best.n) best = { x, y, n };
  }
  return best;
}

/** Il riquadro: ripetizioni, velocita' in discesa e in salita, corsa e calo. */
function bilRiquadro(g, x, y, u, d, titolo) {
  const { w, h } = BIL_RIQ, F = '-apple-system, "Segoe UI", Roboto, sans-serif';
  const num = (v, dec, un) => v == null ? '–' : nf(v, dec) + ' ' + un;
  g.save();
  g.translate(x, y); g.scale(u, u);
  const sf = g.createLinearGradient(0, 0, w * .5, h);
  sf.addColorStop(0, 'rgba(18,89,74,.8)'); sf.addColorStop(1, 'rgba(0,0,0,.72)');
  g.beginPath(); g.roundRect(0, 0, w, h, 14);
  g.fillStyle = sf; g.fill();
  g.strokeStyle = '#6FC8AA'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';

  g.font = `700 34px ${F}`;
  g.fillText(d.n, 12, 37);
  const dx = 12 + g.measureText(d.n).width + 8;
  g.font = `600 12px ${F}`;
  g.fillText(d.n === 1 ? 'ripetizione' : 'ripetizioni', dx, titolo ? 23 : 36);
  if (titolo) {
    g.font = `400 11px ${F}`;
    let t = titolo;
    // si accorcia il nome, non il carico
    const [nome, kg] = titolo.split(' · '), coda = kg ? ' · ' + kg : '';
    for (let n = nome.length; n > 2 && g.measureText(t).width > w - dx - 8; n--) t = nome.slice(0, n).trim() + '…' + coda;
    g.fillText(t, dx, 37);
  }
  const righe = [
    ['Discesa', num(d.giu.val, 2, 'm/s'), d.giu.ora], ['Salita', num(d.su.val, 2, 'm/s'), d.su.ora],
    ['Corsa', num(d.corsa, 0, 'cm')],
    ['Dalla più rapida', d.calo == null ? '–' : d.calo < .005 ? '0%' : '−' + nf(d.calo * 100) + '%']];
  righe.forEach(([l, v, ora], i) => {
    const yy = 59 + i * 17;
    // la fase in corso: una riga piena sotto, il resto sta fermo
    if (ora) { g.fillStyle = 'rgba(111,200,170,.38)'; g.beginPath(); g.roundRect(6, yy - 12.5, w - 12, 16.5, 5); g.fill(); g.fillStyle = '#fff'; }
    g.textAlign = 'left'; g.font = `400 12px ${F}`; g.fillText(l, 12, yy);
    g.textAlign = 'right'; g.font = `700 12.5px ${F}`; g.fillText(v, w - 12, yy);
  });
  /* una barra per ripetizione: quanto erano rapide, una accanto all'altra */
  const n = Math.max(6, d.vv.length), passo = (w - 24) / n, la = Math.min(passo - 2, 16);
  d.vv.forEach((v, i) => {
    const a = v ? Math.max(2, 20 * v / (d.max || 1)) : 2;
    g.globalAlpha = i === d.vv.length - 1 ? 1 : .55;
    g.beginPath(); g.roundRect(12 + i * passo, h - 10 - a, la, a, 2); g.fill();
  });
  g.restore();
}

/** Esercizio e carico da scrivere nel riquadro, se si sanno. */
function bilTitolo(c) {
  const { ex, kg } = c.scelto?.() || c;
  return ex ? (esercizio(ex)?.nome || '') + (kg > 0 ? ` · ${nf(kg, kg % 1 ? 1 : 0)} kg` : '') : '';
}

function bilDisegna() {
  const c = bil; if (!c || !c.ov.width) return;
  const g = c.ov.getContext('2d'), k = c.ov.width / (c.cv.width || 1);
  g.clearRect(0, 0, c.ov.width, c.ov.height);
  const u = c.ov.width / (c.box.clientWidth || 1);
  const tratto = (fn, col) => bilTratto(g, u, fn, col);
  if (c.fase === 'segue' && c.tr) {
    bilScia(g, k, u, c.tr, c.punti);
  } else if (c.cerchio && c.fase === 'disco') {
    const q = c.cerchio;
    tratto(() => g.arc(q.x * k, q.y * k, q.r * k, 0, 7), '#6FC8AA');
    tratto(() => {
      g.moveTo((q.x - 5) * k, q.y * k); g.lineTo((q.x + 5) * k, q.y * k);
      g.moveTo(q.x * k, (q.y - 5) * k); g.lineTo(q.x * k, (q.y + 5) * k);
    }, '#6FC8AA');
  }
}

/* ================================================================= l'esito */

/** La frase in cima: prima cosa e' successo, poi i numeri. */
function bilFrase(bar) {
  const C = bilCalo(bar);
  if (!C) return 'Ho contato le ripetizioni, ma il disco è rimasto coperto troppo '
    + 'a lungo per misurarne la velocità.';
  if (C.n === 1) return `La salita è andata a <b>${nf(C.best, 2)} m/s</b> di media.`;
  if (C.calo < 0.08) return 'Velocità quasi uguale dall’inizio alla fine: '
    + `<b>${nf(C.best, 2)} m/s</b> la più rapida, ${nf(C.ult, 2)} l’ultima.`;
  return `L’ultima è stata il <b>${nf(C.calo * 100)}% più lenta</b> della più `
    + `rapida: ${nf(C.ult, 2)} contro ${nf(C.best, 2)} m/s.`;
}

/** L'ultima volta che lo stesso esercizio, allo stesso carico, e' stato misurato. */
function bilPrima(ex, kg) {
  if (!ex || !(kg > 0)) return null;
  for (const k of Object.keys(P().sessioni).sort().reverse())
    for (const s of [...serieDelGiorno(k)].reverse())
      if (s.bar && s.ex === ex && Math.abs((+s.kg || 0) - kg) < 0.6) {
        const C = bilCalo(s.bar);
        if (C) return { k, best: C.best };
      }
  return null;
}

/** Una riga per ripetizione: la barra e' la velocita', il resto sono i numeri. */
function bilTabella(bar) {
  const max = Math.max(...bar.v.filter(x => x > 0), 0.01);
  const t = el('div', 'bil-t');
  t.append(el('div', 'bil-r testa',
    '<span>Rip</span><span>Velocità</span><span>m/s</span><span>corsa</span><span>salita</span>'));
  bar.v.forEach((v, i) => {
    const r = el('div', 'bil-r');
    r.innerHTML = `<span>${i + 1}</span><span class="b"><i style="width:${
        v ? (100 * v / max).toFixed(1) : 0}%"></i></span>`
      + `<span class="v">${v ? nf(v, 2) : '—'}</span><span>${bar.rom[i]} cm</span>`
      + `<span>${nf(bar.su[i], 1)} s</span>`;
    t.append(r);
  });
  return t;
}

/**
 * La salita vista di lato: la piu' rapida e l'ultima, nella stessa scala in
 * larghezza e in altezza. Con due scale diverse uno spostamento di tre
 * centimetri sembrerebbe una curva, ed e' il motivo per cui si guarda.
 */
function bilTraiettoria(bar) {
  if (!bar.via) return null;
  const serie = [{ n: bar.viaUlt ? 'la più rapida' : 'la salita', col: 'var(--c1)', p: bar.via }];
  if (bar.viaUlt) serie.push({ n: 'l’ultima', col: 'var(--c2)', p: bar.viaUlt });
  const xs = [], ys = [];
  for (const s of serie) for (let i = 0; i < s.p.length; i += 2) {
    xs.push(s.p[i] / 10); ys.push(s.p[i + 1] / 10);
  }
  const W = 320, H = 210, su = 12, giu = 12, alt = Math.max(10, ...ys);
  const largo = Math.max(1, Math.max(...xs) - Math.min(...xs));
  const k = Math.min((H - su - giu) / alt, (W - 70) / largo);      // px per cm, uno solo
  const meta = (Math.min(...xs) + Math.max(...xs)) / 2, cx = W / 2 + 12;
  const X = x => cx + (x - meta) * k, Y = y => H - giu - y * k;
  const s = mk('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img',
    'aria-label': 'Traiettoria del bilanciere in salita' });
  for (const t of niceTicks(0, alt, 4)) {
    if (t > alt + 0.5) continue;
    s.append(mk('line', { x1: 48, x2: W - 6, y1: Y(t), y2: Y(t), stroke: 'var(--grid)', 'stroke-width': 1 }));
    const tx = mk('text', { x: 42, y: Y(t) + 4, 'text-anchor': 'end', 'font-size': 11, fill: 'var(--ink-3)' });
    tx.textContent = nf(t) + ' cm'; s.append(tx);
  }
  // la verticale sopra la partenza: e' rispetto a lei che si legge lo scarto
  s.append(mk('line', { x1: X(0), x2: X(0), y1: Y(0), y2: Y(alt), stroke: 'var(--ink-3)',
    'stroke-width': 1, 'stroke-dasharray': '3 4' }));
  for (const q of serie) {
    let d = '';
    for (let i = 0; i < q.p.length; i += 2)
      d += (i ? 'L' : 'M') + X(q.p[i] / 10).toFixed(1) + ' ' + Y(q.p[i + 1] / 10).toFixed(1);
    s.append(mk('path', { d, fill: 'none', stroke: q.col, 'stroke-width': 2.5,
      'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    const n = q.p.length;
    s.append(mk('circle', { cx: X(q.p[n - 2] / 10), cy: Y(q.p[n - 1] / 10), r: 4.5,
      fill: q.col, stroke: 'var(--paper)', 'stroke-width': 2 }));
  }
  const c = el('div', 'cw');
  c.append(el('h3', null, 'La salita, vista di lato'));
  const orz = bar.orz.filter((_, i) => bar.v[i] > 0);
  const a = Math.min(...orz), b = Math.max(...orz);
  c.append(el('div', 'sub', `Avanti e indietro il bilanciere si sposta di ${nf(a)}`
    + `${b > a ? '–' + nf(b) : ''} cm. Tratteggiata, la verticale.`));
  c.append(s);
  c.append(legenda(serie.map(q => ({ n: q.n, col: q.col }))));
  return c;
}

/** Come fa a saperlo, e quello che non sa. */
function bilComeLoSa(disco) {
  const d = el('details', 'fc-det');
  d.append(el('summary', null,
    '<span>Come misura, e cosa non vede</span>'));
  d.append(el('p', 'hint',
    `La scala viene dal disco, dichiarato largo ${nf(disco)} cm: se è di un’altra `
    + 'misura, corsa e velocità sbagliano della stessa proporzione, mentre il '
    + 'conto delle ripetizioni e il confronto fra loro restano giusti.'));
  d.append(el('p', 'hint',
    'Un video al rallentatore dà velocità false. La velocità è la media della '
    + 'salita, senza il fermo in fondo: a parita’ di carico cala man mano che ci si '
    + 'avvicina al cedimento, ma quanto cali dipende dalla persona e '
    + 'dall’esercizio, quindi non la traduco in ripetizioni in riserva.'));
  d.append(el('p', 'hint', 'Segue il disco, non te: non sa se lo squat era '
    + 'profondo o se la schiena era ferma.'));
  return d;
}

/** I pezzi uguali fra l'esito appena fatto e quello riaperto da una serie. */
function bilCorpoEsito(w, bar, ex, kg) {
  w.append(el('p', 'bil-frase', bilFrase(bar)));
  const C = bilCalo(bar), prima = C && bilPrima(ex, kg);
  if (prima) {
    const d = C.best - prima.best;
    w.append(el('p', 'muted', `A ${nf(kg, 1)} kg l’ultima misura è di ${dataEstesa(prima.k)}: `
      + (Math.abs(d) < 0.03 ? `${nf(prima.best, 2)} m/s la più rapida, come adesso.`
        : `${nf(prima.best, 2)} m/s la più rapida, adesso ${nf(C.best, 2)}.`)));
  }
  const c = el('div', 'cw');
  c.append(el('h3', null, 'Ripetizione per ripetizione'));
  c.append(bilTabella(bar));
  w.append(c);
  const t = bilTraiettoria(bar);
  if (t) w.append(t);
}

function bilEsito() {
  const c = bil; if (!c) return;
  const A = c.A, n = A.reps.length;
  const w = c.esito = el('div', 'bil-esito');
  const testa = el('div', 'bil-testa');
  const x = el('button', 'btn', 'Chiudi');
  x.onclick = () => { if (!n || confirm('Chiudere senza salvare questa misura?')) bilChiudi(); };
  const ri = el('button', 'btn', c.file || c.girato ? 'Rifai sul video' : 'Riprendi da capo');
  ri.onclick = bilRifai;
  testa.append(x, ri);
  w.append(testa);
  c.root.append(w);

  w.append(el('h2', 'sec', n ? `${n} ${n === 1 ? 'ripetizione' : 'ripetizioni'}` : 'Nessuna ripetizione'));
  if (!n) {
    w.append(el('p', 'muted', A.perso > 1 || c.punti.filter(p => p.ok).length < 8
      ? 'Ho perso il disco troppo presto. Succede se qualcuno ci passa davanti o se '
        + 'esce dall’inquadratura: riprova toccandolo in un punto del video in cui si vede tutto.'
      : 'Il disco si è mosso troppo poco per essere una ripetizione. Controlla che il '
        + 'cerchio fosse sul disco e non su qualcosa di fermo dietro.'));
    return;
  }
  const bar = bilRiassunto(A, c.disco);
  bilCorpoEsito(w, bar, c.ex, c.kg);

  if (A.perso > 0.5) w.append(el('p', 'muted', `Ho perso il disco per ${nf(A.perso, 1)} `
    + 'secondi: lì può mancare una ripetizione, e quelle col trattino non hanno una '
    + 'velocità affidabile.'));
  if (A.scartate) w.append(el('p', 'muted', A.scartate === 1
    ? 'Una salita non l’ho contata: la sua corsa è troppo diversa dalle altre.'
    : `${A.scartate} salite non le ho contate: la loro corsa è troppo diversa dalle altre.`));

  if (c.onUsa) {
    const b = el('button', 'btn wide pri', `Usa ${n} ${n === 1 ? 'ripetizione' : 'ripetizioni'}`);
    b.onclick = () => { const fn = c.onUsa; bilChiudi(); fn({ reps: n, bar }); };
    w.append(b);
  } else w.append(bilSalva(c, n, bar));

  const b = el('button', 'btn wide', 'Prepara il video con i dati sopra');
  b.style.marginTop = '8px';
  /* Due tocchi e non uno: scriverlo dura quanto la serie, e dopo mezzo minuto
     iOS non considera piu' buono il tocco che l'aveva chiesto. */
  b.onclick = async () => {
    const tit = bilTitolo(c);
    if (c.pronto && c.titolo === tit) return bilConsegna(c.pronto);
    const blob = await bilEsporta();
    if (!blob || bil !== c) return;
    c.pronto = blob; c.titolo = tit;
    b.textContent = 'Condividi il video'; b.classList.add('pri');
    b.scrollIntoView({ block: 'center' });
  };
  w.append(b);
  if (c.girato) w.append(el('p', 'hint', 'Uscendo da qui il video si perde: l’app tiene solo i numeri.'));
  w.append(bilComeLoSa(c.disco));
}

const bilConsegna = blob => logoConsegna(blob,
  `serie-${today()}.${/webm/.test(blob.type) ? 'webm' : /quicktime/.test(blob.type) ? 'mov' : 'mp4'}`);

/**
 * Il video con sopra la scia del disco, il riquadro dei dati e la firma.
 *
 * Si rimanda da capo e si **insegue di nuovo**, con lo stesso modello toccato
 * la prima volta: dal vivo l'orologio della fotocamera e quello del file
 * registrato non sono lo stesso, e riallineare i punti vecchi a occhio
 * lascerebbe il cerchio mezzo fotogramma indietro. Dura quanto il video,
 * perche' un browser non ha altro modo di scriverne uno.
 *
 * Torna il file, o `null` se si annulla. Dove non si puo' scrivere un video si
 * consegna l'originale, e lo si dice.
 */
async function bilEsporta() {
  const c = bil; if (!c?.tr) return null;
  const src = c.file || c.girato, v = c.video, via = c.daDove;
  const tele = document.createElement('canvas');
  if (typeof MediaRecorder === 'undefined' || !tele.captureStream) {
    toast('Qui non posso scriverci sopra: ti do il video originale.');
    return src;
  }
  const vivo = () => bil === c && c.fase === 'esporta';
  const attendi = (cond, ms) => new Promise(ok => {
    const t0 = performance.now();
    const p = () => cond() ? ok(true) : performance.now() - t0 > ms ? ok(false) : setTimeout(p, 50);
    p();
  });
  c.fase = 'esporta'; c.esito.hidden = true; c.num.hidden = true;
  bilComandi(); bilDisegna();
  let pezzi = [], rec = null;
  try {
    v.onended = null;
    if (!c.file) bilCaricaFile(src);
    if (!await attendi(() => !vivo() || (v.readyState >= 2 && isFinite(v.duration)), 8000)) throw new Error('video');
    v.currentTime = via.t;
    await attendi(() => !v.seeking && Math.abs(v.currentTime - via.t) < .2, 4000);
    if (!vivo()) return null;

    const s = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), pari = n => 2 * Math.round(n * s / 2);
    const W = tele.width = pari(v.videoWidth), H = tele.height = pari(v.videoHeight);
    const g = tele.getContext('2d'), k = W / c.cv.width, u = Math.min(W, H) / 360;
    const tr = { ...c.tr, ...via, vx: 0, vy: 0, persi: 0, vivo: c.tr.base.slice(), mx: null }, punti = [];
    const bw = BIL_RIQ.w * u, bh = BIL_RIQ.h * u, dove = bilAngolo(c.punti, k, W, H, tr.r * k, bw, bh, 12 * u);
    const titolo = bilTitolo(c);
    let scarto = c.suFile ? 0 : c.punti[0].t - via.t, trovati = 0;
    const uno = t => {
      const f = bilFoto(c);
      if (f) punti.push(bilMostra(tr, { t, ...bilPasso(tr, f) }));
      // dal vivo gli orologi si allineano appena il disco si muove, e poi basta
      if (!c.suFile && trovati < 6 && punti.length % 10 === 0) {
        const q = bilScarto(punti, c.punti, tr.r);
        if (q != null) { scarto = q; trovati++; }
      }
      g.drawImage(v, 0, 0, W, H);
      bilScia(g, k, u, tr, punti);
      bilRiquadro(g, dove.x, dove.y, u, bilDati(c.A, t + scarto), titolo);
      logoFirma(g, W, H);
    };
    uno(via.t);                            // Safari vuole la tela gia' disegnata

    const tipo = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
      .find(m => MediaRecorder.isTypeSupported?.(m));
    rec = c.scrive = new MediaRecorder(tele.captureStream(30),
      { ...(tipo ? { mimeType: tipo } : {}), videoBitsPerSecond: 8e6 });
    rec.ondataavailable = e => { if (e.data?.size) pezzi.push(e.data); };
    const chiuso = new Promise(ok => { rec.onstop = ok; });
    rec.start(1000);
    let finito = false, letto = via.t;
    v.onended = () => { finito = true; };
    await v.play();
    const passo = (ora, meta) => {
      if (!vivo() || finito) return;
      const t = meta?.mediaTime ?? v.currentTime;
      if (t > letto) { letto = t; uno(t); }
      prenota();
    };
    const prenota = () => v.requestVideoFrameCallback ? v.requestVideoFrameCallback(passo)
      : requestAnimationFrame(n => passo(n, null));
    prenota();
    await attendi(() => finito || !vivo(), (v.duration - via.t) * 3000 + 10000);
    if (rec.state !== 'inactive') rec.stop();
    await Promise.race([chiuso, new Promise(ok => setTimeout(ok, 3000))]);
    if (!vivo()) return null;
    const blob = new Blob(pezzi, { type: rec.mimeType || tipo || 'video/mp4' });
    if (!blob.size) throw new Error('vuoto');
    return blob;
  } catch (e) {
    if (!vivo()) return null;
    toast('Non riesco a scriverci sopra: ti do il video originale.');
    return src;
  } finally {
    if (bil === c) {
      if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch {} }
      c.scrive = null; v.onended = null; v.pause();
      c.fase = 'esito'; c.esito.hidden = false;
    }
  }
}

/** Il modulo in fondo: da una misura a una serie nella seduta di oggi. */
function bilSalva(c, n, bar) {
  const k = today(), b = el('div', 'cw');
  b.append(el('h3', null, 'Salvala fra le serie di oggi'));
  const fatte = [...serieDelGiorno(k)].reverse();
  let ex = c.ex || fatte.find(s => bilAdatto(esercizio(s.ex)))?.ex || null;
  const kgDi = id => c.kg ?? fatte.find(s => s.ex === id)?.kg
    ?? ultimoUso(id, k)?.serie.slice(-1)[0]?.kg ?? '';
  // quelli col bilanciere per primi: sono quasi sempre la risposta
  const voci = catalogo().slice().sort((p, q) =>
    bilAdatto(q) - bilAdatto(p) || p.nome.localeCompare(q.nome));
  const g = el('div', 'gd-in');
  const campo = (lab, val) => {
    const f = el('div', 'field', `<label>${lab}</label>`), i = el('input');
    i.type = 'text'; i.inputMode = 'decimal'; i.value = val; i.setAttribute('aria-label', lab);
    f.append(i); g.append(f);
    return i;
  };
  const iKg = campo('kg', ex ? kgDi(ex) : ''), iRp = campo('rip fatte', n), iRr = campo('RIR', 2);
  const scelta = el('div', 'field', '<label>Esercizio</label>');
  scelta.append(selettoreCercabile(
    voci.map(e => ({ v: e.id, lab: e.nome, sub: e.attrezzo })), ex,
    v => { ex = v; if (!iKg.value) iKg.value = kgDi(v); }, 'Cerca un esercizio…'));
  b.append(scelta, g);
  c.scelto = () => ({ ex, kg: parseNum(iKg.value) });      // per il riquadro sul video
  const ok = el('button', 'btn wide pri', 'Salva la serie');
  ok.onclick = () => {
    const reps = parseNum(iRp.value);
    if (!ex) return toast('Scegli un esercizio');
    if (!(reps > 0)) return toast('Quante ripetizioni?');
    const p = P();
    p.sessioni[k] ||= { nome: '', serie: [] };
    timbraPrevisto(k);
    p.sessioni[k].serie.push({ ex, kg: parseNum(iKg.value) ?? 0, reps,
      rir: parseNum(iRr.value) ?? 2, bar });
    scordaFatica(); save();
    bilChiudi(); closeSheet(); route(); toast('Serie salvata');
  };
  b.append(ok);
  return b;
}

/* ============================================================ gli ingressi */

/** Tutte le serie misurate, dalla piu' recente. */
function bilMisurate() {
  const out = [];
  for (const k of Object.keys(P().sessioni).sort().reverse())
    serieDelGiorno(k).forEach((s, i) => { if (s.bar) out.push({ k, i, s }); });
  return out;
}

/** Dal riquadro di Gym. */
function sheetBilanciere() {
  const w = el('div');
  w.append(el('h2', 'sec', 'Video del bilanciere'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted', 'Conta le ripetizioni e misura corsa, velocità e '
    + 'traiettoria seguendo il disco. Panca, squat, stacco, rematore: tutto '
    + 'quello che si fa col bilanciere.'));
  const a = el('button', 'btn wide pri', 'Riprendi adesso');
  a.onclick = () => bilApri();
  const b = el('button', 'btn wide', 'Scegli un video');
  b.style.marginTop = '8px';
  b.onclick = () => bilScegliFile(f => bilApri({ file: f }));
  w.append(a, b);
  w.append(el('p', 'hint', 'Telefono fermo e di lato, all’altezza del bilanciere, '
    + 'con il disco sempre in vista. Niente rallentatore. Il video resta sul telefono.'));

  const fatte = bilMisurate();
  if (fatte.length) {
    w.append(el('h2', 'sec', 'Serie misurate'));
    for (const { k, i, s } of fatte.slice(0, 20)) {
      const C = bilCalo(s.bar);
      const r = el('button', 'bil-s');
      r.innerHTML = `<span class="body"><b>${esc(esercizio(s.ex)?.nome || s.ex)}</b>`
        + `<span>${capIniziale(dataEstesa(k))} · ${nf(s.kg, 1)} kg × ${s.reps}</span></span>`
        + `<span class="v">${C ? nf(C.best, 2) + ' m/s' : '—'}</span><span class="go">&rsaquo;</span>`;
      r.onclick = () => sheetBilSerie(k, i, sheetBilanciere);
      w.append(r);
    }
  }
  const ch = el('button', 'btn wide', 'Chiudi');
  ch.style.marginTop = '10px';
  ch.onclick = closeSheet;
  w.append(ch);
  sheet(w);
}

/** Una misura gia' salvata. `torna` riporta al foglio da cui si e' arrivati. */
function sheetBilSerie(k, i, torna) {
  const via = torna || closeSheet;
  const s = P().sessioni[k]?.serie?.[i];
  if (!s?.bar) return via();
  const w = el('div');
  w.append(el('h2', 'sec', esc(esercizio(s.ex)?.nome || s.ex)));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted', `${capIniziale(dataEstesa(k))} · ${nf(s.kg, 1)} kg × ${s.reps}`));
  bilCorpoEsito(w, s.bar);
  w.append(bilComeLoSa(s.bar.disco || 45));
  const del = el('button', 'btn wide', 'Togli la misura');
  del.onclick = () => {
    if (!confirm('Togliere velocita\' e traiettoria? La serie resta.')) return;
    delete s.bar; save(); via();
  };
  const ch = el('button', 'btn wide pri', torna ? 'Indietro' : 'Chiudi');
  ch.style.marginTop = '8px';
  ch.onclick = () => via();
  w.append(del, ch);
  sheet(w);
}

/**
 * Il bottone dentro una serie, dalla guida o dalla correzione.
 * `dati()` dice esercizio e carico di adesso, `onUsa` riceve la misura.
 */
function bilBottone(testo, dati, onUsa) {
  const b = el('button', 'btn wide bil-b');
  b.append(icona('video', { size: 18 }), el('span', null, testo));
  b.onclick = () => bilApri({ ...dati(), onUsa });
  return b;
}

/* La spia della fotocamera non resta accesa su un'altra pagina. */
addEventListener('hashchange', () => bilChiudi());
addEventListener('pagehide', () => bilChiudi());
