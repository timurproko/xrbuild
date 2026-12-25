// Intent (the toast, error dialog and Dependencies checklist that plain scripts drew became React composites with no visible
// change): each composite draws the exact classes, ids and data attributes the script markup carried. The expected strings are
// that old markup (toast.js's elements, error-dialog.js's template, desktop-setup.js's checklist) typed out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { bundleUi } from './helpers/render-ui.ts';

const render = (jsx: string, imports: string) => bundleUi<() => string>(`import { renderToStaticMarkup } from 'react-dom/server';
  import { ${imports} } from './design-system/composites/index.ts';
  export default () => renderToStaticMarkup(${jsx});`).then(draw => draw());

test('an error toast with an action keeps its id, tone, alert role, panel-write mark and Dismiss button', async () => {
  const html = await render(`<Toast id="job" tone="err" title="Failed" message="Build broke" actions={[{ label: 'Retry', sendsToPanel: true, onPress() {} }]} />`, 'Toast');
  const [card, close] = [html.slice(0, html.indexOf('<button type="button" ', html.indexOf('</div></div>'))), html.slice(html.indexOf('</div></div>') + '</div></div>'.length)];
  assert.equal(card, '<div class="xrb-toast" data-toast-id="job" data-tone="err" role="alert"><span class="xrb-toast-dot" aria-hidden="true"></span><div class="xrb-toast-body"><strong>Failed</strong><span class="xrb-toast-text">Build broke</span><div class="xrb-toast-actions"><button type="button" class="small" data-sends-to-panel="">Retry</button></div></div>');
  assert.match(close, /^<button [^>]*class="xrb-icon-button xrb-toast-close"[^>]*><svg .*<\/svg><\/button><\/div>$/);
  assert.match(close, /aria-label="Dismiss"/);
  assert.match(close, /data-no-tooltip=""/);
});

test('an info toast that cannot be dismissed has no message line, no actions and no close button; its role is status', async () => {
  assert.equal(await render(`<Toast tone="info" title="Saved" dismissible={false} />`, 'Toast'),
    '<div class="xrb-toast" data-tone="info" role="status"><span class="xrb-toast-dot" aria-hidden="true"></span><div class="xrb-toast-body"><strong>Saved</strong></div></div>');
});

test('the Dependencies checklist draws an install step, and a build-tools group that shows shared diagnostics once, escaped', async () => {
  const html = await render(`<Dependencies rows={[
    { id: 'native-deps', label: 'Core', state: 'missing', install: 'native-deps' },
    { group: 'toolchain', id: 'toolchain', title: 'Build tools', installLabel: 'Repair', diagnostics: ['<x>'], steps: [{ id: 'cmake', label: 'CMake', state: 'blocked' }] }]} />`, 'Dependencies');
  assert.equal(html, '<ol class="xrb-setup-list"><li class="xrb-setup-step xrb-setup-card" data-desktop-step="native-deps"><header class="xrb-setup-group-header"><div class="xrb-setup-heading"><strong class="xrb-setup-label">Core</strong><div class="xrb-setup-state"><button type="button" class="xrb-setup-install" data-desktop-install="native-deps" data-desktop-size-label="Missing"><span>Install</span></button></div></div></header></li>'
    + '<li class="xrb-setup-group" data-desktop-group="toolchain"><section aria-labelledby="desktop-build-tools-title"><header class="xrb-setup-group-header"><div class="xrb-setup-heading"><h4 id="desktop-build-tools-title">Build tools</h4><button type="button" class="xrb-setup-install" data-desktop-install="toolchain" data-desktop-size-label="Missing"><span>Repair</span></button></div><p class="xrb-help">&lt;x&gt;</p></header>'
    + '<ul class="xrb-setup-checks"><li class="xrb-setup-step" data-desktop-step="cmake"><div class="xrb-setup-main"><span class="xrb-setup-label">CMake</span></div><div class="xrb-setup-state"><span class="state err">Blocked</span></div></li></ul></section></li></ol>');
});

test('the error dialog keeps the title, message and details hooks the script reads, and hides the recovery button it is not given', async () => {
  const html = await render(`<ErrorDialog idPrefix="e1" title="Failed" message="Oops" details="stack" retry />`, 'ErrorDialog');
  assert.match(html, /<h3 id="e1-title" data-error-title="">Failed<\/h3>/);
  assert.match(html, /<p class="muted" id="e1-message" data-error-message="">Oops<\/p>/);
  assert.match(html, /<div class="xrb-copy-block xrb-copy-block-area" data-error-block="">/);
  assert.match(html, /<pre class="log" aria-label="Error details" tabindex="0" data-error-details="">stack<\/pre>/);
  assert.match(html, /<div class="xrb-dialog-actions"><button type="button" data-error-close="">Close<\/button><button type="button" class="primary" data-error-retry="">Retry<\/button><button type="button" class="primary" data-error-restart="" hidden="">Restart<\/button><\/div>/);
});
