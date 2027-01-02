// Intent: the request "make when i click delete the item delet imidiate currently it takes very long delay it feels like
// an unreliable buggy", and the faults reported with it: Hands takes in the older workspace `recordings` folder refused
// to delete with "Recording changed; reload before editing", and Hands takes had no Show in folder. A confirmed Delete
// takes the tile away at once while the file goes behind it; a failed one brings the tile back in its place with a
// notice that says what failed. Every take here is made up in a disposable workspace and user folder.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { NAMES, NOTICE, drawer, exists, fixture, tile } from './recordings-fixture.ts';

test('a confirmed photo Delete takes the tile away at once, and a refresh while the file is still going keeps it away', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots } = await fixture(t, { photos: ['Lobby', 'Atrium', 'Garden'] });
  const store = panel.panel.screenshots, removeFile = store.remove.bind(store);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  // A slow disk: the photo's files stay until the test lets the removal go on.
  store.remove = async (id: string) => { await held; return removeFile(id); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    await ui.remove('Atrium');
    await ui.until(`!${tile('Atrium')}`, 'Atrium leaves while its removal is still held');
    assert.equal(await exists(shots[1].file), true, 'the file is still there, so the tile left before the server answered');
    await ui.nextRefresh();
    assert.deepEqual(await ui.evaluate(NAMES), ['Lobby', 'Garden'], 'a refresh that still lists Atrium does not draw it again');
    release();
    for (let i = 0; i < 100 && await exists(shots[1].file); i++) await sleep(20);
    assert.equal(await exists(shots[1].file), false, 'the photo file is removed behind the tile');
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [['Lobby', 'Garden'], ''], 'Atrium stays away with no notice');
    assert.deepEqual([await exists(shots[0].file), await exists(shots[2].file)], [true, true], 'the other photos stay');
  });
});

test('a Delete that fails brings the tile back in its place with a notice saying what failed', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, takes } = await fixture(t, { user: ['Pinch', 'Wave', 'Point'] });
  // Another program holds the Recorder's library lock, so the Recorder refuses the change.
  const lock = path.join(takes[0].folder, '.library.lock');
  await fs.writeFile(lock, '');
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    assert.deepEqual(await ui.evaluate(NAMES), ['Pinch', 'Wave', 'Point']);
    await ui.remove('Wave');
    await ui.until(`${NOTICE}.includes('Could not delete Wave: Recording library is busy; retry')`, 'the notice names the take and the reason');
    assert.deepEqual(await ui.evaluate(NAMES), ['Pinch', 'Wave', 'Point'], 'Wave is back between Pinch and Point');
    assert.equal(await exists(takes[1].file), true, 'its file is kept');
    await fs.rm(lock);
    await ui.remove('Wave');
    await ui.until(`!${tile('Wave')}`, 'Wave leaves on the next Delete');
    for (let i = 0; i < 100 && await exists(takes[1].file); i++) await sleep(20);
    assert.equal(await exists(takes[1].file), false, 'the second Delete removes it, with no reload');
  });
});

test('quick Deletes in a row each remove their own recording and nothing else', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots, takes } = await fixture(t, { user: ['Pinch', 'Wave'], photos: ['Lobby', 'Atrium', 'Garden'] });
  const store = panel.panel.screenshots, removeFile = store.remove.bind(store);
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  store.remove = async (id: string) => { await held; return removeFile(id); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 5);
    await ui.remove('Lobby');
    await ui.until(`!${tile('Lobby')}`);
    await ui.remove('Pinch');
    await ui.until(`!${tile('Pinch')}`);
    await ui.remove('Garden');
    await ui.until(`!${tile('Garden')}`);
    assert.deepEqual(await ui.evaluate(NAMES), ['Wave', 'Atrium'], 'each tile left the moment its Delete was confirmed');
    release();
    const gone = [shots[0].file, takes[0].file, shots[2].file];
    for (let i = 0; i < 150 && (await Promise.all(gone.map(exists))).some(Boolean); i++) await sleep(20);
    assert.deepEqual(await Promise.all(gone.map(exists)), [false, false, false], 'Lobby, Pinch and Garden are removed');
    assert.deepEqual(await Promise.all([takes[1].file, shots[1].file].map(exists)), [true, true], 'Wave and Atrium stay');
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [['Wave', 'Atrium'], ''], 'the drawer agrees, with no notice');
  });
});

