import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('every tab strip reorders by drag and drop; the order is remembered per page and strip', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(expr); };
    const order = `Array.from(document.querySelectorAll('#xrb-console .activity-tabs [role="tab"]'),t=>t.textContent.trim())`;
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#activity-log-tab')`);
    // The console's tabs: shown from the status bar.
    await evaluate(`document.querySelector('[data-console-item="log"]').click()`);
    assert.deepEqual(await evaluate(order), ['Jobs', 'Logs', 'Debug']);
    assert.equal(await evaluate(`Array.from(document.querySelectorAll('[role="tablist"] > [role="tab"]')).every(t=>t.draggable === !t.hasAttribute('data-xrb-tab-pinned'))`), true, 'text and icon tabs are all draggable, a pinned tab (Settings APP) is not');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-xrb-tab-pinned]')].map(t=>t.dataset.tab)`), ['app'], 'APP is the one pinned tab');
    // Drag Jobs onto the right half of Logs: Jobs lands after Logs.
    await evaluate(`(()=>{const dt=new DataTransfer(),from=document.querySelector('#activity-jobs-tab'),to=document.querySelector('#activity-log-tab'),r=to.getBoundingClientRect(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.right-2,clientY:r.top+4};
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));to.dispatchEvent(new DragEvent('dragover',at));to.dispatchEvent(new DragEvent('drop',at));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));})()`);
    assert.deepEqual(await evaluate(order), ['Logs', 'Jobs', 'Debug']);
    // Dragging far past the strip (no "not allowed" area) drops at the end; far before it, at the start.
    const dragTo = (id: string, x: string) => evaluate(`(()=>{const dt=new DataTransfer(),from=document.querySelector('#${id}'),card=document.querySelector('#xrb-console').getBoundingClientRect(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:${x},clientY:card.bottom-10};
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));const over=new DragEvent('dragover',at);document.body.dispatchEvent(over);document.body.dispatchEvent(new DragEvent('drop',at));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return over.defaultPrevented})()`);
    assert.equal(await dragTo('activity-debug-tab', 'card.right-10'), true, 'a drop is allowed anywhere while a tab is dragged');
    assert.deepEqual(await evaluate(order), ['Logs', 'Jobs', 'Debug']);
    await dragTo('activity-jobs-tab', 'card.right-10');
    assert.deepEqual(await evaluate(order), ['Logs', 'Debug', 'Jobs']);
    await dragTo('activity-debug-tab', '0');
    assert.deepEqual(await evaluate(order), ['Debug', 'Logs', 'Jobs']);
    // Arrow keys follow the visible order.
    await evaluate(`document.querySelector('#activity-log-tab').click();document.querySelector('#activity-log-tab').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
    assert.equal(await evaluate(`document.querySelector('#activity-jobs-tab').getAttribute('aria-selected')`), 'true');
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#activity-log-tab')`);
    await until(`${order}.join()==='Debug,Logs,Jobs'`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-console-item]')].map(b=>b.dataset.consoleItem)`), ['debug', 'log', 'jobs'], 'the status bar items follow the saved order');
    // The workflow tabs re-render with every project view: their saved order is re-applied each time.
    await evaluate(`(()=>{const dt=new DataTransfer(),from=document.querySelector('[data-surface="build"]'),to=document.querySelector('[data-surface="display"]'),r=to.getBoundingClientRect(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+2,clientY:r.top+4};
      from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));to.dispatchEvent(new DragEvent('dragover',at));to.dispatchEvent(new DragEvent('drop',at));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));})()`);
    const surfaces = `Array.from(document.querySelectorAll('.project-workflow-tabs [role="tab"]'),t=>t.textContent.trim()).join()`;
    assert.equal(await evaluate(surfaces), 'Build,Run');
    const lower = await evaluate(`(()=>{const card=document.querySelector('.component-settings-card');if(!card.hasAttribute('data-collapsed'))card.querySelector('[data-collapse]').click();const list=card.querySelector('.settings-section-tabs'),tabs=[...list.querySelectorAll('[role="tab"]')],from=tabs.find(t=>t.dataset.tab==='mouse'),to=tabs.at(-1),r=to.getBoundingClientRect(),dt=new DataTransfer(),at={bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.right+80,clientY:r.bottom+60};from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));document.body.dispatchEvent(new DragEvent('dragover',at));document.body.dispatchEvent(new DragEvent('drop',at));const movable=[...list.querySelectorAll('[role="tab"]:not([data-xrb-tab-pinned])')],result={last:movable.at(-1).dataset.tab,pinnedLast:[...list.querySelectorAll('[role="tab"]')].at(-1).dataset.tab,dimmed:!!list.querySelector('.xrb-tab-dragging')};from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return result;})()`);
    assert.deepEqual(lower, { last: 'mouse', pinnedLast: 'app', dimmed: false }, 'lower settings tabs land synchronously before dragend without a click, before the pinned APP');
    await evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
    assert.equal(await evaluate(`!!document.querySelector('[role="tab"].xrb-tab-dragging')`), false, 'a late dragstart animation frame cannot re-dim a finished tab');
    await evaluate(`Array.from(document.querySelectorAll('#projects .proj')).find(x=>x.textContent.trim()==='plain')?.click()`);
    await until(`document.querySelector('#projects .proj.selected')?.textContent.trim()==='plain'`);
    await until(`${surfaces}==='Build,Run'`);
  });
});
