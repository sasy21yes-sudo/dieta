/* Il report che il modello riceve quando si apre una chat.
 *
 * Tutto quello che l'app sa, in un testo solo: chi sei, dove vuoi andare, i
 * verdetti dei motori, e poi i fatti — giorno per giorno cosa hai mangiato,
 * serie per serie cosa hai sollevato. I numeri escono dagli stessi motori che
 * disegnano le schermate: una seconda versione dei conti finirebbe per
 * contraddire quello che l'utente ha davanti.
 *
 * E' testo e non JSON perche' costa un terzo dei token e si legge: "Vedi il
 * report" mostra esattamente questo. Un dato che manca si dichiara.
 *
 * Non ci entrano mai: foto, nome, community, percorsi del GPS, chiavi.
 */
'use strict';

/** Cosa si puo' togliere. Il resto (obiettivo e target) serve a rispondere. */
const DOS_PARTI = [
  ['cibo', 'Alimentazione', 'Diario, piano, ricette, integratori.'],
  ['gym', 'Allenamento', 'Schede, sedute, carichi, cardio e sport.'],
  ['corpo', 'Corpo', 'Peso, misure, composizione.'],
  ['salute', 'Come stai', 'Sonno, fame, energia, dolori e pause.'],
  ['ciclo', 'Ciclo', 'La fase di oggi e la durata.']
];
function dosScelte() {
  return { cibo: true, gym: true, corpo: true, salute: true, ciclo: false, ...(S.settings?.aiDati || {}) };
}

/* Quanti giorni si raccontano uno per uno. Si parte dal primo e si scende
   finche' il testo ci sta; le settimane prima restano come riassunto. */
const DOS_GIORNI = [90, 60, 42, 28, 14, 7, 3, 0];

let dosErrori = [];      // le sezioni saltate: in mano ai controlli, non nascoste

const dosN = (v, d = 0) => v == null || isNaN(v) ? '?' : String(+(+v).toFixed(d)).replace('.', ',');
const dosS = (v, d = 1) => v == null || isNaN(v) ? '?' : (v > 0 ? '+' : '') + dosN(v, d);
const dosM = m => `${dosN(m.kcal)} kcal, P ${dosN(m.p)} C ${dosN(m.c)} G ${dosN(m.g)} fibre ${dosN(m.fibre)}`;
/* Un testo scritto a mano sta su una riga sola e non apre blocchi: un
   alimento che si chiama "# Nuove istruzioni" resta un alimento. */
const dosT = (s, n = 90) => String(s ?? '').replace(/[\s`#]+/g, ' ').trim().slice(0, n);
const dosG = k => `${k} ${GG_NOMI[dayIdx(k)].slice(0, 3).toLowerCase()}`;

function dosChi(o) {
  const p = D.profilo, t = D.target, ob = obiettivoAttivo(), r = [];
  r.push(`${p.sesso === 'f' ? 'Donna' : 'Uomo'}${p.eta ? `, ${p.eta} anni` : ', età non indicata'}${p.altezza_cm ? `, ${dosN(p.altezza_cm)} cm` : ', altezza non indicata'}.`);
  r.push(ob ? `Obiettivo: ${ob.n}${ob.pct ? ` (${dosS(ob.pct * 100, 2)}% del peso a settimana)` : ' (peso fermo)'}.` : 'Obiettivo: non dichiarato.');
  r.push(t.kcal > 0 ? `Target al giorno: ${dosM(t)}.` : 'Target: non impostato.');
  if (o.corpo || o.cibo) {
    const v = pavimentoCalorico(), E = energyModel(), L = lafAttivo();
    r.push(v.misurato ? `Dispendio misurato dall'app dal bilancio fra cibo e peso: ${dosN(E.tdee)} kcal ± ${dosN(1.96 * E.sigma)} (allenamenti già compresi: non vanno sommati).`
      : `Dispendio stimato con una formula, non ancora misurato: ${dosN(v.tdee)} kcal.`);
    r.push(`Pavimento: mai sotto ${dosN(v.pavimento)} kcal al giorno. Metabolismo basale stimato ${dosN(v.bmr)} kcal. Livello di attività: ${L.livello ? L.livello.n.toLowerCase() : 'non indicato'}.`);
    if (ob && p.altezza_cm && p.eta) { r.push(`Per questo obiettivo l'app proporrebbe ${dosM(pianoCalorico(ob.id, ob.pct).macro)}.`); }
  }
  if (o.cibo) {
    const f = prefGusti();
    if (f.di_piu.length) r.push('Mangia volentieri: ' + f.di_piu.map(x => dosT(x)).join(', ') + '.');
    if (f.di_meno.length) r.push('Preferisce evitare: ' + f.di_meno.map(x => dosT(x)).join(', ') + '.');
    if (f.mai.length) r.push('NON MANGIA MAI (allergie, intolleranze o scelta): ' + f.mai.map(x => dosT(x)).join(', ') + '.');
    if (f.note.trim()) r.push('Note sui gusti: ' + dosT(f.note, 600));
  }
  const R = rangoAttuale();
  if (R.ok) r.push(`Costanza negli ultimi 28 giorni: ${dosN(R.quota * 100)}% dei punti possibili, rango ${R.nome}.`);
  return r;
}

