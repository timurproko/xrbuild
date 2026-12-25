import assert from 'node:assert/strict';
import test from 'node:test';

// The owner's ruling: a modal dialog is always the top priority, so no toast is ever drawn over one. Reported with a
// Rebuild needed toast covering the Retry button of the Update needs attention dialog.
test('a modal dialog stays in front of toasts, whichever opens first, and the toast is usable once it closes', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const { componentSettingsFixture } = await import('./component-settings.fixture.ts');
  const { withBrowser } = await import('./browser-fixture.ts');
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    // A small window, so the dialog and the toast share a corner as in the report.
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 560, deviceScaleFactor: 1, mobile: false });
    await navigate(f.server.url, `!!document.querySelector('#component-settings')`);
    const notice = `{ title: 'Update needs attention', message: 'Update kept the workspace on its branch because it has uncommitted changes. Preserve them before switching branches.',
      details: 'Branch feature/live has uncommitted changes and was left in place; preserve local work, switch safely to main tracking origin/main, then retry Update.', retry: () => {} }`;
    const openDialog = () => evaluate(`import('/design-system/enhancers/error-dialog.js').then(m => { m.showErrorDialog(${notice}); return true; })`);
    // Answers whether the toasts are in the top layer as the dialog's close event reaches the dialog itself, after the
    // document's capture listener and before anything a later frame does (the overlay scrollbars also raise them then).
    const closeDialog = () => evaluate(`new Promise(resolve => { const dialog = document.querySelector('dialog[data-xrb-error-dialog]');
      dialog.addEventListener('close', () => resolve(document.querySelector('.xrb-toasts').matches(':popover-open')), { once: true }); dialog.close(); })`) as Promise<boolean>;
    const rebuild = '[data-toast-id="modal-order"] .xrb-toast-actions button';
    const center = async (selector: string) => await evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null; })()`) as { x: number; y: number } | null;
    // What is drawn in front at a point. A modal dialog makes the rest of the page inert, which ordinary hit-testing
    // skips, so this reads the drawing order with pointer-events ignored, as the eye sees it.
    const inFront = async (selector: string) => {
      const point = await center(selector);
      assert.ok(point, `${selector} is drawn`);
      const { backendNodeId } = await send('DOM.getNodeForLocation', { ...point, ignorePointerEventsNone: true });
      const { node } = await send('DOM.describeNode', { backendNodeId });
      if (String(node.nodeName).startsWith('::')) return node.nodeName as string;
      const { object } = await send('DOM.resolveNode', { backendNodeId });
      const { result } = await send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true,
        functionDeclaration: `function () { const el = this.nodeType === 1 ? this : this.parentElement; return el.closest('.xrb-toast') ? 'toast' : el.closest('dialog') ? 'dialog' : el.tagName.toLowerCase(); }` });
      return result.value as string;
    };

    // The reported order: the dialog is open when the toast arrives.
    await openDialog();
    await evaluate(`import('/design-system/enhancers/toast.js').then(m => { window.__rebuilt = false; m.toast({ id: 'modal-order', tone: 'rebuild', title: 'Rebuild needed', message: 'Publish and Build unlock after the rebuild.', actions: [{ label: 'Rebuild', onClick: () => { window.__rebuilt = true; } }] }); return true; })`);
    assert.notEqual(await inFront(rebuild), 'toast', 'a toast raised while a dialog is open waits under the dialog and its scrim');

    assert.equal(await closeDialog(), true, 'as the dialog closes, the toasts return to the top layer, in front of the overlay scrollbars');
    assert.equal(await inFront(rebuild), 'toast', 'once the dialog closes, the toast is in front again');

    // The other order: the toast is showing when a dialog opens.
    await openDialog();
    assert.notEqual(await inFront(rebuild), 'toast', 'a dialog opened over a toast covers it');

    await closeDialog();
    const point = await center(rebuild);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    assert.equal(await evaluate('window.__rebuilt'), true, 'the toast action works after the dialog closes');
  });
});
