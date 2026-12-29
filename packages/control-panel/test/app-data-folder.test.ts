import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { appLogDir, panelLogFile } from '../src/env.ts';
import { APP_DATA_FILE, checkedAppDataFolder, readAppDataFolder, writeAppDataFolder } from '../src/app-data-folder.ts';
import { portableHostConfig } from '../src/package-content.ts';

// Intent (saved plan, part 1): packaged apps share one data folder, named by a workspace setting, blank meaning Apps, and a
// name that could leave %LOCALAPPDATA% is refused. Panel logs live in the workspace, one folder per app.

test('a blank shared folder name is Apps and a plain name is kept as typed', () => {
  for (const blank of [undefined, null, '', '   ']) assert.equal(checkedAppDataFolder(blank), 'Apps');
  assert.equal(checkedAppDataFolder('  Acme Station '), 'Acme Station');
});

test('a shared folder name that could escape the data root, name a device or share the build tool\'s folder is refused', () => {
  for (const unsafe of ['..', '.', '..\\Windows', 'a/b', 'C:', 'Apps.', 'con', 'NUL.txt', 'lpt1', 'x'.repeat(65), 'XRBuild', 'xr-build apps', 'a\x00b', 42])
    assert.throws(() => checkedAppDataFolder(unsafe), undefined, String(unsafe));
});

test('the saved folder name survives a restart, and an unsafe one is refused without changing the saved name', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'app-data-folder' });
  assert.equal(await readAppDataFolder(workspace), 'Apps');
  assert.equal(await writeAppDataFolder(workspace, 'Acme'), 'Acme');
  assert.equal(await readAppDataFolder(workspace), 'Acme');
  await assert.rejects(writeAppDataFolder(workspace, '..\\escape'));
  assert.equal(await readAppDataFolder(workspace), 'Acme');
  assert.equal(await writeAppDataFolder(workspace, ''), 'Apps');
  assert.equal(await readAppDataFolder(workspace), 'Apps');
  await fs.writeFile(path.join(workspace, APP_DATA_FILE), JSON.stringify({ folder: '..\\hand edited' }));
  assert.equal(await readAppDataFolder(workspace), 'Apps');
});

test('the package configuration carries the checked shared folder and refuses an unsafe one', () => {
  const base = { input: 'none', inputs: [], display: 'desktop', platform: '' };
  const packaged = (dataFolder: unknown) => portableHostConfig({ plugins: [], selection: base, config: { ...base, plugins: {}, dataFolder } } as any) as { dataFolder?: string };
  assert.equal(packaged('Acme').dataFolder, 'Acme');
  assert.equal(packaged('').dataFolder, 'Apps');
  assert.equal(packaged(undefined).dataFolder, undefined);
  assert.throws(() => packaged('..\\..\\Temp'));
});

test('each app\'s host log has its own workspace folder, and the panel\'s log its own', () => {
  const workspace = path.join('C:', 'work', '.xrbuild');
  const first = appLogDir(workspace, 'apps/ascendis'), second = appLogDir(workspace, 'launcher');
  assert.equal(first, path.join(workspace, 'logs', 'apps', 'apps-ascendis'));
  assert.notEqual(first, second);
  assert.equal(appLogDir(workspace, '..'), path.join(workspace, 'logs', 'apps', 'app'));
  assert.equal(panelLogFile(workspace), path.join(workspace, 'logs', 'panel', 'control-panel.log'));
});
