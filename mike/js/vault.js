'use strict';
/* =================================================================
   Tresor: verschlüsselt alle Finanzdaten auf dem Gerät.
   Ein zufälliger 256-Bit-Hauptschlüssel (AES-GCM) sichert jeden Datensatz.
   Er liegt nur verpackt vor: einmal für Face ID (Passkey mit PRF), einmal für den Notfall-Code.
   Offen existiert er nur im Arbeitsspeicher dieser Seite und lässt sich nicht auslesen.
   ================================================================= */
const Vault = (() => {
  const DB = 'mike-tresor', te = new TextEncoder(), td = new TextDecoder(), sub = crypto.subtle;
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  let db = null, key = null, meta = null, chain = Promise.resolve(), hiddenAt = 0;

  /* ---------- Speicher ---------- */
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = ev => { const d = r.result; if (ev.oldVersion < 2) d.createObjectStore('inbox', {keyPath:'id'}); if (ev.oldVersion >= 1) return; d.createObjectStore('meta'); d.createObjectStore('kv'); d.createObjectStore('entries', {keyPath:'id'}); d.createObjectStore('blobs'); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); }; r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('blockiert'));
  });
  const raw = (names, mode, fn) => new Promise((res, rej) => {
    const t = db.transaction(names, mode), out = fn(n => t.objectStore(n));
    t.oncomplete = () => res(out && 'result' in out ? out.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
  const readMeta = () => raw(['meta'], 'readonly', s => s('meta').get('vault'));
  const writeMeta = m => raw(['meta'], 'readwrite', s => { s('meta').put(m, 'vault'); }).then(() => { meta = m; });

  /* ---------- Datensätze ---------- */
  const aad = (store, id) => te.encode('mike/1/' + store + '/' + id);   // bindet jeden Datensatz an seinen Platz: Vertauschen fällt auf
  const isBlob = v => typeof Blob !== 'undefined' && v instanceof Blob;
  async function pack(v){                                              // Form: 4 Byte Länge | Kopf (JSON) | Inhalt
    const blob = isBlob(v.blob), head = te.encode(JSON.stringify(blob ? {b:1, t:v.blob.type} : {})), body = blob ? new Uint8Array(await v.blob.arrayBuffer()) : v.json;
    const u = new Uint8Array(4 + head.length + body.length); new DataView(u.buffer).setUint32(0, head.length); u.set(head, 4); u.set(body, 4 + head.length); return u;
  }
  function unpack(buf){
    const u = new Uint8Array(buf), n = new DataView(u.buffer).getUint32(0), head = JSON.parse(td.decode(u.subarray(4, 4 + n))), body = u.subarray(4 + n);
    return head.b ? new Blob([body], {type:head.t}) : JSON.parse(td.decode(body));
  }
  async function seal(store, id, v){ const iv = rnd(12); return {iv, ct:await sub.encrypt({name:'AES-GCM', iv, additionalData:aad(store, id)}, need(), await pack(v))}; }
  async function open1(store, id, r){ return r === undefined ? undefined : unpack(await sub.decrypt({name:'AES-GCM', iv:r.iv, additionalData:aad(store, id)}, need(), r.ct)); }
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
        await raw(names, 'readwrite', s => { ops.forEach((o, i) => { const st = s(o.n); if (o.clear) st.clear(); else if (o.del) st.delete(o.id); else if (o.n === 'entries') st.put(Object.assign({id:o.id}, enc[i])); else st.put(enc[i], o.id); }); });
      });
      chain = job.catch(() => {}); return job;
    }
    const q = [], px = n => ({get(k){ const o = {n, k}; q.push(o); return o; }, getAll(){ const o = {n, all:true}; q.push(o); return o; }});
    const out = fn(list ? names.map(px) : px(names[0]));
    return chain.then(async () => {
      if (!out || !q.includes(out)) return undefined;
      const r = await raw(names, 'readonly', s => out.all ? s(out.n).getAll() : s(out.n).get(out.k));
      return out.all ? Promise.all(r.map(x => open1(out.n, x.id, x))) : open1(out.n, out.k, r);
    });
  }

  /* ---------- Hauptschlüssel verpacken ---------- */
  const wrapAad = type => te.encode('mike/1/schluessel/' + type);
  async function wrap(dek, kek, type){ const iv = rnd(12); return {iv, ct:await sub.encrypt({name:'AES-GCM', iv, additionalData:wrapAad(type)}, kek, dek)}; }
  const unwrap = async (w, kek, type) => new Uint8Array(await sub.decrypt({name:'AES-GCM', iv:w.iv, additionalData:wrapAad(type)}, kek, w.ct));
  async function arm(dek){ key = await sub.importKey('raw', dek, 'AES-GCM', false, ['encrypt', 'decrypt']); dek.fill(0); }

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
  async function drop(item, blob){
    const id = newItemId(), kp = await sub.generateKey(EC, false, ['deriveBits']), eph = new Uint8Array(await sub.exportKey('raw', kp.publicKey)), k = await boxKey(kp.privateKey, meta.box.pub, eph, meta.box.pub);
    const part = async (n, v) => { const iv = rnd(12); return {iv, ct:await sub.encrypt({name:'AES-GCM', iv, additionalData:aad('inbox-' + n, id)}, k, await pack(v))}; };
    const rec = {id, eph, head:await part('head', {json:te.encode(JSON.stringify(Object.assign({at:new Date().toISOString()}, item)))})}; if (blob) rec.file = await part('file', {blob});
    await raw(['inbox'], 'readwrite', s => { s('inbox').put(rec); });
  }
  const boxCount = () => raw(['inbox'], 'readonly', s => s('inbox').count());
  async function boxRead(){
    const out = [];
    for (const r of await raw(['inbox'], 'readonly', s => s('inbox').getAll())) {
      try { const k = await boxKey(boxPriv, r.eph, r.eph, meta.box.pub), part = async (n, p) => unpack(await sub.decrypt({name:'AES-GCM', iv:p.iv, additionalData:aad('inbox-' + n, r.id)}, k, p.ct)); out.push(Object.assign({id:r.id, file:r.file ? () => part('file', r.file) : null}, await part('head', r.head))); }
      catch (_) { out.push({id:r.id, kind:'kaputt', at:''}); }
    }
    return out.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }
  const boxDelete = id => raw(['inbox'], 'readwrite', s => { s('inbox').delete(id); });

  /* ---------- Oberfläche ---------- */
  const el = () => document.getElementById('vault'), $v = s => el().querySelector(s);
  const owl = m => typeof mikeSVG === 'function' ? mikeSVG(m) : '';
  function screen(html){
    let v = el(); if (!v) { v = document.createElement('div'); v.id = 'vault'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', 'Tresor'); document.body.appendChild(v); }
    v.innerHTML = '<div class="v-in">' + html + '<p class="v-err" id="v-err" role="alert"></p></div>'; document.body.classList.add('v-on'); const a = document.getElementById('app'); if (a) a.inert = true; return v;
  }
  function clear(){ const v = el(); if (v) v.remove(); document.body.classList.remove('v-on'); const a = document.getElementById('app'); if (a) a.inert = false; }
  const say = t => { const e = document.getElementById('v-err'); if (e) e.textContent = t || ''; };
  const why = e => e && e.name === 'NoPrf' ? 'Face ID kann auf diesem Gerät nicht verschlüsseln (nötig: iOS 18.4 oder neuer).' : e && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? 'Face ID wurde abgebrochen.' : 'Das hat nicht geklappt. Bitte nochmal versuchen.';
  const busy = (b, on) => { if (b) b.disabled = on; };
  const back = '<button type="button" class="v-link" id="v-back">Zurück zum Vorrat</button>';
  const goBack = () => { location.href = '../'; };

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
  function setup(){
    return new Promise(done => {
      const start = msg => {
        screen(owl('wave') + '<h1>Deine Finanzen, nur für dich</h1><p>Alles wird auf diesem iPhone verschlüsselt. Öffnen kannst nur du mit Face ID, oder mit einem Notfall-Code auf Papier.</p><button type="button" class="btn primary" id="v-face">Face ID einrichten</button>' + (msg ? '<button type="button" class="btn" id="v-nof">Ohne Face ID, nur mit Code</button>' : '') + back);
        say(msg); $v('#v-back').onclick = goBack;
        const go = async (b, useFace) => {
          busy(b, true); say('');
          try {
            const dek = rnd(32), m = {v:1, at:new Date().toISOString()};
            if (useFace) m.face = await wrapFace(dek, await newFace());
            m.code = await codeSteps(dek, 'Dein Notfall-Code');
            await writeMeta(m); await arm(dek); await ensureBox(); clear(); done();
          } catch (e) { start(why(e)); }
        };
        $v('#v-face').onclick = ev => go(ev.currentTarget, true); if (msg) $v('#v-nof').onclick = ev => go(ev.currentTarget, false);
      };
      start('');
    });
  }
  function unlock(){
    return new Promise(done => {
      let auto = document.visibilityState === 'visible'; try { if (sessionStorage.getItem('mt-noauto')) { auto = false; sessionStorage.removeItem('mt-noauto'); } } catch (_) {}
      let open = false; const fin = async dek => { if (open) return; open = true; stopFace(); await arm(dek); await ensureBox(); clear(); done(); setTimeout(greetInbox, 0); };
      const face = msg => {
        if (!meta.face) return byCode();
        screen(owl('sleep') + '<h1>Gesperrt</h1><button type="button" class="btn primary" id="v-open">Mit Face ID öffnen</button>' + (meta.box ? '<button type="button" class="btn" id="v-drop">Etwas einwerfen</button><p class="v-hint" id="v-cnt"></p>' : '') + '<button type="button" class="v-link" id="v-code-go">Notfall-Code verwenden</button>' + back);
        if (meta.box) { $v('#v-drop').onclick = () => { stopFace(); dropForm(() => face('')); }; boxCount().then(n => { const c = document.getElementById('v-cnt'); if (c) c.textContent = n ? (n === 1 ? '1 Einwurf wartet' : n + ' Einwürfe warten') + ' auf dich' : ''; }); }
        say(msg); $v('#v-back').onclick = goBack; $v('#v-code-go').onclick = () => { stopFace(); byCode(); };
        $v('#v-open').onclick = async ev => { const b = ev.currentTarget; busy(b, true); say(''); try { await fin(await dekFromFace(meta.face)); } catch (e) { say(e && e.name === 'OperationError' ? 'Dieser Face-ID-Schlüssel passt nicht mehr. Nimm den Notfall-Code.' : why(e)); busy(b, false); } };
        /* Beim Öffnen gleich fragen. Lässt das Gerät das ohne Tipp nicht zu, bleibt einfach der Knopf. */
        if (auto) { auto = false; dekFromFace(meta.face).then(fin).catch(() => {}); }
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
          $v('#v-re').onclick = async e2 => { const b2 = e2.currentTarget; busy(b2, true); try { await writeMeta(Object.assign({}, meta, {face:await wrapFace(dek, await newFace())})); await fin(dek); } catch (e) { say(why(e)); busy(b2, false); } };
        };
      };
      const lost = () => {
        screen('<h1>Code verloren</h1><p>Ohne Face ID und ohne Code sind die Daten auf diesem Gerät nicht mehr lesbar. Du kannst den Tresor leeren und danach ein Backup laden.</p><p>Tippe <b>LEEREN</b> ein, um alles auf diesem Gerät zu löschen.</p><form id="v-form" class="stack"><input class="input v-inp" id="v-inp" aria-label="LEEREN eintippen" autocomplete="off" autocapitalize="characters"><button class="btn danger" id="v-ok">Tresor leeren</button></form><button type="button" class="v-link" id="v-f">Abbrechen</button>');
        $v('#v-f').onclick = () => face('');
        $v('#v-form').onsubmit = async ev => { ev.preventDefault(); if ($v('#v-inp').value.trim().toUpperCase() !== 'LEEREN') { say('Bitte LEEREN eintippen.'); return; } await raw(['meta', 'kv', 'entries', 'blobs', 'inbox'], 'readwrite', s => { for (const n of ['meta', 'kv', 'entries', 'blobs', 'inbox']) s(n).clear(); }); location.reload(); };
      };
      if (location.hash === '#einwurf') { history.replaceState(null, '', location.pathname); if (meta.box) { auto = false; dropForm(() => face('')); return; } face('Öffne einmal mit Face ID, dann ist der Briefkasten bereit.'); return; }
      face('');
    });
  }

  /* ---------- Einwerfen (ohne Face ID) ---------- */
  function dropForm(leave, mode, note){
    mode = mode || 'betrag'; let file = null;
    const tabs = [['betrag', 'Betrag'], ['text', 'Nachricht'], ['bon', 'Bon']];
    screen('<h1>Briefkasten</h1><p>Einwerfen geht ohne Face ID. Lesen kann es nur, wer den Tresor öffnet.</p>' +
      '<div class="seg v-seg" role="group" aria-label="Was einwerfen?">' + tabs.map(([k, t]) => '<button type="button" data-k="' + k + '" aria-pressed="' + (k === mode) + '">' + t + '</button>').join('') + '</div>' +
      '<form id="v-form" class="v-form" novalidate>' +
      (mode === 'betrag' ? '<div class="seg v-seg" id="d-type"><button type="button" data-t="expense" aria-pressed="true">Ausgabe</button><button type="button" data-t="income" aria-pressed="false">Einnahme</button></div>' +
        '<label class="field"><span>Betrag in €</span><input class="input v-amt" id="d-amt" inputmode="decimal" autocomplete="off" placeholder="0,00"></label>' +
        '<label class="field"><span>Wo oder wofür</span><input class="input" id="d-mer" autocomplete="off" maxlength="80" placeholder="z. B. Billa"></label>' +
        '<label class="field"><span>Datum</span><input class="input" type="date" id="d-date" value="' + today() + '" max="' + today() + '"></label>' +
        '<label class="field"><span>Notiz (optional)</span><input class="input" id="d-note" autocomplete="off" maxlength="300"></label>'
      : mode === 'text' ? '<label class="field"><span>Nachricht an Mike</span><textarea class="input v-txt" id="d-txt" rows="3" maxlength="600" placeholder="z. B. 45 Tanken gestern"></textarea></label><p class="v-hint">Steht ein Betrag drin, macht Mike später eine Buchung daraus.</p>'
      : '<label class="btn v-file"><span id="d-fn">Bon fotografieren oder wählen</span><input type="file" id="d-file" accept="image/*,application/pdf" class="visually-hidden"></label><label class="field"><span>Notiz (optional)</span><input class="input" id="d-note" autocomplete="off" maxlength="300"></label>') +
      '<p class="v-err" id="v-err" role="status"></p><button class="btn primary" id="v-ok">Einwerfen</button></form><button type="button" class="v-link" id="d-leave">Zum Sperrbildschirm</button>' + back);
    if (note) { const e = document.getElementById('v-err'); e.textContent = note; e.classList.add('v-good'); }
    const bad = t => { document.getElementById('v-err').classList.remove('v-good'); say(t); };
    el().querySelectorAll('[data-k]').forEach(b => { b.onclick = () => dropForm(leave, b.dataset.k); }); $v('#v-back').onclick = goBack; $v('#d-leave').onclick = leave; $v('#v-form').addEventListener('input', () => { document.getElementById('v-err').classList.remove('v-good'); say(''); });
    let type = 'expense'; el().querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { type = b.dataset.t; el().querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    if (mode === 'bon') $v('#d-file').onchange = ev => { file = ev.target.files[0] || null; $v('#d-fn').textContent = file ? '✓ ' + (file.type === 'application/pdf' ? 'PDF' : 'Foto') + ' ausgewählt' : 'Bon fotografieren oder wählen'; };
    $v('#v-form').onsubmit = async ev => {
      ev.preventDefault(); let item; const val = i => { const x = document.getElementById(i); return x ? x.value.trim() : ''; };
      if (mode === 'betrag') { const c = toCents(val('d-amt')); if (!(c > 0 && c < 1e10)) return bad('Bitte einen Betrag eingeben.'); const d = val('d-date'); item = {kind:'betrag', type, amount:c, merchant:val('d-mer'), date:validISO(d) && d <= today() ? d : today(), note:val('d-note')}; }
      else if (mode === 'text') { if (!val('d-txt')) return bad('Bitte etwas schreiben.'); item = {kind:'text', text:val('d-txt'), day:today()}; }
      else { if (!file) return bad('Bitte zuerst einen Bon wählen.'); if (file.size > 20e6) return bad('Die Datei ist zu groß (höchstens 20 MB).'); item = {kind:'bon', name:file.name || 'bon.jpg', note:val('d-note')}; }
      busy($v('#v-ok'), true); try { await drop(item, mode === 'bon' ? file : null); dropForm(leave, mode, '✓ Eingeworfen und verschlossen'); } catch (_) { bad('Das hat nicht geklappt. Ist der Speicher voll?'); busy($v('#v-ok'), false); }
    };
  }

  /* ---------- Leeren (Tresor offen): nichts wird ohne Bestätigung gebucht ---------- */
  let inWork = null;
  function hookSave(){
    if (hookSave.done) return; hookSave.done = true;
    const sv = window.saveEntry, cl = window.closeSheet;
    window.saveEntry = async e => { await sv(e); if (inWork) { const id = inWork; inWork = null; await boxDelete(id); setTimeout(() => openInbox(true), 700); } };
    window.closeSheet = o => { const was = inWork; cl(o); if (was) setTimeout(() => { if (inWork === was) inWork = null; }, 1500); };
  }
  function toBooking(it){
    if (it.kind === 'text') { const p = mikeParse(it.text); if (!p) return null; const off = dayDiff(today(), it.day || today()); if (/\b(gestern|vorgestern|heute)\b/i.test(it.text) || (p.date === today() && !/\d{1,2}\.\s?\d{1,2}\./.test(it.text))) p.date = addDays(p.date, -Math.max(0, off)); p.note = ''; return p; }
    if (it.kind !== 'betrag') return null;
    const g = mikeParse((it.type === 'income' ? '+' : '') + '1 € ' + (it.merchant || '').replace(/\d/g, ' ')) || {};
    return {type:it.type, amount:it.amount, date:it.date, merchant:it.merchant || '', note:it.note || '', catId:g.catId || '', cardId:g.cardId || ''};
  }
  async function openInbox(quiet){
    const list = await boxRead(); if (!list.length) { if (!quiet) toast('Der Briefkasten ist leer'); return; }
    hookSave();
    const head = it => { const p = toBooking(it); return p ? '<b>' + (p.type === 'income' ? 'Einnahme ' : 'Ausgabe ') + money(p.amount) + '</b><p class="note">' + esc([p.merchant, catById(p.catId).name, DAYL.format(parseISO(p.date)), (cardById(p.cardId) || {}).name].filter(Boolean).join(' · ')) + '</p>' + (it.kind === 'text' ? '<p class="note">„' + esc(it.text) + '“</p>' : p.note ? '<p class="note">' + esc(p.note) + '</p>' : '')
      : it.kind === 'bon' ? '<b>Bon</b><p class="note">' + esc([it.note, 'eingeworfen ' + new Date(it.at).toLocaleString('de-AT', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'})].filter(Boolean).join(' · ')) + '</p>'
      : it.kind === 'text' ? '<b>Nachricht</b><p class="note">„' + esc(it.text) + '“</p>' : '<b>Nicht lesbar</b><p class="note">Dieser Einwurf ist beschädigt.</p>'; };
    openSheet('Briefkasten', '<p class="note">' + (list.length === 1 ? '1 Einwurf' : list.length + ' Einwürfe') + '. Gebucht wird erst, wenn du bestätigst.</p>' + list.map((it, i) => '<div class="panel v-item" data-i="' + i + '">' + head(it) + '<div class="v-acts">' + (toBooking(it) ? '<button type="button" class="btn small primary" data-a="ok">Buchen</button><button type="button" class="btn small" data-a="edit">Ändern</button>' : it.kind === 'bon' ? '<button type="button" class="btn small primary" data-a="bon">Bon prüfen</button><button type="button" class="btn small" data-a="hand">Von Hand</button>' : it.kind === 'text' ? '<button type="button" class="btn small primary" data-a="done">Erledigt</button>' : '') + (it.kind === 'text' && !toBooking(it) ? '' : '<button type="button" class="btn small" data-a="del">Verwerfen</button>') + '</div></div>').join(''),
      root => { root.querySelectorAll('[data-a]').forEach(b => { b.onclick = async () => {
        const it = list[+b.closest('.v-item').dataset.i], a = b.dataset.a, p = toBooking(it);
        if (a === 'del' && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Wirklich verwerfen?'; return; }
        b.disabled = true;
        if (a === 'del' || a === 'done') await boxDelete(it.id);
        /* feste Buchungs-ID je Einwurf: selbst bei einem Abbruch dazwischen entsteht nie eine doppelte Buchung */
        else if (a === 'ok') { await saveEntry({id:'box-' + it.id, type:p.type, amount:p.amount, catId:p.catId, cardId:p.cardId, date:p.date, merchant:p.merchant, note:p.note, persons:personsFor(p.merchant), source:'mike'}); await boxDelete(it.id); toast('Gebucht'); }
        else if (a === 'edit' || a === 'hand') { openEntry(null, p || {type:'expense', date:String(it.at).slice(0, 10)}); inWork = it.id; return; }
        else if (a === 'bon') { const f = await it.file(); if (!SET.apiKey) { toast('Dafür fehlt der API-Schlüssel in den Einstellungen. „Von Hand“ geht immer.'); b.disabled = false; return; } inWork = it.id; onReceiptFiles([new File([f], it.name || 'bon.jpg', {type:f.type})]); return; }
        if ((await boxCount()) > 0) openInbox(true); else closeSheet();
      }; }); });
  }
  async function greetInbox(){ if (!(await boxCount())) return; for (let i = 0; i < 100 && !S.ready; i++) await new Promise(r => setTimeout(r, 50)); if (S.ready) openInbox(true); }

  /* ---------- Sperren ---------- */
  const GRACE = [[0, 'sofort'], [1, '1 Min'], [5, '5 Min'], [15, '15 Min']];
  const grace = () => { let v = null; try { v = localStorage.getItem('mt-grace'); } catch (_) {} return v === null ? 5 : Number(v); };
  const lock = () => chain.then(() => location.reload());               // Neu laden wirft den Schlüssel sicher aus dem Speicher
  document.addEventListener('visibilitychange', () => {
    if (!key) return;
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); document.body.classList.add('v-cover'); return; }   // verdeckt auch das Bild im App-Umschalter
    if (Date.now() - hiddenAt > grace() * 60000) lock(); else document.body.classList.remove('v-cover');
  });
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

  function openPanel(){
    openSheet('Tresor',
      '<p class="note">Alles hier ist verschlüsselt. Nur Face ID oder dein Notfall-Code öffnen es.</p>' +
      '<div class="field"><span>Sperren nach dem Verlassen</span><div class="seg" id="v-gr">' + GRACE.map(([m, t]) => '<button type="button" data-m="' + m + '" aria-pressed="' + (m === grace()) + '">' + t + '</button>').join('') + '</div></div>' +
      '<button type="button" class="btn" id="vp-box">Briefkasten leeren</button><button type="button" class="btn primary" id="vp-lock">Jetzt sperren</button><button type="button" class="btn" id="vp-code">Neuen Notfall-Code erstellen</button><button type="button" class="btn" id="vp-home">Zurück zum Vorrat</button>',
      root => {
        root.querySelectorAll('#v-gr button').forEach(b => { b.onclick = () => { try { localStorage.setItem('mt-grace', b.dataset.m); } catch (_) {} root.querySelectorAll('#v-gr button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
        root.querySelector('#vp-lock').onclick = () => { try { sessionStorage.setItem('mt-noauto', '1'); } catch (_) {} lock(); }; root.querySelector('#vp-box').onclick = () => openInbox(); root.querySelector('#vp-home').onclick = () => chain.then(goBack);
        root.querySelector('#vp-code').onclick = async () => {
          let dek; try { if (!meta.face) throw Object.assign(new Error(), {name:'NoFace'}); dek = await dekFromFace(meta.face); } catch (e) { toast(e.name === 'NoFace' ? 'Dafür muss Face ID eingerichtet sein' : why(e)); return; }
          closeSheet(); const w = await codeSteps(dek, 'Dein neuer Notfall-Code'); await writeMeta(Object.assign({}, meta, {code:w})); dek.fill(0); clear(); toast('Neuer Code gilt ab jetzt, der alte nicht mehr');
        };
      });
  }
  return {
    tx, openPanel, lock, idle: () => chain,
    async open(){ if (!db) { db = await openDb(); meta = await readMeta(); } await (meta ? unlock() : setup()); return db; }
  };
})();
