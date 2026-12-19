# Breek — PWA per il piano di ricomposizione

Fino a dicembre 2026 si chiamava **Dieta**, e dentro resta cosi': chiavi
`dieta.v1:*` e `dieta.profili`, database `dieta-foto` e `dieta-copie`, formati
`dieta-foto/1` e `dieta-scambio/1`, cache `dieta-vN`, indirizzo `/dieta/`.
**Non rinominarli**: si perderebbero dati, backup e installazioni.

App web installabile su iPhone da Safari ("Aggiungi alla schermata Home"), senza
App Store. **Nessun build step, nessuna dipendenza**: vanilla JS, un service
worker, GitHub Pages da `main`. Il solo server e' quello della community
(`server/`), ed e' facoltativo: **l'app deve funzionare tutta anche senza**.

Questo file contiene **regole e vincoli**. Il perché di ogni scelta — con il
difetto che l'ha fatta nascere e le misure fatte — sta in
[docs/STORIA.md](docs/STORIA.md), cercabile per titolo di sezione. Prima di
cambiare un comportamento che sembra strano, cercalo lì: quasi sempre è voluto.

L'interfaccia è in italiano e segue le Apple Human Interface Guidelines
(gerarchia chiara, liste raggruppate, anelli come Fitness, niente decorazione
che non porti un dato).

---

## Lavorare qui

- Sviluppo: `py -m http.server 8000` (su Windows `python3` è l'alias dello
  Store). `localhost` è contesto sicuro: il service worker parte senza HTTPS.
- **Test**: apri `/test.html` (anche in produzione: usa una memoria finta, non
  tocca i dati veri). Il titolo dice `OK n/n` o `FALLITI`. Headless:
  `chrome --headless=new --virtual-time-budget=25000 --dump-dom http://localhost:8000/test.html`.
  Quando correggi un difetto in un motore, aggiungi lì il caso che lo prende,
  e controlla che fallisca col codice vecchio.
- **Ogni commit che tocca file serviti alzi `V` in `sw.js`** (`dieta-v120` →
  `dieta-v121`). La versione che l'app mostra è il nome della cache: se `sw.js`
  non cambia, il telefono non si aggiorna. Un commit di sola documentazione
  non ne ha bisogno.
- Un file JS nuovo va in `index.html` (prima di `app.js`) **e** in `ASSETS` di
  `sw.js`. `test.html` legge gli script da `index.html` da solo.
- Prova sempre anche il **piano vuoto** ("comincio da zero"): lì `D.pasti` e
  `D.alimenti` sono vuoti. `esc(null)` stampa "null".
- Headless non scende sotto 500 px di larghezza: per vedere i 375 px di un
  iPhone metti l'app in un iframe largo 375. IndexedDB non risponde sotto
  `--virtual-time-budget`.
- Tutti i file condividono lo scope globale: **mai due `const`/`function` con
  lo stesso nome al livello superiore** — l'app resta bianca senza errori.

## Struttura

