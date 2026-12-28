import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

interface Release { releaseId: string; version: string | null; digest: string; createdMs: number; url?: string }

test('release-capable publishing: Update, version bumps, history, Make live, legacy, Unpublish and responsive keyboard use', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'publication-releases-ui' });
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  const manifest = { name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'fixture', id: '55555555-5555-4555-8555-555555555555', slug: 'sample' } };
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify(manifest));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo: root, workspace, port });
  onTeardown(t, () => panel.close());
  const store = { releases: [] as Release[], live: null as string | null, requested: null as string | null, legacy: false, publishes: 0, activations: 0, removals: 0, deletions: 0, failDelete: '' };
  const revision = () => JSON.stringify([store.releases.map(r => r.releaseId), store.live, store.requested]).length.toString(36) + ':' + store.releases.length + ':' + (store.live ?? '-');
  const url = 'https://example.test/apps/sample/';
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  panel.panel.publishers = { found: [{ dir: workspace, publisher: {
    name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => { const live = store.live !== null || store.legacy; return { state: live ? 'published' : 'unpublished', selectedUrl: url, ...(live ? { deployedUrl: url, deployedSlug: 'sample' } : {}) }; },
    publish: async () => { throw new Error('legacy publish must not be used'); },
    unpublish: async () => { await sleep(150); store.live = null; store.legacy = false; store.requested = null; store.removals++; return {}; },
    releases: {
      catalog: async () => ({ revision: revision(), releases: store.releases.map(r => ({ ...r })), requestedReleaseId: store.requested, liveReleaseId: store.live, legacyLive: store.legacy && store.live === null }),
      publish: async (o) => { await sleep(800); if (o.expectedRevision !== revision()) throw new Error('stale release decision'); const release = { releaseId: `rel-${store.releases.length + 1}`, version: o.version, digest: 'a'.repeat(64), createdMs: Date.now() + store.releases.length, url: `https://example.test/.app-releases/rel-${store.releases.length + 1}/` }; store.releases.push(release); store.live = store.requested = release.releaseId; store.legacy = false; store.publishes++; return { url, releaseId: release.releaseId, version: o.version }; },
      activate: async (o) => { await sleep(800); if (o.expectedRevision !== revision()) throw new Error('stale release decision'); const release = store.releases.find(r => r.releaseId === o.releaseId)!; store.live = store.requested = release.releaseId; store.activations++; return { url, releaseId: release.releaseId, version: release.version }; },
      delete: async (o) => { await sleep(800); if (store.failDelete) throw new Error(store.failDelete); if (o.expectedRevision !== revision()) throw new Error('stale release decision'); if (o.releaseId === store.live || o.releaseId === store.requested) throw new Error('release is deployed'); store.releases = store.releases.filter(r => r.releaseId !== o.releaseId); store.deletions++; return {}; },
    },
  } }, { dir: workspace, publisher: {
    // A second, legacy destination that is always live: the hero must list both once the first one is published.
    name: 'other', origin: 'https://other.example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'published', selectedUrl: 'https://other.example.test/apps/sample/', deployedUrl: 'https://other.example.test/apps/sample/', deployedSlug: 'sample' }),
    publish: async () => ({}), unpublish: async () => ({}),
  } }], problems: [] };
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    assert.equal((await fetch(`${panel.url}preview/sample/`)).status, 200, 'the preview finalizes a current browser build');
    await withBrowser(async ({ send, evaluate, navigate }) => {
      const until = async (expression: string, what = expression) => { for (let i = 0; i < 80; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(what + '\n' + await evaluate(`document.querySelector('#detail').innerText`)); };
      const show = async () => { await navigate(panel.url, `!!document.querySelector('[data-surface="publish"]') && !document.body.classList.contains('workspace-pending')`); await sleep(150);
        // The sample app, not the first one in the list.
        await evaluate(`document.querySelector('[data-id="sample"]')?.click()`); await until(`document.querySelector('[data-id="sample"]')?.getAttribute('aria-current') === 'true'`, 'the sample app is selected');
        await evaluate(`document.querySelector('[data-surface="publish"]').click()`); await until(`!!document.querySelector('[name="publication.version"]')`); };
      const key = async (name: string, code = name, keyCode = 0) => {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode: keyCode, ...(name === 'Enter' ? { text: '\r' } : {}) });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode: keyCode });
      };
      const versionValue = () => evaluate(`document.querySelector('[name="publication.version"]').value`);
      // Live version: a read-only label without history, otherwise the shared dropdown over every retained release.
      const liveBtn = "document.querySelector('[name=\"publication.live\"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')";
      const liveExpr = (v: string) => `((document.querySelector('.publication-live')?.value ?? ${liveBtn}?.querySelector('.ds-option-label')?.textContent ?? '') === ${JSON.stringify(v)})`;
      const liveText = () => evaluate(`document.querySelector('.publication-live')?.value ?? ${liveBtn}?.querySelector('.ds-option-label')?.textContent ?? ''`);
      const openLive = async () => { await evaluate(`${liveBtn}.click()`); await until(`!!document.querySelector('.dropdown-list [role="option"]')`, 'Live version opens'); };
      const liveList = async () => { if (!(await evaluate(`!!${liveBtn}`))) return []; await openLive(); const list = await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(o => ({ version: o.querySelector('.ds-option-label').textContent, live: !!o.querySelector('.ds-status-dot.ok'), detail: o.querySelector('.ds-option-detail')?.textContent ?? '' }))`); await key('Escape', 'Escape', 27); await until(`!document.querySelector('.dropdown-list')`); return list; };
      const chooseLive = async (index: number) => { await openLive(); await evaluate(`document.querySelectorAll('.dropdown-list [role="option"]')[${index}].click()`); };
      // A version's own menu (Open…, Delete): right-click the Live version field, or an entry of its open list.
      const releaseMenuAt = (target: string) => evaluate(`{ const t = ${target}; const r = t.getBoundingClientRect(); t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.top + 5 })); }`);
      const releaseMenuItem = (act: string) => `document.querySelector('#release-menu:not([hidden]) [data-act="${act}"]')`;
      const deleteFromMenu = async () => { await releaseMenuAt(liveBtn); await until(`!!${releaseMenuItem('delete-release')}`, 'the version menu opens'); await evaluate(`${releaseMenuItem('delete-release')}.click()`); };
      const unpublishButton = (publisher: string) => `document.querySelector('#publication-live-list .publication-live-unpublish[data-publisher="${publisher}"]')`;
      const openVersionMenu = () => evaluate(`{ const i = document.querySelector('[name="publication.version"]'); const r = i.getBoundingClientRect(); i.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.bottom - 5 })); }`);
      // The panel may be mid-write: an unreadable manifest is "not yet", not a failure.
      const savedVersion = async () => { try { return JSON.parse(await fs.readFile(path.join(project, 'xrb-project.json'), 'utf8')).publication.versions?.fixture; } catch { return undefined; } };

      await show();
      await until(`!!document.querySelector('#act-publish:not(:disabled)')`);
      assert.equal(await versionValue(), '0.1.0', 'no history suggests 0.1.0');
      assert.equal(await evaluate(`!!document.querySelector('#act-unpublish, #publication-live-list .publication-live-unpublish[data-publisher="fixture"]')`), false, 'nothing to unpublish yet');
      assert.equal(await evaluate(`!!${liveBtn}`), false, 'no history, no dropdown');
      assert.equal(await liveText(), 'Not live');
      assert.equal(await evaluate(`(() => { const row = document.querySelector('#act-publish')?.closest('.project-actions'), siblings = [...(row?.parentElement?.children ?? [])];
        return !!row?.parentElement?.matches('.project-surface-content') && siblings.slice(siblings.indexOf(row) + 1).every(e => e.matches('.publication-live-section')); })()`), true, 'the primary action sits below all surface content, with only the Live list after it, as Builds follows the Build actions');

      // Patch/Minor/Major from the field's context menu: it opens with Patch focused; Enter commits the draft.
      await openVersionMenu();
      await until(`!document.querySelector('#version-menu').hidden && document.activeElement?.dataset.versionBump === 'patch'`, 'menu opens with Patch focused');
      assert.equal(await evaluate(`document.querySelector('#version-menu [data-version-bump="minor"] .version-next').textContent`), '0.2.0');
      await key('Enter', 'Enter', 13);
      await until(`document.querySelector('[name="publication.version"]').value === '0.1.1'`);
      await until(`document.querySelector('#version-menu').hidden`);
      for (let i = 0; i < 30 && (await savedVersion()) !== '0.1.1'; i++) await sleep(100);
      assert.equal(await savedVersion(), '0.1.1', 'the draft is saved per publisher');
      assert.equal(store.publishes, 0, 'bumping publishes nothing');
      await sleep(500);  // the save's project refresh repaints the surface; a scroll from that repaint closes open menus
      await openVersionMenu();
      await until(`!document.querySelector('#version-menu').hidden`);
      await evaluate(`document.querySelector('#version-menu [data-version-bump="major"]').click()`);
      await until(`document.querySelector('[name="publication.version"]').value === '1.0.0'`);
      // The file can hold the version before the panel's save of it ends (an unchanged version is saved again): the field
      // stays disabled, and Publish with it, until that save and its project refresh end.
      const settle = async (version: string) => { for (let i = 0; i < 30 && (await savedVersion()) !== version; i++) await sleep(100); assert.equal(await savedVersion(), version);
        await until(`!document.querySelector('[name="publication.version"]').disabled && !document.querySelector('.publication-version .version-field[aria-busy]')`, 'the version save ends'); await sleep(500); };
      await settle('1.0.0');
      const type = (value: string) => evaluate(`{ const i = document.querySelector('[name="publication.version"]'); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('change', { bubbles: true })); }`);
      await type('0.5.0');
      await settle('0.5.0');
      await type('abc');
      await until(`document.querySelector('[name="publication.version"]').getAttribute('aria-invalid') === 'true'`, 'malformed draft shows an inline error');
      assert.equal(await evaluate(`document.querySelector('#ask').open`), false, 'no error dialog for an inline field error');
      assert.equal(await savedVersion(), '0.5.0', 'a malformed draft is not saved');
      await type('0.5.0');
      await until(`document.querySelector('[name="publication.version"]').getAttribute('aria-invalid') !== 'true'`);
      await settle('0.5.0');

      // Publish: the running operation keeps its name; completion switches to Update with the Live marker.
      await until(`!!document.querySelector('#act-publish:not(:disabled)')`, 'Publish is enabled once the version save ends');
      await evaluate(`document.querySelector('#act-publish').click()`);
      await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Publish 0.5.0 version?'`, 'publishing a new version asks first');
      assert.equal(await evaluate(`document.querySelector('#ask-message').textContent`), `Sample will be built from your current source at
${url}`, 'the title carries the version; the address ends the message on its own line, with no full stop');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('#ask-message .ask-address')).whiteSpace`), 'nowrap', 'the address is never broken');
      await evaluate(`document.querySelector('#ask-ok').click()`);
      // A publish ends in its job dialog with the live version and address; closing it is the person's choice.
      const closePublished = async () => { await until(`document.querySelector('#job-progress').open && document.querySelector('#job-progress-title').textContent.includes('Published')`, 'the publish ends in its dialog'); await evaluate(`document.querySelector('#job-progress-close').click()`); await until(`!document.querySelector('#job-progress').open`); };
      // A busy action keeps its label and is disabled, the row keeps its buttons and shows no spinner of its own: the status
      // bar's spinner label (the publication job's "Publishing") is the one place that shows it runs. A Delete from a
      // version's menu has no button: Activate waits, disabled, not busy.
      const busyRow = (id: string, label: string, status: string, others: string[] = [], busy = true) => `(() => {
        const button = document.querySelector('#${id}'), row = button?.closest('.project-actions');
        if (!button || (button.getAttribute('aria-busy') === 'true') !== ${busy} || !button.disabled || button.textContent.trim() !== ${JSON.stringify(label)}) return false;
        if (row?.querySelector('.ds-busy-after')) return false;
        const working = document.querySelector('[data-status-working]');
        if (!working || working.hidden || working.textContent.trim() !== ${JSON.stringify(status)}) return false;
        return ${JSON.stringify(others)}.every(other => document.querySelector('#' + other)?.disabled === true);
      })()`;
      await until(busyRow('act-publish', 'Publish', 'Publishing'), 'Publish keeps its label, disabled, and the status bar shows Publishing');
      assert.equal(await evaluate(`document.querySelector('[name="publication.version"]').disabled`), true, 'version editing is locked during publication');
      await until(`!!document.querySelector('#act-update:not(:disabled)')`);
      await closePublished();
      assert.equal(store.publishes, 1);
      assert.equal(await evaluate(`!!document.querySelector('#act-unpublish')`), false, 'the form has no Unpublish: the action row is Publish alone');
      assert.equal(await evaluate(`[...document.querySelector('#act-update').closest('.project-actions').querySelectorAll('button')].map(b => b.id).join()`), 'act-update', 'with the live version chosen the action row is Publish only');
      await until(liveExpr('0.5.0'));
      assert.deepEqual((await liveList()).map((r: any) => [r.version, r.live, r.detail.length > 0]), [['0.5.0', true, true]], 'the dropdown lists the release with the live mark and its creation time');
      await until(`!!document.querySelector('[name="publication.publisher"]').closest('.dropdown').querySelector('.dropdown-btn .ds-status-dot.ok')`, 'the published destination shows a green dot in the Publisher field');
      // The Live list's address is the one way to open the app: no separate open icon, nothing in the header.
      assert.equal(await evaluate(`!!document.querySelector('#open-live')`), false, 'no separate open icon: the address is the one way to open the app');
      assert.equal(await evaluate(`!!document.querySelector('#publication-links, #publication-address, .publication-hero-link')`), false, 'the header shows no address');
      assert.ok(await evaluate(`document.querySelector('#publication-live-list .publication-live-link')?.dataset.tooltip`), 'the address keeps a tooltip');
      assert.equal(await evaluate(`document.querySelector('#publication-live-list .publication-live-link').tabIndex`), 0, 'the address is reachable with the keyboard');
      await evaluate(`document.querySelector('[name="publication.publisher"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list [role="option"] .ds-status-dot.ok')`, 'the published destination shows a green dot in the option list');
      await key('Escape', 'Escape', 27);
      await until(`!document.querySelector('.dropdown-list')`);
      await until(`document.querySelector('[name="publication.version"]').value === '0.5.1'`, 'success suggests the next patch');
      // Two live destinations: the Live list has a served row for each, selected publisher first.
      await until(`document.querySelector('#publication-live-title .ds-tab-count')?.textContent.trim() === '2'`, 'the Live heading counts live destinations');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#publication-live-list .item')].map(row => { const a = row.querySelector('.publication-live-link'); return [a.href, a.target, row.classList.contains('tone-ok')]; })`), [[url, '_blank', true], ['https://other.example.test/apps/sample/', '_blank', true]], 'every live destination is a new-tab link, selected publisher first');

      // Update in place: no Unpublish, the previous release is retained and the Live marker moves after verification.
      assert.equal(await evaluate(`document.querySelector('#act-update').textContent.trim()`), 'Publish', 'an update in place still reads Publish');
      await until(`!!document.querySelector('#act-update:not(:disabled)')`, 'Publish is enabled before it is clicked');
      await evaluate(`document.querySelector('#act-update').click()`);
      await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Publish 0.5.1 version?'`);
      assert.equal(await evaluate(`document.querySelector('#ask-message').textContent`), `Sample will be built from your current source at
${url}`, 'every publish asks in the same sentence');
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(busyRow('act-update', 'Publish', 'Publishing'), 'an update keeps Publish in place, disabled, and the status bar shows Publishing');
      assert.equal(await liveText(), '0.5.0', 'the previous live version holds until verification');
      await until(`!!document.querySelector('#act-update:not(:disabled)') && ${liveExpr('0.5.1')}`);
      await closePublished();
      assert.equal(store.removals, 0, 'Update never unpublishes');
      assert.deepEqual((await liveList()).map((r: any) => [r.version, r.live]), [['0.5.1', true], ['0.5.0', false]], 'newest first, only the verified release marked');
      assert.equal(await evaluate(`document.querySelector('#publication-live-list .publication-live-link').href`), url, 'the canonical URL is unchanged');
      assert.match(await evaluate(`document.querySelector('#publication-live-list .item .title').textContent`), /^\S.* · 0\.5\.1( · .+ ago)?$/, 'the row names the publisher and the new live version (and its age when the publisher records it)');

      // Make live: cancel changes nothing; confirmation deploys the retained release without rebuilding.
      await chooseLive(1);
      await until(`!!document.querySelector('#act-make-live')`, 'choosing a release inspects it: Activate appears, nothing deploys');
      assert.equal(await evaluate(`[...document.querySelector('#act-make-live').closest('.project-actions').querySelectorAll('button, a')].map(b => b.id).join()`), 'act-make-live', 'an older version\'s action row is Activate only');
      assert.equal(await evaluate(`!!document.querySelector('#act-delete-release, #open-inspected')`), false, 'Open and Delete are the version\'s menu, not buttons');
      // The chosen version's menu: Open… opens that version in a new tab; Delete is the danger item, enabled for a retained one.
      await releaseMenuAt(liveBtn);
      await until(`!!${releaseMenuItem('open-release')}`, 'right-click on the chosen version opens its menu');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#release-menu [role="menuitem"]')].map(b => [b.textContent, b.classList.contains('danger-item'), !!b.disabled || b.hidden])`), [['Open…', false, false], ['Delete', true, false]], 'Open… and Delete (danger), both available for a retained version');
      assert.deepEqual(await evaluate(`(a => [a.tagName, a.href, a.target, a.rel])(${releaseMenuItem('open-release')})`), ['A', 'https://example.test/.app-releases/rel-1/', '_blank', 'noopener'], 'Open… is a new-tab link to that version');
      // Following the link is the browser's; the test only checks that choosing it closes the menu.
      await evaluate(`(a => { a.addEventListener('click', e => e.preventDefault(), { once: true }); a.click(); })(${releaseMenuItem('open-release')})`);
      assert.equal(await evaluate(`document.querySelector('#release-menu').hidden`), true, 'the menu closes after a choice');
      // An entry of the open list has the same menu; the live entry cannot be deleted.
      await openLive();
      await releaseMenuAt(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.querySelector('.ds-status-dot.ok'))`);
      await until(`!!${releaseMenuItem('delete-release')}`, 'right-click on a list entry opens its menu');
      assert.equal(await evaluate(`${releaseMenuItem('delete-release')}.disabled`), true, 'the live version cannot be deleted');
      await key('Escape', 'Escape', 27);
      await until(`document.querySelector('#release-menu').hidden`);
      if (await evaluate(`!!document.querySelector('.dropdown-list')`)) { await key('Escape', 'Escape', 27); await until(`!document.querySelector('.dropdown-list')`); }
      // The keyboard path to the same menu: the context-menu key on the field focuses its first item.
      // A background redraw can take the focus between focus() and the key press; focus and press again if so.
      for (let attempt = 0; attempt < 5 && !(await evaluate(`!!${releaseMenuItem('open-release')}`)); attempt++) {
        await evaluate(`${liveBtn}.focus()`);
        await key('ContextMenu', 'ContextMenu', 93);
        for (let i = 0; i < 10 && !(await evaluate(`!!${releaseMenuItem('open-release')}`)); i++) await sleep(100);
      }
      await until(`document.activeElement === ${releaseMenuItem('open-release')}`, 'the context-menu key opens the version menu with its first item focused');
      await key('Escape', 'Escape', 27);
      await until(`document.querySelector('#release-menu').hidden && document.activeElement === ${liveBtn}`, 'Escape closes it and returns to the field');
      assert.equal(await evaluate(`!!document.querySelector('#act-preview-release')`), false, 'Preview left the action row: the identity-row link opens the archive');
      assert.equal(await evaluate(`!!document.querySelector('#act-update') || !!document.querySelector('#act-unpublish')`), false, 'Update and Unpublish step aside while inspecting');
      assert.equal(await evaluate(`document.querySelector('[name="publication.version"]').disabled`), true, 'Next version is disabled while inspecting: no new version is being published');
      assert.equal(store.activations, 0, 'choosing deploys nothing');
      await until(`!!document.querySelector('#act-make-live:not(:disabled)')`, 'Activate is enabled before it is clicked');
      await evaluate(`document.querySelector('#act-make-live').click()`);
      await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Activate 0.5.0 version?'`);
      assert.equal(await evaluate(`document.querySelector('#ask-message').textContent`), `The saved 0.5.0 build is used as it was published before; nothing is rebuilt from your current source. Sample replaces 0.5.1, which is live now at\n${url}`, 'the address ends the question on its own line, with no full stop');
      await evaluate(`document.querySelector('#ask-cancel').click()`);
      await until(`!document.querySelector('#ask').open`);
      await sleep(200);
      assert.equal(store.activations, 0, 'cancel deploys nothing');
      await until(`!!document.querySelector('#act-make-live')`, 'cancel keeps the inspection');
      assert.equal(await liveText(), '0.5.0', 'the inspected release stays chosen');
      await until(`!!document.querySelector('#act-make-live:not(:disabled)')`, 'Activate is enabled before it is clicked');
      await evaluate(`document.querySelector('#act-make-live').click()`);
      await until(`document.querySelector('#ask').open`);
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(busyRow('act-make-live', 'Activate', 'Publishing'), 'Activate stays, disabled, and the status bar shows Publishing');
      assert.equal(await evaluate(`${liveBtn}.disabled`), true, 'Live version is locked while a version is activated');
      assert.equal(await liveText(), '0.5.0', 'Live version still shows the version being activated');
      // Focus moved to Live version within a moment of the job's end stays there: only a change of saved state remakes the
      // card's form, and the job's end has made its one redraw by then.
      assert.equal(await evaluate(`new Promise((resolve) => {
        const started = performance.now();
        const tick = () => {
          if (${liveExpr('0.5.0')} && document.querySelector('#act-update:not(:disabled)')) {
            ${liveBtn}.focus();
            setTimeout(() => resolve(document.activeElement === ${liveBtn}), 600);
          } else if (performance.now() - started > 8000) resolve('the activation did not end');
          else setTimeout(tick, 10);
        };
        tick();
      })`), true, 'keyboard focus on Live version survives the end of the activation');
      assert.equal(store.activations, 1);
      assert.equal(store.publishes, 2, 'activation does not rebuild or republish');
      assert.deepEqual((await liveList()).map((r: any) => [r.version, r.live]), [['0.5.1', false], ['0.5.0', true]]);
      assert.equal(await versionValue(), '0.5.2', 'after a rollback the next version still follows the highest retained version');

      // A decision made against outdated history (it changes while the question is open) is refused and the history refreshes.
      await until(`!!document.querySelector('#act-update:not(:disabled)')`, 'Publish is enabled before it is clicked');
      await evaluate(`document.querySelector('#act-update').click()`);
      await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Publish 0.5.2 version?'`);
      store.releases.push({ releaseId: 'rel-9', version: '0.9.0', digest: 'b'.repeat(64), createdMs: Date.now() + 10 });
      await evaluate(`document.querySelector('#ask-ok').click()`);
      try { await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Release list updated'`); }
      catch (error) { throw new Error(`stale flow: ${await evaluate(`document.querySelector('#ask').open + ' | ' + document.querySelector('#ask-title').textContent + ' | ' + document.querySelector('#ask-message').textContent + ' | ' + (document.querySelector('[data-error-details]')?.textContent ?? '')`)}\n${(error as Error).message.slice(0, 300)}`); }
      await evaluate(`document.querySelector('#ask-close').click()`);
      for (let i = 0; i < 40 && (await liveList()).length !== 3; i++) await sleep(100);
      assert.equal((await liveList()).length, 3, 'history refreshed after the conflict');
      assert.equal(store.publishes, 2, 'no deployment from a stale decision');
      await until(`document.querySelector('[name="publication.version"]').value === '0.9.1'`, 'the suggestion follows the refreshed history');

      // Narrow layout, dark theme and keyboard reach of Make live.
      // The panel's narrow breakpoint (720px) stacks the publication fields beside the fixed project list.
      await send('Emulation.setDeviceMetricsOverride', { width: 720, height: 900, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
      await sleep(200);
      assert.equal(await evaluate(`{ const s = document.querySelector('.publication-fields'); s.scrollWidth <= s.clientWidth + 1; }`), true, 'the publication section does not overflow at the narrow breakpoint');
      const narrowRects = await evaluate(`{ const d = document.querySelector('#detail').getBoundingClientRect(); JSON.stringify({ detail: [d.left, d.right], controls: [...document.querySelectorAll('[name="publication.version"], .publication-version .dropdown-btn')].map(b => { const r = b.getBoundingClientRect(); return [b.id || b.className, r.left, r.right, b.offsetWidth]; }) }); }`);
      assert.equal(await evaluate(`{ const d = document.querySelector('#detail').getBoundingClientRect(); [...document.querySelectorAll('[name="publication.version"], .publication-version .dropdown-btn')].every(b => { const r = b.getBoundingClientRect(); return b.offsetWidth > 0 && r.right <= d.right + 1 && r.left >= d.left - 1; }); }`), true, `version and Make live controls stay inside the detail panel when narrow: ${narrowRects}`);
      const darkBackground = await evaluate(`getComputedStyle(document.querySelector('.publication-version .dropdown-btn')).backgroundColor`);
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      await sleep(200);
      assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('.publication-version .dropdown-btn')).backgroundColor`), darkBackground, 'rows follow the theme tokens');
      await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
      // A background project refresh can repaint the field under the first key press; focus and press again if so.
      for (let attempt = 0; attempt < 5 && !(await evaluate(`!!document.querySelector('.dropdown-list [role="option"]')`)); attempt++) {
        await evaluate(`${liveBtn}.focus()`);
        await key('ArrowDown', 'ArrowDown', 40);
        await sleep(300);
      }
      await until(`!!document.querySelector('.dropdown-list [role="option"]')`, 'keyboard opens Live version');
      await key('ArrowDown', 'ArrowDown', 40);
      await key('Enter', 'Enter', 13);
      await until(`!!document.querySelector('#act-make-live')`, 'keyboard choice inspects the release');
      // A background redraw can take the focus between focus() and the key press; focus and press again if so.
      for (let attempt = 0; attempt < 5 && !(await evaluate(`document.querySelector('#ask').open`)); attempt++) {
        await evaluate(`document.querySelector('#act-make-live').focus()`);
        await key('Enter', 'Enter', 13);
        for (let i = 0; i < 20 && !(await evaluate(`document.querySelector('#ask').open`)); i++) await sleep(100);
      }
      await until(`document.querySelector('#ask').open`, 'keyboard opens the confirmation');
      await key('Escape', 'Escape', 27);
      await until(`!document.querySelector('#ask').open`);
      await chooseLive(2);
      await until(`!!document.querySelector('#act-update') && !document.querySelector('#act-make-live')`, 'choosing the live release again ends the inspection');

      // Unpublish is the Live row's button; it keeps history: no Live marker, every release stays available for Make live.
      assert.equal(await evaluate(`getComputedStyle(${unpublishButton('fixture')}).opacity`), '0', 'the row button is hidden until hover or focus');
      // A background redraw can replace the row; focus again on each check.
      await until(`(b => { if (document.activeElement !== b) b.focus(); return document.activeElement === b && getComputedStyle(b).opacity === '1'; })(${unpublishButton('fixture')})`, 'keyboard focus shows it');
      await evaluate(`${unpublishButton('fixture')}.click()`);
      await until(`document.querySelector('#ask').open`);
      assert.equal(await evaluate(`document.querySelector('#ask-title').textContent`), 'Unpublish WebXR app?');
      assert.match(await evaluate(`document.querySelector('#ask-message').textContent`), /Retained releases stay available to activate again/);
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(`!!document.querySelector('#act-publish:not(:disabled)')`);
      await until(`!document.querySelector('#publication-live-list .publication-live-unpublish[data-publisher="fixture"]')`, 'the row leaves once unpublished');
      assert.equal(store.removals, 1);
      await until(liveExpr('Not live'));
      assert.deepEqual((await liveList()).map((r: any) => [r.version, r.live]).slice(0, 1), [['Not live', false]], 'Not live stays a permanent first entry while nothing is live');
      assert.deepEqual((await liveList()).map((r: any) => r.live), [false, false, false, false], 'every retained release stays listed, none marked live');
      await chooseLive(2);
      await until(`!!document.querySelector('#act-make-live')`, 'an unpublished app can still inspect a retained release');
      await chooseLive(0);
      await until(`!!document.querySelector('#act-publish') && !document.querySelector('#act-make-live')`, 'choosing Not live again ends the inspection');

      // Delete: cancel changes nothing; confirmation removes only that release and ends the inspection.
      const retainedBefore = store.releases.length;
      await chooseLive(2);
      await until(`!!document.querySelector('#act-make-live:not(:disabled)')`);
      await deleteFromMenu();
      await until(`document.querySelector('#ask').open && /^Delete .+ version\\?$/.test(document.querySelector('#ask-title').textContent)`, 'Delete asks with the version in the title');
      assert.match(await evaluate(`document.querySelector('#ask-message').textContent`), /^The saved .+ build of Sample is removed from fixture and can no longer be activated or opened\. The live app is not changed\.$/);
      await evaluate(`document.querySelector('#ask-cancel').click()`);
      await until(`!document.querySelector('#ask').open`);
      await sleep(200);
      assert.equal(store.deletions, 0, 'cancel deletes nothing');
      await until(`!!document.querySelector('#act-make-live:not(:disabled)')`, 'cancel keeps the inspection');
      await deleteFromMenu();
      await until(`document.querySelector('#ask').open`);
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(busyRow('act-make-live', 'Activate', 'Publishing', [], false), 'Activate stays, disabled, and the status bar shows Publishing');
      const deleting = await liveText();
      assert.equal(await evaluate(`${liveBtn}.disabled`), true, 'Live version is locked while a version is deleted');
      await until(`!!document.querySelector('#act-publish') && !document.querySelector('#act-make-live')`, 'a finished deletion ends the inspection');
      assert.equal(store.deletions, 1);
      assert.equal((await liveList()).some((r: any) => r.version === deleting), false, 'the deleted version is gone from Live version at once');
      assert.equal(await liveText(), 'Not live', 'the form shows the resulting state');
      assert.equal(store.releases.length, retainedBefore - 1, 'only the chosen release was deleted');
      for (let i = 0; i < 20 && (await liveList()).length !== retainedBefore; i++) await sleep(250);
      assert.equal((await liveList()).length, retainedBefore, 'the deleted release left the list; Not live stays');
      await until(liveExpr('Not live'), 'nothing went live');

      // A Delete the publisher refuses: the version stays chosen and listed, and the reason is shown.
      store.failDelete = 'The host refused to remove this version';
      await chooseLive(1);
      await until(`!!document.querySelector('#act-make-live:not(:disabled)')`);
      const kept = await liveText();
      await deleteFromMenu();
      await until(`document.querySelector('#ask').open`);
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await until(busyRow('act-make-live', 'Activate', 'Publishing', [], false), 'the refused Delete is busy first');
      const failedToast = `document.querySelector('[data-toast-id="publication-failure-sample"]')`;
      await until(`${failedToast}?.textContent.includes('Not deleted') && ${failedToast}.textContent.includes('Something went wrong while deleting the release.')`, 'the toast names the failed action');
      assert.equal(await evaluate(`${failedToast}.querySelector('.ds-toast-action').textContent.trim()`), 'Show log');
      await evaluate(`${failedToast}.querySelector('.ds-toast-action').click()`);
      await until(`document.querySelector('#ds-console:not([hidden]) details[data-job][open]')?.textContent.includes('The host refused to remove this version')`, 'Show log opens the failed job with the publisher’s reason');
      await evaluate(`document.querySelector('.ds-console-close').click()`);
      await until(`!!document.querySelector('#act-make-live:not(:disabled)') && !document.querySelector('.project-actions .ds-busy-after')`, 'after the refusal the version is usable again');
      assert.equal(await liveText(), kept, 'the refused version stays chosen');
      assert.equal((await liveList()).some((r: any) => r.version === kept), true, 'the refused version stays listed');
      assert.equal(store.deletions, 1, 'nothing more was deleted');
      store.failDelete = '';
      await chooseLive(0);
      await until(`!document.querySelector('#act-make-live')`);

      // Next version behaves as Build's Package version: typing stays, Enter saves with the shared spinner while the save
      // takes time, an already published version is refused inline and the typed text stays, and a reload keeps it.
      const nextField = `document.querySelector('[name="publication.version"]')`;
      const typeNext = async (text: string) => { await evaluate(`${nextField}.focus(), ${nextField}.select()`); await send('Input.insertText', { text }); };
      const taken = store.releases[0].version;
      await typeNext(taken);
      await key('Enter', 'Enter', 13);
      await until(`${nextField}.getAttribute('aria-invalid') === 'true' && document.querySelector('#detail').textContent.includes('Version ${taken} is already published. Choose a higher one')`, 'an already published version is refused inline');
      assert.equal(await versionValue(), taken, 'the refused version stays as typed');
      await typeNext('1.2.0');
      panel.panel.hub.send('projects-changed', {}); await sleep(600);
      assert.equal(await versionValue(), '1.2.0', 'a redraw while typing keeps the typed version');
      await evaluate(`(() => { const original = window.fetch; window.fetch = async (...a) => { if (String(a[0]).endsWith('/manifest') && a[1]?.method === 'PUT') await new Promise(r => setTimeout(r, 800)); return original(...a); }; })()`);
      await key('Enter', 'Enter', 13);
      await until(`document.querySelector('.publication-version .version-field')?.getAttribute('aria-busy') === 'true'`, 'Enter saves Next version, with the shared spinner while the save takes time');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.publication-version .version-field > label'), '::after').animationName`), 'ds-spin');
      for (let i = 0; i < 60 && await savedVersion() !== '1.2.0'; i++) await sleep(100);
      assert.equal(await savedVersion(), '1.2.0', 'Enter saves the typed version');
      await until(`!document.querySelector('.publication-version .version-field')?.hasAttribute('aria-busy') && ${nextField}.getAttribute('aria-invalid') !== 'true'`, 'the spinner and the error go once the save lands');
      assert.equal(await versionValue(), '1.2.0', 'the saved version is not replaced by the suggestion');
      await show();
      assert.equal(await versionValue(), '1.2.0', 'a typed version survives reload');

      // Publish after Unpublish: the release list changed (Unpublish), and Publish reads it again before asking, so the
      // decision goes through instead of being refused as made on an earlier list.
      await until(`!!document.querySelector('#act-publish:not(:disabled)')`);
      await evaluate(`document.querySelector('#act-publish').click()`);
      await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Publish 1.2.0 version?'`, 'Publish asks about the typed version');
      await evaluate(`document.querySelector('#ask-ok').click()`);
      await closePublished();
      assert.equal(store.releases.find(r => r.releaseId === store.live)?.version, '1.2.0', 'the publish after Unpublish went live');
      await until(`document.querySelector('[name="publication.version"]').value === '1.2.1'`, 'the suggestion follows the new release');

      // A legacy (unversioned) deployment is labelled, never given an invented version, and offers Update.
      store.releases = []; store.live = null; store.requested = null; store.legacy = true;
      await show();
      // A reload during plugin discovery first shows the catalog read before it; the panel replaces it once discovery ends.
      await until(`!!document.querySelector('#act-update:not(:disabled)') && ${liveExpr('Legacy (unversioned)')}`, 'a legacy deployment reads Legacy (unversioned)');
      assert.equal(await versionValue(), '1.2.0', 'the saved draft survives reload; legacy history suggests nothing of its own');
      assert.equal(await evaluate(`!!${liveBtn}`), false, 'a legacy deployment without history has no dropdown');
      assert.deepEqual(JSON.parse(await fs.readFile(path.join(project, 'xrb-project.json'), 'utf8')).publication.id, manifest.publication.id, 'identity is untouched');
    });
  } finally { await panel.close(); }
});
