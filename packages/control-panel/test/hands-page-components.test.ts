// Intent: the Hands page is built from the shared design system, not from markup drawn once and adopted by id. These check
// what that rests on: the page's React files never query the document and never draw into a container once, and the
// shared parts the page reuses (Recovery, Swatch, a one-shot Add layer dropdown) draw what the controllers still find them by.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadReact } from './helpers/react-markup.ts';

const ui = path.join(path.dirname(fileURLToPath(import.meta.url)), '../ui');
const handsFolder = path.join(ui, 'features/hands');

test('the Hands page files read no node out of the document and draw nothing once into a container', async () => {
  const files = (await readdir(handsFolder)).filter(name => /\.tsx?$/.test(name));
  assert.ok(files.includes('page.tsx') && files.includes('tabs.tsx') && (await readdir(path.join(ui, 'state'))).includes('hands-page-store.ts'), 'the folder holds the page');
  const found: string[] = [];
  for (const name of files) {
    const text = await readFile(path.join(handsFolder, name), 'utf8');
    for (const [index, line] of text.split(/\r?\n/).entries()) {
      if (/\bdocument\.(?:querySelector|getElementById)\b/.test(line)) found.push(`${name}:${index + 1} queries the document`);
      if (/\bdrawInto\b/.test(line)) found.push(`${name}:${index + 1} draws once`);
    }
  }
  // The one allowed reader is the root the page mounts into, which boot.tsx finds by its id.
  assert.deepEqual(found.filter(entry => !entry.startsWith('boot.tsx')), []);
});

type Markup = { recovery(props: object): string; swatch(): string; picker(): string };
const entry = `
  import { renderToStaticMarkup } from 'react-dom/server';
  import { Recovery } from './design-system/composites/index.ts';
  import { Swatch, Select } from './design-system/components/index.ts';
  export const recovery = props => renderToStaticMarkup(<Recovery {...props} />);
  export const swatch = () => renderToStaticMarkup(<Swatch label="Choose grid color" color="#336699" data-color="grid" />);
  export const picker = () => renderToStaticMarkup(<Select name="hands-layer-value" value="" options={['a', 'b']} labels={{ a: 'Smoothing', b: 'Constraints' }} raw momentary defaultLabel="Add layer" />);
`;
let loaded: Promise<Markup> | undefined;
const markup = (t: any) => (loaded ??= loadReact<Markup>(t, entry));

test('Recovery draws Retry, hides Use saved until a conflict and shows the problem as an alert', async t => {
  const { recovery } = await markup(t);
  const quiet = recovery({ 'data-recovery': '', retryAttributes: { 'data-action': 'retry' }, discardAttributes: { 'data-action': 'discard' } });
  assert.match(quiet, /data-recovery=""/);
  assert.match(quiet, /<button[^>]*data-action="retry"[^>]*>Retry<\/button>/);
  assert.match(quiet, /<button[^>]*hidden=""[^>]*data-action="discard"[^>]*>Use saved<\/button>/);
  assert.doesNotMatch(quiet, /role="alert"/);
  const conflict = recovery({ message: 'Saved elsewhere', discard: true, discardAttributes: { 'data-action': 'discard' } });
  assert.match(conflict, /<p class="field-error" role="alert">Saved elsewhere<\/p>/);
  assert.doesNotMatch(conflict, /<button[^>]*hidden=""/);
});

test('Swatch is a colour button the page opens the shared colour popover from, named for its field', async t => {
  const { swatch } = await markup(t);
  const html = swatch();
  assert.match(html, /<button type="button" aria-haspopup="dialog"/);
  assert.match(html, /class="xrb-swatch"/);
  assert.match(html, /aria-label="Choose grid color"/);
  assert.match(html, /style="background-color:#336699"/);
  assert.match(html, /data-color="grid"/);
});

test('a momentary dropdown lists its choices with their labels and carries its default label on the owner', async t => {
  const { picker } = await markup(t);
  const html = picker();
  assert.match(html, /data-options="a\|b"/);
  assert.match(html, /data-default="Add layer"/);
  assert.match(html, /name="hands-layer-value"/);
  assert.match(html, /Smoothing/);
});
