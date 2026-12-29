import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { HttpError, serveStatic } from '../src/http.ts';
import { withBrowser } from './browser-fixture.ts';

// Tooltip contract: ../ui/design-system.md, “Tooltip hints”.
const html = `<!doctype html><title>Semantic page title</title><link rel="stylesheet" href="/design-system/design-system.css">
  <style>main{padding:30px;display:grid;gap:14px;justify-items:start}button,input{width:200px}iframe{width:200px;height:20px}dialog{overflow:hidden;width:300px}</style>
  <main>
    <button id="detail" title="Detailed action help" aria-label="Short name" aria-describedby="existing-help">Detail</button>
    <span id="existing-help">Existing help</span>
    <input id="field" title="Field hint"><span id="status" title="Status hint">Status</span>
    <button id="disabled" disabled title="Unavailable until ready">Disabled</button>
    <button id="swatch" class="ds-swatch" title="Blue (default)" aria-label="Blue">Blue</button>
    <button id="explicit" title="Legacy hint" data-tooltip="Explicit hint">Explicit</button>
    <button id="run">Run</button><iframe title="Embedded preview"></iframe>
  </main>
  <dialog id="dialog"><button id="modal" title="Modal hint">Modal action</button></dialog>`;

const tooltipText = `document.querySelector('.ds-tooltip')?.textContent ?? null`;

