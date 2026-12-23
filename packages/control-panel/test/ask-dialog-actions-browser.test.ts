import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('new and destructive project dialogs keep equal compact actions and distinct tones', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    const actions = () => evaluate(`(() => { const ok = document.querySelector('#ask-ok'), cancel = document.querySelector('#ask-cancel'); return { widths: [ok.getBoundingClientRect().width, cancel.getBoundingClientRect().width], background: getComputedStyle(ok).backgroundColor, type: ok.type }; })()`);
    await evaluate(`document.querySelector('#new-project').click()`);
    await until(`document.querySelector('#ask').open`);
    const create = await actions();
    assert.deepEqual(create.widths, [96, 96]);
    assert.equal(create.type, 'submit');
    await evaluate(`document.querySelector('#ask-cancel').click()`);
    await until(`!document.querySelector('#ask').open`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
    await until(`!document.querySelector('#ctx-menu').hidden`);
    await evaluate(`document.querySelector('#ctx-menu [data-act="delete"]').click()`);
    await until(`document.querySelector('#ask').open`);
    const remove = await actions();
    assert.deepEqual(remove.widths, [96, 96]);
    assert.equal(remove.type, 'button');
    assert.notEqual(remove.background, create.background, 'destructive confirmation has a distinct tone');
    await evaluate(`document.querySelector('#ask-cancel').click()`);
    await until(`!document.querySelector('#ask').open`);
  });
});
