import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';

test('New project shows progress on its confirmation while the request is pending', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate, send, on }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('#new-project')`);
    await evaluate(`document.querySelector('#new-project').click()`);
    await until(`document.querySelector('#ask').open`);
    let pausedRequest = '';
    const stopListening = on<{ requestId: string }>('Fetch.requestPaused', ({ requestId }) => { pausedRequest = requestId; });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/projects/new', requestStage: 'Request' }] });
    await evaluate(`(() => { const input = document.querySelector('#ask-input'); input.value = 'Sample project'; input.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#ask-ok').click(); })()`);
    for (let i = 0; i < 100 && !pausedRequest; i++) await sleep(50);
    assert.ok(pausedRequest, 'the real creation request is pending');
    assert.deepEqual(await evaluate(`[document.querySelector('#ask-ok').textContent, document.querySelector('#ask-ok').getAttribute('aria-busy'), document.querySelector('#ask-ok').disabled]`), ['Creating…', 'true', true]);
    await send('Fetch.continueRequest', { requestId: pausedRequest });
    await until(`!!document.querySelector('#projects [data-id="sample-project"]')`);
    await send('Fetch.disable');
    stopListening();
  });
});
