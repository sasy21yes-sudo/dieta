/* Cache offline: l'app deve funzionare anche in cucina senza rete. */
const V = 'dieta-v144';
const ASSETS = ['./', './index.html', './style.css', './app.js',
                './viz.css', './charts.js', './piano.js', './prodotti.js', './foto.js', './camera.js', './allinea.js', './palestra.js',
                './hyrox.js', './sfide.js', './giorno.js', './anim.js', './icone.js', './logo.js', './timer.js', './seduta.js', './bilanciere.js', './carico.js', './cardio.js', './traccia.js', './mappa.js', './uscita.js', './peso.js', './cerca.js', './spesa.js', './salute.js', './scambio.js', './copie.js', './pdf.js', './statistiche.js', './confronto.js', './mese.js', './spunti.js', './micro.js', './rango.js', './profilo.js', './rete.js', './demo.js', './sociale.js', './amici.js', './calcoli.js', './ai.js', './collega.js', './dossier.js', './chat.js', './assistente.js', './revisione.js', './previsioni.js', './obiettivo.js', './leve.js', './target.js', './data/fisici.json', './data/micro.json', './data/sfide.json', './data/palestra.json', './data/corpo.json', './data/hyrox.json',
                './data/dieta.json', './manifest.json',
                './icons/busto.svg', './icons/busto-180.png', './icons/busto-192.png',
                './icons/busto-512.png', './icons/busto-maskable-512.png'];

self.addEventListener('install', e => {
  // cache.addAll e' atomico: un solo 404 farebbe fallire l'installazione
  // intera e l'app resterebbe senza offline, senza dirlo a nessuno.
  // Meglio mettere in cache quello che c'e' e sopravvivere al resto.
  // `reload`: dal server, non dalla cache HTTP del telefono. GitHub Pages
  // manda max-age=600, e senza questo una versione nuova poteva installarsi
  // piena dei file della vecchia scaricati nei dieci minuti prima.
  e.waitUntil(caches.open(V)
    .then(c => Promise.all(ASSETS.map(a =>
      c.add(new Request(a, { cache: 'reload' })).catch(() => null))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks =>
    Promise.all(ks.filter(k => k !== V && k !== 'dieta-mappe').map(k => caches.delete(k)))
  ).then(() => self.clients.claim()));
});

/*
 * Rete-prima su tutto, cache come rete di sicurezza.
 *
 * Prima il guscio era cache-prima: piu' veloce all'avvio, ma qualsiasi
 * versione nuova di app.js restava invisibile finche' non cambiava V. Si
 * finisce a guardare una copia vecchia dell'app credendo che le modifiche
 * non abbiano funzionato — ed e' esattamente quello che e' successo.
 * L'app pesa ~100 KB: il costo di ricontrollare la rete e' trascurabile,
 * il costo di mostrare codice vecchio no.
 *
 * E "rete" vuol dire il server: `no-cache` chiede sempre se il file e'
 * cambiato (con l'ETag, quindi un 304 da pochi byte quando non lo e').
 * Senza, `fetch()` passava dalla cache HTTP del telefono, e per i dieci
 * minuti di max-age di GitHub Pages l'app nuova girava coi file vecchi.
 */
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  // richieste verso altri domini (i font): lasciale gestire al browser
  if (new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(r, { cache: 'no-cache' }).then(res => {
      if (res && res.ok) {
        const cp = res.clone();
        caches.open(V).then(c => c.put(r, cp)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(r).then(hit =>
      hit || (r.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
  );
});
