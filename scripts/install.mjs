import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LAUNCHER_CS = path.join(ROOT, 'AntigravityRhineLauncher.cs');
const LAUNCHER_EXE = path.join(ROOT, 'AntigravityRhineLauncher.exe');
const BACKUP_PATH = path.join(ROOT, 'shortcuts-backup.json');
const PATHS_JSON = path.join(ROOT, 'launcher.paths.json');
const VBS_PATH = path.join(ROOT, 'start-rhine-splash.vbs');
const ELECTRON_EXE = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');

function findCscExe() {
  const winDir = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(winDir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(winDir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function runPowerShellScript(scriptText) {
  const tmpPs1 = path.join(os.tmpdir(), `agy-rhine-ps-${process.pid}-${Date.now()}.ps1`);
  try {
    // Write UTF-8 with BOM so Windows PowerShell 5.1 parses Chinese paths cleanly
    fs.writeFileSync(tmpPs1, '\uFEFF' + scriptText, 'utf8');
    return execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } finally {
    try { fs.unlinkSync(tmpPs1); } catch {}
  }
}

function inspectAndPatchShortcuts(mode, payload) {
  const payloadPath = path.join(os.tmpdir(), `agy-rhine-sc-${process.pid}-${Date.now()}.json`);
  try {
    fs.writeFileSync(payloadPath, '\uFEFF' + JSON.stringify(payload), 'utf8');
    const ps = `
$ErrorActionPreference = 'Stop'
$data = Get-Content -LiteralPath '${payloadPath.replace(/'/g, "''")}' -Raw -Encoding UTF8 | ConvertFrom-Json
$wsh = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
$startup = [Environment]::GetFolderPath('Startup')

function Find-AgyLinks {
  $list = @()
  $dLnk = Join-Path $desktop 'Antigravity.lnk'
  if (Test-Path -LiteralPath $dLnk) { $list += $dLnk }
  if (Test-Path -LiteralPath $programs) {
    $found = Get-ChildItem -LiteralPath $programs -Filter 'Antigravity.lnk' -Recurse -Depth 2 -ErrorAction SilentlyContinue
    foreach ($f in $found) { $list += $f.FullName }
  }
  return ($list | Select-Object -Unique)
}

if ($data.mode -eq 'scan') {
  $links = @()
  foreach ($p in (Find-AgyLinks)) {
    try {
      $sc = $wsh.CreateShortcut($p)
      $links += [pscustomobject]@{
        path = $p
        targetPath = $sc.TargetPath
        arguments = $sc.Arguments
        workingDirectory = $sc.WorkingDirectory
        iconLocation = $sc.IconLocation
      }
    } catch {}
  }
  [pscustomobject]@{
    desktop = $desktop
    programs = $programs
    startup = $startup
    links = $links
  } | ConvertTo-Json -Depth 5
  exit 0
}

if ($data.mode -eq 'apply') {
  foreach ($item in $data.updateLinks) {
    $dir = Split-Path -Parent $item.path
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $sc = $wsh.CreateShortcut($item.path)
    $sc.TargetPath = $data.launcherExe
    $sc.Arguments = ''
    $sc.WorkingDirectory = $data.rootDir
    if ($data.iconLocation) { $sc.IconLocation = $data.iconLocation }
    $sc.Save()
  }
  if ($data.createSettingsLnk) {
    $scSet = $wsh.CreateShortcut((Join-Path $desktop 'Rhine 动画设置.lnk'))
    $scSet.TargetPath = $data.launcherExe
    $scSet.Arguments = '--settings'
    $scSet.WorkingDirectory = $data.rootDir
    if ($data.iconLocation) { $scSet.IconLocation = $data.iconLocation }
    $scSet.Save()
  }
  if ($data.createStartupLnk) {
    if (-not (Test-Path -LiteralPath $startup)) { New-Item -ItemType Directory -Force -Path $startup | Out-Null }
    $scBoot = $wsh.CreateShortcut((Join-Path $startup 'Rhine Splash.lnk'))
    $scBoot.TargetPath = (Join-Path $env:SystemRoot 'System32\\wscript.exe')
    $scBoot.Arguments = '"' + $data.vbsPath + '"'
    $scBoot.WorkingDirectory = $data.rootDir
    if ($data.iconLocation) { $scBoot.IconLocation = $data.iconLocation }
    $scBoot.Save()
  }
  Write-Output 'ok'
}
`;
    return runPowerShellScript(ps).trim();
  } finally {
    try { fs.unlinkSync(payloadPath); } catch {}
  }
}

function findAntigravityExe(scannedLinks) {
  const candidates = [];
  if (process.env.ANTIGRAVITY_EXE) candidates.push(process.env.ANTIGRAVITY_EXE);

  if (fs.existsSync(BACKUP_PATH)) {
    try {
      const b = JSON.parse(fs.readFileSync(BACKUP_PATH, 'utf8'));
      for (const item of b.links || []) {
        if (item.targetPath && /antigravity\.exe$/i.test(item.targetPath)) candidates.push(item.targetPath);
      }
    } catch {}
  }

  for (const l of scannedLinks || []) {
    if (l.targetPath && /antigravity\.exe$/i.test(l.targetPath)) candidates.push(l.targetPath);
  }

  const localApp = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pfx86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  candidates.push(
    path.join(localApp, 'Programs', 'antigravity', 'Antigravity.exe'),
    path.join(localApp, 'Programs', 'Antigravity', 'Antigravity.exe'),
    path.join(localApp, 'Antigravity', 'Antigravity.exe'),
    path.join(pf, 'Antigravity', 'Antigravity.exe'),
    path.join(pfx86, 'Antigravity', 'Antigravity.exe'),
  );

  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

export function installNoAsar(opts = {}) {
  if (process.platform !== 'win32') {
    throw new Error('免注入桌面启动器与快捷方式安装仅支持 Windows 10/11（非 Windows 平台请使用 npm run preview 预览）。');
  }
  const major = Number(String(process.versions.node).split('.')[0]);
  if (!Number.isFinite(major) || major < 20) {
    throw new Error(`需要 Node.js >= 20，当前版本为 ${process.versions.node}`);
  }

  console.log('=== Antigravity Rhine Splash (No-ASAR Edition) 安装 ===');

  if (!fs.existsSync(ELECTRON_EXE) && !opts.skipNpm) {
    console.log('[1/4] 正在安装 Electron 依赖 (npm install)...');
    const env = Object.assign({}, process.env);
    delete env.ELECTRON_RUN_AS_NODE;
    try {
      execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm install --no-audit --no-fund'], {
        cwd: ROOT,
        env,
        stdio: 'inherit',
      });
    } catch {
      console.log('\n[提示] 默认源安装 Electron 失败，正在尝试使用 npmmirror 镜像重试...');
      const mirrorEnv = Object.assign({}, env, {
        ELECTRON_MIRROR: env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
      });
      execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm install --no-audit --no-fund'], {
        cwd: ROOT,
        env: mirrorEnv,
        stdio: 'inherit',
      });
    }
  } else {
    console.log('[1/4] Electron 运行时已就绪，跳过 npm install。');
  }

  console.log('[2/4] 正在使用系统 .NET csc.exe 编译 AntigravityRhineLauncher.exe...');
  const csc = findCscExe();
  if (!csc) {
    throw new Error('未找到 Windows .NET Framework csc.exe，无法编译 AntigravityRhineLauncher.cs');
  }
  execFileSync(csc, ['/nologo', '/target:winexe', '/optimize+', `/out:${LAUNCHER_EXE}`, LAUNCHER_CS], {
    cwd: ROOT,
    stdio: 'pipe',
  });
  if (!fs.existsSync(LAUNCHER_EXE)) {
    throw new Error('AntigravityRhineLauncher.exe 编译失败');
  }

  console.log('[3/4] 正在探测 Antigravity 路径与桌面/开始菜单快捷方式...');
  const scanRaw = inspectAndPatchShortcuts('scan', { mode: 'scan' });
  const scan = JSON.parse(scanRaw || '{}');
  const agyExe = findAntigravityExe(scan.links);
  if (!agyExe) {
    throw new Error('未找到 Antigravity.exe，请先安装 Antigravity Desktop 或通过环境变量 ANTIGRAVITY_EXE 指定路径。');
  }

  fs.writeFileSync(PATHS_JSON, JSON.stringify({
    agyExe,
    nodeExe: process.execPath,
    installedAt: new Date().toISOString(),
  }, null, 2) + '\n', 'utf8');

  // Preserve original non-launcher shortcuts in shortcuts-backup.json
  let backup = { createdAt: new Date().toISOString(), links: [] };
  if (fs.existsSync(BACKUP_PATH)) {
    try { backup = JSON.parse(fs.readFileSync(BACKUP_PATH, 'utf8')); } catch {}
  }
  const byPath = new Map((backup.links || []).map((x) => [x.path.toLowerCase(), x]));
  for (const link of scan.links || []) {
    if (link.targetPath && /AntigravityRhineLauncher\.exe$/i.test(link.targetPath)) continue;
    if (!byPath.has(link.path.toLowerCase())) {
      byPath.set(link.path.toLowerCase(), link);
    }
  }
  backup.links = Array.from(byPath.values());
  fs.writeFileSync(BACKUP_PATH, JSON.stringify(backup, null, 2) + '\n', 'utf8');

  const updateLinks = (scan.links && scan.links.length > 0)
    ? scan.links.map((x) => ({ path: x.path }))
    : [{ path: path.join(scan.desktop, 'Antigravity.lnk') }];

  inspectAndPatchShortcuts('apply', {
    mode: 'apply',
    launcherExe: LAUNCHER_EXE,
    rootDir: ROOT,
    vbsPath: VBS_PATH,
    iconLocation: `${agyExe},0`,
    updateLinks,
    createSettingsLnk: !opts.noSettingsShortcut,
    createStartupLnk: !opts.noStartup,
  });

  console.log('[4/4] 正在自检启动器配置...');
  const checkOut = execFileSync(LAUNCHER_EXE, ['--check'], { encoding: 'utf8', windowsHide: true });
  process.stdout.write(checkOut);

  if (!opts.noWatch) {
    try {
      const watchEnv = Object.assign({}, process.env);
      delete watchEnv.ELECTRON_RUN_AS_NODE;
      const child = spawn(process.execPath, [path.join(ROOT, 'watcher.mjs'), '--replace'], {
        cwd: ROOT,
        env: watchEnv,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      console.log('后台看门狗与 CDP 设置面板服务已启动。');
    } catch (e) {
      console.warn('后台看门狗启动失败（下次启动 Antigravity 时会自动拉起）:', e.message);
    }
  }

  console.log('\n安装完成！（app.asar 未作任何修改，可与 AntigravityContextMeter 等插件完全共存）');
  console.log('提示：若平时使用 Winstep Nexus 等第三方 Dock 启动，请重新将桌面 Antigravity 快捷方式拖入 Dock 替换。');
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  const args = new Set(process.argv.slice(2));
  try {
    installNoAsar({
      noStartup: args.has('--no-startup'),
      noWatch: args.has('--no-watch'),
      noSettingsShortcut: args.has('--no-settings-shortcut'),
      skipNpm: args.has('--skip-npm'),
    });
  } catch (err) {
    console.error('\n[安装失败]', err && err.message ? err.message : err);
    process.exit(1);
  }
}
