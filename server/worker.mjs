/* Il server della community: un Cloudflare Worker con un database D1.
 *
 * Tre regole, e stanno tutte qui e non nell'app, perche' l'app si puo' aggirare:
 * - un post lo vede l'autore, i suoi amici, o chiunque se e' per tutti; chi e'
 *   bloccato non vede niente, in nessuna delle due direzioni;
 * - "Solo io" qui non esiste: quello che e' solo tuo non viene spedito;
 * - i dati di un post hanno una forma fissa (`datiPost`), quindi peso, misure
 *   e calorie non ci entrano nemmeno per errore dell'app.
 *
 * Niente password e niente email: l'account e' una chiave casuale che sta sul
 * telefono, e qui se ne tiene solo l'impronta.
 */
const GG = 864e5;
const HANDLE = /^(?!.*\.\.)[a-z0-9_][a-z0-9._]{1,18}[a-z0-9_]$/;
const RISERVATI = new Set(['breek', 'admin', 'supporto', 'support', 'staff', 'ufficiale', 'official']);
const TIPI = new Set(['allenamento', 'cardio', 'traguardo', 'rango', 'testo']);
const MOTIVI = new Set(['spam', 'offensivo', 'falso', 'altro']);

class Errore extends Error { constructor(stato, msg) { super(msg); this.stato = stato; } }
const no = (stato, msg) => { throw new Errore(stato, msg); };

/* ------------------------------------------------------------- pulizia */
// via i caratteri di controllo e quelli che girano il verso del testo
const testo = (x, max) => typeof x !== 'string' ? ''
  : x.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max);
const riga = (x, max) => testo(x, max * 2).replace(/\s+/g, ' ').slice(0, max);
const intero = (x, a, b) => Number.isFinite(+x) ? Math.max(a, Math.min(b, Math.round(+x))) : a;
const lista = (x, max) => Array.isArray(x) ? x.slice(0, max) : [];

function datiPost(d) {
  d = d && typeof d === 'object' ? d : {};
  const out = {
    titolo: riga(d.titolo, 80), sotto: riga(d.sotto, 100),
    numeri: lista(d.numeri, 3).map(n => ({ v: riga(n?.v, 12), l: riga(n?.l, 16) })).filter(n => n.v),
    righe: lista(d.righe, 5).map(x => riga(x, 90)).filter(Boolean)
  };
  const forma = lista(d.forma, 160).filter(p => Array.isArray(p) && p.length === 2)
    .map(p => [intero(p[0], 0, 1000), intero(p[1], 0, 1000)]);
  if (forma.length > 3) out.forma = forma;
  // il percorso vero: lettere da `?` a `~`, come lo scrive trScrivi()
  if (typeof d.linea === 'string' && /^[?-~]{8,3000}$/.test(d.linea)) out.linea = d.linea;
  if (d.badge) out.badge = { tipo: riga(d.badge.tipo, 16), liv: intero(d.badge.liv, 1, 3) };
  if (d.grado) out.grado = intero(d.grado, 1, 7);
  return out;
}

/** Un pezzo di profilo. Le chiavi sono queste: il resto non passa. */
function pezzo(p) {
  p = p && typeof p === 'object' ? p : {};
  const out = {}, b = testo(p.bio, 140);
  if (b) out.bio = b;
  if (/^[A-Za-z0-9._]{1,30}$/.test(p.instagram || '')) out.instagram = p.instagram;
  if (typeof p.foto === 'string' && p.foto.length < 16000
      && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.foto)) out.foto = p.foto;
  if (p.rango?.nome) out.rango = { nome: riga(p.rango.nome, 24), grado: intero(p.rango.grado, 1, 7) };
  const bd = lista(p.badge, 3).map(x => ({ nome: riga(x?.nome, 40), tipo: riga(x?.tipo, 16), liv: intero(x?.liv, 1, 3) }));
  if (bd.length) out.badge = bd;
  if (p.allenamenti != null) out.allenamenti = intero(p.allenamenti, 0, 99999);
  return out;
}
const nomeBuono = x => { const n = riga(x, 40); return n.length >= 2 ? n : no(400, 'Scrivi un nome di almeno due lettere'); };
function handleBuono(x) {
  const h = String(x || '').toLowerCase().replace(/^@/, '');
  if (!HANDLE.test(h)) no(400, 'Il nome utente ha da 3 a 20 caratteri: lettere, numeri, punto e trattino basso');
  if (RISERVATI.has(h)) no(409, 'Questo nome utente non si può usare');
  return h;
}

