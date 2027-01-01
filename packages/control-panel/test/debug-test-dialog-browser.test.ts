// Intent: the requests to show the step count directly below the running test dialog's title, since it counts the whole
// test's steps; a row of dots above the instruction for the substeps of the current step (done, current, to come), with
// none for a step of one substep or during preparation; and, from the captain's "align these buttons on bttom so main
// title will have space on rigth to not shrink like that", Next, Stop test and every answer in one row at the dialog's
// foot in the answers' own large button, in a fixed order with Stop test last, so the title takes the header's full width
// and the row stays in view in a short or narrow window.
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
  title: string; titleLines: number; header: Box; headerContent: { left: number; right: number }; heading: Box;
  status: { box: Box; text: string } | null; headerButtons: string[]; actions: Box; row: string[]; view: Box; scrolls: boolean;
  headerOverflow: number; buttons: Record<string, { box: Box; className: string; font: string; padding: string }>;
  dots: { box: Box; states: string[]; spoken: string; beforeInstruction: boolean } | null; instruction: Box;
};

// Everything the assertions read from the open dialog, in one pass after two painted frames.
const READ = `(async () => {
  await document.fonts.ready;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const dialog = document.querySelector('dialog[aria-labelledby="test-run-title"][open]');
  const box = element => { const r = element.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height }; };
  const header = dialog.querySelector('.ds-dialog-header'), heading = dialog.querySelector('#test-run-title'), title = dialog.querySelector('.ds-dialog-title');
  const badge = [...header.querySelectorAll('.state')].find(element => element.textContent === 'Running');
  const status = badge ? badge.parentElement : null, style = getComputedStyle(header), edge = header.getBoundingClientRect();
  const actions = dialog.querySelector('.ds-dialog-actions'), frame = dialog.getBoundingClientRect();
  const buttons = Object.fromEntries([...dialog.querySelectorAll('button')].filter(button => button.textContent.trim()).map(button => {
    const style = getComputedStyle(button);
    return [button.textContent.trim(), { box: box(button), className: button.className, font: style.fontSize + ' ' + style.fontWeight, padding: style.padding }];
  }));
  const row = dialog.querySelector('.ds-step-dots'), instruction = dialog.querySelector('.ds-dialog-instruction');
  const top = frame.top + dialog.clientTop;
  return {
    title: title.textContent, titleLines: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)),
    header: box(header), headerContent: { left: edge.left + header.clientLeft + parseFloat(style.paddingLeft), right: edge.left + header.clientLeft + header.clientWidth - parseFloat(style.paddingRight) },
    heading: box(heading), status: status && header.contains(status) ? { box: box(status), text: status.textContent } : null,
    headerButtons: [...header.querySelectorAll('button')].map(button => button.textContent.trim()).filter(Boolean),
    actions: box(actions), row: [...actions.children].filter(child => child.matches('button')).map(button => button.textContent.trim()),
    view: { top: Math.max(0, top), bottom: Math.min(innerHeight, top + dialog.clientHeight), left: frame.left, right: frame.right, height: dialog.clientHeight },
    scrolls: dialog.scrollHeight > dialog.clientHeight + 1, headerOverflow: header.scrollWidth - header.clientWidth, buttons,
    dots: row ? { box: box(row), states: [...row.querySelectorAll('.ds-step-dot')].map(dot => dot.dataset.state ?? 'to come'),
      spoken: row.querySelector('.ds-visually-hidden')?.textContent ?? '', beforeInstruction: !!(row.compareDocumentPosition(instruction) & Node.DOCUMENT_POSITION_FOLLOWING) } : null,
    instruction: box(instruction),
  };
})()`;

const inside = (inner: Box, outer: Box) => inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5 && inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;

