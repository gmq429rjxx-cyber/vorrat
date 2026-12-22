// Mike: Bank-PDFs lokal lesen (Revolut, Trade Republic, Raiffeisen, Yuh).
// Läuft komplett im Browser. Es wird nichts hochgeladen.
import * as pdfjs from './vendor/pdf.min.mjs';
pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;

/** Textzeilen einer PDF, Spalten durch " | " getrennt. */
export async function pdfLines(buffer){
  const task = pdfjs.getDocument({data:new Uint8Array(buffer), isEvalSupported:false, disableFontFace:true}), doc = await task.promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    const items = tc.items.filter(it => it.str && it.str.trim()).map(it => ({x:it.transform[4], y:it.transform[5], w:it.width, s:it.str}));
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows = [];
    for (const it of items) { const r = rows.find(r => Math.abs(r.y - it.y) < 3); if (r) r.items.push(it); else rows.push({y:it.y, items:[it]}); }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      let s = '', end = null;
      for (const it of r.items) { if (end != null) s += it.x - end > 8 ? ' | ' : (it.x - end > 0.8 ? ' ' : ''); s += it.s; end = it.x + it.w; }
      out.push(s.replace(/\s+/g, ' ').trim());
    }
  }
  await task.destroy();
  return out;
}

const amountOf = s => {
  let t = String(s || '').replace(/€|EUR|\s/gi, '');
  let neg = false;
  if (/^[-−]/.test(t)) { neg = true; t = t.slice(1); }
  if (/^\+/.test(t)) t = t.slice(1);
  const m = /^[\d.]*\d,\d{1,2}$/.test(t) || /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  const n = Number(m);
  return isFinite(n) && m !== '' ? Math.round((neg ? -n : n) * 100) : null;
};
const dmy = s => { const t = String(s || ''); const m = t.match(/(\d{2})\.(\d{2})\.(\d{4})/); if (m) return m[3] + '-' + m[2] + '-' + m[1]; const i = t.match(/(\d{4})-(\d{2})-(\d{2})/); return i ? i[0] : null; };
const last4 = s => { const d = String(s || '').replace(/[^0-9A-Za-z]/g, ''); return d.length >= 4 ? d.slice(-4).toUpperCase() : ''; };
const hash = s => { let h = 5381; for (const c of String(s)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36); };
const val = (lines, label) => { const l = lines.find(x => x.startsWith(label + ' |')); return l ? l.slice(label.length + 2).trim() : null; };
const IBAN_RE = /\b[A-Z]{2}\d{2}(?:[0-9A-Z]{10,30}\b| [0-9A-Z]{4})/;
const ibanLast4 = lines => { for (const l of lines) { const m = l.match(/(?:^|\| )IBAN \| ([A-Z]{2}\d{2}[0-9A-Z ]{8,34})/); if (m) return last4(m[1]); } return ''; };
const ibanIn = s => {
  const t = String(s || '');
  const c = t.match(/\b[A-Z]{2}\d{2}[0-9A-Z]{10,30}\b/);
  if (c) return last4(c[0]);
  const m = t.match(/\b[A-Z]{2}\d{2}(?: [0-9A-Z]{4}){2,7}(?: [0-9A-Z]{1,4})?/);
  if (!m) return '';
  const g = m[0].split(' '); while (g.length > 1 && !/\d/.test(g[g.length - 1])) g.pop();
  return last4(g.join(''));
};
const after = (lines, re) => lines.findIndex(l => re.test(l));
const titleCase = s => s.toLowerCase().replace(/(^|[\s\-/.&])([a-zäöüß])/g, (m, a, b) => a + b.toUpperCase());

/** Erkennt die Bank und liest eine Transaktion. */
/** Bild-PDF (z. B. ganzseitiger iOS-Screenshot eines App-Belegs): das größte Bild jeder Seite als Pixeldaten.
    null, wenn die PDF echten Text hat – dann liest die KI sie direkt. */