```
index.html   guscio: topbar, <main>, tab bar (5 voci), sheet modale
style.css    design system (token CSS, tema chiaro/scuro automatico)
viz.css      tavolozza dei grafici + componenti
app.js       stato, router, viste principali, motori. Caricato PER ULTIMO
mese.js      il giudizio sul mese, gli anelli della settimana
spunti.js    "Oggi, per il tuo obiettivo": cosa fare oggi, con un tocco
logo.js      testa in tre strati, alfabeto del nome, firma su cio' che esce
anim.js      animazioni (prima di charts.js)    icone.js  icone ricopiate dentro
charts.js    grafici SVG + Andamento            revisione.js  revisione per periodo
obiettivo.js obiettivo e fisico di riferimento  target.js     target ricalibrato
previsioni.js proiezioni a 28 giorni            leve.js       leve dei macro nel piano
giorno.js    strati del diario per giorno       piano.js      profili + editor del piano
palestra.js  registro, mappa, forma-fatica      seduta.js     seduta guidata, resoconto
bilanciere.js video del bilanciere: segue il disco, conta le ripetizioni,
             velocita' e traiettoria (motore + schermata)
carico.js    scarico e acciacchi                cardio.js     cardio e sport a mano
traccia.js   motore del GPS: filtro, soste, chilometri, salita, GPX (solo conti)
uscita.js    uscita dal vivo, scheda di una sessione, cartolina
mappa.js     mappe: tile vettoriali lette e disegnate qui
peso.js      pesate anomale, ciclo              spesa.js      spesa e dispensa
prodotti.js  prodotti, codici a barre, OFF      foto.js / camera.js  foto e fotocamera
allinea.js   riallineare uno scatto: sposta, scala, ruota, specchia
scambio.js   import/export di pezzi di piano    copie.js      copie del backup in IndexedDB
pdf.js       generatore PDF a mano              statistiche.js conti del resoconto
ai.js        compone e valida le domande all'AI assistente.js nuvoletta, pannello, foto, settimana
collega.js   i connettori: chiave, modelli, riserve, errori, fogli delle impostazioni
dossier.js   il report completo per la chat    chat.js       conversazione, proposte, annulla
micro.js     micronutrienti: conto, copertura, etichette (data/micro.json)
profilo.js   chi sei: foto nella cornice del rango, scala, badge
rango.js     punti, rango e classifica delle proprie settimane
calcoli.js   i conti che nascono dalla composizione, in Corpo
rete.js      la linea col server: `RETE_URL` vuoto = community spenta
demo.js      la demo della community: server e persone finti, in memoria
sociale.js   privacy, post, feed, mi piace, commenti, immagine da condividere
amici.js     profilo pubblico, Instagram, amici, invio di schede e piani
server/      Worker + D1, schema, controlli (`node server/prova.mjs`), LEGGIMI
sfide.js / timer.js / salute.js / cerca.js / confronto.js
data/        dieta.json (dominio), palestra.json, sfide.json, corpo.json, fisici.json, micro.json
test.html / test.js   controlli fissi
```

## Vincoli iOS (non aggirabili)

- **Niente notifiche locali programmate** né esecuzione in background: i
  promemoria sono un file `.ics` con `VALARM`. Il push vero richiederebbe un
  server (Cloudflare Worker + VAPID): è un'aggiunta, non c'è.
- **GPS solo a schermo acceso** (Wake Lock), e lo si dice prima di partire. Chi ha
  un orologio importa il suo GPX o TCX (`trDaFile()`).
- **Nessuna API web legge HealthKit**: passi e sonno arrivano da un Comando iOS
  che apre `#/importa?passi=…`.
- I dati possono sparire (svuotare Safari, reinstallare, memoria piena): il
  backup JSON è parte del contratto, e `copie.js` ne tiene copie in IndexedDB.
  Le foto sono in IndexedDB e hanno un export a parte.
- `window.print()` non è affidabile in una PWA: il PDF si genera (`pdf.js`).
- `touch-action: manipulation`, mai `user-scalable=no`.

## Il modello dei dati

- `data/dieta.json` è **un esempio con i dati di una persona reale**, non il
  default. Il primo avvio chiede "vuoto" o "esempio" (`S.settings.pianoBase`).
  Non va mai modificato dal codice: lo strato dell'utente sta in `S.piano`, e
  `fondiPiano()` produce `D`. Va richiamata dopo ogni modifica al piano.
- I valori nutrizionali stanno nel file di dominio, mai nel codice. `fonte`:
  `verificato` (etichetta), `tabella`, `stima` — e la UI dice "stimato".
  Open Food Facts, codici a barre via OFF e alimenti generati da un modello
  nascono `stima`.
- Uno scatto riallineato (`allinea.js`) tiene `orig` e `reg`; `blob` e' il
  risultato gia' disegnato, ed e' quello che tutti mostrano. Ogni modifica
  riparte da `orig`, mai da `blob`. `alliMatrice()` e' l'unico conto, per
  l'anteprima e per il file. Backup e import delle foto portano tutti e tre.
