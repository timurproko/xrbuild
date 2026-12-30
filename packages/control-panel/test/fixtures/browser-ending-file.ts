// A browser test file that browser-ending-browser.test.ts runs on its own. XRB_BROWSER_ENDING_MODE says how its test
// ends: it passes, it fails, or it stops while its browser is still open.
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryRoot } from '@xr-build/test-runner/temp';
import { withBrowser } from '../browser-fixture.ts';

const mode = process.env.XRB_BROWSER_ENDING_MODE;
const root = temporaryRoot();

/** Records the profiles in the scratch while the browser is open, so the parent knows its browser started. */
async function opened(evaluate: (expression: string) => Promise<unknown>) {
  await evaluate('document.readyState');
  const profiles = (await readdir(root)).filter(name => name.startsWith('shell-browser-'));
  await writeFile(path.join(root, 'opened.json'), JSON.stringify(profiles));
}

test(`a browser test that ${mode}`, async () => {
  if (mode === 'stops') {
    // As for a test stopped at its time limit, the browser's own ending in withBrowser never runs.
    const ready = Promise.withResolvers<void>();
    withBrowser(async ({ evaluate }) => { await opened(evaluate); ready.resolve(); await new Promise(() => {}); }).catch(ready.reject);
    await ready.promise;
    return;
  }
  await withBrowser(async ({ evaluate }) => {
    await opened(evaluate);
    if (mode === 'fails') throw new Error('The test failed while its browser was open');
  });
});
