/* Le mappe.
 *
 * Le strade arrivano da **OpenFreeMap** come dati (tile vettoriali nello schema
 * OpenMapTiles, dati OpenStreetMap) e si disegnano qui, con le tinte dell'app:
 * niente libreria, e lo stesso codice fa la mappa da toccare, quella dentro un
 * post e quella sull'immagine da condividere. OpenFreeMap non chiede chiavi, non
 * mette limiti e permette l'uso commerciale; vuole la firma, che sta su ogni mappa
 * (`MAP_FIRMA`) e **non si toglie**, nemmeno dalle immagini.
 *
 * Chiedere una mappa vuol dire dire a quel server quale zona si guarda. Il
 * percorso non parte, ma la zona si', quindi si comincia solo dopo un si'
 * (`mapSi()`), e si puo' spegnere in Privacy. Senza, o senza rete, resta il
 * disegno del percorso su fondo vuoto: non si perde niente.
 */
'use strict';

const MAP_URL = 'https://tiles.openfreemap.org/planet', MAP_CACHE = 'dieta-mappe';
const MAP_FIRMA = '© OpenMapTiles © OpenStreetMap';
const MAP_T = {
  chiaro: { fondo: '#F4F2ED', verde: '#DDE9D3', sabbia: '#F1E8CF', acqua: '#BCD7E6', casa: '#E9E5DD', bordo: '#DDD8CD', strada: '#FFFFFF', grande: '#FFFFFF',
    sentiero: '#CFC8BA', ferro: '#D3CEC5', testo: '#5F5B53', alone: '#F4F2ED', linea: '#12594A', contorno: '#FFFFFF', passo: ['#8FC4B4', '#5FA894', '#358A75', '#1B6D5B', '#0B4438'] },
  scuro: { fondo: '#161719', verde: '#1A251F', sabbia: '#24221C', acqua: '#12252F', casa: '#1E2023', bordo: '#161719', strada: '#2E3135', grande: '#3D4147',
    sentiero: '#2A2D30', ferro: '#26292C', testo: '#9A9EA5', alone: '#161719', linea: '#5CC4A8', contorno: '#0C0D0E', passo: ['#2E6F60', '#3F8F7C', '#55B098', '#7FD0BA', '#B9F0E0'] }
};
const mapSi = () => S.settings.mappe === true;
const mapTema = () => matchMedia('(prefers-color-scheme: dark)').matches ? 'scuro' : 'chiaro';

