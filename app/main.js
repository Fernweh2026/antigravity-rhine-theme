// Rhine splash host for Antigravity.
// Notes:
//  1) Runs an internal static server because fetch() of audio files is blocked under file://.
//  2) Uses an opaque window with the Rhine paper color, so the starting Antigravity UI
//     never shows through the splash (the original code fades the root to transparent).
//  3) Two modes:
//       default   -> watch Antigravity, play once when it starts
//       --settings -> open the settings panel
// ASCII-only comments on purpose: earlier edits via PowerShell mangled UTF-8 text.
const { app, BrowserWindow, screen, ipcMain, nativeTheme } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const APP_DIR = __dirname;
const CONFIG_PATH = path.join(APP_DIR, 'config.json');
const DEFAULT_CONFIG_PATH = path.join(APP_DIR, 'config.default.json');
const SETTINGS_MODE = process.argv.includes('--settings');
const SPLASH_NOW = process.argv.includes('--splash-now');
const DEBUG = process.env.RHINE_SPLASH_DEBUG === '1';
const TEST_CAPTURE = process.env.RHINE_SPLASH_TEST === '1';
const POLL_MS = Number(process.env.RHINE_SPLASH_POLL || 3000);
const NO_PLAY = process.env.RHINE_SPLASH_NO_PLAY === '1';
const IDLE_TIMEOUT_MS = Number(process.env.RHINE_SPLASH_IDLE_TIMEOUT || 1000 * 60 * 60 * 8);
// 原版两套底色：浅色 #e5e3df，深色 #0b0b0c。
// 之前写死浅色，深色模式下窗口底会偏亮，这里改为按配置/系统主题取值。
const PAPER_LIGHT = '#e5e3df';
const PAPER_DARK = '#0b0b0c';
function splashPaper() {
  const cfg = readConfig();
  const t = cfg.splashTheme || 'auto';
  const dark = t === 'dark' || (t === 'auto' && nativeTheme.shouldUseDarkColors);
  return dark ? PAPER_DARK : PAPER_LIGHT;
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

let httpPort = null;
let win = null;
let settingsWin = null;
let playing = false;
let wasRunning = null;
let lastActivity = Date.now();

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let urlPath;
      try { urlPath = decodeURIComponent((req.url || '/').split('?')[0]); } catch { urlPath = '/'; }
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^[/\\]+/, '');
      const full = path.resolve(APP_DIR, rel);
      if (!full.startsWith(APP_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(full).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      httpPort = server.address().port;
      resolve(httpPort);
    });
  });
}

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    try { return JSON.parse(fs.readFileSync(DEFAULT_CONFIG_PATH, 'utf8')); } catch { return {}; }
  }
}

function writeConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
}

function listAntigravityPids() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/FO', 'CSV', '/NH'], {
      windowsHide: true,
      timeout: 6000,
    }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const pids = [];
      for (const line of String(stdout).split(/\r?\n/)) {
        const m = line.match(/^"Antigravity\.exe","(\d+)"/i);
        if (m) pids.push(m[1]);
      }
      resolve(pids);
    });
  });
}

function createSplashWindow() {
  const display = screen.getPrimaryDisplay();
  const b = display.bounds;

  const opts = {
    frame: false,
    transparent: false,
    backgroundColor: splashPaper(),
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    fullscreenable: false,
    focusable: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  };

  if (TEST_CAPTURE) {
    Object.assign(opts, { x: 80, y: 80, width: 1280, height: 800, movable: true, alwaysOnTop: false });
  } else {
    Object.assign(opts, { x: b.x, y: b.y, width: b.width, height: b.height, movable: false });
  }

  const w = new BrowserWindow(opts);
  if (!TEST_CAPTURE) w.setAlwaysOnTop(true, 'screen-saver');
  w.setMenuBarVisibility(false);
  w.webContents.on('console-message', (_e, level, message) => {
    console.log('[renderer] ' + message);
  });
  return w;
}