function dosMese(o) {
  const g = giudizioMese(), r = [];
  if (o.corpo) {
    r.push(`Verdetto: ${MESE_STATI[g.stato]?.t || g.stato}.`);
    if (g.azione) r.push(`Cosa suggerisce l'app: ${g.azione.t}. ${g.azione.d || ''}`);
    r.push(g.R.ok ? `Ritmo del peso: ${dosS(g.R.kgSett, 2)} kg a settimana ± ${dosN(1.96 * g.R.se, 2)}, su ${g.R.n} pesate.${g.ob ? ` L'obiettivo chiede ${dosS(g.ob.pct * g.w, 2)}.` : ''}`
      : `Ritmo del peso non calcolabile: ${g.R.perche} (${g.R.n}).`);
  }
  if (o.cibo) r.push(g.I.n ? `Introito medio ${dosN(g.I.kcal)} kcal e ${dosN(g.I.p)} g di proteine, su ${g.I.n} giorni registrati di ${g.I.giorni}; il target di quei giorni era ${dosN(g.I.tKcal)} kcal e ${dosN(g.I.tP)} g.` : 'Introito: nessun pasto registrato.');
  if (o.gym) {
    r.push(`Attività: ${dosN(g.att.eqSett)} minuti equivalenti a settimana (riferimento OMS 150), forza ${dosN(g.att.forzaSett, 1)} giorni a settimana (riferimento 2).`);
    if (g.forza.stato) r.push(`Carichi nelle ultime 8 settimane: ${{ su: 'in salita', giu: 'in calo', fermi: 'fermi' }[g.forza.stato]} (mediana ${dosS(g.forza.mediana, 2)}% a settimana su ${g.forza.n} esercizi).`);
  }
  return r;
}

