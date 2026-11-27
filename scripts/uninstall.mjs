/**
 * Clean uninstaller for agy-rhine-theme.
 * Restores resources/app.asar from app.asar.orig (or strips the 1-line hook).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readAsarFile, patchAsar } from './asar-tool.mjs';
import { stripHook } from './install.mjs';

function defaultAsarPath() {
  const localApp = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
  return path.join(localApp, 'Programs', 'antigravity', 'resources', 'app.asar');
}

function parseArgs(argv) {
  let target = defaultAsarPath();
  let skipRunningCheck = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--target' && argv[i + 1]) {
      target = path.resolve(argv[++i]);
      skipRunningCheck = true;
    } else if (argv[i] === '--skip-running-check') {
      skipRunningCheck = true;
    }
  }
  return { target, skipRunningCheck };
}

function isAntigravityRunning() {
  if (process.platform !== 'win32') return false;
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq Antigravity.exe" /NH', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return /Antigravity\.exe/i.test(out);
  } catch {
    return false;
  }
}

export function uninstallFromAsar(asarPath, { skipRunningCheck = false } = {}) {
  if (!fs.existsSync(asarPath)) {
    throw new Error(`找不到 Antigravity 资源文件: ${asarPath}`);
  }
  if (!skipRunningCheck && isAntigravityRunning()) {
    throw new Error('检测到 Antigravity.exe 正在运行！请先完全退出 Antigravity（包括系统托盘右键退出）后再卸载。');
  }

  const backupPath = asarPath + '.orig';
  const backupMetaPath = asarPath + '.orig.json';

  if (fs.existsSync(backupPath)) {
    // Check if backup version matches current app.asar version before restoring
    const curPkg = JSON.parse((readAsarFile(asarPath, 'package.json') || Buffer.from('{}')).toString('utf8'));
    const bakPkg = JSON.parse((readAsarFile(backupPath, 'package.json') || Buffer.from('{}')).toString('utf8'));
    if (!curPkg.version || !bakPkg.version || curPkg.version === bakPkg.version) {
      fs.copyFileSync(backupPath, asarPath);
      fs.rmSync(backupPath, { force: true });
      fs.rmSync(backupMetaPath, { force: true });
      return { method: 'restored-backup', version: curPkg.version || 'unknown' };
    }
  }

  // Fallback: strip the 1-line hook cleanly
  const mainBuf = readAsarFile(asarPath, 'dist/main.js');
  if (!mainBuf) throw new Error('app.asar 中未找到 dist/main.js');
  const origText = mainBuf.toString('utf8');
  const cleaned = stripHook(origText);
  if (cleaned === origText) {
    return { method: 'already-clean', version: 'unknown' };
  }
  const tmp = asarPath + '.rhine-tmp';
  patchAsar(asarPath, tmp, new Map([['dist/main.js', Buffer.from(cleaned, 'utf8')]]));
  fs.renameSync(tmp, asarPath);
  fs.rmSync(backupPath, { force: true });
  fs.rmSync(backupMetaPath, { force: true });
  return { method: 'stripped-hook', version: 'unknown' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const res = uninstallFromAsar(opts.target, opts);
    console.log('==========================================================');
    console.log('  [agy-rhine-theme] 已恢复原版 Antigravity！');
    console.log('  恢复方式 : ' + res.method);
    console.log('  目标文件 : ' + opts.target);
    console.log('==========================================================');
  } catch (err) {
    console.error('[agy-rhine-theme] 卸载失败:', err.message);
    process.exit(1);
  }
}
