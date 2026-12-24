import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { requiredProblems } from './required.mjs';
import { discoverTests, hashedShard, planProblems, readMap, shardFiles, unlistedFiles } from './control-panel-shards.mjs';

const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const triage = readFileSync(new URL('../../.github/workflows/nightly-triage.yml', import.meta.url), 'utf8');
const delivery = readFileSync(new URL('../../.github/workflows/delivery.yml', import.meta.url), 'utf8');

function job(name) {
  const lines = ci.split(/\r?\n/);
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `missing ${name} job`);
  const next = lines.findIndex((line, index) => index > start && /^  [a-z][\w-]*:$/.test(line));
  return lines.slice(start, next < 0 ? undefined : next).join('\n');
}

test('name guard prepares its published workspace dependency before either guard runs', () => {
  const names = job('names');
  assert.doesNotMatch(names, /^    (?:if|needs):/m, 'names still runs on every head');
  assert.match(names, /uses: pnpm\/action-setup@[a-f0-9]{40}/);
  const install = names.indexOf('run: pnpm install --frozen-lockfile --ignore-scripts --filter @xr-build/name-guard...');
  assert.ok(install >= 0, 'install only the guard and its dependency closure, pinned and without hooks');
  assert.ok(names.indexOf('run: node tools/name-guard/name-guard.mjs check') > install);
  assert.ok(names.indexOf('node tools/vendored/vendored.mjs verify') > install);
});

test('public build keeps only the producer pin, user-prerequisite and public-build fixture, each ungated', () => {
  const build = job('public-build');
  assert.doesNotMatch(build, /^    (?:if|needs):/m);
  assert.match(build, /^        run: node tools\/test-runner\/run\.mjs -- --test-concurrency=1 packages\/control-panel\/test\/user-prerequisite\.test\.ts$/m);
  const named = new Set([...build.matchAll(/packages\/control-panel\/test\/[\w.-]+\.(?:test|fixture)\.ts/g)].map(match => match[0]));
  assert.deepEqual([...named].sort(), [
    'packages/control-panel/test/prerequisite-producer.test.ts',
    'packages/control-panel/test/public-build.fixture.ts',
    'packages/control-panel/test/user-prerequisite.test.ts',
  ]);
});

// Native-only PRs skip Node tests; without this step a stale producer pin passes PR CI and fails main after merge.
test('the public build job checks the reviewed prerequisite producer pin in an ungated step', () => {
  const build = job('public-build');
  const step = build.match(/- name: Reviewed prerequisite producer pin\n([\s\S]*?)(?=      - name:)/)?.[1];
  assert.ok(step, 'the pin check is its own step of the public build job');
  assert.match(step, /^        run: node tools\/test-runner\/run\.mjs -- --test-concurrency=1 packages\/control-panel\/test\/prerequisite-producer\.test\.ts$/m);
  assert.doesNotMatch(step, /^        (?:if|continue-on-error):/m, 'a stale pin fails the job on every head');
  assert.match(step, /^          XRB_TEST_ROOT: \$\{\{ runner\.temp \}\}\/prerequisite-producer$/m);
  assert.ok(build.indexOf('- run: pnpm install --frozen-lockfile --ignore-scripts') < build.indexOf('- name: Reviewed prerequisite producer pin'), 'dependencies are installed first');
});

test('control-panel shards keep each browser proof capture and drop the never-true browser steps', () => {
  const shards = job('control-panel');
  assert.match(shards, /^          XRB_PROOF_DIR: \$\{\{ runner\.temp \}\}\/panel-ui-proof$/m);
  assert.match(shards, /^          name: panel-ui-proof-\$\{\{ matrix\.shard \}\}$/m);
  assert.doesNotMatch(shards, /env\.XRB_TEST_BROWSER == ''/);
});

test('the Run wiring launcher is not a CI step; its four files run in a shard', () => {
  assert.equal(ci.includes('test:run-wiring'), false);
  const sharded = Object.values(readMap()).flat();
  for (const file of ['desktop-run-presets-browser.test.ts', 'browser-run-presets-browser.test.ts', 'headset-run-presets-browser.test.ts', 'run-declaration-extension-browser.test.ts']) {
    assert.ok(existsSync(new URL('../../packages/control-panel/test/' + file, import.meta.url)), file);
    assert.ok(sharded.includes('test/' + file), `${file} is in a shard`);
  }
});

