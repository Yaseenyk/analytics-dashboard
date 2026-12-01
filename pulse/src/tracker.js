/**
 * The browser script, served by the Worker at /p.js. One <script> tag per site:
 *   <script defer src="https://pulse.yaseenyk.workers.dev/p.js" data-site="calc.streamerosai.com"></script>
 * Optional: data-exclude="/studio,/card" stops all tracking on those path prefixes.
 *
 * Written as plain ES5 inside String.raw so it can be sent as-is. It must not contain a backtick or a dollar-brace.
 *
 * What it sends, and what it never sends:
 *  - Sends: the page path (no query string), where the visitor came from, three utm values, screen size, language,
 *    scroll depth, seconds on screen, seconds of real activity, whether a real person acted (human), and for each
 *    click the kind of thing clicked, its label, its position and the page section. Also technical health: up to three
 *    script error messages per page (the message, script file name and line), whether the browser translated the page
 *    (and into which language), the connection type (4g, 3g...), load time only when the tab was visible, the slowest
 *    response to a tap, layout jumps, and the name of a form that was started but not sent (never what was in it).
 *  - Goals: a WhatsApp, email, phone, download, app-store, product-site or GitHub tap is read from the click kinds; a form
 *    sent adds a goal named after the form (never its fields); a page can name its own with data-pulse-goal or pulse('name').
 *  - Never: input or textarea values, anything typed, cookies, a stored id (the tab id lives in sessionStorage and
 *    dies with the tab), IP addresses (the Worker never writes them).
 *  - The owner's devices only: opening a site with #pulse-me=on keeps a yes/no flag (not an id) in localStorage, so
 *    the owner's own visits can be left out. Ordinary visitors never get it.
 *  - Does nothing when Do Not Track or Global Privacy Control is on, or on localhost.
 */
