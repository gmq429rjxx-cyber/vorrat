// Kassabuch – Mike: Figur, Stimmung, Tageshinweise, Schnellerfassung per Text
'use strict';
/* ---------- Figur ----------
   Eigene Figur: eine kleine Kupfer-Eule mit wachem, leicht verschmitztem Blick. Gezeichnet als SVG, damit sie scharf bleibt und sich bewegen kann.
   Stimmungen: neutral, happy, proud, cool, wave, wink, worried, shocked, thinking, sleepy */
let mikeSeq = 0;
/* Extras nur, wenn die Daten schon geladen sind; Fehler dürfen Mike nie unsichtbar machen */
const mikeGearSafe = () => { try { return S.profile && S.entries ? mikeGear() : ''; } catch (_) { return ''; } };
/* „Ziel erreicht“ zeigt Mike nur, bis das Ziel einmal geöffnet wurde (localStorage, nur auf diesem iPhone) */
const closeGoalSeen = id => { try { return (JSON.parse(localStorage.getItem('kb-goal-seen') || '[]')).includes(id); } catch (_) { return true; } };
const markGoalSeen = id => { try { const l = JSON.parse(localStorage.getItem('kb-goal-seen') || '[]'); if (!l.includes(id)) { l.push(id); localStorage.setItem('kb-goal-seen', JSON.stringify(l.slice(-50))); } } catch (_) {} };
const MK_C = {body:'#8E6BB8', dark:'#6B4E94', light:'#EBE0F5', mask:'#CBB6E5', eye:'#FFF8EF', ink:'#2A1C14', beak:'#E8A23A', lid:'#7A5BA3', lidline:'#3D2A57'};
const MK_EL = [37, 46], MK_ER = [63, 46];
function mikeSVG(mood, cls){
  const id = 'mk' + (++mikeSeq), m = MIKE_FACE[mood] ? mood : 'neutral', f = MIKE_FACE[m], C = MK_C;
  const wingL = '<path d="M17 50 Q12 74 30 88 Q22 70 25 48 Z" fill="' + C.dark + '"/>';
  const wingR = f.wave ? '<path class="mk-wing" d="M74 62 Q90 54 95 32 L89 36 L90 27 L84 33 L83 25 Q80 42 71 50 Z" fill="' + C.dark + '"/>' : '<path d="M83 50 Q88 74 70 88 Q78 70 75 48 Z" fill="' + C.dark + '"/>';
  return '<svg class="mike ' + (cls || '') + ' mk-' + m + '" viewBox="0 0 100 100" aria-hidden="true">' +
    '<defs><radialGradient id="' + id + 'g" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#B69BDA"/><stop offset=".55" stop-color="' + C.body + '"/><stop offset="1" stop-color="#523877"/></radialGradient>' +
    '<clipPath id="' + id + 'c"><circle cx="' + MK_EL[0] + '" cy="' + MK_EL[1] + '" r="12"/><circle cx="' + MK_ER[0] + '" cy="' + MK_ER[1] + '" r="12"/></clipPath></defs>' +
    '<ellipse class="mk-shadow" cx="50" cy="95" rx="22" ry="3.2"/>' +
    '<g class="mk-body">' +
    '<path d="M26 31 L20 9 L31 19 L41 23 Z" fill="' + C.dark + '"/><path d="M74 31 L80 9 L69 19 L59 23 Z" fill="' + C.dark + '"/>' +
    '<ellipse cx="50" cy="57" rx="34" ry="36" fill="url(#' + id + 'g)"/>' + wingL + wingR +
    '<ellipse cx="50" cy="73" rx="19" ry="17" fill="' + C.light + '"/>' +
    '<path d="M41 69 l3 3 3 -3 M53 69 l3 3 3 -3 M47 77 l3 3 3 -3" fill="none" stroke="#A78BC9" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<ellipse cx="42" cy="25.5" rx="8" ry="3" fill="#FFFFFF" fill-opacity=".3" transform="rotate(-12 42 25.5)"/>' +
    '<circle cx="' + MK_EL[0] + '" cy="' + MK_EL[1] + '" r="15.5" fill="' + C.mask + '"/><circle cx="' + MK_ER[0] + '" cy="' + MK_ER[1] + '" r="15.5" fill="' + C.mask + '"/>' +
    '<g class="mk-eyes">' + f.eyes(id) + '</g>' + (f.beak || MK_BEAK) +
    '<ellipse cx="42" cy="92.5" rx="5" ry="2.4" fill="' + C.beak + '"/><ellipse cx="58" cy="92.5" rx="5" ry="2.4" fill="' + C.beak + '"/>' +
    '</g>' + (/\bnogear\b/.test(cls || '') ? '' : GEAR_SVG[mikeGearSafe()] || '') + (f.extra || '') + '</svg>';
}
/* kleine Mike-Figur für leere Listen */
const mikeEmpty = m => mikeSVG(m || 'wave', 'empty-mk bob');
const MK_BEAK = '<path d="M45 56 Q50 53.5 55 56 L50 65.5 Z" fill="' + MK_C.beak + '"/>';
const MK_BEAK_OPEN = '<path d="M45.5 56 Q50 54 54.5 56 L50 60.5 Z" fill="' + MK_C.beak + '"/><path d="M46.5 60 Q50 68 53.5 60 Q50 62 46.5 60 Z" fill="#5E2418"/>';
/* offenes Auge: Augapfel, Pupille (dx/dy verschoben), Lid oben (yl/yr = Lidkante links/rechts relativ zur Augenmitte, null = kein Lid) */
const MK_OPEN = ([cx, cy], o) => { o = o || {}; const r = o.r || 5.5, px = cx + (o.dx || 0), py = cy + (o.dy || 0);
  return '<circle cx="' + cx + '" cy="' + cy + '" r="12" fill="' + MK_C.eye + '"/><circle cx="' + px + '" cy="' + py + '" r="' + r + '" fill="' + MK_C.ink + '"/><circle cx="' + (px + r * .35) + '" cy="' + (py - r * .4) + '" r="' + Math.max(1.3, r * .32) + '" fill="#FFFFFF"/>'; };
const MK_LID = (id, [cx, cy], yl, yr) => { const ym = (yl + yr) / 2 + 2;
  return '<g clip-path="url(#' + id + 'c)"><path d="M' + (cx - 13) + ' ' + (cy + yl) + ' Q' + cx + ' ' + (cy + ym) + ' ' + (cx + 13) + ' ' + (cy + yr) + ' L' + (cx + 13) + ' ' + (cy - 14) + ' L' + (cx - 13) + ' ' + (cy - 14) + ' Z" fill="' + MK_C.lid + '"/>' +
    '<path d="M' + (cx - 13) + ' ' + (cy + yl) + ' Q' + cx + ' ' + (cy + ym) + ' ' + (cx + 13) + ' ' + (cy + yr) + '" fill="none" stroke="' + MK_C.lidline + '" stroke-width="2.2" stroke-linecap="round"/></g>'; };
const MK_HAPPY = ([cx, cy]) => '<path d="M' + (cx - 8) + ' ' + (cy + 3) + ' Q' + cx + ' ' + (cy - 7) + ' ' + (cx + 8) + ' ' + (cy + 3) + '" fill="none" stroke="' + MK_C.ink + '" stroke-width="3.2" stroke-linecap="round"/>';
const MK_SHUT = ([cx, cy]) => '<path d="M' + (cx - 8) + ' ' + (cy - 1) + ' Q' + cx + ' ' + (cy + 6) + ' ' + (cx + 8) + ' ' + (cy - 1) + '" fill="none" stroke="' + MK_C.ink + '" stroke-width="3" stroke-linecap="round"/>';
const MK_SPARK = (x, y, s) => '<path class="mk-spark" d="M' + x + ' ' + (y - 6 * s) + ' l' + 2 * s + ' ' + 4 * s + ' ' + 4 * s + ' ' + 2 * s + ' -' + 4 * s + ' ' + 2 * s + ' -' + 2 * s + ' ' + 4 * s + ' -' + 2 * s + ' -' + 4 * s + ' -' + 4 * s + ' -' + 2 * s + ' ' + 4 * s + ' -' + 2 * s + 'z" fill="#F2C14E"/>';
const MIKE_FACE = {
  neutral:{eyes:id => MK_OPEN(MK_EL, {dy:1}) + MK_OPEN(MK_ER, {dy:1}) + MK_LID(id, MK_EL, -5, -5) + MK_LID(id, MK_ER, -5, -5)},
  happy:{eyes:() => MK_HAPPY(MK_EL) + MK_HAPPY(MK_ER), beak:MK_BEAK_OPEN, extra:MK_SPARK(88, 22, 1)},
  proud:{eyes:() => MK_HAPPY(MK_EL) + MK_HAPPY(MK_ER), beak:MK_BEAK_OPEN,
    extra:'<g class="mk-confetti"><rect x="6" y="22" width="5" height="3" rx="1" fill="#7F9FEA" transform="rotate(-20 8 23)"/><rect x="88" y="32" width="5" height="3" rx="1" fill="#EE7CA2" transform="rotate(25 90 33)"/><circle cx="10" cy="44" r="2" fill="#F2C14E"/><circle cx="92" cy="52" r="2" fill="#5BC2A9"/><rect x="86" y="8" width="4" height="3" rx="1" fill="#F2C14E" transform="rotate(15 88 9)"/><rect x="8" y="6" width="4" height="3" rx="1" fill="#5BC2A9" transform="rotate(-35 10 7)"/></g>'},
  cool:{eyes:() => '<path d="M21 39.5 L79 39.5" stroke="#1E1A1F" stroke-width="3" stroke-linecap="round"/><rect x="23" y="38" width="25.5" height="17" rx="8" fill="#1E1A1F"/><rect x="51.5" y="38" width="25.5" height="17" rx="8" fill="#1E1A1F"/>' +
    '<path d="M28 42.5 L35 42.5 M56.5 42.5 L63.5 42.5" stroke="#77727F" stroke-width="2.2" stroke-linecap="round"/>', extra:MK_SPARK(86, 20, .8)},
  wave:{wave:true, eyes:id => MK_OPEN(MK_EL, {dx:1}) + MK_OPEN(MK_ER, {dx:1}) + MK_LID(id, MK_EL, -8, -8) + MK_LID(id, MK_ER, -8, -8), beak:MK_BEAK_OPEN},
  wink:{eyes:id => MK_OPEN(MK_EL) + MK_LID(id, MK_EL, -5, -5) + MK_HAPPY(MK_ER)},
  worried:{eyes:id => MK_OPEN(MK_EL, {dy:2.5}) + MK_OPEN(MK_ER, {dy:2.5}) + MK_LID(id, MK_EL, -1, -9) + MK_LID(id, MK_ER, -9, -1),
    extra:'<path class="mk-drop" d="M88 28 q-5 8 0 11 q5 -3 0 -11z" fill="#8CC8F0"/>'},
  shocked:{eyes:() => MK_OPEN(MK_EL, {r:3.6}) + MK_OPEN(MK_ER, {r:3.6}), beak:MK_BEAK_OPEN},
  thinking:{eyes:id => MK_OPEN(MK_EL, {dx:3, dy:-1}) + MK_OPEN(MK_ER, {dx:3, dy:-1}) + MK_LID(id, MK_EL, -11, -11) + MK_LID(id, MK_ER, -6, -4),
    extra:'<g class="mk-dots"><circle cx="82" cy="24" r="2.4" fill="currentColor"/><circle cx="89" cy="16" r="3" fill="currentColor"/><circle cx="96" cy="8" r="3.4" fill="currentColor"/></g>'},
  sleepy:{eyes:() => MK_SHUT(MK_EL) + MK_SHUT(MK_ER),
    extra:'<text class="mk-z" x="80" y="26" font-size="15" font-weight="700" fill="currentColor">z</text><text class="mk-z" x="90" y="14" font-size="11" font-weight="700" fill="currentColor">z</text>'},
};

