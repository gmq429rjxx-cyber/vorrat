// Eine App: gemeinsame Bewegung und Mikes Zuhause. Lädt vor allem anderen, damit das dunkle Zimmer beim Schwenk schon da ist.
'use strict';
/* ================= Eine App: Bewegung, gilt wortgleich für Vorrat und Finanzen =================
   Federn starten beim aktuellen Wert, übernehmen das Tempo des Fingers und lassen sich jederzeit umlenken. */
const Eins = (() => {
  const calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  class Feder {
    constructor(x, on, resp = .36, eps = .001){ Object.assign(this, {x, to:x, v:0, on, resp, eps, raf:0, done:null}); }
    halt(){ cancelAnimationFrame(this.raf); this.raf = 0; }
    set(x){ this.halt(); this.x = this.to = x; this.v = 0; this.on(x); }
    ende(){ this.halt(); this.x = this.to; this.v = 0; this.on(this.x); const f = this.done; this.done = null; if (f) f(); }
    go(to, v, done){
      this.to = to; if (v != null) this.v = v; this.done = done || null;
      if (calm()) { this.ende(); return; }
      if (this.raf) return;
      let last = performance.now();
      const step = t => {
        const dt = clamp((t - last) / 1000, 0, .034), k = (2 * Math.PI / this.resp) ** 2, c = 4 * Math.PI / this.resp; last = t;
        for (let i = 0; i < 4; i++) { this.v += (k * (this.to - this.x) - c * this.v) * dt / 4; this.x += this.v * dt / 4; }
        if (Math.abs(this.to - this.x) < this.eps && Math.abs(this.v) < this.eps * 25) { this.ende(); return; }
        this.on(this.x); if (this.raf) this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    }
  }
  function tick(){       // kurzer Impuls: iPhone über einen versteckten Schalter, sonst vibrate
    try {
      if (navigator.vibrate && navigator.vibrate(6)) return;
      const l = document.createElement('label'), i = document.createElement('input');
      l.setAttribute('aria-hidden', 'true'); l.style.display = 'none'; i.type = 'checkbox'; i.setAttribute('switch', '');
      l.appendChild(i); document.head.appendChild(l); l.click(); l.remove();
    } catch (_) {}
  }
  /* ---------- Leiste ---------- */
  function leiste(pill, tones, pick){
    const tabs = [...pill.querySelectorAll('.tab')], n = tabs.length - 1, sp = tabs.map(b => b.querySelector('span')); let W = 0, L = [], now = 0, moving = false;
    const ind = document.createElement('i'); ind.className = 'ind'; pill.prepend(ind);
    const breit = p => { let a = 0; L.forEach((l, i) => { a += Math.max(0, 1 - Math.abs(i - p)) * (l + 50); }); return a; };
    const zeig = x => {
      if (!W) return; const p = clamp(x, 0, n), aw = breit(p), base = (W - aw) / n, i = Math.min(n - 1, Math.floor(p)), f = p - i;
      tabs.forEach((b, j) => { const w = Math.max(0, 1 - Math.abs(j - p)); b.style.width = (base + w * (aw - base)).toFixed(2) + 'px'; sp[j].style.width = (w * L[j]).toFixed(2) + 'px'; sp[j].style.marginLeft = (w * 7).toFixed(2) + 'px'; sp[j].style.opacity = clamp(w * 2 - 1, 0, 1); });
      ind.style.width = aw.toFixed(2) + 'px'; ind.style.transform = 'translate3d(' + (p * base + (x - p) * 14).toFixed(2) + 'px,0,0) scale(' + lift.x.toFixed(4) + ')';
      document.body.style.setProperty('--tc', f ? 'color-mix(in oklab,var(' + tones[i] + ') ' + ((1 - f) * 100).toFixed(1) + '%,var(' + tones[i + 1] + '))' : 'var(' + tones[i] + ')');
    };
    const lift = new Feder(1, () => zeig(s.x), .3), s = new Feder(0, zeig, .36);
    const mess = () => { const w = pill.clientWidth - 10; if (w <= 0) return; pill.classList.add('js'); W = w; L = sp.map(e => e.scrollWidth); zeig(s.x); };
    /* Finger */
    const bei = x => { const r = pill.getBoundingClientRect(), aw = breit(clamp(s.x, 0, n)), q = (x - r.left - 5 - aw / 2) / ((W - aw) / n); return q < 0 ? q / (1 - q * 2.5) : q > n ? n + (q - n) / (1 + (q - n) * 2.5) : q; };
    let id = null, x0 = 0, off = 0, zug = false, h = [];
    pill.addEventListener('pointerdown', e => { if (e.button) return; id = e.pointerId; x0 = e.clientX; zug = false; h = []; lift.go(1.04); });
    addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      if (!zug) { if (Math.abs(e.clientX - x0) < 9) return; zug = moving = true; try { pill.setPointerCapture(id); } catch (_) {} off = s.x - bei(e.clientX); if (Math.abs(off) > .7) off = 0; }
      const q = bei(e.clientX) + off; off *= .96; h.push([e.timeStamp, q]); if (h.length > 6) h.shift(); s.set(q);
      const i = clamp(Math.round(q), 0, n); if (i !== now) { now = i; tick(); pick(i, true); }
    });
    const los = e => {
      if (e.pointerId !== id) return; id = null; lift.go(1); if (!zug) return; moving = false;
      const a = h[0], b = h[h.length - 1], v = a && b !== a ? (b[1] - a[1]) / Math.max(16, b[0] - a[0]) * 1000 : 0, i = clamp(Math.round(s.x + v * .12), 0, n);
      const c = ev => { ev.stopPropagation(); ev.preventDefault(); }; pill.addEventListener('click', c, {capture:true, once:true}); setTimeout(() => pill.removeEventListener('click', c, {capture:true}), 80);
      now = i; pick(i, false); s.go(i, clamp(v, -30, 30));
    };
    addEventListener('pointerup', los); addEventListener('pointercancel', los);
    if (window.ResizeObserver) new ResizeObserver(mess).observe(pill); else addEventListener('resize', mess); mess(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(mess);
    return {to(i, instant){ if (moving) return; now = i; if (instant) s.set(i); else s.go(i); }, get at(){ return now; }};
  }
  /* Neue Seite kommt aus der Richtung, in die der Reiter wandert */
  let nt = 0;
  function slide(v, dir){
    v.style.animation = 'none'; if (calm()) return;
    v.classList.add('neu'); clearTimeout(nt); nt = setTimeout(() => v.classList.remove('neu'), 900);
    if (v.animate) v.animate([{opacity:0, transform:'translate3d(' + Math.sign(dir) * 26 + 'px,' + (dir ? 0 : 8) + 'px,0)'}, {opacity:1, transform:'none'}], {duration:300, easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  /* ---------- Blatt: kommt als Feder, folgt dem Finger, nach unten schließt es ---------- */
  function blatt(wrap, sh, schliess){
    const scrim = wrap.querySelector('.scrim'), h = () => Math.max(1, sh.offsetHeight);
    const f = new Feder(0, y => { sh.style.transform = y > .5 ? 'translate3d(0,' + y.toFixed(1) + 'px,0)' : ''; scrim.style.opacity = clamp(1 - y / h(), 0, 1); }, .36, .4);
    let d = null, t = 0;
    sh.addEventListener('touchstart', e => { if (wrap.classList.contains('closing') || e.touches.length > 1 || e.target.closest('input,select,textarea,.swipe,.stepper')) { d = null; return; } const p = e.touches[0]; d = {x:p.clientX, y:p.clientY, kopf:!!e.target.closest('.sheet-grip,.sheet-head'), an:false, aus:false, h:[]}; }, {passive:true});
    sh.addEventListener('touchmove', e => {
      if (!d || d.aus) return; const p = e.touches[0], dx = p.clientX - d.x, dy = p.clientY - d.y;
      if (!d.an) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; if (Math.abs(dx) > Math.abs(dy) || dy < 0 || !(d.kopf || sh.scrollTop <= 0)) { d.aus = true; return; } d.an = true; d.y = p.clientY; }
      if (e.cancelable) e.preventDefault(); const y = Math.max(0, p.clientY - d.y); f.set(y); d.h.push([y, performance.now()]); while (d.h.length > 2 && performance.now() - d.h[0][1] > 90) d.h.shift();
    }, {passive:false});
    const los = () => { if (!d || !d.an) { d = null; return; } const a = d.h[0], b = d.h[d.h.length - 1], v = a && b !== a ? (b[0] - a[0]) / Math.max(1, b[1] - a[1]) * 1000 : 0; d = null; if (f.x + v * .1 > h() * .4 || v > 1100) schliess(v); else f.go(0, v); };
    sh.addEventListener('touchend', los, {passive:true}); sh.addEventListener('touchcancel', los, {passive:true});
    return {
      rein(neu){ clearTimeout(t); wrap.classList.remove('closing'); sh.scrollTop = 0; if (neu && !f.raf) { f.x = h(); f.on(f.x); } f.resp = .36; f.go(0); },
      raus(v, done){ wrap.classList.add('closing'); f.resp = .28; let ok = false; const fin = () => { if (ok) return; ok = true; clearTimeout(t); if (!wrap.classList.contains('closing')) return; f.halt(); sh.style.transform = ''; scrim.style.opacity = ''; done(); }; f.go(h() + 30, v || 0, fin); t = setTimeout(fin, 480); }
    };
  }
  /* ---------- Heller Knopf in .seg gleitet zur neuen Wahl ---------- */
  const wahl = g => g.querySelector(':scope>[aria-pressed="true"]') || (i => i && i.nextElementSibling)(g.querySelector(':scope>input:checked'));
  document.addEventListener('click', e => {
    const g = e.target.closest && e.target.closest('.seg'); if (!g || calm()) return; const a = wahl(g); if (!a) return;
    const r = a.getBoundingClientRect(), nr = [...document.querySelectorAll('.seg')].indexOf(g);
    requestAnimationFrame(() => {
      const z = g.isConnected ? g : document.querySelectorAll('.seg')[nr], b = z && wahl(z); if (!b) return; const q = b.getBoundingClientRect(), o = z.getBoundingClientRect(); if (Math.abs(q.left - r.left) < 2 || Math.abs(q.top - r.top) > 60) return;
      z.querySelectorAll('.gleit').forEach(x => x.remove()); const i = document.createElement('i'); i.className = 'gleit'; Object.assign(i.style, {left:q.left - o.left + z.scrollLeft + 'px', top:q.top - o.top + 'px', width:q.width + 'px', height:q.height + 'px', transformOrigin:'0 0'}); z.prepend(i); z.classList.add('zieht');
      i.animate([{transform:'translateX(' + (r.left - q.left) + 'px) scaleX(' + r.width / q.width + ')'}, {transform:'none'}], {duration:300, easing:'cubic-bezier(.2,.9,.25,1)'}).onfinish = () => { i.remove(); if (!z.querySelector('.gleit')) z.classList.remove('zieht'); };
    });
  }, true);
  return {calm, Feder, leiste, slide, blatt, tick};
})();
/* ================= Mikes Zuhause: links die Speis, rechts das Zimmer mit dem Sparglas =================
   Beide Startseiten zeichnen dasselbe Haus. Der Wechsel schwenkt nur den Blick, das Fenster in der Mitte bleibt dasselbe. */
const RB = '💨 🪥 👶 🧻 🧴 🧼 🧽 🗑 🔋 🕯 💡 💊 🐱 🐶 🌭 🍨 🧋 🍲 🫙 🥫 🍬 🍪 🍫 🍿 🥨 🍰 🍮 🌾 🥜 🥥 🥣 🥛 🧀 🍝 🍜 🍕 🍟 🍗 🥓 🥩 🐟 🧂 🌿 🫒 🧃 🥤 💧 ☕ 🍵 🍺 🍾 🍷 🥃 🍞 🥐 🥖 🫓 🍚 🫘 🫛 🌽 🍯 🥔 🧅 🧄 🥕 🍅 🥒 🫑 🌶 🥬 🥦 🍄 🥑 🫚 🍆 🎃 🍓 🫐 🍇 🍌 🍎 🍊 🍋 🍐 🍑 🍍 🍉 🥭 🥝 🍒 🧈 🥚 🍼 🧊 🐾 🍳 🪴 📦 📚 🪙'.split(' '), RB_C = 12, RB_R = Math.ceil(RB.length / RB_C);
const Speis = (() => {
  const HELL_BIS = [16, 17, 18, 19, 20, 21, 21, 20, 19, 18, 16, 16];       // ab dieser Stunde ist Abend
  const zeit = d => { const h = d.getHours(); return h < 5 || h >= 22 ? 'nacht' : h < 9 ? 'morgen' : h < HELL_BIS[d.getMonth()] ? 'tag' : 'abend'; };
  const jahr = d => ['winter', 'fruehling', 'sommer', 'herbst'][Math.floor((d.getMonth() + 1) % 12 / 3)];
  const knall = d => d.getMonth() === 11 && d.getDate() === 31 && d.getHours() >= 17 || d.getMonth() === 0 && d.getDate() === 1 && d.getHours() < 3;
  const sauber = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  function bild(e, w){
    const i = RB.indexOf(String(e || '').replace(/\uFE0F/g, ''));
    return i < 0 ? '<i class="rb wort" style="width:' + w + 'px;height:' + w + 'px;font-size:' + Math.round(w * .78) + 'px">' + sauber(e || '📦') + '</i>'
      : '<i class="rb" style="width:' + w + 'px;height:' + w + 'px;background-position:' + ((i % RB_C) / (RB_C - 1) * 100).toFixed(3) + '% ' + (Math.floor(i / RB_C) / (RB_R - 1) * 100).toFixed(3) + '%"></i>';
  }
  /* boden: Höhe, auf der das Ding steht. akt: Attribut, das den Tipp auslöst */
  const ding = o => '<button type="button" class="ding' + (o.cls ? ' ' + o.cls : '') + '" ' + o.akt + ' aria-label="' + sauber(o.name) + '" style="left:' + o.x + 'px;top:' + (o.boden - o.w + 2) + 'px;width:' + o.w + 'px">' + (o.zettel ? '<span class="zettel' + (o.rot ? ' rot' : '') + '">' + sauber(o.zettel) + '</span>' : '') + bild(o.e, o.w) + '</button>';
  const VERT = [40, 96, 152, 208, 264, 320, 376, 432, 488, 544, 600, 656, 712, 768].map(x => 'M' + x + ' 234v86').join('');
  const lampe = (x, c) => '<path d="M' + x + '-200v268" stroke="#1d1626" stroke-width="3"/><path d="M' + (x - 28) + ' 90q4-24 28-24t28 24z" fill="' + c + '"/><ellipse cx="' + x + '" cy="91" rx="13" ry="5" fill="#ffe9b0"/><circle class="schein" cx="' + x + '" cy="118" r="155" fill="url(#hs-l)"/>';
  function haus(d){
    return '<svg viewBox="0 0 804 400" aria-hidden="true"><defs><linearGradient id="hs-h" x1="0" y1="0" x2="0" y2="1"><stop class="hi1" offset="0"/><stop class="hi2" offset="1"/></linearGradient>' +
      '<radialGradient id="hs-l"><stop offset="0" stop-color="#ffd58a" stop-opacity=".72"/><stop offset=".45" stop-color="#ffb765" stop-opacity=".24"/><stop offset="1" stop-color="#ffb765" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="hs-s" x1="1" y1="0" x2=".2" y2="1"><stop offset=".1" stop-color="#ffe0a3" stop-opacity="0"/><stop offset=".45" stop-color="#ffe0a3"/><stop offset="1" stop-color="#ffe0a3" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="hs-g" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".3" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity=".2"/></linearGradient>' +
      '<clipPath id="hs-f"><rect x="324" y="92" width="156" height="132" rx="4"/></clipPath><clipPath id="hs-k"><path d="M640 236q-12 6-12 20v44q0 14 14 14h72q14 0 14-14v-44q0-14-12-20z"/></clipPath></defs>' +
      '<rect class="wand" y="-200" width="804" height="600"/><path class="wand2" d="M0 232h804v90H0z"/><path class="kante" d="M0 229h804v5H0z" opacity=".55"/><path d="' + VERT + '" stroke="#000" stroke-opacity=".1" stroke-width="2"/>' +
      '<rect x="314" y="82" width="176" height="152" rx="8" class="holz"/><rect x="324" y="92" width="156" height="132" fill="url(#hs-h)"/>' +
      '<g clip-path="url(#hs-f)"><circle class="sonne" cx="440" cy="126" r="16" fill="#fff6d8"/><g class="mond"><circle cx="440" cy="124" r="15" fill="#f4efd8"/><circle cx="433" cy="120" r="13" fill="#141a40"/></g><path class="sterne" d="M346 112h.1M374 130h.1M392 106h.1M462 150h.1M356 152h.1" stroke="#fff" stroke-width="3" stroke-linecap="round"/>' +
      '<path class="hang" d="M320 206q34-34 66-14 30-30 60-6 20-10 40 2v44H320z"/><path class="baum" d="M340 200l9-24 9 24zM354 204l7-18 7 18z"/><path d="M420 190h26v16h-26z" fill="#a9715c"/><path class="dach" d="M416 191l17-13 17 13z"/><path d="M429 195h7v7h-7z" fill="#ffd774"/></g>' +
      '<path class="holz" d="M399 92h7v132h-7zM324 154h156v6H324z"/><path class="kante" d="M304 230h196v9H304z"/><path class="sims" d="M308 226h188v5H308z"/><path class="strahl" d="M330 100L60 400h210L480 224z" fill="url(#hs-s)"/>' +
      '<path class="holz" d="M16 184h274v11H16zM700 184h92v9h-92z"/><path class="kante" d="M16 195h274v5H16zM44 200h10l-10 18zM262 200h-10l10 18zM700 193h92v4h-92zM712 197h9l-9 14zM780 197h-9l9 14z"/>' +
      '<path class="holz" d="M0 318h804v30H0z"/><path class="kante" d="M0 344h804v56H0z"/><path d="M0 318h804v4H0z" fill="#fff" opacity=".16"/>' + lampe(150, '#c9543f') + lampe(660, '#4d8f86') +
      '<g transform="translate(528 118)"><rect width="62" height="68" rx="6" fill="#fbf7ee"/><path d="M0 6q0-6 6-6h50q6 0 6 6v13H0z" fill="#c9543f"/><text x="31" y="14" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">' + d.toLocaleDateString('de-AT', {month:'short'}) + '</text><text x="31" y="53" text-anchor="middle" font-size="31" font-weight="800" fill="#33283a">' + d.getDate() + '</text></g>' +
      '<g clip-path="url(#hs-k)"><rect class="muenzen" x="620" y="236" width="120" height="80" fill="#e4a93f"/><path class="muster" d="' + Array.from({length:9}, (_, i) => 'M' + (632 + (i % 2) * 6) + ' ' + (311 - i * 9) + 'h22m6 0h22m6 0h22').join('') + '" stroke="#f9d984" stroke-width="3" fill="none"/></g>' +
      '<path d="M640 236q-12 6-12 20v44q0 14 14 14h72q14 0 14-14v-44q0-14-12-20z" fill="url(#hs-g)" stroke="#fff" stroke-opacity=".5" stroke-width="2"/><rect x="636" y="226" width="84" height="12" rx="5" class="holz"/><g class="schild"><rect x="648" y="280" width="60" height="22" rx="3" fill="#fff3c4"/><text x="678" y="296" text-anchor="middle" font-size="13" font-weight="700" fill="#5a3a00"></text></g>' +
      '<g transform="translate(566 280)"><path d="M4 38L0 4l48-4 4 38z" fill="#e6dfd2"/><path d="M6 38L8 0l46 3-2 35z" fill="#fffaf0"/><path d="M14 11h30M14 18h24M14 25h30" stroke="#b9b0a4" stroke-width="2.4"/></g></svg>';
  }
  function wetter(d){
    if (knall(d)) return ['#ffd166', '#ef6f9f', '#7fd8ff'].map((c, i) => '<i class="rakete" style="--c:' + c + ';left:' + [26, 84, 128][i] + 'px;top:' + [38, 24, 52][i] + 'px;animation-delay:' + i * .9 + 's"></i>').join('');
    const j = jahr(d); if (j === 'sommer') return '';
    return Array.from({length:j === 'winter' ? 18 : 7}, (_, i) => '<i class="flocke" style="left:' + (i * 37) % 156 + 'px;scale:' + (.5 + (i % 4) * .2) + ';animation-duration:' + (4 + i % 5) * (j === 'winter' ? 1 : 1.7) + 's;animation-delay:' + -i * .9 + 's"></i>').join('');
  }
  /* raum: 'v' oder 'f'. innen: Dinge und Tippflächen. eule: Attribut für den Tipp auf Mike */
  function html(raum, innen, eule){
    const d = new Date();
    return '<div class="szene ' + raum + '" data-zeit="' + zeit(d) + '" data-jahr="' + jahr(d) + '" data-tag="' + d.getDate() + '"><div class="haus">' + haus(d) + '<div class="scheibe" aria-hidden="true">' + wetter(d) + '</div><div class="dinge">' + innen + '</div><div class="aus"></div><button type="button" class="eule" ' + eule + ' aria-label="Mike fragen"></button></div></div>';
  }
  const S = () => document.querySelector('.szene');
  const neu = (e, k, t) => { if (!e || Eins.calm()) return; e.classList.remove(k); void e.offsetWidth; e.classList.add(k); setTimeout(() => e.classList.remove(k), t); };
  /* Uhrzeit und Datum können sich ändern, während die App offen ist */
  const frisch = () => { const s = S(), d = new Date(); if (!s) return false; if (s.dataset.tag !== String(d.getDate()) || s.dataset.jahr !== jahr(d) || !!s.querySelector('.rakete') !== knall(d)) return false; s.dataset.zeit = zeit(d); return true; };
  function laune(m){ const e = document.querySelector('.szene .eule'); if (e && e.dataset.m !== m) { e.dataset.m = m; e.innerHTML = mikeSVG(m, 'nogear'); } }
  function konfetti(x, y){
    const h = document.querySelector('.szene .haus'); if (!h || Eins.calm()) return;
    for (let i = 0; i < 24; i++) { const k = document.createElement('i'); k.className = 'konf'; k.style.cssText = 'left:' + x + 'px;top:' + y + 'px;background:' + ['#F2C14E', '#EE7CA2', '#5BC2A9', '#7F9FEA', '#B58CF2'][i % 5] + ';--a:' + (Math.cos(i * 2.4) * (50 + i * 4)).toFixed(0) + 'px;--b:' + (-40 + Math.sin(i * 2.4) * (60 + i * 3)).toFixed(0) + 'px'; h.append(k); setTimeout(() => k.remove(), 1150); }
  }
  /* Etwas fliegt: von (x,y) nach (zx,zy) */
  function flug(e, w, x, y, zx, zy, warte, fertig){
    const h = document.querySelector('.szene .haus'); if (!h || Eins.calm()) { if (fertig) fertig(); return; }
    const t = document.createElement('div'); t.className = 'flieger'; t.style.cssText = 'left:' + x + 'px;top:' + y + 'px'; t.innerHTML = bild(e, w); h.append(t);
    const a = t.animate ? t.animate([{transform:'none'}, {transform:'translate(' + (zx - x) * .35 + 'px,' + (Math.min(0, zy - y) - 105) + 'px) rotate(50deg)', offset:.45}, {transform:'translate(' + (zx - x) + 'px,' + (zy - y) + 'px) rotate(200deg) scale(.3)', opacity:.5}], {duration:760, delay:warte || 0, fill:'both', easing:'cubic-bezier(.4,0,.7,1)'}) : null;
    const zu = () => { t.remove(); if (fertig) fertig(); }; if (a) a.onfinish = zu; else zu();
  }
  function glas(pct, text){ const s = S(); if (!s) return; const p = pct == null ? 0 : Math.max(0, Math.min(100, pct)); s.style.setProperty('--fuell', (80 - 78 * p / 100).toFixed(1) + 'px'); s.querySelector('.schild text').textContent = text; }
  const mass = () => document.documentElement.style.setProperty('--sz', (Math.min(document.documentElement.clientWidth || innerWidth, 560) / 402).toFixed(4));
  mass(); addEventListener('resize', mass);
  const oben = () => document.body && document.body.classList.toggle('ganzoben', scrollY < 30); addEventListener('scroll', oben, {passive:true}); if (document.body) oben(); else addEventListener('DOMContentLoaded', oben);
  return {html, ding, bild, laune, konfetti, flug, glas, frisch, neu, zeit:() => zeit(new Date()), hopp:e => { neu(e, 'hopp', 560); Eins.tick(); }, freu:() => neu(document.querySelector('.szene .eule'), 'freu', 1500)};
})();
/* Nur Finanzen: Dieses Skript steht im Kopf. Sobald der Platz fürs Zimmer da ist, kommt das dunkle Zimmer hinein, noch vor dem ersten Bild. Mike kommt vom Bild der Vorratsseite, sonst zeichnet ihn eins.js gleich nach. */
const heimFrueh = R => {
  const h = location.hash.slice(1); R.hidden = !!h && ['eintraege', 'budgets', 'statistik', 'karten', 'fixkosten'].includes(h);
  R.innerHTML = Speis.html('f', '', 'data-act="assistant"') + '<section class="home-hi"></section>'; R.querySelector('.szene').classList.add('zu'); Speis.glas(0, '?');
  try { const t = document.createElement('template'); t.innerHTML = (JSON.parse(localStorage.getItem('vorrat_start') || '{}') || {}).r || ''; const m = t.content.querySelector('.eule>svg.mike'); if (m) R.querySelector('.eule').append(m); } catch (_) {} };
new MutationObserver((_, o) => { const R = document.getElementById('raum'); if (R) { o.disconnect(); heimFrueh(R); } }).observe(document.documentElement, {childList:true, subtree:true});
