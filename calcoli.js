/* I conti che escono dalla composizione, e che cambiano con lei.
 *
 * Stanno in Corpo sotto la composizione. Nessuno chiede un dato nuovo: sono
 * cose che l'app poteva gia' dire e non diceva — quanta massa magra porti per la
 * tua altezza, quanto consumi da fermo, se le proteine bastano per il muscolo
 * che hai, di cosa era fatto il peso che e' cambiato, e quanto peseresti con
 * un'altra percentuale di grasso.
 */
'use strict';

/**
 * Il metabolismo a riposo dalla massa magra (Katch-McArdle). Quella di
 * `bmrDi()` usa eta' e sesso al posto del corpo: quando la composizione c'e',
 * questa la conosce. Resta un numero da leggere: target e pavimento calorico
 * continuano a partire da Mifflin, o si muoverebbero a ogni misura della vita.
 */
function bmrMagra(lbm) { return lbm > 0 ? 370 + 21.6 * lbm : null; }

/**
 * Il peso a un'altra percentuale di grasso.
 * `quotaMagra` e' la parte del peso perso che e' massa magra: 0 e' il caso
 * migliore, un quarto e' quello che succede spesso senza pesi e con poche
 * proteine. Dal bilancio: (fm − (1−q)·L) = bf · (peso − L).
 */
function pesoAlGrasso(peso, fm, bfPct, quotaMagra = 0) {
  const bf = bfPct / 100, den = 1 - quotaMagra - bf;
  if (!(peso > 0) || !(den > 0)) return null;
  const persi = (fm - bf * peso) / den;
  return { peso: peso - persi, persi, grasso: persi * (1 - quotaMagra), magra: persi * quotaMagra };
}

/** Le proteine medie mangiate nell'ultimo mese, sui giorni registrati. */
function proteineMese(k = today()) {
  const I = ingressiMese(k);
  return I.n >= 5 ? I.p : null;
}

/** Sotto queste percentuali l'app non propone un peso: non e' un obiettivo da darsi da soli. */
const BF_MINIMO = { m: 10, f: 18 };
let _calcBf = null, _calcQ = 0;

function cardCalcoli(k = today(), C = composition(k)) {
  if (C.lbm == null) return null;
  const c = el('div', 'card calcoli');
  c.append(el('h2', 'sec', 'Dalla composizione'));
  c.lastChild.style.marginTop = '0';

  const riga = (t, d, v) => c.append(el('div', 'clc-r',
    `<span class="t">${t}</span><span class="v">${v}</span><span class="d">${d}</span>`));

  const F = ffmi(C.lbm, D.profilo.altezza_cm);
  const rif = D.target_fisico?.massa_magra_kg ? ffmi(D.target_fisico.massa_magra_kg, D.profilo.altezza_cm) : null;
  if (F) riga('Massa magra per la tua altezza',
    'FFMI, riportato a 1,80 m' + (rif ? `. Il riferimento è a ${nf(rif.norm, 1)}` : ''), nf(F.norm, 1));
  riga('Consumo da fermo', 'Stimato dalla massa magra, senza muoversi e senza mangiare',
    `${nf(Math.round(bmrMagra(C.lbm) / 10) * 10)}<em>kcal</em>`);
  const p = proteineMese(k);
  if (p != null) riga('Proteine per kg di massa magra',
    `Media dell'ultimo mese: ${nf(p)} g al giorno, ${nf(p / C.peso, 1)} per kg di peso`,
    `${nf(p / C.lbm, 1)}<em>g</em>`);

  /* Di cosa era fatto il cambio: solo se la composizione ha una misura nuova
     e il peso si e' mosso molto piu' dell'errore, o si dividerebbe per un'oscillazione. */
  const cm = cambioComposizione(k);
  const dP = cm ? cm.ora.peso - cm.prima.peso : 0;
  if (cm?.sicuro.fm && cm.err.fm < Math.abs(dP) * 0.3 && Math.sign(cm.dFm) === Math.sign(dP) && Math.sign(cm.dLbm) === Math.sign(dP)) {
    const q = dP < 0 ? cm.dFm / dP : cm.dLbm / dP;
    riga(dP < 0 ? 'Quanto del peso perso era grasso' : 'Quanto del peso preso era massa magra',
      `Nell'ultimo mese, su ${nf(Math.abs(dP), 1)} kg`, `${nf(q * 100)}<em>%</em>`);
  } else if (cm?.sicuro.fm && cm.sicuro.lbm && cm.dFm < 0 && cm.dLbm > 0) {
    riga('Ricomposizione', 'Nell\'ultimo mese il grasso è sceso e la massa magra è salita', '✓');
  }

  const min = BF_MINIMO[D.profilo.sesso === 'f' ? 'f' : 'm'], max = Math.floor(C.bf * 2) / 2;
  // con meno di due punti di spazio non c'e' niente da esplorare
  if (max - min >= 2) c.append(pesoAltraPercentuale(k, C, min, max));
  c.append(el('p', 'note', 'Nascono dalla stima del grasso, e ne ereditano l\'errore. '
    + 'Le formule sono di letteratura, non misure su di te.'));
  return c;
}

