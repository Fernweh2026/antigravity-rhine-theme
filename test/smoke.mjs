import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== antigravity-rhine-splash (no-asar-splash) smoke tests ===');

// 1. Syntax check all JS/MJS files
const jsFiles = [
  'watcher.mjs',
  'app/main.js',
  'app/preload.js',
  'app/src/defaults.js',
  'app/src/renderer.js',
  'app/src/splash-access.js',
  'app/src/splash-rhine.js',
  'tools/injector.mjs',
  'tools/cleanup-dom.mjs',
  'tools/health.mjs',
  'scripts/install.mjs',
  'scripts/uninstall.mjs',
];
for (const rel of jsFiles) {
  check(`syntax check ${rel}`, () => {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  });
}

// 2. Config defaults & normalization
check('app/config.json and app/config.default.json are clean and normalize properly', () => {
  const { normalizeConfig, resolveAccentColors } = require(path.join(ROOT, 'app', 'src', 'defaults.js'));
  for (const cfgFile of ['config.json', 'config.default.json']) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', cfgFile), 'utf8'));
    const norm = normalizeConfig(raw);
    assert.equal(norm.identity, 'RHINE LAB');
    assert.equal(norm.identityId, '0001');
    assert.equal(norm.accessLevel, '3');
    assert.equal(norm.splashStyle, 'access');
    assert.equal(norm.splashTheme, 'auto');
    assert.equal(norm.uiTheme, false);
    assert.equal(norm.showBadge, false);
    assert.equal(norm.accent, 'rhine');
    const acc = resolveAccentColors(norm);
    assert.equal(acc.light, '#e46f24');
    assert.equal(acc.dark, '#f0893e');
  }

  const bad = normalizeConfig({ splashStyle: 'invalid', speed: 999, accentColor: 'not-a-color' });
  assert.equal(bad.splashStyle, 'access');
  assert.equal(bad.speed, 3);
  assert.equal(bad.accentColor, '#e46f24');
});

// 3. Assets presence & non-empty
check('all audio and image assets exist under app/assets', () => {
  for (const f of ['line-1.mp3', 'line-2.mp3', 'line-3.mp3', 'line-4.mp3', 'line-5.mp3', 'line-6.mp3', 'sfx-tick.mp3', 'sfx-ticks-run.mp3']) {
    const p = path.join(ROOT, 'app', 'assets', 'audio', f);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 1000, `missing or small audio ${f}`);
  }
  for (const f of ['bars-light.jpg', 'bars-dark.jpg', 'specimen.jpg']) {
    const p = path.join(ROOT, 'app', 'assets', 'images', f);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 10000, `missing or small image ${f}`);
  }
});

// 4. CSS selectors check
check('CSS stylesheets exist and contain expected selectors', () => {
  const accessCss = fs.readFileSync(path.join(ROOT, 'app', 'src', 'splash-access.css'), 'utf8');
  assert.ok(accessCss.includes('#agy-startup-root'));
  assert.ok(!accessCss.includes('#dsh-startup-root'));
  const rhineCss = fs.readFileSync(path.join(ROOT, 'app', 'src', 'splash-rhine.css'), 'utf8');
  assert.ok(rhineCss.includes('#rhine-splash'));
});

// 5. No-ASAR guarantee & personal path/data sanitization check
check('no hardcoded personal paths or ASAR patching code present', () => {
  const forbidden = [/C:\\Users\\xm200/i, /D:\\AIBootAnimations/i, /\bFernweh\b/i, /\b1096\b/, /app\.asar\.orig/];
  const scanFiles = [
    ...jsFiles,
    'AntigravityRhineLauncher.cs',
    'start-rhine-splash.vbs',
    'app/config.json',
    'app/config.default.json',
    'app/index.html',
    'app/settings.html',
    '安装免注入启动动画.cmd',
    '卸载并恢复原版.cmd',
    '打开效果预览.cmd',
    '打开设置面板.cmd',
  ];
  for (const rel of scanFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const re of forbidden) {
      assert.ok(!re.test(txt), `forbidden pattern ${re} matched in ${rel}`);
    }
  }
});

// 6. Real Windows C# build test in isolated temp directory (when csc.exe is available)
if (process.platform === 'win32') {
  const winDir = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows';
  const csc = [
    path.join(winDir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(winDir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ].find((p) => fs.existsSync(p));
  if (csc) {
    check('AntigravityRhineLauncher.cs compiles cleanly via system csc.exe and runs --check', () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rhine-launcher-smoke-'));
      const tmpExe = path.join(tmpDir, 'AntigravityRhineLauncher.exe');
      try {
        execFileSync(csc, ['/nologo', '/target:winexe', '/optimize+', `/out:${tmpExe}`, path.join(ROOT, 'AntigravityRhineLauncher.cs')], {
          stdio: 'pipe',
        });
        assert.ok(fs.existsSync(tmpExe) && fs.statSync(tmpExe).size > 2048);
        try {
          execFileSync(tmpExe, ['--check'], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
        } catch (err) {
          // Without node_modules in smoke temp dir, --check exits 1 cleanly after printing diagnostics
          const out = String(err && err.stdout || '');
          assert.ok(out.includes('rhine_dir='), `expected diagnostic output, got: ${out}`);
        }
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  }
}

console.log(`\nAll ${passed} smoke checks passed!`);
