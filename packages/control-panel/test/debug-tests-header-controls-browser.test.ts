// The captain's ask: "lets not have stop next button here loets user have additional button after stop that go next".
// While a Debug test runs, the page header's run control holds Stop, then Next step, then the camera and Running. Stop
// ends the test in every state, preparation and Not ready included, on Desktop and Headset tests alike; Next step ends a
// wait or measurement, enabled only while the step can move on and no question is open, and disabled in place otherwise
// so the group does not move. Both are reached by keyboard. Between tests the control shows Start and Next step disabled, and the bar keeps one width and place in every state and state word.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { catalog } from '@xr-build/pc-checks/engine';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckRun } from '../ui/shared/models/debug-tests.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const checks = catalog();
const part = (check: string, index: number) => checks.find(item => item.id === check)!.parts[index];
const started = Date.now();
const running = (check: string, platform: string, fields: Partial<CheckRun>): CheckRun => ({
  id: `run-${check}`, check, part: 'all', platform, app: 'bundled:ui-kit', build: 'test', start: started,
  status: 'Running', outcome: 'running', current: null, completed: [], instruction: '', attempt: 1, prompt: null, files: [], ...fields,
});
const PREPARATION = { steps: ['Prepare UI Kit and check USB', 'Build the headset package', 'Transfer and install', 'Verify the installed package'], current: 0 };
// Each state a run shows, with the title its dialog then shows and whether Next step may be pressed.
const STATES: { what: string; run: CheckRun; title: string; next: boolean }[] = [
  { what: 'a Desktop test preparing', title: 'Prepare test', next: false,
    run: running('sync', 'desktop', { preparation: { steps: ['Check what the test needs', 'Open the app'], current: 0 }, instruction: 'checking that this PC has what the test needs.' }) },
  { what: 'a Headset test not ready', title: 'Prepare test', next: false,
    run: running('headset-package', 'headset', { preparation: PREPARATION, instruction: 'Connect one Quest by USB and allow debugging.',
      prompt: { id: 'preparation', question: 'Connect one Quest by USB and allow debugging.', choices: ['Retry preparation', 'Save failure'], recovery: true } }) },
  { what: 'a Desktop test measuring', title: part('sync', 0).name, next: false,
    run: running('sync', 'desktop', { current: part('sync', 0).id, instruction: 'Hold your hand still in view.' }) },
  { what: 'a Headset test question', title: part('handlook', 0).name, next: false,
    run: running('handlook', 'headset', { current: part('handlook', 0).id, canAdvance: true, instruction: 'Can you see the app and your hands?',
      prompt: { id: 'look', question: 'Can you see the app and your hands?', choices: ['Yes', 'No', 'Could not tell'] } }) },
  { what: 'a Headset test waiting for its frame', title: part('render', 7).name, next: true,
    run: running('render', 'headset', { current: part('render', 7).id, completed: checks.find(item => item.id === 'render')!.parts.slice(0, 7).map(p => p.id), canAdvance: true,
      instruction: 'The app is open on the headset but has not drawn an immersive frame yet. Put on the headset and wait for it to track you.' }) },
];

// The run control's buttons, whether each can be seen and pressed where it is drawn, and whether a keyboard reaches it.
const CONTROL = `(() => {
  const title = document.querySelector('dialog[aria-labelledby="test-run-title"][open] .ds-dialog-title')?.textContent ?? null;
  const buttons = Array.from(document.querySelectorAll('#test-run-controls .ds-run-control > .ds-run-button'), button => {
    const r = button.getBoundingClientRect(), shown = !!button.getClientRects().length;
    return { label: button.getAttribute('aria-label'), tooltip: button.dataset.tooltip, shown, disabled: button.disabled, left: Math.round(r.left), top: Math.round(r.top),
      onTop: shown && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') === button, inert: !!button.closest('[inert]'), tabIndex: button.tabIndex };
  });
  const order = Array.from(document.querySelector('#test-run-controls .ds-run-control').children).map(child =>
    child.matches('.ds-run-button') ? child.getAttribute('aria-label') : child.matches('.ds-run-extension') ? 'capture' : child.matches('.ds-run-status') ? 'status' : child.tagName);
  const bar = document.querySelector('#test-run-controls .ds-run-control').getBoundingClientRect();
  return { title, buttons, order, bar: { left: Math.round(bar.left), top: Math.round(bar.top), width: Math.round(bar.width) } };
})()`;
type Control = { title: string | null; order: string[]; bar: { left: number; top: number; width: number }; buttons: { label: string; tooltip: string; shown: boolean; disabled: boolean; left: number; top: number; onTop: boolean; inert: boolean; tabIndex: number }[] };

