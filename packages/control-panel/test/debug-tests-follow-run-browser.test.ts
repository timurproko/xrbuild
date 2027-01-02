// The captain's reports from Headset Hands and Controllers: the Quest had moved on to step 2, Controllers only, while the
// page still asked step 1's question; and pressing an answer on a question the run had left showed "Answer the current
// question." with the question staying. The page must follow the run by itself within a second or two, and a press the
// panel refuses because the run moved on must show the run as it is now, without a message, never answering for it.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { catalog, LIVE_STEPS } from '@xr-build/pc-checks/engine';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckRun } from '../ui/shared/models/debug-tests.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// The questions Headset Hands and Controllers asks in its first two steps (pc-checks observations.mjs).
const HANDS = { id: 'hands-question', question: 'Raise your hands, then press a controller trigger. What worked?', other: true, choices: ['Hands only', 'Controller also worked', 'Neither', 'Could not tell'] };
const AIM = { id: 'aim-question', question: 'Realistic: point at a button. Styles switch automatically. Where is the dot?', other: true, choices: ['On target', 'Offset', 'No dot', 'Could not tell'] };
const LOOK = { id: 'look-question', question: 'Realistic: how does the dot look?', other: true, choices: ['Sharp', 'Blurred', 'No dot', 'Could not tell'] };
const NEXT_AIM = { id: 'next-aim-question', question: 'Simple ray: point at a button. Styles switch automatically. Where is the dot?', other: true, choices: ['On target', 'Offset', 'No dot', 'Could not tell'] };
// What the dialog shows, with Next, once the next Controller Style's app draws and before its question (immersive.mjs).
const NEXT_STYLE = 'Controller Style: Simple ray';
const started = Date.now();
const runAt = (current: 'hands' | 'controllers', prompt: CheckRun['prompt'], canAdvance = false): CheckRun => ({
  id: 'run-inputs', check: 'inputs', part: 'all', platform: 'headset', app: 'bundled:ui-kit', build: 'test', start: started,
  status: 'Running', outcome: 'running', current, completed: current === 'controllers' ? ['hands'] : [], canAdvance,
  instruction: prompt?.question ?? NEXT_STYLE, ...(prompt ? {} : { displayInstruction: NEXT_STYLE }), attempt: 1, prompt, files: [],
});

async function panelAndPage(t: any, run: (page: Page) => Promise<void>) {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-tests-follow' });
  const panel = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve)); t.after(() => panel.close());
  panel.panel.headsetStatus = async () => ({ tools: true, quest: null, reason: 'No Quest is connected over USB.', problem: false });
  await withBrowser(async ({ navigate, evaluate, send, on }) => {
    // Debug Tests' route answers as the panel does for a run this file moves through its steps. Each read is answered
    // `delay` ms after the page asks, with the run as it is then, unless `held` is set by then: a read that came just
    // before the hold is kept too, so no reply carries the moved run past the hold. An answer, Next or Stop gets the
    // panel's refusal when it no longer fits the run (debug-tests.ts).
    const tests = { active: runAt('hands', HANDS) as CheckRun | null, delay: 0, held: false, reads: 0, waiting: 0, posts: [] as { route: string; body: unknown; status: number }[] };
    const kept: string[] = [], replies = new Set<Promise<void>>();
    // A reply still on its way when the test ends is awaited before the browser closes; the page's later reads get none.
    let answering = true, failure: unknown;
    const reply = (requestId: string, status: number, body: unknown) => {
      if (!answering) return;
      const sent: Promise<void> = send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify(body)).toString('base64') }).then(() => {}, error => { failure ??= error; }).finally(() => replies.delete(sent));
      replies.add(sent);
    };
    const read = (requestId: string) => {
      if (tests.held) { kept.push(requestId); return; }
      tests.waiting--; reply(requestId, 200, { catalog: catalog(), busy: false, active: tests.active, history: [], exe: null, error: null });
    };
    on<{ requestId: string; request: { url: string; method: string; postData?: string } }>('Fetch.requestPaused', ({ requestId, request }) => {
      if (request.method === 'GET') {
        tests.reads++; tests.waiting++;
        setTimeout(() => read(requestId), tests.delay);
        return;
      }
      const route = new URL(request.url).pathname.slice('/api/debug/tests'.length), body = JSON.parse(request.postData ?? '{}'), now = tests.active;
      // What a test needs installed is read between tests; none is needed here.
      if (route === '/prerequisites') { reply(requestId, 200, { items: [], ready: true, installing: null }); return; }
      const refusal = !now || body.run !== now.id ? 'This run is no longer active.'
        : route === '/answer' && body.prompt !== now.prompt?.id ? 'Answer the current question.'
          : route === '/next' && (!now.canAdvance || now.prompt) ? 'This step cannot be moved on now.' : null;
      tests.posts.push({ route, body, status: refusal ? 409 : 200 });
      reply(requestId, refusal ? 409 : 200, refusal ? { error: refusal } : { accepted: true });
    });
    await send('Fetch.enable', { patterns: [{ urlPattern: `${panel.url}api/debug/tests*`, requestStage: 'Request' }] });
    const release = () => { tests.held = false; for (const id of kept.splice(0)) read(id); };
    await navigate(`${panel.url}debug/#test`, `!!document.querySelector('dialog[aria-labelledby="test-run-title"][open]')`);
    try { await run({ evaluate, tests, release, changed: () => panel.hub.send('debug-test', { run: 'run-inputs' }) }); }
    finally { answering = false; await Promise.all(replies); }
    if (failure) throw failure;
  });
}
type Page = { evaluate(expression: string): Promise<any>; tests: { active: CheckRun | null; delay: number; held: boolean; reads: number; waiting: number; posts: { route: string; body: unknown; status: number }[] }; release(): void; changed(): void };

