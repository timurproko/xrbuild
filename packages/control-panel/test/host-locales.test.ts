import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { HOST_LOCALE, hostContent } from '../src/package-content.ts';

test('packages ship only the locale the host pins, with its gendered variants', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'xrb-host-locales-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'app-host.exe'), 'host');
  await fs.mkdir(path.join(root, 'locales'));
  const names = ['af.pak', 'af_FEMININE.pak', 'de.pak', 'en-GB.pak', 'en-GB_NEUTER.pak', 'en-US.pak', 'en-US_FEMININE.pak',
    'en-US_MASCULINE.pak', 'en-US_NEUTER.pak', 'zh-TW_MASCULINE.pak', 'notes.txt'];
  for (const name of names) await fs.writeFile(path.join(root, 'locales', name), name.includes('_') ? 'variant' : name);
  const shipped = (await hostContent(root)).files.map(file => file.relative).filter(file => file.startsWith('locales/'));
  assert.deepEqual(shipped, ['locales/en-US.pak', 'locales/en-US_FEMININE.pak', 'locales/en-US_MASCULINE.pak', 'locales/en-US_NEUTER.pak'],
    'only en-US and its variants: 4 files, not one per locale and variant');
});

test('the shipped locale is the one the native host sets', async () => {
  const main = await fs.readFile(path.join(REPO, 'native/host/src/main.cpp'), 'utf8');
  assert.match(main, new RegExp(`CefString\\(&cs\\.locale\\) = "${HOST_LOCALE}";`), 'packages and the host must agree on the locale');
});
