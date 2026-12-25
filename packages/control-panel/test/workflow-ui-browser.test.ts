import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { copyAppRuntime } from '../src/app-runtime.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { defaultProjectSlug, hasProjectPublishers } from '../ui/shared/models/project-workflow.js';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('default publication slugs exclude catalog origin and archive prefixes', () => {
  for (const id of ['launcher', 'archive/launcher', 'bundled:launcher', 'bundled:archive/launcher', 'workspace:launcher', 'workspace:archive/launcher']) {
    assert.equal(defaultProjectSlug(id), 'launcher', id);
  }
  assert.equal(defaultProjectSlug('bundled:ui-kit'), 'ui-kit');
});

test('Publish visibility uses installed publishers, not configured/stale destinations', () => {
  assert.equal(hasProjectPublishers({}), false);
  assert.equal(hasProjectPublishers({ manifest: { publication: { publisher: 'gone' } }, publication: { publishers: [] } }), false);
  assert.equal(hasProjectPublishers({ publication: { available: false, publishers: [{ name: 'fixture' }] } }), true);
  assert.equal(hasProjectPublishers({ publicationStandalone: { publishers: [] }, publication: { publishers: [{ name: 'stale' }] } }), false);
});

test('empty capability UI hides Publish/All and workflow switches retain the title without flicker', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'workflow-ui' });
  const project = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Stable Sample', kind: 'app', entry: 'dist' }));
  const core = path.join(workspace, 'core');
  await fs.mkdir(path.join(core, 'packages'), { recursive: true });
  await copyAppRuntime(REPO, core, path.join(core, 'packages/runtime'));
  const port = await freePort(), panel = createServer({ repo: core, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  const publisher = { dir: workspace, publisher: { name: 'fixture', origin: 'https://example.test', validate: () => [], status: async () => ({ state: 'unpublished' as const, selectedUrl: '' }), publish: async () => ({}) } };
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    await navigate(panel.url, `!!document.querySelector('[data-surface="display"]')`);
    await evaluate(`localStorage.setItem('panel.surface','publish')`);
    await navigate(panel.url, `!!document.querySelector('[data-surface="display"][aria-selected="true"]')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-surface="publish"], #build-settings [name="publication.publisher"]')`), false);
    assert.equal(await evaluate(`localStorage.getItem('panel.surface')`), 'display');
    for (const query of ['', '?module=all', '?module=missing', '?module=control-panel']) {
      await navigate(`${panel.url}settings/${query}`, `!!document.querySelector('#panel-appearance [name="theme"]')`);
      assert.deepEqual(await evaluate(`({all:!!document.querySelector('[data-settings-filter="all"]'),current:document.querySelector('[data-settings-filter="control-panel"]').getAttribute('aria-current'), count:document.querySelectorAll('[data-settings-filter]').length})`), { all: false, current: 'true', count: 1 });
    }
    // Adding a second settings owner restores All, including disabled modules with inspectable settings.
    await fs.mkdir(path.join(workspace, 'plugins/settings-fixture'), { recursive: true });
    await fs.writeFile(path.join(workspace, 'plugins/settings-fixture/xrb-plugin.json'), JSON.stringify({ title: 'Settings fixture', type: 'input', version: '0.1.0', settings: [{ key: 'debug', label: 'Debug', type: 'boolean', default: false }] }));
    await navigate(`${panel.url}settings/?module=all`, `!!document.querySelector('[data-settings-filter="all"][aria-current="true"]')`);
    assert.equal(await evaluate(`document.querySelectorAll('[data-settings-filter]').length`), 3);
    // The Settings visit can leave a plugin discovery running that reloads services for the new settings owner, and its
    // reload replaces publishers whenever it ends. Wait for it, or run one now, before the fixture publisher goes in.
    await panel.panel.synchronizePluginServices(true);
    panel.panel.publishers = { found: [publisher], problems: [] };
    const title = '#projects [data-id="sample"][aria-current="true"] .name';
    const tabs = '#detail [aria-label="Project workflow"]';
    await navigate(panel.url, `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('[data-surface="publish"]')`);
    assert.equal(await evaluate(`document.querySelector('${title}')?.textContent`), 'Stable Sample');
    // Apps now draws the name in its sidebar, whose list can be redrawn after a workflow save. Only the workflow tab strip must stay mounted.
    await evaluate(`window.fixtureTabs=document.querySelector('${tabs}'); window.fixtureTabsRemoved=false;
      window.fixtureObserver=new MutationObserver(records=>{for(const record of records)for(const node of record.removedNodes)if(node===fixtureTabs || node.contains?.(fixtureTabs))fixtureTabsRemoved=true;});
      fixtureObserver.observe(document.querySelector('#detail'),{childList:true,subtree:true});`);
    for (const surface of ['publish', 'display', 'publish', 'display']) {
      const frames = await evaluate(`new Promise(resolve=>{const frames=[];let start;const tick=time=>{start??=time;
        const title=document.querySelector('${title}'),tabs=document.querySelector('${tabs}');
        frames.push({name:title?.textContent,sameTabs:tabs===fixtureTabs,visible:!!title?.checkVisibility() && !!tabs?.checkVisibility(),top:title?.getBoundingClientRect().top,opacity:title&&getComputedStyle(title).opacity});
        if(time-start<300)requestAnimationFrame(tick);else resolve(frames);};
        document.querySelector('[data-surface="${surface}"]').click();requestAnimationFrame(tick);})`);
      await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`);
      assert.ok(frames.every((frame: any) => frame.name === 'Stable Sample' && frame.sameTabs && frame.visible && frame.opacity === '1'), JSON.stringify(frames));
      assert.ok(Math.max(...frames.map((frame: any) => frame.top)) - Math.min(...frames.map((frame: any) => frame.top)) < 1, 'title stays in place during height easing');
    }
    assert.equal(await evaluate('fixtureTabsRemoved'), false);
    await evaluate('fixtureObserver.disconnect()');
    panel.panel.publishers = { found: [], problems: [] };
    await evaluate(`localStorage.setItem('panel.surface','publish')`);
    await navigate(panel.url, `!!document.querySelector('[data-surface="display"][aria-selected="true"]')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-surface="publish"]')`), false);
  });
});
