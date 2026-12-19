/* La demo della community: un server finto dentro il telefono, con gente finta.
 *
 * Serve a provare feed, amici, commenti e scambio di schede prima che il server
 * vero esista. `rete()` manda qui le stesse richieste che manderebbe a
 * `server/worker.mjs`, e le risposte hanno la stessa forma: le schermate sono
 * quelle vere, non una copia.
 *
 * **Non tocca i dati veri.** `SOC()` durante la demo legge `_demo.sociale`, che
 * e' una copia, e tutto sta in memoria: uscire, o chiudere l'app, la cancella.
 * Niente va in `S`, quindi niente finisce nel diario o nel backup.
 */
'use strict';

/** Giri al Circo Massimo: un posto che conoscono tutti, e di nessuno. */
const demoGiro = () => trScrivi(Array.from({ length: 150 }, (_, i) => {
  const a = i / 149 * 6 * Math.PI, f = Math.cos(a), u = 262 * Math.sign(f) * Math.abs(f) ** .6, w = (46 + 4 * Math.sin(a * .7)) * Math.sin(a), r = -52 * Math.PI / 180;
  return [Math.round((41.88595 + (u * Math.sin(r) + w * Math.cos(r)) / 111195) * 1e5), Math.round((12.4853 + (u * Math.cos(r) - w * Math.sin(r)) / 82780) * 1e5)];
}));

function demoMondo() {
  const ora = Date.now(), h = 36e5;
  const rango = g => ({ nome: RANGHI[RANGHI.length - g].n, grado: g });
  const p = (id, nome, tutti, amici = {}) => [id, { id, nome, handle: id + '.demo', tutti, amici }];
  const post = (id, autore, fa, tipo, testo, dati, chi, piace = [], commenti = []) => ({ id, autore, tipo, testo, dati, chi, quando: ora - fa * h,
    piace: new Set(piace), commenti: commenti.map(([da, t], i) => ({ id: `${id}-${i}`, autore: da, testo: t, quando: ora - (fa - .5 - i / 4) * h })) });
  return {
    io: { tutti: {}, amici: {} },
    gente: new Map([
      p('giulia', 'Giulia', { bio: 'Palestra tre volte, dolce la domenica.', rango: rango(5) }, { instagram: 'giulia.demo', allenamenti: 64,
        badge: [{ nome: 'Dieci sedute', tipo: 'sedute', liv: 2 }, { nome: 'Una settimana piena', tipo: 'fila', liv: 1 }] }),
      p('marco', 'Marco', { bio: 'Corro al mattino.', rango: rango(3) }, { allenamenti: 31 }),
      p('sara', 'Sara', { bio: 'Ho appena cominciato.', rango: rango(1) }),
      p('luca', 'Luca', { bio: 'Forza e poco altro.', rango: rango(4) }, { allenamenti: 48 }),
      p('elena', 'Elena', { bio: 'Rispondo con calma.' })]),
    // come sta ognuno con te: 'amici', 'da accettare', 'chiesta'
    legami: new Map([['giulia', 'amici'], ['marco', 'amici'], ['sara', 'da accettare']]),
    bloccati: new Set(),
    post: [
      post('d1', 'giulia', 3, 'allenamento', 'Finalmente il rumeno senza pensarci.', { titolo: 'Gambe', sotto: 'Quadricipiti, Glutei, Femorali',
        numeri: [{ v: '15', l: 'serie' }, { v: '142', l: 'ripetizioni' }, { v: '58′', l: 'durata' }], righe: ['Record stimato: Stacco rumeno'] },
      'amici', ['marco'], [['marco', 'Domani non scendi le scale.']]),
      post('d2', 'marco', 9, 'cardio', 'Freddo, ma ne valeva la pena.', { titolo: 'Corsa', sotto: '',
        numeri: [{ v: '7,40', l: 'km' }, { v: '41:26', l: 'tempo' }, { v: '5:36', l: 'min/km' }], linea: demoGiro() }, 'amici', ['giulia']),
      post('d3', 'giulia', 30, 'rango', '', { titolo: rango(5).nome, sotto: '', grado: 5 }, 'tutti', ['marco', 'luca'], [['marco', 'Meritato!']]),
      post('d4', 'luca', 50, 'allenamento', '', { titolo: 'Spinta', sotto: 'Petto, Spalle, Tricipiti',
        numeri: [{ v: '12', l: 'serie' }, { v: '84', l: 'ripetizioni' }] }, 'tutti')],
    avvisi: [{ id: 'a1', tipo: 'invio', da: 'giulia', quando: ora - 2 * h }, { id: 'a2', tipo: 'richiesta', da: 'sara', quando: ora - h }],
    invii: [{ id: 'i1', titolo: 'Gambe di Giulia', da: 'giulia', quando: ora - 2 * h, contenuto: { formato: SCAMBIO_FMT, demo: true, quando: today(), da: 'Giulia',
      parti: { schede: { schede: [{ id: 'demo-gambe', nome: 'Gambe di Giulia', esercizi: [['squat', 4, 6], ['stacco-rumeno', 4, 8], ['leg-press', 3, 12], ['leg-curl', 3, 12], ['calf', 3, 15]]
        .map(([ex, serie, reps]) => ({ ex, serie, reps })) }], esercizi: [], esec: {} } } } }]
  };
}

