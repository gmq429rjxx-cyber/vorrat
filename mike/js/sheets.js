// Kassabuch – Dialoge: Eintrag, Karte, Budget, Abgleich, Rückblick
'use strict';
/* ---------- sheets ---------- */
let sheetCleanup = null;
/* Fokus: beim Öffnen ins Fenster (Titel), Hintergrund gesperrt (inert), beim Schließen zurück zum Auslöser */
let sheetReturn = null;
const sheetBg = () => [$('#app'), $('.tabbar')].filter(Boolean);
/* Hintergrund folgt der Sichtbarkeit des Fensters, egal wer es schließt */
new MutationObserver(() => { const open = !$('#sheet').hidden; sheetBg().forEach(el => { el.inert = open; }); }).observe($('#sheet'), {attributes:true, attributeFilter:['hidden']});
function openSheet(title, html, mount){
  if (sheetCleanup) { try { sheetCleanup(); } catch (_) {} sheetCleanup = null; }
  const wasHidden = $('#sheet').hidden || $('#sheet').classList.contains('closing');
  if (wasHidden) { const a = document.activeElement; sheetReturn = a && a !== document.body && !a.closest('#sheet') ? a : null; }
  sheetBg().forEach(el => { el.inert = true; });
  $('#sheetTitle').textContent = title;
  $('#sheetBody').innerHTML = html;
  document.body.style.overflow = 'hidden';
  const sh = document.querySelector('.sheet'); if (sh) sh.scrollTop = 0;
  sheetEnter();
  if (mount) sheetCleanup = mount($('#sheetBody')) || null;
  enhanceDates($('#sheetBody'));
  const ae = document.activeElement;
  if (!ae || !ae.closest('#sheet') || !/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) { const t = $('#sheetTitle'); t.tabIndex = -1; t.focus({preventScroll:true}); }
}
/* Datumsfelder: eigene, saubere Anzeige („Sa., 7. Nov. 2026“), darunter das echte iOS-Feld unsichtbar fürs Auswählen */
const DPF = new Intl.DateTimeFormat('de-AT', {weekday:'short', day:'numeric', month:'short', year:'numeric'});
const DPM = new Intl.DateTimeFormat('de-AT', {month:'long', year:'numeric'});
function syncDate(inp){
  const w = inp && inp.closest('.datepick'); if (!w) return;
  const v = inp.value, l = w.querySelector('.dp-label');
  l.textContent = !v ? (inp.dataset.ph || 'Datum wählen') : inp.type === 'month' ? DPM.format(parseISO(v + '-01')) : (w.classList.contains('dp-pill') ? DPF : DAYL).format(parseISO(v));
  w.classList.toggle('dp-empty', !v);
}
function enhanceDates(root){
  root.querySelectorAll('input[type=date], input[type=month]').forEach(inp => {
    if (inp.closest('.datepick')) return;
    const pill = !!inp.closest('.datebar'), w = document.createElement('span');
    w.className = 'datepick ' + (pill ? 'qchip dp-pill' : 'input');
    w.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg><span class="dp-label"></span>';
    inp.parentNode.insertBefore(w, inp); w.appendChild(inp); inp.classList.remove('input');
    if (!inp.dataset.ph && inp.closest('.field') && /optional|bis/i.test((inp.closest('.field').querySelector('span') || {}).textContent || '')) inp.dataset.ph = 'Kein Datum';
    inp.addEventListener('input', () => syncDate(inp)); inp.addEventListener('change', () => syncDate(inp));
    syncDate(inp);
  });
}
function closeSheet(opt){
  if (sheetCleanup) { try { sheetCleanup(); } catch (_) {} sheetCleanup = null; }
  if ($('#sheet').hidden) return;
  sheetLeave(opt && opt.velocity, () => {
    const w = $('#sheet'); w.hidden = true; w.classList.remove('closing'); $('#sheetBody').innerHTML = ''; document.body.style.overflow = '';
    sheetBg().forEach(el => { el.inert = false; });
    const r = sheetReturn; sheetReturn = null;
    if (r && r.isConnected && !r.closest('[inert]') && document.activeElement && (document.activeElement === document.body || document.activeElement.closest('#sheet'))) { try { r.focus({preventScroll:true}); } catch (_) {} }
    if (S.scanQ && !S.scanQ.busy) setTimeout(() => { if (S.scanQ && !sheetOpen()) nextScan(); }, 120);
  });
}
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3800); }

const lastCard = { get(){ try { return localStorage.getItem('kb-last-card') || ''; } catch (_) { return ''; } }, set(v){ try { localStorage.setItem('kb-last-card', v); } catch (_) {} } };

