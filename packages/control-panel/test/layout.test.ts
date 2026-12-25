import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { applyLayout, archiveProject, LAYOUT_FILE, readLayout, removeEmptyProjectSection, unarchiveProject, validateLayout } from '../src/layout.ts';
import { discoverArchived, discoverProjects, MoveRefused } from '../src/projects.ts';
import { releaseAtFirstRename } from './helpers/windows-reader.ts';

test('layout rules: named, unique sections that can be folders; a project in at most one', () => {
  assert.equal(validateLayout({ sections: [] }), null);
  assert.equal(validateLayout({ sections: [{ name: 'Demos', items: ['a'] }, { name: 'Checks', items: [] }] }), null);
  assert.match(validateLayout(null)!, /sections/);
  assert.match(validateLayout({ sections: [{ name: ' ', items: [] }] })!, /name/);
  assert.match(validateLayout({ sections: [{ name: 'A', items: [] }, { name: 'a', items: [] }] })!, /two sections named/);
  assert.match(validateLayout({ sections: [{ name: 'A', items: ['x'] }, { name: 'B', items: ['x'] }] })!, /in two sections/);
  assert.match(validateLayout({ sections: [{ name: 'A', items: [1] }] })!, /bad item list/);
  assert.match(validateLayout({ sections: [{ name: 'A/B', items: [] }] })!, /folder name/);
  assert.match(validateLayout({ sections: [{ name: 'archive', items: [] }] })!, /reserved/);
  assert.match(validateLayout({ sections: [{ name: 'Unsorted', items: [] }] })!, /reserved/);
  assert.equal(validateLayout({ sections: [], colors: { a: 'purple' } }), null);
  assert.match(validateLayout({ sections: [], colors: { a: 'pink' } })!, /unknown colour/);
});

async function workspace(t: TestContext) {
  const ws = await temporaryDirectory(t, { prefix: 'panel-layout' });
  const project = async (rel: string, kind = 'app') => {
    await fs.mkdir(path.join(ws, 'projects', rel), { recursive: true });
    await fs.writeFile(path.join(ws, 'projects', rel, 'xrb-project.json'), JSON.stringify({ name: path.basename(rel), kind }));
  };
  return { ws, project };
}

test('sections are the folders under projects/, in the saved order; Unsorted is not a section', async t => {
  const { ws, project } = await workspace(t);
  await project('Demos/b');
  await project('Demos/a');
  await project('Checks/rig', 'test');
  await project('unsorted/loose');
  let l = await readLayout(ws, await discoverProjects(ws));
  assert.deepEqual(l.sections, [{ name: 'Checks', items: ['rig'] }, { name: 'Demos', items: ['a', 'b'] }], 'alphabetical without a saved layout');
  await fs.writeFile(path.join(ws, LAYOUT_FILE), JSON.stringify({ sections: [{ name: 'Demos', items: ['b', 'a'] }, { name: 'Checks', items: [] }], colors: { b: 'teal' } }));
  l = await readLayout(ws, await discoverProjects(ws));
  assert.deepEqual(l.sections, [{ name: 'Demos', items: ['b', 'a'] }, { name: 'Checks', items: ['rig'] }]);
  assert.deepEqual(l.colors, { b: 'teal' });
  await fs.writeFile(path.join(ws, LAYOUT_FILE), '{ broken');
  await assert.rejects(readLayout(ws, await discoverProjects(ws)), /layout is invalid/);
  assert.equal(await fs.readFile(path.join(ws, LAYOUT_FILE), 'utf8'), '{ broken', 'invalid user state is preserved for review');
});

test('mixed origins share case-insensitive sections and never make a named Unsorted group', async t => {
  const { ws, project } = await workspace(t);
  await project('Demos/user');
  await project('Unsorted/loose');
  const user = (await discoverProjects(ws)).find(p => p.id === 'user')!;
  const bundled = { ...user, id: 'bundled:sample', origin: 'bundled' as const, section: 'demos' };
  const unsorted = { ...bundled, id: 'bundled:loose', section: 'unsorted' };
  const live = [...await discoverProjects(ws), bundled, unsorted];
  await fs.writeFile(path.join(ws, LAYOUT_FILE), JSON.stringify({ sections: [{ name: 'DEMOS', items: [bundled.id, user.id] }] }));
  const before = await fs.readdir(path.join(ws, 'projects'));
  for (let i = 0; i < 2; i++) {
    const layout = await readLayout(ws, live);
    assert.deepEqual(layout.sections, [{ name: 'Demos', items: ['bundled:sample', 'user'] }]);
    assert.deepEqual(live.filter(p => !layout.sections.some(s => s.items.includes(p.id))).map(p => p.id), ['loose', 'bundled:loose']);
  }
  assert.deepEqual(await fs.readdir(path.join(ws, 'projects')), before, 'read-only normalization never moves sources');
});

