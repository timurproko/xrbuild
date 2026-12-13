import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// A saved Display whose provider is not installed keeps main's wording, "<id> (unavailable)", in the Run field and in
// the Run dialog, and is never offered in either menu (the renderer carries the field's selected-value label).
test('a missing display provider reads "(unavailable)" in Run and the Run dialog without being offered', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const artifacts = process.env.XRB_TEST_ROOT ?? path.resolve(import.meta.dirname, '../../../.artifacts'); await fs.mkdir(artifacts, { recursive: true });
  const root = await fs.mkdtemp(path.join(artifacts, 'missing-display-')), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo); await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', display: 'missing-display' }));
  const port = await freePort(), panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(root, { recursive: true, force: true }); });
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expr: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expr)) return; await sleep(30); } assert.fail(`${expr}\n${await evaluate(`document.querySelector('#detail')?.textContent`)}`); };
    const field = (root: string) => `(()=>{const d=document.querySelector('${root} [name="display"]')?.closest('.dropdown');return d&&d.querySelector('.dropdown-btn').getAttribute('aria-busy')!=='true'?{label:d.querySelector('.xrb-option-label').textContent,offered:d.dataset.options.split('|')}:null;})()`;
    await navigate(panel.url, `!!document.querySelector('#settings [name="display"]')`);
    await until(`!!${field('#settings')}`);
    const run = await evaluate(field('#settings')) as any;
    assert.equal(run.label, 'missing-display (unavailable)', 'Run names the missing provider as main does');
    assert.equal(run.offered.includes('missing-display'), false, 'the missing provider is not offered');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.run-chips > .state:not([aria-label])')].map(e=>e.textContent)`), ['missing-display', 'Mouse, Keyboard', 'Fullscreen', '3D'], 'chips retain their own fallback text and forced Fullscreen, not the unavailable field label');
    await evaluate(`document.querySelector('.component-settings-card [data-run-adjust]').click()`);
    await until(`!!${field('.run-adjust-dialog')}`);
    const dialog = await evaluate(field('.run-adjust-dialog')) as any;
    assert.equal(dialog.label, 'missing-display (unavailable)', 'the Run dialog names it the same way');
    assert.equal(dialog.offered.includes('missing-display'), false);
  });
});