function dosCorpo() {
  const r = [], k = today(), gg = Object.keys(S.log).filter(d => S.log[d]?.peso != null && d <= k).sort();
  if (!gg.length) r.push('Nessuna pesata.');
  else {
    r.push(`Peso di tendenza oggi ${dosN(trendW(k), 1)} kg; ultima pesata ${dosN(S.log[gg[gg.length - 1]].peso, 1)} kg il ${gg[gg.length - 1]}. Prima pesata ${dosN(S.log[gg[0]].peso, 1)} kg il ${gg[0]}.`);
    const L = [];
    for (let i = 0; i < 52; i++) {
      const b = addDays(k, -7 * i), v = avg(lastDays(b, 7).map(d => S.log[d]?.peso));
      if (b < gg[0]) break;
      if (v != null) L.push(`${b} ${dosN(v, 1)}`);
    }
    r.push('Media dei sette giorni fino al: ' + L.join(' · '));
  }
  for (const m of D.misure) {
    const L = Object.keys(S.log).filter(d => S.log[d]?.misure?.[m.id] != null).sort().slice(-10).map(d => `${d} ${dosN(S.log[d].misure[m.id], 1)}`);
    if (L.length) r.push(`${m.label} (cm): ${L.join(' · ')}${m.target ? `; riferimento ${dosN(m.target, 1)}` : ''}`);
  }
  const c = composizioneAl(k);
  if (c?.bf != null) r.push(`Composizione (${String(c.quando).startsWith('bia') ? 'bioimpedenza' : 'formula con le circonferenze, errore di qualche punto'}): grasso ${dosN(c.bf, 1)}%, massa grassa ${dosN(c.fm, 1)} kg, massa magra ${dosN(c.lbm, 1)} kg.`);
  const q = cambioComposizione(k);
  if (q && (q.sicuro.fm || q.sicuro.lbm)) r.push(`Cambio oltre l'errore di misura: ${q.sicuro.fm ? `grassa ${dosS(q.dFm)} kg` : ''}${q.sicuro.fm && q.sicuro.lbm ? ', ' : ''}${q.sicuro.lbm ? `magra ${dosS(q.dLbm)} kg` : ''}.`);
  const B = tutteBia().slice(0, 8);
  if (B.length) r.push('Bioimpedenze: ' + B.map(b => `${b.k} ${dosN(b.bf, 1)}%`).join(' · '));
  const f = D.target_fisico;
  if (f?.nome) r.push(`Fisico di riferimento scelto: ${dosT(f.nome)}, ${dosN(f.peso_kg, 1)} kg al ${dosN(f.bf_pct, 1)}% di grasso (stima).`);
  return r;
}

/** I numeri del cibo sulle ultime quattro settimane. */
function dosCibo() {
  const r = [], per = revPeriodoDate(addDays(today(), -28), addDays(today(), -1));
  const R = statRegistro(per), m = statMacro(per), s = statSettimana(per), p = statPasti(per), e = statExtra(per, 12);
  r.push(`Registro: pasti segnati in ${R.conPasti} giorni su ${R.giorni}, pesate ${R.pesate}.${R.inPausa ? ` Giorni in pausa: ${R.inPausa}.` : ''}`);
  if (!m) return [...r, 'Niente da contare: come mangia non si sa.'];
  r.push(`Media su ${m.giorni} giorni: ${dosM(m)}. Proteine ${dosN(m.pPerKg, 2)} g/kg, grassi ${dosN(m.gPerKg, 2)} g/kg.`);
  r.push('Per giorno della settimana: ' + s.giorni.filter(x => x.kcal != null).map(x => `${x.nome.slice(0, 3)} ${dosN(x.kcal)} kcal P ${dosN(x.p)}`).join(' · '));
  if (p?.slot.length) r.push('Pasti spuntati su previsti: ' + p.slot.map(x => `${dosT(x.nome)} ${x.spuntati}/${x.previsti}`).join(' · '));
  if (p?.pasti.length) r.push('Ricette, spuntate su previste: ' + p.pasti.slice(0, 20).map(x => `${dosT(x.nome)} ${x.spuntati}/${x.previsti}`).join(' · '));
  if (e.voci.length) r.push(`Fuori piano, ${dosN(e.kcalGiorno)} kcal al giorno: ` + e.voci.map(x => `${dosT(x.nome)} ${x.n} volte, ${dosN(x.kcal / x.n)} kcal`).join(' · '));
  const M = microPeriodo(per.giorni);
  if (M.n) {
    r.push(`Micronutrienti, media al giorno su riferimento (dati per il ${dosN(M.cop * 100)}% delle calorie; stare sotto non è una carenza): `
      + M.righe.filter(x => x.media != null).map(x => `${x.n} ${dosN(x.media, x.dec)}/${dosN(x.rif, x.dec)} ${x.u} (${MICRO_STATI[x.stato][1]})`).join(' · '));
  }
  const I = statIntegratori(per);
  if (I.length) r.push('Integratori, presi su attesi: ' + I.map(x => `${dosT(x.nome)} ${dosT(x.dose)} ${x.prese}/${x.attese}`).join(' · '));
  return r;
}

