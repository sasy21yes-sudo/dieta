/* I connettori: come si parla con un modello, qualunque sia.
 *
 * La chiave la mette chi usa l'app, e sta **solo su questo telefono**: in
 * `localStorage['dieta.ai']`, fuori da `S`, quindi non finisce ne' nel backup,
 * ne' nelle copie, ne' in quello che si condivide. Parte soltanto verso il
 * servizio a cui appartiene, e dal telefono ci va diretta: in mezzo non c'e'
 * nessun server nostro.
 *
 * Qui dentro non si sa niente di diete: si prende una conversazione e si
 * restituisce un testo. Cosa chiedere lo sanno `ai.js` e `chat.js`, cosa
 * raccontare di chi usa l'app lo sa `dossier.js`.
 *
 * Entra solo chi risponde a una pagina web (CORS): GitHub Models, NVIDIA e
 * Ollama Cloud non lo fanno, e senza un server non si possono usare.
 */
'use strict';

const CON_CHIAVE = 'dieta.ai';

/**
 * I servizi.
 *
 * `ordine` sono i modelli che l'app sceglie da sola, dal migliore: quando uno
 * ha finito la quota si passa al successivo. Sono nomi che cambiano ogni pochi
 * mesi, quindi si incrociano sempre con l'elenco che da' il servizio, e se non
 * ne torna nessuno si prende il primo buono dell'elenco.
 * `report` e' quanti caratteri di report regge (circa 3,5 per token).
 */
