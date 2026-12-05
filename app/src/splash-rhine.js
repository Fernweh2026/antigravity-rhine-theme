/* ============================================================================
 * agy-rhine-theme — Mode 2: Rhine Lab Terminal 4.5s Boot Splash
 * Ported & adapted for Antigravity Desktop from dsh-rhine-splash.
 * ========================================================================== */
(function () {
  'use strict';

  var ID = 'rhine-splash';
  var BASE_MS = 4500;
  var REDUCED_HOLD_MS = 900;
  var REDUCED_EXIT_MS = 320;
  var ACCESS_FROM = 'REQUESTING ACCESS';
  var ACCESS_TO = 'PERMISSION AUTHORIZED';
  var RAIL = ['ACCESS', 'IDENTITY', 'MODULES', 'SESSION', 'TERMINAL'];
  var BEAT = { grant: 1250, tiles: 2550, session: 2950, ready: 3300 };
  var RAIL_AT = [500, BEAT.grant, BEAT.tiles, BEAT.session, BEAT.ready];
  var PROGRESS = [[0, 0], [300, 0.05], [BEAT.grant, 0.24], [BEAT.tiles, 0.56], [BEAT.session, 0.8], [BEAT.ready, 0.97]];
  var LINK = [[BEAT.tiles, 0], [BEAT.session, 0.55], [BEAT.ready, 0.97]];
  var TILES = [
    ['GEM', 'GEMINI CORE'],
    ['MCP', 'CONNECTOR BUS'],
    ['SBX', 'SANDBOX'],
    ['CTX', 'CONTEXT STORE'],
    ['AGT', 'AGENT ENGINE'],
  ];
  var GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+/<>=';

  var activeInstance = null;
  var lastExit = '';

  function mount(cfg, assets, hooks) {
    if (activeInstance) {
      try { activeInstance.dispose(); } catch (_) {}
      activeInstance = null;
    }

    var C = Object.assign({}, cfg || {});
    var A = assets || {};
    var H = hooks || {};
    var doc = document;
    if (!doc.body) return null;

    var EXITS = {
      doors: { ms: 820 },
      decode: { ms: 1100, run: decodeExit },
      glitch: { ms: 720, run: glitchExit },
      iris: { ms: 1100, run: irisExit },
    };

    var clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
    var matches = function (q) { try { return matchMedia(q).matches; } catch (_) { return false; } };
    var dark = C.resolvedDark === true;
    var reduced = matches('(prefers-reduced-motion: reduce)');
    var accent = C.resolvedAccent || (dark ? '#f0893e' : '#e46f24');

    function pickExit(value) {
      var keys = Object.keys(EXITS);
      if (keys.includes(value)) { lastExit = value; return value; }
      var choices = keys.filter(function (k) { return k !== lastExit; });
      var chosen = choices[Math.floor(Math.random() * choices.length)];
      lastExit = chosen;
      return chosen;
    }

    var exitName = reduced ? 'fade' : pickExit(C.rhineExit || 'random');
    var exitMs = reduced ? REDUCED_EXIT_MS : EXITS[exitName].ms;
    var duration = clamp(Number(C.rhineDuration) || BASE_MS, 1500, 15000);
    var speed = clamp(duration / BASE_MS, 0.45, 2);
    var exitAt = reduced ? REDUCED_HOLD_MS : Math.max(duration - exitMs, 600);
    var title = (C.rhineTitle || 'ANTIGRAVITY').trim();
    var subtitle = (C.rhineSubtitle || 'RHINE LAB STYLE · AGENTIC INTELLIGENCE DIVISION').trim();
    var code = (C.rhineCode || 'RL-AGY/0.1').trim();
    var footer = (C.footer || 'POWERED BY GEMINI').trim();

    var prng = function (seed) {
      var s = 2166136261;
      for (var i = 0; i < seed.length; i++) s = Math.imul(s ^ seed.charCodeAt(i), 16777619) >>> 0;
      return function () { return (s = (Math.imul(s, 1103515245) + 12345) >>> 0); };
    };

    var barcode = function (seed, width, height) {
      width = width || 148; height = height || 20;
      var next = prng(seed);
      var x = 0, rects = '';
      while (x < width) {
        var r = next();
        var bar = 1 + ((r >>> 27) % 3);
        if (x + bar > width) break;
        rects += '<rect x="' + x + '" width="' + bar + '" height="' + height + '"/>';
        x += bar + 1 + ((r >>> 23) % 3);
      }
      return '<svg class="rl-barcode" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" aria-hidden="true">' + rects + '</svg>';
    };

    var bezel = [-30, 150].flatMap(function (from) {
      return Array.from({ length: 13 }, function (_, i) {
        var a = ((from + i * 5) * Math.PI) / 180;
        var r0 = i % 12 ? 94 : 91;
        var at = function (r) { return (110 + r * Math.cos(a)).toFixed(2) + ' ' + (110 + r * Math.sin(a)).toFixed(2); };
        return 'M' + at(r0) + 'L' + at(98);
      });
    }).join('');

    var emblem =
      '<svg class="rl-e" viewBox="0 0 220 220" aria-hidden="true">' +
        '<path class="rl-e-ticks" d="M110 10V2M110 210V218M10 110H2M210 110H218"/>' +
        '<path class="rl-e-bezel" d="' + bezel + '"/>' +
        '<circle class="rl-e-ring" cx="110" cy="110" r="90" pathLength="1" transform="rotate(-90 110 110)"/>' +
        '<g class="rl-e-orbit"><rect class="rl-e-lead" x="107" y="17" width="6" height="6"/></g>' +
        '<g class="rl-e-mech">' +
          '<circle class="rl-e-arc" cx="110" cy="110" r="90" pathLength="360" stroke-dasharray="40 320" transform="rotate(-80 110 110)"/>' +
          '<path class="rl-e-hex" pathLength="1" d="M151.57 86V134L110 158L68.43 134V86L110 62"/>' +
          '<path class="rl-e-seal" pathLength="1" d="M110 62L151.57 86"/>' +
        '</g>' +
        '<rect class="rl-e-core" x="102" y="102" width="16" height="16"/>' +
      '</svg>';

    var accessSvg =
      '<svg class="rl-access-ring" viewBox="0 0 240 240" aria-hidden="true">' +
        '<circle class="rl-ar-faint" cx="120" cy="120" r="104"/>' +
        '<g class="rl-ar-arcs">' +
          '<circle cx="120" cy="120" r="104" pathLength="360" stroke-dasharray="46 314" transform="rotate(200 120 120)"/>' +
          '<circle cx="120" cy="120" r="104" pathLength="360" stroke-dasharray="46 314" transform="rotate(20 120 120)"/>' +
        '</g>' +
      '</svg>';

    var railHtml = RAIL.map(function (label, i) {
      return '<div class="rl-rail-item" style="--i:' + i + ';--at:' + RAIL_AT[i] + '"><span class="rl-rail-mk"></span><span class="rl-rail-no">0' + (i + 1) + '</span><span class="rl-rail-tx">' + label + '</span><i class="rl-rail-bar"></i></div>';
    }).join('');

    var tilesHtml = TILES.map(function (t, i) {
      return '<div class="rl-tile' + (i === 0 ? ' rl-tile--hot' : '') + '" style="--i:' + i + '"><span class="rl-tile-no">M-0' + (i + 1) + '</span><span class="rl-tile-ab">' + t[0] + '</span><span class="rl-tile-cap">' + t[1] + '</span></div>';
    }).join('');

    var old = doc.getElementById(ID);
    if (old) old.remove();

    var root = doc.createElement('div');
    root.id = ID;
    root.className = 'rl-root';
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.exit = exitName;
    root.setAttribute('aria-hidden', 'true');
    root.style.setProperty('--rl-accent', accent);
    root.style.setProperty('--rl-k', String(speed));
    if (A.images) {
      if (A.images.barsLight) root.style.setProperty('--rl-img-bars-light', 'url("' + A.images.barsLight + '")');
      if (A.images.barsDark) root.style.setProperty('--rl-img-bars-dark', 'url("' + A.images.barsDark + '")');
      if (A.images.specimen) root.style.setProperty('--rl-img-specimen', 'url("' + A.images.specimen + '")');
    }
    if (reduced) root.classList.add('is-reduced');

    var poweredParts = footer.split(/\s+/);
    var poweredLead = poweredParts.length > 1 ? poweredParts.slice(0, -1).join(' ') + ' ' : '';
    var poweredBold = poweredParts[poweredParts.length - 1] || 'GEMINI';

    root.innerHTML =
      '<div class="rl-door rl-door--top"></div>' +
      '<div class="rl-door rl-door--bottom"></div>' +
      '<div class="rl-seam"></div>' +
      '<div class="rl-stage">' +
        '<div class="rl-drag"></div>' +
        '<div class="rl-field"></div>' +
        '<div class="rl-watermark"></div>' +
        '<i class="rl-orbit rl-orbit--1"></i><i class="rl-orbit rl-orbit--2"></i>' +
        '<i class="rl-corner rl-corner--tl"></i><i class="rl-corner rl-corner--tr"></i>' +
        '<i class="rl-corner rl-corner--bl"></i><i class="rl-corner rl-corner--br"></i>' +
        '<i class="rl-reg rl-reg--a"></i><i class="rl-reg rl-reg--b"></i><i class="rl-reg rl-reg--c"></i>' +
        '<div class="rl-top">' +
          '<div class="rl-top-l">' +
            '<span class="rl-sq"></span>' +
            '<span class="rl-status"><span class="rl-status-a">REQUESTING ACCESS</span><span class="rl-status-b">ACCESS GRANTED</span><span class="rl-status-c">TERMINAL READY</span></span>' +
            '<span class="rl-dim">// 启动序列</span>' +
          '</div>' +
          '<div class="rl-top-r"><span class="rl-live"><i></i>LIVE</span><span class="rl-code"></span><span class="rl-clock"></span></div>' +
        '</div>' +
        '<div class="rl-lockup">' +
          '<div class="rl-lk-1"></div>' +
          '<div class="rl-lk-2">SYNTHESIZE INTELLIGENCE</div>' +
          '<div class="rl-lk-3">AGENT <b>OS</b></div>' +
        '</div>' +
        '<div class="rl-rail"><i class="rl-rail-line"></i><i class="rl-rail-sig"></i>' + railHtml + '</div>' +
        '<div class="rl-access">' +
          accessSvg +
          '<i class="rl-access-dot rl-access-dot--t"></i><i class="rl-access-dot rl-access-dot--b"></i>' +
          '<div class="rl-access-text">' + ACCESS_FROM + '<span class="rl-ellipsis">...</span></div>' +
          '<div class="rl-access-sub"><i></i>ID CONFIRMED</div>' +
        '</div>' +
        '<div class="rl-center">' +
          '<i class="rl-handoff"></i>' +
          '<div class="rl-emblem">' +
            '<i class="rl-gl rl-gl--h"></i><i class="rl-gl rl-gl--v1"></i><i class="rl-gl rl-gl--v2"></i>' +
            emblem +
          '</div>' +
          '<div class="rl-divider"></div>' +
          '<div class="rl-text">' +
            '<div class="rl-panel"><i></i><i></i><i></i><i></i><span class="rl-panel-id">PANEL-A1</span></div>' +
            '<div class="rl-over"><span class="rl-sq"></span><span>ACCESS LEVEL // INTERNAL</span></div>' +
            '<div class="rl-w rl-w1">WELCOME TO</div>' +
            '<div class="rl-title"></div>' +
            '<div class="rl-w rl-w2">INTERNAL TERMINAL</div>' +
            '<div class="rl-bar"><i class="rl-bar-fill"></i><i class="rl-bar-head"></i></div>' +
            '<div class="rl-sub"></div>' +
            '<div class="rl-tiles">' + tilesHtml + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="rl-specimen">' +
          '<div class="rl-spec-label"><b>LAB-01</b><span>SPECIMEN · CELL CULTURE</span></div>' +
          '<i class="rl-spec-lead"></i>' +
          '<div class="rl-spec-view"><i class="rl-spec-scan"></i></div>' +
          '<div class="rl-spec-data"><span>MAG ×4.0K</span><span>HV 12.0 kV</span><span>WD 8.2 mm</span></div>' +
          '<div class="rl-spec-scale"><i></i>50 µm</div>' +
        '</div>' +
        '<div class="rl-file">' +
          '<i class="rl-file-lead"></i>' +
          '<div class="rl-file-box">' +
            '<div>FILE NUMBER: <b class="rl-file-no"></b></div>' +
            '<div>CONFIDENTIALITY: <b>INTERNAL</b></div>' +
          '</div>' +
          '<div class="rl-redact"><i style="--w:92%"></i><i style="--w:68%"></i><i class="rl-redact--h" style="--w:80%"></i></div>' +
          '<div class="rl-code-row">' + barcode(code) + '<span class="rl-code-tx"></span></div>' +
        '</div>' +
        '<div class="rl-foot-r">' +
          '<div class="rl-caution"><i></i><span>CAUTION · AUTHORIZED PERSONNEL ONLY</span></div>' +
          '<div class="rl-prog">' +
            '<div class="rl-prog-head"><span class="rl-prog-label">LOADING</span><span class="rl-pct">000</span><span class="rl-pct-unit">%</span></div>' +
            '<div class="rl-prog-bar"><i></i></div>' +
            '<div class="rl-prog-ticks"></div>' +
          '</div>' +
          '<div class="rl-powered">' + poweredLead + '<b>' + poweredBold + '</b><i></i></div>' +
        '</div>' +
        '<div class="rl-hint">点击任意处跳过 · CLICK TO SKIP</div>' +
      '</div>';

    var $ = function (sel) { return root.querySelector(sel); };
    var spell = function (host, value, cls) {
      var glyphs = Array.from(value);
      host.textContent = '';
      var spans = glyphs.map(function (glyph, i) {
        var span = doc.createElement('span');
        span.className = glyph === ' ' ? (cls + ' ' + cls + '--sp') : cls;
        span.style.setProperty('--i', String(i));
        span.textContent = glyph === ' ' ? '\u00a0' : glyph;
        host.append(span);
        return span;
      });
      host.style.setProperty('--n', String(glyphs.length));
      return spans;
    };

    spell($('.rl-title'), title, 'rl-ch');
    var sub = $('.rl-sub');
    spell(sub, subtitle, 'rl-sc');
    sub.append(Object.assign(doc.createElement('span'), { className: 'rl-caret' }));
    $('.rl-lk-1').textContent = title;
    $('.rl-watermark').textContent = title.split(/\s+/)[0];
    $('.rl-code').textContent = code;
    $('.rl-file-no').textContent = 'AGY-' + (code.replace(/[^0-9A-Z]/gi, '').slice(-4).toUpperCase() || '0001');
    $('.rl-code-tx').textContent = code;
    if (C.allowSkip === false) $('.rl-hint').remove();

    var clock = $('.rl-clock');
    var pct = $('.rl-pct');
    var pad = function (n, w) { return String(n).padStart(w || 2, '0'); };
    var renderClock = function () {
      var d = new Date();
      clock.textContent = d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    };
    renderClock();

    doc.body.append(root);
    if (typeof H.onStart === 'function') { try { H.onStart(); } catch (_) {} }

    var started = false, leaving = false, destroyed = false;
    var t0 = 0, frame = 0, exitFrame = 0, leaveAt = 0;
    var meters = [0, 0];
    var timers = [];
    var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
    var easeInOut = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
    var along = function (stops, ms) {
      if (ms <= stops[0][0]) return stops[0][1];
      for (var i = 1; i < stops.length; i++) {
        if (ms <= stops[i][0]) {
          return stops[i - 1][1] + (stops[i][1] - stops[i - 1][1]) * easeInOut((ms - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
        }
      }
      return stops[stops.length - 1][1];
    };

    var accessText = $('.rl-access-text');
    var scramble = null;
    function startScramble() {
      if (destroyed) return;
      var spans = spell(accessText, ACCESS_TO, 'rl-ac');
      var next = prng(ACCESS_TO + Date.now());
      var begin = performance.now();
      var settleAt = spans.map(function (_, i) { return (100 + i * 18 + (next() % 80)) * speed; });
      scramble = { spans: spans, begin: begin, settleAt: settleAt, next: next, flickAt: 0 };
    }
    function stepScramble(now) {
      if (!scramble) return;
      var elapsed = now - scramble.begin;
      var flick = now >= scramble.flickAt;
      if (flick) scramble.flickAt = now + 45;
      var pending = 0;
      scramble.spans.forEach(function (span, i) {
        var target = ACCESS_TO[i];
        if (target === ' ') return;
        if (elapsed >= scramble.settleAt[i]) {
          if (span.textContent !== target) { span.textContent = target; span.classList.remove('is-raw'); }
        } else {
          pending++;
          if (flick) span.textContent = GLYPHS[scramble.next() % GLYPHS.length];
          span.classList.add('is-raw');
        }
      });
      if (pending === 0) scramble = null;
    }

    function tick() {
      if (destroyed) return;
      var now = performance.now();
      var elapsed = now - t0;
      var ms = elapsed / speed;
      var p, q;
      if (reduced) { p = easeInOut(Math.min(1, elapsed / exitAt)) * 0.97; q = 1; }
      else if (ms < BEAT.ready) { p = along(PROGRESS, ms); q = along(LINK, ms); }
      else { p = q = Math.min(0.99, 0.97 + (ms - BEAT.ready) / 60000); }
      if (leaving) {
        var k = easeInOut(Math.min(1, (now - leaveAt) / 200));
        p = meters[0] + (1 - meters[0]) * k;
        q = meters[1] + (1 - meters[1]) * k;
      } else {
        meters = [p, q];
      }
      root.style.setProperty('--rl-p', p.toFixed(4));
      root.style.setProperty('--rl-q', q.toFixed(4));
      pct.textContent = pad(Math.round(p * 100), 3);
      stepScramble(now);
      frame = requestAnimationFrame(tick);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      timers.forEach(clearTimeout);
      cancelAnimationFrame(frame);
      cancelAnimationFrame(exitFrame);
      window.removeEventListener('keydown', onKey, true);
      root.remove();
      if (activeInstance && activeInstance.root === root) activeInstance = null;
      if (typeof H.onDone === 'function') {
        var cb = H.onDone; H.onDone = null;
        try { cb(); } catch (_) {}
      }
    }

    function leave() {
      if (leaving || destroyed) return;
      leaving = true;
      leaveAt = performance.now();
      if (!reduced && EXITS[exitName] && EXITS[exitName].run) {
        try { EXITS[exitName].run(); } catch (_) { root.dataset.exit = 'fade'; }
      }
      root.classList.add('is-leaving');
      later(destroy, exitMs + 60);
    }

    function decodeExit() {
      var canvas = doc.createElement('canvas');
      canvas.className = 'rl-decode';
      root.append(canvas);
      var width = innerWidth, height = innerHeight, ratio = devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      var ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no 2d ctx');
      ctx.scale(ratio, ratio);
      ctx.font = '500 11px "Cascadia Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      var style = getComputedStyle(root);
      var bg = style.getPropertyValue('--rl-bg').trim();
      var ink = style.getPropertyValue('--rl-ink').trim();
      var acc = style.getPropertyValue('--rl-accent').trim();
      var glyphs = '0123456789ABCDEF<>/{}[]=+*#';
      var cols = Math.ceil(width / 14), rows = Math.ceil(height / 18), count = cols * rows;
      var encodeAt = new Float32Array(count), clearAt = new Float32Array(count), seeds = new Float32Array(count);
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          var i = r * cols + c, x = c / cols;
          encodeAt[i] = x * 260 + Math.random() * 40;
          var wobble = 50 * Math.sin(r * 0.32) + 18 * Math.sin(r * 1.9);
          clearAt[i] = clamp(320 + x * 560 + (Math.random() - 0.5) * 110 + wobble, 320, 1040);
          seeds[i] = Math.random();
        }
      }
      var hash = function (seed, beat) {
        var val = (Math.floor(seed * 0xffffffff) ^ Math.imul(beat + 1, 0x9e3779b9)) >>> 0;
        val = Math.imul(val ^ (val >>> 16), 0x45d9f3b);
        return (val ^ (val >>> 16)) >>> 0;
      };
      var start = performance.now(), hidden = false;
      function draw(now) {
        if (destroyed) { cancelAnimationFrame(exitFrame); return; }
        var t = now - start;
        ctx.clearRect(0, 0, width, height);
        if (t >= 300 && !hidden) {
          root.querySelectorAll('.rl-door, .rl-seam, .rl-stage').forEach(function (el) { el.style.opacity = '0'; });
          hidden = true;
        }
        if (t >= 1100) return;
        for (var r = 0; r < rows; r++) {
          for (var c = 0; c < cols; c++) {
            var idx = r * cols + c;
            if (t < encodeAt[idx] || t >= clearAt[idx]) continue;
            ctx.globalAlpha = 1; ctx.fillStyle = bg; ctx.fillRect(c * 14, r * 18, 14, 18);
            var edge = clearAt[idx] - t < 60;
            ctx.fillStyle = edge || seeds[idx] < 0.06 ? acc : ink;
            ctx.globalAlpha = edge ? 1 : seeds[idx] < 0.06 ? 0.85 : 0.55;
            ctx.fillText(glyphs[hash(seeds[idx], Math.floor(t / 70)) % glyphs.length], c * 14 + 7, r * 18 + 9);
          }
        }
        ctx.globalAlpha = 1;
        exitFrame = requestAnimationFrame(draw);
      }
      exitFrame = requestAnimationFrame(draw);
    }

    function glitchExit() {
      var stage = $('.rl-stage');
      var weights = Array.from({ length: 7 }, function () { return Math.random(); });
      var total = weights.reduce(function (s, w) { return s + w; }, 0) || 1;
      var slices = [], top = 0;
      weights.forEach(function (w, i) {
        var bottom = i === 6 ? innerHeight : top + innerHeight * (0.06 + 0.58 * w / total);
        var slice = doc.createElement('div');
        slice.className = 'rl-slice';
        slice.style.clipPath = 'inset(' + top + 'px 0 ' + (innerHeight - bottom) + 'px 0)';
        var clone = stage.cloneNode(true);
        clone.removeAttribute('id');
        clone.querySelectorAll('[id]').forEach(function (el) { el.removeAttribute('id'); });
        slice.append(clone);
        root.append(slice);
        slices.push(slice);
        top = bottom;
      });
      root.querySelectorAll(':scope > .rl-stage, :scope > .rl-door, :scope > .rl-seam').forEach(function (el) { el.style.opacity = '0'; });
      var offset = function (lo, hi) { return (lo + Math.random() * (hi - lo)) * (Math.random() < 0.5 ? -1 : 1); };
      [0, 90, 180].forEach(function (time) {
        later(function () { slices.forEach(function (s) { s.style.transform = 'translateX(' + offset(8, 48) + 'px)'; }); }, time);
      });
      later(function () {
        slices.forEach(function (s) { s.style.transform = 'translateX(0)'; });
        var first = Math.floor(Math.random() * slices.length);
        var second = (first + 1 + Math.floor(Math.random() * (slices.length - 1))) % slices.length;
        [first, second].forEach(function (i) { slices[i].style.transform = 'translateX(' + offset(6, 14) + 'px)'; });
      }, 270);
      slices.forEach(function (s) {
        var time = 360 + Math.random() * 340;
        later(function () { s.style.opacity = '0'; }, time);
        later(function () { s.style.opacity = '1'; }, time + 40);
        later(function () { s.style.opacity = '0'; }, time + 80);
      });
    }

    function irisExit() {
      var emblemEl = $('.rl-emblem');
      var r = emblemEl && emblemEl.getBoundingClientRect();
      var cx = r && r.width && r.height ? r.left + r.width / 2 : innerWidth / 2;
      var cy = r && r.width && r.height ? r.top + r.height / 2 : innerHeight / 2;
      var d = Math.max.apply(null, [[0, 0], [innerWidth, 0], [0, innerHeight], [innerWidth, innerHeight]].map(function (pt) {
        return Math.hypot(pt[0] - cx, pt[1] - cy);
      }));
      root.style.setProperty('--rl-cx', cx + 'px');
      root.style.setProperty('--rl-cy', cy + 'px');
      root.style.setProperty('--rl-iris-max', String((d / 0.866) / 100 + 0.3));
      if (r && r.width) {
        root.style.setProperty('--rl-gl-left', Math.max(0, r.left - 16) + 'px');
        root.style.setProperty('--rl-gl-up', Math.max(0, r.top - 16) + 'px');
        root.style.setProperty('--rl-gl-down', Math.max(0, innerHeight - r.bottom - 16) + 'px');
      }
      var hex = function (cls, delay) {
        var svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', cls);
        svg.setAttribute('viewBox', '-100 -100 200 200');
        if (delay) svg.style.animationDelay = delay + 'ms';
        var polygon = doc.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        polygon.setAttribute('points', '0,-100 86.6,-50 86.6,50 0,100 -86.6,50 -86.6,-50');
        svg.append(polygon);
        root.append(svg);
      };
      var spot = doc.createElement('i');
      spot.className = 'rl-iris-spot';
      $('.rl-stage').append(spot);
      for (var i = 0; i < 3; i++) hex('rl-iris-ping', i * 90);
      hex('rl-iris-ring');
      hex('rl-iris-ring rl-iris-ring--b');
    }

    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') leave();
    }
    if (C.allowSkip !== false) {
      root.addEventListener('pointerdown', leave);
      window.addEventListener('keydown', onKey, true);
    }

    function start() {
      if (started || destroyed) return;
      started = true;
      t0 = performance.now();
      var playing = false;
      var play = function () {
        if (playing || destroyed) return;
        playing = true;
        root.classList.add('is-playing');
        tick();
      };
      requestAnimationFrame(play);
      later(play, 80);
      if (!reduced) later(startScramble, 600 * speed);
      later(leave, exitAt);
      later(destroy, exitAt + exitMs + 2500);
      timers.push(setInterval(renderClock, 1000));
    }

    start();
    activeInstance = { root: root, skip: leave, dispose: destroy };
    return activeInstance;
  }

  window.__AGY_SPLASH_RHINE__ = { mount: mount };
})();