test('older takes in the workspace folder delete the first time, and a removed folder takes its tiles away quietly', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, takes } = await fixture(t, { user: ['Pinch'], legacy: ['Untitled take', 'Wave', 'Point'] });
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 4);
    await ui.remove('Pinch');
    await ui.remove('Untitled take');
    await ui.until(`!${tile('Pinch')} && !${tile('Untitled take')}`);
    const deletes = `performance.getEntriesByType('resource').filter(entry => entry.name.endsWith('hand-recorder/delete')).map(entry => entry.responseStatus)`;
    await ui.until(`${deletes}.length === 2`, 'the Recorder answers both confirmed Deletes');
    assert.deepEqual(await ui.evaluate(deletes), [200, 200], 'both Deletes succeeded');
    assert.deepEqual([await exists(takes[0].file), await exists(takes[1].file)], [false, false], 'both files are gone when Delete answers');
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [['Wave', 'Point'], ''], 'neither comes back and nothing is refused');
    // The person removes the older folder while the panel runs, then confirms the Delete they chose on a tile drawn from it.
    // The folder goes while the confirmation is open: removed before the menu opened, the drawer's next reading, every
    // 2 seconds, could take Wave away first and leave nothing to delete.
    await ui.remove('Wave', () => fs.rm(path.dirname(takes[2].file), { recursive: true, maxRetries: 5 }));
    await ui.until(`!${tile('Wave')}`);
    await ui.nextRefresh();
    assert.deepEqual([await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [[], ''], 'the folder\'s tiles go with no error');
  });
});

test('Show in folder opens the folder of a photo, an older take or a newer take with its file selected', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots, takes } = await fixture(t, { user: ['Pinch'], legacy: ['Untitled take'], photos: ['Lobby'] });
  const opened: [string, string | undefined][] = [];
  // The file manager stand-in: the folder and file the panel asks it to show.
  (panel.panel.screenshotService as unknown as { ports: { openFolder(folder: string, file?: string): Promise<void> } }).ports.openFolder = async (folder, file) => { opened.push([folder, file]); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    for (const name of ['Lobby', 'Untitled take', 'Pinch']) {
      const count = opened.length;
      await ui.choose(name, 'Show in folder');
      for (let i = 0; i < 100 && opened.length === count; i++) await sleep(20);
    }
    assert.deepEqual(opened, [[panel.panel.screenshots.photoRoot, shots[0].file], [takes[1].folder, takes[1].file], [takes[0].folder, takes[0].file]]);
    assert.equal(await ui.evaluate(NOTICE), '', 'no notice');
  });
});

// Intent: the request "In three dots menu i need Delete option with modal opens to confirm": Delete ends the viewer's
// menu in red and asks first; Cancel leaves the viewer as it was; after Delete the viewer shows the next recording, the
// previous one after the last, and closes after the only one. Hands takes get the menu with Show in folder and Delete.
const VIEWER = `document.querySelector('dialog.shot-viewer[open]')`;
const SHOWING = `(${VIEWER} ? [${VIEWER}.querySelector('.shot-title strong').textContent, ${VIEWER}.querySelector('.shot-count').textContent] : null)`;
const ROWS = `[...document.querySelectorAll('.ds-popover-menu:not([hidden]) [role=menuitem]')]`;

async function deleteInViewer(ui: Awaited<ReturnType<typeof drawer>>, from: [string, string], to: [string, string] | null) {
  await ui.until(`JSON.stringify(${SHOWING}) === ${JSON.stringify(JSON.stringify(from))}`, `the viewer shows ${from.join(', ')}`);
  await ui.press(`${VIEWER}.querySelector('button[aria-label="More actions"]')`);
  await ui.until(`${ROWS}.at(-1)?.textContent === 'Delete'`, 'Delete is the last row');
  await ui.press(`${ROWS}.at(-1)`);
  const OK = `document.querySelector('dialog.ask[open] [data-confirm-ok]')`;
  await ui.until(`!!${OK}`, 'the confirmation opens');
  await ui.press(OK);
  if (to) await ui.until(`JSON.stringify(${SHOWING}) === ${JSON.stringify(JSON.stringify(to))}`, `the viewer moves to ${to.join(', ')}`);
  else await ui.until(`!${VIEWER}`, 'the viewer closes');
}

