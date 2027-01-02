import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { matchesAny } from '@xr-build/vendored/manifest';

const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const triage = readFileSync(new URL('../../.github/workflows/nightly-triage.yml', import.meta.url), 'utf8');
const delivery = readFileSync(new URL('../../.github/workflows/delivery.yml', import.meta.url), 'utf8');
const config = JSON.parse(readFileSync(new URL('../../.delivery/ci.json', import.meta.url), 'utf8'));

function job(name) {
  const lines = ci.split(/\r?\n/);
  const start = lines.indexOf(`  ${name}:`);
  assert.notEqual(start, -1, `missing ${name} job`);
  const next = lines.findIndex((line, index) => index > start && /^  [a-z][\w-]*:$/.test(line));
  return lines.slice(start, next < 0 ? undefined : next).join('\n');
}

test('Name guard installs the full frozen workspace before running quick repository checks', () => {
  const names = job('names');
  assert.match(names, /uses: pnpm\/action-setup@[a-f0-9]{40}/);
  const steps = names.split('\n      - ');
  const runStep = command => steps.findIndex(step => step.split('\n', 1)[0] === `run: ${command}`);
  const install = runStep('pnpm install --frozen-lockfile');
  assert.ok(install > 0);
  for (const command of [
    'node tools/name-guard/name-guard.mjs check',
    'pnpm check:types',
    'node tools/test-runner/check-temp-usage.mjs',
    'node tools/test-runner/run.mjs -- tools/module-boundaries/file-size.test.mjs tools/module-boundaries/scan.test.mjs tools/module-boundaries/entries.test.mjs',
  ]) assert.ok(runStep(command) > install, command);
  assert.ok(steps.findIndex(step => step.includes('node tools/vendored/vendored.mjs verify')) > install);
  assert.doesNotMatch(job('node'), /pnpm check:types/, 'Node tests no longer own the repository-wide type check');
});

