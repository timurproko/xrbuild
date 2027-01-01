import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareVersions, nextPublicationVersion } from '../ui/shared/models/package-version.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { withBrowser } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

test('the next publication version follows the highest retained version, including after a rollback', () => {
  assert.equal(nextPublicationVersion(undefined, []), '0.1.0', 'no semantic history suggests 0.1.0');
  assert.equal(nextPublicationVersion(undefined, [null]), '0.1.0', 'a legacy release is not an invented version');
  assert.equal(nextPublicationVersion(undefined, ['0.1.0', '0.3.0', '0.2.0']), '0.3.1');
  assert.equal(nextPublicationVersion('0.3.1', ['0.3.0']), '0.3.1', 'a draft above history is kept');
  assert.equal(nextPublicationVersion('1.0.0', ['0.3.0']), '1.0.0');
  assert.equal(nextPublicationVersion('0.3.0', ['0.3.0']), '0.3.1', 'a published draft advances to the next patch');
  assert.equal(nextPublicationVersion('bad', ['0.3.0']), '0.3.1', 'a malformed draft is replaced by the suggestion');
  assert.equal(compareVersions('0.10.0', '0.9.1'), 1);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
});

// The release workflow binds a requested version to the selected publisher's catalog revision. The browser journeys own
// the actions, confirmation, history order and menus (publication-releases-browser, publication-release-order-browser).
test('a Publish request uses the entered version and current catalog, or suggests the next version', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(server.url, `!!document.xrbConsole`);
    const result = await evaluate(`(async () => {
      const { releaseRequest } = await import('/features/apps/detail/publication.js');
      const project = { id: 'launcher', manifest: { publication: { publisher: 'local' } }, publication: {
        releases: { supported: true, nextVersion: '0.5.2', catalog: { revision: 'local:release-12', liveReleaseId: 'launcher-0.5.1', releases: [{ releaseId: 'launcher-0.5.1', version: '0.5.1' }] } },
      } };
      return [releaseRequest(project, ' 0.6.0 '), releaseRequest(project, ''), releaseRequest({ ...project, publication: { releases: { supported: false } } }, '0.6.0') ?? null];
    })()`);
    assert.deepEqual(result, [{ version: '0.6.0', expectedRevision: 'local:release-12' }, { version: '0.5.2', expectedRevision: 'local:release-12' }, null]);
  });
});

// A verified publication stays visible during catalog lag. Its marker is scoped to the publisher, and the catalog wins
// when it catches up or the completion window ends. No network request or real publication is needed to exercise the read.
test('release history yields a verified completion to the publisher catalog after convergence or expiry', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(server.url, `!!document.xrbConsole`);
    const result = await evaluate(`(async () => {
      const { effectiveReleases } = await import('/features/apps/detail/publication.js');
      const { state } = await import('/features/apps/core.js');
      const project = { id: 'launcher' }, key = ${JSON.stringify('launcher\nlocal')};
      const old = { releaseId: 'launcher-0.5.1', version: '0.5.1' }, published = { releaseId: 'launcher-0.5.2', version: '0.5.2' };
      const catalog = { supported: true, catalog: { revision: 'local:release-12', liveReleaseId: old.releaseId, releases: [old] } };
      const fresh = { supported: true, catalog: { revision: 'local:release-13', liveReleaseId: published.releaseId, releases: [published, old] } };
      const completion = { liveReleaseId: published.releaseId, release: published, expiresMs: Number.POSITIVE_INFINITY };
      state.releaseOverrides.set(key, completion);
      const read = (publisher = 'local', source = catalog) => {
        const history = effectiveReleases(project, publisher, source);
        return [history.liveReleaseId, history.releases.map(r => r.version)];
      };
      const lagging = read(), otherPublisher = read('webxr'), converged = read('local', fresh);
      const afterConvergence = read();
      state.releaseOverrides.set(key, { ...completion, expiresMs: 0 });
      const expired = read();
      return { lagging, otherPublisher, converged, afterConvergence, expired };
    })()`);
    const old = ['launcher-0.5.1', ['0.5.1']];
    assert.deepEqual(result, {
      lagging: ['launcher-0.5.2', ['0.5.1', '0.5.2']], otherPublisher: old,
      converged: ['launcher-0.5.2', ['0.5.2', '0.5.1']], afterConvergence: old, expired: old,
    });
  });
});
