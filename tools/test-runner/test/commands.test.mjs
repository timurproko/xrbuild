import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { repository } from '../scratch.mjs';

// The archived designs' command corrections ship in their own archive-only pull request, so they are not read here.
const files = ['README.md', 'docs/development.md', 'docs/ci-build-gates.md'];
// Caller-invented roots the old instructions used: drive-root short folders and a personal home-relative scratch.
const invented = [/[A-Z]:[\\/]x[\\/]/i, /[A-Z]:[\\/]xt\b/i, /[A-Z]:[\\/]xrb-t\d/i, /xrbt[\\/]rpd/i, /XRB_TEST_ROOT=['"]?[A-Z]:/i];

test('contributor commands no longer invent roots', async () => {
  for (const file of files) {
    const text = await fs.readFile(path.join(repository, file), 'utf8');
    for (const pattern of invented) assert.doesNotMatch(text, pattern, `${file} still invents a scratch root (${pattern})`);
  }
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

test('the scheduled and dispatched host tests get managed scratch on the private desktop', async () => {
  const workflow = await fs.readFile(path.join(repository, '.github/workflows/ci.yml'), 'utf8');
  const hostTests = workflow.split(/^      - /m).filter(step => /\bpnpm host\b[^\r\n]*\s--tests\b/.test(step));
  assert.ok(hostTests.length, 'the native lane must keep running the host test suite');
  for (const step of hostTests) {
    assert.match(step, /prerequisite-desktop-runner\.exe -- node tools\/test-runner\/run\.mjs --exec -- pnpm host\b/);
    assert.match(step, /^          APP_REQUIRE_HAND_TIMELINE_FIXTURE: '1'\s*$/m);
  }
});
