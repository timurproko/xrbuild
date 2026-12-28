// Intent: the user's ask in XR2-826's approved plan (part model-ts): new UI code is TypeScript, so the JavaScript left
// under ui/ may only shrink. The list is the baseline; a new .js file fails, and a converted file fails until it leaves
// the list, so the list only ever loses lines.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ui = path.join(root, 'ui');

async function javaScriptUnder(dir: string, prefix = ''): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(path.join(dir), { withFileTypes: true })) {
    const relative = `${prefix}${entry.name}`;
    if (entry.isDirectory()) found.push(...await javaScriptUnder(path.join(dir, entry.name), `${relative}/`));
    else if (entry.name.endsWith('.js')) found.push(relative);
  }
  return found.sort();
}

test('the JavaScript under ui/ is exactly the recorded list, which only shrinks', async () => {
  const recorded = (await readFile(path.join(root, 'test/fixtures/ui-javascript.txt'), 'utf8')).split(/\r?\n/).filter(Boolean);
  assert.deepEqual(await javaScriptUnder(ui), recorded);
});