test('shared tooltips replace native hints across dynamic controls and modal dialogs', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const ui = path.resolve(import.meta.dirname, '../ui');
  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    try {
      serveStatic(res, ui, req.url ?? '/');
    } catch (error) {
      res.writeHead(error instanceof HttpError ? error.status : 500);
      res.end();
    }
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });
  const { port } = server.address() as { port: number };

  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`http://127.0.0.1:${port}/`, `document.readyState === 'complete'`);
    // Await the import itself so a missing module fails here rather than at an unrelated readiness timeout.
    await evaluate(`import('/design-system/design-system.js').then(({installTooltips}) => { window.disposeTooltips = installTooltips(document); })`);
    assert.equal(await evaluate('document.querySelectorAll("[title]:not(iframe)").length'), 0);
    assert.equal(await evaluate('document.title'), 'Semantic page title');
    assert.equal(await evaluate('document.querySelector("iframe").title'), 'Embedded preview');

    const moveTo = async (selector: string) => {
      const point = await evaluate(`(() => {
        const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      return point;
    };
    const hover = async (selector: string) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 790, y: 890 });
      await moveTo(selector);
    };
    const press = async (key: string, windowsVirtualKeyCode: number, shift = false) => {
      for (const type of ['keyDown', 'keyUp']) {
        await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode, modifiers: shift ? 8 : 0 });
      }
    };
    const expectTooltip = async (expected: string | null, label: string) => {
      const actual = await evaluate(`new Promise(resolve => {
        const deadline = performance.now() + 2000;
        const read = () => {
          const text = ${tooltipText};
          if (text === ${JSON.stringify(expected)} || performance.now() >= deadline) resolve(text);
          else requestAnimationFrame(read);
        };
        read();
      })`);
      assert.equal(actual, expected, label);
    };
    const expectNoDelayedTooltip = async (label: string) => {
      // A tooltip can appear after the hover dwell; an immediate empty read would miss that regression.
      const appeared = await evaluate(`new Promise(resolve => {
        const finish = text => { observer.disconnect(); clearTimeout(timer); resolve(text); };
        const observer = new MutationObserver(() => {
          const text = ${tooltipText};
          if (text !== null) finish(text);
        });
        const timer = setTimeout(() => finish(null), 500);
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        const text = ${tooltipText};
        if (text !== null) finish(text);
      })`);
      assert.equal(appeared, null, label);
    };

    for (const [selector, message] of [['#detail', 'Detailed action help'], ['#field', 'Field hint'], ['#status', 'Status hint'], ['#disabled', 'Unavailable until ready'], ['#swatch', 'Blue (default)'], ['#explicit', 'Explicit hint']]) {
      await hover(selector);
      await expectTooltip(message, selector);
    }
    await hover('#run');
    await expectNoDelayedTooltip('a visible text action without a hint has no tooltip');

    const point = await moveTo('#detail');
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    }
    assert.equal(await evaluate('document.activeElement.id'), 'detail');
    await expectNoDelayedTooltip('focus after a pointer shows no hint');
    await press('Tab', 9);
    await press('Tab', 9, true);
    assert.equal(await evaluate('document.activeElement.id'), 'detail');
    await expectTooltip('Detailed action help', 'keyboard focus shows the tooltip');
    assert.equal(await evaluate(`document.querySelector('#detail').getAttribute('aria-label')`), 'Short name');
    assert.match(await evaluate(`document.querySelector('#detail').getAttribute('aria-describedby')`), /existing-help ds-tooltip-/);
    await press('Escape', 27);
    await expectTooltip(null, 'Escape dismisses the tooltip');
    assert.equal(await evaluate(`document.querySelector('#detail').getAttribute('aria-describedby')`), 'existing-help');

    await evaluate(`document.querySelector('#status').title = 'Updated status'`);
    await hover('#status');
    await expectTooltip('Updated status', 'a changed hint is used on hover');
    await evaluate(`document.querySelector('#status').title = 'Live update'`);
    await expectTooltip('Live update', 'the open tooltip follows a changed hint');
    await evaluate(`document.querySelector('#status').title = ''`);
    await expectTooltip(null, 'cleared dynamic hints do not persist');
    await evaluate(`document.querySelector('main').insertAdjacentHTML('beforeend', '<button id="new-hint" title="New hint">New</button>')`);
    await hover('#new-hint');
    await expectTooltip('New hint', 'a newly inserted control has a tooltip');
    await evaluate(`document.querySelector('#new-hint').remove()`);
    await expectTooltip(null, 'removing the control dismisses its tooltip');

    // Intent: the panel redraws its cards while it loads, making every control again under a resting pointer; the
    // hovered control's tooltip stays open through such redraws, also two that land before the browser's hover update.
    const redraw = (hint: string) => `(() => {
      const made = document.createElement('template');
      made.innerHTML = '<button id="redrawn" title="${hint}">Redrawn</button>';
      document.querySelector('#redrawn').replaceWith(made.content.firstElementChild);
    })()`;
    await evaluate(`document.querySelector('main').insertAdjacentHTML('beforeend', '<button id="redrawn" title="Redrawn hint">Redrawn</button>')`);
    await hover('#redrawn');
    await expectTooltip('Redrawn hint', 'the control shows its tooltip before the redraw');
    const throughRedraws = await evaluate(`(async () => {
      ${redraw('Redrawn hint')};
      await Promise.resolve();
      ${redraw('Redrawn hint')};
      await Promise.resolve();
      const frames = [], start = performance.now();
      while (performance.now() - start < 400) {
        frames.push(${tooltipText});
        await new Promise(requestAnimationFrame);
      }
      return { frames: [...new Set(frames)], describedBy: document.querySelector('#redrawn').getAttribute('aria-describedby') };
    })()`);
    assert.deepEqual(throughRedraws.frames, ['Redrawn hint'], 'the tooltip stays open on every frame through two redraws');
    assert.match(throughRedraws.describedBy, /^ds-tooltip-/, 'the remade control is described by the tooltip');
    const otherHint = await evaluate(`(async () => { ${redraw('Other hint')}; await Promise.resolve(); return ${tooltipText}; })()`);
    assert.equal(otherHint, null, 'a control with another hint in its place does not take over the open tooltip');
    await evaluate(`document.querySelector('#redrawn').remove()`);
    await expectTooltip(null, 'removing the remade control dismisses its tooltip');

    await evaluate(`document.querySelector('#dialog').showModal()`);
    await hover('#modal');
    await expectTooltip('Modal hint', 'the modal control has a tooltip');
    assert.equal(await evaluate(`document.querySelector('.ds-tooltip').matches(':popover-open')`), true, 'tooltip reaches the top layer');
    assert.equal(await evaluate(`document.querySelector('.ds-tooltip').closest('dialog').id`), 'dialog');
    assert.equal(await evaluate(`(() => {
      const r = document.querySelector('.ds-tooltip').getBoundingClientRect();
      return r.left >= 8 && r.right <= innerWidth - 8 && r.top >= 8 && r.bottom <= innerHeight - 8;
    })()`), true, 'modal tooltip stays inside the viewport');
    await evaluate(`new Promise(resolve => {
      const dialog = document.querySelector('#dialog');
      dialog.addEventListener('close', () => resolve(), { once: true });
      dialog.close();
    })`);
    await expectTooltip(null, 'closing the modal dismisses its tooltip');

    await hover('#detail');
    await expectTooltip('Detailed action help', 'a tooltip is open before disposal');
    await evaluate(`window.disposeTooltips()`);
    await expectTooltip(null, 'disposal dismisses the open tooltip');
    await hover('#field');
    await expectNoDelayedTooltip('disposal removes delegated listeners');
  });
});