- Un profilo = una chiave `dieta.v1:<id>`; cambiare profilo ricarica la pagina.
- **Moduli** (`S.settings.moduli`: piano, hyrox, ai): spegnere nasconde, non
  cancella. I backup vecchi passano da `modulliDaStato()`.
- **Il piano è un modello, il diario è un fatto.** Di una giornata passata si
  congelano tre cose: la ricetta alla spunta (`fatti`), il target (`target`) e
  la struttura dei pasti (`slots`) quando il giorno smette di essere oggi.
  Oggi non si congela. Campi che non sono contenuto vanno in `GIORNO_META`.
- **La chiave del diario è il pasto** (`chiaveP()`), non la ricetta: due pasti
  con la stessa ricetta sono due pasti.
- Strati del giorno: porzioni, `swap` (indicizzato sull'ingrediente del
  piano), `aggiunti` (con id stabile), `pastoSwap`. Il fuori piano è `extra`.
- Codici sintetici risolti da `pasto()`: `ali:<qta>:<nome>`, `ric:<id>:<pesi>`,
  `piu:<a>+<b>`. Mai leggere `D.pasti[code]` per uno slot. Macro di una
  ricetta da `macroRicetta()` (`macro: null` vuol dire "ricalcola").
- Un alimento può avere `pezzo` (grammi di una confezione o di un pezzo che
  non si divide: planted 150, tempeh 75). Chi propone quantità — "Aggiusta i
  macro", l'assistente e il suo controllo — usa solo multipli interi.
- Una spunta tolta si **cancella**, non diventa `false`. I pasti spuntati si
  contano sui valori, i giorni registrati con `giornoPieno()`/`loggedDays()`.
- Navigazione solo con `apri(hash)`. `#/dati`, `#/analisi`, `#/revisione`,
  `#/mese` restano indirizzi validi verso le viste di Andamento.

## I motori, e quello che non devono fare

- **La pagella delle previsioni** (`ledgerRecord()`) registra la previsione che
  la carta mostra (ritmo misurato o introito reale), non quella del piano; il
  suo grafico e' `chartErrori()`, divergente attorno allo zero — `chartBars`
  parte da zero e non regge valori negativi.
- **Il video del bilanciere** (`bilanciere.js`): segue il **disco** toccato
  dall'utente, non il corpo, quindi non giudica mai tecnica ne' profondita'. La
  scala viene dal diametro del disco (`S.settings.discoCm`, 45). Il tempo e'
  quello del fotogramma (`mediaTime`/`captureTime`), mai l'orologio del codice.
  Un vuoto oltre 0,3 s rende la ripetizione `dubbia`: si conta, ma senza
  velocita'. Il calo di velocita' non si traduce in RIR. Si salva solo il
  riassunto, dentro la serie (`serie.bar`); il video mai. Il cerchio a schermo
  e' `bilMostra()` (`mx`, `my`), i conti usano `x`, `y`: mai misurare sul
  segno lisciato. Il riquadro del video esportato (`bilRiquadro()`) scrive
  i numeri dell'analisi gia' fatta (`bilDati()`), non ne rifa' una sua.
- **Il peso** si legge sulla tendenza (`trendW`, pesate anomale escluse con
  mediana e MAD), mai sulla pesata del giorno. Il dispendio è un filtro di
  Kalman sul bilancio introito/peso.
- **Prima quello che succede, poi quello che succederebbe**: titoli e
  proiezioni partono dal ritmo misurato (`ritmoPeso()`, retta sulle pesate di
  28 giorni) o dall'introito reale; il piano è il confronto, non il titolo.
- **Gli spunti** (`spuntiOggi()`): al massimo tre, nati dai numeri di oggi,
  ognuno con un'azione da un tocco. Le proteine mancanti si contano al netto
  dei pasti che restano (`previstoRestante()`). Niente frasi generiche: se non
  c'e' niente da dire, una riga lo dice.
