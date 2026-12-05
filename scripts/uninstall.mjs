import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LAUNCHER_EXE = path.join(ROOT, 'AntigravityRhineLauncher.exe');
const BACKUP_PATH = path.join(ROOT, 'shortcuts-backup.json');
const PATHS_JSON = path.join(ROOT, 'launcher.paths.json');
const PID_FILE = path.join(ROOT, 'watcher.pid');
const META_FILE = path.join(ROOT, 'watcher.meta.json');
const CLEANUP_SCRIPT = path.join(ROOT, 'tools', 'cleanup-dom.mjs');

function stopWatcherProcesses() {
  if (fs.existsSync(PID_FILE)) {
    try {
      const pid = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
      if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) {
        try { process.kill(pid); } catch {}
      }
    } catch {}
  }
  try {
    const watcherLower = path.join(ROOT, 'watcher.mjs').replace(/'/g, "''");
    execFileSync('powershell.exe', [
      '-NoProfile', '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*${watcherLower}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`,
    ], { stdio: 'ignore', windowsHide: true });
  } catch {}
  for (const f of [PID_FILE, META_FILE]) {
    try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
  }
}

function restoreShortcuts() {
  let agyExe = '';
  if (fs.existsSync(PATHS_JSON)) {
    try { agyExe = JSON.parse(fs.readFileSync(PATHS_JSON, 'utf8')).agyExe || ''; } catch {}
  }
  let backupLinks = [];
  if (fs.existsSync(BACKUP_PATH)) {
    try { backupLinks = JSON.parse(fs.readFileSync(BACKUP_PATH, 'utf8')).links || []; } catch {}
  }

  const payloadPath = path.join(os.tmpdir(), `agy-rhine-un-${process.pid}-${Date.now()}.json`);
  const tmpPs1 = path.join(os.tmpdir(), `agy-rhine-unps-${process.pid}-${Date.now()}.ps1`);
  try {
    fs.writeFileSync(payloadPath, '\uFEFF' + JSON.stringify({
      agyExe,
      backupLinks,
    }), 'utf8');

    const ps = `
$ErrorActionPreference = 'SilentlyContinue'
$data = Get-Content -LiteralPath '${payloadPath.replace(/'/g, "''")}' -Raw -Encoding UTF8 | ConvertFrom-Json
$wsh = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')
$startup = [Environment]::GetFolderPath('Startup')

$restored = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)

foreach ($item in $data.backupLinks) {
  if ($item.path -and $item.targetPath) {
    $sc = $wsh.CreateShortcut($item.path)
    $sc.TargetPath = $item.targetPath
    $sc.Arguments = if ($item.arguments) { $item.arguments } else { '' }
    if ($item.workingDirectory) { $sc.WorkingDirectory = $item.workingDirectory }
    if ($item.iconLocation) { $sc.IconLocation = $item.iconLocation }
    $sc.Save()
    [void]$restored.Add($item.path)
  }
}

$candidates = @()
$dLnk = Join-Path $desktop 'Antigravity.lnk'
if (Test-Path -LiteralPath $dLnk) { $candidates += $dLnk }
if (Test-Path -LiteralPath $programs) {
  Get-ChildItem -LiteralPath $programs -Filter 'Antigravity.lnk' -Recurse -Depth 2 -ErrorAction SilentlyContinue | ForEach-Object { $candidates += $_.FullName }
}
foreach ($p in ($candidates | Select-Object -Unique)) {
  if ($restored.Contains($p)) { continue }
  $sc = $wsh.CreateShortcut($p)
  if ($sc.TargetPath -like '*AntigravityRhineLauncher.exe' -and $data.agyExe) {
    $sc.TargetPath = $data.agyExe
    $sc.Arguments = ''
    $sc.WorkingDirectory = Split-Path -Parent $data.agyExe
    $sc.IconLocation = "$($data.agyExe),0"
    $sc.Save()
  }
}

$setLnk = Join-Path $desktop 'Rhine 动画设置.lnk'
if (Test-Path -LiteralPath $setLnk) { Remove-Item -LiteralPath $setLnk -Force }
$bootLnk = Join-Path $startup 'Rhine Splash.lnk'
if (Test-Path -LiteralPath $bootLnk) { Remove-Item -LiteralPath $bootLnk -Force }
`;
    fs.writeFileSync(tmpPs1, '\uFEFF' + ps, 'utf8');
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', tmpPs1], {
      stdio: 'pipe',
      windowsHide: true,
    });
  } finally {
    try { fs.unlinkSync(payloadPath); } catch {}
    try { fs.unlinkSync(tmpPs1); } catch {}
  }
}

export function uninstallNoAsar(opts = {}) {
  if (process.platform !== 'win32') {
    console.log('非 Windows 平台无需移除快捷方式，直接删除目录即可。');
    return;
  }

  console.log('=== Antigravity Rhine Splash (No-ASAR Edition) 卸载恢复 ===');
  console.log('[1/4] 正在停止后台看门狗进程...');
  stopWatcherProcesses();

  console.log('[2/4] 正在清理 Antigravity 已打开窗口内注入的设置页 DOM...');
  try {
    execFileSync(process.execPath, [CLEANUP_SCRIPT], { cwd: ROOT, stdio: 'inherit' });
  } catch {}

  console.log('[3/4] 正在还原桌面、开始菜单与开机自启快捷方式...');
  restoreShortcuts();

  console.log('[4/4] 正在清理本地安装产物...');
  for (const f of [BACKUP_PATH, PATHS_JSON, LAUNCHER_EXE]) {
    try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
  }
  if (opts.purgeConfig) {
    const cfg = path.join(ROOT, 'app', 'config.json');
    const defCfg = path.join(ROOT, 'app', 'config.default.json');
    try {
      if (fs.existsSync(defCfg)) fs.copyFileSync(defCfg, cfg);
    } catch {}
  }

  console.log('\n已卸载完成！快捷方式已恢复原版，app.asar 从未被改动。');
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isCli) {
  const args = new Set(process.argv.slice(2));
  try {
    uninstallNoAsar({ purgeConfig: args.has('--purge-config') });
  } catch (err) {
    console.error('\n[卸载失败]', err && err.message ? err.message : err);
    process.exit(1);
  }
}
