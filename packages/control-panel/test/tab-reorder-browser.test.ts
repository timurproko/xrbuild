import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('retiring a dragged contribution cancels the drop and releases unrelated drags', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate }) => {
    await navigate(f.server.url, `!!document.querySelector('#activity-jobs-tab')`);
    for (const beforeObserver of [true, false]) {
      const result = await evaluate(`(async () => {
        const errors = [], onError = event => errors.push(event.message);
        window.addEventListener('error', onError);
        const owner = document.xrbConsole.registerTab({id:'extra',label:'Extra'});
        const source = document.querySelector('#activity-extra-tab'), target = document.querySelector('#activity-jobs-tab');
        const at = { bubbles:true, cancelable:true, dataTransfer:new DataTransfer(), clientX:target.getBoundingClientRect().left };
        const claimed = (node, type) => !node.dispatchEvent(new DragEvent(type, at));
        const line = () => !!document.querySelector('.ds-tab-drop-line');
        claimed(source, 'dragstart');
        claimed(target, 'dragover');
        const indicated = line();
        owner.dispose();
        if (!${beforeObserver}) await Promise.resolve();
        const staleLine = !${beforeObserver} && line();
        const drop = claimed(target, 'drop');
        at.dataTransfer = new DataTransfer();
        claimed(document.body, 'dragstart');
        const unrelated = ['dragenter', 'dragover', 'drop'].some(type => claimed(target, type));
        window.removeEventListener('error', onError);
        return { indicated, staleLine, drop, unrelated, line:line(), errors };
      })()`);
      assert.deepEqual(result, { indicated:true, staleLine:false, drop:false, unrelated:false, line:false, errors:[] });
    }
  });
});