function demoEntra() {
  const s = JSON.parse(JSON.stringify(SOC()));
  s.conto = { id: 'io', handle: 'tu.demo', chiave: '' };
  for (const p of s.post) p.inviato = false;
  // qui si prova a condividere: da "Solo io" gli amici finti non vedrebbero niente
  for (const k of ['allenamenti', 'traguardi']) if (!s.privacy[k] || s.privacy[k] === 'io') s.privacy[k] = 'amici';
  s.privacy.trovabile = true;
  _demo = { sociale: s, ...demoMondo() };
  _feed = _socStato = null;
  apri('#/feed');
}
function demoEsci() {
  _demo = _feed = _socStato = null;
  socPallino(); closeSheet(); apri('#/feed');
}
const demoBottone = () => socLargo('Prova la demo', async () => demoEntra(), 'pri');

/** In cima a ogni schermata della community, finche' dura. */
function demoRiga(v) {
  if (!_demo) return;
  const r = el('div', 'card soc-demo', '<span class="grow"><b>Demo</b><span>Le persone sono finte, niente esce dal telefono e all\'uscita si cancella. Prova a cercare Luca.</span></span>');
  const b = el('button', 'btn sm', 'Esci');
  b.onclick = demoEsci;
  r.append(b); v.append(r);
}

/** Fra un momento qualcuno reagisce, e la schermata si aggiorna se non stai facendo altro. */
function demoPoi(sec, fn) {
  const d = _demo;
  setTimeout(async () => {
    if (_demo !== d || !d.sociale.conto || fn() === false) return;
    await socAggiorna();
    const qui = location.hash.replace('#/', '').split('?')[0];
    if (_demo === d && (qui === 'feed' || VOCE[qui] === 'feed') && $('#sheet').hidden && window.scrollY < 60
        && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) route();
  }, sec * 1000);
}