const CONNETTORI = {
  gemini: { n: 'Google Gemini', tipo: 'gemini', gratis: true, report: 240000,
    d: 'Gratis, senza carta. Legge anche le foto.', consigliato: true,
    base: 'https://generativelanguage.googleapis.com/v1beta',
    chiavi: 'https://aistudio.google.com/api-keys', dove: 'Google AI Studio',
    passi: ['Apri Google AI Studio ed entra con il tuo account Google.', 'Tocca “Create API key” e copia la chiave.', 'Torna qui e incollala.'],
    ordine: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    nota: 'Il piano gratuito ha un numero di domande al giorno per ogni modello: quando finisce, passo da solo al successivo. '
      + 'In Unione Europea, Svizzera e Regno Unito Google tratta i tuoi dati come nel piano a pagamento; altrove può usarli per migliorare i suoi prodotti. Serve avere 18 anni.' },
  openrouter: { n: 'OpenRouter', tipo: 'openai', gratis: true, report: 240000,
    d: 'Gratis, 50 domande al giorno. Tanti modelli con una chiave sola.',
    base: 'https://openrouter.ai/api/v1', prova: '/key',
    chiavi: 'https://openrouter.ai/settings/keys', dove: 'OpenRouter',
    passi: ['Apri OpenRouter e crea un account.', 'In “Keys” crea una chiave e copiala.', 'Torna qui e incollala.'],
    vale: m => m.id.endsWith(':free'),
    ordine: ['nvidia/nemotron-3.5-super-vl:free', 'z-ai/glm-5.3:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'],
    nota: 'Uso solo i modelli gratuiti. Chi li offre spesso conserva le domande per addestrarli: se non ti va, scegli un altro servizio.' },
  mistral: { n: 'Mistral', tipo: 'openai', gratis: true, report: 200000,
    d: 'Europeo, con un piano gratuito. Chiede il numero di telefono.',
    base: 'https://api.mistral.ai/v1',
    chiavi: 'https://console.mistral.ai/api-keys', dove: 'Mistral',
    passi: ['Apri la console di Mistral e crea un account.', 'Attiva il piano gratuito e crea una chiave.', 'Torna qui e incollala.'],
    vale: m => m.capabilities?.completion_chat !== false && !/embed|moderation|ocr|codestral|voxtral|transcribe/i.test(m.id),
    ordine: [/^mistral-large-latest$/, /^mistral-medium-latest$/, /^mistral-small-latest$/, /^mistral-.*latest$/],
    nota: 'Nel piano gratuito Mistral può usare le domande per addestrare i suoi modelli: si toglie dalle impostazioni sulla privacy del tuo account.' },
  groq: { n: 'Groq', tipo: 'openai', gratis: true, report: 11000, storia: 6,
    d: 'Gratis e velocissimo, ma riceve un report ridotto.',
    base: 'https://api.groq.com/openai/v1',
    chiavi: 'https://console.groq.com/keys', dove: 'Groq',
    passi: ['Apri la console di Groq e crea un account.', 'Crea una chiave e copiala.', 'Torna qui e incollala.'],
    vale: m => !/whisper|orpheus|guard|tts|safeguard|compound/i.test(m.id),
    ordine: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'llama-3.3-70b-versatile', 'openai/gpt-oss-20b'],
    nota: 'Il piano gratuito accetta poco testo al minuto: il modello vede il riassunto, non le singole giornate. Non legge le foto.' },
  anthropic: { n: 'Claude', tipo: 'anthropic', report: 240000,
    d: 'A pagamento, a consumo. Legge anche le foto.',
    base: 'https://api.anthropic.com/v1',
    chiavi: 'https://platform.claude.com/settings/keys', dove: 'Claude Console',
    passi: ['Apri la Claude Console e metti del credito.', 'Crea una chiave e copiala.', 'Torna qui e incollala.'],
    ordine: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
    nota: 'Si paga a consumo sul tuo conto Anthropic. Dai alla chiave un limite di spesa.' },
  openai: { n: 'ChatGPT (OpenAI)', tipo: 'openai', report: 200000,
    d: 'A pagamento, a consumo. L’abbonamento a ChatGPT non vale.',
    base: 'https://api.openai.com/v1',
    chiavi: 'https://platform.openai.com/api-keys', dove: 'OpenAI',
    passi: ['Apri la piattaforma OpenAI e metti del credito.', 'Crea una chiave e copiala.', 'Torna qui e incollala.'],
    vale: m => /^gpt-\d/.test(m.id) && !/audio|realtime|image|tts|transcribe|search|codex|instruct|-pro|\d{4}-\d{2}-\d{2}/.test(m.id),
    ordine: [], nota: 'Si paga a consumo sul tuo conto OpenAI. Dai alla chiave un limite di spesa.' },
  altro: { n: 'Un altro servizio', tipo: 'openai', report: 60000, libero: true,
    d: 'Qualunque indirizzo compatibile con OpenAI.', base: '', ordine: [], vale: () => true,
    nota: 'L’indirizzo finisce di solito con /v1. Deve accettare richieste da una pagina web, o il telefono le blocca.' }
};

/* --------------------------------------------------------------- la memoria */
function conLeggi() {
  let c; try { c = JSON.parse(localStorage.getItem(CON_CHIAVE)); } catch { c = null; }
  return c && typeof c === 'object' && c.servizi ? c : { attivo: null, servizi: {} };
}
function conScrivi(c) {
  try { localStorage.setItem(CON_CHIAVE, JSON.stringify(c)); return true; } catch { return false; }
}
/** Il servizio in uso, con la sua chiave: o `null` se non c'e' niente. */
function conAttivo() {
  const c = conLeggi(), id = c.attivo, s = c.servizi[id];
  if (!s || !CONNETTORI[id] || !(s.chiave || CONNETTORI[id].libero)) return null;
  return { ...CONNETTORI[id], ...(s.base ? { base: s.base } : {}), id, chiave: s.chiave || '', scelto: s.modello || null, modelli: s.modelli || [] };
}

/* --------------------------------------------------------------- gli errori
 * Ogni errore dice cosa e' successo e cosa si puo' fare, in italiano: "429"
 * non aiuta nessuno. Il messaggio del servizio resta in `dettaglio`. */
