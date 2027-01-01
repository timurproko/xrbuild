// Intent: the requests to show Running and the step count directly below the running test dialog's title, since they
// count the whole test's steps; a row of dots above the instruction for the substeps of the current step (done, current,
// to come), with none for a step of one substep or during preparation; and Next and Stop test in the answers' own large
// button, with a long title wrapping beside them and the buttons moving under it in a narrow window, never over it.
// Runs in a real browser against the Design gallery's Debug test fixtures, which draw the real dialog with sample runs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

async function panelUrl(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'debug-test-dialog' });
  const app = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort(), developerMode: false });
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  return app.url.replace(/\/$/, '');
}

type Box = { top: number; bottom: number; left: number; right: number; height: number };
type Reading = {
  title: string; header: Box; heading: Box; status: { box: Box; text: string } | null; actions: Box | null; headerOverflow: number;
  buttons: Record<string, { box: Box; className: string; font: string; padding: string }>;
  dots: { box: Box; states: string[]; spoken: string; beforeInstruction: boolean } | null; instruction: Box;
};

// Everything the assertions read from the open dialog, in one pass after two painted frames.
const READ = `(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const dialog = document.querySelector('dialog[aria-labelledby="test-run-title"][open]');
  const box = element => { const r = element.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; };
  const header = dialog.querySelector('.ds-dialog-header'), heading = dialog.querySelector('#test-run-title');
  const badge = [...header.querySelectorAll('.state')].find(element => element.textContent === 'Running');
  const status = badge ? badge.parentElement : null;
  const actions = header.querySelector('.ds-dialog-corner-actions');
  const buttons = Object.fromEntries([...dialog.querySelectorAll('button')].filter(button => button.textContent.trim()).map(button => {
    const style = getComputedStyle(button);
    return [button.textContent.trim(), { box: box(button), className: button.className, font: style.fontSize + ' ' + style.fontWeight, padding: style.padding }];
  }));
  const row = dialog.querySelector('.ds-step-dots'), instruction = dialog.querySelector('.ds-dialog-instruction');
  return {
    title: dialog.querySelector('.ds-dialog-title').textContent, header: box(header), heading: box(heading),
    status: status && header.contains(status) ? { box: box(status), text: status.textContent } : null,
    actions: actions ? box(actions) : null, headerOverflow: header.scrollWidth - header.clientWidth, buttons,
    dots: row ? { box: box(row), states: [...row.querySelectorAll('.ds-step-dot')].map(dot => dot.dataset.state ?? 'to come'),
      spoken: row.querySelector('.ds-visually-hidden')?.textContent ?? '', beforeInstruction: !!(row.compareDocumentPosition(instruction) & Node.DOCUMENT_POSITION_FOLLOWING) } : null,
    instruction: box(instruction),
  };
})()`;

const apart = (a: Box, b: Box) => a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left;

test('the running test dialog shows the step count under its title, the substeps as dots and Next and Stop test as big as an answer', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const open = async (state: string, width: number) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 760, deviceScaleFactor: 1, mobile: false });
      await navigate(`${base}/gallery/fixtures/dialogs.html?state=${state}`, "document.documentElement.dataset.fixtureReady === 'true'");
      return await evaluate(READ) as Reading;
    };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };

    // Quest connection's Wi-Fi step on its sleep question, the second of its four substeps.
    const wifi = await open('test-substeps', 900);
    await shot('debug-test-dialog-1-substeps');
    assert.equal(wifi.title, 'Wi-Fi: Play on a sleeping Quest');
    assert.ok(wifi.status, 'Running and the step count are in the header');
    assert.equal(wifi.status.text, 'RunningStep 2 of 3');
    assert.ok(wifi.status.box.top >= wifi.heading.bottom - 0.5 && wifi.status.box.bottom <= wifi.header.bottom + 0.5, 'directly below the title, inside the header');
    assert.ok(wifi.dots, 'the step\'s substeps show as dots');
    assert.deepEqual(wifi.dots.states, ['done', 'current', 'to come', 'to come']);
    assert.equal(wifi.dots.spoken, 'Part 2 of 4');
    assert.ok(wifi.dots.beforeInstruction && wifi.dots.box.bottom <= wifi.instruction.top, 'the dots sit above the instruction');
    assert.ok(wifi.dots.box.top >= wifi.header.bottom, 'the dots belong to the step, below the header');
    const answer = wifi.buttons['Screen is dark'], stop = wifi.buttons['Stop test'];
    assert.deepEqual([stop.className, stop.font, stop.padding, stop.box.height], [answer.className, answer.font, answer.padding, answer.box.height], 'Stop test is the answers\' button');

    // The longest step name with both header buttons, beside them in a wide window and above them in a narrow one.
    for (const [width, name] of [[900, 'debug-test-dialog-2-long-title'], [360, 'debug-test-dialog-3-long-title-narrow']] as const) {
      const long = await open('test-long-title', width);
      await shot(name);
      assert.equal(long.title, 'Anti-aliasing and Render scale while running');
      const next = long.buttons.Next, stopLong = long.buttons['Stop test'];
      for (const button of [next, stopLong]) assert.deepEqual([button.className, button.font, button.padding, button.box.height], [answer.className, answer.font, answer.padding, answer.box.height], `${width} px: Next and Stop test are the answers' button`);
      assert.ok(long.actions && apart(long.heading, long.actions) && apart(long.status!.box, long.actions), `${width} px: the buttons never cover the title or the step count`);
      assert.ok(long.heading.height > 40, `${width} px: the title wraps onto more lines`);
      assert.ok(long.headerOverflow <= 0, `${width} px: nothing runs past the header`);
      if (width === 360) assert.ok(long.actions!.top >= long.status!.box.bottom - 0.5, 'in a narrow window the buttons move under the title and the step count');
      else assert.ok(long.actions!.top < long.heading.bottom, 'in a wide window the buttons stay beside the title');
      assert.equal(long.dots, null, 'a step with no listed substeps shows no dots');
    }

    // A step of one substep, and preparation, show no dots; preparation keeps its title and the run's steps.
    const one = await open('test-observation', 900);
    assert.equal(one.dots, null, 'one substep shows no dots');
    assert.equal(one.status?.text, 'RunningStep 1 of 1');
    const preparing = await open('test-preparation', 900);
    await shot('debug-test-dialog-4-preparation');
    assert.deepEqual([preparing.title, preparing.status?.text, preparing.dots], ['Prepare test', 'RunningOpen from library', null]);
  });
});
