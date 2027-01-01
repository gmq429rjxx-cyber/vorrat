// Kassabuch – Start, Migrationen, Daueraufträge
'use strict';
/* ---------- init ---------- */
/* Händler kurz wie im Alltag: "Lidl Österreich GmbH, Filiale Musterort" -> "Lidl" */
const CHAINS = ['Lidl', 'Hofer', 'Billa Plus', 'Billa', 'Interspar', 'Eurospar', 'Spar', 'Penny', 'MPreis', 'Unimarkt', 'Nah&Frisch', 'Merkur', 'dm', 'Bipa', 'Müller', 'Rossmann', 'OMV', 'BP', 'Shell', 'Eni', 'Jet', 'Turmöl', 'Avanti', 'Ikea', 'XXXLutz', 'Möbelix', 'Hornbach', 'Obi', 'Bauhaus', 'Lagerhaus', "McDonald's", 'Burger King', 'Amazon', 'H&M', 'Zara', 'C&A', 'Deichmann', 'Thalia', 'MediaMarkt', 'Hartlauer', 'Fressnapf', 'Action', 'Tedi', 'Kik', 'Pagro', 'Libro', 'Intersport', 'Decathlon', 'Kastner & Öhler'];
const CHAIN_RX = CHAINS.map(n => [n, new RegExp('^' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace("'", "['’]?").replace(' ', '\\s*') + '(?![\\p{L}\\d])', 'iu')]);
function shortMerchant(m){
  const raw = String(m || '').trim(); if (!raw) return '';
  for (const [n, rx] of CHAIN_RX) if (rx.test(raw)) return n;
  let t = raw.replace(/[,;\s]+(Filiale|Fil\.|Markt\s*Nr|Standort|Niederlassung|Zweigstelle)\b.*$/iu, '')
    .replace(/(?<![\p{L}])(Ges\.?\s?m\.?\s?b\.?\s?H\.?|GesmbH|GmbH(\s*&\s*Co\.?\s*KG)?|AG|KG|OG|e\.\s?U\.|Warenhandels[\p{L}-]*|Handels[\p{L}-]*|Österreich|Austria)(?![\p{L}])/giu, '')
    .replace(/\s{2,}/g, ' ').replace(/^[\s,;–-]+|[\s,;–-]+$/g, '');
  return t.length >= 2 ? t.slice(0, 60) : raw.slice(0, 60);
}
/* Farbfamilien je Gruppe: Fixkosten blau, Lebenshaltung grün, Variable orange/rot, Sparen violett */
const PLAN_COLORS = {wohnen:2, auto:10, versicherung:12, kinder:9, abos:11, lebensmittel:0, haushalt:15, mobilitaet:14, gesundheit:5, schule:13, freizeit:1, shopping:8, geschenke:6, sonstiges:4, investment:3, ruecklage:17, reisen:19, gehalt:5, beihilfe:0, sonderzahlung:13, einnahmen:7};
/* Neue Warengruppen: Artikel und gemerkte Korrekturen einmalig umstellen */
async function migrateItemGroups(){
  try {
    if (await kvGet('mig-groups2')) return;
    const ch = [];
    for (const e of S.entries.values()) if ((e.items || []).some(i => i.g && !ITEM_GROUPS.includes(i.g))) { const c = clean(e); c.items = c.items.map(i => i.g && !ITEM_GROUPS.includes(i.g) ? Object.assign(i, {g:normGroup(i.g)}) : i); ch.push(c); }
    if (ch.length) await putEntries(ch);
    const m = S.profile.itemGroups || {};
    if (Object.values(m).some(g => !ITEM_GROUPS.includes(g))) { const p = clean(S.profile); for (const k of Object.keys(p.itemGroups)) p.itemGroups[k] = normGroup(p.itemGroups[k]); await saveProfile(p); }
    await kvSet('mig-groups2', 1);
  } catch (_) {}
}
async function migrateColors(){
  try {
    if (await kvGet('mig-colors1')) return;
    if (cats().some(c => c.group)) { const p = clean(S.profile); for (const c of p.categories) if (c.id in PLAN_COLORS) c.color = PLAN_COLORS[c.id]; else if (/^lohn-/.test(c.id)) c.color = 14; await saveProfile(p); }
    await kvSet('mig-colors1', 1);
  } catch (_) {}
}
/* Ältere Belegprüfungen neu bewerten: „Positionen ≠ Summe“ war bei Nettopreis-Rechnungen ein Fehlalarm,
   Karten- und Budget-Hinweise zählen nicht mehr zum Stempel. */
