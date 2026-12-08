/* assistant-shell.js - Gemini (Google AI Studio) assistant that lives in the shell pages, never inside a book.
   Modes: window.ASSIST_MODE = 'home' (index.html: finds lessons, tasks, exams) or 'frame' (ask.html / lesson.html:
   answers about the book open in the frame). Same-origin only. The key is pasted once per device and stays in this
   browser (localStorage). Only text is sent (never page images). Student names are replaced before sending. */
(function () {
  if (window.__AS) return; window.__AS = 1;
  var MODE = window.ASSIST_MODE || 'frame';
  var KEYK = 'yashta-gemini-key-v1', MODK = 'yashta-gemini-model-v1', POSK = 'yashta-gemini-pos-v1';
  var BASE = 'https://generativelanguage.googleapis.com/v1beta/';
  var S = { tok: 0, aud: null, items: [], busy: false };
  function $(i) { return document.getElementById(i); }
  function el(t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; }
  function key() { try { return localStorage.getItem(KEYK) || ''; } catch (e) { return ''; } }
  function setKey(v) { try { if (v) localStorage.setItem(KEYK, v); else localStorage.removeItem(KEYK); } catch (e) {} }
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function scrub(t) {
    return String(t == null ? '' : t).replace(/\b(Ara|Vina|Fina)\b/gi, function (m) { return /^a/i.test(m) ? 'Student A' : 'Student B'; })
      .replace(/ئارا/g, 'Student A').replace(/فينا|ڤینا/g, 'Student B');
  }

  function unscrub(t) { return String(t == null ? '' : t).replace(/Student A/g, 'Ara').replace(/Student B/g, 'Vina'); }

  /* ---------- UI ---------- */
  var css = '#asb{position:fixed;z-index:2147483000;width:46px;height:46px;border-radius:50%;border:2px solid #fff;background:#1a73e8;color:#fff;box-shadow:0 2px 8px rgba(0,0,0,.35);padding:0;touch-action:none;opacity:.92}' +
    '#asb svg{width:24px;height:24px;display:block;margin:auto}' +
    '#asp{position:fixed;left:0;right:0;bottom:0;z-index:2147483001;max-height:48vh;background:#fff;border-top:3px solid #1a73e8;display:none;flex-direction:column;box-shadow:0 -6px 20px rgba(0,0,0,.2);font:16px/1.4 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:#111}' +
    '#asp.on{display:flex}' +
    '#asp .h{display:flex;gap:6px;align-items:center;padding:6px 10px;border-bottom:1px solid #ddd}#asp .h b{flex:1;font-size:16px}' +
    '#asp button.k{min-height:40px;padding:6px 10px;font-size:15px;border:1px solid #bbb;border-radius:10px;background:#f4f4f4;color:#111}' +
    '#asp button.p{background:#1a73e8;color:#fff;border-color:#1a73e8}' +
    '#asp .key{padding:8px 10px;border-bottom:1px solid #ddd;background:#fffbe8;font-size:14px}' +
    '#asp .key input{width:100%;box-sizing:border-box;font-size:16px;padding:10px;border:2px solid #ccc;border-radius:10px;margin:6px 0}' +
    '#asp .q{display:flex;gap:6px;padding:6px 10px;flex-wrap:wrap}#asp .q button{flex:1 1 0}' +
    '#asp .m{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 10px;min-height:60px}' +
    '#asp .u{background:#e8f0fe;border-radius:10px;padding:8px 10px;margin:6px 0}' +
    '#asp .a{background:#f4f6f8;border-radius:10px;padding:8px 10px;margin:6px 0;white-space:pre-line}' +
    '#asp .a.rd{border-left:5px solid #f29900;background:#fff4e0}' +
    '#asp .t{display:block;font-size:12.5px;color:#566;margin-bottom:3px}' +
    '#asp .go{display:block;width:100%;text-align:start;margin:6px 0 0;min-height:44px;padding:8px 10px;border:2px solid #1a73e8;border-radius:10px;background:#fff;color:#0b57d0;font-size:16px}' +
    '#asp .f{display:flex;gap:6px;padding:8px 10px;border-top:1px solid #ddd}#asp .f input{flex:1;min-width:0;font-size:16px;padding:10px;border:2px solid #ccc;border-radius:10px}';
  var st = el('style'); st.textContent = css; document.head.appendChild(st);

  var btn = el('button'); btn.id = 'asb'; btn.type = 'button'; btn.setAttribute('aria-label', 'Assistant');
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9z"/><path fill="#fff" opacity=".8" d="M18.5 14l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/></svg>';
  var pos = null; try { pos = JSON.parse(lsGet(POSK) || 'null'); } catch (e) {}
  function place(x, y) { btn.style.left = x + 'px'; btn.style.top = y + 'px'; }
  function clampPos(x, y) { return [Math.max(4, Math.min(innerWidth - 50, x)), Math.max(4, Math.min(innerHeight - 50, y))]; }
  var p0 = pos ? clampPos(pos[0], pos[1]) : [innerWidth - 58, innerHeight - 140]; place(p0[0], p0[1]);
  var drag = null;
  btn.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, l: btn.offsetLeft, t: btn.offsetTop, m: false }; try { btn.setPointerCapture(e.pointerId); } catch (x) {} });
  btn.addEventListener('pointermove', function (e) { if (!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 8) drag.m = true; if (drag.m) { var c = clampPos(drag.l + dx, drag.t + dy); place(c[0], c[1]); } });
  btn.addEventListener('pointerup', function () { if (!drag) return; var m = drag.m; drag = null; if (m) lsSet(POSK, JSON.stringify([btn.offsetLeft, btn.offsetTop])); else toggle(); });
  btn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });

  var P = el('div'); P.id = 'asp'; P.setAttribute('role', 'dialog'); P.setAttribute('aria-label', 'Assistant');
  P.innerHTML = '<div class="h"><b id="ast">Assistant</b><button class="k" id="askey" type="button">Key</button><button class="k" id="asstop" type="button">Stop</button><button class="k" id="asx" type="button">Close</button></div>' +
    '<div class="key" id="askb"><span>To use the assistant, paste your Google AI Studio key once. It stays on this device only.</span><input id="aski" type="password" autocomplete="off" placeholder="Key"><button class="k p" id="asks" type="button">Save key</button></div>' +
    '<div class="q" id="asq"></div><div class="m" id="asm"></div>' +
    '<div class="f"><input id="asi" type="text" autocomplete="off"><button class="k p" id="assend" type="button">Ask</button></div>';
  document.body.appendChild(btn); document.body.appendChild(P);
  $('asi').placeholder = MODE === 'home' ? 'Ask about lessons, tasks, exams' : 'Ask about this book';
  if (MODE === 'frame') {
    var q = $('asq');
    [['Read highlighted', 'marked'], ['Read definitions', 'defs']].forEach(function (a) {
      var b = el('button', 'k', a[0]); b.type = 'button'; b.addEventListener('click', function () { add('u', a[0]); readLocal(a[1]); }); q.appendChild(b);
    });
  } else $('asq').style.display = 'none';

  function add(cls, text, tag) { var d = el('div', cls); if (tag) d.appendChild(el('span', 't', tag)); d.appendChild(document.createTextNode(text)); var m = $('asm'); m.appendChild(d); m.scrollTop = m.scrollHeight; return d; }
  function status() { var k = key(); $('askb').style.display = k ? 'none' : 'block'; $('askey').style.display = k ? 'inline-block' : 'none'; $('ast').textContent = 'Assistant'; }
  function toggle() { if (P.classList.contains('on')) close(); else { P.classList.add('on'); status(); if (!$('asm').childNodes.length) add('a', MODE === 'home' ? 'Ask me where a lesson is, what is due, or when an exam is.' : 'Ask about this book, or tap "Read highlighted" or "Read definitions".', 'Assistant'); } }
  function close() { stop(); P.classList.remove('on'); }
  function stop() { S.tok++; if (S.aud) { try { S.aud.pause(); } catch (e) {} S.aud = null; } try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {} }
  $('asx').addEventListener('click', close); $('asstop').addEventListener('click', stop);
  $('askey').addEventListener('click', function () { setKey(''); lsSet(MODK, ''); status(); });
  $('asks').addEventListener('click', function () { var v = $('aski').value.trim(); if (!v) return; setKey(v); $('aski').value = ''; status(); add('a', 'The key is saved on this device.', 'Assistant'); });
  function send() { var v = $('asi').value; $('asi').value = ''; ask(v); }
  $('assend').addEventListener('click', send); $('asi').addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });

  /* ---------- Gemini ---------- */
  function errText(st, msg) {
    if (st === 400 && /API key/i.test(msg || '')) return 'The key was not accepted. Tap "Key" and paste it again.';
    if (st === 401 || st === 403) return 'The key was not accepted. Tap "Key" and paste it again.' + (msg ? ' ' + msg : '');
    if (st === 429) return 'Too many requests, or the free limit is used up. Try again later.' + (msg ? ' ' + msg : '');
    if (st === 503 || st === 500) return 'Google is busy right now. Try again in a minute.';
    if (st) return 'The assistant answered with an error (' + st + ').' + (msg ? ' ' + msg : '');
    return 'Could not reach the assistant. Check the internet and try again.';
  }
  function call(method, path, body) {
    var st = 0;
    return fetch(BASE + path, { method: method, headers: { 'x-goog-api-key': key(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { st = r.status; return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) {} return { ok: r.ok, st: st, j: j, t: t }; }); })
      .then(function (o) { if (o.ok) return o.j; var m = o.j && o.j.error && o.j.error.message || o.t || ''; var e = new Error('http'); e.st = o.st; e.msg = String(m).replace(/\s+/g, ' ').slice(0, 200); throw e; });
  }
  var MODELS = null;
  function listModels() {
    if (MODELS) return Promise.resolve(MODELS);
    return call('GET', 'models?pageSize=200').then(function (j) { MODELS = (j && j.models || []).filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0; }).map(function (m) { return m.name.replace(/^models\//, ''); }); return MODELS; });
  }
  function ver(n) { var m = /gemini-(\d+(?:\.\d+)?)/.exec(n); return m ? parseFloat(m[1]) : 0; }
  function pickText(all) {
    var ok = function (n) { return /flash/.test(n) && !/(tts|image|live|audio|embedding|robotics|computer|native|thinking|exp)/.test(n); };
    var main = all.filter(function (n) { return ok(n) && !/lite/.test(n); }), lite = all.filter(function (n) { return ok(n) && /lite/.test(n); });
    function srt(c) { c.sort(function (a, b) { return (/preview/.test(a) ? 1 : 0) - (/preview/.test(b) ? 1 : 0) || ver(b) - ver(a) || a.length - b.length; }); return c; }
    return srt(main).concat(srt(lite));
  }
  function pickTts(all) { var c = all.filter(function (n) { return /tts/.test(n); }); c.sort(function (a, b) { return (/lite/.test(a) ? 1 : 0) - (/lite/.test(b) ? 1 : 0) || ver(b) - ver(a); }); return c; }
  function retryable(e) { return e && (e.st === 404 || e.st === 429 || e.st >= 500 || (e.st === 400 && !/API key/i.test(e.msg || ''))); }
  function generate(sys, user, json) {
    var chosen = lsGet(MODK);
    function body() { var b = { systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { maxOutputTokens: 3000 } }; if (json) b.generationConfig.responseMimeType = 'application/json'; return b; }
    function tryModels(list, i, last) {
      if (i >= list.length) { if (last) throw last; var e = new Error('nomodel'); e.st = 404; e.msg = 'No text model was found for this key.'; throw e; }
      return call('POST', 'models/' + list[i] + ':generateContent', body()).then(function (j) { lsSet(MODK, list[i]); return j; })
        .catch(function (e) { if (retryable(e) && i + 1 < list.length) return tryModels(list, i + 1, e); throw e; });
    }
    function viaList(skip) { return listModels().then(function (all) { var l = pickText(all).filter(function (n) { return n !== skip; }); return tryModels(l.slice(0, 5), 0, null); }); }
    if (chosen) return tryModels([chosen], 0, null).catch(function (e) { if (retryable(e)) return viaList(chosen).catch(function (e2) { throw e2.msg && e2.st !== 404 ? e2 : e; }); throw e; });
    return viaList(null);
  }
  function textOf(j) { var p = j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts || []; return p.map(function (x) { return x.text || ''; }).join('').trim(); }

  /* ---------- TTS (Gemini) with device voice as a labelled fallback ---------- */
  function wav(b64, rate) {
    var bin = atob(b64), n = bin.length, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
    function w(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n, true);
    var u = new Uint8Array(buf, 44); for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return new Blob([buf], { type: 'audio/wav' });
  }
  var cache = {};
  function speak(text, tok, done) {
    if (cache[text]) return play(cache[text], tok, done);
    listModels().then(function (all) {
      var t = pickTts(all); if (!t.length) throw { st: 0, none: 1 };
      return call('POST', 'models/' + t[0] + ':generateContent', { contents: [{ parts: [{ text: text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } } });
    }).then(function (j) {
      var p = j && j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts && j.candidates[0].content.parts[0];
      var d = p && p.inlineData; if (!d || !d.data) throw { st: 0, none: 1 };
      var m = /rate=(\d+)/.exec(d.mimeType || ''); var u = URL.createObjectURL(wav(d.data, m ? +m[1] : 24000));
      cache[text] = u; if (tok === S.tok) play(u, tok, done);
    }).catch(function (e) {
      if (tok !== S.tok) return;
      if (e && (e.st === 401 || e.st === 403 || (e.st === 400 && /API key/i.test(e.msg || '')))) { done(errText(e.st, e.msg)); return; }
      device(text, tok, done, e);
    });
  }
  function play(url, tok, done) { var a = new Audio(url); S.aud = a; a.onended = function () { done(null); }; a.onerror = function () { done('The sound could not be played. Tap again.'); }; var pr = a.play(); if (pr && pr.catch) pr.catch(function () { done('The sound could not be played. Tap again.'); }); }
  function device(text, tok, done, e) {
    if (!window.speechSynthesis) { done(errText(e && e.st, e && e.msg)); return; }
    add('a', 'The assistant voice is not available now, so the device voice is used.', 'Assistant');
    var u = new SpeechSynthesisUtterance(text); u.onend = function () { done(null); }; u.onerror = function () { done('The sound could not be played. Tap again.'); }; speechSynthesis.speak(u);
  }

  /* ---------- context ---------- */
  function frameInfo() {
    var fr = document.querySelector('iframe'), w = null, d = null;
    try { w = fr && fr.contentWindow; d = fr && fr.contentDocument; } catch (e) {}
    return { w: w, d: d };
  }
  function clean(t) { return String(t || '').replace(/\s*\((Highlighted|Marked) by the teacher\.?\)\s*/gi, ' ').replace(/\s+/g, ' ').trim(); }
  function curPage(w) {
    try { var b = w.LV && w.LV.b; if (b != null && typeof w.pageObj === 'function') { var p = w.pageObj(b); if (p) return p; } } catch (e) {}
    return null;
  }
  function pageHints(p) { return (p && p.hints || []).map(function (h, k) { return { k: k, o: h.c === 'o', df: !!h.df, t: clean(h.df ? h.t + '. ' + h.df : h.x || h.t) }; }).filter(function (x) { return x.t; }); }
  function readLocal(kind) {
    var fi = frameInfo(), p = curPage(fi.w), list = pageHints(p);
    if (!p) { add('a', 'Open a book page first, then tap again.', 'Assistant'); return; }
    var items = list.filter(function (x) { return kind === 'defs' ? x.df : x.o; });
    if (!items.length) { add('a', 'There are no ' + (kind === 'defs' ? 'definitions' : 'highlighted lines') + ' on this page.', 'Assistant'); return; }
    if (!key()) { $('askb').style.display = 'block'; add('a', 'Paste the key above first, then tap again.', 'Assistant'); return; }
    stop(); var tok = S.tok, i = 0;
    (function next() {
      if (tok !== S.tok) return; if (i >= items.length) return;
      var it = items[i++]; add('a', it.t, 'From the book (read aloud)').classList.add('rd');
      speak(it.t, tok, function (e) { if (tok !== S.tok) return; if (e) { add('a', e, 'Assistant'); return; } next(); });
    })();
  }
  function frameContext() {
    var fi = frameInfo(), w = fi.w, d = fi.d; if (!d) return { text: '', cur: '' };
    var out = [], p = curPage(w);
    out.push('BOOK TITLE: ' + (d.title || ''));
    if (p) out.push('CURRENT PAGE: ' + p.b);
    try { if (w.D && w.D.PT) { var ks = Object.keys(w.D.PT).sort(function (a, b) { return a - b; }); out.push('BOOK TEXT:\n' + ks.map(function (k) { return '[PAGE ' + k + ']\n' + w.D.PT[k]; }).join('\n\n').slice(0, 30000)); } } catch (e) {}
    if (p) out.push('TEACHER-HIGHLIGHTED AND HINT LINES OF THE CURRENT PAGE:\n' + pageHints(p).map(function (x) { return (x.o ? '(highlighted) ' : '') + x.t; }).join('\n'));
    try { out.push('VISIBLE SCREEN TEXT:\n' + (d.body.innerText || '').replace(/\s+/g, ' ').slice(0, 9000)); } catch (e) {}
    return { text: out.join('\n\n') };
  }
  var FSYS = 'You are the study assistant for a school student reading a book on a phone. The CONTEXT below is what is in her book now (book text, the current page, teacher-highlighted lines, and the visible screen text). Answer from the context and name the page, like (p.140), when you use it. If she asks about a question or activity in the book, work it out from the context and help her do it. If the context does not contain the answer, start your reply with exactly: Not in the book: and then answer briefly and correctly. Reply in the language of her question (Arabic, Kurdish or English). Use short, simple sentences and keep it under 120 words unless she asks for several things. Never invent what the book says. Never ask for or repeat any personal details.';
  var HSYS = 'You are the helper on the home page of a small lessons website for two students. The DATA below lists lessons (each with an id), the school timetable, homework with done/not-done state, upcoming days and exams. Answer ONLY from the DATA: where a lesson is, what is due on a day, when an exam is, what is left to do. Dates are written dd/mm/yyyy and school days are Sunday to Thursday. Reply as JSON: {"answer": "short plain text in the language of the question", "open": [ids of up to 3 lessons or tasks worth opening]}. Use an empty list when nothing should be opened. Never invent lessons. Never include personal details. Student A and Student B are the two students.';

  /* ---------- ask ---------- */
  var WORDS = /\b(read|say)\b/i;
  function ask(q) {
    q = String(q || '').trim(); if (!q || S.busy) return;
    add('u', q);
    if (MODE === 'frame' && WORDS.test(q)) {
      if (/definition/i.test(q)) { readLocal('defs'); return; }
      if (/(highlight|marked|teacher|orange)/i.test(q)) { readLocal('marked'); return; }
    }
    if (!key()) { $('askb').style.display = 'block'; add('a', 'Paste the key above first.', 'Assistant'); return; }
    var sys, user, hm = null;
    if (MODE === 'home') {
      hm = window.ASSIST_HOME ? window.ASSIST_HOME() : { items: [], data: {} };
      sys = HSYS; user = 'DATA:\n' + scrub(JSON.stringify(hm.data)) + '\n\nQUESTION: ' + scrub(q);
    } else { sys = FSYS; user = 'CONTEXT:\n' + scrub(frameContext().text) + '\n\nQUESTION: ' + scrub(q); }
    S.busy = true; var wait = add('a', '...', 'Assistant');
    generate(sys, user, MODE === 'home').then(function (j) {
      var a = textOf(j); wait.textContent = '';
      if (MODE === 'home') {
        var o = null; try { o = JSON.parse(a); } catch (e) {}
        wait.appendChild(el('span', 't', 'From the lessons list, written by the assistant'));
        wait.appendChild(document.createTextNode(unscrub(o && o.answer ? String(o.answer) : (a || 'No answer.'))));
        var ids = o && Array.isArray(o.open) ? o.open : [];
        ids.slice(0, 3).forEach(function (id) {
          var it = hm.items[id]; if (!it) return;
          var b = el('button', 'go', 'Open: ' + it.label); b.type = 'button';
          b.addEventListener('click', function () { if (window.ASSIST_OPEN) window.ASSIST_OPEN(it.href, it.who); });
          wait.appendChild(b);
        });
      } else {
        var nb = /^Not in the book:\s*/i.test(a); if (nb) a = a.replace(/^Not in the book:\s*/i, '');
        wait.appendChild(el('span', 't', nb ? 'From the assistant, not from the book' : 'From the book, written by the assistant'));
        wait.appendChild(document.createTextNode(unscrub(a || 'No answer.')));
      }
    }).catch(function (e) { wait.textContent = ''; wait.appendChild(el('span', 't', 'Assistant')); wait.appendChild(document.createTextNode(errText(e && e.st, e && e.msg))); })
      .then(function () { S.busy = false; });
  }
  window.__ASK = { ask: ask, scrub: scrub, frameContext: frameContext };
})();