- **Vita e carichi nel mese** (`statoCorpo()`): la bilancia da sola non
  distingue una ricomposizione da un mese buttato. Con obiettivo "ricomporsi"
  "in linea" vuol dire vita che scende o carichi che salgono, mai solo peso
  fermo; un carico in calo si dice anche a chi dimagrisce al ritmo giusto.
- **Un cambio si racconta solo se esce dal suo errore** (`sicuro`, `chiaro`,
  `stato: null`), e **mai fra due strumenti diversi**: bioimpedenza con
  bioimpedenza, metro con metro. Nel tempo la formula si sposta sul livello
  della bioimpedenza con `scartoBia()`.
- **Il mese** (`giudizioMese()`): ritmo vero contro ritmo dell'obiettivo, con
  fasce larghe; se l'incertezza è più grande della fascia dice "non ancora
  chiaro". Una cosa sola da fare, in quest'ordine: dati, piano seguito, piano
  da cambiare. Mai applicata da sola.
- **Calorie bruciate: mai sommate al target** né sottratte dall'introito (sono
  già nel dispendio). Si mostrano con scritto che non si sommano.
- **Attività**: minuti equivalenti contro i 150 dell'OMS, un minuto intenso
  (MET ≥ 6) vale due; la forza conta a parte, in giorni (≥ 2).
- **Niente date di arrivo né conti alla rovescia.** Un intervallo che si
  ricalcola (`tempoAlTarget()`) sì, e si rifiuta quando il ritmo non è
  distinguibile da zero. Sotto 0,05 kg/settimana "il peso sta fermo".
- **Non giudicare solo in relativo al target**, che decide l'utente: il
  pavimento calorico è `max(BMR × 1,1, dispendio × 0,75)`, giorno per giorno,
  e chi ha un medico lo trasforma in nota, non lo zittisce. Senza target non si
  giudica niente.
- Proteine ancorate al peso, mai scalate con le calorie. Ritmi in % del peso.
- **Palestra**: e1RM con Epley + RIR; Banister per muscolo, mostrato come
  fatica **rispetto al proprio solito** (mai soglie fisse, mai la prontezza in
  evidenza); finestra `settimanaGym()` (arriva a oggi), non `windowDays()`.
  Stripping: `serieEquivalenti()`/`tonnellaggioSerie()`/`ripetizioniSerie()`,
  mai ricopiare il conto. Scarico: **tre segnali indipendenti, ne servono due**.
- **Schede archiviate** (`archiviata`): chi fa scegliere una scheda legge
  `schedeVive()`; `schede()` e `scheda(id)` le trovano ancora, perche' lo
  storico ne ha bisogno. Archiviare toglie anche da programma e calendario.
- **Le uscite** (`traccia.js`): la distanza e' una sola funzione, `trElabora()`, per
  il vivo, il salvataggio e i file; una modifica si prova su corse finte di cui si
  sa la distanza (`casiUscite()`). `durata_s` e' il tempo in movimento, `totale_s`
  ha dentro le soste. Un buco del GPS conta in linea d'aria, si dichiara
  (`buchi_s`) e si tratteggia; un tratto col buco non fa un record. I punti stanno
  compressi in `tr`: si leggono con `cardioPunti()`, mai da `punti` (solo le
  sessioni vecchie). L'uscita in corso si scrive a pezzi in `dieta.traccia.*`.
- **Le mappe** (`mappa.js`) partono solo dopo un si' (`mapSi()`), perche' il server
  delle tile vede la zona. `MAP_FIRMA` sta su ogni mappa e ogni immagine con una
  mappa: la licenza lo chiede. La cache e' `dieta-mappe`, fuori da quella del SW.
- `allenatoIl(k)` è l'unica regola per "mi sono allenato"; `cardioDi()` è
  l'unico registro di cardio e sport.
