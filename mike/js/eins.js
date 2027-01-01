// Eine App: gemeinsame Bewegung und das Aussehen der Finanzen
'use strict';
/* ================= Finanzen im Aussehen des Vorrats =================
   Überschreibt nur Darstellung. Rechnen, Speichern und Verschlüsseln bleiben, wie sie sind. */
const SYM = '💨 🪥 👶 🧻 🧴 🧼 🧽 🗑 🔋 🕯 💡 💊 🐱 🐶 🌭 🍨 🧋 🍲 🫙 🥫 🍬 🍪 🍫 🍿 🥨 🍰 🍮 🌾 🥜 🥥 🥣 🥛 🧀 🍝 🍜 🍕 🍟 🍗 🥓 🥩 🐟 🧂 🌿 🫒 🧃 🥤 💧 ☕ 🍵 🍺 🍾 🍷 🥃 🍞 🥐 🥖 🫓 🍚 🫘 🫛 🌽 🍯 🥔 🧅 🧄 🥕 🍅 🥒 🫑 🌶 🥬 🥦 🍄 🥑 🫚 🍆 🎃 🍓 🫐 🍇 🍌 🍎 🍊 🍋 🍐 🍑 🍍 🍉 🥭 🥝 🍒 🧈 🥚 🍼 🧊 🐾 ❄ 🏠 🍳 🪜 🛁 🚗 🪴 📦 🍖 🍤 🍈 🥯 🥟 🥡 🍩 ⚠ 📮 🧾 ✨ 📏 🛒 🍽 🥗 🥪 🔌 💰 💶 👪 🏦 💳 👛 🎯 🔄 🎬 🛍 📺 📱 🎵 🐷 🏖 🪙 📈 🔑 🎁 ⚽ 🎓 🎒 🧸 ⚡ 🛡 ✈ 📅 🏆 🚌 👕 🔧 📚 🏥 📊 👤 🏷 💼 💾 🔒'.split(' '), SYM_C = 12, SYM_R = Math.ceil(SYM.length / SYM_C);
const zeichen = e => { const i = SYM.indexOf(String(e || '').replace(/\uFE0F/g, '')); return i < 0 ? esc(e) : '<i class="fe" style="background-position:' + ((i % SYM_C) / (SYM_C - 1) * 100).toFixed(3) + '% ' + (Math.floor(i / SYM_C) / (SYM_R - 1) * 100).toFixed(3) + '%"></i>'; };
const glyphZ = (e, tone) => '<span class="glyph emo" style="--t:' + (tone || 'var(--c12)') + '" aria-hidden="true">' + zeichen(e) + '</span>';
const ton = n => 'var(--c' + ((Number(n) || 0) % 20) + ')';
/* Symbol je Kategorie: feste Kennung, sonst nach dem Namen */
const CAT_Z = {lebensmittel:'🛒', wohnen:'🏠', mobilitaet:'🚗', auto:'🚗', restaurant:'🍽', freizeit:'🎬', kinder:'⚽', gesundheit:'💊', abos:'📺', versicherung:'🛡', shopping:'🛍', sonstiges:'📦', gehalt:'💰', lohn:'💰', beihilfe:'👪', einnahmen:'💶', haushalt:'🧽', schule:'🎒', geschenke:'🎁', reisen:'🏖', investment:'📈', ruecklage:'🐷', sonderzahlung:'✨', __transfer:'🔄'};
const CAT_W = [[/bitcoin|krypto|\bbtc\b/, '🪙'], [/invest|etf|depot|aktie|wertpapier|fonds|vorsorge|pension/, '📈'], [/spar|rücklage|ruecklage|notgroschen|reserve|tagesgeld/, '🐷'], [/strom|energie|\bgas\b|heiz|wärme/, '⚡'], [/handy|telefon|internet|mobilfunk/, '📱'], [/musik|spotify/, '🎵'], [/stream|netflix|abo|vertr[aä]g|gis|orf|\btv\b/, '📺'], [/versicher/, '🛡'], [/tank|sprit|auto|kfz|leasing|mobil|park|maut|vignette|werkstatt/, '🚗'], [/bahn|zug|bus|öffi|ticket/, '🚌'], [/kredit|darlehen|bank|gebühr|zinsen|steuer/, '🏦'], [/miete|wohn|haus(?!halt)|betriebskosten|grund/, '🏠'], [/lebensmittel|supermarkt|einkauf/, '🛒'], [/kaffee|bäcker/, '☕'], [/restaurant|café|cafe|essen|gastro|mittag|jause/, '🍽'], [/drogerie|pflege|hygiene|kosmetik|friseur/, '🧴'], [/gesund|arzt|apothek|medizin|zahn/, '💊'], [/baby|windel/, '🍼'], [/schul|kindergarten|kita|hort/, '🎒'], [/fu[sß]+ball|verein/, '⚽'], [/kind|spielzeug/, '🧸'], [/bildung|kurs|studium|fortbildung/, '🎓'], [/buch|zeitung/, '📚'], [/kleid|gewand|schuh|mode/, '👕'], [/shopping|online/, '🛍'], [/geschenk|spende/, '🎁'], [/reise|urlaub|hotel|flug|ferien/, '🏖'], [/sport|fitness|freizeit|hobby|kino|unterhalt/, '🎬'], [/garten|pflanze/, '🪴'], [/tier|hund|katze/, '🐾'], [/haushalt|putz|reinig/, '🧽'], [/reparatur|baumarkt|werkzeug|möbel|einricht/, '🔧'], [/technik|elektronik|computer/, '🔌'], [/gehalt|lohn|bezüge/, '💰'], [/beihilfe|familie/, '👪'], [/bonus|prämie|sonder|weihnachtsgeld|urlaubsgeld/, '✨'], [/arbeit|beruf|spesen|diät/, '💼'], [/bargeld|bar\b|einnahme|erstatt/, '💶'], [/sonst|divers|andere/, '📦']];
const catZeichen = c => { if (!c) return '📦'; if (CAT_Z[c.id]) return CAT_Z[c.id]; const n = String(c.name || '').toLowerCase(), x = CAT_W.find(([re]) => re.test(n)); return x ? x[1] : /^lohn-/.test(c.id || '') ? '💰' : c.saving ? '🐷' : c.kind === 'income' ? '💶' : '📦'; };
const kontoZeichen = c => { const n = String(c.name || '').toLowerCase(); return /bitcoin|krypto|\bbtc\b/.test(n) ? '🪙' : /spar|tagesgeld/.test(n) ? '🐷' : /depot|broker|etf/.test(n) ? '📈' : c.kind === 'cash' ? '👛' : c.kind === 'credit' ? '💳' : c.kind === 'account' ? '🏦' : '💳'; };
const konto = c => glyphZ(kontoZeichen(c), ton(c.color));
function badge(cat){ return glyphZ(catZeichen(cat), ton(cat.color)); }
const PFEIL = '<span class="need-go" aria-hidden="true"></span>';
const kopf = (t, rechts, art) => '<div class="group-head' + (art ? ' ' + art : '') + '"><span>' + t + '</span>' + (rechts || '') + '</div>';
/* ---------- Leiste und Rahmen ---------- */
const NAV_ID = ['uebersicht', 'eintraege', 'budgets', 'statistik', 'karten'];
const navIdx = t => t === 'fixkosten' ? 4 : Math.max(0, NAV_ID.indexOf(t));
let nav = null, navSig = '', offen = false;
function zuSeite(t, zug){
  const von = navIdx(S.tab), nach = navIdx(t), gleich = S.tab === t; if (gleich && zug === undefined) { window.scrollTo({top:0, behavior:Eins.calm() ? 'auto' : 'smooth'}); return; }
  if (gleich) return;
  S.tab = t; history.replaceState(null, '', '#' + t); render(); window.scrollTo(0, 0); Eins.slide($('#view'), nach - von);
}
function render(){
  const ml = $('#modeLine'); if (ml) ml.textContent = S.mode === 'local' ? 'Verschlüsselt' : S.mode === 'error' ? 'Kein Speicher' : 'Wird geladen …';
  if (!nav) nav = Eins.leiste(document.querySelector('.tabbar .pill'), ['--c3', '--c5', '--c8', '--c2', '--c6'], (i, zug) => zuSeite(NAV_ID[i], !!zug));
  document.body.dataset.tab = S.tab === 'fixkosten' ? 'karten' : S.tab;
  document.querySelectorAll('.tabbar .tab[data-tab]').forEach(b => { if (navIdx(S.tab) === NAV_ID.indexOf(b.dataset.tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  nav.to(navIdx(S.tab), !navSig); navSig = S.tab;
  const b = [];
  if (S.banner) b.push('<div class="banner"><b>Hinweis</b><span>' + esc(S.banner) + '</span></div>');
  if (S.updateReady) b.unshift('<div class="banner info"><b>Update</b><span>Eine neue Version ist da. <button class="linkbtn" data-act="reload">Jetzt neu laden</button></span></div>');
  $('#banners').innerHTML = b.join('');
  { const ab = $('#aiBtn'), md = S.ready ? mikeMood() : 'happy'; if (ab && ab.dataset.mood !== md) { ab.dataset.mood = md; ab.innerHTML = mikeSVG(md, 'mini'); } }
  if (!S.ready && S.mode !== 'error') { zimmer(); return; }                              // solange zu ist, bleiben Nebel und dunkles Zimmer stehen
  const v = $('#view'); document.documentElement.classList.add('auf');
  if (S.tab === 'eintraege') renderEntries(v);
  else { v.dataset.shell = ''; v.innerHTML = ({uebersicht:viewOverview, budgets:viewBudgets, karten:viewCards, statistik:viewStats, fixkosten:viewFixed}[S.tab] || viewOverview)(); }
  zimmer();
  if (!offen) { offen = true; if (!Eins.calm() && v.animate) v.animate([{opacity:.2, filter:'blur(14px)'}, {opacity:1, filter:'blur(0)'}], {duration:420, easing:'cubic-bezier(.2,.8,.2,1)'}); v.classList.add('neu'); setTimeout(() => v.classList.remove('neu'), 900); }
}
/* ---------- Übersicht: oben zählt heute, darunter der gewählte Monat ---------- */
function brauchtDich(){
  const t = today(), k = mkey(t), list = entriesIn(k), pace = paceOf(k), out = [], P = pl(k);
  const row = (g, title, sub, cls, amt, act, data) => out.push('<button class="row need" data-act="' + act + '"' + Object.entries(data || {}).map(([a, v]) => ' data-' + a + '="' + esc(v) + '"').join('') + '>' + g + '<span class="row-main"><span class="row-title">' + title + '</span><span class="row-sub ' + (cls || '') + '">' + sub + '</span></span>' + (amt ? '<span class="row-amt">' + amt + '</span>' : PFEIL) + '</button>');
  if (S.entries.size >= 5) { const d = SET.lastBackup ? dayDiff(t, SET.lastBackup.slice(0, 10)) : null; if (d == null || d >= 7) row(glyphZ('💾', 'var(--c2)'), 'Backup', d == null ? 'Noch keines. Jetzt sichern' : 'Letztes vor ' + d + ' Tagen. Jetzt sichern', 'warn', '', 'backup'); }
  { const m = addDays(t, 1), l = ((plannedIn(mkey(m)) || {})[m] || []).filter(r => r.type === 'expense').sort((a, b) => b.amount - a.amount);
    l.slice(0, 2).forEach(r => row(badge(catById(r.catId)), esc(ruleTitle(r)), 'geht morgen ab', 'warn', '− ' + money(r.amount), 'mike-cal', {day:m}));
    if (l.length > 2) row(glyphZ('📅', 'var(--c8)'), (l.length - 2) + ' weitere Abbuchungen', 'gehen morgen ab', '', '− ' + money(l.slice(2).reduce((a, r) => a + r.amount, 0)), 'mike-cal', {day:m}); }
  { const sp = spentByCat(forBudget(list)); cats().filter(c => c.kind === 'expense' && !c.saving && P.budgets[c.id]).map(c => ({c, v:sp[c.id] || 0, b:P.budgets[c.id]})).map(r => Object.assign(r, {st:catState(r.c, r.v, r.b, pace)})).filter(r => r.st === 'warn' || r.st === 'bad').sort((a, b) => b.v / b.b - a.v / a.b).slice(0, 3)
    .forEach(r => row(badge(r.c), esc(r.c.name), r.v > r.b ? money(r.v - r.b) + ' über dem Budget' : Math.round(r.v / r.b * 100) + ' % vom Budget verbraucht', r.st, '', 'cat-entries', {cat:r.c.id})); }
  { const pm = addMonths(k, -1); if (parseISO(t).getDate() <= 7 && entriesIn(pm).length && reviewSeen() !== pm) row(glyphZ('📊', 'var(--c3)'), 'Rückblick ' + esc(monthLabel(pm).split(' ')[0]), 'Plan und Ist, wo das Geld hinging', '', '', 'review', {k:pm}); }
  for (const e of warrantyList().filter(e => dayDiff(e.warrantyUntil, t) <= 60).slice(0, 2)) row(glyphZ('🛡', 'var(--c4)'), 'Garantie endet: ' + esc(e.merchant || catById(e.catId).name) + (e.note ? ' · ' + esc(e.note) : ''), 'am ' + esc(DAYL.format(parseISO(e.warrantyUntil))) + ', Mängel jetzt noch melden', 'warn', '', 'warranties');
  for (const x of detectSubs().filter(x => x.rise && dayDiff(t, x.last.date) <= 45).slice(0, 2)) row(glyphZ('📈', 'var(--c1)'), 'Preiserhöhung: ' + esc(x.merchant), '+ ' + money(x.rise) + ' auf ' + money(x.amount) + ' · ≈ + ' + money0(x.rise * (x.freq === 'monthly' ? 12 : 1)) + ' pro Jahr', 'warn', '', 'tab', {tab:'fixkosten'});
  return out;
}
/* ---------- Das Zimmer mit dem Sparglas. Solange zu ist, bleibt es dunkel und zeigt nichts außer Datum und Mike ---------- */
let zimmerText = '', zimmerLaune = 'wave', glasAlt = null;
const freieTage = k => { const n = parseISO(today()).getDate(), mit = new Set(entriesIn(k).filter(e => e.type === 'expense').map(e => e.date)); if (!mit.size) return 0; let f = 0; for (let i = 1; i <= n; i++) if (!mit.has(k + '-' + String(i).padStart(2, '0'))) f++; return f; };
const erstesZiel = () => { const l = (S.profile.goals || []).filter(g => g.target > 0).map(g => ({g, st:goalStatus(g)})); return l.find(x => x.st.left > 0) || l[0] || null; };
function zimmer(){
  const R = $('#raum'), da = S.tab === 'uebersicht' || !S.tab; if (!R) return; R.hidden = !da; if (!da) return;
  if (!R.firstChild || !Speis.frisch()) { R.innerHTML = Speis.html('f', '', 'data-act="assistant"') + '<section class="home-hi"></section>'; R.querySelector('.szene').classList.add('zu'); glasAlt = null; }
  if (!$('#sparglas')) R.querySelector('.dinge').innerHTML = '<button type="button" class="ding" data-act="mike-cal" data-day="" aria-label="Kalender" style="left:528px;top:118px;width:62px;height:68px"></button><button type="button" class="ding" data-act="tab" data-tab="eintraege" aria-label="Buchungen ansehen" style="left:560px;top:272px;width:62px;height:50px"></button><button type="button" class="ding" id="sparglas" aria-label="Sparziel" style="left:624px;top:222px;width:110px;height:98px"></button><span style="position:absolute;left:738px;top:128px">' + Speis.bild('🪴', 58) + '</span><span style="position:absolute;left:702px;top:141px">' + Speis.bild('📚', 44) + '</span>';
  const s = R.querySelector('.szene'), hi = R.querySelector('.home-hi');
  if (!S.ready) { s.classList.add('zu'); hi.innerHTML = ''; Speis.laune('sleepy'); Speis.glas(0, '?'); return; }
  R.querySelector('[data-act="mike-cal"]').dataset.day = today(); hi.innerHTML = zimmerText;
  const z = erstesZiel(), k = $('#sparglas'), p = z ? Math.floor(z.st.pct) : null; if (z) { k.dataset.act = 'goal-edit'; k.dataset.id = z.g.id; } else k.dataset.act = 'goal-add';
  k.setAttribute('aria-label', z ? 'Sparziel ' + z.g.name + ', ' + p + ' Prozent' : 'Sparziel anlegen');
  const rein = z && glasAlt && glasAlt.id === z.g.id && z.st.cur > glasAlt.cur, erst = s.classList.contains('zu'), voll = () => { Speis.glas(p, z ? p + ' %' : 'Ziel?'); if (rein) { Speis.laune('happy'); Speis.freu(); if (z.st.left === 0) Speis.konfetti(678, 220); } };
  Speis.laune(zimmerLaune); if (erst) requestAnimationFrame(() => requestAnimationFrame(() => { s.classList.remove('zu'); setTimeout(voll, Eins.calm() ? 0 : 420); })); else if (rein) Speis.flug('🪙', 34, 660, 96, 662, 262, 150, voll); else voll();
  glasAlt = z ? {id:z.g.id, cur:z.st.cur} : null;
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => zimmer()); else zimmer();
function viewOverview(){
  const t = today(), kn = mkey(t), k = S.month, isCur = k === kn, list = entriesIn(k), s = sums(list), pace = paceOf(k), tb = totalBudget(), days = isCur ? parseISO(t).getDate() : dim(k);
  /* heute */
  let zahl, dazu, schlecht = false; const tn = totalBudget(kn), ln = entriesIn(kn);
  if (tn) {
    const db = dailyBase(kn), rem = dim(kn) - parseISO(t).getDate() + 1, per = Math.floor((db.budget - db.spent(ln.filter(e => e.date < t)) - db.due) / rem), left = per - db.spent(ln.filter(e => e.date === t));
    if (per <= 0) { zahl = 'Aufgebraucht'; dazu = 'Keine Reserve mehr bis Monatsende' + esc(db.hint); schlecht = true; }
    else { zahl = money(Math.abs(left)); schlecht = left < 0; dazu = left >= 0 ? 'Heute noch verfügbar' : 'Heute über dem Tagesbudget'; }
  } else { zahl = money(sums(ln).exp); dazu = 'Ausgegeben im ' + esc(monthLabel(kn).split(' ')[0]); }
  zimmerText = '<h1 class="big' + (schlecht ? ' badtxt' : '') + (zahl.length > 11 ? ' lang' : '') + '">' + zahl + '</h1><p>' + dazu + '</p>'; zimmerLaune = schlecht ? 'worried' : S.entries.size ? mikeMood() : 'wave';
  let h = '<div class="home-acts"><button type="button" class="easybtn in" data-act="' + (S.canScan ? 'scan' : 'scan-info') + '">' + ICON.camera + '<span><b>Beleg</b><small>Foto für Mike</small></span></button>' +
    '<button type="button" class="easybtn out" data-act="add"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19z"/></svg><span><b>Ausgabe</b><small>Selbst eintippen</small></span></button>' +
    '<button type="button" class="linkbtn" id="plainIn" data-act="bank">Bank-PDF einlesen</button></div>';
  { const n = brauchtDich(); if (n.length) h += '<section class="stack">' + kopf('Braucht dich') + '<div class="list">' + n.join('') + '</div></section>'; }
  h += mikeCard();
  if (allEntries().some(e => e.example)) h += '<div class="exbar"><span>Beispieldaten sind aktiv.</span><button class="btn small" data-act="examples-remove">Entfernen</button></div>';
  if (S.ready && !S.entries.size) h += '<section class="panel"><h3>Erst einmal ausprobieren?</h3><p class="note">Lade Beispieldaten aus drei Monaten. Sie sind markiert und lassen sich in den Einstellungen mit einem Tipp wieder entfernen.</p><div class="btnrow"><button class="btn small" data-act="examples-load">Beispieldaten laden</button></div></section>';
  /* Monat */
  const sav = cats().some(c => c.saving); h += '<section class="stack">' + monthBar(monthLabel(k), 'month') + '<div class="sumcard"><div class="kv split"><div><span>Ausgaben</span><strong>' + money0(s.exp) + '</strong></div><div><span>Einnahmen</span><strong class="pos">' + money0(s.inc) + '</strong></div>' + (sav ? '<div><span>Gespart</span><strong class="' + (s.sav ? 'savtxt' : '') + '">' + money0(s.sav) + '</strong></div>' : '<div><span>Übrig</span><strong class="' + (s.bal < 0 ? 'badtxt' : '') + '">' + money0(s.bal) + '</strong></div>') + '</div>';
  if (tb) {
    const bs = budgetSpent(list), st = budgetState(bs, tb, pace) || 'ok', left = tb - bs, out = [];
    if (!pl().totalBudget) { const sp = spentByCat(forBudget(list)); for (const c of cats()) if (c.kind === 'expense' && !c.saving && !pl().budgets[c.id] && sp[c.id] > 0) out.push(c.name); }
    h += '<div class="sumfoot"><div class="hero-bar" role="img" aria-label="' + Math.round(bs / tb * 100) + ' Prozent des Budgets verbraucht"><span class="bar ' + st + '"><i style="width:' + Math.min(100, bs / tb * 100).toFixed(1) + '%"></i>' + (isCur && pace > 0 && pace < 1 ? '<em style="left:' + (pace * 100).toFixed(1) + '%"></em>' : '') + '</span><b>' + Math.round(bs / tb * 100) + ' %</b></div><p class="note hero-foot">' + money0(bs) + ' von ' + money0(tb) + ' Budget' + (out.length ? ' (ohne ' + esc(out.length <= 2 ? out.join(', ') : out.length + ' Kategorien') + ')' : '') + ' · ' + (left >= 0 ? 'noch ' + money0(left) : '<b class="badtxt">' + money0(-left) + ' drüber</b>') + (isCur ? ' · ' + (dim(k) - days) + (dim(k) - days === 1 ? ' Tag' : ' Tage') + ' übrig' : '') + '</p></div>';
  }
  h += '</div></section>';
  { const f = freieTage(kn); if (isCur && f >= 3) h += '<div class="pinn"><b>' + f + '</b><span>Tage im ' + esc(monthLabel(kn).split(' ')[0]) + ' ganz ohne Ausgaben</span></div>'; }
  if (isCur) h += forecastCard();
  return h + monthGlance(k, list);
}
/* ---------- Konten: gleiche Zeilen, Tipp öffnet das Blatt ---------- */
function kontoBlatt(id){
  const cd = cardById(id); if (!cd) return; const k = S.month, list = entriesIn(k), mine = list.filter(e => e.cardId === cd.id || e.toCardId === cd.id), s = sums(mine.filter(e => e.cardId === cd.id)), st = cardStatus(cd), f = [['Ausgaben ' + monthLabel(k).split(' ')[0], money(s.exp)], ['Buchungen', String(mine.length)]];
  if (cd.kind === 'credit' && cd.closingDay) {
    const p = billingPeriod(cd), sp = sums(allEntries().filter(e => e.cardId === cd.id && e.date >= p.from && e.date <= p.to)).exp, paid = mine.filter(e => e.type === 'transfer' && e.toCardId === cd.id).reduce((a, e) => a + e.amount, 0), kurz = d => DAY.format(parseISO(d)).replace(/^\S+\s/, '');
    f.push(['Abrechnung ' + kurz(p.from) + ' – ' + kurz(p.to), money(sp)]); if (paid) f.push(['Beglichen ' + monthLabel(k), money(paid)]); f.push(['Nächste Abrechnung', DAYL.format(parseISO(p.to))]);
  }
  openSheet(cd.name, '<div class="mike-head">' + konto(cd) + '<div><b>' + (st.known ? fmtCur(st.v, cardCur(cd)) : 'Noch kein Stand') + '</b><span>' + esc([st.known ? st.label : '', KIND[cd.kind] || '', cd.last4 ? '•••• ' + cd.last4 : ''].filter(Boolean).join(' · ')) + '</span></div></div>' +
    '<div class="panel"><dl class="fakten">' + f.map(([a, b]) => '<dt>' + esc(a) + '</dt><dd>' + esc(b) + '</dd>').join('') + '</dl></div>' + pocketList(cd) +
    '<div class="btnrow zwei"><button class="btn" data-act="card-entries" data-id="' + esc(id) + '">Buchungen</button>' + (st.known ? '<button class="btn" data-act="card-rec" data-id="' + esc(id) + '">Abgleichen</button>' : '') + '<button class="btn' + (st.known ? '' : ' primary') + '" data-act="card-edit" data-id="' + esc(id) + '">' + (st.known ? 'Bearbeiten' : 'Stand eintragen') + '</button></div>' +
    (cd.reconciled ? '<p class="note" style="text-align:center">Abgeglichen am ' + esc(DAYL.format(parseISO(String(cd.reconciled.date || cd.reconciled).slice(0, 10)))) + '</p>' : ''));
}
function viewCards(){
  const k = S.month, isCur = k === mkey(today()), list = entriesIn(k), neu = '<button class="linkbtn" data-act="card-add">+ Konto</button>';
  if (!S.profile.cards.length) return kopf('Konten', neu) + '<div class="list"><div class="empty">' + mikeEmpty('wave') + '<strong>Noch keine Konten</strong><span>Lege Konto, Karten oder Bargeld an. Die letzten vier Ziffern helfen beim Zuordnen gescannter Belege.</span><button class="btn small primary" data-act="card-add">Erstes Konto anlegen</button></div></div>' + fixSection();
  const ord = []; for (const c of activeCards()) if (!isPocket(c)) { ord.push(c); for (const p of pocketsOf(c.id)) if (!isInactive(p)) ord.push(p); }
  const stats = ord.map(cd => ({cd, st:cardStatus(cd)})), known = stats.filter(x => x.st.known), eurOf = x => toEur(x.st.raw, cardCur(x.cd), today()) || 0, tot = known.reduce((a, x) => a + eurOf(x), 0), open = known.filter(x => x.cd.kind === 'credit').reduce((a, x) => a - Math.min(0, eurOf(x)), 0);
  let h = '';
  if (known.length) {
    const f = isCur ? mikeForecast(k) : null; let fuss = '';
    if (f && f.day >= 3) { const inR = Math.max(0, f.inc - f.incNow), outR = f.recExp + f.restVar, end = tot + inR - outR - f.recSav; fuss = '<div class="foot fcline">Stand am Monatsende ca. <b class="' + (end < 0 ? 'badtxt' : '') + '">' + money0(end) + '</b><br>' + (inR ? '+' + money0(inR) + ' Einnahmen · ' : '') + '−' + money0(outR) + ' Ausgaben' + (f.recSav ? ' · −' + money0(f.recSav) + ' Sparen' : '') + '</div>'; }
    h += '<section class="hero mitte"><div class="eyebrow">Auf ' + (known.length < stats.length ? known.length + ' von ' + stats.length : 'allen') + ' Konten</div><div class="big' + (tot < 0 ? ' badtxt' : '') + '">' + money(tot) + '</div>' + (open ? '<div class="foot">Kreditkarten offen: ' + money(open) + '</div>' : '') + fuss + '</section>';
  }
  h += '<section class="stack">' + kopf('Konten', neu) + '<div class="list">' + stats.map(({cd, st}) => { const sp = sums(list.filter(e => e.cardId === cd.id)).exp;
    return '<button class="row' + (isPocket(cd) ? ' pocket-row' : '') + '" data-act="konto" data-id="' + esc(cd.id) + '">' + (isPocket(cd) ? '<span class="curtag">' + esc(cardCur(cd)) + '</span>' : konto(cd)) + '<span class="row-main"><span class="row-title">' + esc(cd.name) + '</span><span class="row-sub">' + (cd.last4 ? '••' + esc(cd.last4) : esc(KIND[cd.kind] || '')) + (sp ? ' · ' + esc(monthLabel(k).split(' ')[0]) + ' ' + money0(-sp) : '') + '</span></span>' +
      (st.known ? '<span class="row-amt' + (st.bad ? ' badtxt' : '') + '">' + fmtCur(cd.kind === 'credit' && st.label === 'offen' ? -st.v : st.v, cardCur(cd)) + '<small>' + st.label + (cardCur(cd) !== 'EUR' && toEur(st.v, cardCur(cd)) != null ? ' · ≈ ' + money0(toEur(st.v, cardCur(cd))) : '') + '</small></span>' : '<span class="chip info">Stand eintragen</span>') + '</button>'; }).join('') + '</div>' + inactiveLine() + '</section>';
  return h + fixSection();
}
function fixSection(){
  const act = S.profile.recurring.filter(isActive), alle = '<button class="linkbtn" data-act="tab" data-tab="fixkosten">' + (act.length ? 'Alle' : 'Einrichten') + '</button>';
  if (!act.length) return '<section class="stack">' + kopf('Fixkosten', alle) + '<div class="list"><button class="row" data-act="tab" data-tab="fixkosten">' + glyphZ('📅', 'var(--c6)') + '<span class="row-main"><span class="row-title">Daueraufträge anlegen</span><span class="row-sub">Kredit, Abos, Gehalt automatisch buchen</span></span>' + PFEIL + '</button></div></section>';
  const nx = act.map(r => ({r, d:nextDue(r)})).filter(x => x.d).sort((a, b) => a.d.localeCompare(b.d)).slice(0, 6);
  return '<section class="stack">' + kopf('Fixkosten · ' + money0(fixedSums().exp) + ' im Monat', alle) + '<div class="list">' + nx.map(({r, d}) => '<button class="row" data-act="rec-edit" data-id="' + esc(r.id) + '">' + badge(r.type === 'transfer' ? TRANSFER_CAT : catById(r.catId)) + '<span class="row-main"><span class="row-title">' + esc(ruleTitle(r)) + '</span><span class="row-sub' + (dayDiff(d, today()) <= 1 ? ' warn' : '') + '">' + esc(relDays(d)) + ' · ' + esc(DAY.format(parseISO(d))) + '</span></span><span class="row-amt ' + (r.type === 'income' ? 'pos' : '') + '">' + (r.type === 'income' ? '+ ' : r.type === 'transfer' ? '' : '− ') + money(r.amount) + '</span></button>').join('') + '</div></section>';
}
/* ---------- Aussehen: eine Einstellung für beide Bereiche, gespeichert beim Vorrat ---------- */
const vcfg = () => { try { return JSON.parse(localStorage.getItem('vorrat_cfg') || '{}') || {}; } catch (_) { return {}; } };
function getLook(){ const c = vcfg(); return {theme:c.theme === 'light' || c.theme === 'dark' ? c.theme : 'system', accent:c.color === 'ruhig' ? 'ruhig' : 'bunt'}; }
function applyLook(l){
  const r = document.documentElement; if (l.theme === 'light' || l.theme === 'dark') r.dataset.theme = l.theme; else delete r.dataset.theme; if (l.accent === 'ruhig') delete r.dataset.color; else r.dataset.color = 'bunt';
  try { localStorage.setItem('vorrat_cfg', JSON.stringify(Object.assign(vcfg(), {theme:l.theme === 'system' ? 'auto' : l.theme, color:l.accent}))); } catch (_) {}
}
function lookPanel(){
  const l = getLook(), seg = (t, at, o, v) => '<div class="field"><span>' + t + '</span><div class="seg" role="group" aria-label="' + t + '">' + o.map(([k, n]) => '<button type="button" ' + at + '="' + k + '" aria-pressed="' + (k === v) + '">' + n + '</button>').join('') + '</div></div>';
  return '<section class="panel"><h3>Aussehen</h3><p class="note">Gilt für Vorrat und Finanzen.</p>' + seg('Farben', 'data-look-accent', [['bunt', 'Bunt'], ['ruhig', 'Schlicht']], l.accent) + seg('Darstellung', 'data-look-theme', [['system', 'Auto'], ['light', 'Hell'], ['dark', 'Dunkel']], l.theme) +
    '<label class="note" style="display:flex;gap:8px;align-items:center;margin:0"><input type="checkbox" switch id="s-intro"' + (introOn() ? ' checked' : '') + '> Beim Öffnen mit Mike starten</label></section>';
}

/* Am Computer öffnet ein Klick aufs Datum gleich den Kalender, am Handy macht das iOS selbst */
document.addEventListener('click', e => { const i = e.target; if (i.matches && i.matches('.datepick>input') && matchMedia('(hover:hover) and (pointer:fine)').matches) { try { i.showPicker(); } catch (_) {} } });

/* Kein Zoom mit zwei Fingern, kein Text außerhalb von Feldern auswählen */
document.addEventListener('selectstart', e => { const t = e.target.nodeType === 1 ? e.target : e.target.parentElement; if (!t || !t.closest('input,textarea')) e.preventDefault(); });
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault(), {passive:false}));
/* Belege darf man vergrößern: mit zwei Fingern oder per Tipp, noch ein Tipp verkleinert, das Kreuz schließt */
(() => {
  const V = () => document.getElementById('viewer'); let z = 1, breit = 0, zwei = null, ruhe = 0;
  const weg = v => { z = 1; zwei = null; v.classList.remove('gross'); v.querySelector('img').style.width = ''; };
  /* fx, fy: Stelle im Bild (0 bis 1), die unter dem Punkt x, y am Schirm bleiben soll */
  const setze = (v, neu, fx, fy, x, y) => {
    const img = v.querySelector('img'); if (z === 1) breit = img.offsetWidth; neu = Math.min(6, neu); if (neu < 1.05) return weg(v);
    z = neu; v.classList.add('gross'); img.style.width = breit * z + 'px'; v.scrollLeft = img.offsetLeft + img.offsetWidth * fx - x; v.scrollTop = img.offsetTop + img.offsetHeight * fy - y;
  };
  const stelle = (v, x, y) => { const r = v.querySelector('img').getBoundingClientRect(), k = n => Math.max(0, Math.min(1, n)); return [k((x - r.left) / r.width), k((y - r.top) / r.height)]; };
  const paar = t => ({d:Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1, x:(t[0].clientX + t[1].clientX) / 2, y:(t[0].clientY + t[1].clientY) / 2});
  document.addEventListener('click', e => {
    const v = V(), img = v.querySelector('img');
    if (e.target.closest('.thumbs img')) { weg(v); if (!v.querySelector('.zu')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'zu'; b.setAttribute('aria-label', 'Schließen'); b.textContent = '✕'; v.appendChild(b); } return; }
    if (v.hidden || e.target.closest('.zu')) return; if (Date.now() - ruhe < 400) { e.stopPropagation(); return; }
    if (e.target !== img) return; e.stopPropagation(); if (z > 1) weg(v); else setze(v, 2.5, ...stelle(v, e.clientX, e.clientY), e.clientX, e.clientY);
  }, true);
  document.addEventListener('DOMContentLoaded', () => {
    const v = V();
    v.addEventListener('touchstart', e => { if (e.touches.length !== 2) return; e.preventDefault(); const p = paar(e.touches); zwei = {d:p.d, z, f:stelle(v, p.x, p.y)}; }, {passive:false});
    v.addEventListener('touchmove', e => { if (!zwei || e.touches.length !== 2) return; e.preventDefault(); const p = paar(e.touches); setze(v, Math.max(1.05, zwei.z * p.d / zwei.d), ...zwei.f, p.x, p.y); }, {passive:false});
    const aus = e => { if (zwei && e.touches.length < 2) { zwei = null; ruhe = Date.now(); if (z < 1.15) weg(v); } }; v.addEventListener('touchend', aus); v.addEventListener('touchcancel', aus);
  });
})();