/* ------------------------------------------------------- leggere una tile */
/** Protobuf, quel poco che serve: numeri a lunghezza variabile e blocchi. */
function mapLeggi(buf) {
  const b = new Uint8Array(buf), dv = new DataView(buf), txt = new TextDecoder(), out = {};
  let p = 0;
  const n = () => { let v = 0, k = 1, c; do { c = b[p++]; v += (c & 127) * k; k *= 128; } while (c > 127); return v; };
  const giro = (fine, fn) => { while (p < fine) { const h = n(), t = h & 7; let L = 0;
    if (t === 2) L = n();
    const da = p, a = t === 2 ? p + L : t === 1 ? p + 8 : t === 5 ? p + 4 : -1;
    fn(h >> 3, a); if (a >= 0) p = a; else if (p === da) n(); } };
  const VUOI = { water: 1, waterway: 1, landcover: 1, landuse: 1, park: 1, building: 1, transportation: 1, transportation_name: 1, place: 1 };
  giro(b.length, (campo, fine) => {
    if (campo !== 3) return;
    const L = { nome: '', chiavi: [], valori: [], pezzi: [], lato: 4096 };
    giro(fine, (c, f) => {
      if (c === 1) L.nome = txt.decode(b.subarray(p, f));
      else if (!VUOI[L.nome]) return;
      else if (c === 2) L.pezzi.push([p, f]);
      else if (c === 3) L.chiavi.push(txt.decode(b.subarray(p, f)));
      else if (c === 5) L.lato = n();
      else if (c === 4) { let v = null; giro(f, (k, g) => {
        v = k === 1 ? txt.decode(b.subarray(p, g)) : k === 2 ? dv.getFloat32(p, true) : k === 3 ? dv.getFloat64(p, true) : k === 6 ? (x => x % 2 ? -(x + 1) / 2 : x / 2)(n()) : n(); });
        L.valori.push(v); }
    });
    if (!VUOI[L.nome]) return;
    out[L.nome] = { lato: L.lato, pezzi: L.pezzi.map(([da, a]) => {
      const x = { tipo: 0, p: {}, linee: [] };
      p = da;
      giro(a, (c, f) => {
        if (c === 2) while (p < f) { const k = L.chiavi[n()]; x.p[k] = L.valori[n()]; }
        else if (c === 3) x.tipo = n();
        else if (c === 4) {
          let X = 0, Y = 0, r = null;
          while (p < f) {
            const cmd = n(), id = cmd & 7, q = cmd >> 3;
            if (id === 7) { if (r) r.chiusa = true; continue; }
            for (let i = 0; i < q; i++) {
              const dx = n(), dy = n();
              X += dx & 1 ? -(dx + 1) / 2 : dx / 2; Y += dy & 1 ? -(dy + 1) / 2 : dy / 2;
              if (id === 1) x.linee.push(r = []);
              r?.push(X, Y);
            }
          }
        }
      });
      return x;
    }) };
  });
  return out;
}

const MAP_STRADE = [['sentiero', /^(path|track)/, .9], ['ferro', /^(rail|transit)/, .9], ['vicolo', /^(service|raceway|busway|bus_guideway)/, 1.5],
  ['minore', /^minor/, 2.6], ['terza', /^tertiary/, 3.6], ['seconda', /^secondary/, 4.2], ['prima', /^primary/, 4.8], ['grande', /^(motorway|trunk)/, 5.4]];
const MAP_LUOGHI = { city: 1, town: 2, village: 3, suburb: 4, quarter: 5, neighbourhood: 6, hamlet: 6 };

/** Dalla tile ai disegni pronti: una forma sola per ogni tinta, cosi' spostare la mappa costa poco. */
function mapPrepara(dati) {
  const T = { forme: {}, nomi: [] };
  const metti = (k, pezzo, lato) => {
    const f = T.forme[k] ||= new Path2D(), s = 4096 / lato;
    for (const L of pezzo.linee) {
      L.forEach((_, i) => { if (i % 2) return; i ? f.lineTo(L[i] * s, L[i + 1] * s) : f.moveTo(L[0] * s, L[1] * s); });
      if (L.chiusa) f.closePath();
    }
  };
  for (const [nome, { lato, pezzi }] of Object.entries(dati)) for (const x of pezzi) {
    const c = x.p.class || '';
    if (nome === 'landcover') { if (x.tipo === 3) metti(c === 'sand' ? 'sabbia' : /wood|grass|wetland/.test(c) ? 'verde' : 'niente', x, lato); }
    else if (nome === 'landuse') { if (x.tipo === 3 && /park|pitch|cemetery|garden|stadium|playground|zoo|track/.test(c)) metti('verde', x, lato); }
    else if (nome === 'park') { if (x.tipo === 3 && !/protected|national/.test(c)) metti('verde', x, lato); }
    else if (nome === 'water') { if (x.tipo === 3) metti('acqua', x, lato); }
    else if (nome === 'waterway') { if (x.tipo === 2 && x.p.brunnel !== 'tunnel') metti(/river|canal/.test(c) ? 'fiume' : 'rivo', x, lato); }
    else if (nome === 'building') metti('casa', x, lato);
    else if (nome === 'transportation') {
      const r = MAP_STRADE.find(s => s[1].test(c));
      if (r && x.tipo === 2 && (x.p.brunnel !== 'tunnel' || !/ferro|grande/.test(r[0]))) metti(r[0], x, lato);
    } else if (nome === 'place' || nome === 'transportation_name') {
      const t = x.p['name:it'] || x.p.name || x.p['name:latin'], s = 1 / lato, g = x.linee[0];
      if (!t || !g) continue;
      if (nome === 'place') { if (MAP_LUOGHI[c]) T.nomi.push({ t, o: MAP_LUOGHI[c] + (x.p.rank || 9) / 100, x: g[0] * s, y: g[1] * s }); continue; }
      // il nome di una via va sul suo tratto piu' lungo e dritto
      let m = 0, q = 0;
      for (const L of x.linee) for (let i = 2; i < L.length; i += 2) { const d = Math.hypot(L[i] - L[i - 2], L[i + 1] - L[i - 1]); if (d > m) { m = d; q = [L[i - 2] * s, L[i - 1] * s, L[i] * s, L[i + 1] * s]; } }
      if (m) T.nomi.push({ t, o: 10 + (/motorway|trunk|primary|secondary/.test(c) ? 0 : /tertiary/.test(c) ? 1 : 2) - Math.min(.9, m * s), via: q, lungo: m * s });
    }
  }
  delete T.forme.niente;
  return T;
}