- Le costanti di letteratura (Banister, OMS, pavimento dei grassi 0,6 g/kg,
  soglie FFMI, fasce NICE/ACE, MET) **non sono misure sull'utente**, e la UI lo
  dice.
- Composizione: formula della Marina (femminile con i fianchi) o bioimpedenza
  recente (≤ 30 giorni, se ne prende la percentuale). Collo fuori 32–48 cm: non
  si calcola. Un cambio di composizione esiste solo con una misura **nuova**.
- Medie: arrivano a oggi nei grafici; i periodi "chiusi" (revisione, analisi)
  si fermano a ieri; nel mese gli ingressi si fermano a ieri, il peso no.
- **Micronutrienti** (`microPeriodo()`): accanto a ogni somma viaggia la quota
  di calorie di cui il dato esiste. "Sotto" si dice solo se la copertura e'
  almeno l'80% e il buco non basterebbe a colmarlo; altrimenti "dati
  parziali". Gli integratori **non si sommano** al cibo: si dice quante volte
  li hai presi. Un alimento trova la tabella solo per nome equivalente
  (`microChiave()`), mai perche' un nome contiene l'altro ("latte di cocco"
  non e' latte); il resto lo collega l'utente (`S.piano.micro`). B12 dei
  prodotti vegetali e selenio dei cereali restano fuori dalla tabella di
  proposito (valori americani). Stare sotto il riferimento non e' una carenza.
- **Il rango** (`rangoAttuale()`): punti presi su punti possibili negli ultimi
  28 giorni chiusi, non un totale che sale e basta. Le regole sono
  **uniche e non si regolano**: un giorno di piano vale 10, un allenamento 20,
  le sedute vengono dal programma. Una settimana chiusa sotto la meta' dei punti
  possibili **toglie** quanto manca alla meta' (`rangoPersi()`); non toglie
  niente se dentro c'e' una pausa o un acciacco di livello 2 o 3, se e' in
  corso, o se e' la prima cominciata a meta'. Non deve mai premiare il
  mangiare meno, l'allenarsi oltre le sedute della settimana o il non
  fermarsi quando si e' malati: il giorno pieno e' quello vicino al target, il
  tetto e' per settimana, i giorni in pausa escono dal conto.
- **La scala** e' degli atleti greci (Efebo, Palestrita, Atleta, Pentatleta,
  Pancraziaste, Olimpionico, Eroe); il gladiatore e' romano e non c'e'. La
  cornice (`corniceSVG()`) segue il rango di adesso e quindi puo' scendere; i
  **badge** (i traguardi di `sfide.json`) **non si perdono**: la data sta in
  `S.badge.presi`, i tre in mostra in `S.badge.vetrina`. Terracotta, bronzo,
  marmo e oro (`--mat-*`) si usano solo li'.
- La foto del profilo sta in IndexedDB (`tipo: 'profilo'`, una per profilo):
  chi conta gli scatti usa `fotoProgressi()`, mai `fotoTutte()`.
- `bmrMagra()` (Katch-McArdle) si mostra e basta: target e pavimento partono
  sempre da `bmrDi()`.
- Periodo di Andamento scritto solo da `periodoAndamento()`.

## La community

- **La privacy parte da "Solo io" su tutto** (`SOC().privacy`), e quello che e'
  solo tuo **non viene spedito**: `socPezzi()` e' l'unico punto che decide cosa
  parte del profilo.
- **Mai condivisi, e senza interruttore**: peso, misure, foto dei progressi,
  calorie e diario, sonno, ciclo, dolori. I chili sollevati e il percorso
  partono solo se lo si sceglie. Del GPS si sceglie: niente (di partenza), la
  forma (`socForma()`, 0–1000) o la mappa (`socLinea()`, coordinate vere). **I
  primi e gli ultimi 200 m non partono mai** (`uscTaglia()`).
- **Niente si pubblica da solo**: `socProposte()` propone, l'utente condivide.
- Le regole di chi vede cosa stanno **nel server**, che l'app si puo' aggirare;
  un campo nuovo in un post va aggiunto a `datiPost()` o `pezzo()` in
  `worker.mjs`, altrimenti viene scartato. Ogni regola nuova ha il suo caso in
  `server/prova.mjs`.
