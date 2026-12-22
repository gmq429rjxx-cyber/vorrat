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
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta'); d.createObjectStore('kv'); d.createObjectStore('entries', {keyPath:'id'}); d.createObjectStore('blobs'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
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
            await writeMeta(m); await arm(dek); clear(); done();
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
      let open = false; const fin = async dek => { if (open) return; open = true; stopFace(); await arm(dek); clear(); done(); };
      const face = msg => {
        if (!meta.face) return byCode();
        screen(owl('sleep') + '<h1>Gesperrt</h1><button type="button" class="btn primary" id="v-open">Mit Face ID öffnen</button><button type="button" class="v-link" id="v-code-go">Notfall-Code verwenden</button>' + back);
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
        $v('#v-form').onsubmit = async ev => { ev.preventDefault(); if ($v('#v-inp').value.trim().toUpperCase() !== 'LEEREN') { say('Bitte LEEREN eintippen.'); return; } await raw(['meta', 'kv', 'entries', 'blobs'], 'readwrite', s => { for (const n of ['meta', 'kv', 'entries', 'blobs']) s(n).clear(); }); location.reload(); };
      };
      face('');
    });
  }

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
      '<button type="button" class="btn primary" id="vp-lock">Jetzt sperren</button><button type="button" class="btn" id="vp-code">Neuen Notfall-Code erstellen</button><button type="button" class="btn" id="vp-home">Zurück zum Vorrat</button>',
      root => {
        root.querySelectorAll('#v-gr button').forEach(b => { b.onclick = () => { try { localStorage.setItem('mt-grace', b.dataset.m); } catch (_) {} root.querySelectorAll('#v-gr button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
        root.querySelector('#vp-lock').onclick = () => { try { sessionStorage.setItem('mt-noauto', '1'); } catch (_) {} lock(); }; root.querySelector('#vp-home').onclick = () => chain.then(goBack);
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