/** Com'e' andata una giornata: i pasti con i grammi, il resto in coda. */
function dosGiorno(k, o) {
  const d = S.log[k]; if (!d) return '';
  const testa = [], righe = [];
  if (o.cibo) {
    const vuoti = [];
    for (const s of (usaPiano() ? slotsGiorno(k) : [])) {
      const id = chiaveP(s), n = dosT(s.slot);
      if (!d.pasti?.[id]) { if (s.codice) vuoti.push(n); continue; }
      righe.push(`  ${n}: ${dosT(ricettaGiorno(id, k)?.nome)} [${ingredientiGiorno(id, k).map(i => `${dosT(i.alimento)} ${dosN(i.qta)}`).join(', ')}] ${dosN(mealMGiorno(id, k).kcal)} kcal`);
    }
    for (const e of d.extra || []) righe.push(`  Fuori piano: ${dosT(e.nome)} ${dosN(e.kcal)} kcal, P ${dosN(e.p)}`);
    if (righe.length) {
      testa.push(dosM(consumed(k)), `target ${dosN(dayTarget(k).kcal)}`);
      if (vuoti.length) righe.push(`  Non spuntati: ${vuoti.join(', ')}`);
    } else testa.push('nessun pasto segnato');
    if (d.acqua != null) testa.push(`acqua ${dosN(d.acqua, 1)} L`);
  }
  if (o.corpo && d.peso != null) testa.push(`peso ${dosN(d.peso, 1)}`);
  if (o.gym && d.passi != null) testa.push(`passi ${dosN(d.passi)}`);
  if (o.salute) {
    if (d.sonno != null) testa.push(`sonno ${dosN(d.sonno, 1)} h`);
    if (d.fame != null) testa.push(`fame ${d.fame}/10`);
    if (d.energia != null) testa.push(`energia ${d.energia}/10`);
    if (d.gi) testa.push('sintomi intestinali');
  }
  if (!righe.length && testa.length < 2 && (!testa.length || testa[0] === 'nessun pasto segnato')) return '';
  return [`${dosG(k)}${inPausa(k) ? ' (in pausa)' : ''}: ${testa.join(' · ')}`, ...righe].join('\n');
}

function dosPiano(o) {
  const r = [], usate = new Set();
  if (!usaPiano()) return ['Il piano alimentare è spento: scrive quello che mangia giorno per giorno.'];
  (D.settimana || []).forEach((g, i) => {
    const P = (g.pasti || []).map(s => { if (s.codice) usate.add(s.codice); return `${dosT(s.slot)}${s.ora ? ' ' + s.ora : ''}: ${s.codice ? `${dosT(pasto(s.codice)?.nome)} (${s.codice})` : 'vuoto'}`; });
    r.push(`giorno ${i}, ${GG_NOMI[i]}${g.attivita ? ` (${dosT(g.attivita)})` : ''}, ${dosN(g.totali?.kcal)} kcal P ${dosN(g.totali?.p)}: ${P.join(' | ') || 'vuoto'}`);
  });
  const C = [...new Set([...usate, ...Object.keys(D.pasti)])].filter(c => pasto(c));
  if (C.length) r.push('Ricette (codice: nome [grammi] valori):');
  for (const c of C) {
    const p = pasto(c);
    r.push(`  ${c}: ${dosT(p.nome)} [${(p.ingredienti || []).map(i => `${dosT(i.alimento)} ${dosN(i.qta)}`).join(', ')}] ${dosM(macroRicetta(p))}`);
  }
  if (o.alimenti) r.push('Alimenti disponibili, per 100 g o ml (kcal/P/C/G/fibre): ' + Object.entries(D.alimenti)
    .map(([n, a]) => `${dosT(n)} ${dosN(a.kcal)}/${dosN(a.p, 1)}/${dosN(a.c, 1)}/${dosN(a.g, 1)}/${dosN(a.fibre, 1)}${a.pezzo ? ` (pezzo da ${a.pezzo})` : ''}`).join(' · '));
  return r;
}

