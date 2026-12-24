// Data-only expectations let the native consumer land before the shared view.
// An optional shared validator module cross-checks the reviewed corpus as well.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const [exe, output, modulePath] = process.argv.slice(2);
assert.ok(exe && output, 'supply native executable and task-owned scratch directory');
const corpus = JSON.parse(await fs.readFile(new URL('./help-link-corpus.json', import.meta.url), 'utf8'));
assert.equal(corpus.version, 1);
assert.equal(corpus.cases.length, 594, 'reviewed original and uncommon-host cases');
const candidate = modulePath ?? path.resolve(import.meta.dirname, '../../packages/control-panel/ui/shared/models/setup-help.js');
const sharedExists = await fs.access(candidate).then(() => true, () => false);
if (modulePath) assert.ok(sharedExists, 'explicit shared validator must exist');
if (sharedExists) {
  const { setupHelpLink } = await import(pathToFileURL(path.resolve(candidate)));
  for (const test of corpus.cases) {
    let actual;
    try { actual = { accepted: true, helpLink: setupHelpLink(test.absent ? undefined : test.value) ?? null }; }
    catch { actual = { accepted: false }; }
    assert.deepEqual(actual, test.shared, `shared-validator drift: ${JSON.stringify(test.value)}`);
  }
}
await fs.mkdir(output, { recursive: true });
const input = path.join(output, 'help-contract.json');
await fs.writeFile(input, JSON.stringify(corpus.cases));
const actual = JSON.parse(execFileSync(exe, ['--help-contract', input], { encoding: 'utf8', timeout: 30000 }));
assert.equal(actual.length, corpus.cases.length);
let conservative = 0;
for (let i = 0; i < corpus.cases.length; ++i) {
  const test = corpus.cases[i];
  if (test.conservativeRefusal) {
    assert.equal(test.shared.accepted, true, 'conservative refusal must be explicit, not obscure a shared rejection');
    ++conservative;
  }
  const expected = test.conservativeRefusal ? { accepted: false } : test.shared;
  assert.deepEqual(actual[i], expected, JSON.stringify(test));
  assert.ok(!actual[i].accepted || test.shared.accepted, 'native acceptance cannot exceed shared acceptance');
}
assert.equal(conservative, 31);
console.log(`passed ${actual.length} native help cases: zero over-acceptance, ${conservative} explicit conservative refusals; ${sharedExists ? 'live shared validator checked' : 'pinned data-only shared expectations'}`);