/* ---------- Stimmung: aus der Lage im laufenden Monat, ganz lokal ---------- */
/* wie „Heute noch verfügbar“ in der Übersicht: Tagesbudget ohne Fixkosten */
function mikeDay(){
  const k = mkey(today()), tb = totalBudget(k); if (!tb) return null;
  const t = today(), list = entriesIn(k), remDays = dim(k) - parseISO(t).getDate() + 1, db = dailyBase(k);
  const perDay = Math.floor((db.budget - db.spent(list.filter(e => e.date < t)) - db.due) / remDays);
  return {perDay, left:perDay - db.spent(list.filter(e => e.date === t))};
}
function mikeMood(){
  const h = new Date().getHours();
  if (h >= 23 || h < 5) return 'sleepy';
  const d = mikeDay(); if (!d) return 'neutral';
  if (d.perDay <= 0) return 'shocked';
  const k = mkey(today()), P = pl(k), sp = spentByCat(forBudget(entriesIn(k)));
  if (d.left < 0 || cats().some(c => P.budgets[c.id] && c.kind === 'expense' && !c.saving && (sp[c.id] || 0) > P.budgets[c.id])) return 'worried';
  return d.left >= d.perDay * 0.5 ? 'happy' : 'neutral';
}

/* ---------- Tageshinweise: Regeln auf dem iPhone, keine Daten nach außen ---------- */
function mikeTips(){
  const t = today(), k = mkey(t), out = [], tips = [];
  if (S.month !== k) return [{mood:'neutral', text:'Du schaust auf ' + esc(monthLabel(S.month)) + '. Meine Hinweise gelten für den laufenden Monat.', acts:[{label:'Zum aktuellen Monat', act:'month-now'}]}];
  /* 1 · morgen geplante Abbuchungen */
  { const tm = addDays(t, 1), pl = (plannedIn(mkey(tm))[tm] || []).filter(r => r.type === 'expense');
    if (pl.length) { const sum = pl.reduce((a, r) => a + r.amount, 0), first = pl.slice().sort((a, b) => b.amount - a.amount)[0];
      tips.push({prio:90, mood:'thinking', text:'Morgen gehen <b>' + money0(sum) + '</b> ab: ' + esc(ruleTitle(first)) + (pl.length > 1 ? ' und ' + (pl.length - 1) + ' weitere' : '') + '.', acts:[{label:'Ansehen', act:'mike-cal', data:{day:tm}}]}); } }
  /* 2 · Budgets: drüber oder zu schnell */
  { const P = pl(k), list = entriesIn(k), sp = spentByCat(forBudget(list)), pace = paceOf(k);
    const over = [], fast = [];
    for (const c of cats()) {
      const b = P.budgets[c.id]; if (!b || c.kind !== 'expense' || c.saving) continue;
      const v = sp[c.id] || 0;
      if (v > b) over.push({c, d:v - b});
      else if (!isFixedCat(c) && v / b >= 0.7 && v / b > pace + 0.15) fast.push({c, r:v / b});
    }
    over.sort((a, b) => b.d - a.d); fast.sort((a, b) => b.r - a.r);
    if (over.length) tips.push({prio:85, mood:over[0].d > P.budgets[over[0].c.id] * 0.15 ? 'shocked' : 'worried', text:'<b>' + esc(over[0].c.name) + '</b> ist ' + money0(over[0].d) + ' über dem Budget' + (over.length > 1 ? ', dazu ' + (over.length - 1) + ' weitere Kategorie' + (over.length > 2 ? 'n' : '') : '') + '.', acts:[{label:'Budget ansehen', act:'budget-edit', data:{cat:over[0].c.id}}]});
    if (fast.length) tips.push({prio:70, mood:'worried', text:'<b>' + esc(fast[0].c.name) + '</b> ist schon bei ' + Math.round(fast[0].r * 100) + ' %, der Monat erst bei ' + Math.round(pace * 100) + ' %. Etwas bremsen?', acts:[{label:'Budget ansehen', act:'budget-edit', data:{cat:fast[0].c.id}}]}); }
  /* 3 · Reisen prüfen */
  for (const tr of (typeof tripList === 'function' ? tripList() : [])) { const n = tripToCheck(tr).length + tripCandidates(tr).length;
    if (n) { tips.push({prio:65, mood:'thinking', text:n + (n === 1 ? ' Buchung' : ' Buchungen') + ' für <b>' + esc(tr.name) + '</b> warten auf deine Prüfung.', acts:[{label:'Prüfen', act:'trip', data:{id:tr.id}}]}); break; } }
  /* 4 · Abo teurer */
  { const r = detectSubs().find(x => x.rise && dayDiff(t, x.last.date) <= 45);
    if (r) tips.push({prio:60, mood:'worried', text:'<b>' + esc(r.merchant) + '</b> ist ' + money(r.rise) + ' teurer geworden. Aufs Jahr ≈ ' + money0(r.rise * (r.freq === 'monthly' ? 12 : 1)) + '.', acts:[{label:'Abos', act:'tab', data:{tab:'fixkosten'}}]}); }
  /* 5 · Rückblick Vormonat */
  { const pm = addMonths(k, -1);
    if (parseISO(t).getDate() <= 10 && entriesIn(pm).length && closeSeen() !== pm) tips.push({prio:80, mood:'happy', text:'Der ' + esc(monthLabel(pm).split(' ')[0]) + ' ist abgeschlossen. Machen wir den Monatsabschluss? Dauert eine Minute.', acts:[{label:'Monatsabschluss', act:'mike-close', data:{k:pm}}, {label:'Rückblick', act:'review', data:{k:pm}}]}); }
  /* 6 · Backup */
  if (S.entries.size >= 5) { const d = SET.lastBackup ? dayDiff(t, SET.lastBackup.slice(0, 10)) : null;
    if (d == null || d >= 14) tips.push({prio:50, mood:'worried', text:(d == null ? 'Es gibt noch kein Backup.' : 'Letztes Backup vor ' + d + ' Tagen.') + ' Ein eigenes Backup schützt auch, wenn Handy und Pi gleichzeitig ausfallen.', acts:[{label:'Jetzt sichern', act:'backup'}]}); }
  /* 7 · Tagesbudget: Lob oder Bremse */
  { const d = mikeDay();
    if (d && d.perDay <= 0) tips.push({prio:88, mood:'shocked', text:'Das Budget für diesen Monat ist ohne Fixkosten aufgebraucht. Ab jetzt zählt jeder Euro.', acts:[{label:'Budgets', act:'tab', data:{tab:'budgets'}}]});
    else if (d && d.left < 0) tips.push({prio:55, mood:'worried', text:'Heute bist du ' + money0(-d.left) + ' über dem Tagesbudget. Morgen etwas ruhiger, dann passt es wieder.', acts:[]});
    else if (d && tips.length === 0) tips.push({prio:20, mood:d.left >= d.perDay * 0.5 ? 'cool' : 'happy', text:'Alles im Plan. Heute sind noch <b>' + money0(d.left) + '</b> frei.', acts:[]}); }
  /* 6b · Prognose */
  { const f = mikeForecast(); if (f && f.day >= 5 && (f.inc || f.exp)) {
    if (f.end < 0) tips.push({prio:72, mood:'worried', text:'Bei diesem Tempo landest du am Monatsende bei <b>−' + money0(-f.end) + '</b>. Im Alltag gehen gerade ca. ' + money0(f.pace) + ' pro Tag weg.', acts:[{label:'Wo sparen?', act:'mike-say'}]});
    else if (!tips.length) tips.push({prio:19, mood:'cool', text:'Prognose: Am Monatsende bleiben dir ca. <b>' + money0(f.end) + '</b> übrig.', acts:[]}); } }
  /* 6c · neuer Erfolg */
  { const seen = winsSeen(), nw = mikeWins().filter(w => w.got && !seen.has(w.id)); if (nw.length) tips.push({prio:60, mood:'proud', text:'Neuer Erfolg: <b>' + esc(nw[0].name) + '</b> – ' + esc(nw[0].desc) + '.' + (nw.length > 1 ? ' Und noch ' + (nw.length - 1) + ' mehr.' : ''), acts:[{label:'Erfolge ansehen', act:'mike-wins'}]}); }
  /* 7a · Auffälligkeiten */
  for (const x of mikeOdd()) tips.push(x);
  /* 7b · Wochenrückblick */
  { const wm = mikeWeekDue(); if (wm && weekSeen() !== wm && weekSpend(wm).n) tips.push({prio:79, mood:'happy', text:'Dein Wochenrückblick ist da: ' + esc(WK_D.format(parseISO(wm))) + ' bis ' + esc(WK_D.format(parseISO(addDays(wm, 6)))), acts:[{label:'Ansehen', act:'mike-week', data:{w:wm}}]}); }
  /* 8 · Sparziele: Mike rechnet mit */
  { const gs = (S.profile.goals || []).map(g => ({g, st:goalStatus(g)}));
    const late = gs.find(x => x.st.left > 0 && x.g.due && x.st.need && x.st.rate < x.st.need), done = gs.find(x => x.st.left === 0 && !closeGoalSeen(x.g.id));
    const ok = gs.find(x => x.st.left > 0 && x.st.eta);
    const due = g => MON.format(parseISO(g.due + '-01'));
    if (done) tips.push({prio:75, mood:'proud', text:'Sparziel <b>' + esc(done.g.name) + '</b> erreicht: ' + money0(done.g.target) + '. Stark!', acts:[{label:'Ansehen', act:'goal-edit', data:{id:done.g.id}}]});
    if (late) tips.push({prio:68, mood:'worried', text:'Für <b>' + esc(late.g.name) + '</b> bis ' + esc(due(late.g)) + ' brauchst du <b>' + money0(late.st.need) + '</b> im Monat. ' + (late.st.rate ? 'Aktuell sind es ' + money0(late.st.rate) + ', es fehlen also ' + money0(late.st.need - late.st.rate) + ' pro Monat.' : 'Dafür ist noch keine monatliche Sparrate eingeplant.'),
      acts:(late.g.catId ? [{label:'Sparrate anpassen', act:'budget-edit', data:{cat:late.g.catId}}] : []).concat([{label:'Rechnen', act:'goal-edit', data:{id:late.g.id}}])});
    else if (ok) tips.push({prio:tips.length ? 24 : 21, mood:'cool', text:'<b>' + esc(ok.g.name) + '</b>: ' + money0(ok.st.cur) + ' von ' + money0(ok.g.target) + '. Bei ' + money0(ok.st.rate) + ' im Monat bist du ca. ' + esc(MON.format(parseISO(ok.st.eta + '-01'))) + ' am Ziel' + (ok.g.due ? ', also rechtzeitig.' : '.'), acts:[{label:'Rechnen', act:'goal-edit', data:{id:ok.g.id}}]});
    if (!gs.length && S.entries.size >= 10 && cats().some(c => c.saving)) tips.push({prio:12, mood:'wave', text:'Leg ein Sparziel an, z. B. für einen Notgroschen. Ich sag dir dann, wie viel du im Monat brauchst und ob du im Plan bist.', acts:[{label:'Sparziel anlegen', act:'goal-add'}]}); }
  tips.sort((a, b) => b.prio - a.prio);
  for (const x of tips) out.push(x);
  if (!out.length) out.push({mood:S.entries.size ? 'happy' : 'wave', text:S.entries.size ? 'Alles ruhig. Erfass einfach weiter – oder sag mir kurz, was du ausgegeben hast.' : 'Servus, ich bin Mike. Sag mir einfach, was du ausgegeben hast, z. B. „12,50 Bäckerei“.', acts:[]});
  return out;
}
function mikeCard(){
  const tips = mikeTips(), i = (S.mikeIdx || 0) % tips.length, tp = tips[i];
  const btn = a => '<button class="btn small" data-act="' + a.act + '"' + Object.entries(a.data || {}).map(([k, v]) => ' data-' + k + '="' + esc(v) + '"').join('') + '>' + esc(a.label) + '</button>';
  return '<section class="mike-card"><button class="mike-av" data-act="mike-next" aria-label="Nächster Hinweis von Mike">' + mikeSVG(tp.mood, 'bob') + '</button>' +
    '<div class="mike-body"><div class="mike-name">Mike' + (() => { const n = mikeWins().filter(w => w.got).length; return '<button class="linkbtn mike-stars" data-act="mike-wins" aria-label="' + n + ' Erfolge">★ ' + n + '</button>'; })() + (tips.length > 1 ? '<button class="linkbtn" data-act="mike-next">' + (i + 1) + ' von ' + tips.length + ' ›</button>' : '') + '</div><p>' + tp.text + '</p>' +
    '<div class="mike-acts">' + (tp.acts || []).map(btn).join('') + '<button class="btn small mike-say" data-act="mike-say">' + ICON.plus + 'Sag\'s Mike</button></div></div></section>';
}

