import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { readAsarHeader, readAsarFile } from '../scripts/asar-tool.mjs';
import { installToAsar } from '../scripts/install.mjs';
import { uninstallFromAsar } from '../scripts/uninstall.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== agy-rhine-theme smoke tests ===');

// 1. Syntax check all JS/MJS files
const jsFiles = [
  'src/defaults.js',
  'src/main-hook.js',
  'src/renderer.js',
  'src/splash-access.js',
  'src/splash-rhine.js',
  'scripts/asar-tool.mjs',
  'scripts/install.mjs',
  'scripts/uninstall.mjs',
  'scripts/preview-server.mjs',
];
for (const rel of jsFiles) {
  check(`syntax check ${rel}`, () => {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  });
}

// 2. Config defaults & normalization
check('config.json is valid and normalizes cleanly', () => {
  const { normalizeConfig, resolveAccentColors } = require(path.join(ROOT, 'src', 'defaults.js'));
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
  const norm = normalizeConfig(raw);
  assert.equal(norm.identity, 'RHINE LAB');
  assert.equal(norm.identityId, '0001');
  assert.equal(norm.accessLevel, '3');
  assert.equal(norm.splashStyle, 'access');
  assert.equal(norm.accent, 'rhine');
  const acc = resolveAccentColors(norm);
  assert.equal(acc.light, '#e46f24');
  assert.equal(acc.dark, '#f0893e');

  // Bad inputs fall back safely
  const bad = normalizeConfig({ splashStyle: 'invalid', speed: 999, accentColor: 'not-a-color' });
  assert.equal(bad.splashStyle, 'access');
  assert.equal(bad.speed, 3);
  assert.equal(bad.accentColor, '#e46f24');
});

// 3. Assets presence
check('all audio and image assets exist and are non-empty', () => {
  for (const f of ['line-1.mp3', 'line-2.mp3', 'line-3.mp3', 'line-4.mp3', 'line-5.mp3', 'line-6.mp3', 'sfx-tick.mp3', 'sfx-ticks-run.mp3']) {
    const p = path.join(ROOT, 'assets', 'audio', f);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 1000, `missing or small audio ${f}`);
  }
  for (const f of ['bars-light.jpg', 'bars-dark.jpg', 'specimen.jpg']) {
    const p = path.join(ROOT, 'assets', 'images', f);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 10000, `missing or small image ${f}`);
  }
});

// 4. CSS files check (scoped properly, non-empty)
check('CSS stylesheets exist and contain expected selectors', () => {
  const theme = fs.readFileSync(path.join(ROOT, 'src', 'theme.css'), 'utf8');
  assert.ok(theme.includes('html[data-agy-rhine="1"]'));
  assert.ok(theme.includes('#agy-rhine-panel'));
  const accessCss = fs.readFileSync(path.join(ROOT, 'src', 'splash-access.css'), 'utf8');
  assert.ok(accessCss.includes('#agy-startup-root'));
  assert.ok(!accessCss.includes('#dsh-startup-root'));
  const rhineCss = fs.readFileSync(path.join(ROOT, 'src', 'splash-rhine.css'), 'utf8');
  assert.ok(rhineCss.includes('#rhine-splash'));
  const resumeCss = fs.readFileSync(path.join(ROOT, 'src', 'resume-fx.css'), 'utf8');
  assert.ok(resumeCss.includes('.rl-resume'));
});

// 5. Real ASAR round-trip verification on an isolated temp copy (NEVER touches live Antigravity)
const realAsar = path.join(
  process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local'),
  'Programs',
  'antigravity',
  'resources',
  'app.asar',
);
const sourceAsar = fs.existsSync(realAsar + '.orig') ? realAsar + '.orig' : realAsar;
if (fs.existsSync(sourceAsar)) {
  check('ASAR patch / idempotent re-patch / byte-exact restore on temp copy of real app.asar', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-rhine-test-'));
    const tmpAsar = path.join(tmpDir, 'app.asar');
    try {
      fs.copyFileSync(sourceAsar, tmpAsar);
      const origHash = sha256File(tmpAsar);
      const origPkg = readAsarFile(tmpAsar, 'package.json');
      const origUtils = readAsarFile(tmpAsar, 'dist/utils.js');
      const origPreload = readAsarFile(tmpAsar, 'dist/preload.js');
      const origMain = readAsarFile(tmpAsar, 'dist/main.js');

      // Install once
      const res1 = installToAsar(tmpAsar, { skipRunningCheck: true });
      assert.equal(res1.alreadyHooked, false);
      assert.ok(fs.existsSync(tmpAsar + '.orig'));

      const patchedHeader = readAsarHeader(tmpAsar);
      assert.ok(patchedHeader.header.files.dist);
      const patchedMain = readAsarFile(tmpAsar, 'dist/main.js').toString('utf8');
      assert.ok(patchedMain.startsWith('/* agy-rhine-theme:start */'));
      assert.ok(patchedMain.endsWith(origMain.toString('utf8')));

      // Untouched files must be byte-for-byte identical
      assert.deepEqual(readAsarFile(tmpAsar, 'package.json'), origPkg);
      assert.deepEqual(readAsarFile(tmpAsar, 'dist/utils.js'), origUtils);
      assert.deepEqual(readAsarFile(tmpAsar, 'dist/preload.js'), origPreload);

      // Re-install idempotency check
      const res2 = installToAsar(tmpAsar, { skipRunningCheck: true });
      assert.equal(res2.alreadyHooked, true);
      const repatchedMain = readAsarFile(tmpAsar, 'dist/main.js').toString('utf8');
      assert.equal(repatchedMain, patchedMain, 're-patching must be idempotent');

      // Uninstall restores exact original bytes
      const unRes = uninstallFromAsar(tmpAsar, { skipRunningCheck: true });
      assert.equal(unRes.method, 'restored-backup');
      assert.equal(sha256File(tmpAsar), origHash, 'restored app.asar must match original SHA256');
      assert.ok(!fs.existsSync(tmpAsar + '.orig'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
}

console.log(`\nAll ${passed} smoke checks passed!`);