/* ------------------------------------------------------------ attrezzi */
const impronta = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .map(b => b.toString(16).padStart(2, '0')).join('');
const nuovaChiave = () => [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');

/** Quante volte si puo' fare una cosa in una finestra di tempo. */
async function freno(q, chiave, max, ms) {
  const ora = Date.now();
  const r = await q(`INSERT INTO freni (chiave, n, fino) VALUES (?1, 1, ?2)
    ON CONFLICT(chiave) DO UPDATE SET n = CASE WHEN fino < ?3 THEN 1 ELSE n + 1 END,
      fino = CASE WHEN fino < ?3 THEN ?2 ELSE fino END RETURNING n`, chiave, ora + ms, ora).first();
  if (r.n > max) no(429, 'Troppe richieste in poco tempo: riprova più tardi');
}

const BLOCCO = (x, io = '?1') => `EXISTS (SELECT 1 FROM blocchi b WHERE (b.da = ${io} AND b.a = ${x}) OR (b.a = ${io} AND b.da = ${x}))`;
const AMICO = (x, io = '?1') => `EXISTS (SELECT 1 FROM amicizie m WHERE m.ok = 1 AND ((m.da = ${io} AND m.a = ${x}) OR (m.a = ${io} AND m.da = ${x})))`;
/** L'unica regola su chi vede un post. `?1` e' chi guarda. */
const VEDE = `(p.autore = ?1 OR (NOT ${BLOCCO('p.autore')} AND (p.chi = 'tutti' OR ${AMICO('p.autore')})))`;
const CAMPI_POST = `p.id, p.locale, p.autore, p.tipo, p.testo, p.dati, p.chi, p.quando, u.handle, u.nome, u.tutti, u.amici,
  ${AMICO('p.autore')} AS amico,
  (SELECT COUNT(*) FROM piace x WHERE x.post = p.id AND NOT ${BLOCCO('x.utente')}) AS nPiace,
  (SELECT COUNT(*) FROM commenti c WHERE c.post = p.id AND NOT ${BLOCCO('c.autore')}) AS nCommenti,
  EXISTS (SELECT 1 FROM piace x WHERE x.post = p.id AND x.utente = ?1) AS mio`;

const profiloDi = (u, dentro) => ({ id: u.id, handle: u.handle, nome: u.nome,
  ...JSON.parse(u.tutti), ...(dentro ? JSON.parse(u.amici) : {}) });
/** Nelle liste basta la testa: bio, badge e numeri servono solo nel profilo. */
const testa = (u, dentro) => { const p = profiloDi(u, dentro); return { id: p.id, handle: p.handle, nome: p.nome, foto: p.foto, rango: p.rango }; };
const fuoriPost = (p, io) => ({ id: p.id, ...(p.autore === io ? { locale: p.locale } : {}), tipo: p.tipo, testo: p.testo,
  dati: JSON.parse(p.dati), chi: p.chi, quando: p.quando, piace: p.nPiace, commenti: p.nCommenti, mio: !!p.mio,
  autore: testa({ ...p, id: p.autore }, p.amico || p.autore === io) });

async function corpo(req, max) {
  const t = await req.text();
  if (t.length > max) no(413, 'È troppo grande per essere inviato');
  try { const o = JSON.parse(t || '{}'); return o && typeof o === 'object' ? o : no(400, 'Richiesta non valida'); }
  catch { return no(400, 'Richiesta non valida'); }
}

/* --------------------------------------------------------------- le vie */
async function rispondi(req, env) {
  const url = new URL(req.url), M = req.method;
  const via = url.pathname.split('/').filter(Boolean), V = M + ' ' + via[0];
  const q = (sql, ...v) => env.DB.prepare(sql).bind(...v), ora = Date.now();

  if (V === 'POST conto' && via.length === 1) {
    await freno(q, 'conto:' + await impronta('ip' + (req.headers.get('CF-Connecting-IP') || '')), 5, 36e5);
    const c = await corpo(req, 2000);
    if (c.eta14 !== true) no(400, 'Per la community servono almeno 14 anni');
    const h = handleBuono(c.handle), n = nomeBuono(c.nome), id = crypto.randomUUID(), chiave = nuovaChiave();
    const r = await q('INSERT INTO utenti (id, handle, nome, chiave, creato) VALUES (?, ?, ?, ?, ?) ON CONFLICT(handle) DO NOTHING',
      id, h, n, await impronta(chiave), ora).run();
    if (!r.meta.changes) no(409, 'Questo nome utente è già preso');
    return { id, handle: h, nome: n, chiave };
  }

  const ch = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const IO = ch && await q('SELECT * FROM utenti WHERE chiave = ?', await impronta(ch)).first();
  if (!IO) no(401, 'Accesso non valido');
  const io = IO.id, altro = via[1];
  await freno(q, 'tutto:' + io, 240, 6e4);

  const utente = async id => (id !== io && await q(`SELECT u.*, ${AMICO('u.id')} AS amico FROM utenti u WHERE u.id = ?2 AND NOT ${BLOCCO('u.id')}`, io, id).first())
    || no(404, 'Persona non trovata');
  const postVisibile = async id => await q(`SELECT ${CAMPI_POST} FROM post p JOIN utenti u ON u.id = p.autore WHERE p.id = ?2 AND ${VEDE}`, io, id).first()
    || no(404, 'Questo post non c\'è più');
  const avvisa = (a, tipo, post = null) => a === io ? null
    : q('INSERT INTO avvisi (id, a, da, tipo, post, quando) VALUES (?, ?, ?, ?, ?, ?)', crypto.randomUUID(), a, io, tipo, post, ora).run();

  switch (V) {
    /* ------------------------------------------------------------ io */
    case 'GET io': {
      if (altro !== 'dati') return { ...profiloDi(IO, true), trovabile: !!IO.trovabile,
        avvisi: (await q(`SELECT COUNT(*) n FROM avvisi WHERE a = ?1 AND letto = 0 AND NOT ${BLOCCO('avvisi.da')}`, io).first()).n,
        richieste: (await q('SELECT COUNT(*) n FROM amicizie WHERE a = ? AND ok = 0', io).first()).n,
        invii: (await q('SELECT COUNT(*) n FROM invii WHERE a = ?', io).first()).n };
      // tutto quello che il server sa di te: e' un diritto, non una cortesia
      const t = async (s) => (await q(s, io).all()).results;
      const { chiave, ...me } = IO;
      return { profilo: me, post: await t('SELECT * FROM post WHERE autore = ?'), commenti: await t('SELECT * FROM commenti WHERE autore = ?'),
        piace: await t('SELECT post FROM piace WHERE utente = ?'), amicizie: await t('SELECT * FROM amicizie WHERE da = ?1 OR a = ?1'),
        blocchi: await t('SELECT a FROM blocchi WHERE da = ?'), inviati: await t('SELECT * FROM invii WHERE da = ?') };
    }
    case 'PUT io': {
      const c = await corpo(req, 100000), h = handleBuono(c.handle);
      if (h !== IO.handle && await q('SELECT 1 FROM utenti WHERE handle = ?', h).first()) no(409, 'Questo nome utente è già preso');
      await q('UPDATE utenti SET handle = ?, nome = ?, tutti = ?, amici = ?, trovabile = ? WHERE id = ?', h, nomeBuono(c.nome),
        JSON.stringify(pezzo(c.tutti)), JSON.stringify(pezzo(c.amici)), c.trovabile === true ? 1 : 0, io).run();
      return { ok: true };
    }
    case 'DELETE io':
      await q('DELETE FROM utenti WHERE id = ?', io).run();   // il resto va via a cascata
      return { ok: true };

    /* -------------------------------------------------------- persone */
    case 'GET cerca': {
      await freno(q, 'cerca:' + io, 40, 6e4);
      const s = riga(url.searchParams.get('q') || '', 40).toLowerCase().replace(/^@/, '');
      if (s.length < 2) return { persone: [] };
      const l = s.replace(/[\\%_]/g, '\\$&');
      const r = await q(`SELECT u.*, ${AMICO('u.id')} AS amico FROM utenti u WHERE u.trovabile = 1 AND u.id <> ?1 AND NOT ${BLOCCO('u.id')}
        AND (u.handle LIKE ?2 ESCAPE '\\' OR lower(u.nome) LIKE ?2 ESCAPE '\\' OR lower(u.nome) LIKE ?3 ESCAPE '\\')
        ORDER BY u.handle = ?4 DESC, u.handle LIMIT 20`, io, l + '%', '% ' + l + '%', s).all();
      return { persone: r.results.map(u => testa(u, u.amico)) };
    }
    case 'GET utente': {
      const u = altro === io ? { ...IO, amico: 1 } : await utente(altro);
      const a = await q('SELECT da, ok FROM amicizie WHERE (da = ?1 AND a = ?2) OR (da = ?2 AND a = ?1)', io, altro).first();
      const post = await q(`SELECT ${CAMPI_POST} FROM post p JOIN utenti u ON u.id = p.autore WHERE p.autore = ?2 AND ${VEDE} ORDER BY p.quando DESC LIMIT 30`, io, altro).all();
      return { ...profiloDi(u, u.amico), rapporto: altro === io ? 'io' : !a ? 'nessuno' : a.ok ? 'amici' : a.da === io ? 'chiesta' : 'da accettare',
        post: post.results.map(p => fuoriPost(p, io)) };
    }
    case 'GET amici': {
      const r = await q(`SELECT u.*, m.ok, m.da FROM amicizie m JOIN utenti u ON u.id = CASE WHEN m.da = ?1 THEN m.a ELSE m.da END
        WHERE (m.da = ?1 OR m.a = ?1) ORDER BY lower(u.nome)`, io).all();
      const di = f => r.results.filter(f).map(u => testa(u, u.ok));
      return { amici: di(u => u.ok), ricevute: di(u => !u.ok && u.da !== io), inviate: di(u => !u.ok && u.da === io) };
    }
    case 'POST amici': {
      const u = await utente(altro);
      const sua = await q('UPDATE amicizie SET ok = 1, quando = ? WHERE da = ? AND a = ? AND ok = 0', ora, u.id, io).run();
      if (sua.meta.changes) { await avvisa(u.id, 'accettata'); return { rapporto: 'amici' }; }
      if (u.amico) return { rapporto: 'amici' };
      // un nascosto non si puo' nemmeno chiedere: chi non vuole farsi trovare deve poter stare tranquillo
      if (!u.trovabile) no(403, 'Questa persona non accetta richieste');
      await freno(q, 'amici:' + io, 40, GG);
      const n = await q('INSERT INTO amicizie (da, a, quando) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', io, u.id, ora).run();
      if (n.meta.changes) await avvisa(u.id, 'richiesta');
      return { rapporto: 'chiesta' };
    }
    case 'DELETE amici':
      await q('DELETE FROM amicizie WHERE (da = ?1 AND a = ?2) OR (da = ?2 AND a = ?1)', io, altro).run();
      return { rapporto: 'nessuno' };

    case 'GET blocchi':
      return { persone: (await q('SELECT u.* FROM blocchi b JOIN utenti u ON u.id = b.a WHERE b.da = ?', io).all()).results
        .map(u => ({ id: u.id, handle: u.handle, nome: u.nome })) };
    case 'POST blocchi': {
      if (altro === io || !await q('SELECT 1 FROM utenti WHERE id = ?', altro).first()) no(404, 'Persona non trovata');
      await env.DB.batch([
        q('INSERT INTO blocchi (da, a) VALUES (?, ?) ON CONFLICT DO NOTHING', io, altro),
        q('DELETE FROM amicizie WHERE (da = ?1 AND a = ?2) OR (da = ?2 AND a = ?1)', io, altro),
        q('DELETE FROM invii WHERE (da = ?1 AND a = ?2) OR (da = ?2 AND a = ?1)', io, altro)]);
      return { ok: true };
    }
    case 'DELETE blocchi':
      await q('DELETE FROM blocchi WHERE da = ? AND a = ?', io, altro).run();
      return { ok: true };

    /* ----------------------------------------------------------- post */
    case 'GET feed': {
      const prima = intero(url.searchParams.get('prima') || 1e14, 0, 1e14);
      const r = await q(`SELECT ${CAMPI_POST} FROM post p JOIN utenti u ON u.id = p.autore
        WHERE (p.autore = ?1 OR ${AMICO('p.autore')}) AND ${VEDE} AND p.quando < ?2 ORDER BY p.quando DESC LIMIT 20`, io, prima).all();
      return { post: r.results.map(p => fuoriPost(p, io)) };
    }
    case 'GET post': {
      const p = await postVisibile(altro);
      const c = await q(`SELECT c.*, u.handle, u.nome, u.tutti, u.amici, ${AMICO('c.autore')} AS amico FROM commenti c JOIN utenti u ON u.id = c.autore
        WHERE c.post = ?2 AND NOT ${BLOCCO('c.autore')} ORDER BY c.quando LIMIT 200`, io, altro).all();
      return { ...fuoriPost(p, io), elenco: c.results.map(x => ({ id: x.id, testo: x.testo, quando: x.quando,
        togli: x.autore === io || p.autore === io, autore: testa({ ...x, id: x.autore }, x.amico || x.autore === io) })) };
    }
    case 'PUT post': {
      if (altro && via[2] === 'piace') {
        const p = await postVisibile(altro);
        const r = await q('INSERT INTO piace (post, utente) VALUES (?, ?) ON CONFLICT DO NOTHING', altro, io).run();
        // mettere e togliere dieci volte non fa dieci avvisi
        if (r.meta.changes && !await q("SELECT 1 FROM avvisi WHERE da = ? AND post = ? AND tipo = 'piace'", io, altro).first())
          await avvisa(p.autore, 'piace', altro);
        return { ok: true };
      }
      const c = await corpo(req, 12000), locale = riga(c.locale, 40);
      if (!locale || !TIPI.has(c.tipo) || !['amici', 'tutti'].includes(c.chi)) no(400, 'Post non valido');
      const dati = datiPost(c.dati), t = testo(c.testo, 500);
      if (!dati.titolo && !t) no(400, 'Il post è vuoto');
      await freno(q, 'post:' + io, 60, GG);
      const r = await q(`INSERT INTO post (id, autore, locale, tipo, testo, dati, chi, quando) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(autore, locale) DO UPDATE SET testo = excluded.testo, dati = excluded.dati, chi = excluded.chi RETURNING id`,
        crypto.randomUUID(), io, locale, c.tipo, t, JSON.stringify(dati), c.chi, intero(c.quando || ora, 0, ora)).first();
      return { id: r.id };
    }
    case 'DELETE post':
      if (via[2] === 'piace') await q('DELETE FROM piace WHERE post = ? AND utente = ?', altro, io).run();
      else if (altro) await q('DELETE FROM post WHERE (id = ?1 OR locale = ?1) AND autore = ?2', altro, io).run();
      else await q('DELETE FROM post WHERE autore = ?', io).run();
      return { ok: true };
    case 'POST post': {
      if (via[2] !== 'commenti') break;
      await freno(q, 'commenti:' + io, 60, 36e5);
      const p = await postVisibile(altro), t = testo((await corpo(req, 4000)).testo, 300) || no(400, 'Scrivi qualcosa');
      const id = crypto.randomUUID();
      await q('INSERT INTO commenti (id, post, autore, testo, quando) VALUES (?, ?, ?, ?, ?)', id, altro, io, t, ora).run();
      await avvisa(p.autore, 'commento', altro);
      return { id };
    }
    case 'DELETE commenti':     // il proprio, o uno sotto un proprio post
      await q('DELETE FROM commenti WHERE id = ?1 AND (autore = ?2 OR post IN (SELECT id FROM post WHERE autore = ?2))', altro, io).run();
      return { ok: true };

    /* ------------------------------------------- schede e piani fra amici */
    case 'POST invii': {
      const u = await utente(altro);
      if (!u.amico) no(403, 'Schede e piani si mandano solo agli amici');
      await freno(q, 'invii:' + io, 30, GG);
      const c = await corpo(req, 400000);
      if (c.contenuto?.formato !== 'dieta-scambio/1') no(400, 'Contenuto non valido');
      const id = crypto.randomUUID();
      await q('INSERT INTO invii (id, da, a, titolo, contenuto, quando) VALUES (?, ?, ?, ?, ?, ?)', id, io, u.id,
        riga(c.titolo, 80) || 'Una scheda', JSON.stringify(c.contenuto), ora).run();
      await avvisa(u.id, 'invio');
      return { id };
    }
    case 'GET invii': {
      if (altro) {
        const x = await q('SELECT contenuto FROM invii WHERE id = ? AND a = ?', altro, io).first() || no(404, 'Non c\'è più');
        return { contenuto: JSON.parse(x.contenuto) };
      }
      const r = await q(`SELECT i.id, i.titolo, i.quando, i.da, u.handle, u.nome, u.tutti, u.amici FROM invii i JOIN utenti u ON u.id = i.da WHERE i.a = ?1 ORDER BY i.quando DESC LIMIT 50`, io).all();
      return { invii: r.results.map(x => ({ id: x.id, titolo: x.titolo, quando: x.quando, da: testa({ ...x, id: x.da }, true) })) };
    }
    case 'DELETE invii':
      await q('DELETE FROM invii WHERE id = ? AND a = ?', altro, io).run();
      return { ok: true };

    /* ------------------------------------------------ avvisi e segnalazioni */
    case 'GET avvisi': {
      const r = await q(`SELECT v.id, v.tipo, v.post, v.quando, v.letto, v.da, u.handle, u.nome, u.tutti, u.amici, ${AMICO('v.da')} AS amico
        FROM avvisi v JOIN utenti u ON u.id = v.da WHERE v.a = ?1 AND NOT ${BLOCCO('v.da')} ORDER BY v.quando DESC LIMIT 50`, io).all();
      await q('UPDATE avvisi SET letto = 1 WHERE a = ?', io).run();
      return { avvisi: r.results.map(x => ({ id: x.id, tipo: x.tipo, post: x.post, quando: x.quando, letto: !!x.letto, da: testa({ ...x, id: x.da }, x.amico) })) };
    }
    case 'POST segnala': {
      const c = await corpo(req, 2000);
      if (!MOTIVI.has(c.motivo)) no(400, 'Scegli un motivo');
      await freno(q, 'segnala:' + io, 20, GG);
      /* La copia serve a chi controlla: chi ha scritto qualcosa di brutto puo'
         cancellarlo un minuto dopo. Si segnala solo quello che si puo' vedere. */
      let autore, copia;
      if (c.cosa === 'post') { const p = await postVisibile(c.rif); autore = p.autore; copia = p.testo + ' ' + p.dati; }
      else if (c.cosa === 'commento') {
        const x = await q('SELECT * FROM commenti WHERE id = ?', c.rif).first() || no(404, 'Non c\'è più');
        await postVisibile(x.post); autore = x.autore; copia = x.testo;
      } else if (c.cosa === 'persona') { const u = await utente(c.rif); autore = u.id; copia = u.nome + ' @' + u.handle + ' ' + (JSON.parse(u.tutti).bio || ''); }
      else no(400, 'Segnalazione non valida');
      await q('INSERT INTO segnalazioni (id, da, cosa, rif, autore, copia, motivo, quando) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(), io, c.cosa, c.rif, autore, copia.slice(0, 2000), c.motivo, ora).run();
      return { ok: true };
    }
  }
  return no(404, 'Non trovato');
}

export default {
  async fetch(req, env) {
    const orig = req.headers.get('Origin'), ok = (env.ORIGINI || '').split(',').map(s => s.trim());
    const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
    if (orig && ok.includes(orig)) Object.assign(h, { 'Access-Control-Allow-Origin': orig, 'Access-Control-Max-Age': '86400',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE' });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try { return new Response(JSON.stringify(await rispondi(req, env)), { headers: h }); }
    catch (e) {
      if (!(e instanceof Errore)) console.error(e);
      return new Response(JSON.stringify({ errore: e instanceof Errore ? e.message : 'Qualcosa non va sul server, riprova' }),
        { status: e.stato || 500, headers: h });
    }
  },
  /** Ogni notte: via i freni scaduti e gli avvisi vecchi di tre mesi. */
  async scheduled(_, env) {
    await env.DB.batch([env.DB.prepare('DELETE FROM freni WHERE fino < ?').bind(Date.now()),
      env.DB.prepare('DELETE FROM avvisi WHERE quando < ?').bind(Date.now() - 90 * GG)]);
  }
};