/** "Quanto peserei al 15%?": il cursore, e la risposta che si muove con lui. */
function pesoAltraPercentuale(k, C, min, max) {
  const box = el('div', 'clc-p');
  if (_calcBf == null || _calcBf > max || _calcBf < min)
    _calcBf = Math.max(min, Math.min(max, Math.round(C.t.bf && C.t.bf < C.bf ? C.t.bf : C.bf - 3)));
  box.innerHTML = `<h3 class="mic-h">Quanto peseresti con meno grasso</h3>
    <div class="field cursore"><label><span>Grasso</span><b></b></label>
      <input type="range" min="${min}" max="${max}" step="0.5" value="${_calcBf}" aria-label="Percentuale di grasso">
      <div class="estremi"><span>${min}%</span><span>${nf(max, max % 1 ? 1 : 0)}%</span></div></div>`;
  const seg = el('div', 'seg');
  const out = el('div', 'clc-out');
  const R = ritmoPeso(k);
  const disegna = () => {
    box.querySelector('b').textContent = nf(_calcBf, _calcBf % 1 ? 1 : 0) + '%';
    [...seg.children].forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.q === _calcQ)));
    const x = pesoAlGrasso(C.peso, C.fm, _calcBf, _calcQ);
    if (!x || x.persi <= 0.05) { out.innerHTML = '<p>Ci sei già.</p>'; return; }
    let tempo = '';
    /* Il tempo e' un intervallo dal ritmo misurato, e si tace quando "mai" ci
       sta dentro: la regola di tempoAlTarget(). */
    if (R.ok) {
      const lo = -(R.kgSett + 1.96 * R.se), hi = -(R.kgSett - 1.96 * R.se);
      tempo = lo > 0.05
        ? `Al ritmo di adesso, ${intervalloDurata(x.persi / hi * 7, x.persi / lo * 7)}.`
        : 'Al ritmo di adesso non si può dire in quanto: il peso non sta scendendo in modo netto.';
    }
    out.innerHTML = `<div class="cmp-big"><b>${nf(x.peso, 1)}<em>kg</em></b>
      <span>${nf(x.persi, 1)} kg in meno</span></div>
      <p>${nf(x.grasso, 1)} kg di grasso${x.magra > 0.05 ? ` e ${nf(x.magra, 1)} kg di massa magra` : ''}. ${tempo}</p>`;
  };
  for (const [q, lab] of [[0, 'Solo grasso'], [0.25, 'Un quarto è magra']]) {
    const b = el('button', null, lab);
    b.dataset.q = q;
    b.onclick = () => { _calcQ = q; disegna(); };
    seg.append(b);
  }
  box.querySelector('input').oninput = e => { _calcBf = +e.target.value; disegna(); };
  box.append(seg, out);
  disegna();
  return box;
}
