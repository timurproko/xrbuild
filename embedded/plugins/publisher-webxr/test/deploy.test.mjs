import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeployment, PAGES_STILL_DEPLOYING } from '../src/deploy.mjs';

const config = { origin: 'https://example.test', repository: 'example/site', branch: 'main', verifyTimeoutMs: 50 };
const commit = 'a'.repeat(40);
/** `status` is a Pages build status, or a function of the milliseconds since the wait started. */
function fixture(options = {}) {
  const calls = [];
  const started = 100000;
  let time = started;
  const api = async (method, route, fields) => {
    calls.push([method, route, fields]);
    if (route.endsWith('/pages')) return { build_type: options.buildType ?? 'legacy', source: { branch: 'main', path: '/' }, cname: 'example.test', html_url: 'https://example.test/', https_enforced: true };
    if (route.includes('/pages/builds?')) {
      if (options.missingBuild) return [];
      const status = typeof options.status === 'function' ? options.status(time - started) : options.status ?? 'built';
      return [{ commit, status, created_at: new Date(started).toISOString() }];
    }
    throw new Error(`unexpected API route: ${route}`);
  };
  const deployment = createDeployment(options.config ?? config, { api, now: () => time, sleep: async () => { time += 5000; } });
  return { calls, deployment, elapsed: () => time - started };
}

test('requires branch-based Pages hosting before publication', async () => {
  const f = fixture({ buildType: 'workflow' });
  await assert.rejects(f.deployment.ready(), /configured branch and folder/);
  assert.ok(!f.calls.some((call) => call[0] === 'POST'));
});

test('waits for the exact publication commit without dispatching a workflow', async () => {
  const f = fixture();
  const result = await f.deployment.deploy(commit);
  assert.equal(result.link, `https://github.com/example/site/commit/${commit}`);
  assert.ok(f.calls.some(([, route]) => route.includes('/pages/builds?')));
  assert.ok(!f.calls.some(([method]) => method === 'POST'));
});

// Bug fixed: Publish timed out and reverted good publications whose Pages build outlasted the Verification timeout
// (default 300 000 ms). The xrbuild.dev homepage build of 24 Dec 2026 (88e6712) took 384 417 ms by the Pages API.
test('a Pages build as slow as the site homepage build is awaited past the Verification timeout', async () => {
  const homepageBuildMs = 384417;
  const f = fixture({ config: { ...config, verifyTimeoutMs: 300000 }, status: (elapsed) => elapsed < homepageBuildMs ? 'building' : 'built' });
  const result = await f.deployment.deploy(commit);
  assert.equal(result.link, `https://github.com/example/site/commit/${commit}`);
  assert.ok(f.elapsed() >= homepageBuildMs, 'the wait lasted until Pages reported the build as built');
});

test('a commit Pages has not finished building when the wait ends is still deploying, not success or failure', async () => {
  for (const options of [{ missingBuild: true }, { status: 'queued' }, { status: 'building' }]) {
    await assert.rejects(fixture(options).deployment.deploy(commit), (error) =>
      error.code === PAGES_STILL_DEPLOYING && /goes live when Pages finishes/.test(error.message), JSON.stringify(options));
  }
});

test('a failed Pages build is not publication success', async () => {
  const f = fixture({ status: 'errored' });
  await assert.rejects(f.deployment.deploy(commit), (error) => /Site deployment failed/.test(error.message) && error.code !== PAGES_STILL_DEPLOYING);
});