// What the test dialog shows: its step, the question and the buttons that answer it, and whether the header's run control
// offers Next step.
const DIALOG = `(()=>{const d=document.querySelector('dialog[aria-labelledby="test-run-title"][open]');if(!d)return null;
  return {title:d.querySelector('.ds-dialog-title').textContent,step:d.querySelector('span.muted').textContent,question:d.querySelector('.ds-dialog-instruction').textContent,
    answers:[...d.querySelectorAll('button:not(.ds-drag-handle):not(.ds-dialog-resize)')].map(b=>b.textContent),next:document.querySelector('#test-run-controls button[aria-label="Next step"]')?.disabled===false};})()`;
const showing = (title: string, prompt: CheckRun['prompt'], next = false) => ({ title, step: title === 'Hands only' ? '1 of 3' : '2 of 3', question: prompt?.id === HANDS.id ? 'Raise your hands and press a trigger: what works?' : prompt?.id === AIM.id || prompt?.id === NEXT_AIM.id ? 'Point at a button: where is the dot?' : prompt?.question ?? NEXT_STYLE, answers: prompt ? [...prompt.choices, 'Other'] : [], next });
const TOAST = `document.querySelector('.ds-toast[data-toast-id="debug-notice"]')?.textContent ?? null`;
async function shows(page: Page, expected: unknown, withinMs: number, what: string) {
  const from = Date.now();
  for (let seen; Date.now() - from < withinMs; await sleep(50)) {
    seen = await page.evaluate(DIALOG);
    if (JSON.stringify(seen) === JSON.stringify(expected)) return;
  }
  assert.deepEqual(await page.evaluate(DIALOG), expected, `${what} within ${withinMs} ms (${page.tests.reads} reads)`);
}
// An answer in the dialog, or Stop and Next step in the header's run control.
const press = (page: Page, label: string) => page.evaluate(`([...document.querySelector('dialog[aria-labelledby="test-run-title"][open]').querySelectorAll('button')].find(b=>b.textContent===${JSON.stringify(label)}) ?? document.querySelector('#test-run-controls button[aria-label=${JSON.stringify(label)}]')).click()`);