async function migrateChecks(){
  const fix = [];
  for (const e of allEntries()) {
    const f = e.ai && e.ai.status && e.ai.status !== 'ok' && Array.isArray(e.ai.findings) ? e.ai.findings : null; if (!f) continue;
    const rest = f.filter(x => { const m = /^Positionen ergeben € ?([\d.]+,\d{2}), Summe laut Beleg € ?([\d.]+,\d{2})\.$/.exec(String(x).replace(/\s/g, ' ').replace(/€\s+/g, '€ '));
      return !(m && netRate(num(m[1]), num(m[2]), null, 1)) && !/^Karte .* ist nicht angelegt|^Budget .* überschritten/.test(String(x)); });
    if (rest.length === f.length) continue;
    const stillBad = rest.some(x => /nicht lesbar|passt nicht|ergibt nicht/.test(x));
    const ai = Object.assign({}, e.ai, {findings:rest, status:stillBad ? 'bad' : rest.length ? 'warn' : 'ok'});
    fix.push(Object.assign(clean(e), {ai}));
  }
  if (fix.length) await putEntries(fix);
}
/* Einmalig: schon erfasste Supermarkt- und Drogerie-Belege nach ihren Artikeln auf Kategorien aufteilen.
   Andere Buchungen bleiben unberührt; die Aufteilung lässt sich in jedem Eintrag ändern oder aufheben. */
