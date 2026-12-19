/* La linea con il server della community (`server/worker.mjs`).
 *
 * Finche' `RETE_URL` e' vuoto la community e' spenta: il feed mostra i tuoi
 * post, che restano sul telefono, e niente parte da qui. L'app non dipende mai
 * dalla rete: un errore qui e' un messaggio, non una schermata bianca.
 *
 * L'accesso e' una chiave casuale in `S.sociale.conto`: niente email e niente
 * password. Sta nel backup, quindi ripristinarlo riporta anche l'account.
 */
'use strict';

const RETE_URL = '';
/** La demo in corso (`demo.js`), o niente. Sta solo in memoria. */
let _demo = null;
/** In locale si prova contro `node server/prova.mjs serve`. */
const reteBase = () => (location.hostname === 'localhost' && localStorage.getItem('dieta.rete')) || RETE_URL;
const reteAccesa = () => !!_demo || !!reteBase();
const reteConto = () => (reteAccesa() && (_demo?.sociale || S.sociale)?.conto) || null;

async function rete(metodo, via, corpo) {
  if (_demo) return demoRete(metodo, via, corpo);
  const c = S.sociale?.conto;
  let r;
  try {
    r = await fetch(reteBase() + via, { method: metodo, signal: AbortSignal.timeout(15000),
      headers: { ...(c ? { Authorization: 'Bearer ' + c.chiave } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
  } catch { throw new Error('Non c\'è rete, riprova'); }
  const o = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(o.errore || 'Il server non risponde'); e.stato = r.status; throw e; }
  return o;
}

/**
 * Una scheda o un piano di un'altra persona, prima che entri nel tuo: via i tag e
 * le chiavi che toccano i prototipi. Post e commenti non passano di qui, perche'
 * restano testo e si mostrano con `esc()`.
 */
function retePulisci(x) {
  if (typeof x === 'string') return x.replace(/[<>]/g, '');
  if (Array.isArray(x)) return x.map(retePulisci);
  if (x && typeof x === 'object')
    return Object.fromEntries(Object.entries(x).filter(([k]) => !['__proto__', 'constructor', 'prototype'].includes(k))
      .map(([k, v]) => [retePulisci(k), retePulisci(v)]));
  return x;
}