- Testi scritti da altri: sempre `esc()` o `textContent`. Schede e piani
  ricevuti passano da `retePulisci()` e poi da `sheetCaricaScambio()`, che
  mostra cosa c'e' dentro prima di toccare il piano.
- L'account e' una chiave casuale in `S.sociale.conto` (finisce nel backup):
  niente email ne' password. Bloccare, segnalare, scaricare i propri dati ed
  eliminare l'account restano sempre raggiungibili.
- A community spenta non si mostrano comandi che non possono funzionare.
- **La demo** (`demo.js`) risponde alle stesse vie di `worker.mjs` con le stesse
  forme: una via nuova si aggiunge in tutti e due. Vive in `_demo`, mai in `S`;
  chi legge lo stato sociale passa da `SOC()`, mai da `S.sociale`. Si vede
  sempre che e' una demo (`demoRiga()`), e una scheda ricevuta li' non entra nel
  piano.

## Interfaccia

**Il design segue le Human Interface Guidelines di Apple**, lette dalla fonte
(`developer.apple.com/tutorials/data/design/human-interface-guidelines/<pagina>.json`,
lo stesso JSON che usa il sito: le pagine HTML si caricano in JavaScript).
Le regole che ne escono, e che valgono per ogni carta nuova:

- **Un font solo, quello di sistema** (SF Pro su iPhone): `--sans`, `--serif`
  e `--mono` puntano tutti a lui, e le cifre sono tabulari ovunque. La
  gerarchia si fa con dimensione e peso, non con un'altra famiglia. Testo
  normale 15–17 px, minimo 11.
- **Superfici di iOS**: la pagina e' `--bg` (systemGroupedBackground, grigio;
  nero al buio), le carte sono `--paper` senza bordo, dentro una carta i
  riempimenti sono `--wash`. Dentro un foglio le carte prendono `--wash`.
- **Comandi di iOS**: bottone secondario = riempimento grigio col testo nel
  colore dell'app, primario = pieno; segmented control = binario grigio con la
  voce scelta in bianco (da sei voci in su diventa pastiglie che vanno a capo);
  campi senza bordo; barre traslucide con lo sfocato.
- **Le sezioni sono liste raggruppate** (come Impostazioni): icona nel
  quadratino colorato a sinistra, titolo, stato, freccia, separatore rientrato.
- **Colore con parsimonia**, e mai lo stesso colore per due significati.

**Segnali di design generato da non usare** (catalogo di impeccable.style e
simili): strisce colorate sul lato delle carte, etichette sopra il titolo,
icona sopra il titolo in riquadri a griglia, titoli serif con numeri
monospazio, maiuscoletto spaziato, bordo sottile insieme all'ombra, carte
dentro carte, gradienti viola, testo che spiega la scelta di progetto al
lettore. Lo stato si dice con un'icona, una parola o un punto colorato.

**Un numero alla volta.** Il passo "Quanto mangiare" mostra il target com'e'
(`cardIlTuoTarget()`), una riga che lo confronta con l'obiettivo e una sola
proposta (`pianoCalorico()`, che parte dal dispendio misurato); i campi stanno
in un foglio. Non aggiungere un secondo motore di proposte accanto: la carta
ricalibrata dalla matrice e' stata tolta perche' contraddiceva l'obiettivo.

**Le animazioni muovono il dato, non la cornice.** La bottiglia: si sposta
l'acqua dentro la sagoma ferma, e dopo un bicchiere parte dal livello di prima
(`_acquaPrima`). Scalare un gruppo che porta un `clip-path` scala anche il
ritaglio.

**Niente doppioni.** Prima di aggiungere una carta, cerca se la stessa cosa e'
gia' detta altrove: il ritmo del peso sta in un posto (la previsione in
Corpo), il giudizio in un altro (Il mese), e una carta che riassume quello che
c'e' gia' due dita sotto si toglie.