export async function pdfImages(buffer){
  const task = pdfjs.getDocument({data:new Uint8Array(buffer), isEvalSupported:false, disableFontFace:true, isOffscreenCanvasSupported:false}), doc = await task.promise;
  try {
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      if (tc.items.filter(t => t.str && t.str.trim()).length > 15) return null;
      const ops = await page.getOperatorList();
      let best = null;
      for (let k = 0; k < ops.fnArray.length; k++) {
        if (ops.fnArray[k] !== pdfjs.OPS.paintImageXObject) continue;
        const id = ops.argsArray[k][0];
        const img = await new Promise(res => (String(id).startsWith('g_') ? page.commonObjs : page.objs).get(id, res));
        if (img && img.data && [1, 2, 3].includes(img.kind) && (!best || img.width * img.height > best.width * best.height)) best = img;
      }
      if (best && best.width >= 200 && best.height >= 200) out.push({width:best.width, height:best.height, kind:best.kind, data:best.data});
    }
    return out.length ? out : null;
  } finally { task.destroy(); }
}

/** Bank-Buchungstext lesbar und sparsam machen: BIC weg, bei Daueraufträgen nur „Dauerauftrag <Zweck>“ statt Name des Auftraggebers.
    Wird beim Import und einmalig für alte Einträge verwendet. */
