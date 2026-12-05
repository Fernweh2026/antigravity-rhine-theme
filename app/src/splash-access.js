/* ============================================================================
 * agy-rhine-theme — Mode 1: Interactive Access Authorization Startup Splash
 * Ported & adapted for Antigravity Desktop from dsh-startup-screen.
 * ========================================================================== */
(function () {
  'use strict';

  var ROOT_ID = 'agy-startup-root';

  /* Antigravity official emblem path (from loadingOverlay.js, viewBox 0 0 180 180) */
  var AGY_MARK_PATH =
    'M144.248 149.062C151.748 154.688 162.998 150.938 152.685 140.625' +
    'C121.748 110.625 128.31 28.125 89.8727 28.125' +
    'C51.4352 28.125 57.9977 110.625 27.0602 140.625' +
    'C15.8102 151.875 27.9977 154.688 35.4977 149.062' +
    'C64.5602 129.375 62.6852 94.6875 89.8727 94.6875' +
    'C117.06 94.6875 115.185 129.375 144.248 149.062Z';

  var STEPS = [
    {
      zh: '需要访问许可',
      en: 'ACCESS PERMISSION REQUIRED',
      say: 'Access permission required.',
      audio: 'line-1',
      log: '等待用户授权…',
      logEn: 'AWAITING OPERATOR CONSENT',
      badge: 'AUTHORIZATION',
      action: 'grant',
      btnZh: '授予访问权限',
      btnEn: 'GRANT ACCESS',
      hold: 900,
      progress: 0.34,
    },
    {
      zh: '身份资料确认',
      en: 'IDENTITY VERIFICATION',
      say: 'Identity verification.',
      audio: 'line-2',
      log: '核对身份资料…',
      logEn: 'MATCHING OPERATOR RECORD',
      badge: 'IDENTITY',
      action: 'confirm',
      btnZh: '确认身份',
      btnEn: 'CONFIRM IDENTITY',
      hold: 700,
      progress: 0.50,
    },
    {
      zh: '接收访问需求',
      en: 'ACCESS REQUEST RECEIVED',
      say: 'Access request received.',
      audio: 'line-3',
      log: '接收访问需求，建立终端链路…',
      logEn: 'HANDSHAKE ESTABLISHED',
      badge: 'REQUEST',
      action: 'auto',
      hold: 1200,
      progress: 0.66,
      assembleLogo: true,
    },
    {
      zh: '开始读取权限',
      en: 'PERMISSION READ STARTED',
      say: 'Beginning permission read.',
      audio: 'line-4',
      log: '开始读取权限，加载工作区与智能体环境…',
      logEn: 'READING PERMISSION SET',
      badge: 'READ',
      action: 'auto',
      hold: 1200,
      progress: 0.80,
      hex: true,
    },
    {
      zh: '读取完毕 · 核验通过',
      en: 'READ COMPLETE · VERIFIED',
      say: 'Read complete. Verification passed.',
      audio: 'line-5',
      log: '读取完毕，核验通过，访问权限已授予',
      logEn: 'PERMISSION AUTHORIZED',
      badge: 'VERIFY',
      action: 'auto',
      hold: 1600,
      progress: 0.93,
      reticle: true,
    },
  ];

  var activeInstance = null;

  function clampNum(v, lo, hi) {
    var n = Number(v);
    return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
  }

  function base64ToArrayBuffer(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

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

    var dark = C.resolvedDark === true;
    var accent = C.resolvedAccent || '#e46f24';
    var speed = clampNum(C.speed, 0.35, 3) || 1;
    var identityIdClean = String(C.identityId || C.identity || 'OPERATOR')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 16) || 'OPERATOR';

    var finished = false;
    var skipped = false;
    var timers = [];
    var waiters = [];
    var hexTimer = null;
    var clockTimer = null;
    var stallTimer = null;
    var blurredNodes = [];
    var keyListener = null;

    function ms(base) { return Math.round(base / speed); }
    function el(tag, cls, text) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }

    function svgMark(cls) {
      var ns = 'http://www.w3.org/2000/svg';
      var svg = doc.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 180 180');
      svg.setAttribute('aria-hidden', 'true');
      if (cls) svg.setAttribute('class', cls);
      var p = doc.createElementNS(ns, 'path');
      p.setAttribute('d', AGY_MARK_PATH);
      svg.appendChild(p);
      return svg;
    }

    function typeIn(host, text, stagger) {
      host.textContent = '';
      var frag = doc.createDocumentFragment();
      var n = 0;
      for (var i = 0; i < text.length; i++) {
        var ch = text.charAt(i);
        if (ch === ' ') {
          frag.appendChild(doc.createTextNode('\u00a0'));
          continue;
        }
        var s = el('span', 'dsu-ch', ch);
        s.style.transitionDelay = Math.round(n * stagger) + 'ms';
        frag.appendChild(s);
        n++;
      }
      host.appendChild(frag);
    }

    /* ── Audio & Voice Engine (Base64 ArrayBuffer -> HTTP preview fallback -> WebAudio/TTS) ── */
    var audio = (function () {
      var ctx = null;
      var buffers = {};
      var pending = {};

      function ac(force) {
        if (!C.sound && !force) return null;
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          if (!ctx) ctx = new AC();
          if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume().catch(function () {});
          return ctx;
        } catch (_) { return null; }
      }

      function vol(gain) {
        return Math.max(0.0002, (gain == null ? 0.05 : gain) * clampNum(C.soundVolume, 0, 1) * 2);
      }

      function tone(freq, dur, type, gain, delay, glideTo) {
        var c = ac(); if (!c) return;
        try {
          var t0 = c.currentTime + (delay || 0);
          var o = c.createOscillator(), g = c.createGain();
          o.type = type || 'sine';
          o.frequency.setValueAtTime(freq, t0);
          if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(vol(gain), t0 + Math.min(0.02, dur * 0.3));
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
          o.connect(g); g.connect(c.destination);
          o.start(t0); o.stop(t0 + dur + 0.03);
        } catch (_) {}
      }

      function noise(dur, gain) {
        var c = ac(); if (!c) return;
        try {
          var n = Math.floor(c.sampleRate * dur);
          var buf = c.createBuffer(1, n, c.sampleRate);
          var d = buf.getChannelData(0);
          for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
          var src = c.createBufferSource(); src.buffer = buf;
          var f = c.createBiquadFilter(); f.type = 'bandpass';
          f.frequency.value = 1500; f.Q.value = 0.6;
          var g = c.createGain(); g.gain.value = vol(gain);
          src.connect(f); f.connect(g); g.connect(c.destination);
          src.start();
        } catch (_) {}
      }

      function decodeByName(name, forceAc) {
        if (buffers[name]) return Promise.resolve(true);
        if (pending[name]) return pending[name];
        pending[name] = new Promise(function (resolve) {
          var c = ac(forceAc);
          if (!c) { resolve(false); return; }
          var inlineB64 = A.audio && A.audio[name];
          var abPromise;
          if (inlineB64) {
            try { abPromise = Promise.resolve(base64ToArrayBuffer(inlineB64)); }
            catch (_) { abPromise = Promise.resolve(null); }
          } else if (A.audioBaseUrl) {
            abPromise = fetch(A.audioBaseUrl + name + '.mp3')
              .then(function (r) { return r.ok ? r.arrayBuffer() : null; })
              .catch(function () { return null; });
          } else {
            abPromise = Promise.resolve(null);
          }
          abPromise
            .then(function (ab) { return ab ? c.decodeAudioData(ab) : null; })
            .then(function (buf) {
              if (buf) { buffers[name] = buf; resolve(true); }
              else resolve(false);
            })
            .catch(function () { resolve(false); });
        });
        return pending[name];
      }

      function playAsset(name, gain) {
        if (C.sfxSource === 'synth') return false;
        var c = ac(); if (!c) return false;
        var buf = buffers[name];
        if (!buf) { decodeByName(name, false); return false; }
        try {
          var src = c.createBufferSource();
          src.buffer = buf;
          var g = c.createGain();
          g.gain.value = Math.min(1, (gain == null ? 0.55 : gain) * clampNum(C.soundVolume, 0, 1) * 2);
          src.connect(g); g.connect(c.destination);
          src.start();
          return true;
        } catch (_) { return false; }
      }

      function playAssetAndWait(name, gain) {
        return new Promise(function (resolve) {
          var c = ac(true);
          var buf = buffers[name];
          if (!c || !buf) { resolve(0); return; }
          var done = false;
          function fin(durMs) { if (done) return; done = true; resolve(durMs); }
          try {
            var src = c.createBufferSource();
            src.buffer = buf;
            var g = c.createGain();
            g.gain.value = Math.min(1, (gain == null ? 0.85 : gain) * clampNum(C.voiceVolume, 0, 1) * 1.6);
            src.connect(g); g.connect(c.destination);
            src.onended = function () { fin(Math.round(buf.duration * 1000)); };
            src.start();
            setTimeout(function () { fin(Math.round(buf.duration * 1000)); }, buf.duration * 1000 + 1500);
          } catch (_) { fin(0); }
        });
      }

      return {
        resume: function () { ac(true); decodeByName('sfx-tick', false); decodeByName('sfx-ticks-run', false); },
        ensureVoice: function (name) {
          if (C.voiceSource === 'tts') return Promise.resolve(false);
          return decodeByName(name, true);
        },
        playAssetAndWait: playAssetAndWait,
        tick: function () { if (!playAsset('sfx-tick', 0.45)) tone(1760, 0.035, 'square', 0.022); },
        confirm: function () { if (!playAsset('sfx-tick', 0.85)) { tone(660, 0.09, 'triangle', 0.07); tone(990, 0.17, 'triangle', 0.055, 0.085); } },
        tickRun: function () { playAsset('sfx-ticks-run', 0.5); },
        step: function () { if (!playAsset('sfx-tick', 0.6)) { tone(880, 0.05, 'sine', 0.05); tone(1320, 0.07, 'sine', 0.028, 0.045); } },
        sweep: function () { noise(0.75, 0.035); },
        cue: function () { tone(1046.5, 0.05, 'sine', 0.028); tone(1568, 0.06, 'sine', 0.02, 0.075); },
        rise: function () { tone(220, 1.1, 'sine', 0.032, 0, 990); },
        chime: function () {
          tone(659.25, 0.9, 'sine', 0.055);
          tone(830.61, 0.9, 'sine', 0.04, 0.09);
          tone(987.77, 1.3, 'sine', 0.045, 0.18);
        },
        close: function () { try { if (ctx && ctx.close) ctx.close(); } catch (_) {} ctx = null; },
      };
    })();

    var voice = (function () {
      var supported = typeof window !== 'undefined' && !!window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function';
      var voices = [];
      var picked = { en: null, zh: null };
      var meter = null;

      function score(v, want) {
        var name = String(v.name || '').toLowerCase();
        var lang = String(v.lang || '').toLowerCase();
        var sc = 0;
        if (/natural|neural|online|premium|enhanced|siri|google/.test(name)) sc += 60;
        if (/aria|jenny|michelle|emma|ava|libby|sonia|zira|samantha|xiaoxiao|xiaoyi|huihui|女声/.test(name)) sc += 40;
        if (/david|mark|guy|ryan|george|daniel|alex|yunxi|kangkang/.test(name)) sc -= 45;
        if (lang.indexOf(want) === 0) sc += 25;
        if (v.localService) sc += 4;
        return sc;
      }
      function bestFor(want) {
        if (!voices.length) return null;
        var pool = voices.filter(function (v) { return String(v.lang || '').toLowerCase().indexOf(want) === 0; });
        if (!pool.length) pool = voices.slice();
        var best = null, bs = -1e9;
        for (var i = 0; i < pool.length; i++) {
          var sc = score(pool[i], want);
          if (sc > bs) { bs = sc; best = pool[i]; }
        }
        return best;
      }
      function load() {
        if (!supported) return;
        try { voices = window.speechSynthesis.getVoices() || []; } catch (_) { voices = []; }
        picked.en = bestFor('en');
        picked.zh = bestFor('zh');
      }
      function setMeter(on) { if (meter) meter.classList.toggle('dsu-on', !!on); }

      function ttsLine(en, zh) {
        return new Promise(function (resolve) {
          if (!supported || !C.voice || finished) { resolve(0); return; }
          var items = [];
          if (C.voiceLang === 'zh') { if (zh) items.push({ t: zh, l: 'zh-CN' }); }
          else if (C.voiceLang === 'both') {
            if (zh) items.push({ t: zh, l: 'zh-CN' });
            if (en) items.push({ t: en, l: 'en-US' });
          } else if (en) items.push({ t: en, l: 'en-US' });
          if (!items.length) { resolve(0); return; }

          if (C.voiceCue !== false) audio.cue();
          var startedAt = Date.now();
          var lead = clampNum(C.voiceLead, 0, 1200);
          var settled = false;
          var wd = null;
          function settle() {
            if (settled) return;
            settled = true;
            if (wd) clearTimeout(wd);
            setMeter(false);
            resolve(Math.max(0, Date.now() - startedAt));
          }
          setTimeout(function () {
            if (finished) { settle(); return; }
            for (var i = 0; i < items.length; i++) {
              var u = new window.SpeechSynthesisUtterance(items[i].t);
              var v = items[i].l.indexOf('zh') === 0 ? picked.zh : picked.en;
              if (v) { u.voice = v; u.lang = v.lang || items[i].l; } else u.lang = items[i].l;
              u.rate = clampNum(C.voiceRate, 0.5, 2);
              u.pitch = clampNum(C.voicePitch, 0, 2);
              u.volume = clampNum(C.voiceVolume, 0, 1);
              if (i === items.length - 1) {
                u.onstart = function () { setMeter(true); };
                u.onend = settle;
                u.onerror = settle;
              }
              try { window.speechSynthesis.speak(u); } catch (_) { if (i === items.length - 1) settle(); }
            }
            wd = setTimeout(settle, 3500);
          }, lead);
        });
      }

      return {
        load: load,
        attach: function (node) { meter = node; },
        line: function (en, zh, asset) {
          if (asset && C.voice && C.voiceSource !== 'tts' && !finished) {
            return audio.ensureVoice(asset).then(function (ok) {
              if (!ok || finished) return 0;
              if (C.voiceCue !== false) audio.cue();
              setMeter(true);
              return audio.playAssetAndWait(asset, 0.85).then(function (dur) {
                setMeter(false);
                return dur;
              });
            }).then(function (dur) {
              if (dur > 0) return dur;
              return ttsLine(en, zh);
            });
          }
          return ttsLine(en, zh);
        },
        unlock: function () {
          try { if (supported) window.speechSynthesis.resume(); } catch (_) {}
          audio.resume();
        },
        stop: function () {
          try { if (supported) window.speechSynthesis.cancel(); } catch (_) {}
          setMeter(false);
        },
      };
    })();

    /* ── DOM Construction ─────────────────────────────────────────────────── */
    var old = doc.getElementById(ROOT_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var root = el('div', 'dsu-root');
    root.id = ROOT_ID;
    root.classList.toggle('dsu-dark', dark);
    root.style.setProperty('--dsu-speed', String(speed));
    root.style.setProperty('--dsu-accent', accent);
    root.style.setProperty('--dsu-glitch-a', C.glitchA || '#ff3b30');
    root.style.setProperty('--dsu-glitch-b', C.glitchB || '#2971b8');

    function blurAppBackdrop(px) {
      try {
        for (var i = 0; i < doc.body.children.length; i++) {
          var node = doc.body.children[i];
          if (!node || !node.style || node.id === ROOT_ID || node.id === 'agy-rhine-badge' || node.id === 'agy-rhine-panel') continue;
          blurredNodes.push({ node: node, filter: node.style.filter || '' });
          node.style.transition = 'filter 420ms ease';
          node.style.filter = px > 0 ? 'blur(' + px + 'px)' : '';
        }
      } catch (_) {}
    }

    function restoreAppBackdrop() {
      for (var i = 0; i < blurredNodes.length; i++) {
        try {
          blurredNodes[i].node.style.filter = blurredNodes[i].filter;
          blurredNodes[i].node.style.transition = '';
        } catch (_) {}
      }
      blurredNodes.length = 0;
    }

    var backdropOn = false;
    if (C.glass) {
      root.classList.add('dsu-glass');
      root.style.setProperty('--dsu-glass-alpha', String(clampNum(C.glassOpacity, 0.15, 0.95)));
      root.style.setProperty('--dsu-glass-blur', clampNum(C.glassBlur, 0, 60) + 'px');
      root.style.setProperty('--dsu-glass-sat', clampNum(C.glassSaturate, 100, 200) + '%');
      backdropOn = true;
      var bdBlur = clampNum(C.glassBackdropBlur, 0, 60);
      root.style.setProperty('--dsu-backdrop-blur', bdBlur + 'px');
      if (bdBlur > 0) blurAppBackdrop(bdBlur);
    }

    root.innerHTML =
      '<div class="dsu-drag"></div>' +
      '<div class="dsu-plate"></div>' +
      '<div class="dsu-vignette"></div>' +
      '<div class="dsu-watermark"></div>' +
      '<div class="dsu-grain"></div>' +
      '<div class="dsu-black">' +
        '<div class="dsu-black-inner"></div>' +
        '<div class="dsu-sweep"></div>' +
      '</div>' +
      '<div class="dsu-wash"></div>' +
      '<header class="dsu-brand">' +
        '<div class="dsu-brand-1"></div><div class="dsu-brand-2"></div>' +
        '<div class="dsu-brand-3"><b></b><span></span></div>' +
      '</header>' +
      '<div class="dsu-stepcount">[ 00 / 06 ] INIT</div>' +
      '<div class="dsu-center">' +
        '<div class="dsu-status"><span class="dsu-status-zh"></span><i class="dsu-caret"></i></div>' +
        '<div class="dsu-sub-en"></div>' +
        '<div class="dsu-rule"></div>' +
        '<div class="dsu-logo"></div>' +
        '<div class="dsu-dots" hidden></div>' +
      '</div>' +
      '<div class="dsu-idline"></div>' +
      '<div class="dsu-reticle"></div>' +
      '<div class="dsu-hex"></div>' +
      '<div class="dsu-welcome">' +
        '<div class="dsu-w1">WELCOME TO</div>' +
        '<div class="dsu-w2"></div>' +
        '<div class="dsu-w3"></div>' +
        '<div class="dsu-w4"></div>' +
      '</div>' +
      '<div class="dsu-action">' +
        '<div class="dsu-card" hidden></div>' +
        '<button class="dsu-btn" type="button">' +
          '<span class="dsu-btn-zh"></span><span class="dsu-btn-en"></span>' +
        '</button>' +
        '<div class="dsu-hint"></div>' +
      '</div>' +
      '<div class="dsu-frame">' +
        '<i class="dsu-corner dsu-c-tl"></i><i class="dsu-corner dsu-c-tr"></i>' +
        '<i class="dsu-corner dsu-c-bl"></i><i class="dsu-corner dsu-c-br"></i>' +
        '<div class="dsu-scanline"></div>' +
      '</div>' +
      '<div class="dsu-slats"></div>' +
      '<div class="dsu-voice"><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="dsu-meta"><span class="dsu-meta-1"></span><span class="dsu-meta-2"></span></div>' +
      '<div class="dsu-skip">SKIP ▸</div>' +
      '<footer class="dsu-foot"><span></span><i></i></footer>' +
      '<div class="dsu-subtitle">' +
        '<span class="dsu-sub-zh"></span><span class="dsu-sub-en2"></span>' +
      '</div>' +
      '<div class="dsu-progress"><i></i></div>' +
      '<div class="dsu-bloom"></div>' +
      '<div class="dsu-streak"></div>' +
      '<div class="dsu-flash"></div>';

    if (backdropOn) {
      root.insertBefore(el('div', 'dsu-backdrop'), root.firstChild);
    }

    doc.body.appendChild(root);

    function q(sel) { return root.querySelector(sel); }
    var ui = {
      plate: q('.dsu-plate'), watermark: q('.dsu-watermark'),
      black: q('.dsu-black'), blackInner: q('.dsu-black-inner'),
      sweep: q('.dsu-sweep'), wash: q('.dsu-wash'), flash: q('.dsu-flash'),
      bloom: q('.dsu-bloom'), streak: q('.dsu-streak'), vignette: q('.dsu-vignette'),
      brand: q('.dsu-brand'), center: q('.dsu-center'),
      brand1: q('.dsu-brand-1'), brand2: q('.dsu-brand-2'),
      brand3b: q('.dsu-brand-3 b'), brand3s: q('.dsu-brand-3 span'),
      stepcount: q('.dsu-stepcount'), status: q('.dsu-status'),
      statusZh: q('.dsu-status-zh'), caret: q('.dsu-caret'),
      subEn: q('.dsu-sub-en'), rule: q('.dsu-rule'),
      logo: q('.dsu-logo'), dots: q('.dsu-dots'),
      idline: q('.dsu-idline'), reticle: q('.dsu-reticle'), hex: q('.dsu-hex'),
      welcome: q('.dsu-welcome'), w1: q('.dsu-w1'), w2: q('.dsu-w2'), w3: q('.dsu-w3'), w4: q('.dsu-w4'),
      action: q('.dsu-action'), card: q('.dsu-card'), btn: q('.dsu-btn'),
      btnZh: q('.dsu-btn-zh'), btnEn: q('.dsu-btn-en'), hint: q('.dsu-hint'),
      skip: q('.dsu-skip'), foot: q('.dsu-foot'), footText: q('.dsu-foot span'),
      subZh: q('.dsu-sub-zh'), subEn2: q('.dsu-sub-en2'),
      progress: q('.dsu-progress'), bar: q('.dsu-progress i'),
      frame: q('.dsu-frame'), scanline: q('.dsu-scanline'),
      slats: q('.dsu-slats'), voice: q('.dsu-voice'),
      meta: q('.dsu-meta'), meta1: q('.dsu-meta-1'), meta2: q('.dsu-meta-2'),
    };

    ui.brand1.textContent = C.brand1 || 'ANTIGRAVITY';
    ui.brand2.textContent = C.brand2 || 'SYNTHESIZE INTELLIGENCE';
    ui.brand3b.textContent = C.brand3a || 'RHINE';
    ui.brand3s.textContent = C.brand3b || 'OS';
    ui.footText.textContent = C.footer || 'POWERED BY GEMINI';
    ui.w2.textContent = C.welcomeBox || 'ANTIGRAVITY';
    ui.w4.textContent = '欢迎 ' + (C.identity || 'OPERATOR') + ' 访问';
    ui.idline.textContent = '· ID CONFIRMED : ' + identityIdClean;

    ui.blackInner.appendChild(svgMark('dsu-whale'));
    ui.blackInner.appendChild(el('div', 'dsu-black-zh', C.orgZh || '反重力终端'));
    ui.blackEn = el('div', 'dsu-black-en', C.orgEn || 'ANTIGRAVITY');
    ui.blackInner.appendChild(ui.blackEn);
    ui.blackInner.appendChild(el('div', 'dsu-black-sub', C.orgSub || 'RHINE LAB EDITION'));

    ui.logo.appendChild(svgMark());
    ui.logo.appendChild(el('div', 'dsu-logolabel', 'A N T I G R A V I T Y'));
    ui.w3.appendChild(svgMark());
    ui.w3.appendChild(el('span', 'dsu-w3label', 'A N T I G R A V I T Y  ·  R H I N E  O S'));

    // Faint archival panels
    [[0.60, 0.02, 0.16, 0.96], [0.78, 0.02, 0.16, 0.96], [0.96, 0.02, 0.16, 0.96], [0.05, 0.02, 0.10, 0.5]].forEach(function (b) {
      var n = el('div', 'dsu-wm');
      n.style.left = (b[0] * 100) + '%'; n.style.top = (b[1] * 100) + '%';
      n.style.width = (b[2] * 100) + '%'; n.style.height = (b[3] * 100) + '%';
      ui.watermark.appendChild(n);
    });

    for (var si = 0; si < STEPS.length + 1; si++) ui.slats.appendChild(el('i', 'dsu-slat'));
    ui.meta1.textContent = 'REV ' + (C.appVersion || '2.35') + ' · DESKTOP TERMINAL';
    function paintClock() {
      var d = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      ui.meta2.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }
    paintClock();
    clockTimer = setInterval(paintClock, 1000);

    // Concentric reticle SVG
    (function buildReticle() {
      var ns = 'http://www.w3.org/2000/svg';
      var svg = doc.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 400 400');
      function arc(cx, cy, r, a0, a1, cls, cap) {
        var rad = function (d) { return (d - 90) * Math.PI / 180; };
        var x0 = cx + r * Math.cos(rad(a0)), y0 = cy + r * Math.sin(rad(a0));
        var x1 = cx + r * Math.cos(rad(a1)), y1 = cy + r * Math.sin(rad(a1));
        var large = (a1 - a0) > 180 ? 1 : 0;
        var p = doc.createElementNS(ns, 'path');
        p.setAttribute('d', 'M' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2));
        p.setAttribute('class', cls);
        if (cap) p.setAttribute('stroke-linecap', cap);
        return { node: p, x: x1, y: y1, x0: x0, y0: y0 };
      }
      var gA = doc.createElementNS(ns, 'g'); gA.setAttribute('class', 'dsu-ret-rot-a');
      var a = arc(200, 200, 150, 215, 505, 'dsu-ring-a', 'round');
      gA.appendChild(a.node);
      var da = doc.createElementNS(ns, 'circle'); da.setAttribute('class', 'dsu-dot-a');
      da.setAttribute('cx', a.x.toFixed(2)); da.setAttribute('cy', a.y.toFixed(2)); da.setAttribute('r', '7');
      gA.appendChild(da); svg.appendChild(gA);

      var gB = doc.createElementNS(ns, 'g'); gB.setAttribute('class', 'dsu-ret-rot-b');
      var b = arc(200, 200, 104, 200, 490, 'dsu-ring-b', 'round');
      gB.appendChild(b.node);
      var db = doc.createElementNS(ns, 'circle'); db.setAttribute('class', 'dsu-dot-b');
      db.setAttribute('cx', b.x0.toFixed(2)); db.setAttribute('cy', b.y0.toFixed(2)); db.setAttribute('r', '4');
      gB.appendChild(db); svg.appendChild(gB);

      var gC = doc.createElementNS(ns, 'g');
      gC.appendChild(arc(200, 200, 62, 118, 242, 'dsu-bracket', 'round').node);
      gC.appendChild(arc(200, 200, 62, 298, 62, 'dsu-bracket', 'round').node);
      svg.appendChild(gC);

      [[152, 132], [252, 268], [278, 150]].forEach(function (pt) {
        var c = doc.createElementNS(ns, 'circle');
        c.setAttribute('class', 'dsu-dot-o'); c.setAttribute('cx', pt[0]); c.setAttribute('cy', pt[1]); c.setAttribute('r', '2.8');
        svg.appendChild(c);
      });
      ui.reticle.appendChild(svg);
    })();

    /* ── Timeline helpers ─────────────────────────────────────────────────── */
    function disarmStall() { if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; } }
    function armStall() {
      disarmStall();
      stallTimer = setTimeout(function () { if (!finished) finish(); }, 15000);
    }

    function wait(base) {
      return new Promise(function (resolve) {
        if (skipped || finished) return resolve();
        var done = false;
        function fin() {
          if (done) return;
          done = true;
          var idx = waiters.indexOf(fin);
          if (idx >= 0) waiters.splice(idx, 1);
          resolve();
        }
        timers.push(setTimeout(fin, Math.max(0, ms(base))));
        waiters.push(fin);
      });
    }

    function waitAction() {
      return new Promise(function (resolve) {
        if (skipped || finished || !C.requireInteraction) return resolve();
        disarmStall();
        var done = false;
        function fin() {
          if (done) return;
          done = true;
          cleanup();
          armStall();
          resolve();
        }
        function onKey(e) {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); fin(); }
        }
        function onClick(e) { e.preventDefault(); fin(); }
        function cleanup() {
          ui.btn.removeEventListener('click', onClick);
          ui.action.removeEventListener('click', onClick);
          doc.removeEventListener('keydown', onKey);
          var idx = waiters.indexOf(fin);
          if (idx >= 0) waiters.splice(idx, 1);
        }
        ui.btn.addEventListener('click', onClick);
        ui.action.addEventListener('click', onClick);
        doc.addEventListener('keydown', onKey);
        waiters.push(fin);
      });
    }

    function releaseAll() {
      for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
      timers.length = 0;
      var list = waiters.slice();
      waiters.length = 0;
      for (var j = 0; j < list.length; j++) { try { list[j](); } catch (_) {} }
    }

    function setProgress(p) { ui.bar.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%'; }
    function setSlats(active) {
      for (var i = 0; i < ui.slats.children.length; i++) {
        var idx = i + 1;
        ui.slats.children[i].classList.toggle('dsu-on', idx === active);
        ui.slats.children[i].classList.toggle('dsu-past', idx < active);
      }
    }
    function sweep() {
      ui.scanline.classList.remove('dsu-go');
      void ui.scanline.offsetWidth;
      ui.scanline.classList.add('dsu-go');
    }
    function setSubtitle(zh, en) {
      ui.subZh.classList.remove('dsu-in');
      ui.subEn2.classList.remove('dsu-in');
      timers.push(setTimeout(function () {
        if (finished) return;
        ui.subZh.textContent = zh || '';
        ui.subEn2.textContent = en || '';
        ui.subZh.classList.add('dsu-in');
        if (en) ui.subEn2.classList.add('dsu-in');
      }, ms(140)));
    }
    function setStepCount(i, code) {
      ui.stepcount.textContent = '[ ' + String(i).padStart(2, '0') + ' / ' + String(STEPS.length + 1).padStart(2, '0') + ' ] ' + code;
    }
    function startHex() {
      function paint() {
        var out = [];
        for (var i = 0; i < 12; i++) {
          var s = '';
          for (var j = 0; j < 26; j++) {
            s += '0123456789ABCDEF'.charAt(Math.floor(Math.random() * 16));
            if (j % 2 === 1) s += ' ';
          }
          out.push(s);
        }
        ui.hex.innerHTML = out.join('<br>');
      }
      paint();
      ui.hex.classList.add('dsu-in');
      audio.tickRun();
      hexTimer = setInterval(paint, 110);
    }
    function stopHex() {
      if (hexTimer) { clearInterval(hexTimer); hexTimer = null; }
      ui.hex.classList.remove('dsu-in');
    }

    function assembleLogo() {
      ui.logo.classList.add('dsu-in');
      ui.dots.hidden = false;
      var path = ui.logo.querySelector('path');
      if (path && typeof path.getTotalLength === 'function') {
        try {
          var len = path.getTotalLength();
          path.style.fill = 'none';
          path.style.stroke = 'currentColor';
          path.style.strokeWidth = '3.5';
          path.style.strokeDasharray = len;
          path.style.strokeDashoffset = len;
          path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
            duration: ms(1350), easing: 'cubic-bezier(.55,.06,.24,1)', fill: 'forwards',
          });
          timers.push(setTimeout(function () {
            path.style.transition = 'fill ' + ms(420) + 'ms ease, stroke-width ' + ms(420) + 'ms ease';
            path.style.fill = '';
            path.style.strokeWidth = '0';
          }, ms(1400)));
        } catch (_) {}
      }
      return wait(300);
    }

    function showAction(step) {
      ui.btnZh.textContent = step.btnZh;
      ui.btnEn.textContent = step.btnEn;
      ui.card.hidden = step.action !== 'confirm';
      if (step.action === 'confirm') {
        ui.card.innerHTML = '';
        [
          ['身份名称', C.identity || 'RHINE LAB', true],
          ['身份编号', identityIdClean, false],
          ['权限等级', C.accessLevel != null ? String(C.accessLevel) : '3', false],
        ].forEach(function (r) {
          var row = el('div', 'dsu-card-row');
          row.appendChild(el('span', null, r[0]));
          row.appendChild(el('b', r[2] ? 'dsu-zhname' : null, r[1]));
          ui.card.appendChild(row);
        });
      }
      ui.hint.innerHTML = '按 <kbd>Enter</kbd> / <kbd>Space</kbd>，或点击按钮继续';
      ui.action.classList.add('dsu-in');
      ui.btn.classList.add('dsu-pulse');
    }
    function hideAction() {
      ui.action.classList.remove('dsu-in');
      ui.btn.classList.remove('dsu-pulse');
    }

    function dispose() {
      finished = true;
      disarmStall();
      restoreAppBackdrop();
      releaseAll();
      stopHex();
      if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
      voice.stop();
      audio.close();
      if (keyListener) { doc.removeEventListener('keydown', keyListener); keyListener = null; }
      doc.removeEventListener('pointerdown', unlockAudio, true);
      doc.removeEventListener('keydown', unlockAudio, true);
      if (root && root.parentNode) root.parentNode.removeChild(root);
      if (activeInstance && activeInstance.root === root) activeInstance = null;
      if (typeof H.onDone === 'function') {
        var cb = H.onDone; H.onDone = null;
        try { cb(); } catch (_) {}
      }
    }

    function finish() {
      if (finished) return;
      finished = true;
      disarmStall();
      restoreAppBackdrop();
      releaseAll();
      stopHex();
      voice.stop();
      if (clockTimer) { clearInterval(clockTimer); clockTimer = null; }
      if (keyListener) { doc.removeEventListener('keydown', keyListener); keyListener = null; }
      doc.removeEventListener('pointerdown', unlockAudio, true);
      doc.removeEventListener('keydown', unlockAudio, true);
      root.classList.add('dsu-gone');
      setTimeout(function () {
        audio.close();
        if (root && root.parentNode) root.parentNode.removeChild(root);
        if (activeInstance && activeInstance.root === root) activeInstance = null;
        if (typeof H.onDone === 'function') {
          var cb = H.onDone; H.onDone = null;
          try { cb(); } catch (_) {}
        }
      }, ms(820));
    }

    function requestSkip() {
      if (skipped || finished) return;
      skipped = true;
      releaseAll();
      finish();
    }

    // Unlock audio on first gesture & preload voice assets immediately
    voice.attach(ui.voice);
    voice.load();
    if (C.voiceSource !== 'tts') {
      STEPS.forEach(function (st) { if (st.audio) audio.ensureVoice(st.audio); });
      audio.ensureVoice('line-6');
    }
    var unlocked = false;
    function unlockAudio() {
      if (unlocked) return;
      unlocked = true;
      voice.unlock();
      doc.removeEventListener('pointerdown', unlockAudio, true);
      doc.removeEventListener('keydown', unlockAudio, true);
    }
    doc.addEventListener('pointerdown', unlockAudio, true);
    doc.addEventListener('keydown', unlockAudio, true);

    if (C.allowSkip !== false) {
      ui.skip.hidden = false;
      ui.skip.addEventListener('click', function (e) { e.stopPropagation(); requestSkip(); });
      keyListener = function (e) { if (e.key === 'Escape') requestSkip(); };
      doc.addEventListener('keydown', keyListener);
    } else {
      ui.skip.hidden = true;
    }

    setProgress(0.05);
    if (typeof H.onStart === 'function') { try { H.onStart(); } catch (_) {} }

    function run() {
      armStall();
      return Promise.resolve()
        .then(function () { return wait(760); })
        .then(function () { ui.blackInner.classList.add('dsu-in'); audio.rise(); return wait(240); })
        .then(function () { ui.blackEn.classList.add('dsu-tighten'); return wait(840); })
        .then(function () { ui.sweep.classList.add('dsu-go'); return wait(720); })
        .then(function () {
          ui.blackInner.classList.add('dsu-out');
          audio.sweep();
          ui.wash.style.transition = 'opacity ' + ms(220) + 'ms linear';
          ui.wash.style.opacity = '1';
          return wait(260);
        })
        .then(function () {
          ui.plate.style.transition = 'opacity ' + ms(900) + 'ms ease';
          ui.plate.style.opacity = '1';
          if (C.glass) {
            timers.push(setTimeout(function () { try { root.style.background = 'transparent'; } catch (_) {} }, ms(900) + 60));
          }
          ui.watermark.style.transition = 'opacity ' + ms(1100) + 'ms ease';
          ui.watermark.style.opacity = '1';
          ui.wash.style.transition = 'opacity ' + ms(720) + 'ms cubic-bezier(.2,.9,.2,1)';
          ui.wash.style.opacity = '0';
          ui.black.style.transition = 'opacity ' + ms(720) + 'ms ease';
          ui.black.style.opacity = '0';
          return wait(740);
        })
        .then(function () {
          ui.brand.classList.add('dsu-in');
          ui.foot.classList.add('dsu-in');
          ui.stepcount.classList.add('dsu-in');
          ui.idline.classList.add('dsu-in');
          ui.frame.classList.add('dsu-in');
          ui.slats.classList.add('dsu-in');
          ui.meta.classList.add('dsu-in');
          ui.vignette.classList.add('dsu-in');
          ui.voice.classList.add('dsu-in');
          setProgress(0.12);
          setStepCount(0, 'BOOT');
          setSlats(0);
          setSubtitle('系统自检中…', 'SYSTEM SELF-CHECK');
          if (C.allowSkip !== false) ui.skip.classList.add('dsu-in');
          return wait(660);
        })
        .then(function () { ui.black.style.display = 'none'; sweep(); })
        .then(function () {
          var chain = Promise.resolve();
          STEPS.forEach(function (step, i) {
            chain = chain.then(function () {
              if (finished || skipped) return;
              armStall();
              var n = i + 1;
              if (i >= 2) ui.idline.classList.remove('dsu-in');
              setStepCount(n, step.badge);
              setSlats(n);
              setProgress(step.progress);
              setSubtitle(step.log, step.logEn);
              audio.step();
              var spoke = voice.line(step.say, step.zh, step.audio);

              ui.status.classList.add('dsu-zhline');
              ui.status.classList.remove('dsu-in');
              ui.subEn.classList.remove('dsu-in');
              void ui.status.offsetWidth;
              typeIn(ui.statusZh, step.zh, 44);
              typeIn(ui.subEn, step.en, 13);
              ui.caret.classList.toggle('dsu-on', !!step.action && step.action !== 'auto');
              requestAnimationFrame(function () {
                if (finished) return;
                ui.status.classList.add('dsu-in');
                ui.subEn.classList.add('dsu-in');
              });
              ui.rule.classList.add('dsu-in');

              if (step.assembleLogo) assembleLogo();
              if (step.reticle) {
                ui.logo.classList.remove('dsu-in');
                ui.dots.hidden = true;
                ui.reticle.classList.add('dsu-in');
                sweep();
              }
              if (step.hex) startHex();

              function holdFor(spoken) {
                var target = Math.max(ms(step.hold), (spoken || 0) + ms(240));
                return wait(Math.max(0, target - (spoken || 0)));
              }

              if (step.action === 'grant' || step.action === 'confirm') {
                showAction(step);
                return wait(480).then(waitAction).then(function () {
                  hideAction();
                  audio.confirm();
                  ui.caret.classList.remove('dsu-on');
                  return spoke;
                }).then(function () { return wait(300); });
              }
              if (step.hex) return spoke.then(holdFor).then(stopHex);
              return spoke.then(holdFor);
            });
          });
          return chain;
        })
        .then(function () {
          if (finished || skipped) return;
          armStall();
          setStepCount(6, 'WELCOME');
          setSlats(6);
          setProgress(1);
          setSubtitle('身份验证完成，会话已建立', 'IDENTITY VERIFIED · SESSION ESTABLISHED');
          audio.chime();
          var welcomeVoice = null;

          ui.status.classList.remove('dsu-in');
          ui.subEn.classList.remove('dsu-in');
          ui.rule.classList.remove('dsu-in');
          ui.reticle.classList.remove('dsu-in');
          stopHex();
          ui.center.classList.add('dsu-off');
          ui.dots.hidden = true;

          return wait(340)
            .then(function () {
              ui.welcome.classList.add('dsu-in');
              ui.idline.classList.remove('dsu-in');
              var fv = C.finaleVoice || 'welcome';
              if (fv === 'silent') {
                welcomeVoice = Promise.resolve(0);
              } else if (fv === 'tts') {
                welcomeVoice = voice.line('Welcome to ' + (C.welcomeBox || 'Antigravity') + '.', '欢迎访问 ' + (C.welcomeBox || 'Antigravity'), null);
              } else {
                welcomeVoice = voice.line(null, null, 'line-6');
              }
              return wait(420);
            })
            .then(function () {
              [ui.w1, ui.w2, ui.w4].forEach(function (t) {
                t.classList.add('dsu-glitch');
                t.setAttribute('data-text', t.textContent);
              });
              ui.w2.classList.add('dsu-glitch-box');
              void ui.welcome.offsetWidth;
              [ui.w1, ui.w2, ui.w4].forEach(function (t) { t.classList.add('dsu-on'); });
              return wait(620);
            })
            .then(function () {
              root.classList.add('dsu-peak');
              ui.bloom.classList.add('dsu-go');
              ui.streak.classList.add('dsu-go');
              return wait(420);
            })
            .then(function () {
              ui.flash.style.transition = 'opacity ' + ms(70) + 'ms linear';
              ui.flash.style.opacity = '0.72';
              return wait(90);
            })
            .then(function () {
              ui.flash.style.transition = 'opacity ' + ms(340) + 'ms cubic-bezier(0.4, 0, 0.2, 1)';
              ui.flash.style.opacity = '0';
              return wait(300);
            })
            .then(function () { return welcomeVoice; })
            .then(function () {
              root.classList.add('dsu-handoff');
              return wait(760);
            })
            .then(finish);
        })
        .catch(function () { finish(); });
    }

    run();
    activeInstance = { root: root, skip: requestSkip, dispose: dispose };
    return activeInstance;
  }

  window.__AGY_SPLASH_ACCESS__ = { mount: mount };
})();