test('layout ignores orphan empty folders but keeps explicitly saved empty sections', async t => {
  const { ws } = await workspace(t);
  await fs.mkdir(path.join(ws, 'projects', 'orphan'), { recursive: true });
  await fs.mkdir(path.join(ws, 'projects', 'intentional'), { recursive: true });
  await fs.writeFile(path.join(ws, LAYOUT_FILE), JSON.stringify({ sections: [{ name: 'intentional', items: [] }] }));
  assert.deepEqual((await readLayout(ws, [])).sections, [{ name: 'intentional', items: [] }]);
});

test('a newly created empty section persists beside live apps and remains a destination for an archived app', async t => {
  const { ws, project } = await workspace(t);
  await project('core/live');
  await project('apps/old');
  await archiveProject(ws, (await discoverProjects(ws)).find(p => p.id === 'old')!);
  const list = async () => readLayout(ws, await discoverProjects(ws));
  const layout = await list();
  assert.deepEqual(layout.sections, [{ name: 'core', items: ['live'] }]);
  layout.sections.push({ name: 'apps', items: [] });
  await applyLayout(ws, layout, await discoverProjects(ws));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(ws, LAYOUT_FILE), 'utf8')).sections, layout.sections);
  assert.deepEqual((await list()).sections, layout.sections);
  assert.equal((await list()).archivedFrom?.old, 'apps');
  await unarchiveProject(ws, (await discoverArchived(ws))[0]);
  assert.deepEqual((await list()).sections[1], { name: 'apps', items: ['old'] });
});

test('moving the final project removes its source section but keeps a deliberately empty section', async t => {
  const { ws, project } = await workspace(t);
  await project('demos/a');
  await project('apps/b');
  await applyLayout(ws, { sections: [{ name: 'demos', items: ['a'] }, { name: 'apps', items: ['b'] }, { name: 'empty', items: [] }] }, await discoverProjects(ws));
  await applyLayout(ws, { sections: [{ name: 'demos', items: [] }, { name: 'apps', items: ['b', 'a'] }, { name: 'empty', items: [] }] }, await discoverProjects(ws));
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).sections.map((section) => section.name), ['apps', 'empty']);
  await assert.rejects(fs.access(path.join(ws, 'projects', 'demos')));
});

test('saving a layout moves project folders: drag, new, renamed and deleted sections', async t => {
  const { ws, project } = await workspace(t);
  await project('Demos/a');
  await project('Demos/b');
  await project('unsorted/c');
  const apply = async (sections: { name: string; items: string[] }[]) => applyLayout(ws, { sections, colors: {} }, await discoverProjects(ws));
  const where = async () => Object.fromEntries((await discoverProjects(ws)).map((p) => [p.id, p.section]));

  await apply([{ name: 'Demos', items: ['a'] }, { name: 'Tours', items: ['c'] }]);
  assert.deepEqual(await where(), { a: 'demos', b: 'unsorted', c: 'tours' }, 'b left every section: Unsorted; c dragged into the new Tours');

  await apply([{ name: 'Showcase', items: ['a'] }, { name: 'Tours', items: ['c'] }]);
  assert.deepEqual(await where(), { a: 'showcase', b: 'unsorted', c: 'tours' }, 'renaming Demos moves its projects');
  await assert.rejects(fs.access(path.join(ws, 'projects', 'Demos')), 'the old section folder is gone');

  await apply([{ name: 'Showcase', items: ['a', 'b', 'c'] }, { name: 'Empty', items: [] }]);
  assert.deepEqual(await where(), { a: 'showcase', b: 'showcase', c: 'showcase' });
  await assert.rejects(fs.access(path.join(ws, 'projects', 'tours')), 'a deleted, emptied section folder is removed');
  await assert.rejects(fs.access(path.join(ws, 'projects', 'unsorted')), 'an empty Unsorted folder is removed');
  await fs.access(path.join(ws, 'projects', 'empty', '.gitkeep'));
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).sections.map((s) => s.name), ['showcase', 'empty'], 'the saved order (section folders are lower case)');
});

