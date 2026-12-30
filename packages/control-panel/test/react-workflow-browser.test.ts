// Intent (the workflow card task): the app's Run, Publish and Build tabs are React components with the markup the page
// and its tests read (ids, classes, data attributes); a redraw from the state never takes focus or a typed value from a
// field; the Design gallery shows the card's states. Runs in a real browser against the gallery's preview page, which
// draws the real components with sample data.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { choosePackageMode, PACKAGE_MODE_LABEL } from './package-mode.fixture.ts';

const skip = !process.env.XRB_TEST_BROWSER;

async function panelUrl(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'react-workflow' });
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  return app.url.replace(/\/$/, '');
}

type Browser = Parameters<Parameters<typeof withBrowser>[0]>[0];
async function open({ navigate, evaluate }: Browser, base: string, state: string) {
  await navigate(`${base}/gallery/fixtures/workflow-card.html?state=${state}`, "document.documentElement.dataset.fixtureReady === 'true'");
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
}

test('the Run, Build and Publish tabs draw their fields, action row and lists with the markup the page reads', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, base, 'run');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.project-workflow-tabs [role=tab]')].map(tab => [tab.dataset.surface, tab.getAttribute('aria-selected')])`),
      [['display', 'true'], ['publish', 'false'], ['build', 'false']]);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#settings .platform-options button')].map(button => [button.dataset.choice, button.getAttribute('aria-pressed')])`), [['host:', 'true'], ['webxr:', 'false'], ['webxr:headset', 'false']], 'the platforms a panel with the Headset plugin offers');
    assert.equal(await evaluate(`document.querySelector('#settings .dev-server-toggle input').dataset.runParam`), 'dev');
    assert.equal(await evaluate(`!!document.querySelector('#build-settings, .project-actions, .package-history')`), false, 'Run has no form, action row or lists');

    await open(browser, base, 'build');
    assert.equal(await evaluate(`document.querySelector('#build-settings input[name="plugins.desktop.title"]').value`), 'Sample');
    assert.equal(await evaluate(`document.querySelector('#act-version').value`), '0.1.0');
    assert.equal(await evaluate(`document.querySelector('#build-settings input[name="plugins.desktop.id"]').readOnly`), true);
    assert.equal(await evaluate(PACKAGE_MODE_LABEL), 'Embedded');
    assert.equal(await evaluate(`document.querySelector('.project-actions #act-package').textContent`), 'Build');
    assert.equal(await evaluate(`document.querySelector('#packages-count').textContent`), '1');
    assert.equal(await evaluate(`document.querySelector('#packages .item .title').textContent`), 'Sample.zip · 0.1.5 · 1.85 GB');
    await evaluate(`document.querySelector('#act-package').click()`);
    await choosePackageMode(evaluate, 'Published');
    await evaluate(`document.querySelector('#packages .package-delete').click()`);
    assert.equal(await evaluate(`document.documentElement.dataset.pressed`), 'build,embed,deletePackage');
    // The chevron folds the list, remembers it, and a second press opens it again.
    await evaluate(`document.querySelector('[data-collapse="builds"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#packages').hidden`), true);
    assert.equal(await evaluate(`localStorage.getItem('panel.buildsCollapsed')`), '1');
    assert.equal(await evaluate(`document.querySelector('[data-collapse="builds"]').getAttribute('aria-expanded')`), 'false');
    await evaluate(`document.querySelector('[data-collapse="builds"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#packages').hidden`), false);

    await open(browser, base, 'build-error');
    assert.equal(await evaluate(`document.querySelector('#act-version').getAttribute('aria-invalid')`), 'true');
    assert.equal(await evaluate(`document.querySelector('#act-version').closest('label').querySelector('.ds-help.field-error').textContent`), 'Version must be a number like 1.2.3.');

    await open(browser, base, 'publish');
    assert.equal(await evaluate(`document.querySelector('#build-settings [name="publication.publisher"]').value`), 'alpha');
    assert.equal(await evaluate(`document.querySelector('#build-settings [name="publication.live"]').closest('.dropdown').querySelector('.dropdown-btn').textContent.trim().startsWith('0.1.5')`), true);
    assert.equal(await evaluate(`document.querySelector('#build-settings [name="publication.version"]').value`), '0.1.6');
    assert.equal(await evaluate(`document.querySelector('#build-settings [name="publication.slug"]').readOnly`), true);
    assert.equal(await evaluate(`document.querySelector('.project-actions #act-update').textContent`), 'Update');
    assert.equal(await evaluate(`document.querySelector('#publication-live-list .publication-live-link').textContent`), 'alpha.example.com/sample/');
    assert.equal(await evaluate(`document.querySelector('#publication-live-list .publication-live-tail').textContent`), ' · 0.1.5 · now');
    await evaluate(`document.querySelector('#act-update').click(); document.querySelector('.publication-live-unpublish').click()`);
    assert.equal(await evaluate(`document.documentElement.dataset.pressed`), 'publish,unpublish');

    await open(browser, base, 'publish-warning');
    assert.equal(await evaluate(`document.querySelector('.publication-result.warn .publication-configure').getAttribute('href')`), '/settings/?module=publishers');
    assert.equal(await evaluate(`document.querySelector('#build-settings > .field-error').textContent`), 'The server refused a field this page does not draw.', 'a general error shows on Publish');
  });
});