function conErrore(codice, testo, altro = {}) {
  return Object.assign(new Error(testo), { codice, ...altro });
}
function conErroreDa(c, stato, corpo) {
  let o = null; try { o = JSON.parse(corpo); } catch {}
  if (Array.isArray(o)) o = o[0];
  const m = String(o?.error?.message || o?.message || o?.detail || (typeof o?.error === 'string' ? o.error : '') || '').slice(0, 300);
  const tutto = corpo.slice(0, 3000), a = { stato, dettaglio: m };
  if (stato === 401 || /API_KEY_INVALID|invalid.{0,12}api.?key|incorrect api key/i.test(tutto))
    return conErrore('AI_CHIAVE', `${c.n} non riconosce la chiave. Controlla di averla copiata tutta; se l’hai appena creata, aspetta un minuto.`, a);
  if (stato === 402 || /insufficient_quota|credit balance|billing/i.test(tutto) && stato !== 429)
    return conErrore('AI_CREDITO', `Sul conto ${c.n} non c’è credito.`, a);
  if (stato === 429) {
    const giorno = /per.?day|PerDay|daily|\bRPD\b|\bTPD\b|free-models-per-day/i.test(tutto), zero = /limit:\s*0\b/i.test(tutto);
    return conErrore('AI_QUOTA', giorno || zero ? `La quota di oggi di ${c.n} è finita. Riparte domattina.`
      : `Troppe domande in poco tempo per ${c.n}. Riprova fra un minuto.`, { ...a, giorno: giorno || zero });
  }
  if (stato === 403) return conErrore('AI_CHIAVE', `${c.n} non permette questa richiesta con la tua chiave.${m ? ' Dice: ' + m : ''}`, a);
  if (stato === 413 || /context.{0,20}(length|window)|too (long|large|many tokens)|maximum.{0,20}tokens|token count.{0,30}exceed/i.test(tutto))
    return conErrore('AI_LUNGO', 'La conversazione è troppo lunga per questo modello. Comincia una chat nuova.', a);
  if (stato === 404) return conErrore('AI_MODELLO', 'Questo modello non c’è più. Scegline un altro.', a);
  if (stato >= 500) return conErrore('AI_OCCUPATO', `${c.n} in questo momento non risponde. Riprova fra poco.`, a);
  return conErrore('AI_RICHIESTA', `${c.n} ha rifiutato la richiesta.${m ? ' Dice: ' + m : ''}`, a);
}