test('a section holding other files renames as one folder and deletes completely', async t => {
  const { ws, project } = await workspace(t);
  await project('Tests/rig');
  await fs.writeFile(path.join(ws, 'projects', 'Tests', 'README.md'), '# Test projects');
  const recycled: string[] = [];
  const recycle = async (dir: string) => { recycled.push(path.basename(dir)); await fs.rm(dir, { recursive: true }); };
  const apply = async (sections: { name: string; items: string[]; from?: string }[]) =>
    applyLayout(ws, { sections, colors: {} }, await discoverProjects(ws), recycle);
  const sections = async () => (await readLayout(ws, await discoverProjects(ws))).sections.map((s) => s.name);

  await apply([{ name: 'Checks', items: ['rig'], from: 'Tests' }]);
  assert.deepEqual(await sections(), ['checks'], 'renamed, not a second section beside the old one');
  assert.equal(await fs.readFile(path.join(ws, 'projects', 'checks', 'README.md'), 'utf8'), '# Test projects', 'the README moved with it');
  await assert.rejects(fs.access(path.join(ws, 'projects', 'Tests')));

  await apply([]);
  assert.deepEqual(await sections(), [], 'deleted: no section shows up again');
  assert.deepEqual(recycled, ['checks'], 'its left-over files went to the Recycle Bin');
  assert.deepEqual((await discoverProjects(ws)).map((p) => [p.id, p.section]), [['rig', 'unsorted']], 'its project moved to Unsorted');
});

// A section rename failed with EPERM ("Something went wrong") when a panel read held xrb-panel.json during the save.
test('a section rename saves the layout after a Windows reader releases xrb-panel.json', { skip: process.platform !== 'win32' }, async t => {
  const { ws, project } = await workspace(t);
  await project('demos/a');
  const file = path.join(ws, LAYOUT_FILE);
  await fs.writeFile(file, JSON.stringify({ sections: [{ name: 'demos', items: ['a'] }] }));
  const live = await discoverProjects(ws), { revision } = await readLayout(ws, live);
  await releaseAtFirstRename(t, file, () => applyLayout(ws, { sections: [{ name: 'samples', items: ['a'], from: 'demos' }], revision }, live));
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).sections, [{ name: 'samples', items: ['a'] }]);
  assert.deepEqual((await discoverProjects(ws)).map((p) => [p.id, p.section]), [['a', 'samples']]);
  assert.deepEqual((await fs.readdir(ws)).sort(), ['projects', LAYOUT_FILE], 'no temporary layout file or lock is left behind');
});

// A section rename failed with EPERM, and the name snapped back, while a reader held app.json inside the section folder.
test('a section rename moves its folder after a Windows reader releases a file inside it', { skip: process.platform !== 'win32' }, async t => {
  const { ws } = await workspace(t);
  const manifest = path.join(ws, 'projects', 'studio', 'planet', 'app.json');
  await fs.mkdir(path.dirname(manifest), { recursive: true });
  await fs.writeFile(manifest, JSON.stringify({ name: 'Planet', kind: 'app', entry: 'dist' }));
  await fs.writeFile(path.join(ws, LAYOUT_FILE), JSON.stringify({ sections: [{ name: 'studio', items: ['planet'] }] }));
  const live = await discoverProjects(ws), { revision } = await readLayout(ws, live);
  await releaseAtFirstRename(t, { held: manifest, to: path.join(ws, 'projects', 'experiments') },
    () => applyLayout(ws, { sections: [{ name: 'experiments', items: ['planet'], from: 'studio' }], revision }, live));
  assert.deepEqual((await fs.readdir(path.join(ws, 'projects'))).sort(), ['experiments'], 'the folder was renamed, not copied');
  assert.deepEqual((await discoverProjects(ws)).map((p) => [p.id, p.section]), [['planet', 'experiments']]);
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).sections.map((s) => s.name), ['experiments']);
});