test('only code and readiness events start PR CI; Delivery retains description edits', () => {
  const trigger = ci.match(/^  pull_request:\r?\n([\s\S]*?)(?=^  \w+:)/m)?.[1];
  assert.ok(trigger, 'missing explicit pull_request trigger');
  const types = trigger.match(/types: \[([^\]]+)\]/)?.[1].split(',').map(type => type.trim());
  assert.deepEqual(types, ['opened', 'synchronize', 'reopened', 'ready_for_review', 'converted_to_draft']);
  for (const action of ['edited', 'labeled', 'unlabeled', 'auto_merge_enabled', 'auto_merge_disabled']) assert.equal(types.includes(action), false, action);
  // Delivery handles description edits and auto-merge changes without restarting app CI.
  assert.doesNotMatch(ci, /pull_request\.(title|body)|GITHUB_EVENT_PATH/);
  assert.match(delivery, /^  pull_request_target:\r?\n    types: \[opened, synchronize, ready_for_review, converted_to_draft, reopened, edited, closed, auto_merge_enabled, auto_merge_disabled\]$/m);
  assert.match(ci, /cancel-in-progress: true/);
  // A newer push cancels an older run of the same branch, from its pull request or a dispatch; main keeps one group per run.
  const group = ci.match(/^  group: \$\{\{ (.+) \}\}$/m)?.[1];
  const groupOf = github => new Function('github', 'format', `return ${group};`)({ run_id: 7, ...github, event: { repository: { default_branch: 'main' } } }, (text, ...values) => text.replace(/\{(\d)\}/g, (_, i) => values[i]));
  assert.equal(groupOf({ event_name: 'pull_request', head_ref: 'feature-a' }), 'ci-branch-feature-a');
  assert.equal(groupOf({ event_name: 'workflow_dispatch', ref_name: 'feature-a' }), 'ci-branch-feature-a');
  for (const event_name of ['push', 'schedule', 'workflow_dispatch']) assert.equal(groupOf({ event_name, ref_name: 'main' }), 'ci-run-7', event_name);
});

test('cancelled aggregates skip, while failures and intentional skips still reach the existing validator', () => {
  const required = job('required');
  assert.match(required, /^    name: CI required$/m); // Keep the protected check context unchanged.
  const gate = required.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1];
  assert.equal(gate, "!cancelled() && (github.event_name != 'pull_request' || !github.event.pull_request.draft)");
  // This expression uses only the common JS/Actions boolean subset; evaluate the actual workflow gate.
  const runs = new Function('cancelled', 'github', `return ${gate};`);
  for (const event of ['pull_request', 'push', 'schedule', 'workflow_dispatch']) {
    for (const draft of [false, true]) {
      for (const cancelled of [false, true]) {
        assert.equal(runs(() => cancelled, { event_name: event, event: { pull_request: { draft } } }),
          !cancelled && (event !== 'pull_request' || !draft), `${event}, draft=${draft}, cancelled=${cancelled}`);
      }
    }
  }
  // A status function avoids Actions' implicit success() gate: failed needs must still be aggregated.
  assert.doesNotMatch(gate, /always\(\)|success\(\)|needs\./);
  assert.match(required, /node tools\/pr-automation\/required\.mjs/);
});

test('the full host build is scheduled only at night or by explicit dispatch', () => {
  const native = job('native');
  assert.match(native, /needs: \[changes\]/);
  const gate = native.match(/^    if: (.+)$/m)?.[1];
  assert.equal(gate, "needs.changes.outputs.ready == 'true' && (github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.native))");
  // The gate is independent of changed paths: native-only and CI-only PRs both skip the host.
  const runsNative = (event, draft = false, native = false) => (event !== 'pull_request' || !draft) && (event === 'schedule' || (event === 'workflow_dispatch' && native));
  for (const [event, draft, changed, selected] of [
    ['pull_request', true, ['native/host/CMakeLists.txt'], false],
    ['pull_request', false, ['native/host/CMakeLists.txt'], false],
    ['pull_request', false, ['.github/workflows/ci.yml'], false],
    ['push', false, ['native/host/CMakeLists.txt'], false],
    ['schedule', false, [], true],
    ['workflow_dispatch', false, [], true],
  ]) assert.equal(runsNative(event, draft, true), selected, `${event} (${changed.join(', ') || 'no changes'}, draft=${draft})`);
  assert.match(ci, /cron: '17 1 \* \* \*'/);
  assert.match(ci, /^  workflow_dispatch:\n    inputs:\n      native:\n[\s\S]*?default: false/m);
  assert.match(native, /uses: actions\/cache@/);
  assert.match(native, /^          path: \.cache\/native-deps$/m, 'the fetched core native dependencies are cached from .cache/native-deps');
  assert.ok(native.includes('key: native-deps-${{ hashFiles('));
  for (const step of [
    'node tools/fetch-deps/fetch-deps.mjs',
    'pnpm host --workspace=.artifacts/native-ci --core-only --tests',
    'pnpm host --workspace=.artifacts/native-ci --plugins-only',
    'node native/prerequisite-tests/help-link-parity.mjs',
    'node native/prerequisite-tests/dialog-help.fixture.mjs',
  ]) assert.ok(native.includes(step), `nightly job keeps ${step}`);
});

