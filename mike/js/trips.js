/* ---------- Reisen: ein Urlaub als eigener Topf mit Zeitraum ----------
   S.profile.trips = [{id, name, from, to, budget (Cent oder null), catId (Kategorie, auf die die Reise zählt, z. B. Reisen)}]
   Buchung: e.tripId. Für Budgets zählt eine Reise-Buchung zur Reise-Kategorie statt zu ihrer eigenen
   (das Abendessen im Urlaub belastet also das Reisen-Budget, nicht Freizeit). Statistik und Bericht zeigen weiter die echte Kategorie. */
const tripList = () => (S.profile.trips || []).slice().sort((a, b) => b.from.localeCompare(a.from));
const tripById = id => (S.profile.trips || []).find(t => t.id === id) || null;
const tripsOn = date => (S.profile.trips || []).filter(t => t.from <= date && date <= t.to);
function tripCat(t){
  const has = id => id && S.profile.categories.some(c => c.id === id && c.kind === 'expense');
  if (t && has(t.catId)) return t.catId;
  const r = S.profile.categories.find(c => c.id === 'reisen') || S.profile.categories.find(c => c.kind === 'expense' && /reise|urlaub/i.test(c.name));
  return r ? r.id : null;
}
/* Sicht für Budgets: Reise-Buchungen auf die Reise-Kategorie umgehängt */
function forBudget(list){
  if (!(S.profile.trips || []).length) return list;
  return list.map(e => {
    if (!e.tripId || !(e.type === 'expense' || isRefund(e))) return e;
    const c = tripCat(tripById(e.tripId)); if (!c) return e;
    const o = Object.assign({}, e, {catId:c}); delete o.splits; return o;
  });
}
const tripEntries = t => allEntries().filter(e => e.tripId === t.id && e.type !== 'transfer');
const tripSpent = t => tripEntries(t).reduce((a, e) => a + (e.type === 'expense' ? e.amount : isRefund(e) ? -e.amount : 0), 0);
const tripDays = t => dayDiff(t.to, t.from) + 1;
function tripPhase(t){ const d = today(); return d < t.from ? 'geplant' : d > t.to ? 'vorbei' : 'läuft'; }
const DAYS = new Intl.DateTimeFormat('de-AT', {day:'numeric', month:'short'});
const tripDates = t => DAYS.format(parseISO(t.from)) + ' – ' + DAYS.format(parseISO(t.to)) + ' ' + t.to.slice(0, 4);
/* Vorschläge: Ausgaben im Zeitraum, die noch keiner Reise gehören; ohne Daueraufträge, Sparen und Umbuchungen */
const tripFit = e => (e.type === 'expense' || isRefund(e)) && !e.recurringId && !isSaving(e.catId);
const tripCandidates = t => allEntries().filter(e => e.date >= t.from && e.date <= t.to && !e.tripId && e.tripSkip !== t.id && tripFit(e)).sort((a, b) => b.date.localeCompare(a.date));
/* Automatik mit Prüfung: Buchungen im Zeitraum werden der Reise zugeordnet und als „zu prüfen“ markiert (tripCheck),
   bis man sie in der Reise bestätigt oder herausnimmt (dann tripSkip, damit sie nicht wiederkommt) */
function tripTag(list){
  for (const e of list) { if (e.tripId || !tripFit(e)) continue; const t = tripsOn(e.date).find(x => x.id !== e.tripSkip); if (t) { e.tripId = t.id; e.tripCheck = true; } }
  return list;
}
async function tripAutoAssign(t){
  const l = tripCandidates(t); if (!l.length) return 0;
  await putEntries(l.map(e => Object.assign(clean(e), {tripId:t.id, tripCheck:true}))); return l.length;
}
const tripToCheck = t => tripEntries(t).filter(e => e.tripCheck);

