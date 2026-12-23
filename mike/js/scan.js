// Mike – Beleg-Scan mit Claude
'use strict';
/* ---------- receipt scan ---------- */
/* Speichergröße der Belege: 1600 px, JPEG-Qualität 0,75 – gut lesbar, etwa halb so groß wie vorher. Lange Bons 900 px breit. */
const IMG_MAX = 1600, IMG_TALL_W = 900, IMG_Q = 0.75;
/* Bild-PDF (z. B. Lidl-Plus-Export als ganzseitiger Screenshot) als kompaktes JPEG je Seite speichern; Text-PDFs bleiben unverändert */
async function compactPdf(file){
  try {
    const mod = await import(new URL('bank.js', document.baseURI).href);
    const imgs = await mod.pdfImages(await file.arrayBuffer());
    if (!imgs) return [file];
    const out = [];
    for (const img of imgs.slice(0, 10)) {
      const tall = img.height / img.width > 2.2;
      const f = Math.min(1, tall ? IMG_TALL_W / img.width : IMG_MAX / Math.max(img.width, img.height), Math.sqrt(14e6 / (img.width * img.height)));
      const W = Math.max(1, Math.round(img.width * f)), H = Math.max(1, Math.round(img.height * f));
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
      const draw = rawDraw(img);
      for (let y = 0; y < img.height; y += 2000) { const hh = Math.min(2000, img.height - y); cx.save(); cx.translate(0, y * f); draw(cx, y, hh, W, hh * f); cx.restore(); }
      const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', IMG_Q)); if (!b) return [file];
      out.push(b);
    }
    const sum = out.reduce((a, b) => a + b.size, 0);
    return out.length && sum < file.size ? out : [file];
  } catch (_) { return [file]; }
}
/* Was von einer gewählten Datei gespeichert wird: Fotos verkleinert, Bild-PDFs als JPEG, Text-PDFs unverändert */
async function storeForm(f){ return f.type === 'application/pdf' ? compactPdf(f) : [await toJpeg(f)]; }
async function toJpeg(file){
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    /* sehr hohe Bilder (ganzseitiger Screenshot) nicht auf 1800 px Höhe stauchen, sonst ist die Schrift weg; die KI bekommt sie später in Abschnitten */
    const s = h / w > 2.2 ? Math.min(1, IMG_TALL_W / w, Math.sqrt(14e6 / (w * h))) : Math.min(1, IMG_MAX / Math.max(w, h));
    const cv = document.createElement('canvas'); cv.width = Math.round(w * s); cv.height = Math.round(h * s);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', IMG_Q));
    if (!blob) return file;
    return s < 1 || blob.size < file.size || file.type !== 'image/jpeg' ? blob : file;   // ein kleines JPEG nicht durch ein größeres ersetzen
  } catch (_) { return file; } finally { URL.revokeObjectURL(url); }
}
/* ---------- Lange Belege in lesbare Abschnitte schneiden ----------
   Ein Lidl-Plus-Export oder ganzseitiger Screenshot ist ein schmales, sehr hohes Bild. Als Ganzes (oder als PDF-Seite) schrumpft es so stark,
   dass die KI kaum eine Zeile lesen kann. Darum in Abschnitte von 1000 px Breite schneiden, jeweils an einer leeren Zeile, ohne Überlappung. */