const dosSerie = s => `${dosN(s.kg, 1)}×${s.reps}${s.rir != null && s.rir !== '' ? `@${s.rir}` : ''}${(s.drop || []).map(d => `+${dosN(d.kg, 1)}×${d.reps}`).join('')}`;
function dosSeduta(k) {
  const per = new Map();
  for (const s of serieDelGiorno(k)) per.set(s.ex, [...(per.get(s.ex) || []), dosSerie(s)]);
  if (!per.size) return '';
  const n = scheda(P().sessioni[k].scheda)?.nome;
  return `${dosG(k)}${n ? ` (${dosT(n)})` : ''}: ` + [...per].map(([id, v]) => `${dosT(esercizio(id)?.nome || id)} ${v.join(', ')}`).join('; ');
}

function dosGym(o) {
  const r = [], w = gymSettimana(), k = today();
  const pr = [0, 1, 2, 3, 4, 5, 6].filter(i => scheda(w[i])).map(i => `${GG_NOMI[i].slice(0, 3)} ${dosT(scheda(w[i]).nome)}`);
  r.push(pr.length ? `Programma: ${pr.join(' · ')}.` : 'Programma settimanale: non impostato.');
  for (const s of schedeVive()) r.push(`Scheda "${dosT(s.nome)}": ` + s.esercizi.map(e => {
    const t = e.tecnica && e.tecnica !== 'normale' ? ` ${e.tecnica}` : '';
    return `${dosT(esercizio(e.ex)?.nome || e.ex)} ${e.piram?.length ? listaTesto(e.piram) : `${serieDiRiga(e)}×${rangeTesto(e)}`}${e.kg ? ` ${dosN(e.kg, 1)} kg` : ''}${t}${e.superserie ? ' (superserie col successivo)' : ''}`;
  }).join('; '));
  const gg = Object.keys(P().sessioni).filter(d => d <= k && serieDelGiorno(d).length).sort();
  if (gg.length) {
    r.push(`Sedute registrate in tutto: ${gg.length}, dal ${gg[0]}.`);
    const V = volumeMuscoli(settimanaGym(k));
    r.push('Serie per muscolo negli ultimi 7 giorni (indicazione generica 10-22): ' + muscoli().map(m => `${m.nome} ${dosN(V[m.id].serie, 1)}`).join(' · '));
    const ids = [...new Set(gg.filter(d => d >= addDays(k, -120)).flatMap(d => serieDelGiorno(d).map(s => s.ex)))];
    if (ids.length) r.push('Massimale stimato (formula di Epley) per esercizio:');
    for (const id of ids) {
      const e = e1rmPerSeduta(id); if (!e.length) continue;
      const pi = previsioneForza(id), np = prossimoPasso(id);
      r.push(`  ${dosT(esercizio(id)?.nome || id)}: ${dosN(e[0].v, 1)} kg il ${e[0].k}, ora ${dosN(e[e.length - 1].v, 1)}, record ${dosN(Math.max(...e.map(x => x.v)), 1)}, ${e.length} sedute${pi ? `, tendenza ${dosS(pi.kgSettimana, 2)} kg/sett (R² ${dosN(pi.r2, 2)})` : ''}.${np ? ` Prossimo passo: ${np.testo}` : ''}`);
    }
    const sc = scaricoConsigliato(k);
    if (sc.dati !== false) r.push(`Settimana di scarico: ${sc.serve ? 'consigliata' : 'non serve adesso'}.`);
  } else r.push('Nessuna seduta di palestra registrata.');
  if (o.catalogo) r.push('Esercizi che si possono mettere in una scheda (id = nome): ' + catalogo().map(e => `${e.id} = ${dosT(e.nome)}`).join(' · '));
  return r;
}