// A terminal, editor or dev server open in the section folder made the rename answer HTTP 500 with the raw EPERM message.
test('a section rename held past the retry is refused with the reason and leaves the folder in place', { skip: process.platform !== 'win32' }, async t => {
  const { ws } = await workspace(t);
  const manifest = path.join(ws, 'projects', 'studio', 'planet', 'app.json');
  await fs.mkdir(path.dirname(manifest), { recursive: true });
  await fs.writeFile(manifest, JSON.stringify({ name: 'Planet', kind: 'app', entry: 'dist' }));
  const sections = [{ name: 'studio', items: ['planet'] }];
  await fs.writeFile(path.join(ws, LAYOUT_FILE), JSON.stringify({ sections }));
  const live = await discoverProjects(ws), { revision } = await readLayout(ws, live);
  const reader = await fs.open(manifest, 'r');
  try {
    await assert.rejects(applyLayout(ws, { sections: [{ name: 'experiments', items: ['planet'], from: 'studio' }], revision }, live), (error: Error) => error instanceof MoveRefused
      && error.message === 'Another program is using the studio section folder (a dev server, terminal or editor). Close it and try again.');
  } finally { await reader.close(); }
  assert.deepEqual(await fs.readdir(path.join(ws, 'projects')), ['studio'], 'the folder stayed where it was');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(ws, LAYOUT_FILE), 'utf8')).sections, sections, 'the layout was not saved');
});

// A drop onto another section answered 409 "another program is using its folder" while the panel's own request read the
// project's manifest; section-move-browser.test.ts failed this way on hosted Windows runners.
test('a project moves to another section after a Windows reader releases a file inside its folder', { skip: process.platform !== 'win32' }, async t => {
  const { ws, project } = await workspace(t);
  await project('core/first');
  await project('core/second');
  await fs.mkdir(path.join(ws, 'projects', 'apps'));
  await fs.writeFile(path.join(ws, LAYOUT_FILE), JSON.stringify({ sections: [{ name: 'core', items: ['first', 'second'] }, { name: 'apps', items: [] }] }));
  const live = await discoverProjects(ws), { revision } = await readLayout(ws, live);
  await releaseAtFirstRename(t, { held: path.join(ws, 'projects', 'core', 'first', 'xrb-project.json'), to: path.join(ws, 'projects', 'apps', 'first') },
    () => applyLayout(ws, { sections: [{ name: 'core', items: ['second'] }, { name: 'apps', items: ['first'] }], revision }, live));
  assert.deepEqual((await discoverProjects(ws)).map((p) => [p.id, p.section]).sort(), [['first', 'apps'], ['second', 'core']]);
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(ws, LAYOUT_FILE), 'utf8')).sections, [{ name: 'core', items: ['second'] }, { name: 'apps', items: ['first'] }]);
});

test('the platform tab order is saved with the layout and kept by archive moves', async t => {
  assert.match(validateLayout({ sections: [], platformOrder: [1] })!, /platformOrder/);
  const { ws, project } = await workspace(t);
  await project('Demos/a');
  const order = ['webxr:', 'host:station', 'host:'];
  await applyLayout(ws, { sections: [{ name: 'Demos', items: ['a'] }], platformOrder: order }, await discoverProjects(ws));
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).platformOrder, order);
  await archiveProject(ws, (await discoverProjects(ws))[0]);
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).platformOrder, order, 'other saves keep it');
  await applyLayout(ws, { sections: [] }, await discoverProjects(ws));
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).platformOrder, order, 'a layout without one keeps the saved order');
});

test('section folders are lower case: a name with capitals is saved lower case and its folder renamed', async t => {
  const { ws, project } = await workspace(t);
  await project('CORE/launcher');
  await applyLayout(ws, { sections: [{ name: 'CORE', items: ['launcher'] }, { name: 'New Apps', items: [] }] }, await discoverProjects(ws));
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).sections.map((s) => s.name), ['core', 'new apps']);
  assert.deepEqual((await discoverProjects(ws)).map((p) => [p.id, p.section]), [['launcher', 'core']]);
  assert.deepEqual((await fs.readdir(path.join(ws, 'projects'))).sort(), ['core', 'new apps']);
});

