/* ============================================================================
 * agy-rhine-theme — Renderer Orchestrator
 * Handles:
 *   1. Live Rhine Lab theme token sync (auto-follows Antigravity Light/Dark)
 *   2. Windows titleBarOverlay seamless sync during & after splash
 *   3. Dual startup splash launch (access interactive / rhine terminal)
 *   4. Window resume effects (scan / iris / glitch)
 *   5. Minimal corner badge + Alt+Shift+R live quick control drawer
 * ========================================================================== */
(function () {
  'use strict';

  if (window.__AGY_RHINE_RENDERER_LOADED__) {
    if (window.__AGY_RHINE_API__ && window.__AGY_RHINE_BOOT__) {
      window.__AGY_RHINE_API__.updateConfig(window.__AGY_RHINE_BOOT__.config, false);
    }
    return;
  }
  window.__AGY_RHINE_RENDERER_LOADED__ = true;

  var D = window.__AGY_RHINE_DEFAULTS__ || {};
  var normalizeConfig = D.normalizeConfig || function (x) { return Object.assign({}, x); };
  var resolveAccentColors = D.resolveAccentColors || function () { return { light: '#e46f24', dark: '#f0893e' }; };
  var ACCENTS = D.ACCENTS || {
    rhine: { name: '莱茵橙', light: '#e46f24', dark: '#f0893e' },
    life: { name: '生命绿', light: '#5f9420', dark: '#7fb23a' },
    ocean: { name: '深海蓝', light: '#2f6bd8', dark: '#5a8ef0' },
    crimson: { name: '绯红', light: '#d63a4f', dark: '#e8606f' },
  };

  var boot = window.__AGY_RHINE_BOOT__ || {};
  // Safety guard: in real Antigravity (non-preview), only activate inside the
  // trusted Hub window (which exposes window.electronNative), never a guest tab.
  if (!boot.isPreview && !window.electronNative) {
    return;
  }
  var state = {
    config: normalizeConfig(boot.config || {}),
    assets: boot.assets || {},
    appVersion: boot.appVersion || '2.35',
    isPreview: Boolean(boot.isPreview),
    splashActive: false,
    splashHandle: null,
    titleBarWatchdog: null,
    lastResumeKind: '',
    lastResumeAt: 0,
    resolvedBg: '',
  };

  var doc = document;
  var html = doc.documentElement;

  /* ── Theme Detection & Application ──────────────────────────────────────── */
  function detectDarkMode() {
    var body = doc.body;
    if (body) {
      if (body.classList.contains('theme-dark') || body.classList.contains('dark') || body.classList.contains('dark-theme')) return true;
      if (body.classList.contains('theme-light')) return false;
    }
    var cs = html.style.colorScheme;
    if (cs === 'dark') return true;
    if (cs === 'light') return false;
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (_) { return true; }
  }

  function currentPaletteHex(dark, base) {
    if (base === 'warm') {
      return dark ? { bg: '#171715', fg: '#eceae4' } : { bg: '#f5f4ef', fg: '#181715' };
    }
    if (base === 'neutral') {
      return dark ? { bg: '#161616', fg: '#ebebeb' } : { bg: '#f5f5f5', fg: '#161616' };
    }
    return dark ? { bg: '#131313', fg: '#fafafa' } : { bg: '#fafafa', fg: '#383a42' };
  }

  function syncTitleBarOverlay(mode) {
    var api = window.electronNative;
    if (!api || typeof api.setTitleBarOverlay !== 'function') return;
    try {
      if (mode === 'hide') {
        api.setTitleBarOverlay({ color: '#00000000', symbolColor: '#00000000' });
        if (state.titleBarWatchdog) clearTimeout(state.titleBarWatchdog);
        state.titleBarWatchdog = setTimeout(function () { syncTitleBarOverlay('theme'); }, 60000);
      } else {
        if (state.titleBarWatchdog) { clearTimeout(state.titleBarWatchdog); state.titleBarWatchdog = null; }
        var dark = detectDarkMode();
        var pal = currentPaletteHex(dark, state.config.uiTheme ? state.config.base : 'official');
        api.setTitleBarOverlay({ color: pal.bg, symbolColor: pal.fg });
      }
    } catch (_) {}
  }

  function applyTheme() {
    var cfg = state.config;
    var dark = detectDarkMode();
    if (cfg.uiTheme) {
      html.setAttribute('data-agy-rhine', '1');
      html.setAttribute('data-agy-mode', dark ? 'dark' : 'light');
      html.setAttribute('data-agy-base', cfg.base || 'warm');
      html.setAttribute('data-agy-accent', cfg.accent || 'rhine');
      html.setAttribute('data-agy-details', cfg.uiDetails ? '1' : '0');
      html.setAttribute('data-agy-bg', cfg.chatBackground || 'grid');
      if (cfg.accent === 'custom') {
        html.style.setProperty('--agy-rl-custom-accent', cfg.accentColor || '#e46f24');
      } else {
        html.style.removeProperty('--agy-rl-custom-accent');
      }
    } else {
      html.removeAttribute('data-agy-rhine');
      html.removeAttribute('data-agy-details');
      html.setAttribute('data-agy-bg', 'off');
    }

    renderChatCanvas();

    var wm = doc.getElementById('agy-rhine-watermark');
    if (wm) {
      var tx = wm.querySelector('span');
      if (tx) tx.textContent = (cfg.rhineCode || 'RL-AGY/0.1') + ' · TERMINAL READY';
    }
    var badge = doc.getElementById('agy-rhine-badge');
    if (badge) badge.hidden = !cfg.showBadge;

    if (!state.splashActive) syncTitleBarOverlay('theme');
  }

  function renderChatCanvas() {
    if (!doc.body) return;
    var cfg = state.config;
    var canvas = doc.getElementById('agy-rhine-canvas');
    if (!cfg.uiTheme || cfg.chatBackground === 'off') {
      if (canvas) canvas.innerHTML = '';
      return;
    }
    if (!canvas) {
      canvas = doc.createElement('div');
      canvas.id = 'agy-rhine-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(canvas);
    }

    var mode = cfg.chatBackground || 'grid';
    if (mode === 'random') {
      if (!state.resolvedBg) {
        var opts = ['grid', 'diagonal', 'horizon', 'plain'];
        state.resolvedBg = opts[Math.floor(Math.random() * opts.length)];
      }
      mode = state.resolvedBg;
    } else {
      state.resolvedBg = mode;
    }

    var dark = detectDarkMode();
    var code = cfg.rhineCode || 'RL-AGY/0.1';
    var word = (cfg.rhineTitle || 'ANTIGRAVITY').split(/\s+/)[0];
    var baseFrame =
      '<i class="rc-halo"></i>' +
      '<i class="rc-grid"></i>' +
      '<i class="rc-corner rc-c-tl"></i><i class="rc-corner rc-c-tr"></i>' +
      '<i class="rc-corner rc-c-bl"></i><i class="rc-corner rc-c-br"></i>' +
      '<i class="rc-ruler"></i>';

    if (mode === 'grid') {
      var cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map(function (c) { return '<span>' + c + '</span>'; }).join('');
      var rows = ['02', '03', '04', '05', '06', '07'].map(function (r) { return '<span>' + r + '</span>'; }).join('');
      var sealSvg =
        '<svg class="rc-seal" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<circle cx="60" cy="60" r="52" stroke="currentColor" stroke-width="1.2"/>' +
          '<circle cx="60" cy="60" r="44" stroke="currentColor" stroke-width="0.9" stroke-dasharray="3 3"/>' +
          '<path d="M78 49.5V70.5L60 81L42 70.5V49.5L60 39" stroke="currentColor" stroke-width="2.4" stroke-linejoin="miter"/>' +
          '<rect x="56" y="56" width="8" height="8" fill="currentColor"/>' +
        '</svg>';
      canvas.innerHTML =
        baseFrame +
        '<div class="rc-cols">' + cols + '</div>' +
        '<div class="rc-rows">' + rows + '</div>' +
        '<div class="rc-b02"></div>' +
        '<div class="rc-archive-hdr">' +
          sealSvg +
          '<div class="rc-meta-blk">' +
            '<div>RHINE LAB · ARCHIVE GRID</div>' +
            '<div>FILE RL-07 · SHEET 01/01</div>' +
            '<div>CLASS OPEN · REV A</div>' +
            '<div class="rc-meta-barcode"></div>' +
            '<div>' + code + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else if (mode === 'diagonal') {
      var imgUrl = state.assets && state.assets.images
        ? (dark ? state.assets.images.barsDark : state.assets.images.barsLight)
        : '';
      var barsStyle = imgUrl ? ' style="background-image:url(\'' + imgUrl + '\')"' : '';
      canvas.innerHTML =
        baseFrame +
        '<i class="rc-bars"' + barsStyle + '></i>' +
        '<svg class="rc-diag-svg" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">' +
          '<line x1="1040" y1="0" x2="770" y2="900" stroke="var(--rc-accent)" stroke-width="1.2" opacity="0.65"/>' +
          '<line x1="1040" y1="0" x2="1600" y2="340" stroke="var(--rc-ink-strong)" stroke-width="0.8" opacity="0.5"/>' +
          '<rect x="899" y="468" width="6" height="6" fill="var(--rc-accent)" opacity="0.8"/>' +
        '</svg>' +
        '<div class="rc-panel-tag">PANEL 07 · STRUCTURE // SLOPE 0.30</div>' +
        '<div class="rc-wordmark">' + word + '</div>';
    } else if (mode === 'horizon') {
      canvas.innerHTML =
        baseFrame +
        '<svg class="rc-horizon-svg" viewBox="0 0 1600 900" preserveAspectRatio="none" fill="none">' +
          '<line x1="250" y1="640" x2="1580" y2="640" stroke="var(--rc-accent)" stroke-width="1.2" opacity="0.7"/>' +
          '<circle cx="520" cy="640" r="46" stroke="var(--rc-accent)" stroke-width="1" opacity="0.55"/>' +
          '<circle cx="520" cy="640" r="68" stroke="var(--rc-ink-strong)" stroke-width="0.8" stroke-dasharray="4 4" opacity="0.5"/>' +
          '<path d="M492 640 A28 28 0 0 1 548 640 Z" fill="var(--rc-accent)" opacity="0.22"/>' +
          '<line x1="520" y1="640" x2="260" y2="880" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="520" y2="900" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="860" y2="900" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="1240" y2="900" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="520" y1="640" x2="1580" y2="820" stroke="var(--rc-ink)" stroke-width="0.9"/>' +
          '<line x1="250" y1="690" x2="1580" y2="690" stroke="var(--rc-ink-faint)" stroke-width="1"/>' +
          '<line x1="250" y1="760" x2="1580" y2="760" stroke="var(--rc-ink-faint)" stroke-width="1"/>' +
          '<line x1="250" y1="850" x2="1580" y2="850" stroke="var(--rc-ink-faint)" stroke-width="1"/>' +
        '</svg>' +
        '<div class="rc-panel-tag">PANEL 07 · HORIZON // AZ 248.4°</div>';
    } else {
      // plain
      canvas.innerHTML = baseFrame + '<div class="rc-wordmark">' + word + '</div>';
    }
  }

  function persistConfig() {
    if (state.isPreview) {
      try { localStorage.setItem('agy-rhine-preview:config', JSON.stringify(state.config)); } catch (_) {}
      return;
    }
    try {
      console.debug('__AGY_RHINE_SAVE__' + JSON.stringify(state.config));
    } catch (_) {}
  }

  function updateConfig(patch, shouldSave) {
    state.config = normalizeConfig(Object.assign({}, state.config, patch || {}));
    applyTheme();
    syncPanelInputs();
    if (shouldSave !== false) persistConfig();
  }

  /* ── Startup Splash Launcher ────────────────────────────────────────────── */
  function resolveSplashDark(cfg) {
    if (cfg.splashTheme === 'dark') return true;
    if (cfg.splashTheme === 'light') return false;
    return detectDarkMode();
  }

  function playSplash(overrideStyle, overrideOpts) {
    var cfg = Object.assign({}, state.config, overrideOpts || {});
    var style = overrideStyle || cfg.splashStyle || 'access';
    var dark = resolveSplashDark(cfg);
    var acc = resolveAccentColors(cfg);
    var runtimeCfg = Object.assign({}, cfg, {
      appVersion: state.appVersion,
      resolvedDark: dark,
      resolvedAccent: dark ? acc.dark : acc.light,
    });

    if (state.splashHandle) {
      try { state.splashHandle.dispose(); } catch (_) {}
      state.splashHandle = null;
    }

    var hooks = {
      onStart: function () {
        state.splashActive = true;
        syncTitleBarOverlay('hide');
        try { console.debug('__AGY_RHINE_READY__'); } catch (_) {}
      },
      onDone: function () {
        state.splashActive = false;
        state.splashHandle = null;
        syncTitleBarOverlay('theme');
      },
    };

    var launcher = style === 'rhine' ? window.__AGY_SPLASH_RHINE__ : window.__AGY_SPLASH_ACCESS__;
    if (!launcher || typeof launcher.mount !== 'function') {
      try { console.debug('__AGY_RHINE_READY__'); } catch (_) {}
      return null;
    }
    state.splashHandle = launcher.mount(runtimeCfg, state.assets, hooks);
    return state.splashHandle;
  }

  /* ── Window Resume Effects (scan / iris / glitch) ───────────────────────── */
  var RESUME_MS = { scan: 980, iris: 1240, glitch: 620 };
  function buildResumeLayer(kind) {
    var mk = function (tag, cls, parent, vars) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (vars) Object.keys(vars).forEach(function (k) { n.style.setProperty(k, vars[k]); });
      parent.appendChild(n);
      return n;
    };
    var mkSvg = function (cls, vb, inner, parent) {
      var n = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      n.setAttribute('class', cls);
      n.setAttribute('viewBox', vb);
      n.innerHTML = inner;
      parent.appendChild(n);
    };
    var mkLabel = function (cls, text, parent, rule) {
      var n = mk('span', 'rl-rs-label ' + cls, parent);
      mk('b', '', n);
      n.appendChild(doc.createTextNode(text));
      if (rule) mk('i', 'rl-rs-rule', n);
      return n;
    };

    var root = doc.createElement('div');
    root.className = 'rl-resume rl-resume--' + kind;
    root.setAttribute('aria-hidden', 'true');

    if (kind === 'scan') {
      mk('i', 'rl-rs-grid', root);
      mk('i', 'rl-rs-line', root);
      ['tl', 'tr', 'bl', 'br'].forEach(function (c) { mk('i', 'rl-rs-c rl-rs-c--' + c, root); });
      mkLabel('rl-rs-tag', 'LINK RESTORED', root, true);
    } else if (kind === 'iris') {
      var reach = Math.hypot((window.innerWidth || 1600) / 2, (window.innerHeight || 1000) / 2);
      root.style.setProperty('--rl-ri-max', String(reach / 0.866 / 100 + 0.3));
      var veil = mk('i', 'rl-ri-veil', root);
      mkSvg('rl-ri-emblem', '0 0 220 220',
        '<circle class="rl-ri-ticks" cx="110" cy="110" r="104"/>' +
        '<circle class="rl-ri-disc" cx="110" cy="110" r="90" pathLength="1" transform="rotate(-90 110 110)"/>' +
        '<path class="rl-ri-hex" pathLength="1" d="M151.57 86V134L110 158L68.43 134V86L110 62"/>' +
        '<path class="rl-ri-seal" pathLength="1" d="M110 62L151.57 86"/><rect x="102" y="102" width="16" height="16"/>',
        veil);
      mkLabel('rl-ri-cap', 'RHINE LAB · RESUMING', veil, true);
      mkSvg('rl-ri-ring', '-100 -100 200 200',
        '<polygon points="0,-100 86.6,-50 86.6,50 0,100 -86.6,50 -86.6,-50"/>' +
        '<polygon class="rl-ri-inner" points="0,-93 80.5,-46.5 80.5,46.5 0,93 -80.5,46.5 -80.5,-46.5"/>',
        root);
    } else if (kind === 'glitch') {
      mk('i', 'rl-rg-lines', root);
      [
        ['hi', '14%', '3.2%', '0%', '100%', '18px', '-10px', '4px', '0s'],
        ['dim', '27%', '6%', '18%', '82%', '-26px', '12px', '-4px', '.04s'],
        ['tint', '41%', '1.4%', '0%', '62%', '34px', '-16px', '8px', '.02s'],
        ['hi', '56%', '2.2%', '30%', '70%', '-22px', '14px', '-6px', '.06s'],
        ['dim', '68%', '4.5%', '0%', '74%', '16px', '-24px', '6px', '.03s'],
        ['tint', '83%', '1%', '40%', '60%', '-30px', '18px', '-10px', '.08s'],
      ].forEach(function (s) {
        mk('i', 'rl-rg-s rl-rg-s--' + s[0], root, { '--y': s[1], '--h': s[2], '--x': s[3], '--w': s[4], '--a': s[5], '--b': s[6], '--c': s[7], '--d': s[8] });
      });
      [
        ['22%', '0%', '58%', '-30px', '20px', '0s'],
        ['49%', '36%', '64%', '24px', '-14px', '.05s'],
        ['77%', '6%', '48%', '-12px', '26px', '.09s'],
      ].forEach(function (l) {
        mk('b', 'rl-rg-l', root, { '--y': l[0], '--x': l[1], '--w': l[2], '--a': l[3], '--b': l[4], '--c': '0px', '--d': l[5] });
      });
      mkLabel('rl-rg-tag', 'SIGNAL RESYNC', root);
    }
    return root;
  }

  function playResumeEffect(forcedKind) {
    if (state.splashActive) return;
    var now = Date.now();
    if (!forcedKind && now - state.lastResumeAt < 1500) return;
    state.lastResumeAt = now;
    try { if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (_) {}
    var mode = forcedKind || state.config.resumeEffect;
    if (!mode || mode === 'off') return;
    if (mode === 'rhine') {
      playSplash('rhine', { rhineDuration: Math.min(state.config.rhineDuration || 4500, 3800) });
      return;
    }
    var kinds = ['scan', 'iris', 'glitch'];
    var kind = kinds.includes(mode) ? mode : kinds.filter(function (k) { return k !== state.lastResumeKind; })[Math.floor(Math.random() * 2)];
    state.lastResumeKind = kind;
    var prev = doc.querySelector('.rl-resume');
    if (prev) prev.remove();
    var layer = buildResumeLayer(kind);
    doc.body.appendChild(layer);
    setTimeout(function () { if (layer.parentNode) layer.remove(); }, (RESUME_MS[kind] || 1000) + 260);
  }

  function onTrayRestore() {
    if (state.splashActive) return;
    var trig = state.config.resumeTrigger;
    if (trig === 'hidden' || trig === 'always' || trig === 'away') {
      playResumeEffect();
    }
  }

  (function wireResumeTrigger() {
    var hiddenAt = 0;
    var blurredAt = 0;
    doc.addEventListener('visibilitychange', function () {
      if (doc.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (doc.visibilityState === 'visible' && hiddenAt > 0) {
        var awayMs = Date.now() - hiddenAt;
        hiddenAt = 0;
        var trig = state.config.resumeTrigger;
        if (trig === 'hidden' || trig === 'always' || (trig === 'away' && awayMs >= 30000)) {
          requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(function () { playResumeEffect(); }, 60); }); });
        }
      }
    });
    window.addEventListener('blur', function () { blurredAt = Date.now(); });
    window.addEventListener('focus', function () {
      if (!blurredAt) return;
      var awayMs = Date.now() - blurredAt;
      blurredAt = 0;
      var trig = state.config.resumeTrigger;
      if (trig === 'always' || (trig === 'away' && awayMs >= 30000)) {
        requestAnimationFrame(function () { requestAnimationFrame(function () { setTimeout(function () { playResumeEffect(); }, 60); }); });
      }
    });
  })();

  /* ── Subtle Watermark, Corner Badge & Quick Control Drawer ─────────────── */
  var panelEl = null;
  var badgeEl = null;

  function mountChrome() {
    if (!doc.body) return;

    if (!doc.getElementById('agy-rhine-watermark')) {
      var wm = doc.createElement('div');
      wm.id = 'agy-rhine-watermark';
      wm.setAttribute('aria-hidden', 'true');
      wm.innerHTML = '<i></i><span></span>';
      doc.body.appendChild(wm);
    }

    if (!doc.getElementById('agy-rhine-badge')) {
      badgeEl = doc.createElement('button');
      badgeEl.id = 'agy-rhine-badge';
      badgeEl.type = 'button';
      badgeEl.title = '莱茵生命主题控制台 (Alt+Shift+R)';
      badgeEl.setAttribute('aria-expanded', 'false');
      badgeEl.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
          '<path d="M19.27 7.8V16.2L12 20.4L4.73 16.2V7.8L12 3.6" stroke="currentColor" stroke-width="2.2" stroke-linejoin="miter"/>' +
          '<rect x="10" y="10" width="4" height="4" style="fill:var(--agy-rl-accent,#e46f24)"/>' +
        '</svg>';
      badgeEl.addEventListener('click', togglePanel);
      doc.body.appendChild(badgeEl);
    }

    if (!doc.getElementById('agy-rhine-panel')) {
      panelEl = doc.createElement('div');
      panelEl.id = 'agy-rhine-panel';
      panelEl.hidden = true;
      var swatchHtml = Object.keys(ACCENTS).map(function (k) {
        return '<button type="button" class="agyrp-sw" data-accent="' + k + '" title="' + ACCENTS[k].name + '" style="background:' + ACCENTS[k].light + '"></button>';
      }).join('');

      panelEl.innerHTML =
        '<div class="agyrp-head">' +
          '<div>' +
            '<div class="agyrp-title"><i></i><span>RHINE LAB · ANTIGRAVITY</span></div>' +
            '<div class="agyrp-sub">TERMINAL THEME &amp; BOOT CONSOLE</div>' +
          '</div>' +
          '<button type="button" class="agyrp-close" title="关闭">×</button>' +
        '</div>' +
        '<div class="agyrp-sec">' +
          '<div class="agyrp-sec-h">INTERFACE THEME</div>' +
          '<div class="agyrp-row"><label for="agyrp-uiTheme">启用莱茵生命主题</label><input id="agyrp-uiTheme" type="checkbox"></div>' +
          '<div class="agyrp-row"><label>强调色</label><div class="agyrp-swatches">' + swatchHtml + '</div></div>' +
          '<div class="agyrp-row"><label for="agyrp-base">底色质感</label><select id="agyrp-base"><option value="warm">莱茵暖白 / 暖炭黑</option><option value="neutral">中性灰</option><option value="official">保留原版底色</option></select></div>' +
          '<div class="agyrp-row"><label for="agyrp-chatBackground">聊天窗口背景</label><select id="agyrp-chatBackground"><option value="grid">档案图纸（B-02/印章）</option><option value="diagonal">对角板条</option><option value="horizon">地平线测绘</option><option value="plain">素净网格</option><option value="random">每次随机</option><option value="off">关闭</option></select></div>' +
          '<div class="agyrp-row"><label for="agyrp-uiDetails">细节装饰（顶线/点阵/角标）</label><input id="agyrp-uiDetails" type="checkbox"></div>' +
          '<div class="agyrp-row"><label for="agyrp-resumeEffect">托盘/切回动效</label><select id="agyrp-resumeEffect"><option value="rhine">莱茵终端开屏</option><option value="random">随机轻动效</option><option value="scan">链路扫描</option><option value="iris">六边形光圈</option><option value="glitch">故障闪切</option><option value="off">关闭</option></select></div>' +
        '</div>' +
        '<div class="agyrp-sec">' +
          '<div class="agyrp-sec-h">STARTUP SPLASH</div>' +
          '<div class="agyrp-row"><label for="agyrp-splashEnabled">启动时播放开屏动画</label><input id="agyrp-splashEnabled" type="checkbox"></div>' +
          '<div class="agyrp-row"><label for="agyrp-splashStyle">动画风格</label><select id="agyrp-splashStyle"><option value="access">交互访问授权（六幕语音）</option><option value="rhine">莱茵终端开屏（4.5秒）</option></select></div>' +
          '<div class="agyrp-row"><label for="agyrp-splashWhen">播放频率</label><select id="agyrp-splashWhen"><option value="launch">每次冷启动</option><option value="daily">每天首次</option><option value="always">总是播放</option></select></div>' +
          '<div class="agyrp-row"><label for="agyrp-splashTheme">开屏明暗</label><select id="agyrp-splashTheme"><option value="auto">跟随界面</option><option value="light">暖白浅色</option><option value="dark">深色暗幕</option></select></div>' +
          '<div class="agyrp-row"><label for="agyrp-requireInteraction">授权步骤需点击确认</label><input id="agyrp-requireInteraction" type="checkbox"></div>' +
          '<div class="agyrp-row"><label for="agyrp-glass">液态玻璃透底</label><input id="agyrp-glass" type="checkbox"></div>' +
          '<div class="agyrp-row"><label for="agyrp-voice">真声语音播报</label><input id="agyrp-voice" type="checkbox"></div>' +
          '<div class="agyrp-row"><label for="agyrp-finaleVoice">终幕语音</label><select id="agyrp-finaleVoice"><option value="welcome">原声 Welcome to Antigravity</option><option value="silent">静音（仅和声钟）</option><option value="tts">系统语音 Antigravity</option></select></div>' +
          '<div class="agyrp-row"><label for="agyrp-identity">身份名称</label><input id="agyrp-identity" type="text" maxlength="48"></div>' +
          '<div class="agyrp-row"><label for="agyrp-identityId">身份编号</label><input id="agyrp-identityId" type="text" maxlength="16"></div>' +
          '<div class="agyrp-actions">' +
            '<button type="button" class="agyrp-btn agyrp-btn--primary" data-act="replay-access">重播·交互授权</button>' +
            '<button type="button" class="agyrp-btn" data-act="replay-rhine">重播·莱茵终端</button>' +
            '<button type="button" class="agyrp-btn" data-act="test-resume">预览切回动效</button>' +
            '<button type="button" class="agyrp-btn" data-act="toggle-badge">隐藏角落图标</button>' +
          '</div>' +
        '</div>' +
        '<div class="agyrp-foot"><span>快捷键 Alt+Shift+R</span><span>config.json 实时同步</span></div>';

      panelEl.querySelector('.agyrp-close').addEventListener('click', function () { setPanelOpen(false); });
      panelEl.querySelectorAll('.agyrp-sw').forEach(function (btn) {
        btn.addEventListener('click', function () { updateConfig({ accent: btn.getAttribute('data-accent') }, true); });
      });

      var bindBool = function (id) {
        var el = panelEl.querySelector('#agyrp-' + id);
        if (el) el.addEventListener('change', function () { var p = {}; p[id] = el.checked; updateConfig(p, true); });
      };
      var bindVal = function (id) {
        var el = panelEl.querySelector('#agyrp-' + id);
        if (el) el.addEventListener('change', function () { var p = {}; p[id] = el.value; updateConfig(p, true); });
      };
      ['uiTheme', 'uiDetails', 'splashEnabled', 'requireInteraction', 'glass', 'voice'].forEach(bindBool);
      ['base', 'chatBackground', 'resumeEffect', 'splashStyle', 'splashWhen', 'splashTheme', 'finaleVoice', 'identity', 'identityId'].forEach(bindVal);

      panelEl.querySelector('[data-act="replay-access"]').addEventListener('click', function () { setPanelOpen(false); playSplash('access'); });
      panelEl.querySelector('[data-act="replay-rhine"]').addEventListener('click', function () { setPanelOpen(false); playSplash('rhine'); });
      panelEl.querySelector('[data-act="test-resume"]').addEventListener('click', function () { setPanelOpen(false); playResumeEffect(state.config.resumeEffect === 'off' ? 'scan' : state.config.resumeEffect); });
      panelEl.querySelector('[data-act="toggle-badge"]').addEventListener('click', function () {
        var next = !state.config.showBadge;
        updateConfig({ showBadge: next }, true);
      });

      doc.body.appendChild(panelEl);
    }

    syncPanelInputs();
  }

  function syncPanelInputs() {
    if (!panelEl) return;
    var c = state.config;
    ['uiTheme', 'uiDetails', 'splashEnabled', 'requireInteraction', 'glass', 'voice'].forEach(function (id) {
      var el = panelEl.querySelector('#agyrp-' + id);
      if (el) el.checked = Boolean(c[id]);
    });
    ['base', 'chatBackground', 'resumeEffect', 'splashStyle', 'splashWhen', 'splashTheme', 'finaleVoice', 'identity', 'identityId'].forEach(function (id) {
      var el = panelEl.querySelector('#agyrp-' + id);
      if (el) el.value = c[id] != null ? String(c[id]) : '';
    });
    var toggleBtn = panelEl.querySelector('[data-act="toggle-badge"]');
    if (toggleBtn) toggleBtn.textContent = c.showBadge ? '隐藏角落图标' : '恢复角落图标';
    panelEl.querySelectorAll('.agyrp-sw').forEach(function (btn) {
      btn.setAttribute('data-on', btn.getAttribute('data-accent') === c.accent ? '1' : '0');
    });
  }

  function setPanelOpen(open) {
    if (!panelEl) return;
    panelEl.hidden = !open;
    if (badgeEl) badgeEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) syncPanelInputs();
  }

  function togglePanel() {
    if (!panelEl) mountChrome();
    setPanelOpen(panelEl ? panelEl.hidden : false);
  }

  // Global Alt+Shift+R hotkey to open/close console (works even if badge hidden)
  window.addEventListener('keydown', function (e) {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'R' || e.key === 'r')) {
      e.preventDefault();
      togglePanel();
    } else if (e.key === 'Escape' && panelEl && !panelEl.hidden) {
      setPanelOpen(false);
    }
  });

  // Watch Antigravity body class & html style for live Light/Dark switches
  function observeThemeMode() {
    var lastDark = detectDarkMode();
    var check = function () {
      var nowDark = detectDarkMode();
      if (nowDark !== lastDark) {
        lastDark = nowDark;
        applyTheme();
      }
    };
    if (doc.body && typeof MutationObserver === 'function') {
      new MutationObserver(check).observe(doc.body, { attributes: true, attributeFilter: ['class'] });
    }
    try {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', check);
    } catch (_) {}
  }

  window.__AGY_RHINE_API__ = {
    getConfig: function () { return Object.assign({}, state.config); },
    updateConfig: updateConfig,
    playSplash: playSplash,
    playResume: playResumeEffect,
    onTrayRestore: onTrayRestore,
    togglePanel: togglePanel,
    applyTheme: applyTheme,
  };

  function init() {
    applyTheme();
    mountChrome();
    observeThemeMode();

    if (boot.shouldPlaySplash && state.config.splashEnabled) {
      playSplash(state.config.splashStyle);
      if (!state.isPreview) {
        try { console.debug('__AGY_RHINE_PLAYED__'); } catch (_) {}
      }
    } else {
      try { console.debug('__AGY_RHINE_READY__'); } catch (_) {}
    }
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