test('Delete in the photo viewer asks first, Cancel keeps the viewer, and the viewer moves on after the first, last and only photo', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, shots } = await fixture(t, { photos: ['Lobby', 'Atrium', 'Garden'] });
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    await ui.press(tile('Lobby'));
    await ui.until(`JSON.stringify(${SHOWING}) === '["Lobby","1 of 3"]'`);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="More actions"]')`);
    await ui.until(`${ROWS}.length > 0`);
    assert.deepEqual(await ui.evaluate(`${ROWS}.map(row => [row.textContent, row.classList.contains('danger-item')])`), [['Save…', false], ['Delete', true]], 'Delete ends the menu in the danger tone');
    // The pointer rests on Copy image beside the open menu for longer than the tooltip delay.
    await ui.hover(`${VIEWER}.querySelector('button[aria-label="Copy image"]')`);
    await sleep(600);
    assert.equal(await ui.evaluate(`!!document.querySelector('.ds-tooltip')?.isConnected`), false, 'no tooltip covers the open menu');
    await ui.press(`${ROWS}.at(-1)`);
    const CANCEL = `document.querySelector('dialog.ask[open] [data-confirm-cancel]')`;
    await ui.until(`!!${CANCEL}`);
    assert.equal(await ui.evaluate(`(()=>{const r=${CANCEL}.getBoundingClientRect();return !!document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('dialog.ask')})()`), true, 'the confirmation is drawn above the viewer');
    await ui.press(CANCEL);
    await ui.until(`!document.querySelector('dialog.ask[open]')`);
    assert.deepEqual([await ui.evaluate(SHOWING), await ui.evaluate(`document.activeElement === ${VIEWER}`), await exists(shots[0].file)], [['Lobby', '1 of 3'], true, true], 'Cancel leaves the viewer on Lobby with focus and keeps the photo');
    await deleteInViewer(ui, ['Lobby', '1 of 3'], ['Atrium', '1 of 2']);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="Next recording"]')`);
    await deleteInViewer(ui, ['Garden', '2 of 2'], ['Atrium', '1 of 1']);
    await deleteInViewer(ui, ['Atrium', '1 of 1'], null);
    for (let i = 0; i < 100 && (await Promise.all(shots.map(shot => exists(shot.file)))).some(Boolean); i++) await sleep(20);
    assert.deepEqual([await Promise.all(shots.map(shot => exists(shot.file))), await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [[false, false, false], [], ''], 'all three photos are removed, with no notice');
  });
});

test('a Hands take viewer has Show in folder and Delete, and moves on after the first, last and only take', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 }, async t => {
  const { panel, takes } = await fixture(t, { user: ['Pinch', 'Wave'], legacy: ['Untitled take'] });
  const opened: [string, string | undefined][] = [];
  (panel.panel.screenshotService as unknown as { ports: { openFolder(folder: string, file?: string): Promise<void> } }).ports.openFolder = async (folder, file) => { opened.push([folder, file]); };
  await withBrowser(async session => {
    const ui = await drawer(session, panel.url, 3);
    await ui.press(tile('Pinch'));
    await ui.until(`JSON.stringify(${SHOWING}) === '["Pinch","1 of 3"]'`);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="More actions"]')`);
    await ui.until(`${ROWS}.length > 0`);
    assert.deepEqual(await ui.evaluate(`${ROWS}.map(row => [row.textContent, row.classList.contains('danger-item')])`), [['Show in folder', false], ['Delete', true]]);
    await ui.press(`${ROWS}[0]`);
    for (let i = 0; i < 100 && !opened.length; i++) await sleep(20);
    assert.deepEqual(opened, [[takes[0].folder, takes[0].file]], 'Show in folder opens Pinch\'s own file');
    await deleteInViewer(ui, ['Pinch', '1 of 3'], ['Wave', '1 of 2']);
    await ui.press(`${VIEWER}.querySelector('button[aria-label="Next recording"]')`);
    await deleteInViewer(ui, ['Untitled take', '2 of 2'], ['Wave', '1 of 1']);
    await deleteInViewer(ui, ['Wave', '1 of 1'], null);
    for (let i = 0; i < 100 && (await Promise.all(takes.map(take => exists(take.file)))).some(Boolean); i++) await sleep(20);
    assert.deepEqual([await Promise.all(takes.map(take => exists(take.file))), await ui.evaluate(NAMES), await ui.evaluate(NOTICE)], [[false, false, false], [], ''], 'all three takes are removed, with no notice');
  });
});
