/* Prova il server senza Cloudflare: D1 e' SQLite, e Node ne ha uno dentro (22+).
 *   node server/prova.mjs            i controlli
 *   node server/prova.mjs serve      resta in ascolto su http://localhost:8787, per provare l'app
 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import worker from './worker.mjs';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;' + readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  // Node non accetta `?1` ripetuti, D1 si': si srotolano in `?`
  const fai = (sql, v, come) => {
    if (!/\?\d/.test(sql)) return db.prepare(sql)[come](...v);
    const x = [];
    return db.prepare(sql.replace(/\?(\d+)/g, (_, n) => (x.push(v[n - 1]), '?')))[come](...x);
  };
  const st = (sql, v = []) => ({
    bind: (...x) => st(sql, x),
    first: async () => fai(sql, v, 'get') ?? null,
    all: async () => ({ results: fai(sql, v, 'all') }),
    run: async () => ({ meta: { changes: Number(fai(sql, v, 'run').changes) } })
  });
  return { prepare: s => st(s), batch: async L => { const o = []; for (const x of L) o.push(await x.run()); return o; }, _: db };
}
const env = { DB: d1(), ORIGINI: 'http://localhost:8123' };

if (process.argv[2] === 'serve') {
  createServer(async (r, s) => {
    const pezzi = []; for await (const c of r) pezzi.push(c);
    const res = await worker.fetch(new Request('http://localhost:8787' + r.url, { method: r.method, headers: r.headers,
      body: ['GET', 'HEAD', 'OPTIONS'].includes(r.method) ? undefined : Buffer.concat(pezzi) }), env);
    s.writeHead(res.status, Object.fromEntries(res.headers)); s.end(await res.text());
  }).listen(8787, () => console.log('in ascolto su http://localhost:8787'));
} else await controlli();

async function controlli() {
  let ok = 0, ko = 0, ip = 0;
  const v = (n, c, x) => { c ? ok++ : (ko++, console.log('NO ', n, x === undefined ? '' : JSON.stringify(x))); };
  const chiama = async (chi, m, via, corpo) => {
    const r = await worker.fetch(new Request('http://x' + via, { method: m, body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { ...(chi ? { Authorization: 'Bearer ' + chi.chiave } : {}), 'CF-Connecting-IP': '10.0.0.' + (chi ? 0 : ++ip) } }), env);
    return { s: r.status, ...(await r.json()) };
  };
  const nuovo = async (handle, nome, extra = {}) => {
    const u = await chiama(null, 'POST', '/conto', { handle, nome, eta14: true });
    await chiama(u, 'PUT', '/io', { handle, nome, trovabile: true, tutti: { bio: 'ciao' }, amici: { instagram: handle }, ...extra });
    return u;
  };
  const a = await nuovo('anna', 'Anna Prova'), b = await nuovo('bruno', 'Bruno Prova'), c = await nuovo('carla', 'Carla Prova');

  v('conto: nome utente doppio', (await chiama(null, 'POST', '/conto', { handle: 'Anna', nome: 'Altra', eta14: true })).s === 409);
  v('conto: sotto i 14 anni no', (await chiama(null, 'POST', '/conto', { handle: 'piccolo', nome: 'Piccolo' })).s === 400);
  v('conto: riservato', (await chiama(null, 'POST', '/conto', { handle: 'admin', nome: 'Finto', eta14: true })).s === 409);
  v('conto: la chiave non sta nel database', !JSON.stringify(env.DB._.prepare('SELECT * FROM utenti').all()).includes(a.chiave));
  v('senza chiave non si entra', (await chiama(null, 'GET', '/feed')).s === 401 && (await chiama({ chiave: 'x' }, 'GET', '/feed')).s === 401);

  v('cerca: per nome, cognome e utente', (await chiama(a, 'GET', '/cerca?q=bru')).persone?.length === 1 && (await chiama(a, 'GET', '/cerca?q=Prova')).persone.length === 2
    && (await chiama(a, 'GET', '/cerca?q=@carla')).persone.length === 1);
  v('cerca: i caratteri jolly sono testo', (await chiama(a, 'GET', '/cerca?q=%25%25')).persone.length === 0);
  await chiama(c, 'PUT', '/io', { handle: 'carla', nome: 'Carla Prova', trovabile: false, tutti: {}, amici: {} });
  v('cerca: chi si nasconde non esce', (await chiama(a, 'GET', '/cerca?q=carla')).persone.length === 0);
  v('amici: e non si puo\' chiedere', (await chiama(a, 'POST', '/amici/' + c.id)).s === 403);

  v('profilo: instagram solo agli amici', (await chiama(a, 'GET', '/utente/' + b.id)).instagram === undefined);
  const P = (locale, chi, x = {}) => ({ locale, tipo: 'allenamento', chi, testo: 'fatto', dati: { titolo: 'Spinta', numeri: [{ v: '18', l: 'serie' }], peso: 70, calorie: 2000 }, ...x });
  const pa = await chiama(b, 'PUT', '/post', P('1', 'amici')), pt = await chiama(b, 'PUT', '/post', P('2', 'tutti'));
  v('post: peso e calorie non entrano', !/peso|calorie/.test(JSON.stringify(env.DB._.prepare('SELECT dati FROM post').all())));
  v('post: rimandarlo non lo duplica', (await chiama(b, 'PUT', '/post', P('1', 'amici', { testo: 'corretto' }))).id === pa.id);
  v('post: "solo io" il server lo rifiuta', (await chiama(b, 'PUT', '/post', P('3', 'io'))).s === 400);
  v('post: un estraneo vede solo quelli per tutti', (await chiama(a, 'GET', '/utente/' + b.id)).post.map(p => p.id).join() === pt.id);
  for (const [m, via, x] of [['GET', ''], ['PUT', '/piace'], ['POST', '/commenti', { testo: 'ciao' }]])
    v('post: un estraneo non ci arriva nemmeno con l\'id ' + m, (await chiama(a, m, '/post/' + pa.id + via, x)).s === 404);

  v('amici: la richiesta', (await chiama(a, 'POST', '/amici/' + b.id)).rapporto === 'chiesta' && (await chiama(b, 'GET', '/amici')).ricevute[0].handle === 'anna');
  v('amici: chi chiede non si accetta da solo', (await chiama(a, 'POST', '/amici/' + b.id)).rapporto === 'chiesta' && (await chiama(a, 'GET', '/feed')).post.length === 0);
  v('amici: accettata', (await chiama(b, 'POST', '/amici/' + a.id)).rapporto === 'amici');
  v('feed: adesso ci sono tutti e due', (await chiama(a, 'GET', '/feed')).post.length === 2);
  v('feed: il testo corretto', (await chiama(a, 'GET', '/post/' + pa.id)).testo === 'corretto');
  v('feed: di chi non e\' amico non c\'e\' niente', (await chiama(c, 'GET', '/feed')).post.length === 0);
  v('profilo: agli amici instagram si\'', (await chiama(a, 'GET', '/utente/' + b.id)).instagram === 'bruno');

  await chiama(a, 'PUT', `/post/${pa.id}/piace`); await chiama(a, 'PUT', `/post/${pa.id}/piace`);
  let f = (await chiama(a, 'GET', '/feed')).post.find(p => p.id === pa.id);
  v('piace: uno solo a testa', f.piace === 1 && f.mio);
  await chiama(a, 'DELETE', `/post/${pa.id}/piace`); await chiama(a, 'PUT', `/post/${pa.id}/piace`);
  const k = await chiama(a, 'POST', `/post/${pa.id}/commenti`, { testo: 'Grande! <b>ciao</b>' });
  v('commenti: vuoto no', (await chiama(a, 'POST', `/post/${pa.id}/commenti`, { testo: '  ' })).s === 400);
  v('commenti: un altro non lo toglie', await chiama(c, 'DELETE', '/commenti/' + k.id) && (await chiama(a, 'GET', '/post/' + pa.id)).elenco.length === 1);
  const av = (await chiama(b, 'GET', '/avvisi')).avvisi;
  v('avvisi: richiesta, un mi piace solo, commento', av.map(x => x.tipo).sort().join() === 'commento,piace,richiesta', av.map(x => x.tipo));
  v('avvisi: letti una volta', (await chiama(b, 'GET', '/io')).avvisi === 0);
  v('un altro non cancella il mio post', await chiama(a, 'DELETE', '/post/' + pa.id) && (await chiama(b, 'GET', '/post/' + pa.id)).s === 200);

  const linea = async (locale, l) => { const { id } = await chiama(c, 'PUT', '/post', { locale, tipo: 'cardio', chi: 'amici', dati: { titolo: 'Corsa', linea: l } }); const r = (await chiama(c, 'GET', '/post/' + id)).dati.linea; await chiama(c, 'DELETE', '/post/' + id); return r; };
  v('post: la mappa di un percorso passa', await linea('m1', '_p~iF~ps|U_ulLnnqC') === '_p~iF~ps|U_ulLnnqC');
  v('post: altro al suo posto no', await linea('m2', '<script>1</script>') === undefined && await linea('m3', '_'.repeat(3001)) === undefined);
  const sch = { formato: 'dieta-scambio/1', parti: { schede: { schede: [{ nome: 'Spinta' }] } } };
  v('invii: fra amici si\'', (await chiama(b, 'POST', '/invii/' + a.id, { titolo: 'Spinta', contenuto: sch })).s === 200);
  const inv = (await chiama(a, 'GET', '/invii')).invii;
  v('invii: arriva intero', JSON.stringify((await chiama(a, 'GET', '/invii/' + inv[0].id)).contenuto) === JSON.stringify(sch));
  v('invii: un terzo non lo apre', (await chiama(c, 'GET', '/invii/' + inv[0].id)).s === 404);
  v('invii: a un estraneo no', (await chiama(c, 'POST', '/invii/' + a.id, { titolo: 'x', contenuto: sch })).s === 403);

  v('segnala: un motivo serve', (await chiama(a, 'POST', '/segnala', { cosa: 'post', rif: pa.id, motivo: 'boh' })).s === 400);
  v('segnala: resta la copia', (await chiama(a, 'POST', '/segnala', { cosa: 'post', rif: pa.id, motivo: 'spam' })).s === 200
    && env.DB._.prepare('SELECT copia FROM segnalazioni').get().copia.includes('corretto'));

  await chiama(b, 'POST', '/blocchi/' + a.id);
  v('blocco: sparisce il feed', (await chiama(a, 'GET', '/feed')).post.length === 0);
  v('blocco: anche i post per tutti, il profilo e la ricerca', (await chiama(a, 'GET', '/post/' + pt.id)).s === 404
    && (await chiama(a, 'GET', '/utente/' + b.id)).s === 404 && (await chiama(a, 'GET', '/cerca?q=bruno')).persone.length === 0);
  v('blocco: in tutte e due le direzioni', (await chiama(b, 'GET', '/utente/' + a.id)).s === 404);
  v('blocco: i suoi commenti e mi piace non si vedono', (await chiama(b, 'GET', '/post/' + pa.id)).elenco.length === 0 && (await chiama(b, 'GET', '/post/' + pa.id)).piace === 0);
  v('blocco: la scheda mandata sparisce', (await chiama(a, 'GET', '/invii')).invii.length === 0);
  v('blocco: si toglie', await chiama(b, 'DELETE', '/blocchi/' + a.id) && (await chiama(a, 'GET', '/utente/' + b.id)).rapporto === 'nessuno');

  v('i miei dati: ci sono, senza la chiave', await chiama(b, 'GET', '/io/dati').then(d => d.post.length === 2 && !JSON.stringify(d).includes('chiave')));
  await chiama(b, 'DELETE', '/io');
  v('cancellarsi: non resta niente', ['post', 'amicizie', 'piace', 'commenti', 'invii', 'avvisi'].every(t => env.DB._.prepare('SELECT COUNT(*) n FROM ' + t).get().n === 0)
    && (await chiama(b, 'GET', '/io')).s === 401);

  const d = await nuovo('mario', 'Mario');
  await chiama(d, 'PUT', '/io', { handle: 'mario', nome: 'Mario', tutti: { foto: 'data:image/svg+xml;base64,AAAA', instagram: 'x"><img>', bio: 'a\u202eb' } });
  const md = await chiama(d, 'GET', '/io');
  v('profilo: foto e instagram strani si buttano', !md.foto && !md.instagram && md.bio === 'ab', md);
  let s = 0; for (let i = 0; i < 45; i++) s = (await chiama(d, 'GET', '/cerca?q=ab')).s;
  v('freno: troppe ricerche', s === 429);
  const o = await worker.fetch(new Request('http://x/io', { headers: { Origin: 'https://cattivo.example' } }), env);
  v('cors: solo dalle origini scelte', !o.headers.get('Access-Control-Allow-Origin'));
  await worker.scheduled(null, env);
  console.log(ko ? `FALLITI ${ko}` : `OK ${ok}/${ok}`); process.exitCode = ko ? 1 : 0;
}
