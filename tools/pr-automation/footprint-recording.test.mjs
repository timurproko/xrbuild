import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { mergeDurations } from './refresh-test-durations.mjs';
import { repositoryPathOf, runWithFootprints } from './footprint-command.mjs';
import { runRecordingServedModules, servedModules } from './served-modules.mjs';

// Intent: the nightly footprint map names the modules a browser test's page was served and covers the node and embedded
// test files, and the planner's groups are balanced by a measured duration map (the footprint-map adoption's open items).

const here = path.dirname(fileURLToPath(import.meta.url));

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

test('the duration reporter writes each test file once, as seconds, from its top-level tests', async t => {
  const root = await temporaryDirectory(t, { prefix: 'dur' });
  write(path.join(root, 'a.test.mjs'), "import { test } from 'node:test'; test('one', async () => { await new Promise(r => setTimeout(r, 300)); }); test('two', async () => { await new Promise(r => setTimeout(r, 300)); });");
  write(path.join(root, 'b.test.mjs'), "import { test } from 'node:test'; test('quick', () => {});");
  const out = path.join(root, 'durations.json');
  const run = spawnSync(process.execPath, ['--test', '--test-reporter=spec', '--test-reporter-destination=stdout', `--test-reporter=${pathToFileURL(path.join(here, 'file-durations-reporter.mjs')).href}`, `--test-reporter-destination=${out}`, 'a.test.mjs', 'b.test.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  const seconds = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.deepEqual(Object.keys(seconds), ['a.test.mjs', 'b.test.mjs']);
  assert.ok(seconds['a.test.mjs'] >= 0.6 && seconds['a.test.mjs'] < 5, `two 300 ms tests took ${seconds['a.test.mjs']} s`);
  assert.equal(seconds['b.test.mjs'], 0.1, 'a file never reads as zero seconds');
});

test('merging the groups keeps every file once, sorted, with the longer time for a repeated file', async t => {
  const root = await temporaryDirectory(t, { prefix: 'merge' });
  write(path.join(root, 'control-panel-durations-1', 'durations.json'), JSON.stringify({ 'packages/b.test.ts': 3.5, 'packages/a.test.ts': 1 }));
  write(path.join(root, 'control-panel-durations-2', 'durations.json'), JSON.stringify({ 'packages/c.test.ts': 12, 'packages/a.test.ts': 2 }));
  assert.deepEqual(mergeDurations(root), { 'packages/a.test.ts': 2, 'packages/b.test.ts': 3.5, 'packages/c.test.ts': 12 });
  write(path.join(root, 'bad', 'durations.json'), JSON.stringify({ 'packages/d.test.ts': 'slow' }));
  assert.throws(() => mergeDurations(root), /not a number of seconds/);
});

test('served modules map each browser test to the repository files its page was served and drop the rest', () => {
  const cwd = path.resolve('repo');
  const line = (testFile, file) => JSON.stringify({ test: testFile, file });
  const ndjson = [
    line(path.join(cwd, 'packages/control-panel/test/hands-page.test.ts'), path.join(cwd, 'packages/control-panel/ui/hands.html')),
    line(path.join(cwd, 'packages/control-panel/test/hands-page.test.ts'), path.join(cwd, 'packages/control-panel/ui/hands.html')),
    line(path.join(cwd, 'packages/control-panel/test/hands-page.test.ts'), path.join(cwd, 'packages/control-panel/ui/hands/page.tsx')),
    line(path.join(cwd, 'packages/control-panel/test/hands-page.test.ts'), path.join(cwd, 'node_modules/three/build/three.module.js')),
    line(path.join(cwd, 'packages/control-panel/test/hands-page.test.ts'), path.resolve(cwd, '..', 'scratch', 'copy', 'app.tsx')),
    line(path.resolve(cwd, '..', 'elsewhere', 'x.test.ts'), path.join(cwd, 'packages/control-panel/ui/index.html')),
    '',
  ].join('\n');
  assert.deepEqual(servedModules(ndjson, cwd), {
    'packages/control-panel/test/hands-page.test.ts': ['packages/control-panel/ui/hands.html', 'packages/control-panel/ui/hands/page.tsx'],
  });
});

test('the served-modules runner writes the JSON the shared recorder reads and passes the command status on', async t => {
  const root = await temporaryDirectory(t, { prefix: 'served' });
  const testFile = path.join(root, 'packages', 'x.test.ts');
  write(path.join(root, 'child.mjs'), `import fs from 'node:fs'; fs.appendFileSync(process.env.XRB_SERVED_MODULES_FILE, JSON.stringify({ test: ${JSON.stringify(testFile)}, file: ${JSON.stringify(path.join(root, 'ui', 'app.tsx'))} }) + '\\n'); process.exit(3);`);
  const out = path.join(root, 'out', 'served.json');
  assert.equal(runRecordingServedModules(out, [process.execPath, 'child.mjs'], { cwd: root }), 3);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), { 'packages/x.test.ts': ['ui/app.tsx'] });
  assert.equal(process.env.XRB_SERVED_MODULES_FILE, undefined, 'the variable is set for the child only');
});

test('a copied source maps back to the repository file it came from, never to a file that only shares a name', async t => {
  const repo = await temporaryDirectory(t, { prefix: 'repo' });
  write(path.join(repo, 'embedded', 'projects', 'core', 'test', 'a.test.ts'), '');
  write(path.join(repo, 'index.ts'), '');
  const copy = path.join(repo, '.artifacts', 'embedded-boundary-ci', 'work');
  assert.equal(repositoryPathOf(path.join(copy, 'embedded', 'projects', 'core', 'test', 'a.test.ts'), repo), path.join(repo, 'embedded', 'projects', 'core', 'test', 'a.test.ts'));
  assert.equal(repositoryPathOf(path.join(copy, 'dist', 'index.ts'), repo), null, 'a bare file name is not evidence of origin');
  assert.equal(repositoryPathOf(path.join(path.dirname(repo), 'other', 'embedded', 'a.ts'), repo), null, 'outside the repository');
});

test('footprints of a copied embedded test name the repository files after the command ran', async t => {
  const repo = await temporaryDirectory(t, { prefix: 'repo' });
  write(path.join(repo, 'embedded', 'x.test.mjs'), '');
  const copied = path.join(repo, '.artifacts', 'copy', 'embedded', 'x.test.mjs');
  write(copied, 'console.log("ran");');
  const coverage = path.join(repo, 'coverage');
  fs.mkdirSync(coverage);
  const status = runWithFootprints(['--test-reporter=spec', '--test-reporter-destination=stdout', `"${process.execPath}"`, `"${copied}"`], { repo, env: { ...process.env, NODE_V8_COVERAGE: coverage } });
  assert.equal(status, 0, 'the reporter flags are dropped and the command runs');
  const urls = fs.readdirSync(coverage).flatMap(name => JSON.parse(fs.readFileSync(path.join(coverage, name), 'utf8')).result.map(script => script.url));
  assert.ok(urls.includes(pathToFileURL(path.join(repo, 'embedded', 'x.test.mjs')).href), urls.join('\n'));
  assert.ok(!urls.includes(pathToFileURL(copied).href), 'the copy no longer appears');
});
