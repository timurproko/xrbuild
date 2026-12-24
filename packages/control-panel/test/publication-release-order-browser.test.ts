import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('release history orders versions by age and marks live and requested releases separately', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'release-order' });
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr', publication: { enabled: true, publisher: 'fixture', id: '55555555-5555-4555-8555-555555555555', slug: 'sample' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const repo = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), panel = createServer({ repo, workspace, port });
  const releases = [
    { releaseId: 'old', version: '9.0.0', digest: 'a'.repeat(64), createdMs: Date.UTC(2024, 0, 1) },
    { releaseId: 'new', version: '1.0.0', digest: 'b'.repeat(64), createdMs: Date.UTC(2024, 2, 1), url: 'https://example.test/releases/new/' },
    { releaseId: 'legacy', version: null, digest: 'c'.repeat(64), createdMs: Date.UTC(2024, 1, 1), url: 'https://example.test/releases/legacy/' },
  ];
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  panel.panel.publishers = { found: [{ dir: workspace, publisher: {
    name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'published', selectedUrl: 'https://example.test/apps/sample/', deployedUrl: 'https://example.test/apps/sample/', deployedSlug: 'sample' }),
    publish: async () => ({}), unpublish: async () => ({}),
    releases: { catalog: async () => ({ revision: 'release-order-1', releases, liveReleaseId: 'new', requestedReleaseId: 'legacy', legacyLive: false }),
      publish: async ({ version }: { version: string }) => ({ releaseId: 'new', version }),
      activate: async ({ releaseId }: { releaseId: string }) => ({ releaseId, version: releases.find(release => release.releaseId === releaseId)?.version ?? null }),
      delete: async () => ({}) },
  } }], problems: [] };
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (condition: string) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
        assert.fail(condition);
      };
      await navigate(panel.url, `!!document.querySelector('[data-id="sample"]')`);
      await evaluate(`document.querySelector('[data-id="sample"]').click(); document.querySelector('[data-surface="publish"]').click()`);
      await until(`!!document.querySelector('[name="publication.live"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`);
      await evaluate(`document.querySelector('[name="publication.live"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      await until(`document.querySelectorAll('.dropdown-list [role="option"]').length === 3`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(option => ({ label: option.querySelector('.xrb-option-label').textContent, ok: !!option.querySelector('.xrb-status-dot.ok'), warn: !!option.querySelector('.xrb-status-dot.warn'), detail: !!option.querySelector('.xrb-option-detail')?.textContent }))`), [
        { label: '1.0.0', ok: true, warn: false, detail: true },
        { label: 'Legacy (unversioned)', ok: false, warn: true, detail: true },
        { label: '9.0.0', ok: false, warn: false, detail: true },
      ]);
    });
  } finally { await panel.close(); }
});
