import assert from 'node:assert/strict';
import { PRESS_REVIEW_UPDATE } from './helpers/update-review.ts';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { type JobContext } from '../src/jobs.ts';
import { fixture } from './helpers/update-fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const gate = () => { let release!: () => void; const wait = new Promise<void>(resolve => { release = resolve; }); return { wait, release }; };
const until = async (check: () => boolean | Promise<boolean>) => {
  const end = Date.now() + 10000;
  while (Date.now() < end) { if (await check()) return; await sleep(25); }
  assert.fail('Timed out waiting for maintenance UI');
};

for (const action of ['rebuild', 'update'] as const) test(`${action}: delayed preflight and repeated action cannot reopen or start a second phase after Cancel`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const preflight = gate(), cleanup = gate(), held = gate();
  let server: ReturnType<typeof createServer> | undefined;
  t.after(async () => {
    preflight.release(); cleanup.release();
    if (server) { for (const job of server.panel.jobs.active()) server.panel.jobs.cancel(job.id); await Promise.all(server.panel.jobs.active().map(job => server!.panel.jobs.wait(job))); await server.close(); }
  });
  const f = await fixture(t);
  server = createServer({ repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  let checks = 0, phases = 0;
  server.panel.desktopSetup = { isBusy: async () => false, check: async () => {
    checks++; await preflight.wait; return { canBuild: true, busy: false, steps: [] };
  } } as never;
  const work = async (ctx: JobContext) => {
    phases++; held.release();
    if (action === 'update') ctx.line('step pull');
    try { await ctx.run(process.execPath, ['-e', 'console.log("active command");setInterval(()=>{},1000)']); }
    catch (error) { if (ctx.signal?.aborted) await cleanup.wait; throw error; }
    assert.fail('another build phase ran after Cancel');
  };
  if (action === 'rebuild') (server.panel as unknown as { prepareFor: typeof work }).prepareFor = work;
  else server.panel.updateDeps = { git: f.runner, outputsReady: async () => false, setupServices: async (_core, _workspace, ctx) => work(ctx) };
  // Update needs no real Git advance to exercise its explicit start route and held preparation.
  if (action === 'update') {
    await fs.mkdir(path.join(f.core.checkout, 'embedded'), { recursive: true });
    await fs.writeFile(path.join(f.core.checkout, 'embedded/package.json'), '{"private":true}');
    // Update opens on its review, which offers Update only when origin has something new.
    await f.workspace.publish('incoming.txt', 'new on origin\n');
  }
  await new Promise<void>(resolve => server!.server.listen(server!.port, '127.0.0.1', resolve));
  await withBrowser(async browser => {
    // Rebuild and Update live in the status bar; the item shows while needed, so the test marks it needed and clicks
    // the real status bar button (the real Apps action handlers, not a component-only mock).
    const chip = action === 'rebuild' ? `[data-status-more="rebuildAll"]` : `.ds-status-bar [data-status-item="update"]`;
    const ready = `document.querySelector('${chip}').checkVisibility()`;
    const press = `(()=>{const bar=document.xrbStatusBar;
      if('${action}'==='update')bar.set('update',{needed:true,reason:'Test'});
      else if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();
      if(!${ready})return false;
      document.querySelector('${chip}').click();return true;
    })()`;
    await browser.navigate(server!.url, `!!document.xrbStatusBar&&!!document.querySelector('${chip}')`);
    assert.equal(await browser.evaluate(press), true, `${action} must be visible before pressing its chip`);
    await until(() => browser.evaluate(`!!document.querySelector('[data-ds-rebuild-dialog]')?.open`));
    if (action === 'update') await browser.evaluate(PRESS_REVIEW_UPDATE);
    await until(() => browser.evaluate(`document.querySelector('[data-ds-rebuild-cancel]')?.checkVisibility() === true`));
    // The dialog eases between its sizes for about 0.22 s; each footer is read once that ease has ended, where it rests.
    await until(() => browser.evaluate(`document.querySelector('[data-ds-rebuild-dialog]').getAnimations().every(a => a instanceof CSSAnimation)`));
    const pending =await browser.evaluate(`(()=>{const q=s=>document.querySelector(s),b=q('[data-ds-rebuild-cancel]'),r=b.getBoundingClientRect();return {visible:b.checkVisibility(),disabled:b.disabled,label:b.textContent,y:r.y,x:r.x};})()`);
    assert.equal(pending.visible, true); assert.equal(pending.disabled, true); assert.equal(pending.label, 'Cancel');
    await browser.evaluate(press);
    await sleep(100);
    assert.equal(checks, 1, 'a repeated click must join the first prerequisite check');
    preflight.release();
    await until(() => browser.evaluate(`document.querySelector('[data-ds-rebuild-cancel]')?.disabled === false`));
    await until(() => browser.evaluate(`document.querySelector('[data-ds-rebuild-dialog]').getAnimations().every(a => a instanceof CSSAnimation)`));
    const enabled =await browser.evaluate(`(()=>{const r=document.querySelector('[data-ds-rebuild-cancel]').getBoundingClientRect();return {y:r.y,x:r.x};})()`);
    assert.equal(enabled.x, pending.x); assert.equal(enabled.y, pending.y, 'enabling Cancel must not move the footer');
    // Before its held phase, Update runs about 80 Git processes in the two fixture checkouts, one at a time. On a busy
    // Windows computer that took over 10 s, past until's bound, so the test's own time limit bounds this wait. Its abort
    // also ends the wait: a phase that never starts must still let withBrowser close Chrome, or the test file never exits.
    await Promise.race([held.wait, new Promise((_, reject) => t.signal.addEventListener('abort', () => reject(t.signal.reason), { once: true }))]);
    if (action === 'update') await until(() => browser.evaluate(`document.querySelector('[data-ds-rebuild-title]').textContent.includes('(4/6)')`));
    const active = await browser.evaluate(`({title:document.querySelector('[data-ds-rebuild-title]').textContent,message:document.querySelector('[data-ds-rebuild-message]').textContent})`);
    await browser.evaluate(`document.querySelector('[data-ds-rebuild-cancel]').click()`);
    await sleep(650); // Includes a status poll while the server is still doing owned cleanup.
    const stopping = await browser.evaluate(`(()=>{const q=s=>document.querySelector(s),b=q('[data-ds-rebuild-cancel]');return {open:q('[data-ds-rebuild-dialog]').open,title:q('[data-ds-rebuild-title]').textContent,message:q('[data-ds-rebuild-message]').textContent,disabled:b.disabled,label:b.textContent};})()`);
    assert.equal(stopping.open, true); assert.equal(stopping.disabled, true); assert.equal(stopping.label, 'Cancel');
    assert.equal(stopping.title, active.title); assert.equal(stopping.message, active.message);
    cleanup.release();
    await until(() => browser.evaluate(`!document.querySelector('[data-ds-rebuild-dialog]').open && !!document.querySelector('.ds-toast')`));
    await sleep(1000);
    assert.equal(await browser.evaluate(`document.querySelector('[data-ds-rebuild-dialog]').open`), false, 'no late placeholder reopens after cancellation');
    const jobs = server!.panel.jobs.list();
    assert.equal(jobs.length, 1); assert.equal(phases, 1); assert.equal(jobs[0].state, 'cancelled');
    assert.ok(!jobs[0].lines.includes('Rebuild complete.'));
    assert.equal(await browser.evaluate(`document.querySelector('#jobs [data-job="${jobs[0].id}"]').closest('.item').querySelector('.value .state').textContent`), 'Cancelled');
    assert.equal(await browser.evaluate(`document.querySelector('.job-filter[data-state="cancelled"] .n').textContent`), '1');
    assert.equal(await browser.evaluate(`document.querySelector('.job-filter[data-state="failed"] .n').textContent`), '0');
    if (process.env.XRB_TEST_ARTIFACTS) {
      await browser.evaluate(`document.querySelector('#activity-jobs-tab').click()`);
      const image = await browser.send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ARTIFACTS, `${action}-cancelled-job.png`), Buffer.from(image.data, 'base64'));
    }
  });
});
