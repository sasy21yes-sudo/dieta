-- Il database della community (Cloudflare D1, cioe' SQLite).
-- Qui non c'e' nessuna colonna per peso, misure, calorie o diario: quei dati
-- non escono dal telefono, e il modo piu' sicuro e' non avere dove metterli.
CREATE TABLE IF NOT EXISTS utenti (
  id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, nome TEXT NOT NULL,
  chiave TEXT NOT NULL UNIQUE,              -- SHA-256 della chiave, mai la chiave
  tutti TEXT NOT NULL DEFAULT '{}',         -- cio' che vede chiunque
  amici TEXT NOT NULL DEFAULT '{}',         -- cio' che vedono solo gli amici
  trovabile INTEGER NOT NULL DEFAULT 0, creato INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS amicizie (
  da TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  a TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  ok INTEGER NOT NULL DEFAULT 0, quando INTEGER NOT NULL, PRIMARY KEY (da, a));
CREATE INDEX IF NOT EXISTS amicizie_a ON amicizie(a);
CREATE TABLE IF NOT EXISTS blocchi (
  da TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  a TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE, PRIMARY KEY (da, a));
CREATE TABLE IF NOT EXISTS post (
  id TEXT PRIMARY KEY, autore TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  locale TEXT NOT NULL,                     -- l'id sul telefono: un invio ripetuto non duplica
  tipo TEXT NOT NULL, testo TEXT NOT NULL DEFAULT '', dati TEXT NOT NULL DEFAULT '{}',
  chi TEXT NOT NULL CHECK (chi IN ('amici', 'tutti')), quando INTEGER NOT NULL,
  UNIQUE (autore, locale));
CREATE INDEX IF NOT EXISTS post_quando ON post(autore, quando);
CREATE TABLE IF NOT EXISTS piace (
  post TEXT NOT NULL REFERENCES post(id) ON DELETE CASCADE,
  utente TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE, PRIMARY KEY (post, utente));
CREATE TABLE IF NOT EXISTS commenti (
  id TEXT PRIMARY KEY, post TEXT NOT NULL REFERENCES post(id) ON DELETE CASCADE,
  autore TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  testo TEXT NOT NULL, quando INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS commenti_post ON commenti(post);
CREATE TABLE IF NOT EXISTS invii (
  id TEXT PRIMARY KEY, da TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  a TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  titolo TEXT NOT NULL, contenuto TEXT NOT NULL, quando INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS invii_a ON invii(a);
CREATE TABLE IF NOT EXISTS avvisi (
  id TEXT PRIMARY KEY, a TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  da TEXT NOT NULL REFERENCES utenti(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL, post TEXT REFERENCES post(id) ON DELETE CASCADE,
  quando INTEGER NOT NULL, letto INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS avvisi_a ON avvisi(a, quando);
CREATE TABLE IF NOT EXISTS segnalazioni (
  id TEXT PRIMARY KEY, da TEXT NOT NULL, cosa TEXT NOT NULL, rif TEXT NOT NULL,
  autore TEXT, copia TEXT, motivo TEXT NOT NULL, quando INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS freni (chiave TEXT PRIMARY KEY, n INTEGER NOT NULL, fino INTEGER NOT NULL);
