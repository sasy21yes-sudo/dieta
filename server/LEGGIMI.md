# Il server della community

Un Cloudflare Worker con un database D1. Serve a ricerca amici, feed degli
altri, mi piace, commenti, avvisi e invio di schede fra amici. Finche' non e'
acceso l'app funziona lo stesso: `RETE_URL` in `rete.js` e' vuoto.

## Provarlo in locale

    node --no-warnings server/prova.mjs          i controlli
    node --no-warnings server/prova.mjs serve    un server di prova su :8787

Poi, nella console dell'app aperta da `localhost`:

    localStorage.setItem('dieta.rete', 'http://localhost:8787')

## Accenderlo davvero

Da dentro `server/`, con un account Cloudflare:

1. `npx wrangler login`
2. `npx wrangler d1 create breek`, e l'`database_id` che stampa va in `wrangler.toml`
3. `npx wrangler d1 execute breek --remote --file=schema.sql`
4. `npx wrangler deploy`, che stampa l'indirizzo
5. l'indirizzo va in `RETE_URL` (`rete.js`), poi si alza `V` in `sw.js` e si pubblica

Se l'app cambia indirizzo, va aggiornato `ORIGINI` in `wrangler.toml`.

## Prima di aprirlo ad altri

- Un'informativa privacy e dei termini, con il nome di chi ne risponde. Non ci
  sono ancora, e l'app non li finge.
- Qualcuno che legga le segnalazioni. Non c'e' una schermata, si leggono cosi':
  `npx wrangler d1 execute breek --remote --command "SELECT * FROM segnalazioni ORDER BY quando DESC"`
- Un account perso non si recupera: la chiave sta sul telefono e nel backup.
