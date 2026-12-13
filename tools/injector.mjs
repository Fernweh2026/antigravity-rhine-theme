// Rhine panel injector: attaches to Antigravity over CDP and injects a native-styled
// nav item + flex-mounted Shadow DOM settings page inside the Settings right pane.
//
// Design guarantees:
//  - Never overlays [data-testid="settings-sidebar"] or the modal close button.
//  - Mounts inside the Settings split-row right content pane as a standard child.
//  - Interoperates cleanly with Antigravity native tabs and ContextMeter tabs.
//  - Config read/write/import/preview goes through CDP Runtime.addBinding (no CSP issues).
import fs from 'node:fs';
import path from 'node:path';

const MAP = {
  enabled: 'splashEnabled',
  mode: 'splashWhen',
  theme: 'splashTheme',
  sfx: 'sfxSource',
  accent: 'accentColor',
};
const toRhine = (k) => MAP[k] || k;
const DSH_IMPORT_KEYS = [
  'enabled', 'mode', 'speed', 'requireInteraction', 'allowSkip',
  'sound', 'soundVolume', 'sfx', 'voice', 'voiceSource', 'voiceLang',
  'voiceRate', 'voicePitch', 'voiceLead', 'voiceCue', 'voiceVolume',
  'identity', 'identityId', 'accessLevel', 'glass', 'glassOpacity',
  'glassBlur', 'glassSaturate', 'glassBackdropBlur', 'glitchA', 'glitchB', 'accent',
];

export function createInjector({ appDir, configPath, defaultConfigPath, onPreview = null, log = () => {} }) {
  const portFile = path.join(process.env.APPDATA || '', 'Antigravity', 'DevToolsActivePort');
  let ws = null;
  let msgId = 1;
  const pending = new Map();
  let attached = false;
  let connectingPromise = null;
  let retryTimer = null;
  let disposed = false;

  function readConfig() {
    try { return JSON.parse(fs.readFileSync(configPath, 'utf8')); }
    catch { try { return JSON.parse(fs.readFileSync(defaultConfigPath, 'utf8')); } catch { return {}; } }
  }

  function writeConfig(cfg) {
    fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), 'utf8');
  }

  function readPort() {
    try {
      const first = fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0].trim();
      return Number(first) || null;
    } catch { return null; }
  }

  async function pickTarget(port) {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return list.find((t) => t.type === 'page' && /^https?:\/\/127\.0\.0\.1/.test(t.url)) || null;
  }

  function send(method, params = {}) {
    if (!ws || ws.readyState !== 1) return Promise.reject(new Error('ws closed'));
    const id = msgId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      throw new Error('page eval error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    }
    return r.result?.value;
  }

  function rejectAllPending(reason) {
    for (const [, p] of pending) {
      try { p.reject(new Error(reason)); } catch {}
    }
    pending.clear();
  }

  function readPreviewAssets() {
    const srcDir = path.join(appDir, 'src');
    const audioDir = path.join(appDir, 'assets', 'audio');
    const imgDir = path.join(appDir, 'assets', 'images');
    const cssAccess = fs.readFileSync(path.join(srcDir, 'splash-access.css'), 'utf8');
    const cssRhine = fs.readFileSync(path.join(srcDir, 'splash-rhine.css'), 'utf8');
    const jsDefaults = fs.readFileSync(path.join(srcDir, 'defaults.js'), 'utf8');
    const jsAccess = fs.readFileSync(path.join(srcDir, 'splash-access.js'), 'utf8');
    const jsRhine = fs.readFileSync(path.join(srcDir, 'splash-rhine.js'), 'utf8');

    const audio = {};
    if (fs.existsSync(audioDir)) {
      for (const file of fs.readdirSync(audioDir)) {
        if (file.endsWith('.mp3')) {
          audio[file.slice(0, -4)] = fs.readFileSync(path.join(audioDir, file)).toString('base64');
        }
      }
    }

    const images = {};
    const imgMap = { 'bars-light.jpg': 'barsLight', 'bars-dark.jpg': 'barsDark', 'specimen.jpg': 'specimen' };
    for (const [file, key] of Object.entries(imgMap)) {
      const p = path.join(imgDir, file);
      if (fs.existsSync(p)) {
        images[key] = 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64');
      }
    }

    return {
      css: cssAccess + '\n' + cssRhine + '\n#agy-startup-root .dsu-drag { -webkit-app-region: no-drag !important; pointer-events: none !important; }\n',
      bundleJs: jsDefaults + '\n;\n' + jsAccess + '\n;\n' + jsRhine,
      assets: { audio, images },
    };
  }

  async function runInPagePreview(cfg) {
    const { css, bundleJs, assets } = readPreviewAssets();
    const expr = `(() => {
      if (!window.__rhinePreviewReady) {
        let st = document.getElementById('ag-rhine-preview-css');
        if (!st) {
          st = document.createElement('style');
          st.id = 'ag-rhine-preview-css';
          document.head.appendChild(st);
        }
        st.textContent = ${JSON.stringify(css)};
        (0, eval)(${JSON.stringify(bundleJs)});
        window.__rhinePreviewAssets = ${JSON.stringify(assets)};
        window.__rhinePreviewReady = true;
      }
      const D = window.__AGY_RHINE_DEFAULTS__;
      const normalized = D ? D.normalizeConfig(${JSON.stringify(cfg)}) : ${JSON.stringify(cfg)};
      let dark = true;
      if (normalized.splashTheme === 'light') dark = false;
      else if (normalized.splashTheme === 'auto') {
        dark = !document.body.classList.contains('theme-light');
      }
      const acc = D ? D.resolveAccentColors(normalized) : { light: '#e46f24', dark: '#f0893e' };
      const hexOk = typeof normalized.accentColor === 'string' && /^#[0-9a-fA-F]{3,6}$/.test(normalized.accentColor.trim());
      const runtimeCfg = Object.assign({}, normalized, {
        appVersion: '2.38.0',
        resolvedDark: dark,
        resolvedAccent: hexOk ? normalized.accentColor.trim() : (dark ? acc.dark : acc.light),
        showBadge: false
      });
      try { document.activeElement?.blur?.(); } catch {}
      const style = runtimeCfg.splashStyle === 'rhine' ? 'rhine' : 'access';
      const launcher = style === 'rhine' ? window.__AGY_SPLASH_RHINE__ : window.__AGY_SPLASH_ACCESS__;
      if (!launcher || typeof launcher.mount !== 'function') {
        return { ok: false, error: '预览模块加载失败' };
      }
      let handle = null;
      const onEscPreview = (ev) => {
        if (ev.key !== 'Escape') return;
        const root = document.getElementById('agy-startup-root');
        if (!root) {
          window.removeEventListener('keydown', onEscPreview, true);
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
        try { handle && handle.skip && handle.skip(); } catch {}
      };
      window.addEventListener('keydown', onEscPreview, true);
      handle = launcher.mount(runtimeCfg, window.__rhinePreviewAssets, {
        onStart() {},
        onDone() {
          window.removeEventListener('keydown', onEscPreview, true);
          try {
            if (window.__rhinePanel) {
              window.__rhinePanel.receive(JSON.stringify({ ok: true, type: 'preview-done' }));
            }
          } catch {}
        }
      });
      if (handle && handle.root) {
        try { handle.root.tabIndex = -1; handle.root.focus({ preventScroll: true }); } catch {}
      }
      return { ok: !!handle };
    })()`;
    return evaluate(expr);
  }

  async function handleBinding({ name, payload }) {
    if (name !== 'rhineBridge' || !payload) return;
    let msg;
    try { msg = JSON.parse(payload); } catch { return; }
    const reply = (data) => {
      const js = `window.__rhinePanel && window.__rhinePanel.receive(${JSON.stringify(JSON.stringify(data))})`;
      evaluate(js).catch(() => {});
    };
    try {
      if (msg.action === 'ready') {
        reply({ ok: true, type: 'config', config: readConfig() });
      } else if (msg.action === 'save') {
        writeConfig(msg.config || {});
        reply({ ok: true, type: 'saved', config: readConfig() });
        log('panel saved config');
      } else if (msg.action === 'reset') {
        try { fs.copyFileSync(defaultConfigPath, configPath); } catch (e) { log('reset failed: ' + e.message); }
        reply({ ok: true, type: 'reset', config: readConfig() });
        log('panel reset config');
      } else if (msg.action === 'importDsh') {
        const dshPath = path.join(process.env.USERPROFILE || '', '.dsh', 'dsh-startup.json');
        if (!fs.existsSync(dshPath)) {
          reply({ ok: false, type: 'import-error', error: '未找到 DSH 配置文件：' + dshPath });
          return;
        }
        const dshCfg = JSON.parse(fs.readFileSync(dshPath, 'utf8'));
        const merged = Object.assign({}, readConfig());
        for (const k of DSH_IMPORT_KEYS) {
          if (dshCfg[k] !== undefined) merged[toRhine(k)] = dshCfg[k];
        }
        writeConfig(merged);
        reply({ ok: true, type: 'imported', config: readConfig() });
        log('panel imported DSH config');
      } else if (msg.action === 'preview') {
        if (msg.config) writeConfig(msg.config);
        const cur = readConfig();
        if (cur.splashEnabled === false) {
          reply({ ok: false, type: 'preview-error', error: '已关闭「启用启动动画」，请先开启开关后再预览' });
          return;
        }
        reply({ ok: true, type: 'preview-start', config: cur });
        log('panel triggered in-page preview');
        const res = await runInPagePreview(cur);
        if (!res || res.ok === false) {
          reply({ ok: false, type: 'preview-error', error: res?.error || '页面内预览启动失败' });
        }
      }
    } catch (e) {
      log('binding error: ' + (e && e.message));
      reply({ ok: false, error: String(e && e.message) });
    }
  }

  function panelSource() {
    const fields = JSON.stringify(FIELD_DEFS);
    return `(${PANEL_FN.toString()})(${fields});`;
  }

  async function inject() {
    try {
      await send('Runtime.addBinding', { name: 'rhineBridge' });
    } catch (_) {}
    const res = await evaluate(panelSource());
    log('panel injected: ' + JSON.stringify(res));
    return res;
  }

  async function connect() {
    if (disposed) return false;
    if (attached && ws && ws.readyState === 1) return true;
    if (connectingPromise) return connectingPromise;

    connectingPromise = (async () => {
      const port = readPort();
      if (!port) return false;
      let target = null;
      try { target = await pickTarget(port); } catch { return false; }
      if (!target || !target.webSocketDebuggerUrl) return false;

      if (ws) {
        try { ws.close(); } catch {}
        ws = null;
      }

      const nextWs = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        nextWs.onopen = resolve;
        nextWs.onerror = () => reject(new Error('ws open failed'));
      });

      ws = nextWs;
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pending.has(m.id)) {
          const p = pending.get(m.id);
          pending.delete(m.id);
          m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
          return;
        }
        if (m.method === 'Runtime.bindingCalled') void handleBinding(m.params);
        if (m.method === 'Page.frameNavigated' && m.params && m.params.frame && !m.params.frame.parentId) {
          attached = false;
          scheduleReconnect(1200);
        }
        if (m.method === 'Runtime.executionContextDestroyed' && m.params?.executionContextUniqueId) {
          // Only trigger reload check if page context actually navigated/reloaded
        }
      };

      ws.onclose = () => {
        if (ws === nextWs) {
          attached = false;
          rejectAllPending('ws closed');
          if (!disposed) scheduleReconnect(2000);
        }
      };

      await send('Runtime.enable');
      await send('Page.enable');
      attached = true;
      log('cdp attached on port ' + port);
      return true;
    })().finally(() => {
      connectingPromise = null;
    });

    return connectingPromise;
  }

  function scheduleReconnect(ms) {
    if (disposed || retryTimer) return;
    retryTimer = setTimeout(async () => {
      retryTimer = null;
      if (disposed) return;
      try {
        if (attached && ws && ws.readyState === 1) return;
        const ok = await connect();
        if (ok) await inject();
        else scheduleReconnect(2500);
      } catch {
        scheduleReconnect(2500);
      }
    }, ms);
  }

  return {
    async ensure() {
      disposed = false;
      try {
        const ok = await connect();
        if (!ok) { scheduleReconnect(2500); return false; }
        await inject();
        return true;
      } catch (e) {
        log('ensure failed: ' + (e && e.message));
        scheduleReconnect(2500);
        return false;
      }
    },
    stop() {
      disposed = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      rejectAllPending('injector stopped');
      try { if (ws) ws.close(); } catch {}
      ws = null;
      attached = false;
    },
  };
}

