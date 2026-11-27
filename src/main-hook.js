'use strict';

/**
 * agy-rhine-theme — Electron Main Process Hook for Antigravity Desktop
 *
 * Loaded via a single guarded line prepended to dist/main.js inside app.asar:
 *   try{require("<path-to-repo>/src/main-hook.js")}catch(e){console.error("[agy-rhine]",e)}
 *
 * Design principles:
 *  - Zero external npm dependencies
 *  - Never throws into Antigravity's main process (100% defensive try/catch)
 *  - Never touches updater, auth, language server, or preload.js
 *  - Gracefully degrades if Antigravity internal module names change in updates
 */

if (global.__AGY_RHINE_HOOKED__) {
  return;
}
global.__AGY_RHINE_HOOKED__ = true;

const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'config.json');
const STATE_PATH = path.join(ROOT_DIR, 'state.json');

const { normalizeConfig, resolveAccentColors } = require('./defaults');

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.warn('[agy-rhine] Failed to read ' + path.basename(filePath) + ':', err.message);
  }
  return fallback;
}

function writeJsonAtomic(filePath, obj) {
  try {
    const tmp = filePath + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (err) {
    console.warn('[agy-rhine] Failed to write ' + path.basename(filePath) + ':', err.message);
  }
}

function loadConfig() {
  return normalizeConfig(readJsonSafe(CONFIG_PATH, {}));
}

function localDayString() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

function loadState() {
  return readJsonSafe(STATE_PATH, {});
}

function markPlayedToday() {
  const st = loadState();
  st.lastPlayedDay = localDayString();
  writeJsonAtomic(STATE_PATH, st);
}

let splashPlayedThisLaunch = false;

function shouldPlaySplashNow(cfg) {
  if (!cfg.splashEnabled) return false;
  if (cfg.splashWhen === 'always') return true;
  if (cfg.splashWhen === 'daily') {
    const st = loadState();
    if (st.lastPlayedDay === localDayString()) return false;
    return !splashPlayedThisLaunch;
  }
  // 'launch': play once per cold Antigravity process launch
  return !splashPlayedThisLaunch;
}

/* ── Asset & Source Cache (read once per process, tiny footprint) ─────────── */
let cachedAssets = null;
function loadAssets() {
  if (cachedAssets) return cachedAssets;
  const audio = {};
  const audioDir = path.join(ROOT_DIR, 'assets', 'audio');
  try {
    if (fs.existsSync(audioDir)) {
      for (const file of fs.readdirSync(audioDir)) {
        if (file.endsWith('.mp3')) {
          const name = file.slice(0, -4);
          audio[name] = fs.readFileSync(path.join(audioDir, file)).toString('base64');
        }
      }
    }
  } catch (err) {
    console.warn('[agy-rhine] Audio preload skipped:', err.message);
  }

  const images = {};
  const imgDir = path.join(ROOT_DIR, 'assets', 'images');
  const imgMap = {
    'bars-light.jpg': 'barsLight',
    'bars-dark.jpg': 'barsDark',
    'specimen.jpg': 'specimen',
  };
  try {
    for (const [file, key] of Object.entries(imgMap)) {
      const p = path.join(imgDir, file);
      if (fs.existsSync(p)) {
        images[key] = 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64');
      }
    }
  } catch (err) {
    console.warn('[agy-rhine] Image preload skipped:', err.message);
  }

  cachedAssets = { audio, images };
  return cachedAssets;
}

function readSrcFile(name) {
  return fs.readFileSync(path.join(__dirname, name), 'utf8');
}

function buildRhineCurtainHtml(cfg, isLight) {
  const dark = cfg.splashTheme === 'dark' || (cfg.splashTheme !== 'light' && !isLight);
  const acc = resolveAccentColors(cfg);
  const accent = dark ? acc.dark : acc.light;

  if (cfg.splashStyle === 'access') {
    // Act 1 of access mode starts on pure black — instant seamless handoff
    return '<!doctype html><html><head><style>html,body{margin:0;height:100%;background:#000;overflow:hidden;-webkit-app-region:drag;}</style></head><body></body></html>';
  }

  const bg = dark ? '#151517' : '#edece8';
  const ink = dark ? '#ecebe7' : '#141414';
  const dot = dark ? 'rgba(236,235,231,0.06)' : 'rgba(20,20,20,0.09)';
  return `<!doctype html><html><head><style>
    html,body{margin:0;height:100%;overflow:hidden;background-color:${bg};
      background-image:radial-gradient(${dot} 1px,transparent 1.3px);
      background-size:22px 22px;background-position:11px 11px;
      color:${ink};font-family:"Cascadia Mono",Consolas,monospace;
      display:flex;align-items:center;justify-content:center;-webkit-app-region:drag;}
    .box{display:flex;align-items:center;gap:10px;font-size:11px;letter-spacing:.26em;opacity:.72;}
    .sq{width:7px;height:7px;background:${accent};animation:p 1.2s ease-in-out infinite;}
    @keyframes p{50%{opacity:.25}}
  </style></head><body><div class="box"><i class="sq"></i><span>INITIALIZING RHINE TERMINAL</span></div></body></html>`;
}

/* ── Curtain registry (so renderer __AGY_RHINE_READY__ drops curtain immediately) ── */
const pendingCurtains = new WeakMap();

function dropCurtainForContents(contents) {
  const fn = pendingCurtains.get(contents);
  if (typeof fn === 'function') {
    pendingCurtains.delete(contents);
    try { fn(); } catch (_) {}
  }
}

/* ── Optional seamless loadingOverlay wrapper (gracefully degrades if renamed) ── */
(function hookLoadingOverlay() {
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    const exported = origLoad.apply(this, arguments);
    try {
      if (
        request === './loadingOverlay' &&
        exported &&
        typeof exported.attachLoadingOverlay === 'function' &&
        !exported.__agyRhineWrapped
      ) {
        const origAttach = exported.attachLoadingOverlay;
        exported.__agyRhineWrapped = true;
        exported.attachLoadingOverlay = function (win, foregroundColor, backgroundColor) {
          try {
            const cfg = loadConfig();
            if (!shouldPlaySplashNow(cfg)) {
              return origAttach.apply(this, arguments);
            }
            const electron = require('electron');
            const isLight = typeof backgroundColor === 'string' && /^#[defDEF]/i.test(backgroundColor);
            const view = new electron.WebContentsView({
              webPreferences: { nodeIntegration: false, contextIsolation: true },
            });
            const html = buildRhineCurtainHtml(cfg, isLight);
            void view.webContents.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
            win.contentView.addChildView(view);

            const updateBounds = () => {
              if (win.isDestroyed?.() || view.webContents?.isDestroyed?.()) return;
              const [width, height] = win.getContentSize();
              view.setBounds({ x: 0, y: 0, width, height });
            };
            updateBounds();
            win.on('resize', updateBounds);

            let cleaned = false;
            let hardTimer = null;
            let fallbackTimer = null;
            const cleanup = () => {
              if (cleaned) return;
              cleaned = true;
              if (hardTimer) clearTimeout(hardTimer);
              if (fallbackTimer) clearTimeout(fallbackTimer);
              try { if (!win.isDestroyed?.()) win.contentView.removeChildView(view); } catch (_) {}
              try { if (!win.isDestroyed?.()) win.off?.('resize', updateBounds); } catch (_) {}
              try { if (!view.webContents?.isDestroyed?.()) view.webContents.close?.(); } catch (_) {}
            };

            // Resolve hub WebContents defensively
            const hubContents = win.webContents;
            if (hubContents) {
              pendingCurtains.set(hubContents, cleanup);
              hubContents.once('did-finish-load', () => {
                // Give renderer splash a short beat to mount; drop cleanly either way
                fallbackTimer = setTimeout(cleanup, 450);
              });
            }
            hardTimer = setTimeout(cleanup, 6000);
            win.once?.('closed', cleanup);
            return;
          } catch (err) {
            console.warn('[agy-rhine] Curtain fallback to stock loadingOverlay:', err.message);
            return origAttach.apply(this, arguments);
          }
        };
      }
    } catch (_) {}
    return exported;
  };
})();