const TILE_W = 1000, TILE_H = 1600;
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function blankRow(cx, W, H, aim){
  const from = Math.round(aim * 0.75); if (from >= H) return 0;
  const d = cx.getImageData(0, from, W, H - from).data;
  const blank = r => { for (let x = 0; x < W; x += 2) { const i = (r * W + x) * 4; if (Math.min(d[i], d[i + 1], d[i + 2]) < 200) return false; } return true; };
  for (let r = aim - from; r < H - from; r++) if (blank(r)) return r + from;   // zuerst knapp unter dem Ziel …
  for (let r = aim - from - 1; r > 0; r--) if (blank(r)) return r + from;      // … sonst darüber
  return 0;
}
/* draw(cx, y, hh, W, H): Quellbereich y … y+hh auf W×H zeichnen */
async function sliceTall(w, h, draw){
  const f = Math.min(1, TILE_W / w), W = Math.max(1, Math.round(w * f)), out = [];
  for (let y = 0; y < h - 2 && out.length < 30; ) {
    const hh = Math.min(h - y, Math.ceil((TILE_H + 300) / f)), H = Math.max(1, Math.round(hh * f));
    const cv = mkCanvas(W, H), cx = cv.getContext('2d', {willReadFrequently:true});
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H); draw(cx, y, hh, W, H);
    const cut = y + hh >= h ? H : (blankRow(cx, W, H, TILE_H) || Math.min(H, TILE_H));
    const t = mkCanvas(W, cut); t.getContext('2d').drawImage(cv, 0, 0, W, cut, 0, 0, W, cut);
    const b = await new Promise(r => t.toBlob(r, 'image/jpeg', 0.85)); if (b) out.push(b);
    y += Math.max(1, Math.round(cut / f));
  }
  return out;
}
/* Pixeldaten aus pdf.js (1 = s/w, 2 = RGB, 3 = RGBA) zeilenweise zeichnen – nie das ganze Bild auf einmal (Canvas-Grenze auf dem iPhone) */
const rawDraw = img => (cx, y, hh, W, H) => {
  const w = img.width, src = img.data, id = new ImageData(w, hh), px = id.data;
  if (img.kind === 3) px.set(src.subarray(y * w * 4, (y + hh) * w * 4));
  else for (let r = 0; r < hh; r++) for (let x = 0; x < w; x++) {
    const o = (r * w + x) * 4;
    if (img.kind === 2) { const s = ((y + r) * w + x) * 3; px[o] = src[s]; px[o + 1] = src[s + 1]; px[o + 2] = src[s + 2]; }
    else { const v = (src[(y + r) * ((w + 7) >> 3) + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0; px[o] = px[o + 1] = px[o + 2] = v; }
    px[o + 3] = 255;
  }
  const t = mkCanvas(w, hh); t.getContext('2d').putImageData(id, 0, 0); cx.drawImage(t, 0, 0, w, hh, 0, 0, W, H);
};
/* Was die KI bekommt: Text-PDFs und normale Fotos unverändert, Bild-PDFs und sehr hohe Bilder als Abschnitte */
async function aiParts(blobs){
  const out = [];
  for (const b of blobs) {
    try {
      if (b.type === 'application/pdf') {
        const mod = await import(new URL('bank.js', document.baseURI).href);
        const imgs = await mod.pdfImages(await b.arrayBuffer());
        if (!imgs) { out.push(b); continue; }
        for (const img of imgs) out.push(...await sliceTall(img.width, img.height, rawDraw(img)));
      } else {
        const bmp = await createImageBitmap(b);
        if (bmp.height / bmp.width > 2.2) out.push(...await sliceTall(bmp.width, bmp.height, (cx, y, hh, W, H) => cx.drawImage(bmp, 0, y, bmp.width, hh, 0, 0, W, H)));
        else out.push(b);
        if (bmp.close) bmp.close();
      }
    } catch (_) { out.push(b); }
  }
  return out.slice(0, 40);
}
/* Warengruppen für den Alltag: Supermarkt etwas gröber, dazu Einkäufe außerhalb (angelehnt an COICOP). Pfand und Sonstiges sind technisch */
const ITEM_GROUPS = ['Obst & Gemüse','Brot & Backwaren','Milch, Käse & Eier','Fleisch, Wurst & Fisch','Vorrat & Tiefkühl','Süßes & Snacks','Snacks für unterwegs','Getränke','Alkohol',
  'Drogerie & Körperpflege','Haushalt & Reinigung','Apotheke & Gesundheit','Baby & Kind',
  'Kleidung & Schuhe','Elektronik & Technik','Einrichtung & Geräte','Heimwerken & Garten','Sport & Freizeit','Pfand','Sonstiges'];
/* frühere Gruppennamen → neue */
const OLD_GROUPS = {'Brot & Gebäck':'Brot & Backwaren', 'Milch & Käse':'Milch, Käse & Eier', 'Fleisch & Wurst':'Fleisch, Wurst & Fisch', 'Fisch':'Fleisch, Wurst & Fisch', 'Tiefkühl':'Vorrat & Tiefkühl',
  'Vorrat & Konserven':'Vorrat & Tiefkühl', 'Drogerie & Hygiene':'Drogerie & Körperpflege', 'Tier':'Sonstiges'};
const GROUP_HINTS = 'Vorrat & Tiefkühl: pasta, rice, flour, oil, spices, canned and frozen food; Snacks für unterwegs: ready-to-eat on the go, e.g. Leberkässemmel, belegtes Brot, Pizzasnack, coffee to go; Getränke: non-alcoholic incl. coffee and tea; Drogerie & Körperpflege: toothpaste, shower gel, cosmetics, diapers go to Baby & Kind; Apotheke & Gesundheit: medicine, plasters, vitamins; Einrichtung & Geräte: furniture, decoration, kitchenware, appliances; Heimwerken & Garten: DIY, tools, paint, plants, soil; Sport & Freizeit: sports gear, toys for adults, tickets, hobby';
const normGroup = g => ITEM_GROUPS.includes(g) ? g : hasOwn(OLD_GROUPS, g) ? OLD_GROUPS[g] : 'Sonstiges';
function normItems(list){
  return (Array.isArray(list) ? list : []).filter(i => i && (i.clean || i.name) && num(i.total) != null).slice(0, 300).map(i => Object.assign({
    n:String(i.clean || i.name).trim().slice(0, 60), raw:String(i.name || '').trim().slice(0, 60), g:normGroup(i.group),
    q:Math.max(0.001, num(i.qty) || 1), t:Math.round(num(i.total) * 100), k:i.kind === 'discount' || i.kind === 'deposit' ? i.kind : (i.group === 'Pfand' ? 'deposit' : (num(i.total) < 0 ? 'discount' : 'item'))},
    splitCat(i.cat) ? {c:i.cat} : null));
}
/* Von Hand korrigierte Warengruppen: je Artikelname gemerkt (nur auf dem Gerät), beim nächsten Beleg automatisch übernommen */
const itemKey = n => String(n || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim().slice(0, 60);
const learnedGroup = n => { const g = ((S.profile.itemGroups || {})[itemKey(n)]); return g ? normGroup(g) : ''; };
async function learnItemGroup(n, g){
  const k = itemKey(n); if (!k || !ITEM_GROUPS.includes(g)) return;
  const p = clean(S.profile), m = Object.assign({}, p.itemGroups || {}); delete m[k]; m[k] = g;
  const ks = Object.keys(m); if (ks.length > 800) for (const x of ks.slice(0, ks.length - 800)) delete m[x];
  p.itemGroups = m; await saveProfile(p);
}
/* Artikel-Datenbank aus allen Buchungen: gleicher Artikel trotz anderer Schreibweise (weiß/weiss, Einzahl/Mehrzahl, andere Reihenfolge) */
const normItemName = s => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
const itemStem = w => w.length > 4 ? w.replace(/(en|er|es|e|n|s)$/, '') : w;
function itemIndex(){
  const m = new Map(), top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0][0];
  for (const e of allEntries()) for (const it of e.items || []) {
    if (!(it.t > 0) || !it.n || it.k === 'deposit') continue;
    const k = normItemName(it.n); if (!k) continue;
    let o = m.get(k); if (!o) m.set(k, o = {names:{}, g:{}, n:0, last:null});
    o.n++; o.names[it.n] = (o.names[it.n] || 0) + 1; o.g[it.g || 'Sonstiges'] = (o.g[it.g || 'Sonstiges'] || 0) + 1;
    if (!o.last || e.date >= o.last.date) o.last = {date:e.date, t:it.t, q:it.q || 1};
  }
  return [...m.entries()].map(([k, o]) => { const name = top(o.names); return {k, name, g:learnedGroup(name) || top(o.g), n:o.n, last:o.last, toks:k.split(' ').map(itemStem)}; });
}
function lev1(a, b){   // höchstens ein Tippfehler?
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return d + (a.length - i) + (b.length - j) <= 1;
}
function itemSuggest(idx, q){
  const qn = normItemName(q); if (qn.length < 2) return [];
  const qt = qn.split(' ').map(itemStem);
  const tokHit = (t, et) => et.startsWith(t) || (t.length >= 3 && et.length >= 3 && t.startsWith(et)) || (t.length >= 5 && lev1(t, et)) || (et.length >= 4 && t.includes(et)) || (t.length >= 4 && et.includes(t));
  return idx.map(x => {
    let s = 0;
    if (x.k === qn) s = 100; else if (x.k.startsWith(qn)) s = 85;
    else { const hit = qt.filter(t => x.toks.some(et => tokHit(t, et))).length; if (hit) s = 55 * hit / qt.length + 25 * hit / x.toks.length; if (x.k.includes(qn)) s += 20; }
    return {x, s};
  }).filter(o => o.s >= 45).sort((a, b) => b.s - a.s || b.x.n - a.x.n).slice(0, 6).map(o => o.x);
}
function applyLearnedGroups(items){ for (const it of items || []) { const g = learnedGroup(it.n) || learnedGroup(it.raw); if (g) it.g = g; } return items; }
/* ---------- Beleg auf mehrere Kategorien aufteilen ---------- */
/* In eine Aufteilung dürfen nur Ausgaben-Kategorien, die nicht als Sparen zählen */
const splitCat = id => typeof id === 'string' && cats().some(c => c.id === id && c.kind === 'expense' && !c.saving);
const splitCats = () => cats().filter(c => c.kind === 'expense' && !c.saving);
/* Was in welche Kategorie gehört – als Hinweis für die KI und für alte Belege ohne Artikel-Kategorie */
const CAT_SCOPE = {lebensmittel:'groceries for home: food, drinks, Pfand; NOT restaurants, takeaway, fast food or cafés', freizeit:'eating out: restaurants, takeaway, delivery, fast food, cafés, canteen; cinema, events, leisure', haushalt:'drugstore, hygiene, cleaning and household articles', kinder:'nappies, baby food, toys, children\'s articles', shopping:'clothing, shoes, textiles (also for children)', schule:'school supplies', gesundheit:'medicine, pharmacy products', geschenke:'gift articles', mobilitaet:'fuel'};
/* Warengruppe → Budget-Kategorie beim Aufteilen: erste vorhandene Kategorie aus der Liste, sonst eine passend benannte */
const GROUP_CAT_CAND = {'Drogerie & Körperpflege':[['drogerie', 'gesundheit', 'haushalt'], /drogerie|körperpflege|hygiene/i], 'Apotheke & Gesundheit':[['gesundheit', 'apotheke'], /gesundheit|apotheke/i],
  'Haushalt & Reinigung':[['haushalt'], /haushalt/i], 'Baby & Kind':[['kinder', 'kind', 'baby'], /kind|baby/i], 'Kleidung & Schuhe':[['kleidung', 'shopping'], /kleidung|shopping/i],
  'Elektronik & Technik':[['elektronik', 'technik', 'shopping'], /elektronik|technik|shopping/i], 'Einrichtung & Geräte':[['haushalt', 'einrichtung', 'wohnen'], /haushalt|einrichtung/i],
  'Heimwerken & Garten':[['garten', 'heimwerken', 'haushalt', 'wohnen'], /garten|heimwerk|baumarkt|haushalt/i], 'Sport & Freizeit':[['sport', 'freizeit'], /sport|freizeit/i]};
function groupCat(g){
  if (!g || g === 'Sonstiges') return '';
  const [ids, rx] = GROUP_CAT_CAND[g] || [['lebensmittel'], /lebensmittel/i];
  for (const id of ids) if (splitCat(id)) return id;
  const c = cats().find(c => c.kind === 'expense' && !c.saving && rx.test(c.name) && splitCat(c.id));
  return c ? c.id : '';
}
/* Kategorie eines Artikels: die gespeicherte, sonst aus der Warengruppe geraten, sonst die der Buchung */
function itemCat(it, main, guess){
  if (splitCat(it.c)) return it.c;
  const g = guess ? groupCat(it.g) : '';
  return g && splitCat(g) ? g : main;
}
/* Aufteilung aus den Artikeln: Preise zählen für ihre Kategorie, Rabatte mit Kategorie mindern diese, alle übrigen Abzüge verteilen sich anteilig.
   Ergebnis [{catId, amount}] mit der Summe total, größter Teil zuerst – oder null, wenn alles in eine Kategorie fällt */
function splitFromItems(items, total, main, guess){
  if (!(total > 0) || !splitCat(main)) return null;
  const w = {};
  for (const it of items || []) {
    if (it.t > 0) { const c = itemCat(it, main, guess); w[c] = (w[c] || 0) + it.t; }
    else if (it.t < 0 && splitCat(it.c)) w[it.c] = (w[it.c] || 0) + it.t;
  }
  const sh = spread(Object.entries(w).filter(p => p[1] > 0), total).filter(p => p[1] > 0).sort((a, b) => b[1] - a[1]);
  return sh.length > 1 ? sh.map(([catId, amount]) => ({catId, amount})) : null;
}
/* legt für jeden Artikel mit Preis die Kategorie fest, damit die Aufteilung nicht davon abhängt, welcher Teil gerade der größte ist */
function pinItemCats(items, main, guess){ if (splitCat(main)) for (const it of items || []) if (it.t > 0) it.c = itemCat(it, main, guess); }
/* setzt oder entfernt die Aufteilung einer Buchung; die Hauptkategorie ist der größte Teil */
function applySplit(e, sp){ if (sp && sp.length > 1) { e.splits = sp; e.catId = sp[0].catId; } else delete e.splits; return e; }
/* Gleiche Zahlung schon vorhanden (z. B. aus Bank-PDF)? Dann hängt der Bon dort an */
function findMergeTarget(amount, date, type){
  if (!amount || !validISO(date)) return null;
  return allEntries().filter(e => e.type === (type || 'expense') && e.amount === amount && validISO(e.date) && Math.abs(dayDiff(e.date, date)) <= 3 && !(e.items && e.items.length) && !(e.receipts && e.receipts.length))
    .sort((a, b) => Math.abs(dayDiff(a.date, date)) - Math.abs(dayDiff(b.date, date)))[0] || null;
}
function scanPrompt(){
  /* nur Ausgaben-Kategorien mitsenden: Einnahme-Kategorien tragen oft Namen und werden für Belege nicht gebraucht */
const list = cats().filter(c => c.kind === 'expense').map(c => c.id + ' = ' + c.name + (hasOwn(CAT_SCOPE, c.id) && !c.saving ? ' (' + CAT_SCOPE[c.id] + ')' : '')).join('\n');
  return 'You are reading ONE receipt or invoice, given as photos or a PDF (usually Austrian or German; several photos are consecutive pages). Today is ' + today() + '.\n' +
    'Read only what is printed. Do not invent values; use null when something is unreadable.\n' +
    'Reply with only one JSON object of exactly this shape:\n' +
    '{"merchant": string|null, "date": "YYYY-MM-DD"|null, "total": number|null, "currency": string, "docType": "kassenbon"|"rechnung"|"sonstiges", "isRefund": boolean, ' +
    '"items": [{"name": string, "clean": string, "group": string, "cat": string|null, "qty": number|null, "total": number, "kind": "item"|"discount"|"deposit"}], "savingsPrinted": number|null, "receiptNo": string|null, "taxHint": "wk"|"sa"|"agb"|"kb"|null, "warrantyMonths": number|null, "vat": [{"rate": number, "net": number|null, "tax": number|null, "gross": number|null}], ' +
    '"paymentHint": string|null, "cardLast4": string|null, "dueDate": "YYYY-MM-DD"|null, "categoryId": string, "note": string, "issues": [string], "confidence": number}\n' +
    'Field rules:\n- merchant: the short brand or shop name people use, without legal form, country or branch ("Lidl", not "Lidl Österreich GmbH, Filiale Musterort").\n- total: the amount actually paid or owed, in currency units (23.45), positive.\n- items: line items with their line totals; discounts and Pfand returns as negative totals. List EVERY line of the receipt, however long it is (100 or more lines are normal for a big shop); never shorten, summarise or stop early. kind = "discount" for every price reduction line directly below an article (Rabatt, Aktion, Coupon, Lidl Plus Rabatt, Preisvorteil, Mengenrabatt, Mitarbeiterrabatt, "-20%"), "deposit" for Pfand, otherwise "item". Never list summary lines at the end such as "Sie haben gespart", "Ersparnis gesamt" or "Preisvorteil gesamt" as items; put that printed total savings amount (positive) into savingsPrinted, else null.\n- receiptNo: the printed receipt or invoice number (Bon-Nr., Beleg-Nr., Rechnungsnummer, Transaktions-Nr.) exactly as printed, else null.\n- taxHint (Austrian Arbeitnehmerveranlagung), only when clearly applicable, else null: "wk" Werbungskosten (Fachliteratur, Arbeitsmittel, Fortbildung, Arbeitskleidung), "agb" außergewöhnliche Belastung (Arzt, Zahnarzt, Medikamente auf Rezept, Brille, Therapie), "kb" Kinderbetreuung (Kindergarten, Hort, Tagesmutter), "sa" Sonderausgaben (Spenden, Kirchenbeitrag).\n- warrantyMonths: for durable goods (electronics, household appliances, tools, furniture, bicycles) the printed guarantee in months, otherwise 24; for consumables, food, services or subscriptions null. name = exactly as printed; clean = readable German product name without codes (e.g. "MIN.WASS.PRICK 6X1,5L" -> "Mineralwasser prickelnd 6×1,5 l"); qty = number of units if printed, else 1; group = one of: ' + ITEM_GROUPS.join(', ') + ' (' + GROUP_HINTS + '). cat = the id from the category list below that fits this single product, judged by what the product is and not by the shop (one supermarket receipt can contain food, drugstore articles, children\'s articles and clothing); for a discount line the cat of the item it reduces, or null when it applies to the whole receipt; null when unsure.\n' +
    '- vat: one entry per tax rate in percent (20, 13, 10, 4.9, 19, 7, 0) as printed in the tax summary.\n- paymentHint: how it was paid as printed, e.g. "Visa", "Maestro", "Bar", "Apple Pay Mastercard".\n' +
    '- cardLast4: last four card digits if printed (masked numbers like ****1234), else null.\n- dueDate: payment due date on invoices only.\n' +
    '- categoryId: the id that fits the largest part of the receipt, from this list:\n' + list + '\n' +
    '- note: a short German description, max 60 characters (e.g. "Wocheneinkauf", "Tanken Diesel 42 l").\n' +
    '- issues: short German sentences for anything that looks wrong or doubtful: totals that do not add up, VAT inconsistent, missing or odd date, illegible parts, duplicate lines, unusual prices, signs that this is only a quote or delivery note. Empty array if none.\n' +
    '- confidence: 0 to 1, how sure you are about total and date.';
}
function verdictOf(checks){ if (checks.some(c => c[0] === 'bad')) return 'bad'; if (checks.some(c => c[0] === 'warn')) return 'warn'; return 'ok'; }
/* Rechnungen mit Nettopreisen: Positionen + USt = Summe. Liefert z. B. „20 % USt“ oder null.
   Erst die Steuerzusammenfassung des Belegs, sonst die üblichen Sätze; Rundung pro Position erlaubt. */
function netRate(sum, total, vat, n){
  const tol = 0.05 + 0.005 * (n || 1);
  const v = (Array.isArray(vat) ? vat : []).filter(x => x && num(x.net) != null && num(x.tax) != null);
  if (v.length && Math.abs(v.reduce((a, x) => a + num(x.net), 0) - sum) <= tol && Math.abs(sum + v.reduce((a, x) => a + num(x.tax), 0) - total) <= tol) return 'USt';
  for (const r of [20, 10, 13, 4.9, 19, 7]) if (Math.abs(sum * (1 + r / 100) - total) <= tol) return r + ' % USt';
  return null;
}
const VERDICT = {ok:'i.O.', warn:'Prüfen', bad:'n.i.O.'};
/* nur die drei bekannten Zustände anzeigen: der Wert kann aus einer Backup-Datei stammen */
const verdictChip = st => Object.prototype.hasOwnProperty.call(VERDICT, st) ? '<span class="chip ' + st + '">' + VERDICT[st] + '</span>' : '';
function matchCard(r){
  const l4 = String(r.cardLast4 || '').replace(/\D/g, '').slice(-4);
  if (l4.length === 4) { const c = S.profile.cards.find(x => x.last4 === l4); if (c) return {id:c.id, how:'last4'}; return {id:'', how:'unknown', l4}; }
  const hint = String(r.paymentHint || '').toLowerCase();
  if (/\bbar\b|bargeld|cash/.test(hint)) { const c = S.profile.cards.find(x => x.kind === 'cash'); if (c) return {id:c.id, how:'cash'}; }
  const lc = lastCard.get();
  return {id:lc && cardById(lc) ? lc : ((S.profile.cards[0] || {}).id || ''), how:'default'};
}
function runChecks(r, d, cardMatch, mergeTarget){
  const out = [];
  const t = num(r.total);
  if (t == null) out.push(['bad', 'Gesamtbetrag nicht lesbar. Bitte selbst eintragen.']);
  else out.push(['ok', 'Gesamtbetrag erkannt: ' + money(Math.round(Math.abs(t) * 100)) + '.']);
  if (!validISO(r.date)) out.push(['warn', 'Datum nicht lesbar. Heutiges Datum eingesetzt.']);
  else { const dd = dayDiff(today(), r.date); if (dd < 0) out.push(['warn', 'Datum liegt in der Zukunft.']); else if (dd > 90) out.push(['info', 'Beleg ist älter als 90 Tage.']); }
  if (r.currency && String(r.currency).toUpperCase() !== 'EUR' && r.currency !== '€') { const sib = cardMatch && curSibling(cardMatch.id, String(r.currency).toUpperCase());
    out.push(sib ? ['ok', 'Währung ' + r.currency + ': gebucht auf ' + sib.name + ', in Euro umgerechnet mit deinem Kurs.'] : ['warn', 'Währung ' + r.currency + '. Kein ' + r.currency + '-Konto bei dieser Karte: Betrag bitte in Euro umrechnen oder unter Konten eine Währung hinzufügen.']); }
  const items = Array.isArray(r.items) ? r.items.filter(i => num(i && i.total) != null) : [];
  if (items.length && items.length < 40 && t != null) {
    const s = items.reduce((a, i) => a + num(i.total), 0), net = netRate(s, Math.abs(t), r.vat, items.length);
    if (Math.abs(s - Math.abs(t)) <= 0.05) out.push(['ok', 'Summe der ' + items.length + ' Positionen stimmt.']);
    else if (net) out.push(['ok', 'Positionen sind Nettopreise: ' + money(Math.round(s * 100)) + ' plus ' + net + ' ergibt ' + money(Math.round(Math.abs(t) * 100)) + '.']);
    else out.push(['bad', 'Positionen ergeben ' + money(Math.round(s * 100)) + ', Summe laut Beleg ' + money(Math.round(Math.abs(t) * 100)) + '.']);
  }
  const vat = Array.isArray(r.vat) ? r.vat : [];
  let vatOk = 0, vatBad = 0, grossSum = 0, grossAll = vat.length > 0;
  for (const v of vat) {
    const rate = num(v && v.rate), net = num(v && v.net), tax = num(v && v.tax), gross = num(v && v.gross);
    if (gross == null) grossAll = false; else grossSum += gross;
    if (rate != null && ![0, 4.9, 10, 13, 20].includes(rate))   // 4,9 %: ermäßigter Satz für Grundnahrungsmittel in Österreich seit Juli 2026
      out.push([[7, 19].includes(rate) ? 'info' : 'warn', 'Steuersatz ' + rate + ' %' + ([7, 19].includes(rate) ? ' ist ein deutscher Satz (Beleg aus Deutschland?).' : ' ist ungewöhnlich.')]);
    if (rate != null && net != null && tax != null) { if (Math.abs(net * rate / 100 - tax) > 0.05) { vatBad++; out.push(['bad', 'USt ' + rate + ' %: ' + money(Math.round(tax * 100)) + ' passt nicht zu Netto ' + money(Math.round(net * 100)) + '.']); } else vatOk++; }
    if (net != null && tax != null && gross != null && Math.abs(net + tax - gross) > 0.05) { vatBad++; out.push(['bad', 'USt ' + (rate != null ? rate + ' %' : '') + ': Netto + Steuer ergibt nicht Brutto.']); }
  }
  if (vatOk && !vatBad) out.push(['ok', 'Umsatzsteuer rechnerisch korrekt.']);
  if (grossAll && t != null && Math.abs(grossSum - Math.abs(t)) > 0.05) out.push(['warn', 'Steuerzusammenfassung (' + money(Math.round(grossSum * 100)) + ') weicht vom Gesamtbetrag ab.']);
  if (mergeTarget) out.push(['ok', 'Passt zur Buchung ' + (mergeTarget.merchant || catById(mergeTarget.catId).name) + ' vom ' + DAY.format(parseISO(mergeTarget.date)) + '. Beleg und Artikel werden dort angehängt.']);
  else if (d.amount) {
    const dup = allEntries().find(e => e.amount === d.amount && validISO(e.date) && Math.abs(dayDiff(e.date, d.date)) <= 3);
    if (dup) out.push(['warn', 'Mögliches Duplikat: ' + (dup.merchant || catById(dup.catId).name) + ' am ' + DAY.format(parseISO(dup.date)) + ' über ' + money(dup.amount) + '.']);
    else out.push(['ok', 'Kein Duplikat in deinen Buchungen gefunden.']);
  }
  if (cardMatch.how === 'last4') out.push(['ok', 'Karte erkannt: ' + cardById(cardMatch.id).name + '.']);
  /* Karte und Budget sind Hinweise zur Buchung, keine Belegfehler: ändern den Stempel nicht */
  else if (cardMatch.how === 'unknown') out.push(['info', 'Karte •••• ' + cardMatch.l4 + ' ist nicht angelegt. Bitte Konto wählen.']);
  else if (cardMatch.how === 'cash') out.push(['ok', 'Barzahlung erkannt.']);
  if (d.type === 'expense' && d.amount) {
    const sh = catShares(d), sp = spentByCat(forBudget(entriesIn(mkey(d.date)).filter(e => e.id !== d.id)));
    if (sh.length > 1) out.push(['info', 'Aufgeteilt nach Artikeln: ' + sh.map(([c, v]) => catById(c).name + ' ' + money(v)).join(', ') + '. Unten änderbar.']);
    for (const [c, v] of sh) {
      const b = pl(d.date).budgets[c]; if (!b) continue;
      const after = (sp[c] || 0) + v;
      if (after > b) out.push(['info', 'Budget ' + catById(c).name + ' wird damit um ' + money(after - b) + ' überschritten.']);
      else if (after / b >= 0.8) out.push(['info', 'Budget ' + catById(c).name + ' danach zu ' + Math.round(after / b * 100) + ' % verbraucht.']);
    }
  }
  if (validISO(r.dueDate)) { const dd = dayDiff(r.dueDate, today()); out.push([dd < 0 ? 'warn' : 'info', dd < 0 ? 'Zahlungsfrist ' + DAYL.format(parseISO(r.dueDate)) + ' ist abgelaufen.' : 'Zahlbar bis ' + DAYL.format(parseISO(r.dueDate)) + '.']); }
  if (r.docType === 'sonstiges') out.push(['info', 'Kein klassischer Kassenbon oder Rechnung erkannt.']);
  for (const s of (Array.isArray(r.issues) ? r.issues : []).slice(0, 6)) if (s) out.push(['warn', String(s)]);
  const conf = num(r.confidence);
  if (conf != null && conf < 0.6) out.push(['warn', 'Beleg schlecht lesbar. Werte bitte genau prüfen.']);
  return out;
}
const CHECK_TXT = {ok:'i.O.', warn:'Prüfen', bad:'n.i.O.', info:'Hinweis'};

let scanCtl = null;
const MODELS = {'claude-haiku-5-5':'Haiku 5.5 – schnell, unter 0,1 Cent pro Beleg', 'claude-sonnet-5-5':'Sonnet 5.5 – genauer, ca. 1 Cent pro Beleg'};
const toB64 = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
async function askClaude(blobs, prompt, signal, model){
  const content = [], parts = await aiParts(blobs);
  if (parts.length > blobs.length) content.push({type:'text', text:'The following ' + parts.length + ' images are consecutive slices of ONE long receipt, from top to bottom, cut between lines without overlap. Read every slice and treat them as one document.'});
  blobs = parts;
  for (const b of blobs) content.push(b.type === 'application/pdf' ? {type:'document', source:{type:'base64', media_type:'application/pdf', data:await toB64(b)}} : {type:'image', source:{type:'base64', media_type:b.type && b.type.startsWith('image/') ? b.type : 'image/jpeg', data:await toB64(b)}});
  content.push({type:'text', text:prompt});
  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {method:'POST', signal, referrerPolicy:'no-referrer', headers:{'content-type':'application/json', 'x-api-key':SET.apiKey, 'anthropic-version':'2023-06-01', 'anthropic-dangerous-direct-browser-access':'true'},
      body:JSON.stringify({model:model || SET.model || 'claude-haiku-5-5', max_tokens:32000, messages:[{role:'user', content}]})});
  } catch (e) { if (e && e.name === 'AbortError') throw {code:'cancelled'}; throw {code:'network'}; }
  let body = null; try { body = await res.json(); } catch (_) {}
  if (!res.ok) {
    const t = body && body.error && body.error.type, m = (body && body.error && body.error.message) || '';
    if (res.status === 401 || res.status === 403 || t === 'authentication_error' || t === 'permission_error') throw {code:'auth'};
    if (/credit|billing|spend|limit/i.test(m) && res.status === 400) throw {code:'billing'};
    if (res.status === 429) throw {code:'rate_limited'};
    if (res.status === 529 || t === 'overloaded_error') throw {code:'overloaded'};
    if (res.status === 400) throw {code:'bad_request', message:m.slice(0, 120)};
    throw {code:'http', message:'HTTP ' + res.status};
  }
  const text = ((body && body.content) || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const o1 = text.indexOf('{'), a1 = text.indexOf('[');
  const arr = a1 >= 0 && (o1 < 0 || a1 < o1);
  const cand = fence ? fence[1] : arr ? text.slice(a1, text.lastIndexOf(']') + 1) : text.slice(o1, text.lastIndexOf('}') + 1);
  try { const v = JSON.parse(cand); if (v && typeof v === 'object') return v; } catch (_) {}
  throw {code:'invalid_json'};
}
/* KI-Zuordnung für Import-Listen: Status anzeigen, jeden Vorschlag anwenden, Fehler verständlich melden */
async function aiSuggest(btn, st, prompt, apply, after){
  btn.disabled = true; st.hidden = false; st.textContent = 'Claude ordnet zu …';
  try {
    const res = await askClaude([], prompt, undefined, 'claude-haiku-5-5');
    for (const x of Array.isArray(res) ? res : []) apply(x);
    st.textContent = 'Vorschläge eingetragen. Bitte kurz prüfen.'; after();
  } catch (e) { st.textContent = e && e.code === 'auth' ? 'API-Key ungültig.' : 'Vorschläge nicht möglich. Bitte selbst zuordnen.'; btn.disabled = false; }
}
function startScanPick(){
  if (!S.canScan) { scanInfo(); return; }
  const inp = $('#receiptInput');
  inp.value = '';
  inp.click();
}
function scanInfo(){
  openSheet('Beleg scannen', '<div class="panel"><h3>KI-Belegscan einrichten</h3><p class="note">Für den Scan brauchst du einen eigenen Claude-API-Key aus der Claude Console. Er wird nur auf diesem iPhone gespeichert. Ohne Key funktioniert alles andere ganz normal.</p></div><div class="btnrow"><button class="btn primary grow" data-act="settings">Zu den Einstellungen</button><button class="btn" data-act="add">Von Hand erfassen</button></div>');
}
/* ---------- Mehrere Belege: Warteschlange, der nächste wird schon gelesen, während du prüfst ---------- */
const scanTitle = () => S.scanQ ? 'Beleg ' + S.scanQ.i + ' von ' + S.scanQ.n : 'Beleg prüfen';
function pickScanMode(files){
  if (files.length < 2) return onReceiptFiles(files);
  if (files.length > 20) { toast('Höchstens 20 Belege auf einmal – die ersten 20 werden verarbeitet.'); files = files.slice(0, 20); }
  openSheet(files.length + (files.some(f => f.type === 'application/pdf') ? ' Dateien' : ' Fotos'), '<p class="note">Sind das getrennte Einkäufe oder Seiten eines Belegs?</p><button class="btn primary w100" id="sm-each">' + files.length + ' einzelne Belege</button><button class="btn w100" id="sm-one">Ein Beleg mit ' + files.length + ' Seiten</button>',
    root => { $('#sm-each', root).onclick = () => scanBatch(files); $('#sm-one', root).onclick = () => onReceiptFiles(files); });
}
function scanBatch(files){
  const prep = j => j.p || (j.p = (async () => { const b = await storeForm(j.f); try { return {blobs:b, r:await askClaude(b, scanPrompt())}; } catch (e) { return {blobs:b, err:e}; } })());
  S.scanQ = {jobs:files.map(f => ({f, p:null})), i:0, n:files.length, done:0, prep};
  nextScan();
}
async function nextScan(){
  const q = S.scanQ; if (!q) return;
  if (q.i >= q.n) { S.scanQ = null; toast(q.done + ' von ' + q.n + ' Belegen gespeichert'); return; }
  const j = q.jobs[q.i++];
  q.prep(j); if (q.i < q.n) q.prep(q.jobs[q.i]);
  q.busy = true;
  openSheet(scanTitle(), '<div class="status"><span class="spinner" aria-hidden="true"></span><div><strong>Claude liest Beleg ' + q.i + ' von ' + q.n + ' …</strong><div class="note">Der nächste wird parallel schon gelesen.</div></div></div><button class="btn w100" data-act="scan-q-stop">Restliche abbrechen</button>');
  const res = await j.p; q.busy = false;
  if (S.scanQ !== q || !sheetOpen()) { if (S.scanQ === q) nextScan(); return; }
  await onReceiptFiles([j.f], res);
}
function stopScanQueue(){ const q = S.scanQ; S.scanQ = null; closeSheet(); if (q) toast(q.done + ' gespeichert, Rest abgebrochen'); }
/* ---------- Doppelte Belege erkennen: gleiches Foto, gleiche Belegnummer oder gleicher Einkauf ---------- */
async function fileHash(files){
  try { const parts = []; for (const f of files) { const d = await crypto.subtle.digest('SHA-256', await f.arrayBuffer()); parts.push([...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('')); } return parts.join('.'); }
  catch (_) { return ''; }
}
function findDupReceipt(d, hash){
  const all = allEntries().filter(e => e.id !== d.id);
  let e = hash && all.find(x => x.receiptHash === hash); if (e) return {e, why:'Dieses Foto wurde schon gespeichert'};
  if (d.receiptNo) { e = all.find(x => x.receiptNo && x.receiptNo === d.receiptNo && pKey(x.merchant) === pKey(d.merchant)); if (e) return {e, why:'Gleiche Belegnummer ' + d.receiptNo + ' bei ' + (d.merchant || 'diesem Händler')}; }
  if (d.amount) { e = all.find(x => hasBon(x) && x.type === d.type && Math.abs(x.amount - d.amount) <= 1 && Math.abs(dayDiff(x.date, d.date)) <= 1 && (!d.merchant || !x.merchant || pKey(x.merchant) === pKey(d.merchant))); if (e) return {e, why:'Gleicher Betrag, Händler und Tag – schon mit Beleg erfasst'}; }
  return null;
}
async function onReceiptFiles(files, pre){
  if (!files.length) return;
  if (files.some(f => f.type === 'application/pdf' && f.size > 20e6)) { toast('PDF ist größer als 20 MB.'); return; }
  files = files.slice(0, S.maxImgs);
  let blobs = [], preErr = null;
  if (pre) { blobs = pre.blobs; preErr = pre.err || null; }
  else {
    openSheet(scanTitle(), '<div class="status"><span class="spinner" aria-hidden="true"></span><div><strong>Bilder werden vorbereitet …</strong></div></div>');
    for (const f of files) blobs.push(...await storeForm(f));
  }
  const urls = blobs.map(b => URL.createObjectURL(b));
  const thumbs = '<div class="thumbs">' + urls.map((u, i) => blobs[i].type === 'application/pdf' ? '<span class="pdftile">PDF</span>' : '<img alt="Beleg" src="' + u + '">').join('') + '</div>';
  let r;
  if (pre) r = pre.r;
  else {
  scanCtl = new AbortController();
  openSheet(scanTitle(), thumbs + '<div class="status" id="scanStatus"><span class="spinner" aria-hidden="true"></span><div><strong>Claude liest den Beleg …</strong><div class="note">Das dauert meist 10 bis 40 Sekunden.</div></div></div><button class="btn" id="scanStop">Abbrechen</button>', root => {
    $('#scanStop', root).onclick = () => scanCtl && scanCtl.abort();
    return () => { if (scanCtl) scanCtl.abort(); };
  });
  try {
    r = await askClaude(blobs, scanPrompt(), scanCtl.signal);
  } catch (e) { preErr = e; }
  }
  if (preErr) { const e = preErr;
    scanCtl = null;
    if (e && e.code === 'cancelled') { if (sheetOpen()) closeSheet(); urls.forEach(u => URL.revokeObjectURL(u)); return; }
    const msg = ({auth:'Der API-Key wird nicht akzeptiert. Bitte in den Einstellungen prüfen.',
      billing:'Kein Guthaben mehr oder Ausgabenlimit erreicht. In der Claude Console aufladen oder Limit anpassen.',
      rate_limited:'Zu viele Anfragen in kurzer Zeit. Eine Minute warten und erneut versuchen.',
      overloaded:'Claude ist gerade ausgelastet. Gleich noch einmal versuchen.',
      network:'Keine Verbindung zu Claude. Internet prüfen und erneut versuchen.',
      bad_request:'Das Bild wurde abgelehnt. Bitte ein anderes Foto verwenden.',
      invalid_json:'Die Antwort war unvollständig. Bitte noch einmal versuchen.'})[e && e.code] || ('Der Beleg konnte nicht gelesen werden' + (e && e.message ? ' (' + e.message + ')' : '') + '. Erneut versuchen oder von Hand erfassen.');
    openSheet(scanTitle(), thumbs + '<div class="panel"><h3>Nicht gelesen</h3><p class="note">' + esc(msg) + '</p></div><div class="btnrow"><button class="btn primary grow" data-act="scan">Neues Foto</button><button class="btn" data-act="add">Von Hand erfassen</button></div>');
    return;
  }
  scanCtl = null;
  if (!r || typeof r !== 'object' || Array.isArray(r)) r = {};
  const total = num(r.total);
  const type = r.isRefund ? 'income' : 'expense';
  const okCat = cats().some(c => c.id === r.categoryId && c.kind === 'expense');   // Erstattung: Ausgaben-Kategorie des Kaufs
  const cm = matchCard(r);
  const draft = {type, amount:total != null ? Math.round(Math.abs(total) * 100) : '', date:validISO(r.date) ? r.date : today(), catId:okCat ? r.categoryId : (type === 'income' ? 'einnahmen' : 'sonstiges'), cardId:cm.id, merchant:r.merchant ? shortMerchant(r.merchant) : '', merchantRaw:r.merchant ? String(r.merchant).slice(0, 80) : '', note:r.note ? String(r.note).slice(0, 80) : ''};
  draft.items = applyLearnedGroups(normItems(r.items));
  /* Beleg in Fremdwährung: passendes Währungs-Konto der erkannten Karte nehmen (z. B. Yuh CHF) und den Originalbetrag behalten */
  { const cur = String(r.currency || '').toUpperCase().replace('€', 'EUR'), sib = cur && cur !== 'EUR' && draft.amount !== '' ? curSibling(draft.cardId, cur) : null;
    if (sib) { draft.cardId = sib.id; draft.fxFrom = {cur, amount:draft.amount}; const eur = toEur(draft.amount, cur, draft.date); if (eur != null) draft.amount = eur; } }
  if (draft.type === 'expense') pinItemCats(draft.items, draft.catId);
  if (r.receiptNo) draft.receiptNo = String(r.receiptNo).trim().slice(0, 40);
  const hash = await fileHash(files);
  draft.persons = personsFor(draft.merchant);
  if (TAX[r.taxHint]) draft.tax = r.taxHint;
  { const wm = num(r.warrantyMonths); if (wm && wm > 0 && wm <= 120 && validISO(draft.date)) { const d0 = parseISO(draft.date); d0.setMonth(d0.getMonth() + Math.round(wm)); draft.warrantyUntil = isoOf(d0); } }
  { const sp = num(r.savingsPrinted); if (sp != null && sp > 0) draft.savings = Math.round(sp * 100); }
  const target = draft.type === 'expense' ? findMergeTarget(draft.amount, draft.date) : null;
  showReview(!!target);
  function showReview(useMerge){
  const d0 = useMerge ? Object.assign(clean(target), {items:draft.items, savings:draft.savings, tax:draft.tax, warrantyUntil:draft.warrantyUntil, merchant:(target.source === 'bank' && draft.merchant) ? draft.merchant : (target.merchant || draft.merchant), note:target.note || draft.note}) : Object.assign({}, draft);
  if (d0.type === 'expense') applySplit(d0, splitFromItems(d0.items, d0.amount, d0.catId));   // Vorschlag aus den Artikel-Kategorien
  const checks = runChecks(r, d0, cm, useMerge ? target : null), verdict = verdictOf(checks);
  let detail = '';
  const vat = (Array.isArray(r.vat) ? r.vat : []).filter(v => v && num(v.rate) != null);
  if (vat.length) detail += '<div class="tablewrap"><table><thead><tr><th>USt</th><th class="r">Netto</th><th class="r">Steuer</th><th class="r">Brutto</th></tr></thead><tbody>' + vat.map(v => '<tr><td>' + esc(num(v.rate)) + ' %</td><td class="r">' + (num(v.net) != null ? money(Math.round(num(v.net) * 100)) : '–') + '</td><td class="r">' + (num(v.tax) != null ? money(Math.round(num(v.tax) * 100)) : '–') + '</td><td class="r">' + (num(v.gross) != null ? money(Math.round(num(v.gross) * 100)) : '–') + '</td></tr>').join('') + '</tbody></table></div>';
  const items = (Array.isArray(r.items) ? r.items : []).filter(i => i && i.name);
  if (items.length) detail += '<details><summary>Positionen (' + items.length + ')</summary><div class="tablewrap"><table><tbody>' + items.map(i => '<tr><td style="white-space:normal">' + esc(i.name) + '</td><td class="r">' + (num(i.total) != null ? money(Math.round(num(i.total) * 100)) : '–') + '</td></tr>').join('') + '</tbody></table></div></details>';
  const panel = '<section class="panel"><div class="verdict"><div><div class="eyebrow">Prüfergebnis</div><strong>' + (verdict === 'ok' ? 'Beleg ist plausibel' : verdict === 'warn' ? 'Bitte kurz prüfen' : 'Abweichung gefunden') + '</strong></div>' + verdictChip(verdict) + '</div>' +
    '<ul class="checks">' + checks.map(c => '<li><span class="chip ' + c[0] + '">' + CHECK_TXT[c[0]] + '</span><span>' + esc(c[1]) + '</span></li>').join('') + '</ul>' + detail + '</section>';
  d0.ai = {status:verdict, checkedAt:new Date().toISOString(), docType:r.docType || null, findings:checks.filter(c => c[0] === 'bad' || c[0] === 'warn').map(c => c[1]).slice(0, 10)};
  const mergeBox = target ? '<div class="exbar"><span>' + (useMerge ? 'Wird an <b>' + esc(target.merchant || catById(target.catId).name) + '</b> vom ' + esc(DAY.format(parseISO(target.date))) + ' angehängt.' : 'Wird als neue Buchung angelegt.') + '</span><button class="btn small" type="button" id="mg-toggle">' + (useMerge ? 'Neu anlegen' : 'Anhängen') + '</button></div>' : '';
  const dup = findDupReceipt(Object.assign({}, d0, {id:useMerge ? target.id : null, merchant:d0.merchant}), hash);
  const dupBox = dup ? '<div class="panel" style="border-color:var(--bad)"><h3 class="badtxt">Das hast du schon</h3><p class="note">' + esc(dup.why) + '.</p><div class="list">' + entryRow(dup.e, true) + '</div><div class="btnrow"><button class="btn primary grow" type="button" id="dup-drop">Verwerfen</button></div></div>' : '';
  openSheet(scanTitle(), thumbs + dupBox + panel + mergeBox + entryFormHTML(d0), root => {
    const dd = $('#dup-drop', root); if (dd) { dd.onclick = () => closeSheet(); const sv = $('#f-save', root); if (sv) { sv.textContent = 'Trotzdem speichern'; sv.classList.remove('primary'); } }
    const mg = $('#mg-toggle', root); if (mg) mg.onclick = () => showReview(!useMerge);
    mountEntryForm(root, d0, {
      savedMsg:useMerge ? 'Beleg angehängt' : 'Beleg gespeichert',
      beforeSave: async (e) => {
        if (S.scanQ) S.scanQ.done++;
        if (hash) e.receiptHash = hash; if (draft.receiptNo) e.receiptNo = draft.receiptNo;
        const rec = blobs.map(b => ({blobId:'b-' + newId() + Math.random().toString(36).slice(2, 5), pdf:b.type === 'application/pdf'}));
        try { await tx('blobs', 'readwrite', st => { rec.forEach((r, i) => st.put(blobs[i], r.blobId)); }); e.receipts = rec; }
        catch (_) { toast('Beleg-Foto nicht gespeichert, die Buchung schon.'); }
      }
    });
  });
  }
}

/* ---------- Händler-Namen vereinheitlichen, Kategorie aus der Historie ---------- */
const normMerchant = s => String(s || '').toLowerCase().replace(/[^a-zäöüß0-9 ]/g, ' ').replace(/\b(dankt|gmbh|ag|kg|co|filiale|fil|nr|sagt danke|austria|at)\b/g, ' ').replace(/\b\d+\b/g, ' ').replace(/\s+/g, ' ').trim();
function guessFromHistory(merchant){
  const n = normMerchant(merchant); if (!n) return null;
  const hist = allEntries().filter(e => e.type === 'expense' && e.merchant).sort(byDateDesc);
  for (const e of hist) { const m = normMerchant(e.merchant); if (m && (m === n || n.startsWith(m + ' ') || m.startsWith(n + ' ') || n.split(' ')[0] === m.split(' ')[0] && n.split(' ')[0].length > 3)) return {catId:e.catId, merchant:e.merchant}; }
  return null;
}