// Field definitions mirrored from the DSH startup screen panel + app/settings.html.
const FIELD_DEFS = [
  { gKey: 'play', g: '播放', k: 'splashEnabled', l: '启用启动动画', t: 'bool', hint: '关闭后打开 Antigravity 时不再显示启动界面。' },
  { gKey: 'play', g: '播放', k: 'splashWhen', l: '播放时机', t: 'select', o: [['daily', '每天一次'], ['launch', '每次启动']], hint: '莱茵宿主在「检测到 Antigravity 启动」时播放；此项用于与 DSH 配置保持一致。' },
  { gKey: 'play', g: '播放', k: 'speed', l: '速度倍率', t: 'range', min: 0.35, max: 3, step: 0.05, unit: '×', hint: '0.35 慢放 · 1 原速 · 3 快放。默认整套约 16 秒。' },

  { gKey: 'identity', g: '身份资料', k: 'identity', l: '身份名称', t: 'text', max: 24, hint: '终幕「欢迎 XXX 访问」里的 XXX。' },
  { gKey: 'identity', g: '身份资料', k: 'identityId', l: '身份编号', t: 'text', max: 12, hint: '显示在第二步身份卡上，建议用数字（如 0001）。' },
  { gKey: 'identity', g: '身份资料', k: 'accessLevel', l: '权限等级', t: 'text', max: 4 },

  { gKey: 'interact', g: '交互', k: 'requireInteraction', l: '需要人工确认', t: 'bool', hint: '第 1、2 步停下来等按钮 / Enter / 空格；关闭则整段自动播放。' },
  { gKey: 'interact', g: '交互', k: 'allowSkip', l: '允许跳过', t: 'bool', hint: '右上角显示 SKIP。' },

  { gKey: 'voice', g: '语音与音效', k: 'voice', l: '女声播报', t: 'bool', hint: '念出每一步对应的英文播报。' },
  { gKey: 'voice', g: '语音与音效', k: 'voiceSource', l: '语音来源', t: 'select', o: [['asset', '内置语音素材'], ['tts', '系统语音合成']] },
  { gKey: 'voice', g: '语音与音效', k: 'voiceLang', l: '播报语言', t: 'select', o: [['en', 'English'], ['zh', '中文']] },
  { gKey: 'voice', g: '语音与音效', k: 'voiceRate', l: '语速', t: 'range', min: 0.5, max: 1.5, step: 0.02 },
  { gKey: 'voice', g: '语音与音效', k: 'voicePitch', l: '音调', t: 'range', min: 0.5, max: 1.5, step: 0.02 },
  { gKey: 'voice', g: '语音与音效', k: 'voiceLead', l: '开口前留白', t: 'range', min: 0, max: 800, step: 20, unit: 'ms' },
  { gKey: 'voice', g: '语音与音效', k: 'voiceVolume', l: '播报音量', t: 'range', min: 0, max: 1, step: 0.05, unit: '%', percent: true },
  { gKey: 'voice', g: '语音与音效', k: 'voiceCue', l: '播报前提示音', t: 'bool' },
  { gKey: 'voice', g: '语音与音效', k: 'sound', l: '界面音效', t: 'bool' },
  { gKey: 'voice', g: '语音与音效', k: 'sfxSource', l: '音效来源', t: 'select', o: [['audio', '内置音效素材'], ['synth', '合成音']] },
  { gKey: 'voice', g: '语音与音效', k: 'soundVolume', l: '音效音量', t: 'range', min: 0, max: 1, step: 0.05, unit: '%', percent: true },

  { gKey: 'visual', g: '视觉', k: 'splashTheme', l: '动画主题', t: 'select', o: [['auto', '跟随系统'], ['dark', '深色'], ['light', '浅色']] },
  { gKey: 'visual', g: '视觉', k: 'glass', l: '液态玻璃', t: 'bool', hint: '开启后底板与黑幕呈现磨砂玻璃质感；想要纯色观感可关闭。' },
  { gKey: 'visual', g: '视觉', k: 'glassOpacity', l: '玻璃不透明度', t: 'range', min: 0.15, max: 0.95, step: 0.01, hint: '越低越透，0.95 接近实心。' },
  { gKey: 'visual', g: '视觉', k: 'glassBlur', l: '磨砂模糊', t: 'range', min: 0, max: 60, step: 1, unit: 'px' },
  { gKey: 'visual', g: '视觉', k: 'glassSaturate', l: '玻璃饱和度', t: 'range', min: 0, max: 300, step: 5, unit: '%' },
  { gKey: 'visual', g: '视觉', k: 'glassBackdropBlur', l: '背景模糊', t: 'range', min: 0, max: 60, step: 1, unit: 'px', hint: '单独虚化玻璃背后的桌面/窗口画面。' },
  { gKey: 'visual', g: '视觉', k: 'accentColor', l: '强调色 · 橙', t: 'color' },
  { gKey: 'visual', g: '视觉', k: 'glitchB', l: '故障色 · 蓝', t: 'color' },
  { gKey: 'visual', g: '视觉', k: 'glitchA', l: '故障色 · 红', t: 'color' },

  { gKey: 'text', g: '文案', k: 'brand1', l: '左上 · 主标题', t: 'text', max: 24 },
  { gKey: 'text', g: '文案', k: 'brand3a', l: '左上 · 产品行', t: 'text', max: 16 },
  { gKey: 'text', g: '文案', k: 'brand2', l: '左上 · 副标题', t: 'text', max: 40 },
  { gKey: 'text', g: '文案', k: 'orgZh', l: '黑幕 · 中文', t: 'text', max: 16 },
  { gKey: 'text', g: '文案', k: 'orgEn', l: '黑幕 · 英文', t: 'text', max: 24 },
  { gKey: 'text', g: '文案', k: 'orgSub', l: '黑幕 · 小字', t: 'text', max: 30 },
  { gKey: 'text', g: '文案', k: 'welcomeBox', l: '终幕 · 黑框', t: 'text', max: 24 },
  { gKey: 'text', g: '文案', k: 'footer', l: '右下 · 页脚', t: 'text', max: 30 },
];