async function migrateSplits(){
  try {
    if (await kvGet('mig-split1')) return;
    const ch = [];
    for (const e of allEntries()) {
      if (e.type !== 'expense' || e.splits || !(e.items && e.items.length) || !['lebensmittel', 'haushalt'].includes(e.catId)) continue;
      const c = clean(e); pinItemCats(c.items, c.catId, true);
      const sp = splitFromItems(c.items, c.amount, c.catId);
      if (sp) ch.push(applySplit(c, sp));
    }
    if (ch.length) { await putEntries(ch); toast(ch.length + (ch.length === 1 ? ' alter Beleg' : ' alte Belege') + ' nach Artikeln aufgeteilt'); }
    await kvSet('mig-split1', 1);
  } catch (_) {}
}
/* Einmalig: alte Bank-Buchungstexte bereinigen (BIC, Name des Auftraggebers bei Daueraufträgen) */
async function migrateBankNames(){
  try {
    if (await kvGet('mig-bankname1')) return;
    const hit = allEntries().filter(e => e.merchant && (/Dauerauftrag/i.test(e.merchant) || /\b(?=[A-Z0-9]*\d)[A-Z]{6}[A-Z0-9]{2,5}\b/.test(e.merchant)));
    if (hit.length) {
      const m = await import(new URL('bank.js', document.baseURI).href), ch = [];
      for (const e of hit) { const n = m.tidyBankName(e.merchant); if (n && n !== e.merchant) ch.push(Object.assign(clean(e), {merchant:n})); }
      if (ch.length) await putEntries(ch);
    }
    await kvSet('mig-bankname1', 1);
  } catch (_) {}
}
async function migrateMerchants(){
  try {
    if (await kvGet('mig-merchant1')) return;
    const ch = [];
    for (const e of allEntries()) { if (!e.merchant || e.type === 'transfer') continue; const m = shortMerchant(e.merchant); if (m && m !== e.merchant) ch.push(Object.assign(clean(e), {merchant:m, merchantRaw:e.merchantRaw || e.merchant})); }
    if (ch.length) await putEntries(ch);
    const p = clean(S.profile); let pc = false;
    for (const k of Object.keys(p.merchantAlias || {})) { const a = p.merchantAlias[k]; const m = shortMerchant(a.name); if (a.name && m !== a.name) { a.name = m; pc = true; } }
    if (pc) await saveProfile(p);
    await kvSet('mig-merchant1', 1);
  } catch (_) {}
}
/* Erster Start einer neuen Version: Stand sichern, bevor Datenumbauten laufen. Behält die letzten zwei Stände (ohne Fotos, die bleiben unberührt). */
async function snapshotBeforeUpdate(p, list){
  try {
    const last = await kvGet('appVersion'); if (last === APP_VERSION) return;
    if (p && (list || []).length) { const snaps = ((await kvGet('snapshots')) || []).slice(0, 1); snaps.unshift({at:new Date().toISOString(), from:last || '', to:APP_VERSION, profile:p, entries:list}); await kvSet('snapshots', snaps); }
    await kvSet('appVersion', APP_VERSION);
  } catch (_) {}
}
async function init(){
  render();
  try {
    idb = await idbOpen();
    const [p, set, list] = await Promise.all([kvGet('profile'), kvGet('settings'), tx('entries', 'readonly', s => s.getAll())]);
    S.profile = normalizeProfile(p || defaultProfile());
    if (!p) await kvSet('profile', clean(S.profile));
    Object.assign(SET, set || {}); delete SET.mikeSpeak;   // Vorlesen gab es nur kurz
    S.canScan = !!SET.apiKey;
    S.entries = new Map((list || []).map(e => [e.id, e]));
    S.mode = 'local'; S.ready = true;
    await snapshotBeforeUpdate(p, list);
    await bookDue();
    if ((await kvGet('skipMigrations')) !== APP_VERSION) { await migrateMerchants(); await migrateColors(); await migrateChecks(); await migrateSplits(); await migrateBankNames(); }
    await migrateItemGroups();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(ok => { S.persisted = ok; }).catch(() => {});
  } catch (e) {
    S.mode = 'error'; S.banner = 'Der Gerätespeicher ist nicht verfügbar (privates Surfen?). Die App kann so nichts speichern.';
  }
  render();  if (!location.hash || location.hash === '#uebersicht') showIntro();
}