export function tidyBankName(s){
  let t = String(s || '').replace(/\b[A-Z]{6}[A-Z0-9]{2,5}\b/g, m => /\d/.test(m) ? ' ' : m)   // BIC (z. B. RZOOAT2L)
    .replace(/,\s*[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?\s*$/, ' ');   // BIC ohne Ziffer am Ende nach Komma
  const m = t.match(/^(.*?)\bDauerauftrag\b(?:\s+(?:vom|von|an)\b)?(.*)$/i);
  if (m) { const purpose = m[2].replace(/[\s,;:.-]+$/, '').replace(/^[\s,;:.-]+/, '').trim(); t = 'Dauerauftrag ' + (purpose || m[1].trim()); }
  return t.replace(/\s+([,;])/g, '$1').replace(/\s+/g, ' ').replace(/[\s,;:-]+$/, '').trim();
}

export function parseBank(lines, fileName){
  const text = lines.join('\n');
  try {
    /* Raiffeisen-Buchungsbeleg zuerst: im Buchungstext kann eine andere Bank stehen (z. B. Lastschrift von Trade Republic) */
    if (/^Bank \| Raiffeisen/im.test(text) && /^Buchungsdatum \|/m.test(text)) return raiffeisen(lines, fileName);
    if (/Revolut Bank UAB/i.test(text)) return /Karteneinzahlungsbeleg|Card (deposit|top-?up) receipt/i.test(text) || /card-deposit-receipt/i.test(fileName || '') ? revolutTopup(lines) : /Überweisungsbestätigung/.test(text) ? revolutTransfer(lines) : revolut(lines);
    if (/TRADE REPUBLIC/i.test(text)) return /ÜBERWEISUNGSBESTÄTIGUNG/.test(text) ? trTransfer(lines, text, fileName) : /^ABRECHNUNG ZINSEN/m.test(text) ? trInterest(lines, text, fileName) : tradeRepublic(lines, text, fileName);
    if (/Raiffeisen/i.test(text) && /Buchungstext/.test(text)) return raiffeisen(lines, fileName);
    if (/Swissquote Bank AG/i.test(text) && /\bYuh\b/i.test(text)) return yuh(lines, text);
  } catch (e) { return {ok:false, error:'Lesefehler: ' + (e && e.message || e)}; }
  return {ok:false, error:'Bank oder Format nicht erkannt'};
}

/* Yuh (Swissquote): Transaktionsbeleg je Buchung. Gutschrift/Belastung, Betrag in der Zeile „Total | EUR | 500.00“ */
function yuh(lines, text){
  const num = s => amountOf(String(s || '').replace(/['’]/g, ''));
  const tot = lines.find(l => /^Total \| [A-Z]{3} \| /.test(l)), item = lines.find(l => /^(?!Total \|).+ \| [A-Z]{3} \| -?[\d'’.,]+$/.test(l)) || '';
  const src = (tot || item).split(' | '), cur = src[1], amt = num(src[2]);
  const date = dmy(val(lines, 'Valutadatum') || val(lines, 'Buchungsdatum') || '') || dmy((lines.find(l => /^[^|]+, \d{2}\.\d{2}\.\d{4}$/.test(l)) || ''));
  if (!date || amt == null) return {ok:false, error:'Yuh: Datum oder Betrag fehlt'};
  const credit = /gutgeschrieben|Gutschrift/i.test(text) && !/belastet|Belastung/i.test(text);
  const descr = item.split(' | ')[0] || '';
  const ref = (text.match(/Unsere Referenz:\s*([\w-]+)/) || [])[1];
  /* Gegenpartei: Block „Im Auftrag von“ (Gutschrift) bzw. „Zugunsten von“/„Begünstigter“ (Belastung) */
  const bi = after(lines, /^(Im Auftrag von|Zugunsten von|Begünstigter|Empfänger|Auftraggeber)\b/), block = bi >= 0 ? lines.slice(bi + 1, bi + 7) : [];
  const name = (block[0] || '').split(' | ')[0].trim(), cIban = block.map(ibanIn).find(Boolean) || '';
  const own = val(lines, 'IBAN:'), card = /Karte|Kartenzahlung|Debit/i.test(descr);
  return {ok:true, bank:'yuh', bankName:'Yuh', id:'yuh-' + (ref || hash(date + amt + descr + name)), date, amount:Math.abs(amt), cur:cur || 'EUR', type:credit ? 'income' : 'expense',
    merchant:card ? descr : name || descr, merchantRaw:name || descr, reference:descr, cardLast4:'', cardCode:'', ibanLast4:own ? ibanIn(own.replace(/\s/g, '')) : '',
    pending:false, kind:card ? 'card' : 'transfer', counterpartyIbanLast4:cIban};
}
function revolut(lines){
  /* zwei Varianten: vorgemerkt („Startdatum | … | Geldausgang“) und gebucht („Datum | … | Geldausgang | Geldeingang | Kontostand“) */
  const hi = lines.findIndex(l => /^(Start)?[Dd]atum \||^(Start )?[Dd]ate \|/.test(l));   // Deutsch oder Englisch (App-Sprache)
  if (hi < 0) return {ok:false, error:'Revolut: Tabelle nicht gefunden'};
  const header = lines[hi], row = lines[hi + 1] || '', bal = /(Kontostand|Balance)\s*$/.test(header);
  const parts = row.split(' | ');
  if (bal && parts.length < 4) return {ok:false, error:'Revolut: Betrag oder Kontostand fehlt'};
  const cut = bal ? 2 : 1;
  const date = anyDate(parts[0]), amt = amountOf(parts[parts.length - cut]);
  if (!date || amt == null) return {ok:false, error:'Revolut: Datum oder Betrag fehlt'};
  const rest = lines.slice(hi + 2, hi + 8);
  const to = rest.find(l => /^(An|To):/.test(l)), from = rest.find(l => /^(Von|From):/.test(l));
  const card = rest.find(l => /^(Karte|Card):/.test(l)), auth = rest.find(l => /^(Autorisierungscode|Authori[sz]ation code):/.test(l));
  const IN = /Geldeingang|Money in/i, OUT = /Geldausgang|Money out/i;
  const income = IN.test(header) && !OUT.test(header) || (!!from && !to) || amt < 0 && IN.test(header);
  /* ohne Autorisierungscode: Kontostand macht gleiche Beträge am selben Tag unterscheidbar */
  const id = auth ? auth.split(':')[1].trim() : hash(date + amt + (bal ? row : parts[1]));
  return {ok:true, bank:'revolut', bankName:'Revolut', id:id + '-' + date, date, amount:Math.abs(amt), type:income ? 'income' : 'expense',
    refund:income && !!card, merchant:(parts.slice(1, -cut).join(' ') || '').trim(), merchantRaw:(to || from || '').replace(/^(An|Von|To|From):\s*/, '').trim(),
    cardLast4:card ? last4(card.split(':')[1]) : '', cardCode:'', ibanLast4:ibanLast4(lines), pending:false, kind:'card'};
}

function tradeRepublic(lines, text, fileName){
  const date = dmy(val(lines, 'Transaktion eingeleitet')), amt = amountOf(val(lines, 'Betrag'));
  if (!date || amt == null) return {ok:false, error:'Trade Republic: Datum oder Betrag fehlt'};
  const merchant = (val(lines, 'Name des Händlers') || '').trim();
  const orig = val(lines, 'Ursprünglicher Betrag');
  const mk = text.match(/Aufschlag auf den EZB-Satz:\s*([+\-]?[\d,]+)\s*%/);
  const fx = orig && !/EUR\s*$/.test(orig) ? {original:orig, markup:mk ? mk[1].replace(',', '.') : null} : null;
  const um = String(fileName || '').match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  const income = /Erstattung|Gutschrift|Rückerstattung/i.test(text) || amt < 0 && false;
  return {ok:true, bank:'tr', bankName:'Trade Republic', id:um ? um[1] : hash(date + amt + merchant + val(lines, 'Kartennummer')), date, amount:Math.abs(amt), type:income ? 'income' : 'expense',
    merchant, merchantRaw:merchant, cardLast4:last4(val(lines, 'Kartennummer')), cardCode:'', ibanLast4:ibanLast4(lines),
    pending:/noch nicht abgeschlossen/i.test(text), fx, kind:'card'};
}

function raiffeisen(lines, fileName){
  const hi = lines.findIndex(l => /^Buchungsdatum \|/.test(l));
  if (hi < 0) return {ok:false, error:'Raiffeisen: Tabelle nicht gefunden'};
  const row = lines[hi + 1] || '', parts = row.split(' | ');
  const date = dmy(parts[0]), amt = amountOf(parts[parts.length - 1]);
  if (!date || amt == null) return {ok:false, error:'Raiffeisen: Datum oder Betrag fehlt'};
  const cont = [];
  for (let i = hi + 2; i < lines.length && !/angemeldet als/.test(lines[i]) && cont.length < 4; i++) cont.push(lines[i]);
  const cpIban = cont.map(ibanIn).find(Boolean) || '';
  const raw = [(parts[1] || '').trim()].concat(cont.filter(l => !IBAN_RE.test(l))).join(' ').trim();
  const timePart = parts.find(p => /^\d{2}\.\d{2}\.\s+\d{2}:\d{2}$/.test(p));
  const code = (raw.match(/\b([DKB]\d)\b/) || [])[1] || '';
  const income = lines.some(l => l === 'Geldeingang') || (amt > 0 && !lines.some(l => l === 'Geldausgang'));
  const isTransfer = !!cpIban || /Online Banking|Überweisung|Dauerauftrag|SEPA|Gutschrift/i.test(raw);
  const cleaned = raw.replace(/[0-9a-f]{8}-\s*[0-9a-f]{4}-\s*[0-9a-f]{4}-\s*[0-9a-f]{4}-\s*[0-9a-f]{12}/gi, ' ')   // Zahlungs-ID (UUID, auch über zwei Zeilen)
    .replace(/\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{10,}\b/g, ' ')   // Mandats- oder Zahlungsreferenz
    .replace(/Online Banking vom [\d.]+ um/gi, ' ').replace(/\b[DKB]\d\b/g, ' ').replace(/\b(POS|AT|ATM|BANKOMAT|KARTE|K\d)\b/g, ' ').replace(/\b\d[\d./:-]*\b/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(.{3,}?) \1\b/i, '$1');   // „Trade Republic Trade Republic“ → einmal
  const nice = tidyBankName(cleaned);
  const bm = String(fileName || '').match(/Buchung_(\d+)/);
  return {ok:true, bank:'rb', bankName:'Raiffeisen', id:bm ? bm[1] : hash(date + amt + raw), date, amount:Math.abs(amt), type:income ? 'income' : 'expense',
    merchant:nice ? (nice === nice.toUpperCase() ? titleCase(nice) : nice) : raw, merchantRaw:raw, cardLast4:'', cardCode:isTransfer ? '' : code, ibanLast4:ibanLast4(lines), pending:false,
    time:timePart ? timePart.split(/\s+/)[1] : null, kind:isTransfer ? 'transfer' : 'card', counterpartyIbanLast4:cpIban, reference:isTransfer && nice ? nice : ''};
}

/* Monatliche Zinsabrechnung: gebucht wird die Gutschrift nach Steuern, Brutto und KESt stehen in der Notiz */
function trInterest(lines, text, fileName){
  const hi = after(lines, /^IBAN \| BUCHUNGSDATUM \| GUTSCHRIFT/);
  if (hi < 0) return {ok:false, error:'Trade Republic: Zinsabrechnung nicht lesbar'};
  const parts = (lines[hi + 1] || '').split(' | '), date = dmy(parts[1]), amt = amountOf(parts[2]);
  if (!date || amt == null) return {ok:false, error:'Trade Republic: Datum oder Betrag fehlt'};
  const num = s => { const v = amountOf(s); return v == null ? null : Math.abs(v); };
  const gross = num(val(lines, 'Besteuerungsgrundlage')), tax = num(val(lines, 'Zinssteuer') || val(lines, 'Kapitalertragsteuer'));
  const rate = (text.match(/^([\d,]+)\s*%/m) || [])[1], per = (text.match(/zum \d{2}\.(\d{2})\.(\d{4})/) || []);
  const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
  const note = ['Zinsen' + (per[1] ? ' ' + per[1] + '/' + per[2] : ''), rate ? rate + ' %' : '', gross != null ? 'brutto ' + eur(gross) : '', tax != null ? 'KESt ' + eur(tax) : ''].filter(Boolean).join(' · ');
  const um = String(fileName || '').match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return {ok:true, bank:'tr', bankName:'Trade Republic', id:um ? um[1] : hash('zinsen' + date + amt), date, amount:Math.abs(amt), type:'income',
    merchant:'Trade Republic Zinsen', merchantRaw:'Trade Republic Zinsen', note, cardLast4:'', cardCode:'', ibanLast4:ibanIn(parts[0] || '') || ibanLast4(lines), pending:false, kind:'interest'};
}
function trTransfer(lines, text, fileName){
  const hi = after(lines, /^BETRAG \| STATUS/);
  if (hi < 0) return {ok:false, error:'Trade Republic: Überweisung nicht lesbar'};
  /* Spalten kommen je nach PDF getrennt („€ 5,00 | Ausgeführt | …“) oder zusammengeklebt („€ 600,00 Ausgeführt 10.11.2026 | …“) */
  const row = (lines[hi + 1] || '').replace(/\s*\|\s*/g, ' ');
  const am = row.match(/[-−]?\s*€\s*[-−]?[\d.]*\d,\d{2}|[-−]?[\d.]*\d,\d{2}\s*€/);
  const amt = amountOf(am ? am[0] : ''), date = dmy(row);
  if (!date || amt == null) return {ok:false, error:'Trade Republic: Datum oder Betrag fehlt'};
  const ref = (row.match(/(?:Überweisung|Echtzeitüberweisung|SEPA[\w-]*)\s+(.+)$/i) || [])[1] || '';
  const incoming = /ANGABEN ZUM SENDER/.test(text);
  const ci = after(lines, /^NAME \| IBAN/);
  const cp = ci >= 0 ? (lines[ci + 1] || '').split(' | ') : [];
  const um = String(fileName || '').match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return {ok:true, bank:'tr', bankName:'Trade Republic', id:um ? um[1] : hash(date + amt + cp.join()), date, amount:Math.abs(amt), type:incoming ? 'income' : 'expense',
    merchant:(cp[0] || '').trim(), merchantRaw:(cp[0] || '').trim(), reference:ref.trim(), cardLast4:'', cardCode:'', ibanLast4:ibanLast4(lines),
    pending:!/Ausgeführt/i.test(row), kind:'transfer', counterpartyIbanLast4:ibanIn(cp[1] || '')};
}
/* Aufladung des Revolut-Kontos mit einer fremden Karte (z. B. Raiffeisen-Kreditkarte): Geld kommt bei Revolut an, Gegenseite ist die Karte */
/* Englische Monatsnamen (App-Sprache Englisch): „17 Dec 2026“ oder „Dec 17, 2026“ */
const MON_EN = {jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, oct:10, nov:11, dec:12};
const anyDate = s => { const d = dmy(s); if (d) return d; const t = String(s || '');
  let m = t.match(/\b(\d{1,2})\.? ([A-Za-z]{3})[a-z]*\.? (\d{4})/), mo;
  if (m && (mo = MON_EN[m[2].toLowerCase()])) return m[3] + '-' + String(mo).padStart(2, '0') + '-' + m[1].padStart(2, '0');
  m = t.match(/\b([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/);
  if (m && (mo = MON_EN[m[1].toLowerCase()])) return m[3] + '-' + String(mo).padStart(2, '0') + '-' + m[2].padStart(2, '0');
  return null; };
/* Feld nach einer von mehreren Beschriftungen (Deutsch oder Englisch), Groß/klein egal */
const valAny = (lines, labels) => { for (const lb of labels) { const l = lines.find(x => x.toLowerCase().startsWith(lb.toLowerCase() + ' |')); if (l) return l.slice(lb.length + 2).trim(); } return null; };
/* Kartenaufladung (Revolut „Karteneinzahlungsbeleg“ bzw. „Card deposit receipt“) → Umbuchung von der eigenen Karte */
function revolutTopup(lines){
  const amtS = valAny(lines, ['Betrag', 'Amount', 'Total amount']) || (lines.find(l => /€\s?\d/.test(l)) || '').replace(/^[^€]*/, '').split(' | ')[0];
  const dateS = valAny(lines, ['Transaktionsdatum', 'Transaction date', 'Date', 'Datum']) || lines.find(l => anyDate(l)) || '';
  const amt = amountOf(amtS), date = anyDate(dateS);
  if (!date || amt == null) return {ok:false, error:'Revolut: Aufladung nicht lesbar'};
  const tm = dateS.match(/(\d{1,2}:\d{2})/), cardNo = valAny(lines, ['Kartennummer', 'Card number', 'Card']);
  const id = valAny(lines, ['ID für Nachverfolgung/System', 'Abfragereferenz', 'Tracking/System ID', 'Tracking ID', 'System ID', 'Transaction ID', 'Reference']) || hash(date + amt + cardNo);
  const issuer = (valAny(lines, ['Name der Empfängerbank', 'Recipient bank name', 'Recipient bank', 'Issuing bank', 'Bank name', 'Card issuer']) || '').replace(/\b(AG|INTERNATIONAL|BANK)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return {ok:true, bank:'revolut', bankName:'Revolut', id:'topup-' + id, date, amount:Math.abs(amt), type:'income',
    merchant:'Aufladung' + (issuer ? ' von ' + titleCase(issuer) : ''), merchantRaw:'Karteneinzahlung', cardLast4:'', cardCode:'', ibanLast4:'',
    pending:!/ABGESCHLOSSEN|COMPLETED|COMPLETE/i.test(valAny(lines, ['Status', 'State']) || 'COMPLETED'), time:tm ? tm[1] : null, kind:'transfer', counterpartyCardLast4:last4(cardNo), topup:true};
}
function revolutTransfer(lines){
  const amt = amountOf(val(lines, 'Betrag')), date = dmy(val(lines, 'Veranlassungsdatum') || val(lines, 'Wertstellungsdatum') || '');
  if (!date || amt == null) return {ok:false, error:'Revolut: Überweisung nicht lesbar'};
  const si = after(lines, /^(Empfängerdaten|Absenderdaten|Senderdaten|Auftraggeber)/);
  const incoming = si >= 0 && !/^Empfängerdaten/.test(lines[si]);
  const sec = si >= 0 ? lines.slice(si + 1, si + 6) : [];
  const name = (sec.find(l => l.startsWith('Name |')) || '').slice(7).trim();
  const acct = sec.find(l => /^(Kontonummer|IBAN) \|/.test(l)) || '';
  const id = val(lines, 'Transaktions-ID') || hash(date + amt + name);
  return {ok:true, bank:'revolut', bankName:'Revolut', id, date, amount:Math.abs(amt), type:incoming ? 'income' : 'expense',
    merchant:name, merchantRaw:name, reference:val(lines, 'Verwendungszweck') || '', cardLast4:'', cardCode:'', ibanLast4:ibanLast4(lines),
    pending:!/Abgeschlossen/i.test(val(lines, 'Status') || 'Abgeschlossen'), kind:'transfer', counterpartyIbanLast4:ibanIn(acct)};
}

/* ---------- Yuh: Aktivitäten-Export als CSV (Semikolon, Datum TT/MM/JJJJ). Eine Datei = viele Buchungen, ohne Buchungsnummer ----------
   Kennung je Zeile aus Datum, Art, Beträgen und Namen; gleiche Zeilen am selben Tag werden durchnummeriert. So erkennt ein späterer
   Export, der sich mit dem letzten überschneidet, die schon importierten Zeilen wieder. Bonus-Punkte und Wertpapiere sind kein Geld: übersprungen. */
function csvRows(text){
  const out = []; let row = [], f = '', q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ';') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x.trim())) out.push(row); row = []; } else f += c;
  }
  row.push(f); if (row.some(x => x.trim())) out.push(row);
  return out;
}
export function isYuhCsv(text){ return /^\uFEFF?"?DATE"?;"?ACTIVITY TYPE"?;"?ACTIVITY NAME"?;"?DEBIT"?/i.test(String(text || '')); }
export function parseYuhCsv(text){
  const rows = csvRows(text); if (!rows.length) return {ok:false, error:'Datei leer'};
  const head = rows[0].map(h => h.trim().toUpperCase()), ix = n => head.indexOf(n);
  const need = ['DATE', 'ACTIVITY TYPE', 'DEBIT', 'DEBIT CURRENCY', 'CREDIT', 'CREDIT CURRENCY'];
  if (need.some(n => ix(n) < 0)) return {ok:false, error:'Yuh-CSV: Spalten fehlen'};
  const g = (r, n) => { const i = ix(n); return i < 0 ? '' : String(r[i] || '').replace(/^"+|"+$/g, '').replace(/\s+/g, ' ').trim(); };
  const num = s => { const t = String(s || '').replace(/['’\s]/g, ''); if (!t) return null; const v = Math.round(Math.abs(parseFloat(t)) * 100); return isFinite(v) ? v : null; };
  const out = [], seen = {}; let skipped = 0;
  for (const r of rows.slice(1)) {
    const dm = g(r, 'DATE').match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
    const type = g(r, 'ACTIVITY TYPE').toUpperCase(), name = g(r, 'ACTIVITY NAME');
    const deb = num(g(r, 'DEBIT')), dCur = g(r, 'DEBIT CURRENCY').toUpperCase(), cre = num(g(r, 'CREDIT')), cCur = g(r, 'CREDIT CURRENCY').toUpperCase();
    const hasD = deb != null && deb > 0 && /^[A-Z]{3}$/.test(dCur), hasC = cre != null && cre > 0 && /^[A-Z]{3}$/.test(cCur);
    if (!dm || (!hasD && !hasC) || g(r, 'ASSET') || g(r, 'BUY/SELL')) { skipped++; continue; }
    const date = dm[3] + '-' + dm[2].padStart(2, '0') + '-' + dm[1].padStart(2, '0');
    const card = (g(r, 'CARD NUMBER').match(/(\d{4})\s*$/) || [])[1] || '';
    const recip = g(r, 'RECIPIENT'), send = g(r, 'SENDER');
    const base = [date, type, hasD ? deb + dCur : '', hasC ? cre + cCur : '', name, g(r, 'LOCALITY')].join('|').toLowerCase();
    const n = seen[base] = (seen[base] || 0) + 1;
    const p = {ok:true, bank:'yuh', bankName:'Yuh', csv:true, id:'csv-' + hash(base) + '-' + n, date, pending:false, cardLast4:'', cardCode:'', ibanLast4:'', reference:name};
    if (hasD && hasC && dCur !== cCur) {   // Währungswechsel innerhalb von Yuh
      out.push(Object.assign(p, {kind:'fx', type:'transfer', amount:deb, cur:dCur, fromCur:dCur, fromAmt:deb, toCur:cCur, toAmt:cre, merchant:'Wechsel ' + dCur + ' → ' + cCur, merchantRaw:name}));
      continue;
    }
    const credit = !hasD, isCard = /^CARD_/.test(type), isPay = /^PAYMENT_/.test(type);
    const who = isPay ? (credit ? send : recip) || name.replace(/^Überweisung (von|an)\s+/i, '') : name || recip;
    out.push(Object.assign(p, {kind:isCard ? 'card' : isPay ? 'transfer' : 'other', type:credit ? 'income' : 'expense', amount:credit ? cre : deb, cur:credit ? cCur : dCur,
      merchant:who, merchantRaw:who, cardLast4:isCard ? card : '', refund:isCard && credit,
      counterpartyIbanLast4:isPay && who ? 'N:' + hash(who.toLowerCase().replace(/\s+/g, ' ')) : '', counterpartyByName:isPay && !!who}));
  }
  return {ok:true, rows:out, skipped};
}