// Runs inside the Antigravity renderer.
// Flex-child host mounting aligned cleanly with Antigravity Settings + ContextMeter.
function PANEL_FN(fields) {
  const PANEL_VERSION = 2;
  const NAV_ID = 'ag-rhine-host-settings-nav';
  const NAV_WRAP_ATTR = 'data-rhine-nav-wrap';
  const PAGE_ID = 'ag-rhine-host-settings-page';
  const STYLE_ID = 'ag-rhine-host-settings-styles';
  const HIDDEN_ATTR = 'data-rhine-hidden';

  if (window.__rhinePanel && typeof window.__rhinePanel.dispose === 'function') {
    try { window.__rhinePanel.dispose(); } catch {}
  }

  // Clean any leftover nodes from earlier injector versions
  document.querySelectorAll('[data-rhine-nav], [data-rhine-nav-wrap="1"], [data-rhine-mount-root]').forEach((el) => {
    try {
      const parentWrap = el.closest?.('[data-rhine-nav-wrap="1"]') || (el.getAttribute?.('data-rhine-nav') ? el.parentElement : null);
      if (el.id === NAV_ID || el.getAttribute?.('data-rhine-nav') === '1') {
        (parentWrap && parentWrap.parentElement ? parentWrap : el).remove();
      } else {
        el.remove();
      }
    } catch {}
  });
  document.getElementById(STYLE_ID)?.remove();

  let disposed = false;
  let hostSelected = false;
  let ownMutation = false;
  let activeModal = null;
  let activeSidebar = null;
  let activeNavList = null;
  let activeSplitRow = null;
  let activeRightPane = null;
  let navWrapEl = null;
  let navBtnEl = null;
  let savedHiddenNodes = [];
  let savedNativeScrollTop = 0;
  let savedPageScrollTop = 0;
  let known = {};
  let dirty = false;
  let activeCategory = 'all';
  let resetConfirmTimer = null;
  let resetPendingConfirm = false;
  const boundContainers = typeof WeakSet === 'function' ? new WeakSet() : null;

  function ensureGlobalStyles() {
    if (!document.head) return;
    let st = document.getElementById(STYLE_ID);
    if (!st) {
      st = document.createElement('style');
      st.id = STYLE_ID;
      document.head.appendChild(st);
    }
    st.textContent = `
      #${NAV_ID} {
        display: flex !important;
        align-items: center !important;
        width: 100% !important;
        text-align: left !important;
        cursor: pointer !important;
        font-family: inherit !important;
        font-size: inherit !important;
        font-weight: inherit !important;
        line-height: inherit !important;
        letter-spacing: inherit !important;
      }
      #${NAV_ID} > .ag-rhine-nav-label {
        pointer-events: none !important;
        flex: 1 1 auto !important;
        min-width: 0 !important;
        overflow: hidden !important;
        text-overflow: ellipsis !important;
        white-space: nowrap !important;
        user-select: none !important;
        font-family: inherit !important;
        font-size: inherit !important;
        font-weight: inherit !important;
        line-height: inherit !important;
        letter-spacing: inherit !important;
        color: inherit !important;
        vertical-align: middle !important;
      }
      #${NAV_ID}[data-active="false"] {
        background: transparent !important;
        background-color: transparent !important;
        color: var(--ag-rhine-inactive-color, var(--secondary-foreground, inherit)) !important;
        opacity: var(--ag-rhine-inactive-opacity, 1) !important;
      }
      #${NAV_ID}[data-active="false"]:hover {
        background: var(--sidebar-muted, rgba(128, 128, 128, 0.10)) !important;
        color: var(--ag-rhine-active-color, var(--foreground, inherit)) !important;
      }
      #${NAV_ID}[data-active="true"] {
        background: var(--ag-rhine-active-bg, var(--sidebar-secondary, var(--vscode-list-activeSelectionBackground, rgba(128, 128, 128, 0.16)))) !important;
        color: var(--ag-rhine-active-color, var(--vscode-list-activeSelectionForeground, var(--foreground, inherit))) !important;
        opacity: 1 !important;
      }
      [data-rhine-custom-active="true"] button[id^="settings-nav-item-"],
      [data-rhine-custom-active="true"] button[data-testid^="settings-nav-item-"]:not(#${NAV_ID}),
      [data-rhine-custom-active="true"] [role="tab"]:not(#${NAV_ID}),
      [data-rhine-custom-active="true"] [data-rhine-muted="true"] {
        opacity: 0.72;
        background: transparent !important;
        background-color: transparent !important;
        box-shadow: none !important;
      }
      [data-rhine-host-open="true"][data-rhine-split-row="true"] {
        min-height: 0 !important;
      }
      [data-rhine-host-open="true"][data-rhine-right-pane="true"] {
        min-height: 0 !important;
        overflow: hidden !important;
      }
      [data-rhine-host-open="true"][data-rhine-right-pane="true"] > :not(#${PAGE_ID}):not(button):not([data-testid*="close"]):not([aria-label*="Close" i]):not([aria-label*="关闭"]):not([aria-label*="關閉"]) {
        display: none !important;
      }
      #${PAGE_ID}[hidden] {
        display: none !important;
      }
      #${PAGE_ID} {
        display: none;
        position: relative;
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        max-height: 100%;
        min-width: 0;
        min-height: 0;
        flex: 1 1 0%;
        overflow-y: auto;
        overflow-x: hidden;
        scrollbar-gutter: stable;
        padding: 0;
        margin: 0;
        background: transparent;
        color: var(--foreground, #ececef);
        font-family: inherit;
        -webkit-font-smoothing: antialiased;
        -webkit-app-region: no-drag !important;
        app-region: no-drag !important;
      }
      #${PAGE_ID} * {
        -webkit-app-region: no-drag !important;
        app-region: no-drag !important;
      }
      [data-rhine-host-open="true"] #${PAGE_ID}:not([hidden]) {
        display: block !important;
      }
    `;
  }

  function isModalVisible(modal) {
    if (!modal || !modal.isConnected) return false;
    let cur = modal;
    while (cur && cur.nodeType === 1) {
      if (cur.hidden || cur.hasAttribute('hidden') || cur.getAttribute('aria-hidden') === 'true') return false;
      if (cur.style && cur.style.display === 'none') return false;
      try {
        const cs = getComputedStyle(cur);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
      } catch {}
      cur = cur.parentElement;
    }
    try {
      const r = modal.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
    } catch {}
    return true;
  }

  function isProtectedNode(node) {
    if (!node) return true;
    if (node.id === PAGE_ID || node.tagName === 'STYLE' || node.tagName === 'BUTTON') return true;
    const tid = String(node.getAttribute?.('data-testid') || '');
    const al = String(node.getAttribute?.('aria-label') || '');
    if (/close/i.test(tid) || /close|关闭|關閉/i.test(al)) return true;
    return false;
  }

  function getAllSidebarButtons(scope) {
    if (!scope) return [];
    const notMine = (b) => b && b.id !== NAV_ID && b.getAttribute?.('data-rhine-nav') !== '1';
    const all = Array.from(scope.querySelectorAll('button, [role="tab"]') || []);
    return all.filter(notMine);
  }

  function isNativeSelected(btn) {
    if (!btn) return false;
    if (btn.getAttribute?.('aria-selected') === 'true' || btn.getAttribute?.('data-active') === 'true') return true;
    const cls = String(btn.className || '');
    return /\b(active|is-active|selected|bg-sidebar-secondary|bg-sidebar-accent|bg-accent|bg-ide-input-background)\b/.test(cls);
  }

  function findTargets() {
    const sidebar = document.querySelector('[data-testid="settings-sidebar"]');
    if (!sidebar) return null;
    const splitRow = sidebar.closest('.relative.flex.w-full.h-full') || sidebar.parentElement || null;
    const modal = splitRow?.closest('.settings-modal-container, [role="dialog"]') || document.querySelector('.settings-modal-container');
    if (!modal || !isModalVisible(modal)) return null;

    const listRoot = sidebar.firstElementChild || sidebar;
    const groups = Array.from(listRoot?.children || []);
    const browserBtn = sidebar.querySelector('[data-testid="settings-nav-item-Browser"], #settings-nav-item-Browser');
    let navList = null;
    if (browserBtn) {
      let cur = browserBtn.parentElement;
      for (let hop = 0; hop < 4 && cur; hop++) {
        if (groups.includes(cur)) { navList = cur; break; }
        cur = cur.parentElement;
      }
    }
    if (!navList) {
      navList = groups.find((g) => g.querySelector('[data-testid^="settings-nav-item-"]')) || listRoot;
    }

    let rightPane = null;
    if (splitRow) {
      const sibs = Array.from(splitRow.children || []).filter((ch) => (
        ch && ch !== sidebar && !ch.contains?.(sidebar) && !isProtectedNode(ch)
      ));
      rightPane = sibs.find((ch) => ch.getAttribute?.('data-settings-content-pane') === 'true' || ch.querySelector?.('[data-settings-content-pane="true"]'))
        || sibs.find((ch) => {
          const cls = String(ch.className || '');
          if (/\bw-px\b|\bw-\[1px\]|\bdivider\b/i.test(cls) && !ch.children.length) return false;
          return ch.children.length > 0 || /\bflex-1\b|\bflex-grow\b/.test(cls) || ch.getAttribute?.('data-split-fill-edge') === 'left';
        })
        || sibs[0] || null;
      if (rightPane && rightPane.getAttribute?.('data-settings-content-pane') !== 'true') {
        const explicitInner = rightPane.querySelector?.('[data-settings-content-pane="true"]');
        if (explicitInner && !explicitInner.contains?.(sidebar)) rightPane = explicitInner;
      }
    }
    if (!navList || !rightPane) return null;
    return { modal, sidebar, navList, splitRow, rightPane, browserBtn };
  }

  function sanitizeBaseClass(btn) {
    return String(btn?.className || 'flex items-center gap-1.5 w-full px-2 py-1 rounded-lg cursor-pointer border-none text-left transition-all outline-none hover:bg-sidebar-muted')
      .replace(/\b(bg-sidebar-secondary|bg-sidebar-accent|bg-ide-input-background|bg-accent|bg-muted|is-active|active|selected|text-foreground|text-white|font-semibold|font-bold|font-medium)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function syncNavTypography(preferredAnchor) {
    const scope = activeNavList || activeSidebar || activeModal;
    if (!scope || !navBtnEl) return;
    const btns = getAllSidebarButtons(scope);
    const activeRef = btns.find((b) => isNativeSelected(b)) || null;
    let unselectedRef = (preferredAnchor && !isNativeSelected(preferredAnchor)) ? preferredAnchor : null;
    if (!unselectedRef) {
      unselectedRef = btns.find((b) => !isNativeSelected(b) && (b.getAttribute?.('data-testid') === 'settings-nav-item-Browser' || b.getAttribute?.('data-testid')?.startsWith('settings-nav-item-')))
        || btns.find((b) => !isNativeSelected(b))
        || preferredAnchor
        || btns[0];
    }
    if (!unselectedRef) return;

    const cs = getComputedStyle(unselectedRef);
    const inner = unselectedRef.querySelector('span, div, p');
    const ics = inner ? getComputedStyle(inner) : cs;
    const pick = (k) => ics[k] || cs[k] || '';
    const st = navBtnEl.style;
    const props = [
      ['fontFamily', 'font-family', pick('fontFamily')],
      ['fontSize', 'font-size', pick('fontSize')],
      ['fontWeight', 'font-weight', pick('fontWeight')],
      ['lineHeight', 'line-height', pick('lineHeight')],
      ['letterSpacing', 'letter-spacing', pick('letterSpacing')],
      ['paddingLeft', 'padding-left', cs.paddingLeft],
      ['paddingRight', 'padding-right', cs.paddingRight],
      ['paddingTop', 'padding-top', cs.paddingTop],
      ['paddingBottom', 'padding-bottom', cs.paddingBottom],
      ['borderRadius', 'border-radius', cs.borderRadius],
    ];
    for (const [camel, kebab, val] of props) {
      if (val) {
        try { st.setProperty(kebab, val, 'important'); } catch { st[camel] = val; }
      }
    }
    const inColor = pick('color');
    if (inColor) st.setProperty('--ag-rhine-inactive-color', inColor);
    if (cs.opacity) st.setProperty('--ag-rhine-inactive-opacity', cs.opacity);

    if (activeRef) {
      const acs = getComputedStyle(activeRef);
      const aInner = activeRef.querySelector('span, div, p');
      const aIcs = aInner ? getComputedStyle(aInner) : acs;
      if (acs.backgroundColor && acs.backgroundColor !== 'rgba(0, 0, 0, 0)' && acs.backgroundColor !== 'transparent') {
        st.setProperty('--ag-rhine-active-bg', acs.backgroundColor);
      }
      const acCol = aIcs.color || acs.color;
      if (acCol) st.setProperty('--ag-rhine-active-color', acCol);
    }
  }

  function detectHostTheme() {
    const cmHost = document.getElementById('ag-context-meter');
    const cmTheme = cmHost?.getAttribute('data-theme');
    if (cmTheme === 'light' || cmTheme === 'dark') return cmTheme;
    const bodyCls = String(document.body.className || '');
    if (/\btheme-light\b/i.test(bodyCls)) return 'light';
    if (/\btheme-dark\b/i.test(bodyCls)) return 'dark';
    const attr = String(document.body.getAttribute('data-agy-theme') || '').toLowerCase();
    if (attr.includes('light')) return 'light';
    if (attr.includes('dark')) return 'dark';
    try {
      const bg = getComputedStyle(document.body).getPropertyValue('--background').trim() || getComputedStyle(document.body).backgroundColor;
      const m = bg.match(/^#([0-9a-f]{6})$/i);
      if (m) {
        const n = parseInt(m[1], 16);
        const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
        return lum > 0.55 ? 'light' : 'dark';
      }
    } catch {}
    return 'dark';
  }

  function syncTheme() {
    if (!pageEl) return;
    const theme = detectHostTheme();
    pageEl.setAttribute('data-theme', theme);
    const cmHost = document.getElementById('ag-context-meter');
    const cmAccent = cmHost?.style?.getPropertyValue('--ag-host-accent')?.trim();
    const hostPrimary = getComputedStyle(document.body).getPropertyValue('--primary').trim();
    const accent = cmAccent || hostPrimary || '#3274f6';
    pageEl.style.setProperty('--ag-host-accent', accent);
    try {
      const mBg = activeModal ? getComputedStyle(activeModal).backgroundColor : '';
      if (mBg && mBg !== 'rgba(0, 0, 0, 0)' && mBg !== 'transparent') {
        pageEl.style.setProperty('--ag-rhine-modal-bg', mBg);
      } else {
        pageEl.style.removeProperty('--ag-rhine-modal-bg');
      }
    } catch {}
  }

  function setStatus(text, tone) {
    if (!pageEl || !pageEl.__status) return;
    pageEl.__status.textContent = text || '';
    pageEl.__status.setAttribute('data-tone', tone || '');
  }

  function updateDirtyFlag(nextDirty) {
    dirty = Boolean(nextDirty);
    if (pageEl && pageEl.__btnSave) {
      pageEl.__btnSave.textContent = dirty ? '保存*' : '保存';
    }
  }

  function buildPageElement() {
    const wrap = document.createElement('section');
    wrap.id = PAGE_ID;
    wrap.setAttribute('data-rhine-mount-root', '1');
    wrap.setAttribute('data-ag-no-drag-surface', 'true');
    wrap.setAttribute('aria-label', 'Rhine 启动动画设置');
    wrap.tabIndex = 0;
    wrap.hidden = true;
    wrap.addEventListener('scroll', () => {
      if (hostSelected) savedPageScrollTop = wrap.scrollTop;
    }, { passive: true });

    const shadow = wrap.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block !important;
        position: relative;
        box-sizing: border-box !important;
        width: 100% !important;
        height: 100% !important;
        max-height: 100% !important;
        min-width: 0 !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow-y: auto !important;
        overflow-x: hidden !important;
        scrollbar-gutter: stable;
        background: transparent;
        color: var(--foreground, #ececef);
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Segoe UI", system-ui, sans-serif;
        font-size: 13px;
        line-height: 1.45;
        -webkit-font-smoothing: antialiased;
        -webkit-app-region: no-drag;
        app-region: no-drag;
      }
      :host([hidden]) { display: none !important; }
      * { box-sizing: border-box; -webkit-app-region: no-drag; app-region: no-drag; }

      :host, :host([data-theme="dark"]) {
        --ag-ns-bg-content: var(--background, #18181b);
        --ag-ns-bg-card: transparent;
        --ag-ns-bg-card-subtle: rgba(255, 255, 255, 0.025);
        --ag-ns-bg-seg-track: var(--secondary, rgba(255, 255, 255, 0.06));
        --ag-ns-bg-seg-active: var(--card, rgba(255, 255, 255, 0.14));
        --ag-ns-bg-btn: var(--secondary, rgba(255, 255, 255, 0.07));
        --ag-ns-bg-btn-hover: rgba(255, 255, 255, 0.12);
        --ag-ns-bg-input: var(--input, rgba(255, 255, 255, 0.05));
        --ag-ns-bg-opt: #232329;
        --ag-ns-switch-off: rgba(255, 255, 255, 0.22);
        --ag-ns-switch-off-border: rgba(255, 255, 255, 0.14);
        --ag-ns-switch-knob: #ffffff;
        --ag-ns-border-card: var(--border, #26262a);
        --ag-ns-border-divider: var(--border, rgba(255, 255, 255, 0.08));
        --ag-ns-border-control: var(--border, rgba(255, 255, 255, 0.14));
        --ag-ns-text-primary: var(--foreground, #f4f4f6);
        --ag-ns-text-secondary: var(--secondary-foreground, #d4d4d8);
        --ag-ns-text-muted: var(--muted-foreground, #90909a);
        --ag-ns-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
        --ag-ns-accent: var(--ag-host-accent, var(--primary, #3274f6));
        --ag-ns-ok: #10b981;
        --ag-ns-warn: #f59e0b;
        --ag-ns-danger: #ef4444;
      }

      :host([data-theme="light"]) {
        --ag-ns-bg-content: var(--background, #f4f7fb);
        --ag-ns-bg-card: var(--card, #ffffff);
        --ag-ns-bg-card-subtle: rgba(15, 23, 42, 0.02);
        --ag-ns-bg-seg-track: var(--secondary, #e9eff8);
        --ag-ns-bg-seg-active: var(--card, #ffffff);
        --ag-ns-bg-btn: var(--card, #ffffff);
        --ag-ns-bg-btn-hover: var(--muted, #ecf1f9);
        --ag-ns-bg-input: var(--card, #ffffff);
        --ag-ns-bg-opt: #ffffff;
        --ag-ns-switch-off: #c7c7cc;
        --ag-ns-switch-off-border: #aeaeb2;
        --ag-ns-switch-knob: #ffffff;
        --ag-ns-border-card: var(--border, rgba(15, 23, 42, 0.11));
        --ag-ns-border-divider: var(--border, rgba(15, 23, 42, 0.08));
        --ag-ns-border-control: var(--border, rgba(15, 23, 42, 0.16));
        --ag-ns-text-primary: var(--foreground, #0f172a);
        --ag-ns-text-secondary: var(--secondary-foreground, #334155);
        --ag-ns-text-muted: var(--muted-foreground, #4b5b73);
        --ag-ns-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.04);
        --ag-ns-accent: var(--ag-host-accent, var(--primary, #2563eb));
        --ag-ns-ok: #059669;
        --ag-ns-warn: #d97706;
        --ag-ns-danger: #dc2626;
      }

      :host::-webkit-scrollbar { width: 8px; }
      :host::-webkit-scrollbar-track { background: transparent; }
      :host::-webkit-scrollbar-thumb {
        background: rgba(128, 128, 128, 0.28); border-radius: 999px;
        border: 2px solid transparent; background-clip: padding-box;
      }
      :host::-webkit-scrollbar-thumb:hover {
        background: rgba(128, 128, 128, 0.45); border: 2px solid transparent; background-clip: padding-box;
      }

      .ag-ns-page {
        position: relative;
        width: 100%;
        max-width: 672px;
        margin: 0 auto;
        padding: 0 24px 52px;
        color: var(--ag-ns-text-primary);
      }

      .ag-rhine-sticky {
        position: sticky;
        top: 0;
        z-index: 20;
        background: var(--ag-rhine-modal-bg, var(--ag-ns-bg-content));
        padding: 24px 0 12px;
        margin: 0 0 16px;
        border-bottom: 1px solid var(--ag-ns-border-divider);
      }

      .ag-ns-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin: 0 0 12px;
      }
      .ag-ns-title-wrap { min-width: 200px; flex: 1 1 240px; }
      .ag-ns-title {
        margin: 0;
        font-size: 20px;
        font-weight: 600;
        line-height: 1.3;
        letter-spacing: -0.015em;
        color: var(--ag-ns-text-primary);
      }
      .ag-ns-subtitle {
        margin: 4px 0 0;
        font-size: 12.5px;
        line-height: 1.45;
        color: var(--ag-ns-text-muted);
      }

      .ag-ns-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .ag-ns-btn {
        height: 30px;
        padding: 0 12px;
        border-radius: 999px;
        border: 1px solid var(--ag-ns-border-control);
        background: var(--ag-ns-bg-btn);
        color: var(--ag-ns-text-primary);
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 130ms ease, border-color 130ms ease, filter 130ms ease, transform 100ms ease;
      }
      .ag-ns-btn:hover:not(:disabled) { background: var(--ag-ns-bg-btn-hover); }
      .ag-ns-btn:active:not(:disabled) { transform: scale(0.97); }
      .ag-ns-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .ag-ns-btn.is-primary {
        background: var(--ag-ns-accent);
        border-color: var(--ag-ns-accent);
        color: #ffffff;
        font-weight: 600;
      }
      .ag-ns-btn.is-primary:hover:not(:disabled) { filter: brightness(0.95); background: var(--ag-ns-accent); }
      .ag-ns-btn.is-danger-arm {
        border-color: var(--ag-ns-danger);
        color: var(--ag-ns-danger);
        background: color-mix(in srgb, var(--ag-ns-danger) 10%, transparent);
      }

      .ag-rhine-subbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        flex-wrap: wrap;
      }

      .ag-ns-seg {
        display: inline-flex;
        align-items: center;
        flex-wrap: wrap;
        padding: 2px;
        gap: 2px;
        border-radius: 999px;
        border: 1px solid var(--ag-ns-border-control);
        background: var(--ag-ns-bg-seg-track);
      }
      .ag-ns-seg-btn {
        border: none;
        background: transparent;
        color: var(--ag-ns-text-muted);
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        line-height: 1;
        padding: 5px 10px;
        border-radius: 999px;
        cursor: pointer;
        white-space: nowrap;
        transition: color 130ms ease, background-color 130ms ease;
      }
      .ag-ns-seg-btn:hover { color: var(--ag-ns-text-primary); }
      .ag-ns-seg-btn.is-active {
        background: var(--ag-ns-bg-seg-active);
        color: var(--ag-ns-text-primary);
        box-shadow: var(--ag-ns-seg-shadow);
      }

      .ag-rhine-status {
        font-size: 12px;
        color: var(--ag-ns-text-muted);
        white-space: nowrap;
        margin-left: auto;
      }
      .ag-rhine-status[data-tone="ok"] { color: var(--ag-ns-ok); }
      .ag-rhine-status[data-tone="warn"] { color: var(--ag-ns-warn); }
      .ag-rhine-status[data-tone="error"] { color: var(--ag-ns-danger); }

      .ag-ns-group { margin: 0 0 20px; }
      .ag-ns-group[hidden] { display: none !important; }
      .ag-ns-group-title {
        margin: 0 0 8px 2px;
        font-size: 12.5px;
        font-weight: 600;
        line-height: 1.4;
        color: var(--ag-ns-text-muted);
      }
      .ag-ns-card {
        border-radius: 12px;
        border: 1px solid var(--ag-ns-border-card);
        background: var(--ag-ns-bg-card);
      }
      .ag-ns-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 12px 16px;
        border-top: 1px solid var(--ag-ns-border-divider);
        transition: background-color 120ms ease;
      }
      .ag-ns-row:first-child { border-top: none; border-top-left-radius: 11px; border-top-right-radius: 11px; }
      .ag-ns-row:last-child { border-bottom-left-radius: 11px; border-bottom-right-radius: 11px; }
      .ag-ns-row.is-switch-row { cursor: pointer; }
      .ag-ns-row.is-switch-row:hover { background: var(--ag-ns-bg-card-subtle); }

      .ag-ns-row-text { min-width: 160px; flex: 1 1 0%; }
      .ag-ns-row-title {
        font-size: 13.5px;
        font-weight: 500;
        line-height: 1.38;
        color: var(--ag-ns-text-primary);
      }
      .ag-ns-row-desc {
        margin-top: 2px;
        font-size: 12px;
        line-height: 1.45;
        color: var(--ag-ns-text-muted);
        word-break: break-word;
      }

      .ag-ns-control {
        flex: 0 0 auto;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        max-width: 260px;
      }

      .ag-ns-switch {
        position: relative;
        display: inline-block;
        width: 40px;
        height: 22px;
        border-radius: 999px;
        border: 0;
        box-shadow: inset 0 0 0 1px var(--ag-ns-switch-off-border);
        background: var(--ag-ns-switch-off);
        padding: 0;
        cursor: pointer;
        flex: 0 0 auto;
        transition: background-color 160ms ease, box-shadow 160ms ease;
      }
      .ag-ns-switch::after {
        content: "";
        position: absolute;
        top: 2px;
        left: 2px;
        width: 18px;
        height: 18px;
        border-radius: 999px;
        background: var(--ag-ns-switch-knob);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
        transform: translateX(0);
        transition: transform 160ms cubic-bezier(0.22, 1.2, 0.36, 1);
      }
      .ag-ns-switch.is-on, .ag-ns-switch[aria-checked="true"] {
        background: var(--ag-ns-accent);
        box-shadow: none;
      }
      .ag-ns-switch.is-on::after, .ag-ns-switch[aria-checked="true"]::after {
        transform: translateX(18px);
      }

      .ag-ns-input, .ag-ns-select {
        height: 30px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--ag-ns-border-control);
        background: var(--ag-ns-bg-input);
        color: var(--ag-ns-text-primary);
        font-family: inherit;
        font-size: 12.5px;
        line-height: 1;
        outline: none;
      }
      .ag-ns-input { width: 200px; max-width: 100%; }
      .ag-ns-select { min-width: 148px; cursor: pointer; }
      .ag-ns-select option { background: var(--ag-ns-bg-opt); color: var(--ag-ns-text-primary); }
      .ag-ns-input:focus, .ag-ns-select:focus {
        border-color: var(--ag-ns-accent);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--ag-ns-accent) 22%, transparent);
      }

      .ag-ns-range-wrap {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
      .ag-ns-range {
        width: 148px;
        accent-color: var(--ag-ns-accent);
        cursor: pointer;
      }
      .ag-ns-val {
        min-width: 52px;
        text-align: right;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        color: var(--ag-ns-text-muted);
      }

      .ag-ns-color-wrap {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
      .ag-ns-color {
        width: 44px;
        height: 28px;
        padding: 2px;
        border-radius: 7px;
        border: 1px solid var(--ag-ns-border-control);
        background: var(--ag-ns-bg-input);
        cursor: pointer;
      }
      .ag-ns-hex {
        font-family: ui-monospace, Consolas, monospace;
        font-size: 12px;
        color: var(--ag-ns-text-muted);
        min-width: 58px;
      }

      @media (max-width: 520px) {
        .ag-ns-row { flex-direction: column; align-items: stretch; gap: 8px; }
        .ag-ns-control { justify-content: flex-start; max-width: none; }
        .ag-ns-input { width: 100%; }
      }
    `;
    shadow.appendChild(style);

    const page = document.createElement('div');
    page.className = 'ag-ns-page';

    const sticky = document.createElement('div');
    sticky.className = 'ag-rhine-sticky';

    const header = document.createElement('div');
    header.className = 'ag-ns-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'ag-ns-title-wrap';
    const h1 = document.createElement('h1');
    h1.className = 'ag-ns-title';
    h1.textContent = 'Rhine 启动动画';
    const psub = document.createElement('p');
    psub.className = 'ag-ns-subtitle';
    psub.textContent = '配置 Antigravity 启动动画，参数与 DSH 同步。';
    titleWrap.appendChild(h1);
    titleWrap.appendChild(psub);

    const actions = document.createElement('div');
    actions.className = 'ag-ns-actions';
    const bSave = document.createElement('button');
    bSave.type = 'button';
    bSave.className = 'ag-ns-btn is-primary';
    bSave.textContent = '保存';
    const bPreview = document.createElement('button');
    bPreview.type = 'button';
    bPreview.className = 'ag-ns-btn';
    bPreview.textContent = '立即预览';
    const bImport = document.createElement('button');
    bImport.type = 'button';
    bImport.className = 'ag-ns-btn';
    bImport.textContent = '从 DSH 导入';
    const bReset = document.createElement('button');
    bReset.type = 'button';
    bReset.className = 'ag-ns-btn';
    bReset.textContent = '恢复默认';

    actions.appendChild(bSave);
    actions.appendChild(bPreview);
    actions.appendChild(bImport);
    actions.appendChild(bReset);

    header.appendChild(titleWrap);
    header.appendChild(actions);

    const subbar = document.createElement('div');
    subbar.className = 'ag-rhine-subbar';

    const seg = document.createElement('div');
    seg.className = 'ag-ns-seg';
    const cats = [['all', '全部']];
    for (const f of fields) {
      if (!cats.some((c) => c[0] === f.gKey)) cats.push([f.gKey, f.g]);
    }

    const groupEls = {};
    const segBtns = [];
    const applyCategory = (key) => {
      activeCategory = key;
      for (const sb of segBtns) sb.classList.toggle('is-active', sb.dataset.cat === key);
      for (const [gk, ge] of Object.entries(groupEls)) {
        ge.hidden = key !== 'all' && gk !== key;
      }
      wrap.scrollTop = 0;
    };

    for (const [k, label] of cats) {
      const sb = document.createElement('button');
      sb.type = 'button';
      sb.className = 'ag-ns-seg-btn' + (k === 'all' ? ' is-active' : '');
      sb.dataset.cat = k;
      sb.textContent = label;
      sb.addEventListener('click', () => applyCategory(k));
      seg.appendChild(sb);
      segBtns.push(sb);
    }

    const statusEl = document.createElement('div');
    statusEl.id = 'ag-rhine-status';
    statusEl.className = 'ag-rhine-status';

    subbar.appendChild(seg);
    subbar.appendChild(statusEl);

    sticky.appendChild(header);
    sticky.appendChild(subbar);
    page.appendChild(sticky);

    const controls = {};
    const seenGroups = [];
    for (const f of fields) {
      if (!seenGroups.some((x) => x.gKey === f.gKey)) seenGroups.push({ gKey: f.gKey, g: f.g });
    }

    for (const grp of seenGroups) {
      const gSection = document.createElement('section');
      gSection.className = 'ag-ns-group';
      gSection.dataset.groupKey = grp.gKey;

      const gTitle = document.createElement('div');
      gTitle.className = 'ag-ns-group-title';
      gTitle.textContent = grp.g;
      gSection.appendChild(gTitle);

      const card = document.createElement('div');
      card.className = 'ag-ns-card';

      for (const f of fields.filter((x) => x.gKey === grp.gKey)) {
        const row = document.createElement('div');
        row.className = 'ag-ns-row' + (f.t === 'bool' ? ' is-switch-row' : '');

        const textWrap = document.createElement('div');
        textWrap.className = 'ag-ns-row-text';
        const rowTitle = document.createElement('div');
        rowTitle.className = 'ag-ns-row-title';
        rowTitle.textContent = f.l;
        textWrap.appendChild(rowTitle);
        if (f.hint) {
          const rowDesc = document.createElement('div');
          rowDesc.className = 'ag-ns-row-desc';
          rowDesc.textContent = f.hint;
          textWrap.appendChild(rowDesc);
        }

        const ctl = document.createElement('div');
        ctl.className = 'ag-ns-control';
        let el;

        const onUserEdit = () => {
          updateDirtyFlag(true);
          setStatus('有未保存修改', 'warn');
        };

        if (f.t === 'bool') {
          el = document.createElement('button');
          el.type = 'button';
          el.className = 'ag-ns-switch';
          el.setAttribute('role', 'switch');
          el.setAttribute('aria-checked', 'false');
          el.setAttribute('aria-label', f.l);
          const setChecked = (val) => {
            const on = Boolean(val);
            el.__checked = on;
            el.setAttribute('aria-checked', on ? 'true' : 'false');
            el.classList.toggle('is-on', on);
          };
          el.__setVal = setChecked;
          el.__getVal = () => Boolean(el.__checked);
          const toggle = (ev) => {
            ev.stopPropagation();
            setChecked(!el.__checked);
            onUserEdit();
          };
          el.addEventListener('click', toggle);
          row.addEventListener('click', toggle);
          ctl.appendChild(el);
        } else if (f.t === 'select') {
          el = document.createElement('select');
          el.className = 'ag-ns-select';
          for (const [v, t2] of f.o) {
            const o = document.createElement('option');
            o.value = v;
            o.textContent = t2;
            el.appendChild(o);
          }
          el.__setVal = (v) => { el.value = v ?? ''; };
          el.__getVal = () => el.value;
          el.addEventListener('change', onUserEdit);
          ctl.appendChild(el);
        } else if (f.t === 'range') {
          const rWrap = document.createElement('div');
          rWrap.className = 'ag-ns-range-wrap';
          el = document.createElement('input');
          el.type = 'range';
          el.className = 'ag-ns-range';
          el.min = f.min; el.max = f.max; el.step = f.step;
          const vv = document.createElement('span');
          vv.className = 'ag-ns-val';
          const upd = () => {
            const n = Number(el.value);
            vv.textContent = f.percent
              ? Math.round(n * 100) + '%'
              : (f.unit === 'px' || f.unit === 'ms' ? n + ' ' + f.unit : (f.unit ? n.toFixed(2) + ' ' + f.unit : String(n)));
          };
          el.__setVal = (v) => { el.value = v; upd(); };
          el.__getVal = () => Number(el.value);
          el.addEventListener('input', () => { upd(); onUserEdit(); });
          rWrap.appendChild(el);
          rWrap.appendChild(vv);
          ctl.appendChild(rWrap);
        } else if (f.t === 'color') {
          const cWrap = document.createElement('div');
          cWrap.className = 'ag-ns-color-wrap';
          el = document.createElement('input');
          el.type = 'color';
          el.className = 'ag-ns-color';
          const hx = document.createElement('span');
          hx.className = 'ag-ns-hex';
          const normHex = (raw) => /^#[0-9a-f]{6}$/i.test(String(raw || '')) ? String(raw).toLowerCase() : '#ff7500';
          el.__setVal = (v) => { const h = normHex(v); el.value = h; hx.textContent = h; };
          el.__getVal = () => el.value;
          el.addEventListener('input', () => { hx.textContent = el.value; onUserEdit(); });
          cWrap.appendChild(el);
          cWrap.appendChild(hx);
          ctl.appendChild(cWrap);
        } else {
          el = document.createElement('input');
          el.type = 'text';
          el.className = 'ag-ns-input';
          if (f.max) el.maxLength = f.max;
          el.__setVal = (v) => { el.value = v === undefined || v === null ? '' : String(v); };
          el.__getVal = () => el.value;
          el.addEventListener('input', onUserEdit);
          ctl.appendChild(el);
        }

        controls[f.k] = el;
        row.appendChild(textWrap);
        row.appendChild(ctl);
        card.appendChild(row);
      }

      gSection.appendChild(card);
      page.appendChild(gSection);
      groupEls[grp.gKey] = gSection;
    }

    shadow.appendChild(page);

    wrap.__shadow = shadow;
    wrap.__controls = controls;
    wrap.__status = statusEl;
    wrap.__btnSave = bSave;
    wrap.__btnPreview = bPreview;
    wrap.__btnImport = bImport;
    wrap.__btnReset = bReset;

    bSave.addEventListener('click', () => bridge('save', { config: collectConfig() }));
    bPreview.addEventListener('click', () => {
      bPreview.disabled = true;
      bridge('preview', { config: collectConfig() });
    });
    bImport.addEventListener('click', () => bridge('importDsh'));
    bReset.addEventListener('click', () => {
      if (!resetPendingConfirm) {
        resetPendingConfirm = true;
        bReset.classList.add('is-danger-arm');
        bReset.textContent = '点此确认重置';
        setStatus('4 秒内再次点击确认恢复默认', 'warn');
        resetConfirmTimer = setTimeout(() => {
          resetPendingConfirm = false;
          bReset.classList.remove('is-danger-arm');
          bReset.textContent = '恢复默认';
        }, 4000);
        return;
      }
      clearTimeout(resetConfirmTimer);
      resetPendingConfirm = false;
      bReset.classList.remove('is-danger-arm');
      bReset.textContent = '恢复默认';
      bridge('reset');
    });

    return wrap;
  }

  const pageEl = buildPageElement();

  function collectConfig() {
    const out = {};
    for (const f of fields) {
      const el = pageEl.__controls[f.k];
      if (el && typeof el.__getVal === 'function') {
        out[f.k] = el.__getVal();
      }
    }
    return Object.assign({}, known, out);
  }

  function paintConfig(cfg) {
    known = cfg || {};
    for (const f of fields) {
      const el = pageEl.__controls[f.k];
      if (!el || typeof el.__setVal !== 'function') continue;
      if (known[f.k] !== undefined) el.__setVal(known[f.k]);
    }
    updateDirtyFlag(false);
  }

  function bridge(action, payload) {
    try {
      if (typeof window.rhineBridge !== 'function') {
        setStatus('桥接不可用（未连接）', 'error');
        if (pageEl.__btnPreview) pageEl.__btnPreview.disabled = false;
        return;
      }
      window.rhineBridge(JSON.stringify(Object.assign({ action }, payload || {})));
    } catch (e) {
      setStatus('调用失败: ' + e.message, 'error');
      if (pageEl.__btnPreview) pageEl.__btnPreview.disabled = false;
    }
  }

  function restoreHiddenNativeNodes() {
    if (activeRightPane) {
      for (const child of Array.from(activeRightPane.children || [])) {
        if (!child || child.id === PAGE_ID) continue;
        if (child.getAttribute?.(HIDDEN_ATTR) !== 'true') continue;
        const saved = savedHiddenNodes.find((x) => x.node === child);
        child.removeAttribute(HIDDEN_ATTR);
        child.hidden = Boolean(saved?.origHidden);
        if (child.style) {
          child.style.removeProperty('display');
          if (saved?.origDisplay) child.style.display = saved.origDisplay;
        }
      }
    }
    for (const entry of savedHiddenNodes) {
      try {
        if (entry?.node?.getAttribute?.(HIDDEN_ATTR) === 'true') {
          entry.node.removeAttribute(HIDDEN_ATTR);
          entry.node.hidden = Boolean(entry.origHidden);
          if (entry.node.style) {
            entry.node.style.removeProperty('display');
            if (entry.origDisplay) entry.node.style.display = entry.origDisplay;
          }
        }
      } catch {}
    }
    savedHiddenNodes = [];
  }

  function hideOtherRightPaneNodes() {
    if (!activeRightPane) return;
    for (const child of Array.from(activeRightPane.children || [])) {
      if (isProtectedNode(child)) continue;
      if (child.getAttribute?.(HIDDEN_ATTR) === 'true') {
        if (!child.hidden) {
          child.hidden = true;
          child.style?.setProperty?.('display', 'none', 'important');
        }
        continue;
      }
      const origDisplay = child.style?.getPropertyValue?.('display') || child.style?.display || '';
      const origHidden = Boolean(child.hidden);
      savedHiddenNodes.push({ node: child, origDisplay, origHidden });
      child.setAttribute(HIDDEN_ATTR, 'true');
      child.hidden = true;
      child.style?.setProperty?.('display', 'none', 'important');
    }
  }

  function syncNavVisualState(active) {
    if (navBtnEl) {
      navBtnEl.setAttribute('data-active', active ? 'true' : 'false');
      navBtnEl.setAttribute('aria-selected', active ? 'true' : 'false');
    }
    const navScope = activeSidebar || activeModal || activeNavList;
    if (navScope) {
      if (active) navScope.setAttribute('data-rhine-custom-active', 'true');
      else navScope.removeAttribute('data-rhine-custom-active');
      for (const b of getAllSidebarButtons(navScope)) {
        if (active) b.setAttribute('data-rhine-muted', 'true');
        else b.removeAttribute('data-rhine-muted');
      }
    }
    syncNavTypography(activeNavList?.querySelector('[data-testid="settings-nav-item-Browser"]'));
  }

  function deactivate(opts = {}) {
    if (!hostSelected && pageEl.hidden) {
      activeModal?.removeAttribute('data-rhine-host-open');
      activeSplitRow?.removeAttribute('data-rhine-host-open');
      activeRightPane?.removeAttribute('data-rhine-host-open');
      syncNavVisualState(false);
      return;
    }
    if (typeof pageEl.scrollTop === 'number') savedPageScrollTop = pageEl.scrollTop;
    hostSelected = false;
    pageEl.hidden = true;
    pageEl.style.removeProperty('display');
    activeModal?.removeAttribute('data-rhine-host-open');
    activeSplitRow?.removeAttribute('data-rhine-host-open');
    activeRightPane?.removeAttribute('data-rhine-host-open');
    restoreHiddenNativeNodes();
    if (!opts.skipRestoreScroll && activeRightPane && typeof activeRightPane.scrollTop === 'number' && savedNativeScrollTop > 0) {
      activeRightPane.scrollTop = savedNativeScrollTop;
    }
    syncNavVisualState(false);
  }

  function activate() {
    if (disposed) return false;
    const t = findTargets();
    if (t) {
      activeModal = t.modal;
      activeSidebar = t.sidebar;
      activeNavList = t.navList;
      activeSplitRow = t.splitRow;
      activeRightPane = t.rightPane;
    }
    if (!activeModal || !activeRightPane) return false;
    ensureGlobalStyles();
    if (pageEl.parentElement !== activeRightPane) {
      activeRightPane.appendChild(pageEl);
    }
    hostSelected = true;
    activeModal.setAttribute('data-rhine-host-open', 'true');
    activeSplitRow?.setAttribute('data-rhine-split-row', 'true');
    activeSplitRow?.setAttribute('data-rhine-host-open', 'true');
    activeRightPane.setAttribute('data-rhine-right-pane', 'true');
    activeRightPane.setAttribute('data-rhine-host-open', 'true');
    if (typeof activeRightPane.scrollTop === 'number' && activeRightPane.scrollTop !== 0) {
      savedNativeScrollTop = activeRightPane.scrollTop;
      activeRightPane.scrollTop = 0;
    }
    hideOtherRightPaneNodes();
    pageEl.hidden = false;
    syncTheme();
    syncNavVisualState(true);
    if (savedPageScrollTop > 0) pageEl.scrollTop = savedPageScrollTop;
    bridge('ready');
    return true;
  }

  function bindNavSwitchHandler(container) {
    if (!container) return;
    if (boundContainers) {
      if (boundContainers.has(container)) return;
      boundContainers.add(container);
    } else if (container.__agRhineBound) {
      return;
    } else {
      container.__agRhineBound = true;
    }
    container.addEventListener('click', (ev) => {
      if (disposed || !hostSelected) return;
      const target = ev.target;
      const hitBtn = target?.closest ? target.closest('button, [role="tab"]') : target;
      if (!hitBtn || hitBtn.id === NAV_ID || hitBtn.getAttribute?.('data-rhine-nav') === '1') return;
      const inSidebar = (activeSidebar && activeSidebar.contains(hitBtn))
        || (activeNavList && activeNavList.contains(hitBtn))
        || String(hitBtn.getAttribute?.('data-testid') || '').startsWith('settings-nav-item-');
      if (inSidebar) {
        deactivate({ skipRestoreScroll: true });
      }
    }, true);
  }

  function ensureNavButton(targets) {
    const { navList, browserBtn } = targets;
    let existing = navList.querySelector('#' + NAV_ID) || document.getElementById(NAV_ID);
    if (existing && existing.__rhineCtrlToken === PANEL_VERSION) {
      navBtnEl = existing;
      navWrapEl = existing.closest?.('[' + NAV_WRAP_ATTR + '="1"]') || existing;
    } else {
      document.querySelectorAll('#' + NAV_ID + ', [' + NAV_WRAP_ATTR + '="1"]').forEach((n) => {
        try { n.remove(); } catch {}
      });
      const sample = browserBtn || getAllSidebarButtons(navList)[0] || null;
      const baseClass = sanitizeBaseClass(sample);
      const wrapCls = sample?.parentElement && sample.parentElement !== navList
        ? String(sample.parentElement.className || 'relative group/nav-item mx-2').trim()
        : 'relative group/nav-item mx-2';

      const wrap = document.createElement('div');
      wrap.className = wrapCls;
      wrap.setAttribute(NAV_WRAP_ATTR, '1');

      const btn = document.createElement('button');
      btn.id = NAV_ID;
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-testid', 'settings-nav-item-RhineSplash');
      btn.setAttribute('data-rhine-nav', '1');
      btn.setAttribute('aria-selected', hostSelected ? 'true' : 'false');
      btn.setAttribute('data-active', hostSelected ? 'true' : 'false');
      btn.className = baseClass;
      btn.__rhineCtrlToken = PANEL_VERSION;

      const span = document.createElement('span');
      span.className = 'ag-rhine-nav-label';
      span.textContent = 'Rhine 启动动画';
      btn.appendChild(span);

      // Bubble phase so ContextMeter's capture-phase nav switch handler runs cleanly before us!
      btn.addEventListener('click', (ev) => {
        if (disposed) return;
        ev.preventDefault();
        ev.stopPropagation();
        activate();
      });

      wrap.appendChild(btn);
      navWrapEl = wrap;
      navBtnEl = btn;
    }

    // Desired position: right after the last ContextMeter nav item, or right after Browser
    const cmItems = Array.from(navList.querySelectorAll('.ag-cm-host-nav-item') || []);
    const lastCm = cmItems.length ? cmItems[cmItems.length - 1] : null;
    const anchorBtn = lastCm || browserBtn || getAllSidebarButtons(navList)[0] || null;
    let anchorRow = anchorBtn;
    while (anchorRow && anchorRow.parentElement && anchorRow.parentElement !== navList) {
      anchorRow = anchorRow.parentElement;
    }
    if (anchorRow && anchorRow.parentElement === navList) {
      if (navWrapEl.parentElement !== navList || navWrapEl.previousElementSibling !== anchorRow) {
        navList.insertBefore(navWrapEl, anchorRow.nextSibling);
      }
    } else if (navWrapEl.parentElement !== navList) {
      navList.appendChild(navWrapEl);
    }
    syncNavTypography(browserBtn);
  }

  function ensure() {
    if (disposed) return false;
    const targets = findTargets();
    if (!targets) {
      if (activeModal || hostSelected) {
        deactivate({ skipRestoreScroll: true });
        activeModal = null;
        activeSidebar = null;
        activeNavList = null;
        activeSplitRow = null;
        activeRightPane = null;
      }
      return false;
    }

    const changed = targets.modal !== activeModal
      || targets.sidebar !== activeSidebar
      || targets.navList !== activeNavList
      || targets.rightPane !== activeRightPane;
    if (changed) {
      if (activeModal && activeModal !== targets.modal) deactivate({ skipRestoreScroll: true });
      activeModal = targets.modal;
      activeSidebar = targets.sidebar;
      activeNavList = targets.navList;
      activeSplitRow = targets.splitRow;
      activeRightPane = targets.rightPane;
      bindNavSwitchHandler(activeModal);
      bindNavSwitchHandler(activeSidebar);
    }

    ensureGlobalStyles();
    ensureNavButton(targets);
    if (pageEl.parentElement !== activeRightPane) {
      activeRightPane.appendChild(pageEl);
    }
    if (hostSelected) {
      hideOtherRightPaneNodes();
      syncTheme();
    }
    syncNavVisualState(hostSelected);
    return true;
  }

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (disposed || ownMutation || scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      if (disposed) return;
      ownMutation = true;
      try { ensure(); } catch {}
      setTimeout(() => { ownMutation = false; }, 80);
    }, 140);
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-agy-theme'] });
  }

  window.__rhinePanel = {
    version: PANEL_VERSION,
    show() { return activate(); },
    hide() { deactivate(); },
    debugState() {
      const t = findTargets();
      return JSON.stringify({
        version: PANEL_VERSION,
        nav: !!navBtnEl,
        navConnected: navBtnEl ? navBtnEl.isConnected : false,
        pageConnected: pageEl.isConnected,
        pageParentIsRightPane: !!(t && pageEl.parentElement === t.rightPane),
        hostSelected,
        pageRect: pageEl.getBoundingClientRect(),
        rightPaneRect: t ? t.rightPane.getBoundingClientRect() : null,
        navRect: navBtnEl ? navBtnEl.getBoundingClientRect() : null,
        theme: pageEl.getAttribute('data-theme'),
      });
    },
    reinject() {
      ownMutation = true;
      try { ensure(); } catch {}
      setTimeout(() => { ownMutation = false; }, 80);
      return 'ok';
    },
    receive(payload) {
      let msg = payload;
      if (typeof payload === 'string') {
        try { msg = JSON.parse(payload); } catch { msg = null; }
      }
      if (!msg) return;
      if (pageEl.__btnPreview && msg.type !== 'preview-start') {
        pageEl.__btnPreview.disabled = false;
      }
      if (!msg.ok) {
        setStatus(msg.error || '操作失败', 'error');
        return;
      }
      if (msg.type === 'config') {
        if (!dirty) paintConfig(msg.config || {});
        setStatus(dirty ? '有未保存修改' : '已载入', dirty ? 'warn' : '');
      } else if (msg.type === 'saved') {
        paintConfig(msg.config || {});
        setStatus('已保存 ' + new Date().toLocaleTimeString(), 'ok');
      } else if (msg.type === 'reset') {
        paintConfig(msg.config || {});
        setStatus('已恢复默认配置', 'ok');
      } else if (msg.type === 'imported') {
        paintConfig(msg.config || {});
        setStatus('已从 DSH 导入并保存', 'ok');
      } else if (msg.type === 'preview-start') {
        paintConfig(msg.config || {});
        setStatus('正在播放预览…', 'warn');
      } else if (msg.type === 'preview-done') {
        setStatus('预览结束', 'ok');
      }
    },
    dispose() {
      disposed = true;
      try { observer.disconnect(); } catch {}
      clearTimeout(resetConfirmTimer);
      deactivate({ skipRestoreScroll: true });
      try { navWrapEl?.remove(); } catch {}
      try { pageEl?.remove(); } catch {}
      document.getElementById(STYLE_ID)?.remove();
      try { delete window.__rhinePanel; } catch {}
    },
  };

  ownMutation = true;
  try { ensure(); } catch {}
  setTimeout(() => { ownMutation = false; }, 80);
  return 'injected_v' + PANEL_VERSION;
}