- Prima la risposta in italiano, poi i numeri che la reggono, poi "come fa a
  saperlo" chiuso in fondo. Una riga che dice cosa fa, non perché esiste.
- Avvisi in una riga con l'azione come bottone di testo, cursori per le scale,
  date scritte per esteso (`dataEstesa()`), giorni con la sola iniziale
  maiuscola (`capIniziale()`).
- La barra ha **cinque voci al massimo** (HIG): Oggi, Feed, Corpo, Gym,
  Andamento. Il Diario e' la seconda vista di Oggi (`segGiorno()`), e le
  schermate figlie tengono accesa la loro voce con `VOCE`.
- Oggi: il conto del giorno subito sotto il giorno, poi gli avvisi e gli
  spunti; la sfida in fondo. Andamento ha tre viste: Il mese (con sotto "Da
  tenere d'occhio", i micronutrienti e la costanza col rango), Grafici, Revisione. La Sintesi non c'e'
  piu', e `#/analisi` porta al mese.
- Prima di dare un nome a una classe cercalo: `.cal` era della costanza,
  `.sp-` e' della spesa (gli spunti usano `spu-`).
- **Una sola unità per tabella.** Composizione in kg o in percentuale, a
  scelta (`S.settings.compUnita`): vale per tutta la carta, e il titolo dice
  la grassa nell'altra unità; misure con "Mese" e "Al rif." e la freccia del verso.
- Colori: verde = in linea, **ambra = fuori target**, oro = allenamento extra,
  grigio = nessun dato (mai "sotto target"), viola = l'assistente AI. Nuove
  tinte passano dal validatore della skill dataviz.
- Grafici: SVG a mano, un asse solo, ≤ 3 categorici, legenda sempre, lettura
  al tocco, `niceTicks()`, etichette che non si sovrappongono
  (`etichetteSerie()`). Un grafico senza dati lo dice.
- Animazioni: rispettano `prefers-reduced-motion`, solo opacity/transform/
  stroke-dashoffset, una volta all'ingresso. **Lo stato finale è già disegnato
  prima dell'animazione.** L'unica animazione perpetua è la fiamma.
- Tabelle `.cmp`: colonne fisse `1fr 58px 58px 64px`, intestazioni corte.
- Un `<button>` mai dentro un altro `<button>`; un elemento diventato bottone
  ha bisogno del reset di stile. Campi ora: `type="time"` con `oraValida()`.
- Un filtro che scrive non passa da `route()` (chiude la tastiera). Lo scroll
  non si tocca mentre l'utente scrive.
- **Il logo e la firma** (`logo.js`): logo e nome (`LOGO_NOME`) in basso a
  destra su ogni schermata con la fotocamera (`logoMarchio()`), su ogni
  immagine o video che esce (`logoFirma()`, `logoFirmaFoto()`) e su ogni pagina
  di PDF (`doc.firma`, la mette gia' `doc.chiudi`). **Mai dentro le foto
  salvate**: si riallineano e si confrontano, e la firma ruoterebbe con loro.
  Sul chiaro va nella tessera scura (`tessera: true`). I tracciati usano solo
  `M C Z` (le lettere `M L Z`), perche' li legge anche il PDF. Testa e lettere
  nascono in `docs/logo/`: si cambiano li' e si rifanno con `py fai.py`, mai a
  mano in `logo.js`. Se cambia il disegno dell'icona cambia anche il nome dei
  file in `icons/`, o iOS ridà la vecchia. Le lettere del marchio
  (`logoScritta()`) servono **solo al nome**: il resto dell'app e' `--sans`.
- **Un file si sceglie con `scegliFile()`**, e senza nessun `await` prima: iOS
  apre la galleria solo dentro il tocco, e altrimenti non succede niente.
- Icone ricopiate da Feather/Lucide/Tabler (stessa griglia 24×24), mai da CDN.
- Toccare una riga la **apre**, non la cancella. L'editor di una riga torna al
  foglio da cui si è arrivati.
- Niente punteggi "cibo buono/cattivo", mai suggerire di saltare pasti o
  compensare: il bilancio è settimanale e il tono è descrittivo.

## AI

- **La chiave la mette l'utente** e sta in `localStorage['dieta.ai']`, **mai in `S`**:
  non deve finire in backup, copie, community o export. Va solo al suo servizio.
  Un servizio nuovo si aggiunge in `CONNETTORI`, e solo se accetta richieste da una
  pagina web (CORS). I nomi dei modelli cambiano: `ordine` si incrocia sempre con
  l'elenco del servizio. I campi facoltativi vanno in `extra`, cosi' un 400 riprova
  senza; niente temperature.
- **`ai.js` non conosce ne' chiavi ne' indirizzi**: prende un trasporto, glielo da'
  `conAccendi()`. Chi deve parlare con un modello passa da `conManda()`.
- **La chat manda il report completo** (`dosCrea()`), diario giorno per giorno e
  serie per serie, a ogni domanda: i servizi non ricordano niente. E' una scelta
  dell'utente (dicembre 2026) e supera la vecchia regola "il diario non esce". Foto
  e piano settimanale portano ancora solo il minimo aggregato. Non parte niente
  all'apertura: ogni domanda consuma la quota gratuita.
- **Dal report restano fuori sempre**: foto, nome, community, percorsi GPS, chiavi.
  Le altre parti si spengono (`S.settings.aiDati`, il ciclo parte spento) e
  "Vedi il report" mostra il testo esatto. I numeri escono dai motori, mai rifatti
  li'; testi scritti a mano passano da `dosT()`. Una sezione che lancia finisce in
  `dosErrori`, e i test vogliono che sia vuoto.
- **Le proposte** arrivano in un blocco ```` ```azioni ````: `chatControlla()` le
  ripulisce, `chatApplica()` le scrive dopo un tocco, `chatAnnulla()` toglie solo
  quello che aveva messo. Un'azione nuova va in tutti e tre, in `chatCarta()` e in
  `CHAT_AZIONI`. Le regole dell'app si ricontrollano in uscita (`valida()`).
- Il testo di un modello diventa nodi con `chatMd()`, **mai HTML**, senza link ne'
  immagini. La chat sta in `dieta.chat:<profilo>`, fuori dal backup.
- Senza modello collegato si copia la domanda con il report: deve restare possibile.

Il piano settimanale generato (`generaSettimana`, foglio in `assistente.js`)
porta il contesto più ricco — abitudini, attività e corpo delle ultime
quattro settimane, sempre **aggregati** — e la risposta, incollata o vera,
passa da `validaSettimana()`: macro rifatti dall'app, alimenti nuovi `stima`,
un ingrediente in "mai" butta la ricetta. Si applica con un tocco e la
settimana di prima resta in `S.piano.settimanaPrima`. I gusti stanno in
`S.settings.preferenze` (`di_piu`, `di_meno`, `mai`, `note`). I nomi degli
alimenti scritti da un modello passano da `aiNomeAlimento()`.

## Roadmap

1. Rampa fibre (avviso se il salto settimanale supera 5 g)
2. Push reale via Cloudflare Worker, solo se il calendario non basta
3. Ricambio automatico dell'esercizio negli acciacchi
4. Migrazione degli `aggiunti` scritti sotto il codice della ricetta (vedi
   STORIA.md, "Una ricetta intera nella giornata")
5. Un giro per togliere testo dalle carte fuori da Oggi, Diario, Piano, Corpo
   e Andamento, e uniformare i titoli delle carte (h3 contro h2.sec)
6. Community: accendere il server (`server/LEGGIMI.md`), informativa e termini,
   una schermata per le segnalazioni
7. Il mese e la Revisione si sovrappongono ancora in parte: valutare se la
   revisione debba partire dal mese invece di ripeterne il verdetto