test('every CI test command runs inside one managed run', () => {
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.doesNotMatch(ci, /\bnode --test\b/, 'direct node --test bypasses the managed run');
  for (const command of ['run.mjs --exec -- pnpm test:embedded', 'run.mjs --exec -- node native/prerequisite-tests/dialog-help.fixture.mjs']) assert.ok(ci.includes(command), command);
});

test('native GUI isolation preserves the canonical host CLI and runs actual packages before independent live checks', () => {
  const native = job('native');
  assert.match(native, /XRB_TEST_DESKTOP_RUNNER:.*prerequisite-desktop-runner\.exe/);
  assert.match(native, /prerequisite-desktop-runner\.exe -- node tools\/test-runner\/run\.mjs --exec -- pnpm host --workspace=\.artifacts\/native-ci --core-only --tests(?:\r?\n|$)/);
  assert.doesNotMatch(native, /-- node packages\/control-panel\/src\/rebuild-host\.ts/);
  const packages = native.indexOf('name: Real Desktop and station first-run packages in both Embed modes');
  const live = native.indexOf('name: Isolated live session SDK browser checks');
  assert.ok(packages >= 0 && live > packages);
  assert.match(native.slice(packages, live), /prerequisite-desktop-runner\.exe -- node tools\/test-runner\/run\.mjs -- [^\n]*prerequisite-built-package\.fixture\.ts/);
});