export const TRACKER = String.raw`(function () {
  'use strict';
  var d = document, w = window, n = navigator;
  var s = d.currentScript;
  if (!s || w.__pulse) return;
  w.__pulse = 1;
  // The owner's own devices: /#pulse-me=on marks this browser (off unmarks it), so its visits are left out of the numbers.
  // With a step number the Worker walks the browser through every site once and back to the dashboard.
  var mm = /#pulse-me=(on|off)(?:-(\d+))?/.exec(location.hash), mine = 0;
  if (mm) {
    try { if (mm[1] === 'on') localStorage.setItem('_pme', '1'); else localStorage.removeItem('_pme'); } catch (e) {}
    if (mm[2]) { location.replace(new URL(s.src).origin + '/me?v=' + mm[1] + '&step=' + (+mm[2] + 1)); return; }
  }
  try { mine = localStorage.getItem('_pme') === '1' ? 1 : 0; } catch (e) {}
  if (n.doNotTrack === '1' || w.doNotTrack === '1' || n.globalPrivacyControl) return;
  if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) return;

  var site = s.getAttribute('data-site') || location.hostname;
  var endpoint = s.getAttribute('data-endpoint') || (new URL(s.src).origin + '/e');
  var exclude = (s.getAttribute('data-exclude') || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);

  function rid() {
    var a = new Uint8Array(8), o = '';
    (w.crypto || w.msCrypto).getRandomValues(a);
    for (var i = 0; i < a.length; i++) o += (a[i] % 36).toString(36);
    return o + Date.now().toString(36).slice(-3);
  }
  var sid;
  try { sid = sessionStorage.getItem('_ps'); if (!sid) { sid = rid(); sessionStorage.setItem('_ps', sid); } } catch (e) { sid = rid(); }

  var firstId = '', h = null, dirty = false, lastAct = 0, moves = 0, lastClicks = [], seq = 0, first = true, lcpMs = 0, nav = 0;
  // Load time counts only while the tab is visible: a page opened in a background tab would otherwise report the wait.
  var hid0 = d.visibilityState === 'hidden' ? 0 : 1e12, clsV = 0, forms = {};
  try { var nv = performance.getEntriesByType('navigation')[0]; nav = (nv && nv.responseStatus) || 0; } catch (e) {}
  try {
    new PerformanceObserver(function (l) { var e = l.getEntries(), x = e[e.length - 1]; if (x && x.startTime < hid0) lcpMs = Math.round(x.startTime); }).observe({ type: 'largest-contentful-paint', buffered: true });
  } catch (e) {}
  try {
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (shift) { if (!shift.hadRecentInput) clsV += shift.value; }); }).observe({ type: 'layout-shift', buffered: true });
  } catch (e) {}
  try {
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (x) { if (h && x.interactionId && x.duration > h.ip) { h.ip = Math.round(x.duration); dirty = true; } }); }).observe({ type: 'event', durationThreshold: 40, buffered: true });
  } catch (e) {}
  function translated() { return /translated-(ltr|rtl)/.test(d.documentElement.className || '') ? 1 : 0; }
  function tabHuman() { try { return !n.webdriver && sessionStorage.getItem('_ph') === '1'; } catch (e) { return false; } }

  function utm() {
    var p = new URLSearchParams(location.search), o = [];
    ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) { o.push((p.get(k) || '').slice(0, 40)); });
    return o.join('|');
  }

  function start(path, ref) {
    h = null;
    for (var i = 0; i < exclude.length; i++) if (path.indexOf(exclude[i]) === 0) return;
    h = { i: rid(), p: path.slice(0, 120), t0: Date.now(), r: (ref || '').slice(0, 200), m: utm(), hu: tabHuman() ? 1 : 0, a: 0, v: 0, sc: 0, nc: 0, er: 0, st: first ? nav : 0, q: [], em: [], ip: 0 };
    first = false;
    moves = 0; lastClicks = []; seq = 0; dirty = true;
    setTimeout(function () { if (h && h.i === cur) send(); }, 2000);
    var cur = h.i;
    if (!firstId) firstId = h.i;
  }

  function payload() {
    var o = {
      v: 1, s: site, i: h.i, u: sid, p: h.p, r: h.r, m: h.m,
      w: w.innerWidth || 0, h: w.innerHeight || 0, l: (n.language || '').slice(0, 12),
      hu: h.hu, a: h.a, vs: h.v, sc: h.sc, nc: h.nc, er: h.er, st: h.st, lc: h.i === firstId ? lcpMs : 0, c: h.q.splice(0, 30),
      ip: h.ip, cl: h.i === firstId ? Math.round(clsV * 1000) : 0, em: h.em.splice(0, 3)
    };
    var cn = n.connection;
    if (cn && cn.effectiveType) o.nt = String(cn.effectiveType).slice(0, 8);
    if (translated()) { o.tr = 1; o.tl = (d.documentElement.lang || '').slice(0, 12); }
    if (n.webdriver) o.wd = 1;
    if (mine) o.me = 1;
    return JSON.stringify(o);
  }

  function send() {
    if (!h) return;
    var body = payload();
    dirty = false;
    try {
      if (n.sendBeacon && n.sendBeacon(endpoint, new Blob([body], { type: 'text/plain' }))) return;
    } catch (e) {}
    try { fetch(endpoint, { method: 'POST', body: body, keepalive: true, mode: 'no-cors', headers: { 'content-type': 'text/plain' } }); } catch (e) {}
  }

  function act(e) {
    if (!h || !e.isTrusted) return;
    lastAct = Date.now();
    if (e.type === 'pointermove') {
      if (e.pointerType !== 'mouse') return;
      moves++;
      if (moves < 3) return;
    }
    if (!h.hu && !n.webdriver && d.visibilityState === 'visible' && lastAct - h.t0 > 800) {
      h.hu = 1; dirty = true; send();
      try { sessionStorage.setItem('_ph', '1'); } catch (e) {}
    }
  }
  ['pointerdown', 'keydown', 'touchstart', 'touchmove', 'wheel', 'pointermove'].forEach(function (ev) {
    d.addEventListener(ev, act, { passive: true, capture: true });
  });

  var raf = 0;
  w.addEventListener('scroll', function () {
    if (!h || raf) return;
    raf = w.requestAnimationFrame(function () {
      raf = 0;
      var el = d.documentElement, total = Math.max(el.scrollHeight, 1);
      var pct = Math.min(100, Math.round(100 * ((w.scrollY || el.scrollTop) + (w.innerHeight || 0)) / total));
      if (pct > h.sc) { h.sc = pct; dirty = true; }
    });
  }, { passive: true });

  setInterval(function () {
    if (!h || d.hidden) return;
    h.v++; dirty = true;
    if (Date.now() - lastAct < 10000) h.a++;
  }, 1000);
  setInterval(function () { if (h && !d.hidden) send(); }, 15000);

  function label(el, strict, toolish) {
    var a = el.getAttribute('data-pulse-label') || el.getAttribute('aria-label') || el.getAttribute('title');
    if (a) return a.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (strict) return (el.id || el.getAttribute('name') || el.tagName.toLowerCase()).slice(0, 30);
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return (el.type || 'text') + (el.id ? '#' + el.id : '');
    var t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (toolish && (t.length > 24 || /\d/.test(t))) return el.tagName.toLowerCase();
    return t.slice(0, 40);
  }

  function section(el) {
    var landmark = el.closest('header,nav,footer,main,aside,dialog');
    var named = el.parentElement && el.parentElement.closest('[id]');
    var g = landmark ? landmark.tagName.toLowerCase() : '';
    if (named && named.id && named.id.length <= 30) g += '#' + named.id;
    return g.slice(0, 40);
  }

  function onClick(e) {
    if (!h || !e.isTrusted) return;
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-pulse=off]')) return;
    var el = t.closest('a[href],button,summary,[role=button],[role=tab],[role=link],input,textarea,label,select');
    var strict = !!t.closest('input,textarea,select,[contenteditable],pre,code,[data-pulse=private]');
    var toolish = !!t.closest('.tool');
    var k = 'other', lb = '', hr = '';
    if (el) {
      var tag = el.tagName;
      lb = label(el, strict, toolish);
      if (tag === 'A') {
        var raw = el.getAttribute('href') || '';
        try {
          if (/^mailto:/i.test(raw)) { k = 'mail'; hr = 'mailto'; }
          else if (/^tel:/i.test(raw)) { k = 'tel'; hr = 'tel'; }
          else {
            var u = new URL(el.href, location.href);
            var file = u.pathname.split('/').pop();
            if (el.hasAttribute('download') || /\.(pdf|zip|rar|7z|exe|msi|dmg|pkg|apk|ipa|deb|csv|xlsx?|docx?|pptx?|mp3|mp4|mov)$/i.test(file)) {
              k = 'dl'; hr = file.slice(0, 80);
              if (!lb || lb.length > 24) lb = file.slice(0, 40);
            } else if (u.origin === location.origin) { k = 'link'; hr = u.pathname.slice(0, 100); }
            else {
              k = 'out';
              hr = /wa\.me|whatsapp/.test(u.host) ? u.host : (u.host + u.pathname.split('/').slice(0, 2).join('/')).slice(0, 60);
            }
          }
        } catch (er) { k = 'link'; }
      } else if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'LABEL') k = 'input';
      else if (el.getAttribute('role') === 'tab') k = 'tab';
      else k = 'btn';
    } else {
      lb = t.tagName ? t.tagName.toLowerCase() : '';
    }
    var el0 = d.documentElement;
    var x = Math.round(100 * (e.pageX || 0) / Math.max(el0.scrollWidth, 1));
    var y = Math.round(e.pageY || 0);
    var now = Date.now(), z = 0;
    lastClicks = lastClicks.filter(function (c) { return now - c.t < 700; });
    lastClicks.push({ t: now, x: x, y: y });
    if (lastClicks.length >= 3) {
      var near = lastClicks.filter(function (c) { return Math.abs(c.y - y) < 40 && Math.abs(c.x - x) < 4; });
      if (near.length >= 3) z = 1;
    }
    h.nc++; dirty = true;
    if (h.q.length < 30) h.q.push({ n: ++seq, t: now - h.t0, k: k, l: lb, h: hr, x: x, y: y, g: section(t), z: z });
    if (k === 'out' || k === 'mail' || k === 'tel' || k === 'dl') send();
  }
  function goal(name) {
    if (!h || !name) return;
    h.q.length < 30 && h.q.push({ n: ++seq, t: Date.now() - h.t0, k: 'goal', l: String(name).slice(0, 40), h: '', x: 0, y: 0, g: '', z: 0 });
    dirty = true; send();
  }
  w.pulse = function (name) { goal(name); };
  function formName(f) {
    var a = (f.getAttribute('action') || '').split(/[?#]/)[0].split('/').filter(Boolean).pop();
    return f.getAttribute('data-pulse-form') || f.getAttribute('name') || f.id || a || 'form';
  }
  // Only a form that reaches the owner counts as a goal: one asking for an email or phone (contact, pre-register, buy,
  // feedback with a reply address), or one marked data-pulse-goal. Chat boxes, search boxes and in-app forms (posting a
  // scrim, a calculator) are left out; data-pulse-goal="no" leaves any form out (owner, 2 Dec 2026).
  function isLead(f) {
    var g = f.getAttribute('data-pulse-goal');
    if (g) return g !== 'no';
    if (f.getAttribute('role') === 'search') return false;
    return !!f.querySelector('input[type=email],input[type=tel],input[name*=email i],input[name*=phone i],input[autocomplete=email],input[autocomplete=tel]');
  }
  d.addEventListener('submit', function (e) {
    var f = e.target;
    if (!e.isTrusted || !f || !f.getAttribute || !isLead(f)) return;
    forms[formName(f)] = 2;
    goal('form:' + formName(f));
  }, true);
  // A form someone started typing in: its name only. Reported when they leave the page without sending it.
  d.addEventListener('focusin', function (e) {
    var t = e.target, f = t && t.closest && t.closest('form');
    if (h && e.isTrusted && f && isLead(f) && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !forms[formName(f)]) forms[formName(f)] = 1;
  }, true);
  function abandoned() {
    for (var k in forms) if (forms[k] === 1 && h && h.q.length < 30) { forms[k] = 3; h.q.push({ n: ++seq, t: Date.now() - h.t0, k: 'fab', l: k.slice(0, 40), h: '', x: 0, y: 0, g: '', z: 0 }); dirty = true; }
  }
  d.addEventListener('click', function (e) {
    if (!e.isTrusted || !e.target || !e.target.closest) return;
    var g = e.target.closest('[data-pulse-goal]');
    if (g) goal(g.getAttribute('data-pulse-goal'));
  }, true);
  function oops(m, f, ln) {
    if (!h || h.er >= 20) return;
    h.er++; dirty = true;
    if (h.er <= 3) h.em.push((String(m || 'error').slice(0, 110) + ' @' + String(f || '').split(/[?#]/)[0].split('/').pop().slice(0, 40) + ':' + (ln || 0)).slice(0, 160));
  }
  // A page whose code file failed to load (a slow network, or an old copy of the page asking for a file a newer deploy
  // replaced) reloads itself once, so the visitor gets the current version instead of a half-working page. Once per
  // page per tab, so it can never loop (owner, 2 Dec 2026).
  function stale(m, f) {
    m = String(m || '');
    return /Loading (CSS )?chunk [\w-]+ failed|ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed/i.test(m) ||
      (/SyntaxError|Unexpected token/i.test(m) && /\/_next\/static\//.test(String(f || '')));
  }
  function recover(m, f) {
    if (!stale(m, f)) return;
    var k = '_pr' + location.pathname;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (x) { return; }
    flush(); setTimeout(function () { location.reload(); }, 150);
  }
  w.addEventListener('error', function (e) { oops(e.message, e.filename, e.lineno); recover(e.message, e.filename); });
  w.addEventListener('unhandledrejection', function (e) { var r = e.reason; oops('promise: ' + ((r && r.message) || r), '', 0); recover((r && (r.name + ' ' + r.message)) || r, ''); });
  d.addEventListener('click', onClick, true);

  function flush() { if (h && (dirty || h.q.length)) send(); }
  d.addEventListener('visibilitychange', function () { if (d.visibilityState === 'hidden') { if (hid0 === 1e12) hid0 = performance.now(); flush(); } });
  w.addEventListener('pagehide', function () { abandoned(); flush(); });

  var prevPath = location.pathname;
  function route() {
    var p = location.pathname;
    if (p === prevPath) return;
    abandoned(); flush(); forms = {};
    var from = location.origin + prevPath;
    prevPath = p;
    start(p, from);
  }
  ['pushState', 'replaceState'].forEach(function (fn) {
    var orig = history[fn];
    history[fn] = function () { var r = orig.apply(this, arguments); route(); return r; };
  });
  w.addEventListener('popstate', route);

  start(location.pathname, d.referrer);
})();
`;
