'use strict';
/* =================================================================
   Tresor: verschlüsselt alle Finanzdaten auf dem Gerät.
   Ein zufälliger 256-Bit-Hauptschlüssel (AES-GCM) sichert jeden Datensatz.
   Er liegt nur verpackt vor: einmal für Face ID (Passkey mit PRF), einmal für den Notfall-Code.
   Offen existiert er nur im Arbeitsspeicher dieser Seite und lässt sich nicht auslesen.
   ================================================================= */
/* Beträge im Freitext richtig lesen: „1.500 Miete“ sind tausendfünfhundert, und bei „Lidl 3x Milch 4,50“ zählt die Zahl mit Komma oder Euro */
function mikeNum(text){
  let t = String(text || '').replace(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+)(?![\d.])/g, m => m.replace(/\./g, ''));
  const m = t.match(/(?<![\d.,])(?:€\s*\d{1,6}(?:,\d{1,2})?|\d{1,6}(?:[.,]\d{1,2})?\s*(?:€|euro?\b))/i) || t.match(/(?<![\d.,])\d{1,6},\d{1,2}(?![\d.])/);
  if (m && /\d/.test(t.slice(0, m.index))) t = m[0] + ' ' + t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length);
  return t;
}
const Vault = (() => {
  const DB = 'mike-tresor', te = new TextEncoder(), td = new TextDecoder(), sub = crypto.subtle;
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  let token = '', db = null, key = null, meta = null, chain = Promise.resolve(), hiddenAt = 0;

  /* ---------- Speicher ---------- */
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 3);
    r.onupgradeneeded = ev => { const d = r.result; if (ev.oldVersion < 2) d.createObjectStore('inbox', {keyPath:'id'}); if (ev.oldVersion < 3) d.createObjectStore('sync'); if (ev.oldVersion >= 1) return; d.createObjectStore('meta'); d.createObjectStore('kv'); d.createObjectStore('entries', {keyPath:'id'}); d.createObjectStore('blobs'); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); }; r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blockiert'));
  });
  const raw = (names, mode, fn) => new Promise((res, rej) => {
    const t = db.transaction(names, mode), out = fn(n => t.objectStore(n));
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
  const readMeta = () => raw(['meta'], 'readonly', s => s('meta').get('vault'));
  async function writeMeta(m){ m = Object.assign({}, m, {t:Math.max(Date.now(), ((meta || {}).t || 0) + 1)}); delete m.mac; if (key) m.mac = await sign(m); await saveMeta(m); Sync.kick(); }
  /* Siegel über Code und Briefkasten: Vom Pi wird nur übernommen, was mit dem Hauptschlüssel dieses Tresors gesiegelt ist. Ein kaputter oder vertauschter Stand kann dich so nie aussperren. */
  const macText = m => te.encode('mike/1/siegel/' + JSON.stringify(enc64({v:m.v, t:m.t, code:m.code && {salt:m.code.salt, iter:m.code.iter, iv:m.code.iv, ct:m.code.ct}, box:m.box && {pub:m.box.pub, iv:m.box.iv, ct:m.box.ct}})));
  async function sign(m){ const iv = rnd(12); return {iv, ct:await sub.encrypt({name:'AES-GCM', iv, additionalData:macText(m)}, need(), new Uint8Array(0))}; }
  const sealed = m => m && m.mac && m.code ? sub.decrypt({name:'AES-GCM', iv:m.mac.iv, additionalData:macText(m)}, need(), m.mac.ct).then(() => true, () => false) : Promise.resolve(false);
  const saveMeta = m => raw(['meta'], 'readwrite', s => { s('meta').put(m, 'vault'); }).then(() => { meta = m; });

  /* ---------- Datensätze ---------- */
  const aad = (store, id) => te.encode('mike/1/' + store + '/' + id);   // bindet jeden Datensatz an seinen Platz: Vertauschen fällt auf
  const isBlob = v => typeof Blob !== 'undefined' && v instanceof Blob;
  async function pack(v){                                              // Form: 4 Byte Länge | Kopf (JSON) | Inhalt
    const blob = isBlob(v.blob), head = te.encode(JSON.stringify(Object.assign({m:v.m || Date.now()}, v.gone ? {x:1} : {}, blob ? {b:1, t:v.blob.type} : {}))), body = v.gone ? new Uint8Array(0) : blob ? new Uint8Array(await v.blob.arrayBuffer()) : v.json;
    const u = new Uint8Array(4 + head.length + body.length); new DataView(u.buffer).setUint32(0, head.length); u.set(head, 4); u.set(body, 4 + head.length); return u;
  }
  function unpack(buf){
    const u = new Uint8Array(buf), n = new DataView(u.buffer).getUint32(0), head = JSON.parse(td.decode(u.subarray(4, 4 + n))), body = u.subarray(4 + n);
    return head.b ? new Blob([body], {type:head.t}) : JSON.parse(td.decode(body));
  }
  async function seal(store, id, v){ const iv = rnd(12); return {iv, ct:await sub.encrypt({name:'AES-GCM', iv, additionalData:aad(store, id)}, need(), await pack(v))}; }
  async function open1(store, id, r){ return r === undefined ? undefined : unpack(await sub.decrypt({name:'AES-GCM', iv:r.iv, additionalData:aad(store, id)}, need(), r.ct)); }
  /* Kopf eines Datensatzes: m = Zeitpunkt der Änderung, x = gelöscht. Wirft, wenn er nicht mit diesem Tresor verschlossen wurde. */
  async function peek(store, id, r){ const u = new Uint8Array(await sub.decrypt({name:'AES-GCM', iv:r.iv, additionalData:aad(store, id)}, need(), r.ct)); return JSON.parse(td.decode(u.subarray(4, 4 + new DataView(u.buffer).getUint32(0)))); }
  function need(){ if (!key) throw new Error('Tresor ist gesperrt'); return key; }

  /* Ersatz für den direkten Datenbankzugriff, gleiche Aufrufe wie bisher.
     Schreiben: Werte sofort festhalten, verschlüsseln, dann alles in EINER Transaktion. Strikt der Reihe nach, sonst könnte ein alter Stand einen neuen überholen. */
  function tx(store, mode, fn){
    const list = Array.isArray(store), names = list ? store : [store];
    if (mode === 'readwrite') {
      const ops = [];
      const px = n => ({
        put(v, k){ const id = n === 'entries' ? v.id : k; if (id === undefined) throw new Error('Schlüssel fehlt'); ops.push({n, id, v:isBlob(v) ? {blob:v} : {json:te.encode(JSON.stringify(v === undefined ? null : v))}}); },
        delete(k){ ops.push({n, id:k, del:true}); }, clear(){ ops.push({n, clear:true}); }
      });
      fn(list ? names.map(px) : px(names[0]));
      const job = chain.then(async () => {
        const enc = await Promise.all(ops.map(o => o.v ? seal(o.n, o.id, o.v) : null));
        await raw(names.concat('sync'), 'readwrite', s => {              // Änderung und Vormerkung für den Pi gemeinsam: es geht nie eine davon verloren
          const mark = (n, id) => s('sync').put(stamp(), n + '/' + id);
          ops.forEach((o, i) => { const st = s(o.n);
            if (o.clear) { st.getAllKeys().onsuccess = ev => ev.target.result.forEach(id => mark(o.n, id)); st.clear(); return; }
            if (o.del) st.delete(o.id); else if (o.n === 'entries') st.put(Object.assign({id:o.id}, enc[i])); else st.put(enc[i], o.id);
            mark(o.n, o.id); });
        });
        Sync.kick();
      });
      chain = job.catch(() => {}); return job;
    }
    const q = [], px = n => ({get(k){ const o = {n, k}; q.push(o); return o; }, getAll(){ const o = {n, all:true}; q.push(o); return o; }});
    const out = fn(list ? names.map(px) : px(names[0]));
    return chain.then(async () => {
      if (!out || !q.includes(out)) return undefined;
      const r = await raw(names, 'readonly', s => out.all ? s(out.n).getAll() : s(out.n).get(out.k));
      if (!out.all) return open1(out.n, out.k, r);
      /* Ein einzelner beschädigter Datensatz darf nicht alles andere mitreißen */
      const l = await Promise.allSettled(r.map(x => open1(out.n, x.id, x))), good = l.filter(x => x.status === 'fulfilled').map(x => x.value), lost = l.length - good.length;
      if (lost) { if (!good.length) throw new Error('nichts lesbar'); setTimeout(() => toast(lost === 1 ? '1 Buchung ist beschädigt und fehlt in der Anzeige' : lost + ' Buchungen sind beschädigt und fehlen in der Anzeige'), 1500); }
      return good;
    });
  }

  /* ---------- Hauptschlüssel verpacken ---------- */
  const wrapAad = type => te.encode('mike/1/schluessel/' + type);
  async function wrap(dek, kek, type){ const iv = rnd(12); return {iv, ct:await sub.encrypt({name:'AES-GCM', iv, additionalData:wrapAad(type)}, kek, dek)}; }
  const unwrap = async (w, kek, type) => new Uint8Array(await sub.decrypt({name:'AES-GCM', iv:w.iv, additionalData:wrapAad(type)}, kek, w.ct));
  /* Kurzer Wechsel zum Vorrat ohne neues Face ID. Der Hauptschlüssel wird dafür mit einem Einmal-Schlüssel verschlossen:
     das Paket liegt in der Sitzung (weg, sobald die App zu ist), der nicht auslesbare Einmal-Schlüssel in der Datenbank. Einzeln ist beides wertlos.
     Die Ablaufzeit ist mit versiegelt, und beim nächsten Öffnen wird beides sofort gelöscht. */
  const PAUSE = 'mt-pause', pauseAad = u => te.encode('mike/1/pause/' + u), oneKey = () => sub.generateKey({name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
  let spare = null;
  async function pause(){
    const min = grace(); if (!key || !spare || !min) return;
    try {
      const dek = new Uint8Array(await sub.decrypt({name:'AES-GCM', iv:spare.iv}, spare.k, spare.ct)), k = await oneKey(), iv = rnd(12), u = Date.now() + min * 60000;
      const ct = await sub.encrypt({name:'AES-GCM', iv, additionalData:pauseAad(u)}, k, dek); dek.fill(0);
      await raw(['meta'], 'readwrite', s => { s('meta').put(k, 'pause'); }); sessionStorage.setItem(PAUSE, JSON.stringify({u, iv:b64(iv), ct:b64(ct)}));
    } catch (_) { await dropPause(); }
  }
  async function dropPause(){ try { sessionStorage.removeItem(PAUSE); } catch (_) {} try { await raw(['meta'], 'readwrite', s => { s('meta').delete('pause'); }); } catch (_) {} }
  async function resume(){
    let t = null, k = null; try { t = JSON.parse(sessionStorage.getItem(PAUSE)); k = await raw(['meta'], 'readonly', s => s('meta').get('pause')); } catch (_) {}
    if (t || k) await dropPause(); const left = t ? t.u - Date.now() : 0;
    if (!t || !k || !(left > 0 && left <= grace() * 60000)) return null;
    try { return new Uint8Array(await sub.decrypt({name:'AES-GCM', iv:un64(t.iv), additionalData:pauseAad(t.u)}, k, un64(t.ct))); } catch (_) { return null; }
  }
  async function arm(dek){
    { const k = await oneKey(), iv = rnd(12); spare = {k, iv, ct:await sub.encrypt({name:'AES-GCM', iv}, k, dek)}; }
    token = b64(await sub.deriveBits({name:'HKDF', hash:'SHA-256', salt:new Uint8Array(32), info:te.encode('mike/1/pi-zugang')}, await sub.importKey('raw', dek, 'HKDF', false, ['deriveBits']), 256));
    key = await sub.importKey('raw', dek, 'AES-GCM', false, ['encrypt', 'decrypt']); dek.fill(0); }

  /* Notfall-Code: 20 Zeichen ohne Verwechslungsgefahr = 100 Bit Zufall */
  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const newCode = () => Array.from(rnd(20), b => ABC[b & 31]).join('');
  const showCode = c => c.match(/.{5}/g).join('-');
  const readCode = s => String(s).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  async function codeKek(code, salt, iter){ return sub.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:iter}, await sub.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveKey']), {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']); }
  async function wrapCode(dek, code){ const salt = rnd(16), iter = 600000; return Object.assign({salt, iter}, await wrap(dek, await codeKek(code, salt, iter), 'code')); }
  const dekFromCode = async (w, input) => unwrap(w, await codeKek(readCode(input), w.salt, w.iter), 'code');

  /* Face ID: Der Passkey liefert ein Geheimnis, das nur nach erfolgreicher Prüfung entsteht */
  const faceKek = async secret => sub.deriveKey({name:'HKDF', hash:'SHA-256', salt:new Uint8Array(32), info:te.encode('mike/1/face')}, await sub.importKey('raw', secret, 'HKDF', false, ['deriveKey']), {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
  let asking = null;                                                   // immer nur eine Abfrage: eine neue bricht die alte ab
  const stopFace = () => { if (asking) { asking.abort(); asking = null; } };
  async function askFace(id, salt){
    stopFace(); const ac = asking = new AbortController();
    const c = await navigator.credentials.get({signal:ac.signal, publicKey:{challenge:rnd(32), allowCredentials:[{type:'public-key', id, transports:['internal']}], userVerification:'required', timeout:60000, extensions:{prf:{eval:{first:salt}}}}});
    const r = c && c.getClientExtensionResults().prf; if (!r || !r.results || !r.results.first) throw Object.assign(new Error('prf'), {name:'NoPrf'});
    return new Uint8Array(r.results.first);
  }
  async function newFace(){
    if (!window.PublicKeyCredential) throw Object.assign(new Error('webauthn'), {name:'NoPrf'});
    const salt = rnd(32);
    const c = await navigator.credentials.create({publicKey:{challenge:rnd(32), rp:{name:'Mike'}, user:{id:rnd(16), name:'Mike Finanzen', displayName:'Mike Finanzen'}, pubKeyCredParams:[{type:'public-key', alg:-7}, {type:'public-key', alg:-257}],
      authenticatorSelection:{authenticatorAttachment:'platform', residentKey:'required', requireResidentKey:true, userVerification:'required'}, attestation:'none', timeout:120000, extensions:{prf:{eval:{first:salt}}}}});
    const id = new Uint8Array(c.rawId), r = c.getClientExtensionResults().prf;
    if (r && r.enabled === false) throw Object.assign(new Error('prf'), {name:'NoPrf'});
    return {id, salt, secret:r && r.results && r.results.first ? new Uint8Array(r.results.first) : await confirmFace(id, salt)};
  }
  /* Manche Geräte geben das Geheimnis erst bei der zweiten Prüfung heraus, und die braucht einen eigenen Tipp */
  function confirmFace(id, salt){
    return new Promise((res, rej) => {
      screen(owl('happy') + '<h1>Fast fertig</h1><p>Bitte noch einmal mit Face ID bestätigen.</p><button type="button" class="btn primary" id="v-conf">Bestätigen</button>');
      $v('#v-conf').onclick = async ev => { const b = ev.currentTarget; busy(b, true); say(''); try { res(await askFace(id, salt)); } catch (e) { if (e.name === 'NoPrf') return rej(e); say(why(e)); busy(b, false); } };
    });
  }
  const wrapFace = async (dek, f) => Object.assign({id:f.id, salt:f.salt}, await wrap(dek, await faceKek(f.secret), 'face'));
  const dekFromFace = async w => unwrap(w, await faceKek(await askFace(w.id, w.salt)), 'face');

  /* ---------- Speicher auf dem Pi ----------
     Der Pi bekommt nur fertig verschlüsselte Datensätze. Dieses Handy bleibt immer voll benutzbar, auch ohne Pi:
     Jede Änderung wird vorgemerkt und nachgeliefert. Das Zugangswort entsteht erst beim Öffnen des Tresors. */
  const b64 = v => { const u = v instanceof Uint8Array ? v : new Uint8Array(v); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
  const un64 = t => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const enc64 = v => v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? {$b:b64(v)} : Array.isArray(v) ? v.map(enc64) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc64(x)])) : v;
  const dec64 = v => v && typeof v === 'object' ? (typeof v.$b === 'string' ? un64(v.$b) : Array.isArray(v) ? v.map(dec64) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dec64(x)]))) : v;
  const splitKey = k => { const i = k.indexOf('/'); return [k.slice(0, i), k.slice(i + 1)]; };
  const stamp = () => Date.now().toString(36) + '-' + newItemId();                    // Vormerkung: Zeitpunkt und Zufall
  const STORES = ['kv', 'entries', 'blobs'];
  const Sync = {
    broken:0,
    state:'aus', at:0, _t:null, _run:null, _again:false,
    async call(method, path, body, ms){
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms || 60000);
      try {
        const r = await fetch('../tresor/' + path, {method, cache:'no-store', signal:ac.signal, headers:Object.assign({}, token ? {Authorization:'Bearer ' + token} : {}, body ? {'Content-Type':'application/json'} : {}), body:body ? JSON.stringify(body) : undefined});
        const j = /json/.test(r.headers.get('content-type') || '') ? await r.json() : null; if (!j) throw Object.assign(new Error('fehlt'), {status:r.status, gone:true});
        if (!r.ok) throw Object.assign(new Error(j.error || 'Fehler'), {status:r.status, body:j}); return j;
      } finally { clearTimeout(t); }
    },
    async hallo(ms){ try { const h = await this.call('GET', 'hallo', null, ms || 3000); return h && h.ok ? h : null; } catch (_) { return null; } },
    info(){ return raw(['meta'], 'readonly', s => s('meta').get('sync')); },
    save(o){ return raw(['meta'], 'readwrite', s => { s('meta').put(o, 'sync'); }); },
    pending(){ return raw(['sync'], 'readonly', s => s('sync').count()); },
    markAll(){ return raw(['kv', 'entries', 'blobs', 'sync'], 'readwrite', s => { for (const n of ['kv', 'entries', 'blobs']) s(n).getAllKeys().onsuccess = ev => ev.target.result.forEach(id => s('sync').put(stamp(), n + '/' + id)); }); },
    /* Übernimmt, was der Pi Neues hat. Hier noch nicht gelieferte Änderungen gewinnen. Abbruch mittendrin ist unschädlich, es geht an derselben Stelle weiter. */
    async pull(i, step, seen){
      let since = i.rev, after = i.after || '', n = 0;
      for (;;) {
        const c = await this.call('GET', 'changes?since=' + since + '&after=' + encodeURIComponent(after));
        if (c.epoch !== i.epoch) throw Object.assign(new Error('neu begonnen'), {again:true});
        /* Erst prüfen, dann übernehmen: Was sich nicht öffnen lässt oder älter ist als hier, ersetzt nie etwas Gutes. Stattdessen bekommt der Pi die Fassung von hier zurück. */
        const got = [], heal = [];
        for (const x of c.items) {
          const [st, id] = splitKey(String(x.k)); if (!STORES.includes(st) || !id) continue; if (seen) seen.add(x.k);
          const v = x.iv && x.ct ? {iv:un64(x.iv), ct:un64(x.ct).buffer} : null; if (!v) continue;                                   // Löschung ohne Siegel: nicht glauben
          const mine = await raw([st], 'readonly', s => s(st).get(id)); if (mine && b64(mine.iv) === x.iv) continue;
          let h; try { h = await peek(st, id, v); } catch (_) { this.broken++; if (mine) heal.push(x.k); continue; }
          if (!!x.del !== !!h.x) { this.broken++; continue; }
          if (mine) { let o = {}; try { o = await peek(st, id, mine); } catch (_) {} if ((o.m || 0) > (h.m || 0)) { heal.push(x.k); continue; } } else if (h.x) continue;
          got.push({k:x.k, st, id, v:h.x ? null : v});
        }
        if (heal.length) await raw(['sync'], 'readwrite', s => { for (const k of heal) { const q = s('sync').getKey(k); q.onsuccess = () => { if (q.result === undefined) s('sync').put(stamp(), k); }; } });
        await raw(['kv', 'entries', 'blobs', 'sync'], 'readwrite', s => { for (const g of got) { const q = s('sync').getKey(g.k); q.onsuccess = () => { if (q.result !== undefined) return; const o = s(g.st); if (!g.v) o.delete(g.id); else if (g.st === 'entries') o.put(Object.assign({id:g.id}, g.v)); else o.put(g.v, g.id); }; } });
        n += got.length; if (step) step(n);
        if (!c.more) { i.rev = c.rev; i.after = ''; await this.save(i); return n; }
        [since, after] = c.last; Object.assign(i, {rev:since, after}); if (!seen) await this.save(i);
      }
    },
    async push(i){
      for (;;) {
        const marks = await new Promise((res, rej) => { const t = db.transaction('sync'), st = t.objectStore('sync'), a = st.getAllKeys(null, 400), b = st.getAll(null, 400); t.oncomplete = () => res(a.result.map((k, x) => [k, b.result[x]])); t.onerror = () => rej(t.error); });
        if (!marks.length) return; const items = [], used = []; let size = 0;
        for (const [k, nonce] of marks) {
          const [n, id] = splitKey(k), r = await raw([n], 'readonly', s => s(n).get(id)); const it = r === undefined ? await (async () => { const z = await seal(n, id, {gone:true, m:parseInt(nonce, 36) || Date.now()}); return {k, del:1, iv:b64(z.iv), ct:b64(z.ct)}; })() : {k, iv:b64(r.iv), ct:b64(r.ct)};
          if (items.length && size + (it.ct || '').length > 8e6) break; items.push(it); used.push([k, nonce]); size += (it.ct || '').length;
        }
        let r; try { r = await this.call('POST', 'push', {base:i.rev, epoch:i.epoch, items}); }
        catch (e) { if (e.status !== 409) throw e; if (e.body.epoch !== i.epoch || e.body.rev < i.rev) throw Object.assign(new Error('neu begonnen'), {again:true}); const n = await this.pull(i); if (n) this.foreign = true; continue; }
        i.rev = r.rev; await this.save(i);
        await raw(['sync'], 'readwrite', s => { for (const [k, nonce] of used) { const q = s('sync').get(k); q.onsuccess = () => { if (q.result === nonce) s('sync').delete(k); }; } });   // inzwischen erneut geändert? Dann bleibt es vorgemerkt
      }
    },
    /* Der Pi hat einen älteren Stand als dieses Handy (altes Backup eingespielt): alles frisch hinlegen. Das Alte hebt er 30 Tage auf. */
    async restart(i){ const r = await this.call('POST', 'reset', {}); Object.assign(i, {rev:r.rev, epoch:r.epoch, after:''}); await this.markAll(); await this.save(i); },
    /* Erster Kontakt oder neu begonnener Bestand: beide Seiten zusammenführen. Im Zweifel bleibt etwas doppelt erhalten, nie verschwindet etwas. */
    async merge(i){
      const seen = new Set(), n = await this.pull(i, null, seen);
      await raw(['kv', 'entries', 'blobs', 'sync'], 'readwrite', s => { for (const st of ['kv', 'entries', 'blobs']) s(st).getAllKeys().onsuccess = ev => ev.target.result.forEach(id => { if (!seen.has(st + '/' + id)) s('sync').put(stamp(), st + '/' + id); }); });
      return n;
    },
    async once(){
      const h = await this.hallo(5000); if (!h) { this.state = 'weg'; return; }
      try {
        if (!(await sealed(meta))) await writeMeta(meta);
        let i = await this.info(), n = 0; const wire = () => ({meta:enc64(meta)}), had = h.vault;
        if (!had) { const r = await this.call('POST', 'claim', wire()); h.rev = 0; h.epoch = r.epoch; h.t = meta.t; }
        else await this.call('GET', 'changes?since=' + h.rev);                                       // lehnt ab, wenn dort ein fremder Tresor liegt
        if (!i || i.epoch !== h.epoch) { i = {rev:0, epoch:h.epoch}; n = await this.merge(i); }
        else if (h.rev < i.rev) await this.restart(i);
        else if (h.rev > i.rev || i.after) n = await this.pull(i);
        if (h.t > meta.t) { const m = dec64((await this.call('GET', 'meta')).meta); if (!(await sealed(m))) { this.state = 'kaputt'; return; } await saveMeta(Object.assign(m, {face:meta.face || m.face})); await ensureBox(); }
        else if (h.t < meta.t) await this.call('POST', 'meta', wire());
        if (n) this.foreign = true;
        await this.push(i); this.state = 'ok'; this.at = Date.now();
      } catch (e) { if (e.again) { this.state = 'ok'; this._again = true; return; } this.state = e.status === 403 || e.status === 409 ? 'fremd' : e.status === 507 ? 'voll' : e.gone || !e.status ? 'weg' : 'fehler'; }
    },
    run(){ if (!key) return Promise.resolve(); if (this._run) { this._again = true; return this._run; } let tries = 0; this._run = (async () => { do { this._again = false; await this.once(); } while (this._again && ++tries < 8); })().catch(() => { this.state = 'fehler'; }).then(() => { this._run = null; this.show(); }); return this._run; },
    kick(){ if (!key) return; clearTimeout(this._t); this._t = setTimeout(() => this.run(), 700); },
    text(n){ const z = this.at ? new Date(this.at).toLocaleTimeString('de-AT', {hour:'2-digit', minute:'2-digit'}) : '';
      return this.state === 'ok' ? (n ? n + ' Änderungen werden übertragen …' : '✓ Alles auch auf dem Pi, zuletzt ' + z + (this.broken ? '. ' + this.broken + (this.broken === 1 ? ' beschädigter Datensatz' : ' beschädigte Datensätze') + ' vom Pi abgewiesen, hier ist alles in Ordnung' : '')) : this.state === 'fremd' ? 'Auf dem Pi liegt ein anderer Tresor. Hier wird nichts überschrieben.' : this.state === 'voll' ? 'Der Pi hat keinen Platz mehr. Hier am Handy ist alles sicher.' : this.state === 'kaputt' ? 'Der Stand auf dem Pi ist beschädigt und wird nicht übernommen. Hier am Handy ist alles in Ordnung.' : this.state === 'fehler' ? 'Der Pi meldet einen Fehler. Hier am Handy ist alles sicher.' : this.state === 'aus' ? 'Wird geprüft …' : 'Der Pi ist gerade nicht erreichbar' + (n ? ', ' + n + (n === 1 ? ' Änderung wartet.' : ' Änderungen warten.') : '.') + ' Hier geht alles normal weiter.'; },
    async show(){ const e = document.getElementById('vp-pi'); if (e) e.textContent = this.text(await this.pending());
      const sh = document.getElementById('sheet'); if (this.foreign && S.ready && (!sh || sh.hidden)) { this.foreign = false; await refresh(); } }
  };
  /* Ein anderes Gerät hat etwas geändert: neu einlesen, sobald gerade nichts offen ist */
  async function refresh(){
    const [p, set, list] = await Promise.all([tx('kv', 'readonly', s => s.get('profile')), tx('kv', 'readonly', s => s.get('settings')), tx('entries', 'readonly', s => s.getAll())]);
    if (p) S.profile = normalizeProfile(p); Object.assign(SET, set || {}); S.canScan = !!SET.apiKey; S.entries = new Map(list.map(e => [e.id, e])); await twins(); render();
  }
  /* Zwei Geräte haben ohne Verbindung denselben Dauerauftrag gebucht: eine Buchung reicht. Beide Geräte wählen dieselbe. */
  async function twins(){
    const first = new Map(), out = [];
    for (const e of [...S.entries.values()].sort((a, b) => a.id < b.id ? -1 : 1)) { if (!/^rec:/.test(e.importKey || '')) continue; if (first.has(e.importKey)) out.push(e.id); else first.set(e.importKey, e.id); }
    if (!out.length) return; await tx('entries', 'readwrite', s => { out.forEach(id => s.delete(id)); }); out.forEach(id => S.entries.delete(id));
  }
  window.addEventListener('online', () => Sync.kick()); setInterval(() => { if (document.visibilityState !== 'visible') return; if (key) Sync.run(); else if (guestPub) flushGuest(); }, 30000);
  window.addEventListener('online', () => { if (guestPub) flushGuest(); });

  /* ---------- Briefkasten: einwerfen kann jeder, lesen nur der offene Tresor ----------
     Der öffentliche Schlüssel liegt offen da und kann nur verschließen. Der private steckt verschlüsselt im Tresor. */
  const EC = {name:'ECDH', namedCurve:'P-256'}; let boxPriv = null;
  async function ensureBox(){
    if (!meta.box) {
      const kp = await sub.generateKey(EC, true, ['deriveBits']), iv = rnd(12);
      const priv = new Uint8Array(await sub.exportKey('pkcs8', kp.privateKey)), ct = await sub.encrypt({name:'AES-GCM', iv, additionalData:wrapAad('briefkasten')}, need(), priv); priv.fill(0);
      await writeMeta(Object.assign({}, meta, {box:{pub:new Uint8Array(await sub.exportKey('raw', kp.publicKey)), iv, ct}}));
    }
    const p = new Uint8Array(await sub.decrypt({name:'AES-GCM', iv:meta.box.iv, additionalData:wrapAad('briefkasten')}, need(), meta.box.ct));
    boxPriv = await sub.importKey('pkcs8', p, EC, false, ['deriveBits']); p.fill(0);
  }
  async function boxKey(priv, pub, eph, box){
    const bits = await sub.deriveBits({name:'ECDH', public:await sub.importKey('raw', pub, EC, false, [])}, priv, 256), salt = new Uint8Array(eph.length + box.length); salt.set(eph); salt.set(box, eph.length);
    return sub.deriveKey({name:'HKDF', hash:'SHA-256', salt, info:te.encode('mike/1/briefkasten')}, await sub.importKey('raw', bits, 'HKDF', false, ['deriveKey']), {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']);
  }
  const newItemId = () => Array.from(rnd(12), b => b.toString(16).padStart(2, '0')).join('');
  let guestPub = null;                                                 // Briefkasten eines Tresors, der nicht auf diesem Handy liegt
  const boxPub = () => meta && meta.box ? meta.box.pub : guestPub;
  async function drop(item, blob){
    const id = newItemId(), kp = await sub.generateKey(EC, false, ['deriveBits']), eph = new Uint8Array(await sub.exportKey('raw', kp.publicKey)), k = await boxKey(kp.privateKey, boxPub(), eph, boxPub());
    const part = async (n, v) => { const iv = rnd(12); return {iv, ct:await sub.encrypt({name:'AES-GCM', iv, additionalData:aad('inbox-' + n, id)}, k, await pack(v))}; };
    const rec = {id, eph, head:await part('head', {json:te.encode(JSON.stringify(Object.assign({at:new Date().toISOString()}, item)))})}; if (blob) rec.file = await part('file', {blob});
    await raw(['inbox'], 'readwrite', s => { s('inbox').put(rec); });
    if (!guestPub) return true; wait(true); return sendDrops();
  }
  /* Fremdes Handy: erst hier merken, dann schicken, erst nach Bestätigung hier löschen */
  const wait = on => { try { on ? localStorage.setItem('mt-wait', '1') : localStorage.removeItem('mt-wait'); } catch (_) {} };   // sagt der Vorrats-App, dass noch etwas zu schicken ist
  async function flushGuest(){ let ok = false; try { ok = await sendDrops(); } catch (_) {} const n = await boxCount(), e = document.getElementById('v-cnt'); if (e) e.textContent = n ? (n === 1 ? '1 Einwurf geht' : n + ' Einwürfe gehen') + ' raus, sobald der Pi erreichbar ist.' : ''; return ok; }
  async function sendDrops(){
    for (const r of await raw(['inbox'], 'readonly', s => s('inbox').getAll())) { try { await Sync.call('POST', 'drop', {rec:enc64(r)}); } catch (e) { if (e.status === 400 || e.status === 413) { await boxDelete(r.id); throw e; } return false; } await boxDelete(r.id); }
    wait(false); return true;
  }
  /* Eigenes Handy: Einwürfe vom Pi holen, hier sichern, erst dann dort löschen */
  async function fetchDrops(){
    if (!key || Sync.state === 'fremd') return;
    try { for (;;) { const c = await Sync.call('GET', 'inbox'); if (!c.items.length) return; const l = c.items.map(dec64).filter(r => r && /^[A-Za-z0-9_-]{8,64}$/.test(r.id) && r.head && r.eph instanceof Uint8Array); if (!l.length) return; await raw(['inbox'], 'readwrite', s => { for (const r of l) s('inbox').put(Object.assign(r, {remote:1})); }); await Sync.call('POST', 'done', {ids:l.map(r => r.id)}); if (!c.more) return; } } catch (_) {}
  }
  const boxCount = () => raw(['inbox'], 'readonly', s => s('inbox').count());
  async function boxRead(){
    const out = [];
    for (const r of await raw(['inbox'], 'readonly', s => s('inbox').getAll())) {
      try { const k = await boxKey(boxPriv, r.eph, r.eph, meta.box.pub), part = async (n, p) => unpack(await sub.decrypt({name:'AES-GCM', iv:p.iv, additionalData:aad('inbox-' + n, r.id)}, k, p.ct)); out.push(Object.assign({id:r.id, remote:r.remote, file:r.file ? async () => { const f = await part('file', r.file); return /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf)$/.test(f.type) ? f : new Blob([f], {type:'image/jpeg'}); } : null}, tidy(await part('head', r.head)))); }
      catch (_) { out.push({id:r.id, kind:'kaputt', at:''}); }
    }
    return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }
  /* Einwürfe kommen von außen: nur bekannte Felder in erwarteter Form annehmen */
  function tidy(x){
    const t = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', at = isNaN(Date.parse(x.at)) ? new Date().toISOString() : x.at;
    if (x.kind === 'betrag') { if (!Number.isSafeInteger(x.amount) || x.amount <= 0 || x.amount >= 1e10) throw new Error('Betrag'); return {kind:'betrag', at, type:x.type === 'income' ? 'income' : 'expense', amount:x.amount, merchant:t(x.merchant, 80), date:validISO(x.date) ? x.date : today(), note:t(x.note, 300)}; }
    if (x.kind === 'text') return {kind:'text', at, text:t(x.text, 600), day:validISO(x.day) ? x.day : today()};
    if (x.kind === 'bon') return {kind:'bon', at, name:t(x.name, 120) || 'bon.jpg', note:t(x.note, 300)}; throw new Error('Art');
  }
  const boxDelete = id => raw(['inbox'], 'readwrite', s => { s('inbox').delete(id); });

  /* ---------- Oberfläche ---------- */
  const el = () => document.getElementById('vault'), $v = s => el().querySelector(s);
  const owl = m => typeof mikeSVG === 'function' ? mikeSVG(m) : '';
  const FACE = '<div class="v-face" id="v-bild" aria-hidden="true"><svg viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><g class="g"><path d="M4 17V11a7 7 0 0 1 7-7h6M43 4h6a7 7 0 0 1 7 7v6M56 43v6a7 7 0 0 1-7 7h-6M17 56h-6a7 7 0 0 1-7-7v-6"/><path d="M20 22v5M40 22v5M30 22v11h-3M20 41c5.5 5 14.5 5 20 0"/></g><path class="ja" d="M14 32l11 11 22-24" stroke-width="4.6"/></svg></div>';
  const bild = c => { const e = document.getElementById('v-bild'); if (e) e.className = 'v-face' + (c ? ' ' + c : ''); };
  /* tuer: nur die Tür zwischen den Bereichen. Kopf und Leiste bleiben stehen, „Vorrat“ oben geht immer. */
  function screen(html, tuer){
    let v = el(); if (!v) { v = document.createElement('div'); v.id = 'vault'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Tresor'); document.body.appendChild(v); }
    v.innerHTML = '<div class="v-in">' + html + '<p class="v-err" id="v-err" role="alert"></p></div>'; v.classList.toggle('tuer', !!tuer); document.body.classList.add('v-on'); document.body.classList.toggle('v-tuer', !!tuer); still(true); return v;
  }
  function still(an){ for (const s of ['#app', '.tabbar', '.topacts']) { const a = document.querySelector(s); if (a) a.inert = an; } }
  function clear(){
    const v = el(); if (v) { v.id = 'vault-weg'; if (v.classList.contains('tuer')) { v.id = ''; v.style.cssText = 'position:fixed;inset:0;z-index:200;pointer-events:none;display:flex;padding:76px 24px 96px;transition:opacity .2s'; requestAnimationFrame(() => { v.style.opacity = 0; }); setTimeout(() => v.remove(), 240); } else v.remove(); }
    document.body.classList.remove('v-on', 'v-tuer'); still(false); schloss(false);
  }
  function schloss(zu){ const p = document.getElementById('lockPfad'); if (p) p.setAttribute('d', zu ? 'M8 11V8a4 4 0 0 1 8 0v3' : 'M8 11V7.5a4 4 0 0 1 7.7-1.5'); }
  const say = t => { const e = document.getElementById('v-err'); if (e) e.textContent = t || ''; };
  const why = e => e && e.name === 'NoPrf' ? 'Face ID kann auf diesem Gerät nicht verschlüsseln (nötig: iOS 18.4 oder neuer).' : e && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? 'Face ID wurde abgebrochen.' : 'Das hat nicht geklappt. Bitte nochmal versuchen.';
  const busy = (b, on) => { if (b) b.disabled = on; };
  const back = '<button type="button" class="v-link" id="v-back">Zurück zum Vorrat</button>';
  const goBack = () => pause().then(() => { location.href = '../'; });
  /* Vom Knopf „Einkauf“ im Vorrat gekommen? Merken und gleich aus der Adresse nehmen, Mike deutet sie sonst als Bereich */
  let shopping = location.hash === '#einkauf', dropMode = location.hash === '#einwurf-bon' ? 'bon' : undefined;
  if (shopping) history.replaceState(null, '', location.pathname + location.search); else if (dropMode) history.replaceState(null, '', location.pathname + location.search + '#einwurf');

  /* Code zeigen und einmal eintippen lassen. Geprüft wird durch echtes Öffnen, nicht durch Textvergleich. */
  function codeSteps(dek, title){
    return new Promise(res => {
      const code = newCode();
      const show = () => {
        screen(owl('thinking') + '<h1>' + title + '</h1><p>Schreib alle vier Blöcke mit ihrer Nummer auf <b>Papier</b>. Er öffnet deine Finanzen, wenn Face ID nicht mehr geht. Ohne Face ID und ohne diesen Code kommt niemand mehr hinein, auch ich nicht.</p><p class="v-code" id="v-code">' + showCode(code).split('-').map((x, i) => '<span data-n="' + (i + 1) + '">' + x + '</span>').join('') + '</p><button type="button" class="btn primary" id="v-next">Habe ich aufgeschrieben</button>');
        $v('#v-next').onclick = check;
      };
      const check = () => {
        screen('<h1>Zur Probe eintippen</h1><p>Vom Papier ablesen, Block 1 bis 4 hintereinander. Groß und klein und die Striche sind egal.</p><form id="v-form" class="stack"><input class="input v-inp" id="v-inp" aria-label="Notfall-Code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"><button class="btn primary" id="v-ok">Prüfen</button></form><button type="button" class="v-link" id="v-again">Code nochmal zeigen</button>');
        $v('#v-again').onclick = show; $v('#v-inp').focus();
        $v('#v-form').onsubmit = async ev => {
          ev.preventDefault(); const b = $v('#v-ok'); busy(b, true); say('Prüfe …');
          const w = await wrapCode(dek, code);
          try { const got = await dekFromCode(w, $v('#v-inp').value); if (got.length !== 32 || got.some((x, i) => x !== dek[i])) throw 0; got.fill(0); res(w); }
          catch (_) { say('Der Code stimmt nicht. Schau nochmal aufs Papier.'); busy(b, false); }
        };
      };
      show();
    });
  }
  function setup(hint){
    return new Promise(done => {
      const start = msg => {
        screen(owl('wave') + '<h1>Deine Finanzen, nur für dich</h1><p>Alles wird auf diesem iPhone verschlüsselt. Öffnen kannst nur du mit Face ID, oder mit einem Notfall-Code auf Papier.</p>' + (hint ? '<p class="v-hint">' + hint + '</p>' : '') + '<button type="button" class="btn primary" id="v-face">Face ID einrichten</button>' + (msg ? '<button type="button" class="btn" id="v-nof">Ohne Face ID, nur mit Code</button>' : '') + back);
        say(msg); $v('#v-back').onclick = goBack;
        const go = async (b, useFace) => {
          busy(b, true); say('');
          try {
            const dek = rnd(32), m = {v:1, at:new Date().toISOString()};
            if (useFace) m.face = await wrapFace(dek, await newFace());
            m.code = await codeSteps(dek, 'Dein Notfall-Code');
            await arm(dek); await writeMeta(m); await ensureBox(); clear(); done(); hookPantry();
          } catch (e) { start(why(e)); }
        };
        $v('#v-face').onclick = ev => go(ev.currentTarget, true); if (msg) $v('#v-nof').onclick = ev => go(ev.currentTarget, false);
      };
      start('');
    });
  }
  function unlock(remote){
    if (remote) meta = remote;
    return new Promise(done => {
      let auto = document.visibilityState === 'visible'; try { if (sessionStorage.getItem('mt-noauto')) { auto = false; sessionStorage.removeItem('mt-noauto'); } } catch (_) {}
      let open = false, newFaceWrap = null; const fin = async (dek, quick) => { if (open) return; open = true; bild('offen'); stopFace(); await arm(dek);
        if (remote && !(await sealed(remote))) { screen(owl('worried') + '<h1>Stand beschädigt</h1><p>Der Schlüssel passt, aber der Stand auf dem Pi ist verändert oder beschädigt. Hier wird nichts übernommen.</p>' + back); $v('#v-back').onclick = goBack; return; }
        if (remote && newFaceWrap) remote = Object.assign({}, remote, {face:newFaceWrap});
        if (remote) {                                                     // neues Handy: alles vom Pi holen
          screen(owl('thinking') + '<h1>Hole deine Daten</h1><p id="v-prog">Einen Moment …</p>'); const pr = n => { const e = document.getElementById('v-prog'); if (e) e.textContent = n + ' Einträge geholt …'; };
          for (;;) { try { const h = await Sync.call('GET', 'hallo'); let i = await Sync.info(); if (!i || i.epoch !== h.epoch) i = {rev:0, epoch:h.epoch}; await Sync.pull(i, pr); break; } catch (e) { if (e.status === 403) { screen('<h1>Passt nicht</h1><p>Der Pi lehnt den Zugang ab.</p>' + back); $v('#v-back').onclick = goBack; return; }
            screen('<h1>Verbindung unterbrochen</h1><p>Schon Geholtes bleibt. Prüfe, ob Tailscale an ist.</p><button type="button" class="btn primary" id="v-go">Weiter holen</button>'); await new Promise(r => { $v('#v-go').onclick = r; }); screen(owl('thinking') + '<h1>Hole deine Daten</h1><p id="v-prog">Einen Moment …</p>'); } }
          await saveMeta(remote);                                         // erst jetzt gilt der Tresor hier als vollständig
        } else await Promise.race([Sync.run(), new Promise(r => setTimeout(r, quick ? 500 : 2500))]);   // kurz abgleichen, aber nie warten lassen
        await ensureBox(); clear(); done(); hookPantry(); Sync.kick(); setTimeout(shopping ? openShopping : greetInbox, 0); };
      const face = msg => {
        if (!meta.face) return byCode();
        screen((remote ? owl('sleep') : FACE) + '<h1>' + (remote ? 'Tresor vom Pi' : 'Gesperrt') + '</h1>' + (remote ? '<p>Öffnen kann ihn nur, wem er gehört. Danach liegen alle Daten auch auf diesem Handy.</p>' : '<p>Deine Finanzen sind verschlüsselt.</p>') + '<button type="button" class="btn primary" id="v-open">Mit Face ID öffnen</button>' + (meta.box && !remote ? '<button type="button" class="btn" id="v-drop">Etwas einwerfen</button><p class="v-hint" id="v-cnt"></p>' : '') + '<button type="button" class="v-link" id="v-code-go">Notfall-Code verwenden</button>' + back, !remote);
        if (meta.box && !remote) { $v('#v-drop').onclick = () => { stopFace(); dropForm(() => face('')); }; Promise.all([boxCount(), Sync.hallo(2500)]).then(([a, h]) => { const n = a + (h ? h.inbox : 0), c = document.getElementById('v-cnt'); if (c) c.textContent = n ? (n === 1 ? '1 Einwurf wartet' : n + ' Einwürfe warten') + ' auf dich' : ''; }); }
        say(msg); $v('#v-back').onclick = goBack; $v('#v-code-go').onclick = () => { stopFace(); byCode(); };
        $v('#v-open').onclick = async ev => { const b = ev.currentTarget; busy(b, true); say(''); bild('sucht'); try { await fin(await dekFromFace(meta.face)); } catch (e) { bild(''); say(e && e.name === 'OperationError' ? 'Dieser Face-ID-Schlüssel passt nicht mehr. Nimm den Notfall-Code.' : why(e)); busy(b, false); } };
        /* Beim Öffnen gleich fragen. Lässt das Gerät das ohne Tipp nicht zu, bleibt einfach der Knopf. */
        if (auto && !remote) { auto = false; bild('sucht'); dekFromFace(meta.face).then(fin).catch(() => { if (!open) bild(''); }); }
      };
      const byCode = () => {
        screen('<h1>Notfall-Code</h1><form id="v-form" class="stack"><input class="input v-inp" id="v-inp" aria-label="Notfall-Code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"><button class="btn primary" id="v-ok">Öffnen</button></form>' + (meta.face ? '<button type="button" class="v-link" id="v-f">Doch mit Face ID</button>' : back) + '<button type="button" class="v-link v-dim" id="v-lost">Code verloren?</button>');
        if (meta.face) $v('#v-f').onclick = () => face(''); else $v('#v-back').onclick = goBack;
        $v('#v-lost').onclick = lost;
        $v('#v-form').onsubmit = async ev => {
          ev.preventDefault(); const b = $v('#v-ok'); busy(b, true); say('Öffne …');
          let dek; try { dek = await dekFromCode(meta.code, $v('#v-inp').value); } catch (_) { say('Der Code stimmt nicht.'); busy(b, false); return; }
          screen('<h1>Offen</h1><p>Soll Face ID auf diesem iPhone neu eingerichtet werden? Dann brauchst du den Code beim nächsten Mal nicht.</p><button type="button" class="btn primary" id="v-re">Face ID neu einrichten</button><button type="button" class="v-link" id="v-skip">Jetzt nicht</button>');
          $v('#v-skip').onclick = () => fin(dek);
          $v('#v-re').onclick = async e2 => { const b2 = e2.currentTarget; busy(b2, true); try { const w = await wrapFace(dek, await newFace()); if (remote) newFaceWrap = w; else await writeMeta(Object.assign({}, meta, {face:w})); await fin(dek); } catch (e) { say(why(e)); busy(b2, false); } };
        };
      };
      const lost = () => {
        screen('<h1>Code verloren</h1><p>Ohne Face ID und ohne Code sind die Daten nicht mehr lesbar, auch nicht die auf dem Pi. Du kannst dieses Handy leeren. Auf dem Pi bleibt alles, wie es ist. Ganz neu anfangen kannst du, wenn du dort die App „Tresor-Speicher“ löschst und neu installierst.</p><p>Tippe <b>LEEREN</b> ein, um alles auf diesem Gerät zu löschen.</p><form id="v-form" class="stack"><input class="input v-inp" id="v-inp" aria-label="LEEREN eintippen" autocomplete="off" autocapitalize="characters"><button class="btn danger" id="v-ok">Tresor leeren</button></form><button type="button" class="v-link" id="v-f">Abbrechen</button>');
        $v('#v-f').onclick = () => face('');
        $v('#v-form').onsubmit = async ev => { ev.preventDefault(); if ($v('#v-inp').value.trim().toUpperCase() !== 'LEEREN') { say('Bitte LEEREN eintippen.'); return; } await raw(['meta', 'kv', 'entries', 'blobs', 'inbox', 'sync'], 'readwrite', s => { for (const n of ['meta', 'kv', 'entries', 'blobs', 'inbox', 'sync']) s(n).clear(); }); location.reload(); };
      };
      if (location.hash === '#einwurf' && !remote) { dropPause(); history.replaceState(null, '', location.pathname); if (meta.box) { auto = false; dropForm(() => face(''), dropMode); return; } face('Öffne einmal mit Face ID, dann ist der Briefkasten bereit.'); return; }
      if (remote) face(''); else resume().then(d => d ? fin(d, true).catch(() => face('')) : face(''));
    });
  }

  /* ---------- Fremdes Handy: hier liegt kein Tresor, aber auf dem Pi einer. Nur einwerfen, keine Einrichtung, kein Face ID ---------- */
  function guest(){
    return new Promise(done => {
      const main = note => dropForm(null, dropMode || (shopping ? 'bon' : null), note), own = async ev => {
        const b = ev && ev.currentTarget; busy(b, true); let m; try { m = dec64((await Sync.call('GET', 'meta', null, 8000)).meta); } catch (_) { say('Der Pi ist gerade nicht erreichbar.'); busy(b, false); return; }
        guestPub = null; unlock(m).then(done);
      };
      guest.own = own; main('');
      flushGuest();
    });
  }
  async function noVault(){
    const only = location.hash === '#einwurf', h = await Sync.hallo(4000), known = await raw(['meta'], 'readonly', s => s('meta').get('gast'));
    if (h && h.box) { guestPub = dec64(h.box); await raw(['meta'], 'readwrite', s => { s('meta').put(guestPub, 'gast'); }); return guest(); }
    if (!h && known) { guestPub = known; return guest(); }
    if (!only && !(h && h.vault)) return setup(h ? '' : 'Der Speicher auf dem Pi antwortet gerade nicht. Hast du dort schon einen Tresor? Dann richte hier nichts Neues ein, sondern prüfe zuerst Tailscale.');
    /* Zum Einwerfen gekommen, aber noch kein Briefkasten da: nie hier einen Tresor anlegen */
    screen(owl('worried') + (h ? '<h1>Noch kein Briefkasten</h1><p>Zuerst muss der Tresor am Handy des Besitzers einmal geöffnet werden. Danach geht es hier.</p>' : '<h1>Briefkasten nicht erreichbar</h1><p>Ist Tailscale an? Dann nochmal versuchen.</p>') + '<button type="button" class="btn primary" id="v-go">Nochmal versuchen</button>' + back);
    $v('#v-back').onclick = goBack; await new Promise(r => { $v('#v-go').onclick = r; }); return noVault();
  }

  /* ---------- Einwerfen (ohne Face ID) ---------- */
  function dropForm(leave, mode, note){
    mode = mode || 'betrag'; let file = null;
    const tabs = [['betrag', 'Betrag'], ['text', 'Nachricht'], ['bon', 'Beleg']];
    screen('<h1>Briefkasten</h1><p>Einwerfen geht ohne Face ID. Lesen kann es nur, ' + (guestPub ? 'wem der Tresor gehört' : 'wer den Tresor öffnet') + '.</p>' +
      '<div class="seg v-seg" role="group" aria-label="Was einwerfen?">' + tabs.map(([k, t]) => '<button type="button" data-k="' + k + '" aria-pressed="' + (k === mode) + '">' + t + '</button>').join('') + '</div>' +
      '<form id="v-form" class="v-form" novalidate>' +
      (mode === 'betrag' ? '<div class="seg v-seg" id="d-type"><button type="button" data-t="expense" aria-pressed="true">Ausgabe</button><button type="button" data-t="income" aria-pressed="false">Einnahme</button></div>' +
        '<label class="field"><span>Betrag in €</span><input class="input v-amt" id="d-amt" inputmode="decimal" autocomplete="off" placeholder="0,00"></label>' +
        '<label class="field"><span>Wo oder wofür</span><input class="input" id="d-mer" autocomplete="off" maxlength="80" placeholder="z. B. Billa"></label>' +
        '<label class="field"><span>Datum</span><input class="input" type="date" id="d-date" value="' + today() + '" max="' + today() + '"></label>' +
        '<label class="field"><span>Notiz (optional)</span><input class="input" id="d-note" autocomplete="off" maxlength="300"></label>'
      : mode === 'text' ? '<label class="field"><span>Nachricht an Mike</span><textarea class="input v-txt" id="d-txt" rows="3" maxlength="600" placeholder="z. B. 45 Tanken gestern"></textarea></label><p class="v-hint">Steht ein Betrag drin, macht Mike später eine Buchung daraus.</p>'
      : '<label class="btn v-file"><span id="d-fn">Beleg fotografieren oder wählen</span><input type="file" id="d-file" accept="image/*,application/pdf" class="visually-hidden"></label><label class="field"><span>Notiz (optional)</span><input class="input" id="d-note" autocomplete="off" maxlength="300"></label>') +
      '<p class="v-err" id="v-err" role="status"></p><button class="btn primary" id="v-ok">Einwerfen</button></form><button type="button" class="v-link" id="d-leave">' + (guestPub ? 'Das ist mein Tresor' : 'Zum Sperrbildschirm') + '</button>' + (guestPub ? '<p class="v-hint" id="v-cnt"></p>' : '') + back);
    if (note) { const e = document.getElementById('v-err'); e.textContent = note; e.classList.add('v-good'); }
    const bad = t => { document.getElementById('v-err').classList.remove('v-good'); say(t); };
    el().querySelectorAll('[data-k]').forEach(b => { b.onclick = () => dropForm(leave, b.dataset.k); }); $v('#v-back').onclick = goBack; $v('#d-leave').onclick = guestPub ? guest.own : leave; $v('#v-form').addEventListener('input', () => { document.getElementById('v-err').classList.remove('v-good'); say(''); });
    let type = 'expense'; el().querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { type = b.dataset.t; el().querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    if (mode === 'bon') $v('#d-file').onchange = ev => { file = ev.target.files[0] || null; $v('#d-fn').textContent = file ? '✓ ' + (file.type === 'application/pdf' ? 'PDF' : 'Foto') + ' ausgewählt' : 'Beleg fotografieren oder wählen'; };
    $v('#v-form').onsubmit = async ev => {
      ev.preventDefault(); let item; const val = i => { const x = document.getElementById(i); return x ? x.value.trim() : ''; };
      if (mode === 'betrag') { const c = toCents(val('d-amt')); if (!(c > 0 && c < 1e10)) return bad('Bitte einen Betrag eingeben.'); const d = val('d-date'); item = {kind:'betrag', type, amount:c, merchant:val('d-mer'), date:validISO(d) && d <= today() ? d : today(), note:val('d-note')}; }
      else if (mode === 'text') { if (!val('d-txt')) return bad('Bitte etwas schreiben.'); item = {kind:'text', text:val('d-txt'), day:today()}; }
      else { if (!file) return bad('Bitte zuerst einen Beleg wählen.'); if (file.size > 20e6) return bad('Die Datei ist zu groß (höchstens 20 MB).'); item = {kind:'bon', name:file.name || 'bon.jpg', note:val('d-note')}; }
      busy($v('#v-ok'), true); try { const f = mode === 'bon' ? await shrink(file) : null, sent = await drop(item, f); dropForm(leave, mode, sent ? '✓ Eingeworfen und verschlossen' : '✓ Gemerkt. Geht raus, sobald der Pi erreichbar ist.'); } catch (_) { bad('Das hat nicht geklappt. Ist der Speicher voll?'); busy($v('#v-ok'), false); }
    };
  }

  /* Fotos verkleinern, sonst dauert das Schicken unterwegs ewig. Klappt es nicht, geht das Original */
  async function shrink(f){ if (f.type === 'application/pdf') return f; try { const j = await toJpeg(f); return j && j.size && j.size < f.size ? j : f; } catch (_) { return f; } }

  /* ---------- Leeren (Tresor offen): nichts wird ohne Bestätigung gebucht ---------- */
  let inWork = null, work = null;                                      // work: der Einwurf, der gerade im Formular steckt
  function hookSave(){
    if (hookSave.done) return; hookSave.done = true;
    const sv = window.saveEntry, cl = window.closeSheet, os = window.openSheet;
    /* Notiz und Konto aus dem Einwurf sichtbar ins Formular übernehmen, auch nach dem Auslesen eines Belege */
    window.openSheet = (...a) => { const r = os(...a); if (inWork && work && work.id === inWork && work.kind === 'bon' && work.note) {
      const n = document.getElementById('f-note'), c = document.getElementById('f-card'), g = fromNote(work);
      if (n && !n.value.includes(work.note)) n.value = [n.value.trim(), work.note].filter(Boolean).join(' · ');
      if (c && g.cardId && c.value !== g.cardId && !document.getElementById('mg-toggle') && [...c.options].some(o => o.value === g.cardId)) { c.value = g.cardId; c.dispatchEvent(new Event('change', {bubbles:true})); } } return r; };
    window.saveEntry = async e => {
      if (inWork && work && work.id === inWork && work.file && !(e.receipts || []).length) { try { const f = await work.file(), l = await storeForm(new File([f], work.name || 'bon.jpg', {type:f.type})), rec = l.map(b => ({blobId:'b-' + newItemId(), pdf:b.type === 'application/pdf'})); await tx('blobs', 'readwrite', st => { rec.forEach((r, i) => st.put(l[i], r.blobId)); }); e.receipts = rec; } catch (_) { toast('Beleg-Foto nicht gespeichert, die Buchung schon.'); } }
      await sv(e); if (inWork) { const id = inWork; inWork = null; await boxDelete(id); setTimeout(() => { if (!offering) openInbox(true); }, 700); } };
    window.closeSheet = o => { const was = inWork; cl(o); if (was) setTimeout(() => { if (inWork === was) inWork = null; }, 1500); };
  }
  /* ---------- Einträge löschen, Einrichtung behalten ----------
     Weg: Buchungen, Konten, Karten, Budgets, Ziele, Personen, Kategorien, Mikes Gedächtnis, Sicherungsstände, Fotos, Einwürfe.
     Bleibt: Tresor mit Face ID und Notfall-Code, API-Schlüssel, Aussehen. Der Pi bekommt die Löschungen wie jede andere Änderung. */
  /* Mikes einmalige Umbauten gelten als erledigt, sonst schriebe er ein später geladenes Backup beim nächsten Start noch einmal um */
  const MIGS = ['mig-merchant1', 'mig-colors1', 'mig-split1', 'mig-bankname1', 'mig-groups2'];
  async function resetEntries(){
    need(); await chain;
    for (;;) { let c; try { c = await Sync.call('GET', 'inbox', null, 8000); } catch (_) { break; } if (!c.items || !c.items.length) break; try { await Sync.call('POST', 'done', {ids:c.items.map(r => r.id)}); } catch (_) { break; } }
    await raw(['inbox'], 'readwrite', s => { s('inbox').clear(); });
    const keep = {}; for (const k of ['apiKey', 'model', 'backupEncrypt', 'backupPhotos']) if (SET[k] !== undefined) keep[k] = SET[k];
    for (const k of Object.keys(SET)) delete SET[k]; Object.assign(SET, {lastBackup:null}, keep); S.canScan = !!SET.apiKey;
    S.entries = new Map(); S.profile = normalizeProfile(defaultProfile()); blobUrls.forEach(u => URL.revokeObjectURL(u)); blobUrls.clear(); try { aiChat = []; aiLog = []; } catch (_) {}
    await tx(['kv', 'entries', 'blobs'], 'readwrite', ([kv, es, bs]) => { es.clear(); bs.clear(); kv.clear(); kv.put(clean(SET), 'settings'); kv.put(clean(S.profile), 'profile'); kv.put(APP_VERSION, 'appVersion'); MIGS.forEach(k => kv.put(1, k)); });
    try { Object.keys(localStorage).filter(k => k.startsWith('kb-') && !['kb-look', 'kb-intro', 'kb-version'].includes(k)).forEach(k => localStorage.removeItem(k)); } catch (_) {}
  }
  function askReset(box){
    box.innerHTML = '<div class="confirm"><strong>Alle Einträge löschen?</strong><span class="note">Auch auf dem Pi. Das lässt sich nicht rückgängig machen. Mach vorher ein Backup, wenn du etwas davon noch brauchst.</span><label class="field"><span>Zur Sicherheit LÖSCHEN eintippen</span><input class="input" id="vr-inp" autocomplete="off" autocapitalize="characters" autocorrect="off"></label><div class="btnrow"><button type="button" class="btn danger small" id="vr-yes" disabled>Einträge löschen</button><button type="button" class="btn small" id="vr-no">Abbrechen</button></div></div>';
    const i = box.querySelector('#vr-inp'), y = box.querySelector('#vr-yes'); i.oninput = () => { y.disabled = i.value.trim().toUpperCase() !== 'LÖSCHEN'; }; box.querySelector('#vr-no').onclick = () => { box.innerHTML = ''; };
    y.onclick = async () => { y.disabled = true; try { await resetEntries(); closeSheet(); S.tab = 'uebersicht'; render(); toast('Alle Einträge gelöscht. Face ID, Notfall-Code und API-Schlüssel sind noch da.'); } catch (_) { toast('Das hat nicht geklappt. Bitte nochmal versuchen.'); y.disabled = false; } };
  }

  /* ---------- Beleg in den Vorrat ----------
     Verlässt den Tresor nur auf Tipp, und nur Geschäft, Datum, Artikel und Einzelpreise. Nie Summe, Konto, Notiz oder Foto. */
  const ls = (k, d) => { try { const v = localStorage.getItem('vorrat_' + k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } };
  function pantryItems(e){
    const out = [];
    for (const i of (e && e.type === 'expense' && e.items) || []) {
      if (i.k === 'discount') { const l = out[out.length - 1]; if (l && l.t + i.t >= 0) l.t += i.t; continue; }     // Rabattzeile gehört zum Artikel darüber
      if (i.k === 'item' && i.t > 0 && i.n && !/trage?tasche|tragsackerl|einkaufstasche/i.test(i.n)) out.push({n:String(i.n), raw:String(i.raw || ''), q:+i.q || 1, t:i.t, g:String(i.g || '')});
    }
    return out;
  }
  const FOOD = /lebensmittel|haushalt|drogerie/i;
  /* Auch wenn die Ausgabe etwa unter „Kinder“ läuft: Es zählt, was gekauft wurde */
  const STORE = /^(Obst|Brot|Milch|Fleisch|Vorrat|Süßes|Drogerie|Baby|Haushalt)/i, EATOUT = /restaurant|gastro|essen|ausgehen|kantine|caf[eé]|imbiss|lokal/i;      // Getränke allein zählen nicht, die gibt es auch im Lokal
  function pantryFit(e){ if (!pantryItems(e).length) return false; if (!EATOUT.test(e.catId + ' ' + (catById(e.catId) || {}).name) && e.items.some(i => i.k === 'item' && STORE.test(i.g || ''))) return true; const ids = [e.catId].concat((e.splits || []).map(x => x.catId)); return ids.some(id => FOOD.test(id + ' ' + (catById(id) || {}).name)); }
  const pantrySent = id => ls('bons', []).some(b => b.id === id) || ls('bonsDone', []).includes(id);
  function toPantry(e){
    const es = [].concat(e), ids = es.map(x => x.id), l = es.map(x => ({id:x.id, shop:String(x.merchant || '').slice(0, 60), date:x.date, items:pantryItems(x)})).concat(ls('bons', []).filter(b => !ids.includes(b.id)));
    try { localStorage.setItem('vorrat_bons', JSON.stringify(l.slice(0, 20))); localStorage.setItem('vorrat_bonsDone', JSON.stringify(ls('bonsDone', []).filter(x => !ids.includes(x)))); } catch (_) { toast('Das hat nicht geklappt. Ist der Speicher voll?'); return; }
    leave('../#bon');
  }
  /* Erst speichern, dann dem Pi kurz Zeit geben, dann hinüber in den Vorrat */
  const leave = async to => { await chain; await Promise.race([Sync.run(), new Promise(r => setTimeout(r, 2500))]); await pause(); location.href = to; };
  async function openShopping(){
    for (let i = 0; i < 100 && !S.ready; i++) await new Promise(r => setTimeout(r, 50)); if (!S.ready) return;
    openSheet('Einkauf', '<div id="v-shop" class="stack"><p class="note">Beleg fotografieren und prüfen. Nach dem Speichern hakst du die Artikel für den Vorrat ab.</p><button type="button" class="btn primary w100" data-act="scan">Beleg fotografieren</button><button type="button" class="btn w100" data-act="add">Betrag eintippen</button></div>');
  }
  function offerPantry(e, later){
    const es = [].concat(e), n = es.reduce((a, x) => a + pantryItems(x).length, 0), from = es.length > 1 ? ' von ' + es.length + ' Belegen' : es[0].merchant ? ' von ' + esc(es[0].merchant) : '';
    openSheet('In den Vorrat?', '<p>' + n + ' Artikel' + from + ' in der Vorrats-App abhaken?</p><p class="note">Übergeben werden nur Geschäft, Datum, Artikel, Warengruppe und Preise. Konto, Summe und Foto bleiben hier.</p><button type="button" class="btn primary" id="vp-yes">Ja, abhaken</button><button type="button" class="btn" id="vp-no">Nicht jetzt</button>', root => {
      root.querySelector('#vp-yes').onclick = () => toPantry(e); root.querySelector('#vp-no').onclick = () => { closeSheet(); if (later) setTimeout(later, 400); };
    });
  }
  let offering = false;
  /* Mehrere Belege auf einmal: erst alle prüfen und speichern, dann gemeinsam einräumen */
  let batch = [], batchShop = false;
  function endBatch(){
    const l = batch, direct = batchShop; batch = []; batchShop = false; if (!l.length) return;
    if (direct) { offering = true; toast('Gespeichert, jetzt einräumen …'); toPantry(l); return; }
    offering = true; setTimeout(() => { offering = false; const sh = document.getElementById('sheet'); if (!sh || sh.hidden) offerPantry(l); }, 900);
  }
  function hookPantry(){
    if (hookPantry.done) return; hookPantry.done = true; const sv = window.saveEntry, oe = window.openEntry;
    window.saveEntry = async e => {
      const old = S.entries.get(e.id), fresh = !(old && (old.items || []).length), box = !!inWork, shop = shopping && !old && e.type === 'expense'; await sv(e);
      if (S.scanQ) { if (shop) { shopping = false; batchShop = true; } if (fresh && (batchShop ? pantryItems(e).length : pantryFit(e)) && !pantrySent(e.id)) batch.push(e); return; }
      if (shop) { shopping = false;
        if (pantryItems(e).length && !pantrySent(e.id)) { offering = true; toast('Gespeichert, jetzt einräumen …'); toPantry(e); return; }
        if (!pantryItems(e).length) { offering = true; setTimeout(() => { offering = false; const to = document.getElementById('toast'); if (to) to.hidden = true; openSheet('Auch einräumen?', '<p class="note">Die Ausgabe ist gebucht. Ohne Beleg scannst du die Artikel einzeln in den Vorrat.</p><button type="button" class="btn primary w100" id="vp-in">Artikel scannen</button><button type="button" class="btn w100" id="vp-fin">Fertig</button>', root => { root.querySelector('#vp-in').onclick = () => leave('../#rein'); root.querySelector('#vp-fin').onclick = () => leave('../'); }); }, 700); return; } }
      if (fresh && pantryFit(e) && !pantrySent(e.id)) { offering = true; setTimeout(async () => { offering = false; const sh = document.getElementById('sheet'); if (!sh || sh.hidden || box) offerPantry(e, (await boxCount()) ? () => openInbox(true) : null); }, 900); }
    };
    /* Zurück zum Vorrat: ein Tipp, von der Übersicht und vom Startbild aus. Vorher wird alles fertig gespeichert. */
    if (shopping) { const cs = window.closeSheet; window.closeSheet = (...a) => { shopping = false; cs(...a); }; }      // abgebrochen heißt kein Einkauf mehr
    ['nextScan', 'stopScanQueue'].forEach(k => { const f = window[k]; window[k] = async (...a) => { const had = !!S.scanQ; const res = await f(...a); if (had && !S.scanQ) endBatch(); return res; }; });
    const hb = document.getElementById('homeBtn'); if (hb) hb.onclick = () => chain.then(goBack);
    const si = window.showIntro; if (typeof si === 'function') window.showIntro = (...a) => { if (shopping) return; const r = si(...a), i = document.getElementById('intro'); if (i && !i.querySelector('.v-home')) { const x = document.createElement('button'); x.type = 'button'; x.className = 'v-home'; x.textContent = '‹ Vorrat'; x.onclick = ev => { ev.stopPropagation(); chain.then(goBack); }; i.append(x); } return r; };
    window.openEntry = (id, preset) => { oe(id, preset); const e = id && S.entries.get(id), b = document.getElementById('sheetBody'); if (!e || !b || !pantryItems(e).length) return;
      const x = document.createElement('button'); x.type = 'button'; x.className = 'btn w100'; x.id = 'v-pantry'; x.textContent = pantrySent(id) ? 'Artikel nochmal in den Vorrat' : 'Artikel in den Vorrat'; x.onclick = () => offerPantry(e); b.append(x); };
  }

  /* Aus einer Notiz wie „Supermarkt 3.5. Girokonto“ Geschäft, Kategorie, Tag und Konto lesen. Den Betrag nie raten. */
  function fromNote(it){
    let t = it.note || ''; const named = (S.profile.cards || []).find(c => c.name && t.toLowerCase().includes(c.name.toLowerCase()));
    if (named) { const i = t.toLowerCase().indexOf(named.name.toLowerCase()); t = t.slice(0, i) + ' ' + t.slice(i + named.name.length); }
    t = t.replace(/\b(einkauf|einkaufen|bon|beleg|rechnung|kassenbon)\b/gi, ' '); const p = t.trim() ? mikeParse('1 € ' + t + ' ') || {} : {};
    return {type:'expense', date:validISO(p.date) && p.date <= today() ? p.date : String(it.at).slice(0, 10), merchant:p.merchant || '', catId:p.catId || undefined, cardId:(named || {}).id || undefined};
  }
  function toBooking(it){
    if (it.kind === 'text') { const p = mikeParse(it.text); if (!p) return null; const off = dayDiff(today(), it.day || today()); if (/\b(gestern|vorgestern|heute)\b/i.test(it.text) || (p.date === today() && !/\d{1,2}\.\s?\d{1,2}\./.test(it.text))) p.date = addDays(p.date, -Math.max(0, off)); p.note = ''; return p; }
    if (it.kind !== 'betrag') return null;
    const g = mikeParse((it.type === 'income' ? '+' : '') + '1 € ' + (it.merchant || '').replace(/\d/g, ' ')) || {};
    return {type:it.type, amount:it.amount, date:it.date, merchant:it.merchant || '', note:it.note || '', catId:g.catId || '', cardId:g.cardId || ''};
  }
  async function openInbox(quiet){
    if (!quiet) await fetchDrops();
    const list = await boxRead(); if (!list.length) { if (!quiet) toast('Der Briefkasten ist leer'); return; }
    hookSave();
    const head = it => { const p = toBooking(it); return p ? '<b>' + (p.type === 'income' ? 'Einnahme ' : 'Ausgabe ') + money(p.amount) + '</b><p class="note">' + esc([p.merchant, catById(p.catId).name, DAYL.format(parseISO(p.date)), (cardById(p.cardId) || {}).name].filter(Boolean).join(' · ')) + '</p>' + (it.kind === 'text' ? '<p class="note">„' + esc(it.text) + '“</p>' : p.note ? '<p class="note">' + esc(p.note) + '</p>' : '')
      : it.kind === 'bon' ? '<b>Beleg</b><p class="note">' + esc([it.note, 'eingeworfen ' + new Date(it.at).toLocaleString('de-AT', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})].filter(Boolean).join(' · ')) + '</p><div class="v-bon" data-bon="' + esc(it.id) + '"></div>'
      : it.kind === 'text' ? '<b>Nachricht</b><p class="note">„' + esc(it.text) + '“</p>' : '<b>Nicht lesbar</b><p class="note">Dieser Einwurf ist beschädigt.</p>'; };
    openSheet('Briefkasten', '<p class="note">' + (list.length === 1 ? '1 Einwurf' : list.length + ' Einwürfe') + '. Gebucht wird erst, wenn du bestätigst.</p>' + list.map((it, i) => '<div class="panel v-item" data-i="' + i + '">' + head(it) + (it.remote ? '<p class="note">📮 vom anderen Handy</p>' : '') + '<div class="v-acts">' + (toBooking(it) ? '<button type="button" class="btn small primary" data-a="ok">Buchen</button><button type="button" class="btn small" data-a="edit">Ändern</button>' : it.kind === 'bon' ? '<button type="button" class="btn small primary" data-a="bon">Beleg prüfen</button><button type="button" class="btn small" data-a="hand">Von Hand</button>' : it.kind === 'text' ? '<button type="button" class="btn small primary" data-a="done">Erledigt</button>' : '') + (it.kind === 'text' && !toBooking(it) ? '' : '<button type="button" class="btn small" data-a="del">Verwerfen</button>') + '</div></div>').join(''),
      root => {
        const urls = []; list.filter(it => it.kind === 'bon' && it.file).forEach(async it => {      // Beleg gleich zeigen, Tipp vergrößert
          const box = root.querySelector('[data-bon="' + it.id + '"]'); try { const f = await it.file(); if (!box || !box.isConnected) return; if (f.type === 'application/pdf') { box.textContent = 'PDF, ' + Math.max(1, Math.round(f.size / 1024)) + ' KB'; return; }
            const u = URL.createObjectURL(f), i = new Image(); urls.push(u); i.alt = 'Foto vom Beleg, tippen zum Vergrößern'; i.src = u; i.onclick = () => box.classList.toggle('big'); box.append(i); } catch (_) { if (box) box.textContent = 'Das Foto ist beschädigt.'; } });
        root.querySelectorAll('[data-a]').forEach(b => { b.onclick = async () => {
        const it = list[+b.closest('.v-item').dataset.i], a = b.dataset.a, p = toBooking(it);
        if (a === 'del' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Wirklich verwerfen?'; return; }
        b.disabled = true;
        if (a === 'del' || a === 'done') await boxDelete(it.id);
        /* feste Buchungs-ID je Einwurf: selbst bei einem Abbruch dazwischen entsteht nie eine doppelte Buchung */
        else if (a === 'ok') { await saveEntry({id:'box-' + it.id, type:p.type, amount:p.amount, catId:p.catId, cardId:p.cardId, date:p.date, merchant:p.merchant, note:p.note, persons:personsFor(p.merchant), source:'mike'}); await boxDelete(it.id); toast('Gebucht'); }
        else if (a === 'edit' || a === 'hand') { inWork = it.id; work = it; openEntry(null, p || (it.kind === 'bon' ? fromNote(it) : {type:'expense', date:String(it.at).slice(0, 10)})); return; }
        else if (a === 'bon') { const f = await it.file(); if (!SET.apiKey) { toast('Dafür fehlt der API-Schlüssel in den Einstellungen. „Von Hand“ geht immer.'); b.disabled = false; return; } inWork = it.id; work = it; onReceiptFiles([new File([f], it.name || 'bon.jpg', {type:f.type})]); return; }
        if ((await boxCount()) > 0) openInbox(true); else closeSheet();
      }; }); return () => urls.forEach(u => URL.revokeObjectURL(u)); });
  }
  async function greetInbox(){ await fetchDrops(); if (!(await boxCount())) return; for (let i = 0; i < 100 && !S.ready; i++) await new Promise(r => setTimeout(r, 50)); if (S.ready) openInbox(true); }

  /* ---------- Sperren ---------- */
  const GRACE = [[0, 'sofort'], [1, '1 Min'], [3, '3 Min']];
  const grace = () => { let v = null; try { v = localStorage.getItem('mt-grace'); } catch (_) {} return v === null ? 3 : Math.min(3, Math.max(0, Number(v) || 0)); };
  const lock = () => chain.then(() => location.reload());               // Neu laden wirft den Schlüssel sicher aus dem Speicher
  document.addEventListener('visibilitychange', () => {
    if (!key) return;
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); document.body.classList.add('v-cover'); return; }   // verdeckt auch das Bild im App-Umschalter
    if (Date.now() - hiddenAt > grace() * 60000) lock(); else document.body.classList.remove('v-cover');
  });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  { const h = document.getElementById('homeBtn'); if (h) h.onclick = goBack; }       // geht auch, solange zu ist

  /* Eigener Schlüssel für die Rezeptvorschläge: geht einmal an den Pi, bleibt dort und kommt nie zurück. Setzen kann ihn nur, wer den Tresor geöffnet hat. */
  async function kochPanel(root){
    const q = id => root.querySelector('#' + id), box = q('vp-koch'), say = m => { q('vp-ke').textContent = m; q('vp-ke').hidden = !m; };
    const show = j => { box.hidden = false; q('vp-kf').hidden = false; q('vp-kd').hidden = !j.bereit; q('vp-kl').textContent = j.bereit ? 'Neuen Schlüssel einfügen' : 'Claude-Schlüssel für Rezepte';
      q('vp-kt').textContent = j.bereit ? 'Eingerichtet, auch für die anderen Handys. Heute noch ' + j.rest + ' von ' + j.max + ' Fragen.' + (j.modell ? ' Modell: ' + String(j.modell).replace(/^claude-sonnet-(\d+)-(\d+).*$/, 'Sonnet $1.$2') + ', immer das neueste Sonnet.' : '') : 'Mike schlägt Gerichte aus dem vor, was wirklich da ist. Dafür braucht der Pi einen eigenen Claude-Schlüssel, am besten einen zweiten aus deinem Konto mit eigenem Ausgabenlimit. Er bleibt am Pi.'; };
    try { show(await Sync.call('GET', 'koch', null, 5000)); }
    catch (e) { if (e && e.status === 404 && !e.gone) { box.hidden = false; q('vp-kf').hidden = true; q('vp-kt').textContent = 'Dafür braucht der Tresor-Speicher am Pi ein Update auf Version 1.2.'; } return; }
    const set = async k => { say(''); try { show(await Sync.call('POST', 'kochkey', {key:k}, 8000)); q('vp-ki').value = ''; toast(k ? 'Schlüssel liegt jetzt am Pi' : 'Schlüssel entfernt'); } catch (e) { say(e && e.status === 403 ? 'Das geht erst, wenn dieser Tresor mit dem Pi verbunden ist.' : e && e.status === 400 ? 'Der Schlüssel wurde nicht angenommen.' : 'Der Pi ist gerade nicht erreichbar.'); } };
    q('vp-kf').onsubmit = ev => { ev.preventDefault(); const k = q('vp-ki').value.trim(); if (!/^sk-ant-[\w-]{20,}$/.test(k)) return say('Das sieht nicht wie ein Claude-Schlüssel aus. Er beginnt mit sk-ant-.'); set(k); };
    q('vp-kd').onclick = () => { if (confirm('Schlüssel am Pi löschen? Mike schlägt dann keine Rezepte mehr vor.')) set(''); };
  }
  function openPanel(){
    openSheet('Tresor',
      '<p class="note">Alles hier ist verschlüsselt. Nur Face ID oder dein Notfall-Code öffnen es.</p>' +
      '<div class="field"><span>Sperren nach dem Verlassen</span><div class="seg" id="v-gr">' + GRACE.map(([m, t]) => '<button type="button" data-m="' + m + '" aria-pressed="' + (m === grace()) + '">' + t + '</button>').join('') + '</div><p class="note">Gilt auch beim Wechsel zum Vorrat. Schließt du die App ganz, ist immer gesperrt.</p></div>' +
      '<div class="panel"><b>Speicher auf dem Pi</b><p class="note" id="vp-pi">Wird geprüft …</p></div><div class="panel" id="vp-koch" hidden><b>Mike-Rezepte im Vorrat</b><p class="note" id="vp-kt"></p><form id="vp-kf" class="stack" novalidate autocomplete="off"><label class="field"><span id="vp-kl">Claude-Schlüssel für Rezepte</span><input class="input" id="vp-ki" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></label><p class="note" id="vp-ke" role="alert" hidden></p><div class="btnrow"><button class="btn small primary" type="submit">Speichern</button><button class="btn small danger" type="button" id="vp-kd" hidden>Entfernen</button></div></form></div><button type="button" class="btn" id="vp-box">Briefkasten leeren</button><button type="button" class="btn primary" id="vp-lock">Jetzt sperren</button><button type="button" class="btn" id="vp-code">Neuen Notfall-Code erstellen</button><button type="button" class="btn" id="vp-home">Zurück zum Vorrat</button>',
      root => {
        root.querySelectorAll('#v-gr button').forEach(b => { b.onclick = () => { try { localStorage.setItem('mt-grace', b.dataset.m); } catch (_) {} root.querySelectorAll('#v-gr button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
        root.querySelector('#vp-lock').onclick = () => { try { sessionStorage.setItem('mt-noauto', '1'); } catch (_) {} lock(); }; Sync.show(); Sync.run(); root.querySelector('#vp-box').onclick = () => openInbox(); root.querySelector('#vp-home').onclick = () => chain.then(goBack);
        kochPanel(root);
        root.querySelector('#vp-code').onclick = async () => {
          let dek; try { if (!meta.face) throw Object.assign(new Error(), {name:'NoFace'}); dek = await dekFromFace(meta.face); } catch (e) { toast(e.name === 'NoFace' ? 'Dafür muss Face ID eingerichtet sein' : why(e)); return; }
          closeSheet(); const w = await codeSteps(dek, 'Dein neuer Notfall-Code'); await writeMeta(Object.assign({}, meta, {code:w})); dek.fill(0); clear(); toast('Neuer Code gilt ab jetzt, der alte nicht mehr');
        };
      });
  }
  return {
    tx, openPanel, askReset, lock, idle: () => chain,
    async open(){ if (window.top !== window.self) { screen('<h1>Nicht hier</h1><p>Der Tresor öffnet sich nur direkt, nicht eingebettet in eine andere Seite.</p>'); return new Promise(() => {}); } if (!db) { db = await openDb(); meta = await readMeta(); } await (meta ? unlock() : noVault()); return db; }, pi:() => ({state:Sync.state, at:Sync.at})
  };
})();
