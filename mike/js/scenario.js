/* ---------- Was wäre wenn: eure echten Ausgaben mit anderem Einkommen, anderer Währung und anderem Preisniveau durchrechnen. Alles lokal ----------
   Keine festen Annahmen: Netto, Wohnkosten, weitere Fixkosten, Zulagen, Währung, Kurs und Preisniveau trägt man selbst ein. */
const SC_DEF = {net:null, rent:0, fix:0, zul:0, cur:'EUR', rate:1, factor:1, cats:{}};
/* frühere Rechnungen (andere Feldnamen) einmalig übernehmen */
function scLegacy(p){
  for (const k of Object.keys(p || {})) if (k !== 'scenario' && /Scenario$/.test(k) && p[k]) { const o = p[k];
    return {net:o.net == null ? null : o.net, rent:o.rent || 0, fix:o.kk || 0, zul:o.zul || 0, cur:'CHF', rate:o.rate || 1, factor:o.factor || 1, cats:o.cats || {}}; }
  return null;
}
const scScen = () => { const p = S.profile.scenario || scLegacy(S.profile) || {}; return Object.assign({}, SC_DEF, p, {cats:Object.assign({}, p.cats || {})}); };
/* Wohnen und Kredit fallen weg, sobald neue Wohnkosten eingetragen sind; alles andere wird übernommen */
const scDefaultMode = (c, sc) => sc.rent > 0 && /wohn|miete|haus|kredit|energie/i.test(c.id + ' ' + c.name) ? 'drop' : 'keep';
const scAmt = (c, cur) => cur === 'EUR' ? money0(c || 0) : cur + ' ' + Math.round((c || 0) / 100).toLocaleString('de-AT');
/* Schnitt der letzten 3 Monate mit Daten, je Ausgabenkategorie (ohne Sparen), in Cent pro Monat */
function scBase(){
  const ms = [1, 2, 3, 4, 5, 6].map(i => addMonths(mkey(today()), -i)).filter(m => entriesIn(m).length >= 5).slice(0, 3), by = {};
  let inc = 0;
  for (const m of ms) { const l = entriesIn(m), sp = spentByCat(forBudget(l)); inc += sums(l).inc;
    for (const c of cats()) if (c.kind === 'expense' && !c.saving && sp[c.id] > 0) by[c.id] = (by[c.id] || 0) + sp[c.id]; }
  for (const k of Object.keys(by)) by[k] = Math.round(by[k] / ms.length);
  return {months:ms.length, by, inc:ms.length ? Math.round(inc / ms.length) : 0};
}
function scCalc(sc){
  sc = sc || scScen(); const b = scBase(), rows = [], rate = sc.cur === 'EUR' ? 1 : sc.rate;
  let nowCost = 0, newCost = (sc.rent || 0) + (sc.fix || 0);
  for (const c of cats().filter(x => x.kind === 'expense' && !x.saving)) {
    const now = b.by[c.id] || 0, m = sc.cats[c.id] || scDefaultMode(c, sc); if (!now && typeof m !== 'object') continue;
    const v = m === 'drop' ? 0 : typeof m === 'object' ? Math.round(m.amt != null ? m.amt : m.chf || 0) : Math.round(now * sc.factor * rate);
    nowCost += now; newCost += v; rows.push({c, now, mode:typeof m === 'object' ? 'fix' : m, v});
  }
  rows.sort((x, y) => y.now - x.now);
  const newInc = sc.net == null ? null : sc.net + (sc.zul || 0);
  return {sc, b, rate, rows, nowCost, nowLeft:b.inc - nowCost, newCost, newInc, newLeft:newInc == null ? null : newInc - newCost, newLeftEur:newInc == null ? null : Math.round((newInc - newCost) / rate)};
}
async function scSave(sc){
  const p = clean(S.profile);
  for (const k of Object.keys(p)) if (k !== 'scenario' && /Scenario$/.test(k)) delete p[k];
  p.scenario = {net:sc.net, rent:sc.rent, fix:sc.fix, zul:sc.zul, cur:sc.cur, rate:sc.rate, factor:sc.factor, cats:sc.cats};
  await saveProfile(p);
}
function openScenario(){
  const sc = scScen();
  const num = (id, label, v, step, unit) => '<label class="field"><span>' + label + '</span><div class="sc-in"><input class="input" type="number" inputmode="decimal" id="' + id + '" step="' + step + '" value="' + (v == null ? '' : v) + '"' + (id === 'sc-net' ? ' placeholder="z. B. 4000"' : '') + '><em data-unit>' + unit + '</em></div></label>';
  const res = () => { const r = scCalc(sc), good = r.newLeft != null && r.newLeft >= 0, mood = r.newLeft == null ? 'thinking' : r.newLeft > r.newInc * 0.15 ? 'cool' : good ? 'neutral' : 'worried', A = c => scAmt(c, sc.cur);
    return '<div class="mike-head">' + mikeSVG(mood, 'bob') + '<div><b>' + (r.newLeft == null ? 'Trag dein Netto für das Szenario ein' : (good ? 'Übrig im Szenario: ' : 'Fehlbetrag im Szenario: ') + A(Math.abs(r.newLeft)) + ' im Monat') + '</b><span>' +
      (r.newLeft == null ? 'Dann rechne ich mit euren echten Ausgaben der letzten ' + (r.b.months || 0) + ' Monate.' : (sc.cur === 'EUR' ? '' : 'Das sind ca. ' + money0(Math.abs(r.newLeftEur)) + '. ') + 'Heute bleiben euch im Schnitt ' + money0(r.nowLeft) + (r.nowLeft >= 0 ? ' übrig' : ' Minus') + ' (ohne Sparen).') + '</span></div></div>' +
      '<div class="sc-sum"><div><span>Einnahmen</span><b>' + (r.newInc == null ? '–' : A(r.newInc)) + '</b></div><div><span>Kosten</span><b>' + A(r.newCost) + '</b></div><div><span>davon Wohnen + Fixes</span><b>' + A((sc.rent || 0) + (sc.fix || 0)) + '</b></div></div>' +
      (r.b.months ? '' : '<p class="note">Noch zu wenig Buchungen: Mike braucht mindestens einen vollen Monat.</p>') +
      '<div class="list sc-cats">' + r.rows.map(x => '<div class="irow"><div class="row-main"><span class="row-title">' + esc(x.c.name) + '</span><span class="row-sub">heute ' + money0(x.now) + ' → ' + (x.mode === 'drop' ? 'fällt weg' : A(x.v)) + '</span></div>' +
        '<select class="input" data-scc="' + esc(x.c.id) + '" aria-label="' + esc(x.c.name) + ' im Szenario"><option value="keep"' + (x.mode === 'keep' ? ' selected' : '') + '>übernehmen</option><option value="drop"' + (x.mode === 'drop' ? ' selected' : '') + '>fällt weg</option><option value="fix"' + (x.mode === 'fix' ? ' selected' : '') + '>fester Betrag</option></select>' +
        (x.mode === 'fix' ? '<input class="input sc-fix" type="number" inputmode="decimal" data-scf="' + esc(x.c.id) + '" value="' + Math.round(x.v / 100) + '" aria-label="Betrag in ' + esc(sc.cur) + '">' : '') + '</div>').join('') + '</div>'; };
  const curSel = '<label class="field"><span>Währung</span><select class="input" id="sc-cur">' + CURS.map(c => '<option' + (c === sc.cur ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>';
  openSheet('Was wäre wenn?', '<div id="scRes">' + res() + '</div>' +
    '<div class="sc-grid">' + num('sc-net', 'Netto pro Monat', sc.net == null ? null : sc.net / 100, 50, sc.cur) + num('sc-rent', 'Wohnen (Miete, Kredit)', sc.rent / 100, 50, sc.cur) + num('sc-fix', 'Weitere Fixkosten', sc.fix / 100, 10, sc.cur) +
    num('sc-zul', 'Zulagen, Zuschüsse', sc.zul / 100, 5, sc.cur) + curSel + '<div id="sc-ratebox"' + (sc.cur === 'EUR' ? ' hidden' : '') + '>' + num('sc-rate', '1 € =', sc.rate, 0.01, sc.cur) + '</div>' + num('sc-fac', 'Preisniveau', sc.factor, 0.05, '×') + '</div>' +
    '<p class="note">Rechnet mit euren Ausgaben der letzten Monate × Preisniveau × Kurs. Preisniveau 1,2 heißt: alles 20 % teurer als heute. Steuern stecken im Netto. Alles bleibt auf dem iPhone.</p>' +
    (SET.apiKey ? '<button class="btn" id="sc-ai">Mit Mike besprechen</button>' : ''),
    root => {
      let tm = null; const save = () => { clearTimeout(tm); tm = setTimeout(() => scSave(sc), 400); };
      const redraw = () => { const box = $('#scRes', root), y = root.scrollTop; box.innerHTML = res(); root.scrollTop = y; };
      const map = {'sc-net':['net', 100], 'sc-rent':['rent', 100], 'sc-fix':['fix', 100], 'sc-zul':['zul', 100], 'sc-rate':['rate', 1], 'sc-fac':['factor', 1]};
      for (const [id, [k, mul]] of Object.entries(map)) $('#' + id, root).addEventListener('input', ev => { const v = parseFloat(String(ev.target.value).replace(',', '.'));
        sc[k] = isNaN(v) ? (k === 'net' ? null : SC_DEF[k]) : mul === 100 ? Math.round(v * 100) : Math.min(5, Math.max(0.1, v)); redraw(); save(); });
      $('#sc-cur', root).addEventListener('change', ev => { sc.cur = ev.target.value; if (sc.cur !== 'EUR' && sc.rate === 1) { const r = rateAt(sc.cur, today()); if (r) { sc.rate = Math.round(100 / r) / 100; $('#sc-rate', root).value = sc.rate; } }
        $('#sc-ratebox', root).hidden = sc.cur === 'EUR'; root.querySelectorAll('[data-unit]').forEach(u => { if (u.textContent !== '×') u.textContent = sc.cur; }); redraw(); save(); });
      root.addEventListener('change', ev => { const s = ev.target.closest('[data-scc]'); if (!s) return; const id = s.dataset.scc;
        if (s.value === 'fix') { const r = scCalc(sc).rows.find(x => x.c.id === id); sc.cats[id] = {amt:r ? r.v : 0}; } else sc.cats[id] = s.value; redraw(); save(); });
      root.addEventListener('input', ev => { const f = ev.target.closest('[data-scf]'); if (!f) return; const v = parseFloat(String(f.value).replace(',', '.')); sc.cats[f.dataset.scf] = {amt:isNaN(v) ? 0 : Math.round(v * 100)};
        const tmp = document.createElement('div'); tmp.innerHTML = res(); const h = $('#scRes .mike-head', root); if (h) { h.replaceWith(tmp.querySelector('.mike-head')); $('#scRes .sc-sum', root).replaceWith(tmp.querySelector('.sc-sum')); } save(); });
      const ai = $('#sc-ai', root); if (ai) ai.onclick = () => openAssistant(false, 'Schau dir meine Was-wäre-wenn-Rechnung an. Was fällt dir auf, und wo ist das Risiko am größten?');
    });
}