function tripRow(t){
  const sp = tripSpent(t), ph = tripPhase(t), b = t.budget || 0, st = b ? budgetState(sp, b, ph === 'vorbei' ? 1 : ph === 'geplant' ? 0 : Math.min(1, (dayDiff(today(), t.from) + 1) / tripDays(t))) : null;
  const open = tripToCheck(t).length + tripCandidates(t).length;
  const cat = catById(tripCat(t) || '');
  return '<button class="brow" data-act="trip" data-id="' + esc(t.id) + '"><span class="brow-top">' + badge(cat && cat.id ? cat : {id:'reisen', name:'R', color:6}) + '<span class="row-main"><span class="row-title">' + esc(t.name) + '</span><span class="row-sub">' + esc(tripDates(t)) + ' · ' + tripDays(t) + (tripDays(t) === 1 ? ' Tag' : ' Tage') + '</span></span>' + (open ? '<span class="chip warn">' + open + ' prüfen</span>' : '<span class="chip ' + (ph === 'läuft' ? 'info' : '') + '">' + ph + '</span>') + '</span>' +
    (b ? '<span class="bar ' + st + '"><i style="width:' + Math.min(100, sp / b * 100) + '%"></i></span>' : '') +
    '<span class="brow-nums"><span><b>' + money(sp) + '</b>' + (b ? ' von ' + money0(b) : ' ausgegeben') + '</span><span>' + (b ? (b - sp >= 0 ? 'noch ' + money(b - sp) : money(sp - b) + ' drüber') : '') + '</span></span></button>';
}
function tripsSection(){
  const ts = tripList(), y = S.month.slice(0, 4), shown = ts.filter(t => tripPhase(t) !== 'vorbei' || t.to.slice(0, 4) === y || t.from.slice(0, 4) === y).slice(0, 6);
  return '<section class="block"><div class="block-head"><h2>Reisen</h2><button class="linkbtn" data-act="trip-new">+ Reise</button></div>' +
    (shown.length ? '<div class="list">' + shown.map(tripRow).join('') + '</div>' : '<p class="note">Lege einen Urlaub mit Zeitraum an. Alle Ausgaben darin – Essen, Tanken, Eintritte – siehst du dann zusammen und sie zählen aufs Reisen-Budget.</p>') + '</section>';
}