/** Le stesse vie di `server/worker.mjs`, con le stesse risposte. */
async function demoRete(metodo, via, corpo = {}) {
  const d = _demo, ora = Date.now(), url = new URL(via, 'http://demo'), [che, id, sotto] = url.pathname.split('/').filter(Boolean);
  const no = t => { throw new Error(t); };
  const amico = x => x === 'io' || d.legami.get(x) === 'amici', visto = x => !d.bloccati.has(x);
  const profilo = x => {
    const u = x === 'io' ? { id: 'io', nome: d.sociale.nome || socNome(), handle: d.sociale.conto?.handle, ...d.io } : d.gente.get(x) || no('Persona non trovata');
    return { id: u.id, nome: u.nome, handle: u.handle, ...u.tutti, ...(amico(x) ? u.amici : {}) };
  };
  const testa = x => { const { id, nome, handle, foto, rango } = profilo(x); return { id, nome, handle, foto, rango }; };
  const vede = p => visto(p.autore) && (p.chi === 'tutti' || amico(p.autore));
  const fuori = p => ({ id: p.id, locale: p.locale, tipo: p.tipo, testo: p.testo, dati: p.dati, chi: p.chi, quando: p.quando,
    piace: [...p.piace].filter(visto).length, commenti: p.commenti.filter(c => visto(c.autore)).length, mio: p.piace.has('io'), autore: testa(p.autore) });
  const elenco = L => L.filter(vede).sort((a, b) => b.quando - a.quando).map(fuori);
  const trova = x => d.post.find(p => p.id === x && vede(p)) || no('Questo post non c\'è più');
  const avvisa = (da, tipo, post) => d.avvisi.push({ id: uid(), tipo, da, post, quando: Date.now() });

  switch (metodo + ' ' + che) {
    case 'POST conto': return { id: 'io', handle: String(corpo.handle || 'tu.demo').replace(/^@/, '').toLowerCase(), nome: corpo.nome, chiave: '' };
    case 'GET io':
      if (id === 'dati') return { demo: true, profilo: profilo('io'), post: d.post.filter(p => p.autore === 'io').map(fuori) };
      return { ...profilo('io'), avvisi: d.avvisi.filter(a => !a.letto && visto(a.da)).length, richieste: [...d.legami.values()].filter(x => x === 'da accettare').length, invii: d.invii.length };
    case 'PUT io': d.io = { tutti: corpo.tutti || {}, amici: corpo.amici || {} }; return { ok: true };
    case 'DELETE io': d.post = d.post.filter(p => p.autore !== 'io'); d.legami.clear(); d.avvisi = []; d.invii = []; return { ok: true };

    case 'GET cerca': {
      const q = (url.searchParams.get('q') || '').toLowerCase().replace(/^@/, '');
      return { persone: q.length < 2 ? [] : [...d.gente.values()].filter(u => visto(u.id) && (u.nome.toLowerCase().startsWith(q) || u.handle.startsWith(q))).map(u => testa(u.id)) };
    }
    case 'GET utente': if (!visto(id)) no('Persona non trovata');
      return { ...profilo(id), rapporto: d.legami.get(id) || 'nessuno', post: elenco(d.post.filter(p => p.autore === id)) };
    case 'GET amici': {
      const di = r => [...d.legami].filter(([, x]) => x === r).map(([x]) => testa(x));
      return { amici: di('amici'), ricevute: di('da accettare'), inviate: di('chiesta') };
    }
    case 'POST amici':
      if (d.legami.get(id) === 'da accettare') { d.legami.set(id, 'amici'); return { rapporto: 'amici' }; }
      profilo(id); d.legami.set(id, 'chiesta');
      // Elena non risponde: si prova anche a ritirare una richiesta
      if (id !== 'elena') demoPoi(4, () => { if (d.legami.get(id) !== 'chiesta') return false; d.legami.set(id, 'amici'); avvisa(id, 'accettata'); });
      return { rapporto: 'chiesta' };
    case 'DELETE amici': d.legami.delete(id); return { rapporto: 'nessuno' };

    case 'GET blocchi': return { persone: [...d.bloccati].map(x => { const { id, nome, handle } = d.gente.get(x); return { id, nome, handle }; }) };
    case 'POST blocchi': profilo(id); d.bloccati.add(id); d.legami.delete(id); d.invii = d.invii.filter(x => x.da !== id); return { ok: true };
    case 'DELETE blocchi': d.bloccati.delete(id); return { ok: true };

    case 'GET feed': {
      const prima = +url.searchParams.get('prima') || Infinity;
      return { post: elenco(d.post.filter(p => amico(p.autore) && p.quando < prima)).slice(0, 20) };
    }
    case 'GET post': {
      const p = trova(id);
      return { ...fuori(p), elenco: p.commenti.filter(c => visto(c.autore)).map(c => ({ id: c.id, testo: c.testo, quando: c.quando,
        togli: c.autore === 'io' || p.autore === 'io', autore: testa(c.autore) })) };
    }
    case 'PUT post': {
      if (sotto) { trova(id).piace.add('io'); return { ok: true }; }
      const c = { tipo: corpo.tipo, testo: corpo.testo, dati: corpo.dati || {}, chi: corpo.chi }, gia = d.post.find(p => p.autore === 'io' && p.locale === corpo.locale);
      if (gia) { Object.assign(gia, c); return { id: gia.id }; }
      const p = { id: uid(), autore: 'io', locale: corpo.locale, ...c, quando: corpo.quando || ora, piace: new Set(), commenti: [] };
      d.post.push(p);
      const c_e = x => d.post.includes(p) && amico(x);
      demoPoi(3, () => { if (!c_e('giulia')) return false; p.piace.add('giulia'); avvisa('giulia', 'piace', p.id); });
      demoPoi(6, () => {
        if (!c_e('marco')) return false;
        p.commenti.push({ id: uid(), autore: 'marco', quando: Date.now(), testo: { allenamento: 'Che seduta!', cardio: 'Bel giro!', testo: 'Ci sto!' }[p.tipo] || 'Meritato!' });
        avvisa('marco', 'commento', p.id);
      });
      return { id: p.id };
    }
    case 'DELETE post':
      if (sotto) trova(id).piace.delete('io');
      else d.post = d.post.filter(p => p.autore !== 'io' || (id && p.id !== id && p.locale !== id));
      return { ok: true };
    case 'POST post': { const c = { id: uid(), autore: 'io', testo: String(corpo.testo).slice(0, 300), quando: ora }; trova(id).commenti.push(c); return { id: c.id }; }
    case 'DELETE commenti': for (const p of d.post) p.commenti = p.commenti.filter(c => c.id !== id || (c.autore !== 'io' && p.autore !== 'io')); return { ok: true };

    case 'GET invii': return id ? { contenuto: JSON.parse(JSON.stringify((d.invii.find(x => x.id === id) || no('Non c\'è più')).contenuto)) }
      : { invii: d.invii.map(x => ({ id: x.id, titolo: x.titolo, quando: x.quando, da: testa(x.da) })) };
    case 'POST invii': return { id: uid() };
    case 'DELETE invii': d.invii = d.invii.filter(x => x.id !== id); return { ok: true };

    case 'GET avvisi': {
      const L = d.avvisi.filter(a => visto(a.da)).sort((a, b) => b.quando - a.quando).map(a => ({ id: a.id, tipo: a.tipo, post: a.post, quando: a.quando, letto: !!a.letto, da: testa(a.da) }));
      for (const a of d.avvisi) a.letto = true;
      return { avvisi: L };
    }
    case 'POST segnala': return { ok: true };
  }
  return no('Non trovato');
}
