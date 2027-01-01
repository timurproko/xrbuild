// Intent: the requests to show the step count directly below the running test dialog's title, since it counts the whole
// test's steps; a row of dots above the instruction for the substeps of the current step (done, current, to come), with
// none for a step of one substep or during preparation; and the captain's "lets not have stop next button here", "so we
// will have more space for title": the dialog holds only the answers, Other and Record, Stop and Next step are in the
// page header, and the title takes the header's full width, checked with the longest step name of every test.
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
  status: { box: Box; text: string } | null; headerButtons: string[]; controls: string[]; answers: Box | null;
  headerOverflow: number;
  dots: { box: Box; states: string[]; looks: { width: number; height: number; color: string; ring: number; ringGap: number; ringColor: string }[]; spoken: string; beforeInstruction: boolean } | null; instruction: Box;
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
  const row = dialog.querySelector('.ds-step-dots'), instruction = dialog.querySelector('.ds-dialog-instruction');
  const first = [...dialog.querySelectorAll('button')].find(button => button.textContent.trim() && !header.contains(button));
  return {
    title: title.textContent, titleLines: Math.round(title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight)),
    header: box(header), headerContent: { left: edge.left + header.clientLeft + parseFloat(style.paddingLeft), right: edge.left + header.clientLeft + header.clientWidth - parseFloat(style.paddingRight) },
    heading: box(heading), status: status && header.contains(status) ? { box: box(status), text: status.textContent } : null,
    headerButtons: [...header.querySelectorAll('button')].map(button => button.textContent.trim()).filter(Boolean),
    controls: [...dialog.querySelectorAll('button')].map(button => button.textContent.trim()).filter(Boolean), answers: first ? box(first) : null,
    headerOverflow: header.scrollWidth - header.clientWidth,
    dots: row ? { box: box(row), states: [...row.querySelectorAll('.ds-step-dot')].map(dot => dot.dataset.state ?? 'to come'),
      looks: [...row.querySelectorAll('.ds-step-dot')].map(dot => { const r = dot.getBoundingClientRect(); const look = getComputedStyle(dot); return { width: r.width, height: r.height, color: look.backgroundColor, ring: look.outlineStyle === 'none' ? 0 : parseFloat(look.outlineWidth), ringGap: parseFloat(look.outlineOffset), ringColor: look.outlineColor }; }),
      spoken: row.querySelector('.ds-visually-hidden')?.textContent ?? '', beforeInstruction: !!(row.compareDocumentPosition(instruction) & Node.DOCUMENT_POSITION_FOLLOWING) } : null,
    instruction: box(instruction),
  };
})()`;

test('the running test dialog shows the step count under its full-width title, the substeps as dots and only the answers, never Stop or Next', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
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
    const onlyAnswers = (reading: Reading, expected: readonly string[], what: string) => {
      assert.deepEqual(reading.headerButtons, [], `${what}: the header holds no buttons`);
      assert.deepEqual(reading.controls, expected, `${what}: the dialog holds only the answers, with no Stop test or Next`);
      if (expected.length) assert.ok(reading.answers && reading.answers.top >= reading.instruction.bottom, `${what}: the answers sit below the step's instruction`);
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
    // The current part is a round dot the size of the others, never a wider pill, told apart by colour and a ring.
    assert.ok(wifi.dots.looks.every(dot => dot.width === wifi.dots!.looks[0].width && dot.height === dot.width), `every dot is round and the same size: ${JSON.stringify(wifi.dots.looks)}`);
    const [done, current, toCome] = wifi.dots.looks.slice(0, 3).map(dot => dot.color);
    assert.ok(done !== current && done !== toCome && current !== toCome, `done, current and to come have their own colours: ${done}, ${current}, ${toCome}`);
    // Only the current dot wears a thin ring of its own colour, with a gap, drawn inside the space between the dots so
    // the row keeps its spacing as the current dot moves.
    const ringed = wifi.dots.looks[1], gap = (wifi.dots.box.right - wifi.dots.box.left - wifi.dots.looks.length * ringed.width) / (wifi.dots.looks.length - 1);
    assert.ok(ringed.ring > 0 && ringed.ringGap > 0 && ringed.ringColor === ringed.color, `the current dot has a ring with a gap: ${JSON.stringify(ringed)}`);
    assert.ok(ringed.ring + ringed.ringGap < gap, `the ring clears the next dot: ${ringed.ring + ringed.ringGap} px in a ${gap} px gap`);
    assert.deepEqual([0, 2, 3].map(part => wifi.dots!.looks[part].ring), [0, 0, 0], 'the other dots have no ring');
    assert.ok(wifi.dots.beforeInstruction && wifi.dots.box.bottom <= wifi.instruction.top, 'the dots sit above the instruction');
    assert.ok(wifi.dots.box.top >= wifi.header.bottom, 'the dots belong to the step, below the header');
    onlyAnswers(wifi, ['Screen is dark', 'Other'], 'a question');

    // App launch's last step, a long name, and the longest step name of every test, Headset Render variants' eighth.
    const steps = [['test-app-launch', 'Each connected monitor in turn', 900, 1, 'debug-test-dialog-2-app-launch'],
      ['test-app-launch', 'Each connected monitor in turn', 360, 2, 'debug-test-dialog-3-app-launch-narrow'],
      ['test-long-title', 'Foveation 0, then 1 · Anti-aliasing On, layer without depth', 900, 0, 'debug-test-dialog-5-longest'],
      ['test-long-title', 'Foveation 0, then 1 · Anti-aliasing On, layer without depth', 360, 0, 'debug-test-dialog-6-longest-narrow']] as const;
    for (const [state, title, width, lines, name] of steps) {
      const step = await open(state, width);
      await shot(name);
      assert.equal(step.title, title);
      assert.ok(Math.abs(step.heading.left - step.headerContent.left) <= 0.5 && Math.abs(step.heading.right - step.headerContent.right) <= 0.5, `${width} px: the title takes the header's full width`);
      if (lines) assert.equal(step.titleLines, lines, `${width} px: the title's lines`);
      assert.ok(step.headerOverflow <= 0, `${width} px: nothing runs past the header`);
      onlyAnswers(step, [], `${state} at ${width} px, a wait the person can end with Next step`);
      assert.equal(step.dots, null, 'a step with no listed substeps shows no dots');
    }

    // A step of one substep, and preparation, show no dots; preparation keeps its title and the run's steps, and its
    // recovery answers.
    const one = await open('test-observation', 900);
    assert.equal(one.dots, null, 'one substep shows no dots');
    assert.equal(one.status?.text, 'Step 1 of 1Running');
    onlyAnswers(one, ['Yes', 'No', 'Could not tell', 'Other'], 'an observation');
    const preparing = await open('test-preparation', 900);
    await shot('debug-test-dialog-4-preparation');
    assert.deepEqual([preparing.title, preparing.status?.text, preparing.dots], ['Prepare test', 'Open from libraryRunning', null]);
    onlyAnswers(preparing, ['Retry preparation', 'Save failure'], 'preparation');
  });
});
