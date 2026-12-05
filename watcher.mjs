// Rhine 启动动画看门狗
// 常驻一个极轻的 Node 进程（只轮询 tasklist）；检测到 Antigravity「从没开→刚打开」时，
// 才临时拉起 Electron 播放动画，播完 Electron 自行退出，并把设置面板注入 Antigravity。
import { execFile, spawn } from 'node:child_process';
import { createInjector } from './tools/injector.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = __dirname;
const ELECTRON = path.join(APP_DIR, 'node_modules', 'electron', 'dist', 'electron.exe');
const LOG_FILE = path.join(APP_DIR, 'watch.log');
const PID_FILE = path.join(APP_DIR, 'watcher.pid');
const META_FILE = path.join(APP_DIR, 'watcher.meta.json');
const POLL_MS = Number(process.env.RHINE_WATCH_POLL || 3000);
const NO_PLAY = process.env.RHINE_WATCH_NO_PLAY === '1';
const PLAY_NOW = process.argv.includes('--play-now');
const FROM_EXEBOX = process.argv.includes('--from-exebox');

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function claimSingleWatcherLock() {
  const replaceOld = process.argv.includes('--replace');
  try {
    if (fs.existsSync(PID_FILE)) {
      const oldPid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
      if (isPidAlive(oldPid)) {
        if (replaceOld) {
          try { process.kill(oldPid); } catch {}
          const deadline = Date.now() + 1500;
          while (isPidAlive(oldPid) && Date.now() < deadline) {
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
          }
        } else {
          log('已有看门狗在运行 pid=' + oldPid + '，当前实例退出');
          process.exit(0);
        }
      }
    }
    fs.writeFileSync(PID_FILE, String(process.pid), 'utf8');
    fs.writeFileSync(META_FILE, JSON.stringify({
      pid: process.pid,
      origin: FROM_EXEBOX ? 'exebox' : 'desktop',
      startedAt: new Date().toISOString(),
    }), 'utf8');
  } catch {}
}

function cleanupLock() {
  try {
    if (fs.existsSync(PID_FILE) && Number(fs.readFileSync(PID_FILE, 'utf8').trim()) === process.pid) {
      fs.unlinkSync(PID_FILE);
      if (fs.existsSync(META_FILE)) fs.unlinkSync(META_FILE);
    }
  } catch {}
}

process.on('exit', cleanupLock);
process.on('SIGINT', () => { cleanupLock(); process.exit(0); });
process.on('SIGTERM', () => { cleanupLock(); process.exit(0); });

// 设置页注入器：把 Rhine 面板嵌进 Antigravity 的「设置」里
const injector = createInjector({
  appDir: path.join(APP_DIR, 'app'),
  configPath: path.join(APP_DIR, 'app', 'config.json'),
  defaultConfigPath: path.join(APP_DIR, 'app', 'config.default.json'),
  onPreview: () => play('preview'),
  log: (m) => log('[injector] ' + m),
});

let wasRunning = null; // null = 尚未初始采样
let playing = false;

function log(msg) {
  const line = new Date().toISOString() + ' ' + msg;
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 1024 * 512) {
      fs.renameSync(LOG_FILE, LOG_FILE + '.old');
    }
    fs.appendFileSync(LOG_FILE, line + '\n');
  } catch {}
  console.log(line);
}

function listPids() {
  return new Promise((resolve) => {
    execFile('tasklist', ['/FI', 'IMAGENAME eq Antigravity.exe', '/FO', 'CSV', '/NH'], {
      windowsHide: true,
      timeout: 6000,
    }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      const out = [];
      for (const line of String(stdout).split(/\r?\n/)) {
        const m = line.match(/^"Antigravity\.exe","(\d+)"/i);
        if (m) out.push(m[1]);
      }
      resolve(out);
    });
  });
}

function play(reason = 'launch') {
  if (playing) return Promise.resolve();
  playing = true;
  return new Promise((resolve) => {
    const env = { ...process.env, RHINE_SPLASH_DEBUG: '1' };
    delete env.ELECTRON_RUN_AS_NODE; // 否则 Electron 会退化成纯 Node
    delete env.RHINE_SPLASH_TEST;
    delete env.RHINE_SPLASH_NO_PLAY;
    log('拉起 Electron 播放动画 (' + reason + ')');
    let logFd = null;
    try { logFd = fs.openSync(path.join(APP_DIR, 'splash.log'), 'a'); } catch {}
    const child = spawn(ELECTRON, [APP_DIR], {
      env,
      stdio: logFd === null ? 'ignore' : ['ignore', logFd, logFd],
      windowsHide: true,
    });
    const finish = (msg) => {
      if (logFd !== null) { try { fs.closeSync(logFd); } catch {} logFd = null; }
      playing = false;
      log(msg);
      resolve();
    };
    child.on('exit', (code) => finish('Electron 退出 code=' + code));
    child.on('error', (e) => finish('Electron 启动失败: ' + e.message));
  });
}

async function tick() {
  if (playing) return;
  const current = await listPids();
  const running = current.length > 0;

  // 首次采样：只记录基线，不播。
  // 避免「看门狗重启时 Antigravity 已经在跑」立刻弹动画盖住正在用的窗口。
  if (wasRunning === null) {
    wasRunning = running;
    log('初始状态: Antigravity ' + (running ? '已在运行，等待下次启动' : '未运行，等待启动') + '（进程数 ' + current.length + '）');
    if (running) await injector.ensure();
    return;
  }

  if (running && !wasRunning) {
    wasRunning = true;
    if (NO_PLAY) {
      log('检测到 Antigravity 启动（NO_PLAY，跳过播放）');
      await injector.ensure();
      return;
    }
    log('检测到 Antigravity 启动，进程数 ' + current.length);
    await play('launch');
    await injector.ensure();
    return;
  }
  if (!running) wasRunning = false;
}

claimSingleWatcherLock();
log('看门狗启动 pid=' + process.pid + ' 轮询=' + POLL_MS + 'ms' + (FROM_EXEBOX ? ' [exebox]' : ' [desktop]') + (PLAY_NOW ? ' [play-now]' : ''));
if (PLAY_NOW && !NO_PLAY) {
  wasRunning = true;
  await play('launch-now');
  await injector.ensure();
} else {
  await tick();
}
setInterval(tick, POLL_MS);