test('the running test dialog shows the step count under its full-width title, the substeps as dots and every control in one row at its foot', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const base = await panelUrl(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const open = async (state: string, width: number, height = 760) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await navigate(`${base}/gallery/fixtures/dialogs.html?state=${state}`, "document.documentElement.dataset.fixtureReady === 'true'");
      return await evaluate(READ) as Reading;
    };
    const shot = async (name: string) => {
      if (!process.env.XRB_EVIDENCE_DIR) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' }) as { data: string };
      await fs.writeFile(path.join(process.env.XRB_EVIDENCE_DIR, `${name}.png`), Buffer.from(data, 'base64'));
    };
    const footRow = (reading: Reading, expected: readonly string[], what: string) => {
      assert.deepEqual(reading.headerButtons, [], `${what}: the header holds no buttons`);
      assert.deepEqual(reading.row, expected, `${what}: every control in one row at the foot, Stop test last`);
      assert.ok(reading.actions.top >= reading.instruction.bottom, `${what}: the row sits below the step's instruction`);
      for (const name of expected) assert.ok(inside(reading.buttons[name].box, reading.view), `${what}: ${name} is in view without scrolling`);
    };

    // Quest connection's Wi-Fi step on its sleep question, the second of its four substeps.
    const wifi = await open('test-substeps', 900);
    await shot('debug-test-dialog-1-substeps');
    assert.equal(wifi.title, 'Wi-Fi: Play on a sleeping Quest');
    assert.ok(wifi.status, 'the step count is in the header');
    assert.equal(wifi.status.text, 'Step 2 of 3Running');
    assert.ok(wifi.status.box.top >= wifi.heading.bottom - 0.5 && wifi.status.box.bottom <= wifi.header.bottom + 0.5, 'directly below the title, inside the header');
    assert.ok(wifi.dots, 'the step\'s substeps show as dots');
    assert.deepEqual(wifi.dots.states, ['done', 'current', 'to come', 'to come']);
    assert.equal(wifi.dots.spoken, 'Part 2 of 4');
    assert.ok(wifi.dots.beforeInstruction && wifi.dots.box.bottom <= wifi.instruction.top, 'the dots sit above the instruction');
    assert.ok(wifi.dots.box.top >= wifi.header.bottom, 'the dots belong to the step, below the header');
    footRow(wifi, ['Screen is dark', 'Other', 'Stop test'], 'a question');
    const answer = wifi.buttons['Screen is dark'], stop = wifi.buttons['Stop test'];
    assert.deepEqual([stop.className, stop.font, stop.padding, stop.box.height], [answer.className, answer.font, answer.padding, answer.box.height], 'Stop test is the answers\' button');

    // App launch's last step, whose name wrapped onto three lines beside Next and Stop test, and the longest step name.
    const steps = [['test-app-launch', 'Each connected monitor in turn', 900, 1, 'debug-test-dialog-2-app-launch'],
      ['test-app-launch', 'Each connected monitor in turn', 360, 2, 'debug-test-dialog-3-app-launch-narrow'],
      ['test-long-title', 'Anti-aliasing and Render scale while running', 360, 0, '']] as const;
    for (const [state, title, width, lines, name] of steps) {
      const step = await open(state, width);
      if (name) await shot(name);
      assert.equal(step.title, title);
      assert.ok(Math.abs(step.heading.left - step.headerContent.left) <= 0.5 && Math.abs(step.heading.right - step.headerContent.right) <= 0.5, `${width} px: the title takes the header's full width`);
      if (lines) assert.equal(step.titleLines, lines, `${width} px: the title's lines`);
      assert.ok(step.headerOverflow <= 0, `${width} px: nothing runs past the header`);
      footRow(step, ['Next', 'Stop test'], `${state} at ${width} px`);
      for (const button of [step.buttons.Next, step.buttons['Stop test']]) assert.deepEqual([button.className, button.font, button.padding, button.box.height], [answer.className, answer.font, answer.padding, answer.box.height], `${width} px: Next and Stop test are the answers' button`);
      assert.equal(step.dots, null, 'a step with no listed substeps shows no dots');
    }

    // A step of one substep, and preparation, show no dots; preparation keeps its title and the run's steps, and its
    // recovery answers share the row with Stop test, in view in a short window and a narrow one.
    const one = await open('test-observation', 900);
    assert.equal(one.dots, null, 'one substep shows no dots');
    assert.equal(one.status?.text, 'Step 1 of 1Running');
    footRow(one, ['Yes', 'No', 'Could not tell', 'Other', 'Stop test'], 'an observation');
    const preparing = await open('test-preparation', 900);
    await shot('debug-test-dialog-4-preparation');
    assert.deepEqual([preparing.title, preparing.status?.text, preparing.dots], ['Prepare test', 'Open from libraryRunning', null]);
    footRow(preparing, ['Retry preparation', 'Save failure', 'Stop test'], 'preparation');
    const shorts = [['test-layout-conflict', 900, ['Retry preparation', 'Save failure', 'Stop test']],
      ['test-layout-pointer', 360, ['Within a second', 'Took longer', 'Did not change', 'Could not tell', 'Other', 'Stop test']]] as const;
    for (const [state, width, row] of shorts) {
      const short = await open(state, width, 480);
      assert.ok(short.scrolls, `${state} at ${width} by 480 px: the body scrolls`);
      footRow(short, row, `${state} in a ${width} by 480 px window`);
    }
  });
});