/* ---------- Daueraufträge ---------- */
const FREQ = {monthly:'monatlich', quarterly:'vierteljährlich', yearly:'jährlich', weekly:'wöchentlich'};
const FREQ_PER_MONTH = {monthly:1, quarterly:1 / 3, yearly:1 / 12, weekly:52 / 12};
function occurrences(r, fromISO, toISO){
  const out = [];
  if (!validISO(r.startDate)) return out;
  const from = fromISO > r.startDate ? fromISO : r.startDate;
  const end = r.endDate && r.endDate < toISO ? r.endDate : toISO;
  if (from > end) return out;
  if (r.freq === 'weekly') {
    let d = r.startDate;
    const skip = Math.max(0, Math.floor(dayDiff(from, d) / 7));
    d = addDays(d, skip * 7);
    for (let i = 0; i < 600 && d <= end; i++, d = addDays(d, 7)) if (d >= from) out.push(d);
    return out;
  }
  const step = r.freq === 'yearly' ? 12 : r.freq === 'quarterly' ? 3 : 1;
  const day = r.day || parseISO(r.startDate).getDate();
  for (let i = 0; i < 1200; i++) {
    const k = addMonths(mkey(r.startDate), i * step), d = k + '-' + pad(Math.min(day, dim(k)));
    if (d > end) break;
    if (d >= from) out.push(d);
  }
  return out;
}
const isActive = r => r.active !== false && !(r.endDate && r.endDate < today());
const nextDue = r => isActive(r) ? (occurrences(r, addDays(today(), 1), addDays(today(), 400))[0] || null) : null;
function relDays(iso){ const n = dayDiff(iso, today()); return n === 0 ? 'heute' : n === 1 ? 'morgen' : n < 0 ? 'vor ' + (-n) + ' Tagen' : 'in ' + n + ' Tagen'; }
function entryFromRule(r, d){
  const e = {id:newId() + Math.random().toString(36).slice(2, 5), type:r.type, amount:r.amount, date:d, catId:r.type === 'transfer' ? '' : r.catId, cardId:r.cardId || '', merchant:r.type === 'transfer' ? '' : (r.merchant || ''), note:r.note || '', recurringId:r.id, importKey:'rec:' + r.id + ':' + d, createdAt:new Date().toISOString()};
  if (r.type === 'transfer') e.toCardId = r.toCardId;
  if (r.example) { e.example = true; if (!e.note) e.note = 'Beispiel'; }
  return e;
}
let booking = false;
async function bookDue(silent){
  if (booking || !S.ready) return 0;
  booking = true;
  try {
    const t = today(), p = clean(S.profile), add = [];
    const keys = new Set(allEntries().map(e => e.importKey).filter(Boolean));
    let changed = false;
    for (const r of p.recurring) {
      if (r.active === false) continue;
      const from = r.lastBooked ? addDays(r.lastBooked, 1) : r.startDate;
      const occ = occurrences(r, from, t).slice(-36);
      for (const d of occ) { const k = 'rec:' + r.id + ':' + d; if (!keys.has(k)) { keys.add(k); add.push(entryFromRule(r, d)); } }
      if (occ.length) { r.lastBooked = occ[occ.length - 1]; changed = true; }
    }
    if (changed) await saveProfile(p);
    if (add.length) { await putEntries(add); if (!silent) toast(add.length + (add.length === 1 ? ' Dauerauftrag' : ' Daueraufträge') + ' gebucht'); }
    S.bookedOn = t;
    return add.length;
  } catch (e) { toast(writeErr(e)); return 0; }
  finally { booking = false; }
}
/* Datumsblock vor einer Zeile: Tag groß, Monat klein; das volle Datum steht für Vorlesefunktionen daneben */
const WDAY = new Intl.DateTimeFormat('de-AT', {weekday:'long'});
function dateBlock(iso){ const d = parseISO(iso); return '<span class="dblock" aria-hidden="true"><b>' + d.getDate() + '</b><i>' + esc(MON_S.format(d).replace('.', '')) + '</i></span><span class="visually-hidden">' + esc(DAYL.format(d)) + '</span>'; }
function ruleTitle(r){ return r.merchant || r.note || (r.type === 'transfer' ? 'Umbuchung' : catById(r.catId).name); }
function ruleSub(r){
  const when = r.freq === 'weekly' ? 'wöchentlich' : FREQ[r.freq] + ' am ' + (r.day || parseISO(r.startDate).getDate()) + '.';
  const card = r.type === 'transfer' ? ((cardById(r.cardId) || {}).name || '?') + ' → ' + ((cardById(r.toCardId) || {}).name || '?') : (cardById(r.cardId) || {}).name;
  return [when, card].filter(Boolean).join(' · ');
}
function ruleRow(r){
  const cat = r.type === 'transfer' ? TRANSFER_CAT : catById(r.catId), nd = nextDue(r), act = isActive(r);
  return '<button class="row" data-act="rec-edit" data-id="' + esc(r.id) + '">' + badge(cat) + '<span class="row-main"><span class="row-title">' + esc(ruleTitle(r)) + (act ? '' : ' <span class="chip info">gekündigt</span>') + '</span><span class="row-sub">' + esc(ruleSub(r)) + '</span></span><span class="row-end"><span class="row-amt ' + (r.type === 'income' ? 'pos' : r.type === 'transfer' ? 'muted' : '') + '">' + (r.type === 'income' ? '+ ' : r.type === 'transfer' ? '' : '− ') + money(r.amount) + '</span>' + (nd ? '<span class="row-date">' + esc(relDays(nd)) + '</span>' : '') + '</span></button>';
}
function fixedSums(){
  let exp = 0, inc = 0;
  for (const r of S.profile.recurring) if (isActive(r)) { const m = r.amount * (FREQ_PER_MONTH[r.freq] || 1); if (r.type === 'expense') exp += m; else if (r.type === 'income') inc += m; }
  return {exp:Math.round(exp), inc:Math.round(inc)};
}
/* ---------- Abo-Erkennung: gleicher Händler, regelmäßiger Abstand, ähnlicher Betrag ---------- */
const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function detectSubs(){
  const ign = new Set(S.profile.subIgnore || []), since = addDays(today(), -430), groups = {};
  const ruled = new Set(S.profile.recurring.filter(isActive).map(r => (r.merchant || '').toLowerCase().trim()).filter(Boolean));
  for (const e of allEntries()) {
    if (e.type !== 'expense' || e.recurringId || !e.merchant || e.date < since || isSaving(e.catId) || e.example) continue;
    const k = e.merchant.toLowerCase().trim(); (groups[k] = groups[k] || []).push(e);
  }
  const out = [];
  for (const [k, l] of Object.entries(groups)) {
    if (ign.has(k) || ruled.has(k) || l.length < 2) continue;
    l.sort((a, b) => a.date.localeCompare(b.date));
    const gaps = l.slice(1).map((e, i) => dayDiff(e.date, l[i].date)), g = median(gaps);
    const freq = l.length >= 3 && g >= 26 && g <= 35 && gaps.filter(x => x >= 20 && x <= 40).length >= Math.max(2, gaps.length - 1) ? 'monthly'
      : g >= 350 && g <= 380 ? 'yearly' : null;
    if (!freq) continue;
    const recent = l.slice(-3).map(e => e.amount), med = median(recent);
    if (recent.some(a => Math.abs(a - med) > med * 0.25)) continue;
    const last = l[l.length - 1], prev = l[l.length - 2], rise = last.amount - prev.amount;
    if (freq === 'monthly' && dayDiff(today(), last.date) > 60) continue;   // gekündigt oder ausgelaufen
    out.push({key:k, merchant:last.merchant, last, freq, n:l.length, amount:last.amount, rise:rise > Math.max(10, prev.amount * 0.01) ? rise : 0, perYear:freq === 'monthly' ? last.amount * 12 : last.amount, next:addMonths(last.date.slice(0, 7), freq === 'monthly' ? 1 : 12) + last.date.slice(7)});
  }
  return out.sort((a, b) => b.perYear - a.perYear);
}
function subsSection(){
  const subs = detectSubs(); if (!subs.length) return '';
  return '<section class="block"><div class="block-head"><h2>Erkannte Abos</h2><span class="note num">≈ ' + money0(subs.reduce((a, x) => a + x.perYear, 0)) + '/Jahr</span></div><div class="list">' + subs.map(x =>
    '<div class="irow two"><div class="row-main"><span class="row-title">' + esc(x.merchant) + (x.rise ? ' <span class="chip warn">teurer + ' + money(x.rise) + '</span>' : '') + '</span><span class="row-sub">' + FREQ[x.freq] + ' · ' + money(x.amount) + ' · ' + x.n + '× seit ' + esc(MON.format(parseISO(allEntries().filter(e => (e.merchant || '').toLowerCase().trim() === x.key).map(e => e.date).sort()[0]))) + '</span>' +
    '<span style="display:flex;gap:12px;margin-top:6px"><button class="linkbtn" data-act="sub-rule" data-key="' + esc(x.key) + '">Als Dauerauftrag</button><button class="linkbtn" style="color:var(--muted)" data-act="sub-ign" data-key="' + esc(x.key) + '">Kein Abo</button></span></div><span class="row-amt">' + money0(x.perYear) + '<small>pro Jahr</small></span></div>').join('') + '</div>' +
    '<p class="note" style="margin:6px 2px 0">Als Dauerauftrag bucht die App künftige Zahlungen selbst; Bank-PDFs mit gleichem Betrag werden zusammengeführt.</p></section>';
}
async function subToRule(key){
  const x = detectSubs().find(s => s.key === key); if (!x) return;
  const e = x.last, p = clean(S.profile);
  p.recurring.push({id:'r-' + newId(), type:'expense', amount:e.amount, catId:e.catId || '', cardId:e.cardId || '', toCardId:null, merchant:e.merchant, note:'', freq:x.freq, day:parseISO(e.date).getDate(), startDate:e.date, lastBooked:e.date, endDate:null, active:true});
  await saveProfile(p); toast('Dauerauftrag angelegt – nächste Buchung ' + DAYL.format(parseISO(x.next)));
}
async function subIgnore(key){ const p = clean(S.profile); p.subIgnore = [...new Set((p.subIgnore || []).concat(key))]; await saveProfile(p); toast('Wird nicht mehr als Abo vorgeschlagen'); }
/* Abos: aktive Daueraufträge (Ausgaben) einer Kategorie mit „Abo“ im Namen */
const isAboRule = r => r.type === 'expense' && isActive(r) && (r.catId === 'abos' || /\babo/i.test(catById(r.catId).name || ''));
function abosHeader(rules){
  const ab = rules.filter(isAboRule); if (!ab.length) return '';
  const pm = Math.round(ab.reduce((a, r) => a + r.amount * (FREQ_PER_MONTH[r.freq] || 1), 0));
  const nx = ab.map(r => ({r, d:nextDue(r)})).filter(x => x.d).sort((a, b) => a.d.localeCompare(b.d) || b.r.amount - a.r.amount)[0];
  return '<section class="panel abohead"><div class="block-head" style="margin:0"><h2>Abos</h2><span class="note">' + ab.length + ' aktiv</span></div>' +
    '<div class="kv"><div><span>Pro Monat</span><strong>' + money(pm) + '</strong></div><div><span>Pro Jahr</span><strong>' + money0(pm * 12) + '</strong></div>' +
    (nx ? '<div><span>Nächste Abbuchung</span><strong>' + esc(ruleTitle(nx.r)) + '</strong><small>' + esc(DAYS_S.format(parseISO(nx.d))) + ' · ' + esc(relDays(nx.d)) + ' · ' + money(nx.r.amount) + '</small></div>' : '') + '</div></section>';
}
const DAYS_S = new Intl.DateTimeFormat('de-AT', {weekday:'short', day:'numeric', month:'short'});
function viewFixed(){
  const rules = S.profile.recurring.slice();
  let h = '<div class="monthbar"><button class="linkbtn" data-act="tab" data-tab="karten">‹ Konten</button><h1>Fixkosten</h1><button class="btn small" data-act="rec-add">' + ICON.plus + 'Dauerauftrag</button></div><div class="stack lg">';
  h += subsSection();
  if (!rules.length) return h + '<div class="list"><div class="empty">' + mikeEmpty('wave') + '<strong>Noch keine Daueraufträge</strong><span>Kredit, Miete, Abos oder Gehalt einmal anlegen. Sie werden dann am Fälligkeitstag automatisch gebucht.</span><button class="btn small primary" data-act="rec-add">Ersten Dauerauftrag anlegen</button></div></div></div>';
  const fs = fixedSums();
  h += '<section class="hero flat"><div><div class="eyebrow">Fixkosten pro Monat</div><div class="big">' + money(fs.exp) + '</div></div><div class="kv"><div><span>Pro Jahr</span><strong>' + money0(fs.exp * 12) + '</strong></div><div><span>Fixe Einnahmen</span><strong class="pos">' + money0(fs.inc) + '</strong></div><div><span>Bleibt frei</span><strong class="' + (fs.inc - fs.exp < 0 ? 'badtxt' : '') + '">' + money0(fs.inc - fs.exp) + '</strong></div></div><p class="note">Vierteljährliche und jährliche Beträge sind auf den Monat umgerechnet.</p></section>';
  const up = [];
  for (const r of rules) if (isActive(r)) for (const d of occurrences(r, addDays(today(), 1), addDays(today(), 30))) up.push({r, d});
  up.sort((a, b) => a.d.localeCompare(b.d));
  h += abosHeader(rules);
  h += '<section class="block"><div class="block-head"><h2>Nächste 30 Tage</h2><span class="note">' + money(up.filter(x => x.r.type === 'expense').reduce((a, x) => a + x.r.amount, 0)) + ' ab</span></div>';
  h += up.length ? '<div class="list">' + up.slice(0, 12).map(({r, d}) => '<button class="row" data-act="rec-edit" data-id="' + esc(r.id) + '">' + dateBlock(d) + '<span class="row-main"><span class="row-title">' + esc(ruleTitle(r)) + '</span><span class="row-sub">' + esc(WDAY.format(parseISO(d)) + ' · ' + (r.type === 'transfer' ? 'Umbuchung' : catById(r.catId).name)) + '</span></span><span class="row-end"><span class="row-amt ' + (r.type === 'income' ? 'pos' : '') + '">' + (r.type === 'income' ? '+ ' : r.type === 'transfer' ? '' : '− ') + money(r.amount) + '</span><span class="reldays">' + esc(relDays(d)) + '</span></span></button>').join('') + '</div>' : '<div class="list"><div class="empty">Keine Abbuchungen in den nächsten 30 Tagen.</div></div>';
  h += '</section>';
  const order = {expense:0, transfer:1, income:2};
  rules.sort((a, b) => (isActive(b) - isActive(a)) || order[a.type] - order[b.type] || b.amount * (FREQ_PER_MONTH[b.freq] || 1) - a.amount * (FREQ_PER_MONTH[a.freq] || 1));
  h += '<section class="block"><div class="block-head"><h2>Alle Daueraufträge</h2><span class="note">' + rules.filter(isActive).length + ' aktiv</span></div><div class="list">' + rules.map(ruleRow).join('') + '</div></section>';
  return h + '</div>';
}
function openRecurring(id){
  const r0 = S.profile.recurring.find(x => x.id === id); if (!r0) return;
  const r = clean(r0), act = isActive(r), tr = r.type === 'transfer';
  const count = allEntries().filter(e => e.recurringId === id).length;
  openSheet('Dauerauftrag',
    '<form id="rForm" class="stack" novalidate>' +
    '<label class="field"><span>Betrag</span><span class="amount-wrap"><b>€</b><input class="input amount" id="r-amount" inputmode="decimal" value="' + esc((r.amount / 100).toFixed(2).replace('.', ',')) + '"></span></label>' +
    (tr ? '' : '<label class="field"><span>' + (r.type === 'income' ? 'Zahler' : 'Händler') + '</span><input class="input" id="r-merchant" value="' + esc(r.merchant || '') + '"></label>') +
    '<div class="formgrid"><label class="field"><span>Turnus</span><select class="input" id="r-freq">' + Object.entries(FREQ).map(([k, v]) => '<option value="' + k + '"' + (r.freq === k ? ' selected' : '') + '>' + v.charAt(0).toUpperCase() + v.slice(1) + '</option>').join('') + '</select></label>' +
    '<label class="field" id="r-day-f"><span>Am Tag</span><input class="input" id="r-day" inputmode="numeric" maxlength="2" value="' + esc(r.day || parseISO(r.startDate).getDate()) + '"></label>' +
    '<label class="field"><span>' + (tr ? 'Von' : 'Konto') + '</span><select class="input" id="r-card">' + cardOptions(r.cardId) + '</select></label>' +
    (tr ? '<label class="field"><span>Nach</span><select class="input" id="r-to">' + cardOptions(r.toCardId) + '</select></label>' : '<label class="field"><span>Kategorie</span><select class="input" id="r-cat">' + catOptions(r.type, r.catId) + '</select></label>') +
    '<label class="field full"><span>Endet am (optional)</span><input class="input" type="date" id="r-end" value="' + esc(r.endDate || '') + '"></label></div>' +
    '<p class="note">Seit ' + esc(DAYL.format(parseISO(r.startDate))) + ' · ' + count + (count === 1 ? ' Buchung' : ' Buchungen') + (nextDue(r) ? ' · nächste ' + esc(DAYL.format(parseISO(nextDue(r)))) : '') + '. Änderungen gelten ab der nächsten Buchung.</p>' +
    '<p class="note" id="r-err" role="alert" hidden></p>' +
    '<div class="btnrow"><button class="btn primary grow" type="submit">Speichern</button>' + (act ? '<button class="btn" type="button" id="r-stop">Kündigen</button>' : '<button class="btn" type="button" id="r-resume">Fortsetzen</button>') + '<button class="btn danger" type="button" id="r-del">Löschen</button></div><div id="r-confirm"></div></form>',
    root => {
      const sync = () => { $('#r-day-f', root).hidden = $('#r-freq', root).value === 'weekly'; };
      $('#r-freq', root).addEventListener('change', sync); sync();
      const write = async next => { const p = clean(S.profile); const i = p.recurring.findIndex(x => x.id === id); if (i < 0) return; p.recurring[i] = next; await saveProfile(p); };
      $('#rForm', root).addEventListener('submit', async ev => {
        ev.preventDefault();
        const err = $('#r-err', root), fail = m => { err.hidden = false; err.textContent = m; };
        const amt = toCents($('#r-amount', root).value), day = parseInt($('#r-day', root).value, 10), end = $('#r-end', root).value;
        if (amt == null || amt === 0) return fail('Bitte einen Betrag eingeben.');
        if ($('#r-freq', root).value !== 'weekly' && !(day >= 1 && day <= 31)) return fail('Tag muss zwischen 1 und 31 liegen.');
        const next = Object.assign({}, r, {amount:Math.abs(amt), freq:$('#r-freq', root).value, day:$('#r-freq', root).value === 'weekly' ? null : day, cardId:$('#r-card', root).value, endDate:end || null});
        if (tr) { next.toCardId = $('#r-to', root).value; if (!next.cardId || !next.toCardId || next.cardId === next.toCardId) return fail('Bitte zwei verschiedene Konten wählen.'); }
        else { next.catId = $('#r-cat', root).value; next.merchant = $('#r-merchant', root).value.trim(); }
        if (next.example && next.merchant !== r.merchant) delete next.example;
        await write(next); closeSheet(); toast('Dauerauftrag gespeichert');
      });
      const stop = $('#r-stop', root);
      if (stop) stop.onclick = async () => { await write(Object.assign({}, r, {endDate:today()})); closeSheet(); toast('Gekündigt. Ab morgen wird nicht mehr gebucht.'); };
      const resume = $('#r-resume', root);
      if (resume) resume.onclick = async () => { await write(Object.assign({}, r, {endDate:null, active:true, lastBooked:today()})); closeSheet(); toast('Läuft wieder ab der nächsten Fälligkeit'); };
      $('#r-del', root).onclick = () => {
        $('#r-confirm', root).innerHTML = '<div class="confirm"><strong>Dauerauftrag löschen?</strong><span class="note">Die ' + count + ' bisherigen Buchungen bleiben erhalten.</span><div class="btnrow"><button type="button" class="btn danger small" id="r-yes">Ja, löschen</button><button type="button" class="btn small" id="r-no">Abbrechen</button></div></div>';
        $('#r-no', root).onclick = () => { $('#r-confirm', root).innerHTML = ''; };
        $('#r-yes', root).onclick = async () => { const p = clean(S.profile); p.recurring = p.recurring.filter(x => x.id !== id); await saveProfile(p); closeSheet(); toast('Dauerauftrag gelöscht'); };
      };
    });
}