/* ------------------------------------------------------- i modelli */
const conTesta = c => c.tipo === 'gemini' ? { 'x-goog-api-key': c.chiave }
  : c.tipo === 'anthropic' ? { 'x-api-key': c.chiave, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' }
  : c.chiave ? { authorization: 'Bearer ' + c.chiave } : {};

async function conPrendi(c, via) {
  let r;
  try { r = await fetch(c.base + via, { headers: conTesta(c), referrerPolicy: 'no-referrer' }); }
  catch { throw conErrore('AI_RETE', navigator.onLine === false ? 'Sei senza rete.' : `Non riesco a raggiungere ${c.n}.`); }
  const t = await r.text();
  if (!r.ok) throw conErroreDa(c, r.status, t);
  try { return JSON.parse(t); } catch { throw conErrore('AI_RICHIESTA', `${c.n} ha risposto in un formato che non conosco.`); }
}

/** L'elenco dei modelli che sanno chattare. Serve anche da prova della chiave. */
async function conModelli(c) {
  // l'elenco di OpenRouter e' pubblico: la chiave si prova a parte
  if (c.prova) await conPrendi(c, c.prova);
  if (c.tipo === 'gemini') {
    const o = await conPrendi(c, '/models?pageSize=200');
    return (o.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')
      && /models\/gemini-/.test(m.name) && !/image|tts|live|audio|embed|robotics|computer|transcribe|decision|omni|banana|translate/.test(m.name))
      .map(m => m.name.replace('models/', ''));
  }
  const o = await conPrendi(c, '/models' + (c.tipo === 'anthropic' ? '?limit=100' : ''));
  const L = Array.isArray(o) ? o : o.data || [];
  return L.filter(m => m?.id && (!c.vale || c.vale(m))).sort((a, b) => (b.created || 0) - (a.created || 0)).map(m => m.id);
}

/** I modelli da provare, in ordine: quello scelto, o la lista di casa. */
function conCoda(c) {
  if (c.scelto) return [c.scelto];
  const L = c.modelli, out = [];
  for (const x of c.ordine) {
    const m = typeof x === 'string' ? (!L.length || L.includes(x) ? x : null) : L.find(y => x.test(y));
    if (m && !out.includes(m)) out.push(m);
  }
  return out.length ? out : L.slice(0, 1);
}

/* Chi ha finito la quota si lascia stare fino alla ripartenza: le quote di
   Google ripartono a mezzanotte sul Pacifico, cioe' alle 8 UTC. */
const _conFermi = {};
function conFerma(id, m, giorno) {
  const d = new Date(), poi = new Date(d);
  poi.setUTCHours(8, 0, 0, 0); if (poi <= d) poi.setUTCDate(poi.getUTCDate() + 1);
  _conFermi[id + '|' + m] = giorno ? +poi : +d + 60000;
}

/** Il nome di un modello come si legge: `gemini-3.8-flash` → "Gemini 3.8 Flash". */
const conNome = m => String(m || '').replace(/^.*\//, '').replace(/:free$/, '').replace(/-latest$/, '')
  .replace(/(\d)-(\d)(?!\d)/g, '$1.$2').split('-').map(x => /^(gpt|glm|vl|oss)$/i.test(x) ? x.toUpperCase() : x.charAt(0).toUpperCase() + x.slice(1)).join(' ');

/* ----------------------------------------------------- la richiesta vera */
const conFoto = u => { const m = /^data:([^;,]+);base64,(.+)$/s.exec(u || ''); return m ? { tipo: m[1], dati: m[2] } : null; };

/**
 * Indirizzo e corpo della richiesta per un servizio.
 *
 * `extra` sono i campi facoltativi (quanto pensare, rispondi in JSON): cambiano
 * da un modello all'altro, quindi se la richiesta viene rifiutata si riprova
 * senza. Le temperature non si mandano: i modelli nuovi le rifiutano.
 */
function conCorpo(c, modello, q, extra) {
  const M = q.messaggi.map(m => ({ ...m, foto: conFoto(m.immagine) }));
  if (c.tipo === 'gemini') return { via: `/models/${encodeURIComponent(modello)}:streamGenerateContent?alt=sse`, corpo: {
    systemInstruction: { parts: [{ text: q.sistema }] },
    contents: M.map(m => ({ role: m.io ? 'user' : 'model', parts: [
      ...(m.foto ? [{ inlineData: { mimeType: m.foto.tipo, data: m.foto.dati } }] : []), { text: m.testo }] })),
    ...(extra ? { generationConfig: { thinkingConfig: { thinkingLevel: 'medium' }, ...(q.json ? { responseMimeType: 'application/json' } : {}) } } : {}) } };
  if (c.tipo === 'anthropic') {
    const opus = /^claude-(opus|sonnet)-5-5$/.test(modello);
    return { via: '/messages', testa: extra && opus ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}, corpo: {
      model: modello, max_tokens: 32000, stream: true, system: q.sistema,
      messages: M.map(m => ({ role: m.io ? 'user' : 'assistant', content: [
        ...(m.foto ? [{ type: 'image', source: { type: 'base64', media_type: m.foto.tipo, data: m.foto.dati } }] : []), { type: 'text', text: m.testo }] })),
      // il report e' uguale a ogni domanda: tenuto in cache costa molto meno
      ...(extra ? { cache_control: { type: 'ephemeral' }, output_config: { effort: 'medium' }, ...(opus ? { fallbacks: 'default' } : {}) } : {}) } };
  }
  return { via: '/chat/completions', corpo: { model: modello, stream: true,
    messages: [{ role: 'system', content: q.sistema }, ...M.map(m => ({ role: m.io ? 'user' : 'assistant',
      content: m.foto ? [{ type: 'text', text: m.testo }, { type: 'image_url', image_url: { url: m.immagine } }] : m.testo }))],
    ...(extra && q.json ? { response_format: { type: 'json_object' } } : {}) } };
}

/** Un pezzo della risposta: `t` e' il testo, `fine` il motivo per cui si ferma. */
function conPezzo(tipo, o) {
  if (o?.error) return { errore: o.error };
  if (tipo === 'gemini') {
    const k = o.candidates?.[0];
    return { t: (k?.content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join(''),
      fine: k?.finishReason || (o.promptFeedback?.blockReason ? 'SAFETY' : null) };
  }
  if (tipo === 'anthropic') return { t: o.type === 'content_block_delta' && o.delta?.type === 'text_delta' ? o.delta.text : '',
    fine: o.type === 'message_delta' ? o.delta?.stop_reason : null };
  const d = o.choices?.[0], x = d?.delta?.content ?? d?.message?.content;
  return { t: Array.isArray(x) ? x.filter(p => p.type === 'text').map(p => p.text).join('') : x || '', fine: d?.finish_reason || null };
}

const CON_ATTESA = 150000;   // un modello che ragiona puo' tacere a lungo

/** Una richiesta a un modello. Restituisce `{ testo, tagliata }` o lancia. */
async function conUna(c, modello, q, extra) {
  const { via, corpo, testa } = conCorpo(c, modello, q, extra);
  const ab = new AbortController(), ferma = () => ab.abort();
  let t = setTimeout(ferma, CON_ATTESA), testo = '', fine = null;
  q.segnale?.addEventListener('abort', ferma);
  if (q.segnale?.aborted) ferma();
  const basta = () => { if (q.segnale?.aborted) throw conErrore('AI_FERMATA', 'Fermata.', { testo }); };
  try {
    const r = await fetch(c.base + via, { method: 'POST', signal: ab.signal, referrerPolicy: 'no-referrer',
      headers: { 'content-type': 'application/json', ...conTesta(c), ...testa }, body: JSON.stringify(corpo) });
    if (!r.ok) throw conErroreDa(c, r.status, await r.text());
    const prendi = riga => {
      if (!riga.startsWith('data:')) return;
      const s = riga.slice(5).trim();
      if (!s || s === '[DONE]') return;
      let o; try { o = JSON.parse(s); } catch { return; }
      const p = conPezzo(c.tipo, o);
      if (p.errore) throw conErroreDa(c, +(p.errore.code || p.errore.status) || 503, JSON.stringify({ error: p.errore }));
      if (p.fine) fine = p.fine;
      if (p.t) { testo += p.t; q.su?.(testo, modello); }
    };
    const lett = r.body.getReader(), dec = new TextDecoder();
    for (let resto = ''; ;) {
      const { done, value } = await lett.read();
      clearTimeout(t); t = setTimeout(ferma, CON_ATTESA);
      resto += done ? dec.decode() : dec.decode(value, { stream: true });
      const righe = resto.split(/\r?\n/);
      resto = done ? '' : righe.pop();
      righe.forEach(prendi);
      if (done) break;
    }
  } catch (e) {
    basta();
    if (e.codice) throw Object.assign(e, { testo });
    throw conErrore('AI_RETE', navigator.onLine === false ? 'Sei senza rete.'
      : ab.signal.aborted ? `${c.n} non ha risposto in tempo.` : testo ? 'La connessione si è interrotta a metà risposta.'
      : `Non riesco a raggiungere ${c.n}. Controlla la rete${c.libero ? ' e l’indirizzo' : ''}.`, { testo });
  } finally { clearTimeout(t); q.segnale?.removeEventListener('abort', ferma); }
  basta();
  if (!testo.trim()) throw /SAFETY|PROHIBITED|BLOCK|refusal|content_filter/i.test(fine || '')
    ? conErrore('AI_RIFIUTO', 'Il modello ha scelto di non rispondere a questa domanda.')
    : conErrore('AI_OCCUPATO', 'Il modello ha risposto con niente. Riprova.');
  return { testo, modello, tagliata: /MAX_TOKENS|max_tokens|length/.test(fine || '') };
}

/**
 * Manda la conversazione, e se un modello non puo' rispondere prova il
 * successivo. `q`: `{ sistema, messaggi: [{ io, testo, immagine }], json, su, segnale }`.
 * Torna `{ testo, modello, tagliata, ripiego }`; `ripiego` e' chi avrebbe
 * dovuto rispondere, quando non ha potuto.
 */
async function conManda(q, c = conAttivo()) {
  if (!c) throw conErrore('AI_NON_CONFIGURATA', 'Manca la chiave di un modello.');
  if (navigator.onLine === false) throw conErrore('AI_OFFLINE', 'Serve la rete: l’assistente non funziona offline.');
  const coda = conCoda(c);
  if (!coda.length) throw conErrore('AI_MODELLO', 'Scegli un modello nelle impostazioni dell’assistente.');
  const pronti = coda.filter(m => !(_conFermi[c.id + '|' + m] > Date.now()));
  let ultimo = null;
  for (const m of (pronti.length ? pronti : coda)) {
    let extra = true;
    for (let giro = 0; giro < 2; giro++) {
      try {
        const r = await conUna(c, m, q, extra);
        return { ...r, ripiego: m === coda[0] ? null : coda[0] };
      } catch (e) {
        ultimo = e;
        // a risposta gia' cominciata non si ricomincia da capo con un altro
        if (e.testo || ['AI_FERMATA', 'AI_CHIAVE', 'AI_CREDITO', 'AI_RIFIUTO', 'AI_LUNGO', 'AI_RETE'].includes(e.codice)) throw e;
        if (e.codice === 'AI_QUOTA') { conFerma(c.id, m, e.giorno); break; }
        if (e.codice === 'AI_MODELLO') break;
        if (e.codice === 'AI_OCCUPATO' && !giro) { await new Promise(ok => setTimeout(ok, 1200)); continue; }
        if (e.codice === 'AI_RICHIESTA' && extra) { extra = false; continue; }
        break;
      }
    }
  }
  throw ultimo;
}

/** Da' ad `ai.js` il suo trasporto, o glielo toglie. */
function conAccendi() {
  const c = conAttivo();
  ai.configura(c ? { modello: c.scelto || conCoda(c)[0], trasporto: r => conManda({ sistema: r.sistema, json: true,
    messaggi: [{ io: true, testo: r.utente, immagine: r.immagine }] }).then(x => x.testo) } : {});
  return !!c;
}

/* ============================================================ le schermate */

/** L'assistente, nelle impostazioni: con chi parla, cosa legge. */
function sheetAI() {
  const c = conAttivo(), w = el('div', 'con');
  w.append(el('h2', 'sec', 'Assistente'));
  w.lastChild.style.marginTop = '0';

  const riga = (t, d, st, fn, cls = '') => {
    const b = el('button', 'con-r ' + cls, `<span class="body"><span class="t">${esc(t)}</span>${d ? `<span class="d">${esc(d)}</span>` : ''}</span>`
      + (st ? `<span class="st">${esc(st)}</span>` : '') + '<span class="go">›</span>');
    b.type = 'button'; b.onclick = fn;
    return b;
  };

  if (c) {
    const g = el('div', 'con-g');
    g.append(riga('Servizio', '', c.n, () => sheetCollega(c.id)));
    g.append(riga('Modello', '', c.scelto ? conNome(c.scelto) : 'Automatico', sheetModello));
    w.append(g);
    w.append(el('p', 'hint', c.scelto ? 'Risponde sempre questo.' : `Adesso ${esc(conNome(conCoda(c)[0] || ''))}. Quando ha finito la quota passo al successivo.`));
  } else {
    w.append(el('p', 'muted', 'Scegli un servizio e incolla la tua chiave. Se non sai quale, prendi il primo.'));
  }

  w.append(el('h3', 'con-h', c ? 'Cambia servizio' : 'Servizi'));
  const L = conLeggi().servizi, g2 = el('div', 'con-g');
  for (const [id, x] of Object.entries(CONNETTORI)) {
    if (c?.id === id) continue;
    g2.append(riga(x.n, x.d, x.consigliato ? 'Consigliato' : L[id] ? 'Chiave salvata' : '', () => sheetCollega(id), x.consigliato ? 'cons' : ''));
  }
  w.append(g2);

  w.append(el('h3', 'con-h', 'Cosa legge di te'));
  const scelte = dosScelte(), g3 = el('div', 'con-g');
  for (const [id, t, d] of DOS_PARTI) {
    if (id === 'ciclo' && !cicloAttivo()) continue;
    const r = el('button', 'mod-r' + (scelte[id] ? ' on' : ''), '<span class="mod-sw" aria-hidden="true"><i></i></span>'
      + `<span class="body"><span class="t">${esc(t)}</span><span class="d">${esc(d)}</span></span>`);
    r.type = 'button'; r.setAttribute('role', 'switch'); r.setAttribute('aria-checked', String(scelte[id]));
    r.onclick = () => {
      S.settings.aiDati = { ...dosScelte(), [id]: !dosScelte()[id] }; save(); chatScordaReport();
      r.classList.toggle('on', S.settings.aiDati[id]); r.setAttribute('aria-checked', String(S.settings.aiDati[id]));
    };
    g3.append(r);
  }
  g3.append(riga('Vedi il report', 'Il testo esatto che riceve il modello.', '', () => sheetReport(sheetAI)));
  w.append(g3);
  w.append(el('p', 'hint', 'Non partono mai: foto dei progressi, nome, amici, messaggi e mappe delle uscite.'));

  const ch = el('button', 'btn wide', 'Chiudi');
  ch.style.marginTop = '14px'; ch.onclick = closeSheet;
  w.append(ch);
  sheet(w);
}

/** La chiave di un servizio: dove si prende, e il campo dove incollarla. */
function sheetCollega(id) {
  const c = { ...CONNETTORI[id], id }, L = conLeggi(), gia = L.servizi[id], w = el('div', 'con');
  w.append(el('h2', 'sec', esc(c.n)));
  w.lastChild.style.marginTop = '0';

  if (c.passi) {
    const ol = el('ol', 'con-p');
    for (const p of c.passi) ol.append(el('li', null, esc(p)));
    w.append(ol);
    const a = el('button', 'btn wide', `Apri ${esc(c.dove)}`);
    a.type = 'button'; a.style.marginBottom = '14px';
    a.onclick = () => window.open(c.chiavi, '_blank', 'noopener,noreferrer');
    w.append(a);
  }
  const campo = (lab, ph, v, tipo) => {
    const f = el('div', 'field', `<label>${esc(lab)}</label><input type="${tipo}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${esc(ph)}">`);
    const i = f.querySelector('input'); i.value = v || ''; i.setAttribute('aria-label', lab);
    w.append(f); return i;
  };
  const ib = c.libero ? campo('Indirizzo', 'https://…/v1', gia?.base, 'url') : null;
  const ik = campo(c.libero ? 'Chiave (se serve)' : 'La tua chiave', gia?.chiave ? 'Già salvata: incollane una nuova per cambiarla' : 'Incolla qui', '', 'password');

  const esito = el('p', 'con-e'); esito.setAttribute('role', 'status');
  const ok = el('button', 'ai-btn', gia?.chiave && L.attivo !== id ? 'Usa questo' : 'Collega');
  ok.type = 'button';
  ok.onclick = async () => {
    const chiave = ik.value.replace(/\s+/g, '') || gia?.chiave || '';
    let base = c.base;
    if (c.libero) {
      base = ib.value.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
      if (!/^https:\/\/./.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) { esito.textContent = 'L’indirizzo deve cominciare con https://'; esito.className = 'con-e ko'; return; }
    } else if (!chiave) { esito.textContent = 'Manca la chiave.'; esito.className = 'con-e ko'; return; }
    ok.disabled = true; esito.className = 'con-e'; esito.textContent = 'Provo la chiave…';
    try {
      const modelli = await conModelli({ ...c, base, chiave });
      if (!modelli.length) throw conErrore('AI_MODELLO', 'La chiave va bene, ma non trovo modelli da usare.');
      const n = conLeggi();
      n.servizi[id] = { chiave, modelli: modelli.slice(0, 120), ...(c.libero ? { base } : {}),
        // un modello scelto a mano resta, se esiste ancora
        ...(gia?.modello && modelli.includes(gia.modello) ? { modello: gia.modello } : {}) };
      n.attivo = id;
      if (!conScrivi(n)) throw conErrore('AI_MEMORIA', 'La memoria del telefono è piena: la chiave non si è salvata.');
      conAccendi(); moduli().ai = true; save(); chatScordaReport();
      route(); closeSheet(); toast('Collegato'); assChiudi(); assApri();
    } catch (e) { esito.className = 'con-e ko'; esito.textContent = e.message; ok.disabled = false; }
  };
  w.append(ok, esito);
  w.append(el('p', 'hint', `La chiave resta su questo telefono: non entra nel backup, e va solo a ${esc(c.libero ? 'quell’indirizzo' : c.n)}. `
    + 'Quando scrivi all’assistente parte anche il report dei tuoi dati: cosa c’è dentro lo scegli tu in “Cosa legge di te”.'));
  if (c.nota) w.append(el('p', 'hint', esc(c.nota)));
  w.append(el('p', 'hint', 'Non è un medico: per problemi di salute, farmaci o disturbi alimentari senti un professionista.'));

  if (gia) {
    const via = el('button', 'btn wide', 'Scollega e cancella la chiave');
    via.style.marginTop = '8px';
    via.onclick = () => {
      const n = conLeggi(); delete n.servizi[id];
      if (n.attivo === id) n.attivo = null;
      conScrivi(n); conAccendi(); chatScordaReport(); sheetAI(); toast('Chiave cancellata');
    };
    w.append(via);
  }
  const ind = el('button', 'ai-link', 'Indietro');
  ind.type = 'button'; ind.onclick = sheetAI;
  w.append(ind);
  sheet(w);
}

function sheetModello() {
  const c = conAttivo(); if (!c) return sheetAI();
  const w = el('div', 'con');
  w.append(el('h2', 'sec', 'Modello'));
  w.lastChild.style.marginTop = '0';
  const g = el('div', 'con-g'), auto = conCoda({ ...c, scelto: null });
  const voce = (m, t, d) => {
    const si = (c.scelto || null) === m;
    const b = el('button', 'con-r', `<span class="body"><span class="t">${esc(t)}</span>${d ? `<span class="d">${esc(d)}</span>` : ''}</span><span class="st">${si ? '✓' : ''}</span>`);
    b.type = 'button'; b.setAttribute('aria-pressed', String(si));
    b.onclick = () => {
      const n = conLeggi();
      if (m) n.servizi[c.id].modello = m; else delete n.servizi[c.id].modello;
      conScrivi(n); conAccendi(); sheetAI();
    };
    g.append(b);
  };
  voce(null, 'Automatico', auto.length > 1 ? `${conNome(auto[0])}, e gli altri quando finisce la quota.` : conNome(auto[0] || ''));
  for (const m of [...new Set([...auto, ...c.modelli])].slice(0, 40)) voce(m, conNome(m), m);
  w.append(g);
  if (c.id === 'gemini') w.append(el('p', 'hint', 'Pro, Neon e Carbon funzionano solo con un conto a pagamento.'));
  const ind = el('button', 'ai-link', 'Indietro');
  ind.type = 'button'; ind.onclick = sheetAI;
  w.append(ind);
  sheet(w);
}

conAccendi();
