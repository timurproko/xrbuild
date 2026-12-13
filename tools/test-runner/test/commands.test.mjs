import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { repository } from '../scratch.mjs';

const archive = name => `openspec/changes/archive/${name}/design.md`;
const files = ['README.md', 'docs/development.md', 'docs/ci-build-gates.md', archive('2026-12-12-managed-hand-replay'), archive('2026-12-12-headset-online-immersive-only'), archive('2026-12-12-run-parameter-declaration')];
// Caller-invented roots the old instructions used: drive-root short folders and a personal home-relative scratch.
const invented = [/[A-Z]:[\\/]x[\\/]/i, /[A-Z]:[\\/]xt\b/i, /[A-Z]:[\\/]xrb-t\d/i, /xrbt[\\/]rpd/i, /XRB_TEST_ROOT=['"]?[A-Z]:/i];

test('contributor and archived commands no longer invent roots', async () => {
  for (const file of files) {
    const text = await fs.readFile(path.join(repository, file), 'utf8');
    for (const pattern of invented) assert.doesNotMatch(text, pattern, `${file} still invents a scratch root (${pattern})`);
  }
  const replay = await fs.readFile(path.join(repository, archive('2026-12-12-managed-hand-replay')), 'utf8');
  // The selected native targets, tests and downstream fixtures survive in the managed command.
  for (const kept of ['pnpm native:check --source=native/host', '--clean-first', 'recorded-lane-tests.exe', 'recorded-mouse-tests.exe', 'recorded-input-authority-tests.exe', 'delivered-input-tests.exe', 'recorded-input-cef.fixture.ts', 'delivered-input-native.fixture.ts']) assert.ok(replay.includes(kept), kept);
  const presets = await fs.readFile(path.join(repository, archive('2026-12-12-run-parameter-declaration')), 'utf8');
  assert.match(presets, /pnpm test:focus -- --test-concurrency=1 packages\/control-panel\/test\/desktop-run-presets-browser\.test\.ts .*run-declaration-extension-browser\.test\.ts/);
  const rule = 'Use pnpm test:focus or pnpm native:check; they consume DELIVERY_SCRATCH, otherwise the documented per-run fallback, and clean output unless --keep is requested.';
  for (const file of ['README.md', 'docs/development.md']) assert.ok((await fs.readFile(path.join(repository, file), 'utf8')).includes(rule), file);
});

test('core test entry points run inside one managed run', async () => {
  const { execFileSync } = await import('node:child_process');
  const manifests = execFileSync('git', ['ls-files', 'package.json', 'packages/*/package.json', 'tools/*/package.json'], { cwd: repository, encoding: 'utf8' }).trim().split(/\r?\n/);
  const wrapped = /^node (?:\.\.\/)*(?:tools\/)?test-runner\/run\.mjs |^node run\.mjs /;
  let checked = 0;
  for (const file of manifests) {
    const scripts = JSON.parse(await fs.readFile(path.join(repository, file), 'utf8')).scripts ?? {};
    for (const name of ['test', 'test:run-wiring', 'test:run-model']) {
      if (!scripts[name]) continue;
      checked++;
      assert.match(scripts[name], wrapped, `${file} ${name} must start through @xr-build/test-runner`);
    }
    // Direct node --test / tsx --test anywhere else in a test script bypasses the run (a wrapped helper script is fine).
    for (const [name, script] of Object.entries(scripts)) if (name.startsWith('test') && !wrapped.test(script) && name !== 'test:all' && name !== 'test:suite' && name !== 'test:focus' && name !== 'test:react' && name !== 'test:serve' && name !== 'test:embedded') assert.doesNotMatch(script, /(?:node|tsx) --test/, `${file} ${name}`);
  }
  assert.ok(checked >= 17, `checked ${checked} entry points`);
  const embedded = (await fs.readFile(path.join(repository, 'packages/control-panel/src/embedded-inputs.ts'), 'utf8'));
  assert.match(embedded, /\.\.\.embeddedTestEnvironment\(workspace, work\)/, 'embedded children inherit the managed run');
});