function createSettingsWindow() {
  const wa = screen.getPrimaryDisplay().workAreaSize;
  const w = Math.max(860, Math.min(1080, wa.width - 60));
  const h = Math.max(560, Math.min(760, wa.height - 100));
  settingsWin = new BrowserWindow({
    width: w,
    height: h,
    minWidth: 880,
    minHeight: 600,
    backgroundColor: '#16161a',
    show: false,
    title: 'Rhine Splash Settings',
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  settingsWin.setMenuBarVisibility(false);
  settingsWin.webContents.on('console-message', (_e, level, message) => {
    console.log('[settings] ' + message);
  });
  settingsWin.loadURL(`http://127.0.0.1:${httpPort}/settings.html`);
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => {
    settingsWin = null;
    if (SETTINGS_MODE) app.quit();
  });
}

async function triggerBegin(w) {
  for (let i = 0; i < 60; i++) {
    let ok = false;
    try {
      ok = await w.webContents.executeJavaScript('typeof window.__rhineBegin === "function"');
    } catch {}
    if (ok) {
      try {
        await w.webContents.executeJavaScript('window.__rhineBegin()');
        return true;
      } catch (e) {
        console.error('[rhine-splash] trigger failed: ' + e.message);
        return false;
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  console.error('[rhine-splash] __rhineBegin not ready');
  return false;
}

function waitSplashEnd(w) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let goneStreak = 0;
    const iv = setInterval(async () => {
      if (!w || w.isDestroyed()) { clearInterval(iv); resolve(); return; }
      let alive = true;
      try {
        alive = await w.webContents.executeJavaScript("!!document.querySelector('.dsu-root')");
      } catch {
        clearInterval(iv); resolve(); return;
      }
      if (alive) goneStreak = 0; else goneStreak++;
      if (goneStreak >= 2) { clearInterval(iv); resolve(); return; }
      if (Date.now() - t0 > 150000) { clearInterval(iv); resolve(); }
    }, 400);
  });
}

async function playOnce() {
  if (playing) return;
  const cfg = readConfig();
  if (cfg.splashEnabled === false) {
    console.log('[rhine-splash] splash disabled in config, skip');
    return;
  }
  playing = true;
  lastActivity = Date.now();
  try {
    win = createSplashWindow();
    await win.loadURL(`http://127.0.0.1:${httpPort}/index.html`);
    win.show();
      // Antigravity 启动瞬间会抢前台：多段抬升，确保浮层始终在最上层
      try { win.moveTop(); } catch {}
      for (const d of [250, 800, 1600, 3000]) {
        setTimeout(() => {
          try {
            if (win && !win.isDestroyed()) { win.setAlwaysOnTop(true, 'screen-saver'); win.moveTop(); }
          } catch {}
        }, d);
      }
    const ok = await triggerBegin(win);
    if (ok) await waitSplashEnd(win);
  } catch (e) {
    console.error('[rhine-splash] play error: ' + (e && e.message));
  } finally {
    if (win && !win.isDestroyed()) {
      try { win.destroy(); } catch {}
    }
    win = null;
    playing = false;
    lastActivity = Date.now();
    if (TEST_CAPTURE) app.quit();
  }
}

function registerIpc() {
  ipcMain.handle('config:load', () => readConfig());
  // Read DSH's own splash config so the panel can mirror/import its values.
  ipcMain.handle('config:load-dsh', () => {
    const p = path.join(process.env.USERPROFILE || '', '.dsh', 'dsh-startup.json');
    try {
      return { ok: true, path: p, config: JSON.parse(fs.readFileSync(p, 'utf8')) };
    } catch (e) {
      return { ok: false, path: p, error: String(e && e.message) };
    }
  });
  ipcMain.handle('config:save', (_e, cfg) => {
    writeConfig(cfg);
    return readConfig();
  });
  ipcMain.handle('config:reset', () => {
    try { fs.copyFileSync(DEFAULT_CONFIG_PATH, CONFIG_PATH); } catch (e) {
      return { error: String(e && e.message) };
    }
    return readConfig();
  });
  ipcMain.handle('config:preview', async () => {
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.hide();
    await playOnce();
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.show();
      settingsWin.focus();
    }
    return true;
  });
  ipcMain.handle('app:close-settings', () => {
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.close();
    return true;
  });
}

async function pollLoop() {
  if (playing) return;
  if (NO_PLAY) {
    if (Date.now() - lastActivity > IDLE_TIMEOUT_MS) app.quit();
    return;
  }
  const pids = await listAntigravityPids();
  const running = pids.length > 0;

  // First sample only records a baseline, so restarting the watcher while
  // Antigravity is already open does not pop a splash over the live window.
  if (wasRunning === null) {
    wasRunning = running;
    console.log('[rhine-splash] baseline: Antigravity ' + (running ? 'already running' : 'not running'));
    return;
  }

  if (running && !wasRunning) {
    wasRunning = true;
    console.log('[rhine-splash] Antigravity started, playing splash');
    await playOnce();
    return;
  }
  if (!running) wasRunning = false;

  if (Date.now() - lastActivity > IDLE_TIMEOUT_MS) {
    console.log('[rhine-splash] idle timeout, exit');
    app.quit();
  }
}

async function boot() {
  await startServer();
  registerIpc();

  if (SETTINGS_MODE) {
    createSettingsWindow();
    return;
  }

  if (TEST_CAPTURE || DEBUG || SPLASH_NOW) {
    await playOnce();
    if (DEBUG || SPLASH_NOW) app.quit();
    return;
  }

  console.log('[rhine-splash] watcher ready, poll=' + POLL_MS + 'ms');
  await pollLoop();
  setInterval(pollLoop, POLL_MS);
}

app.whenReady().then(boot).catch((e) => {
  console.error('[rhine-splash] boot failed: ' + (e && e.stack || e));
  app.quit();
});

app.on('window-all-closed', () => {
  // Keep running in watch mode; settings/splash-now/debug modes quit via their handlers.
  if (SETTINGS_MODE || SPLASH_NOW || DEBUG || TEST_CAPTURE) app.quit();
});