test('a running Debug Tests page follows the run to its next step while events keep replacing slow reads, and after a lost event', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  await panelAndPage(t, async page => {
    const { tests } = page;
    await shows(page, showing('Hands only', HANDS), 20000, 'the first step');
    // On the Quest the app reports its inputs every second and each report is a panel event, so the page starts a read
    // about once a second. Here a read takes longer than the time between two events.
    tests.delay = 700;
    const events = setInterval(page.changed, 300);
    try {
      const before = tests.reads;
      for (const end = Date.now() + 20000; tests.reads < before + 4; await sleep(50)) assert.ok(Date.now() < end, 'The events bring reads');
      tests.active = runAt('controllers', AIM);
      await shows(page, showing('Controllers only', AIM), 2500, 'with events every 300 ms and reads of 700 ms, the next step shows');
    } finally { clearInterval(events); }
    tests.delay = 0;
    for (const end = Date.now() + 5000; tests.waiting; await sleep(20)) assert.ok(Date.now() < end, 'The reads finish');
    // The next question comes with no event at all.
    tests.active = runAt('controllers', LOOK);
    await shows(page, showing('Controllers only', LOOK), 2500, 'with its event lost, the next question shows');

    for (const [family, label, check, part, title, step, question, answers] of [
      ['pointer', 'Dot Style Ring', 'pointer-input', 'pointer', 'Live Pointer', '1 of 1', 'Is the dot a ring?', ['Yes', 'No']],
      ['pointer', 'Hand ray dot on tip', 'pointer-input', 'pointer', 'Live Pointer', '1 of 1', 'Aim a hand ray at a button, lean back 30 cm. Dot on tip?', ['Yes', 'No', 'Other']],
      ['input', 'Hands added', 'pointer-models', 'input', 'Live Input', '2 of 2', 'Put down the controllers and touch a button. Did it press?', ['Yes', 'No']],
    ] as const) {
      const spec = LIVE_STEPS[family].find(item => item.label === label)!;
      const prompt = { id: label, ...spec.display, choices: spec.choices.filter(choice => choice !== 'Other'), other: spec.choices.includes('Other') };
      tests.active = { ...runAt('controllers', prompt), id: check, check, current: part, completed: [], displayInstruction: prompt.question };
      page.changed();
      await shows(page, { title, step, question, answers, next: false }, 5000, label);
    }
  });
});

test('an answer, Next or Stop pressed after the run moved on shows the run as it is now, without a message, and answers nothing', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  await panelAndPage(t, async page => {
    const { tests } = page;
    await shows(page, showing('Hands only', HANDS), 20000, 'the first step');
    // The run moves on and the page's reads are kept from it, so it still shows the old step when the person presses. The
    // press comes just after a read the page asked by itself, a second before its next one: the read that follows within
    // half a second is the press's own.
    const pressAfterMove = async (label: string, now: CheckRun | null) => {
      tests.held = true; tests.active = now;
      const reads = tests.reads;
      for (const end = Date.now() + 5000; tests.reads === reads; await sleep(10)) assert.ok(Date.now() < end, 'The page reads a running test by itself');
      const from = Date.now(), before = tests.reads;
      await press(page, label);
      while (tests.reads === before && Date.now() - from < 500) await sleep(10);
      assert.equal(tests.reads, before + 1, `${label}: the refused press reads the run at once`);
      page.release();
    };
    await pressAfterMove('Hands only', runAt('controllers', AIM));
    await shows(page, showing('Controllers only', AIM), 2000, 'after the refused answer, the current question');
    assert.equal(await page.evaluate(TOAST), null, 'A refused answer shows no message');

    tests.active = runAt('controllers', null, true); page.changed();
    await shows(page, showing('Controllers only', null, true), 5000, 'the next style\'s wait offers Next');
    await pressAfterMove('Next step', runAt('controllers', NEXT_AIM));
    await shows(page, showing('Controllers only', NEXT_AIM), 2000, 'after the refused Next, the current question');
    assert.equal(await page.evaluate(TOAST), null, 'A refused Next shows no message');

    await pressAfterMove('Stop', null);
    await shows(page, null, 2000, 'after the refused Stop, the run has ended');
    assert.equal(await page.evaluate(TOAST), null, 'A refused Stop shows no message');
    assert.deepEqual(tests.posts, [
      { route: '/answer', body: { run: 'run-inputs', prompt: HANDS.id, answer: 'Hands only' }, status: 409 },
      { route: '/next', body: { run: 'run-inputs' }, status: 409 },
      { route: '/stop', body: { run: 'run-inputs' }, status: 409 },
    ], 'Each press is sent once, for the question and run the page showed');
  });
});
