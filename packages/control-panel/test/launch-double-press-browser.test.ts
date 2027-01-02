import assert from 'node:assert/strict';
import test from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { barrier, runOperationFixture } from './run-operation.fixture.ts';

// Intent (XR2-1125 part one-launch-sequence): a double click on Play, 60 to 150 ms apart, starts one launch on Browser and on
// Desktop and shows no dialog, and a deliberate Stop or Play right after a launch, with an old reply still pending, is never
// swallowed. The clicks are real pointer input (press and release with a click count), so the page sees the second click of a
// double click as the browser reports it. The page is the real one; only the browser and the host are stand-ins.

const PLAY = `document.querySelector('#run-dock .ds-run-button:not(.ds-run-pause)')`;

type Session = { send(method: string, params?: object): Promise<any>; evaluate(expression: string): Promise<any> };
/** A real mouse click on the centre of the element: the page receives pointer events and a click whose `detail` is the count. */
async function clickPlay({ send, evaluate }: Session, clickCount = 1) {
  const { x, y } = await evaluate(`(() => { const r = ${PLAY}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount });
}
const until = (evaluate: Session['evaluate']) => async (what: string, expression: string) => {
  for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); }
  assert.fail(`${what}: ${await evaluate(`document.querySelector('#detail')?.textContent`)}`);
};
const label = `${PLAY}.getAttribute('aria-label')`;

for (const [platform, id] of [['Browser', 'page'], ['Desktop', 'desk']] as const) {
  test(`a double click on Play, 60 to 150 ms apart, starts one ${platform} launch and shows no dialog`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 }, async t => {
    const f = await runOperationFixture(t), capture = f.panel.runSettings.capture.bind(f.panel.runSettings), doors: string[] = [], begin = f.panel.launches.begin.bind(f.panel.launches);
    f.panel.launches.begin = (...args: [string, string]) => { doors.push(args[1]); return begin(...args); };
    f.panel.runSettings.capture = async (...args: unknown[]) => { await sleep(400); return capture(...args); };
    await withBrowser(async session => {
      const { navigate, evaluate } = session, wait = until(evaluate), seen: string[] = [];
      for (const gap of [60, 100, 150]) {
        doors.length = 0; f.started.length = 0; f.opened.length = 0;
        await navigate(`${f.server.url}?project=${id}`, `!!document.querySelector('button.proj[data-id="${id}"]')`);
        await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
        await wait('Play enabled', `!!${PLAY} && !${PLAY}.disabled && ${label} === 'Start'`);
        await clickPlay(session, 1);
        await sleep(gap);
        seen.push(await evaluate(label));
        await clickPlay(session, 2);
        for (let i = 0; i < 100 && f.started.length + f.opened.length === 0; i++) await sleep(50);
        await sleep(800);
        assert.equal(f.started.length + f.opened.length, 1, `one launch after a double click ${gap} ms apart`);
        assert.equal(f.panel.runner.state().phase, 'running', 'the app ends running');
        assert.deepEqual(doors, [platform], 'the page sent one launch request: the second click of the gesture was ignored there');
        assert.equal(await evaluate(`!!document.querySelector('dialog[open], .ds-dialog[open]') || /Something went wrong/.test(document.body.innerText)`), false, 'no dialog');
        // A deliberate Stop, a plain click after the gesture, ends the run.
        await wait('Stop offered', `${label} === 'Stop' && !${PLAY}.disabled`);
        await sleep(600);
        await clickPlay(session, 1);
        await wait('stopped', `${label} === 'Start'`);
        for (let i = 0; i < 100 && f.panel.runner.state().phase !== 'idle'; i++) await sleep(50);
        assert.equal(f.panel.runner.state().phase, 'idle');
      }
      assert.ok(seen.every(l => l === 'Start' || l === 'Stop'), `second clicks landed on ${seen.join(', ')}`);
    });
  });

  test(`the second click of a double click lands on Stop after the bar turned, and starts nothing and stops nothing on ${platform}`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 }, async t => {
    const f = await runOperationFixture(t);
    await withBrowser(async session => {
      const { navigate, evaluate } = session, wait = until(evaluate);
      await navigate(`${f.server.url}?project=${id}`, `!!document.querySelector('button.proj[data-id="${id}"]')`);
      await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
      await wait('Play enabled', `!!${PLAY} && !${PLAY}.disabled && ${label} === 'Start'`);
      await clickPlay(session, 1);
      await wait('the bar turned to Stop', `${label} === 'Stop'`);
      await clickPlay(session, 2);
      for (let i = 0; i < 100 && f.panel.runner.state().phase !== 'running'; i++) await sleep(50);
      await sleep(500);
      assert.equal(f.panel.runner.state().phase, 'running', 'the second click of the gesture did not stop the launch');
      assert.equal(f.started.length + f.opened.length, 1);
    });
  });

  test(`Stop sent while a ${platform} launch is in admission ends it, and Play at once starts a new one while the old reply is pending`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 }, async t => {
    const f = await runOperationFixture(t), capture = f.panel.runSettings.capture.bind(f.panel.runSettings);
    const entered = barrier(), gate = barrier();
    let calls = 0;
    f.panel.runSettings.capture = async (...args: unknown[]) => { if (calls++ === 0) { entered.open(); await gate.opened; } return capture(...args); };
    await withBrowser(async session => {
      const { navigate, evaluate } = session, wait = until(evaluate);
      await navigate(`${f.server.url}?project=${id}`, `!!document.querySelector('button.proj[data-id="${id}"]')`);
      await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
      await wait('Play enabled', `!!${PLAY} && !${PLAY}.disabled && ${label} === 'Start'`);
      await clickPlay(session, 1);
      await entered.opened;
      await wait('the bar reads Launching with its button disabled', `${PLAY}.disabled`);
      assert.equal(await evaluate(`fetch('/api/run/stop',{method:'POST'}).then(r=>r.status)`), 200, 'Stop answered while the bar read Launching');
      await wait('Play offered again', `${label} === 'Start' && !${PLAY}.disabled`);
      // At once, with the stopped launch's admission reply still pending.
      await clickPlay(session, 1);
      for (let i = 0; i < 100 && f.started.length + f.opened.length === 0; i++) await sleep(50);
      assert.equal(f.started.length + f.opened.length, 1, 'Play right after Stop starts a launch');
      gate.open();
      await sleep(800);
      assert.equal(f.started.length + f.opened.length, 1, 'the stopped launch never opened the app, even when its reply came late');
      assert.equal(f.panel.runner.state().phase, 'running', 'the new launch is the one that runs');
    });
  });

  test(`a press refused at once while a ${platform} launch is in admission leaves the page's launch alone, and Play works after Stop`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 120_000 }, async t => {
    const f = await runOperationFixture(t), capture = f.panel.runSettings.capture.bind(f.panel.runSettings);
    const entered = barrier(), gate = barrier();
    let calls = 0;
    f.panel.runSettings.capture = async (...args: unknown[]) => { if (calls++ === 0) { entered.open(); await gate.opened; } return capture(...args); };
    await withBrowser(async session => {
      const { navigate, evaluate } = session, wait = until(evaluate);
      await navigate(`${f.server.url}?project=${id}`, `!!document.querySelector('button.proj[data-id="${id}"]')`);
      await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
      await wait('Play enabled', `!!${PLAY} && !${PLAY}.disabled && ${label} === 'Start'`);
      await clickPlay(session, 1);
      await entered.opened;
      const sent = Date.now(), refused = await f.client.act(id, id === 'desk' ? 'run' : 'preview', { mode: 'built' });
      assert.equal(refused.status, 409); assert.equal(refused.json.details.reason, 'launch-in-progress');
      assert.ok(Date.now() - sent < 2_000, `the second press was refused at once, not after the held admission (${Date.now() - sent} ms)`);
      assert.equal(f.started.length + f.opened.length, 0, 'the refused press started nothing');
      assert.equal(await evaluate(`fetch('/api/run/stop',{method:'POST'}).then(r => r.status)`), 200);
      await wait('Play offered again', `${label} === 'Start' && !${PLAY}.disabled`);
      await clickPlay(session, 1);
      for (let i = 0; i < 100 && f.started.length + f.opened.length === 0; i++) await sleep(50);
      assert.equal(f.started.length + f.opened.length, 1, 'Play after the refusal and Stop starts one launch');
      gate.open();
      await sleep(800);
      assert.equal(f.started.length + f.opened.length, 1, 'the stopped launch never opened the app');
    });
  });
}