test('Debug Tests: Stop and Next step sit in the header\'s run control in every test state, and a keyboard presses both', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'dt-header-controls' });
  const panel = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve)); t.after(() => panel.close());
  panel.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
  await withBrowser(async ({ navigate, evaluate, send, on }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.protocol==='http:') localStorage.setItem('panel.selected','bundled:ui-kit');` });
    // Debug Tests' route answers with the run this file puts in each state; Next and Stop are taken and the run is left
    // as it is, so what the page sends is all that is read.
    const tests = { active: STATES[0].run as CheckRun | null, posts: [] as { route: string; body: unknown }[] };
    const replies = new Set<Promise<void>>();
    let answering = true, failure: unknown;
    const reply = (requestId: string, body: unknown) => {
      if (!answering) return;
      const sent: Promise<void> = send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify(body)).toString('base64') }).then(() => {}, error => { failure ??= error; }).finally(() => replies.delete(sent));
      replies.add(sent);
    };
    on<{ requestId: string; request: { url: string; method: string; postData?: string } }>('Fetch.requestPaused', ({ requestId, request }) => {
      if (request.method === 'GET') { reply(requestId, { catalog: checks, busy: false, active: tests.active, history: [], exe: null, error: null }); return; }
      // What a test needs installed is read between tests; none is needed here.
      if (request.url.endsWith('/prerequisites')) { reply(requestId, { items: [], ready: true, installing: null }); return; }
      tests.posts.push({ route: new URL(request.url).pathname.slice('/api/debug/tests'.length), body: JSON.parse(request.postData ?? '{}') });
      reply(requestId, { accepted: true });
    });
    await send('Fetch.enable', { patterns: [{ urlPattern: `${panel.url}api/debug/tests*`, requestStage: 'Request' }] });
    const changed = () => panel.hub.send('debug-test', { run: tests.active?.id ?? 'none' });
    const until = async (expression: string, what: string) => {
      for (const end = Date.now() + 10000; !await evaluate(expression); await sleep(50)) assert.ok(Date.now() < end, what);
    };
    const key = async (name: 'Tab' | 'Enter', code: number) => {
      // A key press a button acts on carries its text, as a real keyboard's does.
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code, ...(type === 'keyDown' && name === 'Enter' ? { text: '\r' } : {}) });
    };
    try {
      for (const width of [1280, 390]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
        tests.active = STATES[0].run;
        // Each width loads its own page: the same address with only its #fragment would stay on the page already shown.
        await navigate(`${panel.url}debug/?width=${width}#test`, `!!document.querySelector('dialog[aria-labelledby="test-run-title"][open]')`);
        let place: { left: number; top: number } | null = null;
        const bars: { what: string; left: number; top: number; width: number }[] = [];
        for (const state of STATES) {
          tests.active = state.run; changed();
          await until(`document.querySelector('dialog[aria-labelledby="test-run-title"][open] .ds-dialog-title')?.textContent === ${JSON.stringify(state.title)} && document.querySelector('#test-run-controls button[aria-label="Next step"]')?.disabled === ${!state.next}`, `${width} px, ${state.what}: the dialog and Next step follow the run`);
          const control = await evaluate(CONTROL) as Control;
          const [stop, next] = control.buttons;
          assert.deepEqual(control.order.filter(item => item !== 'capture'), ['Stop', 'Next step', 'status'], `${width} px, ${state.what}: Stop, then Next step, then the state`);
          assert.ok(control.order.indexOf('capture') === -1 || control.order.indexOf('capture') > 1, `${width} px, ${state.what}: the camera follows Next step`);
          assert.deepEqual([stop.label, stop.shown, stop.disabled, stop.onTop, stop.inert, stop.tabIndex], ['Stop', true, false, true, false, 0], `${width} px, ${state.what}: Stop is shown, on top, pressable and in the tab order`);
          assert.deepEqual([next.label, next.tooltip, next.shown, next.disabled, next.inert], ['Next step', 'Next step', true, !state.next, false], `${width} px, ${state.what}: Next step is shown, ${state.next ? 'enabled' : 'disabled in place'}`);
          if (state.next) assert.deepEqual([next.onTop, next.tabIndex], [true, 0], `${width} px, ${state.what}: Next step is on top and in the tab order`);
          place ??= { left: next.left, top: next.top };
          bars.push({ what: state.what, ...control.bar });
          assert.deepEqual({ left: next.left, top: next.top }, place, `${width} px, ${state.what}: Next step keeps its place`);
        }
        // From Stop, Tab reaches Next step and Enter presses it; Stop is pressed by keyboard the same way.
        tests.posts.length = 0;
        await evaluate(`document.querySelector('#test-run-controls button[aria-label="Stop"]').focus()`);
        await key('Tab', 9);
        assert.equal(await evaluate(`document.activeElement?.getAttribute('aria-label')`), 'Next step', `${width} px: Tab moves from Stop to Next step`);
        await key('Enter', 13);
        for (const end = Date.now() + 5000; tests.posts.length < 1; await sleep(20)) assert.ok(Date.now() < end, `${width} px: Next step sends`);
        // The group waits while Next step's request is answered, so Stop takes focus once it can be pressed again.
        await until(`document.querySelector('#test-run-controls button[aria-label="Stop"]').disabled === false`, `${width} px: Stop is pressable after Next step`);
        await evaluate(`document.querySelector('#test-run-controls button[aria-label="Stop"]').focus()`);
        await key('Enter', 13);
        for (const end = Date.now() + 5000; tests.posts.length < 2; await sleep(20)) assert.ok(Date.now() < end, `${width} px: Stop sends`);
        const id = STATES.at(-1)!.run.id;
        assert.deepEqual(tests.posts, [{ route: '/next', body: { run: id } }, { route: '/stop', body: { run: id } }], `${width} px: Next step and Stop act on the running test`);
        // Between tests the control offers Start alone.
        tests.active = null; changed();
        await until(`!document.querySelector('dialog[aria-labelledby="test-run-title"][open]')`, `${width} px: the run ends`);
        const idle = await evaluate(CONTROL) as Control;
        assert.deepEqual(idle.buttons.map(button => [button.label, button.shown, button.label === 'Next step' ? button.disabled : null]), [['Start', true, null], ['Next step', true, true]], `${width} px: between tests Next step is shown and disabled`);
        assert.equal(await evaluate(`document.querySelector('#test-run-controls button[aria-label="Next step"]').getAttribute('aria-describedby')`), 'test-next-reason', `${width} px: the disabled Next step names its reason`);
        assert.match(await evaluate(`document.getElementById('test-next-reason')?.textContent ?? ''`) as string, /while a test runs/, `${width} px: the reason reads aloud`);
        // The bar is the same width and place idle, launching, running and stopping, whichever word the state shows.
        for (const word of ['Ready', 'Launching', 'Running', 'Stopping']) {
          await evaluate(`document.querySelector('#test-run-controls .ds-run-status-text').textContent = ${JSON.stringify(word)}`);
          bars.push({ what: `idle reading ${word}`, ...(await evaluate(CONTROL) as Control).bar });
        }
        assert.deepEqual(bars.filter(bar => bar.width !== bars[0].width || bar.left !== bars[0].left || bar.top !== bars[0].top), [], `${width} px: the bar keeps one width and place: ${JSON.stringify(bars)}`);
      }
    } finally { answering = false; await Promise.all(replies); }
    if (failure) throw failure;
  });
});