test('archive and delete cleanup remove a section after its final project leaves', async t => {
  const { ws, project } = await workspace(t);
  await project('plugins/sample');
  await applyLayout(ws, { sections: [{ name: 'plugins', items: ['sample'] }] }, await discoverProjects(ws));
  await archiveProject(ws, (await discoverProjects(ws))[0]);
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).sections, []);
  const [archived] = await discoverArchived(ws);
  await unarchiveProject(ws, archived);
  assert.equal((await discoverProjects(ws))[0].section, 'unsorted', 'the removed section is not recreated on unarchive');

  await project('solo/only');
  await applyLayout(ws, { sections: [{ name: 'solo', items: ['only'] }] }, await discoverProjects(ws));
  const only = (await discoverProjects(ws)).find((item) => item.id === 'only')!;
  await fs.rm(only.dir, { recursive: true, force: true });
  assert.equal(await removeEmptyProjectSection(ws, only.section), true);
  assert.ok(!(await readLayout(ws, await discoverProjects(ws))).sections.some((section) => section.name === 'solo'));
});

test('archive is flat and unarchive returns a project to its section', async t => {
  const { ws, project } = await workspace(t);
  await project('Demos/a');
  await project('Demos/keep');
  const [a] = (await discoverProjects(ws)).filter((p) => p.id === 'a');
  await archiveProject(ws, a);
  const [archived] = await discoverArchived(ws);
  assert.equal(archived.id, 'archive/a');
  await fs.access(path.join(ws, 'projects', 'archive', 'a', 'xrb-project.json'));
  await unarchiveProject(ws, archived);
  assert.equal((await discoverProjects(ws)).find((p) => p.id === 'a')?.section, 'Demos');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(ws, LAYOUT_FILE), 'utf8')).archivedFrom, {});
});

test('a live delivery folder keeps its path: a move, a section rename and archiving are refused with the reason', async t => {
  const { ws, project } = await workspace(t);
  await project('core/held');
  await project('core/free');
  const held = path.join(ws, 'projects/core/held'), marker = path.join(held, '.delivery-live');
  const live = (folder: string, expiresAt: number) => fs.writeFile(marker, JSON.stringify({ version: 1, folder, expiresAt: new Date(expiresAt).toISOString() }));
  await live(held, Date.now() + 3600000);
  const move = async () => applyLayout(ws, { ...await readLayout(ws, await discoverProjects(ws)), sections: [{ name: 'core', items: [] }, { name: 'apps', items: ['free', 'held'] }] }, await discoverProjects(ws));
  await assert.rejects(move, (error: Error) => error instanceof MoveRefused && /held cannot be moved: its folder is a live delivery folder until .+ Turn live delivery off/.test(error.message));
  const folders = async () => (await discoverProjects(ws)).map(p => `${p.section}/${p.id}`).sort();
  assert.deepEqual(await folders(), ['core/free', 'core/held'], 'refused before anything moved');
  await assert.rejects(async () => applyLayout(ws, { ...await readLayout(ws, await discoverProjects(ws)), sections: [{ name: 'base', from: 'core', items: ['free', 'held'] }] }, await discoverProjects(ws)), MoveRefused);
  await assert.rejects(async () => archiveProject(ws, (await discoverProjects(ws)).find(p => p.id === 'held')!), MoveRefused);
  assert.deepEqual(await folders(), ['core/free', 'core/held']);
  // Reordering inside its section moves no folder.
  await applyLayout(ws, { ...await readLayout(ws, await discoverProjects(ws)), sections: [{ name: 'core', items: ['held', 'free'] }] }, await discoverProjects(ws));
  assert.deepEqual((await readLayout(ws, await discoverProjects(ws))).sections, [{ name: 'core', items: ['held', 'free'] }]);
  // An expired marker, or one that names another folder, holds nothing.
  await live(held, Date.now() - 1000);
  await move();
  assert.deepEqual(await folders(), ['apps/free', 'apps/held']);
  await fs.writeFile(path.join(ws, 'projects/apps/held/.delivery-live'), JSON.stringify({ version: 1, folder: held, expiresAt: new Date(Date.now() + 3600000).toISOString() }));
  await applyLayout(ws, { ...await readLayout(ws, await discoverProjects(ws)), sections: [{ name: 'core', items: ['held'] }, { name: 'apps', items: ['free'] }] }, await discoverProjects(ws));
  assert.deepEqual(await folders(), ['apps/free', 'core/held']);
});
