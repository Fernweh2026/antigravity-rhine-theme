/**
 * Installer & post-update re-applier for agy-rhine-theme.
 *
 * Prepends ONE single guarded require() line to dist/main.js inside Antigravity's
 * resources/app.asar and maintains a clean backup (app.asar.orig).
 *
 * Usage:
 *   node scripts/install.mjs [--target <path/to/app.asar>] [--skip-running-check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readAsarFile, patchAsar } from './asar-tool.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const HOOK_PATH = path.join(PROJECT_ROOT, 'src', 'main-hook.js').replace(/\\/g, '/');
const MARKER_START = '/* agy-rhine-theme:start */';
const MARKER_END = '/* agy-rhine-theme:end */';
const HOOK_LINE = `${MARKER_START}try{require(${JSON.stringify(HOOK_PATH)})}catch(e){console.error("[agy-rhine]",e)}${MARKER_END}\n`;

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

export function stripHook(source) {
  const re = /\/\* agy-rhine-theme:start \*\/[\s\S]*?\/\* agy-rhine-theme:end \*\/\r?\n?/g;
  return source.replace(re, '');
}

export function installToAsar(asarPath, { skipRunningCheck = false } = {}) {
  if (!fs.existsSync(asarPath)) {
    throw new Error(`找不到 Antigravity 资源文件: ${asarPath}`);
  }
  if (!skipRunningCheck && isAntigravityRunning()) {
    throw new Error('检测到 Antigravity.exe 正在运行！请先完全退出 Antigravity（包括系统托盘右键退出）后再运行安装脚本。');
  }

  const pkgBuf = readAsarFile(asarPath, 'package.json');
  const pkg = pkgBuf ? JSON.parse(pkgBuf.toString('utf8')) : { version: 'unknown' };
  const mainBuf = readAsarFile(asarPath, 'dist/main.js');
  if (!mainBuf) {
    throw new Error('app.asar 中未找到 dist/main.js，结构可能已变更。');
  }

  const mainText = mainBuf.toString('utf8');
  const alreadyHooked = mainText.includes(MARKER_START);
  const backupPath = asarPath + '.orig';
  const backupMetaPath = asarPath + '.orig.json';

  // Keep a clean backup per Antigravity version:
  // If current app.asar is unhooked (fresh install OR just updated by NSIS!), refresh backup.
  if (!alreadyHooked) {
    fs.copyFileSync(asarPath, backupPath);
    fs.writeFileSync(backupMetaPath, JSON.stringify({
      version: pkg.version || 'unknown',
      backedUpAt: new Date().toISOString(),
    }, null, 2) + '\n', 'utf8');
  } else if (!fs.existsSync(backupPath)) {
    // Reconstruct clean original if backup was somehow removed
    const cleanMain = Buffer.from(stripHook(mainText), 'utf8');
    patchAsar(asarPath, backupPath, new Map([['dist/main.js', cleanMain]]));
  }

  const cleanSource = stripHook(mainText);
  const patchedMain = Buffer.from(HOOK_LINE + cleanSource, 'utf8');
  const tmpAsar = asarPath + '.rhine-tmp';

  patchAsar(asarPath, tmpAsar, new Map([['dist/main.js', patchedMain]]));

  // Verify patched archive before replacing
  const verifyMain = readAsarFile(tmpAsar, 'dist/main.js');
  if (!verifyMain || !verifyMain.toString('utf8').startsWith(MARKER_START)) {
    fs.rmSync(tmpAsar, { force: true });
    throw new Error('校验补丁后的 app.asar 失败，已中止，原文件未受影响。');
  }

  fs.renameSync(tmpAsar, asarPath);
  return { version: pkg.version || 'unknown', alreadyHooked, backupPath, hookPath: HOOK_PATH };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const res = installToAsar(opts.target, opts);
    console.log('==========================================================');
    console.log('  [agy-rhine-theme] 安装 / 挂载成功！');
    console.log('  Antigravity 版本 : ' + res.version);
    console.log('  目标文件         : ' + opts.target);
    console.log('  原版备份         : ' + res.backupPath);
    console.log('  外部主题入口     : ' + res.hookPath);
    console.log('  提示：后续修改配置或升级本主题无需重新安装，直接重启应用即可。');
    console.log('       Antigravity 官方版本更新后，再双击本脚本重新挂载即可。');
    console.log('==========================================================');
  } catch (err) {
    console.error('[agy-rhine-theme] 安装失败:', err.message);
    process.exit(1);
  }
}