test('fast PR checks remain path-selected and the required check accepts only intentional skips', () => {
  const changes = job('changes');
  assert.doesNotMatch(changes, /outputs\.native|native=true|native=\$\(/);
  assert.match(changes, /echo "node=\$\(match/);
  assert.doesNotMatch(ci, /workspace_assets|hand_tracking_runtime|\.xrbuild\/|lfs: true|CORE_READ_TOKEN/);
  assert.match(changes, /\\\.github\//);
  for (const name of ['node', 'control-panel']) assert.match(job(name), /^    if: needs\.changes\.outputs\.ready == 'true' && needs\.changes\.outputs\.hold != 'true' && needs\.changes\.outputs\.node == 'true'$/m);
  const required = job('required');
  assert.match(required, /needs: \[changes, names, node, control-panel, embedded, public-build, native\]/);
  assert.match(required, /!cancelled\(\) && \(github\.event_name != 'pull_request' \|\| !github\.event\.pull_request\.draft\)/);
  assert.match(required, /node tools\/pr-automation\/required\.mjs/);
  const ready = { changes: { result: 'success', outputs: { ready: 'true', hold: 'false', node: 'true', embedded: 'true' } },
    names: { result: 'success' }, 'public-build': { result: 'success' }, node: { result: 'success' }, 'control-panel': { result: 'success' }, embedded: { result: 'success' }, native: { result: 'skipped' } };
  assert.deepEqual(requiredProblems(ready, 'pull_request'), []);
  for (const result of ['skipped', 'failure', 'cancelled', undefined]) {
    for (const name of ['node', 'control-panel', 'embedded']) assert.ok(requiredProblems({ ...ready, [name]: { result } }, 'pull_request').length, `${name}: ${result}`);
  }
  assert.ok(requiredProblems({ ...ready, changes: { result: 'success', outputs: { ...ready.changes.outputs, ready: 'false' } } }, 'pull_request').length);
  for (const name of ['changes', 'names', 'node', 'control-panel', 'embedded', 'public-build']) {
    assert.ok(requiredProblems({ ...ready, [name]: { ...ready[name], result: 'failure' } }, 'pull_request').length, `${name}: real failure`);
  }
  for (const event of ['schedule', 'workflow_dispatch']) {
    assert.deepEqual(requiredProblems({ ...ready, native: { result: 'success' } }, event, true), []);
    assert.ok(requiredProblems({ ...ready, native: { result: 'failure' } }, event, true).length, `${event}: real host failure`);
  }
  assert.deepEqual(requiredProblems(ready, 'workflow_dispatch'), []);
  assert.ok(requiredProblems({ ...ready, native: { result: 'success' } }, 'workflow_dispatch').length);
  for (const node of ['true', 'false']) for (const embedded of ['true', 'false']) {
    const selected = { ...ready, changes: { result: 'success', outputs: { ready: 'true', hold: 'false', node, embedded } },
      node: { result: node === 'true' ? 'success' : 'skipped' }, 'control-panel': { result: node === 'true' ? 'success' : 'skipped' },
      embedded: { result: embedded === 'true' ? 'success' : 'skipped' } };
    assert.deepEqual(requiredProblems(selected, 'pull_request'), []);
    for (const [name, output] of [['node', 'node'], ['control-panel', 'node'], ['embedded', 'embedded']]) {
      assert.ok(requiredProblems({ ...selected, changes: { result: 'success', outputs: { ...selected.changes.outputs, [output]: undefined } } }, 'pull_request').length, `${name}: missing selection`);
      assert.ok(requiredProblems({ ...selected, [name]: { result: selected[name].result === 'success' ? 'skipped' : 'success' } }, 'pull_request').length, `${name}: unexpected result`);
      const missing = { ...selected }; delete missing[name];
      assert.ok(requiredProblems(missing, 'pull_request').length, `${name}: missing job`);
    }
  }
});

test('control-panel runs one shard per matrix entry, each from its own balanced file list, outside the recursive run', () => {
  const shards = job('control-panel');
  assert.match(shards, /^    strategy:\n      fail-fast: false\n      matrix:\n/m);
  const matrix = shards.match(/^ {8}shard: \[([\d, ]+)\]$/m);
  assert.ok(matrix, 'the shard matrix lists numbers');
  const list = matrix[1].split(', ').map(Number);
  // The count comes from the matrix, so the job name and command cannot name a different count and skip a shard.
  const count = list.length;
  assert.deepEqual(list, Array.from({ length: count }, (_, index) => index + 1), 'shards 1 to N, each once: a missing shard skips its files');
  assert.ok(shards.split('\n').includes(`    name: Node tests (control-panel \${{ matrix.shard }}/${count})`), `job name shows ${count} shards`);
  // The map names the same shards as the matrix, and every control-panel test file is in exactly one of them.
  const map = readMap();
  assert.deepEqual(Object.keys(map), list.map(String), 'the shard map has one entry per matrix shard');
  const testFiles = discoverTests();
  assert.deepEqual(planProblems(map, testFiles), [], 'no listed file is listed twice or missing');
  // Every test file, listed or not, runs in exactly one shard: the shards' own lists cover the package's files once.
  const runs = Object.keys(map).flatMap(shard => shardFiles(map, shard, testFiles));
  assert.deepEqual(runs.sort(), testFiles, 'every control-panel test file runs in exactly one shard');
  const step = [
    "      - name: Run the shard's control-panel test files",
    '        shell: pwsh',
    '        working-directory: packages/control-panel',
    '        run: |',
    '          $files = node ../../tools/pr-automation/control-panel-shards.mjs ${{ matrix.shard }}',
    '          if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    '          node ../../tools/test-runner/run.mjs -- --test-concurrency=2 $files',
  ].join('\n');
  assert.ok(shards.includes(step), 'each shard runs its own file list through the managed runner');
  for (const step of ['pnpm install --frozen-lockfile', 'cmake --build .artifacts/mesh-supervisor --config Release', 'corepack install']) assert.ok(shards.includes(step), step);
  assert.match(shards, /XRB_TEST_MESH_SUPERVISOR:/);
  // Scratch on the OS drive stalled Chrome's profile writes for seconds and failed a different browser test each run.
  assert.match(shards, /^          XRB_TEST_ROOT: \$\{\{ runner\.temp \}\}\/control-panel$/m);
  assert.ok(job('node').includes("run: pnpm -r --no-bail --if-present --filter '!@xr-build/control-panel' --filter '!@xr-build/panel-bootstrap' test"));
});

test('control-panel shards are time-bounded so a hung test file cannot hold a runner for the 6-hour default', () => {
  const jobSettings = job('control-panel').split(/^    steps:/m)[0];
  assert.match(jobSettings, /^    timeout-minutes: 20$/m);
});

test('panel-bootstrap runs alone before the recursive run, which still reports when it fails', () => {
  const node = job('node');
  const alone = node.indexOf("      - id: panel-bootstrap\n        run: pnpm --filter @xr-build/panel-bootstrap test\n");
  const recursive = node.indexOf("      - if: success() || steps.panel-bootstrap.outcome == 'failure'\n        run: pnpm -r --no-bail");
  assert.ok(alone >= 0, 'panel-bootstrap has its own step');
  assert.ok(recursive > alone, 'the recursive run follows it and also runs after a panel-bootstrap failure');
  assert.ok(node.indexOf('- run: corepack install') < alone, 'Corepack is ready before the timed suite');
  // The step runs the package's own test command, so every panel-bootstrap test still runs once.
  const script = JSON.parse(readFileSync(new URL('../panel-bootstrap/package.json', import.meta.url), 'utf8')).scripts.test;
  assert.equal(script, 'node ../test-runner/run.mjs -- --test-concurrency=1 "test/*.test.mjs"');
});

test('public build runs on drafts and docs-only PRs with only its dev-entry fixture', () => {
  const build = job('public-build');
  assert.doesNotMatch(build, /^    (?:if|needs):/m, 'no readiness or path filter');
  assert.match(build, /runs-on: windows-latest/);
  const jobSettings = build.split(/^    steps:/m)[0];
  assert.match(jobSettings, /^    timeout-minutes: 20$/m);
  // runner is available to step env, not jobs.<job_id>.env; GitHub rejects the whole workflow otherwise.
  assert.doesNotMatch(jobSettings, /\$\{\{\s*runner\./);
  const step = build.match(/- name: Public build, generated dev entry and font imports\n([\s\S]*?)(?=      - name:)/)?.[1];
  assert.ok(step);
  assert.match(step, /if \(-not \$browser\) \{ throw/);
  const command = step.match(/^          \$env:XRB_TEST_BROWSER = \$browser\n          node tools\/test-runner\/run\.mjs -- --test-concurrency=1 (.+)\n        env:\n          XRB_TEST_ROOT: \$\{\{ runner\.temp \}\}\/public-build-gate$/m)?.[1];
  assert.equal(command, 'packages/control-panel/test/public-build.fixture.ts');
  assert.match(build, /pnpm install --frozen-lockfile --ignore-scripts/);
  assert.match(build, /corepack install/);
  assert.match(build, /if: failure\(\)/);
  assert.match(build, /uses: actions\/upload-artifact@[a-f0-9]{40}/);
  assert.match(build, /path: \.artifacts\/public-build-reports/);
  assert.doesNotMatch(build, /fetch-deps|pnpm host|--open|lfs: true|secrets\./);
  for (const result of ['skipped', 'failure', 'cancelled', undefined]) {
    assert.ok(requiredProblems({ 'public-build': { result } }, 'pull_request').includes('public-build: expected success, got ' + (result ?? 'missing')));
  }
});

test('Node CI prepares the pinned Corepack manager before timed fixtures', () => {
  for (const [name, command] of [['node', 'run: pnpm --filter @xr-build/panel-bootstrap test'], ['node', 'run: pnpm -r --no-bail'], ['control-panel', '$files = node ../../tools/pr-automation/control-panel-shards.mjs']]) {
    const steps = job(name);
    const bootstrap = steps.indexOf('- run: corepack install');
    const suites = steps.indexOf(command);
    assert.ok(bootstrap >= 0 && bootstrap < suites, `${name}: populate the separate Corepack cache before running tests`);
  }
  const root = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const embedded = JSON.parse(readFileSync(new URL('../../embedded/package.json', import.meta.url), 'utf8'));
  assert.equal(root.packageManager, embedded.packageManager, 'one bootstrap covers the pinned embedded manager');
});

test('public embedded contracts select frozen typechecked/compiler checks without private credentials or devices', () => {
  const changes = job('changes');
  const pattern = output => {
    const line = changes.split('\n').find(line => line.includes(`"${output}=$(match '`));
    assert.ok(line, `missing ${output} selector`); return new RegExp(line.split("match '")[1].split("'")[0]);
  };
  const node = pattern('node'), embedded = pattern('embedded');
  for (const file of ['embedded/plugins/example/src/plugin.cpp', 'embedded/projects/core/example/test/check.test.ts', 'embedded/pnpm-lock.yaml', 'native/plugin-sdk/include/xrb_plugin.h', 'packages/sdk/src/index.ts', 'tools/embedded/embedded.ts', 'tools/fetch-deps/deps.lock.json', 'tsconfig.json', 'package.json', '.github/workflows/ci.yml', '.github/actions/app-token/action.yml', '.github/workflows/openspec-finalization.yml']) {
    assert.equal(node.test(file), true, `Node selection: ${file}`); assert.equal(embedded.test(file), true, `embedded selection: ${file}`);
  }
  for (const file of ['docs/example.md', 'openspec/changes/example/tasks.md']) assert.equal(embedded.test(file), false);
  assert.equal(embedded.test('native/host/src/main.cpp'), true);
  // The embedded suite runs only in Embedded, so every path that selects Node tests must select it too.
  assert.equal(embedded.source, node.source.replace('(plugin-sdk|mesh-supervisor)', '(host|plugin-sdk|mesh-supervisor)'));
  for (const file of ['packages/runtime/src/index.ts', 'packages/react/src/index.ts', 'packages/charts/src/index.ts', 'tools/worktree/worktree.mjs', 'tools/pr-automation/required.mjs', 'templates/app/package.json', 'native/mesh-supervisor/main.cpp']) {
    assert.equal(node.test(file), true, `Node selection: ${file}`); assert.equal(embedded.test(file), true, `embedded selection: ${file}`);
  }
  assert.doesNotMatch(job('node'), /test:embedded/);
  assert.doesNotMatch(job('control-panel'), /test:embedded/);
  assert.match(job('embedded'), /needs\.changes\.outputs\.embedded == 'true'/);
  for (const command of ['pnpm install --frozen-lockfile --ignore-scripts', 'pnpm check:types', 'pnpm test:embedded --workspace=.artifacts/embedded-boundary-ci', 'test/native-build.fixture.ts']) assert.ok(job('embedded').includes(command), command);
  for (const file of ['service-artifacts', 'package-staging', 'project-provider-settings', 'cache-maintenance']) assert.doesNotMatch(job('embedded'), new RegExp(`${file}\\.test\\.ts`));
  assert.doesNotMatch(job('embedded'), /fetch-deps\.mjs|--open|--core-only|lfs: true|secrets\./);
  assert.match(job('embedded'), /\$env:XRB_TEST_BROWSER = \$browser[\s\S]*pnpm test:embedded/);
  const debugOwner = JSON.parse(readFileSync(new URL('../../embedded/plugins/debug/package.json', import.meta.url), 'utf8'));
  const handOwner = JSON.parse(readFileSync(new URL('../../embedded/plugins/input-hands/package.json', import.meta.url), 'utf8'));
  for (const owner of [debugOwner, handOwner]) assert.match(owner.scripts.test, /test\/\*\.test\.ts/, 'moved suites remain in the explicit embedded lane');
  const nativeOwner = readFileSync(new URL('../../embedded/plugins/debug/test/native.test.ts', import.meta.url), 'utf8');
  assert.match(nativeOwner, /skip: !exe/, 'native integration keeps exactly its existing executable condition');
  assert.match(job('node'), /pnpm check:types/);
});

test('only a scheduled default-branch failure automatically enters nightly triage with separate read and write credentials', () => {
  assert.match(triage, /github\.event\.workflow_run\.event == 'schedule' && github\.event\.workflow_run\.head_branch == github\.event\.repository\.default_branch/);
  assert.match(triage, /workflows: \[CI\]/);
  assert.match(triage, /actions: read/);
  assert.match(triage, /issues: write/);
  assert.match(triage, /GH_TOKEN: \$\{\{ steps\.bot\.outputs\.token \}\}/);
  assert.match(triage, /GH_WORKFLOW_TOKEN: \$\{\{ github\.token \}\}/);
});

test('every test file named in ci.yml exists, and only the native lane and two guards name a control-panel test outside the shards', () => {
  const guards = ['packages/control-panel/test/prerequisite-producer.test.ts', 'packages/control-panel/test/user-prerequisite.test.ts'];
  const jobs = [...new Set(ci.split(/\r?\n/).filter(line => /^  [a-z][\w-]*:$/.test(line)).map(line => line.trim().slice(0, -1)))];
  let named = 0;
  for (const name of jobs) {
    for (const [file] of job(name).matchAll(/\b((?:packages|embedded|native|tools)\/[\w./@-]+?\.(?:test|fixture)\.(?:ts|mjs))\b/g)) {
      named += 1;
      assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), `${name} names ${file}, which does not exist`);
      if (name === 'native' || !/^packages\/control-panel\/test\/.*\.test\.ts$/.test(file)) continue;
      assert.ok(name === 'public-build' && guards.includes(file), `${file} runs in ${name}; control-panel tests run only in the shards`);
    }
  }
  assert.ok(named > 0, 'the scan found the named test files');
});

test('a control-panel test file the map does not list runs in a hashed shard and only warns for a refresh', t => {
  const map = readMap();
  const count = Object.keys(map).length;
  const testFiles = discoverTests();
  for (const file of unlistedFiles(map, testFiles)) {
    // The warning is for a human to refresh the map; the file still runs, so this never fails the job.
    t.diagnostic(`${file} is not in control-panel-shards.json; it runs in shard ${hashedShard(file, count)} until the map is refreshed`);
  }
  const hashed = testFiles.map(file => hashedShard(file, count));
  assert.ok(hashed.every(shard => shard >= 1 && shard <= count), 'a hashed shard is one of the matrix shards');
});

// A ready pull request that adds an unarchived OpenSpec change runs only the light jobs.
test('a ready pull request that adds an unarchived OpenSpec change is held until the delivery bot archives it', () => {
  const changes = job('changes');
  assert.match(changes, /base_point=\$\(git merge-base "\$BASE" "\$HEAD"\)/);
  assert.match(changes, /added=\$\(comm -13 <\(git ls-tree --name-only "\$base_point" openspec\/changes\/ \| sort\) <\(git ls-tree --name-only "\$HEAD" openspec\/changes\/ \| sort\) \| grep -v '\^openspec\/changes\/archive\$' \|\| true\)/);
  assert.match(changes, /if \[ "\$ready" = "true" \] && \[ -n "\$added" \]; then hold=true; else hold=false; fi/);
  assert.match(changes, /echo "hold=\$hold" >> "\$GITHUB_OUTPUT"/);
  assert.deepEqual(requiredProblems({ changes: { result: 'success', outputs: { ready: 'true', hold: 'true', node: 'true', embedded: 'true' } }, node: { result: 'skipped' } }, 'pull_request'), ['waiting for OpenSpec finalization']);
  // The held pull request's heavy jobs skip on purpose; no other problem is reported beside the hold.
  for (const name of ['node', 'control-panel', 'embedded']) assert.match(job(name), /needs\.changes\.outputs\.hold != 'true'/, name);
});

// OpenSpec runs as a step of Name guard, and the readiness job is gone.
test('OpenSpec runs as a step of Name guard and Readiness is folded into Changes', () => {
  assert.match(job('names'), /uses: timurproko\/MyWorkflows\/actions\/openspec@main/);
  assert.throws(() => job('openspec'), /missing openspec job/);
  assert.doesNotMatch(ci, /^  readiness:$/m);
  assert.match(job('changes'), /^      ready: \$\{\{ steps\.select\.outputs\.ready \}\}$/m);
});

// A push to main skips the heavy jobs only when its tree already passed on a merged pull request.
test('a pull request uploads its tested tree and a push to main reads the skip from tested-tree.mjs', () => {
  const changes = job('changes');
  assert.match(changes, /continue-on-error: true\n\s+run: git rev-parse 'HEAD\^\{tree\}' > tested-tree\.txt/);
  assert.match(changes, /continue-on-error: true\n\s+uses: actions\/upload-artifact@/);
  assert.match(changes, /name: tested-tree\n\s+path: tested-tree\.txt/);
  assert.match(changes, /id: tree\n\s+if: github\.event_name == 'push'\n\s+# Any lookup failure[^\n]*\n\s+continue-on-error: true/);
  assert.match(changes, /run: node tools\/pr-automation\/tested-tree\.mjs decide/);
  assert.match(changes, /node: \$\{\{ steps\.tree\.outputs\.node \|\| steps\.select\.outputs\.node \}\}/);
  assert.match(changes, /embedded: \$\{\{ steps\.tree\.outputs\.embedded \|\| steps\.select\.outputs\.embedded \}\}/);
  assert.equal(existsSync(new URL('../../tools/pr-automation/tested-tree.mjs', import.meta.url)), true);
  assert.match(job('required'), /node tools\/pr-automation\/required\.mjs/);
});

// The mesh supervisor build is cached on exactly the inputs it is built from.
test('each control-panel shard restores the mesh supervisor build by a key over its sources and CMake modules', () => {
  const shards = job('control-panel');
  assert.match(shards, /uses: actions\/cache@[a-f0-9]{40}/);
  assert.match(shards, /key: mesh-supervisor-\$\{\{ runner\.os \}\}-\$\{\{ hashFiles\('native\/mesh-supervisor\/\*\*', 'native\/cmake\/\*\*'\) \}\}/);
  assert.equal(existsSync(new URL('../../native/cmake/PortableArtifacts.cmake', import.meta.url)), true, 'the CMake module the supervisor includes is hashed');
  for (const command of ['cmake -S native/mesh-supervisor', 'cmake --build .artifacts/mesh-supervisor']) {
    assert.match(shards, new RegExp(`if: steps\\.mesh-cache\\.outputs\\.cache-hit != 'true'\\n\\s+run: ${command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  }
});

const lanes = readFileSync(new URL('../../.github/workflows/ci-lanes.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// Manual lanes run one lane or back-to-back files, dispatch only, and publish no CI required check.
test('manual lanes are dispatch-only, take lane, files and rounds, and publish no CI required check', () => {
  assert.match(lanes, /^on:\n  workflow_dispatch:\n/m);
  assert.doesNotMatch(lanes, /^  (pull_request|push|schedule):/m);
  assert.doesNotMatch(lanes, /^ {4}name: CI required$|^ {2}required:$/m);
  for (const input of ['lane', 'files', 'rounds']) assert.match(lanes, new RegExp(`^      ${input}:$`, 'm'), input);
  assert.deepEqual(lanes.match(/rounds:[\s\S]*?options: \[([^\]]+)\]/)[1].split(',').map(option => option.trim().replace(/'/g, '')), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  assert.match(lanes, /options: \[files, native\]/);
});

// The native lane copies the nightly host job from its native dependency cache on. Both sides must match step for step
// (comments and the lane's own if removed) and in job env, so a step, command or value changed on either side fails.
test('the native lane and the nightly host job run the same steps with the same job env', () => {
  const withoutComments = text => text.split('\n').filter(line => !line.trim().startsWith('#')).join('\n');
  const canonical = block => block.replace(/if: inputs\.lane == 'native' && failure\(\)/, 'if: failure()').replace(/\s*if: inputs\.lane == 'native'/, '').replace(/\s+/g, ' ').trim();
  const hostJob = withoutComments(job('native'));
  const hostSteps = hostJob.slice(hostJob.indexOf('      - uses: actions/cache@')).split(/\n(?=      - )/).map(canonical);
  const laneText = withoutComments(lanes);
  const laneSteps = laneText.slice(laneText.indexOf("      - if: inputs.lane == 'native'\n        uses: actions/cache@")).split(/\n(?=      - )/)
    .filter(block => !block.includes("inputs.lane == 'files'")).map(canonical);
  assert.ok(laneSteps.length > 15, 'the native lane has its host steps');
  assert.deepEqual(laneSteps, hostSteps);
  const jobEnv = text => text.match(/^    env:\n((?:      \S.*\n)+)/m)?.[1].trim();
  assert.equal(jobEnv(lanes), jobEnv(job('native')).replace(/^    env:\n/, ''));
});

test('the files lane refuses a missing file and runs the named files for every round in one job', () => {
  assert.match(lanes, /for file in \$FILES; do test -f "\$file" \|\| \{ echo "missing test file: \$file" >&2; exit 1; \}; done/);
  assert.match(lanes, /for round in \$\(seq 1 "\$ROUNDS"\); do/);
  assert.match(lanes, /node tools\/test-runner\/run\.mjs -- --test-concurrency=2 \$FILES/);
});