/* ── Hub WebContents Injection ────────────────────────────────────────────── */
function isHubCandidateUrl(urlStr) {
  if (typeof urlStr !== 'string' || !urlStr) return false;
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  } catch (_) {
    return false;
  }
}

(function attachElectronHook() {
  try {
    const electron = require('electron');
    if (!electron || !electron.app) return;

    electron.app.on('web-contents-created', (_event, contents) => {
      try {
        if (!contents || typeof contents.getType !== 'function') return;
        const type = contents.getType();
        // Only target main Hub WebContents on defaultSession, never <webview>, devtools, or guest partitions
        if (type === 'webview' || type === 'remote' || type === 'backgroundPage') return;
        if (electron.session && contents.session !== electron.session.defaultSession) return;

        let cssKeys = [];
        let windowHooked = false;

        function attachTrayRestoreWatch() {
          if (windowHooked) return;
          try {
            const wins = [
              ...(typeof electron.BaseWindow?.getAllWindows === 'function' ? electron.BaseWindow.getAllWindows() : []),
              ...(typeof electron.BrowserWindow?.getAllWindows === 'function' ? electron.BrowserWindow.getAllWindows() : []),
            ];
            const owner = wins.find((w) => {
              if (!w || w.isDestroyed?.()) return false;
              if (w.webContents === contents) return true;
              const children = w.contentView?.children || [];
              return children.some((v) => v && v.webContents === contents);
            });
            if (!owner) return;
            windowHooked = true;
            let wasHidden = false;
            owner.on('hide', () => { wasHidden = true; });
            owner.on('minimize', () => { wasHidden = true; });
            const triggerRestore = () => {
              if (!wasHidden) return;
              wasHidden = false;
              if (contents.isDestroyed?.()) return;
              setTimeout(() => {
                if (contents.isDestroyed?.()) return;
                void contents.executeJavaScript('window.__AGY_RHINE_API__?.onTrayRestore?.()', true).catch(() => {});
              }, 80);
            };
            owner.on('show', triggerRestore);
            owner.on('restore', triggerRestore);
          } catch (_) {}
        }

        contents.on('console-message', (ev, _level, legacyMessage) => {
          const message = (ev && typeof ev.message === 'string') ? ev.message : legacyMessage;
          if (typeof message !== 'string') return;
          if (message === '__AGY_RHINE_READY__') {
            dropCurtainForContents(contents);
          } else if (message === '__AGY_RHINE_PLAYED__') {
            splashPlayedThisLaunch = true;
            markPlayedToday();
          } else if (message.startsWith('__AGY_RHINE_SAVE__')) {
            const payload = message.slice('__AGY_RHINE_SAVE__'.length);
            if (payload.length <= 32768) {
              try {
                const next = normalizeConfig(JSON.parse(payload));
                writeJsonAtomic(CONFIG_PATH, next);
              } catch (err) {
                console.warn('[agy-rhine] Ignoring invalid config save:', err.message);
              }
            }
          }
        });

        const injectIntoHub = async () => {
          try {
            if (contents.isDestroyed?.()) return;
            const url = contents.getURL?.() || '';
            if (!isHubCandidateUrl(url)) return;

            const cfg = loadConfig();
            const willSplash = shouldPlaySplashNow(cfg);

            // Clear old inserted CSS on reload so edits take effect cleanly
            for (const key of cssKeys) {
              try { await contents.removeInsertedCSS(key); } catch (_) {}
            }
            cssKeys = [];

            const cssBundle = [
              readSrcFile('theme.css'),
              readSrcFile('resume-fx.css'),
              readSrcFile('splash-access.css'),
              readSrcFile('splash-rhine.css'),
            ].join('\n\n');

            const key = await contents.insertCSS(cssBundle);
            if (key) cssKeys.push(key);

            const assets = loadAssets();
            let appVersion = '2.35';
            try { appVersion = electron.app.getVersion() || appVersion; } catch (_) {}

            const bootPayload = {
              config: cfg,
              assets: assets,
              appVersion: appVersion,
              shouldPlaySplash: willSplash,
              isPreview: false,
            };

            const scriptBundle = [
              'window.__AGY_RHINE_BOOT__ = ' + JSON.stringify(bootPayload) + ';',
              readSrcFile('defaults.js'),
              readSrcFile('splash-access.js'),
              readSrcFile('splash-rhine.js'),
              readSrcFile('renderer.js'),
            ].join('\n;\n');

            await contents.executeJavaScript(scriptBundle, true);
            attachTrayRestoreWatch();
          } catch (err) {
            console.warn('[agy-rhine] Injection failed (non-fatal):', err.message);
            dropCurtainForContents(contents);
          }
        };

        contents.on('dom-ready', () => {
          void injectIntoHub();
        });
      } catch (err) {
        console.warn('[agy-rhine] web-contents-created hook error:', err.message);
      }
    });

    console.log('[agy-rhine] Rhine Lab theme & splash hook active (root: ' + ROOT_DIR + ')');
  } catch (err) {
    console.warn('[agy-rhine] Failed to attach Electron hook:', err.message);
  }
})();