function catOptions(type, sel){ return cats().filter(c => catFits(c, type)).map(c => '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + backPrefix(c, type) + esc(c.name) + '</option>').join(''); }
/* Inaktiv = "aktiv bis" liegt vor heute; Buchungen bleiben erhalten */
const isInactive = c => !!(c && c.activeUntil && c.activeUntil < today());
const activeCards = keep => S.profile.cards.filter(c => !isInactive(c) || c.id === keep);
function cardOptions(sel){ return activeCards(sel).map(c => '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + (c.last4 ? ' (' + esc(c.last4) + ')' : '') + '</option>').join('') + '<option value=""' + (!sel ? ' selected' : '') + '>Ohne Konto</option>'; }

function merchantIndex(){
  const m = new Map();
  for (const e of allEntries()) {
    if ((e.type !== 'expense' && e.type !== 'income') || !e.merchant) continue;
    const k = e.type + ':' + (normMerchant(e.merchant) || e.merchant.toLowerCase());
    const o = m.get(k) || {n:0, last:''}; o.n++;
    if ((e.date || '') >= o.last) Object.assign(o, {last:e.date || '', merchant:e.merchant, catId:e.catId, cardId:e.cardId, amount:e.amount, type:e.type});
    m.set(k, o);
  }
  return [...m.values()];
}
function topCats(type, n){
  const from = isoOf(new Date(Date.now() - 120 * 864e5)), cnt = {};
  for (const e of allEntries()) if (e.type === type && e.date >= from) cnt[e.catId] = (cnt[e.catId] || 0) + 1;
  const ranked = Object.keys(cnt).filter(id => cats().some(c => c.id === id && catFits(c, type))).sort((a, b) => cnt[b] - cnt[a]);
  for (const c of cats()) if ((c.kind === type || (type === 'income' && c.saving)) && !ranked.includes(c.id)) ranked.push(c.id);   // Erstattungs-Kategorien nur, wenn schon benutzt – sonst unter „Alle …“
  return ranked.slice(0, n);
}
function entryFormHTML(d){
  const a0 = d.fxFrom ? d.fxFrom.amount : d.amount, amt = a0 != null && a0 !== '' ? (a0 / 100).toFixed(2).replace('.', ',') : '';
  const a2 = d.fxTo ? d.fxTo.amount : d.type === 'transfer' && d.fxFrom ? d.amount : null;
  return '<form id="entryForm" class="stack" novalidate>' +
    '<div class="seg" role="radiogroup" aria-label="Art"><input type="radio" name="ftype" id="ft-exp" value="expense"' + (d.type !== 'income' && d.type !== 'transfer' ? ' checked' : '') + '><label for="ft-exp">Ausgabe</label><input type="radio" name="ftype" id="ft-inc" value="income"' + (d.type === 'income' ? ' checked' : '') + '><label for="ft-inc">Einnahme</label><input type="radio" name="ftype" id="ft-trf" value="transfer"' + (d.type === 'transfer' ? ' checked' : '') + '><label for="ft-trf">Umbuchung</label></div>' +
    '<label class="field"><span>Betrag</span><span class="amount-wrap"><b id="f-cur">€</b><input class="input amount" id="f-amount" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + esc(amt) + '"></span></label>' +
    '<div class="fxbox" id="f-fx" hidden><label class="field" id="f-amount2-f" hidden><span id="f-amount2-l">Kommt an</span><span class="amount-wrap"><b id="f-cur2">€</b><input class="input amount" id="f-amount2" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + (a2 != null ? esc((a2 / 100).toFixed(2).replace('.', ',')) : '') + '"></span></label>' +
    '<label class="field" id="f-rate-f" hidden><span id="f-rate-l">Kurs</span><input class="input" id="f-rate" inputmode="decimal" autocomplete="off"></label><p class="note" id="f-fxhint"></p></div>' +
    '<div class="field" id="f-merchant-f"' + (d.type === 'transfer' ? ' hidden' : '') + '><label for="f-merchant"><span>Händler oder Zahler</span></label><input class="input" id="f-merchant" autocomplete="off" autocorrect="off" value="' + esc(d.merchant || '') + '" placeholder="z. B. Billa"><div class="chips" id="f-sugg" aria-label="Vorschläge"></div></div>' +
    '<div class="field" id="f-cat-f"' + (d.type === 'transfer' ? ' hidden' : '') + '><label for="f-cat"><span>Kategorie</span></label><div class="chips wrap" id="f-catchips"></div><div class="catall" id="f-catall" hidden></div><div class="impact" id="f-impact" hidden></div><div id="f-split"></div><select class="visually-hidden" id="f-cat" tabindex="-1" aria-hidden="true">' + catOptions(d.type === 'income' ? 'income' : 'expense', d.catId) + '</select></div>' +
    (persons().length ? '<div class="field" id="f-pers-f"><span>Für wen</span><div class="chips wrap" id="f-perschips">' + persons().map(p => '<button type="button" class="qchip" data-pers="' + esc(p.id) + '" aria-pressed="' + (d.persons || []).includes(p.id) + '"><i class="dot" style="--c:var(--c' + (p.color % 20) + ')"></i>' + esc(p.name) + '</button>').join('') + '</div></div>' : '') +
    '<div class="formgrid"><div class="field full"><span>Datum</span><div class="datebar"><button type="button" class="qchip" data-day="0">Heute</button><button type="button" class="qchip" data-day="1">Gestern</button><input class="input" type="date" id="f-date" value="' + esc(d.date || today()) + '" aria-label="Datum"></div></div>' +
    '<div class="field full" id="f-trip-f" hidden><span>Reise</span><div class="chips wrap" id="f-tripchips"></div></div>' +
    '<div class="field full"><span id="f-card-l">' + (d.type === 'transfer' ? 'Von' : 'Konto') + '</span><div class="chips wrap" id="f-cardchips"></div><select class="visually-hidden" id="f-card" tabindex="-1" aria-hidden="true">' + cardOptions(d.cardId) + '</select></div>' +
    '<label class="field full" id="f-to-f"' + (d.type === 'transfer' ? '' : ' hidden') + '><span>Nach</span><select class="input" id="f-to">' + cardOptions(d.toCardId || '') + '</select></label>' +
    '<p class="note full" id="f-trf-note"' + (d.type === 'transfer' ? '' : ' hidden') + '>Umbuchungen zählen weder als Ausgabe noch als Einnahme, z. B. Kreditkarten-Abrechnung vom Girokonto oder Bankomat-Abhebung.</p>' +
    '<label class="field full"><span>Notiz</span><input class="input" id="f-note" autocomplete="off" value="' + esc(d.note === 'Beispiel' && d.example ? 'Beispiel' : (d.note || '')) + '"></label>' +
    (d.recurringId && S.profile.recurring.some(r => r.id === d.recurringId)
      ? '<p class="note full">Gebucht aus einem Dauerauftrag. <button type="button" class="linkbtn" data-act="rec-edit" data-id="' + esc(d.recurringId) + '">Dauerauftrag bearbeiten</button></p>'
      : '<details class="more full"' + (d.rep ? ' open' : '') + '><summary>Wiederholen</summary><label class="field" style="margin-top:8px"><span class="visually-hidden">Wiederholen</span><select class="input" id="f-rep"><option value="">Nein, einmalig</option>' + Object.entries(FREQ).map(([k, v]) => '<option value="' + k + '"' + (d.rep === k ? ' selected' : '') + '>' + v.charAt(0).toUpperCase() + v.slice(1) + ' als Dauerauftrag</option>').join('') + '</select></label><p class="note full" id="f-rep-note" hidden>Wird ab diesem Datum automatisch gebucht. Verpasste Termine bis heute werden nachgebucht.</p>') +
    '</div>' +
    (d.type !== 'transfer' ? '<details class="more"' + (d.tax || d.warrantyUntil ? ' open' : '') + ' id="f-extra"><summary>Steuer und Garantie' + (d.tax ? ' · ' + esc(TAX[d.tax]) : '') + (d.warrantyUntil ? ' · Garantie' : '') + '</summary><div class="formgrid" style="margin-top:8px">' +
      '<label class="field"><span>Für die Steuer</span><select class="input" id="f-tax"><option value="">–</option>' + Object.entries(TAX).map(([k, v]) => '<option value="' + k + '"' + (d.tax === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>Garantie bis</span><input class="input" type="date" id="f-warr" value="' + esc(d.warrantyUntil || '') + '"></label></div>' +
      '<div class="chips" style="margin-top:8px"><button type="button" class="qchip" data-warr="24">+ 2 Jahre</button><button type="button" class="qchip" data-warr="36">+ 3 Jahre</button><button type="button" class="qchip" data-warr="0">keine</button></div></details>' : '') +
    (d.receipts && d.receipts.some(r => r.blobId) ? '<div class="field"><span>Beleg</span><div class="thumbs">' + d.receipts.filter(r => r.blobId).map(r => r.pdf ? '<a class="pdftile" data-blob-link="' + esc(r.blobId) + '" target="_blank" rel="noopener">PDF</a>' : '<img alt="Beleg" data-blob="' + esc(r.blobId) + '">').join('') + '</div></div>' : '') +
    '<details class="field" id="f-items"' + (d.type === 'transfer' ? ' hidden' : '') + '><summary id="f-items-sum">' + (d.items && d.items.length ? 'Artikel (' + d.items.length + ')' : 'Artikel hinzufügen') + '</summary>' +
      '<div class="tablewrap"><table><tbody id="f-items-body"></tbody></table></div>' +
      '<div class="itemadd"><label class="visually-hidden" for="f-iname">Artikel</label><input class="input" id="f-iname" placeholder="Artikel, z. B. Trauben weiß" autocomplete="off" autocorrect="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="f-isugg">' +
      '<div class="isugg" id="f-isugg" role="listbox" aria-label="Bekannte Artikel" hidden></div>' +
      '<div class="itemadd-row"><input class="input" id="f-iqty" inputmode="decimal" value="1" aria-label="Menge"><input class="input" id="f-iprice" inputmode="decimal" placeholder="Preis" aria-label="Preis gesamt in Euro">' +
      '<select class="input" id="f-igrp" aria-label="Warengruppe">' + ITEM_GROUPS.map(g => '<option' + (g === 'Sonstiges' ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select></div>' +
      '<button type="button" class="btn small" id="f-iadd">+ Artikel hinzufügen</button><p class="note" id="f-isum" aria-live="polite"></p></div></details>' +
    (d.fx && d.fx.original ? '<p class="note">Fremdwährung: ' + esc(d.fx.original) + (d.fx.markup ? ' · Kursaufschlag ' + esc(String(d.fx.markup).replace('.', ',')) + ' %' : '') + '</p>' : '') +
    '<p class="note" id="f-err" role="alert" hidden></p>' +
    (d.id && S.entries.has(d.id) ? '<p class="note" style="margin:0;text-align:center">ID ' + txId(d) + '</p>' : '') + '<div id="f-confirm"></div><div class="formfoot"><div class="btnrow"><button type="submit" class="btn primary grow" id="f-save">Speichern</button>' + (d.id && S.entries.has(d.id) ? '<button type="button" class="btn danger" id="f-del">Löschen</button>' : '') + '</div></div></form>';
}
function mountEntryForm(root, draft, opts){
  opts = opts || {};
  /* Reise: neue Ausgaben im Zeitraum einer Reise werden ihr automatisch zugeordnet, bis man selbst wählt */
  let tripSel = draft.tripId || '', tripAuto = !(draft.id && S.entries.has(draft.id)) && !draft.tripId;
  hydrateBlobs(root);
  const form = $('#entryForm', root);
  const typeVal = () => (form.querySelector('input[name="ftype"]:checked') || {}).value || 'expense';
  const syncType = () => {
    const t = typeVal(), tr = t === 'transfer';
    $('#f-to-f', root).hidden = !tr; $('#f-trf-note', root).hidden = !tr; $('#f-cat-f', root).hidden = tr; $('#f-merchant-f', root).hidden = tr; $('#f-items', root).hidden = tr;
    $('#f-card-l', root).textContent = tr ? 'Von' : 'Konto'; renderCardChips();
    parts = [];
    if (!tr) { $('#f-cat', root).innerHTML = catOptions(t, t === 'income' ? 'einnahmen' : 'sonstiges'); renderCatChips(); renderSugg(); }
    renderTrips(); renderImpact();
  };
  /* Schnelleingabe: häufige Kategorien als Chips, Händler-Vorschläge aus der eigenen Historie */
  const idx = merchantIndex();
  const amountEl = $('#f-amount', root), merchEl = $('#f-merchant', root), catEl = $('#f-cat', root), cardEl = $('#f-card', root);
  function renderCatChips(){
    const t = typeVal(); if (t === 'transfer') return;
    const top = topCats(t, 6), cur = catEl.value;
    if (cur && !top.includes(cur)) top.unshift(cur);
    const chip = id => { const c = catById(id); return '<button type="button" class="qchip" data-cat="' + esc(id) + '" aria-pressed="' + (id === cur) + '"><i class="dot" style="--c:var(--c' + (c.color % 20) + ')"></i>' + backPrefix(c, t) + esc(c.name) + '</button>'; };
    const all = $('#f-catall', root), open = !all.hidden;
    $('#f-catchips', root).innerHTML = top.slice(0, 6).map(chip).join('') + '<button type="button" class="qchip" id="f-catmore" aria-expanded="' + open + '">' + (open ? 'Weniger' : 'Alle …') + '</button>';
    renderSplit();
    if (open) {
      const gOf = c => t === 'income' && c.kind === 'expense' ? (c.saving ? 'Entnahme aus dem Ersparten' : 'Erstattung einer Ausgabe') : (c.group || '');
      const list = cats().filter(c => catFits(c, t) && c.kind === t).concat(cats().filter(c => catFits(c, t) && c.kind !== t)), order = (S.profile.groups || []).concat([...new Set(list.map(gOf))]).filter((g, i, a) => a.indexOf(g) === i && list.some(c => gOf(c) === g));
      all.innerHTML = order.map(g => { const cs = list.filter(c => gOf(c) === g); return cs.length ? '<div><h4>' + esc(g || (t === 'income' ? 'Einnahmen' : 'Weitere')) + '</h4><div class="chips wrap" style="margin-top:6px">' + cs.map(c => chip(c.id)).join('') + '</div></div>' : ''; }).join('');
    }
  }
  function renderTrips(){
    const f = $('#f-trip-f', root); if (!f) return;
    const t = typeVal(), on = tripsOn($('#f-date', root).value || today());
    if (tripAuto) tripSel = t === 'expense' && on.length ? on[0].id : '';
    const d0 = $('#f-date', root).value || today(), soon = (S.profile.trips || []).filter(x => x.from > d0 && dayDiff(x.from, d0) <= 365).sort((a, b) => a.from.localeCompare(b.from)).slice(0, 3);   // kommende Reisen: Hotel oder Flug im Voraus
    const cur = tripById(tripSel), list = on.concat(soon.filter(x => !on.includes(x))); if (cur && !list.includes(cur)) list.push(cur);
    f.hidden = t === 'transfer' || !list.length;
    const chip = (id, name) => '<button type="button" class="qchip" data-trip="' + esc(id) + '" aria-pressed="' + (tripSel === id) + '">' + esc(name) + '</button>';
    $('#f-tripchips', root).innerHTML = list.map(x => chip(x.id, '✈ ' + x.name)).join('') + chip('', 'Keine');
  }
  function renderImpact(){
    const box = $('#f-impact', root); if (!box) return;
    const tr = typeVal() !== 'transfer' && tripById(tripSel);
    if (tr) {
      const amt = Math.abs(toCents(amountEl.value) || 0), sign = typeVal() === 'income' ? -1 : 1, sp = tripEntries(tr).filter(e => e.id !== draft.id).reduce((a, e) => a + (e.type === 'expense' ? e.amount : isRefund(e) ? -e.amount : 0), 0), after = sp + sign * amt, b = tr.budget, tc = catById(tripCat(tr) || '');
      box.hidden = false; box.className = 'impact' + (b ? ' ' + (after > b ? 'bad' : 'ok') : '');
      box.innerHTML = b ? '<span>✈ ' + esc(tr.name) + (amt ? ' danach' : '') + ': ' + money0(after) + ' / ' + money0(b) + '</span><b>' + (b - after >= 0 ? 'noch ' + money0(b - after) : money0(after - b) + ' drüber') + '</b>' : '<span>Zählt zur Reise ' + esc(tr.name) + (tc && tc.id ? ' (Budget ' + esc(tc.name) + ')' : '') + '</span>';
      return;
    }
    const cid = catEl.value, c = catById(cid), b = pl($('#f-date', root).value || today()).budgets[cid];
    const back = typeVal() === 'income' && c && c.kind === 'expense' && !c.saving;   // Erstattung senkt das Budget
    if ((typeVal() !== 'expense' && !back) || !b || !c || c.saving) { box.hidden = true; return; }
    const k = mkey($('#f-date', root).value || today()), amt = Math.max(0, Math.abs(toCents(amountEl.value) || 0) - partSum());
    const sp = spentByCat(forBudget(entriesIn(k).filter(e => e.id !== draft.id)))[cid] || 0;
    const after = back ? sp - amt : sp + amt, st = catState(c, after, b, paceOf(k)), left = b - after;
    box.hidden = false; box.className = 'impact ' + (st === 'done' ? 'ok' : st === 'open' ? '' : st);
    box.innerHTML = '<span>' + esc(c.name) + (amt ? ' danach' : '') + ': ' + money0(after) + ' / ' + money0(b) + '</span><b>' + (left >= 0 ? 'noch ' + money0(left) : money0(-left) + ' drüber') + '</b>';
  }
  /* Aufteilung auf mehrere Kategorien: die gewählte Kategorie behält den Rest, jede Zeile darunter ist ein Teil für eine andere Kategorie */
  const items = draft.items || (draft.items = []);
  /* Artikel-Liste: aus dem Beleg gelesen oder von Hand ergänzt; von Hand ergänzte lassen sich wieder entfernen */
  function renderItems(){
    const sumEl = $('#f-items-sum', root); if (sumEl) sumEl.textContent = items.length ? 'Artikel (' + items.length + ')' : 'Artikel hinzufügen';
    const body = $('#f-items-body', root); if (!body) return;
    body.innerHTML = items.map((i, n) => '<tr><td style="white-space:normal">' + esc(i.n) + (i.q !== 1 ? ' <span class="muted">×' + esc(String(i.q).replace('.', ',')) + '</span>' : '') + '</td><td class="muted" data-icell="' + n + '">' + esc(i.g) + '</td><td class="r">' + money(i.t) +
      (i.manual ? ' <button type="button" class="ixdel" data-idel="' + n + '" aria-label="' + esc(i.n) + ' entfernen">×</button>' : '') + '</td></tr>').join('');
    const tot = Math.abs(toCents(amountEl.value) || 0), sum = items.reduce((a, i) => a + (i.t || 0), 0), note = $('#f-isum', root);
    if (note) { note.classList.toggle('badtxt', tot > 0 && sum > tot); note.textContent = !items.length ? 'Tippe einen Artikel. Bekannte Artikel schlägt Mike vor, damit nichts doppelt angelegt wird.' : 'Artikel ergeben ' + money(sum) + (tot ? ' von ' + money(tot) + (sum > tot ? ', mehr als der Betrag.' : sum < tot ? ', ' + money(tot - sum) + ' ohne Artikel.' : '.') : '.'); }
  }
  {
    const idx = itemIndex(), nameEl = $('#f-iname', root), qtyEl = $('#f-iqty', root), priceEl = $('#f-iprice', root), grpEl = $('#f-igrp', root), box = $('#f-isugg', root);
    let sugg = [], picked = null, grpTouched = false;
    const hide = () => { box.hidden = true; box.innerHTML = ''; nameEl.setAttribute('aria-expanded', 'false'); };
    const fillPrice = () => { if (!picked || !picked.last) return; const q = num(qtyEl.value) || 1; priceEl.value = (Math.round(picked.last.t / (picked.last.q || 1) * q) / 100).toFixed(2).replace('.', ','); };
    nameEl.addEventListener('input', () => {
      picked = null; sugg = itemSuggest(idx, nameEl.value);
      if (!grpTouched) { const g = learnedGroup(nameEl.value); grpEl.value = g || 'Sonstiges'; }
      if (!sugg.length) return hide();
      box.innerHTML = '<p class="isugg-h">Schon bekannt:</p>' + sugg.map((x, i) => '<button type="button" role="option" class="isug" data-sug="' + i + '"><span>' + esc(x.name) + '</span><span class="muted">' + esc(x.g) + (x.last ? ', zuletzt ' + money(Math.round(x.last.t / (x.last.q || 1))) : '') + '</span></button>').join('');
      box.hidden = false; nameEl.setAttribute('aria-expanded', 'true');
    });
    box.addEventListener('click', ev => { const b = ev.target.closest('[data-sug]'); if (!b) return; picked = sugg[Number(b.dataset.sug)]; nameEl.value = picked.name; grpEl.value = picked.g; grpTouched = false; fillPrice(); hide(); priceEl.focus(); });
    nameEl.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !box.hidden) { ev.stopPropagation(); hide(); } });
    qtyEl.addEventListener('input', fillPrice);
    grpEl.addEventListener('change', () => { grpTouched = true; });
    $('#f-iadd', root).addEventListener('click', () => {
      const n = nameEl.value.trim().replace(/\s+/g, ' ').slice(0, 60), q = Math.max(0.001, num(qtyEl.value) || 1), t = toCents(priceEl.value);
      if (!n) { nameEl.focus(); return toast('Bitte einen Artikel eintippen.'); }
      if (!(t > 0)) { priceEl.focus(); return toast('Bitte den Preis eintragen.'); }
      const g = grpEl.value || 'Sonstiges';
      items.push({n, raw:'', g, q, t, k:'item', manual:true});
      if (g !== 'Sonstiges' && g !== learnedGroup(n)) learnItemGroup(n, g);
      nameEl.value = ''; qtyEl.value = '1'; priceEl.value = ''; grpEl.value = 'Sonstiges'; picked = null; grpTouched = false; hide();
      renderItems(); renderSplit(); nameEl.focus();
    });
    root.addEventListener('click', ev => { const d = ev.target.closest('[data-idel]'); if (!d) return; items.splice(Number(d.dataset.idel), 1); renderItems(); renderSplit(); });
    amountEl.addEventListener('input', () => renderItems());
  }
  renderItems();
  let parts = isSplit(draft) ? catShares(draft).filter(p => p[0] !== draft.catId).map(([catId, amount]) => ({catId, amount})) : [];
  function partSum(){ const main = catEl.value; return typeVal() === 'expense' && splitCat(main) ? parts.reduce((a, p) => a + (p.catId !== main && p.amount > 0 ? p.amount : 0), 0) : 0; }
  function splitNote(){
    const n = $('#f-split-rest', root); if (!n) return;
    const total = Math.abs(toCents(amountEl.value) || 0), rest = total - partSum(), bad = total > 0 && rest <= 0;
    n.classList.toggle('badtxt', bad);
    n.textContent = !total ? 'Erst oben den Betrag eingeben.' : bad ? 'Die Teile ergeben mehr als den Betrag.' : catById(catEl.value).name + ' behält ' + money(rest) + '.';
  }
  function renderSplit(){
    const box = $('#f-split', root), main = catEl.value, on = typeVal() === 'expense' && splitCat(main);
    parts = parts.filter(p => p.catId !== main);
    const active = on && parts.length > 0;
    const opts = sel => '<option value="">Kategorie …</option>' + splitCats().filter(c => c.id !== main).map(c => '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
    box.innerHTML = !on ? '' : (active ? '<div class="splitbox">' + parts.map((p, i) => '<div class="splitrow"><select class="input" data-sp-cat="' + i + '" aria-label="Kategorie Teil ' + (i + 1) + '">' + opts(p.catId) + '</select><input class="input" data-sp-amt="' + i + '" inputmode="decimal" autocomplete="off" placeholder="0,00" aria-label="Betrag Teil ' + (i + 1) + '" value="' + (p.amount ? (p.amount / 100).toFixed(2).replace('.', ',') : '') + '"><button type="button" class="iconbtn" data-sp-del="' + i + '" aria-label="Teil ' + (i + 1) + ' entfernen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>').join('') + '<p class="note" id="f-split-rest"></p></div>' : '') +
      '<div class="chips wrap"><button type="button" class="qchip" id="f-split-add">' + (active ? '+ weiterer Teil' : 'Auf mehrere Kategorien aufteilen') + '</button>' + (items.some(it => it.t > 0) ? '<button type="button" class="qchip" id="f-split-items">Nach Artikeln aufteilen</button>' : '') + (active ? '<button type="button" class="qchip" id="f-split-off">Nicht aufteilen</button>' : '') + '</div>';
    /* Artikel-Liste: solange aufgeteilt ist, lässt sich jeder Artikel einer Kategorie zuordnen */
    root.querySelectorAll('[data-icell]').forEach(td => { const it = items[Number(td.dataset.icell)]; if (!it) return;
      const grp = '<select class="isel" data-igrp="' + td.dataset.icell + '" aria-label="Warengruppe für ' + esc(it.n) + '">' + ITEM_GROUPS.map(g => '<option' + (g === (it.g || 'Sonstiges') ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select>';
      if (active && it.t > 0) { const cur = splitCat(it.c) ? it.c : main; td.innerHTML = '<div class="icats">' + grp + '<select class="isel" data-item="' + td.dataset.icell + '" aria-label="Kategorie für ' + esc(it.n) + '">' + splitCats().map(c => '<option value="' + esc(c.id) + '"' + (c.id === cur ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select></div>'; }
      else if (active && it.t < 0) td.textContent = splitCat(it.c) ? catById(it.c).name : 'anteilig';
      else td.innerHTML = grp; });
    splitNote(); renderImpact();
  }
  /* Teile aus den Artikeln neu berechnen; guess = fehlende Artikel-Kategorien aus der Warengruppe ableiten */
  function splitByItems(guess){
    const main = catEl.value, had = items.map(it => it.c);
    pinItemCats(items, main, guess);
    const sp = splitFromItems(items, Math.abs(toCents(amountEl.value) || 0), main);
    if (sp) { catEl.value = sp[0].catId; parts = sp.slice(1); }
    else if (guess) { items.forEach((it, i) => { if (had[i] == null) delete it.c; else it.c = had[i]; }); toast(Math.abs(toCents(amountEl.value) || 0) ? 'Alle Artikel gehören zu einer Kategorie.' : 'Erst den Betrag eingeben.'); return; }
    else { const one = items.find(it => it.t > 0 && splitCat(it.c)); if (one) catEl.value = one.c; parts = []; }
    renderCatChips();
  }
  $('#f-split', root).addEventListener('click', ev => {
    const d = ev.target.closest('[data-sp-del]');
    if (d) parts.splice(Number(d.dataset.spDel), 1);
    else if (ev.target.closest('#f-split-add')) parts.push({catId:'', amount:0});
    else if (ev.target.closest('#f-split-off')) parts = [];
    else if (ev.target.closest('#f-split-items')) return splitByItems(true);
    else return;
    renderSplit();
    if (ev.target.closest('#f-split-add')) { const s = root.querySelector('[data-sp-cat="' + (parts.length - 1) + '"]'); if (s) s.focus(); }
  });
  $('#f-split', root).addEventListener('change', ev => { const s = ev.target.closest('[data-sp-cat]'); if (s) parts[Number(s.dataset.spCat)].catId = s.value; });
  $('#f-split', root).addEventListener('input', ev => { const a = ev.target.closest('[data-sp-amt]'); if (!a) return; parts[Number(a.dataset.spAmt)].amount = Math.abs(toCents(a.value) || 0); splitNote(); renderImpact(); });
  root.addEventListener('change', ev => { const s = ev.target.closest('[data-item]'); if (!s) return; items[Number(s.dataset.item)].c = s.value; splitByItems(false); });
  /* Warengruppe eines Artikels von Hand ändern; Mike merkt sich das für den nächsten Beleg */
  root.addEventListener('change', ev => { const s = ev.target.closest('[data-igrp]'); if (!s) return; const it = items[Number(s.dataset.igrp)]; if (!it) return;
    it.g = s.value; learnItemGroup(it.n, s.value); });
  /* Fremdwährung: Betrag in der Währung des Kontos, Umbuchung zwischen Währungen mit zwei Beträgen, Kurs aus Belegen */
  const parseRate = v => { const r = parseFloat(String(v || '').replace(',', '.')); return r > 0 && r < 100 ? r : null; };
  function fxState(){
    const tr = typeVal() === 'transfer', A = cardCur(cardById(cardEl.value)), B = tr ? cardCur(cardById($('#f-to', root).value)) : null;
    const two = !!(tr && B && B !== A), needRate = A !== 'EUR' && !(two && B === 'EUR'), date = $('#f-date', root).value || today();
    return {tr, A, B, two, needRate, date, known:needRate ? rateAt(A, date) : null};
  }
  let rateTouched = false;
  function fxSync(){
    const f = fxState(), box = $('#f-fx', root); if (!box) return;
    setSym($('#f-cur', root), f.A);
    box.hidden = !(f.two || f.needRate);
    $('#f-amount2-f', root).hidden = !f.two; if (f.two) { setSym($('#f-cur2', root), f.B); $('#f-amount2-l', root).textContent = 'Kommt an in ' + f.B; }
    $('#f-rate-f', root).hidden = !f.needRate;
    if (f.needRate) { $('#f-rate-l', root).textContent = 'Kurs: 1 ' + f.A + ' = … €'; if (!rateTouched) $('#f-rate', root).value = f.known ? String(f.known).replace('.', ',') : ''; }
    const a = Math.abs(toCents(amountEl.value) || 0), b = Math.abs(toCents($('#f-amount2', root).value) || 0), r = parseRate($('#f-rate', root).value);
    $('#f-fxhint', root).textContent = f.two && (f.A === 'EUR' || f.B === 'EUR') && a && b ? 'Kurs aus dieser Umbuchung: 1 ' + (f.A === 'EUR' ? f.B : f.A) + ' = ' + (f.A === 'EUR' ? a / b : b / a).toFixed(4).replace('.', ',') + ' € – Mike merkt ihn sich.'
      : f.needRate ? (r && a ? '≈ ' + money(Math.round(a * r)) + (f.known && !rateTouched ? ' · Kurs aus deinen Belegen' : '') : 'Noch kein Kurs bekannt: bitte eintragen. Am besten aus einer Umbuchung oder dem Beleg.') : '';
  }
  form.addEventListener('input', ev => { if (ev.target.id === 'f-rate') rateTouched = true; fxSync(); });
  form.addEventListener('change', () => fxSync());
  form.addEventListener('click', () => setTimeout(fxSync, 0));
  function renderCardChips(){
    const cur = cardEl.value;
    $('#f-cardchips', root).innerHTML = activeCards(cur).map(c => '<button type="button" class="qchip" data-card="' + esc(c.id) + '" aria-pressed="' + (c.id === cur) + '"><i class="cardglyph" style="--c:var(--c' + (c.color % 20) + ');width:18px;height:12px;border-radius:3px"></i>' + esc(c.name) + '</button>').join('') +
      (typeVal() === 'transfer' ? '' : '<button type="button" class="qchip" data-card="" aria-pressed="' + (!cur) + '">Ohne</button>');
  }
  function renderDay(){ renderTrips(); renderImpact(); syncDate($('#f-date', root)); const v = $('#f-date', root).value; root.querySelectorAll('[data-day]').forEach(b => { const d = new Date(); d.setDate(d.getDate() - Number(b.dataset.day)); b.setAttribute('aria-pressed', String(isoOf(d) === v)); }); }
  function renderSugg(){
    const t = typeVal(), q = merchEl.value.trim().toLowerCase();
    let list = idx.filter(m => m.type === t);
    if (q) list = list.filter(m => m.merchant.toLowerCase().includes(q) && m.merchant.toLowerCase() !== q);
    list = list.sort((a, b) => b.n - a.n || (b.last || '').localeCompare(a.last || '')).slice(0, 6);
    $('#f-sugg', root).innerHTML = (q || !draft.id) ? list.map((m, i) => '<button type="button" class="qchip" data-sugg="' + i + '">' + esc(m.merchant) + ' <small>' + money(m.amount) + '</small></button>').join('') : '';
    $('#f-sugg', root).onclick = ev => {
      const b = ev.target.closest('[data-sugg]'); if (!b) return;
      const m = list[Number(b.dataset.sugg)];
      merchEl.value = m.merchant;
      if (cats().some(c => c.id === m.catId && catFits(c, t))) catEl.value = m.catId;
      if (m.cardId && cardById(m.cardId)) cardEl.value = m.cardId;
      renderCatChips(); renderCardChips(); $('#f-sugg', root).innerHTML = '';
      if (!amountEl.value.trim()) { amountEl.value = (m.amount / 100).toFixed(2).replace('.', ','); amountEl.focus(); amountEl.select(); }
    };
  }
  const pickCat = ev => { if (ev.target.closest('#f-catmore')) { $('#f-catall', root).hidden = !$('#f-catall', root).hidden; renderCatChips(); return; } const b = ev.target.closest('[data-cat]'); if (!b) return; catEl.value = b.dataset.cat; $('#f-catall', root).hidden = true; renderCatChips(); };
  $('#f-catchips', root).addEventListener('click', pickCat); $('#f-catall', root).addEventListener('click', pickCat);
  $('#f-cardchips', root).addEventListener('click', ev => { const b = ev.target.closest('[data-card]'); if (!b) return; cardEl.value = b.dataset.card; renderCardChips(); });
  root.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => { const d = new Date(); d.setDate(d.getDate() - Number(b.dataset.day)); $('#f-date', root).value = isoOf(d); renderDay(); }));
  $('#f-date', root).addEventListener('change', renderDay);
  catEl.addEventListener('change', renderCatChips);
  merchEl.addEventListener('input', renderSugg);
  merchEl.addEventListener('change', () => {
    const v = merchEl.value.trim().toLowerCase(), m = idx.find(x => x.type === typeVal() && x.merchant.toLowerCase() === v);
    if (m && !draft.id) { if (cats().some(c => c.id === m.catId)) catEl.value = m.catId; if (m.cardId && cardById(m.cardId)) cardEl.value = m.cardId; renderCatChips(); renderCardChips(); }
  });
  renderCatChips(); renderSugg(); renderCardChips(); renderDay(); fxSync();
  amountEl.addEventListener('input', () => { splitNote(); renderImpact(); });
  $('#f-tripchips', root).addEventListener('click', ev => { const b = ev.target.closest('[data-trip]'); if (!b) return; tripSel = b.dataset.trip; tripAuto = false; renderTrips(); renderImpact(); });
  const pc = $('#f-perschips', root);
  if (pc) {
    pc.addEventListener('click', ev => { const b = ev.target.closest('[data-pers]'); if (!b) return; b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); pc.dataset.touched = '1'; });
    const mi = $('#f-merchant', root); if (mi && !draft.id) mi.addEventListener('change', () => { if (pc.dataset.touched) return; const ids = personsFor(mi.value); pc.querySelectorAll('[data-pers]').forEach(b => b.setAttribute('aria-pressed', String(ids.includes(b.dataset.pers)))); });
  }
  root.querySelectorAll('[data-warr]').forEach(b => b.addEventListener('click', () => { const m = Number(b.dataset.warr), w = $('#f-warr', root); if (!m) { w.value = ''; syncDate(w); return; } const d0 = parseISO($('#f-date', root).value || today()); d0.setMonth(d0.getMonth() + m); w.value = isoOf(d0); syncDate(w); }));
  const repEl = $('#f-rep', root);
  if (repEl) { const sr = () => { $('#f-rep-note', root).hidden = !repEl.value; }; repEl.addEventListener('change', sr); sr(); }
  form.querySelectorAll('input[name="ftype"]').forEach(r => r.addEventListener('change', syncType));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const err = $('#f-err', root);
    const cents = toCents($('#f-amount', root).value);
    if (cents == null || cents === 0) { err.hidden = false; err.textContent = 'Bitte einen Betrag eingeben, z. B. 12,50.'; $('#f-amount', root).focus(); return; }
    const date = $('#f-date', root).value;
    if (!validISO(date)) { err.hidden = false; err.textContent = 'Bitte ein gültiges Datum wählen.'; return; }
    const type = typeVal();
    if (type === 'transfer') {
      const a = $('#f-card', root).value, b = $('#f-to', root).value;
      if (!a || !b) { err.hidden = false; err.textContent = 'Für eine Umbuchung bitte beide Konten wählen.'; return; }
      if (a === b) { err.hidden = false; err.textContent = 'Von- und Nach-Konto müssen verschieden sein.'; return; }
    }
    /* Aufteilung prüfen: jede Zeile braucht Kategorie und Betrag, die Hauptkategorie muss etwas behalten */
    const main = $('#f-cat', root).value, split = new Map();
    if (type === 'expense' && splitCat(main)) {
      const rows = parts.filter(p => p.catId || p.amount > 0);
      if (rows.some(p => !p.catId || !(p.amount > 0))) { err.hidden = false; err.textContent = 'Bitte bei jedem Teil der Aufteilung Kategorie und Betrag angeben.'; return; }
      for (const p of rows) if (p.catId !== main && splitCat(p.catId)) split.set(p.catId, (split.get(p.catId) || 0) + p.amount);
      if ([...split.values()].reduce((a, v) => a + v, 0) >= Math.abs(cents)) { err.hidden = false; err.textContent = 'Die Teile der Aufteilung ergeben mehr als den Betrag.'; return; }
    }
    /* Fremdwährung prüfen und in Euro umrechnen */
    const fs = fxState(), aAbs = Math.abs(cents), bAbs = Math.abs(toCents($('#f-amount2', root).value) || 0), rIn = parseRate($('#f-rate', root).value);
    let eurAmt = aAbs, fxFrom = null, fxTo = null, learn = null;
    if (fs.A !== 'EUR' || fs.two) {
      if (fs.two && !bAbs) { err.hidden = false; err.textContent = 'Bitte eingeben, wie viel in ' + fs.B + ' ankommt.'; $('#f-amount2', root).focus(); return; }
      if (fs.A !== 'EUR') fxFrom = {cur:fs.A, amount:aAbs};
      if (fs.tr && fs.B && fs.B !== 'EUR') fxTo = {cur:fs.B, amount:fs.two ? bAbs : aAbs};
      if (fs.A === 'EUR') { eurAmt = aAbs; if (fs.two) learn = {cur:fs.B, eur:aAbs / bAbs, src:'umbuchung'}; }
      else if (fs.two && fs.B === 'EUR') { eurAmt = bAbs; learn = {cur:fs.A, eur:bAbs / aAbs, src:'umbuchung'}; }
      else { const r = rIn || fs.known; if (!r) { err.hidden = false; err.textContent = 'Bitte den Kurs eintragen: wie viel Euro ist 1 ' + fs.A + '?'; $('#f-rate', root).focus(); return; }
        eurAmt = Math.round(aAbs * r); if (rateTouched && rIn) learn = {cur:fs.A, eur:rIn, src:'manuell'}; }
    }
    err.hidden = true;
    const btn = $('#f-save', root); btn.disabled = true; btn.textContent = 'Speichert …';
    const e = Object.assign({}, draft, {
      id:draft.id || newId(), type, amount:eurAmt, date, cardId:$('#f-card', root).value || '', note:$('#f-note', root).value.trim()
    });
    delete e.fxFrom; delete e.fxTo; if (fxFrom) e.fxFrom = fxFrom; if (fxTo) e.fxTo = fxTo;
    if (type === 'transfer') { e.toCardId = $('#f-to', root).value; e.catId = ''; e.merchant = ''; delete e.tax; delete e.warrantyUntil; }
    else { delete e.toCardId; e.catId = $('#f-cat', root).value; e.merchant = $('#f-merchant', root).value.trim(); }
    if (type !== 'transfer' && persons().length) { const ps = [...root.querySelectorAll('#f-perschips [aria-pressed="true"]')].map(b => b.dataset.pers); if (ps.length) e.persons = ps; else delete e.persons; }
    if (type === 'transfer') delete e.persons;
    if (type !== 'transfer' && tripById(tripSel)) { e.tripId = tripSel; delete e.tripCheck; if (e.tripSkip === tripSel) delete e.tripSkip; }
    else { const skip = draft.tripId || (tripsOn(date)[0] || {}).id; delete e.tripId; delete e.tripCheck; if (skip && type !== 'transfer') e.tripSkip = skip; }
    applySplit(e, split.size ? [{catId:e.catId, amount:e.amount - [...split.values()].reduce((a, v) => a + v, 0)}].concat([...split].map(([catId, amount]) => ({catId, amount}))).sort((a, b) => b.amount - a.amount) : null);
    if (!e.items || !e.items.length) delete e.items;
    if (!e.splits && e.items) e.items = e.items.map(it => { const o = Object.assign({}, it); delete o.c; return o; });   // ohne Aufteilung gilt allein die Kategorie der Buchung
    if (type !== 'transfer') { const tx = $('#f-tax', root), wa = $('#f-warr', root); if (tx) { if (tx.value) e.tax = tx.value; else delete e.tax; } if (wa) { if (wa.value) e.warrantyUntil = wa.value; else delete e.warrantyUntil; } }
    if (e.example && e.note !== 'Beispiel') delete e.example;
    const rep = repEl ? repEl.value : '';
    try {
      if (opts.beforeSave) await opts.beforeSave(e, btn);
      if (e.merchant && e.persons && e.persons.length && e.type !== 'transfer') { const k = pKey(e.merchant), cur = (S.profile.personAlias || {})[k]; if (!cur || cur.join() !== e.persons.join()) { const p = clean(S.profile); p.personAlias = p.personAlias || {}; p.personAlias[k] = e.persons; await saveProfile(p); } }
      if (rep) {
        const rule = {id:'r-' + newId(), type:e.type, amount:e.amount, catId:e.catId || '', cardId:e.cardId, toCardId:e.toCardId || null, merchant:e.merchant || '', note:e.note || '', freq:rep, day:rep === 'weekly' ? null : parseISO(e.date).getDate(), startDate:e.date, lastBooked:e.date, endDate:null, active:true};
        e.recurringId = rule.id; e.importKey = 'rec:' + rule.id + ':' + e.date;
        const p = clean(S.profile); p.recurring.push(rule); await saveProfile(p);
      }
      await saveEntry(e);
      if (learn) { const p = clean(S.profile); addRate(p, learn.cur, e.date, learn.eur, learn.src); await saveProfile(p); }
      if (rep) await bookDue(true);
      if (e.cardId) lastCard.set(e.cardId);
      closeSheet();
      toast(opts.savedMsg || 'Gespeichert'); haptic();
    } catch (x) {
      err.hidden = false; err.textContent = writeErr(x); btn.disabled = false; btn.textContent = 'Speichern';
    }
  });
  const del = $('#f-del', root);
  if (del) del.addEventListener('click', () => {
    $('#f-confirm', root).innerHTML = '<div class="confirm"><strong>Buchung löschen?</strong><div class="btnrow"><button type="button" class="btn danger small" id="f-del-yes">Löschen</button><button type="button" class="btn small" id="f-del-no">Behalten</button></div></div>';
    $('#f-del-no', root).onclick = () => { $('#f-confirm', root).innerHTML = ''; };
    $('#f-del-yes', root).onclick = async () => { try { await deleteEntry(draft.id); closeSheet(); toast('Gelöscht'); } catch (x) { toast(writeErr(x)); } };
  });
}
/* Herkunft einer Buchung: Bank-PDF, Bon, Apple Pay, manuell */
const hasBank = e => !!(e.bankKeys && e.bankKeys.length);
const hasBon = e => !!((e.receipts && e.receipts.length) || (e.items && e.items.length));
function originTxt(e){ const t = []; if (hasBank(e)) t.push('Bank-PDF'); if (hasBon(e)) t.push('Beleg'); if (!t.length) t.push(e.source === 'applepay' ? 'Apple Pay' : 'manuell'); return t.join(' + '); }
const TAX = {wk:'Werbungskosten', sa:'Sonderausgaben', agb:'Außergewöhnliche Belastung', kb:'Kinderbetreuung'};
function openTaxList(year){
  const l = allEntries().filter(e => e.tax && e.date.startsWith(year)).sort((a, b) => a.date.localeCompare(b.date));
  const sum = {}; for (const e of l) sum[e.tax] = (sum[e.tax] || 0) + (e.type === 'income' ? -e.amount : e.amount);
  openSheet('Steuerbelege ' + year,
    (l.length ? '<div class="facts">' + Object.keys(TAX).filter(k => sum[k]).map(k => '<div><span>' + TAX[k] + '</span><strong>' + money(sum[k]) + '</strong></div>').join('') + '</div>' +
      '<div class="list">' + l.map(e => entryRow(e, true)).join('') + '</div><button class="btn primary w100" id="tx-csv">Als CSV exportieren</button>' : '<div class="list"><div class="empty">Noch keine Belege für ' + year + ' markiert. In der Buchung unter „Steuer und Garantie“ auswählen.</div></div>') +
    '<p class="note">Für die Arbeitnehmerveranlagung in FinanzOnline. Spenden und Kirchenbeitrag melden die Organisationen meist selbst ans Finanzamt. Belege aufbewahren – das Finanzamt kann sie anfordern; die Fotos liegen bei der Buchung und im Backup.</p>',
    root => { const b = $('#tx-csv', root); if (b) b.onclick = () => { const rows = [['ID', 'Datum', 'Art', 'Händler', 'Betrag', 'Notiz']].concat(l.map(e => [txId(e), e.date, TAX[e.tax], e.merchant || '', ((e.type === 'income' ? -e.amount : e.amount) / 100).toFixed(2).replace('.', ','), e.note || ''])); deliverFile('steuerbelege-' + year + '.csv', '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n'), 'text/csv'); }; });
}
function warrantyList(){ const t = today(); return allEntries().filter(e => e.warrantyUntil && e.warrantyUntil >= t).sort((a, b) => a.warrantyUntil.localeCompare(b.warrantyUntil)); }
function openWarranties(){
  const l = warrantyList();
  openSheet('Garantien', (l.length ? '<div class="list">' + l.map(e => '<button class="row" data-act="edit" data-id="' + esc(e.id) + '">' + badge(catById(e.catId)) + '<span class="row-main"><span class="row-title">' + esc(e.merchant || catById(e.catId).name) + (e.note ? ' · ' + esc(e.note) : '') + '</span><span class="row-sub">gekauft ' + esc(DAYL.format(parseISO(e.date))) + ' · bis ' + esc(DAYL.format(parseISO(e.warrantyUntil))) + '</span></span><span class="row-amt">' + money(e.amount) + '<small>' + Math.max(0, dayDiff(e.warrantyUntil, today())) + ' Tage</small></span></button>').join('') + '</div>' : '<div class="list"><div class="empty">Keine laufenden Garantien. In der Buchung unter „Steuer und Garantie“ eintragen; beim Scan schlägt die KI sie für Elektronik und Geräte vor.</div></div>') +
    '<p class="note">In der EU gilt beim Händler mindestens 2 Jahre Gewährleistung. Die Erinnerung erscheint 60 Tage vor Ablauf in der Übersicht.</p>');
}
function originHTML(e){
  const disc = entryDiscount(e);
  const chips = (hasBank(e) ? '<span class="chip ok">Bank-PDF</span>' : '') + (hasBon(e) ? '<span class="chip ok">Beleg</span>' : '') + (!hasBank(e) && !hasBon(e) ? '<span class="chip info">' + esc(originTxt(e)) + '</span>' : '');
  return '<div class="panel" style="flex-direction:row;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span class="note">Quelle</span><span style="display:flex;gap:6px;flex-wrap:wrap">' + chips + (disc ? '<span class="chip ok">Rabatt ' + money(disc) + '</span>' : '') + (e.ai && e.ai.status ? verdictChip(e.ai.status) : '') + '</span>' +
    /* Gründe der Belegprüfung auch später sichtbar, nicht nur direkt nach dem Scan */
    (e.ai && e.ai.status && e.ai.status !== 'ok' && (e.ai.findings || []).length ? '<ul class="findings">' + e.ai.findings.map(f => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '') + '</div>';
}
/* Gleicher Betrag (±0,05), ±3 Tage, eine Seite Bank-PDF, die andere nicht */
function findDuplicate(e){
  if (e.type !== 'expense' && e.type !== 'income') return null;
  return allEntries().filter(x => x.id !== e.id && x.type === e.type && Math.abs(x.amount - e.amount) <= 5 && validISO(x.date) && Math.abs(dayDiff(x.date, e.date)) <= 3 && hasBank(x) !== hasBank(e) && !x.recurringId === !e.recurringId)
    .sort((a, b) => Math.abs(dayDiff(a.date, e.date)) - Math.abs(dayDiff(b.date, e.date)))[0] || null;
}
async function mergeDuplicate(a, b){
  const bank = hasBank(a) ? a : b, other = bank === a ? b : a;
  const m = Object.assign(clean(other), {
    date:bank.date, amount:bank.amount, cardId:bank.cardId || other.cardId, pending:!!bank.pending,
    bankKeys:(other.bankKeys || []).concat(bank.bankKeys), importKey:bank.importKey || other.importKey, bank:bank.bank,
    receipts:(other.receipts || []).concat(bank.receipts || []), note:other.note || bank.note
  });
  if (!m.merchant) m.merchant = bank.merchant;
  const bk = S.entries.get(bank.id); if (bk) bk.receipts = [];
  await saveEntry(m); await deleteEntries([bank.id]);
  closeSheet(); toast('Zu einer Buchung zusammengeführt');
}
function openEntry(id, preset){
  const e = id ? S.entries.get(id) : null;
  const draft = e ? clean(e) : {persons:personsFor(''), rep:preset && preset.rep, type:'expense', date:(S.month === mkey(today()) ? today() : S.month + '-01'), catId:'lebensmittel', cardId:lastCard.get() && cardById(lastCard.get()) ? lastCard.get() : ((S.profile.cards[0] || {}).id || '')};
  if (!e && preset && preset.type) { for (const f of ['type', 'merchant', 'catId', 'cardId', 'toCardId', 'amount', 'persons', 'date']) if (preset[f] != null) draft[f] = preset[f]; if (draft.cardId && isInactive(cardById(draft.cardId))) draft.cardId = ''; }
  let top = '';
  if (!e) top = '<button class="btn w100" data-act="scan">' + ICON.camera + 'Stattdessen Beleg scannen</button>';
  if (e && (hasBank(e) || hasBon(e) || e.source === 'applepay' || (e.ai && e.ai.status))) top = originHTML(e);
  if (e && e.pending) { const d = Math.max(0, -dayDiff(e.date, today())); top += '<div class="panel" style="flex-direction:row;align-items:center;justify-content:space-between;gap:10px"><span class="note">Vorgemerkt' + (d ? ' · ' + d + (d === 1 ? ' Tag' : ' Tage') : '') + '</span><button type="button" class="btn small" style="white-space:nowrap" id="pend-ok">Als gebucht markieren</button></div>'; }
  const dup = e ? findDuplicate(e) : null;
  if (dup) top += '<div class="panel"><h3>Mögliches Duplikat</h3><p class="note">' + esc(dup.merchant || catById(dup.catId).name) + ' · ' + money(dup.amount) + ' · ' + esc(DAY.format(parseISO(dup.date))) + ' · ' + esc(originTxt(dup)) + '</p><button class="btn primary" type="button" id="dup-merge">Zu einer Buchung zusammenführen</button></div>';
  openSheet(e ? 'Buchung bearbeiten' : (preset && preset.rep ? 'Neuer Dauerauftrag' : 'Neue Buchung'), top + entryFormHTML(draft), root => { const po = $('#pend-ok', root); if (po) po.onclick = async () => { await saveEntry(Object.assign(clean(e), {pending:false, settledManually:today()})); closeSheet(); toast('Als gebucht markiert'); }; const dm = $('#dup-merge', root); if (dm) dm.onclick = () => mergeDuplicate(e, dup); mountEntryForm(root, draft); if (!e) setTimeout(() => { const a = $('#f-amount', root); if (a) a.focus({preventScroll:true}); }, 60); });
}

/* budgets */
/* Differenz genau einer Buchung zuordnen: doppelt erfasst oder doppelt abgezogen? */
function diffHint(id, d){
  const amt = Math.abs(d), since = addDays(today(), -21);
  const hits = allEntries().filter(e => (e.cardId === id || e.toCardId === id) && e.amount === amt && e.date >= since).sort((a, b) => b.date.localeCompare(a.date));
  if (!hits.length) return '';
  const cd = cardById(id), same = hits.filter(e => e.date === cd.startDate && cd.startAt && (e.createdAt || '') > cd.startAt);
  const line = e => '<button class="row" data-act="edit" data-id="' + esc(e.id) + '"><span class="row-main"><span class="row-title">' + esc(e.merchant || catById(e.catId).name) + '</span><span class="row-sub">' + esc(DAYL.format(parseISO(e.date))) + ' · ' + esc(originTxt(e)) + '</span></span><span class="row-amt">' + money(e.amount) + '</span></button>';
  const why = hits.length > 1 ? 'Die Differenz entspricht einer Buchung, die ' + hits.length + '× vorhanden ist – vermutlich doppelt. Eine davon löschen oder zusammenführen.'
    : same.length ? 'Die Differenz entspricht einer Buchung, die nach dem Eintragen des Stands am selben Tag erfasst wurde – sie war im Bank-Stand vermutlich schon enthalten. Dann „Stand übernehmen“.'
    : 'Die Differenz entspricht genau dieser Buchung. Prüfen, ob sie falsch oder doppelt ist.';
  return '<div class="panel" style="margin-top:10px"><h3>Passt genau zu</h3><p class="note">' + why + '</p><div class="list">' + hits.slice(0, 4).map(line).join('') + '</div></div>';
}
function openReconcile(id){
  const cd = cardById(id); if (!cd) return;
  const credit = cd.kind === 'credit', st = cardStatus(cd), appRaw = cardBalance(cd) || 0;
  const recent = allEntries().filter(e => e.cardId === id || e.toCardId === id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  openSheet('Abgleich: ' + cd.name,
    '<div class="facts"><div><span>Laut App ' + (credit ? 'offen' : 'Stand') + '</span><strong>' + fmtCur(st.v, cardCur(cd)) + '</strong></div><div><span>Zuletzt abgeglichen</span><strong>' + (cd.reconciled ? esc(DAYL.format(parseISO(cd.reconciled))) : '–') + '</strong></div></div>' +
    '<label class="field"><span>' + (credit ? 'Offen laut Bank-App' : 'Stand laut Bank-App') + '</span><span class="amount-wrap">' + symTag(cardCur(cd)) + '<input class="input amount" id="rc-v" inputmode="decimal" placeholder="0,00"></span></label>' +
    '<div id="rc-diff"></div>' +
    (recent.length ? '<section class="block"><div class="block-head"><h2>Letzte Buchungen</h2></div><div class="list">' + recent.map(e => entryRow(e, true)).join('') + '</div></section>' : '') +
    '<div class="formfoot"><button class="btn primary w100" id="rc-ok" disabled>Stand übernehmen</button></div>',
    root => {
      const inp = $('#rc-v', root), box = $('#rc-diff', root), ok = $('#rc-ok', root);
      const val = () => { const v = toCents(inp.value); return v == null ? null : (credit ? -Math.abs(v) : v); };
      inp.addEventListener('input', () => {
        const v = val(); ok.disabled = v == null; if (v == null) { box.innerHTML = ''; return; }
        const d = v - appRaw;
        box.innerHTML = d === 0 ? '<div class="impact ok"><span>Stimmt überein</span><b>✓ 0,00</b></div>'
          : '<div class="impact warn"><span>' + (d < 0 ? 'Bank zeigt weniger – fehlen Ausgaben?' : 'Bank zeigt mehr – fehlen Einnahmen oder doppelt gebucht?') + '</span><b>' + fmtCur(Math.abs(d), cardCur(cd)) + '</b></div><p class="note" style="margin:6px 0 0">Am besten zuerst fehlende Bank-PDFs importieren. „Stand übernehmen“ setzt den Stand ab heute neu, ohne Buchungen zu ändern.</p>' + diffHint(id, d);
        ok.textContent = d === 0 ? 'Als abgeglichen markieren' : 'Stand übernehmen';
      });
      ok.onclick = async () => {
        const v = val(); if (v == null) return;
        const p = clean(S.profile), c = p.cards.find(x => x.id === id);
        if (v !== appRaw) { c.startBalance = v; c.startDate = today(); c.startAt = new Date().toISOString(); }
        c.reconciled = today(); await saveProfile(p); closeSheet(); toast(v === appRaw ? 'Abgeglichen' : 'Stand übernommen');
      };
      setTimeout(() => inp.focus({preventScroll:true}), 250);
    });
}
/* ---------- Monatsrückblick ---------- */
function openReview(k){
  const list = entriesIn(k), s = sums(list), sp = spentByCat(forBudget(list)), prev = sums(entriesIn(addMonths(k, -1)));
  const exp = cats().filter(c => c.kind === 'expense'), groups = (S.profile.groups || []).concat([...new Set(exp.map(c => c.group || ''))]).filter((g, i, a) => a.indexOf(g) === i);
  const rows = groups.map(g => { const cs = exp.filter(c => (c.group || '') === g); const plan = cs.reduce((a, c) => a + (pl(k).budgets[c.id] || 0), 0), ist = cs.reduce((a, c) => a + (sp[c.id] || 0), 0); return {g:g || 'Ohne Gruppe', plan, ist, sav:cs.length && cs.every(c => c.saving)}; }).filter(r => r.plan || r.ist);
  const over = exp.filter(c => pl(k).budgets[c.id] && !c.saving && (sp[c.id] || 0) > pl(k).budgets[c.id]).map(c => ({c, d:(sp[c.id] || 0) - pl(k).budgets[c.id]})).sort((a, b) => b.d - a.d);
  const mer = {}; for (const e of list) if (e.type === 'expense' && !isSaving(e.catId) && e.merchant) mer[e.merchant] = (mer[e.merchant] || 0) + e.amount;
  const topM = Object.entries(mer).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const quote = saveRate(s);
  openSheet('Rückblick ' + monthLabel(k),
    '<div class="facts"><div><span>Einnahmen</span><strong class="pos">' + money0(s.inc) + '</strong></div><div><span>Ausgaben</span><strong>' + money0(s.exp) + '</strong></div><div><span>Gespart</span><strong>' + money0(s.sav) + '</strong></div><div><span>Übrig</span><strong class="' + (s.bal < 0 ? 'badtxt' : '') + '">' + money0(s.bal) + '</strong></div></div>' +
    '<p class="note">' + (quote != null ? 'Sparquote ' + quote + ' %. ' : '') + (prev.exp ? (Math.abs(s.exp - prev.exp) < 100 ? 'Ausgaben wie im Vormonat.' : 'Ausgaben ' + money0(Math.abs(s.exp - prev.exp)) + (s.exp > prev.exp ? ' mehr' : ' weniger') + ' als im Vormonat.') : '') + '</p>' +
    (rows.length ? '<section class="panel"><h3>Plan und Ist</h3><div class="tablewrap"><table><thead><tr><th>Gruppe</th><th class="r">Ist von Plan</th></tr></thead><tbody>' + rows.map(r => { const d = r.plan - r.ist, good = r.sav ? d <= 0 : d >= 0; return '<tr><td>' + esc(r.g) + '</td><td class="r"><b class="' + (r.plan ? (good ? 'pos' : 'badtxt') : '') + '">' + money0(r.ist) + '</b>' + (r.plan ? ' <span class="muted">/ ' + money0(r.plan) + '</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div></section>' : '') +
    (over.length ? '<section class="panel"><h3>Über Budget</h3><div class="list">' + over.slice(0, 5).map(o => '<div class="row">' + badge(o.c) + '<span class="row-main"><span class="row-title">' + esc(o.c.name) + '</span><span class="row-sub">' + money0(sp[o.c.id]) + ' von ' + money0(pl(k).budgets[o.c.id]) + '</span></span><span class="row-amt badtxt">+ ' + money0(o.d) + '</span></div>').join('') + '</div></section>' : '<p class="note">Keine Kategorie über Budget.</p>') +
    (topM.length ? '<section class="panel"><h3>Wo das Geld hinging</h3><div class="list">' + topM.map(([m, v]) => '<div class="row"><span class="row-main"><span class="row-title">' + esc(m) + '</span></span><span class="row-amt">' + money(v) + '</span></div>').join('') + '</div></section>' : ''));
}
function openBudget(catId){
  const total = catId === '__total';
  const c = total ? null : catById(catId);
  const P = pl(S.month), yb = (P.yearBudgets || {})[catId], perYear = !total && !P.budgets[catId] && !!yb;
  const cur = total ? P.totalBudget : (perYear ? yb : P.budgets[catId]);
  const spent = total ? sums(entriesIn(S.month)).exp : (spentByCat(forBudget(entriesIn(S.month)))[catId] || 0);
  const prev3 = [1, 2, 3].map(i => { const l = entriesIn(addMonths(S.month, -i)); return total ? sums(l).exp : (spentByCat(forBudget(l))[catId] || 0); });
  const avg = Math.round(prev3.reduce((a, b) => a + b, 0) / 3);
  openSheet(total ? 'Gesamtbudget' : 'Budget: ' + c.name,
    '<form id="bForm" class="stack" novalidate>' + (total ? '' : '<div class="seg" role="radiogroup"><input type="radio" name="bper" id="bp-m" value="m"' + (perYear ? '' : ' checked') + '><label for="bp-m">Pro Monat</label><input type="radio" name="bper" id="bp-y" value="y"' + (perYear ? ' checked' : '') + '><label for="bp-y">Pro Jahr</label></div>') + '<label class="field"><span id="b-lbl">' + (perYear ? 'Jahreslimit' : 'Monatslimit') + '</span><span class="amount-wrap"><b>€</b><input class="input amount" id="b-amount" inputmode="decimal" placeholder="600" value="' + (cur ? esc((cur / 100).toFixed(2).replace('.', ',')) : '') + '"></span></label>' +
    '<div class="facts"><div><span>' + esc(monthLabel(S.month)) + '</span><strong>' + money(spent) + '</strong></div><div><span>Ø letzte 3 Monate</span><strong>' + money(avg) + '</strong></div></div>' +
    (total ? '<p class="note">Ohne eigenes Gesamtbudget wird die Summe der Kategorie-Budgets verwendet.</p>' : '') +
    '<p class="note">Gilt ab ' + esc(monthLabel(S.month)) + '. Frühere Monate bleiben unverändert.</p>' +
    '<p class="note" id="b-err" role="alert" hidden></p><div class="btnrow"><button class="btn primary grow" type="submit">Speichern</button>' + (cur ? '<button class="btn" type="button" id="b-clear">Budget entfernen</button>' : '') + '</div></form>',
    root => {
      $('#bForm', root).addEventListener('submit', ev => {
        ev.preventDefault();
        const v = toCents($('#b-amount', root).value);
        if (v == null || v <= 0) { const e = $('#b-err', root); e.hidden = false; e.textContent = 'Bitte einen Betrag größer 0 eingeben.'; return; }
        const p = clean(S.profile);
        const y = !total && $('#bp-y', root) && $('#bp-y', root).checked;
        planEdit(p, S.month, x => { if (total) x.totalBudget = v; else if (y) { x.yearBudgets[catId] = v; delete x.budgets[catId]; } else { x.budgets[catId] = v; delete x.yearBudgets[catId]; } });
        if (!total && !y) p.exampleBudgetKeys = (p.exampleBudgetKeys || []).filter(k => k !== catId);
        saveProfile(p); closeSheet(); toast('Budget ab ' + monthLabel(S.month) + ' gespeichert');
      });
      const cl = $('#b-clear', root);
      if (cl) cl.onclick = () => { const p = clean(S.profile); planEdit(p, S.month, x => { if (total) x.totalBudget = null; else { delete x.budgets[catId]; delete x.yearBudgets[catId]; } }); saveProfile(p); closeSheet(); toast('Budget ab ' + monthLabel(S.month) + ' entfernt'); };
      root.querySelectorAll('input[name="bper"]').forEach(r => r.addEventListener('change', () => { $('#b-lbl', root).textContent = $('#bp-y', root).checked ? 'Jahreslimit' : 'Monatslimit'; }));
    });
}

function openPlanIncome(){
  const cur = pl(S.month).plannedIncome;
  const avg = Math.round([1, 2, 3].reduce((a, i) => a + sums(entriesIn(addMonths(S.month, -i))).inc, 0) / 3);
  openSheet('Geplantes Einkommen',
    '<form id="piForm" class="stack" novalidate><label class="field"><span>Einnahmen pro Monat</span><span class="amount-wrap"><b>€</b><input class="input amount" id="pi-amount" inputmode="decimal" placeholder="3000" value="' + (cur ? esc((cur / 100).toFixed(2).replace('.', ',')) : '') + '"></span></label>' +
    '<div class="facts"><div><span>Ø Einnahmen letzte 3 Monate</span><strong>' + money(avg) + '</strong></div></div>' +
    '<p class="note">Vergleicht in den Budgets deine echten Einnahmen und Ausgaben mit diesem Wert. Gilt ab ' + esc(monthLabel(S.month)) + '.</p>' +
    '<p class="note" id="pi-err" role="alert" hidden></p><div class="btnrow"><button class="btn primary grow" type="submit">Speichern</button>' + (cur ? '<button class="btn" type="button" id="pi-clear">Entfernen</button>' : '') + '</div></form>',
    root => {
      $('#piForm', root).addEventListener('submit', ev => {
        ev.preventDefault();
        const v = toCents($('#pi-amount', root).value);
        if (v == null || v <= 0) { const e = $('#pi-err', root); e.hidden = false; e.textContent = 'Bitte einen Betrag größer 0 eingeben.'; return; }
        const p = clean(S.profile); planEdit(p, S.month, x => { x.plannedIncome = v; }); saveProfile(p); closeSheet(); toast('Einkommen ab ' + monthLabel(S.month) + ' gespeichert');
      });
      const cl = $('#pi-clear', root);
      if (cl) cl.onclick = () => { const p = clean(S.profile); planEdit(p, S.month, x => { x.plannedIncome = null; }); saveProfile(p); closeSheet(); toast('Plan-Vergleich ab ' + monthLabel(S.month) + ' entfernt'); };
    });
}

/* cards */
/* Währung als Unterkonto anlegen (z. B. CHF unter Yuh): gleiche Karten-/IBAN-Endung, eigener Stand */
function openPocketAdd(pid){
  const par = cardById(pid); if (!par) return;
  const have = new Set([cardCur(par)].concat(pocketsOf(pid).map(cardCur))), free = CURS.filter(c => !have.has(c));
  if (!free.length) { toast('Alle Währungen sind schon angelegt.'); return; }
  openSheet('Währung zu ' + par.name,
    '<form id="pkForm" class="stack" novalidate><div class="seg" role="radiogroup" aria-label="Währung">' + free.map((c, i) => '<input type="radio" name="pkc" id="pk-' + c + '" value="' + c + '"' + (i ? '' : ' checked') + '><label for="pk-' + c + '">' + c + '</label>').join('') + '</div>' +
    '<label class="field"><span id="pk-sl">Stand jetzt</span><span class="amount-wrap">' + symTag(free[0], 'pk-sym') + '<input class="input amount" id="pk-start" inputmode="decimal" placeholder="0,00"></span></label>' +
    '<label class="field"><span id="pk-rl">Kurs</span><input class="input" id="pk-rate" inputmode="decimal" placeholder="optional, z. B. 1,07"></label>' +
    '<p class="note">Gleiche Karten- und IBAN-Endung wie ' + esc(par.name) + '. Ein Wechsel in der Bank-App ist eine Umbuchung zwischen den Währungen, Mike lernt daraus den Kurs.</p>' +
    '<p class="note" id="pk-err" role="alert" hidden></p><button class="btn primary" type="submit">Anlegen</button></form>',
    root => {
      const cur = () => (root.querySelector('input[name="pkc"]:checked') || {}).value;
      const sync = () => { const c = cur(), r = rateAt(c, today()); setSym($('#pk-sym', root), c); $('#pk-rl', root).textContent = 'Kurs: 1 ' + c + ' = … €'; $('#pk-rate', root).placeholder = r ? String(r).replace('.', ',') + ' (aus Belegen)' : 'optional, z. B. 1,07'; };
      root.querySelectorAll('input[name="pkc"]').forEach(r => r.addEventListener('change', sync)); sync();
      $('#pkForm', root).addEventListener('submit', async ev => {
        ev.preventDefault(); const c = cur(), err = $('#pk-err', root), sv = $('#pk-start', root).value.trim(), start = sv ? toCents(sv) : 0, rv = $('#pk-rate', root).value.trim(), rate = rv ? parseFloat(rv.replace(',', '.')) : null;
        if (sv && start == null) { err.hidden = false; err.textContent = 'Stand bitte als Zahl, z. B. 250,00.'; return; }
        if (rv && !(rate > 0 && rate < 100)) { err.hidden = false; err.textContent = 'Kurs bitte als Zahl, z. B. 1,07.'; return; }
        const p = clean(S.profile); if (rate) addRate(p, c, today(), rate, 'manuell');
        p.cards.push({id:newId(), name:par.name + ' ' + c, kind:par.kind, color:par.color, last4:par.last4 || '', ibanLast4:par.ibanLast4 || '', currency:c, parentId:par.id, closingDay:null, startBalance:start, startDate:today(), startAt:new Date().toISOString()});
        await saveProfile(p); closeSheet(); toast(c + ' unter ' + par.name + ' angelegt');
      });
    });
}
function openCard(id){
  const cd = id ? clean(cardById(id)) : {name:'', kind:'debit', color:S.profile.cards.length % 20, last4:'', closingDay:null, startBalance:null};
  const used = id ? allEntries().filter(e => e.cardId === id || e.toCardId === id).length : 0;
  const sw = Array.from({length:20}, (_, i) => '<input type="radio" name="ccol" id="cc-' + i + '" value="' + i + '"' + (cd.color === i ? ' checked' : '') + '><label for="cc-' + i + '" style="--c:var(--c' + i + ')" title="Farbe ' + (i + 1) + '"></label>').join('');
  openSheet(id ? 'Konto bearbeiten' : 'Neues Konto',
    '<form id="cForm" class="stack" novalidate>' +
    (isPocket(cd) ? '<p class="note">Währungs-Unterkonto von <b>' + esc(cardById(cd.parentId).name) + '</b> in ' + esc(cardCur(cd)) + '.</p>' : '') +
    '<label class="field"><span>Name</span><input class="input" id="c-name" value="' + esc(cd.name) + '" placeholder="z. B. Visa privat" autocomplete="off"></label>' +
    '<div class="formgrid"><label class="field"><span>Art</span><select class="input" id="c-kind">' + Object.entries(KIND).map(([k, v]) => '<option value="' + k + '"' + (cd.kind === k ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
    '<label class="field"><span>Letzte 4 Ziffern</span><input class="input" id="c-last4" inputmode="numeric" maxlength="4" value="' + esc(cd.last4 || '') + '" placeholder="optional"></label>' +
    '<label class="field"><span>IBAN-Endung</span><input class="input" id="c-iban" maxlength="4" autocapitalize="characters" value="' + esc(cd.ibanLast4 || '') + '" placeholder="optional"></label>' +
    '<label class="field"><span>Währung</span><select class="input" id="c-cur"' + (used ? ' disabled' : '') + '>' + CURS.map(c => '<option value="' + c + '"' + (cardCur(cd) === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>' +
    '<label class="field" id="c-rate-f" hidden><span id="c-rate-l">Kurs</span><input class="input" id="c-rate" inputmode="decimal" placeholder="z. B. 1,07"></label>' +
    '<label class="field" id="c-closing-f"><span>Abrechnungstag</span><input class="input" id="c-closing" inputmode="numeric" maxlength="2" value="' + esc(cd.closingDay || '') + '" placeholder="1–31"></label>' +
    '<label class="field" id="c-start-f"><span id="c-start-l">Kontostand</span><input class="input" id="c-start" inputmode="decimal" value="' + (cd.startBalance != null ? esc(((cd.kind === 'credit' ? -cd.startBalance : cd.startBalance) / 100).toFixed(2).replace('.', ',')) : '') + '" placeholder="laut Bank-App"></label>' +
    '<label class="field" id="c-sdate-f"><span>Stand am Ende von</span><input class="input" type="date" id="c-sdate" value="' + esc(cd.startDate || today()) + '"></label></div>' +
    '<p class="note">Mit Karten- und IBAN-Endung ordnen Beleg-Scan und Bank-Import automatisch zu. Kontostand einmal laut Bank-App eintragen, danach rechnet die App alle späteren Buchungen dazu.</p>' +
    '<div class="field"><span>Farbe</span><div class="swatches">' + sw + '</div></div>' +
    '<details class="more"' + (cd.activeUntil ? ' open' : '') + '><summary>Konto nicht mehr in Verwendung</summary><label class="field" style="margin-top:8px"><span>Aktiv bis</span><input class="input" type="date" id="c-until" value="' + esc(cd.activeUntil || '') + '"></label><p class="note" style="margin:6px 0 0">Danach verschwindet es aus Auswahl und Gesamtguthaben. Alle Buchungen bleiben in der Liste und in der Statistik. Feld leeren = wieder aktiv.</p></details>' +
    '<p class="note" id="c-err" role="alert" hidden></p><div class="btnrow"><button class="btn primary grow" type="submit">Speichern</button>' + (id ? '<button class="btn danger" type="button" id="c-del">Löschen</button>' : '') + '</div><div id="c-confirm"></div></form>',
    root => {
      const sync = () => { const k = $('#c-kind', root).value, cur = $('#c-cur', root).value; $('#c-closing-f', root).hidden = k !== 'credit'; $('#c-start-l', root).textContent = (k === 'credit' ? 'Offener Betrag' : 'Kontostand') + (cur !== 'EUR' ? ' in ' + cur : '');
        const rf = $('#c-rate-f', root); rf.hidden = cur === 'EUR'; if (cur !== 'EUR') { const r = rateAt(cur, today()); $('#c-rate-l', root).textContent = '1 ' + cur + ' = … € (Kurs)'; $('#c-rate', root).placeholder = r ? String(r).replace('.', ',') : 'z. B. 1,07'; } };
      $('#c-kind', root).addEventListener('change', sync); $('#c-cur', root).addEventListener('change', sync); sync();
      $('#cForm', root).addEventListener('submit', ev => {
        ev.preventDefault();
        const err = $('#c-err', root), name = $('#c-name', root).value.trim(), kind = $('#c-kind', root).value;
        const last4 = $('#c-last4', root).value.replace(/\D/g, '');
        const ibanL4 = $('#c-iban', root).value.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
        if (ibanL4 && ibanL4.length !== 4) { const e2 = $('#c-err', root); e2.hidden = false; e2.textContent = 'IBAN-Endung: genau 4 Zeichen oder leer lassen.'; return; }
        const closing = parseInt($('#c-closing', root).value, 10);
        const startRaw = $('#c-start', root).value.trim();
        const fail = m => { err.hidden = false; err.textContent = m; };
        if (!name) return fail('Bitte einen Namen eingeben.');
        if (last4 && last4.length !== 4) return fail('Bitte genau 4 Ziffern eingeben oder das Feld leer lassen.');
        if (kind === 'credit' && $('#c-closing', root).value && !(closing >= 1 && closing <= 31)) return fail('Abrechnungstag muss zwischen 1 und 31 liegen.');
        const start = startRaw ? toCents(startRaw) : null;
        if (startRaw && start == null) return fail('Kontostand bitte als Zahl eingeben, z. B. 1.250,00 oder -80,00.');
        const color = Number((root.querySelector('input[name="ccol"]:checked') || {}).value || 0);
        const cur = $('#c-cur', root).value, rateRaw = $('#c-rate', root).value.trim(), rate = rateRaw ? parseFloat(rateRaw.replace(',', '.')) : null;
        if (rateRaw && !(rate > 0 && rate < 100)) return fail('Kurs bitte als Zahl eingeben, z. B. 1,07 (Euro für 1 ' + cur + ').');
        const p = clean(S.profile);
        if (rate) addRate(p, cur, today(), rate, 'manuell');
        const next = Object.assign({}, cd, {id:id || newId(), name, kind, last4, ibanLast4:ibanL4, color, currency:cur === 'EUR' ? undefined : cur, closingDay:kind === 'credit' && closing >= 1 ? closing : null, startBalance:start == null ? null : (kind === 'credit' ? -Math.abs(start) : start), startDate:start != null ? ($('#c-sdate', root).value || today()) : null, startAt:start == null ? null : (start === (kind === 'credit' ? -(cd.startBalance || 0) : cd.startBalance) && ($('#c-sdate', root).value || today()) === cd.startDate ? (cd.startAt || null) : new Date().toISOString()), activeUntil:$('#c-until', root).value || null});
        if (next.example && name !== cd.name) delete next.example;
        const i = p.cards.findIndex(c => c.id === next.id);
        if (i >= 0) p.cards[i] = next; else p.cards.push(next);
        saveProfile(p); closeSheet(); toast(id ? 'Konto gespeichert' : 'Konto angelegt');
      });
      const del = $('#c-del', root);
      if (del) del.onclick = () => {
        $('#c-confirm', root).innerHTML = '<div class="confirm"><strong>Konto löschen?</strong><span class="note">' + (used ? used + (used === 1 ? ' Buchung bleibt' : ' Buchungen bleiben') + ' erhalten und zeigen dann „Konto gelöscht“.' : 'Es hängen keine Buchungen daran.') + '</span><div class="btnrow"><button type="button" class="btn danger small" id="c-yes">Löschen</button><button type="button" class="btn small" id="c-no">Abbrechen</button></div></div>';
        $('#c-no', root).onclick = () => { $('#c-confirm', root).innerHTML = ''; };
        $('#c-yes', root).onclick = () => { const p = clean(S.profile); p.cards = p.cards.filter(c => c.id !== id); saveProfile(p); closeSheet(); toast('Konto gelöscht'); };
      };
    });
}