/* ---------- Schnellerfassung: „45 Tanken gestern Revolut“ ---------- */
const MIKE_SHOPS = [
  [/\b(lidl|billa|spar|hofer|penny|merkur|interspar|eurospar|mpreis|unimarkt|supermarkt|bäcker\w*|metzger\w*|fleischer\w*|markt)\b/i, /lebensmittel/i],
  [/\b(omv|shell|bp|eni|avia|turmöl|jet|tankstelle|tanken|diesel|benzin|sprit)\b/i, /tank|mobil/i],
  [/\b(restaurant|pizza\w*|kebab|döner|mcdonald\w*|burger\w*|gasthaus|wirt\w*|café|cafe|kaffee|kino|essen)\b/i, /freizeit/i],
  [/\b(dm|bipa|müller|drogerie|ikea|baumarkt|obi|hornbach|lagerhaus)\b/i, /haushalt|drogerie/i],
  [/\b(apotheke|arzt|ärztin|zahnarzt|optiker)\b/i, /gesundheit/i],
  [/\b(gehalt|lohn)\b/i, /gehalt|lohn/i],
];
function mikeParse(text){
  text = mikeNum(text);
  let s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ';
  let date = today();
  const dm = s.match(/\b(vorgestern|gestern|heute)\b/i), dd = s.match(/\bam\s+(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?\b/) || s.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=\s)/);   // Datum nur mit „am“ oder Schlusspunkt, damit 3.12 als Betrag bleibt
  if (dm) { date = addDays(today(), {heute:0, gestern:-1, vorgestern:-2}[dm[1].toLowerCase()]); s = s.replace(dm[0], ' '); }
  else if (dd) { const y = dd[3] ? (dd[3].length === 2 ? '20' + dd[3] : dd[3]) : today().slice(0, 4), iso = y + '-' + pad(+dd[2]) + '-' + pad(+dd[1]); if (validISO(iso)) { date = iso > today() && !dd[3] ? (+y - 1) + iso.slice(4) : iso; s = s.replace(dd[0], ' '); } }
  const am = s.match(/([+-]?)\s*(?:€\s*)?(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:€|eur(?:o)?\b)?/i);
  if (!am) return null;
  const amount = Math.round(parseFloat(am[2].replace(',', '.')) * 100); if (!(amount > 0)) return null;
  s = s.replace(am[0], ' ');
  /* Karte nach Name */
  let cardId = '';
  for (const c of activeCards()) { const w = (c.name || '').toLowerCase().split(/\s+/).filter(x => x.length >= 3); const hit = w.find(x => new RegExp('\\b' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(s)); if (hit) { cardId = c.id; s = s.replace(new RegExp('\\b' + hit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i'), ' '); break; } }
  if (/\b(bar|bargeld|cash)\b/i.test(s)) { const b = activeCards().find(c => c.kind === 'cash'); if (b && !cardId) cardId = b.id; s = s.replace(/\b(bar|bargeld|cash)\b/i, ' '); }
  /* Typ */
  let type = am[1] === '+' || /\b(einnahme|bekommen|erhalten|gehalt|lohn|zurück\w*)\b/i.test(s) ? 'income' : 'expense';
  s = s.replace(/\b(am|für|bei|im|in|beim|von|mit|auf|ausgegeben|bezahlt|gezahlt|einnahme|bekommen|erhalten)\b/gi, ' ');
  /* Kategorie: Name, früherer Händler, bekannte Geschäfte */
  const all = cats().filter(c => type === 'income' ? c.kind === 'income' : c.kind === 'expense');
  let catId = '', catWord = '';
  for (const c of all) { const n = c.name.toLowerCase().split(/[\s&,/]+/).filter(x => x.length >= 4); const w = n.find(x => s.toLowerCase().includes(x)); if (w) { catId = c.id; catWord = w; break; } }
  if (catWord) s = s.replace(new RegExp(catWord, 'i'), ' ');
  const merchant = s.replace(/\s+/g, ' ').trim().replace(/^[-–,.]+|[-–,.]+$/g, '').trim();
  const mer = merchant ? merchant.charAt(0).toUpperCase() + merchant.slice(1) : '';
  if (!catId && mer) catId = mikeRuleCat(mer);
  if (!catId && mer) { const prev = allEntries().filter(e => (e.merchant || '').toLowerCase() === mer.toLowerCase() && e.type === type).sort(byDateDesc)[0]; if (prev) { catId = prev.catId; if (!cardId) cardId = prev.cardId || ''; } }
  if (!catId) for (const [re, cre] of MIKE_SHOPS) if (re.test(' ' + text + ' ')) { const c = all.find(x => cre.test(x.name) || cre.test(x.id)); if (c) { catId = c.id; break; } }
  if (!catId) catId = type === 'income' ? ((all.find(c => c.id === 'einnahmen') || all[0] || {}).id || '') : ((all.find(c => c.id === 'sonstiges') || all[0] || {}).id || '');
  if (!cardId) cardId = lastCard.get() && cardById(lastCard.get()) ? lastCard.get() : ((activeCards()[0] || {}).id || '');
  return {type, amount, date, catId, cardId, merchant:mer};
}
/* sieht nach Buchung aus, nicht nach Frage? */
const mikeLooksLikeBooking = q => /\d/.test(q) && !/\?/.test(q) && q.length <= 90 && !/^\s*(wie|was|wo|wann|warum|wieso|welche\w*|wieviel|zeig\w*|liste|vergleich\w*|hab|habe|bin|kann|soll|setz\w*|leg\w*|änder\w*|mach\w*|erstell\w*|erhöh\w*|senk\w*|stell\w*|plan\w*)\b/i.test(q) && !/\b(budget\w*|reise|urlaub|ab (jänner|januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember|nächste\w*))\b/i.test(q);
function mikePreview(p, id){
  const c = catById(p.catId), cd = cardById(p.cardId);
  return '<div class="msg ai mike-book" id="' + id + '"><b>' + (p.type === 'income' ? 'Einnahme' : 'Ausgabe') + ' ' + money(p.amount) + '</b><br>' + esc([c.name, p.date === today() ? 'heute' : p.date === addDays(today(), -1) ? 'gestern' : DAY.format(parseISO(p.date)), cd ? cd.name : '', p.merchant].filter(Boolean).join(' · ')) +
    '<div class="mike-acts"><button type="button" class="btn small primary" data-mk-book>Buchen</button><button type="button" class="btn small" data-mk-edit>Ändern</button></div></div>';
}
async function mikeBook(p){
  const e = {id:newId(), type:p.type, amount:p.amount, catId:p.catId, cardId:p.cardId, date:p.date, merchant:p.merchant, note:'', persons:personsFor(p.merchant), source:'mike'};
  if (p.cardId) lastCard.set(p.cardId);
  await saveEntry(e); return e;
}

/* ---------- Aktionen: nur nach Bestätigung ----------
   Ein Vorschlag (von der KI oder vom Monatsabschluss) wird hier geprüft, beschrieben und erst nach Tipp auf „Bestätigen“ ausgeführt. */
const mkCents = v => v == null ? null : Math.round(Number(v) * 100);
function mikeCheck(a){
  if (!a || typeof a !== 'object') return {error:'invalid'};
  if (a.kind === 'budget') {
    const c = S.profile.categories.find(x => x.id === a.category);
    if (!c || c.kind !== 'expense') return {error:'unknown expense category id'};
    const amount = mkCents(a.amount); if (amount != null && !(amount > 0 && amount < 1e8)) return {error:'amount out of range'};
    const from = /^\d{4}-(0[1-9]|1[0-2])$/.test(a.from || '') ? a.from : mkey(today());
    return {kind:'budget', category:c.id, amount, per:a.per === 'year' ? 'year' : 'month', from};
  }
  if (a.kind === 'trip') {
    const name = String(a.name || '').trim().slice(0, 40); if (!name) return {error:'name missing'};
    if (!validISO(a.from) || !validISO(a.to) || a.to < a.from) return {error:'invalid dates'};
    const budget = a.budget == null ? null : mkCents(a.budget); if (budget != null && !(budget > 0 && budget < 1e8)) return {error:'budget out of range'};
    return {kind:'trip', name, from:a.from, to:a.to, budget};
  }
  if (a.kind === 'note') { const text = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 200); return text.length >= 3 ? {kind:'note', text} : {error:'text missing'}; }
  if (a.kind === 'booking') {
    const type = a.type === 'income' ? 'income' : 'expense', c = S.profile.categories.find(x => x.id === a.category);
    if (!c || (type === 'income') !== (c.kind === 'income')) return {error:'category does not fit the type'};
    const amount = mkCents(a.amount); if (!(amount > 0 && amount < 1e8)) return {error:'amount out of range'};
    return {kind:'booking', type, amount, catId:c.id, date:validISO(a.date) ? a.date : today(), merchant:String(a.merchant || '').trim().slice(0, 60)};
  }
  return {error:'unknown proposal'};
}
function mikeDescribe(v, plain){
  const b = s => plain ? s : '<b>' + esc(s) + '</b>';
  if (v.kind === 'budget') { const c = catById(v.category), P = pl(v.from), cur = v.per === 'year' ? (P.yearBudgets || {})[v.category] : P.budgets[v.category];
    return 'Budget ' + b(c.name) + ' ab ' + esc(monthLabel(v.from)) + ': ' + (v.amount == null ? 'entfernen' : money0(v.amount) + (v.per === 'year' ? ' pro Jahr' : ' pro Monat')) + (cur ? ' (bisher ' + money0(cur) + ')' : ''); }
  if (v.kind === 'trip') return 'Reise ' + b(v.name) + ' anlegen: ' + esc(DAY.format(parseISO(v.from))) + ' bis ' + esc(DAY.format(parseISO(v.to))) + (v.budget ? ', Budget ' + money0(v.budget) : '');
  if (v.kind === 'note') return 'Merken: ' + b('„' + v.text + '“');
  if (v.kind === 'booking') return (v.type === 'income' ? 'Einnahme ' : 'Ausgabe ') + b(money(v.amount)) + ' · ' + esc(catById(v.catId).name) + ' · ' + esc(DAY.format(parseISO(v.date))) + (v.merchant ? ' · ' + esc(v.merchant) : '');
  return '';
}
async function mikeApply(v){
  if (v.kind === 'budget') {
    const p = clean(S.profile);
    planEdit(p, v.from, x => { x.budgets = x.budgets || {}; x.yearBudgets = x.yearBudgets || {};
      if (v.amount == null) { delete x.budgets[v.category]; delete x.yearBudgets[v.category]; }
      else if (v.per === 'year') { x.yearBudgets[v.category] = v.amount; delete x.budgets[v.category]; }
      else { x.budgets[v.category] = v.amount; delete x.yearBudgets[v.category]; } });
    await saveProfile(p); return 'Erledigt. Gilt ab ' + monthLabel(v.from) + ', frühere Monate bleiben.';
  }
  if (v.kind === 'note') { const it = mikeMemIntent('merk dir ' + v.text) || {kind:'remember', text:v.text}; await mikeRemember(it); return 'Gemerkt.'; }
  if (v.kind === 'trip') { const p = clean(S.profile); p.trips = p.trips || []; p.trips.push({id:'t-' + newId(), name:v.name, from:v.from, to:v.to, budget:v.budget, catId:''}); await saveProfile(p); return 'Reise angelegt.'; }
  if (v.kind === 'booking') { await mikeBook({type:v.type, amount:v.amount, catId:v.catId, date:v.date, merchant:v.merchant, cardId:lastCard.get() && cardById(lastCard.get()) ? lastCard.get() : ((activeCards()[0] || {}).id || '')}); return 'Gebucht.'; }
}
function mikeActionCard(log, v){
  const id = 'mka' + newId();
  log.insertAdjacentHTML('beforeend', '<div class="msg ai mike-book" id="' + id + '">' + mikeDescribe(v) + '<div class="mike-acts"><button type="button" class="btn small primary" data-mk-ok>Bestätigen</button><button type="button" class="btn small" data-mk-no>Abbrechen</button></div></div>');
  const box = document.getElementById(id), acts = box.querySelector('.mike-acts');
  box.querySelector('[data-mk-ok]').onclick = async () => { acts.innerHTML = ''; const m = await mikeApply(v); acts.outerHTML = '<div class="note" style="margin-top:6px">' + esc(m) + ' ✓</div>'; toast(m); };
  box.querySelector('[data-mk-no]').onclick = () => { acts.outerHTML = '<div class="note" style="margin-top:6px">Verworfen.</div>'; };
}

/* ---------- Monatsabschluss: Bilanz, Ausreißer, Budget-Vorschläge – alles auf dem iPhone ---------- */
const ceil10 = c => Math.ceil(c / 1000) * 1000;
function mikeClose(k){
  const list = entriesIn(k), P = pl(k), sp = spentByCat(forBudget(list)), tb = totalBudget(k), bs = budgetSpent(list, k), s = sums(list);
  const from = addMonths(k, 1) > mkey(today()) ? addMonths(k, 1) : mkey(today());
  const hist = [addMonths(k, -2), addMonths(k, -1), k].filter(m => entriesIn(m).length).map(m => spentByCat(forBudget(entriesIn(m))));
  const over = [], under = [], props = [];
  for (const c of cats()) {
    const b = P.budgets[c.id]; if (!b || c.kind !== 'expense' || c.saving) continue;
    const a = sp[c.id] || 0, avg = hist.reduce((t, h) => t + (h[c.id] || 0), 0) / Math.max(1, hist.length), d = a - b;
    if (d > 1000) over.push({c, d, a}); else if (d < -1000) under.push({c, d, a});
    const cur = pl(from).budgets[c.id];
    if (cur !== b) continue;   // ab dem Folgemonat schon selbst geändert
    let nb = null, why = '';
    if (isFixedCat(c)) { if (a > b * 1.03) { nb = ceil10(a); why = 'Fixkosten gestiegen'; } }
    else if (a > b && avg > b * 1.05) { nb = ceil10(avg); why = hist.length > 1 ? 'Ø ' + hist.length + ' Monate ' + money0(avg) : 'tatsächlich ' + money0(a); }
    else if (a < b * 0.8 && avg < b * 0.8) { nb = ceil10(Math.max(a, avg) * 1.1); why = 'mehrmals deutlich drunter, Ø ' + money0(avg); }
    if (nb && nb !== b) props.push({kind:'budget', category:c.id, amount:nb, per:'month', from, was:b, why});
  }
  over.sort((x, y) => y.d - x.d); under.sort((x, y) => x.d - y.d);
  const top = c => list.filter(e => e.type === 'expense' && (e.catId === c.id || (isSplit(e) && catShares(e).some(([id]) => id === c.id)))).sort((x, y) => y.amount - x.amount)[0];
  return {k, tb, bs, s, over:over.slice(0, 3).map(o => Object.assign(o, {top:top(o.c)})), under:under.slice(0, 3), props, from};
}
function closeSeen(){ try { return localStorage.getItem('kb-close-seen') || ''; } catch (_) { return ''; } }
function openMikeClose(k){
  try { localStorage.setItem('kb-close-seen', k); } catch (_) {}
  const r = mikeClose(k), mon = monthLabel(k).split(' ')[0], good = r.tb && r.bs <= r.tb;
  const say = [];
  if (r.tb) say.push((good ? 'Gut gemacht: ' : 'Der ' + esc(mon) + ' war teurer als geplant: ') + '<b>' + money0(r.bs) + '</b> von ' + money0(r.tb) + ' Budget, ' + (good ? money0(r.tb - r.bs) + ' drunter.' : money0(r.bs - r.tb) + ' drüber.') + (r.s.inc ? ' Sparquote ' + saveRate(r.s) + ' %.' : ''));
  else say.push('Im ' + esc(mon) + ' hast du ' + money0(r.s.exp) + ' ausgegeben' + (r.s.inc ? ', Sparquote ' + saveRate(r.s) + ' %' : '') + '. Ohne Budgets kann ich nicht vergleichen.');
  if (r.over.length) say.push('Drüber: ' + r.over.map(o => '<b>' + esc(o.c.name) + '</b> +' + money0(o.d) + (o.top ? ' (größter Posten ' + esc(o.top.merchant || '–') + ' ' + money0(o.top.amount) + ')' : '')).join(', ') + '. Waren das Ausreißer oder wird das öfter so sein?');
  if (r.under.length) say.push('Drunter: ' + r.under.map(o => esc(o.c.name) + ' ' + money0(o.d)).join(', ') + '.');
  const props = r.props.map((p, i) => '<label class="row tpick"><input type="checkbox" data-cp="' + i + '" checked><span class="row-main"><span class="row-title">' + esc(catById(p.category).name) + ': ' + money0(p.was) + ' → ' + money0(p.amount) + '</span><span class="row-sub">' + esc(p.why) + '</span></span></label>').join('');
  openSheet('Monatsabschluss ' + mon, '<div class="mike-head">' + mikeSVG(good ? 'cool' : r.tb ? 'worried' : 'neutral', 'bob') + '<div><span>Ich hab den ' + esc(mon) + ' für dich durchgerechnet.</span></div></div>' +
    '<div class="chat" id="mcLog">' + say.map(t => '<div class="msg ai"><p>' + t + '</p></div>').join('') +
    (props ? '<div class="msg ai"><p>Mein Vorschlag für die Budgets ab <b>' + esc(monthLabel(r.from)) + '</b>. Der ' + esc(mon) + ' bleibt, wie er war.</p></div></div><div class="list">' + props + '</div><button class="btn primary" id="mc-go">Ausgewählte übernehmen</button>'
      : '<div class="msg ai"><p>Dein Plan passt, ich würde nichts ändern.</p></div></div>') +
    (SET.apiKey ? '<button class="btn" id="mc-ai">Mit Mike genauer besprechen</button>' : '') +
    '<p class="note">Berechnet auf dem iPhone, ohne Internet. Ausreißer kannst du abwählen, bevor du übernimmst.</p>',
    root => {
      const go = $('#mc-go', root);
      if (go) go.onclick = async () => { const sel = [...root.querySelectorAll('[data-cp]:checked')].map(c => r.props[+c.dataset.cp]); if (!sel.length) { toast('Nichts ausgewählt'); return; }
        const p = clean(S.profile); for (const v of sel) planEdit(p, v.from, x => { x.budgets = x.budgets || {}; x.budgets[v.category] = v.amount; if (x.yearBudgets) delete x.yearBudgets[v.category]; });
        await saveProfile(p); go.disabled = true; go.textContent = 'Übernommen ✓'; $('#mcLog', root).insertAdjacentHTML('beforeend', '<div class="msg ai"><p>Erledigt: ' + sel.length + (sel.length === 1 ? ' Budget' : ' Budgets') + ' ab ' + esc(monthLabel(r.from)) + ' angepasst.</p></div>'); toast('Budgets ab ' + monthLabel(r.from) + ' angepasst'); };
      const ai = $('#mc-ai', root); if (ai) ai.onclick = () => openAssistant(false, 'Mach mit mir den Monatsabschluss für ' + monthLabel(k) + ': was lief gut, was nicht, und welche Budgets sollte ich ab ' + monthLabel(r.from) + ' ändern?');
    });
}

/* ---------- Wochenrückblick: sonntags, lokal gerechnet, ohne Internet ---------- */
const WK_D = new Intl.DateTimeFormat('de-AT', {day:'numeric', month:'short'});
const weekMon = d => addDays(d, -((parseISO(d).getDay() + 6) % 7));
/* welche Woche ist dran? Sonntag ab Mittag: die laufende, Montag und Dienstag: die vergangene */
function mikeWeekDue(){
  const t = today(), wd = (parseISO(t).getDay() + 6) % 7;
  if (wd === 6 && new Date().getHours() >= 12) return weekMon(t);
  if (wd <= 1) return addDays(weekMon(t), -7);
  return null;
}
const weekSeen = () => { try { return localStorage.getItem('kb-week-seen'); } catch (_) { return null; } };
/* variable Ausgaben einer Woche (ohne Fixkosten, Sparen, Daueraufträge, Umbuchungen), Gutschriften abgezogen */
function weekSpend(mon){
  const fixed = new Set(cats().filter(c => c.kind === 'expense' && (c.saving || isFixedCat(c))).map(c => c.id)), end = addDays(mon, 6), by = {};
  let tot = 0, top = null, n = 0;
  for (const e of allEntries()) { if (e.date < mon || e.date > end || e.recurringId || e.type === 'transfer') continue;
    const sg = e.type === 'expense' ? 1 : isRefund(e) ? -1 : 0; if (!sg) continue; let part = 0;
    for (const [c, a] of catShares(e)) if (!fixed.has(c)) { by[c] = (by[c] || 0) + sg * a; part += sg * a; }
    if (part) { tot += part; n++; } if (sg > 0 && part > 0 && (!top || part > top.v)) top = {e, v:part}; }
  return {mon, end, tot:Math.max(0, tot), by, top, n};
}
function mikeWeek(mon){
  const w = weekSpend(mon), prev = [1, 2, 3, 4].map(i => weekSpend(addDays(mon, -7 * i))).filter(x => x.n), avgBy = {};
  const avg = prev.length ? Math.round(prev.reduce((a, x) => a + x.tot, 0) / prev.length) : null;
  for (const x of prev) for (const [c, v] of Object.entries(x.by)) avgBy[c] = (avgBy[c] || 0) + v / prev.length;
  const ids = new Set(Object.keys(w.by).concat(Object.keys(avgBy)));
  const delta = [...ids].map(c => ({c:catById(c), v:w.by[c] || 0, a:Math.round(avgBy[c] || 0)})).map(x => Object.assign(x, {d:x.v - x.a}));
  const good = delta.filter(x => prev.length && x.a >= 1000 && x.d <= -1000 && x.v <= x.a * 0.8).sort((a, b) => a.d - b.d).slice(0, 2);
  const bad = delta.filter(x => prev.length && x.d >= 2000 && x.v >= x.a * 1.3).sort((a, b) => b.d - a.d).slice(0, 2);
  const mood = !w.n ? 'sleepy' : avg == null ? 'happy' : w.tot <= avg ? 'cool' : w.tot > avg * 1.2 ? 'worried' : 'neutral';
  return {w, avg, good, bad, mood, weeks:prev.length};
}
function openMikeWeek(mon){
  mon = mon || mikeWeekDue() || addDays(weekMon(today()), -7);
  try { localStorage.setItem('kb-week-seen', mon); } catch (_) {}
  const r = mikeWeek(mon), w = r.w, span = WK_D.format(parseISO(mon)) + ' – ' + WK_D.format(parseISO(w.end)), say = [];
  if (!w.n) say.push('In dieser Woche ist nichts Variables gebucht. Entweder eine sehr sparsame Woche – oder es fehlt noch was.');
  else {
    say.push('Ausgegeben: <b>' + money0(w.tot) + '</b>, ohne Fixkosten. ' + (r.avg == null ? 'Zum Vergleich fehlen mir noch ältere Wochen.' : Math.abs(w.tot - r.avg) < 500 ? 'Genau dein Schnitt der letzten ' + r.weeks + ' Wochen.' : '<b>' + money0(Math.abs(w.tot - r.avg)) + (w.tot < r.avg ? ' weniger' : ' mehr') + '</b> als im Schnitt der letzten ' + r.weeks + ' Wochen (' + money0(r.avg) + ').'));
    const topC = Object.entries(w.by).filter(p => p[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    if (topC.length) say.push('Am meisten ging in ' + topC.map(([c, v]) => '<b>' + esc(catById(c).name) + '</b> ' + money0(v)).join(', ') + '.' + (w.top ? ' Größter Posten: ' + esc(w.top.e.merchant || catById(w.top.e.catId).name) + ' ' + money0(w.top.v) + ' am ' + esc(WDAY.format(parseISO(w.top.e.date))) + '.' : ''));
    if (r.good.length) say.push('Gut gelaufen: ' + r.good.map(x => '<b>' + esc(x.c.name) + '</b> ' + money0(-x.d) + ' weniger als sonst').join(', ') + '.');
    if (r.bad.length) say.push('Teurer als sonst: ' + r.bad.map(x => '<b>' + esc(x.c.name) + '</b> +' + money0(x.d)).join(', ') + '. Einmalig oder neue Gewohnheit?');
    const d = mkey(w.end) === mkey(today()) || mkey(addDays(w.end, 1)) === mkey(today()) ? mikeDay() : null;
    say.push('<b>Tipp der Woche:</b> ' + (r.bad.length ? 'Nächste Woche bei ' + esc(r.bad[0].c.name) + ' auf ca. ' + money0(r.bad[0].a) + ' achten, das ist dein normaler Wert.'
      : r.avg != null && w.tot < r.avg ? 'Weiter so. Hältst du dieses Tempo, bleiben im Monat ca. ' + money0((r.avg - w.tot) * 4.3) + ' mehr übrig.'
      : 'Einen fixen Einkaufstag pro Woche einplanen, spontane Wege kosten am meisten.') + (d && d.perDay > 0 ? ' Für den Rest vom Monat hast du ' + money0(d.perDay) + ' pro Tag.' : ''));
  }
  openSheet('Wochenrückblick', '<div class="mike-head">' + mikeSVG(r.mood, 'bob') + '<div><b>' + esc(span) + '</b><span>Deine Woche, auf dem iPhone durchgerechnet.</span></div></div>' +
    '<div class="chat">' + say.map(t => '<div class="msg ai"><p>' + t + '</p></div>').join('') + '</div>' +
    '<div class="btnrow"><button class="btn small" id="mw-prev">‹ Woche davor</button>' + (mon < addDays(weekMon(today()), -6) ? '<button class="btn small" id="mw-next">Woche danach ›</button>' : '') + '</div>' +
    (SET.apiKey && w.n ? '<button class="btn" id="mw-ai">Mit Mike besprechen</button>' : ''),
    root => {
      $('#mw-prev', root).onclick = () => openMikeWeek(addDays(mon, -7));
      const nx = $('#mw-next', root); if (nx) nx.onclick = () => openMikeWeek(addDays(mon, 7));
      const ai = $('#mw-ai', root); if (ai) ai.onclick = () => openAssistant(false, 'Wie war unsere Woche vom ' + mon + ' bis ' + w.end + '? Was fällt dir auf, verglichen mit den Wochen davor?');
    });
}

/* ---------- Auffälligkeiten: doppelt gebucht, ungewöhnlich hoch, neues Abo. Lokal, „Passt so“ merkt sich das iPhone ---------- */
/* Enthält Händlernamen: darum verschlüsselt bei den Einstellungen, nicht offen im Browser */
const oddOk = () => { try { localStorage.removeItem('kb-odd-ok'); } catch (_) {} return new Set(Array.isArray(SET.oddOk) ? SET.oddOk : []); };
function oddDismiss(key){ try { const l = [...oddOk()]; if (!l.includes(key)) l.push(key); SET.oddOk = l.slice(-200); saveSettings(); } catch (_) {} }
function mikeOdd(){
  const t = today(), ok = oddOk(), out = [], live = e => e.type === 'expense' && !e.recurringId && !e.example;
  const recent = allEntries().filter(e => live(e) && e.date >= addDays(t, -21) && e.date <= t);
  /* doppelt: gleicher Händler, gleicher Betrag, höchstens 2 Tage auseinander */
  { const seen = {}; let hit = null;
    for (const e of recent.slice().sort((a, b) => a.date.localeCompare(b.date))) { if (!e.merchant || e.amount < 300) continue;
      const k = e.merchant.toLowerCase().trim() + '|' + e.amount, prev = seen[k];
      if (prev && dayDiff(e.date, prev.date) <= 2) { const key = 'dup:' + [prev.id, e.id].sort().join('+'); if (!ok.has(key)) hit = {key, a:prev, b:e}; }
      seen[k] = e; }
    if (hit) out.push({prio:86, key:hit.key, mood:'shocked', text:'Doppelt gebucht? <b>' + esc(hit.b.merchant) + '</b> ' + money(hit.b.amount) + ' steht ' + (hit.a.date === hit.b.date ? 'am selben Tag' : 'am ' + esc(DAYL.format(parseISO(hit.a.date))) + ' und am ' + esc(DAYL.format(parseISO(hit.b.date)))) + ' zweimal drin.',
      acts:[{label:'Ansehen', act:'edit', data:{id:hit.b.id}}, {label:'Passt so', act:'mike-odd-ok', data:{key:hit.key}}]}); }
  /* ungewöhnlich hoch: mindestens 3× so viel wie sonst in der Kategorie und ab 50 € */
  { const hist = allEntries().filter(e => live(e) && e.date >= addDays(t, -180)); let hit = null;
    for (const e of recent.filter(x => x.date >= addDays(t, -10) && !isSaving(x.catId))) { const key = 'high:' + e.id; if (ok.has(key)) continue;
      const l = hist.filter(x => x.catId === e.catId && x.id !== e.id).map(x => x.amount); if (l.length < 6) continue;
      const med = median(l); if (e.amount >= Math.max(5000, med * 3) && (!hit || e.amount / med > hit.r)) hit = {key, e, med, r:e.amount / med}; }
    if (hit) out.push({prio:62, key:hit.key, mood:'thinking', text:'Ungewöhnlich hoch: <b>' + esc(hit.e.merchant || catById(hit.e.catId).name) + '</b> ' + money0(hit.e.amount) + ' in ' + esc(catById(hit.e.catId).name) + '. Sonst sind es dort meist um die ' + money0(hit.med) + '. Stimmt der Betrag?',
      acts:[{label:'Ansehen', act:'edit', data:{id:hit.e.id}}, {label:'Passt so', act:'mike-odd-ok', data:{key:hit.key}}]}); }
  /* neues Abo: gerade zum dritten Mal monatlich abgebucht */
  { const x = detectSubs().find(s => s.freq === 'monthly' && s.n === 3 && dayDiff(t, s.last.date) <= 35 && !ok.has('sub:' + s.key));
    if (x) out.push({prio:58, key:'sub:' + x.key, mood:'thinking', text:'Neues Abo erkannt: <b>' + esc(x.merchant) + '</b> bucht seit drei Monaten ' + money(x.amount) + ' ab, ≈ ' + money0(x.perYear) + ' im Jahr. Gewollt?',
      acts:[{label:'Abos', act:'tab', data:{tab:'fixkosten'}}, {label:'Passt so', act:'mike-odd-ok', data:{key:'sub:' + x.key}}]}); }
  return out;
}

/* ---------- Monatsprognose: Ist + noch fällige Daueraufträge + variables Tempo (gemischt mit dem Schnitt der letzten 3 Monate) ---------- */
function mikeForecast(k){
  k = k || mkey(today()); const t = today(); if (mkey(t) !== k) return null;
  const n = dim(k), d = parseISO(t).getDate(), end = k + '-' + pad(n), list = entriesIn(k).filter(e => e.date <= t), s = sums(list);
  const fixed = new Set(cats().filter(c => c.kind === 'expense' && (c.saving || isFixedCat(c))).map(c => c.id));
  const varOf = l => { let v = 0; for (const e of l) { if (e.recurringId || e.type === 'transfer') continue; const sg = e.type === 'expense' ? 1 : isRefund(e) ? -1 : 0; if (!sg) continue; for (const [c, a] of catShares(e)) if (!fixed.has(c)) v += sg * a; } return Math.max(0, v); };
  let recInc = 0, recExp = 0, recSav = 0;
  for (const r of S.profile.recurring) { if (!isActive(r) || r.type === 'transfer') continue; const c = occurrences(r, addDays(t, 1), end).length * r.amount; if (!c) continue;
    if (r.type === 'income') recInc += c; else if (isSaving(r.catId)) recSav += c; else recExp += c; }
  const hist = [1, 2, 3].map(i => addMonths(k, -i)).map(m => ({m, l:entriesIn(m)})).filter(x => x.l.length >= 5);
  const H = hist.length ? hist.reduce((a, x) => a + varOf(x.l) / dim(x.m), 0) / hist.length : null;
  const V = varOf(list), c = V / d, w = d / n, pace = H == null ? c : w * c + (1 - w) * H, restVar = Math.round(pace * (n - d));
  const inc = Math.max(s.inc + recInc, pl(k).plannedIncome || 0), exp = s.exp + recExp + restVar, sav = s.sav + recSav;
  /* Verlauf: Saldo pro Tag bis heute */
  const by = {}; for (const e of list) (by[e.date] = by[e.date] || []).push(e);
  const series = []; let run = {inc:0, exp:0, sav:0};
  for (let i = 1; i <= d; i++) { const x = sums(by[k + '-' + pad(i)] || []); run = {inc:run.inc + x.inc, exp:run.exp + x.exp, sav:run.sav + x.sav}; series.push(Math.max(0, run.exp)); }
  return {k, day:d, days:n, now:s.bal, incNow:s.inc, expNow:s.exp, end:inc - exp, inc, exp, sav, recExp, recInc, recSav, restVar, pace:Math.round(pace), hist:hist.length, series};
}
/* Graph: Ausgaben laufen über den Monat auf (Linie), gestrichelt die Prognose bis zum Monatsende; die waagrechte Linie sind die Einnahmen. Abstand am Ende = was übrig bleibt. Sparen zählt nicht als Ausgabe */
function forecastCard(){
  const f = mikeForecast(); if (!f || f.day < 3 || (!f.inc && !f.exp)) return '';
  const W = 320, H = 110, top = Math.max(f.inc, f.exp, ...f.series, 1) * 1.08;
  const X = i => (8 + (i - 1) / (f.days - 1) * (W - 16)).toFixed(1), Y = v => (H - 6 - v / top * (H - 16)).toFixed(1);
  const line = f.series.map((v, i) => (i ? 'L' : 'M') + X(i + 1) + ' ' + Y(v)).join(' ');
  /* „heute“ rückt vom Monatsersten und vom Monatsletzten weg. An den letzten zwei Tagen steht es allein da. */
  const ende = f.day < f.days - 1, xh = Math.min(ende ? 282 : 304, Math.max(34, +X(f.day)));
  const good = f.end >= 0, mood = f.end < 0 ? 'worried' : f.end > f.inc * 0.15 ? 'cool' : 'neutral', now = f.series[f.day - 1];
  return '<section class="panel fccard"><div class="block-head"><h3>' + mikeSVG(mood, 'tiny') + ' Prognose Monatsende</h3><strong class="num ' + (good ? 'pos' : 'badtxt') + '">' + (good ? '+' : '−') + money0(Math.abs(f.end)) + '</strong></div>' +
    '<p class="note">' + (good ? 'Bleibt am Monatsende voraussichtlich übrig' : 'Fehlt am Monatsende voraussichtlich') + ': Einnahmen ca. ' + money0(f.inc) + ' minus Ausgaben ca. ' + money0(f.exp) + '.</p>' +
    '<svg class="weekchart fcchart" viewBox="0 0 ' + W + ' ' + (H + 18) + '" role="img" aria-label="Ausgaben bis heute ' + money0(now) + ', bis Monatsende ca. ' + money0(f.exp) + ', Einnahmen ca. ' + money0(f.inc) + '">' +
    '<line x1="8" x2="' + (W - 8) + '" y1="' + Y(f.inc) + '" y2="' + Y(f.inc) + '" class="fc-inc"/><text x="8" y="' + (+Y(f.inc) - 5) + '" class="wk-lbl fc-inc-l" style="text-anchor:start">Einnahmen ' + money0(f.inc) + '</text>' +
    '<path d="' + line + '" class="wk-cur"/><path d="M' + X(f.day) + ' ' + Y(now) + ' L' + X(f.days) + ' ' + Y(f.exp) + '" class="fc-proj"/>' +
    '<circle cx="' + X(f.day) + '" cy="' + Y(now) + '" r="4.5" class="wk-dot"/><circle cx="' + X(f.days) + '" cy="' + Y(f.exp) + '" r="4" class="fc-end ' + (good ? 'pos' : 'neg') + '"/>' +
    '<text x="8" y="' + (H + 14) + '" class="wk-lbl">1.</text><text x="' + xh + '" y="' + (H + 14) + '" class="wk-lbl on" text-anchor="middle">heute</text>' + (ende ? '<text x="' + (W - 8) + '" y="' + (H + 14) + '" class="wk-lbl" text-anchor="end">' + f.days + '.</text>' : '') + '</svg>' +
    '<p class="note">Linie = deine Ausgaben im Monat, gestrichelt = Prognose. Noch offen: ' + money0(f.recExp) + ' Daueraufträge und ca. ' + money0(f.restVar) + ' Alltag (' + money0(f.pace) + ' pro Tag).' +
    (f.sav ? ' Gespart diesen Monat: ' + money0(f.sav) + ' – zählt nicht als Ausgabe.' : '') + '</p></section>';
}

/* ---------- Mikes Gedächtnis: was du ihm sagst, bleibt im Profil auf dem iPhone (und im Backup). Löschen jederzeit im Chat ---------- */
const mikeMem = () => Array.isArray(S.profile.mikeMemory) ? S.profile.mikeMemory : [];
function catByWord(w){
  const x = String(w || '').toLowerCase().trim(); if (!x) return null; const cs = cats().filter(c => c.kind === 'expense' || c.kind === 'income');
  return cs.find(c => c.name.toLowerCase() === x) || cs.find(c => c.name.toLowerCase().startsWith(x) && x.length >= 3) || cs.find(c => x.startsWith(c.name.toLowerCase()) && c.name.length >= 4) || null;
}
/* „Merk dir: Gusto ist Freizeit“ → Regel Händler → Kategorie; sonst eine Notiz */
function mikeMemIntent(q){
  q = String(q || '').trim();
  let m = q.match(/^(?:mike[,:]?\s*)?vergiss\s+(?:bitte\s+)?(?:das\s+mit\s+|dass\s+)?(.{2,80}?)[.!]?$/i);
  if (m) return {kind:'forget', query:m[1].trim()};
  m = q.match(/^(?:mike[,:]?\s*)?(?:merk(?:e)?\s+dir|bitte\s+merken|notier(?:e)?(?:\s+dir)?)\s*[:,]?\s*(?:bitte\s*[:,]?\s*)?(?:,?\s*dass\s+)?(.{3,200})$/i);
  if (!m) return null;
  const text = m[1].trim().replace(/[.!]+$/, '');
  const r = text.match(/^(.{2,40}?)\s+(?:ist|sind|gehört\s+zu|gehören\s+zu|zählt\s+(?:als|zu)|=|→|->)\s+(?:immer\s+)?(?:unter\s+|zu\s+|als\s+|bei\s+)?(?:die\s+|der\s+|das\s+)?(?:kategorie\s+)?(.{2,30})$/i);
  const c = r && catByWord(r[2]);
  return c ? {kind:'remember', text, merchant:r[1].trim(), catId:c.id} : {kind:'remember', text};
}
async function mikeRemember(it){
  const p = clean(S.profile), l = Array.isArray(p.mikeMemory) ? p.mikeMemory : [];
  const keep = l.filter(x => !(it.merchant && x.merchant && x.merchant.toLowerCase() === it.merchant.toLowerCase()) && x.text.toLowerCase() !== it.text.toLowerCase());
  keep.push(Object.assign({id:'m-' + newId(), text:it.text.slice(0, 200), at:today()}, it.merchant ? {merchant:it.merchant.slice(0, 40), catId:it.catId} : {}));
  p.mikeMemory = keep.slice(-60); await saveProfile(p);
}
async function mikeForget(q){
  const words = String(q || '').toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(w => w.length >= 3 && !/^(dem|den|der|die|das|des|ein|eine|einen|mit|und|bitte|alles|wieder)$/.test(w));
  const p = clean(S.profile), l = Array.isArray(p.mikeMemory) ? p.mikeMemory : []; if (!words.length) return 0;
  const hit = m => { const t = (m.text + ' ' + (m.merchant || '')).toLowerCase(); return words.every(w => t.includes(w)); };
  const keep = l.filter(m => !hit(m));
  const n = l.length - keep.length; if (n) { p.mikeMemory = keep; await saveProfile(p); } return n;
}
async function mikeForgetId(id){ const p = clean(S.profile); p.mikeMemory = (p.mikeMemory || []).filter(m => m.id !== id); await saveProfile(p); }
/* Händler-Regel: „Gusto“ trifft auch „GUSTO Filiale 12“ */
function mikeRuleCat(merchant){
  const x = String(merchant || '').toLowerCase(); if (!x) return '';
  const r = mikeMem().filter(m => m.merchant && m.catId && x.includes(m.merchant.toLowerCase()) && cats().some(c => c.id === m.catId)).sort((a, b) => b.merchant.length - a.merchant.length)[0];
  return r ? r.catId : '';
}
/* Antwort auf einen Merk-/Vergiss-Satz, lokal, ohne Internet. Gibt HTML oder null zurück */
async function mikeMemReply(q){
  const it = mikeMemIntent(q); if (!it) return null;
  if (it.kind === 'forget') { const n = await mikeForget(it.query); return n ? 'Vergessen' + (n > 1 ? ' (' + n + ' Buchungen)' : '') + '.' : 'Dazu habe ich mir nichts gemerkt.'; }
  await mikeRemember(it);
  return it.catId ? 'Gemerkt: <b>' + esc(it.merchant) + '</b> buche ich ab jetzt unter <b>' + esc(catById(it.catId).name) + '</b>, auch beim Bank-Import.' : 'Gemerkt: „' + esc(it.text) + '“. Das berücksichtige ich bei meinen Antworten.';
}
function mikeMemHTML(){
  const l = mikeMem();
  return '<details class="mike-priv mike-mem" id="mkMem"><summary>Mikes Gedächtnis' + (l.length ? ' (' + l.length + ')' : '') + '</summary>' +
    (l.length ? '<ul>' + l.map(m => '<li><span>' + (m.catId ? esc(m.merchant) + ' → ' + esc(catById(m.catId).name) : esc(m.text)) + '</span><button type="button" class="linkbtn" data-mem-del="' + esc(m.id) + '" aria-label="Vergessen">Vergessen</button></li>').join('') + '</ul>'
      : '<p>Noch leer. Schreib z. B. <b>„Merk dir: Gusto ist Freizeit“</b> oder <b>„Merk dir, dass wir auf ein Auto sparen“</b>.</p>') +
    '<p class="note" style="margin:6px 0 0">Liegt nur auf dem iPhone und im Backup. Notizen gibt Mike bei Fragen an Claude mit, Regeln wirken nur lokal.</p></details>';
}
function mikeMemBind(root){
  const box = root.querySelector('#mkMem'); if (!box) return;
  box.addEventListener('click', async ev => { const b = ev.target.closest('[data-mem-del]'); if (!b) return; await mikeForgetId(b.dataset.memDel); const open = box.open; box.outerHTML = mikeMemHTML(); const nb = root.querySelector('#mkMem'); nb.open = open; mikeMemBind(root); toast('Vergessen'); });
}

/* ---------- Erfolge und Serien: lokal aus den Buchungen gerechnet. Ab 3 Erfolgen trägt Mike einen Doktorhut, ab 6 eine Krone ---------- */
let winsCache = null;
function mikeWins(){
  const key = S.entries.size + '|' + today() + '|' + JSON.stringify(S.profile.goals || []).length + '|' + (SET.lastBackup || '') + '|' + closeSeen();
  if (winsCache && winsCache.key === key && Date.now() - winsCache.at < 5000) return winsCache.list;
  const t = today(), all = allEntries(), days = new Set(all.filter(e => !e.recurringId && !e.example).map(e => e.date));
  /* Buchungs-Serie: Tage am Stück mit mindestens einer eigenen Buchung, bis heute oder gestern */
  let streak = 0, d = days.has(t) ? t : addDays(t, -1); while (days.has(d)) { streak++; d = addDays(d, -1); }
  /* Monate im Budget / Sparrate getroffen: abgeschlossene Monate, von hinten gezählt */
  const done = []; for (let i = 1; i <= 12; i++) { const m = addMonths(mkey(t), -i); if (entriesIn(m).length < 5) break; done.push(m); }
  const inBudget = m => { const tb = totalBudget(m); return tb > 0 && budgetSpent(entriesIn(m), m) <= tb; };
  const saved = m => { const P = pl(m), sp = spentByCat(forBudget(entriesIn(m))), sv = cats().filter(c => c.saving && P.budgets[c.id]); return sv.length > 0 && sv.every(c => (sp[c.id] || 0) >= P.budgets[c.id]); };
  const run = f => { let n = 0; for (const m of done) { if (!f(m)) break; n++; } return n; };
  const bRun = run(inBudget), sRun = run(saved);
  /* Tage ohne Alltags-Ausgaben in diesem Monat (bis gestern) */
  const fixed = new Set(cats().filter(c => c.kind === 'expense' && (c.saving || isFixedCat(c))).map(c => c.id)), k = mkey(t), varDays = new Set();
  for (const e of entriesIn(k)) if (e.type === 'expense' && !e.recurringId && catShares(e).some(([c]) => !fixed.has(c))) varDays.add(e.date);
  let free = 0; for (let i = 1; i < parseISO(t).getDate(); i++) if (!varDays.has(k + '-' + pad(i))) free++;
  const lw = addDays(weekMon(t), -7), wk = weekSpend(lw), prev = [1, 2, 3, 4].map(i => weekSpend(addDays(lw, -7 * i))).filter(x => x.n);
  const avg = prev.length ? prev.reduce((a, x) => a + x.tot, 0) / prev.length : null;
  const goalHit = (S.profile.goals || []).some(g => goalStatus(g).left === 0);
  const list = [
    {id:'streak7', name:'Dranbleiber', desc:'7 Tage am Stück gebucht', got:streak >= 7, prog:Math.min(streak, 7) + ' von 7 Tagen'},
    {id:'streak30', name:'Eiserne Disziplin', desc:'30 Tage am Stück gebucht', got:streak >= 30, prog:Math.min(streak, 30) + ' von 30 Tagen'},
    {id:'budget1', name:'Im Rahmen', desc:'Einen Monat im Budget geblieben', got:bRun >= 1, prog:bRun ? 'geschafft' : 'letzter Monat lag drüber'},
    {id:'budget3', name:'Budget-Profi', desc:'3 Monate in Folge im Budget', got:bRun >= 3, prog:Math.min(bRun, 3) + ' von 3 Monaten'},
    {id:'save3', name:'Sparfuchs', desc:'3 Monate in Folge die Sparrate erreicht', got:sRun >= 3, prog:Math.min(sRun, 3) + ' von 3 Monaten'},
    {id:'goal', name:'Ziel erreicht', desc:'Ein Sparziel ganz erreicht', got:goalHit, prog:goalHit ? 'geschafft' : 'noch kein Ziel erreicht'},
    {id:'week', name:'Sparsame Woche', desc:'Letzte Woche unter dem 4-Wochen-Schnitt', got:avg != null && wk.n > 0 && wk.tot < avg, prog:avg == null ? 'braucht noch ältere Wochen' : money0(wk.tot) + ' gegenüber Ø ' + money0(avg)},
    {id:'free3', name:'Null-Tage', desc:'3 Tage in diesem Monat ohne Alltags-Ausgaben', got:free >= 3, prog:Math.min(free, 3) + ' von 3 Tagen'},
    {id:'close', name:'Abschluss gemacht', desc:'Einen Monatsabschluss mit Mike angesehen', got:!!closeSeen(), prog:closeSeen() ? 'geschafft' : 'Statistik → Monatsabschluss'},
    {id:'backup', name:'Gut gesichert', desc:'Backup in den letzten 14 Tagen', got:!!SET.lastBackup && dayDiff(t, SET.lastBackup.slice(0, 10)) <= 14, prog:SET.lastBackup ? 'letztes vor ' + dayDiff(t, SET.lastBackup.slice(0, 10)) + ' Tagen' : 'noch nie'},
  ];
  list.streak = streak;
  winsCache = {key, at:Date.now(), list}; return list;
}
const mikeGear = () => { const n = mikeWins().filter(w => w.got).length; return n >= 6 ? 'crown' : n >= 3 ? 'cap' : ''; };
const winsSeen = () => { try { return new Set(JSON.parse(localStorage.getItem('kb-wins-seen') || '[]')); } catch (_) { return new Set(); } };
const GEAR_SVG = {
  cap:'<g class="mk-gear"><path d="M50 16 L41 13.5 L41 21 Q50 25 59 21 L59 13.5 Z" fill="#26232B"/><path d="M28 12 L50 4 L72 12 L50 20 Z" fill="#34303A"/><path d="M50 12 L66 15 L66 24" fill="none" stroke="#F2C14E" stroke-width="1.6" stroke-linecap="round"/><circle cx="66" cy="25.5" r="2.2" fill="#F2C14E"/></g>',
  crown:'<g class="mk-gear"><path d="M35 21 L33 7 L42 14 L50 3 L58 14 L67 7 L65 21 Z" fill="#F2C14E" stroke="#C9962E" stroke-width="1.4" stroke-linejoin="round"/><circle cx="50" cy="15" r="2.2" fill="#E5484D"/><circle cx="41.5" cy="17" r="1.6" fill="#5BC2A9"/><circle cx="58.5" cy="17" r="1.6" fill="#7F9FEA"/></g>'
};
function openMikeWins(){
  const l = mikeWins(), got = l.filter(w => w.got), gear = mikeGear(), next = got.length < 3 ? 3 - got.length : got.length < 6 ? 6 - got.length : 0;
  try { localStorage.setItem('kb-wins-seen', JSON.stringify(got.map(w => w.id))); } catch (_) {}
  openSheet('Mikes Erfolge', '<div class="mike-head">' + mikeSVG(got.length >= 3 ? 'proud' : 'happy', 'bob') + '<div><b>' + got.length + ' von ' + l.length + ' Erfolgen</b><span>' +
    (next ? 'Noch ' + next + ' bis Mike ' + (got.length < 3 ? 'seinen Doktorhut' : 'die Krone') + ' bekommt.' : 'Mike trägt die Krone. Mehr geht nicht.') + (l.streak ? ' Aktuelle Serie: ' + l.streak + (l.streak === 1 ? ' Tag' : ' Tage') + '.' : '') + '</span></div></div>' +
    '<div class="wins">' + l.map(w => '<div class="win' + (w.got ? ' got' : '') + '"><span class="win-ic">' + (w.got ? '★' : '☆') + '</span><div><b>' + esc(w.name) + '</b><span>' + esc(w.desc) + '</span><em>' + esc(w.got ? 'geschafft' : w.prog) + '</em></div></div>').join('') + '</div>' +
    '<p class="note">Alles wird auf dem iPhone aus euren Buchungen gerechnet. Ein Erfolg kann auch wieder verfallen, z. B. wenn die Serie reißt.</p>');
  render();
}

/* ---------- Startseite: Mike fragt zuerst, was eingetragen wird. Schließen führt in die Übersicht ---------- */
const introOn = () => { try { return localStorage.getItem('kb-intro') === 'on'; } catch (_) { return false; } };
let introHiddenAt = 0;
function introGreeting(){ const h = new Date().getHours(); return h < 5 ? 'Noch wach?' : h < 11 ? 'Guten Morgen.' : h < 17 ? 'Servus.' : h < 22 ? 'Guten Abend.' : 'Noch wach?'; }
function showIntro(){
  if (!S.ready || S.mode !== 'local' || !introOn() || $('#intro') || !$('#sheet').hidden) return;
  const k = mkey(today()), tb = totalBudget(k);
  let free = '';
  if (tb) {
    const t = today(), list = entriesIn(k), remDays = dim(k) - parseISO(t).getDate() + 1, db = dailyBase(k);
    const perDay = Math.floor((db.budget - db.spent(list.filter(e => e.date < t)) - db.due) / remDays), left = perDay - db.spent(list.filter(e => e.date === t));
    if (perDay > 0) free = '<p class="intro-free">' + (left >= 0 ? 'Heute frei: <b>' + esc(money0(left)) + '</b>' : 'Heute <b class="badtxt">' + esc(money0(-left)) + '</b> drüber') + '</p>';
  }
  const chip = (attrs, icon, label) => '<button type="button" class="intro-chip" ' + attrs + '>' + icon + '<span>' + label + '</span></button>';
  const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/></svg>';
  const SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  const el = document.createElement('div');
  el.id = 'intro'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'intro-t');
  el.innerHTML = '<button class="iconbtn intro-x" type="button" data-intro-close aria-label="Schließen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<div class="intro-mid">' + mikeSVG('wave', 'bob') + '<p class="intro-hi">' + introGreeting() + '</p><h1 id="intro-t">Was tragen wir heute ein?</h1>' + free +
    '<div class="intro-chips">' + chip(S.canScan ? 'data-act="scan"' : 'data-act="scan-info"', ICON.camera, 'Beleg scannen') + chip('data-act="bank"', ICON.bank, 'Bank-PDF') +
    chip('data-act="add"', PEN, 'Eintragen') + chip('data-intro-close', ICON.chart, 'Übersicht') + '</div></div>' +
    '<form class="composer intro-form" id="introForm"><textarea id="introIn" rows="1" maxlength="200" placeholder="Sag Mike, z. B. „23,40 Billa“" aria-label="Nachricht an Mike"></textarea><button class="send" type="submit" aria-label="Senden">' + SEND + '</button></form>';
  document.body.appendChild(el);
  document.body.classList.add('intro-open');
  const close = () => { if (!el.isConnected) return; el.remove(); document.body.classList.remove('intro-open'); };
  el.addEventListener('click', ev => { if (ev.target.closest('[data-intro-close], [data-act]')) close(); });
  el.addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); });
  const inp = $('#introIn', el);
  const send = () => { const q = inp.value.trim(); if (!q) { inp.focus(); return; } close(); openAssistant(false, q); };
  $('#introForm', el).addEventListener('submit', ev => { ev.preventDefault(); send(); });
  inp.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(); } });
  el.tabIndex = -1; setTimeout(() => { if (el.isConnected) el.focus({preventScroll:true}); }, 60);
}
/* Kaltstart und Rückkehr nach einer Viertelstunde im Hintergrund */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { introHiddenAt = Date.now(); return; }
  if (introHiddenAt && Date.now() - introHiddenAt > 15 * 60 * 1000 && !/^#(?!uebersicht)/.test(location.hash)) showIntro();
});