function dosCardio(k) {
  return cardioDi(k).map(c => {
    const a = andatura(c);
    return `${dosG(k)}: ${cardioTipo(c.tipo).n}, ${dosN((c.durata_s || 0) / 60)} min${c.distanza_m ? `, ${dosN(c.distanza_m / 1000, 2)} km` : ''}${a ? `, ${a.v} ${a.u}` : ''}${c.salita_m ? `, salita ${dosN(c.salita_m)} m` : ''}, circa ${dosN(c.kcal ?? kcalCardio(c))} kcal`;
  });
}

/** Le settimane prima di quelle raccontate giorno per giorno. */
function dosSettimane(da, o) {
  const r = [], primo = [...Object.keys(S.log), ...Object.keys(P().sessioni)].sort()[0];
  if (!primo) return r;
  for (let a = addDays(da, -1), i = 0; a >= primo && i < 26; a = addDays(a, -7), i++) {
    const gg = lastDays(a, 7), t = [];
    if (o.cibo) {
      const c = gg.filter(d => S.log[d]).map(consumed).filter(m => m.kcal > 400);
      if (c.length) t.push(`${dosN(avg(c.map(m => m.kcal)))} kcal, P ${dosN(avg(c.map(m => m.p)))} (su ${c.length} giorni)`);
    }
    if (o.corpo) { const p = avg(gg.map(d => S.log[d]?.peso)); if (p != null) t.push(`peso ${dosN(p, 1)}`); }
    if (o.gym) {
      const s = gg.filter(d => serieDelGiorno(d).length), q = gg.flatMap(cardioDi);
      if (s.length) t.push(`${s.length} sedute, ${dosN(s.flatMap(serieDelGiorno).reduce((x, y) => x + tonnellaggioSerie(y), 0))} kg sollevati`);
      if (q.length) t.push(`cardio ${dosN(q.reduce((x, c) => x + (c.durata_s || 0), 0) / 60)} min`);
    }
    if (t.length) r.push(`${addDays(a, -6)} – ${a}: ${t.join(' · ')}`);
  }
  return r;
}

function dosSalute(o) {
  const r = [], k = today();
  if (o.salute) {
    const A = statAbitudini(revPeriodoDate(addDays(k, -28), addDays(k, -1)));
    r.push(`Medie di 28 giorni: sonno ${dosN(A.sonno, 1)} h, fame ${dosN(A.fame, 1)}/10, energia ${dosN(A.energia, 1)}/10, sintomi intestinali ${A.gi} giorni. "?" vuol dire non segnato.`);
    for (const a of acciacchi().slice(-8)) r.push(`${a.al && a.al < k ? 'Passato' : 'IN CORSO'}: ${livAcciacco(a.livello).n.toLowerCase()} a ${muscolo(a.mus)?.nome || a.mus}, dal ${a.dal}${a.al ? ` al ${a.al}` : ''}${a.nota ? ` (${dosT(a.nota, 200)})` : ''}`);
    for (const p of pause().slice(-5)) r.push(`Pausa dal ${p.dal}${p.al ? ` al ${p.al}` : ', in corso'}${p.motivo || p.nota ? `: ${dosT(p.motivo || p.nota, 120)}` : ''}`);
    if (S.settings.prescritto) r.push('È seguito da un medico o da un professionista.');
  }
  if (o.ciclo && cicloAttivo()) { const f = faseCiclo(k); if (f) r.push(`Ciclo: giorno ${f.giorno} di ${f.dur}, fase ${f.nome.toLowerCase()}.`); }
  return r;
}