/* ------------------------------------------------------------ scaricarle */
const _mapTile = new Map();                       // chiave -> { dati } quando c'e', { attesa } mentre arriva
let _mapFonte = null;
async function mapFonte() {
  if (_mapFonte) return _mapFonte;
  let v = null;
  try { v = JSON.parse(localStorage.getItem('dieta.mappe')); } catch {}
  // l'indirizzo cambia ogni settimana: tenerlo due fa riusare le tile gia' scaricate
  if (v?.url && Date.now() - v.quando < 12 * 864e5) return (_mapFonte = v.url);
  try {
    const j = await (await fetch(MAP_URL, { signal: AbortSignal.timeout(10000), credentials: 'omit' })).json();
    if (!/^https:\/\/tiles\.openfreemap\.org\//.test(j.tiles?.[0])) throw new Error();
    _mapFonte = j.tiles[0];
    try { localStorage.setItem('dieta.mappe', JSON.stringify({ url: _mapFonte, quando: Date.now() })); } catch {}
  } catch { _mapFonte = v?.url || null; }
  if (!_mapFonte) throw new Error('La mappa non si carica: controlla la rete');
  return _mapFonte;
}
function mapTile(z, x, y) {
  const n = 2 ** z, k = `${z}/${((x % n) + n) % n}/${y}`;
  if (y < 0 || y >= n) return { dati: { forme: {}, nomi: [] } };
  let t = _mapTile.get(k);
  if (t && !(t.errore && Date.now() - t.errore > 8000)) return t;
  t = {};
  _mapTile.set(k, t);
  t.attesa = (async () => {
    try {
      const [a, b, c] = k.split('/'), url = (await mapFonte()).replace('{z}', a).replace('{x}', b).replace('{y}', c);
      const cas = await caches.open(MAP_CACHE).catch(() => null);
      let r = await cas?.match(url);
      if (!r) {
        r = await fetch(url, { signal: AbortSignal.timeout(15000), credentials: 'omit' });
        if (r.status === 404) { _mapFonte = null; localStorage.removeItem('dieta.mappe'); }
        if (!r.ok && r.status !== 204) throw new Error();
        cas?.put(url, r.clone()).then(() => mapSfoltisci(cas)).catch(() => {});
      }
      const buf = await r.arrayBuffer();
      t.dati = buf.byteLength ? mapPrepara(mapLeggi(buf)) : { forme: {}, nomi: [] };
    } catch { t.errore = Date.now(); }
    delete t.attesa;
  })();
  if (_mapTile.size > 70) for (const [q, v] of _mapTile) { if (_mapTile.size <= 50) break; if (v.dati) _mapTile.delete(q); }
  return t;
}
let _mapConta = 0;
/** Trecento tile sono una citta' intera e qualche decina di MB: oltre, via le piu' vecchie. */
async function mapSfoltisci(cas) {
  if (++_mapConta % 25) return;
  const k = await cas.keys();
  for (const r of k.slice(0, Math.max(0, k.length - 300))) cas.delete(r);
}

/* -------------------------------------------------------------- le viste */
/* Una vista e' `{ x, y, z }`: il centro in coordinate del mondo fra 0 e 1, e lo
   zoom, con il mondo largo 512 · 2^z punti. */
const mapPunto = (la, lo) => { const s = Math.sin(Math.max(-85, Math.min(85, la)) * Math.PI / 180); return [lo / 360 + .5, .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
const mapSu = (v, w, h) => { const k = 512 * 2 ** v.z; return ([x, y]) => [(x - v.x) * k + w / 2, (y - v.y) * k + h / 2]; };
/** La vista che contiene tutto. `bordo` e' in punti: [sopra, destra, sotto, sinistra]. */
function mapVista(punti, w, h, bordo = [30, 30, 30, 30], max = 16.5) {
  const P = punti.map(p => mapPunto(p[0], p[1])), X = P.map(p => p[0]), Y = P.map(p => p[1]);
  const min = a => a.reduce((m, v) => Math.min(m, v), Infinity), mas = a => a.reduce((m, v) => Math.max(m, v), -Infinity);
  const x0 = min(X), x1 = mas(X), y0 = min(Y), y1 = mas(Y), [su, dx, giu, sx] = bordo;
  const k = Math.min((w - sx - dx) / (x1 - x0 || 1e-9), (h - su - giu) / (y1 - y0 || 1e-9));
  const z = Math.max(1, Math.min(max, Math.log2(Math.max(k, 1) / 512))), q = 512 * 2 ** z;
  return { x: (x0 + x1) / 2 - (sx - dx) / 2 / q, y: (y0 + y1) / 2 - (su - giu) / 2 / q, z };
}
function mapServono(v, w, h) {
  const z = Math.max(0, Math.min(14, Math.floor(v.z + .35))), n = 2 ** z, k = 512 * 2 ** v.z, out = [];
  for (let y = Math.floor((v.y - h / 2 / k) * n); y <= (v.y + h / 2 / k) * n; y++)
    for (let x = Math.floor((v.x - w / 2 / k) * n); x <= (v.x + w / 2 / k) * n; x++) out.push([z, x, y]);
  return out;
}

/** Il fondo: quello che c'e' gia'. Torna le promesse di quello che manca. */
function mapFondo(x, v, w, h, tema, nomi = true) {
  const T = MAP_T[tema], S0 = x.getTransform(), su = mapSu(v, w, h), mancano = [], L = [];
  for (const [z, tx, ty] of mapServono(v, w, h)) {
    const t = mapTile(z, tx, ty), n = 2 ** z;
    if (t.dati) L.push({ d: t.dati, o: su([tx / n, ty / n]), lato: 512 * 2 ** (v.z - z) });
    else if (t.attesa) mancano.push(t.attesa);
  }
  x.save();
  x.beginPath(); x.rect(0, 0, w, h); x.clip();
  x.fillStyle = T.fondo; x.fillRect(0, 0, w, h);
  x.lineJoin = x.lineCap = 'round';
  const ogni = (k, fn) => { for (const t of L) if (t.d.forme[k]) {
    const s = t.lato / 4096;
    x.setTransform(S0.multiply(new DOMMatrix([s, 0, 0, s, t.o[0], t.o[1]])));
    fn(t.d.forme[k], s);
  } };
  const riempi = (k, col) => { x.fillStyle = col; ogni(k, f => x.fill(f)); };
  const traccia = (k, col, px) => { x.strokeStyle = col; ogni(k, (f, s) => { x.lineWidth = px / s; x.stroke(f); }); };
  const cresce = 2 ** ((v.z - 14) * .8);
  riempi('verde', T.verde); riempi('sabbia', T.sabbia); riempi('acqua', T.acqua);
  traccia('fiume', T.acqua, Math.max(1, 3 * cresce));
  if (v.z > 12.5) traccia('rivo', T.acqua, Math.max(.6, 1.2 * cresce));
  if (v.z > 13.4) riempi('casa', T.casa);
  const strade = MAP_STRADE.filter(([k]) => v.z > 12.6 || !/sentiero|vicolo/.test(k)).map(([k, , px]) => [k, Math.max(.5, px * cresce)]);
  for (const [k, px] of strade) if (!/sentiero|ferro/.test(k) && px > 1.6) traccia(k, T.bordo, px + 1.6);
  for (const [k, px] of strade) traccia(k, k === 'sentiero' ? T.sentiero : k === 'ferro' ? T.ferro : /prima|seconda|grande/.test(k) ? T.grande : T.strada, px);

  x.setTransform(S0);
  if (nomi) {
    const presi = [], visti = new Set(), libero = r => !presi.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.fillStyle = T.testo; x.strokeStyle = T.alone;
    const N = L.flatMap(t => t.d.nomi.map(q => ({ ...q, tile: t }))).sort((a, b) => a.o - b.o);
    let quanti = 0;
    for (const q of N) {
      if (quanti > 46) break;
      const { o, lato } = q.tile, via = !!q.via;
      if (via ? v.z < 14.2 || (q.o > 11 && v.z < 15) : q.o > 4 && v.z < 12.5) continue;
      let cx, cy, a = 0;
      if (via) {
        const [x0, y0, x1, y1] = q.via.map(n => n * lato);
        cx = o[0] + (x0 + x1) / 2; cy = o[1] + (y0 + y1) / 2; a = Math.atan2(y1 - y0, x1 - x0);
        if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
      } else { cx = o[0] + q.x * lato; cy = o[1] + q.y * lato; }
      if (cx < 8 || cy < 8 || cx > w - 8 || cy > h - 8 || (via && visti.has(q.t))) continue;
      const px = via ? 10 : q.o < 2 ? 15 : q.o < 4 ? 13 : 11;
      x.font = `${via ? 500 : 600} ${px}px -apple-system, system-ui, "Segoe UI", sans-serif`;
      const lw = x.measureText(q.t).width;
      if (via && lw > q.lungo * lato * 1.5) continue;
      const mx = (Math.abs(Math.cos(a)) * lw + Math.abs(Math.sin(a)) * px) / 2 + 5, my = (Math.abs(Math.sin(a)) * lw + Math.abs(Math.cos(a)) * px) / 2 + 5, r = [cx - mx, cy - my, cx + mx, cy + my];
      if (!libero(r) || (!via && (r[0] < 0 || r[2] > w))) continue;
      presi.push(r); visti.add(q.t); quanti++;
      x.save(); x.translate(cx, cy); x.rotate(a); x.lineWidth = 3; x.strokeText(q.t, 0, 0); x.fillText(q.t, 0, 0); x.restore();
    }
  }
  x.restore();
  return mancano;
}

/**
 * Il percorso sopra al fondo. Con `passo` la tinta dice dove andavi piu' forte, in
 * cinque gradini presi dal percorso stesso. I tratti di cui non si sa la strada
 * (GPS fermo, schermo spento) sono tratteggiati.
 */
function mapPercorso(x, px, o) {
  if (px.length < 2) return;
  const T = MAP_T[o.tema], rotti = new Set(o.rotti || []), sp = o.spessore || 4.5;
  x.save();
  x.lineJoin = x.lineCap = 'round';
  const linea = (col, l, filtro) => {
    x.strokeStyle = col; x.lineWidth = l; x.beginPath();
    let giu = false;
    for (let i = 1; i < px.length; i++) {
      if (!filtro(i)) { giu = false; continue; }
      if (!giu) x.moveTo(px[i - 1][0], px[i - 1][1]);
      x.lineTo(px[i][0], px[i][1]); giu = true;
    }
    x.stroke();
  };
  const sano = i => !rotti.has(i);
  if (!o.nudo) linea(T.contorno, sp + 3.5, sano);
  linea(o.tinta || T.linea, sp, sano);
  if (o.passo) for (let g = 0; g < 5; g++) linea(T.passo[g], sp, i => sano(i) && o.passo[i] === g);
  if (rotti.size) { x.setLineDash([2, sp * 2]); linea(o.tinta || T.linea, sp * .7, i => !sano(i)); x.setLineDash([]); }
  const punto = (p, pieno) => {
    x.beginPath(); x.arc(p[0], p[1], sp * 1.35, 0, 7); x.fillStyle = pieno ? o.tinta || T.linea : '#FFFFFF'; x.fill();
    x.lineWidth = sp * .6; x.strokeStyle = pieno ? '#FFFFFF' : o.tinta || T.linea; x.stroke();
  };
  if (!o.senzaCapi) { punto(px[0], false); punto(px[px.length - 1], true); }
  x.restore();
}
/** In quale quinto di velocita' cade ogni tratto. Niente se il passo e' quasi sempre lo stesso. */
function mapPassi(P) {
  if (P.length < 8 || P[0][2] == null) return null;
  const v = P.map((p, i) => {
    let a = i, b = i;
    while (a > 0 && P[b][2] - P[a][2] < 20) a--;
    while (b < P.length - 1 && P[b][2] - P[a][2] < 40) b++;
    let d = 0; for (let k = a + 1; k <= b; k++) d += haversine(P[k - 1], P[k]);
    return P[b][2] > P[a][2] ? d / (P[b][2] - P[a][2]) : 0;
  });
  const o = [...v].sort((a, b) => a - b), q = f => o[Math.floor(f * (o.length - 1))];
  if (q(.9) - q(.1) < q(.5) * .06) return null;
  const soglie = [q(.2), q(.4), q(.6), q(.8)];
  return v.map(x => soglie.filter(s => x > s).length);
}

/* ------------------------------------------------------------ da toccare */
/**
 * Una mappa dentro `box`. Ferma (`fissa`) e' una figura che si tocca per aprirla;
 * viva si sposta con un dito e si allarga con due.
 *
 * Mentre le dita si muovono si sposta l'ultimo fondo disegnato e si ridisegna solo
 * il percorso; il fondo vero si rifa' quando ci si ferma. In una citta' una tile ha
 * migliaia di case, e rifarle sessanta volte al secondo il telefono non lo regge.
 *
 * @param o { percorsi: [{ punti, rotti, passo, tinta }], fissa, segui, tocca }
 */
function mapViva(box, o = {}) {
  const cv = el('canvas'), x = cv.getContext('2d'), fondo = document.createElement('canvas'), fx = fondo.getContext('2d');
  let w = 0, h = 0, v = null, vf = null, mosso = false, fra = 0, poi = 0, attende = false, capi = true;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  box.classList.add('map');
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', o.nome || 'Mappa del percorso');
  box.append(cv);
  const tutti = () => (o.percorsi || []).flatMap(p => p.punti);
  const pronti = () => { for (const p of o.percorsi || []) p.P ||= p.punti.map(q => mapPunto(q[0], q[1])); };

  const rifaiFondo = async () => {
    if (!v || !w || !mapSi()) return;
    if (fondo.width !== cv.width || fondo.height !== cv.height) { fondo.width = cv.width; fondo.height = cv.height; }
    const qui = { ...v };
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const manca = mapFondo(fx, qui, w, h, mapTema());
    vf = qui; disegna();
    if (!manca.length) return;
    await Promise.race(manca);                      // appena ne arriva una, si vede
    if (box.isConnected && vf && vf.x === qui.x && vf.y === qui.y && vf.z === qui.z) { await new Promise(r => setTimeout(r, 60)); rifaiFondo(); }
  };
  const disegna = () => {
    const tema = mapTema();
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.fillStyle = MAP_T[tema].fondo; x.fillRect(0, 0, w, h);
    if (vf) {
      const s = 2 ** (v.z - vf.z), [ox, oy] = mapSu(v, w, h)([vf.x, vf.y]);
      x.drawImage(fondo, ox - w * s / 2, oy - h * s / 2, w * s, h * s);
    }
    pronti();
    const su = mapSu(v, w, h);
    for (const p of o.percorsi || []) if (p.P.length > 1) mapPercorso(x, p.P.map(su), { tema, rotti: p.rotti, passo: p.passo, tinta: p.tinta, spessore: p.spessore, senzaCapi: p.senzaCapi || !capi, nudo: p.nudo });
    if (o.qui) {
      const q = su(mapPunto(...o.qui));
      x.beginPath(); x.arc(q[0], q[1], 9, 0, 7); x.fillStyle = '#fff'; x.fill();
      x.beginPath(); x.arc(q[0], q[1], 6, 0, 7); x.fillStyle = MAP_T[tema].linea; x.fill();
    }
  };
  const rinfresca = (ms = 130) => {
    if (!fra) fra = requestAnimationFrame(() => { fra = 0; if (v) disegna(); });
    clearTimeout(poi); attende = true; poi = setTimeout(() => { attende = false; rifaiFondo(); }, ms);
  };
  const inquadra = () => {
    const P = tutti();
    if (o.segui && o.qui) { const [X, Y] = mapPunto(...o.qui); v = { x: X, y: Y, z: v?.z || 15.5 }; }
    else if (P.length) v = mapVista(P, w, h, o.bordo);
    else return;
    mosso = false; rientra.hidden = true; rinfresca(0);
  };

  const rientra = el('button', 'map-b'); rientra.hidden = true;
  rientra.setAttribute('aria-label', 'Torna al percorso'); rientra.append(icona('bersaglio', { size: 20 }));
  rientra.onclick = inquadra;
  const firma = el('a', 'map-f', MAP_FIRMA);
  firma.href = 'https://www.openstreetmap.org/copyright'; firma.target = '_blank'; firma.rel = 'noopener noreferrer';
  firma.hidden = !mapSi();
  if (!o.fissa) box.append(rientra);
  box.append(firma);
  if (!mapSi()) {
    const si = el('button', 'btn sm map-si', 'Mostra la mappa');
    si.onclick = e => { e.stopPropagation(); mapChiedi(() => { si.remove(); firma.hidden = false; rifaiFondo(); }); };
    box.append(si);
  }

  if (o.fissa) { if (o.tocca) { cv.style.cursor = 'pointer'; cv.onclick = o.tocca; } }
  else {
    const dita = new Map();
    let ultimo = 0;
    const rel = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const zoom = (dz, p) => {
      const k = 512 * 2 ** v.z, z = Math.max(3, Math.min(18, v.z + dz)), k2 = 512 * 2 ** z, dx = p[0] - w / 2, dy = p[1] - h / 2;
      v = { x: v.x + dx / k - dx / k2, y: v.y + dy / k - dy / k2, z };
    };
    const sposta = (dx, dy) => { const k = 512 * 2 ** v.z; v = { ...v, x: v.x - dx / k, y: v.y - dy / k }; };
    const tocco = () => { mosso = true; rientra.hidden = false; rinfresca(); };
    cv.style.touchAction = 'none';
    cv.onpointerdown = e => {
      try { cv.setPointerCapture(e.pointerId); } catch {}
      dita.set(e.pointerId, rel(e));
      if (dita.size === 1) { if (Date.now() - ultimo < 280 && v) { zoom(1, rel(e)); tocco(); ultimo = 0; } else ultimo = Date.now(); }
    };
    cv.onpointermove = e => {
      const prima = dita.get(e.pointerId);
      if (!prima || !v) return;
      const ora = rel(e);
      if (dita.size === 1) { if (Math.hypot(ora[0] - prima[0], ora[1] - prima[1]) > .5) sposta(ora[0] - prima[0], ora[1] - prima[1]); }
      else {
        const altro = [...dita].find(([k]) => k !== e.pointerId)[1];
        const a = Math.hypot(prima[0] - altro[0], prima[1] - altro[1]), b = Math.hypot(ora[0] - altro[0], ora[1] - altro[1]);
        sposta((ora[0] - prima[0]) / 2, (ora[1] - prima[1]) / 2);
        if (a > 8 && b > 8) zoom(Math.log2(b / a), [(ora[0] + altro[0]) / 2, (ora[1] + altro[1]) / 2]);
      }
      dita.set(e.pointerId, ora); tocco();
    };
    cv.onpointerup = cv.onpointercancel = e => dita.delete(e.pointerId);
    cv.addEventListener('wheel', e => { e.preventDefault(); if (v) { zoom(-e.deltaY / 300, rel(e)); tocco(); } }, { passive: false });
  }

  const ro = new ResizeObserver(() => {
    const r = box.getBoundingClientRect();
    if (!r.width || !r.height || (r.width === w && r.height === h)) return;
    w = r.width; h = r.height; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); vf = null;
    if (mosso && v) rinfresca(0); else inquadra();
  });
  ro.observe(box);
  return {
    /** Dal vivo: percorso nuovo, posizione nuova. La mappa ti segue finche' non la sposti tu. */
    aggiorna(n) { Object.assign(o, n); capi = !o.segui; if (!w) return; if (!mosso) { const z = v?.z; if (o.segui && o.qui) { const [X, Y] = mapPunto(...o.qui); v = { x: X, y: Y, z: z || 15.5 }; } else return inquadra(); }
      // i punti arrivano di continuo: rimandare il fondo a ognuno vorrebbe dire non farlo mai
      if (!attende) rinfresca(400); else if (!fra) fra = requestAnimationFrame(() => { fra = 0; if (v) disegna(); }); },
    rifai: rifaiFondo, via() { ro.disconnect(); clearTimeout(poi); cancelAnimationFrame(fra); }
  };
}

/** La domanda, una volta sola. */
function mapChiedi(si) {
  if (!confirm('Le strade arrivano da OpenFreeMap, un servizio gratuito. Per mandarle vede la zona che guardi e il tuo indirizzo di rete, ma non il percorso, il tuo nome o i tuoi dati. Le puoi spegnere in Privacy.')) return;
  S.settings.mappe = true; save(); si?.();
}

/** Una mappa a tutto schermo. */
function mapApri(percorsi, titolo, nota = '') {
  const s = el('div', 'map-piena'), t = el('div', 'map-t'), x = el('button', 'map-b'), box = el('div', 'map-box');
  x.setAttribute('aria-label', 'Chiudi'); x.append(icona('chiudi', { size: 20 }));
  t.append(el('b', null, esc(titolo)), x);
  s.append(box, t);
  if (nota) s.append(el('div', 'map-n', nota));
  document.body.append(s);
  const m = mapViva(box, { percorsi, bordo: [90, 40, 90, 40] });
  x.onclick = () => { m.via(); s.remove(); };
}

/** Per le immagini: aspetta le tile che servono e disegna. Falso se non ce l'ha fatta. */
async function mapFerma(x, v, w, h, tema, nomi = true) {
  const fine = Date.now() + 15000;
  for (;;) {
    const manca = mapFondo(x, v, w, h, tema, nomi);
    if (!manca.length) break;
    if (Date.now() > fine) return false;
    await Promise.race([Promise.all(manca), new Promise(r => setTimeout(r, fine - Date.now()))]);
  }
  return mapServono(v, w, h).every(t => mapTile(...t).dati);
}