test('public build keeps only the producer pin, user-prerequisite and public-build fixture, each ungated', () => {
  const build = job('public-build');
  // The only gate is the shared plan's: public build is planned for every head, drafts included.
  assert.match(build, /^    if: \$\{\{ fromJSON\(needs\.plan\.outputs\.jobs\)\['public-build'\] == 'run' \}\}$/m);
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

test('control-panel groups keep each browser proof capture and drop the never-true browser steps', () => {
  const panel = job('control-panel');
  assert.match(panel, /^          XRB_PROOF_DIR: \$\{\{ runner\.temp \}\}\/panel-ui-proof$/m);
  assert.match(panel, /^          name: panel-ui-proof-\$\{\{ matrix\.group \}\}$/m);
  assert.doesNotMatch(panel, /env\.XRB_TEST_BROWSER == ''/);
});

// Job-level env accepts only github, needs, strategy, matrix, vars, secrets and inputs; a runner reference there fails validation.
test('no job sets a runner context in its job-level env, which would stop the workflow from starting', () => {
  for (const id of Object.keys(config.jobs).concat(['plan', 'footprints', 'required'])) {
    const block = job(id).match(/^    env:\n([\s\S]*?)(?=^    \S|$(?![\s\S]))/m)?.[1] ?? '';
    assert.doesNotMatch(block, /\$\{\{ *runner\./, id);
  }
});

test('the Run wiring launcher is not a CI step; its four files are selected control-panel tests', () => {
  assert.equal(ci.includes('test:run-wiring'), false);
  const { tests, ignore } = config.jobs['control-panel'];
  for (const file of ['desktop-run-presets-browser.test.ts', 'browser-run-presets-browser.test.ts', 'headset-run-presets-browser.test.ts', 'run-declaration-extension-browser.test.ts']) {
    const path = 'packages/control-panel/test/' + file;
    assert.ok(existsSync(new URL('../../' + path, import.meta.url)), file);
    assert.ok(matchesAny(path, tests), `${file} matches the control-panel tests glob`);
    assert.ok(!matchesAny(path, ignore), `${file} is not ignored`);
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
});

test('branch dispatches stay separate from pull-request CI and reruns do not cancel active runs', () => {
  const group = ci.match(/^  group: \$\{\{ (.+) \}\}$/m)?.[1];
  const cancel = ci.match(/^  cancel-in-progress: \$\{\{ (.+) \}\}$/m)?.[1];
  assert.ok(group, 'CI declares its concurrency group');
  assert.ok(cancel, 'CI declares attempt-aware cancellation');
  const firstRun = 53052525207;
  const secondRun = 53030440785;
  const branch = 'inf/make-xrbuild-pull-request-ci-at-least-twice-as-3efb';
  const groupOf = (github, run_id = firstRun) => evaluate(group, { github: { run_id, ...github, event: { repository: { default_branch: 'main' } } } });
  const cancelOf = run_attempt => evaluate(cancel, { github: { run_attempt } });
  const prGroup = groupOf({ event_name: 'pull_request', head_ref: branch });
  const dispatchGroup = groupOf({ event_name: 'workflow_dispatch', ref_name: branch });
  assert.equal(prGroup, `ci-branch-${branch}`);
  assert.equal(dispatchGroup, `ci-dispatch-${branch}`);
  assert.notEqual(dispatchGroup, prGroup, 'a branch dispatch cannot cancel the pull-request run');
  assert.equal(groupOf({ event_name: 'workflow_dispatch', ref_name: branch }, secondRun), dispatchGroup, 'dispatches on this branch share a group');
  for (const event_name of ['push', 'schedule', 'workflow_dispatch']) {
    assert.equal(groupOf({ event_name, ref_name: 'main' }), `ci-run-${firstRun}`, event_name);
    assert.equal(groupOf({ event_name, ref_name: 'main' }, secondRun), `ci-run-${secondRun}`, `${event_name} runs have separate groups`);
  }
  assert.equal(cancelOf(1), true, 'a first attempt can replace an in-progress run in its group');
  for (const run_attempt of [2, 3]) assert.equal(cancelOf(run_attempt), false, `rerun attempt ${run_attempt} cannot cancel an in-progress run`);
});

// Intent: a manual dispatch is only the full run. The shared planner refuses a dispatch that names a failed run, because
// only a re-run of the pull request's own run can replace its CI required, and that re-run saves caches only in the pull
// request's scope. A dispatch input that selected pull request code would test it under main's caches.
test('the manual dispatch takes no inputs, so it can neither ask for the refused retry nor run pull request code', () => {
  const dispatch = ci.match(/^  workflow_dispatch:\n((?: {4,}.*\n)*)/m);
  assert.ok(dispatch, 'CI keeps its manual dispatch for full runs');
  assert.equal(dispatch[1], '', 'the dispatch form offers no retry_run or other input');
});

test('cancelled aggregates skip, while failures and intentional skips still reach the shared required check', () => {
  const required = job('required');
  assert.match(required, /^    name: CI required$/m); // Keep the protected check context unchanged.
  const gate = required.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1];
  assert.equal(gate, "!cancelled() && (github.event_name != 'pull_request' || !github.event.pull_request.draft) && (github.event_name != 'schedule' || needs.plan.result != 'skipped')");
  // This expression uses only the common JS/Actions boolean subset; evaluate the actual workflow gate.
  const runs = new Function('cancelled', 'github', 'needs', `return ${gate};`);
  for (const event of ['pull_request', 'push', 'schedule', 'workflow_dispatch']) {
    for (const plan of ['success', 'skipped']) {
      for (const draft of [false, true]) {
        for (const cancelled of [false, true]) {
          const held = event === 'schedule' && plan === 'skipped';
          assert.equal(runs(() => cancelled, { event_name: event, event: { pull_request: { draft } } }, { plan: { result: plan } }),
            !cancelled && (event !== 'pull_request' || !draft) && !held, `${event}, plan=${plan}, draft=${draft}, cancelled=${cancelled}`);
        }
      }
    }
  }
  // A status function avoids Actions' implicit success() gate: failed needs must still be aggregated.
  assert.doesNotMatch(gate, /always\(\)|success\(\)/);
  assert.deepEqual(gate.match(/needs\.[\w.]+/g), ['needs.plan.result'], 'a held-back scheduled try is the only reason to read needs');
  // The verdict itself (passes only when planned jobs succeeded, skips the rest, fails on a hold) is owned by MyWorkflows.
  assert.match(required, /uses: timurproko\/MyWorkflows\/actions\/ci-required@main/);
});

// The host build is nightly_only: the nightly schedule and a manual dispatch run it, a pull request or a push to main never does.
test('the host build is nightly_only, so a pull request or a push to main never plans it', () => {
  assert.equal(config.jobs.native.nightly_only, true);
  const native = job('native');
  assert.match(native, /needs: \[plan\]/);
  const gate = native.match(/^    if: (.+)$/m)?.[1];
  assert.equal(gate, "${{ fromJSON(needs.plan.outputs.jobs).native == 'run' }}");
  assert.doesNotMatch(ci, /inputs\.native/, 'the host build no longer has its own dispatch input');
  assert.match(ci, /^  workflow_dispatch:$/m);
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
  assert.match(native, /prerequisite-desktop-runner\.exe -- node tools\/test-runner\/run\.mjs --exec -- pnpm host --workspace=\.artifacts\/native-ci --core-only --tests --offline-only(?:\r?\n|$)/);
  for (const file of ['ci.yml', 'ci-lanes.yml']) assert.match(readFileSync(new URL(`../../.github/workflows/${file}`, import.meta.url), 'utf8'), /pnpm host [^\r\n]*--core-only --tests --offline-only/, `${file}: a hosted runner has no supported GPU, so its host tests run offline only`);
  assert.doesNotMatch(native, /-- node packages\/control-panel\/src\/rebuild-host\.ts/);
  const packages = native.indexOf('name: Real Desktop and station first-run packages in both Embed modes');
  const live = native.indexOf('name: Isolated live session SDK browser checks');
  assert.ok(packages >= 0 && live > packages);
  assert.match(native.slice(packages, live), /prerequisite-desktop-runner\.exe -- node tools\/test-runner\/run\.mjs -- [^\n]*prerequisite-built-package\.fixture\.ts/);
});

// The planner's selection is owned by .delivery/ci.json and MyWorkflows; this checks the wiring that reads it.
test('every job is gated by the shared plan, and CI required reads that plan and every job it aggregates', () => {
  for (const name of ['names', 'node', 'control-panel', 'embedded', 'public-build', 'native']) {
    assert.match(job(name), /^    needs: \[plan\]$/m, name);
    assert.match(job(name), /^    if: \$\{\{ fromJSON\(needs\.plan\.outputs\.jobs\)(?:\.[\w-]+|\['[\w-]+'\]) == 'run' \}\}$/m, name);
  }
  const required = job('required');
  assert.match(required, /needs: \[plan, names, node, control-panel, embedded, public-build, native\]/);
  assert.match(required, /plan: \$\{\{ needs\.plan\.outputs\.plan \}\}/);
  assert.match(required, /needs: \$\{\{ toJSON\(needs\) \}\}/);
  assert.match(job('plan'), /uses: timurproko\/MyWorkflows\/actions\/ci-plan@main/);
  assert.match(job('plan'), /fetch-depth: 0/, 'the planner reads the pushed range and history');
  // Every planned job name in .delivery/ci.json has a workflow job of that id.
  for (const id of Object.keys(config.jobs)) assert.match(ci, new RegExp(`^  ${id}:$`, 'm'), id);
});

test('control-panel runs the planner groups through the shared record step with the repository runner', () => {
  const panel = job('control-panel');
  assert.match(panel, /^    needs: \[plan\]$/m);
  assert.match(panel, /^      matrix: \$\{\{ fromJSON\(needs\.plan\.outputs\.matrix\)\['control-panel'\] \}\}$/m);
  assert.match(panel, /uses: timurproko\/MyWorkflows\/actions\/ci-record@main/);
  assert.match(panel, /^          args: --test-concurrency=2 --test-reporter=\.\/tools\/pr-automation\/file-durations-reporter\.mjs --test-reporter-destination=\.artifacts\/file-durations\.json \$\{\{ join\(matrix\.files, ' '\) \}\}$/m);
  for (const step of ['pnpm install --frozen-lockfile', 'cmake --build .artifacts/mesh-supervisor --config Release', 'corepack install']) assert.ok(panel.includes(step), step);
  assert.match(panel, /XRB_TEST_MESH_SUPERVISOR:/);
  // Scratch on the OS drive stalled Chrome's profile writes for seconds and failed a different browser test each run.
  assert.match(panel, /^          XRB_TEST_ROOT: \$\{\{ runner\.temp \}\}\/control-panel$/m);
  assert.ok(job('node').includes('args: pnpm -r --no-bail --if-present --filter !@xr-build/control-panel --filter !@xr-build/panel-bootstrap test'));
});

// Intent: the planner balances groups by a measured duration map.
test('the planner reads the committed duration map, and every control-panel group uploads the durations it measured', () => {
  assert.match(job('plan'), /^        with:\n(?:          #.*\n)*          durations: \.delivery\/control-panel-durations\.json$/m);
  const map = JSON.parse(readFileSync(new URL('../../.delivery/control-panel-durations.json', import.meta.url), 'utf8'));
  for (const [file, seconds] of Object.entries(map)) {
    assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), `${file} is in the duration map but is not a file`);
    assert.ok(seconds > 0, `${file} has no duration`);
  }
  assert.equal(config.durations, undefined, 'the inline durations would be replaced by the map');
  assert.match(job('control-panel'), /^          name: control-panel-durations-\$\{\{ matrix\.group \}\}\n          path: \.artifacts\/file-durations\.json$/m);
});

// Evaluates a workflow ${{ }} expression with the contexts it reads; the expressions tested here use only the subset of
// Actions syntax that is also JavaScript, except a job id with a hyphen after needs., which JavaScript would subtract.
function evaluate(expression, contexts) {
  const format = (text, ...values) => text.replace(/\{(\d)\}/g, (_, i) => values[i]);
  const script = expression.replace(/\bneeds\.([\w-]+)/g, "needs['$1']");
  return new Function('format', ...Object.keys(contexts), `return ${script};`)(format, ...Object.values(contexts));
}

// Intent: a pull request's first run tests only what its change reaches, which needs a footprint map. The map names the
// modules a browser test's page was served and covers the node and embedded test files. A manual dispatch records it as
// the nightly does. A pull request run, a re-run of its failed files included, records none: it tests only part of the map.
test('scheduled and dispatched runs record footprints and served modules; pull requests and pushes record none', () => {
  const panel = job('control-panel');
  const input = name => panel.match(new RegExp(`^          ${name}: \\$\\{\\{ (.+) \\}\\}$`, 'm'))?.[1];
  for (const [event_name, recorded] of [['schedule', true], ['workflow_dispatch', true], ['pull_request', false], ['push', false]]) {
    const contexts = { github: { event_name }, runner: { temp: 'D:/a/_temp' } };
    for (const [name, steps] of [['node', 2], ['control-panel', 1], ['embedded', 1]]) {
      const footprints = [...job(name).matchAll(/^          footprints: \$\{\{ (.+) \}\}$/gm)].map(match => match[1]);
      assert.equal(footprints.length, steps, `${name} has ${steps} recording steps`);
      for (const expression of footprints) assert.equal(evaluate(expression, contexts), recorded ? 'true' : 'false', `${name} on ${event_name}`);
    }
    assert.equal(evaluate(input('runner'), contexts), recorded
      ? 'node tools/pr-automation/served-modules.mjs D:/a/_temp/served-modules.json -- node tools/test-runner/run.mjs --'
      : 'node tools/test-runner/run.mjs --', event_name);
    assert.equal(evaluate(input('browser-modules'), contexts), recorded ? 'D:/a/_temp/served-modules.json' : '', event_name);
  }
  for (const name of ['node', 'embedded']) assert.match(job(name), /^          runner: node tools\/pr-automation\/footprint-command\.mjs$/m, name);
});

test('the footprint merge runs after the test jobs whenever the plan succeeded, even when a test group failed', () => {
  const merge = job('footprints');
  assert.match(merge, /^    needs: \[plan, control-panel, node, embedded\]$/m);
  const gate = merge.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1];
  assert.ok(gate, 'the merge job has its own gate');
  // Without a status function GitHub adds success(): the job then runs only when every job it needs succeeded.
  const runs = (event_name, results, cancelled = false) => {
    const needs = Object.fromEntries(Object.entries(results).map(([id, result]) => [id, { result }]));
    const success = () => !cancelled && Object.values(results).every(result => result === 'success');
    const status = { always: () => true, cancelled: () => cancelled, success, failure: () => !cancelled && Object.values(results).includes('failure') };
    return (/\b(?:always|cancelled|success|failure)\(\)/.test(gate) || success()) && evaluate(gate, { ...status, github: { event_name }, needs });
  };
  const passed = { plan: 'success', 'control-panel': 'success', node: 'success', embedded: 'success' };
  // A scheduled run where one control-panel group failed and every group still uploaded its part.
  const groupFailed = { ...passed, 'control-panel': 'failure' };
  assert.equal(runs('schedule', passed), true);
  assert.equal(runs('workflow_dispatch', passed), true);
  assert.equal(runs('schedule', groupFailed), true);
  assert.equal(runs('workflow_dispatch', { ...groupFailed, node: 'failure', embedded: 'failure' }), true);
  assert.equal(runs('schedule', { plan: 'failure', 'control-panel': 'skipped', node: 'skipped', embedded: 'skipped' }), false);
  assert.equal(runs('schedule', groupFailed, true), false, 'the planner passes over a cancelled run');
  assert.equal(runs('pull_request', passed), false);
  assert.equal(runs('push', passed), false);
});

// Intent: the failed-file retry adoption keeps ordinary and fresh merges on the existing checkout.
// A stale retry passes the planner's receipt unchanged to the only checkout that can reproduce its merge.
test('control-panel uses exactly one checkout for normal CI and each retry path', () => {
  const steps = [...job('control-panel').matchAll(/^      - uses: (\S+)[^\n]*\n((?:^ {8}[^\n]*\n)*)/gm)];
  const checkout = steps.filter(([, action]) => /^(?:actions\/checkout|timurproko\/MyWorkflows\/actions\/ci-retry-checkout)@/.test(action));
  assert.equal(checkout.length, 2);
  const value = (step, key, contexts) => {
    const expression = step[2].match(new RegExp(`^ {8,10}${key}: \\$\\{\\{ (.+) \\}\\}$`, 'm'))?.[1];
    assert.ok(expression, `${step[1]} should read ${key} from the workflow context`);
    return evaluate(expression, contexts);
  };

  const sha = 'd7e7ce8d8a0b8042eff836a5bef12562c5799877';
  const merge = '161aa6eab8155e144930d0a4e0b26828ae85d757';
  const staleBase = 'b79f8cecec3df7297db1b00d61d6fd6b1e406440';
  const staleRetry = JSON.stringify({ merge, staleBase });
  for (const [kind, outputs, action, input, expected] of [
    ['normal', { checkout: '', retry: '' }, 'actions/checkout', 'ref', sha],
    ['fresh', { checkout: merge, retry: JSON.stringify({ merge }) }, 'actions/checkout', 'ref', merge],
    ['stale', { checkout: merge, retry: staleRetry }, 'timurproko/MyWorkflows/actions/ci-retry-checkout', 'retry', staleRetry],
  ]) {
    const contexts = { needs: { plan: { outputs } }, github: { sha }, fromJSON: JSON.parse };
    const enabled = checkout.filter(step => value(step, 'if', contexts));
    assert.deepEqual(enabled.map(step => step[1].split('@')[0]), [action], kind);
    assert.equal(value(enabled[0], input, contexts), expected, kind);
  }
});

// Each group holds many files; the timeout bounds one hung file rather than a normal run.
test('control-panel groups are time-bounded so a hung test file cannot hold a runner for the 6-hour default', () => {
  const jobSettings = job('control-panel').split(/^    steps:/m)[0];
  assert.match(jobSettings, /^    timeout-minutes: 30$/m);
});

test('panel-bootstrap runs alone before the recursive run, which still reports when it fails', () => {
  const node = job('node');
  const alone = node.indexOf("      - id: panel-bootstrap\n        uses: timurproko/MyWorkflows/actions/ci-record@main\n        with:\n          job: node\n          group: panel-bootstrap\n          args: pnpm --filter @xr-build/panel-bootstrap test\n");
  const recursive = node.indexOf("      - if: success() || steps.panel-bootstrap.outcome == 'failure'\n        uses: timurproko/MyWorkflows/actions/ci-record@main");
  assert.ok(alone >= 0, 'panel-bootstrap has its own step');
  assert.ok(recursive > alone, 'the recursive run follows it and also runs after a panel-bootstrap failure');
  assert.ok(node.indexOf('- run: corepack install') < alone, 'Corepack is ready before the timed suite');
  // The step runs the package's own test command, so every panel-bootstrap test still runs once.
  const script = JSON.parse(readFileSync(new URL('../panel-bootstrap/package.json', import.meta.url), 'utf8')).scripts.test;
  assert.equal(script, 'node ../test-runner/run.mjs -- --test-concurrency=1 "test/*.test.mjs"');
});

test('public build runs on drafts and docs-only PRs with only its dev-entry fixture', () => {
  const build = job('public-build');
  assert.match(build, /^    if: \$\{\{ fromJSON\(needs\.plan\.outputs\.jobs\)\['public-build'\] == 'run' \}\}$/m, 'the plan gates public build, with no readiness or path filter of its own');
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
});

test('Node CI prepares the pinned Corepack manager before timed fixtures', () => {
  for (const [name, command] of [['node', 'args: pnpm --filter @xr-build/panel-bootstrap test'], ['node', 'args: pnpm -r --no-bail'], ['control-panel', 'uses: timurproko/MyWorkflows/actions/ci-record@main']]) {
    const steps = job(name);
    const bootstrap = steps.indexOf('- run: corepack install');
    const suites = steps.indexOf(command);
    assert.ok(bootstrap >= 0 && bootstrap < suites, `${name}: populate the separate Corepack cache before running tests`);
  }
  const root = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const embedded = JSON.parse(readFileSync(new URL('../../embedded/package.json', import.meta.url), 'utf8'));
  assert.equal(root.packageManager, embedded.packageManager, 'one bootstrap covers the pinned embedded manager');
});

test('only Embedded public boundaries runs the owner suite and both fixtures', () => {
  assert.doesNotMatch(job('node'), /test:embedded/);
  assert.doesNotMatch(job('control-panel'), /test:embedded/);
  assert.match(job('embedded'), /^    if: \$\{\{ fromJSON\(needs\.plan\.outputs\.jobs\)\.embedded == 'run' \}\}$/m);
  for (const command of ['pnpm install --frozen-lockfile --ignore-scripts', 'pnpm check:types', 'pnpm test:embedded --workspace=.artifacts/embedded-boundary-ci', 'test/native-build.fixture.ts', 'test/embedded-workflows.fixture.ts']) assert.ok(job('embedded').includes(command), command);
  for (const file of ['service-artifacts', 'package-staging', 'project-provider-settings', 'cache-maintenance']) assert.doesNotMatch(job('embedded'), new RegExp(`${file}\\.test\\.ts`));
  assert.doesNotMatch(job('embedded'), /fetch-deps\.mjs|--open|--core-only|lfs: true|secrets\./);
  assert.match(job('embedded'), /XRB_TEST_BROWSER=\$browser" >> \$env:GITHUB_ENV[\s\S]*pnpm test:embedded/);
  const debugOwner = JSON.parse(readFileSync(new URL('../../embedded/plugins/debug/package.json', import.meta.url), 'utf8'));
  const handOwner = JSON.parse(readFileSync(new URL('../../embedded/plugins/input-hands/package.json', import.meta.url), 'utf8'));
  for (const owner of [debugOwner, handOwner]) assert.match(owner.scripts.test, /test\/\*\.test\.ts/, 'moved suites remain in the explicit embedded lane');
  const nativeOwner = readFileSync(new URL('../../embedded/plugins/debug/test/native.test.ts', import.meta.url), 'utf8');
  assert.match(nativeOwner, /skip: !exe/, 'native integration keeps exactly its existing executable condition');
});

// Intent: the native compiler fixture's first panel page in the Embedded job loads within its readiness limit. With its
// scratch at the ProgramData fallback on the OS drive it did not, and the failure left no browser report to read.
test('the embedded fixture step keeps its scratch on the runner temp drive and uploads its browser failure reports', () => {
  const steps = job('embedded').split('\n      - ');
  const fixtures = steps.find(step => step.includes('test/native-build.fixture.ts'));
  assert.ok(fixtures, 'the embedded job runs the native compiler fixture');
  assert.match(fixtures, /^          XRB_TEST_ROOT: \$\{\{ runner\.temp \}\}\/[\w-]+$/m);
  const reports = fixtures.match(/^          XRB_TEST_BROWSER_FAILURE_DIR: (.+)$/m)?.[1];
  assert.ok(reports, 'the fixture step writes browser failure reports');
  const upload = steps.find(step => step.includes('actions/upload-artifact@') && step.includes(`path: ${reports}\n`));
  assert.ok(upload, `an upload step keeps ${reports}`);
  assert.match(upload, /^        if: failure\(\)$/m);
});

// Intent: the Host build and tests job's Chrome steps keep their test scratch, Chrome profiles included, below
// runner.temp, as docs/development.md says; Browser Play's launch step with the runner's Chrome set none and wrote to
// the ProgramData fallback on the OS drive. The native lane copies these steps, which the test above holds equal.
test('every Chrome step of the Host build and tests job keeps its scratch below runner.temp', () => {
  const chrome = job('native').split('\n      - ').filter(step => step.includes('$env:XRB_TEST_BROWSER = $browser'));
  assert.ok(chrome.some(step => step.includes('test/preview-launch-real.fixture.ts')), 'the job runs the Browser launch check with the runner\'s Chrome');
  for (const step of chrome) assert.match(step, /^          XRB_TEST_ROOT: \$\{\{ runner\.temp \}\}\/[\w-]+$/m, step.split('\n', 1)[0]);
});

// Source: the captain's request that the nightly full run be created around 2 AM so it is processed by 6 AM. GitHub may create
// a scheduled run hours late, so the schedule has hourly tries and the shared gate lets only the first one after 2 AM run.
test('the nightly full run is created at the first try after 2 AM Warsaw time, through the shared gate', () => {
  assert.match(ci, /schedule:\n    - cron: '17 0-2,18-23 \* \* \*'\n      timezone: Europe\/Warsaw\n/);
  assert.match(ci, /gate:\n    name: Nightly gate\n    permissions: \{ actions: read, contents: read \}\n    uses: timurproko\/MyWorkflows\/\.github\/workflows\/nightly-gate\.yml@main\n    with: \{ at: "02:00", timezone: Europe\/Warsaw, tools_ref: main \}/);
  assert.match(job('plan'), /^    needs: \[gate\]$/m);
  assert.match(job('required'), /\(github\.event_name != 'schedule' \|\| needs\.plan\.result != 'skipped'\)/, 'a held-back try must not fail CI required');
});

test('only a scheduled default-branch failure automatically enters nightly triage, through the shared reusable workflow', () => {
  assert.match(triage, /github\.event\.workflow_run\.event == 'schedule' && github\.event\.workflow_run\.head_branch == github\.event\.repository\.default_branch/);
  assert.match(triage, /workflows: \[CI\]/);
  // Without queue: max, GitHub may cancel a waiting triage and skip a failing night's triage.
  assert.match(triage, /concurrency:\s*\n\s*group: nightly-triage\s*\n\s*queue: max/);
  assert.match(triage, /uses: timurproko\/MyWorkflows\/\.github\/workflows\/nightly-triage\.yml@main/);
  // The shared input is a string; workflow_run.id is a number, which GitHub's type check rejects without format().
  assert.match(triage, /run_id: \$\{\{ format\('\{0\}', github\.event\.workflow_run\.id \|\| inputs\.run_id\) \}\}/);
  assert.match(triage, /app_id: \$\{\{ vars\.DELIVERY_BOT_APP_ID \}\}/);
  assert.match(triage, /app_private_key: \$\{\{ secrets\.DELIVERY_BOT_PRIVATE_KEY \}\}/);
  assert.doesNotMatch(triage, /nightly-triage\.mjs|nightly-bisect/);
});

test('nightly bisect reuses the shared planner checkout outside the commits under test', () => {
  assert.match(triage, /^      tools_ref: main$/m);
  assert.match(config.bisect_command, /\bXRB_WORKFLOW_HOME="\$GITHUB_WORKSPACE\/tools" /);
});

test('the triage caller grants every permission the shared jobs use: actions write and checks read for Runner recovery, pull-requests write for labelling the draft pull request', () => {
  // A triage run opened its draft pull request and then failed with HTTP 403 labelling it, because this grant held
  // issues: write without pull-requests: write. The shared Runner recovery job asks for actions: write and
  // checks: read; a caller grant without them fails the whole run at startup.
  const grant = triage.replace(/\r\n/g, '\n').match(/^    permissions:\n((?: {6}[a-z-]+: [a-z]+\n)+)/m);
  assert.ok(grant, 'the triage job grants its token explicit permissions');
  assert.deepEqual(grant[1].trim().split(/\n\s*/).sort(), ['actions: write', 'checks: read', 'contents: read', 'issues: write', 'pull-requests: write']);
});

test('every test file named in ci.yml exists, and only the native lane and two guards name a control-panel test outside the control-panel job', () => {
  const guards = ['packages/control-panel/test/prerequisite-producer.test.ts', 'packages/control-panel/test/user-prerequisite.test.ts'];
  const jobs = [...new Set(ci.split(/\r?\n/).filter(line => /^  [a-z][\w-]*:$/.test(line)).map(line => line.trim().slice(0, -1)))];
  let named = 0;
  for (const name of jobs) {
    for (const [file] of job(name).matchAll(/\b((?:packages|embedded|native|tools)\/[\w./@-]+?\.(?:test|fixture)\.(?:ts|mjs))\b/g)) {
      named += 1;
      assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), `${name} names ${file}, which does not exist`);
      if (name === 'native' || !/^packages\/control-panel\/test\/.*\.test\.ts$/.test(file)) continue;
      assert.ok(name === 'public-build' && guards.includes(file), `${file} runs in ${name}; control-panel tests run only in the control-panel job`);
    }
  }
  assert.ok(named > 0, 'the scan found the named test files');
});

// A ready pull request that adds an unarchived OpenSpec change is held by the shared plan; CI required fails on the hold.
test('a ready pull request that adds an unarchived OpenSpec change is held by the plan, and CI required reads the plan', () => {
  assert.match(job('required'), /plan: \$\{\{ needs\.plan\.outputs\.plan \}\}/);
  for (const name of ['node', 'control-panel', 'embedded', 'native']) assert.match(job(name), /fromJSON\(needs\.plan\.outputs\.jobs\)\.[\w-]+ == 'run'|fromJSON\(needs\.plan\.outputs\.jobs\)\['[\w-]+'\] == 'run'/, name);
});

// OpenSpec runs as a step of Name guard, and the readiness and change jobs are gone.
test('OpenSpec runs as a step of Name guard and the separate Changes and Readiness jobs are gone', () => {
  assert.match(job('names'), /uses: timurproko\/MyWorkflows\/actions\/openspec@main/);
  assert.throws(() => job('openspec'), /missing openspec job/);
  assert.doesNotMatch(ci, /^  readiness:$/m);
  assert.doesNotMatch(ci, /^  changes:$/m);
});

// A push to main skips the heavy jobs only when its tree already passed on a merged pull request: the shared planner
// reads that tree and its green run, so the workflow carries no tree step of its own.
test('a push to main is planned by the shared planner, which reads the tested tree and skips it', () => {
  assert.match(job('plan'), /uses: timurproko\/MyWorkflows\/actions\/ci-plan@main/);
  assert.doesNotMatch(ci, /tested-tree/);
});

// The mesh supervisor build is cached on exactly the inputs it is built from.
test('each control-panel group restores the mesh supervisor build by a key over its sources and CMake modules', () => {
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

// Each round goes through a root pnpm script, since embedded plugin panel fixtures start the core's test server with the
// pnpm named in npm_execpath. That script runs tsx files with their package's tsx and every other file through the
// control-panel shards' runner (tools/test-runner/test/files.test.mjs checks its concurrency against the shards').
test('the files lane refuses a missing file and runs the named files through pnpm for every round in one job', () => {
  assert.match(lanes, /for file in \$FILES; do test -f "\$file" \|\| \{ echo "missing test file: \$file" >&2; exit 1; \}; done/);
  assert.match(lanes, /for round in \$\(seq 1 "\$ROUNDS"\); do/);
  assert.match(lanes, /^ {12}pnpm test:files -- \$FILES$/m);
  const { scripts } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(scripts['test:files'], 'node tools/test-runner/files.mjs');
  assert.equal(`${scripts['test:focus']} --`, job('control-panel').match(/\|\| '(node [^']+)' \}\}$/m)[1]);
});

// A hung file in the files lane is stopped and named at the control-panel groups' per-file limit, not left to run to
// the job's timeout.
test('the files lane stops each test file at the control-panel groups\' per-file limit', () => {
  const limit = job('control-panel').match(/^ +XRB_TEST_FILE_LIMIT_MS: '(\d+)'$/m)[1];
  const filesStep = lanes.slice(lanes.indexOf('      - name: Run the named test files back to back\n'));
  assert.match(filesStep, new RegExp(`^ {10}XRB_TEST_FILE_LIMIT_MS: '${limit}'$`, 'm'));
});

// Embedded plugin owner tests named in the files lane throw 'Tests require XRB_PLUGIN_API' at load unless the lane hands
// them the checkout as core and its plugin API entry, the way the host sets both for plugin scripts.
test('the files lane gives embedded plugin tests the checkout as core and its plugin API entry', () => {
  const filesStep = lanes.slice(lanes.indexOf('      - name: Run the named test files back to back\n'));
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const value = name => {
    const line = filesStep.match(new RegExp(`^ {10}${name}: (.+)$`, 'm'));
    assert.ok(line, `the files step sets ${name}`);
    return path.resolve(line[1].replace('${{ github.workspace }}', root));
  };
  assert.equal(value('XRB_CORE'), path.resolve(root));
  const api = value('XRB_PLUGIN_API'), owner = path.join(root, 'packages/plugin-api');
  const { exports } = JSON.parse(readFileSync(path.join(owner, 'package.json'), 'utf8'));
  assert.equal(api, path.join(owner, exports['.']));
  // The resolution each owner test makes at load.
  assert.equal(createRequire(api).resolve('@xr-build/plugin-api/testing-temp'), path.join(owner, exports['./testing-temp']));
});

// The hand-tracking sample's test files stopped at load on ws, three and @mediapipe/tasks-vision in the files lane, which
// installed only the root workspace. The lane installs the sample's own locked dependencies when one of its files is named,
// and nothing more for any other file.
test('the files lane installs the hand-tracking sample\'s dependencies only when one of its files is named', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const start = lanes.indexOf("      - name: Install the hand-tracking sample's dependencies\n");
  assert.ok(start >= 0, 'the files lane has the sample install step');
  assert.ok(start < lanes.indexOf('      - name: Run the named test files back to back\n'), 'the install runs before the rounds');
  const step = lanes.slice(start, lanes.indexOf('\n      - ', start));
  const named = step.match(/^ {8}if: inputs\.lane == 'files' && contains\(inputs\.files, '([^']+)'\)$/m)?.[1];
  const workspace = step.match(/^ {8}working-directory: (\S+)$/m)?.[1];
  // The embedded runner's install: its copied files pass the sample's single-link check, where pnpm's hard links fail it.
  const runner = readFileSync(path.join(root, 'packages/control-panel/src/embedded-inputs.ts'), 'utf8').match(/const install = \[([^\]]+)\];/)[1];
  const args = [...runner.matchAll(/'([^']+)'/g)].map(match => match[1]).join(' ');
  assert.match(args, /--frozen-lockfile/);
  const filter = step.match(new RegExp(`^ {8}run: pnpm ${args.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} --filter (\\S+)$`, 'm'))?.[1];
  assert.ok(named && workspace && filter, 'the step has its condition, workspace and the embedded runner\'s install filtered to one package');
  // pnpm exits 0 and installs nothing when a filter names no package, so the folder must be one of the lock's importers.
  const folder = path.resolve(root, workspace, filter);
  const lock = readFileSync(path.join(root, workspace, 'pnpm-lock.yaml'), 'utf8').replace(/\r\n/g, '\n');
  const importers = lock.slice(lock.indexOf('\nimporters:\n'), lock.indexOf('\npackages:\n'));
  assert.ok(importers.includes(`\n  ${path.relative(path.join(root, workspace), folder).split(path.sep).join('/')}:\n`), 'the filter names a package of the workspace lock');
  const sample = path.relative(root, folder).split(path.sep).join('/') + '/';
  // GitHub's contains() on strings is a case-insensitive substring test.
  const installs = files => files.toLowerCase().includes(named.toLowerCase());
  const tests = readdirSync(path.join(root, 'embedded/plugins'), { recursive: true })
    .map(file => 'embedded/plugins/' + file.split(path.sep).join('/'))
    .filter(file => /\.test\.[cm]?[jt]s$/.test(file) && !file.split('/').includes('node_modules'));
  const inside = tests.filter(file => file.startsWith(sample));
  assert.ok(inside.length > 0 && inside.length < tests.length, 'embedded plugin test files lie on both sides of the sample folder');
  for (const file of tests) assert.equal(installs(file), file.startsWith(sample), file);
  assert.ok(installs(`packages/control-panel/test/hand-session.test.ts ${inside[0]}`), 'one sample file among others installs');
});

test('control-panel selection has no smoke list', () => {
  assert.equal(config.jobs['control-panel'].smoke, undefined);
});

const workflowHome = process.env.XRB_WORKFLOW_HOME;

// Every CI job that runs this file provides the planner, so there a missing checkout fails rather than passing unseen.
test('the shared planner keeps checks and chooses only suites whose tests are reached', {
  skip: !workflowHome && !process.env.CI && 'requires the shared planner checkout in XRB_WORKFLOW_HOME, which CI provides',
}, async () => {
  assert.ok(workflowHome, 'CI runs this test with the shared planner checkout in XRB_WORKFLOW_HOME');
  const { planCi } = await import(pathToFileURL(path.resolve(workflowHome, 'scripts/ci-plan-core.mjs')).href);
  const toolTest = 'tools/pr-automation/ci-policy.test.mjs';
  const nodeTest = 'packages/runtime/test/ai-client.test.ts';
  const nodeSource = 'packages/runtime/src/ai-client.ts';
  const panelTest = 'packages/control-panel/test/app-panel-load-browser.test.ts';
  const embeddedTests = [
    'embedded/plugins/debug/test/module.test.ts',
    'packages/control-panel/test/native-build.fixture.ts',
    'packages/control-panel/test/embedded-workflows.fixture.ts',
  ];
  const repoFiles = [toolTest, nodeTest, nodeSource, panelTest, ...embeddedTests];
  for (const file of repoFiles) assert.ok(existsSync(new URL(`../../${file}`, import.meta.url)), file);
  const plan = (changed, context) => planCi(config, { eventName: 'pull_request', changed, repoFiles, ...context });
  const running = ({ jobs }) => Object.keys(jobs).filter(id => jobs[id].state === 'run').sort();
  const checks = ['names', 'public-build'];
  for (const file of ['docs/ci-build-gates.md', '.delivery/ci.json']) {
    const first = plan([file]);
    assert.equal(first.mode, 'reached', file);
    assert.deepEqual(running(first), checks, file);
  }
  for (const file of [nodeTest, nodeSource]) {
    assert.deepEqual(running(plan([file])), ['names', 'node', 'public-build'], file);
  }
  // A folder-reading test Node tests no longer covers runs in Name guard, which runs on every pull request.
  assert.deepEqual(running(plan([toolTest])), checks, toolTest);
  const nameGuardStep = job('names').split('\n      - ').find(step => step.split(/\s+/).includes(toolTest)) ?? '';
  assert.match(nameGuardStep, /^uses: timurproko\/MyWorkflows\/actions\/ci-record@main$/m, 'Name guard records the planner test failure for nightly bisect');
  assert.match(nameGuardStep, /^          job: names$/m);
  for (const file of embeddedTests) {
    assert.deepEqual(running(plan([file])), ['embedded', 'names', 'public-build'], file);
  }
  const panel = plan([panelTest]);
  assert.deepEqual(running(panel), ['control-panel', ...checks]);
  assert.deepEqual(panel.jobs['control-panel'].files, [panelTest]);
  assert.deepEqual(running(plan([panelTest], { draft: true })), checks);
  assert.deepEqual(running(plan([], { eventName: 'push', push: { greenMode: 'fix' } })), ['names']);
  assert.deepEqual(running(plan([], { eventName: 'schedule' })), Object.keys(config.jobs).sort());
});

test('the failed-test upload is named per group, not by a shard number the planner no longer gives', () => {
  const panel = job('control-panel');
  assert.doesNotMatch(panel, /matrix\.shard/);
  assert.match(panel, /^          name: failed-test-names-control-panel-\$\{\{ matrix\.group \}\}$/m);
});