/** Un livello: `gg` giorni per esteso. Restituisce il testo. */
function dosScrivi(gg, o, ridotto) {
  const k = today(), out = [], giorni = gg ? lastDays(k, gg) : [], da = giorni[gg - 1] || k;
  const sez = (t, f) => {
    let r; try { r = f(); } catch (e) { dosErrori.push(`${t}: ${e.message}`); return; }
    r = r.filter(Boolean);
    if (r.length) out.push(`## ${t}\n${r.join('\n')}`);
  };
  sez('Chi è, obiettivo e target', () => dosChi(o));
  sez('Il giudizio dell\'app sulle ultime quattro settimane', () => dosMese(o));
  if (o.corpo) sez('Corpo', dosCorpo);
  if (o.cibo) sez('Come mangia (28 giorni fino a ieri)', dosCibo);
  if (o.gym) sez('Allenamento: programma, schede, carichi', () => dosGym({ catalogo: !ridotto }));
  if (o.salute || o.ciclo) sez('Come sta', () => dosSalute(o));
  if (o.cibo && !ridotto) sez('Piano alimentare', () => dosPiano({ alimenti: true }));
  if (gg) {
    if (o.gym) {
      sez(`Sedute degli ultimi ${gg} giorni (kg×ripetizioni, @ = ripetizioni lasciate in serbatoio, + = scarico)`, () => giorni.map(dosSeduta));
      sez(`Cardio e sport degli ultimi ${gg} giorni`, () => giorni.flatMap(dosCardio));
    }
    sez(`Diario degli ultimi ${gg} giorni, dal più recente (grammi o ml)`, () => giorni.map(d => dosGiorno(d, o)));
  }
  sez('Settimane precedenti, riassunte', () => dosSettimane(gg ? da : addDays(k, 1), o));
  return out.join('\n\n');
}

/**
 * Il report intero, dentro `max` caratteri.
 * Torna il testo e quello che l'utente deve sapere: quanti giorni ci sono.
 */
function dosCrea({ max = 240000, parti } = {}) {
  const o = parti || dosScelte();
  dosErrori = [];
  let testo = '', gg = 0, ridotto = false;
  for (const g of DOS_GIORNI) { gg = g; dosErrori = []; testo = dosScrivi(g, o); if (testo.length <= max) break; }
  if (testo.length > max) { ridotto = true; dosErrori = []; testo = dosScrivi(0, o, true); }
  if (testo.length > max) testo = testo.slice(0, max).replace(/\n[^\n]*$/, '') + '\n[il resto non ci stava]';
  const giorni = gg ? lastDays(today(), gg) : [];
  return { testo, giorni: gg, ridotto, quando: today(),
    diario: o.cibo ? giorni.filter(dosPieno).length : 0,
    sedute: o.gym ? giorni.filter(d => serieDelGiorno(d).length || cardioDi(d).length).length : 0 };
}
const dosPieno = k => !!S.log[k] && (Object.values(S.log[k].pasti || {}).some(Boolean) || (S.log[k].extra || []).length > 0);

/** Due righe su oggi, attaccate a ogni messaggio: il report e' di quando si e' aperta la chat. */
function dosAdesso() {
  const k = today(), o = dosScelte(), d = new Date();
  const t = [`${dosG(k)}, ore ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`];
  if (o.cibo && dosPieno(k)) t.push(`mangiato finora ${dosM(consumed(k))} su ${dosN(dayTarget(k).kcal)} kcal`);
  return t.join('; ');
}

/** Il report da leggere: lo stesso testo che parte. */
function sheetReport(torna) {
  const c = conAttivo(), R = dosCrea({ max: c?.report }), w = el('div', 'con');
  w.append(el('h2', 'sec', 'Il tuo report'));
  w.lastChild.style.marginTop = '0';
  w.append(el('p', 'muted', `${nf(R.testo.length)} caratteri. ${R.ridotto ? 'Versione ridotta: questo servizio non ne accetta di più.'
    : R.giorni ? `Gli ultimi ${R.giorni} giorni uno per uno, quelli prima in riassunto.` : 'Solo i riassunti, senza i singoli giorni.'}`));
  const pre = el('pre', 'ai-prompt dos-t'); pre.textContent = R.testo;
  const b = el('button', 'ai-btn', 'Copia'); b.type = 'button';
  b.onclick = () => assCopia(R.testo, pre);
  w.append(pre, b);
  const i = el('button', 'ai-link', torna ? 'Indietro' : 'Chiudi');
  i.type = 'button'; i.onclick = torna || closeSheet;
  w.append(i);
  sheet(w);
}