test('every tab strip reorders by drag and drop; the order is remembered per page and strip', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    const order = `Array.from(document.querySelectorAll('.ds-status-bar [role=tablist] > [role=tab]'),t=>t.querySelector('span').textContent)`;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#activity-log-tab')`);
    // This journey is about the built-in tabs: the Screenshots panel is unticked in Panels, as a person can.
    await evaluate(`localStorage.setItem('panel.statusHiddenTabs', JSON.stringify(['screenshots']))`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#activity-log-tab')`);
    // The console can be reordered without opening it.
    assert.equal(await evaluate(`document.xrbConsole.open`), false);
    assert.deepEqual(await evaluate(order), ['Jobs', 'Logs', 'Debug']);
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('[role="tablist"] > [role="tab"]')).every(t=>t.draggable === !t.hasAttribute('data-ds-tab-pinned'))`), true, 'text and icon tabs are all draggable, a pinned tab is not');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-ds-tab-pinned]')].map(t=>t.dataset.tab)`), [], 'App is not a pinned tab');
    // Drag Jobs onto the right half of Logs: Jobs lands after Logs.
    await evaluate(`(()=>{const dt=new DataTransfer(),from=document.querySelector('#activity-jobs-tab'),to=document.querySelector('#activity-log-tab'),r=to.getBoundingClientRect(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.right-2,clientY:r.top+4};
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));to.dispatchEvent(new DragEvent('dragover',at));to.dispatchEvent(new DragEvent('drop',at));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));})()`);
    assert.deepEqual(await evaluate(order), ['Logs', 'Jobs', 'Debug']);
    assert.equal(await evaluate(`document.xrbConsole.open`), false);
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    // Dragging far past the strip (no "not allowed" area) drops at the end; far before it, at the start.
    const dragTo = (id: string, x: string) => evaluate(`(()=>{const dt=new DataTransfer(),from=document.querySelector('#${id}'),card=document.querySelector('#ds-console').getBoundingClientRect(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:${x},clientY:card.bottom-10};
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));const over=new DragEvent('dragover',at);document.body.dispatchEvent(over);document.body.dispatchEvent(new DragEvent('drop',at));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return over.defaultPrevented})()`);
    assert.equal(await dragTo('activity-debug-tab', 'card.right-10'), true, 'a drop is allowed anywhere while a tab is dragged');
    assert.deepEqual(await evaluate(order), ['Logs', 'Jobs', 'Debug']);
    await dragTo('activity-jobs-tab', 'card.right-10');
    assert.deepEqual(await evaluate(order), ['Logs', 'Debug', 'Jobs']);
    await dragTo('activity-debug-tab', '0');
    assert.deepEqual(await evaluate(order), ['Debug', 'Logs', 'Jobs']);
    // Arrow keys follow the visible order.
    await evaluate(`document.querySelector('#activity-log-tab').focus()`);
    const codes = { ArrowRight: 39, Home: 36, End: 35, Enter: 13 };
    const press = async (key: keyof typeof codes, modifiers = 0) => {
      const input = { key, code: key, modifiers, windowsVirtualKeyCode: codes[key] };
      await send('Input.dispatchKeyEvent', { ...input, type: 'keyDown', text: key === 'Enter' ? '\r' : '' });
      await send('Input.dispatchKeyEvent', { ...input, type: 'keyUp' });
    };
    await press('ArrowRight');
    assert.equal(await evaluate(`document.querySelector('#activity-jobs-tab').getAttribute('aria-selected')`), 'true');
    await press('Home');
    assert.equal(await evaluate(`document.activeElement.dataset.consoleItem`), 'debug');
    await press('ArrowRight', 1);
    assert.deepEqual(await evaluate(order), ['Logs', 'Debug', 'Jobs']);
    assert.equal(await evaluate(`document.activeElement.dataset.consoleItem`), 'debug');
    await press('Home'); await press('ArrowRight', 1);
    await press('End');
    assert.equal(await evaluate(`document.activeElement.dataset.consoleItem`), 'jobs');
    await press('Enter');
    assert.equal(await evaluate(`document.xrbConsole.open`), false);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#activity-log-tab')`);
    await until(`${order}.join()==='Debug,Logs,Jobs'`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-console-item]')].map(b=>b.dataset.consoleItem)`), ['debug', 'log', 'jobs'], 'the status bar items follow the saved order');
    // The tab handle holds React-rendered elements, whose fibers Chrome cannot return by value, so each call ends on true.
    // A contributed tab can arrive after the initial render and disappear between visits.
    await evaluate(`window.recordings = document.xrbConsole.registerTab({id:'recordings',label:'Recordings'});document.querySelector('#activity-jobs-tab').focus();true`);
    await press('ArrowRight', 1);
    assert.deepEqual(await evaluate(order), ['Debug', 'Logs', 'Recordings', 'Jobs']);
    await evaluate(`window.recordings.dispose();document.querySelector('#activity-debug-tab').focus()`);
    await press('ArrowRight', 1);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#activity-log-tab')`);
    await evaluate(`document.querySelector('#activity-jobs-tab').focus();window.recordings = document.xrbConsole.registerTab({id:'recordings',label:'Recordings'});true`);
    assert.deepEqual(await evaluate(order), ['Logs', 'Debug', 'Recordings', 'Jobs']);
    assert.equal(await evaluate(`document.activeElement.dataset.consoleItem`), 'jobs', 'restoring the saved order keeps focus');
    await evaluate(`window.recordings.show();document.querySelector('#activity-recordings-tab').focus();window.recordings.dispose()`);
    assert.equal(await evaluate(`document.activeElement.dataset.consoleItem`), 'log');
    assert.equal(await evaluate(`document.querySelector('.ds-console-title').textContent`), 'Logs');
    // The workflow tabs re-render with every project view: their saved order is re-applied each time.
    await evaluate(`(()=>{const dt=new DataTransfer(),from=document.querySelector('[data-surface="build"]'),to=document.querySelector('[data-surface="display"]'),r=to.getBoundingClientRect(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+2,clientY:r.top+4};
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));to.dispatchEvent(new DragEvent('dragover',at));to.dispatchEvent(new DragEvent('drop',at));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));})()`);
    const surfaces = `Array.from(document.querySelectorAll('.project-workflow-tabs [role="tab"]'),t=>t.textContent.trim()).join()`;
    assert.equal(await evaluate(surfaces), 'Build,Run');
    const lower = await evaluate(`(()=>{const card=document.querySelector('.component-settings-card');if(!card.hasAttribute('data-collapsed'))card.querySelector('[data-collapse]').click();const list=card.querySelector('.settings-section-tabs'),tabs=[...list.querySelectorAll('[role="tab"]')],from=tabs.find(t=>t.dataset.tab==='mouse'),to=tabs.at(-1),r=to.getBoundingClientRect(),dt=new DataTransfer(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.right+80,clientY:r.bottom+60};from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));document.body.dispatchEvent(new DragEvent('dragover',at));document.body.dispatchEvent(new DragEvent('drop',at));const result={last:[...list.querySelectorAll('[role="tab"]')].at(-1).dataset.tab,appBelow:card.nextElementSibling.matches('.app-settings-card'),dimmed:!!list.querySelector('.ds-tab-dragging')};from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return result;})()`);
    assert.deepEqual(lower, { last: 'mouse', appBelow: true, dimmed: false }, 'lower settings tabs land synchronously before dragend without moving the App card');
    await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    assert.equal(await evaluate(`!!document.querySelector('[role="tab"].ds-tab-dragging')`), false, 'a late dragstart animation frame cannot re-dim a finished tab');
    await evaluate(`Array.from(document.querySelectorAll('#projects .proj')).find(x=>x.textContent.trim()==='plain')?.click()`);
    await until(`document.querySelector('#projects .proj.selected')?.textContent.trim()==='plain'`);
    await until(`${surfaces}==='Build,Run'`);
  });
});
