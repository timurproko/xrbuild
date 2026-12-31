import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { barrier, runOperationFixture as fixture } from './run-operation.fixture.ts';

// Source: the review's decoding, gate and launch findings, observed through the real server: the discovery order, the
// refusal and the launch target, not the route table alone. The host start is intercepted, so `started` shows whether a
// launch reached it.

test('the run state reads by its plain segments; an encoded separator in it is no route', async t => {
  const f = await fixture(t);
  const plain = await f.client.request('GET', '/api/run/%73tate');
  assert.equal(plain.status, 200);
  assert.equal(typeof plain.json.phase, 'string', 'the state read answers the run state');
  const joined = await f.client.request('GET', '/api/run%2Fstate');
  assert.equal(joined.status, 404);
  assert.deepEqual(joined.json, { error: 'no route GET /api/run%2Fstate' });
});

// The review's gate finding: discovery is observed at the server's own synchronization call, which the test holds open. A plain
// Stop never synchronizes; the encoded separator alias synchronizes, and the host is stopped only after that synchronization
// completes.
test('the encoded Stop alias waits for discovery to finish before it stops; a plain Stop does not', async t => {
  const f = await fixture(t), order: string[] = [];
  const { panel } = f, synchronize = panel.synchronizePluginServices.bind(panel), stop = panel.runner.stop.bind(panel.runner);
  const entered = barrier(), release = barrier();
  panel.synchronizePluginServices = async (...args: unknown[]) => {
    order.push('synchronize');
    entered.open();
    await release.opened;
    order.push('synchronized');
    return synchronize(...args);
  };
  panel.runner.stop = async (...args: unknown[]) => { order.push('stop'); return stop(...args); };
  const plain = await f.client.request('POST', '/api/run/stop', {});
  assert.equal(plain.status, 200, JSON.stringify(plain.json));
  assert.deepEqual(order, ['stop'], 'a plain Stop bypasses discovery');
  order.length = 0;
  const alias = f.client.request('POST', '/api/run%2Fstop', {});
  await entered.opened;
  assert.deepEqual(order, ['synchronize'], 'the alias is waiting on discovery, and the host is not stopped yet');
  release.open();
  const aliased = await alias;
  assert.equal(aliased.status, 200, JSON.stringify(aliased.json));
  assert.deepEqual(order, ['synchronize', 'synchronized', 'stop'], 'the alias stops the host after discovery finished');
});

// The review's archive finding: an archived target that launches under its plain action is refused behind an encoded slash
// before the action, under each archive prefix, and the refusal never reaches the host. A plain launch of the same target is
// the control, so the refusal is shown to be the separator's and not a missing target.
test('a launch of an archived project launches under its plain action and is refused behind an encoded slash', async t => {
  const f = await fixture(t);
  const dir = path.join(f.workspace, 'projects/archive/vault');
  await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'vault', kind: 'app', entry: 'dist', inputs: ['mouse', 'keyboard'] }));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<html><head></head><body>fixture</body></html>');
  for (const prefix of ['archive', 'workspace:archive']) {
    const base = `/api/projects/${prefix}/vault`;
    const receipt = (await f.client.request('GET', `${base}/portable-run`)).json.receipt;
    assert.ok(receipt, `${prefix}/vault has a Run receipt`);
    const started = f.started.length;
    const refused = await f.client.request('POST', `${base}/%2Frun`, { mode: 'built', receipt });
    assert.equal(refused.status, 404, JSON.stringify(refused.json));
    assert.equal(f.started.length, started, `${prefix}: the refused action never reaches the host`);
    const launched = await f.client.request('POST', `${base}/run`, { mode: 'built', receipt });
    // A launch that needs no build answers with the run state; one that waits answers with its job.
    assert.ok(launched.status === 200 || launched.status === 202, JSON.stringify(launched.json));
    if (launched.status === 202) assert.equal((await f.done(launched.json.id)).state, 'done');
    assert.equal(f.started.length, started + 1, `${prefix}: the plain action starts the run`);
    f.idle();
  }
});