test('a card locked by a running app keeps its content visible but unusable, one waiting for a rebuild or a publication keeps it usable, and a manifest with errors has no tabs', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, base, 'locked-run');
    assert.equal(await evaluate(`document.querySelector('.project-surface-content').inert`), true);
    assert.equal(await evaluate(`document.querySelector('.project-surface-content').hasAttribute('data-locked-by-run')`), true);
    assert.equal(await evaluate(`document.querySelector('.project-surface-content > fieldset.ds-locked-group').disabled`), true);
    assert.equal(await evaluate(`document.querySelector('.project-surface-content').getAttribute('data-ds-tooltip-title')`), 'Stop the running app to publish or build');
    assert.equal(await evaluate(`!!document.querySelector('#act-package')`), true, 'the content stays visible');

    // A Build preparing its components never replaces the tab with a lock: the fields and the Builds list stay usable and the step shows after the button.
    await open(browser, base, 'build-preparing');
    assert.equal(await evaluate(`document.querySelector('.project-surface-content').inert`), false);
    assert.deepEqual(await evaluate(`[document.querySelector('#act-version').disabled, !!document.querySelector('#packages .item'), document.querySelector('#act-package').disabled]`), [false, true, true]);
    assert.equal(await evaluate(`document.querySelector('#act-package').nextElementSibling?.textContent.trim()`), 'Building');
    assert.equal(await evaluate(`!!document.querySelector('[data-services-wait]')`), false);

    // The warning sends the person to the existing Publish tab, not a publish action.
    await open(browser, base, 'build-unpublished');
    assert.deepEqual(await evaluate(`[!!document.querySelector('#build-settings, #act-package'), !!document.querySelector('#packages .item')]`), [false, true], 'the package form and action are gone, not the Builds list');
    assert.deepEqual(await evaluate(`(() => { const notice = document.querySelector('[data-package-publication-text]'), message = notice.querySelector('.item-message'), action = notice.querySelector('.value button.small');
      return [notice.classList.contains('item'), notice.classList.contains('tone-warn'), message.textContent, getComputedStyle(message).fontWeight, action.textContent, action.getAttribute('data-ds-tooltip-title')]; })()`),
      [true, true, 'Publish this app before building for Headset.', '400', 'Publish', 'Open the Publish tab']);

    await open(browser, base, 'manifest-errors');
    assert.equal(await evaluate(`!!document.querySelector('[role=tablist]')`), false);
    assert.equal(await evaluate(`document.querySelector('.project-notices .errors li').textContent`), 'name: is required');
    assert.equal(await evaluate(`document.querySelector('.empty').textContent`), 'Fix the manifest file, then it reloads here.');
    assert.equal(await evaluate(`!!document.querySelector('.project-hero-bare #project-tools')`), true, 'the tools button stands alone');
  });
});

test('a redraw from the state keeps the focused field and the value typed in it; one that remounts makes the field again', { skip, timeout: 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await open(browser, base, 'build');
    const title = `document.querySelector('#build-settings input[name="plugins.desktop.title"]')`;
    // Typing is real input in the focused field; the redraw then arrives as a background refresh of the same model.
    await evaluate(`${title}.focus(); ${title}.value = 'Typed title'; ${title}.dispatchEvent(new Event('input', { bubbles: true }))`);
    const redraw = (options: string) => evaluate(`import('/features/apps/workflow-card.tsx').then(card => { const model = card.workflowStore.getSnapshot().model; card.showWorkflowCard(document.querySelector('.workflow-host'), { ...model, build: { ...model.build, package: { ...model.build.package, title: [{ ...model.build.package.title[0], value: 'Saved title' }] } } }, ${options}); })`);
    await redraw('{ remount: false }');
    await sleep(100);
    assert.equal(await evaluate(`${title}.value`), 'Typed title', 'the typed value stays through a redraw in place');
    assert.equal(await evaluate(`document.activeElement === ${title}`), true, 'the field keeps focus');
    assert.equal(await evaluate(`${title}.defaultValue`), 'Saved title', 'the saved value is what the field is reset to');
    await redraw('{ remount: true }');
    assert.equal(await evaluate(`${title}.value`), 'Saved title', 'a redraw that remounts shows the saved value');
  });
});