async function openTrip(id){
  const t = tripById(id); if (!t) return;
  await tripAutoAssign(t);
  const all = tripEntries(t).sort((a, b) => b.date.localeCompare(a.date)), chk = all.filter(e => e.tripCheck), l = all.filter(e => !e.tripCheck);
  const sp = tripSpent(t), b = t.budget || 0, days = tripDays(t);
  const by = spentByCat(all), rows = Object.entries(by).filter(([, v]) => v > 0).sort((a, c) => c[1] - a[1]), cat = catById(tripCat(t) || '');
  openSheet(t.name,
    '<p class="note">' + esc(tripDates(t)) + ' · ' + days + (days === 1 ? ' Tag' : ' Tage') + (cat && cat.id ? ' · zählt auf <b>' + esc(cat.name) + '</b>' : '') + '</p>' +
    '<div class="facts"><div><span>Ausgegeben</span><strong>' + money(sp) + '</strong></div>' + (b ? '<div><span>' + (b - sp >= 0 ? 'Noch übrig' : 'Drüber') + '</span><strong class="' + (b - sp < 0 ? 'badtxt' : '') + '">' + money(Math.abs(b - sp)) + '</strong></div>' : '') + '<div><span>Pro Tag</span><strong>' + money(Math.round(sp / days)) + '</strong></div></div>' +
    (chk.length ? '<section class="panel"><h3>Automatisch zugeordnet – bitte prüfen</h3><p class="note" style="margin:0 0 6px">Haken weg, was nicht zum Urlaub gehört. Bis zur Prüfung zählen alle mit.</p><div class="list">' +
      chk.map(e => '<label class="row tpick"><input type="checkbox" data-tc="' + esc(e.id) + '" checked><span class="row-main"><span class="row-title">' + esc(e.merchant || catById(e.catId).name) + '</span><span class="row-sub">' + esc(DAYS.format(parseISO(e.date))) + ' · ' + esc(catLabel(e)) + '</span></span><span class="row-amt">' + (isRefund(e) ? '+' : '') + money(e.amount) + '</span></label>').join('') +
      '</div><button class="btn primary" id="tr-assign" style="width:100%;margin-top:10px">Prüfung abschließen</button></section>' : '') +
    (rows.length ? '<section class="panel"><h3>Wofür</h3><div class="list">' + rows.map(([cid, v]) => { const c = catById(cid); return '<div class="row">' + badge(c) + '<span class="row-main"><span class="row-title">' + esc(c.name) + '</span></span><span class="row-amt">' + money(v) + '</span></div>'; }).join('') + '</div></section>' : '') +
    '<section class="block"><div class="block-head"><h2>Buchungen</h2><span class="note">' + l.length + '</span></div>' + (l.length ? '<div class="list">' + l.map(e => entryRow(e, true)).join('') + '</div>' : '<div class="list"><div class="empty">Noch keine bestätigten Buchungen. Neue Buchungen im Zeitraum landen automatisch hier.</div></div>') + '</section>' +
    '<button class="btn w100" id="tr-edit">Reise bearbeiten</button>',
    root => {
      $('#tr-edit', root).onclick = () => openTripEdit(t.id);
      const as = $('#tr-assign', root);
      if (as) {
        const upd = () => { const n = root.querySelectorAll('[data-tc]:not(:checked)').length; as.textContent = n ? 'Prüfung abschließen, ' + n + ' herausnehmen' : 'Prüfung abschließen, alle behalten'; };
        root.querySelectorAll('[data-tc]').forEach(c => c.addEventListener('change', upd)); upd();
        as.onclick = async () => {
          const ch = [];
          root.querySelectorAll('[data-tc]').forEach(c => { const e = S.entries.get(c.dataset.tc); if (!e) return; const o = clean(e); delete o.tripCheck; if (!c.checked) { delete o.tripId; o.tripSkip = t.id; } ch.push(o); });
          await putEntries(ch); const out = ch.filter(e => !e.tripId).length;
          toast(out ? out + ' herausgenommen, Rest bestätigt' : 'Alle bestätigt'); openTrip(t.id);
        };
      }
    });
}
function openTripEdit(id){
  const t = tripById(id) || {id:'', name:'', from:today(), to:today(), budget:null, catId:''};
  const exp = cats().filter(c => c.kind === 'expense' && !c.saving), cur = tripCat(t);
  openSheet(id ? 'Reise bearbeiten' : 'Neue Reise',
    '<form id="tForm" class="stack" novalidate>' +
    '<label class="field"><span>Name</span><input class="input" id="t-name" value="' + esc(t.name) + '" placeholder="z. B. Kroatien Sommer" maxlength="40"></label>' +
    '<div class="formgrid"><label class="field"><span>Von</span><input class="input" type="date" id="t-from" value="' + esc(t.from) + '"></label><label class="field"><span>Bis</span><input class="input" type="date" id="t-to" value="' + esc(t.to) + '"></label></div>' +
    '<label class="field"><span>Budget für die Reise (optional)</span><span class="amount-wrap"><b>€</b><input class="input amount" id="t-budget" inputmode="decimal" placeholder="2.500" value="' + (t.budget ? esc((t.budget / 100).toFixed(2).replace('.', ',')) : '') + '"></span></label>' +
    '<label class="field"><span>Zählt aufs Budget von</span><select class="input" id="t-cat">' + exp.map(c => '<option value="' + esc(c.id) + '"' + (c.id === cur ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select></label>' +
    '<p class="note">Ausgaben der Reise belasten dieses Budget, nicht Freizeit, Tanken usw. In der Statistik bleiben sie in ihrer Kategorie.</p>' +
    '<p class="note" id="t-err" role="alert" hidden></p><div class="btnrow"><button class="btn primary grow" type="submit">Speichern</button>' + (id ? '<button class="btn" type="button" id="t-del">Löschen</button>' : '') + '</div></form>',
    root => {
      $('#tForm', root).addEventListener('submit', async ev => {
        ev.preventDefault();
        const err = m => { const e = $('#t-err', root); e.hidden = false; e.textContent = m; };
        const name = $('#t-name', root).value.trim(), from = $('#t-from', root).value, to = $('#t-to', root).value, bv = $('#t-budget', root).value.trim(), budget = bv ? toCents(bv) : null;
        if (!name) return err('Bitte einen Namen eingeben.');
        if (!validISO(from) || !validISO(to)) return err('Bitte Von und Bis wählen.');
        if (to < from) return err('„Bis“ liegt vor „Von“.');
        if (bv && !(budget > 0)) return err('Budget bitte als Betrag größer 0 eingeben oder leer lassen.');
        const p = clean(S.profile), n = {id:id || 't-' + newId(), name, from, to, budget:budget || null, catId:$('#t-cat', root).value};
        p.trips = p.trips || []; const i = p.trips.findIndex(x => x.id === n.id); if (i >= 0) p.trips[i] = n; else p.trips.push(n);
        await saveProfile(p); toast('Reise gespeichert'); openTrip(n.id);
      });
      const d = $('#t-del', root); if (d) d.onclick = async () => {
        if (!d.dataset.sure) { d.dataset.sure = 1; d.textContent = 'Reise löschen? Buchungen bleiben'; return; }
        const ch = allEntries().filter(e => e.tripId === id || e.tripSkip === id).map(e => { const o = clean(e); if (o.tripId === id) { delete o.tripId; delete o.tripCheck; } if (o.tripSkip === id) delete o.tripSkip; return o; });
        if (ch.length) await putEntries(ch);
        const p = clean(S.profile); p.trips = (p.trips || []).filter(x => x.id !== id); await saveProfile(p); closeSheet(); toast('Reise gelöscht');
      };
    });
}
